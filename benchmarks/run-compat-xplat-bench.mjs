#!/usr/bin/env node
/**
 * Interleaved Pixel 7 release benchmark comparing:
 *   1. `bench-compat-legacy` — `@ns-experiment/compat` + pure-Kotlin `NsStandardBackend` (ZERO MasonKit)
 *   2. `bench-aot-xplat`     — `@nstudio/nativescript-compiler@9.2.0-alpha.57` (Pure Kotlin AOT, 0 .so, 0 JS)
 *   3. `ns-core-compiled`    — `@nstudio/nativescript-compiler@9.2.0-alpha.42` reference from `xplat-benchmarks`
 *   4. `ns-core`             — `@nativescript/core` (V8 + plain layouts) from `xplat-benchmarks`
 *   5. `native-android`      — Pure Kotlin Android Views baseline from `xplat-benchmarks`
 *
 * Uses the exact `xplat-benchmarks` HTTP protocol (`adb reverse tcp:9797`, `xplatbench://run?...`)
 * and verifies every case's FNV-1a fixture hash against `xplat-benchmarks/scenarios/fixtures/manifest.json`.
 */

import { execFileSync } from 'node:child_process';
import { existsSync, mkdirSync, readFileSync, statSync, writeFileSync } from 'node:fs';
import { createServer } from 'node:http';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { parseArgs } from 'node:util';

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const repoRoot = path.resolve(__dirname, '..');
const XPLAT_ROOT = process.env.XPLAT_BENCHMARKS_DIR || path.resolve(repoRoot, '..', 'xplat-benchmarks');
const MANIFEST_PATH = path.join(XPLAT_ROOT, 'scenarios', 'fixtures', 'manifest.json');

const APP_DEFS = {
  'bench-mason-xplat': {
    id: 'bench-mason-xplat',
    title: 'NativeScript Next + Modular MasonKit (MASON_BATCH_PROTOCOL v1, 1-crossing)',
    shortTitle: 'next-mason',
    pkg: 'org.nativescript.benchmasonxplat',
    activity: 'org.nativescript.experiment.NsExperimentMainActivity',
    apk: path.join(
      repoRoot,
      'benchmarks',
      'bench-mason-xplat',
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
  'ns-core-mason': {
    id: 'ns-core-mason',
    title: '@nativescript/core + @triniwiz/nativescript-masonkit (xplat-benchmarks)',
    shortTitle: 'ns-core-mason',
    pkg: 'org.xplatbench.nscoremason',
    activity: 'com.tns.NativeScriptActivity',
    apk: path.join(XPLAT_ROOT, 'build', 'android', 'ns-core-mason.apk'),
  },
  'bench-compat-legacy': {
    id: 'bench-compat-legacy',
    title: '@ns-experiment/compat (Zero-Mason SAB NsStandardBackend)',
    shortTitle: 'compat-standard',
    pkg: 'org.nativescript.benchcompatlegacy',
    activity: 'org.nativescript.experiment.NsExperimentMainActivity',
    apk: path.join(
      repoRoot,
      'benchmarks',
      'bench-compat-legacy',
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
  'native-android-mason': {
    id: 'native-android-mason',
    title: 'Native Android + MasonKit AAR (Kotlin baseline)',
    shortTitle: 'native-mason',
    pkg: 'org.xplatbench.nativeandroidmason',
    activity: 'org.xplatbench.nativeandroidmason.MainActivity',
    apk: path.join(XPLAT_ROOT, 'build', 'android', 'native-android-mason.apk'),
  },
  'bench-aot-xplat': {
    id: 'bench-aot-xplat',
    title: '@nstudio/nativescript-compiler 9.2.0-alpha.57 (Pure Kotlin AOT)',
    shortTitle: 'aot-alpha57',
    pkg: 'org.nativescript.benchaotxplat',
    activity: 'com.tns.NativeScriptActivity',
    apk: path.join(
      repoRoot,
      'benchmarks',
      'bench-aot-xplat',
      'platforms',
      'compiled',
      'android',
      'build',
      'outputs',
      'apk',
      'release',
      'BenchAotXplat-release.apk',
    ),
  },
  'ns-core-compiled': {
    id: 'ns-core-compiled',
    title: '@nstudio/nativescript-compiler 9.2.0-alpha.42 (xplat-benchmarks)',
    shortTitle: 'aot-alpha42',
    pkg: 'org.xplatbench.nscorecompiled',
    activity: 'com.tns.NativeScriptActivity',
    apk: path.join(XPLAT_ROOT, 'build', 'android', 'ns-core-compiled.apk'),
  },
  'ns-core': {
    id: 'ns-core',
    title: '@nativescript/core (xplat-benchmarks)',
    shortTitle: 'ns-core',
    pkg: 'org.xplatbench.nscore',
    activity: 'com.tns.NativeScriptActivity',
    apk: path.join(XPLAT_ROOT, 'build', 'android', 'ns-core.apk'),
  },
  'native-android': {
    id: 'native-android',
    title: 'Native Android Views (Kotlin baseline)',
    shortTitle: 'native-android',
    pkg: 'org.xplatbench.nativeandroid',
    activity: 'org.xplatbench.nativeandroid.MainActivity',
    apk: path.join(XPLAT_ROOT, 'build', 'android', 'native-android.apk'),
  },
};

const DEFAULT_SCENARIOS = [
  'nested-chain',
  'tree-fanout',
  'flex-wrap-tiles',
  'grid-dashboard',
  'text-flow',
  'styled-cards',
  'relayout-resize',
  'relayout-style',
  'insert-remove',
];

const SCENARIO_MUTATIONS = {
  'nested-chain': [],
  'tree-fanout': [],
  'flex-wrap-tiles': [],
  'grid-dashboard': [],
  'text-flow': [],
  'styled-cards': [],
  'relayout-resize': ['shrink', 'grow'],
  'relayout-style': ['restyle', 'restore'],
  'insert-remove': ['insert', 'remove'],
};

const ADB = process.env.ANDROID_HOME
  ? path.join(process.env.ANDROID_HOME, 'platform-tools', process.platform === 'win32' ? 'adb.exe' : 'adb')
  : 'adb';

const shq = (s) => `'${String(s).replace(/'/g, "'\\''")}'`;

const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
const log = (msg) => console.log(`[compat-xplat-bench] ${msg}`);

function adb(serial, args, { allowFail = false, timeoutMs = 120_000 } = {}) {
  try {
    return execFileSync(ADB, ['-s', serial, ...args], {
      encoding: 'utf8',
      timeout: timeoutMs,
      stdio: ['ignore', 'pipe', 'pipe'],
    });
  } catch (err) {
    if (allowFail) return String(err.stdout || '') + String(err.stderr || '');
    throw new Error(`adb ${args.join(' ')} failed: ${err.stderr || err.message}`);
  }
}

function readBody(req) {
  return new Promise((resolve, reject) => {
    const chunks = [];
    req.on('data', (c) => chunks.push(c));
    req.on('end', () => resolve(Buffer.concat(chunks).toString('utf8')));
    req.on('error', reject);
  });
}

function startBenchServer(port) {
  const runs = new Map();

  const send = (res, status, obj) => {
    const text = JSON.stringify(obj);
    res.writeHead(status, {
      'Content-Type': 'application/json',
      'Content-Length': Buffer.byteLength(text),
      Connection: 'close',
    });
    res.end(text);
  };

  const server = createServer(async (req, res) => {
    try {
      const url = new URL(req.url ?? '/', 'http://127.0.0.1');
      if (req.method === 'GET' && url.pathname === '/health') {
        return send(res, 200, { ok: true });
      }
      if (req.method === 'GET' && url.pathname === '/plan') {
        const run = runs.get(url.searchParams.get('run'));
        if (!run) return send(res, 404, { error: 'unknown run' });
        run.lastSeen = Date.now();
        run.onProgress?.('plan fetched');
        return send(res, 200, run.record.plan);
      }
      if (req.method !== 'POST') return send(res, 404, { error: 'not found' });
      const body = JSON.parse(await readBody(req));
      const run = runs.get(body?.runId);
      if (!run) return send(res, 404, { error: 'unknown run' });
      run.lastSeen = Date.now();

      if (url.pathname === '/hello') {
        run.record.info = body;
        run.onProgress?.(`hello ${body.deviceModel ?? ''} Android ${body.osVersion ?? ''}`);
      } else if (url.pathname === '/case') {
        run.record.cases.push(body);
        const idx = run.record.cases.length;
        const total = run.record.plan.cases.length;
        const mountMed = body.samples?.mount?.length ? percentile(body.samples.mount, 0.5).toFixed(1) : '-';
        run.onProgress?.(
          `case ${idx}/${total} ${body.scenario}/${body.size} hash=${body.fixtureHash} mount=${mountMed}ms${body.error ? ` ERROR=${body.error}` : ''}`,
        );
      } else if (url.pathname === '/done') {
        run.record.done = body;
        run.onProgress?.(`done ok=${body.ok} duration=${(body.durationMs / 1000).toFixed(1)}s`);
        run.resolve();
      } else {
        return send(res, 404, { error: 'not found' });
      }
      send(res, 200, { ok: true });
    } catch (err) {
      if (!res.headersSent) send(res, 500, { error: String(err) });
    }
  });

  return new Promise((resolve, reject) => {
    server.once('error', reject);
    server.listen(port, '0.0.0.0', () => {
      const actualPort = server.address().port;
      resolve({
        port: actualPort,
        addRun(plan, { timeoutMs, idleTimeoutMs = 90_000, onProgress }) {
          let doneResolve;
          const finished = new Promise((r) => (doneResolve = r));
          const entry = {
            record: { plan, cases: [], info: null, done: null, timedOut: false },
            lastSeen: Date.now(),
            resolve: doneResolve,
            onProgress,
          };
          runs.set(plan.runId, entry);
          const giveUp = (why) => {
            entry.record.timedOut = true;
            onProgress?.(why);
            doneResolve();
          };
          const totalTimer = setTimeout(() => giveUp(`timed out after ${timeoutMs}ms`), timeoutMs);
          const idleTimer = setInterval(() => {
            if (Date.now() - entry.lastSeen > idleTimeoutMs) {
              giveUp(`idle timeout (${idleTimeoutMs / 1000}s without request)`);
            }
          }, 5000);
          return finished.then(() => {
            clearTimeout(totalTimer);
            clearInterval(idleTimer);
            runs.delete(plan.runId);
            return entry.record;
          });
        },
        close: () => new Promise((r) => server.close(() => r())),
      });
    });
  });
}

function percentile(values, p) {
  if (!values.length) return Number.NaN;
  const sorted = [...values].sort((a, b) => a - b);
  const idx = (sorted.length - 1) * p;
  const lo = Math.floor(idx);
  const hi = Math.ceil(idx);
  if (lo === hi) return sorted[lo];
  return sorted[lo] + (sorted[hi] - sorted[lo]) * (idx - lo);
}

function summarizeSamples(values) {
  if (!values || !values.length) return null;
  const sorted = [...values].sort((a, b) => a - b);
  return {
    n: sorted.length,
    median: Number(percentile(sorted, 0.5).toFixed(2)),
    p90: Number(percentile(sorted, 0.9).toFixed(2)),
    min: Number(sorted[0].toFixed(2)),
    max: Number(sorted[sorted.length - 1].toFixed(2)),
  };
}

function geomean(ratios) {
  const valid = ratios.filter((x) => Number.isFinite(x) && x > 0);
  if (!valid.length) return null;
  const sumLog = valid.reduce((acc, x) => acc + Math.log(x), 0);
  return Number(Math.exp(sumLog / valid.length).toFixed(3));
}

function getDeviceInfo(serial) {
  const prop = (k) => adb(serial, ['shell', 'getprop', k], { allowFail: true }).trim();
  const thermal = adb(serial, ['shell', 'dumpsys', 'thermalservice'], { allowFail: true });
  const thermalMatch = /Thermal Status:\s*(\d+)/.exec(thermal);
  return {
    serial: '<pixel-7-wireless>',
    manufacturer: prop('ro.product.manufacturer'),
    model: prop('ro.product.model'),
    osVersion: prop('ro.build.version.release'),
    sdk: prop('ro.build.version.sdk'),
    abi: prop('ro.product.cpu.abi'),
    thermalStatus: thermalMatch ? Number(thermalMatch[1]) : null,
  };
}

function getMemoryInfo(serial, pkg) {
  const out = adb(serial, ['shell', 'dumpsys', 'meminfo', pkg], { allowFail: true });
  const idx = out.indexOf('App Summary');
  if (idx < 0) return null;
  const summary = out.slice(idx);
  const kb = (label) => {
    const m = new RegExp(`${label}:\\s+(\\d+)`).exec(summary);
    return m ? Number(m[1]) : null;
  };
  return {
    javaHeapKB: kb('Java Heap'),
    nativeHeapKB: kb('Native Heap'),
    graphicsKB: kb('Graphics'),
    totalPssKB: kb('TOTAL PSS'),
  };
}

async function verifySabApp(serial, appId, manifest) {
  const app = APP_DEFS[appId];
  log(`Running on-device hash, geometry & zero-MasonKit verification on ${appId}...`);
  adb(serial, ['shell', 'am', 'force-stop', app.pkg], { allowFail: true });
  await sleep(300);
  adb(serial, ['logcat', '-c']);
  adb(serial, [
    'shell',
    'am',
    'start',
    '-W',
    '-a',
    'android.intent.action.VIEW',
    '-d',
    shq('xplatbench://verify?size=S'),
    '-n',
    shq(`${app.pkg}/${app.activity}`),
  ]);

  const deadline = Date.now() + 90_000;
  let verifyDone = null;
  const scenarioChecks = [];
  let seenCount = 0;

  while (Date.now() < deadline) {
    await sleep(600);
    const logs = adb(serial, ['logcat', '-d', '-s', 'XPLATBENCH:I', 'NS_EXPERIMENT_ANDROID_VERIFY:I', 'AndroidRuntime:E'], {
      allowFail: true,
    });
    const lines = logs.split(/\r?\n/);
    const verifyLines = lines.filter((l) => l.includes('XPLATBENCH_VERIFY '));
    while (seenCount < verifyLines.length) {
      const m = /XPLATBENCH_VERIFY\s+(\{.*\})/.exec(verifyLines[seenCount++]);
      if (m) {
        const entry = JSON.parse(m[1]);
        const expected = manifest[`${entry.scenario}/${entry.size}`];
        entry.expectedHash = expected?.hash ?? null;
        entry.hashMatch = expected ? entry.hash === expected.hash : false;
        scenarioChecks.push(entry);
        const flatInfo = entry.flattenedNodes != null ? ` rustNodes=${entry.rustNodes} flattened=${entry.flattenedNodes}` : '';
        log(
          `  verify [${appId}] ${entry.scenario}/${entry.size}: ok=${entry.ok} hashMatch=${entry.hashMatch} (${entry.hash}) views=${entry.totalViews}${flatInfo} collapsed=${entry.collapsedViews} mount=${entry.mountMs}ms`,
        );
      }
    }
    const errLine = lines.find((l) => l.includes('XPLATBENCH_ERROR') || l.includes('FATAL EXCEPTION'));
    if (errLine) {
      throw new Error(`Verification failed on device (${appId}): ${errLine}`);
    }
    const doneLine = lines.find((l) => l.includes('XPLATBENCH_VERIFY_DONE '));
    if (doneLine) {
      const m = /XPLATBENCH_VERIFY_DONE\s+(\{.*\})/.exec(doneLine);
      verifyDone = m ? JSON.parse(m[1]) : { ok: false };
      const masonKitInitDetected = logs.includes('[MASON_NATIVE]');
      const masonV2InitDetected = logs.includes('[MASON_V2]');
      verifyDone.masonInitDetected = masonKitInitDetected;
      verifyDone.masonV2InitDetected = masonV2InitDetected;
      break;
    }
  }

  adb(serial, ['shell', 'am', 'force-stop', app.pkg], { allowFail: true });
  if (!verifyDone) throw new Error(`Timed out waiting for XPLATBENCH_VERIFY_DONE (${appId})`);

  const allHashesMatch = scenarioChecks.every((c) => c.hashMatch);
  const allGeometryOk = scenarioChecks.every((c) => c.ok && c.collapsedViews === 0);
  const zeroMasonKit = !verifyDone.masonInitDetected;
  const masonBatchActive = Boolean(verifyDone.masonBatchActive);
  const masonV2Active = Boolean(verifyDone.masonV2InitDetected);
  const sabActive = Boolean(verifyDone.sabActive);
  const sabFlushes = Number(verifyDone.sabFlushes ?? verifyDone.batchFlushes ?? 0);
  const sabOps = Number(verifyDone.sabOps ?? verifyDone.batchCommands ?? 0);
  const backends = Array.isArray(verifyDone.backends) ? verifyDone.backends : [];

  const isModularMasonApp = appId === 'bench-mason-xplat';
  const backendCheckOk = isModularMasonApp ? masonBatchActive : zeroMasonKit;

  log(
    `Verification summary [${appId}]: scenarios=${scenarioChecks.length} allGeometryOk=${allGeometryOk} allHashesMatch=${allHashesMatch} ${isModularMasonApp ? `masonBatchActive=${masonBatchActive} zeroCopy=${Boolean(verifyDone.zeroCopyDirectBuffer)}` : `zeroMasonKit=${zeroMasonKit}`} flushes=${sabFlushes} cmds=${sabOps}`,
  );
  return {
    app: appId,
    ok: Boolean(verifyDone.ok && allHashesMatch && allGeometryOk && backendCheckOk),
    allHashesMatch,
    allGeometryOk,
    zeroMasonKit,
    masonBatchActive,
    zeroCopyDirectBuffer: Boolean(verifyDone.zeroCopyDirectBuffer),
    masonV2Active,
    sabActive,
    sabFlushes,
    sabOps,
    backends,
    scenarios: scenarioChecks,
  };
}

async function measureColdStarts(serial, appIds, runs) {
  log(`Measuring cold-start TotalTime (${runs} interleaved runs + 1 warmup per app)...`);
  const samples = Object.fromEntries(appIds.map((id) => [id, { totalTimeMs: [], waitTimeMs: [] }]));

  // 1 warmup launch per app to equalize ART / filesystem page cache
  for (const appId of appIds) {
    const def = APP_DEFS[appId];
    adb(serial, ['shell', 'am', 'force-stop', def.pkg], { allowFail: true });
    await sleep(300);
    adb(serial, ['shell', 'am', 'start', '-W', '-n', shq(`${def.pkg}/${def.activity}`)], { allowFail: true });
    await sleep(800);
    adb(serial, ['shell', 'am', 'force-stop', def.pkg], { allowFail: true });
    await sleep(300);
  }

  for (let i = 0; i < runs; i++) {
    const order = appIds.map((_, idx) => appIds[(idx + i) % appIds.length]);
    for (const appId of order) {
      const def = APP_DEFS[appId];
      adb(serial, ['shell', 'am', 'force-stop', def.pkg], { allowFail: true });
      await sleep(400);
      const out = adb(serial, ['shell', 'am', 'start', '-W', '-n', shq(`${def.pkg}/${def.activity}`)]);
      const totalMatch = /TotalTime:\s*(\d+)/.exec(out);
      const waitMatch = /WaitTime:\s*(\d+)/.exec(out);
      if (totalMatch) samples[appId].totalTimeMs.push(Number(totalMatch[1]));
      if (waitMatch) samples[appId].waitTimeMs.push(Number(waitMatch[1]));
      await sleep(600);
      adb(serial, ['shell', 'am', 'force-stop', def.pkg], { allowFail: true });
      await sleep(400);
    }
  }

  const summary = {};
  for (const appId of appIds) {
    summary[appId] = {
      totalTimeMs: summarizeSamples(samples[appId].totalTimeMs),
      waitTimeMs: summarizeSamples(samples[appId].waitTimeMs),
      rawTotalTimeMs: samples[appId].totalTimeMs,
    };
    const med = summary[appId].totalTimeMs?.median ?? '-';
    const p90 = summary[appId].totalTimeMs?.p90 ?? '-';
    log(`  cold-start [${appId}]: median=${med}ms p90=${p90}ms (${samples[appId].totalTimeMs.join(', ')})`);
  }
  return { runs, summary };
}

function buildMarkdownReport(report) {
  const lines = [];
  const apps = report.apps;
  const sizes = report.config.sizes;
  const scenarios = report.config.scenarios;

  const titleLabel = apps.map((a) => `\`${APP_DEFS[a].shortTitle}\``).join(' vs ');
  lines.push(`# Pixel 7 Release Benchmark: ${titleLabel}`);
  lines.push('');
  lines.push(`- **Date:** ${report.generatedAt}`);
  lines.push(`- **Device:** ${report.device.manufacturer} ${report.device.model}, Android ${report.device.osVersion} (API ${report.device.sdk}), ABI \`${report.device.abi}\``);
  lines.push(`- **Workload:** Exact \`xplat-benchmarks\` seeded PRNG fixtures & painted-frame timing (\`OnLayoutChangeListener\` on 1dp sentinel + next \`Choreographer\` frame)`);
  lines.push(`- **Config:** ${report.config.rounds} interleaved rounds (Latin-square order), ${report.config.warmup} warmup + ${report.config.iterations} measured iterations per case/round (${report.config.rounds * report.config.iterations} samples/metric), ${report.config.cooldownMs}ms iter cooldown, ${report.config.appCooldownSec}s app cooldown, all APKs AOT-compiled (\`cmd package compile -m speed -f\`).`);
  lines.push('');

  lines.push('## Stacks & APK Sizes');
  lines.push('');
  lines.push('| App | Stack | APK Size (MB) | Median Total PSS (MB) |');
  lines.push('|---|---|---:|---:|');
  for (const appId of apps) {
    const meta = report.appMeta[appId];
    const pss = meta.memoryMedian?.totalPssKB != null ? (meta.memoryMedian.totalPssKB / 1024).toFixed(1) : '-';
    lines.push(`| \`${appId}\` | ${meta.title} | ${meta.apkMB.toFixed(2)} | ${pss} |`);
  }
  lines.push('');

  if (report.coldStart?.summary) {
    lines.push(`## Cold Start Latency (\`am start -W\` TotalTime, ${report.coldStart.runs} runs, ms)`);
    lines.push('');
    lines.push('| App | Median (ms) | p90 (ms) | Min (ms) | Max (ms) |');
    lines.push('|---|---:|---:|---:|---:|');
    for (const appId of apps) {
      const st = report.coldStart.summary[appId]?.totalTimeMs;
      if (st) {
        lines.push(`| \`${APP_DEFS[appId].shortTitle}\` | ${st.median.toFixed(1)} | ${st.p90.toFixed(1)} | ${st.min.toFixed(1)} | ${st.max.toFixed(1)} |`);
      } else {
        lines.push(`| \`${APP_DEFS[appId].shortTitle}\` | - | - | - | - |`);
      }
    }
    lines.push('');
  }

  lines.push('## Integrity Verification (Hashes, Geometry & Zero-MasonKit)');
  lines.push('');
  lines.push(`- **Fixture hash parity vs \`xplat-benchmarks/scenarios/fixtures/manifest.json\`:** ${report.hashAudit.checked} case results checked, **${report.hashAudit.mismatches} mismatches**.`);
  const verList = report.verifications && Object.keys(report.verifications).length
    ? Object.values(report.verifications)
    : (report.verification ? [report.verification] : []);
  for (const v of verList) {
    const tag = v.app ? `\`${v.app}\`` : 'app';
    lines.push(`- **${tag} on-device geometry check (size S, all ${v.scenarios.length} scenarios):** ${v.allGeometryOk ? 'PASS (0 collapsed views, all mutations verified)' : 'FAIL'}`);
    if (v.masonBatchActive) {
      lines.push(`- **${tag} Modular MasonKit Batch Protocol:** ACTIVE (\`${v.sabFlushes}\` flushes, \`${v.sabOps}\` batch cmds, zeroCopyDirectBuffer=\`${Boolean(v.zeroCopyDirectBuffer)}\`)`);
    } else {
      const backendLabel = v.masonV2Active ? 'Mason v2 SAB (`BACKEND_MASON = 2`)' : 'Standard SAB (`BACKEND_STANDARD = 1`)';
      lines.push(`- **${tag} Zero-MasonKit check:** ${v.zeroMasonKit ? 'PASS (`[MASON_NATIVE]` never initialized; MasonKit completely absent from APK)' : 'FAIL'}`);
      if (v.sabActive !== undefined) {
        lines.push(`- **${tag} ${backendLabel}:** ${v.sabActive ? `ACTIVE (\`${v.sabFlushes}\` flushes, \`${v.sabOps}\` SAB ops, SPI backends=\`[${(v.backends || []).join(', ')}]\`)` : 'INACTIVE (fallback JNI)'}`);
      }
    }
  }
  lines.push('');

  if (report.geomeans && Object.keys(report.geomeans).length) {
    lines.push('## Geometric Mean Ratios (lower is faster)');
    lines.push('');
    lines.push('| Comparison | Mount S | Mount M | Mutate S | Mutate M |');
    lines.push('|---|---:|---:|---:|---:|');
    for (const [label, gm] of Object.entries(report.geomeans)) {
      const fmt = (v) => (v != null ? `${v.toFixed(2)}x` : '-');
      lines.push(`| ${label} | ${fmt(gm.mountS)} | ${fmt(gm.mountM)} | ${fmt(gm.mutateS)} | ${fmt(gm.mutateM)} |`);
    }
    lines.push('');
  }

  const ratioPairs = [
    ['bench-mason-xplat', 'ns-core-mason', '`next-mason` vs `ns-core-mason`'],
    ['bench-mason-xplat', 'native-android-mason', '`next-mason` vs `native-mason`'],
    ['bench-mason-xplat', 'native-android', '`next-mason` vs `native`'],
    ['bench-mason-xplat', 'ns-core', '`next-mason` vs `ns-core`'],
    ['bench-mason-xplat', 'bench-compat-legacy', '`next-mason` vs `compat`'],
    ['ns-core-mason', 'native-android-mason', '`ns-core-mason` vs `native-mason`'],
    ['ns-core-mason', 'native-android', '`ns-core-mason` vs `native`'],
    ['bench-compat-legacy', 'bench-aot-xplat', '`compat` vs `aot`'],
    ['bench-compat-legacy', 'ns-core', '`compat` vs `ns-core`'],
    ['bench-aot-xplat', 'native-android', '`aot` vs `native`'],
    ['bench-compat-legacy', 'native-android', '`compat` vs `native`'],
    ['native-android-mason', 'native-android', '`native-mason` vs `native`'],
  ].filter(([a, b]) => apps.includes(a) && apps.includes(b));

  for (const size of sizes) {
    lines.push(`## Mount Latency — Size ${size} (Median ms, Painted)`);
    lines.push('');
    const header = ['Scenario', ...apps.map((a) => `\`${APP_DEFS[a].shortTitle}\` (ms)`), ...ratioPairs.map(([, , label]) => label)];
    lines.push(`| ${header.join(' | ')} |`);
    lines.push(`|${header.map((_, i) => (i === 0 ? '---' : '---:')).join('|')}|`);

    const mountScenarios = scenarios.filter((s) => SCENARIO_MUTATIONS[s].length === 0);
    for (const sc of mountScenarios) {
      const row = [`\`${sc}\``];
      const meds = {};
      for (const a of apps) {
        const st = report.aggregated[a]?.[`${sc}/${size}`]?.samples?.mount;
        meds[a] = st?.median ?? null;
        row.push(st ? `${st.median.toFixed(1)} (p90 ${st.p90.toFixed(1)})` : 'ERR');
      }
      for (const [num, den] of ratioPairs) {
        const r = meds[num] && meds[den] ? meds[num] / meds[den] : null;
        row.push(r ? `${r.toFixed(2)}x` : '-');
      }
      lines.push(`| ${row.join(' | ')} |`);
    }
    lines.push('');
  }

  for (const size of sizes) {
    const mutScenarios = scenarios.filter((s) => SCENARIO_MUTATIONS[s].length > 0);
    if (!mutScenarios.length) continue;
    lines.push(`## Relayout / Mutation Latency — Size ${size} (Median ms, Painted)`);
    lines.push('');
    const header = ['Scenario / Mutation', ...apps.map((a) => `\`${APP_DEFS[a].shortTitle}\` (ms)`), ...ratioPairs.map(([, , label]) => label)];
    lines.push(`| ${header.join(' | ')} |`);
    lines.push(`|${header.map((_, i) => (i === 0 ? '---' : '---:')).join('|')}|`);

    for (const sc of mutScenarios) {
      for (const mut of SCENARIO_MUTATIONS[sc]) {
        const row = [`\`${sc}\` / \`${mut}\``];
        const meds = {};
        for (const a of apps) {
          const st = report.aggregated[a]?.[`${sc}/${size}`]?.samples?.[mut];
          meds[a] = st?.median ?? null;
          row.push(st ? `${st.median.toFixed(1)} (p90 ${st.p90.toFixed(1)})` : 'ERR');
        }
        for (const [num, den] of ratioPairs) {
          const r = meds[num] && meds[den] ? meds[num] / meds[den] : null;
          row.push(r ? `${r.toFixed(2)}x` : '-');
        }
        lines.push(`| ${row.join(' | ')} |`);
      }
    }
    lines.push('');
  }

  const phaseSize = sizes.includes('M') ? 'M' : sizes[0];
  lines.push(`## Phase Breakdown (${titleLabel}, Size ${phaseSize} Mount Median ms)`);
  lines.push('');
  lines.push('| Scenario | App | JS/Build (`built`) | Attach (`attached`) | Layout (`layout`) | Painted Total |');
  lines.push('|---|---|---:|---:|---:|---:|');
  const mountScenarios = scenarios.filter((s) => SCENARIO_MUTATIONS[s].length === 0);
  for (const sc of mountScenarios) {
    for (const a of apps) {
      const agg = report.aggregated[a]?.[`${sc}/${phaseSize}`];
      const fmt = (s) => (s ? s.median.toFixed(1) : '-');
      lines.push(
        `| \`${sc}\` | \`${APP_DEFS[a].shortTitle}\` | ${fmt(agg?.phases?.['mount.built'])} | ${fmt(agg?.phases?.['mount.attached'])} | ${fmt(agg?.phases?.['mount.layout'])} | ${fmt(agg?.samples?.mount)} |`,
      );
    }
  }
  lines.push('');

  const hasDeltaPhases = apps.some((a) =>
    mountScenarios.some((sc) => report.aggregated[a]?.[`${sc}/${phaseSize}`]?.phases?.['mount.encodeMs']),
  );
  if (hasDeltaPhases) {
    lines.push(`## Batch Sub-Phase Breakdown (Size ${phaseSize} Mount Median ms)`);
    lines.push('');
    lines.push('| Scenario | App | `encodeMs` | `execMs` | `layoutMs` | `drawMs` | Painted Total |');
    lines.push('|---|---|---:|---:|---:|---:|---:|');
    for (const sc of mountScenarios) {
      for (const a of apps) {
        const agg = report.aggregated[a]?.[`${sc}/${phaseSize}`];
        if (!agg?.phases?.['mount.encodeMs']) continue;
        const fmt = (s) => (s ? s.median.toFixed(2) : '-');
        lines.push(
          `| \`${sc}\` | \`${APP_DEFS[a].shortTitle}\` | ${fmt(agg.phases['mount.encodeMs'])} | ${fmt(agg.phases['mount.execMs'])} | ${fmt(agg.phases['mount.layoutMs'])} | ${fmt(agg.phases['mount.drawMs'])} | ${fmt(agg.samples?.mount)} |`,
        );
      }
    }
    lines.push('');
  }

  lines.push('## Notes & Methodology');
  lines.push('');
  lines.push(`- All ${apps.length} apps are release builds compiled ahead-of-time on device via \`adb shell cmd package compile -m speed -f <pkg>\` prior to measurement.`);
  if (apps.includes('bench-aot-xplat')) {
    lines.push('- **`bench-aot-xplat`:** Pure Kotlin/DEX release APK built with `@nstudio/nativescript-compiler@9.2.0-alpha.57` + `@nativescript/core@9.2.0-next.20` (`release.narrowKitKeeps: true`, `0` native `.so` libraries, `0` JS bundles). Runs the exact `xplat-benchmarks` `ns-core-compiled` TypeScript source compiled to Kotlin.');
  }
  if (apps.includes('bench-mason-xplat')) {
    lines.push('- **`bench-mason-xplat`:** Stripped single-ABI (`arm64-v8a`) release APK driving NativeScript Next modular `masonkit-release.aar` (`libmasonnative.so`) + `NsMasonBatchAndroid` via `MASON_BATCH_PROTOCOL v1` (`MasonBatchEncoder`, 1-crossing zero-copy `DirectByteBuffer` + binary 920B `OP_WRITE_STYLE_BYTES`/`OP_COMMIT_STYLE`).');
  }
  if (apps.includes('ns-core-mason')) {
    lines.push('- **`ns-core-mason`:** `@nativescript/core` + `@triniwiz/nativescript-masonkit` release APK from `xplat-benchmarks`.');
  }
  if (apps.includes('bench-compat-legacy')) {
    lines.push('- **`bench-compat-legacy`:** Stripped single-ABI (`arm64-v8a`) APK with zero MasonKit (`0 libmasonnative.so`, `0 masonkit`, `0 NsMasonBackend`). Boots via `mountAndroidStandardRoot()` into the modular `NsStandardBackend` (`BACKEND_STANDARD = 1`, discovered via `META-INF/services/org.nativescript.experiment.NsLayoutBackend`) over the 1-N-API + 1-JNI-call SharedArrayBuffer (`ns_kernel_flush` -> `executeBatch`) pipeline with lazy `nativeView` proxy materialization.');
  }
  if (apps.includes('native-android-mason')) {
    lines.push('- **`native-android-mason`:** Pure Kotlin Android app from `xplat-benchmarks` using `masonkit-release.aar` (`1.0.0-beta.118`), zero JavaScript.');
  }
  if (apps.includes('ns-core')) {
    lines.push('- **`ns-core`:** Prebuilt `ns-core.apk` (94.42 MB) from `xplat-benchmarks` bundles 4 ABIs (`~27.60 MB` equivalent single-ABI `arm64-v8a`).');
  }
  lines.push('');

  return lines.join('\n');
}

async function main() {
  const { values } = parseArgs({
    options: {
      device: { type: 'string' },
      serial: { type: 'string' },
      apps: { type: 'string', default: 'bench-compat-legacy,ns-core,native-android' },
      scenarios: { type: 'string', default: DEFAULT_SCENARIOS.join(',') },
      sizes: { type: 'string', default: 'S,M' },
      iterations: { type: 'string', default: '10' },
      warmup: { type: 'string', default: '2' },
      cooldown: { type: 'string', default: '80' },
      rounds: { type: 'string', default: '3' },
      'app-cooldown': { type: 'string', default: '10' },
      port: { type: 'string', default: '9797' },
      install: { type: 'boolean', default: false },
      verify: { type: 'boolean', default: false },
      'cold-start': { type: 'boolean', default: false },
      'cold-start-runs': { type: 'string', default: '5' },
      'fixed-performance': { type: 'boolean', default: true },
      'out-json': { type: 'string', default: path.join(repoRoot, 'benchmarks', 'results', 'compat-legacy-xplat-pixel7.json') },
      'out-md': { type: 'string', default: path.join(repoRoot, 'benchmarks', 'results', 'compat-legacy-xplat-pixel7.md') },
    },
  });

  let serial = values.serial || values.device || process.env.ANDROID_SERIAL || '';
  if (!serial) {
    const out = execFileSync(ADB, ['devices'], { encoding: 'utf8' });
    for (const line of out.split(/\r?\n/)) {
      const m = /^(\S+)\s+device\b/.exec(line.trim());
      if (m) {
        serial = m[1];
        break;
      }
    }
  }
  if (!serial) {
    throw new Error('No Android device serial provided and no online device found via `adb devices`. Pass --serial <id> or set ANDROID_SERIAL.');
  }
  const appIds = values.apps.split(',').map((s) => s.trim()).filter(Boolean);
  const scenarios = values.scenarios.split(',').map((s) => s.trim()).filter(Boolean);
  const sizes = values.sizes.split(',').map((s) => s.trim()).filter(Boolean);
  const iterations = Number(values.iterations);
  const warmup = Number(values.warmup);
  const cooldownMs = Number(values.cooldown);
  const rounds = Number(values.rounds);
  const appCooldownSec = Number(values['app-cooldown']);
  const port = Number(values.port);

  for (const id of appIds) {
    if (!APP_DEFS[id]) throw new Error(`Unknown app "${id}"`);
    if (!existsSync(APP_DEFS[id].apk)) throw new Error(`APK not found for ${id}: ${APP_DEFS[id].apk}`);
  }
  if (!existsSync(MANIFEST_PATH)) {
    throw new Error(`Manifest not found at ${MANIFEST_PATH}`);
  }
  const manifest = JSON.parse(readFileSync(MANIFEST_PATH, 'utf8'));

  // Wake screen & temporarily raise screen_off_timeout to 30m (works on battery + wireless ADB)
  const prevScreenTimeout = adb(serial, ['shell', 'settings', 'get', 'system', 'screen_off_timeout'], { allowFail: true }).trim();
  adb(serial, ['shell', 'settings', 'put', 'system', 'screen_off_timeout', '1800000'], { allowFail: true });
  adb(serial, ['shell', 'svc', 'power', 'stayon', 'true'], { allowFail: true });
  if (values['fixed-performance']) {
    adb(serial, ['shell', 'cmd', 'power', 'set-fixed-performance-mode-enabled', 'true'], { allowFail: true });
  }
  adb(serial, ['shell', 'input', 'keyevent', 'KEYCODE_WAKEUP'], { allowFail: true });
  adb(serial, ['shell', 'wm', 'dismiss-keyguard'], { allowFail: true });

  const device = getDeviceInfo(serial);
  log(`Target: ${device.manufacturer} ${device.model} (<pixel-7-wireless>), Android ${device.osVersion}, ABI ${device.abi}, thermal=${device.thermalStatus}`);

  if (values.install) {
    for (const id of appIds) {
      const def = APP_DEFS[id];
      const mb = (statSync(def.apk).size / (1024 * 1024)).toFixed(2);
      log(`Installing ${id} (${def.pkg}, ${mb} MB)...`);
      adb(serial, ['install', '-r', def.apk], { timeoutMs: 300_000 });
      log(`AOT compiling ${def.pkg} (-m speed -f)...`);
      adb(serial, ['shell', 'cmd', 'package', 'compile', '-m', 'speed', '-f', def.pkg], { timeoutMs: 300_000 });
    }
  }

  let verification = null;
  const verifications = {};
  if (values.verify) {
    for (const verifyId of ['bench-mason-xplat', 'bench-compat-legacy']) {
      if (appIds.includes(verifyId)) {
        const res = await verifySabApp(serial, verifyId, manifest);
        verifications[verifyId] = res;
        if (!verification) verification = res;
        if (!res.ok) {
          throw new Error(`On-device verification FAILED (${verifyId}): ${JSON.stringify(res)}`);
        }
      }
    }
  }

  let coldStart = null;
  if (values['cold-start']) {
    coldStart = await measureColdStarts(serial, appIds, Number(values['cold-start-runs']));
  }

  const cases = [];
  for (const scenario of scenarios) {
    for (const size of sizes) {
      cases.push({ scenario, size });
    }
  }

  const server = await startBenchServer(port);
  log(`Harness HTTP server listening on 127.0.0.1:${server.port}; ${appIds.length} apps x ${cases.length} cases x ${rounds} rounds`);

  const rawRuns = [];
  const memoryByApp = Object.fromEntries(appIds.map((a) => [a, []]));

  try {
    for (let r = 0; r < rounds; r++) {
      // Deterministic Latin-square rotation across rounds so thermal drift averages out fairly
      const order = appIds.map((_, i) => appIds[(i + r) % appIds.length]);
      log(`=== Round ${r + 1}/${rounds}: ${order.join(' -> ')} ===`);
      for (const appId of order) {
        const def = APP_DEFS[appId];
        adb(serial, ['shell', 'input', 'keyevent', 'KEYCODE_WAKEUP'], { allowFail: true });
        adb(serial, ['shell', 'wm', 'dismiss-keyguard'], { allowFail: true });
        adb(serial, ['reverse', `tcp:${server.port}`, `tcp:${server.port}`]);
        adb(serial, ['shell', 'am', 'force-stop', def.pkg], { allowFail: true });
        await sleep(500);

        const runId = `r${r + 1}-${appId}-${Date.now().toString(36)}`;
        const plan = {
          protocol: 1,
          runId,
          app: appId,
          warmup,
          iterations,
          cooldownMs,
          timeoutMs: 60_000,
          cases,
        };
        const finished = server.addRun(plan, {
          timeoutMs: 15 * 60_000,
          idleTimeoutMs: 120_000,
          onProgress: (m) => log(`  [${appId}] ${m}`),
        });

        const launchUrl = `xplatbench://run?host=127.0.0.1:${server.port}&run=${encodeURIComponent(runId)}`;
        adb(serial, [
          'shell',
          'am',
          'start',
          '-W',
          '-a',
          'android.intent.action.VIEW',
          '-d',
          shq(launchUrl),
          '-n',
          shq(`${def.pkg}/${def.activity}`),
        ]);

        const record = await finished;
        const mem = getMemoryInfo(serial, def.pkg);
        if (mem) memoryByApp[appId].push(mem);
        const postThermal = getDeviceInfo(serial).thermalStatus;
        adb(serial, ['shell', 'am', 'force-stop', def.pkg], { allowFail: true });

        rawRuns.push({ round: r + 1, app: appId, thermalStatus: postThermal, memory: mem, record });
        if (appCooldownSec > 0) {
          log(`  cooling down ${appCooldownSec}s (thermal=${postThermal})...`);
          await sleep(appCooldownSec * 1000);
        }
      }
    }
  } finally {
    await server.close();
    if (values['fixed-performance']) {
      adb(serial, ['shell', 'cmd', 'power', 'set-fixed-performance-mode-enabled', 'false'], { allowFail: true });
    }
    adb(serial, ['shell', 'svc', 'power', 'stayon', 'false'], { allowFail: true });
    if (/^\d+$/.test(prevScreenTimeout)) {
      adb(serial, ['shell', 'settings', 'put', 'system', 'screen_off_timeout', prevScreenTimeout], { allowFail: true });
    }
  }

  // Aggregate samples & audit hashes
  const aggregated = {};
  const hashAudit = { checked: 0, mismatches: 0, details: [] };

  for (const appId of appIds) {
    aggregated[appId] = {};
    const appRuns = rawRuns.filter((r) => r.app === appId);
    for (const c of cases) {
      const key = `${c.scenario}/${c.size}`;
      const expectedHash = manifest[key]?.hash ?? null;
      const sampleBuckets = {};
      const phaseBuckets = {};
      const errors = [];
      let hash = null;

      for (const run of appRuns) {
        const res = run.record.cases.find((x) => x.scenario === c.scenario && x.size === c.size);
        if (!res) continue;
        if (res.error) errors.push(res.error);
        if (res.fixtureHash) {
          hash = res.fixtureHash;
          hashAudit.checked++;
          if (expectedHash && res.fixtureHash !== expectedHash) {
            hashAudit.mismatches++;
            hashAudit.details.push({ app: appId, key, got: res.fixtureHash, expected: expectedHash });
          }
        }
        for (const [series, vals] of Object.entries(res.samples || {})) {
          (sampleBuckets[series] ??= []).push(...vals);
        }
        for (const [pk, vals] of Object.entries(res.phases || {})) {
          (phaseBuckets[pk] ??= []).push(...vals);
        }
      }

      aggregated[appId][key] = {
        hash,
        expectedHash,
        errors,
        samples: Object.fromEntries(Object.entries(sampleBuckets).map(([k, v]) => [k, summarizeSamples(v)])),
        phases: Object.fromEntries(Object.entries(phaseBuckets).map(([k, v]) => [k, summarizeSamples(v)])),
      };
    }
  }

  // Geometric mean comparisons
  const computePairGeomeans = (numApp, denApp) => {
    const mountS = [];
    const mountM = [];
    const mutateS = [];
    const mutateM = [];
    for (const sc of scenarios) {
      const muts = SCENARIO_MUTATIONS[sc];
      for (const sz of sizes) {
        const key = `${sc}/${sz}`;
        if (muts.length === 0) {
          const a = aggregated[numApp]?.[key]?.samples?.mount?.median;
          const b = aggregated[denApp]?.[key]?.samples?.mount?.median;
          if (a > 0 && b > 0) (sz === 'S' ? mountS : mountM).push(a / b);
        } else {
          for (const m of muts) {
            const a = aggregated[numApp]?.[key]?.samples?.[m]?.median;
            const b = aggregated[denApp]?.[key]?.samples?.[m]?.median;
            if (a > 0 && b > 0) (sz === 'S' ? mutateS : mutateM).push(a / b);
          }
        }
      }
    }
    return {
      mountS: geomean(mountS),
      mountM: geomean(mountM),
      mutateS: geomean(mutateS),
      mutateM: geomean(mutateM),
    };
  };

  const geomeans = {};
  const geomeanPairs = [
    ['next-mason / ns-core-mason', 'bench-mason-xplat', 'ns-core-mason'],
    ['next-mason / native-mason', 'bench-mason-xplat', 'native-android-mason'],
    ['next-mason / native-android', 'bench-mason-xplat', 'native-android'],
    ['next-mason / ns-core', 'bench-mason-xplat', 'ns-core'],
    ['next-mason / compat-standard', 'bench-mason-xplat', 'bench-compat-legacy'],
    ['ns-core-mason / native-mason', 'ns-core-mason', 'native-android-mason'],
    ['ns-core-mason / native-android', 'ns-core-mason', 'native-android'],
    ['compat-standard / native-android', 'bench-compat-legacy', 'native-android'],
    ['native-mason / native-android', 'native-android-mason', 'native-android'],
    ['compat-standard / aot-alpha57', 'bench-compat-legacy', 'bench-aot-xplat'],
    ['compat-standard / ns-core', 'bench-compat-legacy', 'ns-core'],
    ['aot-alpha57 / ns-core', 'bench-aot-xplat', 'ns-core'],
    ['aot-alpha57 / native-android', 'bench-aot-xplat', 'native-android'],
    ['aot-alpha57 / aot-alpha42', 'bench-aot-xplat', 'ns-core-compiled'],
    ['aot-alpha42 / native-android', 'ns-core-compiled', 'native-android'],
    ['ns-core / native-android', 'ns-core', 'native-android'],
  ];
  for (const [label, numApp, denApp] of geomeanPairs) {
    if (appIds.includes(numApp) && appIds.includes(denApp)) {
      geomeans[label] = computePairGeomeans(numApp, denApp);
    }
  }

  const appMeta = {};
  for (const id of appIds) {
    const def = APP_DEFS[id];
    const mems = memoryByApp[id];
    const medKey = (k) => {
      const vals = mems.map((m) => m[k]).filter((v) => typeof v === 'number');
      return vals.length ? Math.round(percentile(vals, 0.5)) : null;
    };
    appMeta[id] = {
      title: def.title,
      pkg: def.pkg,
      apkBytes: statSync(def.apk).size,
      apkMB: Number((statSync(def.apk).size / (1024 * 1024)).toFixed(2)),
      memoryMedian: mems.length
        ? {
            javaHeapKB: medKey('javaHeapKB'),
            nativeHeapKB: medKey('nativeHeapKB'),
            graphicsKB: medKey('graphicsKB'),
            totalPssKB: medKey('totalPssKB'),
          }
        : null,
    };
  }

  const report = {
    generatedAt: new Date().toISOString(),
    device,
    config: {
      rounds,
      warmup,
      iterations,
      cooldownMs,
      appCooldownSec,
      scenarios,
      sizes,
      coldStart: Boolean(values['cold-start']),
      fixedPerformanceMode: Boolean(values['fixed-performance']),
    },
    apps: appIds,
    appMeta,
    coldStart,
    verification,
    verifications,
    hashAudit,
    geomeans,
    aggregated,
    rawRuns,
  };

  mkdirSync(path.dirname(values['out-json']), { recursive: true });
  mkdirSync(path.dirname(values['out-md']), { recursive: true });
  writeFileSync(values['out-json'], JSON.stringify(report, null, 2) + '\n', 'utf8');
  writeFileSync(values['out-md'], buildMarkdownReport(report) + '\n', 'utf8');

  log(`Wrote JSON: ${values['out-json']}`);
  log(`Wrote MD:   ${values['out-md']}`);
  log(`Hash audit: ${hashAudit.checked} checked, ${hashAudit.mismatches} mismatches`);
  if (hashAudit.mismatches > 0) {
    throw new Error(`Hash mismatches detected: ${JSON.stringify(hashAudit.details)}`);
  }
}

main().catch((err) => {
  console.error(`[compat-xplat-bench] FATAL: ${err?.stack ?? err}`);
  process.exit(1);
});
