#!/usr/bin/env node
/**
 * 1-command launcher for NativeScript Next — Linux GTK4 + Cairo Core Demo (`apps/demo-linux`).
 *
 * Cross-platform behavior:
 * - On Windows (`process.platform === 'win32'`):
 *     1. Ensures `packages/host-linux/build/ns_linux_host.node` is built via `scripts/build-linux-host.mjs`.
 *     2. Compiles `@ns-experiment/host-linux` and `apps/demo-linux` TypeScript outputs when missing or stale.
 *     3. Converts Windows paths (e.g. `--screenshot=C:/...`) to WSL `/mnt/c/...` paths and launches
 *        `apps/demo-linux/dist/main.js` inside `wsl -d Ubuntu` with WSLg (`DISPLAY=:0`, `WAYLAND_DISPLAY=wayland-0`).
 * - On Linux / WSL (`process.platform === 'linux'`):
 *     1. Ensures `packages/host-linux/build/ns_linux_host.node` is built if missing.
 *     2. Compiles `@ns-experiment/host-linux` and `apps/demo-linux` TypeScript outputs when missing or stale.
 *     3. Launches `apps/demo-linux/dist/main.js` directly via Node.js.
 */

import { spawnSync } from 'node:child_process';
import * as fs from 'node:fs';
import * as path from 'node:path';
import { fileURLToPath } from 'node:url';

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);
const repoRoot = path.resolve(__dirname, '../..');

const addonPath = path.join(repoRoot, 'packages', 'host-linux', 'build', 'ns_linux_host.node');
const buildAddonScript = path.join(repoRoot, 'scripts', 'build-linux-host.mjs');
const hostDistEntry = path.join(repoRoot, 'packages', 'host-linux', 'dist', 'index.js');
const hostTsConfig = path.join(repoRoot, 'packages', 'host-linux', 'tsconfig.json');
const tscBin = path.join(repoRoot, 'node_modules', 'typescript', 'bin', 'tsc');
const appTsConfig = path.join(__dirname, 'tsconfig.json');
const appSrcDir = path.join(__dirname, 'src');
const appDistEntry = path.join(__dirname, 'dist', 'main.js');

const wslDistro = process.env.NS_WSL_DISTRO || 'Ubuntu';

function runNodeStep(label, args, cwd = repoRoot, env = process.env) {
  const res = spawnSync(process.execPath, args, {
    cwd,
    stdio: 'inherit',
    env,
  });
  if (res.error) {
    console.error(`[demo-linux/run] Failed to start ${label}:`, res.error.message);
    process.exit(1);
  }
  if ((res.status ?? 1) !== 0) {
    console.error(`[demo-linux/run] ${label} exited with code ${res.status}`);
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

/**
 * Convert a Windows filesystem path (absolute or relative) to its WSL `/mnt/<drive>/...` equivalent.
 * Already-POSIX paths (starting with `/`) are returned unchanged.
 */
function windowsToWslPath(rawPath) {
  const trimmed = rawPath.trim();
  if (!trimmed) return trimmed;
  if (trimmed.startsWith('/')) {
    return trimmed;
  }
  const abs = path.resolve(trimmed);
  const match = /^([A-Za-z]):(?:[\\/](.*))?$/.exec(abs);
  if (!match) {
    return abs.replace(/\\/g, '/');
  }
  const drive = match[1].toLowerCase();
  const rest = (match[2] ?? '').replace(/\\/g, '/');
  return rest ? `/mnt/${drive}/${rest}` : `/mnt/${drive}`;
}

function shellQuote(arg) {
  return `'${String(arg).replace(/'/g, `'\\''`)}'`;
}

function convertArgsForWsl(args) {
  const out = [];
  for (let i = 0; i < args.length; i++) {
    const arg = args[i];
    if (arg.startsWith('--screenshot=')) {
      const raw = arg.slice('--screenshot='.length);
      out.push(`--screenshot=${windowsToWslPath(raw)}`);
    } else if (arg === '--screenshot' && i + 1 < args.length) {
      out.push('--screenshot');
      out.push(windowsToWslPath(args[++i]));
    } else {
      out.push(arg);
    }
  }
  return out;
}

const forceRebuild = process.argv.includes('--rebuild');
const forwardArgs = process.argv.slice(2).filter((a) => a !== '--rebuild');

// 1. Ensure native C++17 Linux GTK4 + Cairo Node-API host addon exists
if (forceRebuild || !fs.existsSync(addonPath)) {
  if (!fs.existsSync(buildAddonScript)) {
    console.error(`[demo-linux/run] Missing native addon ${addonPath} and build script ${buildAddonScript}`);
    process.exit(1);
  }
  console.log('[demo-linux/run] Building ns_linux_host.node...');
  runNodeStep('build-linux-host', [buildAddonScript]);
}

// 2. Ensure @ns-experiment/host-linux JS/d.ts dist is built
const hostSrcLatest = latestMtimeMs(path.join(repoRoot, 'packages', 'host-linux', 'src'));
const hostDistMtime = fs.existsSync(hostDistEntry) ? fs.statSync(hostDistEntry).mtimeMs : 0;
if (forceRebuild || !fs.existsSync(hostDistEntry) || hostSrcLatest > hostDistMtime) {
  console.log('[demo-linux/run] Compiling @ns-experiment/host-linux...');
  runNodeStep('tsc host-linux', [tscBin, '-p', hostTsConfig]);
}

// 3. Compile apps/demo-linux when missing or stale
const appSrcLatest = latestMtimeMs(appSrcDir);
const appDistMtime = fs.existsSync(appDistEntry) ? fs.statSync(appDistEntry).mtimeMs : 0;
if (forceRebuild || !fs.existsSync(appDistEntry) || appSrcLatest > appDistMtime || hostSrcLatest > appDistMtime) {
  console.log('[demo-linux/run] Compiling apps/demo-linux...');
  runNodeStep('tsc demo-linux', [tscBin, '-p', appTsConfig]);
}

// 4. Launch app (via WSLg when invoked from Windows, directly when on Linux/WSL)
if (process.platform === 'win32') {
  const wslRepoRoot = windowsToWslPath(repoRoot);
  const wslEntry = windowsToWslPath(appDistEntry);
  const wslArgs = convertArgsForWsl(forwardArgs);

  const bashCmd = [
    `cd ${shellQuote(wslRepoRoot)}`,
    'export DISPLAY="${DISPLAY:-:0}"',
    'export WAYLAND_DISPLAY="${WAYLAND_DISPLAY:-wayland-0}"',
    'export XDG_RUNTIME_DIR="${XDG_RUNTIME_DIR:-/run/user/$(id -u)}"',
    `exec node ${shellQuote(wslEntry)} ${wslArgs.map(shellQuote).join(' ')}`.trim(),
  ].join(' && ');

  const res = spawnSync('wsl', ['-d', wslDistro, '--', 'bash', '-lc', bashCmd], {
    cwd: repoRoot,
    stdio: 'inherit',
    env: process.env,
  });
  if (res.error) {
    console.error(`[demo-linux/run] Failed to invoke WSL (${wslDistro}):`, res.error.message);
    process.exit(1);
  }
  process.exit(res.status ?? 1);
} else {
  const env = { ...process.env };
  if (fs.existsSync('/mnt/wslg')) {
    if (!env.DISPLAY) env.DISPLAY = ':0';
    if (!env.WAYLAND_DISPLAY) env.WAYLAND_DISPLAY = 'wayland-0';
    if (!env.XDG_RUNTIME_DIR && typeof process.getuid === 'function') {
      env.XDG_RUNTIME_DIR = `/run/user/${process.getuid()}`;
    }
  }
  runNodeStep('demo-linux', [appDistEntry, ...forwardArgs], repoRoot, env);
}
