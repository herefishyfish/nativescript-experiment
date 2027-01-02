import { existsSync, readFileSync } from 'node:fs';
import path from 'node:path';
import { describe, expect, it } from 'vitest';
import {
  MEDIA_WINDOWS_METADATA,
  WINUI_IMAGE_VIEWER_NATIVE_CLASS,
  WINUI_IMAGE_VIEWER_PLUGIN_SYMBOL,
  WINUI_IMAGE_VIEWER_WIDGET_NAME,
  WINUI_VIDEO_PLAYER_NATIVE_CLASS,
  WINUI_VIDEO_PLAYER_PLUGIN_SYMBOL,
  WINUI_VIDEO_PLAYER_WIDGET_NAME,
  getMediaWindowsPackageRoot,
  getMediaWindowsPlatformDir,
} from '../src/index.js';

describe('@ns-experiment/widget-media-windows companion package', () => {
  it('ships real WinUI 3 MediaPlayerElement + ScrollViewer C++20 plugins with zero custom manifest', () => {
    const pkgRoot = getMediaWindowsPackageRoot();
    const pkgJson = JSON.parse(readFileSync(path.join(pkgRoot, 'package.json'), 'utf8')) as Record<
      string,
      unknown
    >;
    expect(pkgJson['name']).toBe('@ns-experiment/widget-media-windows');
    expect(pkgJson['ns']).toBeUndefined();

    const platDir = getMediaWindowsPlatformDir();
    const cmakePath = path.join(platDir, 'CMakeLists.txt');
    const cppPath = path.join(platDir, 'src', 'NsWinUIMediaPlugin.cpp');
    const helpersPath = path.join(platDir, 'src', 'NsWinUIMediaHelpers.h');
    expect(existsSync(cmakePath)).toBe(true);
    expect(existsSync(cppPath)).toBe(true);
    expect(existsSync(helpersPath)).toBe(true);

    const cmake = readFileSync(cmakePath, 'utf8');
    expect(cmake).toContain('NsWinUIMediaPlugin.cpp');
    expect(cmake).toContain('cxx_std_20');

    const cpp = readFileSync(cppPath, 'utf8');
    const helpers = readFileSync(helpersPath, 'utf8');
    expect(helpers).toContain('winrt/Windows.Media.Playback.h');
    expect(cpp).toContain('muxc::MediaPlayerElement');
    expect(cpp).toContain('wmp::MediaPlayer');
    expect(cpp).toContain('muxc::ScrollViewer');
    expect(cpp).toContain('ZoomMode::Enabled');
    expect(cpp).toContain('MinZoomFactor');
    expect(cpp).toContain('MaxZoomFactor');
    expect(cpp).toContain('DoubleTapped');
    expect(helpers).toContain('IWICImagingFactory');
    expect(helpers).toContain('WinHttpOpen');
    expect(cpp).toContain('NsDesktopWidgetPlugin');
    expect(cpp).toContain('NsDesktopPluginRegistry');
    expect(cpp).toContain(
      `NS_REGISTER_WIDGET_PLUGIN("${WINUI_VIDEO_PLAYER_WIDGET_NAME}", ${WINUI_VIDEO_PLAYER_PLUGIN_SYMBOL})`,
    );
    expect(cpp).toContain(
      `NS_REGISTER_WIDGET_PLUGIN("${WINUI_IMAGE_VIEWER_WIDGET_NAME}", ${WINUI_IMAGE_VIEWER_PLUGIN_SYMBOL})`,
    );

    expect(WINUI_VIDEO_PLAYER_NATIVE_CLASS).toBe('Microsoft.UI.Xaml.Controls.MediaPlayerElement');
    expect(WINUI_IMAGE_VIEWER_NATIVE_CLASS).toBe('Microsoft.UI.Xaml.Controls.ScrollViewer');
    expect(MEDIA_WINDOWS_METADATA.platform).toBe('windows');
  });
});
