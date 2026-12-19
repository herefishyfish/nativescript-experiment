import { afterEach, describe, expect, it } from 'vitest';
import {
  IMAGE_CACHE_IT_WIDGET,
  ImageCacheIt,
  buildCachedImageProps,
  formatCacheBytes,
  parseCachedImageEvent,
} from '../src/index.js';

const g = globalThis as Record<string, unknown>;

class MockCallback {
  constructor(public readonly impl: { onResult(payload: string): void }) {}
}

function installMockAndroidBridge(overrides: Record<string, unknown> = {}) {
  const calls: Array<{ method: string; args: unknown[] }> = [];
  const bridge = {
    configure(json: string) {
      calls.push({ method: 'configure', args: [json] });
    },
    prefetch(urlsJson: string, w: number, h: number) {
      calls.push({ method: 'prefetch', args: [urlsJson, w, h] });
    },
    hasItem(url: string, cb: MockCallback) {
      calls.push({ method: 'hasItem', args: [url] });
      cb.impl.onResult(JSON.stringify({ exists: url.includes('cached') }));
    },
    getItem(url: string, cb: MockCallback) {
      calls.push({ method: 'getItem', args: [url] });
      cb.impl.onResult(JSON.stringify({ path: `/data/cache/${encodeURIComponent(url)}` }));
    },
    deleteItem(url: string, cb: MockCallback) {
      calls.push({ method: 'deleteItem', args: [url] });
      cb.impl.onResult(JSON.stringify({ ok: true }));
    },
    clearMemory() {
      calls.push({ method: 'clearMemory', args: [] });
    },
    clear(cb: MockCallback) {
      calls.push({ method: 'clear', args: [] });
      cb.impl.onResult(JSON.stringify({ ok: true }));
    },
    getStats(cb: MockCallback) {
      calls.push({ method: 'getStats', args: [] });
      cb.impl.onResult(
        JSON.stringify({
          engine: 'glide',
          diskBytes: 4_194_304,
          diskFiles: 42,
          memoryHits: 120,
          diskHits: 38,
          networkLoads: 14,
          failedLoads: 1,
          prefetchCount: 25,
        }),
      );
    },
    ...overrides,
  };

  g['org'] = {
    nativescript: {
      experiment: {
        NsHttpHelper: {
          getActiveImageLoaderName: () => 'glide',
        },
        imagecache: {
          NsImageCacheBridge: bridge,
          NsImageCacheCallback: MockCallback,
        },
      },
    },
  };

  return { calls, bridge };
}

afterEach(() => {
  delete g['org'];
});

describe('@ns-experiment/image-cache', () => {
  it('gracefully reports unavailable and safe fallbacks outside Android', async () => {
    expect(ImageCacheIt.isAvailable()).toBe(false);
    expect(ImageCacheIt.getActiveEngine()).toBe('none');
    expect(ImageCacheIt.prefetch(['https://cdn.bsky.app/a.jpg'])).toBe(0);
    expect(await ImageCacheIt.hasItem('https://cdn.bsky.app/a.jpg')).toBe(false);
    expect(await ImageCacheIt.getItem('https://cdn.bsky.app/a.jpg')).toBeNull();
    await expect(ImageCacheIt.deleteItem('https://cdn.bsky.app/a.jpg')).resolves.toBeUndefined();
    await expect(ImageCacheIt.clear()).resolves.toBeUndefined();
    const stats = await ImageCacheIt.getStats();
    expect(stats.engine).toBe('none');
    expect(stats.diskBytes).toBe(0);
  });

  it('deduplicates and filters URLs in prefetch and forwards dimensions', () => {
    const { calls } = installMockAndroidBridge();
    expect(ImageCacheIt.isAvailable()).toBe(true);
    expect(ImageCacheIt.getActiveEngine()).toBe('glide');

    const count = ImageCacheIt.prefetch(
      [
        'https://cdn.bsky.app/a.jpg',
        '  https://cdn.bsky.app/a.jpg  ',
        'res://ic_home',
        '',
        'http://cdn.bsky.app/b.png',
      ],
      { width: 42.4, height: 42.6 },
    );

    expect(count).toBe(2);
    expect(calls).toHaveLength(1);
    expect(calls[0]).toEqual({
      method: 'prefetch',
      args: [JSON.stringify(['https://cdn.bsky.app/a.jpg', 'http://cdn.bsky.app/b.png']), 42, 43],
    });
  });

  it('dispatches hasItem, getItem, deleteItem, clear, clearMemory, configure, and getStats without leaking callbacks', async () => {
    const { calls } = installMockAndroidBridge();

    ImageCacheIt.configure({ transition: 'fade', fadeDurationMs: 120 });
    ImageCacheIt.enableAutoMM();
    ImageCacheIt.clearMemory();

    expect(await ImageCacheIt.hasItem('https://cdn.bsky.app/cached.jpg')).toBe(true);
    expect(await ImageCacheIt.hasItem('https://cdn.bsky.app/miss.jpg')).toBe(false);
    expect(await ImageCacheIt.getItem('https://cdn.bsky.app/cached.jpg')).toContain('/data/cache/');
    await ImageCacheIt.deleteItem('https://cdn.bsky.app/cached.jpg');
    const stats = await ImageCacheIt.getStats();
    expect(stats).toEqual({
      engine: 'glide',
      diskBytes: 4_194_304,
      diskFiles: 42,
      memoryHits: 120,
      diskHits: 38,
      networkLoads: 14,
      failedLoads: 1,
      prefetchCount: 25,
    });
    await ImageCacheIt.clear();

    expect(ImageCacheIt._getPendingCallbackCount()).toBe(0);
    expect(calls.map((c) => c.method)).toEqual([
      'configure',
      'clearMemory',
      'hasItem',
      'hasItem',
      'getItem',
      'deleteItem',
      'getStats',
      'clear',
    ]);
  });

  it('builds ns/ImageCacheIt wire props and parses load events', () => {
    expect(IMAGE_CACHE_IT_WIDGET).toBe('ns/ImageCacheIt');
    const props = buildCachedImageProps({
      src: 'https://cdn.bsky.app/photo.jpg',
      placeHolder: '#1E293B',
      errorHolder: 'res://ic_photo',
      stretch: 'aspectFill',
      transition: 'fade',
      decodeWidth: 320.4,
      decodeHeight: 200.6,
      borderRadius: 12,
    });
    expect(props).toEqual({
      src: 'https://cdn.bsky.app/photo.jpg',
      placeHolder: '#1E293B',
      errorHolder: 'res://ic_photo',
      stretch: 'aspectFill',
      transition: 'fade',
      decodeWidth: 320,
      decodeHeight: 201,
      borderRadius: 12,
    });

    expect(parseCachedImageEvent('{"src":"https://a/b.jpg","source":"disk"}')).toEqual({
      src: 'https://a/b.jpg',
      source: 'disk',
    });
    expect(parseCachedImageEvent('{"src":"https://a/b.jpg","error":"404"}')).toEqual({
      src: 'https://a/b.jpg',
      error: '404',
    });
  });

  it('formats byte sizes cleanly', () => {
    expect(formatCacheBytes(0)).toBe('0 B');
    expect(formatCacheBytes(512)).toBe('512 B');
    expect(formatCacheBytes(1536)).toBe('1.5 KB');
    expect(formatCacheBytes(5 * 1024 * 1024)).toBe('5.0 MB');
  });
});
