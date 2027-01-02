#!/usr/bin/env node
/**
 * Cross-platform release builder for `ns-mason-core` (`packages/layout/mason/core/crates/ns-mason-core`).
 *
 * Usage:
 *   node scripts/build-mason-core.mjs --target=windows
 *   node scripts/build-mason-core.mjs --target=linux
 *   node scripts/build-mason-core.mjs --target=android
 *   node scripts/build-mason-core.mjs --target=all
 *
 * Outputs into the per-OS companion packages' gitignored `native/prebuilt/` directories:
 *   - packages/layout/mason/windows/native/prebuilt/windows-x86_64/ns_mason_core.lib
 *   - packages/layout/mason/linux/native/prebuilt/linux-x86_64/libns_mason_core.a
 *   - packages/layout/mason/android/native/prebuilt/android-arm64-v8a/libns_mason_core.a
 *   - packages/layout/mason/android/native/prebuilt/android-x86_64/libns_mason_core.a
 */

import { execFileSync } from 'node:child_process';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { getMasonPrebuiltOutputPath } from '../packages/layout/mason/core/native/resolve-prebuilt.mjs';

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);
const REPO_ROOT = path.resolve(__dirname, '..');
const CRATE_DIR = path.join(REPO_ROOT, 'packages', 'layout', 'mason', 'core', 'crates', 'ns-mason-core');
const MANIFEST_PATH = path.join(CRATE_DIR, 'Cargo.toml');

function parseArgs(argv) {
  let target = 'all';
  for (const arg of argv.slice(2)) {
    if (arg.startsWith('--target=')) {
      target = arg.slice('--target='.length).trim().toLowerCase();
    } else if (arg === '--windows') {
      target = 'windows';
    } else if (arg === '--linux') {
      target = 'linux';
    } else if (arg === '--android') {
      target = 'android';
    } else if (arg === '--all') {
      target = 'all';
    }
  }
  return { target };
}

function formatBytes(bytes) {
  if (bytes < 1024) return `${bytes} B`;
  const kb = bytes / 1024;
  if (kb < 1024) return `${kb.toFixed(1)} KiB (${bytes.toLocaleString('en-US')} B)`;
  const mb = kb / 1024;
  return `${mb.toFixed(2)} MiB (${bytes.toLocaleString('en-US')} B)`;
}

function ensureDir(dir) {
  fs.mkdirSync(dir, { recursive: true });
}

function copyArtifact(src, dst) {
  if (!fs.existsSync(src)) {
    throw new Error(`Expected built artifact not found: ${src}`);
  }
  ensureDir(path.dirname(dst));
  fs.copyFileSync(src, dst);
  const stat = fs.statSync(dst);
  return { path: dst, bytes: stat.size };
}

function run(cmd, args, opts = {}) {
  console.log(`> ${cmd} ${args.join(' ')}`);
  execFileSync(cmd, args, {
    stdio: 'inherit',
    cwd: CRATE_DIR,
    ...opts,
  });
}

function toWslPath(winPath) {
  const resolved = path.resolve(winPath);
  const m = /^([A-Za-z]):[\\/](.*)$/.exec(resolved);
  if (!m) return resolved.replace(/\\/g, '/');
  const drive = m[1].toLowerCase();
  const rest = m[2].replace(/\\/g, '/');
  return `/mnt/${drive}/${rest}`;
}

function findAndroidNdk() {
  const candidates = [];
  if (process.env.ANDROID_NDK_HOME) candidates.push(process.env.ANDROID_NDK_HOME);
  if (process.env.ANDROID_NDK_ROOT) candidates.push(process.env.ANDROID_NDK_ROOT);
  const localAppData = process.env.LOCALAPPDATA;
  if (localAppData) {
    candidates.push(path.join(localAppData, 'Android', 'Sdk', 'ndk', '27.3.13750724'));
    const ndkBase = path.join(localAppData, 'Android', 'Sdk', 'ndk');
    if (fs.existsSync(ndkBase)) {
      const dirs = fs
        .readdirSync(ndkBase, { withFileTypes: true })
        .filter((d) => d.isDirectory())
        .map((d) => path.join(ndkBase, d.name))
        .sort()
        .reverse();
      candidates.push(...dirs);
    }
  }
  if (process.env.ANDROID_HOME) {
    const ndkBase = path.join(process.env.ANDROID_HOME, 'ndk');
    if (fs.existsSync(ndkBase)) {
      const dirs = fs
        .readdirSync(ndkBase, { withFileTypes: true })
        .filter((d) => d.isDirectory())
        .map((d) => path.join(ndkBase, d.name))
        .sort()
        .reverse();
      candidates.push(...dirs);
    }
  }

  for (const dir of candidates) {
    if (dir && fs.existsSync(path.join(dir, 'toolchains', 'llvm', 'prebuilt'))) {
      return dir;
    }
  }
  throw new Error(
    'Android NDK not found. Set ANDROID_NDK_HOME or install NDK 27.3.13750724 in %LOCALAPPDATA%\\Android\\Sdk\\ndk.',
  );
}

function buildWindows() {
  console.log('\n=== Building ns-mason-core for Windows (x86_64-pc-windows-msvc) ===');
  run('cargo', [
    'build',
    '--release',
    '--manifest-path',
    MANIFEST_PATH,
    '--target',
    'x86_64-pc-windows-msvc',
  ]);
  const libSrc = path.join(
    CRATE_DIR,
    'target',
    'x86_64-pc-windows-msvc',
    'release',
    'ns_mason_core.lib',
  );
  const libDst = getMasonPrebuiltOutputPath('windows');
  const dllSrc = path.join(
    CRATE_DIR,
    'target',
    'x86_64-pc-windows-msvc',
    'release',
    'ns_mason_core.dll',
  );
  const dllDst = path.join(
    REPO_ROOT,
    'packages', 'layout', 'mason', 'windows',
    'platforms',
    'windows',
    'x64',
    'ns_mason_core.dll',
  );
  return [copyArtifact(libSrc, libDst), copyArtifact(dllSrc, dllDst)];
}

function buildLinux() {
  console.log('\n=== Building ns-mason-core for Linux (x86_64-unknown-linux-gnu) ===');
  const dst = getMasonPrebuiltOutputPath('linux');
  const dstDir = path.dirname(dst);
  ensureDir(dstDir);

  if (process.platform === 'linux') {
    run('cargo', [
      'build',
      '--release',
      '--manifest-path',
      MANIFEST_PATH,
      '--target',
      'x86_64-unknown-linux-gnu',
    ]);
    const src = path.join(
      CRATE_DIR,
      'target',
      'x86_64-unknown-linux-gnu',
      'release',
      'libns_mason_core.a',
    );
    return [copyArtifact(src, dst)];
  }

  // On Windows, invoke WSL2 Ubuntu Rust toolchain using fast Linux /tmp target directory
  const wslManifest = toWslPath(MANIFEST_PATH);
  const wslDst = toWslPath(dst);
  const wslTargetDir = '/tmp/ns-mason-core-linux-target';
  const wslCmd = [
    'set -e',
    'export PATH="$HOME/.cargo/bin:$PATH"',
    `export CARGO_TARGET_DIR="${wslTargetDir}"`,
    `cargo build --release --manifest-path "${wslManifest}" --target x86_64-unknown-linux-gnu`,
    `cp -f "${wslTargetDir}/x86_64-unknown-linux-gnu/release/libns_mason_core.a" "${wslDst}"`,
  ].join(' && ');

  run('wsl', ['bash', '-lc', wslCmd]);
  const stat = fs.statSync(dst);
  return [{ path: dst, bytes: stat.size }];
}

function buildAndroid() {
  console.log('\n=== Building ns-mason-core for Android (arm64-v8a + x86_64) ===');
  const ndk = findAndroidNdk();
  const hostTag =
    process.platform === 'win32'
      ? 'windows-x86_64'
      : process.platform === 'darwin'
        ? 'darwin-x86_64'
        : 'linux-x86_64';
  const ext = process.platform === 'win32' ? '.cmd' : '';
  const exeExt = process.platform === 'win32' ? '.exe' : '';
  const binDir = path.join(ndk, 'toolchains', 'llvm', 'prebuilt', hostTag, 'bin');

  const aarch64Clang = path.join(binDir, `aarch64-linux-android24-clang${ext}`);
  const x8664Clang = path.join(binDir, `x86_64-linux-android24-clang${ext}`);
  const llvmAr = path.join(binDir, `llvm-ar${exeExt}`);

  if (!fs.existsSync(aarch64Clang) || !fs.existsSync(x8664Clang)) {
    throw new Error(`NDK clang wrappers missing in ${binDir}`);
  }

  const env = {
    ...process.env,
    CARGO_TARGET_AARCH64_LINUX_ANDROID_LINKER: aarch64Clang,
    CARGO_TARGET_AARCH64_LINUX_ANDROID_AR: llvmAr,
    CC_aarch64_linux_android: aarch64Clang,
    AR_aarch64_linux_android: llvmAr,
    CARGO_TARGET_X86_64_LINUX_ANDROID_LINKER: x8664Clang,
    CARGO_TARGET_X86_64_LINUX_ANDROID_AR: llvmAr,
    CC_x86_64_linux_android: x8664Clang,
    AR_x86_64_linux_android: llvmAr,
  };

  run(
    'cargo',
    [
      'build',
      '--release',
      '--manifest-path',
      MANIFEST_PATH,
      '--target',
      'aarch64-linux-android',
      '--target',
      'x86_64-linux-android',
    ],
    { env },
  );

  const arm64Src = path.join(
    CRATE_DIR,
    'target',
    'aarch64-linux-android',
    'release',
    'libns_mason_core.a',
  );
  const x64Src = path.join(
    CRATE_DIR,
    'target',
    'x86_64-linux-android',
    'release',
    'libns_mason_core.a',
  );

  const arm64Dst = getMasonPrebuiltOutputPath('android-arm64');
  const x64Dst = getMasonPrebuiltOutputPath('android-x86_64');

  return [copyArtifact(arm64Src, arm64Dst), copyArtifact(x64Src, x64Dst)];
}

function main() {
  const { target } = parseArgs(process.argv);
  const valid = new Set(['windows', 'linux', 'android', 'all']);
  if (!valid.has(target)) {
    console.error(`Unknown --target=${target}. Expected one of: windows, linux, android, all`);
    process.exit(1);
  }

  const artifacts = [];
  if (target === 'windows' || target === 'all') {
    artifacts.push(...buildWindows());
  }
  if (target === 'linux' || target === 'all') {
    artifacts.push(...buildLinux());
  }
  if (target === 'android' || target === 'all') {
    artifacts.push(...buildAndroid());
  }

  console.log('\n=== Built Prebuilt Artifacts ===');
  for (const a of artifacts) {
    const rel = path.relative(REPO_ROOT, a.path).replace(/\\/g, '/');
    console.log(`  ${rel}  ->  ${formatBytes(a.bytes)}`);
  }
}

main();
