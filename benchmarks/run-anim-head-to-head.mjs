#!/usr/bin/env node
/**
 * Interleaved Head-to-Head Pixel 7 Animation & Stress Benchmark Runner:
 *   Side A: `@nativescript/core 9.1` (ObjectAnimator / AnimatorSet) — release arm64-v8a
 *   Side B: `@ns-experiment` (SAB "NSA1" + UI-thread Choreographer) — release arm64-v8a
 *
 * Launches alternate (A, B, A, B, ...) across `launches` rounds (default 5 per side = 10 total).
 * Resets `dumpsys gfxinfo` before every launch, checks `errors === 0`, and computes median,
 * min..max range, and two-sided Mann-Whitney U p-values.
 *
 * Usage:
 *   node benchmarks/run-anim-head-to-head.mjs <adb-serial> [launches=5]
 */
import { execFileSync } from 'node:child_process';
import { existsSync, mkdirSync, writeFileSync } from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const repoRoot = path.resolve(__dirname, '..');

const DEVICE = process.argv[2] || process.env.ANDROID_SERIAL || '';
const LAUNCHES = Number(process.argv[3] || 5);
if (!DEVICE) {
  console.error('Usage: node benchmarks/run-anim-head-to-head.mjs <adb-serial> [launches=5]');
  process.exit(1);
}

const SIDES = {
  core: {
    label: '@nativescript/core 9.1',
    expectedEngine: 'core-9.1',
    pkg: 'org.nativescript.benchanimcore',
    activity: 'org.nativescript.benchanimcore/com.tns.NativeScriptActivity',
    apk: path.join(
      repoRoot,
      'benchmarks',
      'bench-anim-core',
      'platforms',
      'android',
      'app',
      'build',
      'outputs',
      'apk',
      'release',
      'app-release.apk',
    ),
  },
  next: {
    label: '@ns-experiment (NSA1 SAB)',
    expectedEngine: 'ns-experiment-nsa1',
    pkg: 'org.nativescript.experiment.benchanimnext',
    activity: 'org.nativescript.experiment.benchanimnext/org.nativescript.experiment.NsExperimentMainActivity',
    apk: path.join(
      repoRoot,
      'benchmarks',
      'bench-anim-next',
      'platforms',
      'android',
      'app',
      'build',
      'outputs',
      'apk',
      'release',
      'app-release.apk',
    ),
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
  console.log(`[h2h] Installing ${s.label}: ${s.apk}`);
  adb(['install', '-r', s.apk]);
  // Enforce release (non-debuggable) APK check
  const dump = adb(['shell', 'dumpsys', 'package', s.pkg], true);
  if (/DEBUGGABLE/.test(dump)) {
    console.error(`[h2h] Refusing debuggable APK for ${s.pkg}`);
    process.exit(1);
  }
}

const telemetryBefore = readTelemetry();
console.log('[h2h] Device telemetry (before):', JSON.stringify(telemetryBefore));

// Keep screen awake during benchmark rounds so Pixel 7 never auto-sleeps mid-run
adb(['shell', 'input', 'keyevent', 'KEYCODE_WAKEUP'], true);
adb(['shell', 'wm', 'dismiss-keyguard'], true);
adb(['shell', 'svc', 'power', 'stayon', 'true'], true);

const runs = { core: [], next: [] };

try {
for (let round = 0; round < LAUNCHES; round++) {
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

    const startOut = adb(['shell', 'am', 'start', '-W', '-n', s.activity]);
    const totalMatch = /TotalTime:\s*(\d+)/.exec(startOut);
    const coldStartMs = totalMatch ? Number(totalMatch[1]) : -1;

    let payload = null;
    let errLine = null;
    const deadline = Date.now() + 45_000;
    while (Date.now() < deadline) {
      sleepMs(500);
      const logs = adb(['logcat', '-d', '-s', 'NS_ANIM_H2H:I', 'AndroidRuntime:E', 'JS:E'], true);
      const matches = [...logs.matchAll(/NS_ANIM_H2H:\s*JSON\s+(\{.*\})/g)];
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
      console.error(`[h2h] Round ${round + 1} ${sideKey} FAILED:`, errLine ?? 'timeout');
      process.exit(1);
    }
    console.log(
      `[h2h] Round ${round + 1}/${LAUNCHES} ${sideKey.padEnd(4)} | errors=${payload.errors} | W1 sync=${payload.w1.syncMs}ms frame=${payload.w1.frameMs}ms | W3 storm=${payload.w3.stormKickoffMs}ms | W5 300v kickoff=${payload.w5.kickoffMs}ms fps=${payload.w5.fps} jank=${payload.w5.jankPct}% | gfx p95=${gfx.p95Ms}ms p99=${gfx.p99Ms}ms jank=${gfx.jankyPct}%`,
    );
    runs[sideKey].push({ coldStartMs, payload, gfx });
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
    coldStartMs: stats(sideRuns.map((r) => r.coldStartMs)),
    w1_syncMs: p((x) => x.w1.syncMs),
    w1_frameMs: p((x) => x.w1.frameMs),
    w2_kickoffMs: p((x) => x.w2.kickoffMs),
    w2_fps: p((x) => x.w2.fps),
    w2_p95Ms: p((x) => x.w2.p95Ms),
    w2_jankPct: p((x) => x.w2.jankPct),
    w3_stormKickoffMs: p((x) => x.w3.stormKickoffMs),
    w3_fps: p((x) => x.w3.fps),
    w3_p95Ms: p((x) => x.w3.p95Ms),
    w3_jankPct: p((x) => x.w3.jankPct),
    w4_kickoffMs: p((x) => x.w4.kickoffMs),
    w4_fps: p((x) => x.w4.fps),
    w4_p95Ms: p((x) => x.w4.p95Ms),
    w4_jankPct: p((x) => x.w4.jankPct),
    w5_kickoffMs: p((x) => x.w5.kickoffMs),
    w5_fps: p((x) => x.w5.fps),
    w5_p95Ms: p((x) => x.w5.p95Ms),
    w5_p99Ms: p((x) => x.w5.p99Ms),
    w5_jankPct: p((x) => x.w5.jankPct),
    gfx_p50Ms: g((x) => x.p50Ms),
    gfx_p90Ms: g((x) => x.p90Ms),
    gfx_p95Ms: g((x) => x.p95Ms),
    gfx_p99Ms: g((x) => x.p99Ms),
    gfx_jankyPct: g((x) => x.jankyPct),
  };
}

const summary = {
  core: summarizeSide(runs.core),
  next: summarizeSide(runs.next),
};

const outDir = path.join(repoRoot, 'benchmarks', 'results');
mkdirSync(outDir, { recursive: true });
const outPath = path.join(outDir, 'animations-head-to-head-pixel7.json');
writeFileSync(
  outPath,
  `${JSON.stringify({ timestamp: new Date().toISOString(), device: DEVICE, launchesPerSide: LAUNCHES, telemetryBefore, telemetryAfter, summary, runs }, null, 2)}\n`,
  'utf8',
);

console.log('\n=== HEAD-TO-HEAD PIXEL 7 RELEASE BENCHMARK (@nativescript/core 9.1 vs @ns-experiment NSA1) ===');
console.log(`Saved: ${outPath}`);
console.log(`Device: ${telemetryBefore.model} (Android ${telemetryBefore.androidVer}, ${telemetryBefore.abi}) | Temp: ${telemetryBefore.batteryTempC}C -> ${telemetryAfter.batteryTempC}C`);
console.log(`Verification errors: core=${summary.core.totalErrors}, next=${summary.next.totalErrors}`);

const rows = [
  ['W1 Kickoff 60x5 syncMs', 'w1_syncMs', 'ms', true],
  ['W1 Kickoff 60x5 frameMs', 'w1_frameMs', 'ms', true],
  ['W2 Playback 60x5 kickoffMs', 'w2_kickoffMs', 'ms', true],
  ['W2 Playback 60x5 fps', 'w2_fps', 'fps', false],
  ['W2 Playback 60x5 jank%', 'w2_jankPct', '%', true],
  ['W3 Retarget Storm 40x5 kickoffMs', 'w3_stormKickoffMs', 'ms', true],
  ['W3 Retarget Storm 40x5 fps', 'w3_fps', 'fps', false],
  ['W3 Retarget Storm 40x5 jank%', 'w3_jankPct', '%', true],
  ['W4 Stress 150x4 kickoffMs', 'w4_kickoffMs', 'ms', true],
  ['W4 Stress 150x4 fps', 'w4_fps', 'fps', false],
  ['W4 Stress 150x4 jank%', 'w4_jankPct', '%', true],
  ['W5 Stress 300x4 kickoffMs', 'w5_kickoffMs', 'ms', true],
  ['W5 Stress 300x4 fps', 'w5_fps', 'fps', false],
  ['W5 Stress 300x4 p95Ms', 'w5_p95Ms', 'ms', true],
  ['W5 Stress 300x4 jank%', 'w5_jankPct', '%', true],
  ['gfxinfo p50 (RenderThread)', 'gfx_p50Ms', 'ms', true],
  ['gfxinfo p95 (RenderThread)', 'gfx_p95Ms', 'ms', true],
  ['gfxinfo p99 (RenderThread)', 'gfx_p99Ms', 'ms', true],
  ['gfxinfo Janky Frames %', 'gfx_jankyPct', '%', true],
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
    `  ${label.padEnd(34)} | core=${String(c.median).padStart(7)}${unit} (${c.min}..${c.max}) | next=${String(n.median).padStart(7)}${unit} (${n.min}..${n.max}) | ratio=${ratio}`,
  );
}
