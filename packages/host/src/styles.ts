import {
  EMPTY_STYLESHEET,
  compareSpecificity,
  compileStylesheet,
  resolveCssVarsWithGlobal,
  splitDeclarations,
  type CompileStylesheetOptions,
  type CompiledCssRule,
  type CompiledStylesheet,
  type SelectorPart,
  type StyledElementLike,
} from './css-parser.js';

export {
  clearStylesheetCache,
  compareSpecificity,
  compileStylesheet,
  findMatchingParen,
  splitDeclarations,
  splitTopLevelComma,
  splitTopLevelCommas,
  type CompileStylesheetOptions,
  type CompiledCssRule,
  type CompiledStylesheet,
  type CssSpecificity,
  type SelectorPart,
  type StyledElementLike,
} from './css-parser.js';

export interface StyleRegistry {
  registerGlobalStyles(css: string, options?: CompileStylesheetOptions): CompiledStylesheet;
  clearGlobalStyles(): void;
  getGlobalStylesheets(): readonly CompiledStylesheet[];
  getGlobalCssVariables(): ReadonlyMap<string, string>;
  hasGlobalDescendantRules(): boolean;
  onGlobalStylesChange(listener: () => void): () => void;
  resolveCssVars(
    rawValue: string,
    localVars?: ReadonlyMap<string, string>,
    extraVars?: ReadonlyMap<string, string>,
  ): string;
  parseInlineStyle(raw: string, localVars?: ReadonlyMap<string, string>): Map<string, string>;
  matchElementStyles(
    el: StyledElementLike,
    componentSheet?: CompiledStylesheet | null,
  ): Map<string, string>;
}

function matchesPart(el: StyledElementLike, part: SelectorPart): boolean {
  if (part.isHost && !el.isComponentHost) return false;
  if (part.scopeAttrs.length > 0) {
    if (!el.scopeIds) return false;
    for (const attr of part.scopeAttrs) {
      if (!el.scopeIds.has(attr)) return false;
    }
  }
  if (part.id !== null) {
    const elId = el.elementId ?? el.idAttr ?? null;
    if (elId !== part.id) return false;
  }
  if (part.tag !== null && el.tag.toLowerCase() !== part.tag) return false;
  for (const cls of part.classes) {
    if (!el.classes.has(cls)) return false;
  }
  return true;
}

function matchesChain(el: StyledElementLike, chain: readonly SelectorPart[]): boolean {
  const lastIdx = chain.length - 1;
  const targetPart = chain[lastIdx];
  if (!targetPart || !matchesPart(el, targetPart)) return false;
  if (lastIdx === 0) return true;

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

/** Creates an isolated CSS stylesheet registry. */
export function createStyleRegistry(): StyleRegistry {
  const globalStylesheets: CompiledStylesheet[] = [];
  const registeredBySource = new Map<string, CompiledStylesheet>();
  const globalVariables = new Map<string, string>();
  const styleChangeListeners = new Set<() => void>();
  let globalHasDescendantRules = false;

  const resolveCssVarsImpl = (
    rawValue: string,
    localVars?: ReadonlyMap<string, string>,
    extraVars?: ReadonlyMap<string, string>,
  ): string => resolveCssVarsWithGlobal(rawValue, globalVariables, localVars, extraVars);

  return {
    registerGlobalStyles(css: string, options?: CompileStylesheetOptions): CompiledStylesheet {
      const trimmed = css.trim();
      if (!trimmed) return EMPTY_STYLESHEET;

      const dedupeKey =
        options?.isScopeAttr === undefined && options?.stripAngularEncapsulation !== false
          ? trimmed
          : null;
      if (dedupeKey !== null) {
        const existing = registeredBySource.get(dedupeKey);
        if (existing) return existing;
      }

      const compiled = compileStylesheet(trimmed, options);
      if (dedupeKey !== null) registeredBySource.set(dedupeKey, compiled);

      // Promote ONLY :root custom properties into globalVariables
      for (const [k, v] of compiled.rootVariables) globalVariables.set(k, v);
      if (compiled.hasDescendantRules) globalHasDescendantRules = true;
      globalStylesheets.push(compiled);

      for (const listener of [...styleChangeListeners]) listener();
      return compiled;
    },

    clearGlobalStyles(): void {
      globalStylesheets.length = 0;
      registeredBySource.clear();
      globalVariables.clear();
      globalHasDescendantRules = false;
    },

    getGlobalStylesheets(): readonly CompiledStylesheet[] {
      return globalStylesheets;
    },

    getGlobalCssVariables(): ReadonlyMap<string, string> {
      return globalVariables;
    },

    hasGlobalDescendantRules(): boolean {
      return globalHasDescendantRules;
    },

    onGlobalStylesChange(listener: () => void): () => void {
      styleChangeListeners.add(listener);
      return () => {
        styleChangeListeners.delete(listener);
      };
    },

    resolveCssVars: resolveCssVarsImpl,

    parseInlineStyle(raw: string, localVars?: ReadonlyMap<string, string>): Map<string, string> {
      const out = new Map<string, string>();
      if (!raw) return out;
      for (const [prop, val] of splitDeclarations(raw)) {
        if (prop.startsWith('--')) continue;
        const resolved = resolveCssVarsImpl(val, localVars);
        if (resolved) out.set(prop, resolved);
      }
      return out;
    },

    matchElementStyles(
      el: StyledElementLike,
      componentSheet: CompiledStylesheet | null = null,
    ): Map<string, string> {
      const matched: Array<{
        rule: CompiledCssRule;
        sheetRank: number;
        sheetVars: ReadonlyMap<string, string>;
      }> = [];

      for (let sIdx = 0; sIdx < globalStylesheets.length; sIdx++) {
        const sheet = globalStylesheets[sIdx]!;
        for (const rule of sheet.rules) {
          if (matchesChain(el, rule.chain)) {
            matched.push({ rule, sheetRank: sIdx, sheetVars: sheet.rootVariables });
          }
        }
      }

      if (componentSheet) {
        const compRank = globalStylesheets.length + 1;
        for (const rule of componentSheet.rules) {
          if (matchesChain(el, rule.chain)) {
            matched.push({ rule, sheetRank: compRank, sheetVars: componentSheet.rootVariables });
          }
        }
      }

      if (matched.length === 0) return new Map();

      matched.sort((a, b) => {
        const specDiff = compareSpecificity(a.rule.specificity, b.rule.specificity);
        if (specDiff !== 0) return specDiff;
        if (a.sheetRank !== b.sheetRank) return a.sheetRank - b.sheetRank;
        return a.rule.order - b.rule.order;
      });

      let elementVars: Map<string, string> | undefined;
      for (const { rule } of matched) {
        if (rule.customProperties.length > 0) {
          elementVars ??= new Map<string, string>();
          for (const [k, v] of rule.customProperties) elementVars.set(k, v);
        }
      }

      const resolved = new Map<string, string>();
      for (const { rule, sheetVars } of matched) {
        for (const [prop, rawVal] of rule.declarations) {
          const val = resolveCssVarsImpl(rawVal, sheetVars, elementVars);
          if (val) resolved.set(prop, val);
        }
      }
      return resolved;
    },
  };
}

const defaultRegistry = createStyleRegistry();

export function registerGlobalStyles(
  css: string,
  options?: CompileStylesheetOptions,
): CompiledStylesheet {
  return defaultRegistry.registerGlobalStyles(css, options);
}

export function clearGlobalStyles(): void {
  defaultRegistry.clearGlobalStyles();
}

export function getGlobalStylesheets(): readonly CompiledStylesheet[] {
  return defaultRegistry.getGlobalStylesheets();
}

export function getGlobalCssVariables(): ReadonlyMap<string, string> {
  return defaultRegistry.getGlobalCssVariables();
}

export function hasGlobalDescendantRules(): boolean {
  return defaultRegistry.hasGlobalDescendantRules();
}

export function onGlobalStylesChange(listener: () => void): () => void {
  return defaultRegistry.onGlobalStylesChange(listener);
}

export function resolveCssVars(
  rawValue: string,
  localVars?: ReadonlyMap<string, string>,
  extraVars?: ReadonlyMap<string, string>,
): string {
  return defaultRegistry.resolveCssVars(rawValue, localVars, extraVars);
}

export function parseInlineStyle(
  raw: string,
  localVars?: ReadonlyMap<string, string>,
): Map<string, string> {
  return defaultRegistry.parseInlineStyle(raw, localVars);
}

export function matchElementStyles(
  el: StyledElementLike,
  componentSheet: CompiledStylesheet | null = null,
): Map<string, string> {
  return defaultRegistry.matchElementStyles(el, componentSheet);
}
