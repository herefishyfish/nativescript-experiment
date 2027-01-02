import { existsSync, readFileSync } from 'node:fs';
import path from 'node:path';
import { afterEach, describe, expect, it } from 'vitest';
import {
  IMAGE_CACHE_ANDROID_METADATA,
  createAndroidImageCacheBackend,
  getImageCacheAndroidCppDir,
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
  it('ships Glide Kotlin plugin, ServiceLoader SPIs, and zero-JNI C++17 NDK cache core', () => {
    const platDir = getImageCacheAndroidPlatformDir();
    expect(existsSync(path.join(platDir, 'include.gradle'))).toBe(true);

    const javaBase = path.join(platDir, 'src/main/java/org/nativescript/experiment/imagecache');
    expect(existsSync(path.join(javaBase, 'NsGlideImageLoader.kt'))).toBe(true);
    expect(existsSync(path.join(javaBase, 'NsImageCacheWidgetPlugin.kt'))).toBe(true);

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

    const cppDir = getImageCacheAndroidCppDir();
    for (const rel of [
      'ns_image_cache_ndk.h',
      'ns_image_cache_ndk.cpp',
      'CMakeLists.txt',
      'tests/ns_image_cache_ndk_test.cpp',
    ]) {
      expect(existsSync(path.join(cppDir, rel)), `Missing ${rel}`).toBe(true);
    }

    const header = readFileSync(path.join(cppDir, 'ns_image_cache_ndk.h'), 'utf8');
    expect(header).not.toContain('<jni.h>');
    expect(header).toContain('fnv1a64');
    expect(header).toContain('validateImageHeader');
    expect(header).toContain('MemoryLruCache');
    expect(header).toContain('DiskLruCache');
  });

  it('creates an Android PlatformImageCacheBackend bridging NsImageCacheBridge', async () => {
    const backend = createAndroidImageCacheBackend('ndk');
    expect(backend.isAvailable()).toBe(false);

    g['org'] = {
      nativescript: {
        experiment: {
          imagecache: {
            NsImageCacheCallback: MockAndroidCallback,
            NsImageCacheBridge: {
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
                    engine: 'ndk',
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
    expect(backend.prefetch(['https://cdn.example/a.png'])).toBe(1);
    expect(await backend.hasItem('https://cdn.example/a.png')).toBe(true);
    expect(await backend.getItem('https://cdn.example/a.png')).toContain('/cache/');
    const stats = await backend.getStats();
    expect(stats.engine).toBe('ndk');
    expect(stats.diskBytes).toBe(16384);
    await backend.deleteItem('https://cdn.example/a.png');
    backend.clearMemory();
    await backend.clear();
  });
});
