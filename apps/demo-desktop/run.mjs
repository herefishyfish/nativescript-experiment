#!/usr/bin/env node
/**
 * Unified 1-command launcher for NativeScript Next — Cross-Platform Desktop Demo (`apps/demo-desktop`).
 *
 * Automatically targets the current OS (`win32` -> `@ns-experiment/host-windows`,
 * `linux` -> `@ns-experiment/host-linux`), or supports `--target=linux` from Windows
 * to build and launch inside WSL2 Ubuntu (WSLg) with zero duplicated app code.
 *
 * CLI flags forwarded to `apps/demo-desktop/dist/main.js`:
 *   --mode=compat|react|both        Showcase mode (default: compat; --smoke runs both!)
 *   --page=overview|layouts|...     Initial compat showcase page
 *   --theme=dark|light              Initial theme
 *   --width=<px> --height=<px>      Window size
 *   --screenshot=<path.png>         Capture PNG screenshot of the live native window
 *   --react-screenshot=<path.png>   Capture PNG screenshot of the live React native window
 *   --smoke                         Run automated verification & exit 0
 *   --hidden                        Create window hidden
 *   --rebuild                       Force TypeScript / native rebuild
 *   --target=windows|linux          Override target OS (e.g. `--target=linux` from Windows via WSL2)
 */

import { spawnSync } from 'node:child_process';
import * as fs from 'node:fs';
import * as path from 'node:path';
import { fileURLToPath } from 'node:url';

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);
const repoRoot = path.resolve(__dirname, '../..');
const tscBin = path.join(repoRoot, 'node_modules', 'typescript', 'bin', 'tsc');

const rawArgs = process.argv.slice(2);
const forceRebuild = rawArgs.includes('--rebuild');

let requestedTarget = null;
const forwardArgs = [];
for (const arg of rawArgs) {
  if (arg === '--rebuild') continue;
  if (arg.startsWith('--target=')) {
    requestedTarget = arg.slice('--target='.length).trim().toLowerCase();
    continue;
  }
  if (arg.startsWith('--platform=')) {
    requestedTarget = arg.slice('--platform='.length).trim().toLowerCase();
    continue;
  }
  forwardArgs.push(arg);
}

const targetPlatform =
  requestedTarget === 'linux'
    ? 'linux'
    : requestedTarget === 'windows' || requestedTarget === 'win32'
      ? 'win32'
      : process.platform;

if (targetPlatform !== 'win32' && targetPlatform !== 'linux') {
  console.error(`[demo-desktop/run] Unsupported desktop target platform: ${targetPlatform}`);
  process.exit(1);
}

const isLinuxTarget = targetPlatform === 'linux';
const hostPkgDir = path.join(repoRoot, 'packages', 'hosts', isLinuxTarget ? 'linux' : 'windows');
const addonPath = path.join(hostPkgDir, 'build', isLinuxTarget ? 'ns_linux_host.node' : 'ns_windows_host.node');
const buildAddonScript = path.join(
  repoRoot,
  'scripts',
  isLinuxTarget ? 'build-linux-host.mjs' : 'build-windows-host.mjs',
);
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
    console.error(`[demo-desktop/run] Failed to start ${label}:`, res.error.message);
    process.exit(1);
  }
  if ((res.status ?? 1) !== 0) {
    console.error(`[demo-desktop/run] ${label} exited with code ${res.status}`);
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
    } else if (entry.isFile() && (full.endsWith('.ts') || full.endsWith('.tsx'))) {
      const m = fs.statSync(full).mtimeMs;
      if (m > latest) latest = m;
    }
  }
  return latest;
}

function ensureBuilt(label, pkgDir, distRel) {
  const srcLatest = latestMtimeMs(path.join(pkgDir, 'src'));
  const distPath = path.join(pkgDir, distRel);
  const distMtime = fs.existsSync(distPath) ? fs.statSync(distPath).mtimeMs : 0;
  if (forceRebuild || !fs.existsSync(distPath) || srcLatest > distMtime) {
    console.log(`[demo-desktop/run] Compiling ${label}...`);
    runNodeStep(`tsc ${label}`, [tscBin, '-p', path.join(pkgDir, 'tsconfig.json')]);
    return Date.now();
  }
  return srcLatest;
}

function windowsToWslPath(rawPath) {
  const trimmed = rawPath.trim();
  if (!trimmed || trimmed.startsWith('/')) return trimmed;
  const abs = path.resolve(trimmed);
  const match = /^([A-Za-z]):(?:[\\/](.*))?$/.exec(abs);
  if (!match) return abs.replace(/\\/g, '/');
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
      out.push(`--screenshot=${windowsToWslPath(arg.slice('--screenshot='.length))}`);
    } else if (arg.startsWith('--react-screenshot=')) {
      out.push(`--react-screenshot=${windowsToWslPath(arg.slice('--react-screenshot='.length))}`);
    } else if (arg.startsWith('--plugin-screenshot=')) {
      out.push(`--plugin-screenshot=${windowsToWslPath(arg.slice('--plugin-screenshot='.length))}`);
    } else if (arg.startsWith('--e2e-out=')) {
      out.push(`--e2e-out=${windowsToWslPath(arg.slice('--e2e-out='.length))}`);
    } else if (
      (arg === '--screenshot' ||
        arg === '--react-screenshot' ||
        arg === '--plugin-screenshot' ||
        arg === '--e2e-out') &&
      i + 1 < args.length
    ) {
      out.push(arg, windowsToWslPath(args[++i]));
    } else {
      out.push(arg);
    }
  }
  return out;
}

// 1. Ensure native host addon exists (built with zero-manifest plugin auto-discovery for demo-desktop)
if (forceRebuild || !fs.existsSync(addonPath)) {
  if (!fs.existsSync(buildAddonScript)) {
    console.error(`[demo-desktop/run] Missing native addon ${addonPath} and build script ${buildAddonScript}`);
    process.exit(1);
  }
  console.log(`[demo-desktop/run] Building native host addon (${path.basename(addonPath)})...`);
  runNodeStep(path.basename(buildAddonScript), [buildAddonScript, '--app=apps/demo-desktop']);
}

// 2. Ensure workspace TS packages are built
const kernelMtime = ensureBuilt('@ns-experiment/kernel', path.join(repoRoot, 'packages', 'runtime', 'kernel'), 'dist/index.js');
const hostMtime = ensureBuilt('@ns-experiment/host', path.join(repoRoot, 'packages', 'hosts', 'core'), 'dist/desktop/index.js');
const reactMtime = ensureBuilt('@ns-experiment/react', path.join(repoRoot, 'packages', 'frameworks', 'react'), 'dist/index.js');
const animMtime = ensureBuilt(
  '@ns-experiment/widget-animations',
  path.join(repoRoot, 'packages', 'widgets', 'animations'),
  'dist/index.js',
);
const collectionMtime = ensureBuilt(
  '@ns-experiment/widget-collection-view',
  path.join(repoRoot, 'packages', 'widgets', 'collection-view', 'core'),
  'dist/index.js',
);
const osHostMtime = ensureBuilt(
  isLinuxTarget ? '@ns-experiment/host-linux' : '@ns-experiment/host-windows',
  hostPkgDir,
  'dist/index.js',
);

// 3. Compile apps/demo-desktop when missing or stale
const depLatest = Math.max(
  kernelMtime,
  hostMtime,
  reactMtime,
  animMtime,
  collectionMtime,
  osHostMtime,
  latestMtimeMs(appSrcDir),
);
const appDistMtime = fs.existsSync(appDistEntry) ? fs.statSync(appDistEntry).mtimeMs : 0;
if (forceRebuild || !fs.existsSync(appDistEntry) || depLatest > appDistMtime) {
  console.log('[demo-desktop/run] Compiling apps/demo-desktop...');
  runNodeStep('tsc demo-desktop', [tscBin, '-p', appTsConfig]);
}

// 4. Launch app on target OS
const noActivate =
  forwardArgs.includes('--hidden') ||
  forwardArgs.includes('--smoke') ||
  forwardArgs.some((a) => a === '--e2e-out' || a.startsWith('--e2e-out='));

if (isLinuxTarget && process.platform === 'win32') {
  const wslRepoRoot = windowsToWslPath(repoRoot);
  const wslEntry = windowsToWslPath(appDistEntry);
  const wslArgs = convertArgsForWsl(forwardArgs);

  const bashCmd = [
    `cd ${shellQuote(wslRepoRoot)}`,
    'export DISPLAY="${DISPLAY:-:0}"',
    'export WAYLAND_DISPLAY="${WAYLAND_DISPLAY:-wayland-0}"',
    'export XDG_RUNTIME_DIR="${XDG_RUNTIME_DIR:-/run/user/$(id -u)}"',
    ...(noActivate ? ['export NS_NO_ACTIVATE=1'] : []),
    `exec node ${shellQuote(wslEntry)} ${wslArgs.map(shellQuote).join(' ')}`.trim(),
  ].join(' && ');

  const res = spawnSync('wsl', ['-d', wslDistro, '--', 'bash', '-lc', bashCmd], {
    cwd: repoRoot,
    stdio: 'inherit',
    env: process.env,
  });
  if (res.error) {
    console.error(`[demo-desktop/run] Failed to invoke WSL (${wslDistro}):`, res.error.message);
    process.exit(1);
  }
  process.exit(res.status ?? 1);
} else {
  const env = { ...process.env };
  if (noActivate) {
    env.NS_NO_ACTIVATE = '1';
  }
  if (isLinuxTarget && fs.existsSync('/mnt/wslg')) {
    if (!env.DISPLAY) env.DISPLAY = ':0';
    if (!env.WAYLAND_DISPLAY) env.WAYLAND_DISPLAY = 'wayland-0';
    if (!env.XDG_RUNTIME_DIR && typeof process.getuid === 'function') {
      env.XDG_RUNTIME_DIR = `/run/user/${process.getuid()}`;
    }
  }
  runNodeStep('demo-desktop', [appDistEntry, ...forwardArgs], repoRoot, env);
}
