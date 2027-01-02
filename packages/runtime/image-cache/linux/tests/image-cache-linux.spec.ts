import { existsSync, readFileSync } from 'node:fs';
import path from 'node:path';
import { afterEach, describe, expect, it } from 'vitest';
import {
  GTK4_IMAGE_CACHE_NATIVE_CLASS,
  GTK4_IMAGE_CACHE_PLUGIN_SYMBOL,
  GTK4_IMAGE_CACHE_WIDGET_NAME,
  createLinuxImageCacheBackend,
  getImageCacheLinuxPlatformDir,
} from '../src/index.js';

const g = globalThis as Record<string, unknown>;

afterEach(() => {
  delete g['__nsLinuxImageCacheBridge'];
});

describe('@ns-experiment/image-cache-linux', () => {
  it('ships GTK4 + dlopen(libcurl.so.4) + GdkTexture LRU + XDG cache plugin with zero custom manifest', () => {
    const platDir = getImageCacheLinuxPlatformDir();
    const cppPath = path.join(platDir, 'src', 'NsGtk4ImageCachePlugin.cpp');
    const cmakePath = path.join(platDir, 'CMakeLists.txt');
    expect(existsSync(cppPath)).toBe(true);
    expect(existsSync(cmakePath)).toBe(true);

    const cpp = readFileSync(cppPath, 'utf8');
    expect(cpp).toContain('#include <gdk-pixbuf/gdk-pixbuf.h>');
    expect(cpp).toContain('#include <gtk/gtk.h>');
    expect(cpp).toContain('GdkPixbufLoader');
    expect(cpp).toContain('size-prepared');
    expect(cpp).not.toContain('isJpegSofMarker');
    expect(cpp).toContain('dlopen("libcurl.so.4"');
    expect(cpp).toContain('kOptRedirProtocolsStr');
    expect(cpp).toContain('"http,https"');
    expect(cpp).toContain('kOptRedirProtocols');
    expect(cpp).toContain('scanExistingDiskCache');
    expect(cpp).toContain('::opendir(');
    expect(cpp).toContain('::readdir(');
    expect(cpp).toContain('::stat(');
    expect(cpp).toContain('XDG_CACHE_HOME');
    expect(cpp).toContain('GdkTexture');
    expect(cpp).toContain('NsDesktopWidgetPlugin');
    expect(cpp).toContain(
      `NS_REGISTER_WIDGET_PLUGIN("${GTK4_IMAGE_CACHE_WIDGET_NAME}", ${GTK4_IMAGE_CACHE_PLUGIN_SYMBOL})`,
    );
    expect(GTK4_IMAGE_CACHE_NATIVE_CLASS).toBe('GtkPicture');
  });

  it('creates a Linux PlatformImageCacheBackend bridging __nsLinuxImageCacheBridge', async () => {
    const backend = createLinuxImageCacheBackend();
    expect(backend.isAvailable()).toBe(false);

    const prefetched: string[] = [];
    g['__nsLinuxImageCacheBridge'] = {
      prefetch: (u: string) => prefetched.push(u),
      hasItem: (u: string) => u.endsWith('.png'),
      getItem: (u: string) => `/home/user/.cache/ns-image-cache/${encodeURIComponent(u)}`,
      deleteItem: () => undefined,
      clearMemory: () => undefined,
      clearAll: () => undefined,
      getStatsJson: () =>
        JSON.stringify({
          engine: 'linux',
          diskBytes: 32768,
          diskFiles: 2,
          memoryHits: 7,
          diskHits: 3,
          networkLoads: 2,
          failedLoads: 0,
          prefetchCount: 1,
        }),
    };

    expect(backend.isAvailable()).toBe(true);
    expect(backend.prefetch(['https://cdn.example/pic.png'])).toBe(1);
    expect(prefetched).toEqual(['https://cdn.example/pic.png']);
    expect(await backend.hasItem('https://cdn.example/pic.png')).toBe(true);
    expect(await backend.getItem('https://cdn.example/pic.png')).toContain('ns-image-cache');
    const stats = await backend.getStats();
    expect(stats.engine).toBe('linux');
    expect(stats.diskBytes).toBe(32768);
    expect(stats.memoryHits).toBe(7);
    await backend.deleteItem('https://cdn.example/pic.png');
    backend.clearMemory();
    await backend.clear();
  });
});
