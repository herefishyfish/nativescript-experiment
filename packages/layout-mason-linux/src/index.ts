import { existsSync } from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

export interface MasonLinuxMetadata {
  readonly packageName: '@ns-experiment/layout-mason-linux';
  readonly platform: 'linux';
  readonly os: 'linux';
  readonly cpu: 'x64';
  readonly triple: 'x86_64-unknown-linux-gnu';
  readonly libraryName: 'libns_mason_core.a';
  readonly sharedLibraryName: 'libns_mason_v2_gtk4.so';
  readonly headerName: 'ns_mason_v2_linux.h';
  readonly subdir: 'linux-x86_64';
  readonly buildCommand: 'node scripts/build-mason-core.mjs --target=linux';
  readonly gtk4BuildCommand: 'node packages/layout-mason-linux/scripts/build-gtk4-lib.mjs';
}

export interface MasonLinuxLibResolution {
  readonly path: string;
  readonly exists: boolean;
  readonly source: 'companion' | 'fallback' | 'missing';
  readonly candidates: readonly string[];
  readonly buildCommand: string;
}

export const MASON_LINUX_METADATA: MasonLinuxMetadata = Object.freeze({
  packageName: '@ns-experiment/layout-mason-linux',
  platform: 'linux',
  os: 'linux',
  cpu: 'x64',
  triple: 'x86_64-unknown-linux-gnu',
  libraryName: 'libns_mason_core.a',
  sharedLibraryName: 'libns_mason_v2_gtk4.so',
  headerName: 'ns_mason_v2_linux.h',
  subdir: 'linux-x86_64',
  buildCommand: 'node scripts/build-mason-core.mjs --target=linux',
  gtk4BuildCommand: 'node packages/layout-mason-linux/scripts/build-gtk4-lib.mjs',
});

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);
const PACKAGE_ROOT = path.resolve(__dirname, '..');

export function getMasonLinuxPackageRoot(): string {
  return PACKAGE_ROOT;
}

export function getMasonLinuxPlatformDir(): string {
  return path.join(PACKAGE_ROOT, 'platforms', 'linux');
}

export function getMasonLinuxIncludeDir(): string {
  return path.join(PACKAGE_ROOT, 'platforms', 'linux', 'include');
}

export function getMasonLinuxHeaderPath(): string {
  return path.join(getMasonLinuxIncludeDir(), MASON_LINUX_METADATA.headerName);
}

export function getMasonLinuxGtk4LibPath(): string {
  return path.join(
    PACKAGE_ROOT,
    'platforms',
    'linux',
    'lib',
    MASON_LINUX_METADATA.cpu,
    MASON_LINUX_METADATA.sharedLibraryName,
  );
}

export function isMasonLinuxGtk4LibAvailable(): boolean {
  return existsSync(getMasonLinuxGtk4LibPath());
}

export function getMasonLinuxPrebuiltPath(): string {
  return path.join(
    PACKAGE_ROOT,
    'native',
    'prebuilt',
    MASON_LINUX_METADATA.subdir,
    MASON_LINUX_METADATA.libraryName,
  );
}

/**
 * Resolves the prebuilt Linux `libns_mason_core.a` path from this companion package first,
 * falling back cleanly to `packages/layout-mason/native/prebuilt/linux-x86_64/libns_mason_core.a`.
 */
export function resolveMasonLinuxLib(options?: {
  readonly required?: boolean | undefined;
  readonly fallbackBaseDir?: string | undefined;
}): MasonLinuxLibResolution {
  const companionPath = getMasonLinuxPrebuiltPath();
  const basePackageDir = options?.fallbackBaseDir
    ? path.resolve(options.fallbackBaseDir)
    : path.resolve(PACKAGE_ROOT, '..', 'layout-mason');
  const fallbackPath = path.join(
    basePackageDir,
    'native',
    'prebuilt',
    MASON_LINUX_METADATA.subdir,
    MASON_LINUX_METADATA.libraryName,
  );
  const candidates = [companionPath, fallbackPath] as const;

  if (existsSync(companionPath)) {
    return {
      path: companionPath,
      exists: true,
      source: 'companion',
      candidates,
      buildCommand: MASON_LINUX_METADATA.buildCommand,
    };
  }
  if (existsSync(fallbackPath)) {
    return {
      path: fallbackPath,
      exists: true,
      source: 'fallback',
      candidates,
      buildCommand: MASON_LINUX_METADATA.buildCommand,
    };
  }

  if (options?.required) {
    throw new Error(
      `Missing Rust Mason v2 Linux static library (${MASON_LINUX_METADATA.packageName}).\n` +
        `Checked:\n${candidates.map((c) => `  - ${c}`).join('\n')}\n` +
        `Run: ${MASON_LINUX_METADATA.buildCommand}`,
    );
  }

  return {
    path: companionPath,
    exists: false,
    source: 'missing',
    candidates,
    buildCommand: MASON_LINUX_METADATA.buildCommand,
  };
}

export function isMasonLinuxLibAvailable(): boolean {
  return resolveMasonLinuxLib().exists;
}

export * from './batch-bridge.js';
