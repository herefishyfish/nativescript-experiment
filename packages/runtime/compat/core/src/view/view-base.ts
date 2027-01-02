/**
 * Base `ViewBase` class providing CSS scope/class/visual-state management, tree hierarchy,
 * native-view lifecycle, SAB/kernel mounting, and modal presentation.
 *
 * Uses `import type` ONLY for CSS, Style, Android SAB, and WinUI 3 subsystems; runtime
 * integration is inverted through `ViewPlatformRegistry`.
 */

import type { CssScope } from '../css/css-tree.js';
import type { KeyframeAnimationInfo } from '../css/keyframe-animation.js';
import type { Style } from '../css/style.js';
import { CompatWidgetOpcode, type CompatKernelHost } from '../kernel-host.js';
import type { MasonHostAdapter } from '../mason/types.js';
import { Observable } from '../observable.js';
import type { PropertyDescriptorLike, PropertyHost, UnsetValue } from '../properties.js';
import type { StandardSabSession } from '../sab-android.js';
import type { WindowsNativeWindow } from '../windows-winui.js';
import { markViewSabBuiltin } from './platform-registry.js';
import {
  addViewBasePseudoClass,
  addViewBaseVisualState,
  applyRootOrModalSystemCssClassesOnViewBase,
  clearViewBaseCssScopeEntry,
  createViewBaseStyle,
  deleteViewBasePseudoClass,
  ensureStyleScopeOnViewBase,
  getActiveCssScopeOnViewBase,
  getViewBasePseudoClasses,
  goToViewBaseVisualState,
  onViewBaseCssStateChange,
  propagateActiveCssScopeOnViewBase,
  removeViewBaseVisualState,
  setInlineStyleOnViewBase,
  setViewBaseClassName,
  setViewBaseId,
  syncViewBaseCssClassesSet,
} from './view-base-css.js';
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
  attachChildNativeViewOnViewBase,
  childIndexToNativeChildIndexOnViewBase,
  createDefaultNativeViewOnViewBase,
  detachChildNativeViewOnViewBase,
  eachViewBaseDescendant,
  getViewBaseById,
  getViewBaseNativeWindow,
  installViewBasePrototypeDefaults,
  isViewBaseAndroidEnv,
  isViewBaseWindowsEnv,
  requestLayoutOnViewBase,
  syncHostedNativeViewOnViewBase,
} from './view-base-native.js';
import {
  _rootModalViews,
  viewState,
  type MountOptions,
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

/**
 * Optional internal hooks implemented by Mason, Proxy, and Gesture subsystems.
 * Declaration-merged onto `ViewBase` so callers access hooks directly with zero
 * `as unknown as` casts.
 */
export interface ViewBase {
  readonly isMason?: boolean | undefined;
  readonly isProxy?: boolean | undefined;
  readonly _isMasonScroll?: boolean | undefined;
  _cssPseudoClasses?: Set<string> | undefined;
  getGestureObservers?(type: number): unknown[] | undefined;
  _syncMasonAdapterProps?(adapter: MasonHostAdapter, nodeId: number): void;
  _onNativeScrollOffset?(scrollX: number, scrollY: number): void;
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
  /** Optional hook invoked when any CSS/style property changes on an externally synced node. */
  _onStylePropChanged?: ((propName: string) => void) | undefined;
  /** Optional hook invoked after CSS class/id/scope state changes on an externally synced node. */
  declare _onCssStateChanged: (() => void) | undefined;
  /** @deprecated Alias for `_onStylePropChanged` kept for legacy callers. */
  _onMasonStylePropChanged?: ((propName: string) => void) | undefined;
  /** @deprecated Alias for `_onCssStateChanged` kept for legacy callers. */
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
  /** @internal */ declare _hostedNativeView: unknown;
  /** @internal */ declare _nativeWindow: WindowsNativeWindow | undefined;
  /** @internal */ _customContext?: any;

  get parent(): ViewBase | null {
    return this._parent as unknown as ViewBase | null;
  }

  set parent(value: ViewBase | null | undefined) {
    this._parent = value ?? undefined;
  }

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
    setViewBaseId(this, value);
  }

  get className(): string {
    return this._className;
  }

  set className(value: string | UnsetValue | undefined | null) {
    setViewBaseClassName(this, value);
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
      syncViewBaseCssClassesSet(this);
    }
    return this._cssClasses;
  }

  /** @internal Add a system CSS class preserved across `className` writes. */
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
      syncViewBaseCssClassesSet(this);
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

  /** @internal Apply standard `@nativescript/core` root/modal system CSS classes. */
  _applyRootOrModalSystemCssClasses(isModal: boolean): void {
    applyRootOrModalSystemCssClassesOnViewBase(this, isModal);
  }

  get style(): Style {
    if (this._style === undefined) {
      this._style = createViewBaseStyle(this);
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
    setInlineStyleOnViewBase(this, style);
  }

  get styleScope(): CssScope | undefined {
    return this._styleScope;
  }

  set styleScope(scope: CssScope | undefined) {
    this._styleScope = scope;
    const effective = scope ?? this._parent?._getActiveCssScope();
    this._activeCssScope = effective;
    clearViewBaseCssScopeEntry(this);
    this._propagateActiveCssScope(effective);
  }

  protected _ensureStyleScope(): CssScope {
    return ensureStyleScopeOnViewBase(this);
  }

  _propagateActiveCssScope(scope: CssScope | undefined): void {
    propagateActiveCssScopeOnViewBase(this, scope);
  }

  _setPropagatedCssScope(scope: CssScope | undefined): void {
    this._activeCssScope = scope;
    if (scope === undefined) {
      clearViewBaseCssScopeEntry(this);
    }
    this._propagateActiveCssScope(scope);
  }

  _getActiveCssScope(): CssScope | undefined {
    return getActiveCssScopeOnViewBase(this);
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
    if (!cssString) return;
    const scope = this._ensureStyleScope();
    scope.addCss(cssString, cssFileName);
    this._onCssStateChange();
  }

  getKeyframeAnimationWithName(animationName: string): KeyframeAnimationInfo | null {
    const scope = this._getActiveCssScope();
    return scope ? scope.getKeyframeAnimationWithName(animationName) : null;
  }

  _onCssStateChange(changeKind?: 'class' | 'id', prev?: string, next?: string): void {
    onViewBaseCssStateChange(this, changeKind, prev, next);
  }

  get cssPseudoClasses(): Set<string> {
    return getViewBasePseudoClasses(this);
  }

  addPseudoClass(name: string): void {
    this.addSinglePseudoClass(name);
  }

  deletePseudoClass(name: string): void {
    this.deleteSinglePseudoClass(name);
  }

  addSinglePseudoClass(name: string): void {
    addViewBasePseudoClass(this, name);
  }

  deleteSinglePseudoClass(name: string): void {
    deleteViewBasePseudoClass(this, name);
  }

  _inheritStyleScope(scope: CssScope | undefined): void {
    if (this._styleScope !== undefined) return;
    this._setPropagatedCssScope(scope);
  }

  goToVisualState(state: string | null | undefined): void {
    goToViewBaseVisualState(this, state);
  }

  _goToVisualState(state: string | null | undefined): void {
    this.goToVisualState(state);
  }

  _addVisualState(state: string): void {
    addViewBaseVisualState(this, state);
  }

  _removeVisualState(state: string): void {
    removeViewBaseVisualState(this, state);
  }

  eachDescendant(callback: (child: ViewBase) => boolean): void {
    eachViewBaseDescendant(this, callback);
  }

  getViewById<T extends ViewBase = ViewBase>(id: string): T | undefined {
    return getViewBaseById<T>(this, id);
  }

  protected _resolveLazyNativeView(): unknown {
    return undefined;
  }

  get nativeViewProtected(): unknown {
    if (this._sabNodeId !== 0 && this._sabSession !== null) {
      if (this._nativeView === undefined) {
        this._nativeView = this._sabSession.materializeNativeView(this._sabNodeId);
      } else {
        this._sabSession.flushIfPending();
      }
    } else if (this._nativeView === undefined && this._hasNativeView) {
      const resolved = this._resolveLazyNativeView();
      if (resolved != null) {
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

  get _context(): any {
    if (this._customContext !== undefined) return this._customContext;
    if (viewState.activeSetupContext !== undefined) return viewState.activeSetupContext;
    return this._isAddedToNativeVisualTree ? viewState.nativeViewBridge?.context : undefined;
  }

  get android(): any {
    return isViewBaseAndroidEnv(this) ? this.nativeViewProtected : undefined;
  }

  get ios(): any {
    return viewState.nativeViewBridge?.platform === 'ios' ? this.nativeViewProtected : undefined;
  }

  get windows(): any {
    return isViewBaseWindowsEnv() ? this.nativeViewProtected : undefined;
  }

  getNativeWindow(): WindowsNativeWindow | undefined {
    return getViewBaseNativeWindow(this);
  }

  setNativeView(value: unknown): void {
    this.nativeViewProtected = value;
    this._syncHostedNativeView();
  }

  _syncHostedNativeView(): void {
    syncHostedNativeViewOnViewBase(this);
  }

  protected _getStandardSabSubtype(): number {
    return 0;
  }

  protected _syncSabOwnProps(_session: StandardSabSession, _nodeId: number): void {}
  _onSabUiEvent(_eventName: string, _value?: string): void {}
  _syncSabGestures(): void {}

  createNativeView(): unknown {
    return createDefaultNativeViewOnViewBase(this);
  }

  initNativeView(): void {}

  disposeNativeView(): void {
    this.nativeViewProtected = undefined;
  }

  onLoaded(): void {
    if (this.isLoaded) return;
    this.isLoaded = true;
    this.notify({ eventName: ViewBase.loadedEvent, object: this });
    for (const child of this._children) {
      if (child && typeof child.onLoaded === 'function') {
        child.onLoaded();
      }
    }
  }

  onUnloaded(): void {
    if (!this.isLoaded) return;
    for (const child of this._children) {
      if (child && typeof child.onUnloaded === 'function') {
        child.onUnloaded();
      }
    }
    this.isLoaded = false;
    this.notify({ eventName: ViewBase.unloadedEvent, object: this });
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

  protected _flushDeferredInternals(_syncAll: boolean): void {}
  protected _beginAndroidResumeBatch(): boolean {
    return false;
  }
  protected _endAndroidResumeBatch(): void {}

  _resumeNativeUpdates(syncAllSetProperties = false): void {
    resumeViewBaseNativeUpdates.call(this, syncAllSetProperties);
  }

  onResumeNativeUpdates(): void {}
  _parentChanged(_oldParent: ViewBase | null | undefined): void {}
  _resetValue(): void {}
  protected _beginAndroidMountBatch(): void {}
  protected _endAndroidMountBatch(): void {}

  callLoaded(): void {
    if (!this.isLoaded) this.onLoaded();
  }

  callUnloaded(): void {
    if (this.isLoaded) this.onUnloaded();
  }

  loadView(view: ViewBase | null | undefined): void {
    if (!view || view.isLoaded) return;
    if (!view._hasNativeView && view.nodeId === 0 && view._sabNodeId === 0) {
      view._setupUI(this.kernelHost);
    }
    view.callLoaded();
  }

  unloadView(view: ViewBase | null | undefined): void {
    if (!view || !view.isLoaded) return;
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

  _attachToParentInSab(session: StandardSabSession, parent: ViewBase, atIndex?: number): void {
    attachToParentInSab.call(this, session, parent, atIndex);
  }

  protected _attachChildNativeView(child: ViewBase, atIndex?: number): void {
    attachChildNativeViewOnViewBase(this, child, atIndex);
  }

  protected _detachChildNativeView(child: ViewBase): void {
    detachChildNativeViewOnViewBase(this, child);
  }

  protected _syncChildNativeLayoutParams(_child: ViewBase): void {}

  _attachToParentInKernel(host: CompatKernelHost<any>, parent: ViewBase, atIndex?: number): void {
    attachToParentInKernel.call(this, host, parent, atIndex);
  }

  _stopAnimationsForTearDown(): void {}

  _tearDownUI(force?: boolean): void {
    tearDownViewBaseUI.call(this, force);
  }

  mount(host: CompatKernelHost<any>, options?: MountOptions): number {
    this._setupUI(host);
    if (options?.setAsRoot !== false && this.nodeId !== 0) {
      host.setRoot(this.nodeId);
    }
    this.onLoaded();
    return this.nodeId;
  }

  unmount(): void {
    this._tearDownUI(true);
  }

  requestLayout(): void {
    requestLayoutOnViewBase(this);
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

  _requestLayoutFromStructuralMutation(): void {
    requestLayoutFromStructuralMutation.call(this);
  }

  _childIndexToNativeChildIndex(index?: number): number {
    return childIndexToNativeChildIndexOnViewBase(this, index);
  }

  _addViewToNativeVisualTree(child: ViewBase, atIndex?: number): boolean {
    this._attachChildNativeView(child, atIndex);
    return true;
  }

  _removeViewFromNativeVisualTree(child: ViewBase): void {
    this._detachChildNativeView(child);
    child._isAddedToNativeVisualTree = false;
  }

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
      if (callback(child) === false) break;
    }
  }

  getChildrenCount(): number {
    return this._children.length;
  }

  getChildAt(index: number): ViewBase | undefined {
    return this._children[index];
  }

  _onChildLayoutPropChanged(_child: ViewBase, _propName?: string): void {}
}

installViewBasePrototypeDefaults(ViewBase);
markViewSabBuiltin(ViewBase.prototype.createNativeView);
markViewSabBuiltin(ViewBase.prototype.initNativeView);
