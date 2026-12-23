export type CssSpecificity = readonly [ids: number, classes: number, tags: number];

export interface SelectorPart {
  readonly tag: string | null;
  readonly id: string | null;
  readonly classes: readonly string[];
  readonly scopeAttrs: readonly string[];
  readonly isHost: boolean;
  readonly directChild: boolean;
}

export interface CompiledCssRule {
  /** Selector chain from ancestor -> target (last item is the target element). */
  readonly chain: readonly SelectorPart[];
  readonly declarations: readonly (readonly [string, string])[];
  /** Non-`:root` custom properties scoped to elements matching this rule. */
  readonly customProperties: readonly (readonly [string, string])[];
  readonly specificity: CssSpecificity;
  readonly order: number;
}

export interface CompiledStylesheet {
  readonly rules: readonly CompiledCssRule[];
  /** Custom properties declared exclusively inside `:root` blocks. */
  readonly rootVariables: ReadonlyMap<string, string>;
  /** Alias of `rootVariables` for backwards-compatible consumers. */
  readonly variables: ReadonlyMap<string, string>;
  readonly hasDescendantRules: boolean;
}

export interface StyledElementLike {
  readonly tag: string;
  readonly elementId?: string | null | undefined;
  readonly idAttr?: string | null | undefined;
  readonly classes: ReadonlySet<string>;
  readonly scopeIds?: ReadonlySet<string> | undefined;
  readonly parent: StyledElementLike | null;
  readonly isComponentHost?: boolean | undefined;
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
const DEFAULT_SCOPE_ATTR = (attr: string): boolean => attr.startsWith('data-v-');

export const EMPTY_STYLESHEET: CompiledStylesheet = Object.freeze({
  rules: Object.freeze([]),
  rootVariables: new Map<string, string>(),
  variables: new Map<string, string>(),
  hasDescendantRules: false,
});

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

  if (cleaned.startsWith(':host')) {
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
    return scopeAttrs.length > 0 || isHost
      ? { tag: null, id: null, classes: [], scopeAttrs, isHost, directChild }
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

  if (!tag && !id && classes.length === 0 && scopeAttrs.length === 0 && !isHost) return null;
  return { tag, id, classes, scopeAttrs, isHost, directChild };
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

/**
 * Compiles one or more CSS strings into a cached, lookup-optimized `CompiledStylesheet`.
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

  const rootVariables = new Map<string, string>();
  const rules: CompiledCssRule[] = [];
  let hasDescendantRules = false;
  let order = 0;

  for (const source of rawSources) {
    const cleanedSource = stripAngular
      ? source.replace(COMMENT_RE, '').replace(NG_VAR_PREFIX_RE, '--')
      : source.replace(COMMENT_RE, '');
    const len = cleanedSource.length;
    let i = 0;

    while (i < len) {
      const openBrace = cleanedSource.indexOf('{', i);
      if (openBrace === -1) break;
      const selectorText = cleanedSource.slice(i, openBrace).trim();

      let depth = 1;
      let j = openBrace + 1;
      while (j < len && depth > 0) {
        const ch = cleanedSource.charCodeAt(j);
        if (ch === 123) depth++;
        else if (ch === 125) depth--;
        j++;
      }
      const bodyText = cleanedSource.slice(openBrace + 1, j - 1);
      i = j;

      if (!selectorText || selectorText.startsWith('@')) continue;

      const rawDecls: Array<readonly [string, string]> = [];
      const customProps: Array<readonly [string, string]> = [];
      for (const [prop, val] of splitDeclarations(bodyText)) {
        if (prop.startsWith('--')) customProps.push([prop, val]);
        else rawDecls.push([prop, val]);
      }
      if (rawDecls.length === 0 && customProps.length === 0) continue;

      for (const rawSel of splitTopLevelCommas(selectorText)) {
        const trimmed = rawSel.trim();
        if (!trimmed) continue;

        const normalizedRoot = stripAngular
          ? trimmed.replace(NG_CONTENT_RE, '').replace(NG_HOST_RE, '').trim()
          : trimmed;
        if (normalizedRoot === ':root') {
          for (const [k, v] of customProps) rootVariables.set(k, v);
          continue;
        }

        const parsed = parseSelectorChain(trimmed, isScopeAttr, stripAngular);
        if (!parsed) continue;
        if (parsed.chain.length > 1) hasDescendantRules = true;
        rules.push({
          chain: parsed.chain,
          declarations: rawDecls,
          customProperties: customProps,
          specificity: parsed.specificity,
          order: order++,
        });
      }
    }
  }

  const compiled: CompiledStylesheet = {
    rules,
    rootVariables,
    variables: rootVariables,
    hasDescendantRules,
  };
  if (cacheKey !== null) compiledSheetCache.set(cacheKey, compiled);
  return compiled;
}
