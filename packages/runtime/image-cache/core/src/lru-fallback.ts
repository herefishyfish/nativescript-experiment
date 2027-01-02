import type {
  ImageCacheConfig,
  ImageCachePrefetchOptions,
  ImageCacheStats,
  JsLruImageCacheOptions,
  PlatformImageCacheBackend,
} from './types.js';

interface LruEntry {
  readonly value: string;
  readonly sizeBytes: number;
}

const DEFAULT_MAX_MEMORY_BYTES = 32 * 1024 * 1024;
const DEFAULT_MAX_ENTRIES = 512;

function estimateByteLength(value: string): number {
  return Math.max(1, value.length * 2);
}

/**
 * Pure-JS O(1) LRU fallback backend used only when no native platform
 * (`android`, `ios`, `windows`, `linux`) image cache backend is registered.
 */
export class JsLruImageCache implements PlatformImageCacheBackend {
  public readonly platform = 'js' as const;
  public readonly engine = 'js-lru' as const;

  private readonly maxMemoryBytes: number;
  private readonly maxEntries: number;
  private readonly entries = new Map<string, LruEntry>();
  private currentBytes = 0;
  private memoryHits = 0;
  private prefetchCount = 0;
  private config: ImageCacheConfig = { transition: 'none', fadeDurationMs: 150 };

  public constructor(options?: JsLruImageCacheOptions) {
    this.maxMemoryBytes = Math.max(
      1,
      Math.floor(options?.maxMemoryBytes ?? DEFAULT_MAX_MEMORY_BYTES),
    );
    this.maxEntries = Math.max(1, Math.floor(options?.maxEntries ?? DEFAULT_MAX_ENTRIES));
  }

  public isAvailable(): boolean {
    return true;
  }

  public configure(config: ImageCacheConfig): void {
    this.config = {
      ...this.config,
      ...(config.transition !== undefined ? { transition: config.transition } : {}),
      ...(config.fadeDurationMs !== undefined ? { fadeDurationMs: config.fadeDurationMs } : {}),
    };
  }

  public getConfig(): ImageCacheConfig {
    return this.config;
  }

  public enableAutoMM(): void {
    // Pure-JS LRU enforces strict byte/entry caps on every putItem.
  }

  public prefetch(urls: readonly string[], _options?: ImageCachePrefetchOptions): number {
    this.prefetchCount += urls.length;
    return urls.length;
  }

  public async putItem(src: string, value: string, sizeBytes?: number): Promise<void> {
    const key = src.trim();
    if (!key) return;

    const bytes =
      typeof sizeBytes === 'number' && Number.isFinite(sizeBytes) && sizeBytes > 0
        ? Math.floor(sizeBytes)
        : estimateByteLength(value);

    if (bytes > this.maxMemoryBytes) {
      return;
    }

    const existing = this.entries.get(key);
    if (existing !== undefined) {
      this.currentBytes -= existing.sizeBytes;
      this.entries.delete(key);
    }

    this.entries.set(key, { value, sizeBytes: bytes });
    this.currentBytes += bytes;
    this.evictIfNeeded();
  }

  public async hasItem(src: string): Promise<boolean> {
    const key = src.trim();
    if (!key) return false;
    return this.entries.has(key);
  }

  public async getItem(src: string): Promise<string | null> {
    const key = src.trim();
    if (!key) return null;
    const entry = this.entries.get(key);
    if (entry === undefined) return null;
    // Promote to most-recently-used in O(1) via Map insertion order.
    this.entries.delete(key);
    this.entries.set(key, entry);
    this.memoryHits += 1;
    return entry.value;
  }

  public async deleteItem(src: string): Promise<void> {
    const key = src.trim();
    if (!key) return;
    const existing = this.entries.get(key);
    if (existing !== undefined) {
      this.currentBytes -= existing.sizeBytes;
      this.entries.delete(key);
    }
  }

  public clearMemory(): void {
    this.entries.clear();
    this.currentBytes = 0;
  }

  public async clear(): Promise<void> {
    this.entries.clear();
    this.currentBytes = 0;
    this.memoryHits = 0;
    this.prefetchCount = 0;
  }

  public async getStats(): Promise<ImageCacheStats> {
    return {
      engine: this.engine,
      diskBytes: 0,
      diskFiles: 0,
      memoryHits: this.memoryHits,
      diskHits: 0,
      networkLoads: 0,
      failedLoads: 0,
      prefetchCount: this.prefetchCount,
    };
  }

  public get memoryBytes(): number {
    return this.currentBytes;
  }

  public get size(): number {
    return this.entries.size;
  }

  private evictIfNeeded(): void {
    while (
      this.entries.size > 0 &&
      (this.currentBytes > this.maxMemoryBytes || this.entries.size > this.maxEntries)
    ) {
      const oldestKey = this.entries.keys().next().value;
      if (oldestKey === undefined) break;
      const oldest = this.entries.get(oldestKey);
      this.entries.delete(oldestKey);
      if (oldest !== undefined) {
        this.currentBytes = Math.max(0, this.currentBytes - oldest.sizeBytes);
      }
    }
  }
}

export function createJsLruImageCacheBackend(options?: JsLruImageCacheOptions): JsLruImageCache {
  return new JsLruImageCache(options);
}
