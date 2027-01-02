import path from 'node:path';
import { fileURLToPath } from 'node:url';

export interface CanvasIOSMetadata {
  readonly packageName: '@ns-experiment/widget-canvas-ios';
  readonly platform: 'ios';
  readonly qualifiedName: 'ns/Canvas';
  readonly pluginClass: 'NsCanvasPluginIOS';
  readonly podspecName: 'NsCanvasIOS.podspec';
  readonly protocol: 'CNV1';
}

export const CANVAS_IOS_METADATA: CanvasIOSMetadata = Object.freeze({
  packageName: '@ns-experiment/widget-canvas-ios',
  platform: 'ios',
  qualifiedName: 'ns/Canvas',
  pluginClass: 'NsCanvasPluginIOS',
  podspecName: 'NsCanvasIOS.podspec',
  protocol: 'CNV1',
});

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const PACKAGE_ROOT = path.resolve(__dirname, '..');

export function getCanvasIOSPackageRoot(): string {
  return PACKAGE_ROOT;
}

export function getCanvasIOSPlatformDir(): string {
  return path.join(PACKAGE_ROOT, 'platforms', 'ios');
}
