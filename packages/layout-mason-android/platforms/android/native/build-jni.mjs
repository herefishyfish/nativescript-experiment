#!/usr/bin/env node
/**
 * Builds stripped Android JNI shared libraries (`libns_mason_v2.so`) for `arm64-v8a` and `x86_64`
 * from `ns_mason_v2_jni.c` + prebuilt headless Rust `libns_mason_core.a` using Android NDK clang.
 *
 * Output:
 *   packages/layout-mason-android/platforms/android/src/main/jniLibs/<abi>/libns_mason_v2.so
 */

import { existsSync, mkdirSync, statSync } from 'node:fs';
import { execFileSync } from 'node:child_process';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import {
  getMasonNativeIncludeDir,
  resolveMasonPrebuiltLib,
} from '../../../../layout-mason/native/resolve-prebuilt.mjs';

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const androidPlatformDir = path.resolve(__dirname, '..');
const layoutMasonAndroidDir = path.resolve(androidPlatformDir, '..', '..');
const nativeHeaderDir = getMasonNativeIncludeDir();
const jniLibsDir = path.join(androidPlatformDir, 'src', 'main', 'jniLibs');
const jniSource = path.join(__dirname, 'ns_mason_v2_jni.c');

const NDK_VERSION = '27.3.13750724';
const API_LEVEL = 24;

function findNdkDir() {
  const candidates = [
    process.env.ANDROID_NDK_HOME,
    process.env.ANDROID_NDK_ROOT,
    process.env.ANDROID_HOME && path.join(process.env.ANDROID_HOME, 'ndk', NDK_VERSION),
    process.env.ANDROID_SDK_ROOT && path.join(process.env.ANDROID_SDK_ROOT, 'ndk', NDK_VERSION),
    process.env.LOCALAPPDATA && path.join(process.env.LOCALAPPDATA, 'Android', 'Sdk', 'ndk', NDK_VERSION),
  ].filter(Boolean);

  for (const dir of candidates) {
    if (existsSync(dir)) return dir;
  }
  throw new Error(
    `Android NDK ${NDK_VERSION} not found. Checked: ${candidates.join(', ')}`,
  );
}

const TARGETS = [
  {
    abi: 'arm64-v8a',
    triple: `aarch64-linux-android${API_LEVEL}`,
    staticLib: resolveMasonPrebuiltLib('android-arm64'),
  },
  {
    abi: 'x86_64',
    triple: `x86_64-linux-android${API_LEVEL}`,
    staticLib: resolveMasonPrebuiltLib('android-x86_64'),
  },
];

const ndkDir = findNdkDir();
const hostTag = process.platform === 'win32'
  ? 'windows-x86_64'
  : process.platform === 'darwin'
    ? 'darwin-x86_64'
    : 'linux-x86_64';
const binDir = path.join(ndkDir, 'toolchains', 'llvm', 'prebuilt', hostTag, 'bin');
const llvmStrip = path.join(binDir, process.platform === 'win32' ? 'llvm-strip.exe' : 'llvm-strip');

for (const target of TARGETS) {
  if (!existsSync(target.staticLib)) {
    throw new Error(
      `Prebuilt Rust static lib not found: ${target.staticLib}. Run: node scripts/build-mason-core.mjs --target=android`,
    );
  }
  const outDir = path.join(jniLibsDir, target.abi);
  mkdirSync(outDir, { recursive: true });
  const outSo = path.join(outDir, 'libns_mason_v2.so');

  const clang = path.join(
    binDir,
    process.platform === 'win32' ? `${target.triple}-clang.cmd` : `${target.triple}-clang`,
  );
  if (!existsSync(clang)) {
    throw new Error(`NDK clang wrapper not found: ${clang}`);
  }

  const args = [
    '-std=c11',
    '-O3',
    '-fPIC',
    '-fvisibility=hidden',
    '-ffunction-sections',
    '-fdata-sections',
    '-Wall',
    '-Wextra',
    '-Werror',
    `-I${nativeHeaderDir}`,
    '-shared',
    '-Wl,--gc-sections',
    '-Wl,--as-needed',
    '-Wl,--exclude-libs,ALL',
    '-Wl,-z,max-page-size=16384',
    '-Wl,-soname,libns_mason_v2.so',
    '-o',
    outSo,
    jniSource,
    target.staticLib,
    '-llog',
    '-lm',
    '-ldl',
  ];

  console.log(`[build-mason-jni] Compiling ${target.abi} -> ${path.relative(layoutMasonAndroidDir, outSo)}`);
  if (process.platform === 'win32') {
    execFileSync('cmd.exe', ['/d', '/s', '/c', clang, ...args], { stdio: 'inherit' });
  } else {
    execFileSync(clang, args, { stdio: 'inherit' });
  }

  if (existsSync(llvmStrip)) {
    execFileSync(llvmStrip, ['--strip-unneeded', outSo], { stdio: 'inherit' });
  }

  const bytes = statSync(outSo).size;
  console.log(
    `[build-mason-jni] OK ${target.abi}: ${(bytes / 1024).toFixed(1)} KiB (${bytes} bytes)`,
  );
}
