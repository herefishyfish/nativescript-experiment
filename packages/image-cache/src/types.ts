export type ImageCacheTransition = 'none' | 'fade';

export type ImageCacheStretch = 'aspectFill' | 'aspectFit' | 'fill' | 'none';

export type ImageCacheEngine = 'glide' | 'builtin' | 'none';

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
