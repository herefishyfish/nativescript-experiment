/**
 * `@nativescript/core/ui/styling/style`-compatible `Style` class attached as `view.style`
 * on `ViewBase`, together with coalesced CSS variable refresh scheduling and
 * kebab-case prototype aliases.
 */

import {
  Length,
  PercentLength,
  type LengthType,
  type PercentLengthType,
} from '../../core-types.js';
import { Observable, type PropertyChangeData } from '../../observable.js';
import {
  CssProperty,
  InheritedCssProperty,
  ShorthandProperty,
  _syncOwnerSourceKeysToStyle,
  getRegisteredProperties,
  getRegisteredPropertyDescriptor,
  unsetValue,
  type PropertyDescriptorLike,
  type PropertyHost,
} from '../../properties.js';
import type { ViewBase } from '../../view.js';
import { registerViewStyleHooks } from '../../view/platform-registry.js';
import {
  CORE_STYLE_PROTOTYPE_MARKER,
  ValueSource,
  asCssViewHooks,
  dispatchApplyCssPropertyValue,
  dispatchApplyInlineStyle,
  readHostProperty,
  readInternalSymbolKey,
  writeHostProperty,
} from '../css-assignable.js';
import {
  _evaluateCssExpressions,
  getCssVariable,
  resetInlineCssVariables,
  resetScopedCssVariables,
  setCssVariable,
} from '../tree/variables.js';
import { CssAnimationProperty } from '../keyframe-animation.js';
import { parseCssColorValue, type CssColorLike } from './color.js';
import {
  camelToKebab,
  isCssWideKeyword,
  parseLengthOrDefault,
  parsePercentLengthOrDefault,
  toNumericDip,
  valuesEqual,
} from './converters.js';
import { installLayoutProperties, type StyleLayoutProperties } from './properties-layout.js';
import { installTextProperties, type StyleTextProperties } from './properties-text.js';
import { installVisualProperties, type StyleVisualProperties } from './properties-visual.js';
import { installStyleKebabAliases } from './kebab-aliases.js';
import type { StyleInternalHost } from './types.js';

const stylesWithVarExprs = new Set<WeakRef<Style>>();
const styleVarExprRefs = new WeakMap<Style, WeakRef<Style>>();
let cssVarMutationEpoch = 0;
let lastFlushedCssVarEpoch = 0;
let pendingCssVarRefresh = false;

function registerStyleWithVarExprs(style: Style): void {
  if (styleVarExprRefs.has(style)) {
    return;
  }
  const ref = new WeakRef(style);
  styleVarExprRefs.set(style, ref);
  stylesWithVarExprs.add(ref);
}

function unregisterStyleWithVarExprs(style: Style): void {
  const ref = styleVarExprRefs.get(style);
  if (ref) {
    stylesWithVarExprs.delete(ref);
    styleVarExprRefs.delete(style);
  }
}

/** Flush any coalesced CSS custom property refreshes onto styles that hold `var(...)` expressions. */
export function flushPendingCssVarRefreshes(): void {
  if (lastFlushedCssVarEpoch === cssVarMutationEpoch) {
    pendingCssVarRefresh = false;
    return;
  }
  pendingCssVarRefresh = false;
  lastFlushedCssVarEpoch = cssVarMutationEpoch;
  if (stylesWithVarExprs.size === 0) {
    return;
  }
  for (const ref of Array.from(stylesWithVarExprs)) {
    const s = ref.deref();
    if (!s) {
      stylesWithVarExprs.delete(ref);
      continue;
    }
    s._reapplyCssVarProps();
  }
}

function scheduleCssVarRefresh(): void {
  cssVarMutationEpoch++;
  if (stylesWithVarExprs.size === 0) {
    lastFlushedCssVarEpoch = cssVarMutationEpoch;
    return;
  }
  if (!pendingCssVarRefresh) {
    pendingCssVarRefresh = true;
    queueMicrotask(flushPendingCssVarRefreshes);
  }
}

export interface Style extends StyleLayoutProperties, StyleVisualProperties, StyleTextProperties {}

export class Style extends Observable implements PropertyHost, StyleInternalHost {
  public readonly viewRef: WeakRef<ViewBase>;
  public _localValueVersion = 0;
  public _isForwardingFromStyle = false;
  public PropertyBag: new () => Record<string, unknown>;

  private readonly _owner: ViewBase;
  private _inlineCssText = '';
  private _extraProps: Map<string, unknown> | null = null;
  private _percentEdges: Map<string, PercentLengthType> | null = null;
  private _varExprs: Map<string, { cssName: string; expr: string }> | null = null;
  private _externalVarProps: Set<string> | null = null;
  /** @internal */ _isReapplyingCssVars = false;

  [key: symbol]: unknown;

  constructor(ownerView: ViewBase | WeakRef<ViewBase>) {
    super();
    const isWeak = typeof WeakRef !== 'undefined' && ownerView instanceof WeakRef;
    if (isWeak) {
      this.viewRef = ownerView;
      this._owner = ownerView.deref() as ViewBase;
    } else {
      this._owner = ownerView as ViewBase;
      this.viewRef = new WeakRef(ownerView as ViewBase);
    }
    const refObj = this.viewRef as WeakRef<ViewBase> & {
      get?: () => ViewBase | undefined;
      deref?: () => ViewBase | undefined;
    };
    if (typeof refObj.get !== 'function') {
      Object.defineProperty(refObj, 'get', {
        configurable: true,
        writable: true,
        value: () => this.viewRef.deref(),
      });
    } else if (typeof refObj.deref !== 'function') {
      Object.defineProperty(refObj, 'deref', {
        configurable: true,
        writable: true,
        value: () => refObj.get?.(),
      });
    }
    this.PropertyBag = Style.prototype.PropertyBag;
    _syncOwnerSourceKeysToStyle(this._owner, this);
  }

  get view(): ViewBase | undefined {
    return this.viewRef.deref() ?? this._owner;
  }

  get nativeViewProtected(): unknown {
    return this.view?.nativeViewProtected;
  }

  get _hasNativeView(): boolean {
    return this.view?._hasNativeView === true;
  }

  get parent(): PropertyHost | null {
    const parentView = this.view?.parent;
    return parentView ? parentView.style : null;
  }

  get _suspendNativeUpdatesCount(): number {
    return this.view?._suspendNativeUpdatesCount ?? 0;
  }

  get _suspendedUpdates(): Record<string, PropertyDescriptorLike> | null {
    return this.view?._suspendedUpdates ?? null;
  }

  _recordSuspendedUpdate(prop: PropertyDescriptorLike): void {
    this.view?._recordSuspendedUpdate(prop);
  }

  requestLayout(): void {
    this.view?.requestLayout();
  }

  eachChild(callback: (child: PropertyHost) => boolean): void {
    this.view?.eachChild((child) => {
      if (!child || !child.style) return true;
      return callback(child.style);
    });
  }

  override toString(): string {
    const v = this.view;
    return v ? `${v}.style` : '';
  }

  /* ---- CSS Variables ---- */

  /** @internal */
  _clearVarExpr(propName: string): void {
    this._varExprs?.delete(propName);
  }

  /** @internal */
  _clearPercentEdge(propName: string): void {
    this._percentEdges?.delete(propName);
  }

  /** @internal */
  _resolveCssVarInput(
    propName: string,
    cssName: string,
    value: unknown,
  ): { resolved: unknown; unresolved: boolean } {
    if (typeof value === 'string' && (value.includes('var(') || value.includes('calc('))) {
      if (!this._isReapplyingCssVars) {
        if (!this._varExprs) this._varExprs = new Map();
        this._varExprs.set(propName, { cssName, expr: value });
        registerStyleWithVarExprs(this);
      }
      const v = this.view;
      if (!v) {
        return { resolved: undefined, unresolved: true };
      }
      const evaluated = _evaluateCssExpressions(v, cssName, value);
      if (
        evaluated === unsetValue ||
        typeof evaluated !== 'string' ||
        evaluated.trim() === '' ||
        evaluated.includes('var(')
      ) {
        return { resolved: undefined, unresolved: true };
      }
      return { resolved: evaluated, unresolved: false };
    }
    if (!this._isReapplyingCssVars && this._varExprs?.has(propName)) {
      this._varExprs.delete(propName);
      if (this._varExprs.size === 0) {
        unregisterStyleWithVarExprs(this);
      }
    }
    return { resolved: value, unresolved: false };
  }

  /** @internal Track a `var(...)` stored directly on the owner View so CSS var mutations trigger external resync. */
  _trackExternalCssVar(propName: string): void {
    if (!this._externalVarProps) this._externalVarProps = new Set();
    this._externalVarProps.add(propName);
    registerStyleWithVarExprs(this);
  }

  /** @internal Re-evaluate direct `Style` properties that were bound to `var(--...)` / `calc(...)`. */
  _reapplyCssVarProps(): void {
    const hasStyleVars = this._varExprs !== null && this._varExprs.size > 0;
    const hasExtVars = this._externalVarProps !== null && this._externalVarProps.size > 0;
    if ((!hasStyleVars && !hasExtVars) || this._isReapplyingCssVars) {
      return;
    }
    this._isReapplyingCssVars = true;
    try {
      if (hasStyleVars) {
        for (const [propName, { expr }] of this._varExprs!) {
          try {
            writeHostProperty(this, propName, expr);
          } catch {
            // Ignore while referenced custom property is not yet defined
          }
        }
      }
      if (hasExtVars && this.view) {
        const notify = asCssViewHooks(this.view)._onMasonStylePropChanged;
        if (typeof notify === 'function') {
          for (const propName of this._externalVarProps!) {
            notify(propName);
          }
        }
      }
    } finally {
      this._isReapplyingCssVars = false;
    }
  }

  private _refreshSubtreeCssVarProps(): void {
    // Coalesce per microtask across all styles that actually hold `var(...)` expressions
    // instead of synchronously walking the entire view tree on every CSS variable write.
    scheduleCssVarRefresh();
  }

  setScopedCssVariable(varName: string, value: string): void {
    const v = this.view;
    if (v) {
      setCssVariable(v, varName, value, false);
      this._refreshSubtreeCssVarProps();
    }
  }

  setUnscopedCssVariable(varName: string, value: string): void {
    const v = this.view;
    if (v) {
      setCssVariable(v, varName, value, true);
      this._refreshSubtreeCssVarProps();
    }
  }

  removeScopedCssVariable(varName: string): void {
    const v = this.view;
    if (v) {
      setCssVariable(v, varName, null, false);
      this._refreshSubtreeCssVarProps();
    }
  }

  removeUnscopedCssVariable(varName: string): void {
    const v = this.view;
    if (v) {
      setCssVariable(v, varName, null, true);
      this._refreshSubtreeCssVarProps();
    }
  }

  getCssVariable(varName: string): string | null {
    const v = this.view;
    return v ? getCssVariable(v, varName) : null;
  }

  resetScopedCssVariables(): void {
    const v = this.view;
    if (v) {
      resetScopedCssVariables(v);
      this._refreshSubtreeCssVarProps();
    }
  }

  resetUnscopedCssVariables(): void {
    const v = this.view;
    if (v) {
      resetInlineCssVariables(v);
      this._refreshSubtreeCssVarProps();
    }
  }

  /* ---- cssText ---- */

  get cssText(): string {
    return this._inlineCssText;
  }

  set cssText(value: string) {
    this._inlineCssText = value ?? '';
    const v = this.view;
    if (v) {
      dispatchApplyInlineStyle(v, this._inlineCssText);
    }
  }

  /* ---- ValueSource introspection ---- */

  getValueSource(propertyName: string): ValueSource {
    const v = this.view;
    if (!v) {
      return ValueSource.Default;
    }

    const animProp = CssAnimationProperty._getByCssName(propertyName);
    if (animProp) {
      if (animProp.isSet(v)) {
        const kfKey = readInternalSymbolKey(animProp, '_keyframeKey');
        const localKey = readInternalSymbolKey(animProp, '_localKey');
        const cssKey = readInternalSymbolKey(animProp, '_cssKey');
        if (kfKey && kfKey in v) return ValueSource.Keyframe;
        if (localKey && localKey in v) return ValueSource.Local;
        if (cssKey && cssKey in v) return ValueSource.Css;
      }
      return ValueSource.Default;
    }

    const kebab = camelToKebab(propertyName);
    const props = getRegisteredProperties(v);
    for (const prop of props) {
      if (
        prop.name === propertyName ||
        (prop instanceof CssProperty && prop.cssName === kebab) ||
        (prop instanceof ShorthandProperty && prop.cssName === kebab)
      ) {
        if (prop instanceof InheritedCssProperty) {
          if (prop.isLocalValueSet(v)) return ValueSource.Local;
          if (prop.isCssValueSet(v)) return ValueSource.Css;
          const inhKey = readInternalSymbolKey(prop, '_inheritedKey');
          if (inhKey && inhKey in v) return ValueSource.Inherited;
          return ValueSource.Default;
        }
        if (prop instanceof CssProperty) {
          if (prop.isLocalValueSet(v)) return ValueSource.Local;
          if (prop.isCssValueSet(v)) return ValueSource.Css;
          return ValueSource.Default;
        }
        if (prop.isSet(v)) {
          return ValueSource.Local;
        }
        return ValueSource.Default;
      }
    }

    if (this._extraProps?.has(propertyName)) {
      return ValueSource.Local;
    }
    return ValueSource.Default;
  }

  /* ---- Internal helpers for property forwarding & notifications ---- */

  /** @internal */
  _notifyChange(propName: string, newValue: unknown, oldValue: unknown): void {
    if (valuesEqual(oldValue, newValue)) {
      return;
    }
    const eventName = `${propName}Change`;
    if (this.hasListeners(eventName)) {
      this.notify<PropertyChangeData>({
        object: this,
        eventName,
        propertyName: propName,
        value: newValue,
        oldValue,
        origin: 'script',
      });
    }
    if (this.hasListeners(Observable.propertyChangeEvent)) {
      this.notifyPropertyChange(propName, newValue, oldValue);
    }
  }

  /** @internal */
  _getViewProp(propName: string): unknown {
    if (
      this._varExprs !== null &&
      this._varExprs.size > 0 &&
      lastFlushedCssVarEpoch !== cssVarMutationEpoch
    ) {
      flushPendingCssVarRefreshes();
    }
    const v = this.view;
    if (!v) return undefined;
    const regDesc = getRegisteredPropertyDescriptor(v, propName);
    if (regDesc && typeof regDesc.get === 'function') {
      return regDesc.get.call(v);
    }
    if (propName in v) {
      return readHostProperty(v, propName);
    }
    return this._extraProps?.get(propName);
  }

  /** @internal */
  _batchViewUpdate<T>(fn: () => T): T {
    const v = this.view;
    const hooks = v ? asCssViewHooks(v) : undefined;
    if (hooks && typeof hooks._batchUpdate === 'function') {
      return hooks._batchUpdate(fn);
    }
    return fn();
  }

  /** @internal */
  _setViewProp(propName: string, cssName: string, value: unknown): void {
    const v = this.view;
    if (!v) return;
    this._localValueVersion++;
    const prevForwarding = this._isForwardingFromStyle;
    this._isForwardingFromStyle = true;
    try {
      const regDesc = getRegisteredPropertyDescriptor(v, propName);
      if (value === unsetValue || value === undefined) {
        if (regDesc && typeof regDesc.set === 'function') {
          regDesc.set.call(v, unsetValue);
        } else if (propName in v) {
          writeHostProperty(v, propName, unsetValue);
        } else {
          this._extraProps?.delete(propName);
        }
        return;
      }
      if (isCssWideKeyword(value)) {
        dispatchApplyCssPropertyValue(v, cssName, value, 'local');
        return;
      }
      if (regDesc && typeof regDesc.set === 'function') {
        regDesc.set.call(v, value);
      } else if (propName in v) {
        writeHostProperty(v, propName, value);
      } else {
        if (!this._extraProps) this._extraProps = new Map();
        this._extraProps.set(propName, value);
      }
    } finally {
      this._isForwardingFromStyle = prevForwarding;
    }
  }

  /** @internal Record an exact PercentLength value (e.g. `{ unit: '%', value: 0.05 }`) for edge properties whose View field stays numeric for layout safety. */
  _setPercentEdge(propName: string, value: PercentLengthType | undefined): void {
    if (value === undefined) {
      this._percentEdges?.delete(propName);
      return;
    }
    if (!this._percentEdges) {
      this._percentEdges = new Map();
    }
    this._percentEdges.set(propName, value);
  }

  /** @internal Read an exact PercentLength edge override if set. */
  _getPercentEdge(propName: string): PercentLengthType | undefined {
    return this._percentEdges?.get(propName);
  }

  /** @internal */
  _readColor(propName: string, cssName?: string): CssColorLike | undefined {
    const raw = this._getViewProp(propName);
    if (raw === undefined || raw === null || raw === '') {
      return undefined;
    }
    if (typeof raw === 'string' && raw.includes('var(')) {
      const v = this.view;
      if (!v) return undefined;
      const evaluated = _evaluateCssExpressions(v, cssName ?? camelToKebab(propName), raw);
      if (
        evaluated === unsetValue ||
        typeof evaluated !== 'string' ||
        evaluated.trim() === '' ||
        evaluated.includes('var(')
      ) {
        return undefined;
      }
      try {
        return parseCssColorValue(evaluated);
      } catch {
        return undefined;
      }
    }
    try {
      return parseCssColorValue(raw);
    } catch {
      return undefined;
    }
  }

  /** @internal */
  _writeColor(propName: string, cssName: string, value: unknown): void {
    const rawBefore = this._getViewProp(propName);
    const wasRawVar = typeof rawBefore === 'string' && rawBefore.includes('var(');
    const oldVal = this._readColor(propName, cssName);
    if (value === unsetValue || value === undefined) {
      if (!this._isReapplyingCssVars) this._varExprs?.delete(propName);
      this._setViewProp(propName, cssName, unsetValue);
      this._notifyChange(propName, this._readColor(propName, cssName), oldVal);
      return;
    }
    if (isCssWideKeyword(value)) {
      if (!this._isReapplyingCssVars) this._varExprs?.delete(propName);
      this._setViewProp(propName, cssName, value);
      this._notifyChange(propName, this._readColor(propName, cssName), oldVal);
      return;
    }
    const { resolved, unresolved } = this._resolveCssVarInput(propName, cssName, value);
    if (unresolved) {
      if (typeof value === 'string' && value.includes('var(')) {
        this._setViewProp(propName, cssName, value.trim());
      }
      return;
    }
    const parsed = parseCssColorValue(resolved);
    if (!wasRawVar && !this._isReapplyingCssVars && valuesEqual(oldVal, parsed)) {
      // Ensure local override is still recorded even if equal to inherited/CSS
      const src = this.getValueSource(propName);
      if (src !== ValueSource.Local) {
        this._setViewProp(propName, cssName, parsed);
      }
      return;
    }
    this._setViewProp(propName, cssName, parsed);
    if (this._isReapplyingCssVars && this.view) {
      asCssViewHooks(this.view)._onMasonStylePropChanged?.(propName);
    }
    this._notifyChange(propName, this._readColor(propName, cssName), oldVal);
  }

  /** @internal */
  _readMarginEdge(propName: string): PercentLengthType {
    const override = this._percentEdges?.get(propName);
    if (override !== undefined) {
      return override;
    }
    return parsePercentLengthOrDefault(this._getViewProp(propName), 0);
  }

  /** @internal */
  _writeMarginEdge(propName: string, cssName: string, value: unknown): void {
    const oldVal = this._readMarginEdge(propName);
    if (value === unsetValue || value === undefined || isCssWideKeyword(value)) {
      if (!this._isReapplyingCssVars) this._varExprs?.delete(propName);
      this._percentEdges?.delete(propName);
      this._setViewProp(propName, cssName, value);
    } else {
      const { resolved, unresolved } = this._resolveCssVarInput(propName, cssName, value);
      if (unresolved) return;
      const parsed =
        typeof resolved === 'string'
          ? PercentLength.parse(resolved)
          : (resolved as PercentLengthType);
      if (parsed && typeof parsed === 'object' && 'unit' in parsed) {
        this._setPercentEdge(propName, parsed);
        this._setViewProp(propName, cssName, toNumericDip(parsed));
      } else {
        this._percentEdges?.delete(propName);
        this._setViewProp(propName, cssName, parsed);
      }
    }
    this._notifyChange(propName, this._readMarginEdge(propName), oldVal);
  }

  /** @internal */
  _readLengthEdge(propName: string): LengthType {
    const override = this._percentEdges?.get(propName);
    if (override !== undefined) {
      return override as LengthType;
    }
    return parseLengthOrDefault(this._getViewProp(propName), 0);
  }

  /** @internal */
  _writeLengthEdge(propName: string, cssName: string, value: unknown): void {
    const oldVal = this._readLengthEdge(propName);
    if (value === unsetValue || value === undefined || isCssWideKeyword(value)) {
      if (!this._isReapplyingCssVars) this._varExprs?.delete(propName);
      this._percentEdges?.delete(propName);
      this._setViewProp(propName, cssName, value);
    } else {
      const { resolved, unresolved } = this._resolveCssVarInput(propName, cssName, value);
      if (unresolved) return;
      const parsed =
        typeof resolved === 'string' ? Length.parse(resolved) : (resolved as LengthType);
      if (parsed && typeof parsed === 'object' && 'unit' in parsed) {
        this._setPercentEdge(propName, parsed);
        this._setViewProp(propName, cssName, toNumericDip(parsed));
      } else {
        this._percentEdges?.delete(propName);
        this._setViewProp(propName, cssName, parsed);
      }
    }
    this._notifyChange(propName, this._readLengthEdge(propName), oldVal);
  }

  /** @internal */
  _applyShorthandLocal(cssName: string, value: unknown): void {
    const v = this.view;
    if (!v) return;
    this._batchViewUpdate(() => {
      dispatchApplyCssPropertyValue(v, cssName, value, 'local');
    });
  }
}

Style.prototype.PropertyBag = class {
  [property: string]: unknown;
};

Object.defineProperty(Style.prototype, CORE_STYLE_PROTOTYPE_MARKER, {
  value: true,
  configurable: false,
  enumerable: false,
  writable: false,
});

installVisualProperties(Style.prototype);
installLayoutProperties(Style.prototype);
installTextProperties(Style.prototype);
installStyleKebabAliases(Style.prototype);

registerViewStyleHooks({
  createStyle: (view) => new Style(view),
  flushPendingCssVarRefreshes,
  parseCssColorValue,
});
