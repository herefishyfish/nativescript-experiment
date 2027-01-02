import path from 'node:path';
import { fileURLToPath } from 'node:url';

export const ANDROID_IMAGE_VIEWER_WIDGET_NAME = 'ns/ImageViewer' as const;
export const ANDROID_VIDEO_PLAYER_WIDGET_NAME = 'ns/VideoPlayer' as const;

export const ANDROID_MEDIA_PLUGIN_CLASSES = [
  'org.nativescript.experiment.media.NsImageViewerPlugin',
  'org.nativescript.experiment.media.NsVideoPlayerPlugin',
] as const;

export interface MediaAndroidMetadata {
  readonly packageName: '@ns-experiment/widget-media-android';
  readonly platform: 'android';
  readonly widgetNames: readonly [
    typeof ANDROID_IMAGE_VIEWER_WIDGET_NAME,
    typeof ANDROID_VIDEO_PLAYER_WIDGET_NAME,
  ];
  readonly pluginClasses: typeof ANDROID_MEDIA_PLUGIN_CLASSES;
}

export const MEDIA_ANDROID_METADATA: MediaAndroidMetadata = Object.freeze({
  packageName: '@ns-experiment/widget-media-android',
  platform: 'android',
  widgetNames: [ANDROID_IMAGE_VIEWER_WIDGET_NAME, ANDROID_VIDEO_PLAYER_WIDGET_NAME] as const,
  pluginClasses: ANDROID_MEDIA_PLUGIN_CLASSES,
});

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const PACKAGE_ROOT = path.resolve(__dirname, '..');

export function getMediaAndroidPackageRoot(): string {
  return PACKAGE_ROOT;
}

export function getMediaAndroidPlatformDir(): string {
  return path.join(PACKAGE_ROOT, 'platforms', 'android');
}
