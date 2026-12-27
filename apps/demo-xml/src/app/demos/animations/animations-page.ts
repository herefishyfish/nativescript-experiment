import type { NodeId } from '@ns-experiment/kernel';
import {
  AnimationEngine,
  applyAnimatedValues,
  type AnimationHandle,
} from '@ns-experiment/widget-animations';
import { fromObject, type NsXmlHostContext, type XmlNavigatedData } from '@ns-experiment/xml';
import {
  goBackFromEvent,
  registerPageCleanup,
  runPageCleanup,
} from '../../shared/page-helpers.js';

type DemoAnimMode = 'js' | 'native';

const MODE_OPTIONS: readonly { label: string; value: DemoAnimMode }[] = [
  { label: 'Deterministic JS Step', value: 'js' },
  { label: 'Native NSA1 Program', value: 'native' },
];

export const onBack = goBackFromEvent;

export function onNavigatingTo(args: XmlNavigatedData): void {
  const { page } = args;
  const host = page.host?.kernel ? (page.host as NsXmlHostContext) : null;

  let engineMode: DemoAnimMode = 'js';
  let engine: AnimationEngine<NodeId> | null = host
    ? new AnimationEngine<NodeId>(host.kernel, { mode: engineMode })
    : null;
  const trackedHandles = new Set<AnimationHandle<NodeId>>();
  let clockMs = 0;
  let runCount = 0;
  let lastAction = 'Idle • Ready to run spring, timing, or choreo batch';

  const trackHandle = (handle: AnimationHandle<NodeId>): void => {
    trackedHandles.add(handle);
    void handle.finished.then(() => {
      trackedHandles.delete(handle);
    });
  };

  const getTargetIds = (): [NodeId, NodeId, NodeId] | null => {
    const a = page.getViewById('anim-box-a');
    const b = page.getViewById('anim-box-b');
    const c = page.getViewById('anim-box-c');
    if (!a || !b || !c) return null;
    return [a.id, b.id, c.id];
  };

  const formatNodeLine = (label: string, nodeId: NodeId | null): string => {
    if (!engine || nodeId === null) return `${label}: tx=0 ty=0 scale=1.00 rot=0° α=1.00`;
    const tx = engine.getLiveValue(nodeId, 'translateX') ?? 0;
    const ty = engine.getLiveValue(nodeId, 'translateY') ?? 0;
    const sc = engine.getLiveValue(nodeId, 'scaleX') ?? 1;
    const rot = engine.getLiveValue(nodeId, 'rotate') ?? 0;
    const op = engine.getLiveValue(nodeId, 'opacity') ?? 1;
    return `${label}: tx=${tx.toFixed(1)} ty=${ty.toFixed(1)} scale=${sc.toFixed(2)} rot=${Math.round(rot)}° α=${op.toFixed(2)}`;
  };

  const syncReadout = (): void => {
    const ids = getTargetIds();
    vm.set('summary', `Mode: ${engineMode}  •  ${lastAction}`);
    vm.set('activeRunsText', `${engine?.activeCount ?? 0} / ${runCount}`);
    vm.set('clockText', `${clockMs} ms`);
    vm.set('boxATracks', formatNodeLine('Box A', ids?.[0] ?? null));
    vm.set('boxBTracks', formatNodeLine('Box B', ids?.[1] ?? null));
    vm.set('boxCTracks', formatNodeLine('Box C', ids?.[2] ?? null));
    host?.flush();
  };

  const rebuildEngine = (mode: DemoAnimMode): void => {
    engine?.cancelAll();
    engine?.stopFrameLoop();
    trackedHandles.clear();
    engineMode = mode;
    engine = host ? new AnimationEngine<NodeId>(host.kernel, { mode }) : null;
  };

  const resetAllValues = (): void => {
    engine?.cancelAll();
    trackedHandles.clear();
    clockMs = 0;
    const ids = getTargetIds();
    if (host && ids) {
      const identity = {
        translateX: 0,
        translateY: 0,
        scaleX: 1,
        scaleY: 1,
        rotate: 0,
        opacity: 1,
      };
      for (const id of ids) {
        applyAnimatedValues(host.kernel, id, identity);
      }
      if (engine) {
        rebuildEngine(engineMode);
      }
    }
    lastAction = 'Reset all targets to identity transform & opacity 1.0';
    syncReadout();
  };

  const vm = fromObject({
    engineMode,
    modeOptions: MODE_OPTIONS,
    summary: `Mode: ${engineMode}  •  ${lastAction}`,
    activeRunsText: '0 / 0',
    clockText: '0 ms',
    boxATracks: 'Box A: tx=0.0 ty=0.0 scale=1.00 rot=0° α=1.00',
    boxBTracks: 'Box B: tx=0.0 ty=0.0 scale=1.00 rot=0° α=1.00',
    boxCTracks: 'Box C: tx=0.0 ty=0.0 scale=1.00 rot=0° α=1.00',
    setEngineMode(next: DemoAnimMode): void {
      rebuildEngine(next);
      vm.set('engineMode', next);
      lastAction =
        next === 'native'
          ? 'Switched to Native NSA1 binary SAB offload (0x68)'
          : 'Switched to Deterministic JS stepper (0x67 / 0x61)';
      syncReadout();
    },
    runSpring(): void {
      const ids = getTargetIds();
      if (!engine || !ids) return;
      runCount += 1;
      const handle = engine.animate(ids[0], {
        kind: 'spring',
        from: { translateX: 0, scaleX: 1, scaleY: 1 },
        to: { translateX: 24, scaleX: 1.2, scaleY: 1.2 },
        stiffness: 220,
        damping: 16,
      });
      trackHandle(handle);
      if (engineMode === 'js') {
        engine.tick(120);
        clockMs += 120;
      }
      lastAction = 'Spring bounce on Box A (stiffness=220, damping=16)';
      syncReadout();
    },
    runTiming(): void {
      const ids = getTargetIds();
      if (!engine || !ids) return;
      runCount += 1;
      const handle = engine.animate(ids[1], {
        kind: 'timing',
        durationMs: 320,
        curve: 'easeInOut',
        from: { opacity: 1, rotate: 0, translateY: 0 },
        to: { opacity: 0.35, rotate: 45, translateY: -12 },
      });
      trackHandle(handle);
      if (engineMode === 'js') {
        engine.tick(160);
        clockMs += 160;
      }
      lastAction = 'Timing easeInOut on Box B (320ms fade + rotate)';
      syncReadout();
    },
    runStagger(): void {
      const ids = getTargetIds();
      if (!engine || !ids) return;
      runCount += 1;
      const timeline = engine.stagger(60, [
        {
          nodeId: ids[0],
          spec: { kind: 'timing', durationMs: 240, curve: 'easeOut', to: { translateY: -14, scaleX: 1.15, scaleY: 1.15 } },
        },
        {
          nodeId: ids[1],
          spec: { kind: 'timing', durationMs: 240, curve: 'easeOut', to: { translateY: -14, opacity: 0.7 } },
        },
        {
          nodeId: ids[2],
          spec: { kind: 'timing', durationMs: 240, curve: 'easeOut', to: { translateY: -14, rotate: 30 } },
        },
      ]);
      for (const h of timeline.handles) trackHandle(h);
      if (engineMode === 'js') {
        engine.tick(150);
        clockMs += 150;
      }
      lastAction = 'Stagger batch (60ms offset) across A → B → C';
      syncReadout();
    },
    runParallel(): void {
      const ids = getTargetIds();
      if (!engine || !ids) return;
      runCount += 1;
      const timeline = engine.parallel([
        {
          nodeId: ids[0],
          spec: { kind: 'spring', to: { scaleX: 1.25, scaleY: 1.25 }, stiffness: 200, damping: 18 },
        },
        {
          nodeId: ids[1],
          spec: { kind: 'timing', durationMs: 300, curve: 'easeInOut', to: { opacity: 0.5, rotate: -30 } },
        },
        {
          nodeId: ids[2],
          spec: { kind: 'timing', durationMs: 300, curve: 'easeOut', to: { translateX: -16, scaleX: 0.85, scaleY: 0.85 } },
        },
      ]);
      for (const h of timeline.handles) trackHandle(h);
      if (engineMode === 'js') {
        engine.tick(150);
        clockMs += 150;
      }
      lastAction = 'Parallel choreography across 3 target boxes';
      syncReadout();
    },
    stepTimeline(): void {
      if (!engine) return;
      engine.tick(100);
      clockMs += 100;
      lastAction = `Stepped deterministic clock +100ms (t=${clockMs}ms)`;
      syncReadout();
    },
    finishAll(): void {
      for (const h of [...trackedHandles]) {
        h.finish();
      }
      trackedHandles.clear();
      lastAction = 'Finished all active animations to final targets';
      syncReadout();
    },
    resetTargets(): void {
      resetAllValues();
    },
  });

  page.bindingContext = vm;
  syncReadout();

  registerPageCleanup(page, () => {
    engine?.cancelAll();
    engine?.stopFrameLoop();
    engine = null;
  });
}

export function onUnloaded(args: XmlNavigatedData): void {
  runPageCleanup(args.page);
}
