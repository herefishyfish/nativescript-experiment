#!/usr/bin/env node
/**
 * Pixel 7 real-device Animation Engine benchmark runner.
 *
 * Installs the non-debuggable `arm64-v8a` APK, records Pixel 7 hardware/load/thermal state,
 * launches `org.nativescript.experiment.animations` with `--ez ns_bench true`,
 * collects alternating A/B/C Choreographer results (`NS_ANIM_BENCH`) + `dumpsys gfxinfo`,
 * and writes `benchmarks/results/animations-pixel7.json`.
 *
 * Usage:
 *   node benchmarks/run-animations-pixel7-bench.mjs <adb-serial> [apk-path]
 */
import { execFileSync } from 'node:child_process';
import { existsSync, mkdirSync, writeFileSync } from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const repoRoot = path.resolve(__dirname, '..');

const DEVICE = process.argv[2] || process.env.ANDROID_SERIAL || '';
const APK =
  process.argv[3] ||
  path.join(
    repoRoot,
    'apps',
    'demo-animations',
    'platforms',
    'android',
    'app',
    'build',
    'outputs',
    'apk',
    'debug',
    'app-debug.apk',
  );
const PKG = 'org.nativescript.experiment.animations';
const ACTIVITY = `${PKG}/org.nativescript.experiment.NsExperimentMainActivity`;

if (!DEVICE) {
  console.error('Usage: node benchmarks/run-animations-pixel7-bench.mjs <adb-serial> [apk-path]');
  process.exit(1);
}
if (!existsSync(APK)) {
  console.error(`APK not found: ${APK}`);
  process.exit(1);
}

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

function parseGfxInfo(raw) {
  const getNum = (re) => {
    const m = re.exec(raw);
    return m ? Number(m[1]) : null;
  };
  return {
    totalFrames: getNum(/Total frames rendered:\s*(\d+)/),
    jankyFrames: getNum(/Janky frames:\s*(\d+)/),
    jankyPct: getNum(/Janky frames:\s*\d+\s*\(([0-9.]+)%\)/),
    p50Ms: getNum(/50th percentile:\s*(\d+)ms/),
    p90Ms: getNum(/90th percentile:\s*(\d+)ms/),
    p95Ms: getNum(/95th percentile:\s*(\d+)ms/),
    p99Ms: getNum(/99th percentile:\s*(\d+)ms/),
  };
}

function readDeviceTelemetry() {
  const model = adb(['shell', 'getprop', 'ro.product.model'], true).trim();
  const androidVer = adb(['shell', 'getprop', 'ro.build.version.release'], true).trim();
  const abi = adb(['shell', 'getprop', 'ro.product.cpu.abi'], true).trim();
  const loadavg = adb(['shell', 'cat', '/proc/loadavg'], true).trim();
  const battery = adb(['shell', 'dumpsys', 'battery'], true);
  const tempMatch = /temperature:\s*(\d+)/.exec(battery);
  const batteryTempC = tempMatch ? Number(tempMatch[1]) / 10 : null;
  const display = adb(['shell', 'dumpsys', 'display'], true);
  const fpsMatch = /fps=([0-9.]+)/.exec(display);
  const displayFps = fpsMatch ? Number(fpsMatch[1]) : null;
  return { model, androidVer, abi, loadavg, batteryTempC, displayFps };
}

console.log(`[bench-anim] Device: ${DEVICE}`);
console.log(`[bench-anim] Installing APK: ${APK}`);
adb(['install', '-r', '-t', APK]);

const telemetryBefore = readDeviceTelemetry();
console.log('[bench-anim] Device telemetry (before):', JSON.stringify(telemetryBefore));

adb(['shell', 'am', 'force-stop', PKG], true);
sleepMs(500);
adb(['shell', 'dumpsys', 'gfxinfo', PKG, 'reset'], true);
adb(['logcat', '-c'], true);

console.log(`[bench-anim] Launching ${ACTIVITY} with --ez ns_bench true ...`);
adb(['shell', 'am', 'start', '-W', '-n', ACTIVITY, '--ez', 'ns_bench', 'true']);

let resultJson = null;
let fatalErr = null;
const deadline = Date.now() + 180_000;
while (Date.now() < deadline) {
  sleepMs(1000);
  const logs = adb(['logcat', '-d', '-s', 'NS_ANIM_BENCH:I', 'AndroidRuntime:E', 'JS:E'], true);
  const match = /NS_ANIM_BENCH:\s*JSON\s+(\{.*\})/.exec(logs);
  if (match) {
    resultJson = JSON.parse(match[1]);
    break;
  }
  const errMatch = /FATAL EXCEPTION[\s\S]{0,600}/.exec(logs);
  if (errMatch) {
    fatalErr = errMatch[0];
    break;
  }
}

const gfxRaw = adb(['shell', 'dumpsys', 'gfxinfo', PKG], true);
const gfxInfo = parseGfxInfo(gfxRaw);
const telemetryAfter = readDeviceTelemetry();

if (fatalErr) {
  console.error('[bench-anim] FATAL:', fatalErr);
  process.exit(1);
}
if (!resultJson) {
  console.error('[bench-anim] Timed out waiting for NS_ANIM_BENCH: JSON');
  process.exit(1);
}

const fullReport = {
  timestamp: new Date().toISOString(),
  device: DEVICE,
  buildMode: 'non-debuggable-arm64-v8a',
  telemetryBefore,
  telemetryAfter,
  gfxInfo,
  results: resultJson,
};

const outDir = path.join(repoRoot, 'benchmarks', 'results');
mkdirSync(outDir, { recursive: true });
const outPath = path.join(outDir, 'animations-pixel7.json');
writeFileSync(outPath, `${JSON.stringify(fullReport, null, 2)}\n`, 'utf8');

console.log('\n=== PIXEL 7 ANIMATION ENGINE BENCHMARK REPORT ===');
console.log(`Saved: ${outPath}`);
console.log(`Device: ${telemetryBefore.model} (Android ${telemetryBefore.androidVer}, ${telemetryBefore.abi}, display=${telemetryBefore.displayFps ?? '?'}Hz)`);
console.log(`Temp: ${telemetryBefore.batteryTempC}C -> ${telemetryAfter.batteryTempC}C | Load: ${telemetryBefore.loadavg}`);
console.log(`Total verification errors: ${resultJson.totalErrors}`);
console.log(`Hardware gfxinfo (full session):`, JSON.stringify(gfxInfo));

const { b1, b2, b3 } = resultJson;
console.log('\n[B1] Submit Throughput (100 nodes x 4 props, median of 7 alternating runs):');
console.log(`  SAB-Batched   (1 JNI):   ${b1.sabBatchedMs.median} ms (range ${b1.sabBatchedMs.min}..${b1.sabBatchedMs.max} ms)`);
console.log(`  SAB-Unbatched (100 JNI): ${b1.sabUnbatchedMs.median} ms (range ${b1.sabUnbatchedMs.min}..${b1.sabUnbatchedMs.max} ms)`);
console.log(`  Direct-JNI    (400 JNI): ${b1.directJniMs.median} ms (range ${b1.directJniMs.min}..${b1.directJniMs.max} ms)`);

console.log('\n[B2] Live 90Hz Playback (60 visible views x 4 props, 800ms, median of 5 alternating runs):');
for (const [label, s] of [
  ['Native-NSA1    (0 JS frames)', b2.nativeNsa1],
  ['JS-PerFrame-SAB (1 JNI/frm) ', b2.jsPerFrameSab],
  ['JS-PerFrame-JNI (240 JNI/fr)', b2.jsPerFrameJni],
]) {
  console.log(
    `  ${label}: fps=${s.fps.median} (${s.fps.min}..${s.fps.max}) | p50=${s.p50Ms.median}ms p95=${s.p95Ms.median}ms p99=${s.p99Ms.median}ms | jank=${s.jankPct.median}% | jsStepAvg=${s.jsCallbackAvgMs.median}ms (p95 ${s.jsCallbackP95Ms.median}ms)`,
  );
}

console.log('\n[B3] Native NSA1 Concurrency Scaling (50% timing + 50% spring, 750ms, median of 4 runs):');
for (const lvl of b3.levels) {
  console.log(
    `  ${String(lvl.nodes).padStart(3)} views: submit=${lvl.submitMs.median}ms | fps=${lvl.fps.median} | p50=${lvl.p50Ms.median}ms p95=${lvl.p95Ms.median}ms p99=${lvl.p99Ms.median}ms | jank=${lvl.jankPct.median}%`,
  );
}
