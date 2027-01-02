import {
  clearHostMediaQueryCache,
  getHostMediaQueryCacheStats,
  matchHostMediaQuery,
  resolveHostMediaContextKey,
} from './css-media.js';
import {
  compareHostCascadeOrder,
  compareSpecificity,
  computeHostLayerRanks,
  hostLayerPathKey,
  parseSelectorChain,
} from './css-selectors.js';
import {
  findMatchingBraceHost,
  findMatchingParen,
  resolveCssVarsWithGlobal,
  splitDeclarations,
  splitTopLevelComma,
  splitTopLevelCommas,
} from './css-tokens.js';
import {
  EMPTY_STYLESHEET,
  type CascadeSortableRule,
  type CompileStylesheetOptions,
  type CompiledCssRule,
  type CompiledStylesheet,
  type CssSpecificity,
  type HostMediaQueryContext,
  type RootVariableEntry,
  type SelectorPart,
  type StyledElementLike,
} from './css-types.js';

export {
  EMPTY_STYLESHEET,
  clearHostMediaQueryCache,
  compareHostCascadeOrder,
  compareSpecificity,
  computeHostLayerRanks,
  findMatchingParen,
  getHostMediaQueryCacheStats,
  hostLayerPathKey,
  matchHostMediaQuery,
  resolveCssVarsWithGlobal,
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
};

const COMMENT_RE = /\/\*[\s\S]*?\*\//g;
const NG_CONTENT_RE = /\[_ngcontent-[^\]]*\]/g;
const NG_HOST_RE = /\[_nghost-[^\]]*\]/g;
const NG_VAR_PREFIX_RE = /--%[a-zA-Z0-9_-]+%/g;
const IMPORTANT_SUFFIX_RE = /\s*!important\s*$/i;
const DEFAULT_SCOPE_ATTR = (attr: string): boolean => attr.startsWith('data-v-');

function flattenStyles(input: string | readonly unknown[]): string[] {
  if (typeof input === 'string') return [input];
  const out: string[] = [];
  for (const item of input) {
    if (typeof item === 'string') out.push(item);
    else if (Array.isArray(item)) out.push(...flattenStyles(item));
  }
  return out;
}

const compiledSheetCache = new Map<string, CompiledStylesheet>();

/** Clears the compiled stylesheet source-text cache (useful in isolated tests). */
export function clearStylesheetCache(): void {
  compiledSheetCache.clear();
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
