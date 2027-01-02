import path from 'node:path';
import { fileURLToPath } from 'node:url';

export interface CanvasAndroidMetadata {
  readonly packageName: '@ns-experiment/widget-canvas-android';
  readonly platform: 'android';
  readonly qualifiedName: 'ns/Canvas';
  readonly nativeLibrary: 'ns_canvas_ndk';
  readonly protocol: 'CNV1';
  readonly renderEntrypoint: 'ns_canvas_render_to_native_window';
  readonly executeEntrypoint: 'ns_canvas_execute';
}

export const CANVAS_ANDROID_METADATA: CanvasAndroidMetadata = Object.freeze({
  packageName: '@ns-experiment/widget-canvas-android',
  platform: 'android',
  qualifiedName: 'ns/Canvas',
  nativeLibrary: 'ns_canvas_ndk',
  protocol: 'CNV1',
  renderEntrypoint: 'ns_canvas_render_to_native_window',
  executeEntrypoint: 'ns_canvas_execute',
});

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const PACKAGE_ROOT = path.resolve(__dirname, '..');

export function getCanvasAndroidPackageRoot(): string {
  return PACKAGE_ROOT;
}

export function getCanvasAndroidPlatformDir(): string {
  return path.join(PACKAGE_ROOT, 'platforms', 'android');
}

export function getCanvasAndroidCppDir(): string {
  return path.join(PACKAGE_ROOT, 'platforms', 'android', 'src', 'main', 'cpp');
}
