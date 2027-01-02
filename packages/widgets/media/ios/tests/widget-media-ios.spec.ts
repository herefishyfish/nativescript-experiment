import { existsSync, readFileSync } from 'node:fs';
import path from 'node:path';
import { describe, expect, it } from 'vitest';
import {
  IOS_IMAGE_VIEWER_WIDGET_NAME,
  IOS_MEDIA_PLUGIN_CLASSES,
  IOS_VIDEO_PLAYER_WIDGET_NAME,
  MEDIA_IOS_METADATA,
  getMediaIOSPackageRoot,
  getMediaIOSPlatformDir,
} from '../src/index.js';

describe('@ns-experiment/widget-media-ios companion package', () => {
  it('ships AVPlayer + UIScrollView Swift plugins and CocoaPods podspec under platforms/ios/', () => {
    const pkgRoot = getMediaIOSPackageRoot();
    const pkgJson = JSON.parse(readFileSync(path.join(pkgRoot, 'package.json'), 'utf8')) as Record<
      string,
      unknown
    >;
    expect(pkgJson['name']).toBe('@ns-experiment/widget-media-ios');
    expect(pkgJson['ns']).toBeUndefined();

    const platDir = getMediaIOSPlatformDir();
    const swiftPath = path.join(platDir, 'src', 'NsMediaIOS.swift');
    const podspecPath = path.join(platDir, MEDIA_IOS_METADATA.podspecName);

    expect(existsSync(swiftPath)).toBe(true);
    expect(existsSync(podspecPath)).toBe(true);

    const swift = readFileSync(swiftPath, 'utf8');
    for (const cls of IOS_MEDIA_PLUGIN_CLASSES) {
      expect(swift).toContain(`public final class ${cls}`);
    }
    expect(swift).toContain(`"${IOS_VIDEO_PLAYER_WIDGET_NAME}"`);
    expect(swift).toContain(`"${IOS_IMAGE_VIEWER_WIDGET_NAME}"`);
    expect(swift).toContain('AVPlayer');
    expect(swift).toContain('AVPlayerLayer');
    expect(swift).toContain('UIScrollView');
    expect(swift).toContain('maximumZoomScale');
  });
});
