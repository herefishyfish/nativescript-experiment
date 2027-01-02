import path from 'node:path';
import { fileURLToPath } from 'node:url';

export interface ImageCacheIOSMetadata {
  readonly packageName: '@ns-experiment/image-cache-ios';
  readonly platform: 'ios';
  readonly nativeClass: 'NsImageCacheIOS';
  readonly podspecName: 'NsImageCacheIOS.podspec';
  readonly widgetName: 'ns/ImageCacheIt';
}

export const IMAGE_CACHE_IOS_METADATA: ImageCacheIOSMetadata = Object.freeze({
  packageName: '@ns-experiment/image-cache-ios',
  platform: 'ios',
  nativeClass: 'NsImageCacheIOS',
  podspecName: 'NsImageCacheIOS.podspec',
  widgetName: 'ns/ImageCacheIt',
});

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const PACKAGE_ROOT = path.resolve(__dirname, '..');

export function getImageCacheIOSPackageRoot(): string {
  return PACKAGE_ROOT;
}

export function getImageCacheIOSPlatformDir(): string {
  return path.join(PACKAGE_ROOT, 'platforms', 'ios');
}

export interface IOSImageCacheNativeInstance {
  prefetch?(urlString: string): void;
  hasItem?(urlString: string): boolean;
  getItem?(urlString: string): string | null;
  deleteItem?(urlString: string): void;
  clearMemory?(): void;
  clearAll?(): void;
}

interface IOSImageCacheClassGlobal {
  readonly shared?: IOSImageCacheNativeInstance;
}

function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === 'object' && value !== null;
}

function resolveIOSCache(): IOSImageCacheNativeInstance | null {
  const root: unknown = globalThis;
  if (!isRecord(root)) return null;
  const cls = root['NsImageCacheIOS'];
  if (!isRecord(cls)) return null;
  const shared = (cls as IOSImageCacheClassGlobal).shared;
  return isRecord(shared) ? (shared as IOSImageCacheNativeInstance) : null;
}

export interface IOSImageCacheStats {
  readonly engine: 'ios';
  readonly diskBytes: number;
  readonly diskFiles: number;
  readonly memoryHits: number;
  readonly diskHits: number;
  readonly networkLoads: number;
  readonly failedLoads: number;
  readonly prefetchCount: number;
}

/**
 * Creates a `PlatformImageCacheBackend`-compatible iOS backend wrapping
 * `NsImageCacheIOS.shared` (`NSCache` + `URLCache`).
 */
export function createIOSImageCacheBackend() {
  let prefetchCount = 0;

  return {
    platform: 'ios' as const,
    engine: 'ios' as const,
    isAvailable(): boolean {
      return resolveIOSCache() !== null;
    },
    configure(_config: { readonly transition?: 'none' | 'fade'; readonly fadeDurationMs?: number }): void {
      // iOS image transitions are handled natively via UIView.transition.
    },
    enableAutoMM(): void {
      // NsImageCacheIOS observes UIApplication.didReceiveMemoryWarningNotification automatically.
    },
    prefetch(urls: readonly string[]): number {
      const native = resolveIOSCache();
      if (!native || typeof native.prefetch !== 'function') return 0;
      let count = 0;
      for (const u of urls) {
        native.prefetch(u);
        count += 1;
      }
      prefetchCount += count;
      return count;
    },
    async hasItem(src: string): Promise<boolean> {
      const native = resolveIOSCache();
      if (!native || typeof native.hasItem !== 'function') return false;
      return Boolean(native.hasItem(src));
    },
    async getItem(src: string): Promise<string | null> {
      const native = resolveIOSCache();
      if (!native || typeof native.getItem !== 'function') return null;
      const res = native.getItem(src);
      return typeof res === 'string' && res.length > 0 ? res : null;
    },
    async deleteItem(src: string): Promise<void> {
      resolveIOSCache()?.deleteItem?.(src);
    },
    clearMemory(): void {
      resolveIOSCache()?.clearMemory?.();
    },
    async clear(): Promise<void> {
      prefetchCount = 0;
      resolveIOSCache()?.clearAll?.();
    },
    async getStats(): Promise<IOSImageCacheStats> {
      return {
        engine: 'ios',
        diskBytes: 0,
        diskFiles: 0,
        memoryHits: 0,
        diskHits: 0,
        networkLoads: 0,
        failedLoads: 0,
        prefetchCount,
      };
    },
  };
}
