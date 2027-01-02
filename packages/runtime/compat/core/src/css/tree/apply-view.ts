/**
 * Single-view CSS rule cascade application, transition triggering, keyframe
 * animation playback, and `::before`/`::after` generated content evaluation.
 *
 * Extracted from `scope.ts` to keep every `css/tree/*` module cohesive and <850L.
 */

import { unsetValue, type UnsetValue } from '../../properties.js';
import type { ViewBase } from '../../view.js';
import {
  KeyframeAnimation,
  type KeyframeAnimationInfo,
  type KeyframePlaybackHooks,
} from '../keyframe-animation.js';
import {
  CssTransitionManager,
  parseTransitionDeclarations,
  type CssTransitionSpec,
} from '../transition.js';
import {
  isCssCalcExpression,
  isCssVariable,
  isCssVariableExpression,
  type MediaQueryContext,
} from '../parser.js';
import {
  compareImportantSelectors,
  compareSelectors,
  matchesPseudoElementSelector,
  type RuleSet,
  type SelectorCore,
} from '../selector.js';
import { hasCssMathFunction } from '../css-math.js';
import {
  evaluateMediaQuery,
  matchesContainerQueries,
  type CssMediaContext,
} from '../media-container-queries.js';
import {
  applyGeneratedContent,
  clearGeneratedContent,
  type GeneratedContentSlot,
} from '../generated-content.js';
import { asCssViewHooks, hasExternalCssSync, type CssScopeLike } from '../css-assignable.js';
import {
  CSS_MATH_FN_RE,
  getCssVariablesVersion,
  getNodePseudoClassSet,
  viewActiveAnimations,
  viewActiveScope,
  viewAppliedCss,
  viewLastApplied,
  type AppliedCssRecord,
} from './state-store.js';
import {
  _evaluateCssExpressions,
  _evaluateCssVariableExpression,
  reconcileScopedCssVariables,
} from './variables.js';
import { applyCssPropertyValue, unsetAppliedRecord } from './property-resolver.js';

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

export interface ScopeApplyHost extends CssScopeLike {
  readonly mediaContext: CssMediaContext | MediaQueryContext | undefined;
  readonly _pseudoElementSelectors: readonly SelectorCore[];
  _matchSelectorsForView(view: ViewBase): { cacheKey: string; selectors: SelectorCore[] };
  getAnimations(ruleset: RuleSet): KeyframeAnimationInfo[] | undefined;
}

/** Apply matching CSS rules to a single `ViewBase` (without recursing into children). */
export function applyMatchedSelectorsToView(
  scope: ScopeApplyHost,
  view: ViewBase,
  options?: ApplyCssOptions,
): void {
  const viewInternal = asCssViewHooks(view);
  const scopeChanged = viewInternal._activeCssScope !== scope;
  viewActiveScope.set(view, scope);
  viewInternal._activeCssScope = scope;
  const { cacheKey, selectors } = scope._matchSelectorsForView(view);
  if (scopeChanged && typeof viewInternal._onMasonCssStateChanged === 'function') {
    viewInternal._onMasonCssStateChanged();
  }

  const prevState = viewLastApplied.get(view);
  if (
    !options?.force &&
    prevState !== undefined &&
    prevState.scope === scope &&
    prevState.key === cacheKey &&
    (!prevState.hasVars || prevState.varsVer === getCssVariablesVersion()) &&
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

  const supportsExternalMath = hasExternalCssSync(view);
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
        supportsExternalMath &&
        CSS_MATH_FN_RE.test(rawValue)
      ) {
        // Mixed-unit `calc(100% - 20px)` or `min()`/`max()`/`clamp()` is evaluated natively
        // by external CSS/layout engines.
        const afterVars = usesVar
          ? _evaluateCssVariableExpression(view, propName, rawValue)
          : rawValue;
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

  if (typeof viewInternal._batchUpdate === 'function') {
    viewInternal._batchUpdate(applyBatch);
  } else {
    applyBatch();
  }

  viewLastApplied.set(view, {
    scope,
    key: cacheKey,
    varsVer: getCssVariablesVersion(),
    hasVars: hasVarExprs || varDecls.size > 0,
    hasAnimations,
  });

  // Evaluate `::before` and `::after` generated content pseudo-element rules
  if (scope._pseudoElementSelectors.length > 0) {
    applyPseudoElementsToView(scope, view);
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
      const animInfos = scope.getAnimations(sel.ruleset);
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

function applyPseudoElementsToView(scope: ScopeApplyHost, view: ViewBase): void {
  const ctx = scope.mediaContext;
  const slots: readonly GeneratedContentSlot[] = ['before', 'after'];

  for (const slot of slots) {
    const matched: SelectorCore[] = [];
    for (let i = 0; i < scope._pseudoElementSelectors.length; i++) {
      const sel = scope._pseudoElementSelectors[i]!;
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
