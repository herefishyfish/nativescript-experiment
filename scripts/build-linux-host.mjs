#!/usr/bin/env node
/**
 * Builds the compiled C++17 Linux GTK4 native platform-view Node-API addon
 * (`packages/hosts/linux/build/ns_linux_host.node`).
 *
 * Zero-manifest native plugin auto-compilation:
 *  - Discovers external `platforms/linux/` widget plugins via `@ns-experiment/vite-plugin`
 *    (`discoverNativePlatformPackages` + `emitNativePluginRegistry`) with ZERO hardcoded plugin names.
 *  - Pass `--app=<relative-or-abs-app-dir>` (e.g. `--app=apps/demo-desktop`) to scope discovery to
 *    a specific app's dependency graph, or omit to discover all workspace Linux plugins.
 *
 * Works seamlessly both:
 *  - directly inside native Linux / WSL2 Ubuntu (`g++` + `pkg-config gtk4`)
 *  - from Windows PowerShell / cmd (delegates to `wsl -d Ubuntu` automatically)
 */
import { execFileSync, spawn } from 'node:child_process';
import { existsSync, mkdirSync, rmSync, statSync, writeFileSync } from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { fileURLToPath, pathToFileURL } from 'node:url';
import {
  getMasonNativeIncludeDir,
  resolveMasonPrebuiltLib,
} from '../packages/layout/mason/core/native/resolve-prebuilt.mjs';

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const repoRoot = path.resolve(__dirname, '..');
const hostPackageName = '@ns-experiment/host-linux';
const hostPkgDir = path.join(repoRoot, 'packages', 'hosts', 'linux');
const sharedDesktopDir = path.join(repoRoot, 'packages', 'hosts', 'core', 'native', 'desktop');
const linuxCoreSrcDir = path.join(repoRoot, 'packages', 'runtime', 'core', 'linux', 'platforms', 'linux', 'src');
const masonNativeIncludeDir = getMasonNativeIncludeDir();
const srcDir = path.join(hostPkgDir, 'platforms', 'linux', 'src');
const napiIncludeDir = path.join(repoRoot, 'native', 'kernel-napi', 'include');
const buildDir = path.join(hostPkgDir, 'build');
const outAddon = path.join(buildDir, 'ns_linux_host.node');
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

function toWslPath(winPath) {
  const normalized = path.resolve(winPath).replace(/\\/g, '/');
  const match = /^([A-Za-z]):\/(.*)$/.exec(normalized);
  if (match) {
    return `/mnt/${match[1].toLowerCase()}/${match[2]}`;
  }
  return normalized;
}

function shellQuote(str) {
  return `'${str.replace(/'/g, "'\\''")}'`;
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

async function discoverAndEmitLinuxPlugins(appDirArg) {
  const {
    discoverNativePlatformPackages,
    buildWireManifestFromPackages,
    emitNativePluginRegistry,
  } = await loadVitePluginDiscovery();

  const discoveryRoot = appDirArg ? path.resolve(repoRoot, appDirArg) : repoRoot;
  const discovered = discoverNativePlatformPackages(discoveryRoot, 'linux', {
    includeWorkspacePackages: !appDirArg,
  });

  const pluginPackages = discovered.filter(
    (pkg) => pkg.packageName !== hostPackageName && pkg.widgetPlugins.length > 0,
  );

  const pluginManifest = buildWireManifestFromPackages('linux', pluginPackages);
  const registry = emitNativePluginRegistry(pluginManifest, 'linux');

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

async function buildNativeLinux() {
  const { appDir } = parseArgs(process.argv.slice(2));
  if (!existsSync(napiIncludeDir)) {
    throw new Error(`Missing Node-API headers at ${napiIncludeDir}`);
  }
  const masonLinuxStaticLib = resolveMasonPrebuiltLib('linux', { required: true });

  mkdirSync(buildDir, { recursive: true });

  const { pluginPackages, pluginSources, pluginIncludeDirs } =
    await discoverAndEmitLinuxPlugins(appDir);

  const sources = [
    path.join(sharedDesktopDir, 'NsDesktopLayout.cpp'),
    path.join(sharedDesktopDir, 'NsDesktopEngine.cpp'),
    path.join(sharedDesktopDir, 'NsDesktopDispatch.cpp'),
    path.join(sharedDesktopDir, 'NsDesktopEvents.cpp'),
    path.join(sharedDesktopDir, 'NsDesktopNapi.cpp'),
    path.join(srcDir, 'NsGtk4ImageLoader.cpp'),
    path.join(srcDir, 'NsGtk4Window.cpp'),
    path.join(srcDir, 'NsGtk4Backend.cpp'),
    path.join(srcDir, 'NsGtk4Nodes.cpp'),
    path.join(srcDir, 'NsGtk4Props.cpp'),
    path.join(srcDir, 'NsGtk4Events.cpp'),
    path.join(linuxCoreSrcDir, 'NsLinuxFileSystem.cpp'),
    path.join(linuxCoreSrcDir, 'NsLinuxConnectivity.cpp'),
    path.join(linuxCoreSrcDir, 'NsLinuxSettings.cpp'),
    path.join(linuxCoreSrcDir, 'NsGtk4Dialogs.cpp'),
    ...pluginSources,
  ];
  for (const s of sources) {
    if (!existsSync(s)) {
      throw new Error(`Missing C++ source: ${s}`);
    }
  }

  const pkgCflags = execFileSync('pkg-config', ['--cflags', 'gtk4', 'gdk-pixbuf-2.0', 'cairo'], {
    encoding: 'utf8',
  })
    .trim()
    .split(/\s+/)
    .filter(Boolean);
  const pkgLibs = execFileSync('pkg-config', ['--libs', 'gtk4', 'gdk-pixbuf-2.0', 'cairo'], {
    encoding: 'utf8',
  })
    .trim()
    .split(/\s+/)
    .filter(Boolean);

  const cxx = process.env.CXX || 'g++';
  const commonFlags = [
    '-O2',
    '-std=c++17',
    '-fPIC',
    '-Wall',
    '-Wextra',
    '-Wno-unused-parameter',
    '-DBUILDING_NODE_EXTENSION',
    '-DNAPI_VERSION=8',
    '-DNS_HAS_GENERATED_PLUGINS',
    '-DNS_HAS_LINUX_CORE_SERVICES',
    // Put system pkg-config include dirs before workspace -I dirs so angle-bracket
    // GTK4/GLib headers resolve immediately on local Linux fs instead of stat'ing 9P/WSL mounts.
    ...pkgCflags,
    `-I${buildDir}`,
    `-I${napiIncludeDir}`,
    `-I${sharedDesktopDir}`,
    `-I${masonNativeIncludeDir}`,
    `-I${srcDir}`,
    `-I${linuxCoreSrcDir}`,
    ...pluginIncludeDirs.map((dir) => `-I${dir}`),
  ];

  console.log(`[build-linux-host] Mason static lib: ${masonLinuxStaticLib}`);
  console.log(
    `[build-linux-host] Auto-discovered plugins (${pluginPackages.length}): ` +
      (pluginPackages.length > 0
        ? pluginPackages.map((p) => `${p.packageName}[${p.widgetPlugins.join(',')}]`).join(', ')
        : 'none'),
  );
  console.log(`[build-linux-host] Compiling C++17 GTK4 native platform-view addon -> ${outAddon}`);
  const t0 = performance.now();
  const objDir = path.join(os.tmpdir(), `ns-linux-host-obj-${process.pid}`);
  mkdirSync(objDir, { recursive: true });
  const objFiles = sources.map((s, idx) =>
    path.join(objDir, `${idx}_${path.basename(s)}.o`),
  );
  const concurrency = Math.max(1, Math.min(os.cpus().length || 4, sources.length));
  try {
    let nextIdx = 0;
    const worker = async () => {
      while (nextIdx < sources.length) {
        const i = nextIdx++;
        const compileArgs = [...commonFlags, '-c', sources[i], '-o', objFiles[i]];
        await new Promise((resolve, reject) => {
          const child = spawn(cxx, compileArgs, { cwd: repoRoot, stdio: 'inherit' });
          child.on('error', reject);
          child.on('exit', (code) => {
            if (code === 0) resolve();
            else reject(new Error(`${cxx} failed compiling ${sources[i]} (exit ${code})`));
          });
        });
      }
    };
    await Promise.all(Array.from({ length: concurrency }, () => worker()));

    const linkArgs = [
      '-shared',
      '-o',
      outAddon,
      ...objFiles,
      masonLinuxStaticLib,
      ...pkgLibs,
      '-lpthread',
      '-ldl',
      '-lm',
    ];
    execFileSync(cxx, linkArgs, { cwd: repoRoot, stdio: 'inherit' });
  } finally {
    rmSync(objDir, { recursive: true, force: true });
  }
  const elapsedMs = (performance.now() - t0).toFixed(0);

  if (!existsSync(outAddon)) {
    throw new Error(`Expected output addon missing after compile: ${outAddon}`);
  }
  console.log(`[build-linux-host] Built ${outAddon} in ${elapsedMs}ms`);

  // Companion dlopen N-API bridge for modular libmasonkit.so (MBAT v1)
  const masonBridgeSrc = path.join(srcDir, 'NsLinuxMasonBatchNapi.cpp');
  const masonBridgeOut = path.join(buildDir, 'ns_mason_linux_batch.node');
  if (existsSync(masonBridgeSrc)) {
    const t1 = performance.now();
    const bridgeArgs = [
      '-O2',
      '-std=c++17',
      '-shared',
      '-fPIC',
      '-Wall',
      '-Wextra',
      '-Wno-unused-parameter',
      '-DBUILDING_NODE_EXTENSION',
      '-DNAPI_VERSION=8',
      `-I${napiIncludeDir}`,
      `-I${sharedDesktopDir}`,
      masonBridgeSrc,
      '-o',
      masonBridgeOut,
      '-ldl',
      '-lpthread',
    ];
    execFileSync(cxx, bridgeArgs, { cwd: repoRoot, stdio: 'inherit' });
    const bridgeMs = (performance.now() - t1).toFixed(0);
    console.log(`[build-linux-host] Built ${masonBridgeOut} in ${bridgeMs}ms`);
  }
}

function buildViaWsl() {
  const distro = process.env.NS_WSL_DISTRO || 'Ubuntu';
  const wslRepo = toWslPath(repoRoot);
  const wslScript = toWslPath(path.join(repoRoot, 'scripts', 'build-linux-host.mjs'));
  const forwardedArgs = process.argv.slice(2).map((arg) => {
    if (arg.startsWith('--app=')) {
      const val = arg.slice('--app='.length);
      return `--app=${path.isAbsolute(val) ? toWslPath(val) : val.replace(/\\/g, '/')}`;
    }
    if (arg.startsWith('--project=')) {
      const val = arg.slice('--project='.length);
      return `--project=${path.isAbsolute(val) ? toWslPath(val) : val.replace(/\\/g, '/')}`;
    }
    return arg;
  });
  const cmd = [
    `cd ${shellQuote(wslRepo)}`,
    `node ${shellQuote(wslScript)} ${forwardedArgs.map(shellQuote).join(' ')}`.trim(),
  ].join(' && ');
  console.log(`[build-linux-host] Delegating Linux build to WSL (${distro})...`);
  execFileSync('wsl', ['-d', distro, 'bash', '-lc', cmd], {
    cwd: repoRoot,
    stdio: 'inherit',
  });
  if (!existsSync(outAddon)) {
    throw new Error(`Expected output addon missing after WSL compile: ${outAddon}`);
  }
}

async function main() {
  if (process.platform === 'linux') {
    await buildNativeLinux();
  } else if (process.platform === 'win32') {
    buildViaWsl();
  } else {
    throw new Error(
      `scripts/build-linux-host.mjs requires Linux or Windows+WSL2 (current: ${process.platform})`,
    );
  }
}

main().catch((err) => {
  console.error('[build-linux-host] Failed:', err instanceof Error ? err.message : err);
  process.exit(1);
});
