/**
 * Lightweight zero-DOM CSS stylesheet compiler & selector matcher for
 * `@ns-experiment/angular` component `styleUrl` / `styles` and global stylesheets.
 *
 * Supports:
 * - `:root { --token: value; }` CSS custom properties + `var(--token, fallback)`
 * - `:host` component host rules
 * - Tag selectors (`main`, `div`, `span`, `button`), class selectors (`.card`),
 *   compound selectors (`div.cell.cell-dark`), and descendant/child selectors
 *   (`.cell-dark .cell-label`, `.nav-row > .nav-title`)
 * - Automatic stripping of Angular emulated encapsulation attributes
 *   (`[_ngcontent-%COMP%]`, `[_nghost-%COMP%]`)
 */

export interface SelectorPart {
  readonly tag: string | null;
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
  readonly classes: ReadonlySet<string>;
  readonly parent: StyledElementLike | null;
  readonly isComponentHost: boolean;
}

const COMMENT_RE = /\/\*[\s\S]*?\*\//g;
const NG_CONTENT_RE = /\[_ngcontent-[^\]]*\]/g;
const NG_HOST_RE = /\[_nghost-[^\]]*\]/g;
const NG_VAR_PREFIX_RE = /--%[a-zA-Z0-9_-]+%/g;
const VAR_RE = /var\(\s*(--[a-zA-Z0-9_%-]+)\s*(?:,\s*([^)]+))?\)/g;

const globalStylesheets: CompiledStylesheet[] = [];
const globalVariables = new Map<string, string>();

function flattenStyles(input: readonly unknown[]): string[] {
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
  const withoutContent = raw.replace(NG_CONTENT_RE, '').trim();
  if (!withoutContent) return null;

  if (NG_HOST_RE.test(withoutContent)) {
    NG_HOST_RE.lastIndex = 0;
    const rest = withoutContent.replace(NG_HOST_RE, '').trim();
    const classes: string[] = [];
    for (const m of rest.matchAll(/\.([a-zA-Z0-9_-]+)/g)) {
      if (m[1]) classes.push(m[1]);
    }
    return { tag: null, classes, isHost: true, directChild };
  }

  const cleaned = withoutContent;
  if (cleaned === ':host' || cleaned.startsWith(':host(')) {
    const inner = cleaned.startsWith(':host(') && cleaned.endsWith(')')
      ? cleaned.slice(6, -1).trim()
      : '';
    const classes: string[] = [];
    if (inner) {
      for (const m of inner.matchAll(/\.([a-zA-Z0-9_-]+)/g)) {
        if (m[1]) classes.push(m[1]);
      }
    }
    return { tag: null, classes, isHost: true, directChild };
  }

  // Strip pseudo-classes like :active, :hover, :first-child for static styling
  const withoutPseudo = cleaned.replace(/:[a-zA-Z0-9_-]+(?:\([^)]*\))?/g, '').trim();
  if (!withoutPseudo || withoutPseudo === '*') {
    return null;
  }

  let tag: string | null = null;
  const classes: string[] = [];
  const firstDot = withoutPseudo.indexOf('.');
  if (firstDot === -1) {
    tag = withoutPseudo.toLowerCase();
  } else {
    if (firstDot > 0) {
      tag = withoutPseudo.slice(0, firstDot).toLowerCase();
    }
    for (const m of withoutPseudo.slice(firstDot).matchAll(/\.([a-zA-Z0-9_-]+)/g)) {
      if (m[1]) classes.push(m[1]);
    }
  }

  if (!tag && classes.length === 0) return null;
  return { tag, classes, isHost: false, directChild };
}

function parseSelectorChain(rawSelector: string): { chain: SelectorPart[]; specificity: number } | null {
  const normalized = rawSelector
    .replace(NG_CONTENT_RE, '')
    .replace(/\s*>\s*/g, ' > ')
    .trim();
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
    if (part.isHost) specificity += 10;
    if (part.tag) specificity += 1;
    specificity += part.classes.length * 10;
  }
  return { chain, specificity };
}

function resolveCssVars(
  rawValue: string,
  localVars: ReadonlyMap<string, string>,
): string {
  if (!rawValue.includes('var(')) return rawValue;
  let current = rawValue;
  for (let depth = 0; depth < 4 && current.includes('var('); depth++) {
    current = current.replace(VAR_RE, (_match, name: string, fallback?: string) => {
      const resolved = localVars.get(name) ?? globalVariables.get(name);
      if (resolved !== undefined) return resolved;
      return fallback !== undefined ? fallback.trim() : '';
    });
  }
  return current.trim();
}

/**
 * Compiles one or more CSS strings into a fast lookup `CompiledStylesheet`.
 */
export function compileStylesheet(
  styles: readonly (string | unknown[])[],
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
    const css = source.replace(COMMENT_RE, '').replace(NG_VAR_PREFIX_RE, '--');
    const len = css.length;
    let i = 0;

    while (i < len) {
      const openBrace = css.indexOf('{', i);
      if (openBrace === -1) break;
      const selectorText = css.slice(i, openBrace).trim();

      // Find matching closing brace (handle nested blocks like @media gracefully)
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
      for (const decl of bodyText.split(';')) {
        const colon = decl.indexOf(':');
        if (colon === -1) continue;
        const prop = decl.slice(0, colon).trim();
        const val = decl.slice(colon + 1).trim();
        if (!prop || !val) continue;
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

/** Register global CSS (e.g. app.css / shared theme tokens) matched by all components. */
export function registerGlobalStyles(css: string): CompiledStylesheet {
  const compiled = compileStylesheet([css]);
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
  if (part.isHost) {
    if (!el.isComponentHost) return false;
  }
  if (part.tag !== null && el.tag.toLowerCase() !== part.tag) {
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
 * sorted by CSS specificity then declaration order.
 */
export function matchElementStyles(
  el: StyledElementLike,
  componentSheet: CompiledStylesheet | null,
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
