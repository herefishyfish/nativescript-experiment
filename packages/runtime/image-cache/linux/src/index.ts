import path from 'node:path';
import { fileURLToPath } from 'node:url';

export const GTK4_IMAGE_CACHE_WIDGET_NAME = 'ns/ImageCache' as const;
export const GTK4_IMAGE_CACHE_NATIVE_CLASS = 'GtkPicture' as const;
export const GTK4_IMAGE_CACHE_PLUGIN_SYMBOL = 'NsGtk4ImageCachePlugin' as const;

export interface ImageCacheLinuxMetadata {
  readonly packageName: '@ns-experiment/image-cache-linux';
  readonly platform: 'linux';
  readonly widgetName: typeof GTK4_IMAGE_CACHE_WIDGET_NAME;
  readonly nativeClass: typeof GTK4_IMAGE_CACHE_NATIVE_CLASS;
  readonly pluginSymbol: typeof GTK4_IMAGE_CACHE_PLUGIN_SYMBOL;
}

export const IMAGE_CACHE_LINUX_METADATA: ImageCacheLinuxMetadata = Object.freeze({
  packageName: '@ns-experiment/image-cache-linux',
  platform: 'linux',
  widgetName: GTK4_IMAGE_CACHE_WIDGET_NAME,
  nativeClass: GTK4_IMAGE_CACHE_NATIVE_CLASS,
  pluginSymbol: GTK4_IMAGE_CACHE_PLUGIN_SYMBOL,
});

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const PACKAGE_ROOT = path.resolve(__dirname, '..');

export function getImageCacheLinuxPackageRoot(): string {
  return PACKAGE_ROOT;
}

export function getImageCacheLinuxPlatformDir(): string {
  return path.join(PACKAGE_ROOT, 'platforms', 'linux');
}

export interface LinuxNativeImageCacheBridge {
  prefetch?(url: string): void;
  hasItem?(url: string): boolean;
  getItem?(url: string): string | null;
  deleteItem?(url: string): void;
  clearMemory?(): void;
  clearAll?(): void;
  getStatsJson?(): string;
}

export interface LinuxImageCacheStats {
  readonly engine: 'linux';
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

function resolveLinuxBridge(): LinuxNativeImageCacheBridge | null {
  const root: unknown = globalThis;
  if (!isRecord(root)) return null;
  const bridge = root['__nsLinuxImageCacheBridge'];
  return isRecord(bridge) ? (bridge as LinuxNativeImageCacheBridge) : null;
}

/**
 * Creates a `PlatformImageCacheBackend`-compatible Linux backend backed by
 * `NsGtk4ImageCachePlugin` (`dlopen("libcurl.so.4")` + `GdkPixbufLoader` bomb guard + `GdkTexture` LRU + XDG cache dir).
 */
export function createLinuxImageCacheBackend() {
  return {
    platform: 'linux' as const,
    engine: 'linux' as const,
    isAvailable(): boolean {
      return resolveLinuxBridge() !== null;
    },
    configure(_config: { readonly transition?: 'none' | 'fade'; readonly fadeDurationMs?: number }): void {
      // Applied per-widget via dynamic wire props.
    },
    enableAutoMM(): void {
      // Enforced by GtkImageCacheManager GdkTexture byte budget.
    },
    prefetch(urls: readonly string[]): number {
      const bridge = resolveLinuxBridge();
      if (!bridge || typeof bridge.prefetch !== 'function') return 0;
      let count = 0;
      for (const u of urls) {
        bridge.prefetch(u);
        count += 1;
      }
      return count;
    },
    async hasItem(src: string): Promise<boolean> {
      const bridge = resolveLinuxBridge();
      if (!bridge || typeof bridge.hasItem !== 'function') return false;
      return Boolean(bridge.hasItem(src));
    },
    async getItem(src: string): Promise<string | null> {
      const bridge = resolveLinuxBridge();
      if (!bridge || typeof bridge.getItem !== 'function') return null;
      const res = bridge.getItem(src);
      return typeof res === 'string' && res.length > 0 ? res : null;
    },
    async deleteItem(src: string): Promise<void> {
      resolveLinuxBridge()?.deleteItem?.(src);
    },
    clearMemory(): void {
      resolveLinuxBridge()?.clearMemory?.();
    },
    async clear(): Promise<void> {
      resolveLinuxBridge()?.clearAll?.();
    },
    async getStats(): Promise<LinuxImageCacheStats> {
      const empty: LinuxImageCacheStats = {
        engine: 'linux',
        diskBytes: 0,
        diskFiles: 0,
        memoryHits: 0,
        diskHits: 0,
        networkLoads: 0,
        failedLoads: 0,
        prefetchCount: 0,
      };
      const raw = resolveLinuxBridge()?.getStatsJson?.();
      if (typeof raw !== 'string' || !raw) return empty;
      try {
        const p = JSON.parse(raw) as Partial<LinuxImageCacheStats>;
        return {
          engine: 'linux',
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
