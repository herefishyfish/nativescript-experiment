/**
 * CSS scope, inline style, pseudo-class, and visual-state operations for `ViewBase`.
 * Communicates with `css-tree.ts` and `style.ts` exclusively through `ViewPlatformRegistry`
 * (zero hard runtime imports).
 */

import type { CssScope } from '../css/css-tree.js';
import type { Style } from '../css/style.js';
import { WrappedValue, type PropertyChangeData } from '../observable.js';
import { unsetValue, type UnsetValue } from '../properties.js';
import { ViewPlatformRegistry } from './platform-registry.js';
import type { ViewBase } from './view-base.js';
import { detectCompatPlatformCssInfo, mirrorCustomStyleNativeHooks } from './view-types.js';

const INLINE_COLOR_PROPS = [
  'color',
  'backgroundColor',
  'borderTopColor',
  'borderRightColor',
  'borderBottomColor',
  'borderLeftColor',
] as const;

export function createViewBaseStyle(view: ViewBase): Style {
  const styleHooks = ViewPlatformRegistry.getStyleHooks();
  if (styleHooks === null) {
    throw new Error(
      'Style runtime is not registered. Import "@ns-experiment/compat/css/style" or "@ns-experiment/compat/view" first.',
    );
  }
  const style = styleHooks.createStyle(view);
  mirrorCustomStyleNativeHooks(view, style);
  return style;
}

export function setInlineStyleOnViewBase(view: ViewBase, styleText: string): void {
  view.style.cssText = styleText;
  const styleHooks = ViewPlatformRegistry.getStyleHooks();
  if (styleHooks === null) {
    return;
  }
  // Ensure color properties applied via inline style expose `Color` objects (with `.hex`) on the view,
  // matching `@nativescript/core`'s `lbl.color.hex` / `lbl.backgroundColor.hex` contract.
  const self = view as unknown as Record<string, unknown>;
  for (let i = 0; i < INLINE_COLOR_PROPS.length; i++) {
    const colorProp = INLINE_COLOR_PROPS[i]!;
    const raw = self[colorProp];
    if (typeof raw === 'string' && raw.length > 0) {
      try {
        self[colorProp] = WrappedValue.wrap(styleHooks.parseCssColorValue(raw));
      } catch {
        // Leave raw value untouched if not a parseable color.
      }
    }
  }
}

export function clearViewBaseCssScopeEntry(view: ViewBase): void {
  ViewPlatformRegistry.getCssHooks()?.clearViewActiveCssScopeEntry(view);
}

type ViewBaseCssInternals = {
  _id: string;
  _className: string;
  _cssClasses: Set<string> | undefined;
  _systemCssClasses: Set<string> | undefined;
  _styleScope: CssScope | undefined;
  _activeCssScope: CssScope | undefined;
};

export function syncViewBaseCssClassesSet(view: ViewBase): void {
  const internals = view as unknown as ViewBaseCssInternals;
  const set = internals._cssClasses;
  if (!set) {
    return;
  }
  set.clear();
  if (internals._systemCssClasses) {
    for (const sysCls of internals._systemCssClasses) {
      set.add(sysCls);
    }
  }
  if (internals._className) {
    const tokens = internals._className.trim().split(/\s+/);
    for (let i = 0; i < tokens.length; i++) {
      const tok = tokens[i];
      if (tok) {
        set.add(tok);
      }
    }
  }
}

export function setViewBaseId(
  view: ViewBase,
  value: string | number | UnsetValue | undefined | null,
): void {
  const internals = view as unknown as ViewBaseCssInternals;
  const next = value === undefined || value === null || value === unsetValue ? '' : String(value);
  if (internals._id === next) {
    return;
  }
  const old = internals._id;
  internals._id = next;
  if (view.hasListeners('idChange')) {
    view.notify<PropertyChangeData>({
      eventName: 'idChange',
      object: view,
      propertyName: 'id',
      value: next,
      oldValue: old,
      origin: 'script',
    });
  }
  if (
    internals._styleScope !== undefined ||
    internals._activeCssScope !== undefined ||
    view._isAddedToNativeVisualTree ||
    view.isLoaded
  ) {
    view._onCssStateChange('id', old, next);
  }
}

export function setViewBaseClassName(
  view: ViewBase,
  value: string | UnsetValue | undefined | null,
): void {
  const internals = view as unknown as ViewBaseCssInternals;
  const next = value === undefined || value === null || value === unsetValue ? '' : String(value);
  if (internals._className === next) {
    return;
  }
  const old = internals._className;
  internals._className = next;
  if (internals._cssClasses !== undefined) {
    syncViewBaseCssClassesSet(view);
  }
  if (view.hasListeners('classNameChange')) {
    view.notify<PropertyChangeData>({
      eventName: 'classNameChange',
      object: view,
      propertyName: 'className',
      value: next,
      oldValue: old,
      origin: 'script',
    });
  }
  if (view.hasListeners('cssClassChange')) {
    view.notify<PropertyChangeData>({
      eventName: 'cssClassChange',
      object: view,
      propertyName: 'cssClass',
      value: next,
      oldValue: old,
      origin: 'script',
    });
  }
  if (
    internals._styleScope !== undefined ||
    internals._activeCssScope !== undefined ||
    view._isAddedToNativeVisualTree ||
    view.isLoaded
  ) {
    view._onCssStateChange('class', old, next);
  }
}

export function applyRootOrModalSystemCssClassesOnViewBase(
  view: ViewBase,
  isModal: boolean,
): void {
  const info = detectCompatPlatformCssInfo();
  view._addSystemCssClass(isModal ? 'ns-modal' : 'ns-root');
  view._addSystemCssClass(info.platformClass);
  view._addSystemCssClass(info.sdkClass);
  view._addSystemCssClass(info.deviceTypeClass);
  view._addSystemCssClass(info.orientationClass);
  view._addSystemCssClass(info.appearanceClass);
  view._addSystemCssClass(info.directionClass);
}

export function ensureStyleScopeOnViewBase(view: ViewBase): CssScope {
  const internals = view as unknown as ViewBaseCssInternals;
  if (!internals._styleScope) {
    const cssHooks = ViewPlatformRegistry.getCssHooks();
    if (cssHooks === null) {
      throw new Error(
        'CSS runtime is not registered. Import "@ns-experiment/compat/css/css-tree" or "@ns-experiment/compat/css" first.',
      );
    }
    const created = cssHooks.createCssScope();
    internals._styleScope = created;
    view._propagateActiveCssScope(created);
  }
  return internals._styleScope;
}

export function propagateActiveCssScopeOnViewBase(
  view: ViewBase,
  scope: CssScope | undefined,
): void {
  const cssHooks = ViewPlatformRegistry.getCssHooks();
  const visit = (child: ViewBase): boolean => {
    if (!child || typeof child._propagateActiveCssScope !== 'function') {
      return true;
    }
    if ((child as unknown as ViewBaseCssInternals)._styleScope !== undefined) {
      return true;
    }
    if (scope !== undefined && child._activeCssScope === scope) {
      return true;
    }
    child._activeCssScope = scope;
    if (scope === undefined) {
      cssHooks?.clearViewActiveCssScopeEntry(child);
    }
    child._propagateActiveCssScope(scope);
    return true;
  };
  if ((view.eachChild as { _usesChildrenArray?: boolean })._usesChildrenArray === true) {
    const children = view._children;
    for (let i = 0; i < children.length; i++) {
      visit(children[i]!);
    }
    return;
  }
  view.eachChild(visit);
}

export function getActiveCssScopeOnViewBase(view: ViewBase): CssScope | undefined {
  const cssHooks = ViewPlatformRegistry.getCssHooks();
  if (cssHooks === null || !cssHooks.hasAnyCssScopesOrAppCss()) {
    return undefined;
  }
  const ownScope = (view as unknown as ViewBaseCssInternals)._styleScope;
  if (ownScope !== undefined) {
    return ownScope;
  }
  if (view._activeCssScope !== undefined) {
    return view._activeCssScope;
  }
  const mapped = cssHooks.getActiveCssScope(view);
  if (mapped !== undefined) {
    view._activeCssScope = mapped;
    return mapped;
  }
  if (cssHooks.getApplicationCssVersion() > 0) {
    return cssHooks.getSharedApplicationCssScope();
  }
  return undefined;
}

export function onViewBaseCssStateChange(
  view: ViewBase,
  changeKind?: 'class' | 'id',
  prev?: string,
  next?: string,
): void {
  ViewPlatformRegistry.getStyleHooks()?.flushPendingCssVarRefreshes();
  const scope = view._getActiveCssScope();
  if (scope) {
    const opts = view.isLoaded
      ? { playAnimations: true, animationHooks: { immediate: true } }
      : undefined;
    if (changeKind === 'class') {
      scope.applyForClassChange(view, prev ?? '', next ?? '', opts);
    } else if (changeKind === 'id') {
      scope.applyForIdChange(view, prev ?? '', next ?? '', opts);
    } else {
      scope.apply(view, opts);
    }
  }
  if (typeof view._onCssStateChanged === 'function') {
    view._onCssStateChanged();
  } else {
    view._onMasonCssStateChanged?.();
  }
}

export function getViewBasePseudoClasses(view: ViewBase): Set<string> {
  const cssHooks = ViewPlatformRegistry.getCssHooks();
  return cssHooks ? cssHooks.getPseudoClasses(view) : ViewPlatformRegistry.getEmptyPseudoClasses();
}

export function addViewBasePseudoClass(view: ViewBase, name: string): void {
  if (!name) return;
  ViewPlatformRegistry.getCssHooks()?.addPseudoClass(view, name, view._getActiveCssScope());
}

export function deleteViewBasePseudoClass(view: ViewBase, name: string): void {
  if (!name) return;
  ViewPlatformRegistry.getCssHooks()?.deletePseudoClass(view, name, view._getActiveCssScope());
}

export function goToViewBaseVisualState(view: ViewBase, state: string | null | undefined): void {
  ViewPlatformRegistry.getCssHooks()?.goToVisualState(view, state, view._getActiveCssScope());
}

export function addViewBaseVisualState(view: ViewBase, state: string): void {
  const cssHooks = ViewPlatformRegistry.getCssHooks();
  if (!cssHooks) return;
  const scope = view._getActiveCssScope();
  cssHooks.addVisualState(view, state, scope);
  if (state === 'highlighted') {
    cssHooks.addVisualState(view, 'active', scope);
    cssHooks.addVisualState(view, 'pressed', scope);
  }
}

export function removeViewBaseVisualState(view: ViewBase, state: string): void {
  const cssHooks = ViewPlatformRegistry.getCssHooks();
  if (!cssHooks) return;
  const scope = view._getActiveCssScope();
  cssHooks.removeVisualState(view, state, scope);
  if (state === 'highlighted') {
    cssHooks.removeVisualState(view, 'active', scope);
    cssHooks.removeVisualState(view, 'pressed', scope);
  }
}
