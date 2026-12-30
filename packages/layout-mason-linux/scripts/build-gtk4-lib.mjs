#!/usr/bin/env node
/**
 * Builds `packages/layout-mason-linux/platforms/linux/lib/x64/libns_mason_v2_gtk4.so`
 * from `native/ns_mason_v2_gtk4.c` + headless Rust `libns_mason_core.a` + GTK4.
 *
 * Works seamlessly both:
 *  - directly inside native Linux / WSL2 Ubuntu (`gcc` + `pkg-config gtk4`)
 *  - from Windows PowerShell / cmd (delegates to `wsl -d Ubuntu` automatically)
 */
import { execFileSync } from 'node:child_process';
import { existsSync, mkdirSync, statSync } from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import {
  getMasonNativeIncludeDir,
  resolveMasonPrebuiltLib,
} from '../../layout-mason/native/resolve-prebuilt.mjs';

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const pkgRoot = path.resolve(__dirname, '..');
const repoRoot = path.resolve(pkgRoot, '..', '..');
const srcFile = path.join(pkgRoot, 'native', 'ns_mason_v2_gtk4.c');
const linuxIncludeDir = path.join(pkgRoot, 'platforms', 'linux', 'include');
const masonIncludeDir = getMasonNativeIncludeDir();
const outDir = path.join(pkgRoot, 'platforms', 'linux', 'lib', 'x64');
const outLib = path.join(outDir, 'libns_mason_v2_gtk4.so');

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
  if (!existsSync(srcFile)) {
    throw new Error(`Missing C source: ${srcFile}`);
  }
  const masonStaticLib = resolveMasonPrebuiltLib('linux', { required: true });
  mkdirSync(outDir, { recursive: true });

  const pkgCflags = execFileSync('pkg-config', ['--cflags', 'gtk4', 'fontconfig', 'pangoft2'], {
    encoding: 'utf8',
  })
    .trim()
    .split(/\s+/)
    .filter(Boolean);
  const pkgLibs = execFileSync('pkg-config', ['--libs', 'gtk4', 'fontconfig', 'pangoft2'], {
    encoding: 'utf8',
  })
    .trim()
    .split(/\s+/)
    .filter(Boolean);

  const cc = process.env.CC || 'gcc';
  const args = [
    '-O2',
    '-std=c11',
    '-shared',
    '-fPIC',
    '-fvisibility=hidden',
    '-ffunction-sections',
    '-fdata-sections',
    '-Wall',
    '-Wextra',
    '-Werror=implicit-function-declaration',
    `-I${linuxIncludeDir}`,
    `-I${masonIncludeDir}`,
    ...pkgCflags,
    srcFile,
    '-Wl,--gc-sections',
    '-Wl,--exclude-libs,ALL',
    '-Wl,-soname,libns_mason_v2_gtk4.so',
    '-o',
    outLib,
    masonStaticLib,
    ...pkgLibs,
    '-lpthread',
    '-ldl',
    '-lm',
  ];

  console.log(`[build-gtk4-lib] Mason static lib: ${masonStaticLib}`);
  console.log(`[build-gtk4-lib] Compiling C11 GTK4 shared library -> ${outLib}`);
  const t0 = performance.now();
  execFileSync(cc, args, { cwd: repoRoot, stdio: 'inherit' });

  // Strip debug/unneeded symbols for compact distribution while preserving dynamic exports
  try {
    execFileSync('strip', ['--strip-unneeded', outLib], { stdio: 'inherit' });
  } catch {
    // strip is optional
  }

  const elapsedMs = (performance.now() - t0).toFixed(0);
  if (!existsSync(outLib)) {
    throw new Error(`Expected output shared library missing after compile: ${outLib}`);
  }
  const sizeBytes = statSync(outLib).size;
  console.log(
    `[build-gtk4-lib] Built ${outLib} (${(sizeBytes / 1024).toFixed(1)} KiB / ${sizeBytes} B) in ${elapsedMs}ms`,
  );
}

function buildViaWsl() {
  const distro = process.env.NS_WSL_DISTRO || 'Ubuntu';
  const wslRepo = toWslPath(repoRoot);
  const wslScript = toWslPath(path.join(pkgRoot, 'scripts', 'build-gtk4-lib.mjs'));
  const cmd = `cd ${shellQuote(wslRepo)} && node ${shellQuote(wslScript)}`;
  console.log(`[build-gtk4-lib] Delegating Linux GTK4 build to WSL (${distro})...`);
  execFileSync('wsl', ['-d', distro, 'bash', '-lc', cmd], {
    cwd: repoRoot,
    stdio: 'inherit',
  });
  if (!existsSync(outLib)) {
    throw new Error(`Expected output shared library missing after WSL compile: ${outLib}`);
  }
}

function main() {
  if (process.platform === 'linux') {
    buildNativeLinux();
  } else if (process.platform === 'win32') {
    buildViaWsl();
  } else {
    throw new Error(
      `build-gtk4-lib.mjs requires Linux or Windows+WSL2 (current: ${process.platform})`,
    );
  }
}

main();
