/**
 * W3C `@media` and `@container` query parser, evaluator, and reactive viewport/container-size
 * context engine for `@ns-experiment/compat`.
 *
 * Supports:
 * - `@media`: `(min-width)`, `(max-width)`, `(width)`, `(min-height)`, `(max-height)`, `(height)`,
 *   Media Queries Level 4 range syntax (`(width >= 600px)`, `(400px <= width <= 900px)`),
 *   `(prefers-color-scheme: dark|light)`, `(orientation: landscape|portrait)`,
 *   `(prefers-reduced-motion: reduce|no-preference)`, `(aspect-ratio)`, `and`, `not`, `only`,
 *   comma-separated OR lists.
 * - `@container`: `container-type: inline-size | size | normal`, `container-name`, `container`
 *   shorthand, named & unnamed `@container [name] (min-width: ...)`, `(max-width: ...)`,
 *   `(min-height: ...)`, `(max-height: ...)`, `(min-inline-size: ...)`, `(max-inline-size: ...)`,
 *   `(min-block-size: ...)`, `(max-block-size: ...)`, `(orientation: ...)`, `(aspect-ratio: ...)`,
 *   range syntax, `and`, `or`, `not`, nested parentheses, and stylesheet flattening so `@container`
 *   rules parse cleanly alongside `@media` and `@layer`.
 * - Reactive hooks: `setCssMediaContext`, `updateContainerMetrics`, `onCssMediaContextChange`,
 *   `onContainerMetricsChange`.
 *
 * Zero import side effects.
 */

import type { ViewBase } from '../view.js';
import {
  clearMediaQueryCache,
  matchMediaQuery,
  resolveMediaContextKey,
  setDefaultMediaQueryContextProvider,
  splitTopLevel,
  type MediaQueryContext,
} from './parser.js';

/* ============================================================================
 * Reactive `@media` Context & Enhanced Evaluator
 * ============================================================================ */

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

const COMPARE_OPS: Readonly<Record<string, (a: number, b: number) => boolean>> = Object.freeze({
  '<': (a, b) => a < b,
  '>': (a, b) => a > b,
  '<=': (a, b) => a <= b,
  '>=': (a, b) => a >= b,
  '=': (a, b) => a === b,
});

const FLIPPED_OPS: Readonly<Record<string, string>> = Object.freeze({
  '<': '>',
  '>': '<',
  '<=': '>=',
  '>=': '<=',
  '=': '=',
});

const RANGE_SPLIT_RE = /(<=|>=|<|>|=)/;
const ADVANCED_MEDIA_RE = /(?:prefers-reduced-motion|aspect-ratio|<=|>=|<|>|\bnot\s*\()/i;

function parseLengthPx(raw: string, fontSize = 16): number | null {
  const trimmed = raw.trim().toLowerCase();
  const match = /^([+-]?(?:\d+\.?\d*|\.\d+))(px|dp|dip|em|rem|pt)?$/.exec(trimmed);
  if (!match) return null;
  const num = Number.parseFloat(match[1]!);
  if (!Number.isFinite(num)) return null;
  const unit = match[2] ?? 'px';
  switch (unit) {
    case 'em':
    case 'rem':
      return num * fontSize;
    case 'pt':
      return num * (96 / 72);
    default:
      return num;
  }
}

function parseAspectRatio(raw: string): number | null {
  const match = /^([+-]?(?:\d+\.?\d*|\.\d+))(?:\s*\/\s*([+-]?(?:\d+\.?\d*|\.\d+)))?$/.exec(
    raw.trim(),
  );
  if (!match) return null;
  const num = Number.parseFloat(match[1]!);
  const den = match[2] ? Number.parseFloat(match[2]) : 1;
  if (!Number.isFinite(num) || !Number.isFinite(den) || den === 0) return null;
  return num / den;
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

function closingParen(text: string, open: number): number {
  let depth = 0;
  for (let i = open; i < text.length; i++) {
    if (text[i] === '(') depth++;
    else if (text[i] === ')' && --depth === 0) return i;
  }
  return -1;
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

/* ============================================================================
 * CSS `@container` Queries (Parser, Metrics Store, Ancestor Resolution, Flattener)
 * ============================================================================ */

export type ContainerType = 'normal' | 'inline-size' | 'size';

export type ContainerFeature =
  | 'width'
  | 'height'
  | 'inline-size'
  | 'block-size'
  | 'aspect-ratio'
  | 'orientation';

export interface ContainerMetrics {
  readonly width: number;
  readonly height: number;
  readonly inlineSize?: number | undefined;
  readonly blockSize?: number | undefined;
  readonly fontSize?: number | undefined;
}

export interface ResolvedContainerMetrics {
  readonly width: number;
  readonly height: number;
  readonly inlineSize: number;
  readonly blockSize: number;
  readonly fontSize: number;
}

export interface ContainerConfig {
  readonly type: ContainerType;
  readonly names: readonly string[];
}

export interface ParsedContainerQuery {
  readonly raw: string;
  readonly name: string | null;
  readonly features: ReadonlySet<ContainerFeature>;
  evaluate(metrics: ResolvedContainerMetrics): boolean | undefined;
}

type ContainerTest = (metrics: ResolvedContainerMetrics) => boolean | undefined;

const CONTAINER_FEATURE_RE = /^(width|height|inline-size|block-size|aspect-ratio|orientation)$/;
const CONTAINER_BLOCK_FEATURES = new Set<ContainerFeature>([
  'height',
  'block-size',
  'aspect-ratio',
  'orientation',
]);
const NESTED_CONDITION_RE = /^\s*(\(|not\b|(?!calc|min|max|clamp)[\w-]+\()/i;

function measureContainerFeature(
  feature: ContainerFeature,
  m: ResolvedContainerMetrics,
): number {
  switch (feature) {
    case 'width':
      return m.width;
    case 'height':
      return m.height;
    case 'inline-size':
      return m.inlineSize;
    case 'block-size':
      return m.blockSize;
    case 'aspect-ratio':
      return m.height > 0 ? m.width / m.height : 0;
    default:
      return 0;
  }
}

function makeContainerComparison(
  feature: ContainerFeature,
  op: string,
  valText: string,
): ContainerTest {
  const cmp = COMPARE_OPS[op];
  if (!cmp) return () => undefined;
  return (metrics) => {
    const target =
      feature === 'aspect-ratio'
        ? parseAspectRatio(valText)
        : parseLengthPx(valText, metrics.fontSize);
    if (target === null) return undefined;
    return cmp(measureContainerFeature(feature, metrics), target);
  };
}

function combineAnd(tests: ContainerTest[]): ContainerTest {
  return (metrics) => {
    let result: boolean | undefined = true;
    for (const test of tests) {
      const next = test(metrics);
      if (next === false) return false;
      if (next === undefined) result = undefined;
    }
    return result;
  };
}

function combineOr(tests: ContainerTest[]): ContainerTest {
  return (metrics) => {
    let result: boolean | undefined = false;
    for (const test of tests) {
      const next = test(metrics);
      if (next === true) return true;
      if (next === undefined) result = undefined;
    }
    return result;
  };
}

function parseContainerFeatureTest(
  text: string,
  features: Set<ContainerFeature>,
): ContainerTest | null {
  const use = (name: string): ContainerFeature | null => {
    const f = name.trim().toLowerCase();
    if (!CONTAINER_FEATURE_RE.test(f)) return null;
    features.add(f as ContainerFeature);
    return f as ContainerFeature;
  };

  const colon = text.indexOf(':');
  if (colon > 0) {
    const value = text.slice(colon + 1).trim();
    const m = /^\s*(min-|max-)?(.*)$/i.exec(text.slice(0, colon));
    const limit = m?.[1]?.toLowerCase();
    const feature = use(m?.[2] ?? '');
    if (!feature) return null;
    if (feature === 'orientation') {
      const expected = value.toLowerCase();
      return (size) => (size.width > size.height ? 'landscape' : 'portrait') === expected;
    }
    const op = limit === 'min-' ? '>=' : limit === 'max-' ? '<=' : '=';
    return makeContainerComparison(feature, op, value);
  }

  const parts = text
    .split(RANGE_SPLIT_RE)
    .map((p) => p.trim())
    .filter(Boolean);

  if (parts.length === 1) {
    const feature = use(parts[0]!);
    if (!feature) return null;
    return feature === 'orientation'
      ? () => true
      : (size) => measureContainerFeature(feature, size) !== 0;
  }

  if (parts.length === 3) {
    const [left, op, right] = parts as [string, string, string];
    const fLeft = use(left);
    if (fLeft) return makeContainerComparison(fLeft, op, right);
    const fRight = use(right);
    if (fRight) return makeContainerComparison(fRight, FLIPPED_OPS[op] ?? op, left);
    return null;
  }

  if (parts.length === 5) {
    const [v1, op1, featName, op2, v2] = parts as [string, string, string, string, string];
    const feature = use(featName);
    if (!feature) return null;
    return combineAnd([
      makeContainerComparison(feature, FLIPPED_OPS[op1] ?? op1, v1),
      makeContainerComparison(feature, op2, v2),
    ]);
  }

  return null;
}

const UNKNOWN_CONTAINER_TEST: ContainerTest = () => undefined;

function parseContainerCondition(
  text: string,
  features: Set<ContainerFeature>,
): ContainerTest | null {
  let rest = text.trim();
  const negated = /^not(?=[\s(])/i.test(rest);
  if (negated) rest = rest.slice(3).trim();

  const tests: ContainerTest[] = [];
  let joiner: string | null = null;

  while (rest) {
    const open = rest.indexOf('(');
    const close = open < 0 ? -1 : closingParen(rest, open);
    if (close < 0) return null;
    const inside = rest.slice(open + 1, close);
    const test =
      open > 0
        ? UNKNOWN_CONTAINER_TEST
        : NESTED_CONDITION_RE.test(inside)
          ? parseContainerCondition(inside, features)
          : (parseContainerFeatureTest(inside, features) ?? UNKNOWN_CONTAINER_TEST);
    if (!test) return null;
    tests.push(test);
    rest = rest.slice(close + 1).trim();
    if (!rest) break;
    const next = /^(and|or)(?=[\s(])/i.exec(rest)?.[1]?.toLowerCase();
    if (!next || negated || (joiner && joiner !== next)) return null;
    joiner = next;
    rest = rest.slice(next.length).trim();
    if (!rest) return null;
  }

  if (tests.length === 0) return null;
  if (negated) {
    return (metrics) => {
      const r = tests[0]!(metrics);
      return r === undefined ? undefined : !r;
    };
  }
  return joiner === 'or' ? combineOr(tests) : combineAnd(tests);
}

const parsedContainerQueryCache = new Map<string, ParsedContainerQuery | null>();

/** Parse an `@container` query prelude (e.g. `card (min-width: 400px)` or `(width >= 300px)`). */
export function parseContainerQuery(text: string): ParsedContainerQuery | null {
  const key = text.trim();
  if (!key) return null;
  if (parsedContainerQueryCache.has(key)) {
    return parsedContainerQueryCache.get(key) ?? null;
  }

  const nameMatch = /^\s*(?!not[\s(]|not$)([\w-]+)(?![\w-]*\()/i.exec(key);
  const name = nameMatch?.[1] ?? null;
  const features = new Set<ContainerFeature>();
  const condition = name ? key.slice(key.indexOf(name) + name.length).trim() : key;

  let result: ParsedContainerQuery | null = null;
  if (name && !condition) {
    result = { raw: key, name, features, evaluate: () => true };
  } else {
    const test = parseContainerCondition(condition, features);
    if (test) {
      result = { raw: key, name, features, evaluate: test };
    }
  }

  if (parsedContainerQueryCache.size >= 512) {
    parsedContainerQueryCache.clear();
  }
  parsedContainerQueryCache.set(key, result);
  return result;
}

/* ============================================================================
 * Per-View Container Config & Metrics Registry
 * ============================================================================ */

const viewContainerConfigs = new WeakMap<ViewBase, ContainerConfig>();
const viewContainerMetrics = new WeakMap<ViewBase, ResolvedContainerMetrics>();
const containerMetricsListeners = new Set<(view: ViewBase) => void>();
let containerMetricsVersion = 0;

/** Monotonic version incremented whenever any container metrics or container config change. */
export function getContainerMetricsVersion(): number {
  return containerMetricsVersion;
}

/** Configure `container-type` and/or `container-name` on `view`. */
export function setContainerConfig(
  view: ViewBase,
  config: { type?: ContainerType | undefined; name?: string | readonly string[] | undefined },
): void {
  const prev = viewContainerConfigs.get(view) ?? { type: 'normal' as ContainerType, names: [] };
  const nextType = config.type ?? prev.type;
  let nextNames: readonly string[] = prev.names;
  if (config.name !== undefined) {
    if (Array.isArray(config.name)) {
      nextNames = config.name.map((n) => n.trim()).filter((n) => n && n.toLowerCase() !== 'none');
    } else {
      const str = String(config.name).trim();
      nextNames =
        !str || str.toLowerCase() === 'none'
          ? []
          : str.split(/\s+/).filter((n) => n && n.toLowerCase() !== 'none');
    }
  }

  const sameNames =
    prev.names.length === nextNames.length && prev.names.every((n, idx) => n === nextNames[idx]);
  if (prev.type === nextType && sameNames) {
    return;
  }

  viewContainerConfigs.set(view, { type: nextType, names: nextNames });
  containerMetricsVersion++;
}

/** Parse CSS `container` shorthand (`<name> / <type>` or `<name>`). */
export function parseContainerShorthand(value: string): {
  names: string[];
  type: ContainerType;
} {
  const slashIdx = value.indexOf('/');
  const rawNames = (slashIdx === -1 ? value : value.slice(0, slashIdx)).trim();
  const rawType = (slashIdx === -1 ? 'normal' : value.slice(slashIdx + 1)).trim().toLowerCase();
  const type: ContainerType =
    rawType === 'size' || rawType === 'inline-size' ? rawType : 'normal';
  const names =
    !rawNames || rawNames.toLowerCase() === 'none'
      ? []
      : rawNames.split(/\s+/).filter((n) => n && n.toLowerCase() !== 'none');
  return { names, type };
}

/** Read effective container configuration (`container-type`, `container-name`) on `view`. */
export function getContainerConfig(view: ViewBase): ContainerConfig {
  const explicit = viewContainerConfigs.get(view);
  const style = (view as unknown as {
    style?: { containerType?: string; containerName?: string };
  }).style;

  const styleType = style?.containerType;
  const rawType =
    styleType && styleType !== 'normal' ? styleType : (explicit?.type ?? 'normal');
  const type: ContainerType =
    rawType === 'size' || rawType === 'inline-size' ? rawType : 'normal';

  let names: readonly string[];
  if (
    style?.containerName !== undefined &&
    style.containerName !== 'none' &&
    style.containerName !== ''
  ) {
    names = String(style.containerName)
      .trim()
      .split(/\s+/)
      .filter((n) => n && n.toLowerCase() !== 'none');
  } else {
    names = explicit?.names ?? [];
  }

  return { type, names };
}

/** Read container metrics for `view` (explicitly updated via `updateContainerMetrics`, or layout bounds). */
export function getContainerMetrics(view: ViewBase): ResolvedContainerMetrics | undefined {
  const stored = viewContainerMetrics.get(view);
  if (stored) return stored;

  // Fallback to ViewBase's layout bounds if laid out (`getActualSize` or `_measuredWidth` / `width`)
  const v = view as unknown as {
    getActualSize?: () => { width: number; height: number };
    _currentWidth?: number;
    _currentHeight?: number;
    fontSize?: number;
  };
  let w = 0;
  let h = 0;
  if (typeof v.getActualSize === 'function') {
    const size = v.getActualSize();
    if (size && Number.isFinite(size.width) && Number.isFinite(size.height)) {
      w = size.width;
      h = size.height;
    }
  }
  if (w === 0 && h === 0) {
    return undefined;
  }
  const fontSize = typeof v.fontSize === 'number' && Number.isFinite(v.fontSize) ? v.fontSize : 16;
  return { width: w, height: h, inlineSize: w, blockSize: h, fontSize };
}

/**
 * Update measured container dimensions on `view`, bump container metrics version,
 * notify listeners, and reactively re-apply the active `CssScope` on `view`'s subtree.
 */
export function updateContainerMetrics(
  view: ViewBase,
  metrics: ContainerMetrics | null,
  reapply = true,
): void {
  if (metrics === null) {
    if (!viewContainerMetrics.has(view)) return;
    viewContainerMetrics.delete(view);
  } else {
    const resolved: ResolvedContainerMetrics = {
      width: metrics.width,
      height: metrics.height,
      inlineSize: metrics.inlineSize ?? metrics.width,
      blockSize: metrics.blockSize ?? metrics.height,
      fontSize: metrics.fontSize ?? 16,
    };
    const prev = viewContainerMetrics.get(view);
    if (
      prev &&
      prev.width === resolved.width &&
      prev.height === resolved.height &&
      prev.inlineSize === resolved.inlineSize &&
      prev.blockSize === resolved.blockSize &&
      prev.fontSize === resolved.fontSize
    ) {
      return;
    }
    viewContainerMetrics.set(view, resolved);
  }

  containerMetricsVersion++;

  for (const listener of Array.from(containerMetricsListeners)) {
    try {
      listener(view);
    } catch {
      // Isolate listener errors
    }
  }

  if (reapply) {
    const activeScope = (
      view as unknown as {
        _activeCssScope?: { apply?: (v: ViewBase) => void };
        styleScope?: { apply?: (v: ViewBase) => void };
      }
    )._activeCssScope ?? (view as unknown as { styleScope?: { apply?: (v: ViewBase) => void } }).styleScope;
    if (activeScope && typeof activeScope.apply === 'function') {
      activeScope.apply(view);
    }
  }
}

/** Subscribe to reactive container metrics updates; returns an unsubscribe function. */
export function onContainerMetricsChange(listener: (view: ViewBase) => void): () => void {
  containerMetricsListeners.add(listener);
  return () => {
    containerMetricsListeners.delete(listener);
  };
}

function ancestorAnswersTo(
  ancestor: ViewBase,
  name: string | null,
  features: ReadonlySet<ContainerFeature>,
): boolean {
  const { type, names } = getContainerConfig(ancestor);
  if (name !== null && !names.includes(name)) {
    return false;
  }
  if (features.size === 0) {
    return name !== null ? true : type !== 'normal';
  }
  if (type === 'size') {
    return true;
  }
  if (type === 'inline-size') {
    for (const f of features) {
      if (CONTAINER_BLOCK_FEATURES.has(f)) {
        return false;
      }
    }
    return true;
  }
  return false;
}

/** Find the nearest qualifying ancestor query container for `view` (strictly an ancestor per CSS Containment 3). */
export function findQueryContainer(
  view: ViewBase,
  name: string | null,
  features: ReadonlySet<ContainerFeature>,
): ViewBase | null {
  let cursor = view.parent;
  while (cursor) {
    if (ancestorAnswersTo(cursor, name, features)) {
      return cursor;
    }
    cursor = cursor.parent;
  }
  return null;
}

/** Evaluate a single `@container` query for `view` against its nearest qualifying ancestor container. */
export function matchesContainerQuery(
  view: ViewBase,
  query: string | ParsedContainerQuery,
): boolean {
  const parsed = typeof query === 'string' ? parseContainerQuery(query) : query;
  if (!parsed) return false;
  const container = findQueryContainer(view, parsed.name, parsed.features);
  if (!container) return false;
  if (parsed.features.size === 0) {
    return parsed.evaluate({ width: 0, height: 0, inlineSize: 0, blockSize: 0, fontSize: 16 }) === true;
  }
  const metrics = getContainerMetrics(container);
  if (!metrics) return false;
  return parsed.evaluate(metrics) === true;
}

/** Evaluate an array of nested `@container` queries (all must hold). */
export function matchesContainerQueries(
  view: ViewBase,
  queries: readonly (string | ParsedContainerQuery)[],
): boolean {
  for (let i = 0; i < queries.length; i++) {
    if (!matchesContainerQuery(view, queries[i]!)) {
      return false;
    }
  }
  return true;
}

/* ============================================================================
 * `@container` Block Flattening (bridges `@container` cleanly into `parseCss`)
 * ============================================================================ */

export const CONTAINER_QUERY_MARKER = '--__ns-container-query__';

function skipCssToken(css: string, i: number): number {
  const ch = css[i];
  if (ch === '\\') return i + 2;
  if (ch === '/' && css[i + 1] === '*') {
    const end = css.indexOf('*/', i + 2);
    return end < 0 ? css.length : end + 2;
  }
  if (ch !== '"' && ch !== "'") return i;
  for (let j = i + 1; j < css.length; j++) {
    if (css[j] === '\\') j++;
    else if (css[j] === ch) return j + 1;
  }
  return css.length;
}

interface CssStatement {
  text?: string;
  head?: string;
  body?: string;
}

function splitCssStatements(css: string): CssStatement[] {
  const out: CssStatement[] = [];
  let start = 0;
  let round = 0;
  for (let i = 0; i < css.length; ) {
    const next = skipCssToken(css, i);
    if (next !== i) {
      i = next;
      continue;
    }
    const ch = css[i];
    if (ch === '(' || ch === '[') round++;
    else if (ch === ')' || ch === ']') round = Math.max(0, round - 1);
    else if (ch === ';' && round <= 0) {
      out.push({ text: css.slice(start, i + 1) });
      start = i + 1;
    } else if (ch === '{') {
      let depth = 1;
      let end = i + 1;
      while (end < css.length && depth > 0) {
        const after = skipCssToken(css, end);
        if (after !== end) {
          end = after;
          continue;
        }
        if (css[end] === '{') depth++;
        else if (css[end] === '}') depth--;
        end++;
      }
      out.push({
        head: css.slice(start, i),
        body: css.slice(i + 1, depth ? end : end - 1),
      });
      start = i = end;
      round = 0;
      continue;
    }
    i++;
  }
  if (start < css.length) out.push({ text: css.slice(start) });
  return out;
}

const stripInlineComments = (text: string) => text.replace(/\/\*[^]*?\*\//g, ' ');
const atRuleName = (head: string) =>
  (/^\s*@([\w-]+)/.exec(stripInlineComments(head)) ?? [])[1]?.toLowerCase();
const containerQueryArg = (head: string) =>
  stripInlineComments(head)
    .replace(/^\s*@container\b/i, '')
    .replace(/\s+/g, ' ')
    .trim();

function formatMarkers(queries: readonly string[]): string {
  if (queries.length === 0) return '';
  return `${CONTAINER_QUERY_MARKER}: ${queries.join(' \u001f ')}; `;
}

function flattenStyleRule(head: string, body: string, queries: readonly string[]): string {
  let own = '';
  let nested = '';
  for (const stmt of splitCssStatements(body)) {
    if (stmt.text !== undefined) {
      own += stmt.text;
    } else if (stmt.head !== undefined && stmt.body !== undefined) {
      if (atRuleName(stmt.head) === 'container') {
        nested += flattenStyleRule(head.trim(), stmt.body, [
          ...queries,
          containerQueryArg(stmt.head),
        ]);
      } else {
        own += `${stmt.head}{${flattenBlock(stmt.body, [])}}`;
      }
    }
  }
  return `${head}{ ${formatMarkers(queries)}${own.trim()} }${nested ? `\n${nested}` : ''}`;
}

function flattenBlock(css: string, queries: readonly string[]): string {
  let out = '';
  for (const stmt of splitCssStatements(css)) {
    if (stmt.text !== undefined) {
      out += stmt.text;
      continue;
    }
    if (stmt.head === undefined || stmt.body === undefined) continue;
    const at = atRuleName(stmt.head);
    if (at === 'container') {
      out += flattenBlock(stmt.body, [...queries, containerQueryArg(stmt.head)]);
    } else if (at === 'media' || at === 'supports' || at === 'layer' || at === 'document') {
      out += `${stmt.head}{${flattenBlock(stmt.body, queries)}}`;
    } else if (at) {
      out += `${stmt.head}{${stmt.body}}`;
    } else {
      out += flattenStyleRule(stmt.head, stmt.body, queries);
    }
  }
  return out;
}

/**
 * Flatten `@container` blocks in a CSS stylesheet into standard rules annotated with
 * `CONTAINER_QUERY_MARKER` so `parseCss` preserves every rule inside `@container`
 * (including nested `@container` and `@container` inside `@media`/`@layer`).
 */
export function flattenContainerRules(css: string): string {
  if (!css || !/@container\b/i.test(css)) {
    return css;
  }
  return flattenBlock(css, []);
}
