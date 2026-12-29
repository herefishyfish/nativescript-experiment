#!/usr/bin/env node
/**
 * Builds the zero-dependency C++17 Win32 real-HWND platform-view Node-API addon
 * (`packages/host-windows/build/ns_windows_host.node`) using MSVC `cl.exe` from Visual Studio.
 * Zero Direct2D / zero custom canvas widget rendering: real Win32 ComCtl32 v6 HWNDs + WIC only.
 */
import { execFileSync } from 'node:child_process';
import { existsSync, mkdirSync, writeFileSync } from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const repoRoot = path.resolve(__dirname, '..');
const hostPkgDir = path.join(repoRoot, 'packages', 'host-windows');
const sharedDesktopNativeDir = path.join(repoRoot, 'packages', 'host', 'native', 'desktop');
const masonNativeIncludeDir = path.join(repoRoot, 'packages', 'layout-mason', 'native');
const masonWinStaticLib = path.join(
  masonNativeIncludeDir,
  'prebuilt',
  'windows-x86_64',
  'ns_mason_core.lib',
);
const srcDir = path.join(hostPkgDir, 'platforms', 'windows', 'src');
const defPath = path.join(hostPkgDir, 'platforms', 'windows', 'node_napi.def');
const napiIncludeDir = path.join(repoRoot, 'native', 'kernel-napi', 'include');
const buildDir = path.join(hostPkgDir, 'build');
const outAddon = path.join(buildDir, 'ns_windows_host.node');
const importLib = path.join(buildDir, 'node_napi.lib');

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

function main() {
  if (process.platform !== 'win32') {
    throw new Error(`scripts/build-windows-host.mjs requires Windows (current: ${process.platform})`);
  }

  const vcvars64 = findVcvars64();
  if (!existsSync(napiIncludeDir)) {
    throw new Error(`Missing Node-API headers at ${napiIncludeDir}`);
  }
  if (!existsSync(defPath)) {
    throw new Error(`Missing Node-API .def at ${defPath}`);
  }
  if (!existsSync(masonWinStaticLib)) {
    throw new Error(
      `Missing Rust Mason v2 static library at ${masonWinStaticLib}. Run: node scripts/build-mason-core.mjs --target=windows`,
    );
  }

  mkdirSync(buildDir, { recursive: true });

  const sources = [
    path.join(sharedDesktopNativeDir, 'NsDesktopLayout.cpp'),
    path.join(sharedDesktopNativeDir, 'NsDesktopEngine.cpp'),
    path.join(sharedDesktopNativeDir, 'NsDesktopNapi.cpp'),
    path.join(srcDir, 'NsWin32Backend.cpp'),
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
      `/I${q(napiIncludeDir)}`,
      `/I${q(sharedDesktopNativeDir)}`,
      `/I${q(masonNativeIncludeDir)}`,
      `/I${q(srcDir)}`,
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

main();
