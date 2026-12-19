#!/usr/bin/env node
/**
 * Interleaved head-to-head Pixel 7 benchmark runner:
 *   Side A: org.nativescript.benchcore (@nativescript/core 9.1 + @nativescript/android@9.1.3)
 *   Side B: org.nativescript.benchexperiment (@ns-experiment/kernel C11 N-API + Rust MasonKit + @nativescript/android@9.1.3)
 */

import { execFileSync } from 'node:child_process';
import { mkdirSync, statSync, writeFileSync } from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const repoRoot = path.resolve(__dirname, '..');

const DEVICE = process.argv[2] || process.env.ANDROID_SERIAL || '';
const ROUNDS = Number(process.argv[3] || 5);
const SCRATCH_DIR = process.argv[4] || path.join(os.tmpdir(), 'ns-experiment-bench');
if (!DEVICE) {
  console.error('Usage: node benchmarks/run-pixel7-bench.mjs <adb-serial> [rounds=5] [out-dir]');
  process.exit(1);
}

const APPS = {
  androidPure: {
    label: 'android-pure-kotlin',
    pkg: 'org.nativescript.benchandroidpure',
    activity: 'org.nativescript.benchandroidpure/.MainActivity',
    apk: path.join(repoRoot, 'benchmarks', 'bench-android-pure', 'app', 'build', 'outputs', 'apk', 'debug', 'app-debug.apk'),
  },
  core: {
    label: 'nativescript-core-9.1',
    pkg: 'org.nativescript.benchcore',
    activity: 'org.nativescript.benchcore/com.tns.NativeScriptActivity',
    apk: path.join(repoRoot, 'benchmarks', 'bench-core', 'platforms', 'android', 'app', 'build', 'outputs', 'apk', 'debug', 'app-debug.apk'),
  },
  coreMason: {
    label: 'core-9.1+masonkit-1.0.0-rc.3',
    pkg: 'org.nativescript.benchcoremason',
    activity: 'org.nativescript.benchcoremason/com.tns.NativeScriptActivity',
    apk: path.join(repoRoot, 'benchmarks', 'bench-core-mason', 'platforms', 'android', 'app', 'build', 'outputs', 'apk', 'debug', 'app-debug.apk'),
  },
  next: {
    label: 'ns-experiment-napi-masonkit',
    pkg: 'org.nativescript.benchexperiment',
    activity: 'org.nativescript.benchexperiment/org.nativescript.experiment.NsExperimentMainActivity',
    apk: path.join(repoRoot, 'benchmarks', 'bench-experiment', 'platforms', 'android', 'app', 'build', 'outputs', 'apk', 'debug', 'app-debug.apk'),
  },
};
const SIDES = ['androidPure', 'next', 'coreMason', 'core'];

function adb(args, allowFail = false) {
  try {
    return execFileSync('adb', args, { encoding: 'utf8', stdio: ['ignore', 'pipe', 'pipe'] });
  } catch (err) {
    if (allowFail) return String(err.stdout || '') + String(err.stderr || '');
    throw err;
  }
}

function adbDev(args, allowFail = false) {
  return adb(['-s', DEVICE, ...args], allowFail);
}

function sleepMs(ms) {
  Atomics.wait(new Int32Array(new SharedArrayBuffer(4)), 0, 0, ms);
}

function median(values) {
  const sorted = [...values].sort((a, b) => a - b);
  const mid = Math.floor(sorted.length / 2);
  return sorted.length % 2 === 1 ? sorted[mid] : (sorted[mid - 1] + sorted[mid]) / 2;
}

function stats(values) {
  const sorted = [...values].sort((a, b) => a - b);
  return {
    n: values.length,
    median: Number(median(values).toFixed(3)),
    min: Number(sorted[0].toFixed(3)),
    max: Number(sorted[sorted.length - 1].toFixed(3)),
  };
}

function runOneLaunch(side, roundIdx, captureScreenshot) {
  const app = APPS[side];
  adbDev(['shell', 'am', 'force-stop', app.pkg]);
  sleepMs(400);
  adbDev(['logcat', '-c']);

  const startOut = adbDev(['shell', 'am', 'start', '-W', '-n', app.activity]);
  const totalMatch = /TotalTime:\s*(\d+)/.exec(startOut);
  const waitMatch = /WaitTime:\s*(\d+)/.exec(startOut);
  const coldStartMs = totalMatch ? Number(totalMatch[1]) : waitMatch ? Number(waitMatch[1]) : -1;

  let parsed = null;
  let errorLine = null;
  const deadline = Date.now() + 25000;
  while (Date.now() < deadline) {
    sleepMs(400);
    const logs = adbDev(['logcat', '-d', '-s', 'NS_BENCH_RESULT:I', 'AndroidRuntime:E', 'JS:E'], true);
    const jsonMatch = /NS_BENCH_RESULT:\s*JSON\s+(\{.*\})/.exec(logs);
    if (jsonMatch) {
      parsed = JSON.parse(jsonMatch[1]);
      break;
    }
    const errMatch = /NS_BENCH_RESULT:\s*ERROR\s+(.*)/.exec(logs) || /FATAL EXCEPTION[\s\S]*/.exec(logs);
    if (errMatch) {
      errorLine = errMatch[0].slice(0, 600);
      break;
    }
  }

  if (captureScreenshot && parsed) {
    mkdirSync(SCRATCH_DIR, { recursive: true });
    const remote = `/sdcard/bench_${side}.png`;
    const local = path.join(SCRATCH_DIR, `bench_${side}_live.png`);
    adbDev(['shell', 'screencap', '-p', remote]);
    adbDev(['pull', remote, local]);
    adbDev(['shell', 'rm', '-f', remote]);
  }

  console.log(
    `[round ${roundIdx + 1}/${ROUNDS}] ${side.padEnd(9)} coldStart=${coldStartMs}ms ` +
      (parsed
        ? `100n=${parsed.median.mount100Ms}ms 500n=${parsed.median.mount500Ms}ms batch100=${parsed.median.batchUpdate100Ms}ms single1=${parsed.median.singleUpdate1Ms}ms err=${parsed.errors}`
        : `FAILED: ${errorLine || 'timeout waiting for NS_BENCH_RESULT'}`),
  );

  return { coldStartMs, parsed, errorLine };
}

console.log(`Connecting ADB to ${DEVICE}...`);
adb(['start-server']);
console.log(adb(['connect', DEVICE]).trim());

// Wake screen if asleep
adbDev(['shell', 'input', 'keyevent', 'KEYCODE_WAKEUP'], true);

for (const side of SIDES) {
  const app = APPS[side];
  const apkMb = (statSync(app.apk).size / (1024 * 1024)).toFixed(2);
  console.log(`Installing ${app.pkg} (${apkMb} MB)...`);
  console.log(adbDev(['install', '-r', app.apk]).trim());
}

const makeBucket = () => ({
  coldStartMs: [],
  mount100Ms: [],
  mount500Ms: [],
  batchUpdate100Ms: [],
  singleUpdate1Ms: [],
  errors: 0,
  failures: 0,
});

const results = {
  device: DEVICE,
  rounds: ROUNDS,
  apkBytes: {
    androidPure: statSync(APPS.androidPure.apk).size,
    core: statSync(APPS.core.apk).size,
    coreMason: statSync(APPS.coreMason.apk).size,
    next: statSync(APPS.next.apk).size,
  },
  androidPure: makeBucket(),
  core: makeBucket(),
  coreMason: makeBucket(),
  next: makeBucket(),
};

// Interleaved A, B, C, A, B, C...
for (let r = 0; r < ROUNDS; r++) {
  for (const side of SIDES) {
    const out = runOneLaunch(side, r, r === ROUNDS - 1);
    const bucket = results[side];
    if (!out.parsed) {
      bucket.failures++;
      continue;
    }
    if (out.coldStartMs > 0) bucket.coldStartMs.push(out.coldStartMs);
    bucket.mount100Ms.push(...out.parsed.mount100Ms);
    bucket.mount500Ms.push(...out.parsed.mount500Ms);
    bucket.batchUpdate100Ms.push(...out.parsed.batchUpdate100Ms);
    bucket.singleUpdate1Ms.push(...out.parsed.singleUpdate1Ms);
    bucket.errors += out.parsed.errors;
  }
}

const summarize = (b) => ({
  failures: b.failures,
  errors: b.errors,
  coldStartMs: b.coldStartMs.length ? stats(b.coldStartMs) : null,
  mount100Ms: b.mount100Ms.length ? stats(b.mount100Ms) : null,
  mount500Ms: b.mount500Ms.length ? stats(b.mount500Ms) : null,
  batchUpdate100Ms: b.batchUpdate100Ms.length ? stats(b.batchUpdate100Ms) : null,
  singleUpdate1Ms: b.singleUpdate1Ms.length ? stats(b.singleUpdate1Ms) : null,
});

const summary = {
  device: DEVICE,
  rounds: ROUNDS,
  apkMB: {
    androidPure: Number((results.apkBytes.androidPure / (1024 * 1024)).toFixed(2)),
    core: Number((results.apkBytes.core / (1024 * 1024)).toFixed(2)),
    coreMason: Number((results.apkBytes.coreMason / (1024 * 1024)).toFixed(2)),
    next: Number((results.apkBytes.next / (1024 * 1024)).toFixed(2)),
  },
  androidPure: summarize(results.androidPure),
  core: summarize(results.core),
  coreMason: summarize(results.coreMason),
  next: summarize(results.next),
};

const outPath = path.join(SCRATCH_DIR, 'pixel7_bench_summary.json');
writeFileSync(outPath, JSON.stringify(summary, null, 2));
console.log('\n=== SUMMARY ===');
console.log(JSON.stringify(summary, null, 2));
