#!/usr/bin/env node
/**
 * 1-command launcher for NativeScript Next — Windows Core Demo (`apps/demo-windows`).
 *
 * 1. Builds `packages/host-windows/build/ns_windows_host.node` via `scripts/build-windows-host.mjs` if missing.
 * 2. Builds `@ns-experiment/host-windows` TypeScript output if missing.
 * 3. Compiles `apps/demo-windows/src/**` -> `apps/demo-windows/dist/**` when sources are newer.
 * 4. Launches `apps/demo-windows/dist/main.js`, forwarding all CLI flags (`--smoke`, `--screenshot=...`, etc.).
 */

import { spawnSync } from 'node:child_process';
import * as fs from 'node:fs';
import * as path from 'node:path';
import { fileURLToPath } from 'node:url';

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);
const repoRoot = path.resolve(__dirname, '../..');

const addonPath = path.join(repoRoot, 'packages', 'host-windows', 'build', 'ns_windows_host.node');
const buildAddonScript = path.join(repoRoot, 'scripts', 'build-windows-host.mjs');
const hostDistEntry = path.join(repoRoot, 'packages', 'host-windows', 'dist', 'index.js');
const hostTsConfig = path.join(repoRoot, 'packages', 'host-windows', 'tsconfig.json');
const tscBin = path.join(repoRoot, 'node_modules', 'typescript', 'bin', 'tsc');
const appTsConfig = path.join(__dirname, 'tsconfig.json');
const appSrcDir = path.join(__dirname, 'src');
const appDistEntry = path.join(__dirname, 'dist', 'main.js');

function runStep(label, args, cwd = repoRoot) {
  const res = spawnSync(process.execPath, args, {
    cwd,
    stdio: 'inherit',
    env: process.env,
  });
  if (res.error) {
    console.error(`[demo-windows/run] Failed to start ${label}:`, res.error.message);
    process.exit(1);
  }
  if ((res.status ?? 1) !== 0) {
    console.error(`[demo-windows/run] ${label} exited with code ${res.status}`);
    process.exit(res.status ?? 1);
  }
}

function latestMtimeMs(dir) {
  let latest = 0;
  if (!fs.existsSync(dir)) return latest;
  for (const entry of fs.readdirSync(dir, { withFileTypes: true })) {
    const full = path.join(dir, entry.name);
    if (entry.isDirectory()) {
      const sub = latestMtimeMs(full);
      if (sub > latest) latest = sub;
    } else if (entry.isFile() && full.endsWith('.ts')) {
      const m = fs.statSync(full).mtimeMs;
      if (m > latest) latest = m;
    }
  }
  return latest;
}

const forceRebuild = process.argv.includes('--rebuild');
const forwardArgs = process.argv.slice(2).filter((a) => a !== '--rebuild');

// 1. Ensure native C++17 Node-API host addon exists
if (!fs.existsSync(addonPath)) {
  if (!fs.existsSync(buildAddonScript)) {
    console.error(`[demo-windows/run] Missing native addon ${addonPath} and build script ${buildAddonScript}`);
    process.exit(1);
  }
  console.log('[demo-windows/run] Native addon missing — building ns_windows_host.node...');
  runStep('build-windows-host', [buildAddonScript]);
}

// 2. Ensure @ns-experiment/host-windows JS/d.ts dist is built
const hostSrcLatest = latestMtimeMs(path.join(repoRoot, 'packages', 'host-windows', 'src'));
const hostDistMtime = fs.existsSync(hostDistEntry) ? fs.statSync(hostDistEntry).mtimeMs : 0;
if (forceRebuild || !fs.existsSync(hostDistEntry) || hostSrcLatest > hostDistMtime) {
  console.log('[demo-windows/run] Compiling @ns-experiment/host-windows...');
  runStep('tsc host-windows', [tscBin, '-p', hostTsConfig]);
}

// 3. Compile apps/demo-windows when missing or stale
const appSrcLatest = latestMtimeMs(appSrcDir);
const appDistMtime = fs.existsSync(appDistEntry) ? fs.statSync(appDistEntry).mtimeMs : 0;
if (forceRebuild || !fs.existsSync(appDistEntry) || appSrcLatest > appDistMtime || hostSrcLatest > appDistMtime) {
  console.log('[demo-windows/run] Compiling apps/demo-windows...');
  runStep('tsc demo-windows', [tscBin, '-p', appTsConfig]);
}

// 4. Launch app
runStep('demo-windows', [appDistEntry, ...forwardArgs]);
