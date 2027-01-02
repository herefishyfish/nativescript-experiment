#!/usr/bin/env node
/**
 * Unified 1-command desktop launcher for `@ns-experiment/demo-markets-solid` (Pulse Markets).
 *
 * Boots the exact same shared SolidJS app (`src/MarketsApp.tsx`) across:
 *   - Windows (`win32`) -> `@ns-experiment/host-windows`
 *   - Linux (`linux`)   -> `@ns-experiment/host-linux` (GTK4), including `--target=linux`
 *     from Windows via WSL2 Ubuntu (WSLg).
 *
 * CLI flags forwarded to `dist/desktop/main.desktop.mjs`:
 *   --platform=windows|linux         Override target OS (`--platform=linux` from Windows runs in WSL2)
 *   --target=windows|linux           Alias for `--platform=`
 *   --smoke                          Run automated multi-screen Solid verification & exit 0
 *   --e2e-out=<dir>                  Dump tree.json, PNG screenshots, and summary.json into `<dir>`
 *   --screenshot=<path.png>          Capture PNG screenshot of Markets Home screen
 *   --detail-screenshot=<path.png>   Capture PNG screenshot of Asset Detail screen (during --smoke)
 *   --order-screenshot=<path.png>    Capture PNG screenshot of Order Sheet modal (during --smoke)
 *   --theme=oled|light               Initial theme (default: oled)
 *   --size=WxH                       Window size (e.g. `--size=480x900`)
 *   --width=<px> --height=<px>       Window size (default: 480x900)
 *   --hidden                         Create window hidden (zero focus steal)
 *   --offline                        Force offline deterministic simulator
 *   --rebuild                        Force Vite desktop bundle & TS host rebuild
 */

import { spawnSync } from 'node:child_process';
import * as fs from 'node:fs';
import * as path from 'node:path';
import { fileURLToPath } from 'node:url';

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);
const repoRoot = path.resolve(__dirname, '../..');
const tscBin = path.join(repoRoot, 'node_modules', 'typescript', 'bin', 'tsc');
const viteBin = path.join(repoRoot, 'node_modules', 'vite', 'bin', 'vite.js');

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
  console.error(`[demo-markets-solid/run-desktop] Unsupported desktop target platform: ${targetPlatform}`);
  process.exit(1);
}

const isLinuxTarget = targetPlatform === 'linux';
const hostPkgDir = path.join(repoRoot, 'packages', 'hosts', isLinuxTarget ? 'linux' : 'windows');
const addonPath = path.join(
  hostPkgDir,
  'build',
  isLinuxTarget ? 'ns_linux_host.node' : 'ns_windows_host.node',
);
const buildAddonScript = path.join(
  repoRoot,
  'scripts',
  isLinuxTarget ? 'build-linux-host.mjs' : 'build-windows-host.mjs',
);
const appSrcDir = path.join(__dirname, 'src');
const desktopViteConfig = path.join(__dirname, 'vite.desktop.config.ts');
const desktopDistEntry = path.join(__dirname, 'dist', 'desktop', 'main.desktop.mjs');
const wslDistro = process.env.NS_WSL_DISTRO || 'Ubuntu';

function runNodeStep(label, args, cwd = repoRoot, env = process.env) {
  const res = spawnSync(process.execPath, args, {
    cwd,
    stdio: 'inherit',
    env,
  });
  if (res.error) {
    console.error(`[demo-markets-solid/run-desktop] Failed to start ${label}:`, res.error.message);
    process.exit(1);
  }
  if ((res.status ?? 1) !== 0) {
    console.error(`[demo-markets-solid/run-desktop] ${label} exited with code ${res.status}`);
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
    } else if (entry.isFile() && (full.endsWith('.ts') || full.endsWith('.tsx') || full.endsWith('.css'))) {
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
    console.log(`[demo-markets-solid/run-desktop] Compiling ${label}...`);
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

const PATH_FLAGS = ['--screenshot', '--detail-screenshot', '--order-screenshot', '--e2e-out'];

function convertArgsForWsl(args) {
  const out = [];
  for (let i = 0; i < args.length; i++) {
    const arg = args[i];
    let matchedPrefix = false;
    for (const flag of PATH_FLAGS) {
      if (arg.startsWith(`${flag}=`)) {
        out.push(`${flag}=${windowsToWslPath(arg.slice(flag.length + 1))}`);
        matchedPrefix = true;
        break;
      }
      if (arg === flag && i + 1 < args.length) {
        out.push(arg, windowsToWslPath(args[++i]));
        matchedPrefix = true;
        break;
      }
    }
    if (!matchedPrefix) {
      out.push(arg);
    }
  }
  return out;
}

// 1. Ensure native OS desktop host addon exists
if (!fs.existsSync(addonPath)) {
  if (!fs.existsSync(buildAddonScript)) {
    console.error(
      `[demo-markets-solid/run-desktop] Missing native addon ${addonPath} and build script ${buildAddonScript}`,
    );
    process.exit(1);
  }
  console.log(`[demo-markets-solid/run-desktop] Building native host addon (${path.basename(addonPath)})...`);
  runNodeStep(path.basename(buildAddonScript), [buildAddonScript]);
}

// 2. Ensure runtime host descriptors are compiled to dist/
const kernelMtime = ensureBuilt('@ns-experiment/kernel', path.join(repoRoot, 'packages', 'runtime', 'kernel'), 'dist/index.js');
const hostMtime = ensureBuilt('@ns-experiment/host', path.join(repoRoot, 'packages', 'hosts', 'core'), 'dist/desktop/index.js');
const osHostMtime = ensureBuilt(
  isLinuxTarget ? '@ns-experiment/host-linux' : '@ns-experiment/host-windows',
  hostPkgDir,
  'dist/index.js',
);

// 3. Bundle SolidJS desktop entrypoint via Vite (vite-plugin-solid universal renderer)
const solidSrcMtime = latestMtimeMs(path.join(repoRoot, 'packages', 'frameworks', 'solid', 'src'));
const configMtime = fs.existsSync(desktopViteConfig) ? fs.statSync(desktopViteConfig).mtimeMs : 0;
const depLatest = Math.max(
  kernelMtime,
  hostMtime,
  osHostMtime,
  solidSrcMtime,
  configMtime,
  latestMtimeMs(appSrcDir),
);
const distMtime = fs.existsSync(desktopDistEntry) ? fs.statSync(desktopDistEntry).mtimeMs : 0;
if (forceRebuild || !fs.existsSync(desktopDistEntry) || depLatest > distMtime) {
  console.log('[demo-markets-solid/run-desktop] Bundling SolidJS desktop app with Vite...');
  runNodeStep('vite desktop build', [viteBin, 'build', '--config', desktopViteConfig], __dirname);
}

// 4. Launch on target OS
const noActivate =
  forwardArgs.includes('--hidden') ||
  forwardArgs.includes('--smoke') ||
  forwardArgs.some((a) => a === '--e2e-out' || a.startsWith('--e2e-out='));

if (isLinuxTarget && process.platform === 'win32') {
  const wslRepoRoot = windowsToWslPath(repoRoot);
  const wslEntry = windowsToWslPath(desktopDistEntry);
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
    console.error(`[demo-markets-solid/run-desktop] Failed to invoke WSL (${wslDistro}):`, res.error.message);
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
  runNodeStep('demo-markets-solid desktop', [desktopDistEntry, ...forwardArgs], repoRoot, env);
}
