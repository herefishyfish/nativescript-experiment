/**
 * Reactive `@media` context store and Media Queries Level 4 evaluator.
 */

import {
  clearMediaQueryCache,
  matchMediaQuery,
  resolveMediaContextKey,
  setDefaultMediaQueryContextProvider,
  splitTopLevel,
  type MediaQueryContext,
} from '../parser.js';
import {
  COMPARE_OPS,
  FLIPPED_OPS,
  RANGE_SPLIT_RE,
  closingParen,
  parseAspectRatio,
  parseLengthPx,
} from './units.js';

export interface CssMediaContext extends MediaQueryContext {
  /** User reduced-motion preference (`'no-preference'` or `'reduce'`). */
  prefersReducedMotion?: 'reduce' | 'no-preference' | undefined;
  /** Root font size in px for `em`/`rem` media query lengths (default `16`). */
  fontSize?: number | undefined;
}

export interface ResolvedCssMediaContext {
  readonly width: number;
  readonly height: number;
  readonly orientation: 'portrait' | 'landscape';
  readonly prefersColorScheme: 'light' | 'dark';
  readonly prefersReducedMotion: 'reduce' | 'no-preference';
  readonly mediaType: string;
  readonly fontSize: number;
}

export type CssMediaContextListener = (ctx: ResolvedCssMediaContext) => void;

let globalMediaContext: CssMediaContext | null = null;
let mediaContextVersion = 0;
const mediaContextListeners = new Set<CssMediaContextListener>();

const ADVANCED_MEDIA_RE = /(?:prefers-reduced-motion|aspect-ratio|<=|>=|<|>|\bnot\s*\()/i;

/** Monotonic version incremented whenever `setCssMediaContext` changes. */
export function getCssMediaContextVersion(): number {
  return mediaContextVersion;
}

/** Resolve the current effective `@media` context (merging optional per-call overrides). */
export function getCssMediaContext(override?: Partial<CssMediaContext>): ResolvedCssMediaContext {
  const width = override?.width ?? globalMediaContext?.width ?? 1920;
  const height = override?.height ?? globalMediaContext?.height ?? 1080;
  const rawOrientation =
    override?.orientation ??
    globalMediaContext?.orientation ??
    (override?.width !== undefined && override?.height !== undefined
      ? width > height
        ? 'landscape'
        : 'portrait'
      : globalMediaContext?.width !== undefined && globalMediaContext?.height !== undefined
        ? width > height
          ? 'landscape'
          : 'portrait'
        : 'portrait');
  const orientation: 'portrait' | 'landscape' =
    rawOrientation === 'landscape' ? 'landscape' : 'portrait';
  const prefersColorScheme: 'light' | 'dark' =
    override?.prefersColorScheme ?? globalMediaContext?.prefersColorScheme ?? 'light';
  const prefersReducedMotion: 'reduce' | 'no-preference' =
    override?.prefersReducedMotion ?? globalMediaContext?.prefersReducedMotion ?? 'no-preference';
  const mediaType = (override?.mediaType ?? globalMediaContext?.mediaType ?? 'screen').toLowerCase();
  const fontSize = override?.fontSize ?? globalMediaContext?.fontSize ?? 16;

  return {
    width,
    height,
    orientation,
    prefersColorScheme,
    prefersReducedMotion,
    mediaType,
    fontSize,
  };
}

/**
 * Update the global reactive CSS `@media` context (viewport width/height, orientation,
 * `prefers-color-scheme`, `prefers-reduced-motion`, mediaType) and notify listeners.
 * Pass `null` to reset to defaults.
 */
export function setCssMediaContext(ctx: Partial<CssMediaContext> | null): void {
  if (ctx === null) {
    globalMediaContext = null;
    mediaContextVersion++;
    setDefaultMediaQueryContextProvider(null);
    clearMediaQueryCache();
  } else {
    globalMediaContext = {
      ...(globalMediaContext ?? {}),
      ...ctx,
    };
    mediaContextVersion++;
    const snapshot = getCssMediaContext();
    setDefaultMediaQueryContextProvider(() => ({
      width: snapshot.width,
      height: snapshot.height,
      orientation: snapshot.orientation,
      prefersColorScheme: snapshot.prefersColorScheme,
      mediaType: snapshot.mediaType,
    }));
    clearMediaQueryCache();
  }

  const effective = getCssMediaContext();
  for (const listener of Array.from(mediaContextListeners)) {
    try {
      listener(effective);
    } catch {
      // Isolate listener errors
    }
  }
}

/** Subscribe to reactive `@media` context updates; returns an unsubscribe function. */
export function onCssMediaContextChange(listener: CssMediaContextListener): () => void {
  mediaContextListeners.add(listener);
  return () => {
    mediaContextListeners.delete(listener);
  };
}

/** Canonical cache key combining parser media context key + reduced-motion + version. */
export function getEffectiveMediaContextKey(override?: Partial<CssMediaContext>): string {
  const baseKey = resolveMediaContextKey(override);
  const reduced =
    override?.prefersReducedMotion ?? globalMediaContext?.prefersReducedMotion ?? 'no-preference';
  return `${baseKey}|rm=${reduced}|mv=${mediaContextVersion}`;
}

function measureMediaFeature(feature: string, ctx: ResolvedCssMediaContext): number | null {
  switch (feature) {
    case 'width':
      return ctx.width;
    case 'height':
      return ctx.height;
    case 'aspect-ratio':
      return ctx.height > 0 ? ctx.width / ctx.height : 0;
    default:
      return null;
  }
}

function evaluateMediaFeatureClause(inner: string, ctx: ResolvedCssMediaContext): boolean {
  const trimmed = inner.trim().toLowerCase();
  if (!trimmed) return false;

  const colonIdx = trimmed.indexOf(':');
  if (colonIdx !== -1) {
    const rawName = trimmed.slice(0, colonIdx).trim();
    const rawVal = trimmed.slice(colonIdx + 1).trim();

    if (rawName === 'prefers-color-scheme') {
      return ctx.prefersColorScheme === rawVal;
    }
    if (rawName === 'prefers-reduced-motion') {
      return ctx.prefersReducedMotion === rawVal;
    }
    if (rawName === 'orientation') {
      return ctx.orientation === rawVal;
    }

    const prefixMatch = /^(min-|max-)?(width|height|aspect-ratio)$/.exec(rawName);
    if (!prefixMatch) return false;
    const prefix = prefixMatch[1];
    const baseFeature = prefixMatch[2]!;
    const actual = measureMediaFeature(baseFeature, ctx);
    if (actual === null) return false;
    const target =
      baseFeature === 'aspect-ratio'
        ? parseAspectRatio(rawVal)
        : parseLengthPx(rawVal, ctx.fontSize);
    if (target === null) return false;
    if (prefix === 'min-') return actual >= target;
    if (prefix === 'max-') return actual <= target;
    return actual === target;
  }

  // Range syntax: `(width >= 600px)` or `(400px <= width <= 900px)`
  const parts = trimmed
    .split(RANGE_SPLIT_RE)
    .map((p) => p.trim())
    .filter(Boolean);

  if (parts.length === 1) {
    // Boolean feature test
    if (trimmed === 'prefers-reduced-motion') {
      return ctx.prefersReducedMotion === 'reduce';
    }
    if (trimmed === 'prefers-color-scheme' || trimmed === 'orientation') {
      return true;
    }
    const val = measureMediaFeature(trimmed, ctx);
    return val !== null && val > 0;
  }

  const evalComparison = (feat: string, op: string, valText: string): boolean => {
    const actual = measureMediaFeature(feat, ctx);
    if (actual === null) return false;
    const target =
      feat === 'aspect-ratio' ? parseAspectRatio(valText) : parseLengthPx(valText, ctx.fontSize);
    if (target === null) return false;
    const fn = COMPARE_OPS[op];
    return fn ? fn(actual, target) : false;
  };

  if (parts.length === 3) {
    const [left, op, right] = parts as [string, string, string];
    if (measureMediaFeature(left, ctx) !== null) {
      return evalComparison(left, op, right);
    }
    if (measureMediaFeature(right, ctx) !== null) {
      return evalComparison(right, FLIPPED_OPS[op] ?? op, left);
    }
    return false;
  }

  if (parts.length === 5) {
    const [v1, op1, feat, op2, v2] = parts as [string, string, string, string, string];
    if (measureMediaFeature(feat, ctx) === null) return false;
    return (
      evalComparison(feat, FLIPPED_OPS[op1] ?? op1, v1) && evalComparison(feat, op2, v2)
    );
  }

  return false;
}

function evaluateSingleMediaQuery(query: string, ctx: ResolvedCssMediaContext): boolean {
  let rest = query.trim().toLowerCase();
  if (!rest) return true;

  let negateAll = false;
  if (/^not\s+/.test(rest)) {
    negateAll = true;
    rest = rest.slice(4).trim();
  } else if (/^only\s+/.test(rest)) {
    rest = rest.slice(5).trim();
  }

  // Split by top-level `and`
  const clauses: string[] = [];
  let i = 0;
  let depth = 0;
  let start = 0;
  while (i < rest.length) {
    const ch = rest[i]!;
    if (ch === '(') depth++;
    else if (ch === ')' && depth > 0) depth--;
    else if (depth === 0 && /^\s+and(?:\s+|\()/i.test(rest.slice(i))) {
      clauses.push(rest.slice(start, i).trim());
      const m = /^\s+and\s*/i.exec(rest.slice(i))!;
      i += m[0].length;
      start = i;
      continue;
    }
    i++;
  }
  clauses.push(rest.slice(start).trim());

  let matched = true;
  for (const rawClause of clauses) {
    const clause = rawClause.trim();
    if (!clause) continue;
    if (clause.startsWith('(') && closingParen(clause, 0) === clause.length - 1) {
      const inner = clause.slice(1, -1).trim();
      if (!evaluateMediaFeatureClause(inner, ctx)) {
        matched = false;
        break;
      }
    } else if (/^not\s*\(/.test(clause)) {
      const openIdx = clause.indexOf('(');
      const closeIdx = closingParen(clause, openIdx);
      if (closeIdx !== clause.length - 1) {
        matched = false;
        break;
      }
      const inner = clause.slice(openIdx + 1, closeIdx).trim();
      if (evaluateMediaFeatureClause(inner, ctx)) {
        matched = false;
        break;
      }
    } else {
      if (clause !== 'all' && clause !== ctx.mediaType) {
        matched = false;
        break;
      }
    }
  }

  return negateAll ? !matched : matched;
}

/**
 * Evaluate a CSS `@media` query string (or nested array of media queries) against `ctx`
 * (falling back to the global reactive context set by `setCssMediaContext`).
 */
export function evaluateMediaQuery(
  mediaQuery: string | readonly string[] | undefined,
  ctx?: Partial<CssMediaContext>,
): boolean {
  if (!mediaQuery) return true;

  // Delegate standard queries with no global override to `parser.ts` so `setDefaultMediaQueryContextProvider`
  // and `getMediaQueryCacheStats()` remain 100% unified with existing compat tests.
  const queryList = Array.isArray(mediaQuery)
    ? (mediaQuery as readonly string[])
    : [mediaQuery as string];
  const needsAdvanced =
    globalMediaContext !== null ||
    ctx?.prefersReducedMotion !== undefined ||
    ctx?.fontSize !== undefined ||
    queryList.some((q) => ADVANCED_MEDIA_RE.test(q));

  if (!needsAdvanced) {
    return matchMediaQuery(mediaQuery, ctx);
  }

  const resolved = getCssMediaContext(ctx);
  return queryList.every((q) =>
    splitTopLevel(q, ',').some((item) => evaluateSingleMediaQuery(item, resolved)),
  );
}
