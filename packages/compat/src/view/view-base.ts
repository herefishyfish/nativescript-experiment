/**
 * Base `ViewBase` class providing CSS scope/class/visual-state management, tree hierarchy,
 * native-view lifecycle, SAB/kernel mounting, and modal presentation.
 */

import {
  CssScope,
  addPseudoClass as cssAddPseudoClass,
  addVisualState as cssAddVisualState,
  applyInlineStyle,
  clearViewActiveCssScopeEntry,
  deletePseudoClass as cssDeletePseudoClass,
  getActiveCssScope,
  getApplicationCssVersion,
  getPseudoClasses,
  getSharedApplicationCssScope,
  goToVisualState as cssGoToVisualState,
  hasAnyCssScopesOrAppCss,
  removeVisualState as cssRemoveVisualState,
} from '../css/css-tree.js';
import type { KeyframeAnimationInfo } from '../css/keyframe-animation.js';
import { Style, flushPendingCssVarRefreshes, parseCssColorValue } from '../css/style.js';
import {
  CompatWidgetOpcode,
  type CompatKernelHost,
} from '../kernel-host.js';
import { Observable, WrappedValue, type PropertyChangeData } from '../observable.js';
import {
  unsetValue,
  type PropertyDescriptorLike,
  type PropertyHost,
  type UnsetValue,
} from '../properties.js';
import {
  getActiveStandardSabSession,
  markSabBuiltin,
  type StandardSabSession,
} from '../sab-android.js';
import {
  attachWinUIChild,
  createWinUIGrid,
  detachWinUIChild,
  getActiveNativeWindow,
  isWinUIPanel,
  isWindowsWinUIRuntime,
  type WindowsNativeWindow,
} from '../windows-winui.js';
import {
  addViewToViewBase,
  attachToParentInKernel,
  attachToParentInSab,
  closeViewBaseModal,
  insertChildInViewBase,
  removeChildFromViewBase,
  removeViewFromViewBase,
  requestLayoutFromStructuralMutation,
  resetInheritedPropertiesOnDetach,
  resumeViewBaseNativeUpdates,
  setupViewBaseUI,
  showViewBaseModal,
  tearDownViewBaseUI,
} from './view-base-lifecycle.js';
import {
  _rootModalViews,
  detectCompatPlatformCssInfo,
  isAdapterContainerNativeView,
  isHostableNativeView,
  mirrorCustomStyleNativeHooks,
  placeholders,
  viewState,
  type MountOptions,
  type NativeViewPlaceholder,
  type ShowModalOptions,
} from './view-types.js';

const ctorTypeInfoCache = new WeakMap<Function, { typeName: string; cssType: string }>();

function getCtorTypeInfo(ctor: Function): { typeName: string; cssType: string } {
  let info = ctorTypeInfoCache.get(ctor);
  if (info === undefined) {
    const typeName = (ctor.name || 'ViewBase').replace(/\$\d+$/, '');
    info = { typeName, cssType: typeName.toLowerCase() };
    ctorTypeInfoCache.set(ctor, info);
  }
  return info;
}

export class ViewBase extends Observable implements PropertyHost {
  static readonly loadedEvent = 'loaded';
  static readonly unloadedEvent = 'unloaded';
  static readonly layoutChangedEvent = 'layoutChanged';
  static readonly showingModallyEvent = 'showingModally';
  static readonly shownModallyEvent = 'shownModally';

  override _isViewBase = true;
  readonly _domId: number = ++viewState.nextDomId;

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
  /** Target SAB layout backend ID (`0` = session default `BACKEND_STANDARD`, `2` = `BACKEND_MASON`). */
  _sabBackendId = 0;
  /** Optional hook invoked when any CSS/style property changes on a Mason v2 node or foreign child. */
  _onMasonStylePropChanged?: ((propName: string) => void) | undefined;
  /** Optional hook invoked on Mason v2 views after CSS class/id/scope state changes to re-sync event masks. */
  declare _onMasonCssStateChanged: (() => void) | undefined;
  /** Standard SAB widget opcode (`0xB0..0xBB`) defaulted on each built-in class prototype. */
  declare _standardSabOpcode: number;

  /** @internal */ _parent: ViewBase | undefined = undefined;
  /** @internal */ _templateParent: ViewBase | undefined = undefined;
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
  declare private _cssType: string | undefined;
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
  /** @internal */ declare _hostedNativeView: unknown;
  /** @internal */ declare _nativeWindow: WindowsNativeWindow | undefined;

  get parent(): ViewBase | null {
    return this._parent as unknown as ViewBase | null;
  }

  set parent(value: ViewBase | null | undefined) {
    this._parent = value ?? undefined;
  }

  /**
   * Gets the template parent or the native parent. Sets the template parent.
   * Mirrors `@nativescript/core`'s `ViewBase.parentNode` (relied upon by `@nativescript/angular`).
   */
  get parentNode(): ViewBase | null {
    return (this._templateParent || this.parent) as ViewBase | null;
  }

  set parentNode(node: ViewBase | null | undefined) {
    this._templateParent = node ?? undefined;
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
    if (
      this._styleScope !== undefined ||
      this._activeCssScope !== undefined ||
      this._isAddedToNativeVisualTree ||
      this.isLoaded
    ) {
      this._onCssStateChange('id', old, next);
    }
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
    if (
      this._styleScope !== undefined ||
      this._activeCssScope !== undefined ||
      this._isAddedToNativeVisualTree ||
      this.isLoaded
    ) {
      this._onCssStateChange('class', old, next);
    }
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
    if (this._cssType !== undefined) {
      return this._cssType;
    }
    const ctor = this.constructor;
    return typeof ctor === 'function' ? getCtorTypeInfo(ctor).cssType : 'viewbase';
  }

  set cssType(value: string | undefined) {
    this._cssType = value ? String(value).toLowerCase() : undefined;
  }

  get typeName(): string {
    const ctor = this.constructor;
    return typeof ctor === 'function' ? getCtorTypeInfo(ctor).typeName : 'ViewBase';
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
      if (!child || typeof child._propagateActiveCssScope !== 'function') {
        return true;
      }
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
      return getSharedApplicationCssScope();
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

  _onCssStateChange(changeKind?: 'class' | 'id', prev?: string, next?: string): void {
    flushPendingCssVarRefreshes();
    const scope = this._getActiveCssScope();
    if (scope) {
      const opts = this.isLoaded
        ? { playAnimations: true, animationHooks: { immediate: true } }
        : undefined;
      if (changeKind === 'class') {
        scope.applyForClassChange(this, prev ?? '', next ?? '', opts);
      } else if (changeKind === 'id') {
        scope.applyForIdChange(this, prev ?? '', next ?? '', opts);
      } else {
        scope.apply(this, opts);
      }
    }
    this._onMasonCssStateChanged?.();
  }

  get cssPseudoClasses(): Set<string> {
    return getPseudoClasses(this);
  }

  addPseudoClass(name: string): void {
    this.addSinglePseudoClass(name);
  }

  deletePseudoClass(name: string): void {
    this.deleteSinglePseudoClass(name);
  }

  addSinglePseudoClass(name: string): void {
    if (!name) return;
    cssAddPseudoClass(this, name, this._getActiveCssScope());
  }

  deleteSinglePseudoClass(name: string): void {
    if (!name) return;
    cssDeletePseudoClass(this, name, this._getActiveCssScope());
  }

  _inheritStyleScope(scope: CssScope | undefined): void {
    if (this._styleScope !== undefined) {
      return;
    }
    this._setPropagatedCssScope(scope);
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
      if (!node || typeof node.eachChild !== 'function') {
        return;
      }
      node.eachChild((child) => {
        if (stopped) {
          return false;
        }
        if (!child || typeof child !== 'object') {
          return true;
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

  /** Optional lazy native view materializer overridden by adapter-backed Mason v2 views. */
  protected _resolveLazyNativeView(): unknown {
    return undefined;
  }

  /**
   * Lazy native view handle: on Standard Android SAB nodes (`_sabNodeId !== 0`), reading
   * `nativeViewProtected` / `nativeView` / `android` automatically flushes any pending SAB
   * batch and materializes + caches the real Android `View` via `NsAndroidRuntime.getNativeView`.
   * On WinUI 3 Mason v2 adapter-backed views, materializes `GetNativeView` lazily on first read.
   */
  get nativeViewProtected(): unknown {
    if (this._sabNodeId !== 0 && this._sabSession !== null) {
      if (this._nativeView === undefined) {
        this._nativeView = this._sabSession.materializeNativeView(this._sabNodeId);
      } else {
        this._sabSession.flushIfPending();
      }
    } else if (this._nativeView === undefined && this._hasNativeView) {
      const resolved = this._resolveLazyNativeView();
      if (resolved !== undefined) {
        this._nativeView = resolved;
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
  /** @internal */ _customContext?: any;

  get _context(): any {
    if (this._customContext !== undefined) {
      return this._customContext;
    }
    if (viewState.activeSetupContext !== undefined) {
      return viewState.activeSetupContext;
    }
    return this._isAddedToNativeVisualTree ? viewState.nativeViewBridge?.context : undefined;
  }

  get android(): any {
    return viewState.nativeViewBridge?.platform === 'android' ||
      this._sabSession !== null ||
      getActiveStandardSabSession() !== null ||
      typeof (globalThis as Record<string, unknown>)['android'] !== 'undefined'
      ? this.nativeViewProtected
      : undefined;
  }

  get ios(): any {
    return viewState.nativeViewBridge?.platform === 'ios' ? this.nativeViewProtected : undefined;
  }

  get windows(): any {
    return isWindowsWinUIRuntime() ? this.nativeViewProtected : undefined;
  }

  getNativeWindow(): WindowsNativeWindow | undefined {
    let cursor: ViewBase | undefined = this;
    while (cursor) {
      if (cursor._nativeWindow) {
        return cursor._nativeWindow;
      }
      cursor = cursor._parent;
    }
    return isWindowsWinUIRuntime() ? (getActiveNativeWindow() ?? undefined) : undefined;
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

  /** @internal */ _syncHostedNativeView(): void {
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
    const bridge = viewState.nativeViewBridge;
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
    if (this.kernelHost === null && isWindowsWinUIRuntime()) {
      const grid = createWinUIGrid();
      if (grid !== undefined) {
        return grid;
      }
    }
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
      if (child && typeof child.onLoaded === 'function') {
        child.onLoaded();
      }
    }
  }

  onUnloaded(): void {
    if (!this.isLoaded) {
      return;
    }
    for (const child of this._children) {
      if (child && typeof child.onUnloaded === 'function') {
        child.onUnloaded();
      }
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
    resumeViewBaseNativeUpdates.call(this, syncAllSetProperties);
  }

  onResumeNativeUpdates(): void {
    // Subclasses (e.g. MasonKit) may override to react when suspended native updates resume.
  }

  _parentChanged(_oldParent: ViewBase | null | undefined): void {
    // Subclasses may override to react to parent reassignment.
  }

  _resetValue(): void {
    // Subclasses (e.g. form/input controls) may override to reset their value.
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
    setupViewBaseUI.call(this, context, atIndex);
  }

  /** @internal */
  _attachToParentInSab(
    session: StandardSabSession,
    parent: ViewBase,
    atIndex?: number,
  ): void {
    attachToParentInSab.call(this, session, parent, atIndex);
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
      parentNative &&
      isWinUIPanel(parentNative) &&
      isHostableNativeView(childNative, parentNative)
    ) {
      attachWinUIChild(parentNative, childNative, atIndex);
      return;
    }
    if (isWindowsWinUIRuntime()) {
      return;
    }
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
    const parentNative = this.nativeViewProtected as
      | { removeView?: (v: unknown) => void }
      | undefined;
    const childNative = child.nativeViewProtected as
      | { getParent?: () => { removeView?: (v: unknown) => void } | null }
      | undefined;
    if (
      parentNative &&
      isWinUIPanel(parentNative) &&
      isHostableNativeView(childNative, parentNative)
    ) {
      detachWinUIChild(parentNative, childNative);
      return;
    }
    if (isWindowsWinUIRuntime()) {
      return;
    }
    const actualParent =
      childNative && typeof childNative.getParent === 'function'
        ? childNative.getParent()
        : null;
    if (
      actualParent &&
      typeof actualParent.removeView === 'function' &&
      !isAdapterContainerNativeView(actualParent) &&
      isHostableNativeView(childNative, actualParent)
    ) {
      actualParent.removeView(childNative);
      return;
    }
    if (child._sabNodeId === 0 && !isHostableNativeView(child._nativeView, this._nativeView)) {
      return;
    }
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

  /** @internal */
  _attachToParentInKernel(
    host: CompatKernelHost<any>,
    parent: ViewBase,
    atIndex?: number,
  ): void {
    attachToParentInKernel.call(this, host, parent, atIndex);
  }

  _stopAnimationsForTearDown(): void {
    // Subclasses (`View`) override to stop active animations on teardown.
  }

  _tearDownUI(force?: boolean): void {
    tearDownViewBaseUI.call(this, force);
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
    if (isWindowsWinUIRuntime()) {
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

  showModal(moduleNameOrView: string | ViewBase, options?: ShowModalOptions): ViewBase {
    return showViewBaseModal.call(this, moduleNameOrView, options);
  }

  closeModal(...args: any[]): void {
    closeViewBaseModal.call(this, ...args);
  }

  _closeAllModalViewsInternal(): void {
    const modals = _rootModalViews.slice().reverse();
    for (const modalView of modals) {
      modalView.closeModal();
    }
    if (this._modal) {
      this._modal.closeModal();
    }
  }

  _addView(view: ViewBase, atIndex?: number): void {
    this._addViewCore(view, atIndex);
  }

  _addViewCore(view: ViewBase, atIndex?: number): void {
    addViewToViewBase.call(this, view, atIndex);
  }

  _removeView(view: ViewBase): void {
    this._removeViewCore(view);
  }

  _removeViewCore(view: ViewBase): void {
    removeViewFromViewBase.call(this, view);
  }

  /** @internal */
  _requestLayoutFromStructuralMutation(): void {
    requestLayoutFromStructuralMutation.call(this);
  }

  _childIndexToNativeChildIndex(index?: number): number {
    const target = index === undefined || index < 0 ? this._children.length : Math.min(index, this._children.length);
    let nativeIdx = 0;
    for (let i = 0; i < target; i++) {
      const child = this._children[i] as (ViewBase & { _getNativeViewsCount?: () => number }) | undefined;
      if (!child) continue;
      nativeIdx += typeof child._getNativeViewsCount === 'function' ? child._getNativeViewsCount() : 1;
    }
    return nativeIdx;
  }

  _addViewToNativeVisualTree(child: ViewBase, atIndex?: number): boolean {
    this._attachChildNativeView(child, atIndex);
    return true;
  }

  _removeViewFromNativeVisualTree(child: ViewBase): void {
    this._detachChildNativeView(child);
    child._isAddedToNativeVisualTree = false;
  }

  /** @internal */
  _resetInheritedPropertiesOnDetach(child: ViewBase): void {
    resetInheritedPropertiesOnDetach.call(this, child);
  }

  addChild(child: ViewBase): void {
    this.insertChild(child, this._children.length);
  }

  insertChild(child: ViewBase, atIndex: number): void {
    insertChildInViewBase.call(this, child, atIndex);
  }

  removeChild(child: ViewBase): void {
    removeChildFromViewBase.call(this, child);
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
(ViewBase.prototype as unknown as Record<string, unknown>)['_cssType'] = undefined;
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
(ViewBase.prototype as unknown as Record<string, unknown>)['_nativeWindow'] = undefined;
(ViewBase.prototype as unknown as Record<string, unknown>)['_onMasonCssStateChanged'] = undefined;
(ViewBase.prototype as unknown as Record<string, unknown>)['_standardSabOpcode'] = 0;
(ViewBase.prototype.eachChild as { _usesChildrenArray?: boolean })._usesChildrenArray = true;
markSabBuiltin(ViewBase.prototype.createNativeView);
markSabBuiltin(ViewBase.prototype.initNativeView);
