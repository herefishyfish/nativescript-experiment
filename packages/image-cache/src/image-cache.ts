import type {
  ImageCacheConfig,
  ImageCacheEngine,
  ImageCachePrefetchOptions,
  ImageCacheStats,
} from './types.js';

interface NativeImageCacheCallbackCtor {
  new (impl: { onResult(payload: string): void }): unknown;
}

interface NativeImageCacheBridge {
  configure?(configJson: string): void;
  prefetch?(urlsJson: string, widthDp: number, heightDp: number): void;
  hasItem?(url: string, callback: unknown): void;
  getItem?(url: string, callback: unknown): void;
  deleteItem?(url: string, callback: unknown): void;
  clearMemory?(): void;
  clear?(callback: unknown): void;
  getStats?(callback: unknown): void;
}

interface NativeHttpHelper {
  getActiveImageLoaderName?(): string;
}

interface AndroidExperimentGlobals {
  org?: {
    nativescript?: {
      experiment?: {
        NsHttpHelper?: NativeHttpHelper;
        imagecache?: {
          NsImageCacheBridge?: NativeImageCacheBridge;
          NsImageCacheCallback?: NativeImageCacheCallbackCtor;
        };
      };
    };
  };
}

const EMPTY_STATS: ImageCacheStats = Object.freeze({
  engine: 'none',
  diskBytes: 0,
  diskFiles: 0,
  memoryHits: 0,
  diskHits: 0,
  networkLoads: 0,
  failedLoads: 0,
  prefetchCount: 0,
});

function getExperimentNamespace() {
  return (globalThis as unknown as AndroidExperimentGlobals).org?.nativescript?.experiment;
}

function getNativeBridge(): {
  bridge: NativeImageCacheBridge;
  CallbackCtor: NativeImageCacheCallbackCtor;
} | null {
  const ns = getExperimentNamespace()?.imagecache;
  if (!ns?.NsImageCacheBridge || !ns?.NsImageCacheCallback) {
    return null;
  }
  return {
    bridge: ns.NsImageCacheBridge,
    CallbackCtor: ns.NsImageCacheCallback,
  };
}

/**
 * Retains in-flight JNI callback proxies so V8 GC cannot collect them before
 * the Android Main Looper delivers the async result.
 */
const pendingCallbacks = new Set<unknown>();

function invokeBridgeAsync<T>(
  invoke: (bridge: NativeImageCacheBridge, cb: unknown) => void,
  parse: (payload: string) => T,
  fallback: T,
): Promise<T> {
  const native = getNativeBridge();
  if (!native) {
    return Promise.resolve(fallback);
  }
  return new Promise<T>((resolve) => {
    let settled = false;
    const cb = new native.CallbackCtor({
      onResult(payload: string) {
        if (settled) return;
        settled = true;
        pendingCallbacks.delete(cb);
        try {
          resolve(parse(payload));
        } catch {
          resolve(fallback);
        }
      },
    });
    pendingCallbacks.add(cb);
    try {
      invoke(native.bridge, cb);
    } catch {
      if (!settled) {
        settled = true;
        pendingCallbacks.delete(cb);
        resolve(fallback);
      }
    }
  });
}

function normalizeRemoteUrls(urls: readonly string[]): string[] {
  const seen = new Set<string>();
  const out: string[] = [];
  for (const raw of urls) {
    if (typeof raw !== 'string') continue;
    const trimmed = raw.trim();
    if (!trimmed) continue;
    if (!/^https?:\/\//i.test(trimmed)) continue;
    if (seen.has(trimmed)) continue;
    seen.add(trimmed);
    out.push(trimmed);
  }
  return out;
}

/**
 * Formats byte counts into compact human-readable strings (e.g. `"14.2 MB"`).
 */
export function formatCacheBytes(bytes: number): string {
  if (!Number.isFinite(bytes) || bytes <= 0) return '0 B';
  if (bytes < 1024) return `${Math.round(bytes)} B`;
  const kb = bytes / 1024;
  if (kb < 1024) return `${kb.toFixed(1)} KB`;
  const mb = kb / 1024;
  if (mb < 1024) return `${mb.toFixed(1)} MB`;
  return `${(mb / 1024).toFixed(2)} GB`;
}

/**
 * `@triniwiz/nativescript-image-cache-it` style disk + memory image cache API
 * backed by Glide 4.16.0 on Android via `@ns-experiment/image-cache`.
 *
 * When `@ns-experiment/image-cache` is listed in an app's `package.json`, its
 * `NsImageLoader` SPI automatically upgrades every `<Image>` and `ns/CollectionView`
 * `cvImage` to persistent disk + memory caching with zero view code changes.
 */
export const ImageCacheIt = {
  /** Returns `true` when the native Glide image cache bridge is available at runtime. */
  isAvailable(): boolean {
    return getNativeBridge() !== null;
  },

  /** Returns the active native image engine (`'glide'`, `'builtin'`, or `'none'`). */
  getActiveEngine(): ImageCacheEngine {
    const httpHelper = getExperimentNamespace()?.NsHttpHelper;
    if (typeof httpHelper?.getActiveImageLoaderName === 'function') {
      const name = String(httpHelper.getActiveImageLoaderName() ?? '').toLowerCase();
      if (name === 'glide') return 'glide';
      if (name === 'builtin') return 'builtin';
    }
    return getNativeBridge() !== null ? 'glide' : 'none';
  },

  /**
   * Configures global defaults such as transition mode (`'none'` or `'fade'`) and fade duration.
   */
  configure(config: ImageCacheConfig): void {
    const native = getNativeBridge();
    if (!native || typeof native.bridge.configure !== 'function') return;
    native.bridge.configure(JSON.stringify(config));
  },

  /**
   * Mirrors `ImageCacheIt.enableAutoMM()` from `@triniwiz/nativescript-image-cache-it`.
   * Glide automatically hooks Android's `ComponentCallbacks2` memory trim lifecycle;
   * calling this is a safe compatibility no-op.
   */
  enableAutoMM(): void {
    // Glide registers ComponentCallbacks2 with Application automatically.
  },

  /**
   * Pre-warms Glide's persistent disk + memory cache for one or more remote image URLs.
   * Deduplicates URLs and ignores non-HTTP(S) entries.
   */
  prefetch(urls: string | readonly string[], options?: ImageCachePrefetchOptions): number {
    const list = normalizeRemoteUrls(typeof urls === 'string' ? [urls] : urls);
    if (list.length === 0) return 0;
    const native = getNativeBridge();
    if (!native || typeof native.bridge.prefetch !== 'function') return 0;
    const wDp = typeof options?.width === 'number' && options.width > 0 ? Math.round(options.width) : 0;
    const hDp = typeof options?.height === 'number' && options.height > 0 ? Math.round(options.height) : 0;
    native.bridge.prefetch(JSON.stringify(list), wDp, hDp);
    return list.length;
  },

  /**
   * Checks whether [src] is already present in the persistent disk cache.
   */
  hasItem(src: string): Promise<boolean> {
    const trimmed = typeof src === 'string' ? src.trim() : '';
    if (!trimmed) return Promise.resolve(false);
    return invokeBridgeAsync(
      (bridge, cb) => bridge.hasItem?.(trimmed, cb),
      (payload) => Boolean((JSON.parse(payload) as { exists?: boolean }).exists),
      false,
    );
  },

  /**
   * Ensures [src] is cached on disk and resolves with its local cached file path (or `null` on failure).
   */
  getItem(src: string): Promise<string | null> {
    const trimmed = typeof src === 'string' ? src.trim() : '';
    if (!trimmed) return Promise.resolve(null);
    return invokeBridgeAsync(
      (bridge, cb) => bridge.getItem?.(trimmed, cb),
      (payload) => {
        const parsed = JSON.parse(payload) as { path?: string | null };
        return typeof parsed.path === 'string' && parsed.path.length > 0 ? parsed.path : null;
      },
      null,
    );
  },

  /**
   * Invalidates [src] in both memory and disk cache so subsequent loads fetch fresh bytes.
   */
  deleteItem(src: string): Promise<void> {
    const trimmed = typeof src === 'string' ? src.trim() : '';
    if (!trimmed) return Promise.resolve();
    return invokeBridgeAsync<void>(
      (bridge, cb) => bridge.deleteItem?.(trimmed, cb),
      () => undefined,
      undefined,
    );
  },

  /**
   * Clears in-memory cached bitmaps immediately (disk cache remains intact).
   */
  clearMemory(): void {
    const native = getNativeBridge();
    native?.bridge.clearMemory?.();
  },

  /**
   * Clears both memory and persistent disk caches and resets telemetry counters.
   */
  clear(): Promise<void> {
    return invokeBridgeAsync<void>(
      (bridge, cb) => bridge.clear?.(cb),
      () => undefined,
      undefined,
    );
  },

  /**
   * Returns live disk size, cached file count, and memory/disk/network load hit counters.
   */
  getStats(): Promise<ImageCacheStats> {
    const fallback: ImageCacheStats = {
      ...EMPTY_STATS,
      engine: this.getActiveEngine(),
    };
    return invokeBridgeAsync(
      (bridge, cb) => bridge.getStats?.(cb),
      (payload) => {
        const parsed = JSON.parse(payload) as Partial<ImageCacheStats>;
        return {
          engine: parsed.engine === 'glide' || parsed.engine === 'builtin' ? parsed.engine : fallback.engine,
          diskBytes: Number(parsed.diskBytes ?? 0),
          diskFiles: Number(parsed.diskFiles ?? 0),
          memoryHits: Number(parsed.memoryHits ?? 0),
          diskHits: Number(parsed.diskHits ?? 0),
          networkLoads: Number(parsed.networkLoads ?? 0),
          failedLoads: Number(parsed.failedLoads ?? 0),
          prefetchCount: Number(parsed.prefetchCount ?? 0),
        };
      },
      fallback,
    );
  },

  /** Internal test helper returning active in-flight JNI callback count. */
  _getPendingCallbackCount(): number {
    return pendingCallbacks.size;
  },
};
