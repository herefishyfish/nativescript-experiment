import path from 'node:path';
import { fileURLToPath } from 'node:url';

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

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const PACKAGE_ROOT = path.resolve(__dirname, '..');

export function getCompatAndroidPackageRoot(): string {
  return PACKAGE_ROOT;
}

export function getCompatAndroidPlatformDir(): string {
  return path.join(PACKAGE_ROOT, 'platforms', 'android');
}
