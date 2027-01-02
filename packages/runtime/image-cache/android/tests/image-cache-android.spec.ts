import { existsSync, readFileSync } from 'node:fs';
import path from 'node:path';
import { afterEach, describe, expect, it } from 'vitest';
import {
  IMAGE_CACHE_ANDROID_METADATA,
  createAndroidImageCacheBackend,
  getImageCacheAndroidPlatformDir,
} from '../src/index.js';

const g = globalThis as Record<string, unknown>;

class MockAndroidCallback {
  public constructor(public readonly impl: { onResult(payload: string): void }) {}
}

afterEach(() => {
  delete g['org'];
});

describe('@ns-experiment/image-cache-android', () => {
  it('ships Glide Kotlin loader, NsImageCacheWidgetPlugin, and ServiceLoader SPIs without custom NDK C++ cache', () => {
    const platDir = getImageCacheAndroidPlatformDir();
    const gradlePath = path.join(platDir, 'include.gradle');
    expect(existsSync(gradlePath)).toBe(true);
    expect(readFileSync(gradlePath, 'utf8')).toContain('com.github.bumptech.glide:glide');

    const javaBase = path.join(platDir, 'src/main/java/org/nativescript/experiment/imagecache');
    expect(existsSync(path.join(javaBase, 'NsGlideImageLoader.kt'))).toBe(true);
    expect(existsSync(path.join(javaBase, 'NsImageCacheWidgetPlugin.kt'))).toBe(true);
    expect(existsSync(path.join(platDir, 'src/main/cpp'))).toBe(false);

    const loaderSpi = readFileSync(
      path.join(platDir, 'src/main/resources/META-INF/services/org.nativescript.experiment.NsImageLoader'),
      'utf8',
    ).trim();
    expect(loaderSpi).toBe(IMAGE_CACHE_ANDROID_METADATA.imageLoaderClass);

    const widgetSpi = readFileSync(
      path.join(platDir, 'src/main/resources/META-INF/services/org.nativescript.experiment.NsWidgetPlugin'),
      'utf8',
    ).trim();
    expect(widgetSpi).toBe(IMAGE_CACHE_ANDROID_METADATA.widgetPluginClass);
    expect(IMAGE_CACHE_ANDROID_METADATA.engine).toBe('glide');
  });

  it('creates an Android PlatformImageCacheBackend bridging Glide NsImageCacheBridge', async () => {
    const backend = createAndroidImageCacheBackend();
    expect(backend.engine).toBe('glide');
    expect(backend.isAvailable()).toBe(false);

    const configs: string[] = [];
    g['org'] = {
      nativescript: {
        experiment: {
          imagecache: {
            NsImageCacheCallback: MockAndroidCallback,
            NsImageCacheBridge: {
              configure: (json: string) => configs.push(json),
              prefetch: () => undefined,
              hasItem: (url: string, cb: MockAndroidCallback) =>
                cb.impl.onResult(JSON.stringify({ exists: url.endsWith('.png') })),
              getItem: (url: string, cb: MockAndroidCallback) =>
                cb.impl.onResult(JSON.stringify({ path: `/cache/${encodeURIComponent(url)}` })),
              deleteItem: (_url: string, cb: MockAndroidCallback) =>
                cb.impl.onResult(JSON.stringify({ ok: true })),
              clearMemory: () => undefined,
              clear: (cb: MockAndroidCallback) => cb.impl.onResult(JSON.stringify({ ok: true })),
              getStats: (cb: MockAndroidCallback) =>
                cb.impl.onResult(
                  JSON.stringify({
                    engine: 'glide',
                    diskBytes: 16384,
                    diskFiles: 4,
                    memoryHits: 9,
                    diskHits: 2,
                    networkLoads: 4,
                    failedLoads: 0,
                    prefetchCount: 1,
                  }),
                ),
            },
          },
        },
      },
    };

    expect(backend.isAvailable()).toBe(true);
    backend.configure({ transition: 'fade', fadeDurationMs: 200 });
    expect(configs).toEqual([JSON.stringify({ transition: 'fade', fadeDurationMs: 200 })]);
    expect(backend.prefetch(['https://cdn.example/a.png'])).toBe(1);
    expect(await backend.hasItem('https://cdn.example/a.png')).toBe(true);
    expect(await backend.getItem('https://cdn.example/a.png')).toContain('/cache/');
    const stats = await backend.getStats();
    expect(stats.engine).toBe('glide');
    expect(stats.diskBytes).toBe(16384);
    await backend.deleteItem('https://cdn.example/a.png');
    backend.clearMemory();
    await backend.clear();
  });
});
