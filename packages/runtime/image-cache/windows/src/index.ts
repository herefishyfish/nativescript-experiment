import path from 'node:path';
import { fileURLToPath } from 'node:url';

export const WINUI_IMAGE_CACHE_WIDGET_NAME = 'ns/ImageCache' as const;
export const WINUI_IMAGE_CACHE_NATIVE_CLASS = 'Microsoft.UI.Xaml.Controls.Image' as const;
export const WINUI_IMAGE_CACHE_PLUGIN_SYMBOL = 'NsWinUIImageCachePlugin' as const;

export interface ImageCacheWindowsMetadata {
  readonly packageName: '@ns-experiment/image-cache-windows';
  readonly platform: 'windows';
  readonly widgetName: typeof WINUI_IMAGE_CACHE_WIDGET_NAME;
  readonly nativeClass: typeof WINUI_IMAGE_CACHE_NATIVE_CLASS;
  readonly pluginSymbol: typeof WINUI_IMAGE_CACHE_PLUGIN_SYMBOL;
}

export const IMAGE_CACHE_WINDOWS_METADATA: ImageCacheWindowsMetadata = Object.freeze({
  packageName: '@ns-experiment/image-cache-windows',
  platform: 'windows',
  widgetName: WINUI_IMAGE_CACHE_WIDGET_NAME,
  nativeClass: WINUI_IMAGE_CACHE_NATIVE_CLASS,
  pluginSymbol: WINUI_IMAGE_CACHE_PLUGIN_SYMBOL,
});

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const PACKAGE_ROOT = path.resolve(__dirname, '..');

export function getImageCacheWindowsPackageRoot(): string {
  return PACKAGE_ROOT;
}

export function getImageCacheWindowsPlatformDir(): string {
  return path.join(PACKAGE_ROOT, 'platforms', 'windows');
}

export interface WindowsNativeImageCacheBridge {
  prefetch?(url: string): void;
  hasItem?(url: string): boolean;
  getItem?(url: string): string | null;
  deleteItem?(url: string): void;
  clearMemory?(): void;
  clearAll?(): void;
  getStatsJson?(): string;
}

export interface WindowsImageCacheStats {
  readonly engine: 'windows';
  readonly diskBytes: number;
  readonly diskFiles: number;
  readonly memoryHits: number;
  readonly diskHits: number;
  readonly networkLoads: number;
  readonly failedLoads: number;
  readonly prefetchCount: number;
}

function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === 'object' && value !== null;
}

function resolveWindowsBridge(): WindowsNativeImageCacheBridge | null {
  const root: unknown = globalThis;
  if (!isRecord(root)) return null;
  const bridge = root['__nsWinImageCacheBridge'];
  return isRecord(bridge) ? (bridge as WindowsNativeImageCacheBridge) : null;
}

/**
 * Creates a `PlatformImageCacheBackend`-compatible Windows backend backed by
 * `NsWinUIImageCachePlugin` (WinHTTP + WIC bomb guard + decoded memory LRU + `%LOCALAPPDATA%` disk LRU).
 */
export function createWindowsImageCacheBackend() {
  return {
    platform: 'windows' as const,
    engine: 'windows' as const,
    isAvailable(): boolean {
      return resolveWindowsBridge() !== null;
    },
    configure(_config: { readonly transition?: 'none' | 'fade'; readonly fadeDurationMs?: number }): void {
      // Applied per-widget via dynamic wire props.
    },
    enableAutoMM(): void {
      // Enforced by WinImageCacheManager decoded byte budget.
    },
    prefetch(urls: readonly string[]): number {
      const bridge = resolveWindowsBridge();
      if (!bridge || typeof bridge.prefetch !== 'function') return 0;
      let count = 0;
      for (const u of urls) {
        bridge.prefetch(u);
        count += 1;
      }
      return count;
    },
    async hasItem(src: string): Promise<boolean> {
      const bridge = resolveWindowsBridge();
      if (!bridge || typeof bridge.hasItem !== 'function') return false;
      return Boolean(bridge.hasItem(src));
    },
    async getItem(src: string): Promise<string | null> {
      const bridge = resolveWindowsBridge();
      if (!bridge || typeof bridge.getItem !== 'function') return null;
      const res = bridge.getItem(src);
      return typeof res === 'string' && res.length > 0 ? res : null;
    },
    async deleteItem(src: string): Promise<void> {
      resolveWindowsBridge()?.deleteItem?.(src);
    },
    clearMemory(): void {
      resolveWindowsBridge()?.clearMemory?.();
    },
    async clear(): Promise<void> {
      resolveWindowsBridge()?.clearAll?.();
    },
    async getStats(): Promise<WindowsImageCacheStats> {
      const empty: WindowsImageCacheStats = {
        engine: 'windows',
        diskBytes: 0,
        diskFiles: 0,
        memoryHits: 0,
        diskHits: 0,
        networkLoads: 0,
        failedLoads: 0,
        prefetchCount: 0,
      };
      const raw = resolveWindowsBridge()?.getStatsJson?.();
      if (typeof raw !== 'string' || !raw) return empty;
      try {
        const p = JSON.parse(raw) as Partial<WindowsImageCacheStats>;
        return {
          engine: 'windows',
          diskBytes: Number(p.diskBytes ?? 0),
          diskFiles: Number(p.diskFiles ?? 0),
          memoryHits: Number(p.memoryHits ?? 0),
          diskHits: Number(p.diskHits ?? 0),
          networkLoads: Number(p.networkLoads ?? 0),
          failedLoads: Number(p.failedLoads ?? 0),
          prefetchCount: Number(p.prefetchCount ?? 0),
        };
      } catch {
        return empty;
      }
    },
  };
}
