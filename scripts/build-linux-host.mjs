#!/usr/bin/env node
/**
 * Builds the compiled C++17 Linux GTK4 native platform-view Node-API addon
 * (`packages/host-linux/build/ns_linux_host.node`).
 *
 * Works seamlessly both:
 *  - directly inside native Linux / WSL2 Ubuntu (`g++` + `pkg-config gtk4`)
 *  - from Windows PowerShell / cmd (delegates to `wsl -d Ubuntu` automatically)
 */
import { execFileSync } from 'node:child_process';
import { existsSync, mkdirSync } from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const repoRoot = path.resolve(__dirname, '..');
const hostPkgDir = path.join(repoRoot, 'packages', 'host-linux');
const sharedDesktopDir = path.join(repoRoot, 'packages', 'host', 'native', 'desktop');
const masonNativeIncludeDir = path.join(repoRoot, 'packages', 'layout-mason', 'native');
const masonLinuxStaticLib = path.join(
  masonNativeIncludeDir,
  'prebuilt',
  'linux-x86_64',
  'libns_mason_core.a',
);
const srcDir = path.join(hostPkgDir, 'platforms', 'linux', 'src');
const napiIncludeDir = path.join(repoRoot, 'native', 'kernel-napi', 'include');
const buildDir = path.join(hostPkgDir, 'build');
const outAddon = path.join(buildDir, 'ns_linux_host.node');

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

function buildNativeLinux() {
  if (!existsSync(napiIncludeDir)) {
    throw new Error(`Missing Node-API headers at ${napiIncludeDir}`);
  }
  if (!existsSync(masonLinuxStaticLib)) {
    throw new Error(
      `Missing Rust Mason v2 static library at ${masonLinuxStaticLib}. Run: node scripts/build-mason-core.mjs --target=linux`,
    );
  }

  const sources = [
    path.join(sharedDesktopDir, 'NsDesktopLayout.cpp'),
    path.join(sharedDesktopDir, 'NsDesktopEngine.cpp'),
    path.join(sharedDesktopDir, 'NsDesktopNapi.cpp'),
    path.join(srcDir, 'NsGtk4Backend.cpp'),
  ];
  for (const s of sources) {
    if (!existsSync(s)) {
      throw new Error(`Missing C++ source: ${s}`);
    }
  }

  mkdirSync(buildDir, { recursive: true });

  const pkgCflags = execFileSync('pkg-config', ['--cflags', 'gtk4'], {
    encoding: 'utf8',
  })
    .trim()
    .split(/\s+/)
    .filter(Boolean);
  const pkgLibs = execFileSync('pkg-config', ['--libs', 'gtk4'], {
    encoding: 'utf8',
  })
    .trim()
    .split(/\s+/)
    .filter(Boolean);

  const cxx = process.env.CXX || 'g++';
  const args = [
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
    `-I${masonNativeIncludeDir}`,
    `-I${srcDir}`,
    ...pkgCflags,
    ...sources,
    '-o',
    outAddon,
    masonLinuxStaticLib,
    ...pkgLibs,
    '-lpthread',
    '-ldl',
    '-lm',
  ];

  console.log(`[build-linux-host] Compiling C++17 GTK4 native platform-view addon -> ${outAddon}`);
  const t0 = performance.now();
  execFileSync(cxx, args, { cwd: repoRoot, stdio: 'inherit' });
  const elapsedMs = (performance.now() - t0).toFixed(0);

  if (!existsSync(outAddon)) {
    throw new Error(`Expected output addon missing after compile: ${outAddon}`);
  }
  console.log(`[build-linux-host] Built ${outAddon} in ${elapsedMs}ms`);
}

function buildViaWsl() {
  const distro = process.env.NS_WSL_DISTRO || 'Ubuntu';
  const wslRepo = toWslPath(repoRoot);
  const wslScript = toWslPath(path.join(repoRoot, 'scripts', 'build-linux-host.mjs'));
  const cmd = `cd ${shellQuote(wslRepo)} && node ${shellQuote(wslScript)}`;
  console.log(`[build-linux-host] Delegating Linux build to WSL (${distro})...`);
  execFileSync('wsl', ['-d', distro, 'bash', '-lc', cmd], {
    cwd: repoRoot,
    stdio: 'inherit',
  });
  if (!existsSync(outAddon)) {
    throw new Error(`Expected output addon missing after WSL compile: ${outAddon}`);
  }
}

function main() {
  if (process.platform === 'linux') {
    buildNativeLinux();
  } else if (process.platform === 'win32') {
    buildViaWsl();
  } else {
    throw new Error(
      `scripts/build-linux-host.mjs requires Linux or Windows+WSL2 (current: ${process.platform})`,
    );
  }
}

main();
