import path from 'node:path';
import { fileURLToPath } from 'node:url';

export { IOS_HOST_CAPABILITIES } from './capabilities.js';

export interface IOSHostMetadata {
  readonly packageName: '@ns-experiment/host-ios';
  readonly platform: 'ios';
  readonly runtimeClass: 'NsIOSRuntime';
  readonly podspecName: 'NsHostIOS.podspec';
}

export const IOS_HOST_METADATA: IOSHostMetadata = Object.freeze({
  packageName: '@ns-experiment/host-ios',
  platform: 'ios',
  runtimeClass: 'NsIOSRuntime',
  podspecName: 'NsHostIOS.podspec',
});

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const PACKAGE_ROOT = path.resolve(__dirname, '..');

export function getIOSHostPackageRoot(): string {
  return PACKAGE_ROOT;
}

export function getIOSHostPlatformDir(): string {
  return path.join(PACKAGE_ROOT, 'platforms', 'ios');
}

export function getIOSHostSwiftSourcePath(): string {
  return path.join(PACKAGE_ROOT, 'platforms', 'ios', 'src', 'NsIOSHost.swift');
}
