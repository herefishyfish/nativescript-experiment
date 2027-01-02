import path from 'node:path';
import { fileURLToPath } from 'node:url';

/**
 * Zero-manifest WinUI 3 native companion package for `@ns-experiment/widget-media`.
 *
 * The native C++20 WinUI 3 `MediaPlayerElement` (`ns/VideoPlayer`) and `ScrollViewer` +
 * `Image` (`ns/ImageViewer`) plugins under `platforms/windows/src/NsWinUIMediaPlugin.cpp`
 * are auto-discovered and compiled into `ns_windows_host.node` by `scripts/build-windows-host.mjs`.
 */

export const WINUI_VIDEO_PLAYER_WIDGET_NAME = 'ns/VideoPlayer' as const;
export const WINUI_VIDEO_PLAYER_NATIVE_CLASS =
  'Microsoft.UI.Xaml.Controls.MediaPlayerElement' as const;
export const WINUI_VIDEO_PLAYER_PLUGIN_SYMBOL = 'NsWinUIVideoPlayerPlugin' as const;

export const WINUI_IMAGE_VIEWER_WIDGET_NAME = 'ns/ImageViewer' as const;
export const WINUI_IMAGE_VIEWER_NATIVE_CLASS =
  'Microsoft.UI.Xaml.Controls.ScrollViewer' as const;
export const WINUI_IMAGE_VIEWER_PLUGIN_SYMBOL = 'NsWinUIImageViewerPlugin' as const;

export interface MediaWindowsMetadata {
  readonly packageName: '@ns-experiment/widget-media-windows';
  readonly platform: 'windows';
  readonly widgetNames: readonly [
    typeof WINUI_VIDEO_PLAYER_WIDGET_NAME,
    typeof WINUI_IMAGE_VIEWER_WIDGET_NAME,
  ];
  readonly pluginSymbols: readonly [
    typeof WINUI_VIDEO_PLAYER_PLUGIN_SYMBOL,
    typeof WINUI_IMAGE_VIEWER_PLUGIN_SYMBOL,
  ];
}

export const MEDIA_WINDOWS_METADATA: MediaWindowsMetadata = Object.freeze({
  packageName: '@ns-experiment/widget-media-windows',
  platform: 'windows',
  widgetNames: [WINUI_VIDEO_PLAYER_WIDGET_NAME, WINUI_IMAGE_VIEWER_WIDGET_NAME] as const,
  pluginSymbols: [WINUI_VIDEO_PLAYER_PLUGIN_SYMBOL, WINUI_IMAGE_VIEWER_PLUGIN_SYMBOL] as const,
});

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const PACKAGE_ROOT = path.resolve(__dirname, '..');

export function getMediaWindowsPackageRoot(): string {
  return PACKAGE_ROOT;
}

export function getMediaWindowsPlatformDir(): string {
  return path.join(PACKAGE_ROOT, 'platforms', 'windows');
}
