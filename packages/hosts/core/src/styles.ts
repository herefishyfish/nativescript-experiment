import {
  EMPTY_STYLESHEET,
  compareHostCascadeOrder,
  compareSpecificity,
  compileStylesheet,
  computeHostLayerRanks,
  hostLayerPathKey,
  matchHostMediaQuery,
  resolveCssVarsWithGlobal,
  resolveHostMediaContextKey,
  splitDeclarations,
  type CompileStylesheetOptions,
  type CompiledCssRule,
  type CompiledStylesheet,
  type HostMediaQueryContext,
  type RootVariableEntry,
  type SelectorPart,
  type StyledElementLike,
} from './css-parser.js';

export {
  clearHostMediaQueryCache,
  clearStylesheetCache,
  compareHostCascadeOrder,
  compareSpecificity,
  compileStylesheet,
  computeHostLayerRanks,
  findMatchingParen,
  getHostMediaQueryCacheStats,
  hostLayerPathKey,
  matchHostMediaQuery,
  resolveHostMediaContextKey,
  splitDeclarations,
  splitTopLevelComma,
  splitTopLevelCommas,
  type CascadeSortableRule,
  type CompileStylesheetOptions,
  type CompiledCssRule,
  type CompiledStylesheet,
  type CssSpecificity,
  type HostMediaQueryContext,
  type RootVariableEntry,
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
    mediaContext?: HostMediaQueryContext,
  ): Map<string, string>;
  getStyleMatchCacheStats(): { hits: number; misses: number };
  clearStyleMatchCache(): void;
}

function matchesPart(el: StyledElementLike, part: SelectorPart): boolean {
  if (part.isRoot) {
    const isRoot = el.isRoot ?? el.parent === null;
    if (!isRoot) return false;
  }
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

const sheetObjectIds = new WeakMap<CompiledStylesheet, number>();
let nextSheetObjectId = 1;

function getSheetId(sheet: CompiledStylesheet | null): number {
  if (!sheet) return 0;
  let id = sheetObjectIds.get(sheet);
  if (id === undefined) {
    id = nextSheetObjectId++;
    sheetObjectIds.set(sheet, id);
  }
  return id;
}

function computeHostElementSignature(el: StyledElementLike): string {
  const id = el.elementId ?? el.idAttr ?? '';
  const classes = el.classes.size > 0 ? Array.from(el.classes).sort().join(' ') : '';
  const scopes = el.scopeIds && el.scopeIds.size > 0 ? Array.from(el.scopeIds).sort().join(' ') : '';
  const hostFlag = el.isComponentHost ? '1' : '0';
  const rootFlag = (el.isRoot ?? el.parent === null) ? '1' : '0';
  return `${el.tag.toLowerCase()}|${id}|${classes}|${scopes}|${hostFlag}${rootFlag}`;
}

function computeHostMatchCacheKey(
  el: StyledElementLike,
  globalVersion: number,
  componentSheet: CompiledStylesheet | null,
  mediaKey: string,
  includeAncestors: boolean,
): string {
  let key = `${globalVersion}\u0000${getSheetId(componentSheet)}\u0000${mediaKey}\u0000${computeHostElementSignature(el)}`;
  if (includeAncestors) {
    let cur = el.parent;
    while (cur !== null) {
      key += `\u001e${computeHostElementSignature(cur)}`;
      cur = cur.parent;
    }
  }
  return key;
}

function resolveRootVarsCascade(
  sheets: readonly { sheet: CompiledStylesheet; sheetRank: number }[],
  layerRanks: ReadonlyMap<string, number> | null,
  mediaContext?: HostMediaQueryContext,
): Map<string, string> {
  const candidates: Array<{
    entry: RootVariableEntry;
    sheetRank: number;
    layerRank: number;
  }> = [];

  for (const { sheet, sheetRank } of sheets) {
    const entries = sheet.rootVariableEntries;
    if (entries && entries.length > 0) {
      for (const entry of entries) {
        if (entry.mediaQueries && !matchHostMediaQuery(entry.mediaQueries, mediaContext)) {
          continue;
        }
        const layerRank =
          entry.layer && entry.layer.length > 0 && layerRanks
            ? (layerRanks.get(hostLayerPathKey(entry.layer)) ?? Number.POSITIVE_INFINITY)
            : entry.layerOrder;
        candidates.push({ entry, sheetRank, layerRank });
      }
    } else if (sheet.rootVariables.size > 0) {
      let idx = 0;
      for (const [name, value] of sheet.rootVariables) {
        candidates.push({
          entry: { name, value, important: false, layerOrder: Number.POSITIVE_INFINITY, order: idx++ },
          sheetRank,
          layerRank: Number.POSITIVE_INFINITY,
        });
      }
    }
  }

  const out = new Map<string, string>();
  const normal = candidates
    .filter((c) => !c.entry.important)
    .sort((a, b) => {
      if (a.layerRank !== b.layerRank) return a.layerRank < b.layerRank ? -1 : 1;
      if (a.sheetRank !== b.sheetRank) return a.sheetRank - b.sheetRank;
      return a.entry.order - b.entry.order;
    });
  for (const { entry } of normal) out.set(entry.name, entry.value);

  const important = candidates
    .filter((c) => c.entry.important)
    .sort((a, b) => {
      if (a.layerRank !== b.layerRank) return a.layerRank > b.layerRank ? -1 : 1;
      if (a.sheetRank !== b.sheetRank) return a.sheetRank - b.sheetRank;
      return a.entry.order - b.entry.order;
    });
  for (const { entry } of important) out.set(entry.name, entry.value);

  return out;
}

/** Creates an isolated CSS stylesheet registry. */
export function createStyleRegistry(): StyleRegistry {
  const globalStylesheets: CompiledStylesheet[] = [];
  const registeredBySource = new Map<string, CompiledStylesheet>();
  const globalVariables = new Map<string, string>();
  const styleChangeListeners = new Set<() => void>();
  let globalHasDescendantRules = false;
  let globalHasLayers = false;
  let globalHasMediaQueries = false;
  let globalVersion = 0;

  let matchCache = new WeakMap<StyledElementLike, { key: string; styles: Map<string, string> }>();
  let cacheHits = 0;
  let cacheMisses = 0;

  const rebuildGlobalVariables = (): void => {
    globalVariables.clear();
    if (globalStylesheets.length === 0) return;

    const allLayerDecls: (readonly string[])[] = [];
    if (globalHasLayers) {
      for (const sheet of globalStylesheets) {
        if (sheet.layerDeclarations) {
          for (const decl of sheet.layerDeclarations) allLayerDecls.push(decl);
        }
      }
    }
    const layerRanks = allLayerDecls.length > 0 ? computeHostLayerRanks(allLayerDecls) : null;
    const unconditionalSheets = globalStylesheets.map((sheet, idx) => ({
      sheet: {
        ...sheet,
        rootVariableEntries: sheet.rootVariableEntries?.filter(
          (e) => !e.mediaQueries || e.mediaQueries.length === 0,
        ),
      },
      sheetRank: idx,
    }));
    const resolved = resolveRootVarsCascade(unconditionalSheets, layerRanks);
    for (const [k, v] of resolved) globalVariables.set(k, v);
  };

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

      if (compiled.hasDescendantRules) globalHasDescendantRules = true;
      if (compiled.hasLayers) globalHasLayers = true;
      if (compiled.hasMediaQueries) globalHasMediaQueries = true;
      globalStylesheets.push(compiled);
      globalVersion++;
      rebuildGlobalVariables();

      for (const listener of [...styleChangeListeners]) listener();
      return compiled;
    },

    clearGlobalStyles(): void {
      globalStylesheets.length = 0;
      registeredBySource.clear();
      globalVariables.clear();
      globalHasDescendantRules = false;
      globalHasLayers = false;
      globalHasMediaQueries = false;
      globalVersion++;
      matchCache = new WeakMap<StyledElementLike, { key: string; styles: Map<string, string> }>();
      cacheHits = 0;
      cacheMisses = 0;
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

    getStyleMatchCacheStats(): { hits: number; misses: number } {
      return { hits: cacheHits, misses: cacheMisses };
    },

    clearStyleMatchCache(): void {
      matchCache = new WeakMap<StyledElementLike, { key: string; styles: Map<string, string> }>();
      cacheHits = 0;
      cacheMisses = 0;
    },

    matchElementStyles(
      el: StyledElementLike,
      componentSheet: CompiledStylesheet | null = null,
      mediaContext?: HostMediaQueryContext,
    ): Map<string, string> {
      const anyMedia = globalHasMediaQueries || Boolean(componentSheet?.hasMediaQueries);
      const anyDescendant = globalHasDescendantRules || Boolean(componentSheet?.hasDescendantRules);
      const mediaKey = anyMedia ? resolveHostMediaContextKey(mediaContext) : '';
      const cacheKey = computeHostMatchCacheKey(
        el,
        globalVersion,
        componentSheet,
        mediaKey,
        anyDescendant,
      );

      const cached = matchCache.get(el);
      if (cached && cached.key === cacheKey) {
        cacheHits++;
        return new Map(cached.styles);
      }

      cacheMisses++;
      const anyLayers = globalHasLayers || Boolean(componentSheet?.hasLayers);
      let mergedLayerRanks: Map<string, number> | null = null;
      if (anyLayers) {
        const allDecls: (readonly string[])[] = [];
        for (const sheet of globalStylesheets) {
          if (sheet.layerDeclarations) {
            for (const d of sheet.layerDeclarations) allDecls.push(d);
          }
        }
        if (componentSheet?.layerDeclarations) {
          for (const d of componentSheet.layerDeclarations) allDecls.push(d);
        }
        if (allDecls.length > 0) {
          mergedLayerRanks = computeHostLayerRanks(allDecls);
        }
      }

      const resolveRuleLayerRank = (rule: CompiledCssRule): number => {
        if (!rule.layer || rule.layer.length === 0) return Number.POSITIVE_INFINITY;
        if (mergedLayerRanks) {
          return mergedLayerRanks.get(hostLayerPathKey(rule.layer)) ?? Number.POSITIVE_INFINITY;
        }
        return rule.layerOrder ?? Number.POSITIVE_INFINITY;
      };

      const activeSheets: Array<{ sheet: CompiledStylesheet; sheetRank: number }> = [];
      for (let sIdx = 0; sIdx < globalStylesheets.length; sIdx++) {
        activeSheets.push({ sheet: globalStylesheets[sIdx]!, sheetRank: sIdx });
      }
      if (componentSheet) {
        activeSheets.push({ sheet: componentSheet, sheetRank: globalStylesheets.length + 1 });
      }

      const effectiveRootVars =
        anyMedia || anyLayers || componentSheet !== null
          ? resolveRootVarsCascade(activeSheets, mergedLayerRanks, mediaContext)
          : globalVariables;

      const matched: Array<{
        rule: CompiledCssRule;
        sheetRank: number;
        layerRank: number;
        specificity: CompiledCssRule['specificity'];
        order: number;
      }> = [];

      for (const { sheet, sheetRank } of activeSheets) {
        for (const rule of sheet.rules) {
          if (rule.mediaQueries && !matchHostMediaQuery(rule.mediaQueries, mediaContext)) {
            continue;
          }
          if (matchesChain(el, rule.chain)) {
            matched.push({
              rule,
              sheetRank,
              layerRank: resolveRuleLayerRank(rule),
              specificity: rule.specificity,
              order: rule.order,
            });
          }
        }
      }

      if (matched.length === 0) {
        const empty = new Map<string, string>();
        matchCache.set(el, { key: cacheKey, styles: empty });
        return new Map();
      }

      // Normal cascade order (ascending: earlier layers < later layers < unlayered)
      matched.sort((a, b) => compareHostCascadeOrder(a, b, false));

      let elementVars: Map<string, string> | undefined;
      const importantCustomCandidates: typeof matched = [];
      const importantDeclCandidates: typeof matched = [];

      for (const item of matched) {
        const { rule } = item;
        if (rule.customProperties.length > 0) {
          elementVars ??= new Map<string, string>();
          for (const [k, v] of rule.customProperties) elementVars.set(k, v);
        }
        if (rule.importantCustomProperties && rule.importantCustomProperties.length > 0) {
          importantCustomCandidates.push(item);
        }
        if (rule.importantDeclarations && rule.importantDeclarations.length > 0) {
          importantDeclCandidates.push(item);
        }
      }

      // Reversed cascade layer order for `!important` custom properties
      if (importantCustomCandidates.length > 0) {
        importantCustomCandidates.sort((a, b) => compareHostCascadeOrder(a, b, true));
        elementVars ??= new Map<string, string>();
        for (const { rule } of importantCustomCandidates) {
          for (const [k, v] of rule.importantCustomProperties!) elementVars.set(k, v);
        }
      }

      const resolved = new Map<string, string>();
      for (const { rule } of matched) {
        for (const [prop, rawVal] of rule.declarations) {
          const val = resolveCssVarsWithGlobal(rawVal, effectiveRootVars, undefined, elementVars);
          if (val) resolved.set(prop, val);
        }
      }

      // Reversed cascade layer order for `!important` declarations
      if (importantDeclCandidates.length > 0) {
        importantDeclCandidates.sort((a, b) => compareHostCascadeOrder(a, b, true));
        for (const { rule } of importantDeclCandidates) {
          for (const [prop, rawVal] of rule.importantDeclarations!) {
            const val = resolveCssVarsWithGlobal(rawVal, effectiveRootVars, undefined, elementVars);
            if (val) resolved.set(prop, val);
          }
        }
      }

      matchCache.set(el, { key: cacheKey, styles: resolved });
      return new Map(resolved);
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
  mediaContext?: HostMediaQueryContext,
): Map<string, string> {
  return defaultRegistry.matchElementStyles(el, componentSheet, mediaContext);
}

export function getStyleMatchCacheStats(): { hits: number; misses: number } {
  return defaultRegistry.getStyleMatchCacheStats();
}

export function clearStyleMatchCache(): void {
  defaultRegistry.clearStyleMatchCache();
}

/**
 * Serialize a matched CSS declaration map (e.g. from `matchElementStyles` or `parseInlineStyle`)
 * into a single `; `-separated declaration block for `NS_MASON_RING_OP_APPLY_CSS_BLOCK` (`0x25`).
 */
export function serializeStyleMapToCssBlock(styles: ReadonlyMap<string, string>): string {
  const parts: string[] = [];
  for (const [prop, val] of styles) {
    if (!prop || prop.startsWith('--')) continue;
    const trimmed = val.trim();
    if (!trimmed) continue;
    parts.push(`${prop}: ${trimmed}`);
  }
  return parts.join('; ');
}
