export interface CompatAndroidMetadata {
  readonly packageName: '@ns-experiment/compat-android';
  readonly platform: 'android';
  readonly backendId: 1;
  readonly backendClass: 'org.nativescript.experiment.standard.NsStandardBackend';
  readonly standardOpcodes: readonly number[];
}

export const COMPAT_ANDROID_METADATA: CompatAndroidMetadata = Object.freeze({
  packageName: '@ns-experiment/compat-android',
  platform: 'android',
  backendId: 1,
  backendClass: 'org.nativescript.experiment.standard.NsStandardBackend',
  standardOpcodes: Object.freeze([
    0xb0, 0xb1, 0xb2, 0xb3, 0xb4, 0xb5, 0xb6, 0xb7, 0xb8, 0xb9, 0xba, 0xbb, 0xbc, 0xbd, 0xbe, 0xbf,
    0xc0, 0xc1, 0xc2,
  ]),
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

const PACKAGE_ROOT = resolvePackageRoot();

export function getCompatAndroidPackageRoot(): string {
  return PACKAGE_ROOT;
}

export function getCompatAndroidPlatformDir(): string {
  return joinLocalPath(PACKAGE_ROOT, 'platforms', 'android');
}
