import { existsSync, readFileSync } from 'node:fs';
import path from 'node:path';
import { afterEach, describe, expect, it } from 'vitest';
import {
  IMAGE_CACHE_IOS_METADATA,
  createIOSImageCacheBackend,
  getImageCacheIOSPlatformDir,
} from '../src/index.js';

const g = globalThis as Record<string, unknown>;

afterEach(() => {
  delete g['NsImageCacheIOS'];
});

describe('@ns-experiment/image-cache-ios', () => {
  it('ships NsImageCacheIOS.swift and NsImageCacheIOS.podspec', () => {
    const platDir = getImageCacheIOSPlatformDir();
    const podspecPath = path.join(platDir, IMAGE_CACHE_IOS_METADATA.podspecName);
    const swiftPath = path.join(platDir, 'src', 'NsImageCacheIOS.swift');
    expect(existsSync(podspecPath)).toBe(true);
    expect(existsSync(swiftPath)).toBe(true);

    const swift = readFileSync(swiftPath, 'utf8');
    expect(swift).toContain('public final class NsImageCacheIOS');
    expect(swift).toContain('NSCache<NSString, UIImage>');
    expect(swift).toContain('URLCache');
  });

  it('creates an iOS PlatformImageCacheBackend bridging NsImageCacheIOS.shared', async () => {
    const backend = createIOSImageCacheBackend();
    expect(backend.isAvailable()).toBe(false);

    const prefetched: string[] = [];
    let clearedMem = 0;
    let clearedAll = 0;

    g['NsImageCacheIOS'] = {
      shared: {
        prefetch: (url: string) => prefetched.push(url),
        hasItem: (url: string) => url.includes('hit'),
        getItem: (url: string) => (url.includes('hit') ? `/var/mobile/Caches/${url}` : null),
        deleteItem: () => undefined,
        clearMemory: () => {
          clearedMem += 1;
        },
        clearAll: () => {
          clearedAll += 1;
        },
      },
    };

    expect(backend.isAvailable()).toBe(true);
    expect(backend.prefetch(['https://cdn.example/hit.jpg', 'https://cdn.example/two.jpg'])).toBe(2);
    expect(prefetched).toHaveLength(2);
    expect(await backend.hasItem('https://cdn.example/hit.jpg')).toBe(true);
    expect(await backend.getItem('https://cdn.example/hit.jpg')).toContain('/var/mobile/Caches/');
    expect((await backend.getStats()).prefetchCount).toBe(2);

    backend.clearMemory();
    await backend.clear();
    expect(clearedMem).toBe(1);
    expect(clearedAll).toBe(1);
  });
});
