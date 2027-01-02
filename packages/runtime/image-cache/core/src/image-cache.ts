import { JsLruImageCache } from './lru-fallback.js';
import type {
  ImageCacheConfig,
  ImageCacheEngine,
  ImageCachePrefetchOptions,
  ImageCacheStats,
  PlatformImageCacheBackend,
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

interface ExperimentNamespace {
  readonly NsHttpHelper?: NativeHttpHelper;
  readonly imagecache?: {
    readonly NsImageCacheBridge?: NativeImageCacheBridge;
    readonly NsImageCacheCallback?: NativeImageCacheCallbackCtor;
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

function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === 'object' && value !== null;
}

function isCallbackCtor(value: unknown): value is NativeImageCacheCallbackCtor {
  return typeof value === 'function';
}

function getExperimentNamespace(): ExperimentNamespace | null {
  const root: unknown = globalThis;
  if (!isRecord(root)) return null;
  const org = root['org'];
  if (!isRecord(org)) return null;
  const nativescript = org['nativescript'];
  if (!isRecord(nativescript)) return null;
  const experiment = nativescript['experiment'];
  if (!isRecord(experiment)) return null;

  const httpHelperRaw = experiment['NsHttpHelper'];
  const imagecacheRaw = experiment['imagecache'];

  let httpHelper: NativeHttpHelper | undefined;
  if (isRecord(httpHelperRaw)) {
    const fn = httpHelperRaw['getActiveImageLoaderName'];
    httpHelper =
      typeof fn === 'function'
        ? { getActiveImageLoaderName: () => String(fn.call(httpHelperRaw) ?? '') }
        : {};
  }

  let imagecache: ExperimentNamespace['imagecache'];
  if (isRecord(imagecacheRaw)) {
    const bridgeRaw = imagecacheRaw['NsImageCacheBridge'];
    const cbRaw = imagecacheRaw['NsImageCacheCallback'];
    imagecache = {
      ...(isRecord(bridgeRaw) ? { NsImageCacheBridge: bridgeRaw as NativeImageCacheBridge } : {}),
      ...(isCallbackCtor(cbRaw) ? { NsImageCacheCallback: cbRaw } : {}),
    };
  }

  return {
    ...(httpHelper !== undefined ? { NsHttpHelper: httpHelper } : {}),
    ...(imagecache !== undefined ? { imagecache } : {}),
  };
}

function getNativeBridge(): {
  bridge: NativeImageCacheBridge;
  CallbackCtor: NativeImageCacheCallbackCtor;
} | null {
  const ns = getExperimentNamespace()?.imagecache;
  if (!ns?.NsImageCacheBridge || !ns.NsImageCacheCallback) {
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

let registeredPlatformBackend: PlatformImageCacheBackend | null = null;
const fallbackLruBackend = new JsLruImageCache();

/**
 * Registers a native platform image cache backend (Android, iOS, Windows, Linux).
 * Platform-first resolution always prefers a registered native backend before
 * inspecting legacy globals or falling back to the pure-JS LRU cache.
 */
export function registerPlatformImageCacheBackend(backend: PlatformImageCacheBackend): void {
  registeredPlatformBackend = backend;
}

/**
 * Unregisters the active platform image cache backend (or only if it matches `backend`).
 */
export function unregisterPlatformImageCacheBackend(backend?: PlatformImageCacheBackend): void {
  if (backend === undefined || registeredPlatformBackend === backend) {
    registeredPlatformBackend = null;
  }
}

/** Returns the explicitly registered native platform backend, or `null`. */
export function getPlatformImageCacheBackend(): PlatformImageCacheBackend | null {
  return registeredPlatformBackend;
}

/** Returns the built-in pure-JS LRU fallback backend instance. */
export function getFallbackImageCacheBackend(): JsLruImageCache {
  return fallbackLruBackend;
}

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

function getLegacyAndroidEngine(): ImageCacheEngine {
  const httpHelper = getExperimentNamespace()?.NsHttpHelper;
  if (typeof httpHelper?.getActiveImageLoaderName === 'function') {
    const name = String(httpHelper.getActiveImageLoaderName() ?? '').toLowerCase();
    if (name === 'glide') return 'glide';
    if (name === 'ndk') return 'ndk';
    if (name === 'builtin') return 'builtin';
  }
  return getNativeBridge() !== null ? 'glide' : 'none';
}

function resolveRegisteredBackend(): PlatformImageCacheBackend | null {
  if (registeredPlatformBackend !== null && registeredPlatformBackend.isAvailable()) {
    return registeredPlatformBackend;
  }
  return null;
}

/**
 * Resolves the highest-priority active image cache backend:
 * 1. Registered native platform backend (`registerPlatformImageCacheBackend`)
 * 2. Pure-JS LRU fallback backend when no native platform backend is registered
 */
export function getActiveImageCacheBackend(): PlatformImageCacheBackend {
  return resolveRegisteredBackend() ?? fallbackLruBackend;
}

function parseEngine(raw: unknown, fallback: ImageCacheEngine): ImageCacheEngine {
  switch (raw) {
    case 'glide':
    case 'ndk':
    case 'ios':
    case 'windows':
    case 'linux':
    case 'js-lru':
    case 'builtin':
    case 'none':
      return raw;
    default:
      return fallback;
  }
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
 * with platform-first native backend resolution (Android NDK/Glide, iOS NSCache/URLCache,
 * Windows WinHTTP/WIC, Linux GTK4/libcurl) and pure-JS LRU fallback.
 */
export const ImageCacheIt = {
  /** Returns `true` when a native platform image cache backend is available at runtime. */
  isAvailable(): boolean {
    if (resolveRegisteredBackend() !== null) return true;
    return getNativeBridge() !== null;
  },

  /** Returns the active image engine (`'glide'`, `'ndk'`, `'ios'`, `'windows'`, `'linux'`, `'js-lru'`, `'builtin'`, or `'none'`). */
  getActiveEngine(): ImageCacheEngine {
    const backend = resolveRegisteredBackend();
    if (backend !== null) return backend.engine;
    return getLegacyAndroidEngine();
  },

  /**
   * Configures global defaults such as transition mode (`'none'` or `'fade'`) and fade duration.
   */
  configure(config: ImageCacheConfig): void {
    const backend = resolveRegisteredBackend();
    if (backend !== null) {
      backend.configure?.(config);
      return;
    }
    const native = getNativeBridge();
    if (native && typeof native.bridge.configure === 'function') {
      native.bridge.configure(JSON.stringify(config));
      return;
    }
    fallbackLruBackend.configure(config);
  },

  /**
   * Mirrors `ImageCacheIt.enableAutoMM()` from `@triniwiz/nativescript-image-cache-it`.
   */
  enableAutoMM(): void {
    const backend = resolveRegisteredBackend();
    if (backend !== null) {
      backend.enableAutoMM?.();
      return;
    }
    fallbackLruBackend.enableAutoMM();
  },

  /**
   * Pre-warms the persistent disk + memory cache for one or more remote image URLs.
   * Deduplicates URLs and ignores non-HTTP(S) entries.
   */
  prefetch(urls: string | readonly string[], options?: ImageCachePrefetchOptions): number {
    const list = normalizeRemoteUrls(typeof urls === 'string' ? [urls] : urls);
    if (list.length === 0) return 0;

    const backend = resolveRegisteredBackend();
    if (backend !== null) {
      return backend.prefetch(list, options);
    }

    const native = getNativeBridge();
    if (!native || typeof native.bridge.prefetch !== 'function') return 0;
    const wDp =
      typeof options?.width === 'number' && options.width > 0 ? Math.round(options.width) : 0;
    const hDp =
      typeof options?.height === 'number' && options.height > 0 ? Math.round(options.height) : 0;
    native.bridge.prefetch(JSON.stringify(list), wDp, hDp);
    return list.length;
  },

  /**
   * Stores an entry in the active cache backend (or pure-JS LRU fallback when no native backend is active).
   */
  putItem(src: string, value: string, sizeBytes?: number): Promise<void> {
    const trimmed = typeof src === 'string' ? src.trim() : '';
    if (!trimmed) return Promise.resolve();
    const backend = resolveRegisteredBackend();
    if (backend !== null && typeof backend.putItem === 'function') {
      return backend.putItem(trimmed, value, sizeBytes);
    }
    if (getNativeBridge() !== null) {
      return Promise.resolve();
    }
    return fallbackLruBackend.putItem(trimmed, value, sizeBytes);
  },

  /**
   * Checks whether [src] is already present in the cache.
   */
  hasItem(src: string): Promise<boolean> {
    const trimmed = typeof src === 'string' ? src.trim() : '';
    if (!trimmed) return Promise.resolve(false);

    const backend = resolveRegisteredBackend();
    if (backend !== null) {
      return backend.hasItem(trimmed);
    }

    if (getNativeBridge() !== null) {
      return invokeBridgeAsync(
        (bridge, cb) => bridge.hasItem?.(trimmed, cb),
        (payload) => Boolean((JSON.parse(payload) as { exists?: boolean }).exists),
        false,
      );
    }

    return fallbackLruBackend.hasItem(trimmed);
  },

  /**
   * Ensures [src] is cached and resolves with its cached file path/value (or `null` on miss/failure).
   */
  getItem(src: string): Promise<string | null> {
    const trimmed = typeof src === 'string' ? src.trim() : '';
    if (!trimmed) return Promise.resolve(null);

    const backend = resolveRegisteredBackend();
    if (backend !== null) {
      return backend.getItem(trimmed);
    }

    if (getNativeBridge() !== null) {
      return invokeBridgeAsync(
        (bridge, cb) => bridge.getItem?.(trimmed, cb),
        (payload) => {
          const parsed = JSON.parse(payload) as { path?: string | null };
          return typeof parsed.path === 'string' && parsed.path.length > 0 ? parsed.path : null;
        },
        null,
      );
    }

    return fallbackLruBackend.getItem(trimmed);
  },

  /**
   * Invalidates [src] in both memory and disk cache so subsequent loads fetch fresh bytes.
   */
  deleteItem(src: string): Promise<void> {
    const trimmed = typeof src === 'string' ? src.trim() : '';
    if (!trimmed) return Promise.resolve();

    const backend = resolveRegisteredBackend();
    if (backend !== null) {
      return backend.deleteItem(trimmed);
    }

    if (getNativeBridge() !== null) {
      return invokeBridgeAsync<void>(
        (bridge, cb) => bridge.deleteItem?.(trimmed, cb),
        () => undefined,
        undefined,
      );
    }

    return fallbackLruBackend.deleteItem(trimmed);
  },

  /**
   * Clears in-memory cached bitmaps immediately (disk cache remains intact).
   */
  clearMemory(): void {
    const backend = resolveRegisteredBackend();
    if (backend !== null) {
      backend.clearMemory();
      return;
    }

    const native = getNativeBridge();
    if (native) {
      native.bridge.clearMemory?.();
      return;
    }

    fallbackLruBackend.clearMemory();
  },

  /**
   * Clears both memory and persistent disk caches and resets telemetry counters.
   */
  clear(): Promise<void> {
    const backend = resolveRegisteredBackend();
    if (backend !== null) {
      return backend.clear();
    }

    if (getNativeBridge() !== null) {
      return invokeBridgeAsync<void>(
        (bridge, cb) => bridge.clear?.(cb),
        () => undefined,
        undefined,
      );
    }

    return fallbackLruBackend.clear();
  },

  /**
   * Returns live disk size, cached file count, and memory/disk/network load hit counters.
   */
  getStats(): Promise<ImageCacheStats> {
    const backend = resolveRegisteredBackend();
    if (backend !== null) {
      return backend.getStats();
    }

    const engine = this.getActiveEngine();
    if (getNativeBridge() !== null) {
      const fallback: ImageCacheStats = {
        ...EMPTY_STATS,
        engine,
      };
      return invokeBridgeAsync(
        (bridge, cb) => bridge.getStats?.(cb),
        (payload) => {
          const parsed = JSON.parse(payload) as Partial<ImageCacheStats>;
          return {
            engine: parseEngine(parsed.engine, fallback.engine),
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
    }

    return fallbackLruBackend.getStats().then((stats) => ({
      ...stats,
      engine,
    }));
  },

  /** Internal test helper returning active in-flight JNI callback count. */
  _getPendingCallbackCount(): number {
    return pendingCallbacks.size;
  },
};
