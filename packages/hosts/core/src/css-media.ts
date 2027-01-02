import { splitTopLevelCommas } from './css-tokens.js';
import type { HostMediaQueryContext } from './css-types.js';

const HOST_MEDIA_CACHE_MAX = 1024;
const hostMediaQueryCache = new Map<string, boolean>();
let hostMediaCacheHits = 0;
let hostMediaCacheMisses = 0;

interface ResolvedHostMediaContext {
  width: number;
  height: number;
  orientation: string;
  colorScheme: string;
  mediaType: string;
  key: string;
}

function resolveHostMediaContext(ctx: HostMediaQueryContext = {}): ResolvedHostMediaContext {
  const width = ctx.width ?? 1920;
  const height = ctx.height ?? 1080;
  const orientation =
    ctx.orientation ??
    (ctx.width !== undefined && ctx.height !== undefined
      ? width > height
        ? 'landscape'
        : 'portrait'
      : 'portrait');
  const colorScheme = ctx.prefersColorScheme ?? 'light';
  const mediaType = (ctx.mediaType ?? 'screen').toLowerCase();
  return {
    width,
    height,
    orientation,
    colorScheme,
    mediaType,
    key: `${width}x${height}|${orientation}|${colorScheme}|${mediaType}`,
  };
}

/** Canonical cache key for a `HostMediaQueryContext`. */
export function resolveHostMediaContextKey(ctx: HostMediaQueryContext = {}): string {
  return resolveHostMediaContext(ctx).key;
}

/** Return memoized host media-query cache statistics (`hits`, `misses`, `size`). */
export function getHostMediaQueryCacheStats(): { hits: number; misses: number; size: number } {
  return {
    hits: hostMediaCacheHits,
    misses: hostMediaCacheMisses,
    size: hostMediaQueryCache.size,
  };
}

/** Clear memoized host media-query results and reset cache counters. */
export function clearHostMediaQueryCache(): void {
  hostMediaQueryCache.clear();
  hostMediaCacheHits = 0;
  hostMediaCacheMisses = 0;
}

function parseHostMediaLength(raw: string): number | null {
  const trimmed = raw.trim().toLowerCase();
  if (trimmed.endsWith('rem') || trimmed.endsWith('em')) {
    const n = Number.parseFloat(trimmed.replace(/(rem|em)$/, ''));
    return Number.isFinite(n) ? n * 16 : null;
  }
  const n = Number.parseFloat(trimmed.replace(/(dip|px|dp)$/, ''));
  return Number.isFinite(n) ? n : null;
}

function matchSingleHostMediaQuery(query: string, ctx: ResolvedHostMediaContext): boolean {
  let trimmed = query.trim().toLowerCase();
  if (!trimmed) return true;

  let negated = false;
  if (trimmed.startsWith('not ')) {
    negated = true;
    trimmed = trimmed.slice(4).trim();
  } else if (trimmed.startsWith('only ')) {
    trimmed = trimmed.slice(5).trim();
  }

  const clauses = trimmed.split(/\s+and\s+/i);
  let matched = true;

  for (const rawClause of clauses) {
    const clause = rawClause.trim();
    if (!clause) continue;
    if (clause.startsWith('(') && clause.endsWith(')')) {
      const inner = clause.slice(1, -1).trim();
      const colonIdx = inner.indexOf(':');
      if (colonIdx === -1) {
        matched = false;
        break;
      }
      const feature = inner.slice(0, colonIdx).trim();
      const val = inner.slice(colonIdx + 1).trim();
      switch (feature) {
        case 'width': {
          const target = parseHostMediaLength(val);
          if (target === null || ctx.width !== target) matched = false;
          break;
        }
        case 'min-width': {
          const target = parseHostMediaLength(val);
          if (target === null || ctx.width < target) matched = false;
          break;
        }
        case 'max-width': {
          const target = parseHostMediaLength(val);
          if (target === null || ctx.width > target) matched = false;
          break;
        }
        case 'height': {
          const target = parseHostMediaLength(val);
          if (target === null || ctx.height !== target) matched = false;
          break;
        }
        case 'min-height': {
          const target = parseHostMediaLength(val);
          if (target === null || ctx.height < target) matched = false;
          break;
        }
        case 'max-height': {
          const target = parseHostMediaLength(val);
          if (target === null || ctx.height > target) matched = false;
          break;
        }
        case 'orientation': {
          if (ctx.orientation !== val) matched = false;
          break;
        }
        case 'prefers-color-scheme': {
          if (ctx.colorScheme !== val) matched = false;
          break;
        }
        default:
          matched = false;
          break;
      }
      if (!matched) break;
    } else if (clause !== 'all' && clause !== ctx.mediaType) {
      matched = false;
      break;
    }
  }

  return negated ? !matched : matched;
}

/** Evaluate `@media` query condition(s) against `ctx` with memoized caching. */
export function matchHostMediaQuery(
  mediaQueries: string | readonly string[] | undefined,
  ctx: HostMediaQueryContext = {},
): boolean {
  if (!mediaQueries) return true;
  if (typeof mediaQueries !== 'string' && mediaQueries.length === 0) {
    return true;
  }
  const resolved = resolveHostMediaContext(ctx);
  const queryKey =
    typeof mediaQueries === 'string' ? mediaQueries : mediaQueries.join('\u0001');
  const cacheKey = `${resolved.key}\u0000${queryKey}`;
  const cached = hostMediaQueryCache.get(cacheKey);
  if (cached !== undefined) {
    hostMediaCacheHits++;
    return cached;
  }

  hostMediaCacheMisses++;
  const result =
    typeof mediaQueries === 'string'
      ? splitTopLevelCommas(mediaQueries).some((part) => matchSingleHostMediaQuery(part, resolved))
      : mediaQueries.every((q) =>
          splitTopLevelCommas(q).some((part) => matchSingleHostMediaQuery(part, resolved)),
        );

  if (hostMediaQueryCache.size >= HOST_MEDIA_CACHE_MAX) {
    hostMediaQueryCache.clear();
  }
  hostMediaQueryCache.set(cacheKey, result);
  return result;
}
