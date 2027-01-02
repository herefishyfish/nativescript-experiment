/**
 * `CssScope` (and `@nativescript/core`-compatible `StyleScope` alias),
 * `applyCss`, `CssState`, and shared application scope lifecycle helpers.
 */

import type { ViewBase } from '../../view.js';
import { registerViewCssHooks } from '../../view/platform-registry.js';
import {
  CssAnimationParser,
  KeyframeAnimationInfo,
  type Keyframes,
} from '../keyframe-animation.js';
import type { MediaQueryContext } from '../parser.js';
import {
  getNodeType,
  type CssNode,
  type RuleSet,
  type SelectorCore,
} from '../selector.js';
import {
  evaluateMediaQuery,
  getContainerMetricsVersion,
  getEffectiveMediaContextKey,
  type CssMediaContext,
} from '../media-container-queries.js';
import type { CssScopeLike } from '../css-assignable.js';
import {
  addPseudoClass,
  addVisualState,
  clearViewActiveCssScopeEntry,
  deletePseudoClass,
  getActiveCssScopeLike,
  getCreatedCssScopeCount,
  getCssVariablesVersion,
  getPseudoClasses,
  goToVisualState,
  incrementCreatedCssScopeCount,
  removeVisualState,
  setActiveCssScopeLike,
  viewActiveScope,
} from './state-store.js';
import { resetCssValues } from './property-resolver.js';
import { getApplicationCssVersion, parseCssToRulesAndKeyframes } from './additional-css.js';
import {
  computeNodeMatchCacheKey,
  hasChangedClassInSet,
  type AncestorCombinatorFilter,
  type CompiledSelectorIndex,
} from './selector-metadata.js';
import {
  compileScopeSelectors,
  matchIndexedSelectors,
  resolveRootCssVariables,
} from './selector-compiler.js';
import {
  applyMatchedSelectorsToView,
  type ApplyCssOptions,
  type SelectorMatchResult,
} from './apply-view.js';

let sharedApplicationCssScope: CssScope | null = null;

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
  return getCreatedCssScopeCount() > 0 || getApplicationCssVersion() > 0;
}

export function getActiveCssScope(view: ViewBase): CssScope | undefined {
  const scope = getActiveCssScopeLike(view);
  return scope instanceof CssScope ? scope : undefined;
}

export function setActiveCssScope(view: ViewBase, scope: CssScope | undefined): void {
  setActiveCssScopeLike(view, scope);
}

export class CssScope implements CssScopeLike {
  private _css = '';
  private _localRuleSets: RuleSet[] = [];
  private _localKeyframes: Keyframes[] = [];
  private _localLayerDeclarations: (readonly string[])[] = [];
  private _localVersion = 0;
  /** @internal True once `css` or `addCss` was explicitly invoked on this scope (distinguishes explicit scopes from empty auto-created fallback scopes). */
  _hasExplicitCss = false;

  /** @internal */ _pseudoElementSelectors: SelectorCore[] = [];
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
  private _ancestorCombinatorIds: Set<string> = new Set();
  private _hasUnboundedAncestorCombinator = false;
  private _ancestorCombinatorFilter: AncestorCombinatorFilter = {
    classes: this._ancestorCombinatorClasses,
    pseudos: this._ancestorCombinatorPseudos,
    types: new Set(),
    ids: this._ancestorCombinatorIds,
    attrs: [],
    unbounded: false,
  };

  private _selectorMatchCache = new WeakMap<
    CssNode,
    { key: string; selectors: SelectorCore[] }
  >();
  private _selectorCacheHits = 0;
  private _selectorCacheMisses = 0;
  private _rootVarsCacheKey = '';
  private _rootVarsCache: Map<string, string> | null = null;

  /** Optional media query context used when evaluating `@media` rules. */
  mediaContext: CssMediaContext | MediaQueryContext | undefined;

  constructor(cssText?: string, mediaContext?: CssMediaContext | MediaQueryContext) {
    incrementCreatedCssScopeCount();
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
    const { rulesets, keyframes, layerDeclarations } = parseCssToRulesAndKeyframes(
      cssString,
      cssFileName,
    );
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
    this._selectorMatchCache = new WeakMap();
    this._selectorCacheHits = 0;
    this._selectorCacheMisses = 0;
    this._rootVarsCacheKey = '';
    this._rootVarsCache = null;
  }

  getSelectorsVersion(): number {
    return 100000 * this._appliedAppVersion + this._appliedLocalVersion;
  }

  ensureSelectors(): number {
    const appVersion = getApplicationCssVersion();
    if (this._appliedLocalVersion !== this._localVersion || this._appliedAppVersion !== appVersion) {
      this._rebuildSelectors(appVersion);
    }
    return this.getSelectorsVersion();
  }

  private _rebuildSelectors(appVersion: number): void {
    const compiled = compileScopeSelectors(
      this._localRuleSets,
      this._localLayerDeclarations,
      this._localKeyframes,
    );
    this._pseudoElementSelectors = compiled.pseudoElementSelectors;
    this._pureRootSelectors = compiled.pureRootSelectors;
    this._selectorIndex = compiled.index;
    this._mergedKeyframes = compiled.mergedKeyframes;
    this._hasMediaQueries = compiled.hasMediaQueries;
    this._hasContainerQueries = compiled.hasContainerQueries;
    this._hasCombinators = compiled.hasCombinators;
    this._hasSiblingOrStructural = compiled.hasSiblingOrStructural;
    this._referencedAttrNames = compiled.referencedAttrNames;
    this._hoverClasses = compiled.hoverClasses;
    this._hoverTypes = compiled.hoverTypes;
    this._hoverIds = compiled.hoverIds;
    this._hasUniversalHover = compiled.hasUniversalHover;
    this._ancestorCombinatorClasses = compiled.ancestorCombinatorClasses;
    this._ancestorCombinatorPseudos = compiled.ancestorCombinatorPseudos;
    this._ancestorCombinatorIds = compiled.ancestorCombinatorIds;
    this._hasUnboundedAncestorCombinator = compiled.hasUnboundedAncestorCombinator;
    this._ancestorCombinatorFilter = compiled.ancestorCombinatorFilter;
    this._appliedLocalVersion = this._localVersion;
    this._appliedAppVersion = appVersion;
    this._selectorMatchCache = new WeakMap();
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

    const vars = resolveRootCssVariables(this._pureRootSelectors, this.mediaContext);
    this._rootVarsCacheKey = cacheKey;
    this._rootVarsCache = vars;
    return vars.get(name) ?? null;
  }

  /**
   * Returns `true` iff `node` might match any compiled `:hover` rule in this scope
   * (either as the subject or as an ancestor/compound trigger). Used by host adapters
   * to enable hover event masks only on nodes that actually need it.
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
    const matched = matchIndexedSelectors(node, this._selectorIndex, this.mediaContext);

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

  /** @internal Bridge used by `apply-view.ts`. */
  _matchSelectorsForView(view: ViewBase): { cacheKey: string; selectors: SelectorCore[] } {
    return this._matchSelectorsInternal(view);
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
    applyMatchedSelectorsToView(this, view, options);
  }

  private _resolveEffectiveScope(root: ViewBase): CssScope {
    if (!this._hasExplicitCss) {
      let ancestor: ViewBase | null | undefined = root.parent;
      while (ancestor) {
        if (
          ancestor.styleScope &&
          ancestor.styleScope !== this &&
          ancestor.styleScope._hasExplicitCss
        ) {
          return ancestor.styleScope._resolveEffectiveScope(root);
        }
        ancestor = ancestor.parent;
      }
      const mapped = viewActiveScope.get(root);
      if (mapped instanceof CssScope && mapped !== this && mapped._hasExplicitCss) {
        return mapped._resolveEffectiveScope(root);
      }
    }
    return this;
  }

  private _applyTargetedMutation(
    view: ViewBase,
    affectsDescendants: boolean,
    options?: ApplyCssOptions,
  ): void {
    if (affectsDescendants) {
      this._applySubtree(view, options);
      return;
    }
    const varsBefore = getCssVariablesVersion();
    const cqBefore = this._hasContainerQueries ? getContainerMetricsVersion() : 0;
    this.applyToView(view, options);
    if (
      getCssVariablesVersion() !== varsBefore ||
      (this._hasContainerQueries && getContainerMetricsVersion() !== cqBefore)
    ) {
      this._applyChildren(view, options);
    }
  }

  private _applyForPseudoNames(
    view: ViewBase,
    pseudoNames: string | readonly string[],
    options?: ApplyCssOptions,
  ): void {
    const scope = this._resolveEffectiveScope(view);
    scope.ensureSelectors();
    let affectsDescendants = scope._hasUnboundedAncestorCombinator;
    if (!affectsDescendants && scope._ancestorCombinatorPseudos.size > 0) {
      if (typeof pseudoNames === 'string') {
        affectsDescendants =
          scope._ancestorCombinatorPseudos.has(pseudoNames) ||
          (pseudoNames === 'disabled' && scope._ancestorCombinatorPseudos.has('enabled'));
      } else {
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
    }
    scope._applyTargetedMutation(view, affectsDescendants, options);
  }

  /**
   * Targeted single-node CSS re-evaluation for a pseudo-class toggle.
   * Only walks descendants if `pseudoName` appears in an ancestor combinator compound
   * or if scoped CSS variables / container metrics on `view` actually changed.
   */
  applyForPseudoChange(view: ViewBase, pseudoName: string, options?: ApplyCssOptions): void {
    this._applyForPseudoNames(view, pseudoName, options);
  }

  /** Targeted CSS re-evaluation when a set of visual-state pseudo-classes changed. */
  applyForPseudoChanges(
    view: ViewBase,
    pseudoNames: readonly string[],
    options?: ApplyCssOptions,
  ): void {
    this._applyForPseudoNames(view, pseudoNames, options);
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
    scope._applyTargetedMutation(view, affectsDescendants, options);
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
    scope._applyTargetedMutation(view, affectsDescendants, options);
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

/**
 * Compatibility `CssState` class matching `@nativescript/core/ui/styling/style-scope`'s
 * `CssState` prototype surface (extended/monkey-patched by container-queries and
 * generated-content modules).
 */
export class CssState {
  readonly viewRef: WeakRef<ViewBase>;
  _match: { selectors: unknown[] } | null = null;
  _asksContainers = false;

  constructor(view: ViewBase) {
    this.viewRef = new WeakRef(view);
  }

  updateMatch(): void {
    // Subclasses / plugins may wrap this method on CssState.prototype.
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

registerViewCssHooks({
  createCssScope: () => new CssScope(),
  clearViewActiveCssScopeEntry,
  hasAnyCssScopesOrAppCss,
  getActiveCssScope,
  getApplicationCssVersion,
  getSharedApplicationCssScope,
  getPseudoClasses,
  addPseudoClass,
  deletePseudoClass,
  goToVisualState,
  addVisualState,
  removeVisualState,
});
