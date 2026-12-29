/**
 * Zero-dependency Node ESM helper for locating prebuilt `ns-mason-core` native
 * static libraries across per-OS companion packages (`@ns-experiment/layout-mason-*`),
 * with automatic fallback to `packages/layout-mason/native/prebuilt/...`.
 *
 * Usage:
 *   import { resolveMasonPrebuiltLib } from '../packages/layout-mason/native/resolve-prebuilt.mjs';
 *   const libPath = resolveMasonPrebuiltLib('windows');
 */

import { existsSync } from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);
const BASE_PACKAGE_DIR = path.resolve(__dirname, '..');
const PACKAGES_DIR = path.resolve(BASE_PACKAGE_DIR, '..');

export const MASON_PREBUILT_TARGETS = Object.freeze({
  windows: Object.freeze({
    target: 'windows',
    packageName: '@ns-experiment/layout-mason-windows',
    workspaceDirName: 'layout-mason-windows',
    triple: 'x86_64-pc-windows-msvc',
    subdir: 'windows-x86_64',
    filename: 'ns_mason_core.lib',
    buildTarget: 'windows',
  }),
  linux: Object.freeze({
    target: 'linux',
    packageName: '@ns-experiment/layout-mason-linux',
    workspaceDirName: 'layout-mason-linux',
    triple: 'x86_64-unknown-linux-gnu',
    subdir: 'linux-x86_64',
    filename: 'libns_mason_core.a',
    buildTarget: 'linux',
  }),
  'android-arm64': Object.freeze({
    target: 'android-arm64',
    packageName: '@ns-experiment/layout-mason-android',
    workspaceDirName: 'layout-mason-android',
    triple: 'aarch64-linux-android',
    subdir: 'android-arm64-v8a',
    filename: 'libns_mason_core.a',
    buildTarget: 'android',
  }),
  'android-x86_64': Object.freeze({
    target: 'android-x86_64',
    packageName: '@ns-experiment/layout-mason-android',
    workspaceDirName: 'layout-mason-android',
    triple: 'x86_64-linux-android',
    subdir: 'android-x86_64',
    filename: 'libns_mason_core.a',
    buildTarget: 'android',
  }),
});

const TARGET_ALIASES = Object.freeze({
  windows: 'windows',
  'windows-x86_64': 'windows',
  win32: 'windows',
  linux: 'linux',
  'linux-x86_64': 'linux',
  'android-arm64': 'android-arm64',
  'android-arm64-v8a': 'android-arm64',
  'arm64-v8a': 'android-arm64',
  'android-x86_64': 'android-x86_64',
  x86_64: 'android-x86_64',
});

function getTargetSpec(rawTarget) {
  const key = TARGET_ALIASES[String(rawTarget ?? '').trim().toLowerCase()];
  if (!key) {
    throw new Error(
      `Unknown Mason prebuilt target "${rawTarget}". Expected one of: ${Object.keys(MASON_PREBUILT_TARGETS).join(', ')}.`,
    );
  }
  return MASON_PREBUILT_TARGETS[key];
}

function findInstalledCompanionDir(packageName, startDir) {
  const pkgSegments = packageName.split('/');
  let cur = path.resolve(startDir);
  while (true) {
    const candidate = path.join(cur, 'node_modules', ...pkgSegments);
    if (existsSync(path.join(candidate, 'package.json'))) {
      return candidate;
    }
    const parent = path.dirname(cur);
    if (parent === cur) break;
    cur = parent;
  }
  return null;
}

/**
 * Returns the directory containing the shared C ABI header `ns_mason_v2.h`.
 */
export function getMasonNativeIncludeDir() {
  return __dirname;
}

/**
 * Returns the canonical companion-package output path for `scripts/build-mason-core.mjs`.
 */
export function getMasonPrebuiltOutputPath(target, options = {}) {
  const spec = getTargetSpec(target);
  const packagesDir = options.packagesDir ? path.resolve(options.packagesDir) : PACKAGES_DIR;
  return path.join(
    packagesDir,
    spec.workspaceDirName,
    'native',
    'prebuilt',
    spec.subdir,
    spec.filename,
  );
}

/**
 * Detailed resolution result for a prebuilt `ns-mason-core` static library.
 * Checks companion package path(s) first, then falls back to `packages/layout-mason/native/prebuilt/...`.
 */
export function resolveMasonPrebuiltInfo(target, options = {}) {
  const spec = getTargetSpec(target);
  const basePackageDir = options.basePackageDir
    ? path.resolve(options.basePackageDir)
    : BASE_PACKAGE_DIR;
  const packagesDir = options.packagesDir
    ? path.resolve(options.packagesDir)
    : path.resolve(basePackageDir, '..');
  const fromDir = options.fromDir ? path.resolve(options.fromDir) : basePackageDir;

  const candidates = [];
  const addCandidate = (candidatePath, source) => {
    const resolved = path.resolve(candidatePath);
    if (!candidates.some((c) => c.path === resolved)) {
      candidates.push({ path: resolved, source });
    }
  };

  // 1. Workspace sibling companion package (`packages/layout-mason-<os>/native/prebuilt/...`)
  addCandidate(
    path.join(packagesDir, spec.workspaceDirName, 'native', 'prebuilt', spec.subdir, spec.filename),
    'companion',
  );

  // 2. Installed node_modules companion package (`node_modules/@ns-experiment/layout-mason-<os>/native/prebuilt/...`)
  const installedCompanionDir = findInstalledCompanionDir(spec.packageName, fromDir);
  if (installedCompanionDir) {
    addCandidate(
      path.join(installedCompanionDir, 'native', 'prebuilt', spec.subdir, spec.filename),
      'companion',
    );
  }

  // 3. Backwards-compatible fallback inside base package (`packages/layout-mason/native/prebuilt/...`)
  addCandidate(
    path.join(basePackageDir, 'native', 'prebuilt', spec.subdir, spec.filename),
    'fallback',
  );

  const buildCommand = `node scripts/build-mason-core.mjs --target=${spec.buildTarget}`;

  for (const candidate of candidates) {
    if (existsSync(candidate.path)) {
      return {
        target: spec.target,
        packageName: spec.packageName,
        triple: spec.triple,
        filename: spec.filename,
        path: candidate.path,
        exists: true,
        source: candidate.source,
        candidates: candidates.map((c) => c.path),
        buildCommand,
      };
    }
  }

  return {
    target: spec.target,
    packageName: spec.packageName,
    triple: spec.triple,
    filename: spec.filename,
    path: candidates[0].path,
    exists: false,
    source: 'missing',
    candidates: candidates.map((c) => c.path),
    buildCommand,
  };
}

/**
 * Resolves the prebuilt `ns-mason-core` static library path for the given target:
 *   `'windows' | 'linux' | 'android-arm64' | 'android-x86_64'`
 *
 * Checks the per-OS companion package (`@ns-experiment/layout-mason-{windows,linux,android}`)
 * first and falls back to `packages/layout-mason/native/prebuilt/<target>/<lib>`.
 *
 * When `options.required` is `true` and no file exists on disk, throws a descriptive Error
 * with the exact rebuild command. Otherwise returns the resolved path (or primary companion
 * path if not yet built so `existsSync(result)` checks work seamlessly).
 */
export function resolveMasonPrebuiltLib(target, options = {}) {
  const info = resolveMasonPrebuiltInfo(target, options);
  if (!info.exists && options.required) {
    throw new Error(
      `Missing Rust Mason v2 static library for "${info.target}" (${info.packageName}).\n` +
        `Checked:\n${info.candidates.map((p) => `  - ${p}`).join('\n')}\n` +
        `Run: ${info.buildCommand}`,
    );
  }
  return info.path;
}
