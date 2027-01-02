import { existsSync, readFileSync } from 'node:fs';
import path from 'node:path';
import { describe, expect, it } from 'vitest';
import {
  ANDROID_IMAGE_VIEWER_WIDGET_NAME,
  ANDROID_MEDIA_PLUGIN_CLASSES,
  ANDROID_VIDEO_PLAYER_WIDGET_NAME,
  MEDIA_ANDROID_METADATA,
  getMediaAndroidPackageRoot,
  getMediaAndroidPlatformDir,
} from '../src/index.js';

describe('@ns-experiment/widget-media-android companion package', () => {
  it('ships Media3 ExoPlayer + ViewPager2 Kotlin plugins, include.gradle, and ServiceLoader SPI', () => {
    const pkgRoot = getMediaAndroidPackageRoot();
    const pkgJson = JSON.parse(readFileSync(path.join(pkgRoot, 'package.json'), 'utf8')) as Record<
      string,
      unknown
    >;
    expect(pkgJson['name']).toBe('@ns-experiment/widget-media-android');
    expect(pkgJson['ns']).toBeUndefined();

    const platDir = getMediaAndroidPlatformDir();
    const gradlePath = path.join(platDir, 'include.gradle');
    expect(existsSync(gradlePath)).toBe(true);
    const gradle = readFileSync(gradlePath, 'utf8');
    expect(gradle).toContain('media3-exoplayer');
    expect(gradle).toContain('media3-exoplayer-hls');
    expect(gradle).toContain('viewpager2');

    const javaBase = path.join(platDir, 'src/main/java/org/nativescript/experiment/media');
    for (const file of [
      'NsImageViewerPlugin.kt',
      'NsVideoPlayerPlugin.kt',
      'NsZoomableImageView.kt',
    ]) {
      expect(existsSync(path.join(javaBase, file)), `Missing ${file}`).toBe(true);
    }

    const imgKt = readFileSync(path.join(javaBase, 'NsImageViewerPlugin.kt'), 'utf8');
    const vidKt = readFileSync(path.join(javaBase, 'NsVideoPlayerPlugin.kt'), 'utf8');
    expect(imgKt).toContain(`"${ANDROID_IMAGE_VIEWER_WIDGET_NAME}"`);
    expect(vidKt).toContain(`"${ANDROID_VIDEO_PLAYER_WIDGET_NAME}"`);

    const spi = readFileSync(
      path.join(
        platDir,
        'src/main/resources/META-INF/services/org.nativescript.experiment.NsWidgetPlugin',
      ),
      'utf8',
    )
      .trim()
      .split(/\r?\n/)
      .map((line) => line.trim());
    expect(spi).toEqual([...ANDROID_MEDIA_PLUGIN_CLASSES]);
    expect(MEDIA_ANDROID_METADATA.platform).toBe('android');
  });
});
