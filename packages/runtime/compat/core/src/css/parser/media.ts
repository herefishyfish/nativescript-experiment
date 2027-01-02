/**
 * Memoized `@media` query evaluator and default context provider.
 */

import { splitTopLevel } from './scanner.js';
import type { MediaQueryContext } from './types.js';

const SUPPORTED_MEDIA_FEATURES = new Set([
  'width',
  'min-width',
  'max-width',
  'height',
  'min-height',
  'max-height',
  'orientation',
  'prefers-color-scheme',
]);

function parseMediaLength(raw: string): number | null {
  const trimmed = raw.trim().toLowerCase().replace(/(dip|px|dp)$/, '');
  const n = Number.parseFloat(trimmed);
  return Number.isFinite(n) ? n : null;
}

/** Check whether a `@media` query string contains only runtime-evaluable features. */
export function isEvaluableMediaQuery(query: string): boolean {
  if (!query || typeof query !== 'string') {
    return false;
  }
  const features = query.match(/\(([^()]+)\)/g);
  if (!features) {
    return true;
  }
  for (const feat of features) {
    const inner = feat.slice(1, -1).trim();
    const colon = inner.indexOf(':');
    const name = (colon === -1 ? inner : inner.slice(0, colon)).trim().toLowerCase();
    if (!SUPPORTED_MEDIA_FEATURES.has(name)) {
      return false;
    }
  }
  return true;
}

let defaultMediaContextProvider: (() => MediaQueryContext) | null = null;

interface ResolvedMediaContext {
  width: number;
  height: number;
  orientation: string;
  colorScheme: string;
  mediaType: string;
  key: string;
}

const MEDIA_QUERY_CACHE_MAX = 1024;
const mediaQueryResultCache = new Map<string, boolean>();
let mediaQueryCacheHits = 0;
let mediaQueryCacheMisses = 0;

function resolveEffectiveMediaContext(ctx: MediaQueryContext = {}): ResolvedMediaContext {
  const defaults = defaultMediaContextProvider ? defaultMediaContextProvider() : undefined;
  const width = ctx.width ?? defaults?.width ?? 1920;
  const height = ctx.height ?? defaults?.height ?? 1080;
  const orientation =
    ctx.orientation ??
    defaults?.orientation ??
    (ctx.width !== undefined && ctx.height !== undefined
      ? width > height
        ? 'landscape'
        : 'portrait'
      : 'portrait');
  const colorScheme = ctx.prefersColorScheme ?? defaults?.prefersColorScheme ?? 'light';
  const mediaType = (ctx.mediaType ?? defaults?.mediaType ?? 'screen').toLowerCase();
  const key = `${width}x${height}|${orientation}|${colorScheme}|${mediaType}`;
  return { width, height, orientation, colorScheme, mediaType, key };
}

/** Return a canonical cache key for the effective `MediaQueryContext` (including default provider). */
export function resolveMediaContextKey(ctx: MediaQueryContext = {}): string {
  return resolveEffectiveMediaContext(ctx).key;
}

/** Return memoized media-query cache telemetry (`hits`, `misses`, `size`). */
export function getMediaQueryCacheStats(): { hits: number; misses: number; size: number } {
  return {
    hits: mediaQueryCacheHits,
    misses: mediaQueryCacheMisses,
    size: mediaQueryResultCache.size,
  };
}

/** Clear memoized media-query evaluation results and reset cache counters. */
export function clearMediaQueryCache(): void {
  mediaQueryResultCache.clear();
  mediaQueryCacheHits = 0;
  mediaQueryCacheMisses = 0;
}

/**
 * Register a dynamic default `MediaQueryContext` provider (e.g. reading `Screen` and `Application`).
 * When not registered, defaults align with headless `@ns-experiment/core` metrics (`1920x1080`, `'portrait'`, `'light'`).
 */
export function setDefaultMediaQueryContextProvider(
  provider: (() => MediaQueryContext) | null,
): void {
  defaultMediaContextProvider = provider;
  mediaQueryResultCache.clear();
}

function matchSingleMediaQuery(query: string, resolved: ResolvedMediaContext): boolean {
  let trimmed = query.trim().toLowerCase();
  if (!trimmed) {
    return true;
  }

  let negated = false;
  if (trimmed.startsWith('not ')) {
    negated = true;
    trimmed = trimmed.slice(4).trim();
  } else if (trimmed.startsWith('only ')) {
    trimmed = trimmed.slice(5).trim();
  }

  const { width, height, orientation, colorScheme, mediaType } = resolved;

  // Split by ` and `
  const clauses = trimmed.split(/\s+and\s+/i);
  let matched = true;

  for (const rawClause of clauses) {
    const clause = rawClause.trim();
    if (!clause) {
      continue;
    }
    if (clause.startsWith('(') && clause.endsWith(')')) {
      const inner = clause.slice(1, -1).trim();
      const colonIdx = inner.indexOf(':');
      if (colonIdx === -1) {
        // Boolean feature check
        if (!SUPPORTED_MEDIA_FEATURES.has(inner)) {
          matched = false;
          break;
        }
        continue;
      }
      const feature = inner.slice(0, colonIdx).trim();
      const val = inner.slice(colonIdx + 1).trim();

      switch (feature) {
        case 'width': {
          const target = parseMediaLength(val);
          if (target === null || width !== target) matched = false;
          break;
        }
        case 'min-width': {
          const target = parseMediaLength(val);
          if (target === null || width < target) matched = false;
          break;
        }
        case 'max-width': {
          const target = parseMediaLength(val);
          if (target === null || width > target) matched = false;
          break;
        }
        case 'height': {
          const target = parseMediaLength(val);
          if (target === null || height !== target) matched = false;
          break;
        }
        case 'min-height': {
          const target = parseMediaLength(val);
          if (target === null || height < target) matched = false;
          break;
        }
        case 'max-height': {
          const target = parseMediaLength(val);
          if (target === null || height > target) matched = false;
          break;
        }
        case 'orientation': {
          if (orientation !== val) matched = false;
          break;
        }
        case 'prefers-color-scheme': {
          if (colorScheme !== val) matched = false;
          break;
        }
        default:
          matched = false;
          break;
      }

      if (!matched) {
        break;
      }
    } else {
      // Media type token (`all`, `screen`, `print`, etc.)
      if (clause !== 'all' && clause !== mediaType) {
        matched = false;
        break;
      }
    }
  }

  return negated ? !matched : matched;
}

/** Evaluate a CSS media query string (or array of nested media queries) against `ctx` with memoization. */
export function matchMediaQuery(
  mediaQuery: string | readonly string[] | undefined,
  ctx: MediaQueryContext = {},
): boolean {
  if (!mediaQuery) {
    return true;
  }
  const resolved = resolveEffectiveMediaContext(ctx);
  const queryKey = Array.isArray(mediaQuery)
    ? (mediaQuery as readonly string[]).join('\u0001')
    : (mediaQuery as string);
  const cacheKey = `${resolved.key}\u0000${queryKey}`;
  const cached = mediaQueryResultCache.get(cacheKey);
  if (cached !== undefined) {
    mediaQueryCacheHits++;
    return cached;
  }

  mediaQueryCacheMisses++;
  let result: boolean;
  if (Array.isArray(mediaQuery)) {
    result = (mediaQuery as readonly string[]).every((q) => {
      const queryList = splitTopLevel(q, ',');
      return queryList.some((item) => matchSingleMediaQuery(item, resolved));
    });
  } else {
    const queryList = splitTopLevel(mediaQuery as string, ',');
    result = queryList.some((q) => matchSingleMediaQuery(q, resolved));
  }

  if (mediaQueryResultCache.size >= MEDIA_QUERY_CACHE_MAX) {
    mediaQueryResultCache.clear();
  }
  mediaQueryResultCache.set(cacheKey, result);
  return result;
}
