import path from 'node:path';
import { fileURLToPath } from 'node:url';

export interface CompatIOSMetadata {
  readonly packageName: '@ns-experiment/compat-ios';
  readonly platform: 'ios';
  readonly backendId: 1;
  readonly backendClass: 'NsStandardBackendIOS';
  readonly podspecName: 'NsCompatIOS.podspec';
  readonly standardOpcodes: readonly number[];
  readonly supportedLayouts: readonly string[];
}

export const COMPAT_IOS_METADATA: CompatIOSMetadata = Object.freeze({
  packageName: '@ns-experiment/compat-ios',
  platform: 'ios',
  backendId: 1,
  backendClass: 'NsStandardBackendIOS',
  podspecName: 'NsCompatIOS.podspec',
  standardOpcodes: Object.freeze([
    0xb0, 0xb1, 0xb2, 0xb3, 0xb4, 0xb5, 0xb6, 0xb7, 0xb8, 0xb9, 0xba, 0xbb, 0xbc, 0xbd, 0xbe, 0xbf,
    0xc0, 0xc1, 0xc2,
  ]),
  supportedLayouts: Object.freeze([
    'ContentView',
    'StackLayout',
    'GridLayout',
    'FlexboxLayout',
    'DockLayout',
    'WrapLayout',
    'AbsoluteLayout',
    'ScrollView',
  ]),
});

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const PACKAGE_ROOT = path.resolve(__dirname, '..');

export function getCompatIOSPackageRoot(): string {
  return PACKAGE_ROOT;
}

export function getCompatIOSPlatformDir(): string {
  return path.join(PACKAGE_ROOT, 'platforms', 'ios');
}
