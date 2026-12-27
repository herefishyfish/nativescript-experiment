/**
 * Kernel-backed `ViewBase` and `View` backward-compatibility OOP facade.
 *
 * Bridges legacy `@nativescript/core` view lifecycle (`createNativeView`,
 * `initNativeView`, `disposeNativeView`, `onLoaded`, `onUnloaded`, `_setupUI`,
 * `_tearDownUI`) and `[prop.setNative]` hooks directly onto a flat `NodeId`
 * inside `@ns-experiment/kernel` + `@ns-experiment/layout-mason`.
 */

import {
  Animation,
  TransformProp,
  registerViewAnimation,
  stopViewAnimations,
  unregisterViewAnimation,
  type AnimationDefinition,
  type AnimationPromise,
} from './animation.js';
import { CoreTypes, Length, PercentLength } from './core-types.js';
import {
  CssScope,
  addPseudoClass as cssAddPseudoClass,
  addVisualState as cssAddVisualState,
  applyCssPropertyValue,
  applyInlineStyle,
  clearViewActiveCssScopeEntry,
  deletePseudoClass as cssDeletePseudoClass,
  getActiveCssScope,
  getApplicationCssVersion,
  getPseudoClasses,
  goToVisualState as cssGoToVisualState,
  hasAnyCssScopesOrAppCss,
  removeVisualState as cssRemoveVisualState,
} from './css/css-tree.js';
import { Font, FontStyle, FontWeight, parseFont } from './css/font.js';
import { CssAnimationProperty, type KeyframeAnimationInfo } from './css/keyframe-animation.js';
import {
  Style,
  hasExternalColorConstructor,
  isCssColorValid,
  parseCssColorValue,
  splitColorShorthand,
  splitCssTokens,
  tryParseCssColorArgb,
  type CssColorLike,
} from './css/style.js';
import {
  CompatAlignItems,
  CompatAlignSelf,
  CompatDisplayMode,
  CompatEdgeMask,
  CompatFlexDirection,
  CompatFlexWrap,
  CompatHostVisibility,
  CompatJustifyContent,
  CompatStyleProp,
  CompatStyleUnit,
  CompatWidgetOpcode,
  parseColorToRgba,
  type CompatKernelHost,
  type CompatNativeViewBridge,
  type CompatRect,
} from './kernel-host.js';
import {
  applyAndroidBackgroundAndBorder,
  applyAndroidFontWeight,
  colorToAndroidArgb,
  getAndroidCompatHelpers,
  getAndroidExperimentNamespace,
} from './layouts/android-legacy.js';
import {
  StandardA11yProp,
  StandardLayoutF32Prop,
  StandardLayoutI32Prop,
  StandardSabOpcode,
  getActiveStandardSabSession,
  isSabBuiltin,
  mapStandardSabA11yRole,
  mapStandardSabAlignSelf,
  markSabBuiltin,
  type StandardSabSession,
} from './sab-android.js';
import { Observable, WrappedValue, type EventData, type PropertyChangeData } from './observable.js';
import {
  CoercibleProperty,
  CssProperty,
  InheritedCssProperty,
  Property,
  ShorthandProperty,
  booleanConverter,
  getInheritedProperties,
  getRegisteredProperties,
  isInsidePropertyLayoutWrite,
  unsetValue,
  type PropertyDescriptorLike,
  type PropertyHost,
  type UnsetValue,
} from './properties.js';

export type LengthValue = number | 'auto' | `${number}%` | string;
export type VisibilityValue = 'visible' | 'hidden' | 'collapse' | 'collapsed';
export type FlexDirectionValue = 'row' | 'column' | 'row-reverse' | 'column-reverse';
export type FlexWrapValue = 'nowrap' | 'wrap' | 'wrap-reverse';
export type JustifyContentValue =
  | 'flex-start'
  | 'flex-end'
  | 'center'
  | 'space-between'
  | 'space-around'
  | 'space-evenly';
export type AlignItemsValue = 'flex-start' | 'flex-end' | 'center' | 'stretch' | 'baseline';
export type AlignSelfValue = 'auto' | 'flex-start' | 'flex-end' | 'center' | 'stretch' | 'baseline';
export type AlignContentValue =
  | 'stretch'
  | 'flex-start'
  | 'flex-end'
  | 'center'
  | 'space-between'
  | 'space-around';
export type HorizontalAlignmentValue = 'left' | 'center' | 'right' | 'stretch';
export type VerticalAlignmentValue = 'top' | 'middle' | 'center' | 'bottom' | 'stretch';
export type TextAlignmentValue = 'initial' | 'left' | 'center' | 'right' | 'justify' | 'start' | 'end';
export type DockValue = 'left' | 'top' | 'right' | 'bottom';

export interface NativeViewPlaceholder {
  readonly nodeId: number;
  readonly widgetOpcode: number;
  readonly view: ViewBase;
}

export interface MountOptions {
  /** Whether to call `host.setRoot(this.nodeId)` during `mount()`. Default: `true`. */
  setAsRoot?: boolean | undefined;
}

export interface ShowModalOptions {
  context?: any;
  closeCallback?: (...args: any[]) => void;
  fullscreen?: boolean | undefined;
  animated?: boolean | undefined;
  stretched?: boolean | undefined;
  cancelable?: boolean | undefined;
  ios?: any;
  android?: any;
}

export interface ShownModallyData extends EventData {
  context?: any;
  closeCallback?: (...args: any[]) => void;
}

export interface LayoutBounds {
  left: number;
  top: number;
  right: number;
  bottom: number;
}

/** MeasureSpec bit-packing constants matching `@nativescript/core` `Utils.layout`. */
export const MEASURE_MODE_SHIFT = 30;
export const MEASURE_MODE_MASK = 0x3 << MEASURE_MODE_SHIFT;
export const MEASURE_UNSPECIFIED = 0 << MEASURE_MODE_SHIFT;
export const MEASURE_EXACTLY = 1 << MEASURE_MODE_SHIFT;
export const MEASURE_AT_MOST = 2 << MEASURE_MODE_SHIFT;
export const MEASURED_SIZE_MASK = 0x00ffffff;
export const MEASURED_STATE_MASK = 0xff000000;
export const MEASURED_STATE_TOO_SMALL = 0x01000000;
export const MEASURED_HEIGHT_STATE_SHIFT = 16;

export function makeMeasureSpec(size: number, mode: number): number {
  return (Math.round(Math.max(0, size)) & ~MEASURE_MODE_MASK) | (mode & MEASURE_MODE_MASK);
}

export function getMeasureSpecMode(spec: number): number {
  return spec & MEASURE_MODE_MASK;
}

export function getMeasureSpecSize(spec: number): number {
  return spec & ~MEASURE_MODE_MASK;
}

const DEFAULT_HEADLESS_VIEWPORT_WIDTH = 400;
const DEFAULT_HEADLESS_VIEWPORT_HEIGHT = 800;

const EMPTY_INHERIT_SOURCE: PropertyHost = Object.create(null) as PropertyHost;

function detectCompatPlatformCssInfo(): {
  platformClass: string;
  sdkClass: string;
  deviceTypeClass: string;
  orientationClass: string;
  appearanceClass: string;
  directionClass: string;
} {
  const g = globalThis as Record<string, unknown>;
  const isAndroidFlag = g['__ANDROID__'] === true;
  const isVisionOsFlag = g['__VISIONOS__'] === true;

  const platformClass = isAndroidFlag
    ? 'ns-android'
    : isVisionOsFlag
      ? 'ns-visionos'
      : 'ns-ios';

  let osName = 'linux';
  if (isAndroidFlag) {
    osName = 'android';
  } else if (g['__IOS__'] === true) {
    osName = 'ios';
  } else if (g['__MACOS__'] === true) {
    osName = 'macos';
  } else if (g['__WINDOWS__'] === true) {
    osName = 'windows';
  } else if (g['__LINUX__'] === true) {
    osName = 'linux';
  } else {
    const proc = (globalThis as { process?: { platform?: string } }).process;
    if (proc?.platform === 'win32') osName = 'windows';
    else if (proc?.platform === 'darwin') osName = 'macos';
    else if (proc?.platform === 'android') osName = 'android';
  }

  const rawSdk =
    g['__nsSdkVersion'] ??
    (g['android'] as { os?: { Build?: { VERSION?: { SDK_INT?: number } } } } | undefined)?.os?.Build
      ?.VERSION?.SDK_INT;
  const sdkNum =
    typeof rawSdk === 'number'
      ? Math.floor(rawSdk)
      : typeof rawSdk === 'string'
        ? Math.floor(Number.parseFloat(rawSdk))
        : 1;
  const sdkClass = `ns-${osName}-${Number.isFinite(sdkNum) ? sdkNum : 1}`;

  const isMobile = isAndroidFlag || g['__IOS__'] === true;
  const deviceTypeClass = isMobile ? 'ns-phone' : 'ns-tablet';

  const appObj = g['__nsApplication'] as
    | {
        orientation?: () => string;
        systemAppearance?: () => string;
        layoutDirection?: () => string;
      }
    | undefined;
  const orientation = appObj?.orientation?.() ?? 'portrait';
  const orientationClass =
    orientation === 'landscape'
      ? 'ns-landscape'
      : orientation === 'unknown'
        ? 'ns-unknown'
        : 'ns-portrait';

  const appearance = appObj?.systemAppearance?.() ?? 'light';
  const appearanceClass = appearance === 'dark' ? 'ns-dark' : 'ns-light';

  const dir = appObj?.layoutDirection?.() ?? 'ltr';
  const directionClass = dir === 'rtl' ? 'ns-rtl' : 'ns-ltr';

  return {
    platformClass,
    sdkClass,
    deviceTypeClass,
    orientationClass,
    appearanceClass,
    directionClass,
  };
}

function mirrorCustomStyleNativeHooks(view: ViewBase, style: Style): void {
  // Forward `[prop.setNative]` / `[prop.getDefault]` symbols for custom properties registered on
  // `Style` (e.g. `customCssProperty.register(Style)` / `CssAnimationProperty.register(Style)`)
  // onto `style` so `Property._applyToNative(style, ...)` invokes the owner view's handlers.
  const styleProps = getRegisteredProperties(style);
  for (let i = 0; i < styleProps.length; i++) {
    const prop = styleProps[i] as PropertyDescriptorLike & {
      setNative?: symbol;
      getDefault?: symbol;
    };
    if (prop.setNative && typeof view[prop.setNative] === 'function' && !(prop.setNative in style)) {
      const sym = prop.setNative;
      style[sym] = function (val: unknown) {
        return view[sym](val);
      };
    }
    if (prop.getDefault && typeof view[prop.getDefault] === 'function' && !(prop.getDefault in style)) {
      const sym = prop.getDefault;
      style[sym] = function () {
        return view[sym]();
      };
    }
  }

  if (CssAnimationProperty._hasAnyPropertySet()) {
    const animNames = CssAnimationProperty._getPropertyNames();
    if (animNames.length > 0) {
      const seenAnim = new Set<CssAnimationProperty<any, any>>();
      for (let i = 0; i < animNames.length; i++) {
        const animProp = CssAnimationProperty._getByCssName(animNames[i]!);
        if (!animProp || seenAnim.has(animProp)) continue;
        seenAnim.add(animProp);
        if (typeof view[animProp.setNative] === 'function' && !(animProp.setNative in style)) {
          const sym = animProp.setNative;
          style[sym] = function (val: unknown) {
            return view[sym](val);
          };
        }
        if (typeof view[animProp.getDefault] === 'function' && !(animProp.getDefault in style)) {
          const sym = animProp.getDefault;
          style[sym] = function () {
            return view[sym]();
          };
        }
      }
    }
  }
}

let nativeViewBridge: CompatNativeViewBridge | null = null;
let cachedAndroidDensity: number | null = null;
let activeSetupDepth = 0;
let activeStructuralMutationDepth = 0;
let activeSetupContext: unknown = undefined;
let everAddedLayoutChangedListener = false;

const INTERNAL_BG_SET = 1 << 0;
const INTERNAL_BG_DIRTY = 1 << 1;
const INTERNAL_FONT_SET = 1 << 2;
const INTERNAL_FONT_DIRTY = 1 << 3;

const ANDROID_BATCH_PADDING_DIRTY = 1 << 0;
const ANDROID_BATCH_BG_DIRTY = 1 << 1;
const ANDROID_BATCH_LP_DIRTY = 1 << 2;
const ANDROID_BATCH_DEFER_LP = 1 << 3;
const ANDROID_SYNCED_NON_DEFAULT_LP = 1 << 4;
const ANDROID_BATCH_REQUEST_LAYOUT = 1 << 5;
const ANDROID_BATCH_MARGIN_DIRTY = 1 << 6;

const SAB_BG_PART_COLOR = 1 << 0;
const SAB_BG_PART_BORDER_WIDTH = 1 << 1;
const SAB_BG_PART_BORDER_COLOR = 1 << 2;
const SAB_BG_PART_BORDER_RADIUS = 1 << 3;
const SAB_BG_PART_ALL = 0x0f;

/**
 * Install the platform bridge that lets legacy `createNativeView()` results render inside the
 * kernel tree. Without a bridge (headless, tests, pure-kernel apps) views keep inert placeholders.
 */
export function installNativeViewBridge(bridge: CompatNativeViewBridge | null): void {
  nativeViewBridge = bridge;
  cachedAndroidDensity = null;
}

const placeholders = new WeakSet<object>();

function isHostableNativeView(value: unknown, parentNative?: unknown): boolean {
  if (value === null || value === undefined) {
    return false;
  }
  if (typeof value === 'object' && placeholders.has(value)) {
    return false;
  }
  const AndroidView = (globalThis as Record<string, any>).android?.view?.View;
  if (
    typeof AndroidView === 'function' &&
    (parentNative === undefined || parentNative instanceof AndroidView) &&
    !(value instanceof AndroidView)
  ) {
    return false;
  }
  return true;
}

function isAdapterContainerNativeView(value: unknown): boolean {
  if (value === null || value === undefined) {
    return false;
  }
  const g = globalThis as Record<string, any>;
  const RecyclerView = g.androidx?.recyclerview?.widget?.RecyclerView;
  if (typeof RecyclerView === 'function' && value instanceof RecyclerView) {
    return true;
  }
  const AdapterView = g.android?.widget?.AdapterView;
  if (typeof AdapterView === 'function' && value instanceof AdapterView) {
    return true;
  }
  return false;
}

/** Active root modal views stack (`@nativescript/core/ui/core/view/view-common` parity). */
export const _rootModalViews: ViewBase[] = [];

let nextDomId = 0;

export class ViewBase extends Observable implements PropertyHost {
  static readonly loadedEvent = 'loaded';
  static readonly unloadedEvent = 'unloaded';
  static readonly layoutChangedEvent = 'layoutChanged';
  static readonly showingModallyEvent = 'showingModally';
  static readonly shownModallyEvent = 'shownModally';

  override _isViewBase = true;
  readonly _domId: number = ++nextDomId;

  /** Flat kernel `NodeId` allocated during `_setupUI()`. `0` when unmounted. */
  nodeId = 0;

  /** Active `@ns-experiment/kernel` host (or structural mock) backing this view. */
  kernelHost: CompatKernelHost<any> | null = null;

  /** Partitioned widget opcode (`0xA0..0xFF`) emitted on `createNode`. */
  _widgetOpcode: number = CompatWidgetOpcode.VIEW;

  /** Raw cached native view handle (reading directly avoids triggering lazy SAB materialization). */
  _nativeView: unknown = undefined;
  /** Fast O(1) presence flag read by `Property._applyToNative` without triggering lazy getters. */
  _hasNativeView = false;
  /** Standard Android SAB node ID (`0` when not SAB-backed). */
  _sabNodeId = 0;
  /** Active `StandardSabSession` owning `_sabNodeId` (`null` when not SAB-backed). */
  _sabSession: StandardSabSession | null = null;
  /** True when this SAB node hosts a custom `createNativeView()` view via `0xBB` + `HOST_ADOPT_VIEW`. */
  _sabHosted = false;
  /** Standard SAB widget opcode (`0xB0..0xBB`) defaulted on each built-in class prototype. */
  declare _standardSabOpcode: number;

  private _parent: ViewBase | undefined = undefined;
  isLoaded = false;
  _isAddedToNativeVisualTree = false;
  _suspendNativeUpdatesCount = 0;
  _suspendedUpdates: Record<string, PropertyDescriptorLike> | null = null;
  _setNativeProps: PropertyDescriptorLike[] | undefined = undefined;

  readonly _children: ViewBase[] = [];
  [key: symbol]: any;

  // Rarely-written optional fields defaulted on `ViewBase.prototype` to keep every view instance lean.
  declare readonly defaultVisualState: string;
  declare private _id: string;
  declare private _className: string;
  declare private _cssClasses: Set<string> | undefined;
  declare private _systemCssClasses: Set<string> | undefined;
  declare protected _style: Style | undefined;
  declare protected _styleScope: CssScope | undefined;
  declare _activeCssScope: CssScope | undefined;
  declare _hasInheritedProps: boolean;
  declare _hasInheritedFromParent: boolean;
  declare recycleNativeView: 'always' | 'never' | 'auto';
  declare _modalParent: ViewBase | undefined;
  declare _modal: ViewBase | undefined;
  declare _isModalRootView: boolean;
  declare _closeModalCallback: ((...args: any[]) => void) | undefined;

  /** Native view currently hosted in this node by the platform runtime. */
  declare private _hostedNativeView: unknown;

  get parent(): ViewBase | null {
    return this._parent as unknown as ViewBase | null;
  }

  set parent(value: ViewBase | null | undefined) {
    this._parent = value ?? undefined;
  }

  get modal(): ViewBase | undefined {
    return this._modal;
  }

  _getRootModalViews(): ViewBase[] {
    return _rootModalViews;
  }

  override get(name: string): any {
    if (typeof name === 'string' && name.startsWith('style.')) {
      return this.style.get(name.slice(6));
    }
    return super.get(name);
  }

  override set(name: string, value: any): void {
    if (typeof name === 'string' && name.startsWith('style.')) {
      this.style.set(name.slice(6), value);
      return;
    }
    super.set(name, value);
  }

  get id(): string {
    return this._id;
  }

  set id(value: string | number | UnsetValue | undefined | null) {
    const next =
      value === undefined || value === null || value === unsetValue ? '' : String(value);
    if (this._id === next) {
      return;
    }
    const old = this._id;
    this._id = next;
    if (this.hasListeners('idChange')) {
      this.notify<PropertyChangeData>({
        eventName: 'idChange',
        object: this,
        propertyName: 'id',
        value: next,
        oldValue: old,
        origin: 'script',
      });
    }
    this._onCssStateChange();
  }

  get className(): string {
    return this._className;
  }

  set className(value: string | UnsetValue | undefined | null) {
    const next =
      value === undefined || value === null || value === unsetValue ? '' : String(value);
    if (this._className === next) {
      return;
    }
    const old = this._className;
    this._className = next;
    if (this._cssClasses !== undefined) {
      this._syncCssClassesSet();
    }
    if (this.hasListeners('classNameChange')) {
      this.notify<PropertyChangeData>({
        eventName: 'classNameChange',
        object: this,
        propertyName: 'className',
        value: next,
        oldValue: old,
        origin: 'script',
      });
    }
    if (this.hasListeners('cssClassChange')) {
      this.notify<PropertyChangeData>({
        eventName: 'cssClassChange',
        object: this,
        propertyName: 'cssClass',
        value: next,
        oldValue: old,
        origin: 'script',
      });
    }
    this._onCssStateChange();
  }

  get cssClass(): string {
    return this.className;
  }

  set cssClass(value: string | UnsetValue | undefined | null) {
    this.className = value;
  }

  get cssClasses(): Set<string> {
    if (this._cssClasses === undefined) {
      this._cssClasses = new Set<string>();
      this._syncCssClassesSet();
    }
    return this._cssClasses;
  }

  private _syncCssClassesSet(): void {
    const set = this._cssClasses;
    if (!set) {
      return;
    }
    set.clear();
    if (this._systemCssClasses) {
      for (const sysCls of this._systemCssClasses) {
        set.add(sysCls);
      }
    }
    if (this._className) {
      const tokens = this._className.trim().split(/\s+/);
      for (let i = 0; i < tokens.length; i++) {
        const tok = tokens[i];
        if (tok) {
          set.add(tok);
        }
      }
    }
  }

  /** @internal Add a system CSS class (e.g. `'ns-root'`, `'ns-modal'`, `'ns-android'`) preserved across `className` writes. */
  _addSystemCssClass(name: string): void {
    if (!name) return;
    if (!this._systemCssClasses) {
      this._systemCssClasses = new Set<string>();
    }
    this._systemCssClasses.add(name);
    if (this._cssClasses !== undefined) {
      this._cssClasses.add(name);
    }
  }

  /** @internal Remove a system CSS class. */
  _removeSystemCssClass(name: string): void {
    this._systemCssClasses?.delete(name);
    if (this._cssClasses !== undefined) {
      this._syncCssClassesSet();
    }
  }

  get cssType(): string {
    return this.typeName.toLowerCase();
  }

  get typeName(): string {
    const raw = this.constructor?.name || 'ViewBase';
    return raw.replace(/\$\d+$/, '');
  }

  /** @internal Apply standard `@nativescript/core` root/modal system CSS classes (preserved across `className` writes). */
  _applyRootOrModalSystemCssClasses(isModal: boolean): void {
    const info = detectCompatPlatformCssInfo();
    this._addSystemCssClass(isModal ? 'ns-modal' : 'ns-root');
    this._addSystemCssClass(info.platformClass);
    this._addSystemCssClass(info.sdkClass);
    this._addSystemCssClass(info.deviceTypeClass);
    this._addSystemCssClass(info.orientationClass);
    this._addSystemCssClass(info.appearanceClass);
    this._addSystemCssClass(info.directionClass);
  }

  get style(): Style {
    if (this._style === undefined) {
      this._style = new Style(this);
      mirrorCustomStyleNativeHooks(this, this._style);
    }
    return this._style;
  }

  set style(value: Style | string) {
    if (typeof value === 'string') {
      this.setInlineStyle(value);
      return;
    }
    throw new Error('View.style property is read-only.');
  }

  setInlineStyle(style: string): void {
    this.style.cssText = style;
    // Ensure color properties applied via inline style expose `Color` objects (with `.hex`) on the view,
    // matching `@nativescript/core`'s `lbl.color.hex` / `lbl.backgroundColor.hex` contract.
    const self = this as unknown as Record<string, unknown>;
    for (const colorProp of [
      'color',
      'backgroundColor',
      'borderTopColor',
      'borderRightColor',
      'borderBottomColor',
      'borderLeftColor',
    ] as const) {
      const raw = self[colorProp];
      if (typeof raw === 'string' && raw.length > 0) {
        try {
          self[colorProp] = WrappedValue.wrap(parseCssColorValue(raw));
        } catch {
          // Leave raw value untouched if not a parseable color
        }
      }
    }
  }

  get styleScope(): CssScope | undefined {
    return this._styleScope;
  }

  set styleScope(scope: CssScope | undefined) {
    this._styleScope = scope;
    const effective = scope ?? this._parent?._getActiveCssScope();
    this._activeCssScope = effective;
    clearViewActiveCssScopeEntry(this);
    this._propagateActiveCssScope(effective);
  }

  protected _ensureStyleScope(): CssScope {
    if (!this._styleScope) {
      this._styleScope = new CssScope();
      this._propagateActiveCssScope(this._styleScope);
    }
    return this._styleScope;
  }

  /** @internal Propagate cached ancestor `CssScope` down to children that do not own their own scope. */
  _propagateActiveCssScope(scope: CssScope | undefined): void {
    const visit = (child: ViewBase): boolean => {
      if (child._styleScope !== undefined) {
        return true;
      }
      if (scope !== undefined && child._activeCssScope === scope) {
        return true;
      }
      child._activeCssScope = scope;
      if (scope === undefined) {
        clearViewActiveCssScopeEntry(child);
      }
      child._propagateActiveCssScope(scope);
      return true;
    };
    if ((this.eachChild as { _usesChildrenArray?: boolean })._usesChildrenArray === true) {
      const children = this._children;
      for (let i = 0; i < children.length; i++) {
        visit(children[i]!);
      }
      return;
    }
    this.eachChild(visit);
  }

  /** @internal Called by `setActiveCssScope()` and detach paths to keep `_activeCssScope` cached in O(1). */
  _setPropagatedCssScope(scope: CssScope | undefined): void {
    this._activeCssScope = scope;
    if (scope === undefined) {
      clearViewActiveCssScopeEntry(this);
    }
    this._propagateActiveCssScope(scope);
  }

  protected _getActiveCssScope(): CssScope | undefined {
    if (!hasAnyCssScopesOrAppCss()) {
      return undefined;
    }
    if (this._styleScope !== undefined) {
      return this._styleScope;
    }
    if (this._activeCssScope !== undefined) {
      return this._activeCssScope;
    }
    const mapped = getActiveCssScope(this);
    if (mapped !== undefined) {
      this._activeCssScope = mapped;
      return mapped;
    }
    if (getApplicationCssVersion() > 0) {
      return this._ensureStyleScope();
    }
    return undefined;
  }

  get css(): string {
    return this._styleScope?.css ?? '';
  }

  set css(value: string | null | undefined) {
    const scope = this._ensureStyleScope();
    scope.css = value ?? '';
    this._onCssStateChange();
  }

  addCss(cssString: string, cssFileName?: string): void {
    if (!cssString) {
      return;
    }
    const scope = this._ensureStyleScope();
    scope.addCss(cssString, cssFileName);
    this._onCssStateChange();
  }

  getKeyframeAnimationWithName(animationName: string): KeyframeAnimationInfo | null {
    const scope = this._getActiveCssScope();
    return scope ? scope.getKeyframeAnimationWithName(animationName) : null;
  }

  _onCssStateChange(): void {
    const scope = this._getActiveCssScope();
    if (!scope) {
      return;
    }
    scope.apply(
      this,
      this.isLoaded ? { playAnimations: true, animationHooks: { immediate: true } } : undefined,
    );
  }

  get cssPseudoClasses(): Set<string> {
    return getPseudoClasses(this);
  }

  addPseudoClass(name: string): void {
    cssAddPseudoClass(this, name, this._getActiveCssScope());
  }

  deletePseudoClass(name: string): void {
    cssDeletePseudoClass(this, name, this._getActiveCssScope());
  }

  goToVisualState(state: string | null | undefined): void {
    cssGoToVisualState(this, state, this._getActiveCssScope());
  }

  _goToVisualState(state: string | null | undefined): void {
    this.goToVisualState(state);
  }

  _addVisualState(state: string): void {
    const scope = this._getActiveCssScope();
    cssAddVisualState(this, state, scope);
    if (state === 'highlighted') {
      cssAddVisualState(this, 'active', scope);
      cssAddVisualState(this, 'pressed', scope);
    }
  }

  _removeVisualState(state: string): void {
    const scope = this._getActiveCssScope();
    cssRemoveVisualState(this, state, scope);
    if (state === 'highlighted') {
      cssRemoveVisualState(this, 'active', scope);
      cssRemoveVisualState(this, 'pressed', scope);
    }
  }

  eachDescendant(callback: (child: ViewBase) => boolean): void {
    let stopped = false;
    const visit = (node: ViewBase): void => {
      node.eachChild((child) => {
        if (stopped) {
          return false;
        }
        if (callback(child) === false) {
          stopped = true;
          return false;
        }
        visit(child);
        return !stopped;
      });
    };
    visit(this);
  }

  getViewById<T extends ViewBase = ViewBase>(id: string): T | undefined {
    if (this.id === id) {
      return this as unknown as T;
    }
    let found: ViewBase | undefined;
    this.eachDescendant((child) => {
      if (child.id === id) {
        found = child;
        return false;
      }
      return true;
    });
    return found as T | undefined;
  }

  /**
   * Lazy native view handle: on Standard Android SAB nodes (`_sabNodeId !== 0`), reading
   * `nativeViewProtected` / `nativeView` / `android` automatically flushes any pending SAB
   * batch and materializes + caches the real Android `View` via `NsAndroidRuntime.getNativeView`.
   */
  get nativeViewProtected(): unknown {
    if (this._sabNodeId !== 0 && this._sabSession !== null) {
      if (this._nativeView === undefined) {
        this._nativeView = this._sabSession.materializeNativeView(this._sabNodeId);
      } else {
        this._sabSession.flushIfPending();
      }
    }
    return this._nativeView;
  }

  set nativeViewProtected(value: unknown) {
    this._nativeView = value;
    this._hasNativeView = value !== undefined || this._sabNodeId !== 0;
  }

  get nativeView(): unknown {
    return this.nativeViewProtected;
  }

  set nativeView(value: unknown) {
    this.setNativeView(value);
  }

  /** Android `Context` for plugins that build views in `createNativeView()`. */
  private _customContext?: any;

  get _context(): any {
    if (this._customContext !== undefined) {
      return this._customContext;
    }
    if (activeSetupContext !== undefined) {
      return activeSetupContext;
    }
    return this._isAddedToNativeVisualTree ? nativeViewBridge?.context : undefined;
  }

  get android(): any {
    return nativeViewBridge?.platform === 'android' || this._sabSession !== null
      ? this.nativeViewProtected
      : undefined;
  }

  get ios(): any {
    return nativeViewBridge?.platform === 'ios' ? this.nativeViewProtected : undefined;
  }

  /**
   * Legacy core entry point for swapping the native view. Plugins may store their view anywhere
   * (`#native`, `_android`, ...); only the value passed here or returned from
   * `createNativeView()` is hosted.
   */
  setNativeView(value: unknown): void {
    this.nativeViewProtected = value;
    this._syncHostedNativeView();
  }

  private _syncHostedNativeView(): void {
    const value = this._nativeView;
    if (value === this._hostedNativeView) {
      return;
    }
    if (this._sabSession !== null && this._sabNodeId !== 0 && this._sabHosted) {
      if (isHostableNativeView(value)) {
        this._sabSession.adoptNativeView(this._sabNodeId, value);
        this._hostedNativeView = value;
      } else if (this._hostedNativeView !== undefined) {
        this._sabSession.adoptNativeView(this._sabNodeId, null);
        this._hostedNativeView = undefined;
      }
      return;
    }
    const host = this.kernelHost;
    if (host === null || this.nodeId === 0 || host.setHostAdoptView === undefined) {
      return;
    }
    const bridge = nativeViewBridge;
    if (bridge !== null && isHostableNativeView(value)) {
      host.setHostAdoptView(this.nodeId, bridge.registerNativeView(value));
      this._hostedNativeView = value;
    } else if (this._hostedNativeView !== undefined) {
      host.setHostAdoptView(this.nodeId, 0);
      this._hostedNativeView = undefined;
    }
  }

  /** Subtype flags packed into `CREATE_NODE` `flags >>> 8` for Standard SAB nodes. */
  protected _getStandardSabSubtype(): number {
    return 0;
  }

  /** Optional post-mount SAB sync hook for containers/widgets with non-property state (e.g. `GridLayout.addRow()`). */
  protected _syncSabOwnProps(_session: StandardSabSession, _nodeId: number): void {
    // Overridden by subclasses as needed.
  }

  /** Hook overridden by SAB-enabled views to handle native UI events dispatched via `NsUiEventListener`. */
  _onSabUiEvent(_eventName: string, _value?: string): void {
    // Overridden by gestures.ts and SAB-backed widgets.
  }

  /** @internal Hook wired by `gestures.ts` to sync SAB tap/gesture listeners after mount. */
  _syncSabGestures(): void {
    // Wired by `ensureViewGestureSupport()`.
  }

  createNativeView(): unknown {
    const placeholder: NativeViewPlaceholder = {
      nodeId: this.nodeId,
      widgetOpcode: this._widgetOpcode,
      view: this,
    };
    placeholders.add(placeholder);
    return placeholder;
  }

  initNativeView(): void {
    // Subclasses override to configure native view handles.
  }

  disposeNativeView(): void {
    this.nativeViewProtected = undefined;
  }

  onLoaded(): void {
    if (this.isLoaded) {
      return;
    }
    this.isLoaded = true;
    this.notify({
      eventName: ViewBase.loadedEvent,
      object: this,
    });
    for (const child of this._children) {
      child.onLoaded();
    }
  }

  onUnloaded(): void {
    if (!this.isLoaded) {
      return;
    }
    for (const child of this._children) {
      child.onUnloaded();
    }
    this.isLoaded = false;
    this.notify({
      eventName: ViewBase.unloadedEvent,
      object: this,
    });
  }

  _suspendNativeUpdates(): void {
    this._suspendNativeUpdatesCount++;
  }

  _recordSuspendedUpdate(prop: PropertyDescriptorLike): void {
    let pending = this._suspendedUpdates;
    if (pending === null) {
      pending = Object.create(null) as Record<string, PropertyDescriptorLike>;
      this._suspendedUpdates = pending;
    }
    pending[prop.name] = prop;
  }

  _batchUpdate<T>(callback: () => T): T {
    this._suspendNativeUpdates();
    try {
      return callback();
    } finally {
      this._resumeNativeUpdates(false);
    }
  }

  /** Hook overridden by `View` to flush coalesced `backgroundInternal` / `fontInternal` updates. */
  protected _flushDeferredInternals(_syncAll: boolean): void {
    // Overridden by `View`.
  }

  /** Hook overridden by `View` to coalesce Android native syncs across a non-mount batch flush. */
  protected _beginAndroidResumeBatch(): boolean {
    return false;
  }

  /** Flush coalesced Android native updates after a non-mount batch flush. */
  protected _endAndroidResumeBatch(): void {
    // Overridden by `View`.
  }

  _resumeNativeUpdates(syncAllSetProperties = false): void {
    if (this._suspendNativeUpdatesCount > 0) {
      this._suspendNativeUpdatesCount--;
    }
    if (this._suspendNativeUpdatesCount !== 0) {
      return;
    }

    const pending = this._suspendedUpdates;
    this._suspendedUpdates = null;

    if (!syncAllSetProperties) {
      if (pending !== null) {
        const batched = this._beginAndroidResumeBatch();
        try {
          for (const propName in pending) {
            const prop = pending[propName]!;
            if (this._style !== undefined && prop.isSet(this._style)) {
              prop._syncToNative(this._style, true);
            } else {
              prop._syncToNative(this, true);
            }
          }
        } finally {
          if (batched) {
            this._endAndroidResumeBatch();
          }
        }
      }
      this._flushDeferredInternals(false);
      return;
    }

    const syncedKeys = pending !== null ? new Set<symbol>() : null;
    const setProps = this._setNativeProps;
    if (setProps !== undefined) {
      for (let i = 0; i < setProps.length; i++) {
        const prop = setProps[i]!;
        if (prop.isSet(this)) {
          prop._syncToNative(this);
          if (syncedKeys !== null) {
            syncedKeys.add(prop.key);
          }
        }
      }
    }

    let syncedStyleKeys: Set<symbol> | null = null;
    if (this._style !== undefined) {
      mirrorCustomStyleNativeHooks(this, this._style);
      const styleProps = getRegisteredProperties(this._style);
      for (let i = 0; i < styleProps.length; i++) {
        const prop = styleProps[i]!;
        if (prop.isSet(this._style)) {
          prop._syncToNative(this._style);
          if (syncedStyleKeys === null) {
            syncedStyleKeys = new Set<symbol>();
          }
          syncedStyleKeys.add(prop.key);
          if (syncedKeys !== null) {
            syncedKeys.add(prop.key);
          }
        }
      }
    }

    if (CssAnimationProperty._hasAnyPropertySet()) {
      const animNames = CssAnimationProperty._getPropertyNames();
      for (let i = 0; i < animNames.length; i++) {
        const animProp = CssAnimationProperty._getByCssName(animNames[i]!);
        if (!animProp || (syncedStyleKeys !== null && syncedStyleKeys.has(animProp.key))) continue;
        if (this._style !== undefined && animProp.isSet(this._style)) {
          animProp._syncToNative(this._style);
          if (syncedStyleKeys === null) {
            syncedStyleKeys = new Set<symbol>();
          }
          syncedStyleKeys.add(animProp.key);
          if (syncedKeys !== null) {
            syncedKeys.add(animProp.key);
          }
        } else if (animProp.isSet(this)) {
          animProp._syncToNative(this);
          if (syncedStyleKeys === null) {
            syncedStyleKeys = new Set<symbol>();
          }
          syncedStyleKeys.add(animProp.key);
          if (syncedKeys !== null) {
            syncedKeys.add(animProp.key);
          }
        }
      }
    }

    this._flushDeferredInternals(true);

    if (pending !== null) {
      for (const propName in pending) {
        const prop = pending[propName]!;
        if (syncedKeys === null || !syncedKeys.has(prop.key)) {
          if (this._style !== undefined && prop.isSet(this._style)) {
            prop._syncToNative(this._style, true);
          } else {
            prop._syncToNative(this, true);
          }
          syncedKeys?.add(prop.key);
        }
      }
    }
  }

  /** Hook overridden by `View` to coalesce Android native style/padding/layout syncs during `_setupUI`. */
  protected _beginAndroidMountBatch(): void {
    // Overridden by `View`.
  }

  /** Flush coalesced Android native padding/background updates once after `_resumeNativeUpdates(true)`. */
  protected _endAndroidMountBatch(): void {
    // Overridden by `View`.
  }

  callLoaded(): void {
    if (!this.isLoaded) {
      this.onLoaded();
    }
  }

  callUnloaded(): void {
    if (this.isLoaded) {
      this.onUnloaded();
    }
  }

  loadView(view: ViewBase | null | undefined): void {
    if (!view || view.isLoaded) {
      return;
    }
    if (!view._hasNativeView && view.nodeId === 0 && view._sabNodeId === 0) {
      view._setupUI(this.kernelHost);
    }
    view.callLoaded();
  }

  unloadView(view: ViewBase | null | undefined): void {
    if (!view || !view.isLoaded) {
      return;
    }
    view.callUnloaded();
  }

  _setupAsRootView(context?: unknown): void {
    const isKernelHost =
      context !== null &&
      context !== undefined &&
      typeof (context as CompatKernelHost<any>).createNode === 'function';
    if (!isKernelHost && context !== undefined && context !== null) {
      this._customContext = context;
    }
    this._setupUI(isKernelHost ? (context as CompatKernelHost<any>) : null);
    if (this._sabSession !== null) {
      this._sabSession.flushIfPending();
    }
  }

  _setupUI(context?: CompatKernelHost<any> | null, atIndex?: number): void {
    const host = context ?? this.parent?.kernelHost ?? this.kernelHost ?? null;
    const hasExistingBacking = this._nativeView !== undefined || this._sabNodeId !== 0;
    if (this._isAddedToNativeVisualTree && this.kernelHost === host && hasExistingBacking) {
      return;
    }

    const sabSession =
      host === null ? (this.parent?._sabSession ?? getActiveStandardSabSession()) : null;

    const isTopLevelSetup = activeSetupDepth === 0;
    activeSetupDepth++;
    if (isTopLevelSetup) {
      activeSetupContext = nativeViewBridge?.context ?? undefined;
      if (sabSession !== null) {
        sabSession.beginBatch();
      }
    }

    let pendingSabParentAttach = false;
    try {
      this.kernelHost = host;
      this._suspendNativeUpdates();

      try {
        if (sabSession !== null) {
          if (this._sabNodeId === 0) {
            const canUsePureSab =
              this._standardSabOpcode !== 0 && isSabBuiltin(this.createNativeView);
            if (canUsePureSab) {
              const nodeId = sabSession.allocateNodeId();
              this._sabSession = sabSession;
              this._sabNodeId = nodeId;
              this._sabHosted = false;
              this._hasNativeView = true;
              sabSession.createNode(nodeId, this._standardSabOpcode, this._getStandardSabSubtype());
              if (!isSabBuiltin(this.initNativeView)) {
                this.initNativeView();
              }
            } else if (this._nativeView === undefined) {
              const created = this.createNativeView();
              if (created !== undefined || this._nativeView === undefined) {
                this._nativeView = created;
              }
              if (isHostableNativeView(this._nativeView)) {
                const nodeId = sabSession.allocateNodeId();
                this._sabSession = sabSession;
                this._sabNodeId = nodeId;
                this._sabHosted = true;
                this._hasNativeView = true;
                sabSession.createNode(nodeId, StandardSabOpcode.VIEW_HOST, 0);
                sabSession.adoptNativeView(nodeId, this._nativeView);
                this._hostedNativeView = this._nativeView;
              } else {
                this._hasNativeView = this._nativeView !== undefined;
              }
              this.initNativeView();
            }
          }

          let deferSabParentAttach = false;
          if (this.parent != null) {
            if (
              this.parent._sabNodeId !== 0 &&
              !this.parent._sabHosted &&
              this._sabNodeId !== 0
            ) {
              deferSabParentAttach = true;
            } else {
              this.parent._attachChildNativeView(this, atIndex);
            }
          }
          // Record flag on local variable outside inner try via outer scope below
          if (deferSabParentAttach) {
            pendingSabParentAttach = true;
          }
        } else {
          if (host !== null && this.nodeId === 0) {
            this.nodeId = host.createNode(this._widgetOpcode);
          }

          if (this._nativeView === undefined) {
            const created = this.createNativeView();
            // A plugin may already have assigned `this.nativeView` inside `createNativeView()`.
            if (created !== undefined || this._nativeView === undefined) {
              this.nativeViewProtected = created;
            }
            this._syncHostedNativeView();
            this.initNativeView();
          } else {
            this._syncHostedNativeView();
          }

          if (host !== null && this.parent != null && this.parent.nodeId !== 0 && this.nodeId !== 0) {
            this._attachToParentInKernel(host, this.parent, atIndex);
          } else if (host === null && this.parent != null) {
            this.parent._attachChildNativeView(this, atIndex);
          }
        }

        if (this.parent == null && !this._isModalRootView) {
          this._applyRootOrModalSystemCssClasses(false);
        }

        this._isAddedToNativeVisualTree = true;
      } finally {
        if (host === null) {
          this._beginAndroidMountBatch();
          try {
            this._resumeNativeUpdates(true);
          } finally {
            this._endAndroidMountBatch();
          }
        } else {
          this._resumeNativeUpdates(true);
        }
      }

      if (this._sabSession !== null && this._sabNodeId !== 0) {
        this._syncSabOwnProps(this._sabSession, this._sabNodeId);
        this._syncSabGestures();
      }

      if (host === null && this.parent != null) {
        this.parent._syncChildNativeLayoutParams(this);
      }

      for (let i = 0; i < this._children.length; i++) {
        const child = this._children[i]!;
        child._setupUI(host, i);
      }

      if (pendingSabParentAttach && sabSession !== null && this.parent != null) {
        this._attachToParentInSab(sabSession, this.parent, atIndex);
      }
    } finally {
      activeSetupDepth--;
      if (activeSetupDepth === 0) {
        activeSetupContext = undefined;
        if (sabSession !== null) {
          sabSession.endBatch(false);
        }
      }
    }
  }

  private static _findFirstMountedSabAnchor(node: ViewBase, exclude: ViewBase): number {
    if (node === exclude) return 0;
    if (node._sabNodeId !== 0 && node._isAddedToNativeVisualTree) {
      return node._sabNodeId;
    }
    if (node._sabNodeId === 0 && node._children.length > 0) {
      for (let i = 0; i < node._children.length; i++) {
        const found = ViewBase._findFirstMountedSabAnchor(node._children[i]!, exclude);
        if (found !== 0) return found;
      }
    }
    return 0;
  }

  private _attachToParentInSab(
    session: StandardSabSession,
    parent: ViewBase,
    atIndex?: number,
  ): void {
    if (atIndex !== undefined && atIndex >= 0 && atIndex < parent._children.length) {
      for (let i = atIndex + 1; i < parent._children.length; i++) {
        const anchorId = ViewBase._findFirstMountedSabAnchor(parent._children[i]!, this);
        if (anchorId !== 0) {
          session.insertBefore(parent._sabNodeId, this._sabNodeId, anchorId);
          return;
        }
      }
    }
    session.appendChild(parent._sabNodeId, this._sabNodeId);
  }

  /**
   * Attach a child's native platform view to this container (used on Android
   * pure-ViewGroup trees when `kernelHost === null`).
   */
  protected _attachChildNativeView(child: ViewBase, atIndex?: number): void {
    if (child._sabNodeId === 0 && !isHostableNativeView(child._nativeView, this._nativeView)) {
      return;
    }
    const parentNative = this.nativeViewProtected as
      | { addView?: (v: unknown, idx?: number) => void }
      | undefined;
    const childNative = child.nativeViewProtected;
    if (
      !parentNative ||
      typeof parentNative.addView !== 'function' ||
      isAdapterContainerNativeView(parentNative) ||
      !isHostableNativeView(childNative, parentNative)
    ) {
      return;
    }
    if (atIndex !== undefined && atIndex >= 0 && atIndex < this._children.length) {
      parentNative.addView(childNative, atIndex);
    } else {
      parentNative.addView(childNative);
    }
  }

  /** Detach a child's native platform view from this container on teardown. */
  protected _detachChildNativeView(child: ViewBase): void {
    if (child._sabNodeId === 0 && !isHostableNativeView(child._nativeView, this._nativeView)) {
      return;
    }
    const parentNative = this.nativeViewProtected as
      | { removeView?: (v: unknown) => void }
      | undefined;
    const childNative = child.nativeViewProtected;
    if (
      !parentNative ||
      typeof parentNative.removeView !== 'function' ||
      isAdapterContainerNativeView(parentNative) ||
      !isHostableNativeView(childNative, parentNative)
    ) {
      return;
    }
    parentNative.removeView(childNative);
  }

  /** Sync child layout metadata onto an Android `NsLegacyLayoutGroup` parent. */
  protected _syncChildNativeLayoutParams(_child: ViewBase): void {
    // Implemented by `View` and specialized by layout containers (`GridLayout`, `DockLayout`, etc.).
  }

  private _attachToParentInKernel(
    host: CompatKernelHost<any>,
    parent: ViewBase,
    atIndex?: number,
  ): void {
    if (atIndex !== undefined && atIndex >= 0 && atIndex < parent._children.length) {
      for (let i = atIndex + 1; i < parent._children.length; i++) {
        const sibling = parent._children[i]!;
        if (sibling !== this && sibling.nodeId !== 0 && sibling._isAddedToNativeVisualTree) {
          host.insertBefore(parent.nodeId, this.nodeId, sibling.nodeId);
          return;
        }
      }
    }
    host.appendChild(parent.nodeId, this.nodeId);
  }

  _stopAnimationsForTearDown(): void {
    // Subclasses (`View`) override to stop active animations on teardown.
  }

  _tearDownUI(_force?: boolean): void {
    this._stopAnimationsForTearDown();
    // Unload the entire subtree first while nativeView handles are still live
    if (this.isLoaded) {
      this.onUnloaded();
    }

    for (let i = this._children.length - 1; i >= 0; i--) {
      this._children[i]!._tearDownUI(true);
    }

    const host = this.kernelHost;
    const sabSession = this._sabSession;
    const sabNodeId = this._sabNodeId;

    if (
      host !== null &&
      this.parent != null &&
      this.parent.nodeId !== 0 &&
      this.nodeId !== 0 &&
      this._isAddedToNativeVisualTree
    ) {
      host.removeChild(this.parent.nodeId, this.nodeId);
    } else if (sabSession !== null && sabNodeId !== 0) {
      if (
        this.parent != null &&
        this.parent._sabNodeId !== 0 &&
        !this.parent._sabHosted &&
        this._isAddedToNativeVisualTree
      ) {
        sabSession.removeChild(this.parent._sabNodeId, sabNodeId);
      } else if (
        this.parent != null &&
        this._isAddedToNativeVisualTree &&
        this._nativeView !== undefined
      ) {
        this.parent._detachChildNativeView(this);
      }
    } else if (host === null && this.parent != null && this._isAddedToNativeVisualTree) {
      this.parent._detachChildNativeView(this);
    }

    if (this._nativeView !== undefined) {
      this.disposeNativeView();
      this._nativeView = undefined;
    }
    // destroyNode below releases the hosted view natively; no separate release command.
    this._hostedNativeView = undefined;

    if (host !== null && this.nodeId !== 0) {
      host.destroyNode(this.nodeId);
    }
    if (sabSession !== null && sabNodeId !== 0) {
      sabSession.destroyNode(sabNodeId);
    }

    this.nodeId = 0;
    this._sabNodeId = 0;
    this._sabSession = null;
    this._sabHosted = false;
    this._hasNativeView = false;
    this._isAddedToNativeVisualTree = false;
    this.kernelHost = null;
  }

  /** Convenience helper mounting a root view onto a `@ns-experiment/kernel` host. */
  mount(host: CompatKernelHost<any>, options?: MountOptions): number {
    this._setupUI(host);
    if (options?.setAsRoot !== false && this.nodeId !== 0) {
      host.setRoot(this.nodeId);
    }
    this.onLoaded();
    return this.nodeId;
  }

  /** Convenience helper tearing down and unmounting this view subtree. */
  unmount(): void {
    this._tearDownUI(true);
  }

  requestLayout(): void {
    if (this.kernelHost !== null && this.nodeId !== 0) {
      this.kernelHost.markDirty(this.nodeId);
      return;
    }
    if (this._sabNodeId !== 0) {
      const native = this._nativeView as { requestLayout?: () => void } | undefined;
      if (native !== undefined && typeof native.requestLayout === 'function') {
        native.requestLayout();
      }
      return;
    }
    const native = this._nativeView as { requestLayout?: () => void } | undefined;
    if (native && typeof native.requestLayout === 'function') {
      native.requestLayout();
    }
  }

  showModal(
    moduleNameOrView: string | ViewBase,
    options?: ShowModalOptions,
  ): ViewBase {
    let modalView: ViewBase;
    if (typeof moduleNameOrView === 'string') {
      const factory = (
        globalThis as unknown as {
          __nsCreateViewFromEntry?: (entry: { moduleName: string }) => ViewBase;
        }
      ).__nsCreateViewFromEntry;
      if (typeof factory !== 'function') {
        throw new Error(`Cannot resolve modal module "${moduleNameOrView}" without view factory.`);
      }
      modalView = factory({ moduleName: moduleNameOrView });
    } else {
      modalView = moduleNameOrView;
    }

    if (!modalView) {
      throw new Error('showModal requires a valid View instance or module name.');
    }

    modalView._isModalRootView = true;
    modalView._modalParent = this;
    this._modal = modalView;
    modalView._applyRootOrModalSystemCssClasses(true);

    if (_rootModalViews.indexOf(modalView) === -1) {
      _rootModalViews.push(modalView);
    }

    let closed = false;
    const closeCallback = (...args: any[]): void => {
      if (closed) {
        return;
      }
      closed = true;
      const idx = _rootModalViews.indexOf(modalView);
      if (idx !== -1) {
        _rootModalViews.splice(idx, 1);
      }
      const removeFramesInSubtree = (node: ViewBase): void => {
        node.eachChild((c) => {
          removeFramesInSubtree(c);
          return true;
        });
        const maybeFrame = node as unknown as { _removeFromFrameStack?: () => void };
        if (typeof maybeFrame._removeFromFrameStack === 'function') {
          maybeFrame._removeFromFrameStack();
        }
      };
      removeFramesInSubtree(modalView);
      if (modalView._isAddedToNativeVisualTree) {
        modalView._tearDownUI(true);
      } else if (modalView.isLoaded) {
        modalView.onUnloaded();
      }
      if (this._modal === modalView) {
        this._modal = undefined;
      }
      modalView._modalParent = undefined;
      modalView._closeModalCallback = undefined;
      modalView._isModalRootView = false;
      options?.closeCallback?.(...args);
    };

    modalView._closeModalCallback = closeCallback;

    if (!modalView._isAddedToNativeVisualTree) {
      modalView._setupUI(this.kernelHost);
    }
    if (!modalView.isLoaded) {
      modalView.onLoaded();
    }

    modalView.notify<ShownModallyData>({
      eventName: ViewBase.showingModallyEvent,
      object: modalView,
      context: options?.context,
      closeCallback,
    });
    modalView.notify<ShownModallyData>({
      eventName: ViewBase.shownModallyEvent,
      object: modalView,
      context: options?.context,
      closeCallback,
    });

    return modalView;
  }

  closeModal(...args: any[]): void {
    let cursor: ViewBase | null | undefined = this;
    while (cursor) {
      if (typeof cursor._closeModalCallback === 'function') {
        cursor._closeModalCallback(...args);
        return;
      }
      cursor = cursor.parent;
    }
    if (this._modal && typeof this._modal._closeModalCallback === 'function') {
      this._modal._closeModalCallback(...args);
    }
  }

  _addView(view: ViewBase, atIndex?: number): void {
    if (!view) {
      throw new Error('Expecting a valid View instance.');
    }
    if (view.parent) {
      throw new Error(`View already has a parent. View: ${view} Parent: ${view.parent}`);
    }
    view.parent = this;

    if (this._hasInheritedProps || view._hasInheritedFromParent) {
      const inheritedProps = getInheritedProperties(this);
      for (let i = 0; i < inheritedProps.length; i++) {
        const inheritedProp = inheritedProps[i]!;
        if (inheritedProp.key in this || view._hasInheritedFromParent) {
          inheritedProp.propagateToChild(this, view);
        }
      }
    }

    if (hasAnyCssScopesOrAppCss()) {
      const activeScope = this._getActiveCssScope();
      if (activeScope !== undefined) {
        activeScope.apply(
          view,
          this.isLoaded ? { playAnimations: true, animationHooks: { immediate: true } } : undefined,
        );
      }
    }

    if (this._isAddedToNativeVisualTree) {
      view._setupUI(this.kernelHost, atIndex);
    }
    if (this.isLoaded && !view.isLoaded) {
      view.onLoaded();
    }
    this._requestLayoutFromStructuralMutation();
  }

  _removeView(view: ViewBase): void {
    if (!view || view.parent !== this) {
      return;
    }
    if (view._isAddedToNativeVisualTree) {
      view._tearDownUI(true);
    } else if (view.isLoaded) {
      view.onUnloaded();
    }
    view.parent = undefined;
    if (hasAnyCssScopesOrAppCss() && view._activeCssScope !== undefined && view._styleScope === undefined) {
      view._setPropagatedCssScope(undefined);
    }
    this._resetInheritedPropertiesOnDetach(view);
    this._requestLayoutFromStructuralMutation();
  }

  private _requestLayoutFromStructuralMutation(): void {
    activeStructuralMutationDepth++;
    try {
      this.requestLayout();
    } finally {
      activeStructuralMutationDepth--;
    }
  }

  _addViewToNativeVisualTree(child: ViewBase, atIndex?: number): boolean {
    if (child._isAddedToNativeVisualTree) {
      throw new Error('Child already added to the native visual tree.');
    }
    child._setupUI(this.kernelHost, atIndex);
    return true;
  }

  private _resetInheritedPropertiesOnDetach(child: ViewBase): void {
    if (!child._hasInheritedFromParent) {
      return;
    }
    const inheritedProps = getInheritedProperties(child);
    for (let i = 0; i < inheritedProps.length; i++) {
      const inheritedProp = inheritedProps[i]!;
      if (inheritedProp.key in child) {
        inheritedProp.propagateToChild(EMPTY_INHERIT_SOURCE, child);
      }
    }
    child._hasInheritedFromParent = false;
  }

  addChild(child: ViewBase): void {
    this.insertChild(child, this._children.length);
  }

  insertChild(child: ViewBase, atIndex: number): void {
    if (child === this) {
      throw new Error('Cannot add a view as a child of itself.');
    }
    if (child._parent !== undefined) {
      child._parent.removeChild(child);
    }

    const len = this._children.length;
    const clampedIndex = atIndex >= len ? len : atIndex <= 0 ? 0 : atIndex;
    if (clampedIndex === len) {
      this._children.push(child);
    } else {
      this._children.splice(clampedIndex, 0, child);
    }
    child._parent = this;

    // Propagate inherited properties from parent to newly attached child (zero work when
    // neither parent has inherited properties nor child carries a prior inherited value).
    if (this._hasInheritedProps || child._hasInheritedFromParent) {
      const inheritedProps = getInheritedProperties(this);
      for (let i = 0; i < inheritedProps.length; i++) {
        const inheritedProp = inheritedProps[i]!;
        if (inheritedProp.key in this || child._hasInheritedFromParent) {
          inheritedProp.propagateToChild(this, child);
        }
      }
    }

    // Apply any active ancestor CSS scope (or application CSS) to the newly attached child subtree
    if (hasAnyCssScopesOrAppCss()) {
      const activeScope = this._getActiveCssScope();
      if (activeScope !== undefined) {
        activeScope.apply(
          child,
          this.isLoaded ? { playAnimations: true, animationHooks: { immediate: true } } : undefined,
        );
      }
    }

    if (this._isAddedToNativeVisualTree) {
      child._setupUI(this.kernelHost, clampedIndex);
    }
    if (this.isLoaded && !child.isLoaded) {
      child.onLoaded();
    }
    this._requestLayoutFromStructuralMutation();
  }

  removeChild(child: ViewBase): void {
    const idx = this._children.indexOf(child);
    if (idx === -1) {
      return;
    }

    if (child._isAddedToNativeVisualTree) {
      child._tearDownUI(true);
    } else if (child.isLoaded) {
      child.onUnloaded();
    }

    this._children.splice(idx, 1);
    child._parent = undefined;
    if (
      hasAnyCssScopesOrAppCss() &&
      child._activeCssScope !== undefined &&
      child._styleScope === undefined
    ) {
      child._setPropagatedCssScope(undefined);
    }
    this._resetInheritedPropertiesOnDetach(child);
    this._requestLayoutFromStructuralMutation();
  }

  eachChild(callback: (child: ViewBase) => boolean): void {
    for (const child of this._children) {
      if (callback(child) === false) {
        break;
      }
    }
  }

  getChildrenCount(): number {
    return this._children.length;
  }

  getChildAt(index: number): ViewBase | undefined {
    return this._children[index];
  }

  /** Hook invoked when a child's attached layout property (`row`, `col`, `dock`, `left`, `top`, `order`) changes. */
  _onChildLayoutPropChanged(_child: ViewBase, _propName?: string): void {
    // Overridden by layout containers that react to child layout metadata.
  }
}

// Default prototype values for rarely-written `ViewBase` fields (avoids per-instance slot bloat)
(ViewBase.prototype as unknown as Record<string, unknown>)['defaultVisualState'] = 'normal';
(ViewBase.prototype as unknown as Record<string, unknown>)['_id'] = '';
(ViewBase.prototype as unknown as Record<string, unknown>)['_className'] = '';
(ViewBase.prototype as unknown as Record<string, unknown>)['_cssClasses'] = undefined;
(ViewBase.prototype as unknown as Record<string, unknown>)['_systemCssClasses'] = undefined;
(ViewBase.prototype as unknown as Record<string, unknown>)['_style'] = undefined;
(ViewBase.prototype as unknown as Record<string, unknown>)['_styleScope'] = undefined;
(ViewBase.prototype as unknown as Record<string, unknown>)['_activeCssScope'] = undefined;
(ViewBase.prototype as unknown as Record<string, unknown>)['_hasInheritedProps'] = false;
(ViewBase.prototype as unknown as Record<string, unknown>)['_hasInheritedFromParent'] = false;
ViewBase.prototype.recycleNativeView = 'auto';
(ViewBase.prototype as unknown as Record<string, unknown>)['_modalParent'] = undefined;
(ViewBase.prototype as unknown as Record<string, unknown>)['_modal'] = undefined;
(ViewBase.prototype as unknown as Record<string, unknown>)['_isModalRootView'] = false;
(ViewBase.prototype as unknown as Record<string, unknown>)['_closeModalCallback'] = undefined;
(ViewBase.prototype as unknown as Record<string, unknown>)['_hostedNativeView'] = undefined;
(ViewBase.prototype as unknown as Record<string, unknown>)['_standardSabOpcode'] = 0;
(ViewBase.prototype.eachChild as { _usesChildrenArray?: boolean })._usesChildrenArray = true;
markSabBuiltin(ViewBase.prototype.createNativeView);
markSabBuiltin(ViewBase.prototype.initNativeView);

/* ============================================================================
 * Length / Edge / Enum parsing helpers for `View` layout & host properties
 * ============================================================================ */

export function parseDimension(raw: LengthValue | undefined): { value: number; unit: number } {
  if (raw === undefined || raw === 'auto' || raw === '') {
    return { value: 0, unit: CompatStyleUnit.AUTO };
  }
  if (typeof raw === 'number') {
    return Number.isFinite(raw)
      ? { value: raw, unit: CompatStyleUnit.POINTS }
      : { value: 0, unit: CompatStyleUnit.AUTO };
  }
  if (typeof raw === 'object' && raw !== null && 'unit' in raw && 'value' in raw) {
    const u = raw as { unit: string; value: number };
    if (!Number.isFinite(u.value)) {
      return { value: 0, unit: CompatStyleUnit.AUTO };
    }
    if (u.unit === '%') {
      return { value: u.value * 100, unit: CompatStyleUnit.PERCENT };
    }
    return { value: u.value, unit: CompatStyleUnit.POINTS };
  }

  const trimmed = String(raw).trim().toLowerCase();
  if (trimmed === 'auto' || trimmed === '') {
    return { value: 0, unit: CompatStyleUnit.AUTO };
  }
  if (trimmed.endsWith('%')) {
    const parsed = Number.parseFloat(trimmed.slice(0, -1));
    return Number.isFinite(parsed)
      ? { value: parsed, unit: CompatStyleUnit.PERCENT }
      : { value: 0, unit: CompatStyleUnit.AUTO };
  }

  const stripped = trimmed.replace(/(dip|px|dp)$/, '');
  const parsed = Number.parseFloat(stripped);
  return Number.isFinite(parsed)
    ? { value: parsed, unit: CompatStyleUnit.POINTS }
    : { value: 0, unit: CompatStyleUnit.AUTO };
}

export function resolveDimensionPx(raw: LengthValue | undefined, basis: number): number | null {
  const dim = parseDimension(raw);
  if (dim.unit === CompatStyleUnit.POINTS) {
    return dim.value;
  }
  if (dim.unit === CompatStyleUnit.PERCENT) {
    return Number.isFinite(basis) ? (dim.value / 100) * basis : null;
  }
  return null;
}

export function parseSingleEdgeNumber(token: string | number): number {
  if (typeof token === 'number') {
    return Number.isFinite(token) ? token : 0;
  }
  if (token && typeof token === 'object' && 'value' in (token as object)) {
    const v = (token as { value: number }).value;
    return Number.isFinite(v) ? v : 0;
  }
  const parsed = Number.parseFloat(String(token).trim().replace(/(dip|px|dp)$/, ''));
  return Number.isFinite(parsed) ? parsed : 0;
}

function parseStrictEdgeNumber(token: string | number): number {
  if (typeof token === 'number') {
    if (!Number.isFinite(token)) {
      throw new Error(`Invalid length value: ${String(token)}`);
    }
    return token;
  }
  const parsed = Length.parse(token);
  if (typeof parsed === 'number') {
    return parsed;
  }
  if (parsed && typeof parsed === 'object' && 'value' in parsed) {
    return parsed.value;
  }
  throw new Error(`Invalid length value: ${String(token)}`);
}

function parseStrictLengthString(raw: string): LengthValue {
  // Validate via PercentLength.parse while preserving raw string for compat `view.width` parity
  PercentLength.parse(raw);
  return raw;
}

function parseStrictFixedLengthString(raw: string): LengthValue {
  Length.parse(raw);
  return raw;
}

function validateColorOrThrow(raw: string): string {
  if (tryParseCssColorArgb(raw) !== null || isCssColorValid(raw)) {
    return raw;
  }
  throw new Error(`Invalid color: ${raw}`);
}

function colorToPrimitive(value: string | number | CssColorLike | undefined): string | number | undefined {
  if (value === undefined || value === null) {
    return undefined;
  }
  if (typeof value === 'object' && 'hex' in value) {
    return value.hex;
  }
  return value;
}

function colorsEqual(
  x: string | number | CssColorLike | undefined,
  y: string | number | CssColorLike | undefined,
): boolean {
  if (x === y) {
    return true;
  }
  if (x === undefined || y === undefined || x === null || y === null) {
    return false;
  }
  const ax =
    typeof x === 'string'
      ? tryParseCssColorArgb(x)
      : typeof x === 'object' && 'argb' in x
        ? x.argb >>> 0
        : typeof x === 'number'
          ? x >>> 0
          : null;
  const ay =
    typeof y === 'string'
      ? tryParseCssColorArgb(y)
      : typeof y === 'object' && 'argb' in y
        ? y.argb >>> 0
        : typeof y === 'number'
          ? y >>> 0
          : null;
  if (ax !== null && ay !== null) {
    return ax === ay;
  }
  try {
    const px = parseCssColorValue(x);
    const py = parseCssColorValue(y);
    return Boolean(px && py && px.argb === py.argb);
  } catch {
    return false;
  }
}

interface BackgroundInternalSnapshot {
  color: string | number | CssColorLike | undefined;
  image: unknown;
  repeat: string;
  position: string;
  size: string;
  borderTopWidth: number;
  borderRightWidth: number;
  borderBottomWidth: number;
  borderLeftWidth: number;
  borderTopColor: string | number | CssColorLike | undefined;
  borderRightColor: string | number | CssColorLike | undefined;
  borderBottomColor: string | number | CssColorLike | undefined;
  borderLeftColor: string | number | CssColorLike | undefined;
  borderTopLeftRadius: number;
  borderTopRightRadius: number;
  borderBottomRightRadius: number;
  borderBottomLeftRadius: number;
  withColor?: (color: unknown) => BackgroundInternalSnapshot;
}

function backgroundInternalEquals(a: unknown, b: unknown): boolean {
  if (a === b) return true;
  if (!a || !b || typeof a !== 'object' || typeof b !== 'object') return false;
  const x = a as BackgroundInternalSnapshot;
  const y = b as BackgroundInternalSnapshot;
  return (
    colorsEqual(x.color, y.color) &&
    x.image === y.image &&
    x.repeat === y.repeat &&
    x.position === y.position &&
    x.size === y.size &&
    x.borderTopWidth === y.borderTopWidth &&
    x.borderRightWidth === y.borderRightWidth &&
    x.borderBottomWidth === y.borderBottomWidth &&
    x.borderLeftWidth === y.borderLeftWidth &&
    colorsEqual(x.borderTopColor, y.borderTopColor) &&
    colorsEqual(x.borderRightColor, y.borderRightColor) &&
    colorsEqual(x.borderBottomColor, y.borderBottomColor) &&
    colorsEqual(x.borderLeftColor, y.borderLeftColor) &&
    x.borderTopLeftRadius === y.borderTopLeftRadius &&
    x.borderTopRightRadius === y.borderTopRightRadius &&
    x.borderBottomRightRadius === y.borderBottomRightRadius &&
    x.borderBottomLeftRadius === y.borderBottomLeftRadius
  );
}

interface FontInternalSnapshot {
  fontFamily: string | undefined;
  fontSize: number;
  fontStyle: string;
  fontWeight: string | number;
}

function fontInternalEquals(a: unknown, b: unknown): boolean {
  if (a === b) return true;
  if (!a || !b || typeof a !== 'object' || typeof b !== 'object') return false;
  const x = a as FontInternalSnapshot;
  const y = b as FontInternalSnapshot;
  return (
    x.fontFamily === y.fontFamily &&
    x.fontSize === y.fontSize &&
    x.fontStyle === y.fontStyle &&
    x.fontWeight === y.fontWeight
  );
}

export function parseEdgeShorthand(raw: string | number | undefined): [number, number, number, number] {
  if (raw === undefined || raw === '') {
    return [0, 0, 0, 0];
  }
  if (typeof raw === 'number') {
    const n = Number.isFinite(raw) ? raw : 0;
    return [n, n, n, n];
  }

  const parts = raw.trim().split(/[\s,]+/).filter(Boolean).map(parseSingleEdgeNumber);
  if (parts.length === 0) {
    return [0, 0, 0, 0];
  }
  if (parts.length === 1) {
    return [parts[0]!, parts[0]!, parts[0]!, parts[0]!];
  }
  if (parts.length === 2) {
    return [parts[0]!, parts[1]!, parts[0]!, parts[1]!];
  }
  if (parts.length === 3) {
    return [parts[0]!, parts[1]!, parts[2]!, parts[1]!];
  }
  return [parts[0]!, parts[1]!, parts[2]!, parts[3]!];
}

function mapVisibility(value: VisibilityValue | string | undefined): number {
  const normalized = (value ?? 'visible').trim().toLowerCase();
  if (normalized === 'hidden') {
    return CompatHostVisibility.HIDDEN;
  }
  if (normalized === 'collapse' || normalized === 'collapsed') {
    return CompatHostVisibility.COLLAPSED;
  }
  return CompatHostVisibility.VISIBLE;
}

export function mapFlexDirection(value: FlexDirectionValue | string | undefined): number {
  switch ((value ?? 'column').trim().toLowerCase()) {
    case 'row':
      return CompatFlexDirection.ROW;
    case 'column':
      return CompatFlexDirection.COLUMN;
    case 'row-reverse':
      return CompatFlexDirection.ROW_REVERSE;
    case 'column-reverse':
      return CompatFlexDirection.COLUMN_REVERSE;
    default:
      return CompatFlexDirection.COLUMN;
  }
}

export function mapFlexWrap(value: FlexWrapValue | string | undefined): number {
  switch ((value ?? 'nowrap').trim().toLowerCase()) {
    case 'wrap':
      return CompatFlexWrap.WRAP;
    case 'wrap-reverse':
      return CompatFlexWrap.WRAP_REVERSE;
    case 'nowrap':
    default:
      return CompatFlexWrap.NO_WRAP;
  }
}

export function mapJustifyContent(value: JustifyContentValue | string | undefined): number {
  switch ((value ?? 'flex-start').trim().toLowerCase()) {
    case 'flex-start':
    case 'start':
      return CompatJustifyContent.FLEX_START;
    case 'flex-end':
    case 'end':
      return CompatJustifyContent.FLEX_END;
    case 'center':
      return CompatJustifyContent.CENTER;
    case 'space-between':
      return CompatJustifyContent.SPACE_BETWEEN;
    case 'space-around':
      return CompatJustifyContent.SPACE_AROUND;
    case 'space-evenly':
      return CompatJustifyContent.SPACE_EVENLY;
    default:
      return CompatJustifyContent.FLEX_START;
  }
}

export function mapAlignItems(value: AlignItemsValue | string | undefined): number {
  switch ((value ?? 'stretch').trim().toLowerCase()) {
    case 'stretch':
      return CompatAlignItems.STRETCH;
    case 'flex-start':
    case 'start':
      return CompatAlignItems.FLEX_START;
    case 'flex-end':
    case 'end':
      return CompatAlignItems.FLEX_END;
    case 'center':
      return CompatAlignItems.CENTER;
    case 'baseline':
      return CompatAlignItems.BASELINE;
    default:
      return CompatAlignItems.STRETCH;
  }
}

export function mapAlignSelf(value: AlignSelfValue | string | undefined): number {
  switch ((value ?? 'auto').trim().toLowerCase()) {
    case 'auto':
      return CompatAlignSelf.AUTO;
    case 'stretch':
      return CompatAlignSelf.STRETCH;
    case 'flex-start':
    case 'start':
      return CompatAlignSelf.FLEX_START;
    case 'flex-end':
    case 'end':
      return CompatAlignSelf.FLEX_END;
    case 'center':
      return CompatAlignSelf.CENTER;
    case 'baseline':
      return CompatAlignSelf.BASELINE;
    default:
      return CompatAlignSelf.AUTO;
  }
}

/* ============================================================================
 * Registered `@nativescript/core`-compatible `View` Property descriptors
 * ============================================================================ */

function onHeadlessLayoutPropChanged(target: { _flushHeadlessIfListening?: () => void }): void {
  target._flushHeadlessIfListening?.();
}

export const widthProperty = new CssProperty<View, LengthValue>({
  name: 'width',
  cssName: 'width',
  defaultValue: 'auto',
  affectsLayout: true,
  valueConverter: parseStrictLengthString,
  valueChanged: onHeadlessLayoutPropChanged,
});

export const heightProperty = new CssProperty<View, LengthValue>({
  name: 'height',
  cssName: 'height',
  defaultValue: 'auto',
  affectsLayout: true,
  valueConverter: parseStrictLengthString,
  valueChanged: onHeadlessLayoutPropChanged,
});

export const minWidthProperty = new CssProperty<View, LengthValue>({
  name: 'minWidth',
  cssName: 'min-width',
  defaultValue: 'auto',
  affectsLayout: true,
  valueConverter: parseStrictFixedLengthString,
  valueChanged: onHeadlessLayoutPropChanged,
});

export const minHeightProperty = new CssProperty<View, LengthValue>({
  name: 'minHeight',
  cssName: 'min-height',
  defaultValue: 'auto',
  affectsLayout: true,
  valueConverter: parseStrictFixedLengthString,
  valueChanged: onHeadlessLayoutPropChanged,
});

export const maxWidthProperty = new CssProperty<View, LengthValue>({
  name: 'maxWidth',
  cssName: 'max-width',
  defaultValue: 'auto',
  affectsLayout: true,
  valueConverter: parseStrictLengthString,
  valueChanged: onHeadlessLayoutPropChanged,
});

export const maxHeightProperty = new CssProperty<View, LengthValue>({
  name: 'maxHeight',
  cssName: 'max-height',
  defaultValue: 'auto',
  affectsLayout: true,
  valueConverter: parseStrictLengthString,
  valueChanged: onHeadlessLayoutPropChanged,
});

export type EdgeValue = number | { readonly unit: '%' | 'px' | 'dip'; readonly value: number } | string;

export function parseMarginEdgeValue(token: EdgeValue): any {
  if (typeof token === 'number') {
    return Number.isFinite(token) ? token : 0;
  }
  if (token && typeof token === 'object' && 'unit' in token && 'value' in token) {
    if (token.unit === '%') {
      return { unit: '%', value: Number.isFinite(token.value) ? token.value : 0 };
    }
    return Number.isFinite(token.value) ? token.value : 0;
  }
  const trimmed = String(token).trim().toLowerCase();
  if (trimmed.endsWith('%')) {
    const parsed = Number.parseFloat(trimmed.slice(0, -1));
    return { unit: '%', value: Number.isFinite(parsed) ? parsed / 100 : 0 };
  }
  const parsed = Number.parseFloat(trimmed.replace(/(dip|px|dp)$/, ''));
  return Number.isFinite(parsed) ? parsed : 0;
}

export function parseMarginEdgeShorthand(raw: EdgeValue | undefined): [any, any, any, any] {
  if (raw === undefined || raw === '') {
    return [0, 0, 0, 0];
  }
  if (typeof raw === 'number') {
    const n = Number.isFinite(raw) ? raw : 0;
    return [n, n, n, n];
  }
  if (typeof raw === 'object' && raw !== null && 'unit' in raw && 'value' in raw) {
    const v = parseMarginEdgeValue(raw);
    return [v, v, v, v];
  }

  const parts = String(raw).trim().split(/[\s,]+/).filter(Boolean).map(parseMarginEdgeValue);
  if (parts.length === 0) {
    return [0, 0, 0, 0];
  }
  if (parts.length === 1) {
    return [parts[0]!, parts[0]!, parts[0]!, parts[0]!];
  }
  if (parts.length === 2) {
    return [parts[0]!, parts[1]!, parts[0]!, parts[1]!];
  }
  if (parts.length === 3) {
    return [parts[0]!, parts[1]!, parts[2]!, parts[1]!];
  }
  return [parts[0]!, parts[1]!, parts[2]!, parts[3]!];
}

export function resolveEdgePx(raw: unknown, basis: number, density = 1): number {
  if (raw === undefined || raw === null) {
    return 0;
  }
  if (typeof raw === 'number') {
    return Number.isFinite(raw) ? raw * density : 0;
  }
  if (typeof raw === 'object' && 'unit' in (raw as object) && 'value' in (raw as object)) {
    const u = raw as { unit: string; value: number };
    if (!Number.isFinite(u.value)) return 0;
    if (u.unit === '%') {
      return Number.isFinite(basis) && basis >= 0 ? Math.round(u.value * basis) : 0;
    }
    if (u.unit === 'px') {
      return u.value;
    }
    return u.value * density;
  }
  const trimmed = String(raw).trim().toLowerCase();
  if (trimmed.endsWith('%')) {
    const parsed = Number.parseFloat(trimmed.slice(0, -1));
    return Number.isFinite(parsed) && Number.isFinite(basis) && basis >= 0
      ? Math.round((parsed / 100) * basis)
      : 0;
  }
  if (trimmed.endsWith('px')) {
    const parsed = Number.parseFloat(trimmed.slice(0, -2));
    return Number.isFinite(parsed) ? parsed : 0;
  }
  const parsed = Number.parseFloat(trimmed.replace(/(dip|dp)$/, ''));
  return Number.isFinite(parsed) ? parsed * density : 0;
}

export const marginTopProperty = new CssProperty<View, any>({
  name: 'marginTop',
  cssName: 'margin-top',
  defaultValue: 0,
  affectsLayout: true,
  valueConverter: parseMarginEdgeValue,
  valueChanged: onHeadlessLayoutPropChanged,
});

export const marginRightProperty = new CssProperty<View, any>({
  name: 'marginRight',
  cssName: 'margin-right',
  defaultValue: 0,
  affectsLayout: true,
  valueConverter: parseMarginEdgeValue,
  valueChanged: onHeadlessLayoutPropChanged,
});

export const marginBottomProperty = new CssProperty<View, any>({
  name: 'marginBottom',
  cssName: 'margin-bottom',
  defaultValue: 0,
  affectsLayout: true,
  valueConverter: parseMarginEdgeValue,
  valueChanged: onHeadlessLayoutPropChanged,
});

export const marginLeftProperty = new CssProperty<View, any>({
  name: 'marginLeft',
  cssName: 'margin-left',
  defaultValue: 0,
  affectsLayout: true,
  valueConverter: parseMarginEdgeValue,
  valueChanged: onHeadlessLayoutPropChanged,
});

export const marginProperty = new ShorthandProperty<View, any>({
  name: 'margin',
  cssName: 'margin',
  subProperties: [marginTopProperty, marginRightProperty, marginBottomProperty, marginLeftProperty],
  fastApply(target, value, origin) {
    if (typeof value === 'number') {
      const n = Number.isFinite(value) ? value : 0;
      if (origin === 'css') {
        marginTopProperty.setCssValue(target, n);
        marginRightProperty.setCssValue(target, n);
        marginBottomProperty.setCssValue(target, n);
        marginLeftProperty.setCssValue(target, n);
      } else {
        marginTopProperty._setFromShorthand(target, n, origin);
        marginRightProperty._setFromShorthand(target, n, origin);
        marginBottomProperty._setFromShorthand(target, n, origin);
        marginLeftProperty._setFromShorthand(target, n, origin);
      }
      return true;
    }
    return false;
  },
  getter(this: View): any {
    if (
      this.marginTop === this.marginRight &&
      this.marginTop === this.marginBottom &&
      this.marginTop === this.marginLeft
    ) {
      return this.marginTop;
    }
    return `${this.marginTop} ${this.marginRight} ${this.marginBottom} ${this.marginLeft}`;
  },
  converter(value: any) {
    const [top, right, bottom, left] = parseMarginEdgeShorthand(value);
    return [
      [marginTopProperty, top],
      [marginRightProperty, right],
      [marginBottomProperty, bottom],
      [marginLeftProperty, left],
    ];
  },
});

export const paddingTopProperty = new CssProperty<View, number>({
  name: 'paddingTop',
  cssName: 'padding-top',
  defaultValue: 0,
  affectsLayout: true,
  valueConverter: parseSingleEdgeNumber,
});

export const paddingRightProperty = new CssProperty<View, number>({
  name: 'paddingRight',
  cssName: 'padding-right',
  defaultValue: 0,
  affectsLayout: true,
  valueConverter: parseSingleEdgeNumber,
});

export const paddingBottomProperty = new CssProperty<View, number>({
  name: 'paddingBottom',
  cssName: 'padding-bottom',
  defaultValue: 0,
  affectsLayout: true,
  valueConverter: parseSingleEdgeNumber,
});

export const paddingLeftProperty = new CssProperty<View, number>({
  name: 'paddingLeft',
  cssName: 'padding-left',
  defaultValue: 0,
  affectsLayout: true,
  valueConverter: parseSingleEdgeNumber,
});

export const paddingProperty = new ShorthandProperty<View, string | number>({
  name: 'padding',
  cssName: 'padding',
  subProperties: [
    paddingTopProperty,
    paddingRightProperty,
    paddingBottomProperty,
    paddingLeftProperty,
  ],
  fastApply(target, value, origin) {
    if (typeof value === 'number') {
      const n = Number.isFinite(value) ? value : 0;
      if (origin === 'css') {
        paddingTopProperty.setCssValue(target, n);
        paddingRightProperty.setCssValue(target, n);
        paddingBottomProperty.setCssValue(target, n);
        paddingLeftProperty.setCssValue(target, n);
      } else {
        paddingTopProperty._setFromShorthand(target, n, origin);
        paddingRightProperty._setFromShorthand(target, n, origin);
        paddingBottomProperty._setFromShorthand(target, n, origin);
        paddingLeftProperty._setFromShorthand(target, n, origin);
      }
      return true;
    }
    return false;
  },
  getter(this: View): string | number {
    if (
      this.paddingTop === this.paddingRight &&
      this.paddingTop === this.paddingBottom &&
      this.paddingTop === this.paddingLeft
    ) {
      return this.paddingTop;
    }
    return `${this.paddingTop} ${this.paddingRight} ${this.paddingBottom} ${this.paddingLeft}`;
  },
  converter(value: string | number) {
    const [top, right, bottom, left] = parseEdgeShorthand(value);
    return [
      [paddingTopProperty, top],
      [paddingRightProperty, right],
      [paddingBottomProperty, bottom],
      [paddingLeftProperty, left],
    ];
  },
});

export const backgroundInternalProperty = new CssProperty<View, unknown>({
  name: 'backgroundInternal',
  cssName: 'background-internal',
  defaultValue: undefined,
  equalityComparer: backgroundInternalEquals,
});

export const fontInternalProperty = new InheritedCssProperty<View, unknown>({
  name: 'fontInternal',
  cssName: 'font-internal',
  defaultValue: undefined,
  equalityComparer: fontInternalEquals,
});

export const backgroundColorProperty = new CssProperty<
  View,
  string | number | CssColorLike | undefined
>({
  name: 'backgroundColor',
  cssName: 'background-color',
  defaultValue: undefined,
  equalityComparer: colorsEqual,
  valueConverter: validateColorOrThrow,
  valueChanged: (target) => target._syncBackgroundInternal?.(SAB_BG_PART_COLOR),
});

export const backgroundImageProperty = new CssProperty<View, any>({
  name: 'backgroundImage',
  cssName: 'background-image',
  defaultValue: undefined,
  valueChanged: (target) => target._syncBackgroundInternal?.(),
});

export const backgroundRepeatProperty = new CssProperty<View, string>({
  name: 'backgroundRepeat',
  cssName: 'background-repeat',
  defaultValue: 'repeat',
  valueConverter: (v) => CoreTypes.BackgroundRepeat.parse(v),
  valueChanged: (target) => target._syncBackgroundInternal?.(),
});

export const backgroundSizeProperty = new CssProperty<View, string>({
  name: 'backgroundSize',
  cssName: 'background-size',
  defaultValue: 'auto',
  valueChanged: (target) => target._syncBackgroundInternal?.(),
});

export const backgroundPositionProperty = new CssProperty<View, string>({
  name: 'backgroundPosition',
  cssName: 'background-position',
  defaultValue: '',
  valueChanged: (target) => target._syncBackgroundInternal?.(),
});

export const backgroundProperty = new ShorthandProperty<View, string>({
  name: 'background',
  cssName: 'background',
  subProperties: [
    backgroundColorProperty,
    backgroundImageProperty,
    backgroundRepeatProperty,
    backgroundPositionProperty,
    backgroundSizeProperty,
  ],
  getter(this: View): string {
    return `${this.backgroundColor ?? ''} ${this.backgroundImage ?? ''}`.trim();
  },
  converter(value: string) {
    const trimmed = String(value).trim();
    if (!trimmed || trimmed.toLowerCase() === 'none') {
      return [
        [backgroundColorProperty, 'transparent'],
        [backgroundImageProperty, unsetValue],
      ];
    }
    const tokens = splitCssTokens(trimmed);
    const out: Array<[Property<any, any>, any]> = [];
    for (const tok of tokens) {
      const lower = tok.toLowerCase();
      if (lower.startsWith('url(') || lower.startsWith('linear-gradient(')) {
        out.push([backgroundImageProperty, tok]);
      } else if (
        lower === 'repeat' ||
        lower === 'repeat-x' ||
        lower === 'repeat-y' ||
        lower === 'no-repeat'
      ) {
        out.push([backgroundRepeatProperty, lower]);
      } else if (isCssColorValid(tok)) {
        out.push([backgroundColorProperty, tok]);
      }
    }
    if (out.length === 0) {
      throw new Error(`Invalid background value: ${value}`);
    }
    return out;
  },
});

export const borderTopWidthProperty = new CssProperty<View, number>({
  name: 'borderTopWidth',
  cssName: 'border-top-width',
  defaultValue: 0,
  valueConverter: parseStrictEdgeNumber,
  valueChanged: (target) => target._syncBackgroundInternal?.(SAB_BG_PART_BORDER_WIDTH),
});

export const borderRightWidthProperty = new CssProperty<View, number>({
  name: 'borderRightWidth',
  cssName: 'border-right-width',
  defaultValue: 0,
  valueConverter: parseStrictEdgeNumber,
  valueChanged: (target) => target._syncBackgroundInternal?.(SAB_BG_PART_BORDER_WIDTH),
});

export const borderBottomWidthProperty = new CssProperty<View, number>({
  name: 'borderBottomWidth',
  cssName: 'border-bottom-width',
  defaultValue: 0,
  valueConverter: parseStrictEdgeNumber,
  valueChanged: (target) => target._syncBackgroundInternal?.(SAB_BG_PART_BORDER_WIDTH),
});

export const borderLeftWidthProperty = new CssProperty<View, number>({
  name: 'borderLeftWidth',
  cssName: 'border-left-width',
  defaultValue: 0,
  valueConverter: parseStrictEdgeNumber,
  valueChanged: (target) => target._syncBackgroundInternal?.(SAB_BG_PART_BORDER_WIDTH),
});

export const borderWidthProperty = new ShorthandProperty<View, string | number>({
  name: 'borderWidth',
  cssName: 'border-width',
  subProperties: [
    borderTopWidthProperty,
    borderRightWidthProperty,
    borderBottomWidthProperty,
    borderLeftWidthProperty,
  ],
  fastApply(target, value, origin) {
    if (typeof value === 'number') {
      const n = parseStrictEdgeNumber(value);
      if (origin === 'css') {
        borderTopWidthProperty.setCssValue(target, n);
        borderRightWidthProperty.setCssValue(target, n);
        borderBottomWidthProperty.setCssValue(target, n);
        borderLeftWidthProperty.setCssValue(target, n);
      } else {
        borderTopWidthProperty._setFromShorthand(target, n, origin);
        borderRightWidthProperty._setFromShorthand(target, n, origin);
        borderBottomWidthProperty._setFromShorthand(target, n, origin);
        borderLeftWidthProperty._setFromShorthand(target, n, origin);
      }
      return true;
    }
    return false;
  },
  getter(this: View): string | number {
    if (
      this.borderTopWidth === this.borderRightWidth &&
      this.borderTopWidth === this.borderBottomWidth &&
      this.borderTopWidth === this.borderLeftWidth
    ) {
      return this.borderTopWidth;
    }
    return `${this.borderTopWidth} ${this.borderRightWidth} ${this.borderBottomWidth} ${this.borderLeftWidth}`;
  },
  converter(value: string | number) {
    if (typeof value === 'number') {
      const n = parseStrictEdgeNumber(value);
      return [
        [borderTopWidthProperty, n],
        [borderRightWidthProperty, n],
        [borderBottomWidthProperty, n],
        [borderLeftWidthProperty, n],
      ];
    }
    const parts = String(value).trim().split(/[\s,]+/).filter(Boolean).map(parseStrictEdgeNumber);
    if (parts.length === 0) {
      throw new Error(`Invalid border-width value: ${value}`);
    }
    const [t, r, b, l] =
      parts.length === 1
        ? [parts[0]!, parts[0]!, parts[0]!, parts[0]!]
        : parts.length === 2
          ? [parts[0]!, parts[1]!, parts[0]!, parts[1]!]
          : parts.length === 3
            ? [parts[0]!, parts[1]!, parts[2]!, parts[1]!]
            : [parts[0]!, parts[1]!, parts[2]!, parts[3]!];
    return [
      [borderTopWidthProperty, t],
      [borderRightWidthProperty, r],
      [borderBottomWidthProperty, b],
      [borderLeftWidthProperty, l],
    ];
  },
});

export const borderTopColorProperty = new CssProperty<
  View,
  string | number | CssColorLike | undefined
>({
  name: 'borderTopColor',
  cssName: 'border-top-color',
  defaultValue: undefined,
  equalityComparer: colorsEqual,
  valueConverter: validateColorOrThrow,
  valueChanged: (target) => target._syncBackgroundInternal?.(SAB_BG_PART_BORDER_COLOR),
});

export const borderRightColorProperty = new CssProperty<
  View,
  string | number | CssColorLike | undefined
>({
  name: 'borderRightColor',
  cssName: 'border-right-color',
  defaultValue: undefined,
  equalityComparer: colorsEqual,
  valueConverter: validateColorOrThrow,
  valueChanged: (target) => target._syncBackgroundInternal?.(SAB_BG_PART_BORDER_COLOR),
});

export const borderBottomColorProperty = new CssProperty<
  View,
  string | number | CssColorLike | undefined
>({
  name: 'borderBottomColor',
  cssName: 'border-bottom-color',
  defaultValue: undefined,
  equalityComparer: colorsEqual,
  valueConverter: validateColorOrThrow,
  valueChanged: (target) => target._syncBackgroundInternal?.(SAB_BG_PART_BORDER_COLOR),
});

export const borderLeftColorProperty = new CssProperty<
  View,
  string | number | CssColorLike | undefined
>({
  name: 'borderLeftColor',
  cssName: 'border-left-color',
  defaultValue: undefined,
  equalityComparer: colorsEqual,
  valueConverter: validateColorOrThrow,
  valueChanged: (target) => target._syncBackgroundInternal?.(SAB_BG_PART_BORDER_COLOR),
});

export const borderColorProperty = new ShorthandProperty<
  View,
  string | number | CssColorLike | undefined
>({
  name: 'borderColor',
  cssName: 'border-color',
  subProperties: [
    borderTopColorProperty,
    borderRightColorProperty,
    borderBottomColorProperty,
    borderLeftColorProperty,
  ],
  fastApply(target, value, origin) {
    if (typeof value === 'string' && tryParseCssColorArgb(value) !== null) {
      if (origin === 'css') {
        borderTopColorProperty.setCssValue(target, value);
        borderRightColorProperty.setCssValue(target, value);
        borderBottomColorProperty.setCssValue(target, value);
        borderLeftColorProperty.setCssValue(target, value);
      } else {
        borderTopColorProperty._setFromShorthand(target, value, origin);
        borderRightColorProperty._setFromShorthand(target, value, origin);
        borderBottomColorProperty._setFromShorthand(target, value, origin);
        borderLeftColorProperty._setFromShorthand(target, value, origin);
      }
      return true;
    }
    return false;
  },
  getter(this: View): string | number | CssColorLike | undefined {
    if (
      this.borderTopColor === this.borderRightColor &&
      this.borderTopColor === this.borderBottomColor &&
      this.borderTopColor === this.borderLeftColor
    ) {
      return this.borderTopColor;
    }
    return `${this.borderTopColor ?? ''} ${this.borderRightColor ?? ''} ${this.borderBottomColor ?? ''} ${this.borderLeftColor ?? ''}`.trim();
  },
  converter(value: string | number | CssColorLike | undefined) {
    if (typeof value === 'string') {
      if (tryParseCssColorArgb(value) !== null) {
        return [
          [borderTopColorProperty, value],
          [borderRightColorProperty, value],
          [borderBottomColorProperty, value],
          [borderLeftColorProperty, value],
        ];
      }
      const tokens = splitCssTokens(value.trim());
      if (tokens.length === 0) {
        throw new Error(`Invalid border-color value: ${value}`);
      }
      for (const tok of tokens) {
        validateColorOrThrow(tok);
      }
      const [t, r, b, l] =
        tokens.length === 1
          ? [tokens[0]!, tokens[0]!, tokens[0]!, tokens[0]!]
          : tokens.length === 2
            ? [tokens[0]!, tokens[1]!, tokens[0]!, tokens[1]!]
            : tokens.length === 3
              ? [tokens[0]!, tokens[1]!, tokens[2]!, tokens[1]!]
              : [tokens[0]!, tokens[1]!, tokens[2]!, tokens[3]!];
      return [
        [borderTopColorProperty, t],
        [borderRightColorProperty, r],
        [borderBottomColorProperty, b],
        [borderLeftColorProperty, l],
      ];
    }
    const [t, r, b, l] = splitColorShorthand(value);
    return [
      [borderTopColorProperty, t],
      [borderRightColorProperty, r],
      [borderBottomColorProperty, b],
      [borderLeftColorProperty, l],
    ];
  },
});

export const borderTopLeftRadiusProperty = new CssProperty<View, number>({
  name: 'borderTopLeftRadius',
  cssName: 'border-top-left-radius',
  defaultValue: 0,
  valueConverter: parseStrictEdgeNumber,
  valueChanged: (target) => target._syncBackgroundInternal?.(SAB_BG_PART_BORDER_RADIUS),
});

export const borderTopRightRadiusProperty = new CssProperty<View, number>({
  name: 'borderTopRightRadius',
  cssName: 'border-top-right-radius',
  defaultValue: 0,
  valueConverter: parseStrictEdgeNumber,
  valueChanged: (target) => target._syncBackgroundInternal?.(SAB_BG_PART_BORDER_RADIUS),
});

export const borderBottomRightRadiusProperty = new CssProperty<View, number>({
  name: 'borderBottomRightRadius',
  cssName: 'border-bottom-right-radius',
  defaultValue: 0,
  valueConverter: parseStrictEdgeNumber,
  valueChanged: (target) => target._syncBackgroundInternal?.(SAB_BG_PART_BORDER_RADIUS),
});

export const borderBottomLeftRadiusProperty = new CssProperty<View, number>({
  name: 'borderBottomLeftRadius',
  cssName: 'border-bottom-left-radius',
  defaultValue: 0,
  valueConverter: parseStrictEdgeNumber,
  valueChanged: (target) => target._syncBackgroundInternal?.(SAB_BG_PART_BORDER_RADIUS),
});

export const borderRadiusProperty = new ShorthandProperty<View, string | number>({
  name: 'borderRadius',
  cssName: 'border-radius',
  subProperties: [
    borderTopLeftRadiusProperty,
    borderTopRightRadiusProperty,
    borderBottomRightRadiusProperty,
    borderBottomLeftRadiusProperty,
  ],
  fastApply(target, value, origin) {
    if (typeof value === 'number') {
      const n = parseStrictEdgeNumber(value);
      if (origin === 'css') {
        borderTopLeftRadiusProperty.setCssValue(target, n);
        borderTopRightRadiusProperty.setCssValue(target, n);
        borderBottomRightRadiusProperty.setCssValue(target, n);
        borderBottomLeftRadiusProperty.setCssValue(target, n);
      } else {
        borderTopLeftRadiusProperty._setFromShorthand(target, n, origin);
        borderTopRightRadiusProperty._setFromShorthand(target, n, origin);
        borderBottomRightRadiusProperty._setFromShorthand(target, n, origin);
        borderBottomLeftRadiusProperty._setFromShorthand(target, n, origin);
      }
      return true;
    }
    return false;
  },
  getter(this: View): string | number {
    if (
      this.borderTopLeftRadius === this.borderTopRightRadius &&
      this.borderTopLeftRadius === this.borderBottomRightRadius &&
      this.borderTopLeftRadius === this.borderBottomLeftRadius
    ) {
      return this.borderTopLeftRadius;
    }
    return `${this.borderTopLeftRadius} ${this.borderTopRightRadius} ${this.borderBottomRightRadius} ${this.borderBottomLeftRadius}`;
  },
  converter(value: string | number) {
    if (typeof value === 'number') {
      const n = parseStrictEdgeNumber(value);
      return [
        [borderTopLeftRadiusProperty, n],
        [borderTopRightRadiusProperty, n],
        [borderBottomRightRadiusProperty, n],
        [borderBottomLeftRadiusProperty, n],
      ];
    }
    const parts = String(value).trim().split(/[\s,]+/).filter(Boolean).map(parseStrictEdgeNumber);
    if (parts.length === 0) {
      throw new Error(`Invalid border-radius value: ${value}`);
    }
    const [tl, tr, br, bl] =
      parts.length === 1
        ? [parts[0]!, parts[0]!, parts[0]!, parts[0]!]
        : parts.length === 2
          ? [parts[0]!, parts[1]!, parts[0]!, parts[1]!]
          : parts.length === 3
            ? [parts[0]!, parts[1]!, parts[2]!, parts[1]!]
            : [parts[0]!, parts[1]!, parts[2]!, parts[3]!];
    return [
      [borderTopLeftRadiusProperty, tl],
      [borderTopRightRadiusProperty, tr],
      [borderBottomRightRadiusProperty, br],
      [borderBottomLeftRadiusProperty, bl],
    ];
  },
});

export const opacityProperty = new CoercibleProperty<View, number>({
  name: 'opacity',
  defaultValue: 1,
  valueConverter: (v) => {
    const parsed = Number.parseFloat(v);
    if (!Number.isFinite(parsed)) {
      throw new Error(`Invalid opacity value: ${v}`);
    }
    return parsed;
  },
  coerceValue: (_target, value) => {
    if (!Number.isFinite(value)) {
      return 1;
    }
    return Math.max(0, Math.min(1, value));
  },
});

export const visibilityProperty = new CssProperty<View, VisibilityValue>({
  name: 'visibility',
  cssName: 'visibility',
  defaultValue: 'visible',
  affectsLayout: true,
  valueConverter: (v) => CoreTypes.Visibility.parse(v) as VisibilityValue,
});

export const flexDirectionProperty = new CssProperty<View, FlexDirectionValue>({
  name: 'flexDirection',
  cssName: 'flex-direction',
  defaultValue: 'column',
  affectsLayout: true,
});

export const flexGrowProperty = new CssProperty<View, number>({
  name: 'flexGrow',
  cssName: 'flex-grow',
  defaultValue: 0,
  affectsLayout: true,
  valueConverter: (v) => Number.parseFloat(v),
});

export const flexShrinkProperty = new CssProperty<View, number>({
  name: 'flexShrink',
  cssName: 'flex-shrink',
  defaultValue: 1,
  affectsLayout: true,
  valueConverter: (v) => Number.parseFloat(v),
});

export const gapProperty = new CssProperty<View, number>({
  name: 'gap',
  cssName: 'gap',
  defaultValue: 0,
  affectsLayout: true,
  valueConverter: parseSingleEdgeNumber,
});

export const justifyContentProperty = new CssProperty<View, JustifyContentValue>({
  name: 'justifyContent',
  cssName: 'justify-content',
  defaultValue: 'flex-start',
  affectsLayout: true,
});

export const alignItemsProperty = new CssProperty<View, AlignItemsValue>({
  name: 'alignItems',
  cssName: 'align-items',
  defaultValue: 'stretch',
  affectsLayout: true,
});

export const flexWrapProperty = new CssProperty<View, FlexWrapValue>({
  name: 'flexWrap',
  cssName: 'flex-wrap',
  defaultValue: 'nowrap',
  affectsLayout: true,
});

export const flexBasisProperty = new CssProperty<View, LengthValue>({
  name: 'flexBasis',
  cssName: 'flex-basis',
  defaultValue: 'auto',
  affectsLayout: true,
});

export const alignSelfProperty = new CssProperty<View, AlignSelfValue>({
  name: 'alignSelf',
  cssName: 'align-self',
  defaultValue: 'auto',
  affectsLayout: true,
});

export const alignContentProperty = new CssProperty<View, AlignContentValue>({
  name: 'alignContent',
  cssName: 'align-content',
  defaultValue: 'stretch',
  affectsLayout: true,
});

export const orderProperty = new CssProperty<View, number>({
  name: 'order',
  cssName: 'order',
  defaultValue: 0,
  affectsLayout: true,
  valueConverter: (v) => {
    const parsed = Number.parseInt(v, 10);
    return Number.isFinite(parsed) ? parsed : 0;
  },
  valueChanged: (target) => {
    target.parent?._onChildLayoutPropChanged(target, 'order');
  },
});

export const rowGapProperty = new CssProperty<View, number>({
  name: 'rowGap',
  cssName: 'row-gap',
  defaultValue: 0,
  affectsLayout: true,
  valueConverter: parseSingleEdgeNumber,
});

export const columnGapProperty = new CssProperty<View, number>({
  name: 'columnGap',
  cssName: 'column-gap',
  defaultValue: 0,
  affectsLayout: true,
  valueConverter: parseSingleEdgeNumber,
});

export const horizontalAlignmentProperty = new CssProperty<View, HorizontalAlignmentValue>({
  name: 'horizontalAlignment',
  cssName: 'horizontal-align',
  defaultValue: 'stretch',
  affectsLayout: true,
});

export const verticalAlignmentProperty = new CssProperty<View, VerticalAlignmentValue>({
  name: 'verticalAlignment',
  cssName: 'vertical-align',
  defaultValue: 'stretch',
  affectsLayout: true,
});

export const colorProperty = new InheritedCssProperty<
  View,
  string | number | CssColorLike | undefined
>({
  name: 'color',
  cssName: 'color',
  defaultValue: undefined,
  equalityComparer: colorsEqual,
  valueConverter: validateColorOrThrow,
});

export const fontSizeProperty = new InheritedCssProperty<View, number>({
  name: 'fontSize',
  cssName: 'font-size',
  defaultValue: 14,
  affectsLayout: true,
  valueConverter: (v) => {
    const parsed = Number.parseFloat(v.trim().replace(/(dip|px|dp|pt)$/, ''));
    if (!Number.isFinite(parsed)) {
      throw new Error(`Invalid font-size value: ${v}`);
    }
    return parsed;
  },
  valueChanged: (target) => target._syncFontInternal?.(),
});

export const fontFamilyProperty = new InheritedCssProperty<View, string | undefined>({
  name: 'fontFamily',
  cssName: 'font-family',
  defaultValue: undefined,
  valueChanged: (target) => target._syncFontInternal?.(),
});

export const fontWeightProperty = new InheritedCssProperty<View, string | number>({
  name: 'fontWeight',
  cssName: 'font-weight',
  defaultValue: 'normal',
  valueConverter: (v) => FontWeight.parse(v),
  valueChanged: (target) => target._syncFontInternal?.(),
});

export const fontStyleProperty = new InheritedCssProperty<View, string>({
  name: 'fontStyle',
  cssName: 'font-style',
  defaultValue: 'normal',
  valueConverter: (v) => FontStyle.parse(v),
  valueChanged: (target) => target._syncFontInternal?.(),
});

export const fontProperty = new ShorthandProperty<View, string>({
  name: 'font',
  cssName: 'font',
  subProperties: [fontFamilyProperty, fontSizeProperty, fontStyleProperty, fontWeightProperty],
  getter(this: View): string {
    return `${this.fontStyle} ${this.fontWeight} ${this.fontSize} ${this.fontFamily ?? ''}`.trim();
  },
  converter(value: string) {
    const parsed = parseFont(String(value));
    const entries: Array<[Property<any, any>, any]> = [];
    if (parsed.fontSize !== undefined) {
      const size = Number.parseFloat(parsed.fontSize.replace(/(dip|px|dp|pt)$/, ''));
      if (!Number.isFinite(size)) {
        throw new Error(`Invalid font value: ${value}`);
      }
      entries.push([fontSizeProperty, size]);
    }
    if (parsed.fontFamily !== undefined) {
      entries.push([fontFamilyProperty, parsed.fontFamily]);
    }
    if (parsed.fontStyle !== undefined) {
      entries.push([fontStyleProperty, parsed.fontStyle]);
    }
    if (parsed.fontWeight !== undefined) {
      entries.push([fontWeightProperty, parsed.fontWeight]);
    }
    if (entries.length === 0) {
      throw new Error(`Invalid font value: ${value}`);
    }
    return entries;
  },
});

export const textAlignmentProperty = new InheritedCssProperty<View, TextAlignmentValue>({
  name: 'textAlignment',
  cssName: 'text-align',
  defaultValue: 'initial',
  valueConverter: (v) => {
    const lower = v.trim().toLowerCase();
    if (lower === 'initial') return 'initial';
    return CoreTypes.TextAlignment.parse(v) as TextAlignmentValue;
  },
});

export const textDecorationProperty = new CssProperty<View, string>({
  name: 'textDecoration',
  cssName: 'text-decoration',
  defaultValue: 'none',
});

export const textTransformProperty = new CssProperty<View, string>({
  name: 'textTransform',
  cssName: 'text-transform',
  defaultValue: 'initial',
});

export const whiteSpaceProperty = new CssProperty<View, string>({
  name: 'whiteSpace',
  cssName: 'white-space',
  defaultValue: 'normal',
});

export const textOverflowProperty = new CssProperty<View, string>({
  name: 'textOverflow',
  cssName: 'text-overflow',
  defaultValue: 'clip',
});

export const letterSpacingProperty = new CssProperty<View, number>({
  name: 'letterSpacing',
  cssName: 'letter-spacing',
  defaultValue: 0,
  valueConverter: (v) => {
    const parsed = Number.parseFloat(v);
    return Number.isFinite(parsed) ? parsed : 0;
  },
});

export const lineHeightProperty = new CssProperty<View, number>({
  name: 'lineHeight',
  cssName: 'line-height',
  defaultValue: 0,
  valueConverter: (v) => {
    const parsed = Number.parseFloat(v);
    return Number.isFinite(parsed) ? parsed : 0;
  },
});

export const clipPathProperty = new CssProperty<View, string | undefined>({
  name: 'clipPath',
  cssName: 'clip-path',
  defaultValue: undefined,
});

export const zIndexProperty = new CssProperty<View, number>({
  name: 'zIndex',
  cssName: 'z-index',
  defaultValue: 0,
  valueConverter: (v) => Number.parseFloat(v) || 0,
});

export const boxShadowProperty = new CssProperty<View, string | undefined>({
  name: 'boxShadow',
  cssName: 'box-shadow',
  defaultValue: undefined,
});

export const directionProperty = new CssProperty<View, string | undefined>({
  name: 'direction',
  cssName: 'direction',
  defaultValue: undefined,
});

export const cornerShapeProperty = new CssProperty<View, CoreTypes.CornerShapeType | undefined>({
  name: 'cornerShape',
  cssName: 'corner-shape',
  defaultValue: undefined,
  valueConverter: (v) => CoreTypes.CornerShape.parse(v),
});

export const iosCornerShapeProperty = new CssProperty<View, CoreTypes.IosCornerShapeType | undefined>({
  name: 'iosCornerShape',
  cssName: '-ios-corner-shape',
  defaultValue: undefined,
  valueConverter: (v) => CoreTypes.IosCornerShape.parse(v),
});

export const translateXProperty = new CssProperty<View, number>({
  name: 'translateX',
  cssName: 'translate-x',
  defaultValue: 0,
  valueConverter: (v) => Number.parseFloat(v) || 0,
});

export const translateYProperty = new CssProperty<View, number>({
  name: 'translateY',
  cssName: 'translate-y',
  defaultValue: 0,
  valueConverter: (v) => Number.parseFloat(v) || 0,
});

export const scaleXProperty = new CssProperty<View, number>({
  name: 'scaleX',
  cssName: 'scale-x',
  defaultValue: 1,
  valueConverter: (v) => {
    const n = Number.parseFloat(v);
    return Number.isFinite(n) ? n : 1;
  },
});

export const scaleYProperty = new CssProperty<View, number>({
  name: 'scaleY',
  cssName: 'scale-y',
  defaultValue: 1,
  valueConverter: (v) => {
    const n = Number.parseFloat(v);
    return Number.isFinite(n) ? n : 1;
  },
});

export const rotateProperty = new CssProperty<View, number>({
  name: 'rotate',
  cssName: 'rotate',
  defaultValue: 0,
  valueConverter: (v) => Number.parseFloat(v) || 0,
});

export const rotateXProperty = new CssProperty<View, number>({
  name: 'rotateX',
  cssName: 'rotate-x',
  defaultValue: 0,
  valueConverter: (v) => Number.parseFloat(v) || 0,
});

export const rotateYProperty = new CssProperty<View, number>({
  name: 'rotateY',
  cssName: 'rotate-y',
  defaultValue: 0,
  valueConverter: (v) => Number.parseFloat(v) || 0,
});

export const originXProperty = new CssProperty<View, number>({
  name: 'originX',
  cssName: 'origin-x',
  defaultValue: 0.5,
  valueConverter: (v) => {
    const n = Number.parseFloat(v);
    return Number.isFinite(n) ? n : 0.5;
  },
});

export const originYProperty = new CssProperty<View, number>({
  name: 'originY',
  cssName: 'origin-y',
  defaultValue: 0.5,
  valueConverter: (v) => {
    const n = Number.parseFloat(v);
    return Number.isFinite(n) ? n : 0.5;
  },
});

export const androidElevationProperty = new CssProperty<View, number>({
  name: 'androidElevation',
  cssName: 'android-elevation',
  defaultValue: 0,
  valueConverter: (v) => {
    const n = Number.parseFloat(v);
    return Number.isFinite(n) && n > 0 ? n : 0;
  },
});

export const clipToOutlineProperty = new Property<View, boolean>({
  name: 'clipToOutline',
  defaultValue: false,
  valueConverter: booleanConverter,
});

export const isEnabledProperty = new Property<View, boolean>({
  name: 'isEnabled',
  defaultValue: true,
  valueConverter: booleanConverter,
  valueChanged(target, _oldValue, newValue) {
    if (!newValue) {
      target.addPseudoClass('disabled');
    } else {
      target.deletePseudoClass('disabled');
    }
  },
});

export const accessibilityLabelProperty = new Property<View, string | undefined>({
  name: 'accessibilityLabel',
  defaultValue: undefined,
});

export const accessibilityRoleProperty = new Property<View, string | undefined>({
  name: 'accessibilityRole',
  defaultValue: undefined,
});

export const testIDProperty = new Property<View, string | undefined>({
  name: 'testID',
  defaultValue: undefined,
});

export const isUserInteractionEnabledProperty = new Property<View, boolean>({
  name: 'isUserInteractionEnabled',
  defaultValue: true,
  valueConverter: booleanConverter,
});

export const automationTextProperty = new Property<View, string | undefined>({
  name: 'automationText',
  defaultValue: undefined,
});

function parseNonNegativeInt(v: string | number): number {
  const parsed = typeof v === 'number' ? Math.floor(v) : Number.parseInt(v, 10);
  return Number.isFinite(parsed) && parsed >= 0 ? parsed : 0;
}

function parsePositiveInt(v: string | number): number {
  const parsed = typeof v === 'number' ? Math.floor(v) : Number.parseInt(v, 10);
  return Number.isFinite(parsed) && parsed >= 1 ? parsed : 1;
}

export const rowProperty = new Property<View, number>({
  name: 'row',
  defaultValue: 0,
  affectsLayout: true,
  valueConverter: parseNonNegativeInt,
  valueChanged: (target) => target.parent?._onChildLayoutPropChanged(target),
});

export const columnProperty = new Property<View, number>({
  name: 'col',
  defaultValue: 0,
  affectsLayout: true,
  valueConverter: parseNonNegativeInt,
  valueChanged: (target) => target.parent?._onChildLayoutPropChanged(target),
});

export const rowSpanProperty = new Property<View, number>({
  name: 'rowSpan',
  defaultValue: 1,
  affectsLayout: true,
  valueConverter: parsePositiveInt,
  valueChanged: (target) => target.parent?._onChildLayoutPropChanged(target),
});

export const columnSpanProperty = new Property<View, number>({
  name: 'colSpan',
  defaultValue: 1,
  affectsLayout: true,
  valueConverter: parsePositiveInt,
  valueChanged: (target) => target.parent?._onChildLayoutPropChanged(target),
});

export const dockProperty = new Property<View, DockValue>({
  name: 'dock',
  defaultValue: 'left',
  affectsLayout: true,
  valueConverter: (v) => {
    const normalized = String(v).trim().toLowerCase();
    if (
      normalized === 'left' ||
      normalized === 'top' ||
      normalized === 'right' ||
      normalized === 'bottom'
    ) {
      return normalized;
    }
    throw new Error(`Invalid dock value: ${String(v)}`);
  },
  valueChanged: (target) => target.parent?._onChildLayoutPropChanged(target),
});

export const leftProperty = new CssProperty<View, number>({
  name: 'left',
  cssName: 'left',
  defaultValue: 0,
  affectsLayout: true,
  valueConverter: parseSingleEdgeNumber,
  valueChanged: (target) => target.parent?._onChildLayoutPropChanged(target),
});

export const topProperty = new CssProperty<View, number>({
  name: 'top',
  cssName: 'top',
  defaultValue: 0,
  affectsLayout: true,
  valueConverter: parseSingleEdgeNumber,
  valueChanged: (target) => target.parent?._onChildLayoutPropChanged(target),
});

export class View extends ViewBase {
  [key: symbol]: any;
  declare width: LengthValue;
  declare height: LengthValue;
  declare minWidth: LengthValue;
  declare minHeight: LengthValue;
  declare maxWidth: LengthValue;
  declare maxHeight: LengthValue;
  declare margin: any;
  declare marginTop: any;
  declare marginRight: any;
  declare marginBottom: any;
  declare marginLeft: any;
  declare padding: string | number;
  declare paddingTop: number;
  declare paddingRight: number;
  declare paddingBottom: number;
  declare paddingLeft: number;
  declare backgroundColor: string | number | CssColorLike | undefined;
  declare backgroundImage: any;
  declare backgroundRepeat: string;
  declare backgroundSize: string;
  declare backgroundPosition: string;
  declare background: string;
  declare borderTopWidth: number;
  declare borderRightWidth: number;
  declare borderBottomWidth: number;
  declare borderLeftWidth: number;
  declare borderWidth: string | number;
  declare borderTopColor: string | number | CssColorLike | undefined;
  declare borderRightColor: string | number | CssColorLike | undefined;
  declare borderBottomColor: string | number | CssColorLike | undefined;
  declare borderLeftColor: string | number | CssColorLike | undefined;
  declare borderColor: string | number | CssColorLike | undefined;
  declare borderTopLeftRadius: number;
  declare borderTopRightRadius: number;
  declare borderBottomRightRadius: number;
  declare borderBottomLeftRadius: number;
  declare borderRadius: string | number;
  declare opacity: number;
  declare visibility: VisibilityValue;
  declare flexDirection: FlexDirectionValue;
  declare flexWrap: FlexWrapValue;
  declare flexGrow: number;
  declare flexShrink: number;
  declare flexBasis: LengthValue;
  declare gap: number;
  declare rowGap: number;
  declare columnGap: number;
  declare justifyContent: JustifyContentValue;
  declare alignItems: AlignItemsValue;
  declare alignSelf: AlignSelfValue;
  declare alignContent: AlignContentValue;
  declare order: number;
  declare horizontalAlignment: HorizontalAlignmentValue;
  declare verticalAlignment: VerticalAlignmentValue;
  declare color: string | number | CssColorLike | undefined;
  declare fontSize: number;
  declare fontFamily: string | undefined;
  declare fontWeight: string | number;
  declare fontStyle: string;
  declare font: string;
  declare textAlignment: TextAlignmentValue;
  declare textDecoration: string;
  declare textTransform: string;
  declare whiteSpace: string;
  declare textOverflow: string;
  declare letterSpacing: number;
  declare lineHeight: number;
  declare clipPath: string | undefined;
  declare zIndex: number;
  declare boxShadow: string | undefined;
  declare direction: string | undefined;
  declare cornerShape: CoreTypes.CornerShapeType | undefined;
  declare iosCornerShape: CoreTypes.IosCornerShapeType | undefined;
  declare translateX: number;
  declare translateY: number;
  declare scaleX: number;
  declare scaleY: number;
  declare rotate: number;
  declare rotateX: number;
  declare rotateY: number;
  declare androidElevation: number;
  declare clipToOutline: boolean;
  declare isEnabled: boolean;
  declare isUserInteractionEnabled: boolean;
  declare automationText: string | undefined;
  declare row: number;
  declare col: number;
  declare rowSpan: number;
  declare colSpan: number;
  declare dock: DockValue;
  declare left: number;
  declare top: number;

  get isCollapsed(): boolean {
    const vis = (this.visibility ?? 'visible').trim().toLowerCase();
    return vis === 'collapse' || vis === 'collapsed';
  }

  get column(): number {
    return this.col;
  }

  set column(value: number) {
    this.col = value;
  }

  get columnSpan(): number {
    return this.colSpan;
  }

  set columnSpan(value: number) {
    this.colSpan = value;
  }

  // Lean own fields for active Android mount/style state; headless-only fields default on `View.prototype`.
  private _internalSyncFlags = 0;
  private _isBatchSyncingAndroidMount = false;
  private _androidBatchFlags = 0;
  private _androidBgDrawable: unknown = undefined;
  private _sabBgDirtyParts = 0;

  declare effectiveMinWidth: number;
  declare effectiveMinHeight: number;
  declare effectiveMaxWidth: number;
  declare effectiveMaxHeight: number;
  declare effectiveWidth: number;
  declare effectiveHeight: number;
  declare effectivePaddingTop: number;
  declare effectivePaddingRight: number;
  declare effectivePaddingBottom: number;
  declare effectivePaddingLeft: number;
  declare effectiveMarginTop: number;
  declare effectiveMarginRight: number;
  declare effectiveMarginBottom: number;
  declare effectiveMarginLeft: number;
  declare effectiveBorderTopWidth: number;
  declare effectiveBorderRightWidth: number;
  declare effectiveBorderBottomWidth: number;
  declare effectiveBorderLeftWidth: number;

  declare _currentWidthMeasureSpec: number;
  declare _currentHeightMeasureSpec: number;

  declare private _isLayoutValid: boolean;
  declare private _isRaisingLayoutChanged: boolean;
  declare private _isFlushingHeadlessLayout: boolean;
  declare private _isMeasuredInCurrentPass: boolean;

  declare private _measuredWidth: number;
  declare private _measuredHeight: number;
  declare private _layoutX: number;
  declare private _layoutY: number;
  declare private _oldLeft: number;
  declare private _oldTop: number;
  declare private _oldRight: number;
  declare private _oldBottom: number;
  declare private _lastWindowX: number;
  declare private _lastWindowY: number;
  declare private _hasBeenLaidOut: boolean;
  declare private _intrinsicMeasure:
    | ((availW: number, availH: number) => { width: number; height: number })
    | undefined;

  get isLayoutValid(): boolean {
    if (this.kernelHost === null && this._sabNodeId !== 0 && this._sabSession !== null) {
      if (!this._sabHosted && this._nativeView === undefined) {
        const runtimeValid = this._sabSession.isLayoutValid(this._sabNodeId);
        if (runtimeValid !== null) {
          return runtimeValid;
        }
        return this._isLayoutValid;
      }
      this._sabSession.flushIfPending();
      const native = this._nativeView as
        | { isLayoutRequested?: () => boolean; isLaidOut?: () => boolean }
        | undefined;
      if (native && typeof native.isLayoutRequested === 'function') {
        const laidOut = typeof native.isLaidOut === 'function' ? Boolean(native.isLaidOut()) : true;
        return laidOut && !native.isLayoutRequested();
      }
      return this._isLayoutValid;
    }
    const native = this._nativeView as
      | { isLayoutRequested?: () => boolean; isLaidOut?: () => boolean }
      | undefined;
    if (this.kernelHost === null && native && typeof native.isLayoutRequested === 'function') {
      const laidOut = typeof native.isLaidOut === 'function' ? Boolean(native.isLaidOut()) : true;
      return laidOut && !native.isLayoutRequested();
    }
    if (
      !this._isLayoutValid &&
      !this._isRaisingLayoutChanged &&
      this._isHeadlessTree() &&
      this.parent != null &&
      (this._isAddedToNativeVisualTree || this.isLoaded || this._getHeadlessRoot().isLoaded)
    ) {
      this._flushHeadlessLayoutRoot();
    }
    return this._isLayoutValid;
  }

  set isLayoutValid(value: boolean) {
    this._isLayoutValid = value;
  }

  private _isHeadlessTree(): boolean {
    if (this.kernelHost !== null || this._sabNodeId !== 0 || isHostableNativeView(this._nativeView)) {
      return false;
    }
    const root = this._getHeadlessRoot();
    return root._sabNodeId === 0 && !isHostableNativeView(root._nativeView);
  }

  private _getHeadlessRoot(): View {
    let root: View = this;
    while (root.parent instanceof View) {
      root = root.parent;
    }
    return root;
  }

  private static _subtreeHasLayoutChangedListeners(root: ViewBase): boolean {
    if (root.hasListeners(ViewBase.layoutChangedEvent)) {
      return true;
    }
    let found = false;
    root.eachChild((child) => {
      if (View._subtreeHasLayoutChangedListeners(child)) {
        found = true;
        return false;
      }
      return true;
    });
    return found;
  }

  private _flushHeadlessLayoutRoot(): void {
    const root = this._getHeadlessRoot();
    if (root._isFlushingHeadlessLayout) {
      return;
    }
    root._isFlushingHeadlessLayout = true;
    try {
      const vpW = DEFAULT_HEADLESS_VIEWPORT_WIDTH;
      const vpH = DEFAULT_HEADLESS_VIEWPORT_HEIGHT;
      const wSpec = makeMeasureSpec(vpW, MEASURE_EXACTLY);
      const hSpec = makeMeasureSpec(vpH, MEASURE_EXACTLY);
      root._updateEffectiveLayoutValues(vpW, MEASURE_EXACTLY, vpH, MEASURE_EXACTLY);
      root.measure(wSpec, hSpec);
      root.layout(0, 0, vpW, vpH);
    } finally {
      root._isFlushingHeadlessLayout = false;
    }
  }

  private _maybeFlushOnLayoutChangedListener(eventName: unknown): void {
    if (eventName === ViewBase.layoutChangedEvent) {
      everAddedLayoutChangedListener = true;
      if (
        this._isHeadlessTree() &&
        !this._isLayoutValid &&
        (this.isLoaded || this._getHeadlessRoot().isLoaded)
      ) {
        this._flushHeadlessLayoutRoot();
      }
    }
  }

  override on<T extends EventData = EventData>(
    eventName: string,
    callback: (data: T) => void,
    thisArg?: unknown,
  ): void {
    super.on(eventName, callback, thisArg);
    this._maybeFlushOnLayoutChangedListener(eventName);
  }

  override once<T extends EventData = EventData>(
    eventName: string,
    callback: (data: T) => void,
    thisArg?: unknown,
  ): void {
    super.once(eventName, callback, thisArg);
    this._maybeFlushOnLayoutChangedListener(eventName);
  }

  override addEventListener<T extends EventData = EventData>(
    eventName: string,
    callback: (data: T) => void,
    thisArg?: unknown,
    once?: boolean,
  ): void {
    super.addEventListener(eventName, callback, thisArg, once);
    this._maybeFlushOnLayoutChangedListener(eventName);
  }

  override onLoaded(): void {
    super.onLoaded();
    if (
      everAddedLayoutChangedListener &&
      this._isHeadlessTree() &&
      !this._isLayoutValid &&
      View._subtreeHasLayoutChangedListeners(this._getHeadlessRoot())
    ) {
      this._flushHeadlessLayoutRoot();
    }
  }

  _flushHeadlessIfListening(): void {
    if (
      everAddedLayoutChangedListener &&
      !this._isLayoutValid &&
      this._suspendNativeUpdatesCount === 0 &&
      this._isHeadlessTree()
    ) {
      const root = this._getHeadlessRoot();
      if (
        root.isLoaded &&
        !root._isFlushingHeadlessLayout &&
        View._subtreeHasLayoutChangedListeners(root)
      ) {
        this._flushHeadlessLayoutRoot();
      }
    }
  }

  override requestLayout(): void {
    if (this._isLayoutValid) {
      this._isLayoutValid = false;
    }
    if (this._isMeasuredInCurrentPass) {
      this._isMeasuredInCurrentPass = false;
    }
    const isPureSab = this._sabNodeId !== 0 && !this._sabHosted;
    let nativeLayoutRequested = false;
    if (this.kernelHost === null) {
      if (isPureSab) {
        // Pure-SAB view: during `affectsLayout` property writes, setup, or child structural
        // add/remove mutations, the queued SAB commands (`LAYOUT_SET_*`, `APPEND_CHILD`,
        // `INSERT_BEFORE`, `REMOVE_CHILD`) already trigger native `requestLayout()` once per
        // coalesced batch. Only forward explicit standalone `view.requestLayout()` calls so
        // Android invalidates layout validity without per-mutation JNI/flush churn.
        if (
          !isInsidePropertyLayoutWrite() &&
          this._suspendNativeUpdatesCount === 0 &&
          activeSetupDepth === 0 &&
          activeStructuralMutationDepth === 0 &&
          this._sabSession !== null
        ) {
          if (!this._sabSession.requestNodeLayout(this._sabNodeId) && this._nativeView !== undefined) {
            const native = this._nativeView as { requestLayout?: () => void };
            if (typeof native.requestLayout === 'function') {
              native.requestLayout();
            }
          }
        }
        nativeLayoutRequested = true;
      } else if (this._sabNodeId !== 0) {
        if (this._suspendNativeUpdatesCount === 0 && activeSetupDepth === 0 && this._nativeView !== undefined) {
          const native = this._nativeView as { requestLayout?: () => void };
          if (typeof native.requestLayout === 'function') {
            native.requestLayout();
            nativeLayoutRequested = true;
          }
        }
      } else if (this._suspendNativeUpdatesCount > 0) {
        if (this._nativeView !== undefined) {
          this._androidBatchFlags |= ANDROID_BATCH_REQUEST_LAYOUT;
        }
      } else {
        const native = this._nativeView as { requestLayout?: () => void } | undefined;
        if (native !== undefined && typeof native.requestLayout === 'function') {
          native.requestLayout();
          nativeLayoutRequested = true;
        }
      }
    }
    const shouldBubbleNativeRequest =
      !isPureSab &&
      !nativeLayoutRequested &&
      this.kernelHost === null &&
      this._sabNodeId !== 0 &&
      this._suspendNativeUpdatesCount === 0 &&
      activeSetupDepth === 0;
    let cursor = this.parent;
    while (cursor instanceof View) {
      const isProxy = cursor._sabNodeId === 0 && !cursor._hasNativeView;
      if (shouldBubbleNativeRequest && !nativeLayoutRequested && cursor._nativeView !== undefined) {
        const native = cursor._nativeView as { requestLayout?: () => void };
        if (typeof native.requestLayout === 'function') {
          native.requestLayout();
          nativeLayoutRequested = true;
        }
      }
      if (
        !isProxy &&
        (!shouldBubbleNativeRequest || nativeLayoutRequested) &&
        !cursor._isLayoutValid &&
        !cursor._isMeasuredInCurrentPass
      ) {
        break;
      }
      cursor._isLayoutValid = false;
      cursor._isMeasuredInCurrentPass = false;
      cursor = cursor.parent;
    }
    if (this.kernelHost !== null && this.nodeId !== 0) {
      this.kernelHost.markDirty(this.nodeId);
    }
  }

  override disposeNativeView(): void {
    this._isBatchSyncingAndroidMount = false;
    this._androidBatchFlags = 0;
    this._androidBgDrawable = undefined;
    this._sabBgDirtyParts = 0;
    super.disposeNativeView();
  }

  protected override _beginAndroidMountBatch(): void {
    this._isBatchSyncingAndroidMount = true;
    this._androidBatchFlags &= ~(
      ANDROID_BATCH_PADDING_DIRTY |
      ANDROID_BATCH_BG_DIRTY |
      ANDROID_BATCH_LP_DIRTY |
      ANDROID_BATCH_DEFER_LP |
      ANDROID_BATCH_MARGIN_DIRTY
    );
  }

  protected override _endAndroidMountBatch(): void {
    this._isBatchSyncingAndroidMount = false;
    const flags = this._androidBatchFlags;
    if (
      (flags &
        (ANDROID_BATCH_PADDING_DIRTY | ANDROID_BATCH_BG_DIRTY | ANDROID_BATCH_MARGIN_DIRTY)) ===
      0
    ) {
      return;
    }
    if ((flags & ANDROID_BATCH_MARGIN_DIRTY) !== 0) {
      this._androidBatchFlags &= ~ANDROID_BATCH_MARGIN_DIRTY;
      this._syncSabMargins();
    }
    if ((flags & ANDROID_BATCH_PADDING_DIRTY) !== 0) {
      this._androidBatchFlags &= ~ANDROID_BATCH_PADDING_DIRTY;
      this._syncAndroidPadding();
    }
    if ((flags & ANDROID_BATCH_BG_DIRTY) !== 0) {
      this._androidBatchFlags &= ~ANDROID_BATCH_BG_DIRTY;
      this._syncAndroidBackground();
    }
  }

  protected override _beginAndroidResumeBatch(): boolean {
    if (this.kernelHost !== null || this._isBatchSyncingAndroidMount) {
      return false;
    }
    this._isBatchSyncingAndroidMount = true;
    this._androidBatchFlags =
      (this._androidBatchFlags &
        ~(
          ANDROID_BATCH_PADDING_DIRTY |
          ANDROID_BATCH_BG_DIRTY |
          ANDROID_BATCH_LP_DIRTY |
          ANDROID_BATCH_MARGIN_DIRTY
        )) |
      ANDROID_BATCH_DEFER_LP;
    return true;
  }

  protected override _endAndroidResumeBatch(): void {
    this._isBatchSyncingAndroidMount = false;
    const flags = this._androidBatchFlags;
    this._androidBatchFlags =
      flags &
      ~(
        ANDROID_BATCH_PADDING_DIRTY |
        ANDROID_BATCH_BG_DIRTY |
        ANDROID_BATCH_LP_DIRTY |
        ANDROID_BATCH_DEFER_LP |
        ANDROID_BATCH_REQUEST_LAYOUT |
        ANDROID_BATCH_MARGIN_DIRTY
      );
    let triggeredNativeLayout = false;
    if ((flags & ANDROID_BATCH_MARGIN_DIRTY) !== 0) {
      this._syncSabMargins();
      triggeredNativeLayout = true;
    }
    if ((flags & ANDROID_BATCH_PADDING_DIRTY) !== 0) {
      this._syncAndroidPadding();
      triggeredNativeLayout = true;
    }
    if ((flags & ANDROID_BATCH_BG_DIRTY) !== 0) {
      this._syncAndroidBackground();
    }
    if ((flags & ANDROID_BATCH_LP_DIRTY) !== 0) {
      this._syncSelfToAndroidParent();
      triggeredNativeLayout = true;
    }
    if ((flags & ANDROID_BATCH_REQUEST_LAYOUT) !== 0 && !triggeredNativeLayout) {
      if (this._sabNodeId !== 0 && this._sabSession !== null) {
        if (activeSetupDepth === 0) {
          this._sabSession.markDirty(this._sabNodeId);
        }
      } else {
        const native = this._nativeView as { requestLayout?: () => void } | undefined;
        if (native !== undefined && typeof native.requestLayout === 'function') {
          native.requestLayout();
        }
      }
    }
  }

  _redrawNativeBackground(value?: unknown): void {
    if (value && typeof value === 'object' && 'color' in value) {
      const snap = value as BackgroundInternalSnapshot;
      this._syncAndroidBackground(colorToPrimitive(snap.color));
      return;
    }
    this._syncAndroidBackground();
  }

  /** @internal Lazily materialize a `BackgroundInternalSnapshot` only when observed or read. */
  _buildBackgroundInternalSnapshot(): BackgroundInternalSnapshot {
    const useColorObj = hasExternalColorConstructor();
    const toSnapColor = (
      raw: string | number | CssColorLike | undefined,
    ): string | number | CssColorLike | undefined => {
      if (raw === undefined || raw === null || raw === '') return undefined;
      if (!useColorObj) return colorToPrimitive(raw);
      try {
        return parseCssColorValue(raw);
      } catch {
        return colorToPrimitive(raw);
      }
    };
    const withColor = function (
      this: BackgroundInternalSnapshot,
      nextColor: unknown,
    ): BackgroundInternalSnapshot {
      const clone: BackgroundInternalSnapshot = {
        ...this,
        color: nextColor as string | number | CssColorLike | undefined,
      };
      Object.defineProperty(clone, 'withColor', {
        value: withColor,
        enumerable: false,
        configurable: true,
      });
      return clone;
    };
    const density = useColorObj ? this._getAndroidDensity() : 1;
    const snap: BackgroundInternalSnapshot = {
      color: toSnapColor(this.backgroundColor),
      image: this.backgroundImage,
      repeat: this.backgroundRepeat,
      position: this.backgroundPosition,
      size: this.backgroundSize,
      borderTopWidth: this.borderTopWidth * density,
      borderRightWidth: this.borderRightWidth * density,
      borderBottomWidth: this.borderBottomWidth * density,
      borderLeftWidth: this.borderLeftWidth * density,
      borderTopColor: toSnapColor(this.borderTopColor),
      borderRightColor: toSnapColor(this.borderRightColor),
      borderBottomColor: toSnapColor(this.borderBottomColor),
      borderLeftColor: toSnapColor(this.borderLeftColor),
      borderTopLeftRadius: this.borderTopLeftRadius * density,
      borderTopRightRadius: this.borderTopRightRadius * density,
      borderBottomRightRadius: this.borderBottomRightRadius * density,
      borderBottomLeftRadius: this.borderBottomLeftRadius * density,
    };
    Object.defineProperty(snap, 'withColor', {
      value: withColor,
      enumerable: false,
      configurable: true,
    });
    return snap;
  }

  /** @internal Lazily materialize a `FontInternalSnapshot` (or `Font` on native hosts) only when observed or read. */
  _buildFontInternalSnapshot(): FontInternalSnapshot {
    if (hasExternalColorConstructor()) {
      return new Font(
        this.fontFamily as string,
        this.fontSize as number,
        this.fontStyle as any,
        this.fontWeight as any,
      );
    }
    return {
      fontFamily: this.fontFamily,
      fontSize: this.fontSize,
      fontStyle: this.fontStyle,
      fontWeight: this.fontWeight,
    };
  }

  protected _flushBackgroundInternal(): void {
    this._internalSyncFlags &= ~INTERNAL_BG_DIRTY;
    if (!this._hasNativeView) {
      return;
    }
    const setNative = this[backgroundInternalProperty.setNative];
    const isDefaultHandler =
      setNative === View.prototype[backgroundInternalProperty.setNative] &&
      this._redrawNativeBackground === View.prototype._redrawNativeBackground;
    let snap: BackgroundInternalSnapshot | undefined;
    if (isDefaultHandler) {
      if (this.kernelHost === null) {
        this._syncAndroidBackground();
      }
    } else if (typeof setNative === 'function') {
      const getDefaultFn = this[backgroundInternalProperty.getDefault] as
        | (() => unknown)
        | undefined;
      if (
        typeof getDefaultFn === 'function' &&
        !(backgroundInternalProperty.defaultValueKey in this)
      ) {
        this[backgroundInternalProperty.defaultValueKey] = getDefaultFn.call(this);
      }
      snap = this._buildBackgroundInternalSnapshot();
      setNative.call(this, snap);
    }
    const notifySelf = this.hasListeners('backgroundInternalChange');
    const styleObj = this._style;
    const notifyStyle =
      styleObj !== undefined &&
      !styleObj._isForwardingFromStyle &&
      styleObj.hasListeners('backgroundInternalChange');
    if (notifySelf || notifyStyle) {
      if (snap === undefined) {
        snap = this._buildBackgroundInternalSnapshot();
      }
      if (notifySelf) {
        this.notify<PropertyChangeData>({
          object: this,
          eventName: 'backgroundInternalChange',
          propertyName: 'backgroundInternal',
          value: snap,
          oldValue: undefined,
          origin: 'script',
        });
      }
      if (notifyStyle && styleObj !== undefined) {
        styleObj.notify<PropertyChangeData>({
          object: styleObj,
          eventName: 'backgroundInternalChange',
          propertyName: 'backgroundInternal',
          value: snap,
          oldValue: undefined,
          origin: 'script',
        });
      }
    }
  }

  protected _flushFontInternal(): void {
    this._internalSyncFlags &= ~INTERNAL_FONT_DIRTY;
    if (!this._hasNativeView) {
      return;
    }
    const setNative = this[fontInternalProperty.setNative];
    const hasOverride =
      typeof setNative === 'function' &&
      setNative !== View.prototype[fontInternalProperty.setNative];
    let snap: FontInternalSnapshot | undefined;
    if (hasOverride) {
      const getDefaultFn = this[fontInternalProperty.getDefault] as (() => unknown) | undefined;
      if (typeof getDefaultFn === 'function' && !(fontInternalProperty.defaultValueKey in this)) {
        this[fontInternalProperty.defaultValueKey] = getDefaultFn.call(this);
      }
      snap = this._buildFontInternalSnapshot();
      setNative.call(this, snap);
    }
    const notifySelf = this.hasListeners('fontInternalChange');
    const styleObj = this._style;
    const notifyStyle =
      styleObj !== undefined &&
      !styleObj._isForwardingFromStyle &&
      styleObj.hasListeners('fontInternalChange');
    if (notifySelf || notifyStyle) {
      if (snap === undefined) {
        snap = this._buildFontInternalSnapshot();
      }
      if (notifySelf) {
        this.notify<PropertyChangeData>({
          object: this,
          eventName: 'fontInternalChange',
          propertyName: 'fontInternal',
          value: snap,
          oldValue: undefined,
          origin: 'script',
        });
      }
      if (notifyStyle && styleObj !== undefined) {
        styleObj.notify<PropertyChangeData>({
          object: styleObj,
          eventName: 'fontInternalChange',
          propertyName: 'fontInternal',
          value: snap,
          oldValue: undefined,
          origin: 'script',
        });
      }
    }
  }

  protected override _flushDeferredInternals(syncAll: boolean): void {
    if ((this._androidBatchFlags & ANDROID_BATCH_REQUEST_LAYOUT) !== 0) {
      this._androidBatchFlags &= ~ANDROID_BATCH_REQUEST_LAYOUT;
      if (!syncAll && this.kernelHost === null && this._sabNodeId === 0) {
        const native = this._nativeView as { requestLayout?: () => void } | undefined;
        if (native !== undefined && typeof native.requestLayout === 'function') {
          native.requestLayout();
        }
      }
    }
    const flags = this._internalSyncFlags;
    if (flags === 0) {
      return;
    }
    if (syncAll) {
      if (
        (flags & (INTERNAL_BG_SET | INTERNAL_BG_DIRTY)) !== 0 &&
        !(backgroundInternalProperty.key in this)
      ) {
        if (this._sabNodeId !== 0 && this._sabBgDirtyParts === 0) {
          this._recomputeSabBgPartsForMount();
        }
        this._flushBackgroundInternal();
      }
      if (
        (flags & (INTERNAL_FONT_SET | INTERNAL_FONT_DIRTY)) !== 0 &&
        !(fontInternalProperty.key in this)
      ) {
        this._flushFontInternal();
      }
    } else {
      if ((flags & INTERNAL_BG_DIRTY) !== 0 && !(backgroundInternalProperty.key in this)) {
        this._flushBackgroundInternal();
      }
      if ((flags & INTERNAL_FONT_DIRTY) !== 0 && !(fontInternalProperty.key in this)) {
        this._flushFontInternal();
      }
    }
  }

  private _recomputeSabBgPartsForMount(): void {
    let parts = 0;
    if (this.backgroundColor !== undefined) parts |= SAB_BG_PART_COLOR;
    if (
      this.borderLeftWidth > 0 ||
      this.borderTopWidth > 0 ||
      this.borderRightWidth > 0 ||
      this.borderBottomWidth > 0
    ) {
      parts |= SAB_BG_PART_BORDER_WIDTH;
    }
    if (
      this.borderLeftColor !== undefined ||
      this.borderTopColor !== undefined ||
      this.borderRightColor !== undefined ||
      this.borderBottomColor !== undefined
    ) {
      parts |= SAB_BG_PART_BORDER_COLOR;
    }
    if (
      this.borderTopLeftRadius > 0 ||
      this.borderTopRightRadius > 0 ||
      this.borderBottomRightRadius > 0 ||
      this.borderBottomLeftRadius > 0
    ) {
      parts |= SAB_BG_PART_BORDER_RADIUS;
    }
    this._sabBgDirtyParts |= parts;
  }

  /** @internal Mark composite `backgroundInternalProperty` dirty (zero-allocation fast path). */
  _syncBackgroundInternal(part: number = SAB_BG_PART_ALL): void {
    if (backgroundInternalProperty.key in this) {
      delete this[backgroundInternalProperty.key];
    }
    this._sabBgDirtyParts |= part;
    this._internalSyncFlags |= INTERNAL_BG_SET | INTERNAL_BG_DIRTY;
    if (this._suspendNativeUpdatesCount > 0 || !this._hasNativeView) {
      return;
    }
    this._flushBackgroundInternal();
  }

  /** @internal Mark composite `fontInternalProperty` dirty (zero-allocation fast path). */
  _syncFontInternal(): void {
    if (fontInternalProperty.key in this) {
      delete this[fontInternalProperty.key];
    }
    this._internalSyncFlags |= INTERNAL_FONT_SET | INTERNAL_FONT_DIRTY;
    if (this._suspendNativeUpdatesCount > 0 || !this._hasNativeView) {
      return;
    }
    this._flushFontInternal();
  }

  /**
   * Optional intrinsic measurement callback for headless pure-TS layout (e.g. mocking
   * text/image measurement in Node/Vitest without MasonKit).
   */
  setIntrinsicMeasure(
    measure: ((availW: number, availH: number) => { width: number; height: number }) | undefined,
  ): void {
    this._intrinsicMeasure = measure;
  }

  override createNativeView(): unknown {
    if (this.kernelHost === null && this._context !== undefined && this._context !== null) {
      const androidViewCtor = (globalThis as { android?: { view?: { View?: new (c: unknown) => unknown } } })
        .android?.view?.View;
      if (typeof androidViewCtor === 'function') {
        return new androidViewCtor(this._context);
      }
    }
    return super.createNativeView();
  }

  private _syncRectFromKernel(): CompatRect | null {
    const host = this.kernelHost;
    if (host === null || this.nodeId === 0 || !host.getBoundingClientRect) {
      return null;
    }
    // Read barrier: apply queued commands before reading, so a read never observes a frame
    // older than the caller's own writes. Matches legacy core, which returns the last layout
    // pass without forcing a new one. Costs one atomic load when the ring is empty.
    if (host.ring !== undefined && host.ring.available > 0) {
      host.flush?.();
    }
    const rect = host.getBoundingClientRect(this.nodeId);
    const boundsChanged =
      !this._hasBeenLaidOut ||
      this._layoutX !== rect.x ||
      this._layoutY !== rect.y ||
      this._measuredWidth !== rect.width ||
      this._measuredHeight !== rect.height;
    this._layoutX = rect.x;
    this._layoutY = rect.y;
    this._oldLeft = rect.x;
    this._oldTop = rect.y;
    this._oldRight = rect.x + rect.width;
    this._oldBottom = rect.y + rect.height;
    this._measuredWidth = rect.width;
    this._measuredHeight = rect.height;
    this._hasBeenLaidOut = true;
    if (boundsChanged) {
      this._isLayoutValid = false;
      this._isRaisingLayoutChanged = true;
      try {
        if (this.hasListeners(ViewBase.layoutChangedEvent)) {
          this.notify({
            eventName: ViewBase.layoutChangedEvent,
            object: this,
          });
        }
      } finally {
        this._isRaisingLayoutChanged = false;
      }
    }
    this._isLayoutValid = true;
    return rect;
  }

  private _syncSubtreeRectsFromKernel(): void {
    this._syncRectFromKernel();
    for (const child of this._children) {
      if (child instanceof View) {
        child._syncSubtreeRectsFromKernel();
      }
    }
  }

  /** Clamp a dimension against this view's `minWidth`/`maxWidth` or `minHeight`/`maxHeight`. */
  protected _clampWidth(value: number, basis: number): number {
    let result = value;
    const maxW = resolveDimensionPx(this.maxWidth, basis);
    if (maxW !== null && result > maxW) result = maxW;
    const minW = resolveDimensionPx(this.minWidth, basis);
    if (minW !== null && result < minW) result = minW;
    return result < 0 ? 0 : result;
  }

  protected _clampHeight(value: number, basis: number): number {
    let result = value;
    const maxH = resolveDimensionPx(this.maxHeight, basis);
    if (maxH !== null && result > maxH) result = maxH;
    const minH = resolveDimensionPx(this.minHeight, basis);
    if (minH !== null && result < minH) result = minH;
    return result < 0 ? 0 : result;
  }

  static resolveSizeAndState(
    size: number,
    specSize: number,
    specMode: number,
    childMeasuredState: number,
  ): number {
    let result = Math.ceil(size);
    switch (specMode) {
      case MEASURE_UNSPECIFIED:
        result = Math.ceil(size);
        break;
      case MEASURE_AT_MOST:
        if (specSize < size) {
          result = Math.ceil(specSize) | MEASURED_STATE_TOO_SMALL;
        }
        break;
      case MEASURE_EXACTLY:
        result = Math.ceil(specSize);
        break;
    }
    return result | (childMeasuredState & MEASURED_STATE_MASK);
  }

  static combineMeasuredStates(curState: number, newState: number): number {
    return curState | newState;
  }

  private static _getChildMeasureSpec(
    parentSpec: number,
    margins: number,
    childLength: number,
    stretched: boolean,
    maxLength: number = Number.POSITIVE_INFINITY,
  ): number {
    const parentLength = getMeasureSpecSize(parentSpec);
    const parentSpecMode = getMeasureSpecMode(parentSpec);

    let resultSize: number;
    let resultMode: number;

    if (childLength >= 0) {
      resultSize =
        parentSpecMode === MEASURE_UNSPECIFIED ? childLength : Math.min(parentLength, childLength);
      resultMode = MEASURE_EXACTLY;
    } else {
      switch (parentSpecMode) {
        case MEASURE_EXACTLY:
          resultSize = Math.max(0, parentLength - margins);
          resultMode = stretched ? MEASURE_EXACTLY : MEASURE_AT_MOST;
          break;
        case MEASURE_AT_MOST:
          resultSize = Math.max(0, parentLength - margins);
          resultMode = MEASURE_AT_MOST;
          break;
        case MEASURE_UNSPECIFIED:
        default:
          resultSize = 0;
          resultMode = MEASURE_UNSPECIFIED;
          break;
      }
    }

    if (Number.isFinite(maxLength) && maxLength >= 0) {
      if (resultMode === MEASURE_UNSPECIFIED) {
        resultSize = maxLength;
        resultMode = MEASURE_AT_MOST;
      } else if (resultSize > maxLength) {
        resultSize = maxLength;
        if (resultMode === MEASURE_EXACTLY && childLength < 0) {
          resultMode = MEASURE_AT_MOST;
        }
      }
    }

    return makeMeasureSpec(resultSize, resultMode);
  }

  static measureChild(
    parent: View | null | undefined,
    child: View | null | undefined,
    widthMeasureSpec: number,
    heightMeasureSpec: number,
  ): { measuredWidth: number; measuredHeight: number } {
    let measureWidth = 0;
    let measureHeight = 0;

    if (child && !child.isCollapsed) {
      const widthSpec = parent ? parent._currentWidthMeasureSpec : widthMeasureSpec;
      const heightSpec = parent ? parent._currentHeightMeasureSpec : heightMeasureSpec;

      const width = getMeasureSpecSize(widthSpec);
      const widthMode = getMeasureSpecMode(widthSpec);
      const height = getMeasureSpecSize(heightSpec);
      const heightMode = getMeasureSpecMode(heightSpec);

      child._updateEffectiveLayoutValues(width, widthMode, height, heightMode);

      const horizontalMargins = child.effectiveMarginLeft + child.effectiveMarginRight;
      const verticalMargins = child.effectiveMarginTop + child.effectiveMarginBottom;

      const childWidthMeasureSpec = View._getChildMeasureSpec(
        widthMeasureSpec,
        horizontalMargins,
        child.effectiveWidth,
        child.horizontalAlignment === 'stretch',
        child.effectiveMaxWidth,
      );
      const childHeightMeasureSpec = View._getChildMeasureSpec(
        heightMeasureSpec,
        verticalMargins,
        child.effectiveHeight,
        child.verticalAlignment === 'stretch',
        child.effectiveMaxHeight,
      );

      child.measure(childWidthMeasureSpec, childHeightMeasureSpec);
      measureWidth = Math.round(child.getMeasuredWidth() + horizontalMargins);
      measureHeight = Math.round(child.getMeasuredHeight() + verticalMargins);
    }

    return { measuredWidth: measureWidth, measuredHeight: measureHeight };
  }

  static layoutChild(
    _parent: View | null | undefined,
    child: View | null | undefined,
    left: number,
    top: number,
    right: number,
    bottom: number,
    setFrame = true,
  ): void {
    if (!child || child.isCollapsed) {
      if (child && child.isCollapsed) {
        child._zeroSubtreeRects();
      }
      return;
    }

    let childTop: number;
    let childLeft: number;

    let childWidth = child.getMeasuredWidth();
    let childHeight = child.getMeasuredHeight();

    const effectiveMarginTop = child.effectiveMarginTop;
    const effectiveMarginBottom = child.effectiveMarginBottom;

    let vAlignment = child.verticalAlignment;
    if (child.effectiveHeight >= 0 && vAlignment === 'stretch') {
      vAlignment = 'middle';
    }

    switch (vAlignment) {
      case 'top':
        childTop = top + effectiveMarginTop;
        break;
      case 'middle':
      case 'center':
        childTop =
          top + (bottom - top - childHeight + (effectiveMarginTop - effectiveMarginBottom)) / 2;
        break;
      case 'bottom':
        childTop = bottom - childHeight - effectiveMarginBottom;
        break;
      case 'stretch':
      default:
        childTop = top + effectiveMarginTop;
        childHeight = bottom - top - (effectiveMarginTop + effectiveMarginBottom);
        if (childHeight < 0) {
          childHeight = 0;
        }
        break;
    }

    const effectiveMarginLeft = child.effectiveMarginLeft;
    const effectiveMarginRight = child.effectiveMarginRight;

    let hAlignment = child.horizontalAlignment;
    if (child.effectiveWidth >= 0 && hAlignment === 'stretch') {
      hAlignment = 'center';
    }

    switch (hAlignment) {
      case 'left':
        childLeft = left + effectiveMarginLeft;
        break;
      case 'center':
        childLeft =
          left + (right - left - childWidth + (effectiveMarginLeft - effectiveMarginRight)) / 2;
        break;
      case 'right':
        childLeft = right - childWidth - effectiveMarginRight;
        break;
      case 'stretch':
      default:
        childLeft = left + effectiveMarginLeft;
        childWidth = right - left - (effectiveMarginLeft + effectiveMarginRight);
        if (childWidth < 0) {
          childWidth = 0;
        }
        break;
    }

    const childRight = Math.round(childLeft + childWidth);
    const childBottom = Math.round(childTop + childHeight);
    childLeft = Math.round(childLeft);
    childTop = Math.round(childTop);

    child.layout(childLeft, childTop, childRight, childBottom, setFrame);
  }

  _updateEffectiveLayoutValues(
    parentWidthMeasureSize: number,
    parentWidthMeasureMode: number,
    parentHeightMeasureSize: number,
    parentHeightMeasureMode: number,
  ): void {
    const availW = parentWidthMeasureMode === MEASURE_UNSPECIFIED ? -1 : parentWidthMeasureSize;
    const availH = parentHeightMeasureMode === MEASURE_UNSPECIFIED ? -1 : parentHeightMeasureSize;

    const wDim = resolveDimensionPx(this.width, availW >= 0 ? availW : Number.NaN);
    const hDim = resolveDimensionPx(this.height, availH >= 0 ? availH : Number.NaN);
    this.effectiveWidth = wDim !== null ? Math.round(wDim) : -2;
    this.effectiveHeight = hDim !== null ? Math.round(hDim) : -2;

    const minWDim = resolveDimensionPx(this.minWidth, availW >= 0 ? availW : Number.NaN);
    const minHDim = resolveDimensionPx(this.minHeight, availH >= 0 ? availH : Number.NaN);
    this.effectiveMinWidth = minWDim !== null ? Math.max(0, Math.round(minWDim)) : 0;
    this.effectiveMinHeight = minHDim !== null ? Math.max(0, Math.round(minHDim)) : 0;

    const maxWDim = resolveDimensionPx(this.maxWidth, availW >= 0 ? availW : Number.NaN);
    const maxHDim = resolveDimensionPx(this.maxHeight, availH >= 0 ? availH : Number.NaN);
    this.effectiveMaxWidth = maxWDim !== null ? Math.max(0, Math.round(maxWDim)) : Number.POSITIVE_INFINITY;
    this.effectiveMaxHeight = maxHDim !== null ? Math.max(0, Math.round(maxHDim)) : Number.POSITIVE_INFINITY;

    const mLeftRaw = this._style?._getPercentEdge('marginLeft') ?? this.marginLeft;
    const mRightRaw = this._style?._getPercentEdge('marginRight') ?? this.marginRight;
    const mTopRaw = this._style?._getPercentEdge('marginTop') ?? this.marginTop;
    const mBottomRaw = this._style?._getPercentEdge('marginBottom') ?? this.marginBottom;

    this.effectiveMarginLeft = resolveEdgePx(mLeftRaw, availW);
    this.effectiveMarginRight = resolveEdgePx(mRightRaw, availW);
    this.effectiveMarginTop = resolveEdgePx(mTopRaw, availH);
    this.effectiveMarginBottom = resolveEdgePx(mBottomRaw, availH);

    this.effectivePaddingLeft = resolveEdgePx(this.paddingLeft, availW);
    this.effectivePaddingRight = resolveEdgePx(this.paddingRight, availW);
    this.effectivePaddingTop = resolveEdgePx(this.paddingTop, availH);
    this.effectivePaddingBottom = resolveEdgePx(this.paddingBottom, availH);

    this.effectiveBorderLeftWidth = resolveEdgePx(this.borderLeftWidth, availW);
    this.effectiveBorderRightWidth = resolveEdgePx(this.borderRightWidth, availW);
    this.effectiveBorderTopWidth = resolveEdgePx(this.borderTopWidth, availH);
    this.effectiveBorderBottomWidth = resolveEdgePx(this.borderBottomWidth, availH);
  }

  _setCurrentMeasureSpecs(widthMeasureSpec: number, heightMeasureSpec: number): boolean {
    const changed =
      this._currentWidthMeasureSpec !== widthMeasureSpec ||
      this._currentHeightMeasureSpec !== heightMeasureSpec;
    this._currentWidthMeasureSpec = widthMeasureSpec;
    this._currentHeightMeasureSpec = heightMeasureSpec;
    return changed;
  }

  _getCurrentLayoutBounds(): LayoutBounds {
    return {
      left: this._oldLeft,
      top: this._oldTop,
      right: this._oldRight,
      bottom: this._oldBottom,
    };
  }

  _setCurrentLayoutBounds(
    left: number,
    top: number,
    right: number,
    bottom: number,
  ): { boundsChanged: boolean; sizeChanged: boolean } {
    const boundsChanged =
      this._oldLeft !== left ||
      this._oldTop !== top ||
      this._oldRight !== right ||
      this._oldBottom !== bottom;
    const sizeChanged =
      this._oldRight - this._oldLeft !== right - left ||
      this._oldBottom - this._oldTop !== bottom - top;
    this._oldLeft = left;
    this._oldTop = top;
    this._oldRight = right;
    this._oldBottom = bottom;
    this._layoutX = left;
    this._layoutY = top;
    return { boundsChanged, sizeChanged };
  }

  getSafeAreaInsets(): LayoutBounds {
    return { left: 0, top: 0, right: 0, bottom: 0 };
  }

  setMeasuredDimension(measuredWidth: number, measuredHeight: number): void {
    this._measuredWidth = measuredWidth;
    this._measuredHeight = measuredHeight;
  }

  getMeasuredState(): number {
    return (
      (this._measuredWidth & MEASURED_STATE_MASK) |
      ((this._measuredHeight >> MEASURED_HEIGHT_STATE_SHIFT) &
        (MEASURED_STATE_MASK >> MEASURED_HEIGHT_STATE_SHIFT))
    );
  }

  measure(widthMeasureSpec: number, heightMeasureSpec: number): void {
    this._setCurrentMeasureSpecs(widthMeasureSpec, heightMeasureSpec);
    this._isMeasuredInCurrentPass = true;
    if (this.isCollapsed) {
      this.setMeasuredDimension(0, 0);
      return;
    }
    this.onMeasure(widthMeasureSpec, heightMeasureSpec);
  }

  onMeasure(widthMeasureSpec: number, heightMeasureSpec: number): void {
    const width = getMeasureSpecSize(widthMeasureSpec);
    const widthMode = getMeasureSpecMode(widthMeasureSpec);
    const height = getMeasureSpecSize(heightMeasureSpec);
    const heightMode = getMeasureSpecMode(heightMeasureSpec);

    const padX =
      this.effectivePaddingLeft +
      this.effectivePaddingRight +
      this.effectiveBorderLeftWidth +
      this.effectiveBorderRightWidth;
    const padY =
      this.effectivePaddingTop +
      this.effectivePaddingBottom +
      this.effectiveBorderTopWidth +
      this.effectiveBorderBottomWidth;

    let desiredW = 0;
    let desiredH = 0;

    if (this._intrinsicMeasure) {
      const innerAvailW =
        widthMode === MEASURE_UNSPECIFIED ? Number.NaN : Math.max(0, width - padX);
      const innerAvailH =
        heightMode === MEASURE_UNSPECIFIED ? Number.NaN : Math.max(0, height - padY);
      const res = this._intrinsicMeasure(innerAvailW, innerAvailH);
      desiredW = res.width + padX;
      desiredH = res.height + padY;
    } else {
      const childViews: View[] = [];
      this.eachChild((c) => {
        if (c instanceof View && !c.isCollapsed) {
          childViews.push(c);
        }
        return true;
      });

      if (childViews.length > 0) {
        const innerWSpec = makeMeasureSpec(Math.max(0, width - padX), widthMode);
        const innerHSpec = makeMeasureSpec(Math.max(0, height - padY), heightMode);
        for (let i = 0; i < childViews.length; i++) {
          const child = childViews[i]!;
          const size = View.measureChild(this, child, innerWSpec, innerHSpec);
          if (size.measuredWidth > desiredW) desiredW = size.measuredWidth;
          if (size.measuredHeight > desiredH) desiredH = size.measuredHeight;
        }
        desiredW += padX;
        desiredH += padY;
      } else if (this._measureContent !== View.prototype._measureContent) {
        const innerAvailW =
          widthMode === MEASURE_UNSPECIFIED ? Number.NaN : Math.max(0, width - padX);
        const innerAvailH =
          heightMode === MEASURE_UNSPECIFIED ? Number.NaN : Math.max(0, height - padY);
        const res = this._measureContent(innerAvailW, innerAvailH);
        desiredW = res.width + padX;
        desiredH = res.height + padY;
      } else if ('text' in this) {
        const textStr = typeof (this as unknown as { text?: unknown }).text === 'string'
          ? (this as unknown as { text: string }).text
          : '';
        const fs = Number.isFinite(this.fontSize) && this.fontSize > 0 ? this.fontSize : 14;
        const charW = Math.ceil(fs * 0.6);
        const lineH = Math.ceil(fs * 1.4);
        const lines = textStr.length > 0 ? textStr.split('\n') : [''];
        let maxChars = 1;
        for (let i = 0; i < lines.length; i++) {
          if (lines[i]!.length > maxChars) maxChars = lines[i]!.length;
        }
        let textW = maxChars * charW;
        let textH = lines.length * lineH;
        const innerAvailW = Math.max(0, width - padX);
        if (
          (this as unknown as { textWrap?: boolean }).textWrap &&
          widthMode !== MEASURE_UNSPECIFIED &&
          innerAvailW > 0 &&
          textW > innerAvailW
        ) {
          const wrappedLines = Math.max(1, Math.ceil(textW / innerAvailW));
          textW = innerAvailW;
          textH = wrappedLines * lineH;
        }
        desiredW = textW + padX;
        desiredH = textH + padY;
      } else {
        desiredW = padX;
        desiredH = padY;
      }
    }

    let measureWidth = Math.max(desiredW, this.effectiveMinWidth);
    let measureHeight = Math.max(desiredH, this.effectiveMinHeight);
    measureWidth = Math.min(measureWidth, this.effectiveMaxWidth);
    measureHeight = Math.min(measureHeight, this.effectiveMaxHeight);

    const widthAndState = View.resolveSizeAndState(measureWidth, width, widthMode, 0);
    const heightAndState = View.resolveSizeAndState(measureHeight, height, heightMode, 0);
    this.setMeasuredDimension(widthAndState, heightAndState);
  }

  onLayout(left: number, top: number, right: number, bottom: number): void {
    const padL = this.effectivePaddingLeft + this.effectiveBorderLeftWidth;
    const padT = this.effectivePaddingTop + this.effectiveBorderTopWidth;
    const padR = this.effectivePaddingRight + this.effectiveBorderRightWidth;
    const padB = this.effectivePaddingBottom + this.effectiveBorderBottomWidth;
    const childRight = Math.max(padL, right - left - padR);
    const childBottom = Math.max(padT, bottom - top - padB);
    this.eachChild((c) => {
      if (c instanceof View) {
        View.layoutChild(this, c, padL, padT, childRight, childBottom);
      }
      return true;
    });
  }

  /**
   * Pure-TS headless measurement returning this view's border/content box `(width, height)`
   * (excluding margins). Kept for backward compatibility with subclasses overriding `_measureContent`.
   */
  _measure(availW: number, availH: number): { width: number; height: number } {
    const wSpec = Number.isFinite(availW)
      ? makeMeasureSpec(availW, MEASURE_AT_MOST)
      : makeMeasureSpec(0, MEASURE_UNSPECIFIED);
    const hSpec = Number.isFinite(availH)
      ? makeMeasureSpec(availH, MEASURE_AT_MOST)
      : makeMeasureSpec(0, MEASURE_UNSPECIFIED);
    this._updateEffectiveLayoutValues(
      getMeasureSpecSize(wSpec),
      getMeasureSpecMode(wSpec),
      getMeasureSpecSize(hSpec),
      getMeasureSpecMode(hSpec),
    );
    this.measure(wSpec, hSpec);
    return {
      width: (this._measuredWidth & MEASURED_SIZE_MASK) || 0,
      height: (this._measuredHeight & MEASURED_SIZE_MASK) || 0,
    };
  }

  /** Measure intrinsic inner content box (excluding padding). Overridden by layout containers. */
  protected _measureContent(availW: number, availH: number): { width: number; height: number } {
    if (this._intrinsicMeasure) {
      return this._intrinsicMeasure(availW, availH);
    }
    return { width: 0, height: 0 };
  }

  /** Zero out this subtree's headless rects (used for `visibility: 'collapse'`). */
  _zeroSubtreeRects(): void {
    this._layoutX = 0;
    this._layoutY = 0;
    this._oldLeft = 0;
    this._oldTop = 0;
    this._oldRight = 0;
    this._oldBottom = 0;
    this._measuredWidth = 0;
    this._measuredHeight = 0;
    this.eachChild((child) => {
      if (child instanceof View) {
        child._zeroSubtreeRects();
      }
      return true;
    });
  }

  /** Pure-TS headless arrange step setting `(x, y, width, height)` and laying out children. */
  _arrange(x: number, y: number, width: number, height: number): void {
    this.layout(x, y, x + Math.max(0, width), y + Math.max(0, height));
  }

  /** Lay out child views inside `(width, height)` in pure-TS headless mode. */
  protected _layoutChildren(width: number, height: number): void {
    this.onLayout(0, 0, width, height);
  }

  private _computeWindowOrigin(): { x: number; y: number } {
    let x = 0;
    let y = 0;
    let cur: ViewBase | null | undefined = this;
    while (cur instanceof View) {
      x += cur._oldLeft;
      y += cur._oldTop;
      cur = cur.parent;
    }
    return { x, y };
  }

  /**
   * Perform layout for this view bounds `[left, top, right, bottom]`.
   * - When mounted on a kernel host (`this.kernelHost !== null`), dispatches `computeLayout`,
   *   flushes the ring, and synchronizes measured dimensions across the subtree.
   * - Otherwise runs the standalone pure-TS MeasureSpec + `onLayout` pass with zero MasonKit dependency.
   */
  layout(left: number, top: number, right: number, bottom: number, _setNative = true): void {
    const availW = Math.max(0, right - left);
    const availH = Math.max(0, bottom - top);

    if (this.kernelHost !== null && this.nodeId !== 0) {
      this._layoutX = left;
      this._layoutY = top;
      this._oldLeft = left;
      this._oldTop = top;
      this._oldRight = right;
      this._oldBottom = bottom;
      this._measuredWidth = availW;
      this._measuredHeight = availH;
      this.kernelHost.computeLayout(this.nodeId, availW, availH);
      this.kernelHost.flush?.();
      this._syncSubtreeRectsFromKernel();
      return;
    }

    if (this.isCollapsed) {
      const wasLaidOut = this._hasBeenLaidOut;
      const { boundsChanged } = this._setCurrentLayoutBounds(0, 0, 0, 0);
      this._zeroSubtreeRects();
      this._hasBeenLaidOut = true;
      this._isMeasuredInCurrentPass = false;
      if (!wasLaidOut || boundsChanged) {
        this._isLayoutValid = false;
        this._isRaisingLayoutChanged = true;
        try {
          if (this.hasListeners(ViewBase.layoutChangedEvent)) {
            this.notify({ eventName: ViewBase.layoutChangedEvent, object: this });
          }
        } finally {
          this._isRaisingLayoutChanged = false;
        }
      }
      this._isLayoutValid = true;
      return;
    }

    // If `layout()` was called directly without a preceding `measure()` (e.g. standalone unit tests),
    // run the measure pass first so `effective*` values and child measured dimensions are populated.
    if (!this._isMeasuredInCurrentPass) {
      const wSpec = makeMeasureSpec(availW, MEASURE_EXACTLY);
      const hSpec = makeMeasureSpec(availH, MEASURE_EXACTLY);
      this._updateEffectiveLayoutValues(availW, MEASURE_EXACTLY, availH, MEASURE_EXACTLY);
      this.measure(wSpec, hSpec);
    }

    const wasLaidOut = this._hasBeenLaidOut;
    const { boundsChanged } = this._setCurrentLayoutBounds(left, top, right, bottom);
    const winOrigin = this._computeWindowOrigin();
    const windowPosChanged =
      this._lastWindowX !== winOrigin.x || this._lastWindowY !== winOrigin.y;
    this._lastWindowX = winOrigin.x;
    this._lastWindowY = winOrigin.y;
    this._hasBeenLaidOut = true;
    this._isMeasuredInCurrentPass = false;

    this.onLayout(left, top, right, bottom);

    if (!wasLaidOut || boundsChanged || windowPosChanged) {
      this._isLayoutValid = false;
      this._isRaisingLayoutChanged = true;
      try {
        if (this.hasListeners(ViewBase.layoutChangedEvent)) {
          this.notify({
            eventName: ViewBase.layoutChangedEvent,
            object: this,
          });
        }
      } finally {
        this._isRaisingLayoutChanged = false;
      }
    }
    this._isLayoutValid = true;
  }

  /** Push Android `NsLegacyLayoutGroup` child size/percent/margin/alignment/minSize onto parent native ViewGroup. */
  protected _syncSelfToAndroidParent(): void {
    if (this.kernelHost !== null || this._sabNodeId !== 0) return;
    if (this._isBatchSyncingAndroidMount) {
      if ((this._androidBatchFlags & ANDROID_BATCH_DEFER_LP) !== 0) {
        this._androidBatchFlags |= ANDROID_BATCH_LP_DIRTY;
      }
      return;
    }
    const parentNative = this.parent?._nativeView as
      | {
          applyChildLayoutParams?: (
            c: unknown,
            wPx: number,
            hPx: number,
            wPct: number,
            hPct: number,
            mL: number,
            mT: number,
            mR: number,
            mB: number,
            hAlign: number,
            vAlign: number,
            minW: number,
            minH: number,
          ) => void;
          setChildSize?: (c: unknown, w: number, h: number) => void;
          setChildSizePercent?: (c: unknown, wPct: number, hPct: number) => void;
          setChildMargins?: (c: unknown, l: number, t: number, r: number, b: number) => void;
          setChildAlignment?: (c: unknown, h: number, v: number) => void;
          setChildMinSize?: (c: unknown, mw: number, mh: number) => void;
        }
      | undefined;
    const childNative = this.nativeViewProtected;
    if (!parentNative || childNative === undefined) {
      this._flushHeadlessIfListening();
      return;
    }

    const hasBatched = typeof parentNative.applyChildLayoutParams === 'function';
    const hasLegacySetters = hasBatched || typeof parentNative.setChildSize === 'function';
    const childView = childNative as {
      getLayoutParams?: () => any;
      setLayoutParams?: (lp: any) => void;
      setMinimumWidth?: (w: number) => void;
      setMinimumHeight?: (h: number) => void;
      requestLayout?: () => void;
    };
    if (!hasLegacySetters && typeof childView.setLayoutParams !== 'function') {
      return;
    }

    const density = this._getAndroidDensity();
    const rawW = this.width;
    const rawH = this.height;
    let wPx = -2;
    let wPct = -1;
    if (typeof rawW === 'number') {
      if (Number.isFinite(rawW)) wPx = Math.max(0, Math.round(rawW * density));
    } else if (typeof rawW === 'object' && rawW !== null && 'unit' in rawW) {
      const u = rawW as { unit: string; value: number };
      if (u.unit === '%') {
        if (u.value === 1) wPx = -1;
        else if (u.value >= 0) wPct = u.value;
      } else if (u.unit === 'px') {
        wPx = Math.max(0, Math.round(u.value));
      } else if (Number.isFinite(u.value)) {
        wPx = Math.max(0, Math.round(u.value * density));
      }
    } else if (typeof rawW === 'string' && rawW !== 'auto' && rawW !== '') {
      const t = rawW.trim().toLowerCase();
      if (t === '100%') {
        wPx = -1;
      } else if (t.endsWith('%')) {
        const pct = Number.parseFloat(t.slice(0, -1));
        if (Number.isFinite(pct) && pct >= 0) wPct = pct / 100;
      } else if (t.endsWith('px')) {
        const px = Number.parseFloat(t.slice(0, -2));
        if (Number.isFinite(px)) wPx = Math.max(0, Math.round(px));
      } else if (t !== '' && t !== 'auto') {
        const dip = resolveDimensionPx(t, Number.NaN);
        if (dip !== null) wPx = Math.max(0, Math.round(dip * density));
      }
    }

    let hPx = -2;
    let hPct = -1;
    if (typeof rawH === 'number') {
      if (Number.isFinite(rawH)) hPx = Math.max(0, Math.round(rawH * density));
    } else if (typeof rawH === 'object' && rawH !== null && 'unit' in rawH) {
      const u = rawH as { unit: string; value: number };
      if (u.unit === '%') {
        if (u.value === 1) hPx = -1;
        else if (u.value >= 0) hPct = u.value;
      } else if (u.unit === 'px') {
        hPx = Math.max(0, Math.round(u.value));
      } else if (Number.isFinite(u.value)) {
        hPx = Math.max(0, Math.round(u.value * density));
      }
    } else if (typeof rawH === 'string' && rawH !== 'auto' && rawH !== '') {
      const t = rawH.trim().toLowerCase();
      if (t === '100%') {
        hPx = -1;
      } else if (t.endsWith('%')) {
        const pct = Number.parseFloat(t.slice(0, -1));
        if (Number.isFinite(pct) && pct >= 0) hPct = pct / 100;
      } else if (t.endsWith('px')) {
        const px = Number.parseFloat(t.slice(0, -2));
        if (Number.isFinite(px)) hPx = Math.max(0, Math.round(px));
      } else if (t !== '' && t !== 'auto') {
        const dip = resolveDimensionPx(t, Number.NaN);
        if (dip !== null) hPx = Math.max(0, Math.round(dip * density));
      }
    }

    const mL =
      typeof this.marginLeft === 'number' && this.marginLeft !== 0
        ? Math.round(this.marginLeft * density)
        : 0;
    const mT =
      typeof this.marginTop === 'number' && this.marginTop !== 0
        ? Math.round(this.marginTop * density)
        : 0;
    const mR =
      typeof this.marginRight === 'number' && this.marginRight !== 0
        ? Math.round(this.marginRight * density)
        : 0;
    const mB =
      typeof this.marginBottom === 'number' && this.marginBottom !== 0
        ? Math.round(this.marginBottom * density)
        : 0;

    const hAlign =
      this.horizontalAlignment === 'left'
        ? 1
        : this.horizontalAlignment === 'center'
          ? 2
          : this.horizontalAlignment === 'right'
            ? 3
            : 0;
    const vAlign =
      this.verticalAlignment === 'top'
        ? 1
        : this.verticalAlignment === 'middle' || this.verticalAlignment === 'center'
          ? 2
          : this.verticalAlignment === 'bottom'
            ? 3
            : 0;

    const minWRaw = this.minWidth;
    const minHRaw = this.minHeight;
    const minWDip = minWRaw !== 'auto' ? resolveDimensionPx(minWRaw, Number.NaN) : null;
    const minHDip = minHRaw !== 'auto' ? resolveDimensionPx(minHRaw, Number.NaN) : null;
    const minW = minWDip !== null ? Math.max(0, Math.round(minWDip * density)) : 0;
    const minH = minHDip !== null ? Math.max(0, Math.round(minHDip * density)) : 0;

    const maxWRaw = this.maxWidth;
    const maxHRaw = this.maxHeight;
    const hasMaxSize =
      (maxWRaw !== undefined && maxWRaw !== 'auto' && maxWRaw !== 'none' && maxWRaw !== '') ||
      (maxHRaw !== undefined && maxHRaw !== 'auto' && maxHRaw !== 'none' && maxHRaw !== '');

    const syncMaxSizeIfNeeded = (): void => {
      if (!hasMaxSize && (this._androidBatchFlags & ANDROID_SYNCED_NON_DEFAULT_LP) === 0) {
        return;
      }
      const parentMax = parentNative as {
        setChildMaxSize?: (
          c: unknown,
          maxW: number,
          maxH: number,
          maxWPct: number,
          maxHPct: number,
        ) => void;
      };
      if (typeof parentMax.setChildMaxSize !== 'function') {
        return;
      }
      const parseMax = (raw: LengthValue | { value?: number; unit?: string } | undefined): { px: number; pct: number } => {
        if (raw === undefined || raw === 'auto' || raw === 'none' || raw === '') {
          return { px: -1, pct: -1 };
        }
        if (typeof raw === 'object' && raw !== null && 'unit' in raw && 'value' in raw) {
          const v = Number(raw.value);
          if (!Number.isFinite(v) || v < 0) return { px: -1, pct: -1 };
          if (raw.unit === '%') return { px: -1, pct: v };
          if (raw.unit === 'px') return { px: Math.round(v), pct: -1 };
          return { px: Math.round(v * density), pct: -1 };
        }
        if (typeof raw === 'number') {
          return Number.isFinite(raw)
            ? { px: Math.max(0, Math.round(raw * density)), pct: -1 }
            : { px: -1, pct: -1 };
        }
        const s = String(raw).trim().toLowerCase();
        if (s === '' || s === 'auto' || s === 'none') {
          return { px: -1, pct: -1 };
        }
        if (s.endsWith('%')) {
          const pct = Number.parseFloat(s.slice(0, -1));
          return Number.isFinite(pct) && pct >= 0 ? { px: -1, pct: pct / 100 } : { px: -1, pct: -1 };
        }
        if (s.endsWith('px')) {
          const px = Number.parseFloat(s.slice(0, -2));
          return Number.isFinite(px) && px >= 0 ? { px: Math.round(px), pct: -1 } : { px: -1, pct: -1 };
        }
        const dip = resolveDimensionPx(s, Number.NaN);
        return dip !== null && dip >= 0
          ? { px: Math.round(dip * density), pct: -1 }
          : { px: -1, pct: -1 };
      };
      const mxW = parseMax(maxWRaw);
      const mxH = parseMax(maxHRaw);
      parentMax.setChildMaxSize(childNative, mxW.px, mxH.px, mxW.pct, mxH.pct);
    };

    if (hasBatched) {
      const isAllDefaults =
        wPx === -2 &&
        hPx === -2 &&
        wPct < 0 &&
        hPct < 0 &&
        mL === 0 &&
        mT === 0 &&
        mR === 0 &&
        mB === 0 &&
        hAlign === 0 &&
        vAlign === 0 &&
        minW === 0 &&
        minH === 0 &&
        !hasMaxSize;
      if (isAllDefaults && (this._androidBatchFlags & ANDROID_SYNCED_NON_DEFAULT_LP) === 0) {
        return;
      }
      parentNative.applyChildLayoutParams!(
        childNative,
        wPx,
        hPx,
        wPct,
        hPct,
        mL,
        mT,
        mR,
        mB,
        hAlign,
        vAlign,
        minW,
        minH,
      );
      syncMaxSizeIfNeeded();
      if (isAllDefaults) {
        this._androidBatchFlags &= ~ANDROID_SYNCED_NON_DEFAULT_LP;
      } else {
        this._androidBatchFlags |= ANDROID_SYNCED_NON_DEFAULT_LP;
      }
      return;
    }

    if (!hasLegacySetters) {
      // Standard Android ViewGroup parent (e.g. ScrollView, HorizontalScrollView, FrameLayout)
      const g = globalThis as Record<string, any>;
      const isHorizScroll =
        typeof g.android?.widget?.HorizontalScrollView === 'function' &&
        parentNative instanceof g.android.widget.HorizontalScrollView;
      const isVertScroll =
        typeof g.android?.widget?.ScrollView === 'function' &&
        parentNative instanceof g.android.widget.ScrollView;
      // Preserve cross-axis MATCH_PARENT stretch on standard Android parents (e.g. vertical
      // ScrollView defaults to MATCH_PARENT width x WRAP_CONTENT height; HorizontalScrollView
      // defaults to WRAP_CONTENT width x MATCH_PARENT height) so auto-sized stretched children
      // fill their viewport and percentage descendants resolve against an EXACTLY MeasureSpec.
      const effectiveW = wPx === -2 && wPct < 0 && !isHorizScroll && hAlign === 0 ? -1 : wPx;
      const effectiveH = hPx === -2 && hPct < 0 && !isVertScroll && vAlign === 0 ? -1 : hPx;
      const helpers = getAndroidCompatHelpers();
      if (helpers && typeof helpers.applyStandardLayoutParams === 'function') {
        helpers.applyStandardLayoutParams(
          parentNative,
          childNative,
          effectiveW,
          effectiveH,
          mL,
          mT,
          mR,
          mB,
          minW,
          minH,
          0,
        );
        return;
      }
      let lp = childView.getLayoutParams?.();
      if (!lp && g.android?.widget?.FrameLayout?.LayoutParams) {
        lp = new g.android.widget.FrameLayout.LayoutParams(effectiveW, effectiveH);
      }
      if (lp) {
        lp.width = effectiveW;
        lp.height = effectiveH;
        if (typeof lp.setMargins === 'function') {
          lp.setMargins(mL, mT, mR, mB);
        }
        childView.setLayoutParams?.(lp);
      }
      if (minW > 0) {
        childView.setMinimumWidth?.(minW);
      }
      if (minH > 0) {
        childView.setMinimumHeight?.(minH);
      }
      childView.requestLayout?.();
      return;
    }

    parentNative.setChildSize?.(childNative, wPx, hPx);
    if (wPct >= 0 || hPct >= 0) {
      parentNative.setChildSizePercent?.(childNative, wPct, hPct);
    }
    parentNative.setChildMargins?.(childNative, mL, mT, mR, mB);
    parentNative.setChildAlignment?.(childNative, hAlign, vAlign);
    if (minWDip !== null || minHDip !== null) {
      parentNative.setChildMinSize?.(childNative, minW, minH);
    }
    syncMaxSizeIfNeeded();
  }

  protected _getAndroidDensity(): number {
    if (cachedAndroidDensity !== null) {
      return cachedAndroidDensity;
    }
    try {
      const d = (this._context as { getResources?: () => { getDisplayMetrics?: () => { density?: number } } })
        ?.getResources?.()
        ?.getDisplayMetrics?.()?.density;
      if (typeof d === 'number' && Number.isFinite(d) && d > 0) {
        cachedAndroidDensity = d;
        return d;
      }
      return 1;
    } catch {
      return 1;
    }
  }

  protected _syncSabMargins(): void {
    if (this._sabNodeId === 0 || this._sabSession === null) return;
    const mL = typeof this.marginLeft === 'number' && Number.isFinite(this.marginLeft) ? this.marginLeft : 0;
    const mT = typeof this.marginTop === 'number' && Number.isFinite(this.marginTop) ? this.marginTop : 0;
    const mR = typeof this.marginRight === 'number' && Number.isFinite(this.marginRight) ? this.marginRight : 0;
    const mB = typeof this.marginBottom === 'number' && Number.isFinite(this.marginBottom) ? this.marginBottom : 0;
    this._sabSession.setFourEdgesF32(this._sabNodeId, StandardLayoutF32Prop.MARGIN_LEFT, mL, mT, mR, mB);
  }

  protected _syncAndroidPadding(): void {
    if (this.kernelHost !== null) return;
    if (this._isBatchSyncingAndroidMount) {
      this._androidBatchFlags |= ANDROID_BATCH_PADDING_DIRTY;
      return;
    }
    if (this._sabNodeId !== 0 && this._sabSession !== null && !this._sabHosted) {
      this._sabSession.setFourEdgesF32(
        this._sabNodeId,
        StandardLayoutF32Prop.PADDING_LEFT,
        this.paddingLeft,
        this.paddingTop,
        this.paddingRight,
        this.paddingBottom,
      );
      return;
    }
    const native = this._nativeView as
      | { setPadding?: (l: number, t: number, r: number, b: number) => void }
      | undefined;
    if (native && typeof native.setPadding === 'function') {
      const d = this._getAndroidDensity();
      native.setPadding(
        Math.round(this.paddingLeft * d),
        Math.round(this.paddingTop * d),
        Math.round(this.paddingRight * d),
        Math.round(this.paddingBottom * d),
      );
    } else {
      this._flushHeadlessIfListening();
    }
  }

  protected _syncSabBackground(): void {
    const session = this._sabSession;
    const nodeId = this._sabNodeId;
    if (session === null || nodeId === 0) return;
    const parts = this._sabBgDirtyParts;
    this._sabBgDirtyParts = 0;
    if ((parts & SAB_BG_PART_COLOR) !== 0) {
      const bg = colorToPrimitive(this.backgroundColor);
      session.setBgColor(nodeId, bg !== undefined ? colorToAndroidArgb(bg) : 0);
    }
    if ((parts & SAB_BG_PART_BORDER_WIDTH) !== 0) {
      session.setFourEdgesF32(
        nodeId,
        StandardLayoutF32Prop.BORDER_WIDTH,
        this.borderLeftWidth,
        this.borderTopWidth,
        this.borderRightWidth,
        this.borderBottomWidth,
      );
    }
    if ((parts & SAB_BG_PART_BORDER_COLOR) !== 0) {
      const cL = colorToPrimitive(this.borderLeftColor);
      const cT = colorToPrimitive(this.borderTopColor);
      const cR = colorToPrimitive(this.borderRightColor);
      const cB = colorToPrimitive(this.borderBottomColor);
      const defaultColor = 0xff000000 | 0;
      session.setFourBorderColors(
        nodeId,
        cL !== undefined ? colorToAndroidArgb(cL) : defaultColor,
        cT !== undefined ? colorToAndroidArgb(cT) : defaultColor,
        cR !== undefined ? colorToAndroidArgb(cR) : defaultColor,
        cB !== undefined ? colorToAndroidArgb(cB) : defaultColor,
      );
    }
    if ((parts & SAB_BG_PART_BORDER_RADIUS) !== 0) {
      session.setFourCornerRadiiF32(
        nodeId,
        this.borderTopLeftRadius,
        this.borderTopRightRadius,
        this.borderBottomRightRadius,
        this.borderBottomLeftRadius,
      );
    }
  }

  protected _syncAndroidBackground(overrideBgColor?: string | number | undefined): void {
    if (this.kernelHost !== null) return;
    if (this._isBatchSyncingAndroidMount) {
      this._androidBatchFlags |= ANDROID_BATCH_BG_DIRTY;
      return;
    }
    if (this._sabNodeId !== 0 && this._sabSession !== null && !this._sabHosted && arguments.length === 0) {
      this._syncSabBackground();
      return;
    }
    const bgColor =
      arguments.length > 0 ? overrideBgColor : colorToPrimitive(this.backgroundColor);
    this._androidBgDrawable = applyAndroidBackgroundAndBorder(
      this.nativeViewProtected,
      this._androidBgDrawable,
      bgColor,
      this.borderTopWidth,
      colorToPrimitive(this.borderTopColor),
      this.borderTopLeftRadius,
      this._getAndroidDensity(),
    );
  }

  protected override _syncChildNativeLayoutParams(child: ViewBase): void {
    if (child instanceof View) {
      child._syncSelfToAndroidParent();
    }
  }

  getMeasuredWidth(): number {
    this._syncRectFromKernel();
    if (this.kernelHost === null && this._sabNodeId !== 0 && this._sabSession !== null) {
      if (!this._sabHosted && this._nativeView === undefined) {
        const rect = this._sabSession.getRect(this._sabNodeId);
        if (rect) {
          return Math.round(rect.width * this._getAndroidDensity());
        }
        return (this._measuredWidth & MEASURED_SIZE_MASK) || 0;
      }
      this._sabSession.flushIfPending();
      const native = this._nativeView as { getMeasuredWidth?: () => number } | undefined;
      if (native && typeof native.getMeasuredWidth === 'function') {
        return Number(native.getMeasuredWidth()) || 0;
      }
      const rect = this._sabSession.getRect(this._sabNodeId);
      if (rect) {
        return Math.round(rect.width * this._getAndroidDensity());
      }
      return (this._measuredWidth & MEASURED_SIZE_MASK) || 0;
    }
    const native = this._nativeView as { getMeasuredWidth?: () => number } | undefined;
    if (this.kernelHost === null && native && typeof native.getMeasuredWidth === 'function') {
      return Number(native.getMeasuredWidth()) || 0;
    }
    return (this._measuredWidth & MEASURED_SIZE_MASK) || 0;
  }

  getMeasuredHeight(): number {
    this._syncRectFromKernel();
    if (this.kernelHost === null && this._sabNodeId !== 0 && this._sabSession !== null) {
      if (!this._sabHosted && this._nativeView === undefined) {
        const rect = this._sabSession.getRect(this._sabNodeId);
        if (rect) {
          return Math.round(rect.height * this._getAndroidDensity());
        }
        return (this._measuredHeight & MEASURED_SIZE_MASK) || 0;
      }
      this._sabSession.flushIfPending();
      const native = this._nativeView as { getMeasuredHeight?: () => number } | undefined;
      if (native && typeof native.getMeasuredHeight === 'function') {
        return Number(native.getMeasuredHeight()) || 0;
      }
      const rect = this._sabSession.getRect(this._sabNodeId);
      if (rect) {
        return Math.round(rect.height * this._getAndroidDensity());
      }
      return (this._measuredHeight & MEASURED_SIZE_MASK) || 0;
    }
    const native = this._nativeView as { getMeasuredHeight?: () => number } | undefined;
    if (this.kernelHost === null && native && typeof native.getMeasuredHeight === 'function') {
      return Number(native.getMeasuredHeight()) || 0;
    }
    return (this._measuredHeight & MEASURED_SIZE_MASK) || 0;
  }

  getActualSize(): { width: number; height: number } {
    if (this.kernelHost !== null && this.nodeId !== 0) {
      this._syncRectFromKernel();
      return { width: this._measuredWidth, height: this._measuredHeight };
    }
    if (this._sabNodeId !== 0 && this._sabSession !== null) {
      const rect = this._sabSession.getRect(this._sabNodeId);
      if (rect && (rect.width > 0 || rect.height > 0 || this._nativeView === undefined)) {
        return { width: rect.width, height: rect.height };
      }
    }
    const native = this._nativeView as
      | { getWidth?: () => number; getHeight?: () => number }
      | undefined;
    if (this.kernelHost === null && native && typeof native.getWidth === 'function') {
      const density = this._getAndroidDensity() || 1;
      return {
        width: Number(native.getWidth()) / density,
        height: Number(native.getHeight?.() ?? 0) / density,
      };
    }
    return {
      width: Math.max(0, this._oldRight - this._oldLeft),
      height: Math.max(0, this._oldBottom - this._oldTop),
    };
  }

  getLocationInWindow(): { x: number; y: number } | undefined {
    if (this.kernelHost !== null && this.nodeId !== 0) {
      this._syncRectFromKernel();
      return { x: this._layoutX, y: this._layoutY };
    }
    if (this._sabNodeId !== 0 && this._sabSession !== null) {
      const rect = this._sabSession.getRect(this._sabNodeId);
      if (rect) {
        return { x: rect.x, y: rect.y };
      }
    }
    if (!this._isAddedToNativeVisualTree && !this._hasBeenLaidOut) {
      return undefined;
    }
    return this._computeWindowOrigin();
  }

  getLocationOnScreen(): { x: number; y: number } | undefined {
    if (!this._isAddedToNativeVisualTree && !this._hasBeenLaidOut) {
      return undefined;
    }
    if (this.kernelHost !== null && this.nodeId !== 0) {
      this._syncRectFromKernel();
      return { x: this._layoutX, y: this._layoutY };
    }
    if (this._sabNodeId !== 0 && this._sabSession !== null) {
      const rect = this._sabSession.getRect(this._sabNodeId);
      if (rect) {
        return { x: rect.x, y: rect.y };
      }
    }
    return this._computeWindowOrigin();
  }

  getLocationRelativeTo(otherView: View): { x: number; y: number } {
    const absPos = (v: View): { x: number; y: number } => {
      let x = 0;
      let y = 0;
      let cur: ViewBase | null | undefined = v;
      while (cur instanceof View) {
        cur._syncRectFromKernel();
        x += cur._oldLeft;
        y += cur._oldTop;
        cur = cur.parent;
      }
      return { x, y };
    };
    const mine = absPos(this);
    const theirs = absPos(otherView);
    return { x: mine.x - theirs.x, y: mine.y - theirs.y };
  }

  [widthProperty.setNative](value: LengthValue): void {
    if (this.kernelHost !== null && this.nodeId !== 0) {
      const dim = parseDimension(value);
      this.kernelHost.setStyleF32(this.nodeId, CompatStyleProp.WIDTH, dim.value, dim.unit);
      return;
    }
    if (this._sabNodeId !== 0 && this._sabSession !== null) {
      this._sabSession.setLengthF32(this._sabNodeId, StandardLayoutF32Prop.WIDTH, value);
      return;
    }
    this._syncSelfToAndroidParent();
  }

  [heightProperty.setNative](value: LengthValue): void {
    if (this.kernelHost !== null && this.nodeId !== 0) {
      const dim = parseDimension(value);
      this.kernelHost.setStyleF32(this.nodeId, CompatStyleProp.HEIGHT, dim.value, dim.unit);
      return;
    }
    if (this._sabNodeId !== 0 && this._sabSession !== null) {
      this._sabSession.setLengthF32(this._sabNodeId, StandardLayoutF32Prop.HEIGHT, value);
      return;
    }
    this._syncSelfToAndroidParent();
  }

  [minWidthProperty.setNative](value: LengthValue): void {
    if (this.kernelHost !== null && this.nodeId !== 0) {
      const dim = parseDimension(value);
      this.kernelHost.setStyleF32(this.nodeId, CompatStyleProp.MIN_WIDTH, dim.value, dim.unit);
      return;
    }
    if (this._sabNodeId !== 0 && this._sabSession !== null) {
      this._sabSession.setLengthF32(this._sabNodeId, StandardLayoutF32Prop.MIN_WIDTH, value);
      return;
    }
    this._syncSelfToAndroidParent();
  }

  [minHeightProperty.setNative](value: LengthValue): void {
    if (this.kernelHost !== null && this.nodeId !== 0) {
      const dim = parseDimension(value);
      this.kernelHost.setStyleF32(this.nodeId, CompatStyleProp.MIN_HEIGHT, dim.value, dim.unit);
      return;
    }
    if (this._sabNodeId !== 0 && this._sabSession !== null) {
      this._sabSession.setLengthF32(this._sabNodeId, StandardLayoutF32Prop.MIN_HEIGHT, value);
      return;
    }
    this._syncSelfToAndroidParent();
  }

  [maxWidthProperty.setNative](value: LengthValue): void {
    if (this.kernelHost !== null && this.nodeId !== 0) {
      const dim = parseDimension(value);
      this.kernelHost.setStyleF32(this.nodeId, CompatStyleProp.MAX_WIDTH, dim.value, dim.unit);
      return;
    }
    if (this._sabNodeId !== 0 && this._sabSession !== null) {
      this._sabSession.setLengthF32(this._sabNodeId, StandardLayoutF32Prop.MAX_WIDTH, value);
      return;
    }
    this._syncSelfToAndroidParent();
  }

  [maxHeightProperty.setNative](value: LengthValue): void {
    if (this.kernelHost !== null && this.nodeId !== 0) {
      const dim = parseDimension(value);
      this.kernelHost.setStyleF32(this.nodeId, CompatStyleProp.MAX_HEIGHT, dim.value, dim.unit);
      return;
    }
    if (this._sabNodeId !== 0 && this._sabSession !== null) {
      this._sabSession.setLengthF32(this._sabNodeId, StandardLayoutF32Prop.MAX_HEIGHT, value);
      return;
    }
    this._syncSelfToAndroidParent();
  }

  [marginTopProperty.setNative](value: any): void {
    if (this.kernelHost !== null && this.nodeId !== 0) {
      const n = typeof value === 'number' ? value : 0;
      this.kernelHost.setStyleEdgesF32(this.nodeId, CompatStyleProp.MARGIN, n, CompatEdgeMask.TOP);
      return;
    }
    if (this._sabNodeId !== 0 && this._sabSession !== null) {
      if (this._isBatchSyncingAndroidMount) {
        this._androidBatchFlags |= ANDROID_BATCH_MARGIN_DIRTY;
      } else {
        this._sabSession.setLayoutF32(
          this._sabNodeId,
          StandardLayoutF32Prop.MARGIN_TOP,
          typeof value === 'number' && Number.isFinite(value) ? value : 0,
        );
      }
      return;
    }
    this._syncSelfToAndroidParent();
  }

  [marginRightProperty.setNative](value: any): void {
    if (this.kernelHost !== null && this.nodeId !== 0) {
      const n = typeof value === 'number' ? value : 0;
      this.kernelHost.setStyleEdgesF32(this.nodeId, CompatStyleProp.MARGIN, n, CompatEdgeMask.RIGHT);
      return;
    }
    if (this._sabNodeId !== 0 && this._sabSession !== null) {
      if (this._isBatchSyncingAndroidMount) {
        this._androidBatchFlags |= ANDROID_BATCH_MARGIN_DIRTY;
      } else {
        this._sabSession.setLayoutF32(
          this._sabNodeId,
          StandardLayoutF32Prop.MARGIN_RIGHT,
          typeof value === 'number' && Number.isFinite(value) ? value : 0,
        );
      }
      return;
    }
    this._syncSelfToAndroidParent();
  }

  [marginBottomProperty.setNative](value: any): void {
    if (this.kernelHost !== null && this.nodeId !== 0) {
      const n = typeof value === 'number' ? value : 0;
      this.kernelHost.setStyleEdgesF32(this.nodeId, CompatStyleProp.MARGIN, n, CompatEdgeMask.BOTTOM);
      return;
    }
    if (this._sabNodeId !== 0 && this._sabSession !== null) {
      if (this._isBatchSyncingAndroidMount) {
        this._androidBatchFlags |= ANDROID_BATCH_MARGIN_DIRTY;
      } else {
        this._sabSession.setLayoutF32(
          this._sabNodeId,
          StandardLayoutF32Prop.MARGIN_BOTTOM,
          typeof value === 'number' && Number.isFinite(value) ? value : 0,
        );
      }
      return;
    }
    this._syncSelfToAndroidParent();
  }

  [marginLeftProperty.setNative](value: any): void {
    if (this.kernelHost !== null && this.nodeId !== 0) {
      const n = typeof value === 'number' ? value : 0;
      this.kernelHost.setStyleEdgesF32(this.nodeId, CompatStyleProp.MARGIN, n, CompatEdgeMask.LEFT);
      return;
    }
    if (this._sabNodeId !== 0 && this._sabSession !== null) {
      if (this._isBatchSyncingAndroidMount) {
        this._androidBatchFlags |= ANDROID_BATCH_MARGIN_DIRTY;
      } else {
        this._sabSession.setLayoutF32(
          this._sabNodeId,
          StandardLayoutF32Prop.MARGIN_LEFT,
          typeof value === 'number' && Number.isFinite(value) ? value : 0,
        );
      }
      return;
    }
    this._syncSelfToAndroidParent();
  }

  [paddingTopProperty.setNative](value: number): void {
    if (this.kernelHost !== null && this.nodeId !== 0) {
      this.kernelHost.setStyleEdgesF32(this.nodeId, CompatStyleProp.PADDING, value, CompatEdgeMask.TOP);
      return;
    }
    if (this._sabNodeId !== 0 && this._sabSession !== null && !this._sabHosted) {
      if (this._isBatchSyncingAndroidMount) {
        this._androidBatchFlags |= ANDROID_BATCH_PADDING_DIRTY;
      } else {
        this._sabSession.setLayoutF32(this._sabNodeId, StandardLayoutF32Prop.PADDING_TOP, value);
      }
      return;
    }
    this._syncAndroidPadding();
  }

  [paddingRightProperty.setNative](value: number): void {
    if (this.kernelHost !== null && this.nodeId !== 0) {
      this.kernelHost.setStyleEdgesF32(this.nodeId, CompatStyleProp.PADDING, value, CompatEdgeMask.RIGHT);
      return;
    }
    if (this._sabNodeId !== 0 && this._sabSession !== null && !this._sabHosted) {
      if (this._isBatchSyncingAndroidMount) {
        this._androidBatchFlags |= ANDROID_BATCH_PADDING_DIRTY;
      } else {
        this._sabSession.setLayoutF32(this._sabNodeId, StandardLayoutF32Prop.PADDING_RIGHT, value);
      }
      return;
    }
    this._syncAndroidPadding();
  }

  [paddingBottomProperty.setNative](value: number): void {
    if (this.kernelHost !== null && this.nodeId !== 0) {
      this.kernelHost.setStyleEdgesF32(this.nodeId, CompatStyleProp.PADDING, value, CompatEdgeMask.BOTTOM);
      return;
    }
    if (this._sabNodeId !== 0 && this._sabSession !== null && !this._sabHosted) {
      if (this._isBatchSyncingAndroidMount) {
        this._androidBatchFlags |= ANDROID_BATCH_PADDING_DIRTY;
      } else {
        this._sabSession.setLayoutF32(this._sabNodeId, StandardLayoutF32Prop.PADDING_BOTTOM, value);
      }
      return;
    }
    this._syncAndroidPadding();
  }

  [paddingLeftProperty.setNative](value: number): void {
    if (this.kernelHost !== null && this.nodeId !== 0) {
      this.kernelHost.setStyleEdgesF32(this.nodeId, CompatStyleProp.PADDING, value, CompatEdgeMask.LEFT);
      return;
    }
    if (this._sabNodeId !== 0 && this._sabSession !== null && !this._sabHosted) {
      if (this._isBatchSyncingAndroidMount) {
        this._androidBatchFlags |= ANDROID_BATCH_PADDING_DIRTY;
      } else {
        this._sabSession.setLayoutF32(this._sabNodeId, StandardLayoutF32Prop.PADDING_LEFT, value);
      }
      return;
    }
    this._syncAndroidPadding();
  }

  [horizontalAlignmentProperty.setNative](value: HorizontalAlignmentValue): void {
    if (this._sabNodeId !== 0 && this._sabSession !== null) {
      const mapped =
        value === 'left' ? 1 : value === 'center' ? 2 : value === 'right' ? 3 : 0;
      this._sabSession.setLayoutI32(
        this._sabNodeId,
        StandardLayoutI32Prop.HORIZONTAL_ALIGNMENT,
        mapped,
      );
      return;
    }
    this._syncSelfToAndroidParent();
  }

  [verticalAlignmentProperty.setNative](value: VerticalAlignmentValue): void {
    if (this._sabNodeId !== 0 && this._sabSession !== null) {
      const mapped =
        value === 'top'
          ? 1
          : value === 'middle' || value === 'center'
            ? 2
            : value === 'bottom'
              ? 3
              : 0;
      this._sabSession.setLayoutI32(
        this._sabNodeId,
        StandardLayoutI32Prop.VERTICAL_ALIGNMENT,
        mapped,
      );
      return;
    }
    this._syncSelfToAndroidParent();
  }

  [backgroundInternalProperty.setNative](value: unknown): void {
    this._redrawNativeBackground(value);
  }

  [fontInternalProperty.setNative](_value: unknown): void {
    // Hook for subclasses and lifecycle font synchronization
  }

  [backgroundColorProperty.setNative](value: string | number | CssColorLike | undefined): void {
    if (this.kernelHost !== null && this.nodeId !== 0) {
      this.kernelHost.setHostBgColor(this.nodeId, parseColorToRgba(colorToPrimitive(value)));
    }
  }

  declare private _androidA11yDelegate: unknown;

  private _syncAndroidAccessibilityDelegate(): void {
    const native = this.nativeViewProtected as
      | { setAccessibilityDelegate?: (d: unknown) => void; getContext?: () => any }
      | undefined;
    if (this.kernelHost !== null || !native) {
      return;
    }
    const nsRuntime = getAndroidExperimentNamespace()?.NsAndroidRuntime;
    if (nsRuntime && typeof nsRuntime.applyAccessibilityRole === 'function') {
      const role = (this as any).accessibilityRole;
      const tid = (this as any).testID;
      nsRuntime.applyAccessibilityRole(
        native,
        role ? String(role) : null,
        tid ? String(tid) : null,
      );
      return;
    }
    if (typeof native.setAccessibilityDelegate !== 'function') {
      return;
    }
    const g = globalThis as Record<string, any>;
    if (!g.android?.view?.View?.AccessibilityDelegate) {
      return;
    }
    try {
      const ctx = native.getContext?.() ?? this._context;
      const mgr = ctx?.getSystemService?.(g.android.content.Context.ACCESSIBILITY_SERVICE);
      const enabled = Boolean(mgr?.isEnabled?.());
      const touchExploration = enabled && Boolean(mgr?.isTouchExplorationEnabled?.());
      const hasExplicitA11y = Boolean(
        (this as any).accessibilityRole || (this as any).testID,
      );
      if (!enabled || (!touchExploration && !hasExplicitA11y)) {
        return;
      }
      const roleClassMap: Record<string, string> = {
        button: 'android.widget.Button',
        link: 'android.widget.Button',
        image: 'android.widget.ImageView',
        imagebutton: 'android.widget.ImageButton',
        checkbox: 'android.widget.CheckBox',
        switch: 'android.widget.Switch',
        radiobutton: 'android.widget.RadioButton',
        progressbar: 'android.widget.ProgressBar',
        search: 'android.widget.EditText',
        text: 'android.widget.TextView',
      };
      const owner = this;
      const Delegate = g.android.view.View.AccessibilityDelegate.extend({
        onInitializeAccessibilityNodeInfo(host: any, info: any) {
          this.super.onInitializeAccessibilityNodeInfo(host, info);
          const tid = (owner as any).testID;
          if (tid && typeof info.setViewIdResourceName === 'function') {
            info.setViewIdResourceName(String(tid));
          }
          const role = (owner as any).accessibilityRole;
          if (role && roleClassMap[String(role).toLowerCase()]) {
            info.setClassName(roleClassMap[String(role).toLowerCase()]);
          }
        },
      });
      this._androidA11yDelegate = new Delegate();
      native.setAccessibilityDelegate(this._androidA11yDelegate);
    } catch {
      // ignore if accessibility delegate cannot be created
    }
  }

  [isEnabledProperty.setNative](value: boolean): void {
    if (this.kernelHost === null && this._sabNodeId !== 0 && this._sabSession !== null && !this._sabHosted) {
      this._sabSession.setLayoutI32(
        this._sabNodeId,
        StandardLayoutI32Prop.IS_ENABLED,
        value ? 1 : 0,
      );
      return;
    }
    const native = this._nativeView as { setEnabled?: (v: boolean) => void } | undefined;
    if (this.kernelHost === null && native && typeof native.setEnabled === 'function') {
      native.setEnabled(Boolean(value));
    }
  }

  [accessibilityLabelProperty.setNative](value: string | undefined): void {
    if (this.kernelHost === null && this._sabNodeId !== 0 && this._sabSession !== null && !this._sabHosted) {
      this._sabSession.setA11yStr(
        this._sabNodeId,
        StandardA11yProp.LABEL,
        value && value.length > 0 ? String(value) : '',
      );
      return;
    }
    const native = this._nativeView as
      | { setContentDescription?: (v: string | null) => void }
      | undefined;
    if (this.kernelHost === null && native && typeof native.setContentDescription === 'function') {
      native.setContentDescription(value && value.length > 0 ? String(value) : null);
    }
  }

  [accessibilityRoleProperty.setNative](value: string | undefined): void {
    if (this.kernelHost === null && this._sabNodeId !== 0 && this._sabSession !== null && !this._sabHosted) {
      this._sabSession.setA11yI32(
        this._sabNodeId,
        StandardA11yProp.ROLE,
        mapStandardSabA11yRole(value),
      );
      if (this._nativeView === undefined) {
        return;
      }
    }
    this._syncAndroidAccessibilityDelegate();
  }

  [testIDProperty.setNative](value: string | undefined): void {
    if (this.kernelHost === null && this._sabNodeId !== 0 && this._sabSession !== null && !this._sabHosted) {
      this._sabSession.setA11yStr(
        this._sabNodeId,
        StandardA11yProp.IDENTIFIER,
        value && value.length > 0 ? String(value) : '',
      );
      if (this._nativeView === undefined) {
        return;
      }
    }
    this._syncAndroidAccessibilityDelegate();
  }

  [fontWeightProperty.setNative](value: string | number): void {
    if (this.kernelHost !== null || (this._sabNodeId !== 0 && !this._sabHosted)) return;
    applyAndroidFontWeight(this._nativeView, value);
  }

  [opacityProperty.setNative](value: number): void {
    if (this.kernelHost !== null && this.nodeId !== 0) {
      this.kernelHost.setHostOpacity(this.nodeId, value);
      return;
    }
    if (this._sabNodeId !== 0 && this._sabSession !== null && !this._sabHosted) {
      this._sabSession.setOpacity(this._sabNodeId, value);
      return;
    }
    const native = this._nativeView as { setAlpha?: (a: number) => void } | undefined;
    if (native && typeof native.setAlpha === 'function') {
      native.setAlpha(value);
    }
  }

  [visibilityProperty.setNative](value: VisibilityValue): void {
    if (this.kernelHost !== null && this.nodeId !== 0) {
      const mapped = mapVisibility(value);
      this.kernelHost.setHostVisibility(this.nodeId, mapped);
      this.kernelHost.setStyleI32(
        this.nodeId,
        CompatStyleProp.DISPLAY,
        mapped === CompatHostVisibility.COLLAPSED ? CompatDisplayMode.NONE : CompatDisplayMode.FLEX,
      );
      return;
    }
    if (this._sabNodeId !== 0 && this._sabSession !== null) {
      this._sabSession.setVisibility(this._sabNodeId, mapVisibility(value));
      if (!this._sabHosted) {
        return;
      }
    }
    const native = this._nativeView as { setVisibility?: (v: number) => void } | undefined;
    if (native && typeof native.setVisibility === 'function') {
      const normalized = (value ?? 'visible').trim().toLowerCase();
      const androidVis =
        normalized === 'hidden' ? 4 : normalized === 'collapse' || normalized === 'collapsed' ? 8 : 0;
      native.setVisibility(androidVis);
    }
  }

  [rotateProperty.setNative](value: number): void {
    if (this.kernelHost === null && this._sabNodeId !== 0 && this._sabSession !== null && !this._sabHosted) {
      this._sabSession.setLayoutF32(this._sabNodeId, StandardLayoutF32Prop.ROTATE, value);
      return;
    }
    const native = this._nativeView as { setRotation?: (r: number) => void } | undefined;
    native?.setRotation?.(value);
  }

  [scaleXProperty.setNative](value: number): void {
    if (this.kernelHost === null && this._sabNodeId !== 0 && this._sabSession !== null && !this._sabHosted) {
      this._sabSession.setLayoutF32(this._sabNodeId, StandardLayoutF32Prop.SCALE_X, value);
      return;
    }
    const native = this._nativeView as { setScaleX?: (s: number) => void } | undefined;
    native?.setScaleX?.(value);
  }

  [scaleYProperty.setNative](value: number): void {
    if (this.kernelHost === null && this._sabNodeId !== 0 && this._sabSession !== null && !this._sabHosted) {
      this._sabSession.setLayoutF32(this._sabNodeId, StandardLayoutF32Prop.SCALE_Y, value);
      return;
    }
    const native = this._nativeView as { setScaleY?: (s: number) => void } | undefined;
    native?.setScaleY?.(value);
  }

  [translateXProperty.setNative](value: number): void {
    if (this.kernelHost === null && this._sabNodeId !== 0 && this._sabSession !== null && !this._sabHosted) {
      this._sabSession.setLayoutF32(this._sabNodeId, StandardLayoutF32Prop.TRANSLATE_X, value);
      return;
    }
    const native = this._nativeView as { setTranslationX?: (x: number) => void } | undefined;
    if (native && typeof native.setTranslationX === 'function') {
      native.setTranslationX(value * this._getAndroidDensity());
    }
  }

  [translateYProperty.setNative](value: number): void {
    if (this.kernelHost === null && this._sabNodeId !== 0 && this._sabSession !== null && !this._sabHosted) {
      this._sabSession.setLayoutF32(this._sabNodeId, StandardLayoutF32Prop.TRANSLATE_Y, value);
      return;
    }
    const native = this._nativeView as { setTranslationY?: (y: number) => void } | undefined;
    if (native && typeof native.setTranslationY === 'function') {
      native.setTranslationY(value * this._getAndroidDensity());
    }
  }

  declare originX: number;
  declare originY: number;

  [originXProperty.setNative](value: number): void {
    if (this.kernelHost === null && this._sabNodeId !== 0 && this._sabSession !== null && !this._sabHosted) {
      this._sabSession.setHostTransform(this._sabNodeId, TransformProp.ORIGIN_X, value, 0);
      return;
    }
    const native = this._nativeView as
      | { setPivotX?: (x: number) => void; getWidth?: () => number }
      | undefined;
    if (native && typeof native.setPivotX === 'function') {
      const w =
        typeof native.getWidth === 'function' ? Number(native.getWidth()) || 0 : this.getActualSize().width;
      native.setPivotX(value * w);
    }
  }

  [originYProperty.setNative](value: number): void {
    if (this.kernelHost === null && this._sabNodeId !== 0 && this._sabSession !== null && !this._sabHosted) {
      this._sabSession.setHostTransform(this._sabNodeId, TransformProp.ORIGIN_Y, value, 0);
      return;
    }
    const native = this._nativeView as
      | { setPivotY?: (y: number) => void; getHeight?: () => number }
      | undefined;
    if (native && typeof native.setPivotY === 'function') {
      const h =
        typeof native.getHeight === 'function' ? Number(native.getHeight()) || 0 : this.getActualSize().height;
      native.setPivotY(value * h);
    }
  }

  createAnimation(animationDefinition: AnimationDefinition): Animation {
    return new Animation([{ ...animationDefinition, target: this }]);
  }

  animate(animationDefinition: AnimationDefinition): AnimationPromise {
    return this.createAnimation(animationDefinition).play();
  }

  _addAnimation(animation: Animation): void {
    registerViewAnimation(this, animation);
  }

  _removeAnimation(animation: Animation): boolean {
    const removed = unregisterViewAnimation(this, animation);
    if (removed && animation.isPlaying) {
      animation.cancel();
    }
    return removed;
  }

  override _stopAnimationsForTearDown(): void {
    stopViewAnimations(this);
  }

  [androidElevationProperty.setNative](value: number): void {
    if (this.kernelHost === null && this._sabNodeId !== 0 && this._sabSession !== null && !this._sabHosted) {
      this._sabSession.setLayoutF32(this._sabNodeId, StandardLayoutF32Prop.ELEVATION, value);
      return;
    }
    const native = this._nativeView as { setElevation?: (e: number) => void } | undefined;
    if (native && typeof native.setElevation === 'function') {
      native.setElevation(value > 0 ? value * this._getAndroidDensity() : 0);
    }
  }

  [clipToOutlineProperty.setNative](value: boolean): void {
    if (this.kernelHost === null && this._sabNodeId !== 0 && this._sabSession !== null && !this._sabHosted) {
      this._sabSession.setLayoutI32(this._sabNodeId, StandardLayoutI32Prop.CLIP_TO_OUTLINE, value ? 1 : 0);
      return;
    }
    const native = this._nativeView as { setClipToOutline?: (c: boolean) => void } | undefined;
    native?.setClipToOutline?.(Boolean(value));
  }

  [flexDirectionProperty.setNative](value: FlexDirectionValue): void {
    if (this.kernelHost !== null && this.nodeId !== 0) {
      this.kernelHost.setStyleI32(
        this.nodeId,
        CompatStyleProp.FLEX_DIRECTION,
        mapFlexDirection(value),
      );
    }
  }

  [flexWrapProperty.setNative](value: FlexWrapValue): void {
    if (this.kernelHost !== null && this.nodeId !== 0) {
      this.kernelHost.setStyleI32(this.nodeId, CompatStyleProp.FLEX_WRAP, mapFlexWrap(value));
    }
  }

  [flexGrowProperty.setNative](value: number): void {
    if (this.kernelHost !== null && this.nodeId !== 0) {
      this.kernelHost.setStyleF32(this.nodeId, CompatStyleProp.FLEX_GROW, value, CompatStyleUnit.POINTS);
      return;
    }
    if (this._sabNodeId !== 0 && this._sabSession !== null) {
      this._sabSession.setLayoutF32(this._sabNodeId, StandardLayoutF32Prop.FLEX_GROW, value);
      return;
    }
    this.parent?._onChildLayoutPropChanged(this, 'flexGrow');
  }

  [flexShrinkProperty.setNative](value: number): void {
    if (this.kernelHost !== null && this.nodeId !== 0) {
      this.kernelHost.setStyleF32(
        this.nodeId,
        CompatStyleProp.FLEX_SHRINK,
        value,
        CompatStyleUnit.POINTS,
      );
      return;
    }
    if (this._sabNodeId !== 0 && this._sabSession !== null) {
      this._sabSession.setLayoutF32(this._sabNodeId, StandardLayoutF32Prop.FLEX_SHRINK, value);
      return;
    }
    this.parent?._onChildLayoutPropChanged(this, 'flexShrink');
  }

  [flexBasisProperty.setNative](value: LengthValue): void {
    if (this.kernelHost !== null && this.nodeId !== 0) {
      const dim = parseDimension(value);
      this.kernelHost.setStyleF32(this.nodeId, CompatStyleProp.FLEX_BASIS, dim.value, dim.unit);
      return;
    }
    if (this._sabNodeId !== 0 && this._sabSession !== null) {
      this._sabSession.setLengthF32(this._sabNodeId, StandardLayoutF32Prop.FLEX_BASIS, value);
      return;
    }
    this.parent?._onChildLayoutPropChanged(this, 'flexBasis');
  }

  [gapProperty.setNative](value: number): void {
    if (this.kernelHost !== null && this.nodeId !== 0) {
      this.kernelHost.setStyleF32(this.nodeId, CompatStyleProp.GAP, value, CompatStyleUnit.POINTS);
    }
  }

  [rowGapProperty.setNative](value: number): void {
    if (this.kernelHost !== null && this.nodeId !== 0) {
      this.kernelHost.setStyleF32(this.nodeId, CompatStyleProp.ROW_GAP, value, CompatStyleUnit.POINTS);
    }
  }

  [columnGapProperty.setNative](value: number): void {
    if (this.kernelHost !== null && this.nodeId !== 0) {
      this.kernelHost.setStyleF32(
        this.nodeId,
        CompatStyleProp.COLUMN_GAP,
        value,
        CompatStyleUnit.POINTS,
      );
    }
  }

  [justifyContentProperty.setNative](value: JustifyContentValue): void {
    if (this.kernelHost !== null && this.nodeId !== 0) {
      this.kernelHost.setStyleI32(
        this.nodeId,
        CompatStyleProp.JUSTIFY_CONTENT,
        mapJustifyContent(value),
      );
    }
  }

  [alignItemsProperty.setNative](value: AlignItemsValue): void {
    if (this.kernelHost !== null && this.nodeId !== 0) {
      this.kernelHost.setStyleI32(this.nodeId, CompatStyleProp.ALIGN_ITEMS, mapAlignItems(value));
    }
  }

  [alignSelfProperty.setNative](value: AlignSelfValue): void {
    if (this.kernelHost !== null && this.nodeId !== 0) {
      this.kernelHost.setStyleI32(this.nodeId, CompatStyleProp.ALIGN_SELF, mapAlignSelf(value));
      return;
    }
    if (this._sabNodeId !== 0 && this._sabSession !== null) {
      this._sabSession.setLayoutI32(
        this._sabNodeId,
        StandardLayoutI32Prop.ALIGN_SELF,
        mapStandardSabAlignSelf(value),
      );
      return;
    }
    this.parent?._onChildLayoutPropChanged(this, 'alignSelf');
  }
}

(View.prototype as unknown as Record<string, unknown>)['_standardSabOpcode'] =
  StandardSabOpcode.CONTENT_VIEW;
markSabBuiltin(View.prototype.createNativeView);

// Default prototype values for headless/optional `View` fields (keeps Android view instances compact)
View.prototype.effectiveMinWidth = 0;
View.prototype.effectiveMinHeight = 0;
View.prototype.effectiveMaxWidth = Number.POSITIVE_INFINITY;
View.prototype.effectiveMaxHeight = Number.POSITIVE_INFINITY;
View.prototype.effectiveWidth = -2;
View.prototype.effectiveHeight = -2;
View.prototype.effectivePaddingTop = 0;
View.prototype.effectivePaddingRight = 0;
View.prototype.effectivePaddingBottom = 0;
View.prototype.effectivePaddingLeft = 0;
View.prototype.effectiveMarginTop = 0;
View.prototype.effectiveMarginRight = 0;
View.prototype.effectiveMarginBottom = 0;
View.prototype.effectiveMarginLeft = 0;
View.prototype.effectiveBorderTopWidth = 0;
View.prototype.effectiveBorderRightWidth = 0;
View.prototype.effectiveBorderBottomWidth = 0;
View.prototype.effectiveBorderLeftWidth = 0;
View.prototype._currentWidthMeasureSpec = 0;
View.prototype._currentHeightMeasureSpec = 0;
(View.prototype as unknown as Record<string, unknown>)['_isLayoutValid'] = false;
(View.prototype as unknown as Record<string, unknown>)['_isRaisingLayoutChanged'] = false;
(View.prototype as unknown as Record<string, unknown>)['_isFlushingHeadlessLayout'] = false;
(View.prototype as unknown as Record<string, unknown>)['_isMeasuredInCurrentPass'] = false;
(View.prototype as unknown as Record<string, unknown>)['_measuredWidth'] = 0;
(View.prototype as unknown as Record<string, unknown>)['_measuredHeight'] = 0;
(View.prototype as unknown as Record<string, unknown>)['_layoutX'] = 0;
(View.prototype as unknown as Record<string, unknown>)['_layoutY'] = 0;
(View.prototype as unknown as Record<string, unknown>)['_oldLeft'] = 0;
(View.prototype as unknown as Record<string, unknown>)['_oldTop'] = 0;
(View.prototype as unknown as Record<string, unknown>)['_oldRight'] = 0;
(View.prototype as unknown as Record<string, unknown>)['_oldBottom'] = 0;
(View.prototype as unknown as Record<string, unknown>)['_lastWindowX'] = Number.NaN;
(View.prototype as unknown as Record<string, unknown>)['_lastWindowY'] = Number.NaN;
(View.prototype as unknown as Record<string, unknown>)['_hasBeenLaidOut'] = false;
(View.prototype as unknown as Record<string, unknown>)['_intrinsicMeasure'] = undefined;
(View.prototype as unknown as Record<string, unknown>)['_androidA11yDelegate'] = undefined;

widthProperty.register(View);
heightProperty.register(View);
minWidthProperty.register(View);
minHeightProperty.register(View);
maxWidthProperty.register(View);
maxHeightProperty.register(View);
marginTopProperty.register(View);
marginRightProperty.register(View);
marginBottomProperty.register(View);
marginLeftProperty.register(View);
marginProperty.register(View);
paddingTopProperty.register(View);
paddingRightProperty.register(View);
paddingBottomProperty.register(View);
paddingLeftProperty.register(View);
paddingProperty.register(View);
backgroundInternalProperty.register(View);
fontInternalProperty.register(View);
backgroundColorProperty.register(View);
backgroundImageProperty.register(View);
backgroundRepeatProperty.register(View);
backgroundSizeProperty.register(View);
backgroundPositionProperty.register(View);
backgroundProperty.register(View);
borderTopWidthProperty.register(View);
borderRightWidthProperty.register(View);
borderBottomWidthProperty.register(View);
borderLeftWidthProperty.register(View);
borderWidthProperty.register(View);
borderTopColorProperty.register(View);
borderRightColorProperty.register(View);
borderBottomColorProperty.register(View);
borderLeftColorProperty.register(View);
borderColorProperty.register(View);
borderTopLeftRadiusProperty.register(View);
borderTopRightRadiusProperty.register(View);
borderBottomRightRadiusProperty.register(View);
borderBottomLeftRadiusProperty.register(View);
borderRadiusProperty.register(View);
opacityProperty.register(View);
visibilityProperty.register(View);
flexDirectionProperty.register(View);
flexWrapProperty.register(View);
flexGrowProperty.register(View);
flexShrinkProperty.register(View);
flexBasisProperty.register(View);
gapProperty.register(View);
rowGapProperty.register(View);
columnGapProperty.register(View);
justifyContentProperty.register(View);
alignItemsProperty.register(View);
alignSelfProperty.register(View);
alignContentProperty.register(View);
orderProperty.register(View);
horizontalAlignmentProperty.register(View);
verticalAlignmentProperty.register(View);
colorProperty.register(View);
fontSizeProperty.register(View);
fontFamilyProperty.register(View);
fontWeightProperty.register(View);
fontStyleProperty.register(View);
fontProperty.register(View);
textAlignmentProperty.register(View);
textDecorationProperty.register(View);
textTransformProperty.register(View);
whiteSpaceProperty.register(View);
textOverflowProperty.register(View);
letterSpacingProperty.register(View);
lineHeightProperty.register(View);
clipPathProperty.register(View);
zIndexProperty.register(View);
boxShadowProperty.register(View);
directionProperty.register(View);
cornerShapeProperty.register(View);
iosCornerShapeProperty.register(View);
translateXProperty.register(View);
translateYProperty.register(View);
scaleXProperty.register(View);
scaleYProperty.register(View);
rotateProperty.register(View);
rotateXProperty.register(View);
rotateYProperty.register(View);
originXProperty.register(View);
originYProperty.register(View);
androidElevationProperty.register(View);
clipToOutlineProperty.register(View);
isEnabledProperty.register(View);
accessibilityLabelProperty.register(View);
accessibilityRoleProperty.register(View);
testIDProperty.register(View);
isUserInteractionEnabledProperty.register(View);
automationTextProperty.register(View);
rowProperty.register(View);
columnProperty.register(View);
rowSpanProperty.register(View);
columnSpanProperty.register(View);
dockProperty.register(View);
leftProperty.register(View);
topProperty.register(View);

// Lazy fallback getters for `backgroundInternal` / `fontInternal` when sub-properties were written
// via the zero-allocation dirty-flag fast path (explicit assignments still take precedence).
{
  const bgDesc = Object.getOwnPropertyDescriptor(View.prototype, 'backgroundInternal');
  if (bgDesc && bgDesc.get) {
    const origBgGet = bgDesc.get;
    const lazyBgDesc: PropertyDescriptor = {
      configurable: true,
      enumerable: true,
      get(this: View): unknown {
        if (backgroundInternalProperty.key in this) {
          return origBgGet.call(this);
        }
        return ((this as unknown as { _internalSyncFlags: number })._internalSyncFlags &
          INTERNAL_BG_SET) !==
          0
          ? this._buildBackgroundInternalSnapshot()
          : undefined;
      },
    };
    if (bgDesc.set) {
      lazyBgDesc.set = bgDesc.set;
    }
    Object.defineProperty(View.prototype, 'backgroundInternal', lazyBgDesc);
    Object.defineProperty(View.prototype, 'background-internal', lazyBgDesc);
  }

  const fontDesc = Object.getOwnPropertyDescriptor(View.prototype, 'fontInternal');
  if (fontDesc && fontDesc.get) {
    const origFontGet = fontDesc.get;
    const lazyFontDesc: PropertyDescriptor = {
      configurable: true,
      enumerable: true,
      get(this: View): unknown {
        if (fontInternalProperty.key in this) {
          return origFontGet.call(this);
        }
        return ((this as unknown as { _internalSyncFlags: number })._internalSyncFlags &
          INTERNAL_FONT_SET) !==
          0
          ? this._buildFontInternalSnapshot()
          : undefined;
      },
    };
    if (fontDesc.set) {
      lazyFontDesc.set = fontDesc.set;
    }
    Object.defineProperty(View.prototype, 'fontInternal', lazyFontDesc);
    Object.defineProperty(View.prototype, 'font-internal', lazyFontDesc);
  }
}

// Intercept CSS-wide keywords (`initial`, `unset`, `revert`, `inherit`) on direct `View` CSS property writes
function matchCssWideKeyword(value: string): string | null {
  if (value.length < 5) {
    return null;
  }
  const c0 = value.charCodeAt(0);
  // Fast reject '#', digits, and ASCII letters other than i/I, u/U, r/R, or leading whitespace
  if (
    c0 === 35 /* '#' */ ||
    (c0 >= 48 && c0 <= 57) /* '0'-'9' */ ||
    (c0 > 32 && c0 !== 105 && c0 !== 73 && c0 !== 117 && c0 !== 85 && c0 !== 114 && c0 !== 82)
  ) {
    return null;
  }
  const lowered = value.trim().toLowerCase();
  if (
    lowered === 'initial' ||
    lowered === 'unset' ||
    lowered === 'revert' ||
    lowered === 'inherit'
  ) {
    return lowered;
  }
  return null;
}

function installCssKeywordInterception(
  prop: CssProperty<View, any> | ShorthandProperty<View, any>,
): void {
  const desc = Object.getOwnPropertyDescriptor(View.prototype, prop.name);
  if (!desc || !desc.set) {
    return;
  }
  const origSet = desc.set;
  const cssName = prop.cssName;
  const isInherited = prop instanceof InheritedCssProperty;
  const wrappedSet = function (this: View, value: unknown): void {
    if (typeof value === 'string') {
      const lowered = matchCssWideKeyword(value);
      if (lowered !== null) {
        // Match `@nativescript/core` css-keywords-tests: `inherit` on non-inherited properties resets to default
        const effectiveKeyword = !isInherited && lowered === 'inherit' ? 'unset' : lowered;
        applyCssPropertyValue(this, cssName, effectiveKeyword, 'local');
        return;
      }
    }
    origSet.call(this, value);
  };
  const nextDesc: PropertyDescriptor = {
    configurable: true,
    enumerable: true,
    set: wrappedSet,
  };
  if (desc.get) {
    nextDesc.get = desc.get;
  }
  Object.defineProperty(View.prototype, prop.name, nextDesc);
  if (cssName && cssName !== prop.name) {
    Object.defineProperty(View.prototype, cssName, nextDesc);
  }
}

for (const cssProp of [
  colorProperty,
  backgroundColorProperty,
  borderColorProperty,
  borderTopColorProperty,
  borderRightColorProperty,
  borderBottomColorProperty,
  borderLeftColorProperty,
  fontSizeProperty,
  fontFamilyProperty,
  fontWeightProperty,
  fontStyleProperty,
  fontProperty,
  textAlignmentProperty,
  textDecorationProperty,
  textTransformProperty,
  whiteSpaceProperty,
  visibilityProperty,
  widthProperty,
  heightProperty,
  minWidthProperty,
  minHeightProperty,
  maxWidthProperty,
  maxHeightProperty,
]) {
  installCssKeywordInterception(cssProp);
}

/**
 * Traverse every descendant of `view` in depth-first order.
 * Mirrors `@nativescript/core`'s standalone `eachDescendant(view, callback)` export.
 */
export function eachDescendant(view: ViewBase, callback: (child: ViewBase) => boolean): void {
  if (!view || typeof view.eachDescendant !== 'function') {
    return;
  }
  view.eachDescendant(callback);
}

/**
 * Find the first view matching `id` starting at `view` and traversing its descendants.
 * Mirrors `@nativescript/core`'s standalone `getViewById(view, id)` export.
 */
export function getViewById<T extends ViewBase = ViewBase>(
  view: ViewBase,
  id: string,
): T | undefined {
  if (!view || typeof view.getViewById !== 'function') {
    return undefined;
  }
  return view.getViewById<T>(id);
}

/**
 * Android native View/Drawable helper matching `@nativescript/core/ui/core/view`'s `AndroidHelper`.
 */
export const AndroidHelper = {
  getCopyOrDrawable(drawable: any, resources: any): any {
    if (drawable) {
      const constantState = drawable.getConstantState?.();
      if (constantState) {
        try {
          return constantState.newDrawable(resources);
        } catch {
          return constantState.newDrawable();
        }
      }
    }
    return drawable;
  },

  getDrawableColor(drawable: any): CssColorLike | undefined {
    if (!drawable) {
      return undefined;
    }
    try {
      const g = globalThis as Record<string, any>;
      const ColorDrawable = g.android?.graphics?.drawable?.ColorDrawable;
      const GradientDrawable = g.android?.graphics?.drawable?.GradientDrawable;
      const StateListDrawable = g.android?.graphics?.drawable?.StateListDrawable;
      const LayerDrawable = g.android?.graphics?.drawable?.LayerDrawable;

      if (ColorDrawable && drawable instanceof ColorDrawable) {
        const argb = Number(drawable.getColor());
        return parseCssColorValue(argb);
      }
      if (GradientDrawable && drawable instanceof GradientDrawable) {
        const csl = drawable.getColor?.();
        if (csl && typeof csl.getDefaultColor === 'function') {
          return parseCssColorValue(Number(csl.getDefaultColor()));
        }
      }
      if (StateListDrawable && drawable instanceof StateListDrawable) {
        const current = drawable.getCurrent?.();
        if (current && current !== drawable) {
          return AndroidHelper.getDrawableColor(current);
        }
      }
      if (LayerDrawable && drawable instanceof LayerDrawable) {
        const count = Number(drawable.getNumberOfLayers?.() ?? 0);
        for (let i = count - 1; i >= 0; i--) {
          const found = AndroidHelper.getDrawableColor(drawable.getDrawable(i));
          if (found !== undefined) {
            return found;
          }
        }
      }
      if (typeof drawable.getColor === 'function') {
        const c = drawable.getColor();
        if (typeof c === 'number') {
          return parseCssColorValue(c);
        }
        if (c && typeof c.getDefaultColor === 'function') {
          return parseCssColorValue(Number(c.getDefaultColor()));
        }
      }
    } catch {
      // ignore
    }
    return undefined;
  },
};
