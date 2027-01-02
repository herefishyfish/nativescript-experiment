import { existsSync } from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

export interface MasonWindowsMetadata {
  readonly packageName: '@ns-experiment/layout-mason-windows';
  readonly platform: 'windows';
  readonly os: 'win32';
  readonly cpu: 'x64';
  readonly triple: 'x86_64-pc-windows-msvc';
  readonly libraryName: 'ns_mason_core.lib';
  readonly subdir: 'windows-x86_64';
  readonly buildCommand: 'node scripts/build-mason-core.mjs --target=windows';
}

export interface MasonWindowsLibResolution {
  readonly path: string;
  readonly exists: boolean;
  readonly source: 'companion' | 'fallback' | 'missing';
  readonly candidates: readonly string[];
  readonly buildCommand: string;
}

export const MASON_WINDOWS_METADATA: MasonWindowsMetadata = Object.freeze({
  packageName: '@ns-experiment/layout-mason-windows',
  platform: 'windows',
  os: 'win32',
  cpu: 'x64',
  triple: 'x86_64-pc-windows-msvc',
  libraryName: 'ns_mason_core.lib',
  subdir: 'windows-x86_64',
  buildCommand: 'node scripts/build-mason-core.mjs --target=windows',
});

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);
const PACKAGE_ROOT = path.resolve(__dirname, '..');

export function getMasonWindowsPackageRoot(): string {
  return PACKAGE_ROOT;
}

export function getMasonWindowsPlatformDir(): string {
  return path.join(PACKAGE_ROOT, 'platforms', 'windows');
}

export function getMasonWindowsPrebuiltPath(): string {
  return path.join(
    PACKAGE_ROOT,
    'native',
    'prebuilt',
    MASON_WINDOWS_METADATA.subdir,
    MASON_WINDOWS_METADATA.libraryName,
  );
}

export const MASON_WINDOWS_BATCH_WINUI_SOURCE_FILES = Object.freeze([
  'NsMasonBatchWinUI.cs',
  'NsMasonBatchWinUI.Diagnostics.cs',
  'NsMasonBatchWinUI.Nodes.cs',
  'NsMasonBatchWinUI.Protocol.cs',
  'NsMasonBatchWinUI.Styles.cs',
] as const);

export type MasonWindowsBatchWinUISourceFile =
  (typeof MASON_WINDOWS_BATCH_WINUI_SOURCE_FILES)[number];

export function getMasonWindowsBatchWinUISourcePath(): string {
  return path.join(PACKAGE_ROOT, 'platforms', 'windows', 'src', 'NsMasonBatchWinUI.cs');
}

export function getMasonWindowsBatchWinUISourcePaths(): readonly string[] {
  const srcDir = path.join(PACKAGE_ROOT, 'platforms', 'windows', 'src');
  return MASON_WINDOWS_BATCH_WINUI_SOURCE_FILES.map((file) => path.join(srcDir, file));
}

export function getMasonWindowsNativeDir(): string {
  return path.join(PACKAGE_ROOT, 'platforms', 'windows', 'native', 'x64');
}

export function getMasonWindowsMasonDllPath(): string {
  return path.join(getMasonWindowsNativeDir(), 'NativeScript.Mason.dll');
}

export function getMasonWindowsMasonWinmdPath(): string {
  return path.join(getMasonWindowsNativeDir(), 'NativeScript.Mason.winmd');
}

export function isMasonWindowsMasonDllAvailable(): boolean {
  return existsSync(getMasonWindowsMasonDllPath());
}

export function isMasonWindowsMasonWinmdAvailable(): boolean {
  return existsSync(getMasonWindowsMasonWinmdPath());
}

/**
 * Resolves the prebuilt Windows `ns_mason_core.lib` path from this companion package first,
 * falling back cleanly to `packages/layout/mason/core/native/prebuilt/windows-x86_64/ns_mason_core.lib`.
 */
export function resolveMasonWindowsLib(options?: {
  readonly required?: boolean | undefined;
  readonly fallbackBaseDir?: string | undefined;
}): MasonWindowsLibResolution {
  const companionPath = getMasonWindowsPrebuiltPath();
  const basePackageDir = options?.fallbackBaseDir
    ? path.resolve(options.fallbackBaseDir)
    : path.resolve(PACKAGE_ROOT, '..', 'core');
  const fallbackPath = path.join(
    basePackageDir,
    'native',
    'prebuilt',
    MASON_WINDOWS_METADATA.subdir,
    MASON_WINDOWS_METADATA.libraryName,
  );
  const candidates = [companionPath, fallbackPath] as const;

  if (existsSync(companionPath)) {
    return {
      path: companionPath,
      exists: true,
      source: 'companion',
      candidates,
      buildCommand: MASON_WINDOWS_METADATA.buildCommand,
    };
  }
  if (existsSync(fallbackPath)) {
    return {
      path: fallbackPath,
      exists: true,
      source: 'fallback',
      candidates,
      buildCommand: MASON_WINDOWS_METADATA.buildCommand,
    };
  }

  if (options?.required) {
    throw new Error(
      `Missing Rust Mason Windows static library (${MASON_WINDOWS_METADATA.packageName}).\n` +
        `Checked:\n${candidates.map((c) => `  - ${c}`).join('\n')}\n` +
        `Run: ${MASON_WINDOWS_METADATA.buildCommand}`,
    );
  }

  return {
    path: companionPath,
    exists: false,
    source: 'missing',
    candidates,
    buildCommand: MASON_WINDOWS_METADATA.buildCommand,
  };
}

export function isMasonWindowsLibAvailable(): boolean {
  return resolveMasonWindowsLib().exists;
}
