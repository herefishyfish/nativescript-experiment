import {
  fromObject,
  type NsLayoutBenchmarkResult,
  type XmlNavigatedData,
} from '@ns-experiment/xml';
import { goBackFromEvent } from '../../shared/page-helpers.js';

const PRESETS = [50, 200, 500] as const;

function formatBenchmarkMetrics(r: NsLayoutBenchmarkResult | null): {
  primaryTitle: string;
  elapsedText: string;
  throughputText: string;
  sabText: string;
  napiText: string;
  jsComparisonText: string;
} {
  if (!r) {
    return {
      primaryTitle: 'BUILD + MASONKIT LAYOUT + SAB FLUSH',
      elapsedText: 'Tap a preset',
      throughputText: '—',
      sabText: 'Ready to run benchmark',
      napiText: 'C11 N-API ns_kernel_flush: waiting...',
      jsComparisonText: 'Single-call SAB batching enabled',
    };
  }
  const hasNapi = r.napiElapsedMs !== null && r.napiElapsedMs !== undefined;
  const ms = r.napiElapsedMs ?? r.jsElapsedMs;
  const cmds = r.napiDrained > 0 ? r.napiDrained : r.sabCommands;
  return {
    primaryTitle: hasNapi
      ? 'C11 N-API + RUST MASONKIT LAYOUT & FLUSH'
      : 'BUILD + MASONKIT LAYOUT + SAB FLUSH',
    elapsedText: ms < 1 ? `${Math.round(ms * 1000)} µs` : `${ms.toFixed(2)} ms`,
    throughputText: `${Math.round(cmds / Math.max(0.01, ms)).toLocaleString()} cmds/ms`,
    sabText: `${r.sabCommands} SAB commands (${r.nodeCount} nodes)`,
    napiText: hasNapi
      ? `Rust MasonKit N-API flush: ${r.napiElapsedMs!.toFixed(2)} ms (${r.napiDrained} cmds)`
      : 'C11 N-API ns_kernel_flush: JS fallback mode',
    jsComparisonText: `JS reference layout: ${r.jsElapsedMs.toFixed(2)} ms  •  UI backend: ${r.isNativeUiBackend ? 'Native N-API' : 'JS'}`,
  };
}

export const onBack = goBackFromEvent;

export function onNavigatingTo(args: XmlNavigatedData): void {
  const host = args.page.host;
  let selectedNodes = 50;
  let runCount = 0;

  const runPreset = (nodeCount: number): void => {
    selectedNodes = nodeCount;
    vm.set('selectedNodes', nodeCount);
    if (!host?.runLayoutBenchmark) return;
    const metrics = host.runLayoutBenchmark(nodeCount);
    runCount += 1;
    const formatted = formatBenchmarkMetrics(metrics);
    vm.set('runCount', runCount);
    vm.set('primaryTitle', formatted.primaryTitle);
    vm.set('elapsedText', formatted.elapsedText);
    vm.set('throughputText', formatted.throughputText);
    vm.set('sabText', formatted.sabText);
    vm.set('napiText', formatted.napiText);
    vm.set('jsComparisonText', formatted.jsComparisonText);
  };

  const initialMetrics = formatBenchmarkMetrics(null);
  const vm = fromObject({
    presets: PRESETS,
    selectedNodes,
    runCount,
    ...initialMetrics,
    runPreset,
  });

  args.page.bindingContext = vm;
  runPreset(50);
}
