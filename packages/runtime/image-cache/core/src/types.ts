export type ImageCacheTransition = 'none' | 'fade';

export type ImageCacheStretch = 'aspectFill' | 'aspectFit' | 'fill' | 'none';

export type ImageCacheEngine =
  | 'glide'
  | 'ndk'
  | 'ios'
  | 'windows'
  | 'linux'
  | 'js-lru'
  | 'builtin'
  | 'none';

export type ImageCachePlatform = 'android' | 'ios' | 'windows' | 'linux' | 'js';

export interface ImageCacheConfig {
  /** Default transition applied to loads (`'none'` recommended for RecyclerView lists). */
  readonly transition?: ImageCacheTransition;
  /** Crossfade duration in milliseconds when `transition === 'fade'` (0..2000). */
  readonly fadeDurationMs?: number;
}

export interface ImageCachePrefetchOptions {
  /** Optional target decode width in dp for memory + disk resource pre-warming. */
  readonly width?: number;
  /** Optional target decode height in dp for memory + disk resource pre-warming. */
  readonly height?: number;
}

export interface ImageCacheStats {
  readonly engine: ImageCacheEngine;
  readonly diskBytes: number;
  readonly diskFiles: number;
  readonly memoryHits: number;
  readonly diskHits: number;
  readonly networkLoads: number;
  readonly failedLoads: number;
  readonly prefetchCount: number;
}

export interface ImageCacheItProps {
  readonly src: string;
  readonly placeHolder?: string;
  readonly errorHolder?: string;
  readonly fallback?: string;
  readonly stretch?: ImageCacheStretch;
  readonly transition?: ImageCacheTransition;
  readonly decodeWidth?: number;
  readonly decodeHeight?: number;
  readonly tintColor?: string;
  readonly backgroundColor?: string;
  readonly borderRadius?: number;
}

export interface ImageCacheLoadEvent {
  readonly src: string;
  readonly source?: 'memory' | 'disk' | 'network' | 'local';
  readonly error?: string;
}

/**
 * Platform-first native image cache backend contract implemented by
 * `@ns-experiment/image-cache-{android,ios,windows,linux}` and the pure-JS LRU fallback.
 */
export interface PlatformImageCacheBackend {
  readonly platform: ImageCachePlatform;
  readonly engine: ImageCacheEngine;
  isAvailable(): boolean;
  configure?(config: ImageCacheConfig): void;
  enableAutoMM?(): void;
  prefetch(urls: readonly string[], options?: ImageCachePrefetchOptions): number;
  hasItem(src: string): Promise<boolean>;
  getItem(src: string): Promise<string | null>;
  putItem?(src: string, value: string, sizeBytes?: number): Promise<void>;
  deleteItem(src: string): Promise<void>;
  clearMemory(): void;
  clear(): Promise<void>;
  getStats(): Promise<ImageCacheStats>;
}

export interface JsLruImageCacheOptions {
  readonly maxMemoryBytes?: number;
  readonly maxEntries?: number;
}
