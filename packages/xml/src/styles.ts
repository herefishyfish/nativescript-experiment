/**
 * Zero-DOM CSS stylesheet compiler, variable resolver, and selector matcher
 * for `@ns-experiment/xml`.
 *
 * Supports:
 * - `:root { --token: value; }` CSS custom properties + `var(--token, fallback)`
 * - `:host` / `:host(.class)` component host rules
 * - `#id` selectors (`#submit`, `Button#submit`)
 * - Tag selectors (`Label`, `Button`, `div`), class selectors (`.card`),
 *   compound selectors (`Label.cell.cell-dark`), and descendant / direct-child
 *   selectors (`.card .title`, `.nav-row > .nav-title`)
 * - Inline `style="..."` parsing with CSS variable resolution
 */

export interface SelectorPart {
  readonly tag: string | null;
  readonly id: string | null;
  readonly classes: readonly string[];
  readonly isHost: boolean;
  readonly directChild: boolean;
}

export interface CompiledCssRule {
  /** Selector chain from ancestor -> target (last item is the target element). */
  readonly chain: readonly SelectorPart[];
  readonly declarations: readonly (readonly [string, string])[];
  readonly specificity: number;
  readonly order: number;
}

export interface CompiledStylesheet {
  readonly rules: readonly CompiledCssRule[];
  readonly variables: ReadonlyMap<string, string>;
  readonly hasDescendantRules: boolean;
}

export interface StyledElementLike {
  readonly tag: string;
  readonly elementId?: string | null | undefined;
  readonly classes: ReadonlySet<string>;
  readonly parent: StyledElementLike | null;
  readonly isComponentHost: boolean;
}

const COMMENT_RE = /\/\*[\s\S]*?\*\//g;

const globalStylesheets: CompiledStylesheet[] = [];
const globalVariables = new Map<string, string>();

function flattenStyles(input: string | readonly unknown[]): string[] {
  if (typeof input === 'string') return [input];
  const out: string[] = [];
  for (const item of input) {
    if (typeof item === 'string') {
      out.push(item);
    } else if (Array.isArray(item)) {
      out.push(...flattenStyles(item));
    }
  }
  return out;
}

function parseSimpleSelector(raw: string, directChild: boolean): SelectorPart | null {
  const cleaned = raw.trim();
  if (!cleaned) return null;

  if (cleaned === ':host' || cleaned.startsWith(':host(')) {
    const inner =
      cleaned.startsWith(':host(') && cleaned.endsWith(')')
        ? cleaned.slice(6, -1).trim()
        : '';
    const classes: string[] = [];
    let id: string | null = null;
    if (inner) {
      for (const m of inner.matchAll(/([.#])([a-zA-Z0-9_-]+)/g)) {
        if (m[1] === '.' && m[2]) classes.push(m[2]);
        else if (m[1] === '#' && m[2]) id = m[2];
      }
    }
    return { tag: null, id, classes, isHost: true, directChild };
  }

  // Strip pseudo-classes/pseudo-elements like :active, :hover, :first-child
  const withoutPseudo = cleaned.replace(/:[a-zA-Z0-9_-]+(?:\([^)]*\))?/g, '').trim();
  if (!withoutPseudo || withoutPseudo === '*') {
    return null;
  }

  let tag: string | null = null;
  let id: string | null = null;
  const classes: string[] = [];

  const firstMarker = withoutPseudo.search(/[.#]/);
  if (firstMarker === -1) {
    tag = withoutPseudo.toLowerCase();
  } else {
    if (firstMarker > 0) {
      tag = withoutPseudo.slice(0, firstMarker).toLowerCase();
    }
    for (const m of withoutPseudo.slice(firstMarker).matchAll(/([.#])([a-zA-Z0-9_-]+)/g)) {
      if (m[1] === '.' && m[2]) {
        classes.push(m[2]);
      } else if (m[1] === '#' && m[2]) {
        id = m[2];
      }
    }
  }

  if (!tag && !id && classes.length === 0) return null;
  return { tag, id, classes, isHost: false, directChild };
}

function parseSelectorChain(
  rawSelector: string,
): { chain: SelectorPart[]; specificity: number } | null {
  const normalized = rawSelector.replace(/\s*>\s*/g, ' > ').trim();
  if (!normalized || normalized.startsWith('@')) return null;

  const tokens = normalized.split(/\s+/).filter(Boolean);
  const chain: SelectorPart[] = [];
  let nextDirectChild = false;

  for (const tok of tokens) {
    if (tok === '>') {
      nextDirectChild = true;
      continue;
    }
    const part = parseSimpleSelector(tok, nextDirectChild);
    nextDirectChild = false;
    if (!part) return null;
    chain.push(part);
  }

  if (chain.length === 0) return null;

  let specificity = 0;
  for (const part of chain) {
    if (part.id !== null) specificity += 10000;
    if (part.isHost) specificity += 100;
    specificity += part.classes.length * 100;
    if (part.tag !== null) specificity += 1;
  }
  return { chain, specificity };
}

function findMatchingParen(input: string, openIndex: number): number {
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
    if (ch === 34 || ch === 39) {
      quote = ch;
    } else if (ch === 40 /* ( */) {
      depth++;
    } else if (ch === 41 /* ) */) {
      depth--;
      if (depth === 0) return i;
    }
  }
  return -1;
}

function splitTopLevelComma(input: string): [string, string | null] {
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
    else if (ch === 44 /* , */ && parenDepth === 0) {
      return [input.slice(0, i), input.slice(i + 1)];
    }
  }
  return [input, null];
}

export function resolveCssVars(
  rawValue: string,
  localVars?: ReadonlyMap<string, string>,
): string {
  if (!rawValue.includes('var(')) return rawValue;
  let current = rawValue;

  for (let depth = 0; depth < 6 && current.includes('var('); depth++) {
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
      const resolved = localVars?.get(varName) ?? globalVariables.get(varName);
      if (resolved !== undefined) {
        out += resolved;
      } else if (fallbackRaw !== null) {
        out += fallbackRaw.trim();
      }
      changed = true;
      cursor = closeIdx + 1;
    }

    current = out;
    if (!changed) break;
  }

  return current.trim();
}

function splitDeclarations(bodyText: string): Array<[string, string]> {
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
    if (prop && val) {
      result.push([prop, val]);
    }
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
    else if (ch === 59 /* ; */ && parenDepth === 0) {
      pushSlice(i);
      start = i + 1;
    }
  }
  if (start < bodyText.length) {
    pushSlice(bodyText.length);
  }
  return result;
}

/**
 * Parses an inline `style="..."` string into a map of property -> resolved value.
 */
export function parseInlineStyle(
  raw: string,
  localVars?: ReadonlyMap<string, string>,
): Map<string, string> {
  const out = new Map<string, string>();
  if (!raw) return out;
  for (const [prop, val] of splitDeclarations(raw)) {
    if (prop.startsWith('--')) continue;
    const resolved = resolveCssVars(val, localVars);
    if (resolved) {
      out.set(prop, resolved);
    }
  }
  return out;
}

/**
 * Compiles one or more CSS strings into a fast lookup `CompiledStylesheet`.
 */
export function compileStylesheet(
  styles: string | readonly (string | unknown[])[],
): CompiledStylesheet {
  const rawSources = flattenStyles(styles);
  const variables = new Map<string, string>();
  const pendingRules: Array<{
    chain: SelectorPart[];
    specificity: number;
    order: number;
    rawDecls: Array<[string, string]>;
  }> = [];

  let order = 0;

  for (const source of rawSources) {
    const css = source.replace(COMMENT_RE, '');
    const len = css.length;
    let i = 0;

    while (i < len) {
      const openBrace = css.indexOf('{', i);
      if (openBrace === -1) break;
      const selectorText = css.slice(i, openBrace).trim();

      let depth = 1;
      let j = openBrace + 1;
      while (j < len && depth > 0) {
        const ch = css.charCodeAt(j);
        if (ch === 123 /* { */) depth++;
        else if (ch === 125 /* } */) depth--;
        j++;
      }
      const bodyText = css.slice(openBrace + 1, j - 1);
      i = j;

      if (!selectorText || selectorText.startsWith('@')) {
        continue;
      }

      const rawDecls: Array<[string, string]> = [];
      for (const [prop, val] of splitDeclarations(bodyText)) {
        if (prop.startsWith('--')) {
          variables.set(prop, val);
        } else {
          rawDecls.push([prop, val]);
        }
      }

      if (rawDecls.length === 0) continue;

      for (const rawSel of selectorText.split(',')) {
        const trimmed = rawSel.trim();
        if (!trimmed || trimmed === ':root') continue;
        const parsed = parseSelectorChain(trimmed);
        if (!parsed) continue;
        pendingRules.push({
          chain: parsed.chain,
          specificity: parsed.specificity,
          order: order++,
          rawDecls,
        });
      }
    }
  }

  let hasDescendantRules = false;
  const rules: CompiledCssRule[] = pendingRules.map((r) => {
    if (r.chain.length > 1) {
      hasDescendantRules = true;
    }
    const resolvedDecls: Array<readonly [string, string]> = [];
    for (const [prop, val] of r.rawDecls) {
      const resolved = resolveCssVars(val, variables);
      if (resolved) {
        resolvedDecls.push([prop, resolved]);
      }
    }
    return {
      chain: r.chain,
      declarations: resolvedDecls,
      specificity: r.specificity,
      order: r.order,
    };
  });

  return { rules, variables, hasDescendantRules };
}

/** Register global CSS (e.g. `app.css` / shared theme tokens) matched by all templates. */
export function registerGlobalStyles(css: string): CompiledStylesheet {
  const compiled = compileStylesheet(css);
  for (const [k, v] of compiled.variables) {
    globalVariables.set(k, v);
  }
  globalStylesheets.push(compiled);
  return compiled;
}

/** Clear registered global stylesheets (useful in isolated tests). */
export function clearGlobalStyles(): void {
  globalStylesheets.length = 0;
  globalVariables.clear();
}

export function getGlobalStylesheets(): readonly CompiledStylesheet[] {
  return globalStylesheets;
}

function matchesPart(el: StyledElementLike, part: SelectorPart): boolean {
  if (part.isHost && !el.isComponentHost) {
    return false;
  }
  if (part.tag !== null && el.tag.toLowerCase() !== part.tag) {
    return false;
  }
  if (part.id !== null && el.elementId !== part.id) {
    return false;
  }
  for (const cls of part.classes) {
    if (!el.classes.has(cls)) {
      return false;
    }
  }
  return true;
}

function matchesChain(el: StyledElementLike, chain: readonly SelectorPart[]): boolean {
  const lastIdx = chain.length - 1;
  const targetPart = chain[lastIdx];
  if (!targetPart || !matchesPart(el, targetPart)) {
    return false;
  }
  if (lastIdx === 0) {
    return true;
  }

  let cursor: StyledElementLike | null = el.parent;
  let partIdx = lastIdx - 1;
  let requireDirect = targetPart.directChild;

  while (partIdx >= 0) {
    const part = chain[partIdx]!;
    if (!cursor) return false;
    if (requireDirect) {
      if (!matchesPart(cursor, part)) return false;
      requireDirect = part.directChild;
      cursor = cursor.parent;
      partIdx--;
    } else {
      let matched = false;
      while (cursor) {
        if (matchesPart(cursor, part)) {
          matched = true;
          requireDirect = part.directChild;
          cursor = cursor.parent;
          break;
        }
        cursor = cursor.parent;
      }
      if (!matched) return false;
      partIdx--;
    }
  }

  return true;
}

/**
 * Matches all applicable CSS rules from global + component stylesheets against `el`,
 * sorted by CSS specificity then sheet/declaration order.
 */
export function matchElementStyles(
  el: StyledElementLike,
  componentSheet: CompiledStylesheet | null = null,
): Map<string, string> {
  const matched: Array<{ rule: CompiledCssRule; sheetRank: number }> = [];

  for (let sIdx = 0; sIdx < globalStylesheets.length; sIdx++) {
    const sheet = globalStylesheets[sIdx]!;
    for (const rule of sheet.rules) {
      if (matchesChain(el, rule.chain)) {
        matched.push({ rule, sheetRank: sIdx });
      }
    }
  }

  if (componentSheet) {
    const compRank = globalStylesheets.length + 1;
    for (const rule of componentSheet.rules) {
      if (matchesChain(el, rule.chain)) {
        matched.push({ rule, sheetRank: compRank });
      }
    }
  }

  if (matched.length === 0) {
    return new Map();
  }

  matched.sort((a, b) => {
    if (a.rule.specificity !== b.rule.specificity) {
      return a.rule.specificity - b.rule.specificity;
    }
    if (a.sheetRank !== b.sheetRank) {
      return a.sheetRank - b.sheetRank;
    }
    return a.rule.order - b.rule.order;
  });

  const resolved = new Map<string, string>();
  for (const { rule } of matched) {
    for (const [prop, val] of rule.declarations) {
      resolved.set(prop, val);
    }
  }
  return resolved;
}
