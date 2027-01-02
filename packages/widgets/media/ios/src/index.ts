import path from 'node:path';
import { fileURLToPath } from 'node:url';

export const IOS_IMAGE_VIEWER_WIDGET_NAME = 'ns/ImageViewer' as const;
export const IOS_VIDEO_PLAYER_WIDGET_NAME = 'ns/VideoPlayer' as const;

export const IOS_MEDIA_PLUGIN_CLASSES = [
  'NsImageViewerPluginIOS',
  'NsVideoPlayerPluginIOS',
] as const;

export interface MediaIOSMetadata {
  readonly packageName: '@ns-experiment/widget-media-ios';
  readonly platform: 'ios';
  readonly widgetNames: readonly [
    typeof IOS_IMAGE_VIEWER_WIDGET_NAME,
    typeof IOS_VIDEO_PLAYER_WIDGET_NAME,
  ];
  readonly pluginClasses: typeof IOS_MEDIA_PLUGIN_CLASSES;
  readonly podspecName: 'NsMediaIOS.podspec';
}

export const MEDIA_IOS_METADATA: MediaIOSMetadata = Object.freeze({
  packageName: '@ns-experiment/widget-media-ios',
  platform: 'ios',
  widgetNames: [IOS_IMAGE_VIEWER_WIDGET_NAME, IOS_VIDEO_PLAYER_WIDGET_NAME] as const,
  pluginClasses: IOS_MEDIA_PLUGIN_CLASSES,
  podspecName: 'NsMediaIOS.podspec',
});

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const PACKAGE_ROOT = path.resolve(__dirname, '..');

export function getMediaIOSPackageRoot(): string {
  return PACKAGE_ROOT;
}

export function getMediaIOSPlatformDir(): string {
  return path.join(PACKAGE_ROOT, 'platforms', 'ios');
}
