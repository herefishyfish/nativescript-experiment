/**
 * Per-view `WeakMap` state registries, pseudo-class & visual-state transitions,
 * active `CssScope` tracking, and raw CSS math value storage.
 *
 * Leaf state module under `css/tree/` — zero imports from `css/style/*` or `scope.ts`.
 */

import type { ViewBase } from '../../view.js';
import type { KeyframeAnimation } from '../keyframe-animation.js';
import type { CssNode } from '../selector.js';
import {
  asCssViewHooks,
  type CssDescriptorLike,
  type CssScopeLike,
} from '../css-assignable.js';

export interface AppliedCssRecord {
  cssName: string;
  descriptor: CssDescriptorLike | null;
  targetKey: string;
  onStyle?: boolean | undefined;
  viaStyleSetter?: boolean | undefined;
  expanded?: AppliedCssRecord[] | undefined;
  rawMathProp?: string | undefined;
}

export interface LastAppliedCssState {
  scope: CssScopeLike;
  key: string;
  varsVer: number;
  hasVars: boolean;
  hasAnimations: boolean;
}

export const CSS_MATH_FN_RE = /^\s*(?:calc|min|max|clamp)\s*\(/i;

export const masonRawCssMathValues = new WeakMap<ViewBase, Map<string, string>>();
export const viewPseudoClasses = new WeakMap<object, Set<string>>();
export const viewVisualStates = new WeakMap<ViewBase, Set<string>>();
export const viewScopedCssVars = new WeakMap<ViewBase, Map<string, string>>();
export const viewInlineCssVars = new WeakMap<ViewBase, Map<string, string>>();
export const viewAppliedCss = new WeakMap<ViewBase, Map<string, AppliedCssRecord>>();
export const viewInlineProps = new WeakMap<ViewBase, Set<string>>();
export const viewActiveScope = new WeakMap<ViewBase, CssScopeLike>();
export const viewActiveAnimations = new WeakMap<ViewBase, KeyframeAnimation[]>();
export const viewLastApplied = new WeakMap<ViewBase, LastAppliedCssState>();

let createdCssScopeCount = 0;
let cssVariablesVersion = 0;

/** @internal Increment created `CssScope` counter. */
export function incrementCreatedCssScopeCount(): void {
  createdCssScopeCount++;
}

/** @internal Number of `CssScope` instances created or attached. */
export function getCreatedCssScopeCount(): number {
  return createdCssScopeCount;
}

/** Monotonic version incremented whenever any CSS custom property changes. */
export function getCssVariablesVersion(): number {
  return cssVariablesVersion;
}

/** @internal Bump the global CSS custom property version counter. */
export function bumpCssVariablesVersion(): void {
  cssVariablesVersion++;
}

/** Read a raw CSS math expression (`min()`/`max()`/`clamp()`/`calc()`) stored for a view. */
export function getMasonRawCssMathValue(view: ViewBase, cssName: string): string | undefined {
  return masonRawCssMathValues.get(view)?.get(cssName);
}

/** Read all raw CSS math expressions stored for a view. */
export function getMasonRawCssMathMap(view: ViewBase): ReadonlyMap<string, string> | undefined {
  return masonRawCssMathValues.get(view);
}

/** Set or clear a raw CSS math expression (`min()`/`max()`/`clamp()`/`calc()`) on a view. */
export function setMasonRawCssMathValue(
  view: ViewBase,
  cssName: string,
  value: string | null,
): void {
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
  const onChange = asCssViewHooks(view)._onMasonStylePropChanged;
  if (typeof onChange === 'function') {
    onChange(cssName);
  }
}

export function getActiveCssScopeLike(view: ViewBase): CssScopeLike | undefined {
  return viewActiveScope.get(view);
}

export function setActiveCssScopeLike(view: ViewBase, scope: CssScopeLike | undefined): void {
  if (scope === undefined) {
    viewActiveScope.delete(view);
  } else {
    createdCssScopeCount++;
    viewActiveScope.set(view, scope);
  }
  const viewInternal = asCssViewHooks(view);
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

export function getNodePseudoClassSet(node: CssNode): Set<string> | undefined {
  const existing = node.cssPseudoClasses;
  if (existing instanceof Set) {
    return existing;
  }
  return viewPseudoClasses.get(node);
}

export function getVisualStateSet(view: ViewBase): Set<string> {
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
    const existingOnView = asCssViewHooks(view)._cssPseudoClasses;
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
export function addPseudoClass(view: ViewBase, name: string, scope?: CssScopeLike): boolean {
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
export function deletePseudoClass(view: ViewBase, name: string, scope?: CssScopeLike): boolean {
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
export function goToVisualState(
  view: ViewBase,
  state: string | null | undefined,
  scope?: CssScopeLike,
): void {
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
export function addVisualState(view: ViewBase, state: string, scope?: CssScopeLike): void {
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
export function removeVisualState(view: ViewBase, state: string, scope?: CssScopeLike): void {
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
