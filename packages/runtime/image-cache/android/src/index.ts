export interface ImageCacheAndroidMetadata {
  readonly packageName: '@ns-experiment/image-cache-android';
  readonly platform: 'android';
  readonly engine: 'glide';
  readonly glideVersion: '4.16.0';
  readonly widgetName: 'ns/ImageCacheIt';
  readonly imageLoaderClass: 'org.nativescript.experiment.imagecache.NsGlideImageLoader';
  readonly widgetPluginClass: 'org.nativescript.experiment.imagecache.NsImageCacheWidgetPlugin';
  readonly bridgeClass: 'org.nativescript.experiment.imagecache.NsImageCacheBridge';
}

export const IMAGE_CACHE_ANDROID_METADATA: ImageCacheAndroidMetadata = Object.freeze({
  packageName: '@ns-experiment/image-cache-android',
  platform: 'android',
  engine: 'glide',
  glideVersion: '4.16.0',
  widgetName: 'ns/ImageCacheIt',
  imageLoaderClass: 'org.nativescript.experiment.imagecache.NsGlideImageLoader',
  widgetPluginClass: 'org.nativescript.experiment.imagecache.NsImageCacheWidgetPlugin',
  bridgeClass: 'org.nativescript.experiment.imagecache.NsImageCacheBridge',
});

function resolvePackageRoot(): string {
  try {
    if (typeof import.meta.url === 'string' && import.meta.url.startsWith('file://')) {
      let pathname = decodeURIComponent(import.meta.url.replace(/^file:\/\/(?:localhost)?/i, ''));
      const isWinDrive = /^\/[A-Za-z]:\//.test(pathname);
      if (isWinDrive) {
        pathname = pathname.slice(1);
      }
      const normalized = pathname.replace(/\\/g, '/').replace(/\/+$/, '');
      const srcIdx = normalized.lastIndexOf('/');
      const rootIdx = srcIdx > 0 ? normalized.lastIndexOf('/', srcIdx - 1) : -1;
      if (rootIdx > 0) {
        const root = normalized.slice(0, rootIdx);
        return isWinDrive ? root.replace(/\//g, '\\') : root;
      }
    }
  } catch {
    // Non-file bundle runtime (e.g. Android V8 bundle)
  }
  return '.';
}

function joinLocalPath(base: string, ...segments: string[]): string {
  const sep = /^[A-Za-z]:\\/.test(base) ? '\\' : '/';
  return [base.replace(/[\\/]+$/, ''), ...segments].join(sep);
}

const PACKAGE_ROOT = resolvePackageRoot();

export function getImageCacheAndroidPackageRoot(): string {
  return PACKAGE_ROOT;
}

export function getImageCacheAndroidPlatformDir(): string {
  return joinLocalPath(PACKAGE_ROOT, 'platforms', 'android');
}

export interface AndroidImageCacheStats {
  readonly engine: 'glide';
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
 * to `NsImageCacheBridge` (Glide 4.16.0 via `NsGlideImageLoader` and
 * `NsImageCacheWidgetPlugin`).
 */
export function createAndroidImageCacheBackend() {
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
    engine: 'glide' as const,
    isAvailable(): boolean {
      return resolveAndroidBridge() !== null;
    },
    configure(config: { readonly transition?: 'none' | 'fade'; readonly fadeDurationMs?: number }): void {
      resolveAndroidBridge()?.bridge.configure?.(JSON.stringify(config));
    },
    enableAutoMM(): void {
      // Handled automatically by Glide + Android ComponentCallbacks2 memory trim.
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
        engine: 'glide',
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
            engine: 'glide' as const,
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
