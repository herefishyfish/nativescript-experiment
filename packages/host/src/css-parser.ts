export type CssSpecificity = readonly [ids: number, classes: number, tags: number];

export interface HostMediaQueryContext {
  readonly width?: number | undefined;
  readonly height?: number | undefined;
  readonly orientation?: 'portrait' | 'landscape' | 'unknown' | undefined;
  readonly prefersColorScheme?: 'light' | 'dark' | undefined;
  readonly mediaType?: string | undefined;
}

export interface SelectorPart {
  readonly tag: string | null;
  readonly id: string | null;
  readonly classes: readonly string[];
  readonly scopeAttrs: readonly string[];
  readonly isHost: boolean;
  readonly isRoot?: boolean | undefined;
  readonly directChild: boolean;
}

export interface RootVariableEntry {
  readonly name: string;
  readonly value: string;
  readonly important: boolean;
  readonly layer?: readonly string[] | undefined;
  readonly layerOrder: number;
  readonly mediaQueries?: readonly string[] | undefined;
  readonly order: number;
}

export interface CompiledCssRule {
  /** Selector chain from ancestor -> target (last item is the target element). */
  readonly chain: readonly SelectorPart[];
  /** Normal (non-`!important`) declarations. */
  readonly declarations: readonly (readonly [string, string])[];
  /** `!important` declarations (with `!important` stripped from values). */
  readonly importantDeclarations?: readonly (readonly [string, string])[] | undefined;
  /** Non-`:root` normal custom properties scoped to elements matching this rule. */
  readonly customProperties: readonly (readonly [string, string])[];
  /** Non-`:root` `!important` custom properties scoped to elements matching this rule. */
  readonly importantCustomProperties?: readonly (readonly [string, string])[] | undefined;
  /** Hierarchical CSS `@layer` path segments, or `undefined` when unlayered. */
  readonly layer?: readonly string[] | undefined;
  /** Resolved CSS Cascade Level 5 layer rank within this stylesheet (`Infinity` when unlayered). */
  readonly layerOrder?: number | undefined;
  /** Enclosing `@media` query conditions, if any. */
  readonly mediaQueries?: readonly string[] | undefined;
  readonly specificity: CssSpecificity;
  readonly order: number;
}

export interface CompiledStylesheet {
  readonly rules: readonly CompiledCssRule[];
  /** Custom properties declared inside unconditional `:root` blocks (resolved in cascade order). */
  readonly rootVariables: ReadonlyMap<string, string>;
  /** Alias of `rootVariables` for backwards-compatible consumers. */
  readonly variables: ReadonlyMap<string, string>;
  readonly hasDescendantRules: boolean;
  /** Ordered `@layer` paths declared in this stylesheet (statements + blocks). */
  readonly layerDeclarations?: readonly (readonly string[])[] | undefined;
  /** Raw `:root` variable declarations (preserving layer, importance, and `@media`). */
  readonly rootVariableEntries?: readonly RootVariableEntry[] | undefined;
  readonly hasLayers?: boolean | undefined;
  readonly hasMediaQueries?: boolean | undefined;
}

export interface StyledElementLike {
  readonly tag: string;
  readonly elementId?: string | null | undefined;
  readonly idAttr?: string | null | undefined;
  readonly classes: ReadonlySet<string>;
  readonly scopeIds?: ReadonlySet<string> | undefined;
  readonly parent: StyledElementLike | null;
  readonly isComponentHost?: boolean | undefined;
  readonly isRoot?: boolean | undefined;
}

export interface CompileStylesheetOptions {
  /**
   * Predicate selecting which `[attr]` attribute selectors are captured into
   * `SelectorPart.scopeAttrs` and matched against `el.scopeIds`.
   * Defaults to matching Vue SFC scope attributes (`data-v-*`).
   */
  readonly isScopeAttr?: ((attrName: string) => boolean) | undefined;
  /**
   * When true (default), strips Angular emulated encapsulation attributes
   * (`[_ngcontent-*]`) and maps `[_nghost-*]` to `isHost: true`.
   */
  readonly stripAngularEncapsulation?: boolean | undefined;
}

const COMMENT_RE = /\/\*[\s\S]*?\*\//g;
const NG_CONTENT_RE = /\[_ngcontent-[^\]]*\]/g;
const NG_HOST_RE = /\[_nghost-[^\]]*\]/g;
const NG_VAR_PREFIX_RE = /--%[a-zA-Z0-9_-]+%/g;
const ATTR_SELECTOR_RE = /\[([^\]]+)\]/g;
const DEEP_PSEUDO_RE = /:{1,2}(?:v-)?deep\(/g;
const IMPORTANT_SUFFIX_RE = /\s*!important\s*$/i;
const DEFAULT_SCOPE_ATTR = (attr: string): boolean => attr.startsWith('data-v-');

export const EMPTY_STYLESHEET: CompiledStylesheet = Object.freeze({
  rules: Object.freeze([]),
  rootVariables: new Map<string, string>(),
  variables: new Map<string, string>(),
  hasDescendantRules: false,
  layerDeclarations: Object.freeze([]),
  rootVariableEntries: Object.freeze([]),
  hasLayers: false,
  hasMediaQueries: false,
});

/** Canonical key for a hierarchical CSS `@layer` path. */
export function hostLayerPathKey(path: readonly string[]): string {
  return path.join('\u0000');
}

interface HostLayerTreeNode {
  pathKey: string;
  children: HostLayerTreeNode[];
  childMap: Map<string, HostLayerTreeNode>;
}

/**
 * Compute CSS Cascade Level 5 post-order layer ranks from ordered `@layer` declarations.
 * Lower rank = lower normal priority, higher `!important` priority.
 * Unlayered rules use `Number.POSITIVE_INFINITY`.
 */
export function computeHostLayerRanks(
  layerDeclarations: readonly (readonly string[])[],
): Map<string, number> {
  const root: HostLayerTreeNode = {
    pathKey: '',
    children: [],
    childMap: new Map<string, HostLayerTreeNode>(),
  };

  for (const path of layerDeclarations) {
    if (!path || path.length === 0) continue;
    let current = root;
    const prefix: string[] = [];
    for (const rawSeg of path) {
      const seg = rawSeg.trim();
      if (!seg) continue;
      prefix.push(seg);
      let child = current.childMap.get(seg);
      if (!child) {
        child = {
          pathKey: hostLayerPathKey(prefix),
          children: [],
          childMap: new Map<string, HostLayerTreeNode>(),
        };
        current.childMap.set(seg, child);
        current.children.push(child);
      }
      current = child;
    }
  }

  const ranks = new Map<string, number>();
  let nextRank = 0;
  const visit = (node: HostLayerTreeNode): void => {
    for (const child of node.children) {
      visit(child);
    }
    if (node !== root) {
      ranks.set(node.pathKey, nextRank++);
    }
  };
  visit(root);
  return ranks;
}

export interface CascadeSortableRule {
  readonly layerRank: number;
  readonly specificity: CssSpecificity;
  readonly sheetRank: number;
  readonly order: number;
}

/**
 * Compare two rules in CSS Cascade Level 5 order (ascending, last-write-wins).
 * When `important` is `true`, cascade layer order is reversed while specificity & source order remain ascending.
 */
export function compareHostCascadeOrder(
  a: CascadeSortableRule,
  b: CascadeSortableRule,
  important = false,
): number {
  if (a.layerRank !== b.layerRank) {
    if (important) {
      return a.layerRank > b.layerRank ? -1 : 1;
    }
    return a.layerRank < b.layerRank ? -1 : 1;
  }
  const specDiff = compareSpecificity(a.specificity, b.specificity);
  if (specDiff !== 0) return specDiff;
  if (a.sheetRank !== b.sheetRank) return a.sheetRank - b.sheetRank;
  return a.order - b.order;
}

/* ============================================================================
 * Host `@media` Query Evaluator + Memoization Cache
 * ============================================================================ */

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
  if (!mediaQueries || (Array.isArray(mediaQueries) && mediaQueries.length === 0)) {
    return true;
  }
  const resolved = resolveHostMediaContext(ctx);
  const queryKey = Array.isArray(mediaQueries)
    ? (mediaQueries as readonly string[]).join('\u0001')
    : (mediaQueries as string);
  const cacheKey = `${resolved.key}\u0000${queryKey}`;
  const cached = hostMediaQueryCache.get(cacheKey);
  if (cached !== undefined) {
    hostMediaCacheHits++;
    return cached;
  }

  hostMediaCacheMisses++;
  let result: boolean;
  if (Array.isArray(mediaQueries)) {
    result = (mediaQueries as readonly string[]).every((q) =>
      splitTopLevelCommas(q).some((part) => matchSingleHostMediaQuery(part, resolved)),
    );
  } else {
    result = splitTopLevelCommas(mediaQueries as string).some((part) =>
      matchSingleHostMediaQuery(part, resolved),
    );
  }

  if (hostMediaQueryCache.size >= HOST_MEDIA_CACHE_MAX) {
    hostMediaQueryCache.clear();
  }
  hostMediaQueryCache.set(cacheKey, result);
  return result;
}

/** Compares two CSS specificity tuples `[ids, classes, tags]`. */
export function compareSpecificity(a: CssSpecificity, b: CssSpecificity): number {
  if (a[0] !== b[0]) return a[0] - b[0];
  if (a[1] !== b[1]) return a[1] - b[1];
  return a[2] - b[2];
}

/** Finds the matching `)` for the `(` at `openIndex`, respecting quotes and nested parens. */
export function findMatchingParen(input: string, openIndex: number): number {
  let depth = 1;
  let quote: number | null = null;
  for (let i = openIndex + 1; i < input.length; i++) {
    const ch = input.charCodeAt(i);
    if (quote !== null) {
      if (ch === 92) {
        i++;
        continue;
      }
      if (ch === quote) quote = null;
      continue;
    }
    if (ch === 34 || ch === 39) quote = ch;
    else if (ch === 40) depth++;
    else if (ch === 41) {
      depth--;
      if (depth === 0) return i;
    }
  }
  return -1;
}

/** Splits `input` at the first top-level comma (depth 0, outside quotes). */
export function splitTopLevelComma(input: string): [string, string | null] {
  let parenDepth = 0;
  let quote: number | null = null;
  for (let i = 0; i < input.length; i++) {
    const ch = input.charCodeAt(i);
    if (quote !== null) {
      if (ch === 92) {
        i++;
        continue;
      }
      if (ch === quote) quote = null;
      continue;
    }
    if (ch === 34 || ch === 39) quote = ch;
    else if (ch === 40) parenDepth++;
    else if (ch === 41 && parenDepth > 0) parenDepth--;
    else if (ch === 44 && parenDepth === 0) {
      return [input.slice(0, i), input.slice(i + 1)];
    }
  }
  return [input, null];
}

/** Splits `input` at all top-level commas (depth 0, outside quotes/brackets). */
export function splitTopLevelCommas(input: string): string[] {
  const out: string[] = [];
  let start = 0;
  let parenDepth = 0;
  let bracketDepth = 0;
  let quote: number | null = null;

  for (let i = 0; i < input.length; i++) {
    const ch = input.charCodeAt(i);
    if (quote !== null) {
      if (ch === 92) {
        i++;
        continue;
      }
      if (ch === quote) quote = null;
      continue;
    }
    if (ch === 34 || ch === 39) quote = ch;
    else if (ch === 40) parenDepth++;
    else if (ch === 41 && parenDepth > 0) parenDepth--;
    else if (ch === 91) bracketDepth++;
    else if (ch === 93 && bracketDepth > 0) bracketDepth--;
    else if (ch === 44 && parenDepth === 0 && bracketDepth === 0) {
      out.push(input.slice(start, i));
      start = i + 1;
    }
  }
  out.push(input.slice(start));
  return out;
}

/** Splits a CSS declaration block into `[property, value]` pairs, respecting parens and quotes. */
export function splitDeclarations(bodyText: string): Array<[string, string]> {
  const result: Array<[string, string]> = [];
  let start = 0;
  let parenDepth = 0;
  let quote: number | null = null;

  const pushSlice = (end: number): void => {
    const decl = bodyText.slice(start, end);
    const colon = decl.indexOf(':');
    if (colon === -1) return;
    const prop = decl.slice(0, colon).trim();
    const val = decl.slice(colon + 1).trim();
    if (prop && val) result.push([prop, val]);
  };

  for (let i = 0; i < bodyText.length; i++) {
    const ch = bodyText.charCodeAt(i);
    if (quote !== null) {
      if (ch === 92) {
        i++;
        continue;
      }
      if (ch === quote) quote = null;
      continue;
    }
    if (ch === 34 || ch === 39) quote = ch;
    else if (ch === 40) parenDepth++;
    else if (ch === 41 && parenDepth > 0) parenDepth--;
    else if (ch === 59 && parenDepth === 0) {
      pushSlice(i);
      start = i + 1;
    }
  }
  if (start < bodyText.length) pushSlice(bodyText.length);
  return result;
}

export function resolveCssVarsWithGlobal(
  rawValue: string,
  globalVariables: ReadonlyMap<string, string>,
  localVars?: ReadonlyMap<string, string>,
  extraVars?: ReadonlyMap<string, string>,
): string {
  if (!rawValue.includes('var(')) return rawValue;
  let current = rawValue;

  for (let depth = 0; depth < 8 && current.includes('var('); depth++) {
    let out = '';
    let cursor = 0;
    let changed = false;

    while (cursor < current.length) {
      const idx = current.indexOf('var(', cursor);
      if (idx === -1) {
        out += current.slice(cursor);
        break;
      }
      const closeIdx = findMatchingParen(current, idx + 3);
      if (closeIdx === -1) {
        out += current.slice(cursor);
        break;
      }
      out += current.slice(cursor, idx);
      const inner = current.slice(idx + 4, closeIdx);
      const [varNameRaw, fallbackRaw] = splitTopLevelComma(inner);
      const varName = varNameRaw.trim();
      const resolved =
        extraVars?.get(varName) ?? localVars?.get(varName) ?? globalVariables.get(varName);
      if (resolved !== undefined) out += resolved;
      else if (fallbackRaw !== null) out += fallbackRaw.trim();
      changed = true;
      cursor = closeIdx + 1;
    }

    current = out;
    if (!changed) break;
  }

  return current.trim();
}

function flattenStyles(input: string | readonly unknown[]): string[] {
  if (typeof input === 'string') return [input];
  const out: string[] = [];
  for (const item of input) {
    if (typeof item === 'string') out.push(item);
    else if (Array.isArray(item)) out.push(...flattenStyles(item));
  }
  return out;
}

function unwrapDeepPseudos(selector: string): string {
  if (!selector.includes('deep(')) return selector;
  let current = selector;
  let safety = 0;
  while (safety++ < 8) {
    DEEP_PSEUDO_RE.lastIndex = 0;
    const match = DEEP_PSEUDO_RE.exec(current);
    if (!match) break;
    const openIdx = match.index + match[0].length - 1;
    const closeIdx = findMatchingParen(current, openIdx);
    if (closeIdx === -1) break;
    const inner = current.slice(openIdx + 1, closeIdx).trim();
    current = `${current.slice(0, match.index)} ${inner} ${current.slice(closeIdx + 1)}`;
  }
  return current;
}

function extractScopeAttrs(
  raw: string,
  isScopeAttr: (attrName: string) => boolean,
  stripAngular: boolean,
): { rest: string; scopeAttrs: string[]; isNgHost: boolean; rejected: boolean } {
  const scopeAttrs: string[] = [];
  let isNgHost = false;
  let rejected = false;

  const rest = raw
    .replace(ATTR_SELECTOR_RE, (_full, innerRaw: string) => {
      const inner = innerRaw.trim();
      const eqIdx = inner.indexOf('=');
      const attrName = (eqIdx === -1 ? inner : inner.slice(0, eqIdx)).trim();
      if (!attrName) {
        rejected = true;
        return '';
      }
      if (isScopeAttr(attrName)) {
        if (!scopeAttrs.includes(attrName)) scopeAttrs.push(attrName);
        return '';
      }
      if (stripAngular && attrName.startsWith('_ngcontent-')) return '';
      if (stripAngular && attrName.startsWith('_nghost-')) {
        isNgHost = true;
        return '';
      }
      rejected = true;
      return '';
    })
    .trim();

  return { rest, scopeAttrs, isNgHost, rejected };
}

function parseSimpleSelector(
  raw: string,
  directChild: boolean,
  isScopeAttr: (attrName: string) => boolean,
  stripAngular: boolean,
): SelectorPart | null {
  let cleaned = raw.trim();
  if (!cleaned) return null;

  const attrInfo = extractScopeAttrs(cleaned, isScopeAttr, stripAngular);
  if (attrInfo.rejected) return null;
  cleaned = attrInfo.rest;
  const scopeAttrs = attrInfo.scopeAttrs;
  let isHost = attrInfo.isNgHost;
  let isRoot = false;

  if (cleaned.startsWith(':root')) {
    const afterRoot = cleaned.slice(5);
    if (
      afterRoot === '' ||
      afterRoot.startsWith('.') ||
      afterRoot.startsWith('#') ||
      afterRoot.startsWith('[')
    ) {
      isRoot = true;
      cleaned = afterRoot;
    } else {
      return null;
    }
  } else if (cleaned.startsWith(':host')) {
    if (cleaned === ':host') {
      isHost = true;
      cleaned = '';
    } else if (cleaned.startsWith(':host(')) {
      const closeIdx = findMatchingParen(cleaned, 5);
      if (closeIdx === -1) return null;
      const inner = cleaned.slice(6, closeIdx).trim();
      const trailing = cleaned.slice(closeIdx + 1).trim();
      if (trailing.includes(':') || inner.includes(':')) return null;
      const innerAttrs = extractScopeAttrs(inner, isScopeAttr, stripAngular);
      if (innerAttrs.rejected) return null;
      for (const s of innerAttrs.scopeAttrs) {
        if (!scopeAttrs.includes(s)) scopeAttrs.push(s);
      }
      isHost = true;
      cleaned = `${innerAttrs.rest}${trailing}`;
    } else {
      return null;
    }
  }

  // Drop unsupported pseudo-classes/elements (:hover, :active, :focus, :disabled, ::before, etc.)
  if (cleaned.includes(':')) return null;

  if (cleaned === '*') {
    return scopeAttrs.length > 0 || isHost || isRoot
      ? { tag: null, id: null, classes: [], scopeAttrs, isHost, ...(isRoot ? { isRoot: true } : {}), directChild }
      : null;
  }

  let tag: string | null = null;
  let id: string | null = null;
  const classes: string[] = [];

  if (cleaned.length > 0) {
    const firstMarker = cleaned.search(/[.#]/);
    if (firstMarker === -1) {
      if (!/^[a-zA-Z0-9_-]+$/.test(cleaned)) return null;
      tag = cleaned.toLowerCase();
    } else {
      if (firstMarker > 0) {
        const tagPart = cleaned.slice(0, firstMarker);
        if (!/^[a-zA-Z0-9_-]+$/.test(tagPart)) return null;
        tag = tagPart.toLowerCase();
      }
      const tail = cleaned.slice(firstMarker);
      let consumed = 0;
      for (const m of tail.matchAll(/([.#])([a-zA-Z0-9_-]+)/g)) {
        if (m.index !== consumed) return null;
        consumed += m[0].length;
        if (m[1] === '.' && m[2]) classes.push(m[2]);
        else if (m[1] === '#' && m[2]) id = m[2];
      }
      if (consumed !== tail.length) return null;
    }
  }

  if (!tag && !id && classes.length === 0 && scopeAttrs.length === 0 && !isHost && !isRoot) return null;
  return { tag, id, classes, scopeAttrs, isHost, ...(isRoot ? { isRoot: true } : {}), directChild };
}

function parseSelectorChain(
  rawSelector: string,
  isScopeAttr: (attrName: string) => boolean,
  stripAngular: boolean,
): { chain: SelectorPart[]; specificity: CssSpecificity } | null {
  const normalized = unwrapDeepPseudos(rawSelector).replace(/\s*>\s*/g, ' > ').trim();
  if (!normalized || normalized.startsWith('@') || /[+~]/.test(normalized)) return null;

  const tokens: string[] = [];
  let tokStart = 0;
  let parenDepth = 0;
  let bracketDepth = 0;
  for (let i = 0; i < normalized.length; i++) {
    const ch = normalized.charCodeAt(i);
    if (ch === 40) parenDepth++;
    else if (ch === 41 && parenDepth > 0) parenDepth--;
    else if (ch === 91) bracketDepth++;
    else if (ch === 93 && bracketDepth > 0) bracketDepth--;
    else if (ch <= 32 && parenDepth === 0 && bracketDepth === 0) {
      if (i > tokStart) tokens.push(normalized.slice(tokStart, i));
      tokStart = i + 1;
    }
  }
  if (tokStart < normalized.length) tokens.push(normalized.slice(tokStart));

  const chain: SelectorPart[] = [];
  let nextDirectChild = false;
  for (const tok of tokens) {
    if (tok === '>') {
      if (chain.length === 0 || nextDirectChild) return null;
      nextDirectChild = true;
      continue;
    }
    const part = parseSimpleSelector(tok, nextDirectChild, isScopeAttr, stripAngular);
    nextDirectChild = false;
    if (!part) return null;
    chain.push(part);
  }
  if (chain.length === 0 || nextDirectChild) return null;

  let ids = 0;
  let classes = 0;
  let tags = 0;
  for (const part of chain) {
    if (part.id !== null) ids += 1;
    if (part.isHost) classes += 1;
    if (part.isRoot) classes += 1;
    classes += part.classes.length + part.scopeAttrs.length;
    if (part.tag !== null) tags += 1;
  }
  return { chain, specificity: [ids, classes, tags] };
}

const compiledSheetCache = new Map<string, CompiledStylesheet>();

/** Clears the compiled stylesheet source-text cache (useful in isolated tests). */
export function clearStylesheetCache(): void {
  compiledSheetCache.clear();
}

function findMatchingBraceHost(input: string, openBraceIdx: number): number {
  let depth = 0;
  let quote: number | null = null;
  for (let i = openBraceIdx; i < input.length; i++) {
    const ch = input.charCodeAt(i);
    if (quote !== null) {
      if (ch === 92) {
        i++;
        continue;
      }
      if (ch === quote) quote = null;
      continue;
    }
    if (ch === 34 || ch === 39) quote = ch;
    else if (ch === 123) depth++;
    else if (ch === 125) {
      depth--;
      if (depth === 0) return i;
    }
  }
  return -1;
}

function splitLayerSegments(raw: string): string[] {
  return raw
    .split('.')
    .map((s) => s.trim())
    .filter(Boolean);
}

let nextHostAnonLayerId = 0;

/**
 * Compiles one or more CSS strings into a cached, lookup-optimized `CompiledStylesheet`
 * supporting CSS Cascade Level 5 `@layer`, `@media`, `!important`, and `:root`.
 */
export function compileStylesheet(
  styles: string | readonly (string | unknown[])[],
  options: CompileStylesheetOptions = {},
): CompiledStylesheet {
  const rawSources = flattenStyles(styles);
  if (rawSources.length === 0) return EMPTY_STYLESHEET;

  const isCustomOptions =
    options.isScopeAttr !== undefined || options.stripAngularEncapsulation === false;
  const cacheKey = isCustomOptions
    ? null
    : rawSources.length === 1
      ? rawSources[0]!
      : rawSources.join('\0');

  if (cacheKey !== null) {
    const cached = compiledSheetCache.get(cacheKey);
    if (cached) return cached;
  }

  const isScopeAttr = options.isScopeAttr ?? DEFAULT_SCOPE_ATTR;
  const stripAngular = options.stripAngularEncapsulation ?? true;

  const layerDeclarations: (readonly string[])[] = [];
  const rawRootVarEntries: Array<{
    name: string;
    value: string;
    important: boolean;
    layer?: readonly string[] | undefined;
    mediaQueries?: readonly string[] | undefined;
    order: number;
  }> = [];
  const rawRules: Array<{
    chain: readonly SelectorPart[];
    declarations: readonly (readonly [string, string])[];
    importantDeclarations: readonly (readonly [string, string])[];
    customProperties: readonly (readonly [string, string])[];
    importantCustomProperties: readonly (readonly [string, string])[];
    layer?: readonly string[] | undefined;
    mediaQueries?: readonly string[] | undefined;
    specificity: CssSpecificity;
    order: number;
  }> = [];
  let hasDescendantRules = false;
  let hasMediaQueries = false;
  let order = 0;

  const parseBlock = (
    blockSource: string,
    layerStack: readonly string[],
    mediaStack: readonly string[],
  ): void => {
    const len = blockSource.length;
    let i = 0;

    while (i < len) {
      while (i < len && (blockSource.charCodeAt(i) <= 32 || blockSource.charCodeAt(i) === 59)) {
        i++;
      }
      if (i >= len) break;

      if (blockSource.charCodeAt(i) === 64) {
        // At-rule: scan to top-level `{` or `;`
        let cursor = i + 1;
        let quote: number | null = null;
        let parenDepth = 0;
        let found: '{' | ';' | null = null;
        while (cursor < len) {
          const ch = blockSource.charCodeAt(cursor);
          if (quote !== null) {
            if (ch === 92) {
              cursor += 2;
              continue;
            }
            if (ch === quote) quote = null;
            cursor++;
            continue;
          }
          if (ch === 34 || ch === 39) quote = ch;
          else if (ch === 40) parenDepth++;
          else if (ch === 41 && parenDepth > 0) parenDepth--;
          else if (parenDepth === 0 && ch === 123) {
            found = '{';
            break;
          } else if (parenDepth === 0 && ch === 59) {
            found = ';';
            break;
          }
          cursor++;
        }

        const prelude = blockSource.slice(i + 1, cursor).trim();
        const firstSpace = prelude.search(/\s/);
        const atName = (firstSpace === -1 ? prelude : prelude.slice(0, firstSpace)).toLowerCase();
        const atArg = (firstSpace === -1 ? '' : prelude.slice(firstSpace + 1)).trim();

        if (found === ';') {
          if (atName === 'layer' && atArg) {
            for (const rawLayerName of splitTopLevelCommas(atArg)) {
              const segs = splitLayerSegments(rawLayerName);
              if (segs.length === 0) continue;
              layerDeclarations.push(layerStack.length > 0 ? [...layerStack, ...segs] : segs);
            }
          }
          i = cursor + 1;
          continue;
        }

        if (found === '{') {
          const closeIdx = findMatchingBraceHost(blockSource, cursor);
          if (closeIdx === -1) break;
          const innerBody = blockSource.slice(cursor + 1, closeIdx);
          if (atName === 'layer') {
            const segs = atArg
              ? splitLayerSegments(atArg)
              : [`\u0000anon:${nextHostAnonLayerId++}`];
            const nextLayer = layerStack.length > 0 ? [...layerStack, ...segs] : segs;
            if (nextLayer.length > 0) {
              layerDeclarations.push(nextLayer);
            }
            parseBlock(innerBody, nextLayer, mediaStack);
          } else if (atName === 'media' && atArg) {
            hasMediaQueries = true;
            parseBlock(innerBody, layerStack, [...mediaStack, atArg]);
          }
          i = closeIdx + 1;
          continue;
        }

        break;
      }

      // Style rule: scan selector list up to top-level `{`
      let openBrace = -1;
      let cursor = i;
      let quote: number | null = null;
      let parenDepth = 0;
      let bracketDepth = 0;
      while (cursor < len) {
        const ch = blockSource.charCodeAt(cursor);
        if (quote !== null) {
          if (ch === 92) {
            cursor += 2;
            continue;
          }
          if (ch === quote) quote = null;
          cursor++;
          continue;
        }
        if (ch === 34 || ch === 39) quote = ch;
        else if (ch === 40) parenDepth++;
        else if (ch === 41 && parenDepth > 0) parenDepth--;
        else if (ch === 91) bracketDepth++;
        else if (ch === 93 && bracketDepth > 0) bracketDepth--;
        else if (ch === 123 && parenDepth === 0 && bracketDepth === 0) {
          openBrace = cursor;
          break;
        }
        cursor++;
      }
      if (openBrace === -1) break;
      const closeBrace = findMatchingBraceHost(blockSource, openBrace);
      if (closeBrace === -1) break;

      const selectorText = blockSource.slice(i, openBrace).trim();
      const bodyText = blockSource.slice(openBrace + 1, closeBrace);
      i = closeBrace + 1;

      if (!selectorText) continue;

      const normalDecls: Array<readonly [string, string]> = [];
      const importantDecls: Array<readonly [string, string]> = [];
      const normalCustomProps: Array<readonly [string, string]> = [];
      const importantCustomProps: Array<readonly [string, string]> = [];

      for (const [prop, rawVal] of splitDeclarations(bodyText)) {
        const isImportant = IMPORTANT_SUFFIX_RE.test(rawVal);
        const cleanVal = isImportant ? rawVal.replace(IMPORTANT_SUFFIX_RE, '').trim() : rawVal;
        if (!cleanVal) continue;
        if (prop.startsWith('--')) {
          if (isImportant) importantCustomProps.push([prop, cleanVal]);
          else normalCustomProps.push([prop, cleanVal]);
        } else {
          if (isImportant) importantDecls.push([prop, cleanVal]);
          else normalDecls.push([prop, cleanVal]);
        }
      }

      if (
        normalDecls.length === 0 &&
        importantDecls.length === 0 &&
        normalCustomProps.length === 0 &&
        importantCustomProps.length === 0
      ) {
        continue;
      }

      const activeLayer = layerStack.length > 0 ? layerStack.slice() : undefined;
      const activeMedia = mediaStack.length > 0 ? mediaStack.slice() : undefined;

      for (const rawSel of splitTopLevelCommas(selectorText)) {
        const trimmed = rawSel.trim();
        if (!trimmed) continue;

        const normalizedRoot = stripAngular
          ? trimmed.replace(NG_CONTENT_RE, '').replace(NG_HOST_RE, '').trim()
          : trimmed;
        if (normalizedRoot === ':root') {
          const rootOrder = order++;
          for (const [k, v] of normalCustomProps) {
            rawRootVarEntries.push({
              name: k,
              value: v,
              important: false,
              layer: activeLayer,
              mediaQueries: activeMedia,
              order: rootOrder,
            });
          }
          for (const [k, v] of importantCustomProps) {
            rawRootVarEntries.push({
              name: k,
              value: v,
              important: true,
              layer: activeLayer,
              mediaQueries: activeMedia,
              order: rootOrder,
            });
          }
          // Emit a regular rule only if `:root` also declares non-custom properties
          if (normalDecls.length > 0 || importantDecls.length > 0) {
            const parsedRoot = parseSelectorChain(trimmed, isScopeAttr, stripAngular);
            if (parsedRoot) {
              rawRules.push({
                chain: parsedRoot.chain,
                declarations: normalDecls,
                importantDeclarations: importantDecls,
                customProperties: [],
                importantCustomProperties: [],
                layer: activeLayer,
                mediaQueries: activeMedia,
                specificity: parsedRoot.specificity,
                order: rootOrder,
              });
            }
          }
          continue;
        }

        const parsed = parseSelectorChain(trimmed, isScopeAttr, stripAngular);
        if (!parsed) continue;
        if (parsed.chain.length > 1) hasDescendantRules = true;
        rawRules.push({
          chain: parsed.chain,
          declarations: normalDecls,
          importantDeclarations: importantDecls,
          customProperties: normalCustomProps,
          importantCustomProperties: importantCustomProps,
          layer: activeLayer,
          mediaQueries: activeMedia,
          specificity: parsed.specificity,
          order: order++,
        });
      }
    }
  };

  for (const source of rawSources) {
    const cleanedSource = stripAngular
      ? source.replace(COMMENT_RE, '').replace(NG_VAR_PREFIX_RE, '--')
      : source.replace(COMMENT_RE, '');
    parseBlock(cleanedSource, [], []);
  }

  const hasLayers = layerDeclarations.length > 0;
  const layerRanks = hasLayers ? computeHostLayerRanks(layerDeclarations) : null;
  const resolveLayerOrder = (layer?: readonly string[]): number => {
    if (!layer || layer.length === 0 || !layerRanks) return Number.POSITIVE_INFINITY;
    return layerRanks.get(hostLayerPathKey(layer)) ?? Number.POSITIVE_INFINITY;
  };

  const rules: CompiledCssRule[] = rawRules.map((r) => ({
    chain: r.chain,
    declarations: r.declarations,
    ...(r.importantDeclarations.length > 0 ? { importantDeclarations: r.importantDeclarations } : {}),
    customProperties: r.customProperties,
    ...(r.importantCustomProperties.length > 0
      ? { importantCustomProperties: r.importantCustomProperties }
      : {}),
    ...(r.layer ? { layer: r.layer } : {}),
    layerOrder: resolveLayerOrder(r.layer),
    ...(r.mediaQueries ? { mediaQueries: r.mediaQueries } : {}),
    specificity: r.specificity,
    order: r.order,
  }));

  const rootVariableEntries: RootVariableEntry[] = rawRootVarEntries.map((entry) => ({
    name: entry.name,
    value: entry.value,
    important: entry.important,
    ...(entry.layer ? { layer: entry.layer } : {}),
    layerOrder: resolveLayerOrder(entry.layer),
    ...(entry.mediaQueries ? { mediaQueries: entry.mediaQueries } : {}),
    order: entry.order,
  }));

  // Resolve unconditional `:root` variables using CSS Cascade Level 5 ordering
  const rootVariables = new Map<string, string>();
  const unconditionalNormal = rootVariableEntries
    .filter((e) => !e.important && (!e.mediaQueries || e.mediaQueries.length === 0))
    .sort((a, b) =>
      a.layerOrder !== b.layerOrder
        ? a.layerOrder < b.layerOrder
          ? -1
          : 1
        : a.order - b.order,
    );
  for (const entry of unconditionalNormal) {
    rootVariables.set(entry.name, entry.value);
  }
  const unconditionalImportant = rootVariableEntries
    .filter((e) => e.important && (!e.mediaQueries || e.mediaQueries.length === 0))
    .sort((a, b) =>
      a.layerOrder !== b.layerOrder
        ? a.layerOrder > b.layerOrder
          ? -1
          : 1
        : a.order - b.order,
    );
  for (const entry of unconditionalImportant) {
    rootVariables.set(entry.name, entry.value);
  }

  const compiled: CompiledStylesheet = {
    rules,
    rootVariables,
    variables: rootVariables,
    hasDescendantRules,
    layerDeclarations,
    rootVariableEntries,
    hasLayers,
    hasMediaQueries,
  };
  if (cacheKey !== null) compiledSheetCache.set(cacheKey, compiled);
  return compiled;
}
