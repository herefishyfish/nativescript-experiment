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

function resolvePackageRoot(): string {
  try {
    if (typeof import.meta.url === 'string' && import.meta.url.startsWith('file://')) {
      let pathname = decodeURIComponent(import.meta.url.replace(/^file:\/\/(?:localhost)?/i, ''));
      const isWinDrive = /^\/[A-Za-z]:\//.test(pathname);
      if (isWinDrive) {
        pathname = pathname.slice(1);
      }
      const normalized = pathname.replace(/\\/g, '/').replace(/\/+$/, '');
      const srcIdx = normalized.lastIndexOf('/');
      const rootIdx = srcIdx > 0 ? normalized.lastIndexOf('/', srcIdx - 1) : -1;
      if (rootIdx > 0) {
        const root = normalized.slice(0, rootIdx);
        return isWinDrive ? root.replace(/\//g, '\\') : root;
      }
    }
  } catch {
    // Non-file bundle runtime (e.g. Android V8 bundle)
  }
  return '.';
}

function joinLocalPath(base: string, ...segments: string[]): string {
  const sep = /^[A-Za-z]:\\/.test(base) ? '\\' : '/';
  return [base.replace(/[\\/]+$/, ''), ...segments].join(sep);
}

interface NodeProcessWithBuiltin {
  readonly versions?: { readonly node?: string };
  getBuiltinModule?(id: string): unknown;
}

const PACKAGE_ROOT = resolvePackageRoot();

export function getMasonAndroidPackageRoot(): string {
  return PACKAGE_ROOT;
}

export function getMasonAndroidPlatformDir(): string {
  return joinLocalPath(PACKAGE_ROOT, 'platforms', 'android');
}

export function getModularMasonAarPath(): string {
  return joinLocalPath(getMasonAndroidPlatformDir(), 'libs', MASON_ANDROID_MODULAR_AAR_NAME);
}

export function isModularMasonAarAvailable(): boolean {
  const proc = Reflect.get(globalThis, 'process') as NodeProcessWithBuiltin | undefined;
  if (!proc?.versions?.node || typeof proc.getBuiltinModule !== 'function') {
    return false;
  }
  const fsMod = proc.getBuiltinModule('node:fs');
  if (typeof fsMod === 'object' && fsMod !== null) {
    const existsSyncFn = Reflect.get(fsMod, 'existsSync');
    if (typeof existsSyncFn === 'function') {
      return Boolean(Reflect.apply(existsSyncFn, fsMod, [getModularMasonAarPath()]));
    }
  }
  return false;
}

export function getMasonAndroidBatchAdapterPath(): string {
  return joinLocalPath(
    getMasonAndroidPlatformDir(),
    'java',
    'org',
    'nativescript',
    'mason',
    'NsMasonBatchAndroid.kt',
  );
}

export function getMasonAndroidIncludeGradlePath(): string {
  return joinLocalPath(getMasonAndroidPlatformDir(), 'include.gradle');
}
