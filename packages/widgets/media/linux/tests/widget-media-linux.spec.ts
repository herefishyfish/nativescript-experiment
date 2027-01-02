import { existsSync, readFileSync } from 'node:fs';
import path from 'node:path';
import { describe, expect, it } from 'vitest';
import {
  GTK4_IMAGE_VIEWER_INNER_CLASS,
  GTK4_IMAGE_VIEWER_NATIVE_CLASS,
  GTK4_IMAGE_VIEWER_PLUGIN_SYMBOL,
  GTK4_IMAGE_VIEWER_WIDGET_NAME,
  GTK4_VIDEO_PLAYER_NATIVE_CLASS,
  GTK4_VIDEO_PLAYER_PLUGIN_SYMBOL,
  GTK4_VIDEO_PLAYER_STREAM_CLASS,
  GTK4_VIDEO_PLAYER_WIDGET_NAME,
  MEDIA_LINUX_METADATA,
  getMediaLinuxPackageRoot,
  getMediaLinuxPlatformDir,
} from '../src/index.js';

describe('@ns-experiment/widget-media-linux companion package', () => {
  it('ships real GTK4 GtkVideo + GtkPicture/GskTransform C++17 plugins with zero custom manifest', () => {
    const pkgRoot = getMediaLinuxPackageRoot();
    const pkgJson = JSON.parse(readFileSync(path.join(pkgRoot, 'package.json'), 'utf8')) as Record<
      string,
      unknown
    >;
    expect(pkgJson['name']).toBe('@ns-experiment/widget-media-linux');
    expect(pkgJson['ns']).toBeUndefined();

    const platDir = getMediaLinuxPlatformDir();
    const cmakePath = path.join(platDir, 'CMakeLists.txt');
    const cppPath = path.join(platDir, 'src', 'NsGtk4MediaPlugin.cpp');
    expect(existsSync(cmakePath)).toBe(true);
    expect(existsSync(cppPath)).toBe(true);

    const cmake = readFileSync(cmakePath, 'utf8');
    expect(cmake).toContain('NsGtk4MediaPlugin.cpp');
    expect(cmake).toContain('cxx_std_17');

    const cpp = readFileSync(cppPath, 'utf8');
    expect(cpp).toContain('gtk_video_new');
    expect(cpp).toContain('gtk_media_file_new_for_file');
    expect(cpp).toContain('gtk_picture_new');
    expect(cpp).toContain('gtk_gesture_zoom_new');
    expect(cpp).toContain('gtk_gesture_drag_new');
    expect(cpp).toContain('gtk_gesture_click_new');
    expect(cpp).toContain('gsk_transform_new');
    expect(cpp).toContain('gtk_fixed_set_child_transform');
    expect(cpp).toContain('NsDesktopWidgetPlugin');
    expect(cpp).toContain('NsDesktopPluginRegistry');
    expect(cpp).toContain(
      `NS_REGISTER_WIDGET_PLUGIN("${GTK4_VIDEO_PLAYER_WIDGET_NAME}", ${GTK4_VIDEO_PLAYER_PLUGIN_SYMBOL})`,
    );
    expect(cpp).toContain(
      `NS_REGISTER_WIDGET_PLUGIN("${GTK4_IMAGE_VIEWER_WIDGET_NAME}", ${GTK4_IMAGE_VIEWER_PLUGIN_SYMBOL})`,
    );

    expect(GTK4_VIDEO_PLAYER_NATIVE_CLASS).toBe('GtkVideo');
    expect(GTK4_VIDEO_PLAYER_STREAM_CLASS).toBe('GtkMediaFile');
    expect(GTK4_IMAGE_VIEWER_NATIVE_CLASS).toBe('GtkFixed');
    expect(GTK4_IMAGE_VIEWER_INNER_CLASS).toBe('GtkPicture');
    expect(MEDIA_LINUX_METADATA.platform).toBe('linux');
  });
});
