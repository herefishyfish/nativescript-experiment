#!/usr/bin/env node
/**
 * Real Windows WinUI 3 E2E verification runner for NativeScript Next + modular MasonKit.
 *
 * Drives all 5 real desktop apps (Dyad Desktop + Markets Solid + GitHub Angular +
 * Bluesky React + Podcast Vue) with STRICT ZERO OS FOCUS STEAL (`NS_NO_ACTIVATE=1`,
 * `--hidden`, `DYAD_SELFTEST_OUT`, `windowsHide: true`).
 *
 * Verifies real PNG rendering (shared `pixel-checks.mjs`), layout/tree dumps,
 * navigation/tab/scroll pixel diffs, frame-time / Mason batch telemetry, and clean logs.
 *
 * Usage:
 *   node scripts/e2e-windows.mjs [--doctor] [--suite=all|dyad|markets-solid|github-angular|bluesky-react|podcast-vue] [--keep-artifacts]
 */

import { mkdirSync, readdirSync, rmSync, writeFileSync } from 'node:fs';
import path from 'node:path';
import { WindowsE2EDriver } from './e2e/windows-driver.mjs';

function parseArgs(argv) {
  let suite = 'all';
  let keepArtifacts = false;
  let doctor = false;
  for (const arg of argv) {
    if (arg.startsWith('--suite=')) suite = arg.slice('--suite='.length);
    else if (arg === '--keep-artifacts') keepArtifacts = true;
    else if (arg === '--doctor') doctor = true;
    else if (arg === '--help' || arg === '-h') {
      console.log(
        'Usage: node scripts/e2e-windows.mjs [--doctor] [--suite=all|dyad|markets-solid|github-angular|bluesky-react|podcast-vue] [--keep-artifacts]',
      );
      process.exit(0);
    }
  }
  return { suite, keepArtifacts, doctor };
}

const SUITES = [
  ['dyad', (d) => d.runDyadSuite()],
  ['markets-solid', (d) => d.runDemoSuite('markets-solid')],
  ['github-angular', (d) => d.runDemoSuite('github-angular')],
  ['bluesky-react', (d) => d.runDemoSuite('bluesky-react')],
  ['podcast-vue', (d) => d.runDemoSuite('podcast-vue')],
];

async function main() {
  const { suite, keepArtifacts, doctor } = parseArgs(process.argv.slice(2));
  const baseOutDir = path.resolve(process.cwd(), 'dist', 'e2e-windows');

  if (doctor) {
    const driver = new WindowsE2EDriver({ artifactDir: baseOutDir });
    const report = driver.doctor();
    console.log(JSON.stringify(report, null, 2));
    process.exit(report.ok ? 0 : 1);
  }

  const runId = new Date().toISOString().replace(/[:.]/g, '-');
  const artifactDir = path.join(baseOutDir, runId);
  mkdirSync(artifactDir, { recursive: true });

  const driver = new WindowsE2EDriver({ artifactDir });
  driver.ensureReady();

  const selected = suite === 'all' ? SUITES : SUITES.filter(([name]) => name === suite);
  if (selected.length === 0) {
    throw new Error(`Unknown --suite=${suite}. Expected all|${SUITES.map(([n]) => n).join('|')}`);
  }

  const results = [];
  let failures = 0;

  for (const [name, fn] of selected) {
    const started = Date.now();
    process.stdout.write(`\n[e2e-windows] Running suite: ${name}...\n`);
    try {
      const res = await fn(driver);
      const ms = Date.now() - started;
      if (res.skipped) {
        console.log(`[e2e-windows] SKIP ${name} (${res.reason})`);
        results.push({ name, status: 'skipped', reason: res.reason, ms });
      } else {
        for (const c of res.checks) {
          console.log(`  ✓ ${c}`);
        }
        console.log(`[e2e-windows] PASS ${name} (${res.checks.length} checks in ${(ms / 1000).toFixed(1)}s)`);
        results.push({
          name,
          status: 'passed',
          checks: res.checks,
          metrics: res.metrics,
          diffs: res.diffs,
          exitCode: res.exitCode ?? 0,
          ms,
        });
      }
    } catch (err) {
      failures += 1;
      const ms = Date.now() - started;
      const message = err instanceof Error ? err.message : String(err);
      console.error(`[e2e-windows] FAIL ${name} (${(ms / 1000).toFixed(1)}s): ${message}`);
      results.push({ name, status: 'failed', error: message, ms });
    }
  }

  const summaryPath = path.join(artifactDir, 'summary.json');
  writeFileSync(
    summaryPath,
    JSON.stringify(
      {
        platform: 'windows',
        runId,
        suite,
        zeroFocusSteal: true,
        results,
      },
      null,
      2,
    ),
    'utf8',
  );

  const passed = results.filter((r) => r.status === 'passed').length;
  const skipped = results.filter((r) => r.status === 'skipped').length;
  console.log(`\n[e2e-windows] Summary: ${passed} passed, ${failures} failed, ${skipped} skipped.`);
  console.log(`[e2e-windows] Evidence: ${summaryPath}`);

  if (failures === 0 && !keepArtifacts) {
    for (const entry of readdirSync(artifactDir)) {
      if (entry !== 'summary.json') {
        rmSync(path.join(artifactDir, entry), { recursive: true, force: true });
      }
    }
  }

  process.exit(failures > 0 ? 1 : 0);
}

main().catch((err) => {
  console.error(`[e2e-windows] Fatal error: ${err instanceof Error ? err.stack || err.message : String(err)}`);
  process.exit(1);
});
