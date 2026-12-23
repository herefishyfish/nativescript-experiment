#!/usr/bin/env node
/**
 * Interleaved Pixel 7 Release Benchmark: Full-Screen Tile Background Color Shift Wall
 *   Side A: `@nativescript/core 9.1` (ValueAnimator + ArgbEvaluator + JS onAnimationUpdate)
 *   Side B: `@ns-experiment` (SAB "NSA1" + native Kotlin Choreographer lerpRgba)
 *
 * Workloads (filling full 360 x 560 dp stage edge-to-edge):
 *   C1: 120 square tiles  (10x12, 800ms)
 *   C2: 240 square tiles  (12x20, 900ms)
 *   C3: 384 rounded tiles (16x24, borderRadius=4, 900ms)
 *
 * Usage:
 *   node benchmarks/run-color-wall-pixel7.mjs <adb-serial> [rounds=3]
 */
import { execFileSync } from 'node:child_process';
import { existsSync, mkdirSync, writeFileSync } from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const repoRoot = path.resolve(__dirname, '..');

const DEVICE = process.argv[2] || process.env.ANDROID_SERIAL || '';
const ROUNDS = Number(process.argv[3] || 3);
if (!DEVICE) {
  console.error('Usage: node benchmarks/run-color-wall-pixel7.mjs <adb-serial> [rounds=3]');
  process.exit(1);
}

const SIDES = {
  core: {
    label: '@nativescript/core 9.1',
    expectedEngine: 'core-9.1',
    pkg: 'org.nativescript.benchanimcore',
    activity: 'org.nativescript.benchanimcore/com.tns.NativeScriptActivity',
    apk: path.join(repoRoot, 'benchmarks', 'bench-anim-core', 'platforms', 'android', 'app', 'build', 'outputs', 'apk', 'release', 'app-release.apk'),
  },
  next: {
    label: '@ns-experiment (NSA1 SAB)',
    expectedEngine: 'ns-experiment-nsa1',
    pkg: 'org.nativescript.experiment.benchanimnext',
    activity: 'org.nativescript.experiment.benchanimnext/org.nativescript.experiment.NsExperimentMainActivity',
    apk: path.join(repoRoot, 'benchmarks', 'bench-anim-next', 'platforms', 'android', 'app', 'build', 'outputs', 'apk', 'release', 'app-release.apk'),
  },
};

function adb(args, allowFail = false) {
  try {
    return execFileSync('adb', ['-s', DEVICE, ...args], {
      encoding: 'utf8',
      stdio: ['ignore', 'pipe', 'pipe'],
    });
  } catch (err) {
    if (allowFail) return String(err.stdout || '') + String(err.stderr || '');
    throw err;
  }
}

function sleepMs(ms) {
  Atomics.wait(new Int32Array(new SharedArrayBuffer(4)), 0, 0, ms);
}

function median(xs) {
  const s = [...xs].sort((a, b) => a - b);
  const m = Math.floor(s.length / 2);
  return s.length % 2 === 1 ? s[m] : (s[m - 1] + s[m]) / 2;
}

function stats(xs) {
  const s = [...xs].sort((a, b) => a - b);
  return {
    n: xs.length,
    median: Number(median(xs).toFixed(3)),
    min: Number((s[0] ?? 0).toFixed(3)),
    max: Number((s[s.length - 1] ?? 0).toFixed(3)),
  };
}

function parseGfxInfo(raw) {
  const get = (re) => {
    const m = re.exec(raw);
    return m ? Number(m[1]) : 0;
  };
  return {
    totalFrames: get(/Total frames rendered:\s*(\d+)/),
    jankyFrames: get(/Janky frames:\s*(\d+)/),
    jankyPct: get(/Janky frames:\s*\d+\s*\(([0-9.]+)%\)/),
    p50Ms: get(/50th percentile:\s*(\d+)ms/),
    p90Ms: get(/90th percentile:\s*(\d+)ms/),
    p95Ms: get(/95th percentile:\s*(\d+)ms/),
    p99Ms: get(/99th percentile:\s*(\d+)ms/),
    gpuP50Ms: get(/50th gpu percentile:\s*(\d+)ms/),
    gpuP95Ms: get(/95th gpu percentile:\s*(\d+)ms/),
    slowUiThread: get(/Number Slow UI thread:\s*(\d+)/),
    missedVsync: get(/Number Missed Vsync:\s*(\d+)/),
  };
}

function readTelemetry() {
  const model = adb(['shell', 'getprop', 'ro.product.model'], true).trim();
  const androidVer = adb(['shell', 'getprop', 'ro.build.version.release'], true).trim();
  const abi = adb(['shell', 'getprop', 'ro.product.cpu.abi'], true).trim();
  const loadavg = adb(['shell', 'cat', '/proc/loadavg'], true).trim();
  const battery = adb(['shell', 'dumpsys', 'battery'], true);
  const tempMatch = /temperature:\s*(\d+)/.exec(battery);
  return {
    model,
    androidVer,
    abi,
    loadavg,
    batteryTempC: tempMatch ? Number(tempMatch[1]) / 10 : null,
  };
}

for (const [key, s] of Object.entries(SIDES)) {
  if (!existsSync(s.apk)) {
    console.error(`Missing release APK for ${key}: ${s.apk}`);
    process.exit(1);
  }
  console.log(`[color-wall] Installing ${s.label}: ${s.apk}`);
  adb(['install', '-r', s.apk]);
  const dump = adb(['shell', 'dumpsys', 'package', s.pkg], true);
  if (/DEBUGGABLE/.test(dump)) {
    console.error(`[color-wall] Refusing debuggable APK for ${s.pkg}`);
    process.exit(1);
  }
}

const telemetryBefore = readTelemetry();
console.log('[color-wall] Device telemetry (before):', JSON.stringify(telemetryBefore));

adb(['shell', 'input', 'keyevent', 'KEYCODE_WAKEUP'], true);
adb(['shell', 'wm', 'dismiss-keyguard'], true);
adb(['shell', 'svc', 'power', 'stayon', 'true'], true);

const runs = { core: [], next: [] };

try {
  for (let round = 0; round < ROUNDS; round++) {
    adb(['shell', 'input', 'keyevent', 'KEYCODE_WAKEUP'], true);
    const order = round % 2 === 0 ? ['core', 'next'] : ['next', 'core'];
    for (const sideKey of order) {
      const s = SIDES[sideKey];
      for (const other of Object.values(SIDES)) {
        adb(['shell', 'am', 'force-stop', other.pkg], true);
      }
      sleepMs(400);
      adb(['shell', 'dumpsys', 'gfxinfo', s.pkg, 'reset'], true);
      adb(['logcat', '-c'], true);

      adb(['shell', 'am', 'start', '-W', '-n', s.activity, '--ez', 'color_wall', 'true']);

      let payload = null;
      let errLine = null;
      const deadline = Date.now() + 60_000;
      while (Date.now() < deadline) {
        sleepMs(500);
        const logs = adb(['logcat', '-d', '-s', 'NS_COLOR_WALL:I', 'NS_ANIM_H2H:I', 'AndroidRuntime:E', 'JS:E'], true);
        const matches = [...logs.matchAll(/NS_COLOR_WALL:\s*JSON\s+(\{.*\})/g)];
        for (const m of matches) {
          const parsed = JSON.parse(m[1]);
          if (parsed.engine === s.expectedEngine) {
            payload = parsed;
            break;
          }
        }
        if (payload) break;
        const em = /NS_ANIM_H2H:\s*ERROR\s+(.*)/.exec(logs) || /FATAL EXCEPTION[\s\S]{0,400}/.exec(logs);
        if (em) {
          errLine = em[0];
          break;
        }
      }

      const gfx = parseGfxInfo(adb(['shell', 'dumpsys', 'gfxinfo', s.pkg], true));
      if (errLine || !payload) {
        console.error(`[color-wall] Round ${round + 1} ${sideKey} FAILED:`, errLine ?? 'timeout');
        process.exit(1);
      }
      console.log(
        `[color-wall] R${round + 1}/${ROUNDS} ${sideKey.padEnd(4)} | err=${payload.errors} | C1(120) ${payload.c1.fps}fps p95=${payload.c1.p95Ms}ms jank=${payload.c1.jankPct}% | C2(240) ${payload.c2.fps}fps p95=${payload.c2.p95Ms}ms jank=${payload.c2.jankPct}% | C3(384r) ${payload.c3.fps}fps p95=${payload.c3.p95Ms}ms jank=${payload.c3.jankPct}% | gfx p50=${gfx.p50Ms}ms p95=${gfx.p95Ms}ms p99=${gfx.p99Ms}ms jank=${gfx.jankyPct}%`,
      );
      runs[sideKey].push({ payload, gfx });
    }
  }
} finally {
  adb(['shell', 'svc', 'power', 'stayon', 'false'], true);
}

const telemetryAfter = readTelemetry();

function summarizeSide(sideRuns) {
  const p = (fn) => stats(sideRuns.map((r) => fn(r.payload)));
  const g = (fn) => stats(sideRuns.map((r) => fn(r.gfx)));
  return {
    totalErrors: sideRuns.reduce((acc, r) => acc + r.payload.errors, 0),
    c1_kickoffMs: p((x) => x.c1.kickoffMs),
    c1_fps: p((x) => x.c1.fps),
    c1_p50Ms: p((x) => x.c1.p50Ms),
    c1_p95Ms: p((x) => x.c1.p95Ms),
    c1_jankPct: p((x) => x.c1.jankPct),
    c2_kickoffMs: p((x) => x.c2.kickoffMs),
    c2_fps: p((x) => x.c2.fps),
    c2_p50Ms: p((x) => x.c2.p50Ms),
    c2_p95Ms: p((x) => x.c2.p95Ms),
    c2_jankPct: p((x) => x.c2.jankPct),
    c3_kickoffMs: p((x) => x.c3.kickoffMs),
    c3_fps: p((x) => x.c3.fps),
    c3_p50Ms: p((x) => x.c3.p50Ms),
    c3_p95Ms: p((x) => x.c3.p95Ms),
    c3_jankPct: p((x) => x.c3.jankPct),
    gfx_p50Ms: g((x) => x.p50Ms),
    gfx_p90Ms: g((x) => x.p90Ms),
    gfx_p95Ms: g((x) => x.p95Ms),
    gfx_p99Ms: g((x) => x.p99Ms),
    gfx_gpuP50Ms: g((x) => x.gpuP50Ms),
    gfx_gpuP95Ms: g((x) => x.gpuP95Ms),
    gfx_jankyPct: g((x) => x.jankyPct),
    gfx_slowUiThread: g((x) => x.slowUiThread),
    gfx_missedVsync: g((x) => x.missedVsync),
  };
}

const summary = {
  core: summarizeSide(runs.core),
  next: summarizeSide(runs.next),
};

const outDir = path.join(repoRoot, 'benchmarks', 'results');
mkdirSync(outDir, { recursive: true });
const outPath = path.join(outDir, 'color-wall-pixel7.json');
writeFileSync(
  outPath,
  `${JSON.stringify({ timestamp: new Date().toISOString(), device: DEVICE, rounds: ROUNDS, telemetryBefore, telemetryAfter, summary, runs }, null, 2)}\n`,
  'utf8',
);

console.log('\n=== FULL-SCREEN COLOR-SHIFT TILE WALL BENCHMARK (core 9.1 vs @ns-experiment NSA1) ===');
console.log(`Saved: ${outPath}`);
console.log(`Device: ${telemetryBefore.model} (Android ${telemetryBefore.androidVer}, ${telemetryBefore.abi}) | Temp: ${telemetryBefore.batteryTempC}C -> ${telemetryAfter.batteryTempC}C`);
console.log(`Verification errors: core=${summary.core.totalErrors}, next=${summary.next.totalErrors}`);

const rows = [
  ['C1 120 Square Tiles kickoffMs', 'c1_kickoffMs', 'ms', true],
  ['C1 120 Square Tiles fps', 'c1_fps', 'fps', false],
  ['C1 120 Square Tiles p95Ms', 'c1_p95Ms', 'ms', true],
  ['C1 120 Square Tiles jank%', 'c1_jankPct', '%', true],
  ['C2 240 Square Tiles kickoffMs', 'c2_kickoffMs', 'ms', true],
  ['C2 240 Square Tiles fps', 'c2_fps', 'fps', false],
  ['C2 240 Square Tiles p95Ms', 'c2_p95Ms', 'ms', true],
  ['C2 240 Square Tiles jank%', 'c2_jankPct', '%', true],
  ['C3 384 Rounded Tiles kickoffMs', 'c3_kickoffMs', 'ms', true],
  ['C3 384 Rounded Tiles fps', 'c3_fps', 'fps', false],
  ['C3 384 Rounded Tiles p95Ms', 'c3_p95Ms', 'ms', true],
  ['C3 384 Rounded Tiles jank%', 'c3_jankPct', '%', true],
  ['gfxinfo p50 (RenderThread)', 'gfx_p50Ms', 'ms', true],
  ['gfxinfo p95 (RenderThread)', 'gfx_p95Ms', 'ms', true],
  ['gfxinfo p99 (RenderThread)', 'gfx_p99Ms', 'ms', true],
  ['gfxinfo GPU p50 / p95', 'gfx_gpuP50Ms', 'ms', true],
  ['gfxinfo Janky Frames %', 'gfx_jankyPct', '%', true],
  ['gfxinfo Slow UI Thread frames', 'gfx_slowUiThread', '', true],
];

for (const [label, key, unit, lowerIsBetter] of rows) {
  const c = summary.core[key];
  const n = summary.next[key];
  const ratio =
    lowerIsBetter && n.median > 0
      ? `${(c.median / n.median).toFixed(2)}x`
      : !lowerIsBetter && c.median > 0
        ? `${(n.median / c.median).toFixed(2)}x`
        : '-';
  console.log(
    `  ${label.padEnd(32)} | core=${String(c.median).padStart(7)}${unit} (${c.min}..${c.max}) | next=${String(n.median).padStart(7)}${unit} (${n.min}..${n.max}) | ratio=${ratio}`,
  );
}
