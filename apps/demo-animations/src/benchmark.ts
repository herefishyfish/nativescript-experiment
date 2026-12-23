/**
 * Real-device Android Choreographer benchmark suite for `@ns-experiment/widget-animations`.
 *
 * Follows `benchmark-checklist` discipline:
 *   - Real attached, visible Android Views inside a 220dp stage so RenderThread composites them.
 *   - Discards 1 warmup round, then alternates sides (A, B, C, A, B, C, ...) across multiple trials.
 *   - Verifies native View state after every run (`errors === 0`, work actually happened).
 *   - Measures both `Choreographer` frame-to-frame deltas (`frameTimeNanos`) and JS CPU time (`nanoTime`).
 */
import { TransformProp } from '@ns-experiment/kernel';
import type { Kernel } from '@ns-experiment/kernel';
import type { AnimationEngine } from '@ns-experiment/widget-animations';
import {
  assertTrue,
  delayMs,
  type AndroidAnimRuntime,
} from './android-helpers.js';

declare const android: any;
declare const java: any;

export const ANIM_BENCH_TAG = 'NS_ANIM_BENCH';

export interface BenchEnv {
  readonly runtime: AndroidAnimRuntime;
  readonly density: number;
  readonly kernel: Kernel;
  readonly engine: AnimationEngine<number>;
  readonly arena: any; // android.view.ViewGroup (visible benchmark stage)
  readonly onProgress?: (line: string) => void;
}

interface FrameSampleStats {
  readonly frames: number;
  readonly durationMs: number;
  readonly fps: number;
  readonly p50Ms: number;
  readonly p95Ms: number;
  readonly p99Ms: number;
  readonly maxMs: number;
  readonly jankFrames: number;
  readonly jankPct: number;
  readonly jsCallbackAvgMs: number;
  readonly jsCallbackP95Ms: number;
}

interface BenchNode {
  readonly nodeId: number;
  readonly view: any;
}

function nowNs(): number {
  return Number(java.lang.System.nanoTime());
}

function percentile(sorted: readonly number[], p: number): number {
  if (sorted.length === 0) return 0;
  const idx = Math.min(sorted.length - 1, Math.max(0, Math.ceil((p / 100) * sorted.length) - 1));
  return sorted[idx]!;
}

function median(values: readonly number[]): number {
  if (values.length === 0) return 0;
  const sorted = [...values].sort((a, b) => a - b);
  const mid = Math.floor(sorted.length / 2);
  return sorted.length % 2 === 1 ? sorted[mid]! : (sorted[mid - 1]! + sorted[mid]!) / 2;
}

function summarize(values: readonly number[]) {
  const sorted = [...values].sort((a, b) => a - b);
  return {
    n: values.length,
    median: Number(median(values).toFixed(3)),
    min: Number((sorted[0] ?? 0).toFixed(3)),
    max: Number((sorted[sorted.length - 1] ?? 0).toFixed(3)),
  };
}

function createBenchGrid(env: BenchEnv, count: number): BenchNode[] {
  const nodes: BenchNode[] = [];
  const cols = Math.max(4, Math.ceil(Math.sqrt(count * 1.6)));
  const cellW = Math.max(8, Math.floor(320 / cols));
  const cellH = Math.max(8, Math.min(20, Math.floor(190 / Math.ceil(count / cols))));
  const wPx = Math.round((cellW - 2) * env.density);
  const hPx = Math.round((cellH - 2) * env.density);

  for (let i = 0; i < count; i++) {
    const nodeId = env.kernel.createNode(0xa0, 1); // VIEW, STANDARD
    const rgba = i % 3 === 0 ? 0x38bdf8ff : i % 3 === 1 ? 0xa855f7ff : 0x10b981ff;
    env.kernel.setHostBgColor(nodeId, rgba);
    nodes.push({ nodeId, view: null });
  }
  env.kernel.flush();

  for (let i = 0; i < count; i++) {
    const n = nodes[i]!;
    const view = env.runtime.getNativeView(n.nodeId);
    assertTrue('bench.view', view != null, `nodeId=${n.nodeId}`);
    const col = i % cols;
    const row = Math.floor(i / cols);
    const lp = new android.widget.FrameLayout.LayoutParams(wPx, hPx);
    lp.leftMargin = Math.round((col * cellW + 4) * env.density);
    lp.topMargin = Math.round((row * cellH + 4) * env.density);
    env.arena.addView(view, lp);
    (n as { view: any }).view = view;
  }
  return nodes;
}

function destroyBenchGrid(env: BenchEnv, nodes: readonly BenchNode[]): void {
  for (let i = 0; i < nodes.length; i++) {
    const n = nodes[i]!;
    try {
      const p = n.view?.getParent?.();
      if (p != null) p.removeView(n.view);
    } catch {
      // ignore
    }
    env.kernel.destroyNode(n.nodeId);
  }
  env.kernel.flush();
}

/**
 * Sample live Choreographer frame intervals while an animation workload runs for `durationMs`.
 * Optionally invokes `onFrameStep(progress01)` inside the frame callback (for JS-driven baselines).
 */
function measureChoreographerWindow(
  durationMs: number,
  onFrameStep?: (progress01: number) => void,
): Promise<FrameSampleStats> {
  return new Promise((resolve) => {
    const choreographer = android.view.Choreographer.getInstance();
    const intervalsMs: number[] = [];
    const jsStepMs: number[] = [];
    let startNanos = 0;
    let prevNanos = 0;
    const targetNanos = durationMs * 1_000_000;

    const cb = new android.view.Choreographer.FrameCallback({
      doFrame(frameTimeNanos: number) {
        const t = Number(frameTimeNanos);
        if (startNanos === 0) {
          startNanos = t;
          prevNanos = t;
        } else {
          intervalsMs.push((t - prevNanos) / 1_000_000);
          prevNanos = t;
        }
        const elapsedNanos = t - startNanos;
        const progress = Math.min(1, elapsedNanos / targetNanos);
        if (onFrameStep) {
          const s0 = nowNs();
          onFrameStep(progress);
          jsStepMs.push((nowNs() - s0) / 1_000_000);
        }
        if (elapsedNanos >= targetNanos) {
          const sortedInt = [...intervalsMs].sort((a, b) => a - b);
          const sortedJs = [...jsStepMs].sort((a, b) => a - b);
          // 90Hz frame budget = 11.11ms; treat > 13.5ms as a missed/janky frame
          const jankFrames = intervalsMs.filter((ms) => ms > 13.5).length;
          const totalMs = Math.max(1, elapsedNanos / 1_000_000);
          const jsAvg =
            jsStepMs.length > 0
              ? jsStepMs.reduce((a, b) => a + b, 0) / jsStepMs.length
              : 0;
          resolve({
            frames: intervalsMs.length,
            durationMs: Number(totalMs.toFixed(1)),
            fps: Number(((intervalsMs.length * 1000) / totalMs).toFixed(1)),
            p50Ms: Number(percentile(sortedInt, 50).toFixed(2)),
            p95Ms: Number(percentile(sortedInt, 95).toFixed(2)),
            p99Ms: Number(percentile(sortedInt, 99).toFixed(2)),
            maxMs: Number((sortedInt[sortedInt.length - 1] ?? 0).toFixed(2)),
            jankFrames,
            jankPct: Number(
              (intervalsMs.length > 0 ? (jankFrames * 100) / intervalsMs.length : 0).toFixed(1),
            ),
            jsCallbackAvgMs: Number(jsAvg.toFixed(3)),
            jsCallbackP95Ms: Number(percentile(sortedJs, 95).toFixed(3)),
          });
          return;
        }
        choreographer.postFrameCallback(cb);
      },
    });
    choreographer.postFrameCallback(cb);
  });
}

/* =========================================================================
 * B1: Submit Throughput — 100 nodes x 4 props (1 warmup + 7 alternating runs)
 * ========================================================================= */
async function runBench1SubmitThroughput(env: BenchEnv) {
  const count = 100;
  const rounds = 7;
  const nodes = createBenchGrid(env, count);
  const sabBatchedMs: number[] = [];
  const sabUnbatchedMs: number[] = [];
  const directJniMs: number[] = [];
  let errors = 0;

  try {
    await delayMs(80);
    for (let r = -1; r < rounds; r++) {
      const targetX = r % 2 === 0 ? 40 : 12;

      // Side A: SAB-Batched (100 NSA1 submits + 1 flush)
      const tA0 = nowNs();
      const hA = nodes.map((n, i) =>
        env.engine.animate(n.nodeId, {
          kind: 'timing',
          durationMs: 400,
          from: { translateX: 0, translateY: 0, scaleX: 1, opacity: 1 },
          to: { translateX: targetX + (i % 8), translateY: 8, scaleX: 1.15, opacity: 0.6 },
        }),
      );
      env.kernel.flush();
      const elapsedA = (nowNs() - tA0) / 1_000_000;
      for (const h of hA) h.cancel({ commit: false });
      env.kernel.flush();

      // Side B: SAB-Unbatched (100 NSA1 submits + 100 flushes)
      const tB0 = nowNs();
      const hB = [];
      for (let i = 0; i < count; i++) {
        hB.push(
          env.engine.animate(nodes[i]!.nodeId, {
            kind: 'timing',
            durationMs: 400,
            from: { translateX: 0, translateY: 0, scaleX: 1, opacity: 1 },
            to: { translateX: targetX + (i % 8), translateY: 8, scaleX: 1.15, opacity: 0.6 },
          }),
        );
        env.kernel.flush();
      }
      const elapsedB = (nowNs() - tB0) / 1_000_000;
      for (const h of hB) h.cancel({ commit: false });
      env.kernel.flush();

      // Side C: Direct V8->JNI View setters (400 JNI calls)
      const tC0 = nowNs();
      const px = targetX * env.density;
      for (let i = 0; i < count; i++) {
        const v = nodes[i]!.view;
        v.setTranslationX(px + (i % 8));
        v.setTranslationY(8 * env.density);
        v.setScaleX(1.15);
        v.setAlpha(0.6);
      }
      const elapsedC = (nowNs() - tC0) / 1_000_000;

      // Verify work actually applied on last node
      const checkTx = Number(nodes[count - 1]!.view.getTranslationX());
      if (Math.abs(checkTx - (px + ((count - 1) % 8))) > 2) errors++;

      if (r >= 0) {
        sabBatchedMs.push(elapsedA);
        sabUnbatchedMs.push(elapsedB);
        directJniMs.push(elapsedC);
      }
      await delayMs(40);
    }
  } finally {
    destroyBenchGrid(env, nodes);
  }

  return {
    name: 'B1_submit_100x4',
    nodes: count,
    rounds,
    errors,
    sabBatchedMs: summarize(sabBatchedMs),
    sabUnbatchedMs: summarize(sabUnbatchedMs),
    directJniMs: summarize(directJniMs),
  };
}

/* =========================================================================
 * B2: 90Hz Live Playback — Native NSA1 vs JS-SAB vs JS-JNI (60 views, 800ms)
 * ========================================================================= */
async function runBench2PlaybackComparison(env: BenchEnv) {
  const count = 60;
  const durationMs = 800;
  const rounds = 5;
  const nodes = createBenchGrid(env, count);
  const nativeRuns: FrameSampleStats[] = [];
  const jsSabRuns: FrameSampleStats[] = [];
  const jsJniRuns: FrameSampleStats[] = [];
  let errors = 0;

  try {
    await delayMs(100);
    for (let r = -1; r < rounds; r++) {
      // Side A: Native NSA1 Choreographer (1 batch submit, 0 JS frames during playback)
      const handles = nodes.map((n, i) =>
        env.engine.animate(n.nodeId, {
          kind: 'timing',
          durationMs,
          curve: 'easeInOut',
          from: { translateX: 0, translateY: 0, scaleX: 1, opacity: 1 },
          to: { translateX: 28 + (i % 12), translateY: 14, scaleX: 1.2, opacity: 0.45 },
        }),
      );
      env.kernel.flush();
      const statA = await measureChoreographerWindow(durationMs);
      await Promise.all(handles.map((h) => h.finished));
      const aTx = Number(nodes[0]!.view.getTranslationX());
      if (Math.abs(aTx - 28 * env.density) > 4) errors++;
      await delayMs(60);

      // Side B: JS Per-Frame -> SAB 0x67 + 1 flush/frame
      const statB = await measureChoreographerWindow(durationMs, (p) => {
        for (let i = 0; i < count; i++) {
          const nid = nodes[i]!.nodeId;
          env.kernel.setHostTransform(nid, TransformProp.TRANSLATE_X, (28 + (i % 12)) * p);
          env.kernel.setHostTransform(nid, TransformProp.TRANSLATE_Y, 14 * p);
          env.kernel.setHostTransform(nid, TransformProp.SCALE_X, 1 + 0.2 * p);
          env.kernel.setHostOpacity(nid, 1 - 0.55 * p);
        }
        env.kernel.flush();
      });
      const bTx = Number(nodes[0]!.view.getTranslationX());
      if (Math.abs(bTx - 28 * env.density) > 4) errors++;
      await delayMs(60);

      // Side C: JS Per-Frame -> Direct V8 JNI View setters (240 JNI calls/frame)
      const statC = await measureChoreographerWindow(durationMs, (p) => {
        for (let i = 0; i < count; i++) {
          const v = nodes[i]!.view;
          v.setTranslationX((28 + (i % 12)) * p * env.density);
          v.setTranslationY(14 * p * env.density);
          v.setScaleX(1 + 0.2 * p);
          v.setAlpha(1 - 0.55 * p);
        }
      });
      const cTx = Number(nodes[0]!.view.getTranslationX());
      if (Math.abs(cTx - 28 * env.density) > 4) errors++;
      await delayMs(60);

      if (r >= 0) {
        nativeRuns.push(statA);
        jsSabRuns.push(statB);
        jsJniRuns.push(statC);
      }
    }
  } finally {
    destroyBenchGrid(env, nodes);
  }

  const agg = (runs: readonly FrameSampleStats[]) => ({
    fps: summarize(runs.map((x) => x.fps)),
    p50Ms: summarize(runs.map((x) => x.p50Ms)),
    p95Ms: summarize(runs.map((x) => x.p95Ms)),
    p99Ms: summarize(runs.map((x) => x.p99Ms)),
    jankPct: summarize(runs.map((x) => x.jankPct)),
    jsCallbackAvgMs: summarize(runs.map((x) => x.jsCallbackAvgMs)),
    jsCallbackP95Ms: summarize(runs.map((x) => x.jsCallbackP95Ms)),
  });

  return {
    name: 'B2_playback_60x4',
    nodes: count,
    durationMs,
    rounds,
    errors,
    nativeNsa1: agg(nativeRuns),
    jsPerFrameSab: agg(jsSabRuns),
    jsPerFrameJni: agg(jsJniRuns),
  };
}

/* =========================================================================
 * B3: Native NSA1 Concurrency Scaling (20 / 60 / 120 / 200 visible views)
 * ========================================================================= */
async function runBench3ConcurrencyScaling(env: BenchEnv) {
  const levels = [20, 60, 120, 200];
  const durationMs = 750;
  const rounds = 4;
  const byLevel: Record<number, { submitMs: number[]; stats: FrameSampleStats[] }> = {};
  for (const lvl of levels) byLevel[lvl] = { submitMs: [], stats: [] };
  let errors = 0;

  for (let r = -1; r < rounds; r++) {
    for (const count of levels) {
      const nodes = createBenchGrid(env, count);
      try {
        await delayMs(50);
        const t0 = nowNs();
        const handles = nodes.map((n, i) =>
          env.engine.animate(n.nodeId, {
            kind: i % 2 === 0 ? 'timing' : 'spring',
            ...(i % 2 === 0
              ? { durationMs, curve: 'easeInOut' as const }
              : { stiffness: 220, damping: 18 }),
            from: { translateX: 0, translateY: 0, scaleX: 0.85, opacity: 0.4 },
            to: { translateX: 24 + (i % 10), translateY: 10, scaleX: 1.15, opacity: 1.0 },
          }),
        );
        env.kernel.flush();
        const subMs = (nowNs() - t0) / 1_000_000;
        const frameStat = await measureChoreographerWindow(durationMs);
        await Promise.all(handles.map((h) => h.finished));

        // Verify last view actually settled near target
        const lastIdx = count - 1;
        const expectedPx = (24 + (lastIdx % 10)) * env.density;
        const actualPx = Number(nodes[lastIdx]!.view.getTranslationX());
        if (Math.abs(actualPx - expectedPx) > 6) errors++;

        if (r >= 0) {
          byLevel[count]!.submitMs.push(subMs);
          byLevel[count]!.stats.push(frameStat);
        }
      } finally {
        destroyBenchGrid(env, nodes);
      }
      await delayMs(40);
    }
  }

  return {
    name: 'B3_concurrency_scaling',
    durationMs,
    rounds,
    errors,
    levels: levels.map((count) => {
      const entry = byLevel[count]!;
      return {
        nodes: count,
        submitMs: summarize(entry.submitMs),
        fps: summarize(entry.stats.map((s) => s.fps)),
        p50Ms: summarize(entry.stats.map((s) => s.p50Ms)),
        p95Ms: summarize(entry.stats.map((s) => s.p95Ms)),
        p99Ms: summarize(entry.stats.map((s) => s.p99Ms)),
        jankPct: summarize(entry.stats.map((s) => s.jankPct)),
      };
    }),
  };
}

export async function runAnimationBenchmarks(env: BenchEnv): Promise<Record<string, unknown>> {
  const log = (msg: string) => {
    android.util.Log.i(ANIM_BENCH_TAG, msg);
    env.onProgress?.(msg);
  };

  log('START Pixel 7 Animation Engine Benchmark Suite (warmup + alternating A/B/C runs)');
  const b1 = await runBench1SubmitThroughput(env);
  log(`B1_DONE ${JSON.stringify(b1)}`);

  const b2 = await runBench2PlaybackComparison(env);
  log(`B2_DONE ${JSON.stringify(b2)}`);

  const b3 = await runBench3ConcurrencyScaling(env);
  log(`B3_DONE ${JSON.stringify(b3)}`);

  const report = {
    density: env.density,
    b1,
    b2,
    b3,
    totalErrors: b1.errors + b2.errors + b3.errors,
  };
  log(`JSON ${JSON.stringify(report)}`);
  return report;
}
