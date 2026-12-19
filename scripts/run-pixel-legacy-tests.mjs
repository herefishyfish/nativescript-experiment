#!/usr/bin/env node
/**
 * Builds, installs, and runs the unmodified `@nativescript/core` legacy automated test suites
 * on a real Android device (auto-detected via `adb devices` or `ANDROID_SERIAL`) using strict `@nativescript/core`
 * isolation (ZERO upstream fallback, ZERO MasonKit).
 *
 * Usage:
 *   node scripts/run-pixel-legacy-tests.mjs [serial] [--skip-build] [--clean] [--timeout=240] [--suites=SUITE1,SUITE2]
 */

import { existsSync, mkdirSync, readFileSync, writeFileSync } from 'node:fs';
import { execFileSync, spawn, spawnSync } from 'node:child_process';
import path from 'node:path';
import process from 'node:process';
import { fileURLToPath } from 'node:url';

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);
const REPO_ROOT = path.resolve(__dirname, '..');

const APP_ID = 'org.nativescript.experiment.automated';
const APP_NAME = 'NS Legacy Tests';
const ACTIVITY = `${APP_ID}/org.nativescript.experiment.NsExperimentMainActivity`;
function detectConnectedSerial() {
  const res = spawnSync('adb', ['devices'], { encoding: 'utf8' });
  if (res.status === 0 && res.stdout) {
    for (const line of res.stdout.split(/\r?\n/)) {
      const m = /^(\S+)\s+device\b/.exec(line.trim());
      if (m) return m[1];
    }
  }
  return '';
}

function parseArgs(argv) {
  let serial = process.env.ANDROID_SERIAL || '';
  let serialExplicit = false;
  let skipBuild = false;
  let clean = false;
  let timeoutSec = 240;
  let suites = null;
  let outMd = path.resolve(REPO_ROOT, '.ai/PIXEL_ANDROID_PARITY_REPORT.md');
  let outJson = path.resolve(REPO_ROOT, '.ai/PIXEL_ANDROID_PARITY_REPORT.json');

  for (let i = 0; i < argv.length; i += 1) {
    const arg = argv[i];
    if (arg === '--skip-build') {
      skipBuild = true;
    } else if (arg === '--clean') {
      clean = true;
    } else if (arg.startsWith('--timeout=')) {
      timeoutSec = Number(arg.slice('--timeout='.length));
    } else if (arg === '--timeout' && argv[i + 1]) {
      timeoutSec = Number(argv[++i]);
    } else if (arg.startsWith('--suites=')) {
      suites = arg.slice('--suites='.length);
    } else if (arg === '--suites' && argv[i + 1]) {
      suites = argv[++i];
    } else if (arg.startsWith('--serial=')) {
      serial = arg.slice('--serial='.length);
      serialExplicit = true;
    } else if (arg === '--serial' && argv[i + 1]) {
      serial = argv[++i];
      serialExplicit = true;
    } else if (arg === '--out-md' && argv[i + 1]) {
      outMd = path.resolve(argv[++i]);
    } else if (arg === '--out-json' && argv[i + 1]) {
      outJson = path.resolve(argv[++i]);
    } else if (!arg.startsWith('-') && !serialExplicit) {
      serial = arg;
      serialExplicit = true;
    }
  }

  if (!serial) {
    serial = detectConnectedSerial();
  }
  return { serial, skipBuild, clean, timeoutSec, suites, outMd, outJson };
}

function adbArgs(serial, args) {
  return serial ? ['-s', serial, ...args] : args;
}

function runAdbSync(serial, args, { allowFail = false, stdio = 'pipe' } = {}) {
  const res = spawnSync('adb', adbArgs(serial, args), {
    encoding: 'utf8',
    stdio,
  });
  if (res.error) throw res.error;
  if (!allowFail && res.status !== 0) {
    const detail = [res.stdout, res.stderr].filter(Boolean).join('\n').trim();
    throw new Error(`adb ${args.join(' ')} failed (${res.status})${detail ? `:\n${detail}` : ''}`);
  }
  return res;
}

function pickUnusedWindowsDrive() {
  const candidates = ['X:', 'Y:', 'Z:', 'W:', 'V:', 'U:', 'T:', 'S:'];
  for (const drive of candidates) {
    if (!existsSync(`${drive}\\`)) {
      return drive;
    }
  }
  throw new Error('No free Windows drive letter available for subst.');
}

function buildApkWithShortPath({ clean, suites, abi }) {
  const env = { ...process.env };
  if (suites) {
    env.NS_PIXEL_SUITES = suites;
  }

  let substDrive = null;
  let buildCwd = REPO_ROOT;

  if (process.platform === 'win32' && REPO_ROOT.length > 60) {
    substDrive = pickUnusedWindowsDrive();
    console.log(`[pixel-legacy-tests] Mapping long worktree path via subst ${substDrive} -> ${REPO_ROOT}`);
    execFileSync('cmd.exe', ['/c', 'subst', substDrive, REPO_ROOT], { stdio: 'inherit' });
    buildCwd = `${substDrive}\\`;
  }

  try {
    const args = [
      'scripts/build-android-app.mjs',
      'apps/automated-android',
      `--app-id=${APP_ID}`,
      `--app-name=${APP_NAME}`,
      `--abis=${abi}`,
      ...(clean ? ['--clean'] : []),
    ];
    console.log(`[pixel-legacy-tests] Running: node ${args.join(' ')} (cwd=${buildCwd})`);
    const res = spawnSync(process.execPath, args, {
      cwd: buildCwd,
      env,
      stdio: 'inherit',
    });
    if (res.status !== 0) {
      throw new Error(`build-android-app.mjs failed with exit code ${res.status}`);
    }
  } finally {
    if (substDrive) {
      try {
        execFileSync('cmd.exe', ['/c', 'subst', substDrive, '/D'], { stdio: 'ignore' });
      } catch {
        // ignore cleanup errors
      }
    }
  }
}

function normalizeFailureSignature(errorText) {
  if (!errorText) return 'unknown';
  const msg = String(errorText).trim();
  const refMatch = msg.match(/ReferenceError:\s*([A-Za-z0-9_$]+)\s+is not defined/);
  if (refMatch) return `global:${refMatch[1]}`;
  const typeMatch = msg.match(/TypeError:\s*([^\n]{1,90})/);
  if (typeMatch) return `typeerror:${typeMatch[1]}`;
  return msg.slice(0, 100);
}

function formatMarkdownReport(report) {
  const lines = [];
  const d = report.device || {};
  const s = report.summary || {};

  lines.push('# Pixel 7 On-Device Legacy `@nativescript/core` Parity Report');
  lines.push('');
  lines.push(`- **Generated at:** \`${report.generatedAt}\``);
  lines.push(`- **Device:** ${d.manufacturer ?? 'Google'} ${d.device ?? 'Pixel 7'} (Android ${d.release ?? '?'} / API ${d.sdk ?? '?'}, ABI \`${report.abi}\`, density ${d.density ?? '?'}x, ${d.widthPx ?? '?'}x${d.heightPx ?? '?'}px)`);
  lines.push(`- **Runner command:** \`node scripts/run-pixel-legacy-tests.mjs <adb-serial>\``);
  lines.push(`- **Architecture:** Zero-MasonKit (\`masonInitialized=${String(s.masonInitialized)}\`), pure-Kotlin \`NsLegacyLayouts\` + standard Android widgets via \`mountAndroidLegacyRoot()\` / \`NsAndroidRuntime.setLegacyRootView()\`, strict \`@nativescript/core\` isolation (ZERO upstream \`node_modules/@nativescript/core\` fallback).`);
  lines.push('');

  lines.push('## On-Device Summary');
  lines.push('');
  lines.push('| Metric | Count | Share |');
  lines.push('| --- | ---: | ---: |');
  const suitePct = s.totalSuites ? ((s.passingSuites / s.totalSuites) * 100).toFixed(1) : '0.0';
  const testPct = s.totalTests ? ((s.passedTests / s.totalTests) * 100).toFixed(1) : '0.0';
  lines.push(`| **Target Android suites executed** | **${s.totalSuites}** | 100.0% |`);
  lines.push(`| **Suites 100% green on Pixel 7** | **${s.passingSuites}** | **${suitePct}%** |`);
  lines.push(`| Partially passing suites | ${s.partialSuites} | ${s.totalSuites ? ((s.partialSuites / s.totalSuites) * 100).toFixed(1) : '0.0'}% |`);
  lines.push(`| Failing suites (0 passed) | ${s.failingSuites} | ${s.totalSuites ? ((s.failingSuites / s.totalSuites) * 100).toFixed(1) : '0.0'}% |`);
  lines.push(`| **Individual tests passed / executed** | **${s.passedTests} / ${s.totalTests}** | **${testPct}%** |`);
  lines.push(`| Individual tests failed | ${s.failedTests} | ${s.totalTests ? ((s.failedTests / s.totalTests) * 100).toFixed(1) : '0.0'}% |`);
  lines.push(`| **MasonKit initialized** | \`${String(s.masonInitialized)}\` | — |`);
  lines.push('');

  const byCategory = (cat) => report.suites.filter((x) => x.category === cat);
  const partialCat = byCategory('headless-partial');
  const nativeCat = byCategory('platform-native-ui');
  const sumCat = (arr) => ({
    suites: arr.length,
    green: arr.filter((x) => x.total > 0 && x.failed === 0).length,
    passed: arr.reduce((a, b) => a + b.passed, 0),
    total: arr.reduce((a, b) => a + b.total, 0),
  });
  const cPartial = sumCat(partialCat);
  const cNative = sumCat(nativeCat);

  lines.push('### Breakdown by Target Group');
  lines.push('');
  lines.push('| Group | 100% Green Suites | Tests Passed / Executed | Pass Rate |');
  lines.push('| --- | ---: | ---: | ---: |');
  lines.push(`| Headless-partial suites on Pixel 7 | ${cPartial.green} / ${cPartial.suites} | ${cPartial.passed} / ${cPartial.total} | ${cPartial.total ? ((cPartial.passed / cPartial.total) * 100).toFixed(1) : '0.0'}% |`);
  lines.push(`| Android \`platform-native-ui\` suites on Pixel 7 | ${cNative.green} / ${cNative.suites} | ${cNative.passed} / ${cNative.total} | ${cNative.total ? ((cNative.passed / cNative.total) * 100).toFixed(1) : '0.0'}% |`);
  lines.push('');

  if (report.combinedWithHeadless) {
    const ch = report.combinedWithHeadless;
    lines.push('## Combined Parity Summary (Headless Vitest + Pixel 7 On-Device)');
    lines.push('');
    lines.push('| Metric | Value |');
    lines.push('| --- | ---: |');
    lines.push(`| Headless Vitest 100% green suites | ${ch.headlessGreenSuites} / ${ch.headlessRunnableSuites} runnable |`);
    lines.push(`| Additional suites verified 100% green on Pixel 7 | +${ch.pixelAdditionalGreenSuites} (${ch.pixelPartialGreenSuites} formerly headless-partial + ${ch.pixelNativeUiGreenSuites} formerly skipped platform-native-ui) |`);
    lines.push(`| **Combined 100% green legacy suites** | **${ch.combinedGreenSuites} / ${ch.combinedApplicableSuites}** (${((ch.combinedGreenSuites / Math.max(1, ch.combinedApplicableSuites)) * 100).toFixed(1)}%) |`);
    lines.push(`| Combined passing legacy tests (Headless green suites + Pixel 7 target suites) | **${ch.combinedPassedTests} / ${ch.combinedTotalTests}** (${((ch.combinedPassedTests / Math.max(1, ch.combinedTotalTests)) * 100).toFixed(1)}%) |`);
    lines.push('');
  }

  lines.push('## Per-Suite Pixel 7 Results');
  lines.push('');
  lines.push('| Suite ID | Category | Legacy File | Passed / Total | Status | Duration | First Failure |');
  lines.push('| --- | --- | --- | ---: | --- | ---: | --- |');
  for (const suite of report.suites) {
    const status =
      suite.total > 0 && suite.failed === 0
        ? '**PASS**'
        : suite.passed > 0
          ? 'PARTIAL'
          : 'FAIL';
    const firstFail = suite.failures[0]
      ? `${suite.failures[0].name}: ${suite.failures[0].error.replace(/\|/g, '\\|').slice(0, 110)}`
      : suite.hookError
        ? `hook: ${suite.hookError.replace(/\|/g, '\\|').slice(0, 110)}`
        : '—';
    lines.push(
      `| \`${suite.suite}\` | ${suite.category} | \`${suite.file}\` | ${suite.passed}/${suite.total} | ${status} | ${suite.durationMs}ms | ${firstFail} |`,
    );
  }
  lines.push('');

  if (report.excludedTests && report.excludedTests.length > 0) {
    lines.push('## Excluded Legacy `org.nativescript.widgets.*` AAR Tests');
    lines.push('');
    lines.push('The following upstream tests assert `instanceof org.nativescript.widgets.*` class identity from the removed `widgets-release.aar` and were intentionally excluded (all functional Android tests in the same suites execute normally):');
    lines.push('');
    lines.push('| Suite ID | Test Name | Reason |');
    lines.push('| --- | --- | --- |');
    for (const ex of report.excludedTests) {
      lines.push(
        `| \`${ex.suite}\` | \`${ex.name}\` | ${String(ex.reason).replace(/\|/g, '\\|')} |`,
      );
    }
    lines.push('');
  }

  if (report.topFailureSignatures.length > 0) {
    lines.push('## Top On-Device Failure Signatures');
    lines.push('');
    lines.push('| Rank | Count | Signature | Sample Test |');
    lines.push('| ---: | ---: | --- | --- |');
    report.topFailureSignatures.slice(0, 20).forEach((entry, idx) => {
      lines.push(
        `| ${idx + 1} | ${entry.count} | \`${entry.signature.replace(/`/g, "'").replace(/\|/g, '\\|')}\` | ${entry.sample.replace(/\|/g, '\\|')} |`,
      );
    });
    lines.push('');
  }

  return lines.join('\n');
}

function computeCombinedWithHeadless(pixelSuites) {
  const headlessJsonPath = path.resolve(REPO_ROOT, '.ai/LEGACY_PARITY_REPORT.json');
  if (!existsSync(headlessJsonPath)) {
    return null;
  }
  try {
    const headless = JSON.parse(readFileSync(headlessJsonPath, 'utf8'));
    const headlessSuites = headless.suites || [];
    const headlessGreen = headlessSuites.filter((s) => s.status === 'passed');
    const headlessRunnable = headlessSuites.filter((s) => s.status === 'passed' || s.status === 'failed');

    const pixelById = new Map(pixelSuites.map((s) => [s.suite, s]));
    const pixelPartialGreen = pixelSuites.filter(
      (s) => s.category === 'headless-partial' && s.total > 0 && s.failed === 0,
    ).length;
    const pixelNativeUiGreen = pixelSuites.filter(
      (s) => s.category === 'platform-native-ui' && s.total > 0 && s.failed === 0,
    ).length;
    const pixelNativeUiTotal = pixelSuites.filter((s) => s.category === 'platform-native-ui').length;

    const headlessGreenTests = headlessGreen.reduce((acc, s) => acc + (s.passedTests || 0), 0);
    const headlessGreenTotal = headlessGreen.reduce((acc, s) => acc + (s.totalTests || 0), 0);
    const pixelTestsPassed = pixelSuites.reduce((acc, s) => acc + s.passed, 0);
    const pixelTestsTotal = pixelSuites.reduce((acc, s) => acc + s.total, 0);

    // Count headless-partial suites not in pixelById (should be 0 when running all 25)
    let remainingHeadlessOnlyPassed = 0;
    let remainingHeadlessOnlyTotal = 0;
    for (const s of headlessSuites) {
      if (s.status === 'failed' && !pixelById.has(s.id)) {
        remainingHeadlessOnlyPassed += s.passedTests || 0;
        remainingHeadlessOnlyTotal += s.totalTests || 0;
      }
    }

    return {
      headlessGreenSuites: headlessGreen.length,
      headlessRunnableSuites: headlessRunnable.length,
      pixelPartialGreenSuites: pixelPartialGreen,
      pixelNativeUiGreenSuites: pixelNativeUiGreen,
      pixelAdditionalGreenSuites: pixelPartialGreen + pixelNativeUiGreen,
      combinedGreenSuites: headlessGreen.length + pixelPartialGreen + pixelNativeUiGreen,
      combinedApplicableSuites: headlessRunnable.length + pixelNativeUiTotal,
      combinedPassedTests: headlessGreenTests + pixelTestsPassed + remainingHeadlessOnlyPassed,
      combinedTotalTests: headlessGreenTotal + pixelTestsTotal + remainingHeadlessOnlyTotal,
    };
  } catch {
    return null;
  }
}

async function main() {
  const { serial, skipBuild, clean, timeoutSec, suites, outMd, outJson } = parseArgs(process.argv.slice(2));

  // Detect device ABI (arm64-v8a on Pixel 7)
  const abiRes = runAdbSync(serial, ['shell', 'getprop', 'ro.product.cpu.abi']);
  const abi = abiRes.stdout.trim() || 'arm64-v8a';
  console.log(`[pixel-legacy-tests] Target device ${serial} (abi=${abi})`);

  if (!skipBuild) {
    buildApkWithShortPath({ clean, suites, abi });
  }

  const apkPath = path.resolve(
    REPO_ROOT,
    'apps/automated-android/platforms/android/app/build/outputs/apk/debug/app-debug.apk',
  );
  if (!existsSync(apkPath)) {
    throw new Error(`Expected APK not found at ${apkPath}`);
  }

  console.log(`[pixel-legacy-tests] Installing ${apkPath} on ${serial}...`);
  runAdbSync(serial, ['install', '-r', apkPath], { stdio: 'inherit' });
  runAdbSync(serial, ['shell', 'am', 'force-stop', APP_ID], { allowFail: true });
  runAdbSync(serial, ['logcat', '-c']);

  const logcatProc = spawn(
    'adb',
    adbArgs(serial, ['logcat', '-v', 'brief', '-s', 'NS_PIXEL_TESTS:I', 'NS_EXPERIMENT_ANDROID_VERIFY:I', 'AndroidRuntime:E', 'JS:E']),
    { stdio: ['ignore', 'pipe', 'pipe'] },
  );

  let deviceMeta = {};
  let summaryMeta = null;
  let fatalError = null;
  let finished = false;
  const suitesMap = new Map();
  const suitesOrder = [];
  const allTests = [];
  const excludedTests = [];

  let timeoutTimer = null;
  let graceTimer = null;

  function finalize(reason) {
    if (finished) return;
    finished = true;
    if (reason && !fatalError) {
      fatalError = reason;
    }
    if (timeoutTimer) clearTimeout(timeoutTimer);
    if (graceTimer) clearTimeout(graceTimer);
    try {
      logcatProc.kill();
    } catch {
      // ignore
    }
  }

  function ensureSuite(id, file = '', category = 'headless-partial') {
    if (!suitesMap.has(id)) {
      const entry = {
        suite: id,
        file,
        category,
        passed: 0,
        failed: 0,
        total: 0,
        durationMs: 0,
        hookError: null,
        tests: [],
        failures: [],
      };
      suitesMap.set(id, entry);
      suitesOrder.push(entry);
    }
    const s = suitesMap.get(id);
    if (file && !s.file) s.file = file;
    if (category && !s.category) s.category = category;
    return s;
  }

  let sawAndroidCrash = false;
  let crashLines = [];

  function handleLine(rawLine) {
    const line = rawLine.replace(/\r$/, '');
    if (!line.trim() || line.startsWith('--------- beginning of ')) return;

    if (line.includes('AndroidRuntime')) {
      console.error(line);
      if (line.includes('FATAL EXCEPTION')) {
        sawAndroidCrash = true;
        crashLines = [line];
        if (!graceTimer) {
          graceTimer = setTimeout(() => finalize(`AndroidRuntime FATAL EXCEPTION:\n${crashLines.join('\n')}`), 1500);
        }
      } else if (sawAndroidCrash) {
        crashLines.push(line);
        const procMatch = line.match(/Process:\s*([^\s,]+)/);
        if (procMatch && procMatch[1] !== APP_ID) {
          sawAndroidCrash = false;
          crashLines = [];
          if (graceTimer) {
            clearTimeout(graceTimer);
            graceTimer = null;
          }
        }
      }
      return;
    }

    const tagIdx = line.indexOf('NS_PIXEL_TESTS');
    if (tagIdx === -1) {
      if (line.includes('JS') || line.includes('NS_EXPERIMENT_ANDROID_VERIFY')) {
        console.log(line);
      }
      return;
    }

    const colonIdx = line.indexOf(':', tagIdx);
    if (colonIdx === -1) return;
    const payloadStr = line.slice(colonIdx + 1).trim();
    const spaceIdx = payloadStr.indexOf(' ');
    if (spaceIdx === -1) return;
    const kind = payloadStr.slice(0, spaceIdx);
    const jsonPart = payloadStr.slice(spaceIdx + 1).trim();

    let data;
    try {
      data = JSON.parse(jsonPart);
    } catch {
      console.log(`[pixel-legacy-tests] raw: ${payloadStr}`);
      return;
    }

    if (kind === 'BOOT' || kind === 'BOOT_FRAME') {
      console.log(`[pixel-legacy-tests] ${kind} ${JSON.stringify(data)}`);
    } else if (kind === 'START') {
      deviceMeta = data;
      console.log(
        `[pixel-legacy-tests] START device=${data.device} sdk=${data.sdk} density=${data.density} masonInitialized=${data.masonInitialized} suites=${data.suiteCount}`,
      );
    } else if (kind === 'EXCLUDED') {
      excludedTests.push({
        suite: data.suite,
        name: data.name,
        reason: String(data.reason || 'Excluded legacy org.nativescript.widgets.* AAR check'),
      });
      console.log(`[pixel-legacy-tests]    EXCLUDED ${data.suite}.${data.name}: ${data.reason}`);
    } else if (kind === 'SUITE_START') {
      ensureSuite(data.suite, data.file, data.category);
      console.log(`[pixel-legacy-tests] -> ${data.suite} (${data.file})`);
    } else if (kind === 'TEST') {
      const s = ensureSuite(data.suite);
      s.tests.push({
        name: data.name,
        passed: Boolean(data.passed),
        durationMs: Number(data.durationMs || 0),
        ...(data.error ? { error: String(data.error) } : {}),
      });
      allTests.push({
        suite: data.suite,
        name: data.name,
        passed: Boolean(data.passed),
        durationMs: Number(data.durationMs || 0),
        error: data.error ? String(data.error) : null,
      });
      if (!data.passed) {
        s.failures.push({ name: data.name, error: String(data.error || 'Failed') });
      }
    } else if (kind === 'SUITE') {
      const s = ensureSuite(data.suite, data.file, data.category);
      s.passed = Number(data.passed || 0);
      s.failed = Number(data.failed || 0);
      s.total = Number(data.total || 0);
      s.durationMs = Number(data.durationMs || 0);
      s.hookError = data.hookError ?? null;
      const badge = s.total > 0 && s.failed === 0 ? 'PASS' : s.passed > 0 ? 'PARTIAL' : 'FAIL';
      console.log(
        `[pixel-legacy-tests]    ${badge} ${s.suite}: ${s.passed}/${s.total} (${s.durationMs}ms)` +
          (s.failures[0] ? ` | first fail: ${s.failures[0].name}: ${s.failures[0].error.slice(0, 90)}` : ''),
      );
    } else if (kind === 'FATAL') {
      console.error(`[pixel-legacy-tests] FATAL: ${data.error}\n${data.stack || ''}`);
      finalize(`Runner fatal error: ${data.error}`);
    } else if (kind === 'DONE') {
      summaryMeta = data;
      console.log(
        `[pixel-legacy-tests] DONE suites=${data.passingSuites}/${data.totalSuites} green, tests=${data.passedTests}/${data.totalTests} passed, masonInitialized=${data.masonInitialized}`,
      );
      if (!graceTimer) {
        graceTimer = setTimeout(() => finalize(null), 300);
      }
    }
  }

  let buf = '';
  logcatProc.stdout.on('data', (chunk) => {
    buf += chunk.toString('utf8');
    let nl;
    while ((nl = buf.indexOf('\n')) !== -1) {
      const line = buf.slice(0, nl);
      buf = buf.slice(nl + 1);
      handleLine(line);
    }
  });
  logcatProc.stderr.on('data', (chunk) => {
    const t = chunk.toString('utf8').trim();
    if (t) console.error(`[logcat stderr] ${t}`);
  });

  await new Promise((r) => setTimeout(r, 300));

  console.log(`[pixel-legacy-tests] Launching ${ACTIVITY}...`);
  const launchRes = runAdbSync(serial, ['shell', 'am', 'start', '-W', '-n', ACTIVITY], { allowFail: true });
  if (launchRes.stdout?.trim()) console.log(launchRes.stdout.trim());
  if (launchRes.status !== 0) {
    finalize(`Failed to launch ${ACTIVITY}: ${launchRes.stderr || launchRes.stdout}`);
  }

  timeoutTimer = setTimeout(() => {
    finalize(`Timed out after ${timeoutSec}s waiting for NS_PIXEL_TESTS DONE`);
  }, timeoutSec * 1000);

  await new Promise((resolve) => {
    logcatProc.on('close', resolve);
    logcatProc.on('error', (err) => {
      finalize(`adb logcat error: ${err.message}`);
      resolve();
    });
  });

  if (buf.trim()) handleLine(buf);

  // Recompute counts from collected suites if summary wasn't received (e.g. crash/timeout)
  for (const s of suitesOrder) {
    if (s.total === 0 && s.tests.length > 0) {
      s.passed = s.tests.filter((t) => t.passed).length;
      s.failed = s.tests.filter((t) => !t.passed).length;
      s.total = s.tests.length;
    }
  }

  const computedSummary = summaryMeta ?? {
    totalSuites: suitesOrder.length,
    passingSuites: suitesOrder.filter((s) => s.total > 0 && s.failed === 0).length,
    partialSuites: suitesOrder.filter((s) => s.passed > 0 && s.failed > 0).length,
    failingSuites: suitesOrder.filter((s) => s.passed === 0).length,
    totalTests: allTests.length,
    passedTests: allTests.filter((t) => t.passed).length,
    failedTests: allTests.filter((t) => !t.passed).length,
    masonInitialized: deviceMeta.masonInitialized ?? null,
  };

  // Aggregate top failure signatures
  const sigMap = new Map();
  for (const t of allTests) {
    if (t.passed) continue;
    const sig = normalizeFailureSignature(t.error);
    const cur = sigMap.get(sig) || { signature: sig, count: 0, sample: `${t.suite}.${t.name}: ${t.error}` };
    cur.count += 1;
    sigMap.set(sig, cur);
  }
  const topFailureSignatures = Array.from(sigMap.values()).sort((a, b) => b.count - a.count);

  const report = {
    generatedAt: new Date().toISOString(),
    serial: '<redacted>',
    abi,
    appId: APP_ID,
    completed: Boolean(summaryMeta) && !fatalError,
    fatalError,
    device: deviceMeta,
    summary: computedSummary,
    combinedWithHeadless: computeCombinedWithHeadless(suitesOrder),
    excludedTests,
    topFailureSignatures,
    suites: suitesOrder,
  };

  mkdirSync(path.dirname(outJson), { recursive: true });
  writeFileSync(outJson, JSON.stringify(report, null, 2) + '\n', 'utf8');
  writeFileSync(outMd, formatMarkdownReport(report), 'utf8');
  console.log(`[pixel-legacy-tests] Wrote ${path.relative(REPO_ROOT, outMd)} and ${path.relative(REPO_ROOT, outJson)}`);

  if (fatalError) {
    console.error(`[pixel-legacy-tests] ERROR: ${fatalError}`);
    process.exit(1);
  }
}

main().catch((err) => {
  console.error(`[pixel-legacy-tests] Fatal: ${err?.stack || err}`);
  process.exit(1);
});
