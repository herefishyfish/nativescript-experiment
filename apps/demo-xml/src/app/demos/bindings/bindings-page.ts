import { fromObject, type XmlNavigatedData } from '@ns-experiment/xml';
import {
  goBackFromEvent,
  registerPageCleanup,
  runPageCleanup,
} from '../../shared/page-helpers.js';

function formatFlushTiming(isNativeNapi: boolean, us: number): string {
  const backend = isNativeNapi ? 'C11 N-API Flush' : 'SAB JS Flush';
  const formatted = us >= 1000 ? `${(us / 1000).toFixed(2)} ms` : `${us} µs`;
  return `${backend}: ${formatted} (1 call/frame)`;
}

export const onBack = goBackFromEvent;

export function onNavigatingTo(args: XmlNavigatedData): void {
  const { page } = args;
  const host = page.host;
  const isNativeNapi = host?.isNativeNapiBackend ?? false;

  let count = 1;
  let lastDrained = host?.lastFlushed ?? 0;
  let totalDrained = host?.totalFlushed ?? 0;
  let flushCount = host?.flushCount ?? 0;
  let activeNodes = host?.getActiveNodeCount?.() ?? 0;
  let lastFlushUs = host?.lastFlushUs ?? 0;

  const computeCountDerived = () => {
    const isEven = count % 2 === 0;
    return {
      doubled: count * 2,
      squared: count * count,
      isEven,
      parityLabel: isEven ? 'EVEN' : 'ODD',
    };
  };

  const initial = computeCountDerived();
  const vm = fromObject({
    count,
    doubled: initial.doubled,
    squared: initial.squared,
    isEven: initial.isEven,
    parityLabel: initial.parityLabel,
    lastDrained,
    totalDrained,
    flushCount,
    activeNodes,
    flushTimingText: formatFlushTiming(isNativeNapi, lastFlushUs),
    add(delta: number): void {
      setCount(count + delta);
    },
    reset(): void {
      setCount(0);
    },
  });

  function setCount(next: number): void {
    count = next;
    const d = computeCountDerived();
    vm.set('count', count);
    vm.set('doubled', d.doubled);
    vm.set('squared', d.squared);
    vm.set('isEven', d.isEven);
    vm.set('parityLabel', d.parityLabel);
  }

  page.bindingContext = vm;

  if (host?.registerAfterFlush) {
    let skipNextFlush = false;
    const unregFlush = host.registerAfterFlush((drained) => {
      if (skipNextFlush) {
        skipNextFlush = false;
        return;
      }
      const nextTotal = host.totalFlushed ?? totalDrained;
      const nextFlushes = host.flushCount ?? flushCount;
      const nextNodes = host.getActiveNodeCount?.() ?? activeNodes;
      const nextUs = host.lastFlushUs ?? 0;
      if (
        lastDrained === drained &&
        totalDrained === nextTotal &&
        flushCount === nextFlushes &&
        activeNodes === nextNodes &&
        lastFlushUs === nextUs
      ) {
        return;
      }
      skipNextFlush = true;
      lastDrained = drained;
      totalDrained = nextTotal;
      flushCount = nextFlushes;
      activeNodes = nextNodes;
      lastFlushUs = nextUs;
      vm.set('lastDrained', lastDrained);
      vm.set('totalDrained', totalDrained);
      vm.set('flushCount', flushCount);
      vm.set('activeNodes', activeNodes);
      vm.set('flushTimingText', formatFlushTiming(isNativeNapi, lastFlushUs));
    });
    registerPageCleanup(page, unregFlush);
  }
}

export function onUnloaded(args: XmlNavigatedData): void {
  runPageCleanup(args.page);
}
