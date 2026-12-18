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

import { WrappedValue } from '../observable.js';
import {
  CssProperty,
  InheritedCssProperty,
  Property,
  ShorthandProperty,
  getRegisteredProperties,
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
  type KeyframePlaybackHooks,
  type Keyframes,
} from './keyframe-animation.js';
import {
  _evaluateCssCalcExpression,
  isCssCalcExpression,
  isCssVariable,
  isCssVariableExpression,
  matchMediaQuery,
  parseCss,
  parseInlineDeclarations,
  resolveCssVariables,
  type CssDeclaration,
  type CssRule,
  type MediaQueryContext,
} from './parser.js';
import {
  SelectorCore,
  SelectorTier,
  compareSelectors,
  parseSelectorList,
  type CssNode,
  type RuleSet,
} from './selector.js';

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
  mediaContext?: MediaQueryContext | undefined;
  /** Optional hook invoked for matched keyframe animations during `apply`. */
  playAnimations?: boolean | undefined;
  animationHooks?: KeyframePlaybackHooks | undefined;
}

/* ============================================================================
 * Per-View WeakMap State (zero prototype mutation on import)
 * ============================================================================ */

interface AppliedCssRecord {
  cssName: string;
  descriptor: PropertyDescriptorLike | CssAnimationProperty<any, any> | null;
  targetKey: string;
}

const viewPseudoClasses = new WeakMap<ViewBase, Set<string>>();
const viewVisualStates = new WeakMap<ViewBase, Set<string>>();
const viewScopedCssVars = new WeakMap<ViewBase, Map<string, string>>();
const viewInlineCssVars = new WeakMap<ViewBase, Map<string, string>>();
const viewAppliedCss = new WeakMap<ViewBase, Map<string, AppliedCssRecord>>();
const viewInlineProps = new WeakMap<ViewBase, Set<string>>();
const viewActiveScope = new WeakMap<ViewBase, CssScope>();
const viewActiveAnimations = new WeakMap<ViewBase, KeyframeAnimation[]>();

function getNodePseudoClassSet(node: CssNode): Set<string> | undefined {
  if (node.cssPseudoClasses instanceof Set) {
    return node.cssPseudoClasses;
  }
  return viewPseudoClasses.get(node as unknown as ViewBase);
}

/** Return the mutable set of active CSS pseudo-classes for `view`. */
export function getPseudoClasses(view: ViewBase): Set<string> {
  const existingOnView = (view as unknown as { cssPseudoClasses?: Set<string> }).cssPseudoClasses;
  if (existingOnView instanceof Set) {
    return existingOnView;
  }
  let set = viewPseudoClasses.get(view);
  if (!set) {
    set = new Set<string>();
    viewPseudoClasses.set(view, set);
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
  activeScope?.apply(view);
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
  activeScope?.apply(view);
  return true;
}

function getVisualStateSet(view: ViewBase): Set<string> {
  let set = viewVisualStates.get(view);
  if (!set) {
    set = new Set<string>();
    viewVisualStates.set(view, set);
  }
  return set;
}

/**
 * Transition `view` to a single visual state (clearing previous visual state pseudo-classes
 * and activating `state`), then re-apply the active `CssScope`.
 */
export function goToVisualState(view: ViewBase, state: string | null | undefined, scope?: CssScope): void {
  const pseudoSet = getPseudoClasses(view);
  const states = getVisualStateSet(view);

  for (const prev of states) {
    pseudoSet.delete(prev);
  }
  states.clear();

  const normalized = typeof state === 'string' ? state.trim().toLowerCase() : '';
  if (normalized) {
    states.add(normalized);
    pseudoSet.add(normalized);
  }

  const activeScope = scope ?? viewActiveScope.get(view);
  activeScope?.apply(view);
}

/** Additively activate a visual state pseudo-class (preserving other active states). */
export function addVisualState(view: ViewBase, state: string, scope?: CssScope): void {
  const normalized = state.trim().toLowerCase();
  if (!normalized) {
    return;
  }
  const pseudoSet = getPseudoClasses(view);
  const states = getVisualStateSet(view);
  if (normalized !== 'normal' && states.has('normal')) {
    states.delete('normal');
    pseudoSet.delete('normal');
  }
  states.add(normalized);
  pseudoSet.add(normalized);

  const activeScope = scope ?? viewActiveScope.get(view);
  activeScope?.apply(view);
}

/** Deactivate a visual state pseudo-class and re-apply active CSS scope. */
export function removeVisualState(view: ViewBase, state: string, scope?: CssScope): void {
  const normalized = state.trim().toLowerCase();
  if (!normalized) {
    return;
  }
  const pseudoSet = getPseudoClasses(view);
  const states = getVisualStateSet(view);
  states.delete(normalized);
  pseudoSet.delete(normalized);

  const activeScope = scope ?? viewActiveScope.get(view);
  activeScope?.apply(view);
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
    vars?.delete(name);
    return;
  }
  if (!vars) {
    vars = new Map<string, string>();
    mapStore.set(view, vars);
  }
  vars.set(name, value);
}

export function resetScopedCssVariables(view: ViewBase): void {
  viewScopedCssVars.get(view)?.clear();
}

export function resetInlineCssVariables(view: ViewBase): void {
  viewInlineCssVars.get(view)?.clear();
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
  return null;
}

/**
 * Resolve `var(--foo, fallback)` expressions against `view`'s CSS variable cascade.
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
  const resolved = resolveCssVariables(value, (varName) => getCssVariable(view, varName), reads);
  return resolved === null ? 'unset' : resolved;
}

/**
 * Resolve both `var()` and `calc()` expressions against `view`, returning `unsetValue`
 * if resolution fails.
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
    return _evaluateCssCalcExpression(afterVars);
  } catch {
    return unsetValue;
  }
}

/* ============================================================================
 * Global / Application Tagged Additional CSS Registry
 * ============================================================================ */

const applicationAdditionalRules: RuleSet[] = [];
const applicationAdditionalKeyframes: Keyframes[] = [];
let applicationCssVersion = 0;

function flattenParsedRules(
  nodes: readonly CssRule[],
  rulesets: RuleSet[],
  keyframes: Keyframes[],
  mediaStack?: string[],
): void {
  for (const node of nodes) {
    if (node.type === 'keyframes') {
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
      flattenParsedRules(node.rules, rulesets, keyframes, nextMedia);
    } else if (node.type === 'rule') {
      const ruleset: RuleSet = {
        selectors: node.selectors.slice(),
        declarations: node.declarations.map((d) =>
          d.important ? { property: d.property, value: d.value, important: true } : { property: d.property, value: d.value },
        ),
        mediaQueryString:
          mediaStack && mediaStack.length > 0
            ? mediaStack.length === 1
              ? mediaStack[0]
              : mediaStack.slice()
            : undefined,
      };
      const anims = CssAnimationParser.keyframeAnimationsFromCSSDeclarations(ruleset.declarations);
      if (anims) {
        ruleset.animations = anims;
      }
      rulesets.push(ruleset);
    }
  }
}

function parseCssToRulesAndKeyframes(cssText: string): { rulesets: RuleSet[]; keyframes: Keyframes[] } {
  const rulesets: RuleSet[] = [];
  const keyframes: Keyframes[] = [];
  if (!cssText || typeof cssText !== 'string') {
    return { rulesets, keyframes };
  }
  const ast = parseCss(cssText);
  flattenParsedRules(ast.stylesheet.rules, rulesets, keyframes);
  return { rulesets, keyframes };
}

/**
 * Add global/application CSS rules & `@keyframes` tagged with an optional `tag`
 * so they can be selectively removed later via `removeTaggedAdditionalCSS(tag)`.
 */
export function addTaggedAdditionalCSS(cssText: string, tag?: string | number): boolean {
  const { rulesets, keyframes } = parseCssToRulesAndKeyframes(cssText);
  let updated = false;

  if (rulesets.length > 0) {
    if (tag !== undefined) {
      for (const r of rulesets) {
        r.tag = tag;
      }
    }
    applicationAdditionalRules.push(...rulesets);
    updated = true;
  }

  if (keyframes.length > 0) {
    if (tag !== undefined) {
      for (const kf of keyframes) {
        kf.tag = tag;
      }
    }
    applicationAdditionalKeyframes.push(...keyframes);
    updated = true;
  }

  if (updated) {
    applicationCssVersion++;
  }
  return updated;
}

/** Remove all global/application CSS rules & `@keyframes` previously added with `tag`. */
export function removeTaggedAdditionalCSS(tag: string | number): boolean {
  let updated = false;

  for (let i = applicationAdditionalRules.length - 1; i >= 0; i--) {
    if (applicationAdditionalRules[i]!.tag === tag) {
      applicationAdditionalRules.splice(i, 1);
      updated = true;
    }
  }

  for (let i = applicationAdditionalKeyframes.length - 1; i >= 0; i--) {
    if (applicationAdditionalKeyframes[i]!.tag === tag) {
      applicationAdditionalKeyframes.splice(i, 1);
      updated = true;
    }
  }

  if (updated) {
    applicationCssVersion++;
  }
  return updated;
}

/** Clear all tagged additional CSS rules & keyframes (primarily useful for test teardown). */
export function clearTaggedAdditionalCSS(): void {
  if (applicationAdditionalRules.length > 0 || applicationAdditionalKeyframes.length > 0) {
    applicationAdditionalRules.length = 0;
    applicationAdditionalKeyframes.length = 0;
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

function findPropertyDescriptor(
  view: ViewBase,
  cssName: string,
): PropertyDescriptorLike | CssAnimationProperty<any, any> | null {
  const camel = kebabToCamel(cssName);
  const registered = getRegisteredProperties(view);

  for (const prop of registered) {
    if (prop instanceof CssProperty || prop instanceof ShorthandProperty) {
      if (prop.cssName === cssName || prop.name === cssName || prop.name === camel) {
        return prop;
      }
    } else if (prop.name === cssName || prop.name === camel) {
      return prop;
    }
  }

  const animProp = CssAnimationProperty._getByCssName(cssName) ?? CssAnimationProperty._getByCssName(camel);
  if (animProp) {
    return animProp;
  }

  return null;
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

  const descriptor = findPropertyDescriptor(view, cssName);
  const camel = kebabToCamel(cssName);

  // Handle CSS-wide keywords
  if (isPropertyKeyword(rawValue)) {
    const keyword = rawValue.trim().toLowerCase() as 'initial' | 'unset' | 'revert' | 'inherit';
    applyCssKeyword(view, descriptor, camel, keyword, origin);
    return { cssName, descriptor, targetKey: descriptor?.name ?? camel };
  }

  if (descriptor instanceof ShorthandProperty) {
    if (origin === 'css') {
      descriptor.setCssValue(view, rawValue as any);
    } else {
      (view as unknown as Record<string, unknown>)[descriptor.name] = rawValue;
    }
    return { cssName, descriptor, targetKey: descriptor.name };
  }

  if (descriptor instanceof CssProperty) {
    if (origin === 'css') {
      descriptor.setCssValue(view, rawValue as any);
    } else {
      (view as unknown as Record<string, unknown>)[descriptor.name] = rawValue;
    }
    return { cssName, descriptor, targetKey: descriptor.name };
  }

  if (descriptor instanceof CssAnimationProperty) {
    if (origin === 'css') {
      descriptor.setCssValue(view, rawValue as any);
    } else {
      descriptor.setLocalValue(view, rawValue as any);
    }
    return { cssName, descriptor, targetKey: descriptor.name };
  }

  if (descriptor instanceof Property) {
    (view as unknown as Record<string, unknown>)[descriptor.name] = rawValue;
    return { cssName, descriptor, targetKey: descriptor.name };
  }

  // Fallback to plain property on view if present
  if (camel in view) {
    (view as unknown as Record<string, unknown>)[camel] = rawValue;
    return { cssName, descriptor: null, targetKey: camel };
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
  const { descriptor, targetKey } = record;
  try {
    if (descriptor instanceof ShorthandProperty) {
      descriptor.setCssValue(view, unsetValue);
    } else if (descriptor instanceof CssProperty) {
      descriptor.setCssValue(view, unsetValue);
    } else if (descriptor instanceof CssAnimationProperty) {
      descriptor.setCssValue(view, unsetValue);
    } else if (descriptor instanceof Property) {
      (view as unknown as Record<string, unknown>)[descriptor.name] = unsetValue;
    } else if (targetKey in view) {
      (view as unknown as Record<string, unknown>)[targetKey] = undefined;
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
  const applied = viewAppliedCss.get(view);
  if (applied) {
    for (const record of applied.values()) {
      unsetAppliedRecord(view, record);
    }
    applied.clear();
  }
  resetScopedCssVariables(view);

  const running = viewActiveAnimations.get(view);
  if (running) {
    for (const anim of running) {
      if (anim.isPlaying) {
        anim.cancel();
      }
    }
    viewActiveAnimations.delete(view);
  }

  if (recursive) {
    for (const child of view._children) {
      resetCssValues(child, true);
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
        isCssVariableExpression(decl.value) || isCssCalcExpression(decl.value)
          ? _evaluateCssExpressions(view, decl.property, decl.value)
          : decl.value;
      applyCssPropertyValue(view, decl.property, value, 'local');
      appliedSet.add(decl.property);
    } catch {
      // Invalid inline values are ignored without crashing
    }
  }

  viewInlineProps.set(view, appliedSet);

  // If inline style updated CSS variables and the view belongs to an active scope, re-apply CSS
  if (varDecls.length > 0) {
    const scope = viewActiveScope.get(view);
    scope?.apply(view);
  }
}

/* ============================================================================
 * CssScope (and StyleScope alias)
 * ============================================================================ */

function settleScopedCssVariables(view: ViewBase, varEntries: ReadonlyMap<string, string>): void {
  const exprNames: string[] = [];

  for (const [name, rawVal] of varEntries) {
    if (isCssVariableExpression(rawVal) || isCssCalcExpression(rawVal)) {
      exprNames.push(name);
    } else {
      setCssVariable(view, name, rawVal, false);
    }
  }

  if (exprNames.length === 0) {
    return;
  }

  // Evaluate in up to `exprNames.length` passes to settle forward references
  for (let pass = 0; pass < exprNames.length; pass++) {
    let changed = false;
    for (const name of exprNames) {
      const rawVal = varEntries.get(name)!;
      const evaluated = _evaluateCssExpressions(view, name, rawVal);
      const nextVal = evaluated === unsetValue ? null : evaluated;
      const prevVal = viewScopedCssVars.get(view)?.get(name) ?? null;
      if (nextVal !== prevVal) {
        setCssVariable(view, name, nextVal, false);
        changed = true;
      }
    }
    if (!changed) {
      break;
    }
  }
}

export class CssScope {
  private _css = '';
  private _localRuleSets: RuleSet[] = [];
  private _localKeyframes: Keyframes[] = [];
  private _localVersion = 0;

  private _compiledSelectors: SelectorCore[] = [];
  private _mergedKeyframes: Keyframes[] = [];
  private _appliedLocalVersion = -1;
  private _appliedAppVersion = -1;

  /** Optional media query context used when evaluating `@media` rules. */
  mediaContext: MediaQueryContext | undefined;

  constructor(cssText?: string, mediaContext?: MediaQueryContext) {
    this.mediaContext = mediaContext;
    if (cssText) {
      this.css = cssText;
    }
  }

  get css(): string {
    return this._css;
  }

  set css(value: string) {
    this._css = value ?? '';
    const { rulesets, keyframes } = parseCssToRulesAndKeyframes(this._css);
    this._localRuleSets = rulesets;
    this._localKeyframes = keyframes;
    this._localVersion++;
    this.ensureSelectors();
  }

  addCss(cssString: string, _cssFileName?: string): void {
    if (!cssString) {
      return;
    }
    this._css = this._css ? `${this._css}\n${cssString}` : cssString;
    const { rulesets, keyframes } = parseCssToRulesAndKeyframes(cssString);
    this._localRuleSets.push(...rulesets);
    this._localKeyframes.push(...keyframes);
    this._localVersion++;
    this.ensureSelectors();
  }

  clearCss(): void {
    this._css = '';
    this._localRuleSets = [];
    this._localKeyframes = [];
    this._localVersion++;
    this.ensureSelectors();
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
    const selectors: SelectorCore[] = [];
    let appPos = 0;
    for (const ruleset of applicationAdditionalRules) {
      for (const rawSel of ruleset.selectors) {
        const parsedList = parseSelectorList(rawSel);
        for (const parsed of parsedList) {
          selectors.push(new SelectorCore(parsed, ruleset, appPos++, SelectorTier.Application));
        }
      }
    }

    let localPos = 0;
    for (const ruleset of this._localRuleSets) {
      for (const rawSel of ruleset.selectors) {
        const parsedList = parseSelectorList(rawSel);
        for (const parsed of parsedList) {
          selectors.push(new SelectorCore(parsed, ruleset, localPos++, SelectorTier.Local));
        }
      }
    }

    this._compiledSelectors = selectors;
    this._mergedKeyframes = [...applicationAdditionalKeyframes, ...this._localKeyframes];
    this._appliedLocalVersion = this._localVersion;
    this._appliedAppVersion = applicationCssVersion;
  }

  /** Match all applicable selectors (respecting `@media` and cascade ordering) for `node`. */
  matchSelectors(node: CssNode): SelectorMatchResult {
    this.ensureSelectors();
    const matched: SelectorCore[] = [];
    const ctx = this.mediaContext;

    for (const sel of this._compiledSelectors) {
      if (sel.ruleset.mediaQueryString && !matchMediaQuery(sel.ruleset.mediaQueryString, ctx)) {
        continue;
      }
      if (sel.match(node, getNodePseudoClassSet)) {
        matched.push(sel);
      }
    }

    matched.sort(compareSelectors);

    // Attach resolved @keyframes onto any matched ruleset's animations
    for (const sel of matched) {
      const anims = sel.ruleset.animations as KeyframeAnimationInfo[] | undefined;
      if (anims && anims.length > 0) {
        for (const animInfo of anims) {
          this._applyKeyframes(animInfo);
        }
      }
    }

    return { selectors: matched };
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
      if (!rule.mediaQueryString || matchMediaQuery(rule.mediaQueryString, ctx)) {
        return rule;
      }
    }
    return null;
  }

  /** Apply matching CSS rules to a single `ViewBase` (without recursing into children). */
  applyToView(view: ViewBase, options?: ApplyCssOptions): void {
    viewActiveScope.set(view, this);
    const { selectors } = this.matchSelectors(view);

    const varDecls = new Map<string, string>();
    const normalDecls = new Map<string, string>();
    const importantDecls = new Map<string, string>();

    for (const sel of selectors) {
      for (const decl of sel.ruleset.declarations) {
        if (decl.property.startsWith('animation')) {
          continue;
        }
        if (isCssVariable(decl.property)) {
          varDecls.set(decl.property, decl.value);
        } else if (decl.important) {
          importantDecls.set(decl.property, decl.value);
        } else if (!importantDecls.has(decl.property)) {
          normalDecls.set(decl.property, decl.value);
        }
      }
    }

    // Merge `!important` declarations on top of normal declarations
    for (const [prop, val] of importantDecls) {
      normalDecls.set(prop, val);
    }

    // Update scoped CSS variables first so expressions can read them
    resetScopedCssVariables(view);
    settleScopedCssVariables(view, varDecls);

    let appliedMap = viewAppliedCss.get(view);
    if (!appliedMap) {
      appliedMap = new Map<string, AppliedCssRecord>();
      viewAppliedCss.set(view, appliedMap);
    }

    // Unset CSS properties that were previously applied but no longer match
    for (const [oldProp, record] of Array.from(appliedMap.entries())) {
      if (!normalDecls.has(oldProp)) {
        unsetAppliedRecord(view, record);
        appliedMap.delete(oldProp);
      }
    }

    // Apply current winning declarations
    for (const [propName, rawValue] of normalDecls) {
      const evaluated =
        isCssVariableExpression(rawValue) || isCssCalcExpression(rawValue)
          ? _evaluateCssExpressions(view, propName, rawValue)
          : rawValue;

      if (evaluated === unsetValue) {
        const existing = appliedMap.get(propName);
        if (existing) {
          unsetAppliedRecord(view, existing);
          appliedMap.delete(propName);
        }
        continue;
      }

      try {
        const record = applyCssPropertyValue(view, propName, evaluated, 'css');
        if (record) {
          appliedMap.set(propName, record);
        }
      } catch {
        // Invalid CSS value: drop cleanly without crashing
        const existing = appliedMap.get(propName);
        if (existing) {
          unsetAppliedRecord(view, existing);
          appliedMap.delete(propName);
        }
      }
    }

    // Optionally play matched keyframe animations
    if (options?.playAnimations) {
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

  /** Apply CSS top-down across `root` and all its descendants. */
  apply(root: ViewBase, options?: ApplyCssOptions): void {
    this.ensureSelectors();
    this.applyToView(root, options);
    for (const child of root._children) {
      this.apply(child, options);
    }
  }

  /** Re-evaluate rules (including any added/removed tagged CSS) and re-apply across `root`. */
  reapply(root: ViewBase, options?: ApplyCssOptions): void {
    this.apply(root, options);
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
