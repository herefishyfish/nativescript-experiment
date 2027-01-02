import path from 'node:path';
import { fileURLToPath } from 'node:url';

export interface ImageCacheAndroidMetadata {
  readonly packageName: '@ns-experiment/image-cache-android';
  readonly platform: 'android';
  readonly widgetName: 'ns/ImageCacheIt';
  readonly imageLoaderClass: 'org.nativescript.experiment.imagecache.NsGlideImageLoader';
  readonly widgetPluginClass: 'org.nativescript.experiment.imagecache.NsImageCacheWidgetPlugin';
  readonly ndkLibrary: 'ns_image_cache_ndk';
  readonly maxImageDimension: 8192;
  readonly maxImagePixels: 64000000;
}

export const IMAGE_CACHE_ANDROID_METADATA: ImageCacheAndroidMetadata = Object.freeze({
  packageName: '@ns-experiment/image-cache-android',
  platform: 'android',
  widgetName: 'ns/ImageCacheIt',
  imageLoaderClass: 'org.nativescript.experiment.imagecache.NsGlideImageLoader',
  widgetPluginClass: 'org.nativescript.experiment.imagecache.NsImageCacheWidgetPlugin',
  ndkLibrary: 'ns_image_cache_ndk',
  maxImageDimension: 8192,
  maxImagePixels: 64000000,
});

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const PACKAGE_ROOT = path.resolve(__dirname, '..');

export function getImageCacheAndroidPackageRoot(): string {
  return PACKAGE_ROOT;
}

export function getImageCacheAndroidPlatformDir(): string {
  return path.join(PACKAGE_ROOT, 'platforms', 'android');
}

export function getImageCacheAndroidCppDir(): string {
  return path.join(PACKAGE_ROOT, 'platforms', 'android', 'src', 'main', 'cpp');
}

export interface AndroidImageCacheStats {
  readonly engine: 'glide' | 'ndk';
  readonly diskBytes: number;
  readonly diskFiles: number;
  readonly memoryHits: number;
  readonly diskHits: number;
  readonly networkLoads: number;
  readonly failedLoads: number;
  readonly prefetchCount: number;
}

export interface AndroidNativeImageCacheBridge {
  configure?(configJson: string): void;
  prefetch?(urlsJson: string, widthDp: number, heightDp: number): void;
  hasItem?(url: string, callback: unknown): void;
  getItem?(url: string, callback: unknown): void;
  deleteItem?(url: string, callback: unknown): void;
  clearMemory?(): void;
  clear?(callback: unknown): void;
  getStats?(callback: unknown): void;
}

export interface AndroidImageCacheCallbackCtor {
  new (impl: { onResult(payload: string): void }): unknown;
}

function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === 'object' && value !== null;
}

function resolveAndroidBridge(): {
  bridge: AndroidNativeImageCacheBridge;
  CallbackCtor: AndroidImageCacheCallbackCtor;
} | null {
  const root: unknown = globalThis;
  if (!isRecord(root)) return null;
  const org = root['org'];
  if (!isRecord(org)) return null;
  const nativescript = org['nativescript'];
  if (!isRecord(nativescript)) return null;
  const experiment = nativescript['experiment'];
  if (!isRecord(experiment)) return null;
  const imagecache = experiment['imagecache'];
  if (!isRecord(imagecache)) return null;
  const bridge = imagecache['NsImageCacheBridge'];
  const cbCtor = imagecache['NsImageCacheCallback'];
  if (!isRecord(bridge) || typeof cbCtor !== 'function') return null;
  return {
    bridge: bridge as AndroidNativeImageCacheBridge,
    CallbackCtor: cbCtor as AndroidImageCacheCallbackCtor,
  };
}

/**
 * Creates a `PlatformImageCacheBackend`-compatible Android backend delegating
 * to `NsImageCacheBridge` (Glide + NDK C++17 validator/cache core).
 */
export function createAndroidImageCacheBackend(engine: 'glide' | 'ndk' = 'glide') {
  const pending = new Set<unknown>();

  const invokeAsync = <T>(
    fn: (bridge: AndroidNativeImageCacheBridge, cb: unknown) => void,
    parse: (payload: string) => T,
    fallback: T,
  ): Promise<T> => {
    const native = resolveAndroidBridge();
    if (!native) return Promise.resolve(fallback);
    return new Promise<T>((resolve) => {
      let settled = false;
      const cb = new native.CallbackCtor({
        onResult(payload: string) {
          if (settled) return;
          settled = true;
          pending.delete(cb);
          try {
            resolve(parse(payload));
          } catch {
            resolve(fallback);
          }
        },
      });
      pending.add(cb);
      try {
        fn(native.bridge, cb);
      } catch {
        if (!settled) {
          settled = true;
          pending.delete(cb);
          resolve(fallback);
        }
      }
    });
  };

  return {
    platform: 'android' as const,
    engine,
    isAvailable(): boolean {
      return resolveAndroidBridge() !== null;
    },
    configure(config: { readonly transition?: 'none' | 'fade'; readonly fadeDurationMs?: number }): void {
      resolveAndroidBridge()?.bridge.configure?.(JSON.stringify(config));
    },
    enableAutoMM(): void {
      // Handled by Android ComponentCallbacks2 + NDK memory LRU budget.
    },
    prefetch(
      urls: readonly string[],
      options?: { readonly width?: number; readonly height?: number },
    ): number {
      const native = resolveAndroidBridge();
      if (!native || urls.length === 0) return 0;
      const w = typeof options?.width === 'number' && options.width > 0 ? Math.round(options.width) : 0;
      const h = typeof options?.height === 'number' && options.height > 0 ? Math.round(options.height) : 0;
      native.bridge.prefetch?.(JSON.stringify(urls), w, h);
      return urls.length;
    },
    hasItem(src: string): Promise<boolean> {
      return invokeAsync(
        (bridge, cb) => bridge.hasItem?.(src, cb),
        (payload) => Boolean((JSON.parse(payload) as { exists?: boolean }).exists),
        false,
      );
    },
    getItem(src: string): Promise<string | null> {
      return invokeAsync(
        (bridge, cb) => bridge.getItem?.(src, cb),
        (payload) => {
          const parsed = JSON.parse(payload) as { path?: string | null };
          return typeof parsed.path === 'string' && parsed.path.length > 0 ? parsed.path : null;
        },
        null,
      );
    },
    deleteItem(src: string): Promise<void> {
      return invokeAsync<void>(
        (bridge, cb) => bridge.deleteItem?.(src, cb),
        () => undefined,
        undefined,
      );
    },
    clearMemory(): void {
      resolveAndroidBridge()?.bridge.clearMemory?.();
    },
    clear(): Promise<void> {
      return invokeAsync<void>(
        (bridge, cb) => bridge.clear?.(cb),
        () => undefined,
        undefined,
      );
    },
    getStats(): Promise<AndroidImageCacheStats> {
      const empty: AndroidImageCacheStats = {
        engine,
        diskBytes: 0,
        diskFiles: 0,
        memoryHits: 0,
        diskHits: 0,
        networkLoads: 0,
        failedLoads: 0,
        prefetchCount: 0,
      };
      return invokeAsync(
        (bridge, cb) => bridge.getStats?.(cb),
        (payload) => {
          const p = JSON.parse(payload) as Partial<AndroidImageCacheStats>;
          return {
            engine: p.engine === 'ndk' ? 'ndk' : 'glide',
            diskBytes: Number(p.diskBytes ?? 0),
            diskFiles: Number(p.diskFiles ?? 0),
            memoryHits: Number(p.memoryHits ?? 0),
            diskHits: Number(p.diskHits ?? 0),
            networkLoads: Number(p.networkLoads ?? 0),
            failedLoads: Number(p.failedLoads ?? 0),
            prefetchCount: Number(p.prefetchCount ?? 0),
          };
        },
        empty,
      );
    },
  };
}
