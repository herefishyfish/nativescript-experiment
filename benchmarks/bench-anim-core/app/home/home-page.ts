/**
 * Head-to-Head Animation & Stress Benchmark — Side A: `@nativescript/core 9.1` (`ObjectAnimator` / `AnimatorSet`).
 *
 * Implements the exact 5 workloads (`W1_kickoff_60`, `W2_playback_60`, `W3_retarget_40x5`,
 * `W4_stress_150`, `W5_stress_300`) with identical geometry, durations, curves, and native
 * View verification as `benchmarks/bench-anim-next`.
 */
import {
  AbsoluteLayout,
  AnimationPromise,
  Application,
  Color,
  CoreTypes,
  EventData,
  Label,
  Page,
  Screen,
} from '@nativescript/core';

const TAG = 'NS_ANIM_H2H';
const COLOR_TAG = 'NS_COLOR_WALL';
const COLORS = [new Color('#38BDF8'), new Color('#A855F7'), new Color('#10B981')];
const TARGET_BG = new Color('#EC4899');
const WALL_PALETTE_A = [
  new Color('#0EA5E9'),
  new Color('#6366F1'),
  new Color('#8B5CF6'),
  new Color('#EC4899'),
  new Color('#F43F5E'),
  new Color('#F97316'),
];
const WALL_PALETTE_B = [
  new Color('#10B981'),
  new Color('#14B8A6'),
  new Color('#06B6D4'),
  new Color('#3B82F6'),
  new Color('#A855F7'),
  new Color('#F59E0B'),
];
const handler = new android.os.Handler(android.os.Looper.getMainLooper());

function log(msg: string, tag = TAG): void {
  android.util.Log.i(tag, msg);
}
function nowNs(): number {
  return Number(java.lang.System.nanoTime());
}
function post(fn: () => void): void {
  handler.post(new java.lang.Runnable({ run: fn }));
}
function delayMs(ms: number): Promise<void> {
  return new Promise((resolve) => {
    handler.postDelayed(new java.lang.Runnable({ run: resolve }), Math.max(0, Math.round(ms)));
  });
}
function afterNextFrame(): Promise<void> {
  return new Promise((resolve) => {
    android.view.Choreographer.getInstance().postFrameCallback(
      new android.view.Choreographer.FrameCallback({
        doFrame: () => post(resolve),
      }),
    );
  });
}
function percentile(sorted: readonly number[], p: number): number {
  if (sorted.length === 0) return 0;
  const idx = Math.min(sorted.length - 1, Math.max(0, Math.ceil((p / 100) * sorted.length) - 1));
  return sorted[idx];
}

interface FrameStats {
  frames: number;
  fps: number;
  p50Ms: number;
  p95Ms: number;
  p99Ms: number;
  maxMs: number;
  jankFrames: number;
  jankPct: number;
}

function measureWindow(durationMs: number): Promise<FrameStats> {
  return new Promise((resolve) => {
    const ch = android.view.Choreographer.getInstance();
    const intervals: number[] = [];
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
          intervals.push((t - prevNanos) / 1_000_000);
          prevNanos = t;
        }
        const elapsed = t - startNanos;
        if (elapsed >= targetNanos) {
          const sorted = [...intervals].sort((a, b) => a - b);
          const jankFrames = intervals.filter((ms) => ms > 13.5).length;
          const totalMs = Math.max(1, elapsed / 1_000_000);
          resolve({
            frames: intervals.length,
            fps: Number(((intervals.length * 1000) / totalMs).toFixed(1)),
            p50Ms: Number(percentile(sorted, 50).toFixed(2)),
            p95Ms: Number(percentile(sorted, 95).toFixed(2)),
            p99Ms: Number(percentile(sorted, 99).toFixed(2)),
            maxMs: Number((sorted[sorted.length - 1] ?? 0).toFixed(2)),
            jankFrames,
            jankPct: Number((intervals.length > 0 ? (jankFrames * 100) / intervals.length : 0).toFixed(1)),
          });
          return;
        }
        ch.postFrameCallback(cb);
      },
    });
    ch.postFrameCallback(cb);
  });
}

function measureKickoff(work: () => void): Promise<{ syncMs: number; frameMs: number }> {
  return new Promise((resolve) => {
    const t0 = nowNs();
    work();
    const syncNs = nowNs() - t0;
    android.view.Choreographer.getInstance().postFrameCallback(
      new android.view.Choreographer.FrameCallback({
        doFrame: () => {
          const tA = nowNs();
          post(() =>
            resolve({
              syncMs: Number((syncNs / 1e6).toFixed(3)),
              frameMs: Number(((syncNs + (nowNs() - tA)) / 1e6).toFixed(3)),
            }),
          );
        },
      }),
    );
  });
}

function buildGrid(stage: AbsoluteLayout, count: number): Label[] {
  stage.removeChildren();
  const cols = Math.max(6, Math.ceil(Math.sqrt(count * 0.72)));
  const rows = Math.ceil(count / cols);
  const cellW = Math.floor(340 / cols);
  const cellH = Math.max(8, Math.min(28, Math.floor(520 / rows)));
  const w = Math.max(6, cellW - 3);
  const h = Math.max(6, cellH - 3);
  const items: Label[] = new Array(count);
  for (let i = 0; i < count; i++) {
    const lbl = new Label();
    lbl.width = w;
    lbl.height = h;
    lbl.borderRadius = 4;
    lbl.backgroundColor = COLORS[i % COLORS.length];
    AbsoluteLayout.setLeft(lbl, 6 + (i % cols) * cellW);
    AbsoluteLayout.setTop(lbl, 6 + Math.floor(i / cols) * cellH);
    stage.addChild(lbl);
    items[i] = lbl;
  }
  return items;
}

function settleAll(promises: AnimationPromise[]): Promise<void> {
  return Promise.all(promises.map((p) => p.catch(() => {}))).then(() => undefined);
}

function buildTileWall(stage: AbsoluteLayout, cols: number, rows: number, radius: number): Label[] {
  stage.removeChildren();
  const stageW = 360;
  const stageH = 560;
  const tileW = Math.floor(stageW / cols);
  const tileH = Math.floor(stageH / rows);
  const gap = radius > 0 ? 2 : 0;
  const count = cols * rows;
  const items: Label[] = new Array(count);
  for (let i = 0; i < count; i++) {
    const col = i % cols;
    const row = Math.floor(i / cols);
    const lbl = new Label();
    lbl.width = Math.max(4, tileW - gap);
    lbl.height = Math.max(4, tileH - gap);
    if (radius > 0) lbl.borderRadius = radius;
    lbl.backgroundColor = WALL_PALETTE_A[(col + row) % WALL_PALETTE_A.length];
    AbsoluteLayout.setLeft(lbl, col * tileW);
    AbsoluteLayout.setTop(lbl, row * tileH);
    stage.addChild(lbl);
    items[i] = lbl;
  }
  return items;
}

function readNativeBgArgb(lbl: Label): number {
  const nv = lbl.android as any;
  const bg = nv?.getBackground?.();
  if (bg) {
    if (typeof bg.getBackgroundColor === 'function') return Number(bg.getBackgroundColor()) >>> 0;
    if (typeof bg.getColor === 'function') {
      const c = bg.getColor();
      if (typeof c === 'number') return c >>> 0;
      if (c && typeof c.getDefaultColor === 'function') return Number(c.getDefaultColor()) >>> 0;
    }
  }
  const jsColor = lbl.backgroundColor as Color | undefined;
  if (jsColor && typeof jsColor.argb === 'number') return jsColor.argb >>> 0;
  return 0;
}

async function runColorWallSuite(stage: AbsoluteLayout, statusLbl: Label, density: number): Promise<void> {
  let errors = 0;
  const runCase = async (label: string, cols: number, rows: number, radius: number, durationMs: number) => {
    statusLbl.text = `Core 9.1: ${label} (${cols}x${rows})...`;
    const tiles = buildTileWall(stage, cols, rows, radius);
    await afterNextFrame();
    const t0 = nowNs();
    const ps = tiles.map((v, i) => {
      const col = i % cols;
      const row = Math.floor(i / cols);
      return v.animate({
        backgroundColor: WALL_PALETTE_B[(col + row) % WALL_PALETTE_B.length],
        duration: durationMs,
        curve: CoreTypes.AnimationCurve.easeInOut,
      });
    });
    const kickoffMs = Number(((nowNs() - t0) / 1e6).toFixed(3));
    const stats = await measureWindow(durationMs);
    await settleAll(ps);
    const expected0 = WALL_PALETTE_B[0].argb >>> 0;
    const actual0 = readNativeBgArgb(tiles[0]);
    if (actual0 !== expected0) errors++;
    const lastIdx = tiles.length - 1;
    const expectedLast = WALL_PALETTE_B[((lastIdx % cols) + Math.floor(lastIdx / cols)) % WALL_PALETTE_B.length].argb >>> 0;
    const actualLast = readNativeBgArgb(tiles[lastIdx]);
    if (actualLast !== expectedLast) errors++;
    stage.removeChildren();
    await afterNextFrame();
    return { tiles: tiles.length, cols, rows, radius, durationMs, kickoffMs, ...stats };
  };

  // Warmup (untimed 4x4)
  {
    const w = buildTileWall(stage, 4, 4, 0);
    await afterNextFrame();
    await settleAll(w.map((v) => v.animate({ backgroundColor: WALL_PALETTE_B[0], duration: 180 })));
    stage.removeChildren();
    await afterNextFrame();
  }

  const c1 = await runCase('C1_square_120', 10, 12, 0, 800);
  const c2 = await runCase('C2_square_240', 12, 20, 0, 900);
  const c3 = await runCase('C3_rounded_384', 16, 24, 4, 900);

  statusLbl.text = `Core 9.1 Color Wall DONE (errors=${errors})`;
  log(`JSON ${JSON.stringify({ engine: 'core-9.1', density, errors, c1, c2, c3 })}`, COLOR_TAG);
}

let started = false;

export function onLoaded(args: EventData): void {
  if (started) return;
  started = true;
  const page = args.object as Page;
  const stage = page.getViewById('animStage') as AbsoluteLayout;
  const statusLbl = page.getViewById('statusLbl') as Label;
  const density = Screen.mainScreen.scale;

  void (async () => {
    try {
      await afterNextFrame();
      await delayMs(150);

      let colorWallMode = false;
      try {
        const act = Application.android.foregroundActivity || Application.android.startActivity;
        colorWallMode = Boolean(act?.getIntent?.()?.getBooleanExtra?.('color_wall', false));
      } catch {
        colorWallMode = false;
      }
      if (colorWallMode) {
        await runColorWallSuite(stage, statusLbl, density);
        return;
      }

      let errors = 0;
      const checkView = (lbl: Label, expectedTxDp: number, expectedAlpha: number, tolPx = 5) => {
        const nv = lbl.android as android.view.View;
        if (!nv) {
          errors++;
          return;
        }
        const tx = Number(nv.getTranslationX());
        const alpha = Number(nv.getAlpha());
        if (Math.abs(tx - expectedTxDp * density) > tolPx || Math.abs(alpha - expectedAlpha) > 0.08) {
          errors++;
        }
      };

      // Warmup (untimed, 20 views)
      statusLbl.text = 'Core 9.1: Warmup...';
      {
        const warm = buildGrid(stage, 20);
        await afterNextFrame();
        const ps = warm.map((v) =>
          v.animate({
            translate: { x: 20, y: 8 },
            scale: { x: 1.15, y: 1.15 },
            rotate: 30,
            opacity: 0.6,
            duration: 220,
            curve: CoreTypes.AnimationCurve.easeInOut,
          }),
        );
        await settleAll(ps);
        stage.removeChildren();
        await afterNextFrame();
      }

      // W1: Kickoff 60 views x 5 props (syncMs + frameMs)
      statusLbl.text = 'Core 9.1: W1_kickoff_60...';
      let w1: { syncMs: number; frameMs: number };
      {
        const views = buildGrid(stage, 60);
        await afterNextFrame();
        let ps: AnimationPromise[] = [];
        w1 = await measureKickoff(() => {
          ps = views.map((v, i) =>
            v.animate({
              translate: { x: 24 + (i % 10), y: 12 },
              scale: { x: 1.2, y: 1.2 },
              rotate: 45,
              opacity: 0.5,
              backgroundColor: TARGET_BG,
              duration: 450,
              curve: CoreTypes.AnimationCurve.easeInOut,
            }),
          );
        });
        await settleAll(ps);
        checkView(views[0], 24, 0.5);
        checkView(views[59], 24 + (59 % 10), 0.5);
        stage.removeChildren();
        await afterNextFrame();
      }

      // W2: Playback 60 views x 5 props for 750ms
      statusLbl.text = 'Core 9.1: W2_playback_60...';
      let w2: FrameStats & { kickoffMs: number };
      {
        const views = buildGrid(stage, 60);
        await afterNextFrame();
        const t0 = nowNs();
        const ps = views.map((v, i) =>
          v.animate({
            translate: { x: 26 + (i % 10), y: 14 },
            scale: { x: 1.22, y: 1.22 },
            rotate: 60,
            opacity: 0.45,
            backgroundColor: TARGET_BG,
            duration: 750,
            curve: CoreTypes.AnimationCurve.easeInOut,
          }),
        );
        const kickoffMs = Number(((nowNs() - t0) / 1e6).toFixed(3));
        const stats = await measureWindow(750);
        await settleAll(ps);
        checkView(views[0], 26, 0.45);
        checkView(views[59], 26 + (59 % 10), 0.45);
        w2 = { kickoffMs, ...stats };
        stage.removeChildren();
        await afterNextFrame();
      }

      // W3: Mid-flight retarget storm — 40 views x 5 retargets every 75ms
      statusLbl.text = 'Core 9.1: W3_retarget_40x5...';
      let w3: FrameStats & { stormKickoffMs: number };
      {
        const views = buildGrid(stage, 40);
        await afterNextFrame();
        const targets = [36, 4, 44, 10, 28];
        let active: AnimationPromise[] = [];
        let stormKickoffNs = 0;

        const winPromise = measureWindow(680);
        for (let step = 0; step < targets.length; step++) {
          const tx = targets[step];
          const t0 = nowNs();
          for (let i = 0; i < active.length; i++) {
            try {
              active[i].cancel();
            } catch {
              // ignore
            }
          }
          active = views.map((v, i) =>
            v.animate({
              translate: { x: tx + (i % 6), y: (step % 2) * 12 },
              scale: { x: 0.9 + step * 0.06, y: 0.9 + step * 0.06 },
              rotate: step * 25,
              opacity: step === targets.length - 1 ? 0.85 : 0.55,
              duration: 240,
              curve: CoreTypes.AnimationCurve.easeOut,
            }),
          );
          stormKickoffNs += nowNs() - t0;
          if (step < targets.length - 1) {
            await delayMs(75);
          }
        }
        const stats = await winPromise;
        await settleAll(active);
        checkView(views[0], 28, 0.85);
        checkView(views[39], 28 + (39 % 6), 0.85);
        w3 = { stormKickoffMs: Number((stormKickoffNs / 1e6).toFixed(3)), ...stats };
        stage.removeChildren();
        await afterNextFrame();
      }

      // W4: Stress 150 views x 4 props for 800ms
      statusLbl.text = 'Core 9.1: W4_stress_150...';
      let w4: FrameStats & { kickoffMs: number };
      {
        const views = buildGrid(stage, 150);
        await afterNextFrame();
        const t0 = nowNs();
        const ps = views.map((v, i) =>
          v.animate({
            translate: { x: 20 + (i % 10), y: 10 },
            scale: { x: 1.18, y: 1.18 },
            rotate: 90,
            opacity: 0.5,
            duration: 800,
            curve: CoreTypes.AnimationCurve.easeInOut,
          }),
        );
        const kickoffMs = Number(((nowNs() - t0) / 1e6).toFixed(3));
        const stats = await measureWindow(800);
        await settleAll(ps);
        checkView(views[0], 20, 0.5);
        checkView(views[149], 20 + (149 % 10), 0.5);
        w4 = { kickoffMs, ...stats };
        stage.removeChildren();
        await afterNextFrame();
      }

      // W5: Extreme stress 300 views x 4 props for 900ms
      statusLbl.text = 'Core 9.1: W5_stress_300...';
      let w5: FrameStats & { kickoffMs: number };
      {
        const views = buildGrid(stage, 300);
        await afterNextFrame();
        const t0 = nowNs();
        const ps = views.map((v, i) =>
          v.animate({
            translate: { x: 18 + (i % 8), y: 8 },
            scale: { x: 1.15, y: 1.15 },
            rotate: 120,
            opacity: 0.55,
            duration: 900,
            curve: CoreTypes.AnimationCurve.easeInOut,
          }),
        );
        const kickoffMs = Number(((nowNs() - t0) / 1e6).toFixed(3));
        const stats = await measureWindow(900);
        await settleAll(ps);
        checkView(views[0], 18, 0.55);
        checkView(views[299], 18 + (299 % 8), 0.55);
        w5 = { kickoffMs, ...stats };
        stage.removeChildren();
        await afterNextFrame();
      }

      const payload = {
        engine: 'core-9.1',
        density,
        errors,
        w1,
        w2,
        w3,
        w4,
        w5,
      };
      statusLbl.text = `Core 9.1 DONE (errors=${errors})`;
      log(`JSON ${JSON.stringify(payload)}`);
    } catch (err) {
      const msg = err instanceof Error ? `${err.message} ${err.stack ?? ''}` : String(err);
      log(`ERROR ${msg}`);
    }
  })();
}
