#!/usr/bin/env node
/**
 * Installs an Android APK on the connected emulator/device, launches
 * `<app-id>/org.nativescript.experiment.NsExperimentMainActivity`, streams logcat,
 * and exits 0 iff `PASS ALL_CHECKS_COMPLETE` is observed before timeout
 * without fatal AndroidRuntime exceptions or `FAIL ` lines.
 *
 * Usage:
 *   node scripts/verify-android-app.mjs <apk-path> --app-id=<id> --tag=<LOGCAT_TAG> [--timeout=45] [--serial=<device>]
 */

import { existsSync } from 'node:fs';
import { spawn, spawnSync } from 'node:child_process';
import path from 'node:path';

function usage(exitCode = 1) {
  console.error(
    'Usage: node scripts/verify-android-app.mjs <apk-path> --app-id=<id> --tag=<LOGCAT_TAG> [--timeout=45] [--serial=<device>]',
  );
  process.exit(exitCode);
}

function parseArgs(argv) {
  let apkArg = null;
  let appId = null;
  let tag = 'NS_EXPERIMENT_ANDROID_VERIFY';
  let timeoutSec = 45;
  let serial = process.env.ANDROID_SERIAL || null;

  for (let i = 0; i < argv.length; i++) {
    const arg = argv[i];
    if (arg === '--help' || arg === '-h') {
      usage(0);
    } else if (arg.startsWith('--app-id=')) {
      appId = arg.slice('--app-id='.length);
    } else if (arg === '--app-id' && i + 1 < argv.length) {
      appId = argv[++i];
    } else if (arg.startsWith('--tag=')) {
      tag = arg.slice('--tag='.length);
    } else if (arg === '--tag' && i + 1 < argv.length) {
      tag = argv[++i];
    } else if (arg.startsWith('--timeout=')) {
      timeoutSec = Number(arg.slice('--timeout='.length));
    } else if (arg === '--timeout' && i + 1 < argv.length) {
      timeoutSec = Number(argv[++i]);
    } else if (arg.startsWith('--serial=')) {
      serial = arg.slice('--serial='.length);
    } else if (arg === '--serial' && i + 1 < argv.length) {
      serial = argv[++i];
    } else if (!arg.startsWith('-') && !apkArg) {
      apkArg = arg;
    } else {
      console.error(`[verify-android-app] Unknown argument: ${arg}`);
      usage(1);
    }
  }

  if (!apkArg || !appId) {
    console.error('[verify-android-app] Both <apk-path> and --app-id=<id> are required.');
    usage(1);
  }

  const apkPath = path.resolve(process.cwd(), apkArg);
  if (!existsSync(apkPath)) {
    throw new Error(`APK not found: ${apkPath}`);
  }
  if (!Number.isFinite(timeoutSec) || timeoutSec <= 0) {
    throw new Error(`Invalid --timeout value: ${timeoutSec}`);
  }

  return { apkPath, appId, tag, timeoutSec, serial };
}

function adbArgs(serial, args) {
  return serial ? ['-s', serial, ...args] : args;
}

function runAdbSync(serial, args, { allowFail = false, stdio = 'pipe' } = {}) {
  const res = spawnSync('adb', adbArgs(serial, args), {
    encoding: 'utf8',
    stdio,
  });
  if (res.error) {
    throw res.error;
  }
  if (!allowFail && res.status !== 0) {
    const details = [res.stdout, res.stderr].filter(Boolean).join('\n').trim();
    throw new Error(`adb ${args.join(' ')} failed (exit ${res.status})${details ? `:\n${details}` : ''}`);
  }
  return res;
}

async function main() {
  const { apkPath, appId, tag, timeoutSec, serial } = parseArgs(process.argv.slice(2));
  const component = `${appId}/org.nativescript.experiment.NsExperimentMainActivity`;

  console.log(`[verify-android-app] Installing APK: ${apkPath}`);
  runAdbSync(serial, ['install', '-r', apkPath], { stdio: 'inherit' });

  // Ensure a clean cold start and clean logcat buffer.
  runAdbSync(serial, ['shell', 'am', 'force-stop', appId], { allowFail: true });
  runAdbSync(serial, ['logcat', '-c']);

  const logcatFilterSpecs = Array.from(
    new Set([tag, 'NS_EXPERIMENT_ANDROID_VERIFY', 'AndroidRuntime:E']),
  );

  console.log(
    `[verify-android-app] Streaming logcat (-s ${logcatFilterSpecs.join(' ')}) and launching ${component} (timeout=${timeoutSec}s)...`,
  );

  const capturedLines = [];
  let finished = false;
  let exitCode = 1;
  let failureReason = null;
  let sawFatalException = false;
  let fatalBelongsToOtherProcess = false;
  let graceTimer = null;
  let timeoutTimer = null;

  const logcatProc = spawn(
    'adb',
    adbArgs(serial, ['logcat', '-s', ...logcatFilterSpecs]),
    { stdio: ['ignore', 'pipe', 'pipe'] },
  );

  function finalize(code, reason) {
    if (finished) return;
    finished = true;
    exitCode = code;
    failureReason = reason;
    if (graceTimer) clearTimeout(graceTimer);
    if (timeoutTimer) clearTimeout(timeoutTimer);
    try {
      logcatProc.kill();
    } catch {
      // ignore
    }
  }

  function scheduleFinalize(code, reason, delayMs) {
    if (finished) return;
    if (graceTimer) return;
    graceTimer = setTimeout(() => finalize(code, reason), delayMs);
  }

  let stdoutBuf = '';
  function handleLine(rawLine) {
    const line = rawLine.replace(/\r$/, '');
    if (!line.trim() || line.startsWith('--------- beginning of ')) {
      return;
    }

    capturedLines.push(line);
    console.log(line);

    if (line.includes('PASS ALL_CHECKS_COMPLETE')) {
      scheduleFinalize(0, null, 300);
      return;
    }

    if (line.includes('AndroidRuntime')) {
      if (line.includes('FATAL EXCEPTION')) {
        sawFatalException = true;
        fatalBelongsToOtherProcess = false;
        scheduleFinalize(1, 'Uncaught AndroidRuntime FATAL EXCEPTION', 600);
        return;
      }
      if (sawFatalException) {
        const procMatch = line.match(/Process:\s*([^\s,]+)/);
        if (procMatch && procMatch[1] !== appId) {
          fatalBelongsToOtherProcess = true;
          if (graceTimer) {
            clearTimeout(graceTimer);
            graceTimer = null;
          }
          sawFatalException = false;
        }
      }
      return;
    }

    // Fail fast on explicit FAIL lines emitted by the verification harness.
    if (/\bFAIL\s+/.test(line) && !fatalBelongsToOtherProcess) {
      scheduleFinalize(1, `Verification reported failure: ${line}`, 300);
    }
  }

  logcatProc.stdout.on('data', (chunk) => {
    stdoutBuf += chunk.toString('utf8');
    let nlIdx;
    while ((nlIdx = stdoutBuf.indexOf('\n')) !== -1) {
      const line = stdoutBuf.slice(0, nlIdx);
      stdoutBuf = stdoutBuf.slice(nlIdx + 1);
      handleLine(line);
    }
  });

  logcatProc.stderr.on('data', (chunk) => {
    const text = chunk.toString('utf8').trim();
    if (text) {
      console.error(`[verify-android-app][logcat stderr] ${text}`);
    }
  });

  // Give logcat a brief moment to attach before launching the activity.
  await new Promise((resolve) => setTimeout(resolve, 250));

  const launchRes = spawnSync(
    'adb',
    adbArgs(serial, ['shell', 'am', 'start', '-W', '-n', component]),
    { encoding: 'utf8' },
  );
  if (launchRes.stdout?.trim()) {
    console.log(launchRes.stdout.trim());
  }
  if (launchRes.stderr?.trim()) {
    console.error(launchRes.stderr.trim());
  }
  const launchOutput = `${launchRes.stdout || ''}\n${launchRes.stderr || ''}`;
  if (launchRes.status !== 0 || /\bError:/i.test(launchOutput)) {
    finalize(1, `Failed to launch ${component}`);
  }

  timeoutTimer = setTimeout(() => {
    finalize(
      1,
      `Timed out after ${timeoutSec}s waiting for "PASS ALL_CHECKS_COMPLETE" (captured ${capturedLines.length} logcat lines)`,
    );
  }, timeoutSec * 1000);

  await new Promise((resolve) => {
    logcatProc.on('close', resolve);
    logcatProc.on('error', (err) => {
      finalize(1, `adb logcat error: ${err.message}`);
      resolve();
    });
  });

  if (stdoutBuf.trim()) {
    handleLine(stdoutBuf);
  }

  console.log('');
  console.log(
    `[verify-android-app] Summary (${appId}): captured=${capturedLines.length} lines, result=${exitCode === 0 ? 'PASS' : 'FAIL'}`,
  );
  if (failureReason) {
    console.error(`[verify-android-app] Reason: ${failureReason}`);
  }
  process.exit(exitCode);
}

main().catch((err) => {
  console.error(`[verify-android-app] Fatal: ${err?.message || err}`);
  process.exit(1);
});
