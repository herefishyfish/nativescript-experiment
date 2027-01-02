import { existsSync } from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

export type MasonAndroidAbi = 'arm64-v8a' | 'x86_64';

export const MASON_ANDROID_PACKAGE_NAME = '@ns-experiment/layout-mason-android';
export const MASON_ANDROID_ABIS: readonly MasonAndroidAbi[] = Object.freeze([
  'arm64-v8a',
  'x86_64',
]);
export const MASON_ANDROID_BATCH_CLASS = 'org.nativescript.mason.NsMasonBatchAndroid';
export const MASON_ANDROID_MODULAR_AAR_NAME = 'masonkit-release.aar';
export const MASON_ANDROID_MODULAR_NATIVE_LIB_NAME = 'libmasonnative.so';
export const MASON_ANDROID_BATCH_PROTOCOL_VERSION = 1;
export const MASON_ANDROID_BATCH_MAGIC = 0x4d424154; // "MBAT"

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

export function getMasonAndroidIncludeGradlePath(): string {
  return path.join(getMasonAndroidPlatformDir(), 'include.gradle');
}
