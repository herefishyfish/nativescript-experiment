import { existsSync } from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

export type MasonAndroidAbi = 'arm64-v8a' | 'x86_64';

export interface MasonAndroidLibResolution {
  readonly abi: MasonAndroidAbi;
  readonly path: string;
  readonly exists: boolean;
  readonly source: 'companion' | 'fallback' | 'missing';
  readonly candidates: readonly string[];
  readonly buildCommand: string;
}

export const MASON_ANDROID_PACKAGE_NAME = '@ns-experiment/layout-mason-android';
export const MASON_ANDROID_ABIS: readonly MasonAndroidAbi[] = Object.freeze([
  'arm64-v8a',
  'x86_64',
]);
export const MASON_ANDROID_LAYOUT_BACKEND_CLASS =
  'org.nativescript.experiment.mason.NsMasonBackend';
export const MASON_ANDROID_BATCH_CLASS = 'org.nativescript.mason.NsMasonBatchAndroid';
export const MASON_ANDROID_MODULAR_AAR_NAME = 'masonkit-release.aar';
export const MASON_ANDROID_MODULAR_NATIVE_LIB_NAME = 'libmasonnative.so';
export const MASON_ANDROID_BATCH_PROTOCOL_VERSION = 1;
export const MASON_ANDROID_BATCH_MAGIC = 0x4d424154; // "MBAT"
export const MASON_ANDROID_JNI_LIB_NAME = 'libns_mason_v2.so';
export const MASON_ANDROID_STATIC_LIB_NAME = 'libns_mason_core.a';

export interface MasonAndroidBatchMetadata {
  readonly packageName: typeof MASON_ANDROID_PACKAGE_NAME;
  readonly batchClass: typeof MASON_ANDROID_BATCH_CLASS;
  readonly executorClass: 'org.nativescript.mason.masonkit.MasonBatchExecutor';
  readonly imageLoaderInterface: 'org.nativescript.mason.masonkit.MasonImageLoader';
  readonly aarName: typeof MASON_ANDROID_MODULAR_AAR_NAME;
  readonly nativeLibName: typeof MASON_ANDROID_MODULAR_NATIVE_LIB_NAME;
  readonly abis: readonly MasonAndroidAbi[];
  readonly protocolVersion: typeof MASON_ANDROID_BATCH_PROTOCOL_VERSION;
  readonly magic: typeof MASON_ANDROID_BATCH_MAGIC;
}

export const MASON_ANDROID_BATCH_METADATA: MasonAndroidBatchMetadata = Object.freeze({
  packageName: MASON_ANDROID_PACKAGE_NAME,
  batchClass: MASON_ANDROID_BATCH_CLASS,
  executorClass: 'org.nativescript.mason.masonkit.MasonBatchExecutor',
  imageLoaderInterface: 'org.nativescript.mason.masonkit.MasonImageLoader',
  aarName: MASON_ANDROID_MODULAR_AAR_NAME,
  nativeLibName: MASON_ANDROID_MODULAR_NATIVE_LIB_NAME,
  abis: MASON_ANDROID_ABIS,
  protocolVersion: MASON_ANDROID_BATCH_PROTOCOL_VERSION,
  magic: MASON_ANDROID_BATCH_MAGIC,
});

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);
const PACKAGE_ROOT = path.resolve(__dirname, '..');

export function getMasonAndroidPackageRoot(): string {
  return PACKAGE_ROOT;
}

export function getMasonAndroidPlatformDir(): string {
  return path.join(PACKAGE_ROOT, 'platforms', 'android');
}

export function getModularMasonAarPath(): string {
  return path.join(getMasonAndroidPlatformDir(), 'libs', MASON_ANDROID_MODULAR_AAR_NAME);
}

export function isModularMasonAarAvailable(): boolean {
  return existsSync(getModularMasonAarPath());
}

export function getMasonAndroidBatchAdapterPath(): string {
  return path.join(
    getMasonAndroidPlatformDir(),
    'java',
    'org',
    'nativescript',
    'mason',
    'NsMasonBatchAndroid.kt',
  );
}

export function getMasonAndroidJniLibsDir(): string {
  return path.join(getMasonAndroidPlatformDir(), 'src', 'main', 'jniLibs');
}

export function getMasonAndroidJniLibPath(abi: MasonAndroidAbi): string {
  return path.join(getMasonAndroidJniLibsDir(), abi, MASON_ANDROID_JNI_LIB_NAME);
}

export function resolveMasonAndroidStaticLib(
  abi: MasonAndroidAbi,
  options?: { readonly required?: boolean | undefined },
): MasonAndroidLibResolution {
  const subdir = abi === 'arm64-v8a' ? 'android-arm64-v8a' : 'android-x86_64';
  const companionPath = path.join(
    PACKAGE_ROOT,
    'native',
    'prebuilt',
    subdir,
    MASON_ANDROID_STATIC_LIB_NAME,
  );
  const fallbackPath = path.resolve(
    PACKAGE_ROOT,
    '..',
    'layout-mason',
    'native',
    'prebuilt',
    subdir,
    MASON_ANDROID_STATIC_LIB_NAME,
  );
  const candidates = [companionPath, fallbackPath] as const;
  const buildCommand = 'node scripts/build-mason-core.mjs --target=android';

  if (existsSync(companionPath)) {
    return {
      abi,
      path: companionPath,
      exists: true,
      source: 'companion',
      candidates,
      buildCommand,
    };
  }
  if (existsSync(fallbackPath)) {
    return {
      abi,
      path: fallbackPath,
      exists: true,
      source: 'fallback',
      candidates,
      buildCommand,
    };
  }

  if (options?.required) {
    throw new Error(
      `Missing Rust Mason v2 Android static library for "${abi}" (${MASON_ANDROID_PACKAGE_NAME}).\n` +
        `Checked:\n${candidates.map((c) => `  - ${c}`).join('\n')}\n` +
        `Run: ${buildCommand}`,
    );
  }

  return {
    abi,
    path: companionPath,
    exists: false,
    source: 'missing',
    candidates,
    buildCommand,
  };
}
