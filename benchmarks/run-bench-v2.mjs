#!/usr/bin/env node
/**
 * Benchmark runner v2 (see benchmarks/SPEC.md).
 *
 * - Release builds only (the runner refuses debuggable APKs).
 * - Randomized interleaving per round; the launch is the statistical unit.
 * - Reports median of per-launch medians with a bootstrap 95% CI, pooled p90,
 *   and Mann-Whitney U against @ns-experiment.
 * - Rejects sides with verification errors and checks geometry parity across sides.
 *
 * Usage:
 *   node benchmarks/run-bench-v2.mjs <adb-serial> [launches=10] [--variant=fixed|auto-text] [--sides=kotlin,compose,experiment,core]
 */
import { execFileSync } from 'node:child_process';
import { existsSync, mkdirSync, readdirSync, statSync, writeFileSync } from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const repoRoot = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const rawArgs = process.argv.slice(2);
const positional = [];
let VARIANT = 'fixed';
let SELECTED_SIDES = null;
for (const arg of rawArgs) {
  if (arg.startsWith('--variant=')) {
    VARIANT = arg.slice('--variant='.length);
  } else if (arg.startsWith('--sides=')) {
    SELECTED_SIDES = arg
      .slice('--sides='.length)
      .split(',')
      .map((s) => s.trim())
      .filter(Boolean);
  } else {
    positional.push(arg);
  }
}
const DEVICE = positional[0];
const LAUNCHES = Number(positional[1] ?? 10);
if (!DEVICE || (VARIANT !== 'fixed' && VARIANT !== 'auto-text')) {
  console.error(
    'Usage: node benchmarks/run-bench-v2.mjs <adb-serial> [launches=10] [--variant=fixed|auto-text] [--sides=kotlin,compose,experiment,core]',
  );
  process.exit(1);
}

const apk = (...p) => path.join(repoRoot, 'benchmarks', ...p);
const ALL_SIDES = {
  kotlin: {
    label: 'Android Kotlin views',
    pkg: 'org.nativescript.benchandroidpure',
    activity: 'org.nativescript.benchandroidpure/.MainActivity',
    apk: apk('bench-android-pure', 'app', 'build', 'outputs', 'apk', 'release', 'app-release.apk'),
  },
  compose: {
    label: 'Jetpack Compose',
    pkg: 'org.nativescript.benchcompose',
    activity: 'org.nativescript.benchcompose/.MainActivity',
    apk: apk('bench-compose', 'app', 'build', 'outputs', 'apk', 'release', 'app-release.apk'),
  },
  experiment: {
    label: '@ns-experiment',
    pkg: 'org.nativescript.experiment.benchexperiment',
    activity: 'org.nativescript.experiment.benchexperiment/org.nativescript.experiment.NsExperimentMainActivity',
    apk: apk('bench-experiment', 'platforms', 'android', 'app', 'build', 'outputs', 'apk', 'release', 'app-release.apk'),
  },
  core: {
    label: '@nativescript/core 9.1',
    pkg: 'org.nativescript.benchcore',
    activity: 'org.nativescript.benchcore/com.tns.NativeScriptActivity',
    apk: apk('bench-core', 'platforms', 'android', 'app', 'build', 'outputs', 'apk', 'release', 'app-release.apk'),
  },
};
const activeSideKeys = SELECTED_SIDES ?? Object.keys(ALL_SIDES).filter((k) => existsSync(ALL_SIDES[k].apk));
const SIDES = Object.fromEntries(activeSideKeys.map((k) => {
  if (!ALL_SIDES[k]) throw new Error(`Unknown side: ${k}`);
  return [k, ALL_SIDES[k]];
}));
const WORKLOADS =
  VARIANT === 'auto-text'
    ? ['auto_mount100', 'auto_mount500', 'auto_batch100', 'auto_single1']
    : ['mount100', 'mount500', 'batch100', 'single1'];
const METRICS = ['frameMs', 'syncMs'];

function computeSpecAutoFixtureHash(count = 100) {
  const autoTitle = (i) =>
    i % 3 === 0
      ? `Row #${i} — Auto text`
      : i % 3 === 1
        ? `Benchmark Row #${i} — Measuring multi-line intrinsic text layout in NativeScript`
        : `Benchmark Row #${i} — Auto-sized paragraph wrapping across multiple lines to exercise native text measurement, line breaking, and vertical relayout propagation`;
  const text = Array.from({ length: count }, (_, i) => autoTitle(i)).join('\n');
  const bytes = Buffer.from(text, 'utf8');
  let hash = 0x811c9dc5;
  for (const b of bytes) {
    hash = Math.imul(hash ^ b, 0x01000193) >>> 0;
  }
  return hash.toString(16).padStart(8, '0');
}
const EXPECTED_AUTO_FIXTURE_HASH = computeSpecAutoFixtureHash(100);

const adb = (args, allowFail = false) => {
  try {
    return execFileSync('adb', ['-s', DEVICE, ...args], { encoding: 'utf8', stdio: ['ignore', 'pipe', 'pipe'] });
  } catch (err) {
    if (allowFail) return String(err.stdout ?? '') + String(err.stderr ?? '');
    throw err;
  }
};
const sleep = (ms) => Atomics.wait(new Int32Array(new SharedArrayBuffer(4)), 0, 0, ms);

/* ---------- statistics ---------- */
const sorted = (xs) => [...xs].sort((a, b) => a - b);
const quantile = (xs, q) => {
  const s = sorted(xs);
  const pos = (s.length - 1) * q;
  const lo = Math.floor(pos);
  const hi = Math.ceil(pos);
  return s[lo] + (s[hi] - s[lo]) * (pos - lo);
};
const median = (xs) => quantile(xs, 0.5);
function bootstrapCI(xs, iters = 4000) {
  let seed = 0x9e3779b9;
  const rand = () => ((seed = (seed * 1664525 + 1013904223) >>> 0) / 2 ** 32);
  const meds = [];
  for (let i = 0; i < iters; i++) {
    const resample = xs.map(() => xs[Math.floor(rand() * xs.length)]);
    meds.push(median(resample));
  }
  return [quantile(meds, 0.025), quantile(meds, 0.975)];
}
/** Two-sided Mann-Whitney U with normal approximation and tie correction. */
function mannWhitney(a, b) {
  const all = [...a.map((v) => ({ v, g: 0 })), ...b.map((v) => ({ v, g: 1 }))].sort((x, y) => x.v - y.v);
  const ranks = new Array(all.length);
  let tieTerm = 0;
  for (let i = 0; i < all.length; ) {
    let j = i;
    while (j + 1 < all.length && all[j + 1].v === all[i].v) j++;
    const r = (i + j) / 2 + 1;
    for (let k = i; k <= j; k++) ranks[k] = r;
    const t = j - i + 1;
    tieTerm += t ** 3 - t;
    i = j + 1;
  }
  const n1 = a.length;
  const n2 = b.length;
  const r1 = all.reduce((s, x, i) => s + (x.g === 0 ? ranks[i] : 0), 0);
  const u1 = r1 - (n1 * (n1 + 1)) / 2;
  const mu = (n1 * n2) / 2;
  const n = n1 + n2;
  const sigma = Math.sqrt(((n1 * n2) / 12) * (n + 1 - tieTerm / (n * (n - 1))));
  const z = sigma === 0 ? 0 : (u1 - mu) / sigma;
  const p = 2 * (1 - normCdf(Math.abs(z)));
  return { u: u1, p };
}
function normCdf(x) {
  const t = 1 / (1 + 0.2316419 * x);
  const d = 0.3989423 * Math.exp((-x * x) / 2);
  return 1 - d * t * (0.3193815 + t * (-0.3565638 + t * (1.781478 + t * (-1.821256 + t * 1.330274))));
}
function shuffle(xs) {
  const a = [...xs];
  for (let i = a.length - 1; i > 0; i--) {
    const j = Math.floor(Math.random() * (i + 1));
    [a[i], a[j]] = [a[j], a[i]];
  }
  return a;
}

/* ---------- environment ---------- */
function prepareDevice() {
  execFileSync('adb', ['connect', DEVICE], { stdio: 'ignore' });
  adb(['shell', 'input', 'keyevent', 'KEYCODE_WAKEUP'], true);
  adb(['shell', 'svc', 'power', 'stayon', 'true'], true);
  const perf = adb(['shell', 'cmd', 'power', 'set-fixed-performance-mode-enabled', 'true'], true).trim();
  const transport = DEVICE.includes(':') ? 'wifi' : 'usb';
  return { fixedPerformanceMode: perf === '' ? 'enabled' : `unavailable (${perf})`, transport };
}
function thermalStatus() {
  const out = adb(['shell', 'dumpsys', 'thermalservice'], true);
  const m = /Thermal Status:\s*(\d+)/.exec(out);
  return m ? Number(m[1]) : -1;
}
function waitForCool(maxMs = 60000) {
  const start = Date.now();
  let status = thermalStatus();
  while (status > 0 && Date.now() - start < maxMs) {
    sleep(5000);
    status = thermalStatus();
  }
  return status;
}
function findAapt2() {
  const sdk = process.env.ANDROID_HOME ?? process.env.ANDROID_SDK_ROOT ?? path.join(process.env.LOCALAPPDATA ?? '', 'Android', 'Sdk');
  const bt = path.join(sdk, 'build-tools');
  const versions = readdirSync(bt).sort().reverse();
  for (const v of versions) {
    const exe = path.join(bt, v, process.platform === 'win32' ? 'aapt2.exe' : 'aapt2');
    if (existsSync(exe)) return exe;
  }
  throw new Error(`aapt2 not found under ${bt}`);
}
const AAPT2 = findAapt2();

function assertReleaseApk(side) {
  const dump = execFileSync(AAPT2, ['dump', 'badging', side.apk], { encoding: 'utf8' });
  if (/application-debuggable/.test(dump)) {
    throw new Error(`${side.label}: ${side.apk} is debuggable; benchmarks require release builds`);
  }
}

/* ---------- one launch ---------- */
function runLaunch(sideKey) {
  const side = SIDES[sideKey];
  adb(['shell', 'am', 'force-stop', side.pkg]);
  sleep(1000);
  adb(['logcat', '-c']);
  const startArgs = ['shell', 'am', 'start', '-W', '-n', side.activity];
  if (VARIANT !== 'fixed') {
    startArgs.push('--es', 'variant', VARIANT);
  }
  const start = adb(startArgs);
  const totalTime = Number(/TotalTime:\s*(\d+)/.exec(start)?.[1] ?? -1);

  const deadline = Date.now() + 90000;
  let logs = '';
  while (Date.now() < deadline) {
    sleep(500);
    logs = adb(['logcat', '-d', '-v', 'raw', '-s', 'NS_BENCH_V2:I', 'ActivityTaskManager:I', 'AndroidRuntime:E'], true);
    if (/^(DONE|ERROR) /m.test(logs) || /FATAL EXCEPTION/.test(logs)) break;
  }
  const error = /^ERROR (.*)$/m.exec(logs)?.[1] ?? (/FATAL EXCEPTION[\s\S]{0,600}/.exec(logs)?.[0] ?? null);
  const done = /^DONE (\{.*\})$/m.exec(logs);
  if (!done) return { sideKey, ok: false, error: error ?? 'timeout' };

  const samples = [...logs.matchAll(/^SAMPLE (\{.*\})$/gm)].map((m) => JSON.parse(m[1]));
  const geom = JSON.parse(/^GEOM (\{.*\})$/m.exec(logs)?.[1] ?? 'null');
  const meta = JSON.parse(/^META (\{.*\})$/m.exec(logs)?.[1] ?? 'null');
  const fullyDrawn = /Fully drawn [^:]+: \+(?:(\d+)s)?(\d+)ms/.exec(logs);
  const timeToContentMs = fullyDrawn ? Number(fullyDrawn[1] ?? 0) * 1000 + Number(fullyDrawn[2]) : -1;
  return {
    sideKey,
    ok: true,
    errors: JSON.parse(done[1]).errors,
    totalTime,
    timeToContentMs,
    samples,
    geom,
    meta,
  };
}

/* ---------- main ---------- */
const env = prepareDevice();
for (const side of Object.values(SIDES)) {
  assertReleaseApk(side);
  console.log(`Installing ${side.label} (${(statSync(side.apk).size / 2 ** 20).toFixed(2)} MB)`);
  adb(['install', '-r', side.apk]);
}

const launches = Object.fromEntries(Object.keys(SIDES).map((k) => [k, []]));
const failures = Object.fromEntries(Object.keys(SIDES).map((k) => [k, []]));
const thermal = [];
for (let round = 0; round < LAUNCHES; round++) {
  for (const sideKey of shuffle(Object.keys(SIDES))) {
    thermal.push(waitForCool());
    const r = runLaunch(sideKey);
    if (!r.ok) {
      failures[sideKey].push(r.error);
      console.log(`[${round + 1}/${LAUNCHES}] ${sideKey.padEnd(10)} FAILED ${String(r.error).slice(0, 200)}`);
      continue;
    }
    launches[sideKey].push(r);
    const med = (wl) => median(r.samples.filter((s) => s.wl === wl).map((s) => s.frameMs)).toFixed(2);
    console.log(
      `[${round + 1}/${LAUNCHES}] ${sideKey.padEnd(10)} ttc=${r.timeToContentMs}ms ` +
        WORKLOADS.map((wl) => `${wl}=${med(wl)}`).join(' ') + ` err=${r.errors}`,
    );
  }
}

const perLaunchMedians = (sideKey, wl, metric) =>
  launches[sideKey].map((l) => median(l.samples.filter((s) => s.wl === wl).map((s) => s[metric])));
const pooled = (sideKey, wl, metric) =>
  launches[sideKey].flatMap((l) => l.samples.filter((s) => s.wl === wl).map((s) => s[metric]));

const summary = { device: '<redacted>', variant: VARIANT, launches: LAUNCHES, env, thermalMax: Math.max(...thermal), sides: {} };
for (const [key, side] of Object.entries(SIDES)) {
  const ls = launches[key];
  const errorCount = ls.reduce((s, l) => s + l.errors, 0);
  const entry = {
    label: side.label,
    apkMB: Number((statSync(side.apk).size / 2 ** 20).toFixed(2)),
    launchesOk: ls.length,
    failures: failures[key].length,
    verificationErrors: errorCount,
    valid: ls.length >= Math.ceil(LAUNCHES * 0.8) && errorCount === 0,
    geom: ls[0]?.geom ?? null,
    timeToContentMs: null,
    workloads: {},
  };
  const ttc = ls.map((l) => l.timeToContentMs).filter((v) => v > 0);
  if (ttc.length) entry.timeToContentMs = { median: median(ttc), ci95: bootstrapCI(ttc), n: ttc.length };
  for (const wl of WORKLOADS) {
    entry.workloads[wl] = {};
    for (const metric of METRICS) {
      const meds = perLaunchMedians(key, wl, metric);
      if (!meds.length) continue;
      entry.workloads[wl][metric] = {
        median: median(meds),
        ci95: bootstrapCI(meds),
        p90Pooled: quantile(pooled(key, wl, metric), 0.9),
        nLaunches: meds.length,
      };
    }
  }
  summary.sides[key] = entry;
}

// Geometry parity: fixed matches within 1 dp; auto-text verifies fixtureHash, rowW <= 1dp, autoRowH2 > autoRowH0, stageH <= 5%.
const refKey = summary.sides.experiment ? 'experiment' : Object.keys(SIDES)[0];
const ref = summary.sides[refKey]?.geom;
summary.geometryParity = {};
for (const [key, entry] of Object.entries(summary.sides)) {
  if (!ref || !entry.geom) {
    summary.geometryParity[key] = 'missing';
    continue;
  }
  if (VARIANT === 'auto-text') {
    const issues = [];
    if (entry.geom.fixtureHash !== EXPECTED_AUTO_FIXTURE_HASH) {
      issues.push(`fixtureHash ${entry.geom.fixtureHash} vs ${EXPECTED_AUTO_FIXTURE_HASH}`);
    }
    if (Math.abs((entry.geom.rowW ?? NaN) - ref.rowW) > 1) {
      issues.push(`rowW ${entry.geom.rowW} vs ${ref.rowW}`);
    }
    if (!((entry.geom.autoRowH2 ?? 0) > (entry.geom.autoRowH0 ?? 0))) {
      issues.push(`no wrap: h2=${entry.geom.autoRowH2} <= h0=${entry.geom.autoRowH0}`);
    }
    const stagePct = Math.abs((entry.geom.stageH ?? NaN) - ref.stageH) / Math.max(1, ref.stageH);
    if (!Number.isFinite(stagePct) || stagePct > 0.05) {
      issues.push(`stageH ${entry.geom.stageH} vs ${ref.stageH} (${(stagePct * 100).toFixed(1)}%)`);
    }
    summary.geometryParity[key] = issues.length ? `mismatch: ${issues.join(', ')}` : 'ok';
  } else {
    const diffs = ['rowW', 'rowH', 'lastRowTop', 'stageH'].filter(
      (k) => Math.abs((entry.geom[k] ?? NaN) - ref[k]) > 1,
    );
    summary.geometryParity[key] = diffs.length ? `mismatch: ${diffs.map((k) => `${k} ${entry.geom[k]} vs ${ref[k]}`).join(', ')}` : 'ok';
  }
}

// Significance of reference side vs each other side on per-launch frameMs medians.
summary.significance = {};
for (const key of Object.keys(SIDES).filter((k) => k !== refKey)) {
  summary.significance[key] = {};
  for (const wl of WORKLOADS) {
    const a = perLaunchMedians(refKey, wl, 'frameMs');
    const b = perLaunchMedians(key, wl, 'frameMs');
    if (a.length >= 3 && b.length >= 3) summary.significance[key][wl] = mannWhitney(a, b);
  }
}

const outDir = path.join(repoRoot, 'benchmarks', 'results');
mkdirSync(outDir, { recursive: true });
const stamp = new Date().toISOString().slice(0, 10);
const fileSuffix = VARIANT === 'fixed' ? '' : `-${VARIANT}`;
writeFileSync(path.join(outDir, `v2-${stamp}${fileSuffix}.json`), JSON.stringify({ summary, launches }, null, 2));

/* ---------- markdown table ---------- */
const fmt = (x) => (x === undefined ? 'n/a' : `${x.median.toFixed(2)} [${x.ci95[0].toFixed(2)}, ${x.ci95[1].toFixed(2)}]`);
const keys = Object.keys(SIDES);
let md = `| Metric (median of ${LAUNCHES} launch medians [95% CI], ms) | ${keys.map((k) => SIDES[k].label).join(' | ')} |\n`;
md += `| --- | ${keys.map(() => '---:').join(' | ')} |\n`;
md += `| Time to content | ${keys.map((k) => fmt(summary.sides[k].timeToContentMs ?? undefined)).join(' | ')} |\n`;
for (const wl of WORKLOADS) {
  md += `| ${wl} frameMs | ${keys.map((k) => fmt(summary.sides[k].workloads[wl]?.frameMs)).join(' | ')} |\n`;
}
for (const wl of WORKLOADS) {
  md += `| ${wl} syncMs | ${keys.map((k) => fmt(summary.sides[k].workloads[wl]?.syncMs)).join(' | ')} |\n`;
}
md += `| Verification errors | ${keys.map((k) => summary.sides[k].verificationErrors).join(' | ')} |\n`;
md += `| Geometry vs @ns-experiment | ${keys.map((k) => summary.geometryParity[k]).join(' | ')} |\n`;
writeFileSync(path.join(outDir, `v2-${stamp}${fileSuffix}.md`), md);

console.log('\n' + md);
console.log(JSON.stringify({ env: summary.env, thermalMax: summary.thermalMax, significance: summary.significance }, null, 2));
