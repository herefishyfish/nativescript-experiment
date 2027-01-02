import path from 'node:path';
import { fileURLToPath } from 'node:url';

/**
 * Zero-manifest GTK4 native companion package for `@ns-experiment/widget-media`.
 *
 * The native C++17 GTK4 `GtkVideo` + `GtkMediaFile` (`ns/VideoPlayer`) and `GtkPicture` +
 * `GtkGestureZoom` + `GtkGestureDrag` + `GskTransform` (`ns/ImageViewer`) plugins under
 * `platforms/linux/src/NsGtk4MediaPlugin.cpp` are auto-discovered and compiled into
 * `ns_linux_host.node` by `scripts/build-linux-host.mjs`.
 */

export const GTK4_VIDEO_PLAYER_WIDGET_NAME = 'ns/VideoPlayer' as const;
export const GTK4_VIDEO_PLAYER_NATIVE_CLASS = 'GtkVideo' as const;
export const GTK4_VIDEO_PLAYER_STREAM_CLASS = 'GtkMediaFile' as const;
export const GTK4_VIDEO_PLAYER_PLUGIN_SYMBOL = 'NsGtk4VideoPlayerPlugin' as const;

export const GTK4_IMAGE_VIEWER_WIDGET_NAME = 'ns/ImageViewer' as const;
export const GTK4_IMAGE_VIEWER_NATIVE_CLASS = 'GtkFixed' as const;
export const GTK4_IMAGE_VIEWER_INNER_CLASS = 'GtkPicture' as const;
export const GTK4_IMAGE_VIEWER_PLUGIN_SYMBOL = 'NsGtk4ImageViewerPlugin' as const;

export interface MediaLinuxMetadata {
  readonly packageName: '@ns-experiment/widget-media-linux';
  readonly platform: 'linux';
  readonly widgetNames: readonly [
    typeof GTK4_VIDEO_PLAYER_WIDGET_NAME,
    typeof GTK4_IMAGE_VIEWER_WIDGET_NAME,
  ];
  readonly pluginSymbols: readonly [
    typeof GTK4_VIDEO_PLAYER_PLUGIN_SYMBOL,
    typeof GTK4_IMAGE_VIEWER_PLUGIN_SYMBOL,
  ];
}

export const MEDIA_LINUX_METADATA: MediaLinuxMetadata = Object.freeze({
  packageName: '@ns-experiment/widget-media-linux',
  platform: 'linux',
  widgetNames: [GTK4_VIDEO_PLAYER_WIDGET_NAME, GTK4_IMAGE_VIEWER_WIDGET_NAME] as const,
  pluginSymbols: [GTK4_VIDEO_PLAYER_PLUGIN_SYMBOL, GTK4_IMAGE_VIEWER_PLUGIN_SYMBOL] as const,
});

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const PACKAGE_ROOT = path.resolve(__dirname, '..');

export function getMediaLinuxPackageRoot(): string {
  return PACKAGE_ROOT;
}

export function getMediaLinuxPlatformDir(): string {
  return path.join(PACKAGE_ROOT, 'platforms', 'linux');
}
