#!/usr/bin/env node
/**
 * Builds the zero-dependency C++17 Win32 real-HWND platform-view Node-API addon
 * (`packages/host-windows/build/ns_windows_host.node`) using MSVC `cl.exe` from Visual Studio.
 * Zero Direct2D / zero custom canvas widget rendering: real Win32 ComCtl32 v6 HWNDs + WIC only.
 *
 * Zero-manifest native plugin auto-compilation:
 *  - Discovers external `platforms/windows/` widget plugins via `@ns-experiment/vite-plugin`
 *    (`discoverNativePlatformPackages` + `emitNativePluginRegistry`) with ZERO hardcoded plugin names.
 *  - Pass `--app=<relative-or-abs-app-dir>` (e.g. `--app=apps/demo-desktop`) to scope discovery to
 *    a specific app's dependency graph, or omit to discover all workspace Windows plugins.
 */
import { execFileSync } from 'node:child_process';
import { existsSync, mkdirSync, statSync, writeFileSync } from 'node:fs';
import path from 'node:path';
import { fileURLToPath, pathToFileURL } from 'node:url';
import {
  getMasonNativeIncludeDir,
  resolveMasonPrebuiltLib,
} from '../packages/layout-mason/native/resolve-prebuilt.mjs';

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const repoRoot = path.resolve(__dirname, '..');
const hostPackageName = '@ns-experiment/host-windows';
const hostPkgDir = path.join(repoRoot, 'packages', 'host-windows');
const sharedDesktopNativeDir = path.join(repoRoot, 'packages', 'host', 'native', 'desktop');
const masonNativeIncludeDir = getMasonNativeIncludeDir();
const srcDir = path.join(hostPkgDir, 'platforms', 'windows', 'src');
const defPath = path.join(hostPkgDir, 'platforms', 'windows', 'node_napi.def');
const napiIncludeDir = path.join(repoRoot, 'native', 'kernel-napi', 'include');
const buildDir = path.join(hostPkgDir, 'build');
const outAddon = path.join(buildDir, 'ns_windows_host.node');
const importLib = path.join(buildDir, 'node_napi.lib');
const generatedPluginsHeader = path.join(buildDir, 'ns_generated_plugins.h');

const COMPILABLE_CPP_RE = /\.(?:cpp|cc|cxx|c)$/i;

function parseArgs(argv) {
  let appDir = null;
  for (let i = 0; i < argv.length; i++) {
    const arg = argv[i];
    if (arg.startsWith('--app=')) {
      appDir = arg.slice('--app='.length).trim() || null;
    } else if (arg === '--app' && i + 1 < argv.length) {
      appDir = argv[++i].trim() || null;
    } else if (arg.startsWith('--project=')) {
      appDir = arg.slice('--project='.length).trim() || null;
    }
  }
  return { appDir };
}

async function loadVitePluginDiscovery() {
  const vitePluginDir = path.join(repoRoot, 'packages', 'vite-plugin');
  const distEntry = path.join(vitePluginDir, 'dist', 'index.js');
  const srcInference = path.join(vitePluginDir, 'src', 'platform-inference.ts');
  const needsBuild =
    !existsSync(distEntry) ||
    (existsSync(srcInference) && statSync(srcInference).mtimeMs > statSync(distEntry).mtimeMs);
  if (needsBuild) {
    const tscBin = path.join(repoRoot, 'node_modules', 'typescript', 'bin', 'tsc');
    execFileSync(process.execPath, [tscBin, '-p', path.join(vitePluginDir, 'tsconfig.json')], {
      cwd: repoRoot,
      stdio: 'inherit',
    });
  }
  return import(pathToFileURL(distEntry).href);
}

async function discoverAndEmitWindowsPlugins(appDirArg) {
  const {
    discoverNativePlatformPackages,
    buildWireManifestFromPackages,
    emitNativePluginRegistry,
  } = await loadVitePluginDiscovery();

  const discoveryRoot = appDirArg ? path.resolve(repoRoot, appDirArg) : repoRoot;
  const discovered = discoverNativePlatformPackages(discoveryRoot, 'windows', {
    includeWorkspacePackages: !appDirArg,
  });

  const pluginPackages = discovered.filter(
    (pkg) => pkg.packageName !== hostPackageName && pkg.widgetPlugins.length > 0,
  );

  const pluginManifest = buildWireManifestFromPackages('windows', pluginPackages);
  const registry = emitNativePluginRegistry(pluginManifest, 'windows');

  mkdirSync(buildDir, { recursive: true });
  writeFileSync(generatedPluginsHeader, registry.code, 'utf8');

  const pluginSources = [];
  const pluginIncludeDirs = new Set();
  for (const pkg of pluginPackages) {
    pluginIncludeDirs.add(pkg.platformDir);
    const pkgSrcDir = path.join(pkg.platformDir, 'src');
    if (existsSync(pkgSrcDir)) {
      pluginIncludeDirs.add(pkgSrcDir);
    }
    for (const rel of pkg.nativeSources) {
      if (COMPILABLE_CPP_RE.test(rel)) {
        pluginSources.push(path.join(pkg.platformDir, ...rel.split('/')));
      }
    }
  }

  return {
    discoveryRoot,
    pluginPackages,
    pluginSources,
    pluginIncludeDirs: [...pluginIncludeDirs],
  };
}

function findVcvars64() {
  const candidates = [
    process.env.VCVARS64_BAT,
    'C:\\Program Files\\Microsoft Visual Studio\\18\\Community\\VC\\Auxiliary\\Build\\vcvars64.bat',
    'C:\\Program Files\\Microsoft Visual Studio\\18\\Professional\\VC\\Auxiliary\\Build\\vcvars64.bat',
    'C:\\Program Files\\Microsoft Visual Studio\\18\\Enterprise\\VC\\Auxiliary\\Build\\vcvars64.bat',
    'C:\\Program Files\\Microsoft Visual Studio\\2022\\Community\\VC\\Auxiliary\\Build\\vcvars64.bat',
    'C:\\Program Files\\Microsoft Visual Studio\\2022\\Professional\\VC\\Auxiliary\\Build\\vcvars64.bat',
    'C:\\Program Files\\Microsoft Visual Studio\\2022\\Enterprise\\VC\\Auxiliary\\Build\\vcvars64.bat',
    'C:\\Program Files (x86)\\Microsoft Visual Studio\\2022\\BuildTools\\VC\\Auxiliary\\Build\\vcvars64.bat',
  ].filter(Boolean);

  for (const p of candidates) {
    if (existsSync(p)) return p;
  }
  throw new Error(
    `Could not locate vcvars64.bat. Set VCVARS64_BAT or install Visual Studio C++ build tools.\nChecked:\n${candidates.join('\n')}`,
  );
}

async function main() {
  if (process.platform !== 'win32') {
    throw new Error(`scripts/build-windows-host.mjs requires Windows (current: ${process.platform})`);
  }

  const { appDir } = parseArgs(process.argv.slice(2));
  const vcvars64 = findVcvars64();
  if (!existsSync(napiIncludeDir)) {
    throw new Error(`Missing Node-API headers at ${napiIncludeDir}`);
  }
  if (!existsSync(defPath)) {
    throw new Error(`Missing Node-API .def at ${defPath}`);
  }

  const masonWinStaticLib = resolveMasonPrebuiltLib('windows', { required: true });

  mkdirSync(buildDir, { recursive: true });

  const { pluginPackages, pluginSources, pluginIncludeDirs } =
    await discoverAndEmitWindowsPlugins(appDir);

  const sources = [
    path.join(sharedDesktopNativeDir, 'NsDesktopLayout.cpp'),
    path.join(sharedDesktopNativeDir, 'NsDesktopEngine.cpp'),
    path.join(sharedDesktopNativeDir, 'NsDesktopNapi.cpp'),
    path.join(srcDir, 'NsWin32Backend.cpp'),
    ...pluginSources,
  ];
  for (const s of sources) {
    if (!existsSync(s)) {
      throw new Error(`Missing C++ source: ${s}`);
    }
  }

  const libs = [
    importLib,
    masonWinStaticLib,
    'comctl32.lib',
    'uxtheme.lib',
    'windowscodecs.lib',
    'dwmapi.lib',
    'user32.lib',
    'gdi32.lib',
    'ole32.lib',
    'oleaut32.lib',
    'ws2_32.lib',
    'userenv.lib',
    'bcrypt.lib',
    'ntdll.lib',
    'advapi32.lib',
  ];

  // Write a temporary batch file in buildDir to invoke vcvars64 + lib + cl cleanly
  const buildBat = path.join(buildDir, '_build_win_host.cmd');
  const q = (p) => `"${p}"`;
  const batLines = [
    '@echo off',
    `call ${q(vcvars64)} >nul`,
    'if errorlevel 1 exit /b 1',
    `lib.exe /NOLOGO /MACHINE:X64 /DEF:${q(defPath)} /OUT:${q(importLib)}`,
    'if errorlevel 1 exit /b 1',
    [
      'cl.exe',
      '/nologo',
      '/std:c++17',
      '/O2',
      '/EHsc',
      '/W3',
      '/MD',
      '/LD',
      '/DWIN32',
      '/D_WINDOWS',
      '/DUNICODE',
      '/D_UNICODE',
      '/DBUILDING_NODE_EXTENSION',
      '/DNAPI_VERSION=8',
      '/DNS_HAS_GENERATED_PLUGINS',
      `/I${q(buildDir)}`,
      `/I${q(napiIncludeDir)}`,
      `/I${q(sharedDesktopNativeDir)}`,
      `/I${q(masonNativeIncludeDir)}`,
      `/I${q(srcDir)}`,
      ...pluginIncludeDirs.map((dir) => `/I${q(dir)}`),
      `/Fo${q(buildDir + '\\\\')}`,
      `/Fe${q(outAddon)}`,
      ...sources.map(q),
      '/link',
      '/NOLOGO',
      '/OPT:REF',
      '/OPT:ICF',
      ...libs.map((l) => (l.includes(' ') || l.includes('\\') ? q(l) : l)),
    ].join(' '),
    'if errorlevel 1 exit /b 1',
  ];

  writeFileSync(buildBat, batLines.join('\r\n') + '\r\n', 'utf8');

  console.log(`[build-windows-host] Using ${vcvars64}`);
  console.log(`[build-windows-host] Mason static lib: ${masonWinStaticLib}`);
  console.log(
    `[build-windows-host] Auto-discovered plugins (${pluginPackages.length}): ` +
      (pluginPackages.length > 0
        ? pluginPackages.map((p) => `${p.packageName}[${p.widgetPlugins.join(',')}]`).join(', ')
        : 'none'),
  );
  console.log(`[build-windows-host] Compiling C++17 Win32 real-HWND platform-view addon -> ${outAddon}`);

  const t0 = performance.now();
  execFileSync('cmd.exe', ['/d', '/s', '/c', buildBat], {
    cwd: buildDir,
    stdio: 'inherit',
  });
  const elapsedMs = (performance.now() - t0).toFixed(0);

  if (!existsSync(outAddon)) {
    throw new Error(`Expected output addon missing after compile: ${outAddon}`);
  }
  console.log(`[build-windows-host] Built ${outAddon} in ${elapsedMs}ms`);
}

main().catch((err) => {
  console.error('[build-windows-host] Failed:', err instanceof Error ? err.message : err);
  process.exit(1);
});
