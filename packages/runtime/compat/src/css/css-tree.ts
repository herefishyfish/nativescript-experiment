/**
 * Runtime CSS engine for `@ns-experiment/compat`:
 * - `CssScope` (and `@nativescript/core`-compatible `StyleScope` alias)
 * - `applyCss`, `applyInlineStyle`, `resetCssValues`
 * - `addTaggedAdditionalCSS`, `removeTaggedAdditionalCSS`, `clearTaggedAdditionalCSS`
 * - Visual state & pseudo-class transitions: `goToVisualState`, `addVisualState`,
 *   `removeVisualState`, `addPseudoClass`, `deletePseudoClass`, `getPseudoClasses`
 * - CSS custom properties (`--var`), `var()` & `calc()` evaluation against `ViewBase` trees
 * - CSS wide keywords (`initial`, `unset`, `revert`, `inherit`) with `ValueSource` precedence
 * - `resolveFileNameFromUrl`
 *
 * Zero MasonKit dependency and zero import side effects (100% tree-shakeable).
 */

import { loadRegisteredModule } from '../builder/module-name-resolver.js';
import { Length, PercentLength } from '../core-types.js';
import { WrappedValue } from '../observable.js';
import {
  CssProperty,
  InheritedCssProperty,
  Property,
  ShorthandProperty,
  getRegisteredProperties,
  getRegisteredPropertyDescriptor,
  getRegisteredPropsVersion,
  runWithPropertyOrigin,
  unsetValue,
  type PropertyDescriptorLike,
  type UnsetValue,
} from '../properties.js';
import type { ViewBase } from '../view.js';
import {
  CssAnimationParser,
  CssAnimationProperty,
  KeyframeAnimation,
  KeyframeAnimationInfo,
  transformConverter,
  type KeyframePlaybackHooks,
  type Keyframes,
} from './keyframe-animation.js';
import {
  CssTransitionManager,
  parseTransitionDeclarations,
  type CssTransitionSpec,
} from './transition.js';
import {
  _evaluateCssCalcExpression,
  isCssCalcExpression,
  isCssVariable,
  isCssVariableExpression,
  parseCss,
  parseInlineDeclarations,
  type CssDeclaration,
  type CssRule,
  type MediaQueryContext,
} from './parser.js';
import {
  SelectorCore,
  SelectorTier,
  compareImportantSelectors,
  compareSelectors,
  computeCascadeLayerRanks,
  getNodeType,
  layerPathToKey,
  matchesPseudoElementSelector,
  normalizeCssType,
  parseSelectorList,
  type CompoundSelector,
  type CssNode,
  type ParsedSelector,
  type RuleSet,
} from './selector.js';
import { Style, hasExternalColorConstructor, parseCssColorValue } from './style.js';
import { expandMasonShorthand } from './css-shorthands.js';
import {
  hasCssMathFunction,
  resolveCssVarExpression,
  substituteCssMath,
} from './css-math.js';
import {
  CONTAINER_QUERY_MARKER,
  evaluateMediaQuery,
  flattenContainerRules,
  getContainerMetricsVersion,
  getCssMediaContext,
  getEffectiveMediaContextKey,
  matchesContainerQueries,
  parseContainerShorthand,
  setContainerConfig,
  type ContainerType,
  type CssMediaContext,
} from './media-container-queries.js';
import {
  applyGeneratedContent,
  clearGeneratedContent,
  type GeneratedContentSlot,
} from './generated-content.js';

export enum ValueSource {
  Default = 0,
  Inherited = 1,
  Css = 2,
  Local = 3,
  Keyframe = 4,
}

export interface SelectorMatchResult {
  selectors: SelectorCore[];
}

export interface ApplyCssOptions {
  mediaContext?: CssMediaContext | MediaQueryContext | undefined;
  /** Optional hook invoked for matched keyframe animations during `apply`. */
  playAnimations?: boolean | undefined;
  animationHooks?: KeyframePlaybackHooks | undefined;
  /** Force re-evaluation/re-application even if cached selector & variable versions match. */
  force?: boolean | undefined;
}

/* ============================================================================
 * Per-View WeakMap State (zero prototype mutation on import)
 * ============================================================================ */

interface AppliedCssRecord {
  cssName: string;
  descriptor: PropertyDescriptorLike | CssAnimationProperty<any, any> | null;
  targetKey: string;
  onStyle?: boolean | undefined;
  viaStyleSetter?: boolean | undefined;
  expanded?: AppliedCssRecord[] | undefined;
  rawMathProp?: string | undefined;
}

const masonRawCssMathValues = new WeakMap<ViewBase, Map<string, string>>();
const CSS_MATH_FN_RE = /^\s*(?:calc|min|max|clamp)\s*\(/i;

/** Read a raw CSS math expression (`min()`/`max()`/`clamp()`/`calc()`) stored for a Mason v2 view. */
export function getMasonRawCssMathValue(view: ViewBase, cssName: string): string | undefined {
  return masonRawCssMathValues.get(view)?.get(cssName);
}

/** Read all raw CSS math expressions stored for a Mason v2 view. */
export function getMasonRawCssMathMap(view: ViewBase): ReadonlyMap<string, string> | undefined {
  return masonRawCssMathValues.get(view);
}

/** Set or clear a raw CSS math expression (`min()`/`max()`/`clamp()`/`calc()`) on a view. */
export function setMasonRawCssMathValue(view: ViewBase, cssName: string, value: string | null): void {
  let map = masonRawCssMathValues.get(view);
  if (value === null) {
    map?.delete(cssName);
    if (map && map.size === 0) {
      masonRawCssMathValues.delete(view);
    }
  } else {
    if (!map) {
      map = new Map<string, string>();
      masonRawCssMathValues.set(view, map);
    }
    map.set(cssName, value);
  }
  const onChange = (view as unknown as { _onMasonStylePropChanged?: (prop: string) => void })
    ._onMasonStylePropChanged;
  if (typeof onChange === 'function') {
    onChange(cssName);
  }
}

const viewPseudoClasses = new WeakMap<ViewBase, Set<string>>();
const viewVisualStates = new WeakMap<ViewBase, Set<string>>();
const viewScopedCssVars = new WeakMap<ViewBase, Map<string, string>>();
const viewInlineCssVars = new WeakMap<ViewBase, Map<string, string>>();
const viewAppliedCss = new WeakMap<ViewBase, Map<string, AppliedCssRecord>>();
const viewInlineProps = new WeakMap<ViewBase, Set<string>>();
const viewActiveScope = new WeakMap<ViewBase, CssScope>();
const viewActiveAnimations = new WeakMap<ViewBase, KeyframeAnimation[]>();
const viewLastApplied = new WeakMap<
  ViewBase,
  { scope: CssScope; key: string; varsVer: number; hasVars: boolean; hasAnimations: boolean }
>();

let createdCssScopeCount = 0;
let cssVariablesVersion = 0;
let sharedApplicationCssScope: CssScope | null = null;

/** Monotonic version incremented whenever any CSS custom property changes. */
export function getCssVariablesVersion(): number {
  return cssVariablesVersion;
}

/**
 * Shared singleton `CssScope` used for views that inherit only application-level CSS
 * (avoids allocating a per-view `CssScope` and re-parsing application selectors).
 */
export function getSharedApplicationCssScope(): CssScope {
  if (sharedApplicationCssScope === null) {
    sharedApplicationCssScope = new CssScope();
  }
  return sharedApplicationCssScope;
}

/**
 * Fast-path check for `ViewBase`: returns `false` when no `CssScope` has ever been
 * constructed/attached and no application CSS rules have been registered.
 */
export function hasAnyCssScopesOrAppCss(): boolean {
  return createdCssScopeCount > 0 || applicationCssVersion > 0;
}

export function getActiveCssScope(view: ViewBase): CssScope | undefined {
  return viewActiveScope.get(view);
}

export function setActiveCssScope(view: ViewBase, scope: CssScope | undefined): void {
  if (scope === undefined) {
    viewActiveScope.delete(view);
  } else {
    createdCssScopeCount++;
    viewActiveScope.set(view, scope);
  }
  const viewInternal = view as unknown as {
    _setPropagatedCssScope?: (s: CssScope | undefined) => void;
    _activeCssScope?: CssScope | undefined;
  };
  if (typeof viewInternal._setPropagatedCssScope === 'function') {
    viewInternal._setPropagatedCssScope(scope);
  } else {
    viewInternal._activeCssScope = scope;
  }
}

/** @internal Clear WeakMap entry without recursing (used by `ViewBase._propagateActiveCssScope`). */
export function clearViewActiveCssScopeEntry(view: ViewBase): void {
  viewActiveScope.delete(view);
}

function getNodePseudoClassSet(node: CssNode): Set<string> | undefined {
  const existing = node.cssPseudoClasses;
  if (existing instanceof Set) {
    return existing;
  }
  return viewPseudoClasses.get(node as unknown as ViewBase);
}

function getVisualStateSet(view: ViewBase): Set<string> {
  let set = viewVisualStates.get(view);
  if (!set) {
    set = new Set<string>(['normal']);
    viewVisualStates.set(view, set);
  }
  return set;
}

/** Return the mutable set of active CSS pseudo-classes for `view`. */
export function getPseudoClasses(view: ViewBase): Set<string> {
  let set = viewPseudoClasses.get(view);
  if (!set) {
    const existingOnView = (view as unknown as { _cssPseudoClasses?: Set<string> })._cssPseudoClasses;
    if (existingOnView instanceof Set) {
      set = existingOnView;
    } else {
      set = new Set<string>(['normal']);
    }
    viewPseudoClasses.set(view, set);
    if (!viewVisualStates.has(view)) {
      viewVisualStates.set(view, new Set<string>(['normal']));
    }
  }
  return set;
}

export function hasPseudoClass(view: ViewBase, name: string): boolean {
  const normalized = name.trim().toLowerCase();
  return getPseudoClasses(view).has(normalized);
}

/** Add a pseudo-class (e.g. `'highlighted'`, `'pressed'`, `'focus'`) and re-apply active CSS scope. */
export function addPseudoClass(view: ViewBase, name: string, scope?: CssScope): boolean {
  const normalized = name.trim().toLowerCase();
  if (!normalized) {
    return false;
  }
  const set = getPseudoClasses(view);
  if (set.has(normalized)) {
    return false;
  }
  set.add(normalized);
  const activeScope = scope ?? viewActiveScope.get(view);
  activeScope?.applyForPseudoChange(view, normalized);
  return true;
}

/** Remove a pseudo-class and re-apply active CSS scope. */
export function deletePseudoClass(view: ViewBase, name: string, scope?: CssScope): boolean {
  const normalized = name.trim().toLowerCase();
  if (!normalized) {
    return false;
  }
  const set = getPseudoClasses(view);
  if (!set.has(normalized)) {
    return false;
  }
  set.delete(normalized);
  const activeScope = scope ?? viewActiveScope.get(view);
  activeScope?.applyForPseudoChange(view, normalized);
  return true;
}

/**
 * Transition `view` to a single visual state (clearing previous visual state pseudo-classes
 * and activating `state`), then re-apply the active `CssScope`.
 */
export function goToVisualState(view: ViewBase, state: string | null | undefined, scope?: CssScope): void {
  const pseudoSet = getPseudoClasses(view);
  const states = getVisualStateSet(view);
  const normalized = typeof state === 'string' ? state.trim().toLowerCase() : '';
  const nextState = normalized || 'normal';

  let changedPseudos: string[] | null = null;
  for (const prev of states) {
    if (prev !== nextState) {
      if (changedPseudos === null) changedPseudos = [];
      changedPseudos.push(prev);
    }
    pseudoSet.delete(prev);
  }
  states.clear();

  if (changedPseudos === null || !changedPseudos.includes(nextState)) {
    if (changedPseudos === null) changedPseudos = [nextState];
    else changedPseudos.push(nextState);
  }
  states.add(nextState);
  pseudoSet.add(nextState);

  const activeScope = scope ?? viewActiveScope.get(view);
  if (activeScope) {
    activeScope.applyForPseudoChanges(view, changedPseudos);
  }
}

/** Additively activate a visual state pseudo-class (preserving other active states). */
export function addVisualState(view: ViewBase, state: string, scope?: CssScope): void {
  const normalized = state.trim().toLowerCase();
  if (!normalized) {
    return;
  }
  const pseudoSet = getPseudoClasses(view);
  const states = getVisualStateSet(view);
  const changed: string[] = [normalized];
  if (normalized !== 'normal' && states.has('normal')) {
    states.delete('normal');
    pseudoSet.delete('normal');
    changed.push('normal');
  }
  states.add(normalized);
  pseudoSet.add(normalized);

  const activeScope = scope ?? viewActiveScope.get(view);
  activeScope?.applyForPseudoChanges(view, changed);
}

/** Deactivate a visual state pseudo-class and re-apply active CSS scope. */
export function removeVisualState(view: ViewBase, state: string, scope?: CssScope): void {
  const normalized = state.trim().toLowerCase();
  if (!normalized) {
    return;
  }
  const pseudoSet = getPseudoClasses(view);
  const states = getVisualStateSet(view);
  const changed: string[] = [normalized];
  states.delete(normalized);
  pseudoSet.delete(normalized);

  if (states.size === 0) {
    states.add('normal');
    pseudoSet.add('normal');
    changed.push('normal');
  }

  const activeScope = scope ?? viewActiveScope.get(view);
  activeScope?.applyForPseudoChanges(view, changed);
}

/* ============================================================================
 * Per-View CSS Custom Properties (`--var`)
 * ============================================================================ */

export function setCssVariable(
  view: ViewBase,
  name: string,
  value: string | null,
  inline = false,
): void {
  const mapStore = inline ? viewInlineCssVars : viewScopedCssVars;
  let vars = mapStore.get(view);
  if (value === null || value === undefined) {
    if (vars?.delete(name)) {
      cssVariablesVersion++;
    }
    return;
  }
  if (!vars) {
    vars = new Map<string, string>();
    mapStore.set(view, vars);
  }
  if (vars.get(name) !== value) {
    vars.set(name, value);
    cssVariablesVersion++;
  }
}

export function resetScopedCssVariables(view: ViewBase): void {
  const vars = viewScopedCssVars.get(view);
  if (vars && vars.size > 0) {
    vars.clear();
    cssVariablesVersion++;
  }
}

export function resetInlineCssVariables(view: ViewBase): void {
  const vars = viewInlineCssVars.get(view);
  if (vars && vars.size > 0) {
    vars.clear();
    cssVariablesVersion++;
  }
}

/**
 * Look up a CSS custom property (`--foo`) on `view`, checking inline vars first,
 * then scoped stylesheet vars, then walking up the `view.parent` chain.
 */
export function getCssVariable(view: ViewBase, name: string): string | null {
  let current: ViewBase | null | undefined = view;
  while (current) {
    const inlineVal = viewInlineCssVars.get(current)?.get(name);
    if (inlineVal !== undefined) {
      return inlineVal;
    }
    const scopedVal = viewScopedCssVars.get(current)?.get(name);
    if (scopedVal !== undefined) {
      return scopedVal;
    }
    current = current.parent;
  }
  const activeScope = viewActiveScope.get(view) ?? view.styleScope;
  if (activeScope) {
    const rootVal = activeScope.getRootCssVariable(name);
    if (rootVal !== null) {
      return rootVal;
    }
  }
  return null;
}

/**
 * Resolve `var(--foo, fallback)` expressions against `view`'s CSS variable cascade
 * with cycle detection and nested fallback support.
 * Returns `'unset'` when a required variable cannot be resolved.
 */
export function _evaluateCssVariableExpression(
  view: ViewBase,
  _cssName: string,
  value: string,
  reads?: Map<string, string | null>,
): string {
  if (typeof value !== 'string' || !isCssVariableExpression(value)) {
    return value;
  }
  const resolved = resolveCssVarExpression(
    value,
    (varName) => getCssVariable(view, varName),
    reads ? { reads } : undefined,
  );
  return resolved === null ? 'unset' : resolved;
}

/**
 * Resolve `var()`, `calc()`, `min()`, `max()`, and `clamp()` expressions against `view`,
 * returning `unsetValue` if resolution fails.
 */
export function _evaluateCssExpressions(
  view: ViewBase,
  property: string,
  value: string,
  reads?: Map<string, string | null>,
): string | UnsetValue {
  const afterVars = _evaluateCssVariableExpression(view, property, value, reads);
  if (afterVars === 'unset') {
    return unsetValue;
  }
  try {
    let evaluated = _evaluateCssCalcExpression(afterVars);
    if (hasCssMathFunction(evaluated)) {
      const media = getCssMediaContext();
      const rawFont = (view as unknown as { fontSize?: unknown }).fontSize;
      const fontSize = typeof rawFont === 'number' && Number.isFinite(rawFont) ? rawFont : 16;
      evaluated = substituteCssMath(evaluated, {
        fontSize,
        rootFontSize: media.fontSize,
        viewportWidth: media.width,
        viewportHeight: media.height,
      });
    }
    return evaluated;
  } catch {
    return unsetValue;
  }
}

/* ============================================================================
 * CSS `@import` / File Loader Registry (zero Node builtins; works headlessly & on Android)
 * ============================================================================ */

export type CssFileLoader = (
  url: string,
  importSource?: string,
) => string | { content: string; resolvedPath?: string } | null | undefined;

let customCssFileLoader: CssFileLoader | null = null;

/** Install a custom CSS file loader for `@import` and `Page.addCssFile()`. */
export function setCssFileLoader(loader: CssFileLoader | null): void {
  customCssFileLoader = loader;
}

export function getCssFileLoader(): CssFileLoader | null {
  return customCssFileLoader;
}

function extractCssModuleString(loaded: unknown): string | null {
  if (typeof loaded === 'string') {
    return loaded;
  }
  if (
    loaded &&
    typeof loaded === 'object' &&
    typeof (loaded as { default?: unknown }).default === 'string'
  ) {
    return (loaded as { default: string }).default;
  }
  return null;
}

/**
 * Load a CSS file referenced by `@import` or `Page.addCssFile()` using:
 * 1. Custom `setCssFileLoader` callback (if installed)
 * 2. Registered modules (`loadRegisteredModule` from `module-name-resolver`)
 * 3. `globalThis.loadModule` (legacy `@nativescript/core/globals` loader)
 */
export function loadCssFile(
  url: string,
  importSource?: string,
): { content: string; resolvedPath: string } | null {
  const raw = typeof url === 'string' ? url.trim() : '';
  if (!raw) {
    return null;
  }

  const stripped = stripAppSchemePrefix(raw);
  const candidates: string[] = [];
  const pushUnique = (p: string): void => {
    if (p && !candidates.includes(p)) {
      candidates.push(p);
    }
  };

  if (importSource) {
    const sourceParts = normalizePathSlashes(importSource).split('/');
    sourceParts.pop();
    const rel = joinPosixPaths(sourceParts.join('/'), stripped);
    pushUnique(rel);
  }
  pushUnique(raw);
  pushUnique(stripped);
  if (stripped.startsWith('./')) {
    pushUnique(stripped.slice(2));
  }

  if (customCssFileLoader) {
    for (const candidate of candidates) {
      const loaded = customCssFileLoader(candidate, importSource);
      if (typeof loaded === 'string') {
        return { content: loaded, resolvedPath: candidate };
      }
      if (loaded && typeof loaded === 'object' && typeof loaded.content === 'string') {
        return { content: loaded.content, resolvedPath: loaded.resolvedPath ?? candidate };
      }
    }
  }

  for (const candidate of candidates) {
    try {
      const loaded = loadRegisteredModule(candidate);
      const text = extractCssModuleString(loaded);
      if (text !== null) {
        return { content: text, resolvedPath: candidate };
      }
    } catch {
      // Try next candidate
    }
  }

  const g = globalThis as {
    loadModule?: (name: string, isExtension?: boolean) => unknown;
    moduleExists?: (name: string) => boolean;
  };
  if (typeof g.loadModule === 'function') {
    for (const candidate of candidates) {
      try {
        if (typeof g.moduleExists === 'function' && !g.moduleExists(candidate)) {
          continue;
        }
        const loaded = g.loadModule(candidate);
        const text = extractCssModuleString(loaded);
        if (text !== null) {
          return { content: text, resolvedPath: candidate };
        }
      } catch {
        // Try next candidate
      }
    }
  }

  return null;
}

/* ============================================================================
 * Global / Application Tagged Additional CSS Registry
 * ============================================================================ */

interface TaggedLayerDeclaration {
  path: readonly string[];
  tag?: string | number | undefined;
}

interface TaggedAdditionalStylesheet {
  tag?: string | number | undefined;
  rulesets: RuleSet[];
  keyframes: Keyframes[];
  layers: TaggedLayerDeclaration[];
}

const applicationAdditionalStylesheets: TaggedAdditionalStylesheet[] = [];
const applicationAdditionalRules: RuleSet[] = [];
const applicationAdditionalKeyframes: Keyframes[] = [];
const applicationAdditionalLayers: TaggedLayerDeclaration[] = [];
let applicationCssVersion = 0;
let nextAnonymousLayerId = 0;

function rebuildApplicationAdditionalCaches(): void {
  applicationAdditionalRules.length = 0;
  applicationAdditionalKeyframes.length = 0;
  applicationAdditionalLayers.length = 0;
  for (const sheet of applicationAdditionalStylesheets) {
    applicationAdditionalLayers.push(...sheet.layers);
    applicationAdditionalRules.push(...sheet.rulesets);
    applicationAdditionalKeyframes.push(...sheet.keyframes);
  }
}

function splitLayerNameSegments(name: string): string[] {
  return name
    .split('.')
    .map((s) => s.trim())
    .filter(Boolean);
}

function appendLayerPath(
  layerStack: readonly string[] | undefined,
  segs: readonly string[],
  layerDeclarations: (readonly string[])[],
): readonly string[] | undefined {
  if (segs.length === 0) {
    return layerStack;
  }
  const fullPath = layerStack && layerStack.length > 0 ? [...layerStack, ...segs] : segs.slice();
  layerDeclarations.push(fullPath);
  return fullPath;
}

function flattenParsedRules(
  nodes: readonly CssRule[],
  rulesets: RuleSet[],
  keyframes: Keyframes[],
  layerDeclarations: (readonly string[])[],
  mediaStack?: string[],
  layerStack?: readonly string[],
  importSource?: string,
  visitedImports?: Set<string>,
  topLevel = true,
): void {
  for (const node of nodes) {
    if (node.type === 'import') {
      if (!topLevel || !node.url) {
        continue;
      }
      const importLayerSegs = node.layer
        ? node.layer
        : node.anonymousLayer
          ? [`\u0000anon:${nextAnonymousLayerId++}`]
          : undefined;
      const nextLayer = importLayerSegs
        ? appendLayerPath(layerStack, importLayerSegs, layerDeclarations)
        : layerStack;
      const visited = visitedImports ?? new Set<string>();
      const loaded = loadCssFile(node.url, importSource);
      if (loaded && !visited.has(loaded.resolvedPath)) {
        visited.add(loaded.resolvedPath);
        const importedAst = parseCss(loaded.content);
        flattenParsedRules(
          importedAst.stylesheet.rules,
          rulesets,
          keyframes,
          layerDeclarations,
          mediaStack,
          nextLayer,
          loaded.resolvedPath,
          visited,
          true,
        );
      }
    } else if (node.type === 'layer-statement') {
      for (const rawName of node.names) {
        appendLayerPath(layerStack, splitLayerNameSegments(rawName), layerDeclarations);
      }
    } else if (node.type === 'layer') {
      const segs = node.name
        ? splitLayerNameSegments(node.name)
        : [`\u0000anon:${nextAnonymousLayerId++}`];
      const nextLayer = appendLayerPath(layerStack, segs, layerDeclarations);
      flattenParsedRules(
        node.rules,
        rulesets,
        keyframes,
        layerDeclarations,
        mediaStack,
        nextLayer,
        importSource,
        visitedImports,
        false,
      );
    } else if (node.type === 'keyframes') {
      keyframes.push({
        name: node.name,
        keyframes: node.keyframes.map((k) => ({
          values: k.values.slice(),
          declarations: k.declarations.map((d) => ({ property: d.property, value: d.value })),
        })),
        mediaQueryString:
          mediaStack && mediaStack.length > 0
            ? mediaStack.length === 1
              ? mediaStack[0]
              : mediaStack.slice()
            : undefined,
      });
    } else if (node.type === 'media') {
      const nextMedia = mediaStack ? [...mediaStack, node.media] : [node.media];
      flattenParsedRules(
        node.rules,
        rulesets,
        keyframes,
        layerDeclarations,
        nextMedia,
        layerStack,
        importSource,
        visitedImports,
        false,
      );
    } else if (node.type === 'rule') {
      const declarations: CssDeclaration[] = [];
      let containerQueries: string[] | undefined;
      for (const d of node.declarations) {
        if (d.property === CONTAINER_QUERY_MARKER) {
          const parsedQueries = d.value
            .split('\u001f')
            .map((q) => q.trim())
            .filter(Boolean);
          if (parsedQueries.length > 0) {
            containerQueries = containerQueries
              ? [...containerQueries, ...parsedQueries]
              : parsedQueries;
          }
          continue;
        }
        declarations.push(
          d.important
            ? { property: d.property, value: d.value, important: true }
            : { property: d.property, value: d.value },
        );
      }
      const ruleset: RuleSet = {
        selectors: node.selectors.slice(),
        declarations,
        mediaQueryString:
          mediaStack && mediaStack.length > 0
            ? mediaStack.length === 1
              ? mediaStack[0]
              : mediaStack.slice()
            : undefined,
        ...(containerQueries && containerQueries.length > 0 ? { containerQueries } : {}),
        layer: layerStack && layerStack.length > 0 ? layerStack.slice() : undefined,
      };
      const anims = CssAnimationParser.keyframeAnimationsFromCSSDeclarations(ruleset.declarations);
      if (anims) {
        ruleset.animations = anims;
      }
      rulesets.push(ruleset);
    }
  }
}

function parseCssToRulesAndKeyframes(
  cssText: string,
  importSource?: string,
): { rulesets: RuleSet[]; keyframes: Keyframes[]; layerDeclarations: (readonly string[])[] } {
  const rulesets: RuleSet[] = [];
  const keyframes: Keyframes[] = [];
  const layerDeclarations: (readonly string[])[] = [];
  if (!cssText || typeof cssText !== 'string') {
    return { rulesets, keyframes, layerDeclarations };
  }
  const flattenedCss = flattenContainerRules(cssText);
  const ast = parseCss(flattenedCss);
  const visited = importSource ? new Set<string>([importSource]) : new Set<string>();
  flattenParsedRules(
    ast.stylesheet.rules,
    rulesets,
    keyframes,
    layerDeclarations,
    undefined,
    undefined,
    importSource,
    visited,
  );
  return { rulesets, keyframes, layerDeclarations };
}

/**
 * Add global/application CSS rules & `@keyframes` tagged with an optional `tag`
 * so they can be selectively removed later via `removeTaggedAdditionalCSS(tag)`.
 */
function serializeCss2JsonAst(input: unknown): string {
  if (typeof input === 'string') {
    return input;
  }
  if (!input || typeof input !== 'object') {
    return '';
  }
  const sheet = (input as { stylesheet?: { rules?: unknown[] }; rules?: unknown[] }).stylesheet ?? (input as { rules?: unknown[] });
  const rules = Array.isArray(sheet?.rules) ? sheet.rules : [];
  if (rules.length === 0) {
    return '';
  }
  const chunks: string[] = [];
  const emitRules = (list: unknown[]): void => {
    for (const raw of list) {
      if (!raw || typeof raw !== 'object') continue;
      const rule = raw as {
        type?: string;
        selectors?: string[];
        declarations?: Array<{ type?: string; property?: string; value?: string }>;
        media?: string;
        rules?: unknown[];
        name?: string;
        keyframes?: Array<{ values?: string[]; declarations?: Array<{ property?: string; value?: string }> }>;
      };
      if (rule.type === 'rule' && Array.isArray(rule.selectors) && Array.isArray(rule.declarations)) {
        const decls = rule.declarations
          .filter((d) => d && d.property && d.value !== undefined)
          .map((d) => `${d.property}: ${d.value};`)
          .join(' ');
        if (decls) {
          chunks.push(`${rule.selectors.join(', ')} { ${decls} }`);
        }
      } else if (rule.type === 'media' && rule.media && Array.isArray(rule.rules)) {
        const nestedStart = chunks.length;
        emitRules(rule.rules);
        const body = chunks.splice(nestedStart).join('\n');
        if (body) {
          chunks.push(`@media ${rule.media} {\n${body}\n}`);
        }
      } else if (rule.type === 'keyframes' && rule.name && Array.isArray(rule.keyframes)) {
        const stops = rule.keyframes
          .map((kf) => {
            const vals = (kf.values ?? []).join(', ');
            const decls = (kf.declarations ?? [])
              .filter((d) => d && d.property && d.value !== undefined)
              .map((d) => `${d.property}: ${d.value};`)
              .join(' ');
            return `${vals} { ${decls} }`;
          })
          .join(' ');
        if (stops) {
          chunks.push(`@keyframes ${rule.name} { ${stops} }`);
        }
      }
    }
  };
  emitRules(rules);
  return chunks.join('\n');
}

function parseAdditionalStylesheet(
  cssText: string | Record<string, unknown>,
  tag?: string | number,
): TaggedAdditionalStylesheet | null {
  const normalizedCss = serializeCss2JsonAst(cssText);
  if (!normalizedCss) {
    return null;
  }
  const { rulesets, keyframes, layerDeclarations } = parseCssToRulesAndKeyframes(normalizedCss);
  if (layerDeclarations.length === 0 && rulesets.length === 0 && keyframes.length === 0) {
    return null;
  }
  if (tag !== undefined) {
    for (const r of rulesets) {
      r.tag = tag;
    }
    for (const kf of keyframes) {
      kf.tag = tag;
    }
  }
  return {
    tag,
    rulesets,
    keyframes,
    layers: layerDeclarations.map((path) => ({ path, tag })),
  };
}

export function addTaggedAdditionalCSS(cssText: string | Record<string, unknown>, tag?: string | number): boolean {
  const sheet = parseAdditionalStylesheet(cssText, tag);
  if (!sheet) {
    return false;
  }
  applicationAdditionalStylesheets.push(sheet);
  rebuildApplicationAdditionalCaches();
  applicationCssVersion++;
  return true;
}

/** Replace a tagged stylesheet at its existing cascade position (or append if absent). */
export function replaceTaggedAdditionalCSS(
  cssText: string | Record<string, unknown>,
  tag: string | number,
): boolean {
  if (tag === undefined) {
    return false;
  }
  const nextSheet = parseAdditionalStylesheet(cssText, tag);
  let firstIdx = -1;
  let removed = false;
  for (let i = applicationAdditionalStylesheets.length - 1; i >= 0; i--) {
    if (applicationAdditionalStylesheets[i]!.tag === tag) {
      firstIdx = i;
      applicationAdditionalStylesheets.splice(i, 1);
      removed = true;
    }
  }
  if (nextSheet) {
    if (firstIdx >= 0) {
      applicationAdditionalStylesheets.splice(firstIdx, 0, nextSheet);
    } else {
      applicationAdditionalStylesheets.push(nextSheet);
    }
  } else if (!removed) {
    return false;
  }
  rebuildApplicationAdditionalCaches();
  applicationCssVersion++;
  return true;
}

/** Remove all global/application CSS rules & `@keyframes` previously added with `tag`. */
export function removeTaggedAdditionalCSS(tag: string | number): boolean {
  let removed = false;
  for (let i = applicationAdditionalStylesheets.length - 1; i >= 0; i--) {
    if (applicationAdditionalStylesheets[i]!.tag === tag) {
      applicationAdditionalStylesheets.splice(i, 1);
      removed = true;
    }
  }
  if (removed) {
    rebuildApplicationAdditionalCaches();
    applicationCssVersion++;
  }
  return removed;
}

/** Clear all tagged additional CSS rules & keyframes (primarily useful for test teardown). */
export function clearTaggedAdditionalCSS(): void {
  if (applicationAdditionalStylesheets.length > 0) {
    applicationAdditionalStylesheets.length = 0;
    rebuildApplicationAdditionalCaches();
    applicationCssVersion++;
  }
}

export function getApplicationCssVersion(): number {
  return applicationCssVersion;
}

/* ============================================================================
 * Property Lookup & Application (with CSS Wide Keywords)
 * ============================================================================ */

const KEBAB_RE = /-([a-z])/g;
function kebabToCamel(name: string): string {
  return name.replace(KEBAB_RE, (_, ch: string) => ch.toUpperCase());
}

const CSS_WIDE_KEYWORDS = new Set(['initial', 'unset', 'revert', 'inherit']);

const CSS_COLOR_PROPERTIES = new Set([
  'color',
  'background-color',
  'border-top-color',
  'border-right-color',
  'border-bottom-color',
  'border-left-color',
  'placeholder-color',
  'tint-color',
  'tab-text-color',
  'tab-background-color',
  'selected-tab-text-color',
  'android-selected-tab-highlight-color',
  'separator-color',
  'selected-background-color',
  'selected-text-color',
  'android-status-bar-background',
  'clear-button-color',
  'off-background-color',
]);

const CSS_PERCENT_LENGTH_PROPERTIES = new Set([
  'width',
  'height',
  'max-width',
  'max-height',
]);

const CSS_LENGTH_PROPERTIES = new Set([
  'min-width',
  'min-height',
]);

interface FoundPropertyDescriptor {
  descriptor: PropertyDescriptorLike | CssAnimationProperty<any, any>;
  onStyle: boolean;
  viaStyleSetter?: boolean;
  styleKey?: string;
}

const propDescriptorCache = new WeakMap<
  object,
  { version: number; styleProto: object | null; animCount: number; map: Map<string, FoundPropertyDescriptor | null> }
>();

function findPropertyDescriptorUncached(
  view: ViewBase,
  styleObj: object | undefined,
  cssName: string,
): FoundPropertyDescriptor | null {
  const camel = kebabToCamel(cssName);

  // Check plugin/custom properties registered directly on `Style` FIRST (e.g. MasonKit's
  // `gap`, `top`, `left`, `padding`, `order`, `transform`, `box-shadow`, or user
  // `customCssProperty.register(Style)`), so `View`-registered compat properties do not
  // shadow `Style`-registered plugin properties.
  if (styleObj && typeof styleObj === 'object') {
    const styleProps = getRegisteredProperties(styleObj);
    const styleProto = Object.getPrototypeOf(styleObj) as object | null;
    for (let i = styleProps.length - 1; i >= 0; i--) {
      const prop = styleProps[i]!;
      let matchedKey: string | null = null;
      if (prop instanceof CssProperty || prop instanceof ShorthandProperty) {
        if (prop.cssName === cssName) {
          matchedKey = prop.cssName;
        } else if (prop.name === cssName || prop.name === camel) {
          matchedKey = prop.name;
        }
      } else if (prop.name === cssName || prop.name === camel) {
        matchedKey = prop.name;
      }
      if (matchedKey !== null) {
        const liveDesc = styleProto ? Object.getOwnPropertyDescriptor(styleProto, matchedKey) : undefined;
        const regDesc = getRegisteredPropertyDescriptor(styleObj, matchedKey);
        const viaStyleSetter = Boolean(
          liveDesc && typeof liveDesc.set === 'function' && regDesc && liveDesc.set !== regDesc.set,
        );
        return { descriptor: prop, onStyle: true, viaStyleSetter, styleKey: matchedKey };
      }
    }
  }

  const registered = getRegisteredProperties(view);
  const styleProto =
    styleObj && typeof styleObj === 'object'
      ? (Object.getPrototypeOf(styleObj) as object | null)
      : null;
  for (const prop of registered) {
    let matchedKey: string | null = null;
    if (prop instanceof CssProperty || prop instanceof ShorthandProperty) {
      if (prop.cssName === cssName) {
        matchedKey = prop.cssName;
      } else if (prop.name === cssName || prop.name === camel) {
        matchedKey = prop.name;
      }
    } else if (prop.name === cssName || prop.name === camel) {
      matchedKey = prop.name;
    }
    if (matchedKey !== null) {
      // Honor foreign/plugin shadow prototypes installed on `view.style` (e.g. MasonKit's
      // `adoptForeignLayout` `Object.setPrototypeOf(style, foreignProto)`) that wrap core
      // `Style` setters to mirror dynamic CSS changes into a foreign layout engine.
      if (styleProto !== null && styleProto !== Style.prototype) {
        const candidateKeys =
          prop instanceof CssProperty || prop instanceof ShorthandProperty
            ? [prop.cssName, prop.name]
            : [prop.name];
        for (let k = 0; k < candidateKeys.length; k++) {
          const key = candidateKeys[k];
          if (!key) continue;
          const ownShadowDesc = Object.getOwnPropertyDescriptor(styleProto, key);
          if (ownShadowDesc && typeof ownShadowDesc.set === 'function') {
            return { descriptor: prop, onStyle: true, viaStyleSetter: true, styleKey: key };
          }
        }
      }
      return { descriptor: prop, onStyle: false };
    }
  }

  const animProp = CssAnimationProperty._getByCssName(cssName) ?? CssAnimationProperty._getByCssName(camel);
  if (animProp) {
    const onStyle = Boolean(styleObj && animProp.name in styleObj && !(animProp.name in view));
    return { descriptor: animProp, onStyle };
  }

  return null;
}

function findPropertyDescriptor(
  view: ViewBase,
  cssName: string,
): FoundPropertyDescriptor | null {
  const viewProto = Object.getPrototypeOf(view) as object | null;
  const styleObj = (view as unknown as { style?: object }).style;
  if (!viewProto) {
    return findPropertyDescriptorUncached(view, styleObj, cssName);
  }
  const styleProto = styleObj && typeof styleObj === 'object' ? (Object.getPrototypeOf(styleObj) as object | null) : null;
  const version = getRegisteredPropsVersion();
  const animCount = CssAnimationProperty._hasAnyPropertySet()
    ? CssAnimationProperty._getPropertyNames().length
    : 0;
  let entry = propDescriptorCache.get(viewProto);
  if (
    !entry ||
    entry.version !== version ||
    entry.styleProto !== styleProto ||
    entry.animCount !== animCount
  ) {
    entry = { version, styleProto, animCount, map: new Map() };
    propDescriptorCache.set(viewProto, entry);
  }
  if (entry.map.has(cssName)) {
    return entry.map.get(cssName) ?? null;
  }
  const found = findPropertyDescriptorUncached(view, styleObj, cssName);
  entry.map.set(cssName, found);
  return found;
}

function syncPercentMarginEdges(view: ViewBase, cssName: string, rawValue: unknown): void {
  if (
    cssName !== 'margin' &&
    cssName !== 'margin-top' &&
    cssName !== 'margin-right' &&
    cssName !== 'margin-bottom' &&
    cssName !== 'margin-left'
  ) {
    return;
  }
  const style = (view as unknown as {
    style?: { _setPercentEdge?: (prop: string, val: any) => void };
  }).style;
  if (!style || typeof style._setPercentEdge !== 'function') {
    return;
  }

  if (rawValue === unsetValue || rawValue === undefined) {
    if (cssName === 'margin') {
      style._setPercentEdge('marginTop', undefined);
      style._setPercentEdge('marginRight', undefined);
      style._setPercentEdge('marginBottom', undefined);
      style._setPercentEdge('marginLeft', undefined);
    } else {
      style._setPercentEdge(kebabToCamel(cssName), undefined);
    }
    return;
  }

  if (typeof rawValue !== 'string') {
    return;
  }

  if (cssName === 'margin') {
    const parts = rawValue.trim().split(/[\s,]+/).filter(Boolean);
    if (parts.length === 0) return;
    const parsed = parts.map((p) => PercentLength.parse(p));
    const [t, r, b, l] =
      parsed.length === 1
        ? [parsed[0]!, parsed[0]!, parsed[0]!, parsed[0]!]
        : parsed.length === 2
          ? [parsed[0]!, parsed[1]!, parsed[0]!, parsed[1]!]
          : parsed.length === 3
            ? [parsed[0]!, parsed[1]!, parsed[2]!, parsed[1]!]
            : [parsed[0]!, parsed[1]!, parsed[2]!, parsed[3]!];
    const applyEdge = (name: string, val: any) => {
      style._setPercentEdge!(name, val && typeof val === 'object' ? val : undefined);
    };
    applyEdge('marginTop', t);
    applyEdge('marginRight', r);
    applyEdge('marginBottom', b);
    applyEdge('marginLeft', l);
  } else {
    const parsed = PercentLength.parse(rawValue.trim());
    style._setPercentEdge(
      kebabToCamel(cssName),
      parsed && typeof parsed === 'object' ? parsed : undefined,
    );
  }
}

function isPropertyKeyword(value: unknown): value is 'initial' | 'unset' | 'revert' | 'inherit' {
  return typeof value === 'string' && CSS_WIDE_KEYWORDS.has(value.trim().toLowerCase());
}

/**
 * Apply a single resolved CSS declaration value to `view` under either `'css'` or `'local'` origin,
 * honoring `ValueSource` precedence (`default < inherited < css < local`) and CSS-wide keywords
 * (`initial`, `unset`, `revert`, `inherit`).
 */
export function applyCssPropertyValue(
  view: ViewBase,
  cssName: string,
  rawValue: unknown,
  origin: 'css' | 'local' = 'css',
): AppliedCssRecord | null {
  // Special CSS property: `class` maps to `className`
  if (cssName === 'class') {
    const val = rawValue === unsetValue || rawValue === undefined ? '' : String(rawValue);
    view.className = val;
    return { cssName, descriptor: null, targetKey: 'className' };
  }

  // Sync `@container` query configuration (`container-type`, `container-name`, `container`)
  if (cssName === 'container-type') {
    const str =
      rawValue === unsetValue || rawValue === undefined || isPropertyKeyword(rawValue)
        ? 'normal'
        : String(rawValue).trim().toLowerCase();
    const type: ContainerType = str === 'size' || str === 'inline-size' ? str : 'normal';
    setContainerConfig(view, { type });
  } else if (cssName === 'container-name') {
    const str =
      rawValue === unsetValue || rawValue === undefined || isPropertyKeyword(rawValue)
        ? 'none'
        : String(rawValue).trim();
    setContainerConfig(view, { name: str });
  } else if (cssName === 'container') {
    if (rawValue === unsetValue || rawValue === undefined || isPropertyKeyword(rawValue)) {
      setContainerConfig(view, { type: 'normal', name: 'none' });
      const styleObj = (view as unknown as { style?: Record<string, unknown> }).style;
      if (styleObj) {
        styleObj['containerType'] = 'normal';
        styleObj['containerName'] = 'none';
      }
      return { cssName, descriptor: null, targetKey: 'container', onStyle: true };
    }
    const parsed = parseContainerShorthand(String(rawValue));
    setContainerConfig(view, { type: parsed.type, name: parsed.names });
    const styleObj = (view as unknown as { style?: Record<string, unknown> }).style;
    if (styleObj) {
      styleObj['containerType'] = parsed.type;
      styleObj['containerName'] = parsed.names.length > 0 ? parsed.names.join(' ') : 'none';
    }
    return { cssName, descriptor: null, targetKey: 'container', onStyle: true };
  }

  const found = findPropertyDescriptor(view, cssName);

  // Expand CSS `transform` shorthand onto individual transform CssProperties when no plugin
  // (e.g. MasonKit) registered a custom `transform` property on `Style`.
  if (cssName === 'transform' && origin === 'css' && !found?.onStyle) {
    const isReset = rawValue === unsetValue || rawValue === undefined || isPropertyKeyword(rawValue);
    const t = isReset ? null : transformConverter(String(rawValue));
    const pairs: Array<[string, number | UnsetValue]> = t
      ? [
          ['translate-x', t.translate.x],
          ['translate-y', t.translate.y],
          ['scale-x', t.scale.x],
          ['scale-y', t.scale.y],
          ['rotate', t.rotate.z],
          ['rotate-x', t.rotate.x],
          ['rotate-y', t.rotate.y],
        ]
      : [
          ['translate-x', unsetValue],
          ['translate-y', unsetValue],
          ['scale-x', unsetValue],
          ['scale-y', unsetValue],
          ['rotate', unsetValue],
          ['rotate-x', unsetValue],
          ['rotate-y', unsetValue],
        ];
    for (let i = 0; i < pairs.length; i++) {
      const [subName, subVal] = pairs[i]!;
      applyCssPropertyValue(view, subName, subVal, 'css');
    }
    return { cssName, descriptor: null, targetKey: 'transform', onStyle: true };
  }

  // Expand Mason/W3C shorthands (`flex`, `inset`, `inset-inline`, `place-items`, `margin-inline`,
  // `padding-block`, `border`, `border-top/right/bottom/left`, 2-value `gap`, 2-value `overflow`)
  // when no custom Style plugin property overrides them.
  if (!found?.onStyle) {
    const expandedPairs = expandMasonShorthand(cssName, rawValue);
    if (expandedPairs !== null) {
      const subRecords: AppliedCssRecord[] = [];
      for (let i = 0; i < expandedPairs.length; i++) {
        const [subProp, subVal] = expandedPairs[i]!;
        const subRec = applyCssPropertyValue(view, subProp, subVal, origin);
        if (subRec) {
          subRecords.push(subRec);
        }
      }
      return {
        cssName,
        descriptor: null,
        targetKey: cssName,
        expanded: subRecords,
      };
    }
  }

  // Clear any previously stored raw CSS math override for this property unless rewritten below
  if (masonRawCssMathValues.get(view)?.has(cssName)) {
    setMasonRawCssMathValue(view, cssName, null);
  }

  // Preserve W3C CSS math functions (`min()`, `max()`, `clamp()`, mixed-unit `calc()`) on Mason v2 views
  if (
    typeof rawValue === 'string' &&
    CSS_MATH_FN_RE.test(rawValue) &&
    (view as unknown as { isMasonV2?: boolean }).isMasonV2 === true
  ) {
    setMasonRawCssMathValue(view, cssName, rawValue.trim());
    return { cssName, descriptor: found?.descriptor ?? null, targetKey: cssName, rawMathProp: cssName };
  }

  const descriptor = found?.descriptor ?? null;
  const onStyle = found?.onStyle ?? false;
  const viaStyleSetter = found?.viaStyleSetter ?? false;
  const styleKey = found?.styleKey ?? descriptor?.name ?? kebabToCamel(cssName);
  const target: any = onStyle ? (view as unknown as { style: any }).style : view;
  const camel = kebabToCamel(cssName);

  // Handle CSS-wide keywords
  if (isPropertyKeyword(rawValue)) {
    const keyword = rawValue.trim().toLowerCase() as 'initial' | 'unset' | 'revert' | 'inherit';
    syncPercentMarginEdges(view, cssName, unsetValue);
    if (viaStyleSetter) {
      runWithPropertyOrigin(origin === 'css' ? 'css' : 'script', () => {
        target[styleKey] = unsetValue;
      });
      return { cssName, descriptor, targetKey: styleKey, onStyle: true, viaStyleSetter: true };
    }
    applyCssKeyword(target, descriptor, camel, keyword, origin);
    return { cssName, descriptor, targetKey: descriptor?.name ?? camel, onStyle };
  }

  syncPercentMarginEdges(view, cssName, rawValue);

  let effectiveValue = rawValue;
  if (typeof effectiveValue === 'string' && hasExternalColorConstructor()) {
    if (CSS_COLOR_PROPERTIES.has(cssName)) {
      effectiveValue = parseCssColorValue(effectiveValue);
    } else if (CSS_PERCENT_LENGTH_PROPERTIES.has(cssName)) {
      effectiveValue = PercentLength.parse(effectiveValue);
    } else if (CSS_LENGTH_PROPERTIES.has(cssName)) {
      effectiveValue = Length.parse(effectiveValue);
    }
  }

  if (viaStyleSetter) {
    runWithPropertyOrigin(origin === 'css' ? 'css' : 'script', () => {
      target[styleKey] = effectiveValue;
    });
    return { cssName, descriptor, targetKey: styleKey, onStyle: true, viaStyleSetter: true };
  }

  if (descriptor instanceof ShorthandProperty) {
    if (origin === 'css') {
      descriptor.setCssValue(target, effectiveValue as any);
    } else {
      target[descriptor.name] = effectiveValue;
    }
    return { cssName, descriptor, targetKey: descriptor.name, onStyle };
  }

  if (descriptor instanceof CssProperty) {
    if (origin === 'css') {
      descriptor.setCssValue(target, effectiveValue as any);
    } else {
      target[descriptor.name] = effectiveValue;
    }
    return { cssName, descriptor, targetKey: descriptor.name, onStyle };
  }

  if (descriptor instanceof CssAnimationProperty) {
    if (origin === 'css') {
      descriptor.setCssValue(target, effectiveValue as any);
    } else {
      descriptor.setLocalValue(target, effectiveValue as any);
    }
    return { cssName, descriptor, targetKey: descriptor.name, onStyle };
  }

  if (descriptor instanceof Property) {
    target[descriptor.name] = effectiveValue;
    return { cssName, descriptor, targetKey: descriptor.name, onStyle };
  }

  // Fallback to plain property on view if present, or on `view.style` (e.g. `selected-tab-text-color`)
  if (camel in view) {
    (view as unknown as Record<string, unknown>)[camel] = effectiveValue;
    return { cssName, descriptor: null, targetKey: camel };
  }
  const styleObj = (view as unknown as { style?: Record<string, unknown> }).style;
  if (styleObj && typeof styleObj === 'object' && camel in styleObj) {
    styleObj[camel] = effectiveValue;
    return { cssName, descriptor: null, targetKey: camel, onStyle: true };
  }

  return null;
}

function applyCssKeyword(
  view: ViewBase,
  descriptor: PropertyDescriptorLike | CssAnimationProperty<any, any> | null,
  camelName: string,
  keyword: 'initial' | 'unset' | 'revert' | 'inherit',
  origin: 'css' | 'local',
): void {
  if (descriptor instanceof ShorthandProperty) {
    if (origin === 'css') {
      descriptor.setCssValue(view, unsetValue);
    } else {
      (view as unknown as Record<string, unknown>)[descriptor.name] = unsetValue;
    }
    return;
  }

  if (descriptor instanceof InheritedCssProperty) {
    if (keyword === 'initial') {
      // `initial` sets the property explicitly to its `defaultValue`, blocking parent inheritance.
      // Wrap `undefined` in `WrappedValue` so `InheritedCssProperty` records the slot instead of treating it as reset.
      const initialVal =
        descriptor.defaultValue === undefined
          ? WrappedValue.wrap(undefined)
          : descriptor.defaultValue;
      if (origin === 'css') {
        descriptor.setCssValue(view, initialVal as any);
      } else {
        (view as unknown as Record<string, unknown>)[descriptor.name] = initialVal;
      }
      return;
    }

    if (keyword === 'unset' || keyword === 'revert') {
      if (origin === 'css') {
        descriptor.setCssValue(view, unsetValue);
      } else {
        (view as unknown as Record<string, unknown>)[descriptor.name] = unsetValue;
      }
      return;
    }

    // `inherit`: adopt parent's effective value
    if (origin === 'local' && descriptor.isCssValueSet(view)) {
      const parentVal = view.parent
        ? (view.parent as unknown as Record<string, unknown>)[descriptor.name]
        : descriptor.defaultValue;
      const boxed = parentVal === undefined ? WrappedValue.wrap(undefined) : parentVal;
      (view as unknown as Record<string, unknown>)[descriptor.name] = boxed;
    } else if (origin === 'css') {
      descriptor.setCssValue(view, unsetValue);
    } else {
      (view as unknown as Record<string, unknown>)[descriptor.name] = unsetValue;
    }
    return;
  }

  if (descriptor instanceof CssProperty) {
    if (keyword === 'initial') {
      if (origin === 'css') {
        descriptor.setCssValue(view, unsetValue);
      } else if (descriptor.isCssValueSet(view)) {
        const initialVal =
          descriptor.defaultValue === undefined
            ? WrappedValue.wrap(undefined)
            : descriptor.defaultValue;
        (view as unknown as Record<string, unknown>)[descriptor.name] = initialVal;
      } else {
        (view as unknown as Record<string, unknown>)[descriptor.name] = unsetValue;
      }
      return;
    }

    if (keyword === 'unset') {
      if (origin === 'css') {
        descriptor.setCssValue(view, unsetValue);
      } else if (descriptor.isCssValueSet(view)) {
        const initialVal =
          descriptor.defaultValue === undefined
            ? WrappedValue.wrap(undefined)
            : descriptor.defaultValue;
        (view as unknown as Record<string, unknown>)[descriptor.name] = initialVal;
      } else {
        (view as unknown as Record<string, unknown>)[descriptor.name] = unsetValue;
      }
      return;
    }

    if (keyword === 'revert') {
      if (origin === 'css') {
        descriptor.setCssValue(view, unsetValue);
      } else {
        (view as unknown as Record<string, unknown>)[descriptor.name] = unsetValue;
      }
      return;
    }

    // `inherit` for non-inherited CssProperty
    const parentVal =
      view.parent && descriptor.isSet(view.parent)
        ? (view.parent as unknown as Record<string, unknown>)[descriptor.name]
        : unsetValue;
    if (origin === 'css') {
      descriptor.setCssValue(view, parentVal as any);
    } else {
      (view as unknown as Record<string, unknown>)[descriptor.name] = parentVal;
    }
    return;
  }

  if (descriptor instanceof CssAnimationProperty) {
    if (origin === 'css') {
      descriptor.setCssValue(view, unsetValue);
    } else {
      descriptor.setLocalValue(view, unsetValue);
    }
    return;
  }

  if (descriptor instanceof Property) {
    (view as unknown as Record<string, unknown>)[descriptor.name] = unsetValue;
    return;
  }

  if (camelName in view) {
    (view as unknown as Record<string, unknown>)[camelName] = undefined;
  }
}

function unsetAppliedRecord(view: ViewBase, record: AppliedCssRecord): void {
  if (record.expanded && record.expanded.length > 0) {
    for (let i = 0; i < record.expanded.length; i++) {
      unsetAppliedRecord(view, record.expanded[i]!);
    }
    return;
  }
  if (record.rawMathProp) {
    setMasonRawCssMathValue(view, record.rawMathProp, null);
    return;
  }
  const { descriptor, targetKey, onStyle, cssName, viaStyleSetter } = record;
  if (viaStyleSetter) {
    const target: any = onStyle ? (view as unknown as { style: any }).style : view;
    syncPercentMarginEdges(view, cssName, unsetValue);
    try {
      runWithPropertyOrigin('css', () => {
        target[targetKey] = unsetValue;
      });
    } catch {
      // Ignore reset errors on custom properties
    }
    return;
  }
  if (cssName === 'transform') {
    applyCssPropertyValue(view, 'transform', unsetValue, 'css');
    return;
  }
  const target: any = onStyle ? (view as unknown as { style: any }).style : view;
  syncPercentMarginEdges(view, cssName, unsetValue);
  try {
    if (descriptor instanceof ShorthandProperty) {
      descriptor.setCssValue(target, unsetValue);
    } else if (descriptor instanceof CssProperty) {
      descriptor.setCssValue(target, unsetValue);
    } else if (descriptor instanceof CssAnimationProperty) {
      descriptor.setCssValue(target, unsetValue);
    } else if (descriptor instanceof Property) {
      target[descriptor.name] = unsetValue;
    } else if (targetKey in target) {
      target[targetKey] = onStyle ? unsetValue : undefined;
    }
  } catch {
    // Ignore reset errors on custom properties
  }
}

/**
 * Reset all CSS-originated property values on `view` (and optionally its subtree),
 * preserving any explicit local script overrides.
 */
export function resetCssValues(view: ViewBase, recursive = true): void {
  viewLastApplied.delete(view);
  const applied = viewAppliedCss.get(view);
  if (applied) {
    for (const record of applied.values()) {
      unsetAppliedRecord(view, record);
    }
    applied.clear();
  }
  resetScopedCssVariables(view);
  clearGeneratedContent(view);

  const running = viewActiveAnimations.get(view);
  if (running) {
    for (const anim of running) {
      if (anim.isPlaying) {
        anim.cancel();
      }
    }
    viewActiveAnimations.delete(view);
  }
  CssTransitionManager.cancelTransitions(view);

  if (recursive) {
    if (typeof view.eachChild === 'function') {
      view.eachChild((child) => {
        resetCssValues(child, true);
        return true;
      });
    } else {
      for (const child of view._children) {
        resetCssValues(child, true);
      }
    }
  }
}

/* ============================================================================
 * Inline Style Application (`applyInlineStyle`)
 * ============================================================================ */

/**
 * Apply an inline CSS declaration string (e.g. `'color: red; margin-top: 20;'`)
 * as local values on `view`. Replaces previous inline declarations so removed ones
 * fall back to stylesheet/inherited/default values.
 */
export function applyInlineStyle(view: ViewBase, styleStr: string): void {
  const declarations = parseInlineDeclarations(styleStr);

  // Reset inline CSS variables and register new ones first
  const hadInlineVars = (viewInlineCssVars.get(view)?.size ?? 0) > 0;
  resetInlineCssVariables(view);
  const nextDeclared = new Set<string>();
  const varDecls: CssDeclaration[] = [];
  const propDecls: CssDeclaration[] = [];

  for (const decl of declarations) {
    if (isCssVariable(decl.property)) {
      varDecls.push(decl);
    } else {
      propDecls.push(decl);
      nextDeclared.add(decl.property);
    }
  }

  // Register static inline vars first, then settle expression vars
  for (const decl of varDecls) {
    if (!isCssVariableExpression(decl.value) && !isCssCalcExpression(decl.value)) {
      setCssVariable(view, decl.property, decl.value, true);
    }
  }
  for (const decl of varDecls) {
    if (isCssVariableExpression(decl.value) || isCssCalcExpression(decl.value)) {
      const evaluated = _evaluateCssExpressions(view, decl.property, decl.value);
      setCssVariable(view, decl.property, evaluated === unsetValue ? null : evaluated, true);
    }
  }

  // Unset previously set inline properties that are not in the new inline style string
  const prevInline = viewInlineProps.get(view);
  if (prevInline) {
    for (const oldProp of prevInline) {
      if (!nextDeclared.has(oldProp)) {
        try {
          applyCssPropertyValue(view, oldProp, unsetValue, 'local');
        } catch {
          // Ignore unset failures
        }
      }
    }
  }

  const appliedSet = new Set<string>();
  for (const decl of propDecls) {
    try {
      const value =
        isCssVariableExpression(decl.value) ||
        isCssCalcExpression(decl.value) ||
        hasCssMathFunction(decl.value)
          ? _evaluateCssExpressions(view, decl.property, decl.value)
          : decl.value;
      applyCssPropertyValue(view, decl.property, value, 'local');
      appliedSet.add(decl.property);
    } catch {
      // Invalid inline values are ignored without crashing
    }
  }

  viewInlineProps.set(view, appliedSet);

  // If inline style updated or cleared CSS variables and the view belongs to an active scope, re-apply CSS
  if (varDecls.length > 0 || hadInlineVars) {
    const ownScope = view.styleScope;
    const scope =
      ownScope && ownScope._hasExplicitCss
        ? ownScope
        : (viewActiveScope.get(view) ?? ownScope);
    scope?.apply(view);
  }
}

/* ============================================================================
 * CssScope (and StyleScope alias)
 * ============================================================================ */

/**
 * Diff & reconcile `varEntries` against existing `viewScopedCssVars` on `view`.
 * Only bumps `cssVariablesVersion` once when a variable value actually changed,
 * was added, or was removed. Returns `true` if any scoped variable changed.
 */
function reconcileScopedCssVariables(
  view: ViewBase,
  varEntries: ReadonlyMap<string, string>,
): boolean {
  const existing = viewScopedCssVars.get(view);
  if (varEntries.size === 0) {
    if (existing && existing.size > 0) {
      existing.clear();
      cssVariablesVersion++;
      return true;
    }
    return false;
  }

  let exprNames: string[] | null = null;
  for (const [name, rawVal] of varEntries) {
    if (isCssVariableExpression(rawVal) || isCssCalcExpression(rawVal)) {
      if (exprNames === null) exprNames = [];
      exprNames.push(name);
    }
  }

  // Fast path: all scoped vars are static strings (zero Map snapshot allocations!)
  if (exprNames === null) {
    let vars = existing;
    if (!vars) {
      vars = new Map<string, string>();
      viewScopedCssVars.set(view, vars);
    }
    let changed = false;
    if (vars.size > 0) {
      for (const oldName of vars.keys()) {
        if (!varEntries.has(oldName)) {
          vars.delete(oldName);
          changed = true;
        }
      }
    }
    for (const [name, rawVal] of varEntries) {
      if (vars.get(name) !== rawVal) {
        vars.set(name, rawVal);
        changed = true;
      }
    }
    if (changed) {
      cssVariablesVersion++;
    }
    return changed;
  }

  // Expression vars path: preserve exact cycle/forward-ref semantics via clean settle,
  // then diff against previous snapshot and bump `cssVariablesVersion` at most once.
  const prevSnapshot = existing && existing.size > 0 ? new Map(existing) : null;
  let vars = existing;
  if (!vars) {
    vars = new Map<string, string>();
    viewScopedCssVars.set(view, vars);
  } else {
    vars.clear();
  }

  for (const [name, rawVal] of varEntries) {
    if (!isCssVariableExpression(rawVal) && !isCssCalcExpression(rawVal)) {
      vars.set(name, rawVal);
    }
  }

  for (let pass = 0; pass < exprNames.length; pass++) {
    let passChanged = false;
    for (let i = 0; i < exprNames.length; i++) {
      const name = exprNames[i]!;
      const rawVal = varEntries.get(name)!;
      const evaluated = _evaluateCssExpressions(view, name, rawVal);
      const nextVal = evaluated === unsetValue ? null : evaluated;
      const prevVal = vars.get(name) ?? null;
      if (nextVal !== prevVal) {
        if (nextVal === null) {
          vars.delete(name);
        } else {
          vars.set(name, nextVal);
        }
        passChanged = true;
      }
    }
    if (!passChanged) {
      break;
    }
  }

  let changed = false;
  if (prevSnapshot === null) {
    changed = vars.size > 0;
  } else if (prevSnapshot.size !== vars.size) {
    changed = true;
  } else {
    for (const [k, v] of vars) {
      if (prevSnapshot.get(k) !== v) {
        changed = true;
        break;
      }
    }
  }

  if (changed) {
    cssVariablesVersion++;
  }
  return changed;
}

function isPureRootParsedSelector(sel: ParsedSelector): boolean {
  if (sel.compounds.length !== 1) return false;
  const c = sel.compounds[0]!;
  if (c.universal || c.type !== undefined || c.id !== undefined) return false;
  if (c.classes.length > 0 || c.attributes.length > 0) return false;
  if (c.pseudoClasses.length !== 1) return false;
  const p = c.pseudoClasses[0]!;
  return p.kind === 'simple' && p.name === 'root';
}

interface SelectorMetadataAccumulator {
  attrNames: Set<string>;
  hasCombinators: boolean;
  hasSiblingOrStructural: boolean;
  hoverClasses: Set<string>;
  hoverTypes: Set<string>;
  hoverIds: Set<string>;
  hasUniversalHover: boolean;
  ancestorCombinatorClasses: Set<string>;
  ancestorCombinatorPseudos: Set<string>;
  ancestorCombinatorTypes: Set<string>;
  ancestorCombinatorIds: Set<string>;
  ancestorCombinatorAttrs: Set<string>;
  hasUnboundedAncestorCombinator: boolean;
}

function createSelectorMetadataAccumulator(): SelectorMetadataAccumulator {
  return {
    attrNames: new Set<string>(),
    hasCombinators: false,
    hasSiblingOrStructural: false,
    hoverClasses: new Set<string>(),
    hoverTypes: new Set<string>(),
    hoverIds: new Set<string>(),
    hasUniversalHover: false,
    ancestorCombinatorClasses: new Set<string>(),
    ancestorCombinatorPseudos: new Set<string>(),
    ancestorCombinatorTypes: new Set<string>(),
    ancestorCombinatorIds: new Set<string>(),
    ancestorCombinatorAttrs: new Set<string>(),
    hasUnboundedAncestorCombinator: false,
  };
}

function parsedSelectorHasHover(sel: ParsedSelector): boolean {
  for (let i = 0; i < sel.compounds.length; i++) {
    if (compoundHasHover(sel.compounds[i]!)) return true;
  }
  return false;
}

function compoundHasHover(c: CompoundSelector): boolean {
  for (let i = 0; i < c.pseudoClasses.length; i++) {
    const p = c.pseudoClasses[i]!;
    if (p.kind === 'simple') {
      if (p.name === 'hover') return true;
    } else if (p.kind === 'not' || p.kind === 'is' || p.kind === 'where') {
      for (let j = 0; j < p.selectors.length; j++) {
        if (parsedSelectorHasHover(p.selectors[j]!)) return true;
      }
    }
  }
  return false;
}

function recordCompoundHoverTrigger(c: CompoundSelector, acc: SelectorMetadataAccumulator): void {
  if (c.id) {
    acc.hoverIds.add(c.id);
    return;
  }
  if (c.classes.length > 0) {
    acc.hoverClasses.add(c.classes[0]!);
    return;
  }
  if (c.type && c.type !== '*') {
    acc.hoverTypes.add(normalizeCssType(c.type));
    return;
  }
  acc.hasUniversalHover = true;
}

function collectCompoundHoverMetadata(c: CompoundSelector, acc: SelectorMetadataAccumulator): void {
  let hasDirectOrNotHover = false;
  let hasFunctionalHover = false;
  for (let i = 0; i < c.pseudoClasses.length; i++) {
    const p = c.pseudoClasses[i]!;
    if (p.kind === 'simple') {
      if (p.name === 'hover') {
        hasDirectOrNotHover = true;
      }
    } else if (p.kind === 'not') {
      for (let j = 0; j < p.selectors.length; j++) {
        if (parsedSelectorHasHover(p.selectors[j]!)) {
          hasDirectOrNotHover = true;
          break;
        }
      }
    } else if (p.kind === 'is' || p.kind === 'where') {
      for (let j = 0; j < p.selectors.length; j++) {
        if (parsedSelectorHasHover(p.selectors[j]!)) {
          hasFunctionalHover = true;
          break;
        }
      }
    }
  }

  if (hasDirectOrNotHover) {
    recordCompoundHoverTrigger(c, acc);
    return;
  }

  if (hasFunctionalHover) {
    if (c.id || c.classes.length > 0 || (c.type && c.type !== '*')) {
      recordCompoundHoverTrigger(c, acc);
    } else {
      for (let i = 0; i < c.pseudoClasses.length; i++) {
        const p = c.pseudoClasses[i]!;
        if (p.kind === 'is' || p.kind === 'where') {
          for (let j = 0; j < p.selectors.length; j++) {
            const inner = p.selectors[j]!;
            for (let k = 0; k < inner.compounds.length; k++) {
              collectCompoundHoverMetadata(inner.compounds[k]!, acc);
            }
          }
        }
      }
    }
  }
}

function collectAncestorCompoundMetadata(
  c: CompoundSelector,
  acc: SelectorMetadataAccumulator,
): void {
  if (c.id) {
    acc.ancestorCombinatorIds.add(c.id);
  }
  if (c.type && c.type !== '*') {
    acc.ancestorCombinatorTypes.add(normalizeCssType(c.type));
  }
  for (let i = 0; i < c.classes.length; i++) {
    acc.ancestorCombinatorClasses.add(c.classes[i]!);
  }
  for (let i = 0; i < c.attributes.length; i++) {
    const attrName = c.attributes[i]!.name;
    acc.ancestorCombinatorAttrs.add(attrName);
    if (attrName === 'class' || attrName === 'className' || attrName === 'id') {
      acc.hasUnboundedAncestorCombinator = true;
    }
  }
  for (let i = 0; i < c.pseudoClasses.length; i++) {
    const p = c.pseudoClasses[i]!;
    if (p.kind === 'simple') {
      acc.ancestorCombinatorPseudos.add(p.name);
      if (
        p.name === 'first-child' ||
        p.name === 'last-child' ||
        p.name === 'only-child' ||
        p.name === 'empty'
      ) {
        acc.hasUnboundedAncestorCombinator = true;
      }
    } else if (p.kind === 'nth-child' || p.kind === 'nth-last-child') {
      acc.hasUnboundedAncestorCombinator = true;
    } else {
      for (let j = 0; j < p.selectors.length; j++) {
        const inner = p.selectors[j]!;
        for (let k = 0; k < inner.compounds.length; k++) {
          collectAncestorCompoundMetadata(inner.compounds[k]!, acc);
        }
      }
    }
  }
}

function collectSelectorMetadata(
  sel: ParsedSelector,
  acc: SelectorMetadataAccumulator,
): void {
  const compoundCount = sel.compounds.length;
  if (compoundCount > 1) {
    acc.hasCombinators = true;
  }
  for (let i = 0; i < sel.combinators.length; i++) {
    const comb = sel.combinators[i]!;
    if (comb === '+' || comb === '~') {
      acc.hasSiblingOrStructural = true;
    }
  }
  for (let idx = 0; idx < compoundCount; idx++) {
    const c = sel.compounds[idx]!;
    collectCompoundHoverMetadata(c, acc);
    if (idx < compoundCount - 1) {
      collectAncestorCompoundMetadata(c, acc);
    }
    for (let i = 0; i < c.attributes.length; i++) {
      acc.attrNames.add(c.attributes[i]!.name);
    }
    for (let i = 0; i < c.pseudoClasses.length; i++) {
      const p = c.pseudoClasses[i]!;
      if (p.kind === 'simple') {
        if (
          p.name === 'first-child' ||
          p.name === 'last-child' ||
          p.name === 'only-child' ||
          p.name === 'empty'
        ) {
          acc.hasSiblingOrStructural = true;
        }
      } else if (p.kind === 'nth-child' || p.kind === 'nth-last-child') {
        acc.hasSiblingOrStructural = true;
      } else {
        for (let j = 0; j < p.selectors.length; j++) {
          collectSelectorMetadata(p.selectors[j]!, acc);
        }
      }
    }
  }
}

function computeOwnNodeSignature(node: CssNode, attrNames: readonly string[]): string {
  const nodeType =
    typeof node.cssType === 'string' && node.cssType
      ? node.cssType
      : (
          typeof node.nodeName === 'string' && node.nodeName
            ? node.nodeName
            : node.constructor?.name && node.constructor.name !== 'Object'
              ? node.constructor.name
              : ''
        ).toLowerCase();
  const id = node.id ?? '';
  let classes = '';
  if (node.cssClasses !== undefined) {
    const sz = node.cssClasses.size;
    if (sz === 1) {
      classes = node.cssClasses.values().next().value ?? '';
    } else if (sz > 1) {
      classes = Array.from(node.cssClasses).sort().join(' ');
    }
  } else if (typeof node.className === 'string' && node.className.length > 0) {
    const trimmed = node.className.trim();
    if (trimmed.length > 0) {
      if (trimmed.indexOf(' ') === -1 && trimmed.indexOf('\t') === -1 && trimmed.indexOf('\n') === -1) {
        classes = trimmed;
      } else {
        classes = trimmed.split(/\s+/).sort().join(' ');
      }
    }
  }
  const pseudoSet = getNodePseudoClassSet(node);
  let pseudos = '';
  if (pseudoSet !== undefined) {
    const sz = pseudoSet.size;
    if (sz === 1) {
      pseudos = pseudoSet.values().next().value ?? '';
    } else if (sz > 1) {
      pseudos = Array.from(pseudoSet).sort().join(',');
    }
  }
  const isRootFlag =
    node.parent == null || (node as { isRoot?: boolean }).isRoot === true ? '1' : '0';
  const enabledFlag = node.isEnabled === false ? '0' : '1';
  const checkedFlag = node.checked === true ? '1' : '0';
  const focusVisibleFlag =
    node.focusVisible === true || node.isFocusVisible === true ? '1' : '0';

  let sig = `${nodeType}|${id}|${classes}|${pseudos}|${isRootFlag}${enabledFlag}${checkedFlag}${focusVisibleFlag}`;
  if (attrNames.length > 0) {
    const rec = node as Record<string, unknown>;
    for (let i = 0; i < attrNames.length; i++) {
      const val = rec[attrNames[i]!];
      sig += `\u001f${val === undefined ? '\u0002' : String(val)}`;
    }
  }
  return sig;
}

interface AncestorCombinatorFilter {
  classes: ReadonlySet<string>;
  pseudos: ReadonlySet<string>;
  types: ReadonlySet<string>;
  ids: ReadonlySet<string>;
  attrs: readonly string[];
  unbounded: boolean;
}

function computeAncestorNodeSignature(
  ancestor: CssNode,
  filter: AncestorCombinatorFilter,
  allAttrNames: readonly string[],
): string {
  if (filter.unbounded) {
    return computeOwnNodeSignature(ancestor, allAttrNames);
  }
  let sig = '';
  if (filter.types.size > 0) {
    const t = getNodeType(ancestor);
    if (t && filter.types.has(t)) {
      sig = t;
    }
  }
  if (filter.ids.size > 0 && ancestor.id && filter.ids.has(ancestor.id)) {
    sig += `#${ancestor.id}`;
  }
  if (filter.classes.size > 0) {
    const targetClasses = filter.classes;
    let firstHit: string | null = null;
    let multiHits: string[] | null = null;
    if (ancestor.cssClasses !== undefined) {
      if (ancestor.cssClasses.size > 0) {
        for (const cls of ancestor.cssClasses) {
          if (targetClasses.has(cls)) {
            if (firstHit === null) {
              firstHit = cls;
            } else {
              if (multiHits === null) multiHits = [firstHit];
              multiHits.push(cls);
            }
          }
        }
      }
    } else if (typeof ancestor.className === 'string' && ancestor.className.length > 0) {
      const raw = ancestor.className;
      let start = 0;
      const len = raw.length;
      while (start < len) {
        while (start < len && raw.charCodeAt(start) <= 32) start++;
        if (start >= len) break;
        let end = start;
        while (end < len && raw.charCodeAt(end) > 32) end++;
        const tok = raw.slice(start, end);
        if (targetClasses.has(tok)) {
          if (firstHit === null) {
            firstHit = tok;
          } else if (multiHits === null) {
            if (tok !== firstHit) multiHits = [firstHit, tok];
          } else if (!multiHits.includes(tok)) {
            multiHits.push(tok);
          }
        }
        start = end;
      }
    }
    if (multiHits !== null) {
      multiHits.sort();
      sig += `.${multiHits.join('.')}`;
    } else if (firstHit !== null) {
      sig += `.${firstHit}`;
    }
  }
  if (filter.pseudos.size > 0) {
    const targetPseudos = filter.pseudos;
    const pseudoSet = getNodePseudoClassSet(ancestor);
    let firstPseudo: string | null = null;
    let multiPseudos: string[] | null = null;
    if (pseudoSet !== undefined && pseudoSet.size > 0) {
      for (const p of pseudoSet) {
        if (targetPseudos.has(p)) {
          if (firstPseudo === null) {
            firstPseudo = p;
          } else {
            if (multiPseudos === null) multiPseudos = [firstPseudo];
            multiPseudos.push(p);
          }
        }
      }
    }
    if (multiPseudos !== null) {
      multiPseudos.sort();
      sig += `:${multiPseudos.join(':')}`;
    } else if (firstPseudo !== null) {
      sig += `:${firstPseudo}`;
    }
    if (
      targetPseudos.has('root') &&
      (ancestor.parent == null || (ancestor as { isRoot?: boolean }).isRoot === true)
    ) {
      sig += ':root';
    }
    if (
      (targetPseudos.has('disabled') || targetPseudos.has('enabled')) &&
      ancestor.isEnabled === false
    ) {
      sig += ':!en';
    }
    if (targetPseudos.has('checked') && ancestor.checked === true) {
      sig += ':chk';
    }
    if (
      targetPseudos.has('focus-visible') &&
      (ancestor.focusVisible === true || ancestor.isFocusVisible === true)
    ) {
      sig += ':fv';
    }
  }
  if (filter.attrs.length > 0) {
    const rec = ancestor as Record<string, unknown>;
    for (let i = 0; i < filter.attrs.length; i++) {
      const val = rec[filter.attrs[i]!];
      sig += `\u001f${val === undefined ? '\u0002' : String(val)}`;
    }
  }
  return sig;
}

function hasChangedClassInSet(
  prevClassName: string,
  nextClassName: string,
  targetSet: ReadonlySet<string>,
): boolean {
  if (prevClassName === nextClassName || targetSet.size === 0) {
    return false;
  }

  let prevSingle: string | null = null;
  let prevMulti: Set<string> | null = null;
  if (prevClassName.length > 0) {
    let start = 0;
    const len = prevClassName.length;
    while (start < len) {
      while (start < len && prevClassName.charCodeAt(start) <= 32) start++;
      if (start >= len) break;
      let end = start;
      while (end < len && prevClassName.charCodeAt(end) > 32) end++;
      const tok = prevClassName.slice(start, end);
      if (targetSet.has(tok)) {
        if (prevSingle === null) {
          prevSingle = tok;
        } else if (tok !== prevSingle) {
          if (prevMulti === null) {
            prevMulti = new Set<string>([prevSingle]);
          }
          prevMulti.add(tok);
        }
      }
      start = end;
    }
  }

  let nextSingle: string | null = null;
  let nextMulti: Set<string> | null = null;
  if (nextClassName.length > 0) {
    let start = 0;
    const len = nextClassName.length;
    while (start < len) {
      while (start < len && nextClassName.charCodeAt(start) <= 32) start++;
      if (start >= len) break;
      let end = start;
      while (end < len && nextClassName.charCodeAt(end) > 32) end++;
      const tok = nextClassName.slice(start, end);
      if (targetSet.has(tok)) {
        if (nextSingle === null) {
          nextSingle = tok;
        } else if (tok !== nextSingle) {
          if (nextMulti === null) {
            nextMulti = new Set<string>([nextSingle]);
          }
          nextMulti.add(tok);
        }
      }
      start = end;
    }
  }

  if (prevMulti === null && nextMulti === null) {
    return prevSingle !== nextSingle;
  }
  const prevCount = prevMulti !== null ? prevMulti.size : prevSingle !== null ? 1 : 0;
  const nextCount = nextMulti !== null ? nextMulti.size : nextSingle !== null ? 1 : 0;
  if (prevCount !== nextCount) {
    return true;
  }
  if (prevMulti !== null && nextMulti !== null) {
    for (const cls of prevMulti) {
      if (!nextMulti.has(cls)) return true;
    }
    return false;
  }
  return true;
}

function computeNodeMatchCacheKey(
  node: CssNode,
  version: number,
  mediaKey: string,
  hasCombinators: boolean,
  hasSiblingOrStructural: boolean,
  attrNames: readonly string[],
  ancestorFilter: AncestorCombinatorFilter,
): string {
  let key = `${version}\u0000${mediaKey}\u0000${computeOwnNodeSignature(node, attrNames)}`;
  if (hasCombinators) {
    let ancestor = node.parent;
    while (ancestor != null) {
      key += `\u001e${computeAncestorNodeSignature(ancestor, ancestorFilter, attrNames)}`;
      ancestor = ancestor.parent;
    }
  }
  if (hasSiblingOrStructural && node.parent != null) {
    const parent = node.parent;
    let index = -1;
    let count = 0;
    let siblings: readonly CssNode[] | null = null;
    if (Array.isArray(parent._children)) {
      siblings = parent._children;
      index = siblings.indexOf(node);
      count = siblings.length;
    } else if (parent.getChildIndex && parent.getChildrenCount) {
      index = parent.getChildIndex(node);
      count = parent.getChildrenCount();
    }
    key += `\u001d${index}/${count}`;
    if (index > 0) {
      for (let i = index - 1; i >= 0; i--) {
        const sib = siblings ? siblings[i] : parent.getChildAt?.(i);
        if (sib) {
          key += `\u001c${computeOwnNodeSignature(sib, attrNames)}`;
        }
      }
    }
  }
  return key;
}

interface CompiledSelectorIndex {
  byId: Map<string, SelectorCore[]>;
  byClass: Map<string, SelectorCore[]>;
  byType: Map<string, SelectorCore[]>;
  universal: SelectorCore[];
}

interface CompiledSelectorBundle {
  selectors: SelectorCore[];
  pseudoElementSelectors: SelectorCore[];
  pureRootSelectors: SelectorCore[];
  index: CompiledSelectorIndex;
  hasMediaQueries: boolean;
  hasContainerQueries: boolean;
  hasCombinators: boolean;
  hasSiblingOrStructural: boolean;
  referencedAttrNames: string[];
  hoverClasses: Set<string>;
  hoverTypes: Set<string>;
  hoverIds: Set<string>;
  hasUniversalHover: boolean;
  ancestorCombinatorClasses: Set<string>;
  ancestorCombinatorPseudos: Set<string>;
  ancestorCombinatorTypes: Set<string>;
  ancestorCombinatorIds: Set<string>;
  ancestorCombinatorAttrs: string[];
  hasUnboundedAncestorCombinator: boolean;
}

let cachedAppCompileVersion = -1;
let cachedAppCompileBundle: CompiledSelectorBundle | null = null;

function pushBucket(map: Map<string, SelectorCore[]>, key: string, sel: SelectorCore): void {
  let list = map.get(key);
  if (list === undefined) {
    list = [sel];
    map.set(key, list);
  } else {
    list.push(sel);
  }
}

function buildSelectorIndex(selectors: readonly SelectorCore[]): CompiledSelectorIndex {
  const byId = new Map<string, SelectorCore[]>();
  const byClass = new Map<string, SelectorCore[]>();
  const byType = new Map<string, SelectorCore[]>();
  const universal: SelectorCore[] = [];

  for (let i = 0; i < selectors.length; i++) {
    const sel = selectors[i]!;
    const compounds = sel.selector.compounds;
    const subject = compounds[compounds.length - 1];
    if (!subject) {
      universal.push(sel);
      continue;
    }
    if (subject.id) {
      pushBucket(byId, subject.id, sel);
    } else if (subject.classes.length > 0) {
      pushBucket(byClass, subject.classes[0]!, sel);
    } else if (subject.type && subject.type !== '*') {
      pushBucket(byType, normalizeCssType(subject.type), sel);
    } else {
      universal.push(sel);
    }
  }

  return { byId, byClass, byType, universal };
}

function getOrCompileApplicationSelectors(): CompiledSelectorBundle {
  if (cachedAppCompileBundle !== null && cachedAppCompileVersion === applicationCssVersion) {
    return cachedAppCompileBundle;
  }

  const allLayerDecls: (readonly string[])[] = [];
  for (const entry of applicationAdditionalLayers) {
    allLayerDecls.push(entry.path);
  }
  for (const ruleset of applicationAdditionalRules) {
    if (ruleset.layer && ruleset.layer.length > 0) {
      allLayerDecls.push(ruleset.layer);
    }
  }
  const layerRanks = allLayerDecls.length > 0 ? computeCascadeLayerRanks(allLayerDecls) : null;
  const resolveLayerRank = (layer?: readonly string[]): number => {
    if (!layer || layer.length === 0 || !layerRanks) {
      return Number.POSITIVE_INFINITY;
    }
    return layerRanks.get(layerPathToKey(layer)) ?? Number.POSITIVE_INFINITY;
  };

  const selectors: SelectorCore[] = [];
  const pseudoElementSelectors: SelectorCore[] = [];
  const pureRootSelectors: SelectorCore[] = [];
  let hasMediaQueries = false;
  let hasContainerQueries = false;
  const meta = createSelectorMetadataAccumulator();

  let appPos = 0;
  for (const ruleset of applicationAdditionalRules) {
    if (ruleset.mediaQueryString) hasMediaQueries = true;
    if (ruleset.containerQueries && ruleset.containerQueries.length > 0) hasContainerQueries = true;
    const layerRank = resolveLayerRank(ruleset.layer);
    for (const rawSel of ruleset.selectors) {
      const parsedList = parseSelectorList(rawSel);
      for (const parsed of parsedList) {
        collectSelectorMetadata(parsed, meta);
        const core = new SelectorCore(parsed, ruleset, appPos++, SelectorTier.Application, layerRank);
        if (parsed.pseudoElement === 'before' || parsed.pseudoElement === 'after') {
          pseudoElementSelectors.push(core);
        } else {
          selectors.push(core);
          if (isPureRootParsedSelector(parsed)) {
            pureRootSelectors.push(core);
          }
        }
      }
    }
  }

  const bundle: CompiledSelectorBundle = {
    selectors,
    pseudoElementSelectors,
    pureRootSelectors,
    index: buildSelectorIndex(selectors),
    hasMediaQueries,
    hasContainerQueries,
    hasCombinators: meta.hasCombinators,
    hasSiblingOrStructural: meta.hasSiblingOrStructural,
    referencedAttrNames: Array.from(meta.attrNames),
    hoverClasses: meta.hoverClasses,
    hoverTypes: meta.hoverTypes,
    hoverIds: meta.hoverIds,
    hasUniversalHover: meta.hasUniversalHover,
    ancestorCombinatorClasses: meta.ancestorCombinatorClasses,
    ancestorCombinatorPseudos: meta.ancestorCombinatorPseudos,
    ancestorCombinatorTypes: meta.ancestorCombinatorTypes,
    ancestorCombinatorIds: meta.ancestorCombinatorIds,
    ancestorCombinatorAttrs: Array.from(meta.ancestorCombinatorAttrs),
    hasUnboundedAncestorCombinator: meta.hasUnboundedAncestorCombinator,
  };
  cachedAppCompileVersion = applicationCssVersion;
  cachedAppCompileBundle = bundle;
  return bundle;
}

export class CssScope {
  private _css = '';
  private _localRuleSets: RuleSet[] = [];
  private _localKeyframes: Keyframes[] = [];
  private _localLayerDeclarations: (readonly string[])[] = [];
  private _localVersion = 0;
  /** @internal True once `css` or `addCss` was explicitly invoked on this scope (distinguishes explicit scopes from empty auto-created fallback scopes). */
  _hasExplicitCss = false;

  private _compiledSelectors: SelectorCore[] = [];
  private _pseudoElementSelectors: SelectorCore[] = [];
  private _pureRootSelectors: SelectorCore[] = [];
  private _selectorIndex: CompiledSelectorIndex = {
    byId: new Map(),
    byClass: new Map(),
    byType: new Map(),
    universal: [],
  };
  private _mergedKeyframes: Keyframes[] = [];
  private _appliedLocalVersion = -1;
  private _appliedAppVersion = -1;

  private _hasMediaQueries = false;
  private _hasContainerQueries = false;
  private _hasCombinators = false;
  private _hasSiblingOrStructural = false;
  private _referencedAttrNames: string[] = [];
  private _hoverClasses: Set<string> = new Set();
  private _hoverTypes: Set<string> = new Set();
  private _hoverIds: Set<string> = new Set();
  private _hasUniversalHover = false;
  private _ancestorCombinatorClasses: Set<string> = new Set();
  private _ancestorCombinatorPseudos: Set<string> = new Set();
  private _ancestorCombinatorTypes: Set<string> = new Set();
  private _ancestorCombinatorIds: Set<string> = new Set();
  private _ancestorCombinatorAttrs: string[] = [];
  private _hasUnboundedAncestorCombinator = false;
  private _ancestorCombinatorFilter: AncestorCombinatorFilter = {
    classes: this._ancestorCombinatorClasses,
    pseudos: this._ancestorCombinatorPseudos,
    types: this._ancestorCombinatorTypes,
    ids: this._ancestorCombinatorIds,
    attrs: this._ancestorCombinatorAttrs,
    unbounded: false,
  };

  private _selectorMatchCache = new WeakMap<CssNode, { key: string; selectors: SelectorCore[] }>();
  private _selectorCacheHits = 0;
  private _selectorCacheMisses = 0;
  private _rootVarsCacheKey = '';
  private _rootVarsCache: Map<string, string> | null = null;

  /** Optional media query context used when evaluating `@media` rules. */
  mediaContext: CssMediaContext | MediaQueryContext | undefined;

  constructor(cssText?: string, mediaContext?: CssMediaContext | MediaQueryContext) {
    createdCssScopeCount++;
    this.mediaContext = mediaContext;
    if (cssText) {
      this.css = cssText;
    }
  }

  get css(): string {
    return this._css;
  }

  set css(value: string) {
    this._hasExplicitCss = true;
    this._css = value ?? '';
    const { rulesets, keyframes, layerDeclarations } = parseCssToRulesAndKeyframes(this._css);
    this._localRuleSets = rulesets;
    this._localKeyframes = keyframes;
    this._localLayerDeclarations = layerDeclarations;
    this._localVersion++;
    this.ensureSelectors();
  }

  addCss(cssString: string, cssFileName?: string): void {
    if (!cssString) {
      return;
    }
    this._hasExplicitCss = true;
    this._css = this._css ? `${this._css}\n${cssString}` : cssString;
    const { rulesets, keyframes, layerDeclarations } = parseCssToRulesAndKeyframes(cssString, cssFileName);
    this._localRuleSets.push(...rulesets);
    this._localKeyframes.push(...keyframes);
    this._localLayerDeclarations.push(...layerDeclarations);
    this._localVersion++;
    this.ensureSelectors();
  }

  clearCss(): void {
    this._css = '';
    this._localRuleSets = [];
    this._localKeyframes = [];
    this._localLayerDeclarations = [];
    this._localVersion++;
    this.ensureSelectors();
  }

  /** Return selector match memoization stats (`hits` and `misses`). */
  getSelectorCacheStats(): { hits: number; misses: number } {
    return {
      hits: this._selectorCacheHits,
      misses: this._selectorCacheMisses,
    };
  }

  /** Clear memoized selector match results and reset cache counters on this scope. */
  clearSelectorCache(): void {
    this._selectorMatchCache = new WeakMap<CssNode, { key: string; selectors: SelectorCore[] }>();
    this._selectorCacheHits = 0;
    this._selectorCacheMisses = 0;
    this._rootVarsCacheKey = '';
    this._rootVarsCache = null;
  }

  getSelectorsVersion(): number {
    return 100000 * this._appliedAppVersion + this._appliedLocalVersion;
  }

  ensureSelectors(): number {
    if (
      this._appliedLocalVersion !== this._localVersion ||
      this._appliedAppVersion !== applicationCssVersion
    ) {
      this._rebuildSelectors();
    }
    return this.getSelectorsVersion();
  }

  private _rebuildSelectors(): void {
    // Fast path: no local CSS rules or layers -> reuse shared compiled app selector bundle & index directly!
    if (this._localRuleSets.length === 0 && this._localLayerDeclarations.length === 0) {
      const appBundle = getOrCompileApplicationSelectors();
      this._compiledSelectors = appBundle.selectors;
      this._pseudoElementSelectors = appBundle.pseudoElementSelectors;
      this._pureRootSelectors = appBundle.pureRootSelectors;
      this._selectorIndex = appBundle.index;
      this._mergedKeyframes =
        this._localKeyframes.length === 0
          ? applicationAdditionalKeyframes
          : [...applicationAdditionalKeyframes, ...this._localKeyframes];
      this._hasMediaQueries =
        appBundle.hasMediaQueries || this._mergedKeyframes.some((k) => Boolean(k.mediaQueryString));
      this._hasContainerQueries = appBundle.hasContainerQueries;
      this._hasCombinators = appBundle.hasCombinators;
      this._hasSiblingOrStructural = appBundle.hasSiblingOrStructural;
      this._referencedAttrNames = appBundle.referencedAttrNames;
      this._hoverClasses = appBundle.hoverClasses;
      this._hoverTypes = appBundle.hoverTypes;
      this._hoverIds = appBundle.hoverIds;
      this._hasUniversalHover = appBundle.hasUniversalHover;
      this._ancestorCombinatorClasses = appBundle.ancestorCombinatorClasses;
      this._ancestorCombinatorPseudos = appBundle.ancestorCombinatorPseudos;
      this._ancestorCombinatorTypes = appBundle.ancestorCombinatorTypes;
      this._ancestorCombinatorIds = appBundle.ancestorCombinatorIds;
      this._ancestorCombinatorAttrs = appBundle.ancestorCombinatorAttrs;
      this._hasUnboundedAncestorCombinator = appBundle.hasUnboundedAncestorCombinator;
      this._ancestorCombinatorFilter = {
        classes: appBundle.ancestorCombinatorClasses,
        pseudos: appBundle.ancestorCombinatorPseudos,
        types: appBundle.ancestorCombinatorTypes,
        ids: appBundle.ancestorCombinatorIds,
        attrs: appBundle.ancestorCombinatorAttrs,
        unbounded: appBundle.hasUnboundedAncestorCombinator,
      };
      this._appliedLocalVersion = this._localVersion;
      this._appliedAppVersion = applicationCssVersion;
      this._selectorMatchCache = new WeakMap<CssNode, { key: string; selectors: SelectorCore[] }>();
      this._rootVarsCacheKey = '';
      this._rootVarsCache = null;
      return;
    }

    const allLayerDecls: (readonly string[])[] = [];
    for (const entry of applicationAdditionalLayers) {
      allLayerDecls.push(entry.path);
    }
    for (const ruleset of applicationAdditionalRules) {
      if (ruleset.layer && ruleset.layer.length > 0) {
        allLayerDecls.push(ruleset.layer);
      }
    }
    for (const path of this._localLayerDeclarations) {
      allLayerDecls.push(path);
    }
    for (const ruleset of this._localRuleSets) {
      if (ruleset.layer && ruleset.layer.length > 0) {
        allLayerDecls.push(ruleset.layer);
      }
    }

    const hasLocalLayers =
      this._localLayerDeclarations.length > 0 ||
      this._localRuleSets.some((r) => Boolean(r.layer && r.layer.length > 0));
    const layerRanks = allLayerDecls.length > 0 ? computeCascadeLayerRanks(allLayerDecls) : null;
    const resolveLayerRank = (layer?: readonly string[]): number => {
      if (!layer || layer.length === 0 || !layerRanks) {
        return Number.POSITIVE_INFINITY;
      }
      return layerRanks.get(layerPathToKey(layer)) ?? Number.POSITIVE_INFINITY;
    };

    const selectors: SelectorCore[] = [];
    const pseudoElementSelectors: SelectorCore[] = [];
    const pureRootSelectors: SelectorCore[] = [];
    let hasMediaQueries = false;
    let hasContainerQueries = false;
    const meta = createSelectorMetadataAccumulator();

    if (!hasLocalLayers) {
      // Reuse pre-compiled application selectors when local rules introduce no `@layer` declarations
      const appBundle = getOrCompileApplicationSelectors();
      for (let i = 0; i < appBundle.selectors.length; i++) {
        selectors.push(appBundle.selectors[i]!);
      }
      for (let i = 0; i < appBundle.pseudoElementSelectors.length; i++) {
        pseudoElementSelectors.push(appBundle.pseudoElementSelectors[i]!);
      }
      for (let i = 0; i < appBundle.pureRootSelectors.length; i++) {
        pureRootSelectors.push(appBundle.pureRootSelectors[i]!);
      }
      if (appBundle.hasMediaQueries) hasMediaQueries = true;
      if (appBundle.hasContainerQueries) hasContainerQueries = true;
      if (appBundle.hasCombinators) meta.hasCombinators = true;
      if (appBundle.hasSiblingOrStructural) meta.hasSiblingOrStructural = true;
      for (let i = 0; i < appBundle.referencedAttrNames.length; i++) {
        meta.attrNames.add(appBundle.referencedAttrNames[i]!);
      }
      for (const c of appBundle.hoverClasses) meta.hoverClasses.add(c);
      for (const t of appBundle.hoverTypes) meta.hoverTypes.add(t);
      for (const id of appBundle.hoverIds) meta.hoverIds.add(id);
      if (appBundle.hasUniversalHover) meta.hasUniversalHover = true;
      for (const c of appBundle.ancestorCombinatorClasses) meta.ancestorCombinatorClasses.add(c);
      for (const p of appBundle.ancestorCombinatorPseudos) meta.ancestorCombinatorPseudos.add(p);
      for (const t of appBundle.ancestorCombinatorTypes) meta.ancestorCombinatorTypes.add(t);
      for (const id of appBundle.ancestorCombinatorIds) meta.ancestorCombinatorIds.add(id);
      for (let i = 0; i < appBundle.ancestorCombinatorAttrs.length; i++) {
        meta.ancestorCombinatorAttrs.add(appBundle.ancestorCombinatorAttrs[i]!);
      }
      if (appBundle.hasUnboundedAncestorCombinator) meta.hasUnboundedAncestorCombinator = true;
    } else {
      let appPos = 0;
      for (const ruleset of applicationAdditionalRules) {
        if (ruleset.mediaQueryString) hasMediaQueries = true;
        if (ruleset.containerQueries && ruleset.containerQueries.length > 0) hasContainerQueries = true;
        const layerRank = resolveLayerRank(ruleset.layer);
        for (const rawSel of ruleset.selectors) {
          const parsedList = parseSelectorList(rawSel);
          for (const parsed of parsedList) {
            collectSelectorMetadata(parsed, meta);
            const core = new SelectorCore(parsed, ruleset, appPos++, SelectorTier.Application, layerRank);
            if (parsed.pseudoElement === 'before' || parsed.pseudoElement === 'after') {
              pseudoElementSelectors.push(core);
            } else {
              selectors.push(core);
              if (isPureRootParsedSelector(parsed)) {
                pureRootSelectors.push(core);
              }
            }
          }
        }
      }
    }

    let localPos = 0;
    for (const ruleset of this._localRuleSets) {
      if (ruleset.mediaQueryString) hasMediaQueries = true;
      if (ruleset.containerQueries && ruleset.containerQueries.length > 0) hasContainerQueries = true;
      const layerRank = resolveLayerRank(ruleset.layer);
      for (const rawSel of ruleset.selectors) {
        const parsedList = parseSelectorList(rawSel);
        for (const parsed of parsedList) {
          collectSelectorMetadata(parsed, meta);
          const core = new SelectorCore(parsed, ruleset, localPos++, SelectorTier.Local, layerRank);
          if (parsed.pseudoElement === 'before' || parsed.pseudoElement === 'after') {
            pseudoElementSelectors.push(core);
          } else {
            selectors.push(core);
            if (isPureRootParsedSelector(parsed)) {
              pureRootSelectors.push(core);
            }
          }
        }
      }
    }

    this._compiledSelectors = selectors;
    this._pseudoElementSelectors = pseudoElementSelectors;
    this._pureRootSelectors = pureRootSelectors;
    this._selectorIndex = buildSelectorIndex(selectors);
    this._mergedKeyframes = [...applicationAdditionalKeyframes, ...this._localKeyframes];
    this._hasMediaQueries = hasMediaQueries || this._mergedKeyframes.some((k) => Boolean(k.mediaQueryString));
    this._hasContainerQueries = hasContainerQueries;
    this._hasCombinators = meta.hasCombinators;
    this._hasSiblingOrStructural = meta.hasSiblingOrStructural;
    this._referencedAttrNames = Array.from(meta.attrNames);
    this._hoverClasses = meta.hoverClasses;
    this._hoverTypes = meta.hoverTypes;
    this._hoverIds = meta.hoverIds;
    this._hasUniversalHover = meta.hasUniversalHover;
    this._ancestorCombinatorClasses = meta.ancestorCombinatorClasses;
    this._ancestorCombinatorPseudos = meta.ancestorCombinatorPseudos;
    this._ancestorCombinatorTypes = meta.ancestorCombinatorTypes;
    this._ancestorCombinatorIds = meta.ancestorCombinatorIds;
    this._ancestorCombinatorAttrs = Array.from(meta.ancestorCombinatorAttrs);
    this._hasUnboundedAncestorCombinator = meta.hasUnboundedAncestorCombinator;
    this._ancestorCombinatorFilter = {
      classes: this._ancestorCombinatorClasses,
      pseudos: this._ancestorCombinatorPseudos,
      types: this._ancestorCombinatorTypes,
      ids: this._ancestorCombinatorIds,
      attrs: this._ancestorCombinatorAttrs,
      unbounded: this._hasUnboundedAncestorCombinator,
    };
    this._appliedLocalVersion = this._localVersion;
    this._appliedAppVersion = applicationCssVersion;
    this._selectorMatchCache = new WeakMap<CssNode, { key: string; selectors: SelectorCore[] }>();
    this._rootVarsCacheKey = '';
    this._rootVarsCache = null;
  }

  /**
   * Look up a `:root` custom property declared in this scope (respecting `@media`, `@layer`,
   * and `!important` layer reversal). Cached per `(selectorsVersion, mediaContext)`.
   */
  getRootCssVariable(name: string): string | null {
    this.ensureSelectors();
    if (this._pureRootSelectors.length === 0) {
      return null;
    }
    const version = this.getSelectorsVersion();
    const mediaKey = this._hasMediaQueries ? getEffectiveMediaContextKey(this.mediaContext) : '';
    const cacheKey = `${version}\u0000${mediaKey}`;
    if (this._rootVarsCache !== null && this._rootVarsCacheKey === cacheKey) {
      return this._rootVarsCache.get(name) ?? null;
    }

    const ctx = this.mediaContext;
    const matchedRoot: SelectorCore[] = [];
    for (const sel of this._pureRootSelectors) {
      if (sel.ruleset.mediaQueryString && !evaluateMediaQuery(sel.ruleset.mediaQueryString, ctx)) {
        continue;
      }
      matchedRoot.push(sel);
    }

    const vars = new Map<string, string>();
    if (matchedRoot.length > 0) {
      matchedRoot.sort(compareSelectors);
      const importantSelectors: SelectorCore[] = [];
      for (const sel of matchedRoot) {
        let hasImportantVar = false;
        for (const decl of sel.ruleset.declarations) {
          if (!isCssVariable(decl.property)) continue;
          if (decl.important) {
            hasImportantVar = true;
          } else {
            vars.set(decl.property, decl.value);
          }
        }
        if (hasImportantVar) {
          importantSelectors.push(sel);
        }
      }
      if (importantSelectors.length > 0) {
        importantSelectors.sort(compareImportantSelectors);
        for (const sel of importantSelectors) {
          for (const decl of sel.ruleset.declarations) {
            if (decl.important && isCssVariable(decl.property)) {
              vars.set(decl.property, decl.value);
            }
          }
        }
      }
    }

    this._rootVarsCacheKey = cacheKey;
    this._rootVarsCache = vars;
    return vars.get(name) ?? null;
  }

  /**
   * Returns `true` iff `node` might match any compiled `:hover` rule in this scope
   * (either as the subject or as an ancestor/compound trigger). Used by Mason v2
   * host adapters to enable `MasonEventMask.HOVER` only on nodes that actually need it.
   */
  mightMatchHover(node: CssNode): boolean {
    this.ensureSelectors();
    if (this._hasUniversalHover) {
      return true;
    }
    if (this._hoverIds.size > 0 && node.id && this._hoverIds.has(node.id)) {
      return true;
    }
    if (this._hoverClasses.size > 0) {
      if (node.cssClasses !== undefined) {
        if (node.cssClasses.size > 0) {
          for (const cls of node.cssClasses) {
            if (this._hoverClasses.has(cls)) {
              return true;
            }
          }
        }
      } else if (typeof node.className === 'string' && node.className.length > 0) {
        const raw = node.className;
        let start = 0;
        const len = raw.length;
        while (start < len) {
          while (start < len && raw.charCodeAt(start) <= 32) start++;
          if (start >= len) break;
          let end = start;
          while (end < len && raw.charCodeAt(end) > 32) end++;
          if (this._hoverClasses.has(raw.slice(start, end))) {
            return true;
          }
          start = end;
        }
      }
    }
    if (this._hoverTypes.size > 0) {
      const nodeType = getNodeType(node);
      if (nodeType && this._hoverTypes.has(nodeType)) {
        return true;
      }
    }
    return false;
  }

  /** Match all applicable selectors (respecting `@media`, `@container`, `@layer`, and indexed memoized caching) for `node`. */
  private _matchSelectorsInternal(node: CssNode): { cacheKey: string; selectors: SelectorCore[] } {
    this.ensureSelectors();
    const version = this.getSelectorsVersion();
    const mediaKey = this._hasMediaQueries ? getEffectiveMediaContextKey(this.mediaContext) : '';
    const cqKey = this._hasContainerQueries ? `|cq=${getContainerMetricsVersion()}` : '';
    const cacheKey = computeNodeMatchCacheKey(
      node,
      version,
      `${mediaKey}${cqKey}`,
      this._hasCombinators,
      this._hasSiblingOrStructural,
      this._referencedAttrNames,
      this._ancestorCombinatorFilter,
    );

    const cached = this._selectorMatchCache.get(node);
    if (cached && cached.key === cacheKey) {
      this._selectorCacheHits++;
      return { cacheKey, selectors: cached.selectors };
    }

    this._selectorCacheMisses++;
    const matched: SelectorCore[] = [];
    const ctx = this.mediaContext;
    const idx = this._selectorIndex;

    const testBucket = (bucket: SelectorCore[] | undefined): void => {
      if (!bucket) return;
      for (let i = 0; i < bucket.length; i++) {
        const sel = bucket[i]!;
        if (sel.ruleset.mediaQueryString && !evaluateMediaQuery(sel.ruleset.mediaQueryString, ctx)) {
          continue;
        }
        if (
          sel.ruleset.containerQueries &&
          !matchesContainerQueries(node as unknown as ViewBase, sel.ruleset.containerQueries)
        ) {
          continue;
        }
        if (sel.match(node, getNodePseudoClassSet)) {
          matched.push(sel);
        }
      }
    };

    if (idx.byId.size > 0 && node.id) {
      testBucket(idx.byId.get(node.id));
    }
    if (idx.byClass.size > 0) {
      if (node.cssClasses !== undefined) {
        if (node.cssClasses.size > 0) {
          for (const cls of node.cssClasses) {
            testBucket(idx.byClass.get(cls));
          }
        }
      } else if (typeof node.className === 'string' && node.className.length > 0) {
        const tokens = node.className.trim().split(/\s+/);
        let seenClasses: Set<string> | null = null;
        for (let i = 0; i < tokens.length; i++) {
          const tok = tokens[i];
          if (!tok) continue;
          if (tokens.length > 1) {
            if (seenClasses === null) seenClasses = new Set<string>();
            if (seenClasses.has(tok)) continue;
            seenClasses.add(tok);
          }
          testBucket(idx.byClass.get(tok));
        }
      }
    }
    if (idx.byType.size > 0) {
      const nodeType = getNodeType(node);
      if (nodeType) {
        testBucket(idx.byType.get(nodeType));
      }
    }
    if (idx.universal.length > 0) {
      testBucket(idx.universal);
    }

    if (matched.length > 1) {
      matched.sort(compareSelectors);
    }

    // Attach resolved @keyframes onto any matched ruleset's animations
    for (let i = 0; i < matched.length; i++) {
      const anims = matched[i]!.ruleset.animations as KeyframeAnimationInfo[] | undefined;
      if (anims && anims.length > 0) {
        for (let j = 0; j < anims.length; j++) {
          this._applyKeyframes(anims[j]!);
        }
      }
    }

    this._selectorMatchCache.set(node, { key: cacheKey, selectors: matched });
    return { cacheKey, selectors: matched };
  }

  matchSelectors(node: CssNode): SelectorMatchResult {
    return { selectors: this._matchSelectorsInternal(node).selectors.slice() };
  }

  /** Return all matching `SelectorCore` entries for `node` in cascade order. */
  query(node: CssNode): SelectorCore[] {
    return this.matchSelectors(node).selectors;
  }

  /** Return parsed `KeyframeAnimationInfo[]` attached to `ruleset` (if any). */
  getAnimations(ruleset: RuleSet): KeyframeAnimationInfo[] | undefined {
    const anims = ruleset.animations as KeyframeAnimationInfo[] | undefined;
    if (anims) {
      for (const anim of anims) {
        this._applyKeyframes(anim);
      }
    }
    return anims;
  }

  /** Retrieve a `KeyframeAnimationInfo` by `@keyframes` name. */
  getKeyframeAnimationWithName(animationName: string): KeyframeAnimationInfo | null {
    this.ensureSelectors();
    const keyframeRule = this._findKeyframeRule(animationName);
    if (!keyframeRule) {
      return null;
    }
    const info = new KeyframeAnimationInfo();
    info.name = animationName;
    info.keyframes = CssAnimationParser.keyframesArrayFromCSS(keyframeRule.keyframes);
    return info;
  }

  _applyKeyframes(animation: KeyframeAnimationInfo): void {
    const keyframeRule = this._findKeyframeRule(animation.name);
    animation.keyframes = keyframeRule
      ? CssAnimationParser.keyframesArrayFromCSS(keyframeRule.keyframes)
      : null;
  }

  private _findKeyframeRule(animationName: string): Keyframes | null {
    if (!animationName || this._mergedKeyframes.length === 0) {
      return null;
    }
    const ctx = this.mediaContext;
    // Last matching @keyframes rule with same name wins
    for (let i = this._mergedKeyframes.length - 1; i >= 0; i--) {
      const rule = this._mergedKeyframes[i]!;
      if (rule.name !== animationName) {
        continue;
      }
      if (!rule.mediaQueryString || evaluateMediaQuery(rule.mediaQueryString, ctx)) {
        return rule;
      }
    }
    return null;
  }

  /** Apply matching CSS rules to a single `ViewBase` (without recursing into children). */
  applyToView(view: ViewBase, options?: ApplyCssOptions): void {
    const viewInternal = view as unknown as {
      _activeCssScope?: CssScope | undefined;
      _onMasonCssStateChanged?: (() => void) | undefined;
    };
    const scopeChanged = viewInternal._activeCssScope !== this;
    viewActiveScope.set(view, this);
    viewInternal._activeCssScope = this;
    const { cacheKey, selectors } = this._matchSelectorsInternal(view);
    if (scopeChanged && typeof viewInternal._onMasonCssStateChanged === 'function') {
      viewInternal._onMasonCssStateChanged();
    }

    const prevState = viewLastApplied.get(view);
    if (
      !options?.force &&
      prevState !== undefined &&
      prevState.scope === this &&
      prevState.key === cacheKey &&
      (!prevState.hasVars || prevState.varsVer === cssVariablesVersion) &&
      (!options?.playAnimations || !prevState.hasAnimations)
    ) {
      return;
    }

    const varDecls = new Map<string, string>();
    const normalDecls = new Map<string, string>();
    const importantSelectors: SelectorCore[] = [];
    let transitionDecls: Map<string, string> | null = null;
    let hasVarExprs = false;
    let hasAnimations = false;

    for (const sel of selectors) {
      if (!hasAnimations && sel.ruleset.animations && sel.ruleset.animations.length > 0) {
        hasAnimations = true;
      }
      let hasImportant = false;
      for (const decl of sel.ruleset.declarations) {
        if (decl.property.startsWith('animation')) {
          continue;
        }
        if (decl.important) {
          hasImportant = true;
          continue;
        }
        if (decl.property.startsWith('transition')) {
          if (transitionDecls === null) {
            transitionDecls = new Map<string, string>();
          }
          transitionDecls.set(decl.property, decl.value);
          normalDecls.set(decl.property, decl.value);
          continue;
        }
        if (isCssVariable(decl.property)) {
          varDecls.set(decl.property, decl.value);
        } else {
          normalDecls.set(decl.property, decl.value);
        }
      }
      if (hasImportant) {
        importantSelectors.push(sel);
      }
    }

    // Apply `!important` declarations with reversed cascade layer priority (CSS Cascade Level 5)
    if (importantSelectors.length > 0) {
      importantSelectors.sort(compareImportantSelectors);
      for (const sel of importantSelectors) {
        for (const decl of sel.ruleset.declarations) {
          if (!decl.important || decl.property.startsWith('animation')) {
            continue;
          }
          if (decl.property.startsWith('transition')) {
            if (transitionDecls === null) {
              transitionDecls = new Map<string, string>();
            }
            transitionDecls.set(decl.property, decl.value);
            continue;
          }
          if (isCssVariable(decl.property)) {
            varDecls.set(decl.property, decl.value);
          } else {
            normalDecls.set(decl.property, decl.value);
          }
        }
      }
    }

    const transitionSpecs: CssTransitionSpec[] =
      transitionDecls !== null ? parseTransitionDeclarations(transitionDecls) : [];
    const shouldCheckTransitions =
      transitionSpecs.length > 0 || CssTransitionManager.hasActiveTransitions(view);
    const prevApplied = viewAppliedCss.get(view);
    const transitionBefore = shouldCheckTransitions
      ? CssTransitionManager.snapshot(
          view,
          transitionSpecs,
          prevApplied ? new Set(prevApplied.keys()) : new Set(),
        )
      : null;

    // Diff scoped CSS variables in place so unchanged vars never bump `cssVariablesVersion`
    reconcileScopedCssVariables(view, varDecls);
    clearGeneratedContent(view);

    let appliedMap = viewAppliedCss.get(view);
    if (!appliedMap) {
      appliedMap = new Map<string, AppliedCssRecord>();
      viewAppliedCss.set(view, appliedMap);
    }

    const applyBatch = () => {
      // Unset CSS properties that were previously applied but no longer match
      for (const [oldProp, record] of Array.from(appliedMap!.entries())) {
        if (!normalDecls.has(oldProp)) {
          unsetAppliedRecord(view, record);
          appliedMap!.delete(oldProp);
        }
      }

      // Apply current winning declarations
      for (const [propName, rawValue] of normalDecls) {
        const usesVar = isCssVariableExpression(rawValue);
        if (usesVar) {
          hasVarExprs = true;
        }
        const evaluated =
          usesVar || isCssCalcExpression(rawValue) || hasCssMathFunction(rawValue)
            ? _evaluateCssExpressions(view, propName, rawValue)
            : rawValue;

        let finalEvaluated: string | UnsetValue = evaluated;
        if (
          finalEvaluated === unsetValue &&
          (view as unknown as { isMasonV2?: boolean }).isMasonV2 === true &&
          CSS_MATH_FN_RE.test(rawValue)
        ) {
          // Mixed-unit `calc(100% - 20px)` or `min()`/`max()`/`clamp()` is evaluated natively by Mason Rust.
          const afterVars = usesVar ? _evaluateCssVariableExpression(view, propName, rawValue) : rawValue;
          if (afterVars !== 'unset') {
            finalEvaluated = afterVars;
          }
        }

        if (finalEvaluated === unsetValue) {
          const existing = appliedMap!.get(propName);
          if (existing) {
            unsetAppliedRecord(view, existing);
            appliedMap!.delete(propName);
          }
          continue;
        }

        try {
          const record = applyCssPropertyValue(view, propName, finalEvaluated, 'css');
          if (record) {
            appliedMap!.set(propName, record);
          }
        } catch {
          // Invalid CSS value: drop cleanly without crashing
          const existing = appliedMap!.get(propName);
          if (existing) {
            unsetAppliedRecord(view, existing);
            appliedMap!.delete(propName);
          }
        }
      }
    };

    const batchable = view as ViewBase & { _batchUpdate?: (cb: () => void) => void };
    if (typeof batchable._batchUpdate === 'function') {
      batchable._batchUpdate(applyBatch);
    } else {
      applyBatch();
    }

    viewLastApplied.set(view, {
      scope: this,
      key: cacheKey,
      varsVer: cssVariablesVersion,
      hasVars: hasVarExprs || varDecls.size > 0,
      hasAnimations,
    });

    // Evaluate `::before` and `::after` generated content pseudo-element rules
    if (this._pseudoElementSelectors.length > 0) {
      this._applyPseudoElementsToView(view);
    }

    if (transitionBefore !== null) {
      CssTransitionManager.trigger(view, transitionSpecs, transitionBefore);
    }

    // Optionally play matched keyframe animations (skip work when no matched rules declare animations)
    if (options?.playAnimations && (hasAnimations || viewActiveAnimations.has(view))) {
      const prevAnims = viewActiveAnimations.get(view);
      if (prevAnims) {
        for (const anim of prevAnims) {
          if (anim.isPlaying) {
            anim.cancel();
          }
        }
      }

      const started: KeyframeAnimation[] = [];
      for (const sel of selectors) {
        const animInfos = this.getAnimations(sel.ruleset);
        if (!animInfos) continue;
        for (const info of animInfos) {
          const kfAnim = KeyframeAnimation.keyframeAnimationFromInfo(info);
          if (kfAnim) {
            void kfAnim.play(view, options.animationHooks);
            started.push(kfAnim);
          }
        }
      }
      if (started.length > 0) {
        viewActiveAnimations.set(view, started);
      } else {
        viewActiveAnimations.delete(view);
      }
    }
  }

  private _applyPseudoElementsToView(view: ViewBase): void {
    const ctx = this.mediaContext;
    const slots: readonly GeneratedContentSlot[] = ['before', 'after'];

    for (const slot of slots) {
      const matched: SelectorCore[] = [];
      for (let i = 0; i < this._pseudoElementSelectors.length; i++) {
        const sel = this._pseudoElementSelectors[i]!;
        if (sel.selector.pseudoElement !== slot) continue;
        if (sel.ruleset.mediaQueryString && !evaluateMediaQuery(sel.ruleset.mediaQueryString, ctx)) {
          continue;
        }
        if (
          sel.ruleset.containerQueries &&
          !matchesContainerQueries(view, sel.ruleset.containerQueries)
        ) {
          continue;
        }
        if (matchesPseudoElementSelector(view, sel.selector, slot, getNodePseudoClassSet)) {
          matched.push(sel);
        }
      }

      if (matched.length === 0) {
        applyGeneratedContent(view, slot, null);
        continue;
      }

      if (matched.length > 1) {
        matched.sort(compareSelectors);
      }

      const resolvedDecls = new Map<string, string>();
      const importantSelectors: SelectorCore[] = [];

      for (const sel of matched) {
        let hasImportant = false;
        for (const decl of sel.ruleset.declarations) {
          if (decl.important) {
            hasImportant = true;
            continue;
          }
          const val =
            isCssVariableExpression(decl.value) || hasCssMathFunction(decl.value)
              ? _evaluateCssExpressions(view, decl.property, decl.value)
              : decl.value;
          if (val !== unsetValue) {
            resolvedDecls.set(decl.property, val);
          }
        }
        if (hasImportant) {
          importantSelectors.push(sel);
        }
      }

      if (importantSelectors.length > 0) {
        importantSelectors.sort(compareImportantSelectors);
        for (const sel of importantSelectors) {
          for (const decl of sel.ruleset.declarations) {
            if (!decl.important) continue;
            const val =
              isCssVariableExpression(decl.value) || hasCssMathFunction(decl.value)
                ? _evaluateCssExpressions(view, decl.property, decl.value)
                : decl.value;
            if (val !== unsetValue) {
              resolvedDecls.set(decl.property, val);
            }
          }
        }
      }

      applyGeneratedContent(view, slot, resolvedDecls);
    }
  }

  private _resolveEffectiveScope(root: ViewBase): CssScope {
    if (!this._hasExplicitCss) {
      let ancestor: ViewBase | null | undefined = root.parent;
      while (ancestor) {
        if (ancestor.styleScope && ancestor.styleScope !== this && ancestor.styleScope._hasExplicitCss) {
          return ancestor.styleScope._resolveEffectiveScope(root);
        }
        ancestor = ancestor.parent;
      }
      const mapped = viewActiveScope.get(root);
      if (mapped && mapped !== this && mapped._hasExplicitCss) {
        return mapped._resolveEffectiveScope(root);
      }
    }
    return this;
  }

  /**
   * Targeted single-node CSS re-evaluation for a pseudo-class toggle.
   * Only walks descendants if `pseudoName` appears in an ancestor combinator compound
   * or if scoped CSS variables / container metrics on `view` actually changed.
   */
  applyForPseudoChange(view: ViewBase, pseudoName: string, options?: ApplyCssOptions): void {
    const scope = this._resolveEffectiveScope(view);
    scope.ensureSelectors();
    const affectsDescendants =
      scope._hasUnboundedAncestorCombinator ||
      scope._ancestorCombinatorPseudos.has(pseudoName) ||
      (pseudoName === 'disabled' && scope._ancestorCombinatorPseudos.has('enabled'));
    if (affectsDescendants) {
      scope._applySubtree(view, options);
      return;
    }
    const varsBefore = cssVariablesVersion;
    const cqBefore = scope._hasContainerQueries ? getContainerMetricsVersion() : 0;
    scope.applyToView(view, options);
    if (
      cssVariablesVersion !== varsBefore ||
      (scope._hasContainerQueries && getContainerMetricsVersion() !== cqBefore)
    ) {
      scope._applyChildren(view, options);
    }
  }

  /** Targeted CSS re-evaluation when a set of visual-state pseudo-classes changed. */
  applyForPseudoChanges(
    view: ViewBase,
    pseudoNames: readonly string[],
    options?: ApplyCssOptions,
  ): void {
    const scope = this._resolveEffectiveScope(view);
    scope.ensureSelectors();
    let affectsDescendants = scope._hasUnboundedAncestorCombinator;
    if (!affectsDescendants && scope._ancestorCombinatorPseudos.size > 0) {
      for (let i = 0; i < pseudoNames.length; i++) {
        const p = pseudoNames[i]!;
        if (
          scope._ancestorCombinatorPseudos.has(p) ||
          (p === 'disabled' && scope._ancestorCombinatorPseudos.has('enabled'))
        ) {
          affectsDescendants = true;
          break;
        }
      }
    }
    if (affectsDescendants) {
      scope._applySubtree(view, options);
      return;
    }
    const varsBefore = cssVariablesVersion;
    const cqBefore = scope._hasContainerQueries ? getContainerMetricsVersion() : 0;
    scope.applyToView(view, options);
    if (
      cssVariablesVersion !== varsBefore ||
      (scope._hasContainerQueries && getContainerMetricsVersion() !== cqBefore)
    ) {
      scope._applyChildren(view, options);
    }
  }

  /**
   * Targeted CSS re-evaluation for a `className` mutation.
   * Diffs added/removed class tokens against `_ancestorCombinatorClasses` and only
   * walks descendants when a real ancestor combinator class changed or scoped CSS
   * variables / container metrics on `view` changed.
   */
  applyForClassChange(
    view: ViewBase,
    prevClassName: string,
    nextClassName: string,
    options?: ApplyCssOptions,
  ): void {
    const scope = this._resolveEffectiveScope(view);
    scope.ensureSelectors();
    const affectsDescendants =
      scope._hasUnboundedAncestorCombinator ||
      hasChangedClassInSet(prevClassName, nextClassName, scope._ancestorCombinatorClasses);
    if (affectsDescendants) {
      scope._applySubtree(view, options);
      return;
    }
    const varsBefore = cssVariablesVersion;
    const cqBefore = scope._hasContainerQueries ? getContainerMetricsVersion() : 0;
    scope.applyToView(view, options);
    if (
      cssVariablesVersion !== varsBefore ||
      (scope._hasContainerQueries && getContainerMetricsVersion() !== cqBefore)
    ) {
      scope._applyChildren(view, options);
    }
  }

  /** Targeted CSS re-evaluation for an `id` mutation. */
  applyForIdChange(
    view: ViewBase,
    prevId: string,
    nextId: string,
    options?: ApplyCssOptions,
  ): void {
    const scope = this._resolveEffectiveScope(view);
    scope.ensureSelectors();
    const affectsDescendants =
      scope._hasUnboundedAncestorCombinator ||
      (prevId.length > 0 && scope._ancestorCombinatorIds.has(prevId)) ||
      (nextId.length > 0 && scope._ancestorCombinatorIds.has(nextId));
    if (affectsDescendants) {
      scope._applySubtree(view, options);
      return;
    }
    const varsBefore = cssVariablesVersion;
    const cqBefore = scope._hasContainerQueries ? getContainerMetricsVersion() : 0;
    scope.applyToView(view, options);
    if (
      cssVariablesVersion !== varsBefore ||
      (scope._hasContainerQueries && getContainerMetricsVersion() !== cqBefore)
    ) {
      scope._applyChildren(view, options);
    }
  }

  /** Apply CSS top-down across `root` and all its descendants. */
  apply(root: ViewBase, options?: ApplyCssOptions): void {
    // If this scope was auto-created empty (never had `css`/`addCss` set), delegate to an
    // explicit ancestor scope when available so detached-then-attached views inherit page CSS.
    const scope = this._resolveEffectiveScope(root);
    if (scope !== this) {
      scope.apply(root, options);
      return;
    }

    this.ensureSelectors();

    // If applying to a direct child of this scope's owner (e.g. `stack.addChild(label)` after
    // mutating an attribute on `stack`), refresh the owner first so CSS variables & attribute
    // selectors on the owner are settled before evaluating the child.
    if (root.parent && root.parent.styleScope === this && this._hasExplicitCss) {
      this.applyToView(root.parent, options);
    }

    this._applySubtree(root, options);
  }

  private _applyChildren(node: ViewBase, options?: ApplyCssOptions): void {
    const visitChild = (child: ViewBase): boolean => {
      if (child.styleScope && child.styleScope !== this && child.styleScope._hasExplicitCss) {
        child.styleScope.apply(child, options);
      } else {
        this._applySubtree(child, options);
      }
      return true;
    };
    if (typeof node.eachChild === 'function') {
      node.eachChild(visitChild);
    } else {
      for (const child of node._children) {
        visitChild(child);
      }
    }
  }

  private _applySubtree(node: ViewBase, options?: ApplyCssOptions): void {
    this.applyToView(node, options);
    this._applyChildren(node, options);
  }

  /** Re-evaluate rules (including any added/removed tagged CSS) and re-apply across `root`. */
  reapply(root: ViewBase, options?: ApplyCssOptions): void {
    this.apply(root, options ? { ...options, force: true } : { force: true });
  }

  /** Reset all CSS-applied values across `root` and its descendants. */
  reset(root: ViewBase): void {
    resetCssValues(root, true);
  }
}

/** `@nativescript/core`-compatible alias for `CssScope`. */
export { CssScope as StyleScope };

/** Convenience helper creating a `CssScope` from `cssText` and applying it to `root`. */
export function applyCss(root: ViewBase, cssText: string, options?: ApplyCssOptions): CssScope {
  const scope = new CssScope(cssText, options?.mediaContext);
  scope.apply(root, options);
  return scope;
}

/* ============================================================================
 * CSS URL / Import File Resolution (`resolveFileNameFromUrl`)
 * ============================================================================ */

function normalizePathSlashes(p: string): string {
  return p.replace(/\\/g, '/');
}

function joinPosixPaths(...segments: string[]): string {
  const parts: string[] = [];
  for (const seg of segments) {
    if (!seg) continue;
    const cleaned = normalizePathSlashes(seg);
    for (const token of cleaned.split('/')) {
      if (!token || token === '.') {
        continue;
      }
      if (token === '..') {
        if (parts.length > 0) {
          parts.pop();
        }
      } else {
        parts.push(token);
      }
    }
  }
  const hasLeadingSlash = segments[0]?.startsWith('/') ?? false;
  return (hasLeadingSlash ? '/' : '') + parts.join('/');
}

function stripAppSchemePrefix(url: string): string {
  if (url.startsWith('~/')) {
    return url.slice(2);
  }
  if (url.startsWith('app:///')) {
    return url.slice(7);
  }
  if (url.startsWith('app://localhost/')) {
    return url.slice(16);
  }
  return url;
}

/**
 * `@nativescript/core`-compatible CSS `@import` / URL file resolver.
 * Resolves `~/`, `app:///`, `app://localhost/`, relative (`./`, `../`), and `tns_modules/` paths.
 */
export function resolveFileNameFromUrl(
  url: string,
  appDirectory: string,
  fileExists: (name: string) => boolean,
  importSource?: string,
): string | null {
  let fileName = typeof url === 'string' ? url.trim() : '';
  if (!fileName) {
    return null;
  }

  fileName = stripAppSchemePrefix(fileName);

  const isAbsolutePath = fileName.startsWith('/');
  const candidate = isAbsolutePath ? fileName : joinPosixPaths(appDirectory, fileName);
  if (fileExists(candidate)) {
    return candidate;
  }

  if (!isAbsolutePath) {
    if (fileName.startsWith('~') && fileName[1] !== '/' && fileName[1] !== '"') {
      fileName = fileName.slice(1);
    }

    if (importSource) {
      const sourceParts = normalizePathSlashes(importSource).split('/');
      sourceParts.pop(); // remove filename
      const relativeCandidate = joinPosixPaths(sourceParts.join('/'), fileName);
      if (fileExists(relativeCandidate)) {
        return relativeCandidate;
      }
    }

    const externalCandidate = joinPosixPaths(appDirectory, 'tns_modules', fileName);
    if (fileExists(externalCandidate)) {
      return externalCandidate;
    }
  }

  return null;
}

/**
 * Compatibility `CssState` class matching `@nativescript/core/ui/styling/style-scope`'s
 * `CssState` prototype surface (extended/monkey-patched by `@triniwiz/nativescript-masonkit`
 * container-queries and generated-content modules).
 */
export class CssState {
  readonly viewRef: WeakRef<ViewBase>;
  _match: { selectors: unknown[] } | null = null;
  _asksContainers = false;

  constructor(view: ViewBase) {
    this.viewRef = new WeakRef(view);
  }

  updateMatch(): void {
    // Subclasses / plugins (e.g. MasonKit) may wrap this method on CssState.prototype.
  }

  updateDynamicState(): void {
    const view = this.viewRef.deref();
    view?._onCssStateChange();
  }

  onDynamicStateChange(): void {
    this.updateDynamicState();
  }

  onLoaded(): void {
    this.updateMatch();
    this.updateDynamicState();
  }

  onUnloaded(): void {
    this._match = null;
  }
}
