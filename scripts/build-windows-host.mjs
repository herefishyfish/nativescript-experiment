#!/usr/bin/env node
/**
 * Builds the C++20 WinUI 3 (`Microsoft.UI.Xaml` via Windows App SDK) real platform-view
 * Node-API addon (`packages/hosts/windows/build/ns_windows_host.node`) using MSVC `cl.exe`
 * + `cppwinrt.exe` + self-contained unpackaged Windows App Runtime (zero admin, zero MSIX).
 * Zero Direct2D / zero custom canvas widget rendering: real WinUI 3 XAML Islands controls only.
 *
 * Zero-manifest native plugin auto-compilation:
 *  - Discovers external `platforms/windows/` widget plugins via `@ns-experiment/vite-plugin`
 *    (`discoverNativePlatformPackages` + `emitNativePluginRegistry`) with ZERO hardcoded plugin names.
 *  - Pass `--app=<relative-or-abs-app-dir>` (e.g. `--app=apps/demo-desktop`) to scope discovery to
 *    a specific app's dependency graph, or omit to discover all workspace Windows plugins.
 */
import { execFileSync } from 'node:child_process';
import {
  existsSync,
  mkdirSync,
  readdirSync,
  readFileSync,
  rmSync,
  statSync,
  writeFileSync,
} from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { fileURLToPath, pathToFileURL } from 'node:url';
import {
  getMasonNativeIncludeDir,
  resolveMasonPrebuiltLib,
} from '../packages/layout/mason/core/native/resolve-prebuilt.mjs';

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const repoRoot = path.resolve(__dirname, '..');
const hostPackageName = '@ns-experiment/host-windows';
const hostPkgDir = path.join(repoRoot, 'packages', 'hosts', 'windows');
const sharedDesktopNativeDir = path.join(repoRoot, 'packages', 'hosts', 'core', 'native', 'desktop');
const windowsCoreSrcDir = path.join(repoRoot, 'packages', 'runtime', 'core', 'windows', 'platforms', 'windows', 'src');
const masonNativeIncludeDir = getMasonNativeIncludeDir();
const srcDir = path.join(hostPkgDir, 'platforms', 'windows', 'src');
const defPath = path.join(hostPkgDir, 'platforms', 'windows', 'node_napi.def');
const napiIncludeDir = path.join(repoRoot, 'native', 'kernel-napi', 'include');
const buildDir = path.join(hostPkgDir, 'build');
const winrtGenDir = path.join(buildDir, 'winrt-gen');
const winAppSdkRuntimeDir = path.join(buildDir, 'winappsdk');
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

function compareSemverDesc(a, b) {
  const pa = a.split(/[^0-9]+/).map((n) => Number.parseInt(n, 10) || 0);
  const pb = b.split(/[^0-9]+/).map((n) => Number.parseInt(n, 10) || 0);
  const len = Math.max(pa.length, pb.length);
  for (let i = 0; i < len; i++) {
    const diff = (pb[i] ?? 0) - (pa[i] ?? 0);
    if (diff !== 0) return diff;
  }
  return 0;
}

function getNugetPackagesDir() {
  return process.env.NUGET_PACKAGES || path.join(os.homedir(), '.nuget', 'packages');
}

function findWinAppSdkPackageInNuget() {
  if (process.env.WINDOWSAPPSDK_DIR && existsSync(process.env.WINDOWSAPPSDK_DIR)) {
    return process.env.WINDOWSAPPSDK_DIR;
  }
  const base = path.join(getNugetPackagesDir(), 'microsoft.windowsappsdk');
  if (!existsSync(base)) return null;
  const versions = readdirSync(base).sort(compareSemverDesc);
  for (const ver of versions) {
    const dir = path.join(base, ver);
    const xamlWinmd = path.join(dir, 'lib', 'uap10.0', 'Microsoft.UI.Xaml.winmd');
    const msixDir = path.join(dir, 'tools', 'MSIX', 'win10-x64');
    if (existsSync(xamlWinmd) && existsSync(msixDir)) {
      return dir;
    }
  }
  return null;
}

function findWebView2Winmd() {
  const base = path.join(getNugetPackagesDir(), 'microsoft.web.webview2');
  if (!existsSync(base)) return null;
  const versions = readdirSync(base).sort(compareSemverDesc);
  for (const ver of versions) {
    const candidate = path.join(base, ver, 'lib', 'Microsoft.Web.WebView2.Core.winmd');
    if (existsSync(candidate)) return candidate;
  }
  return null;
}

function ensureWinAppSdkNugetPackages() {
  let sdkDir = findWinAppSdkPackageInNuget();
  let wv2Winmd = findWebView2Winmd();
  if (sdkDir && wv2Winmd) {
    return { sdkDir, wv2Winmd };
  }

  console.log('[build-windows-host] Restoring Microsoft.WindowsAppSDK + Microsoft.Web.WebView2 via dotnet...');
  const restoreDir = path.join(buildDir, '_sdk_restore');
  mkdirSync(restoreDir, { recursive: true });
  const csprojPath = path.join(restoreDir, 'restore.csproj');
  writeFileSync(
    csprojPath,
    `<Project Sdk="Microsoft.NET.Sdk">
  <PropertyGroup>
    <TargetFramework>net8.0-windows10.0.19041.0</TargetFramework>
  </PropertyGroup>
  <ItemGroup>
    <PackageReference Include="Microsoft.WindowsAppSDK" Version="1.6.250205002" />
    <PackageReference Include="Microsoft.Web.WebView2" Version="1.0.2651.64" />
  </ItemGroup>
</Project>
`,
    'utf8',
  );
  execFileSync('dotnet', ['restore', csprojPath], { cwd: restoreDir, stdio: 'inherit' });

  sdkDir = findWinAppSdkPackageInNuget();
  wv2Winmd = findWebView2Winmd();
  if (!sdkDir || !wv2Winmd) {
    throw new Error(
      `Failed to locate Microsoft.WindowsAppSDK (${sdkDir}) or Microsoft.Web.WebView2 (${wv2Winmd}) after dotnet restore.`,
    );
  }
  return { sdkDir, wv2Winmd };
}

function findWindowsKitTools() {
  const kitsRoot = 'C:\\Program Files (x86)\\Windows Kits\\10';
  const binRoot = path.join(kitsRoot, 'bin');
  if (!existsSync(binRoot)) {
    throw new Error(`Windows 10/11 SDK not found at ${kitsRoot}`);
  }
  const versions = readdirSync(binRoot)
    .filter((d) => /^10\./.test(d))
    .sort(compareSemverDesc);

  for (const ver of versions) {
    const cppwinrt = path.join(binRoot, ver, 'x64', 'cppwinrt.exe');
    const winWinmd = path.join(kitsRoot, 'UnionMetadata', ver, 'Windows.winmd');
    if (existsSync(cppwinrt) && existsSync(winWinmd)) {
      return { ver, cppwinrt, winWinmd };
    }
  }
  throw new Error(`Could not locate cppwinrt.exe + Windows.winmd under ${kitsRoot}`);
}

function ensureCppWinRtHeaders(sdkDir, wv2Winmd, kits) {
  const stampPath = path.join(winrtGenDir, '.winrt-stamp');
  const expectedStamp = `${sdkDir}|${wv2Winmd}|${kits.ver}`;
  const xamlHeader = path.join(winrtGenDir, 'winrt', 'Microsoft.UI.Xaml.Controls.h');
  if (existsSync(stampPath) && existsSync(xamlHeader)) {
    if (readFileSync(stampPath, 'utf8').trim() === expectedStamp) {
      return;
    }
  }

  mkdirSync(winrtGenDir, { recursive: true });
  const winmds = [
    path.join(sdkDir, 'lib', 'uap10.0.18362', 'Microsoft.Foundation.winmd'),
    path.join(sdkDir, 'lib', 'uap10.0.18362', 'Microsoft.Graphics.winmd'),
    path.join(sdkDir, 'lib', 'uap10.0.18362', 'Microsoft.UI.winmd'),
    path.join(sdkDir, 'lib', 'uap10.0', 'Microsoft.UI.Text.winmd'),
    path.join(sdkDir, 'lib', 'uap10.0', 'Microsoft.UI.Xaml.winmd'),
    path.join(sdkDir, 'lib', 'uap10.0', 'Microsoft.Windows.ApplicationModel.Resources.winmd'),
    wv2Winmd,
  ].filter((p) => existsSync(p));

  const args = [];
  for (const w of winmds) {
    args.push('-in', w);
  }
  args.push('-ref', kits.winWinmd, '-out', winrtGenDir, '-overwrite');

  console.log(`[build-windows-host] Generating C++/WinRT projections -> ${winrtGenDir}`);
  execFileSync(kits.cppwinrt, args, { cwd: buildDir, stdio: 'inherit' });
  writeFileSync(stampPath, expectedStamp + '\n', 'utf8');
}

function findRuntimeMsix(sdkDir) {
  const msixDir = path.join(sdkDir, 'tools', 'MSIX', 'win10-x64');
  const files = readdirSync(msixDir).filter((f) =>
    /^Microsoft\.WindowsAppRuntime\.\d+\.\d+.*\.msix$/i.test(f),
  );
  if (files.length === 0) {
    throw new Error(`No WindowsAppRuntime x64 MSIX found in ${msixDir}`);
  }
  return path.join(msixDir, files[0]);
}

/**
 * Generates the WindowsAppSDK self-contained SxS WinRT registration manifest
 * (`ns_winappsdk.manifest`) directly from the extracted runtime's `AppxManifest.xml`,
 * mirroring Microsoft.WindowsAppSDK.SelfContained.targets (`GenerateAppManifestFromAppx`).
 */
function generateSelfContainedWinRtManifest(runtimeDir) {
  const appxManifestPath = path.join(runtimeDir, 'AppxManifest.xml');
  if (!existsSync(appxManifestPath)) {
    throw new Error(`Missing AppxManifest.xml in extracted WinAppSDK runtime: ${runtimeDir}`);
  }
  const xml = readFileSync(appxManifestPath, 'utf8');
  const lines = [
    "<?xml version='1.0' encoding='utf-8' standalone='yes'?>",
    "<assembly manifestVersion='1.0'",
    "    xmlns:asmv3='urn:schemas-microsoft-com:asm.v3'",
    "    xmlns:winrtv1='urn:schemas-microsoft-com:winrt.v1'",
    "    xmlns='urn:schemas-microsoft-com:asm.v1'>",
  ];

  const seenDlls = new Set();
  const serverRe = /<InProcessServer>([\s\S]*?)<\/InProcessServer>/g;
  let sm;
  while ((sm = serverRe.exec(xml)) !== null) {
    const body = sm[1];
    const pathMatch = /<Path>([^<]+)<\/Path>/.exec(body);
    if (!pathMatch) continue;
    const dll = pathMatch[1].trim();
    seenDlls.add(dll.toLowerCase());
    lines.push(
      `  <asmv3:file name='${dll}' loadFrom='%MICROSOFT_WINDOWSAPPRUNTIME_BASE_DIRECTORY%${dll}'>`,
    );
    const clsRe = /ActivatableClassId="([^"]+)"/g;
    let cm;
    while ((cm = clsRe.exec(body)) !== null) {
      lines.push(`    <winrtv1:activatableClass name='${cm[1]}' threadingModel='both'/>`);
    }
    lines.push('  </asmv3:file>');
  }

  for (const entry of readdirSync(runtimeDir)) {
    if (!entry.toLowerCase().endsWith('.dll')) continue;
    if (seenDlls.has(entry.toLowerCase())) continue;
    lines.push(
      `  <asmv3:file name='${entry}' loadFrom='%MICROSOFT_WINDOWSAPPRUNTIME_BASE_DIRECTORY%${entry}'/>`,
    );
  }

  lines.push('</assembly>');
  const manifestPath = path.join(runtimeDir, 'ns_winappsdk.manifest');
  writeFileSync(manifestPath, lines.join('\r\n') + '\r\n', 'utf8');
  return manifestPath;
}

function ensureSelfContainedWinAppSdkRuntime(sdkDir) {
  const msixPath = findRuntimeMsix(sdkDir);
  const stampPath = path.join(winAppSdkRuntimeDir, '.msix-stamp');
  const manifestPath = path.join(winAppSdkRuntimeDir, 'ns_winappsdk.manifest');
  const xamlDllPath = path.join(winAppSdkRuntimeDir, 'Microsoft.UI.Xaml.dll');

  if (
    existsSync(stampPath) &&
    existsSync(manifestPath) &&
    existsSync(xamlDllPath) &&
    readFileSync(stampPath, 'utf8').trim() === msixPath
  ) {
    return;
  }

  console.log(`[build-windows-host] Extracting self-contained WinUI 3 runtime -> ${winAppSdkRuntimeDir}`);
  rmSync(winAppSdkRuntimeDir, { recursive: true, force: true });
  mkdirSync(winAppSdkRuntimeDir, { recursive: true });

  const psScript = `Add-Type -AssemblyName System.IO.Compression.FileSystem; [System.IO.Compression.ZipFile]::ExtractToDirectory('${msixPath.replace(/'/g, "''")}', '${winAppSdkRuntimeDir.replace(/'/g, "''")}')`;
  execFileSync('powershell.exe', ['-NoProfile', '-NonInteractive', '-Command', psScript], {
    cwd: buildDir,
    stdio: 'inherit',
  });

  generateSelfContainedWinRtManifest(winAppSdkRuntimeDir);
  writeFileSync(stampPath, msixPath + '\n', 'utf8');
}

async function loadVitePluginDiscovery() {
  const vitePluginDir = path.join(repoRoot, 'packages', 'tooling', 'vite-plugin');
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

  const { sdkDir, wv2Winmd } = ensureWinAppSdkNugetPackages();
  const kits = findWindowsKitTools();
  ensureCppWinRtHeaders(sdkDir, wv2Winmd, kits);
  ensureSelfContainedWinAppSdkRuntime(sdkDir);

  const { pluginPackages, pluginSources, pluginIncludeDirs } =
    await discoverAndEmitWindowsPlugins(appDir);

  const sources = [
    path.join(sharedDesktopNativeDir, 'NsDesktopLayout.cpp'),
    path.join(sharedDesktopNativeDir, 'NsDesktopEngine.cpp'),
    path.join(sharedDesktopNativeDir, 'NsDesktopDispatch.cpp'),
    path.join(sharedDesktopNativeDir, 'NsDesktopEvents.cpp'),
    path.join(sharedDesktopNativeDir, 'NsDesktopNapi.cpp'),
    path.join(srcDir, 'NsWinUIRuntime.cpp'),
    path.join(srcDir, 'NsWinUIWindow.cpp'),
    path.join(srcDir, 'NsWinUINodes.cpp'),
    path.join(srcDir, 'NsWinUIProps.cpp'),
    path.join(srcDir, 'NsWinUIBackend.cpp'),
    path.join(srcDir, 'NsWinUIEvents.cpp'),
    path.join(windowsCoreSrcDir, 'NsWin32FileSystem.cpp'),
    path.join(windowsCoreSrcDir, 'NsWin32Connectivity.cpp'),
    path.join(windowsCoreSrcDir, 'NsWin32Settings.cpp'),
    path.join(windowsCoreSrcDir, 'NsWinUIDialogs.cpp'),
    ...pluginSources,
  ];
  for (const s of sources) {
    if (!existsSync(s)) {
      throw new Error(`Missing C++ source: ${s}`);
    }
  }

  const sdkIncludeDir = path.join(sdkDir, 'include');

  // WinUI 3 (WindowsAppSDK) + DirectWrite + WIC + WinHTTP + DWM
  const libs = [
    importLib,
    masonWinStaticLib,
    'windowsapp.lib',
    'dwrite.lib',
    'windowscodecs.lib',
    'winhttp.lib',
    'dwmapi.lib',
    'user32.lib',
    'gdi32.lib',
    'ole32.lib',
    'oleaut32.lib',
    'shell32.lib',
    'iphlpapi.lib',
    'ws2_32.lib',
    'userenv.lib',
    'bcrypt.lib',
    'ntdll.lib',
    'advapi32.lib',
  ];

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
      '/std:c++20',
      '/O2',
      '/EHsc',
      '/bigobj',
      '/await:strict',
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
      '/DNS_HAS_WINDOWS_CORE_SERVICES',
      '/DMICROSOFT_WINDOWSAPPSDK_SELFCONTAINED=1',
      `/I${q(buildDir)}`,
      `/I${q(winrtGenDir)}`,
      `/I${q(sdkIncludeDir)}`,
      `/I${q(napiIncludeDir)}`,
      `/I${q(sharedDesktopNativeDir)}`,
      `/I${q(masonNativeIncludeDir)}`,
      `/I${q(srcDir)}`,
      `/I${q(windowsCoreSrcDir)}`,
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
  console.log(`[build-windows-host] WindowsAppSDK: ${sdkDir}`);
  console.log(`[build-windows-host] Mason static lib: ${masonWinStaticLib}`);
  console.log(
    `[build-windows-host] Auto-discovered plugins (${pluginPackages.length}): ` +
      (pluginPackages.length > 0
        ? pluginPackages.map((p) => `${p.packageName}[${p.widgetPlugins.join(',')}]`).join(', ')
        : 'none'),
  );
  console.log(`[build-windows-host] Compiling C++20 WinUI 3 real platform-view addon -> ${outAddon}`);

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
