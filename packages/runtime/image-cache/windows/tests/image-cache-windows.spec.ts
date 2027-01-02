import { existsSync, readFileSync } from 'node:fs';
import path from 'node:path';
import { afterEach, describe, expect, it } from 'vitest';
import {
  WINUI_IMAGE_CACHE_NATIVE_CLASS,
  WINUI_IMAGE_CACHE_PLUGIN_SYMBOL,
  WINUI_IMAGE_CACHE_WIDGET_NAME,
  createWindowsImageCacheBackend,
  getImageCacheWindowsPlatformDir,
} from '../src/index.js';

const g = globalThis as Record<string, unknown>;

afterEach(() => {
  delete g['__nsWinImageCacheBridge'];
});

describe('@ns-experiment/image-cache-windows', () => {
  it('ships WinUI 3 + WinHTTP + WIC + LOCALAPPDATA LRU plugin with zero custom manifest', () => {
    const platDir = getImageCacheWindowsPlatformDir();
    const cppPath = path.join(platDir, 'src', 'NsWinUIImageCachePlugin.cpp');
    const cmakePath = path.join(platDir, 'CMakeLists.txt');
    expect(existsSync(cppPath)).toBe(true);
    expect(existsSync(cmakePath)).toBe(true);

    const cpp = readFileSync(cppPath, 'utf8');
    expect(cpp).toContain('#include <winhttp.h>');
    expect(cpp).toContain('#include <wincodec.h>');
    expect(cpp).toContain('LOCALAPPDATA');
    expect(cpp).toContain('IWICImagingFactory');
    expect(cpp).toContain('NsDesktopWidgetPlugin');
    expect(cpp).toContain(
      `NS_REGISTER_WIDGET_PLUGIN("${WINUI_IMAGE_CACHE_WIDGET_NAME}", ${WINUI_IMAGE_CACHE_PLUGIN_SYMBOL})`,
    );
    expect(WINUI_IMAGE_CACHE_NATIVE_CLASS).toBe('Microsoft.UI.Xaml.Controls.Image');
  });

  it('creates a Windows PlatformImageCacheBackend bridging __nsWinImageCacheBridge', async () => {
    const backend = createWindowsImageCacheBackend();
    expect(backend.isAvailable()).toBe(false);

    const prefetched: string[] = [];
    g['__nsWinImageCacheBridge'] = {
      prefetch: (u: string) => prefetched.push(u),
      hasItem: (u: string) => u.endsWith('.webp'),
      getItem: (u: string) => `C:\\Users\\AppData\\Local\\NativeScript\\image-cache\\${encodeURIComponent(u)}`,
      deleteItem: () => undefined,
      clearMemory: () => undefined,
      clearAll: () => undefined,
      getStatsJson: () =>
        JSON.stringify({
          engine: 'windows',
          diskBytes: 65536,
          diskFiles: 3,
          memoryHits: 12,
          diskHits: 4,
          networkLoads: 3,
          failedLoads: 0,
          prefetchCount: 1,
        }),
    };

    expect(backend.isAvailable()).toBe(true);
    expect(backend.prefetch(['https://cdn.example/pic.webp'])).toBe(1);
    expect(prefetched).toEqual(['https://cdn.example/pic.webp']);
    expect(await backend.hasItem('https://cdn.example/pic.webp')).toBe(true);
    expect(await backend.getItem('https://cdn.example/pic.webp')).toContain('image-cache');
    const stats = await backend.getStats();
    expect(stats.engine).toBe('windows');
    expect(stats.diskBytes).toBe(65536);
    expect(stats.memoryHits).toBe(12);
    await backend.deleteItem('https://cdn.example/pic.webp');
    backend.clearMemory();
    await backend.clear();
  });
});
