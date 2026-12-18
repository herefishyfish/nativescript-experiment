/**
 * Kernel-backed `ViewBase` and `View` backward-compatibility OOP facade.
 *
 * Bridges legacy `@nativescript/core` view lifecycle (`createNativeView`,
 * `initNativeView`, `disposeNativeView`, `onLoaded`, `onUnloaded`, `_setupUI`,
 * `_tearDownUI`) and `[prop.setNative]` hooks directly onto a flat `NodeId`
 * inside `@ns-experiment/kernel` + `@ns-experiment/layout-mason`.
 */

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
} from './layouts/android-legacy.js';
import { Observable } from './observable.js';
import {
  CoercibleProperty,
  CssProperty,
  InheritedCssProperty,
  Property,
  ShorthandProperty,
  getInheritedProperties,
  getRegisteredProperties,
  type PropertyDescriptorLike,
  type PropertyHost,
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
export type TextAlignmentValue = 'initial' | 'left' | 'center' | 'right';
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

let nativeViewBridge: CompatNativeViewBridge | null = null;
let cachedAndroidDensity: number | null = null;
let activeSetupDepth = 0;
let activeSetupContext: unknown = undefined;
const activeSetupRegisteredProps = new Map<object, PropertyDescriptorLike[]>();

function getRegisteredPropertiesFast(instance: object): PropertyDescriptorLike[] {
  if (activeSetupDepth > 0) {
    const proto = Object.getPrototypeOf(instance) as object | null;
    if (proto !== null) {
      let cached = activeSetupRegisteredProps.get(proto);
      if (cached === undefined) {
        cached = getRegisteredProperties(instance);
        activeSetupRegisteredProps.set(proto, cached);
      }
      return cached;
    }
  }
  return getRegisteredProperties(instance);
}

/**
 * Install the platform bridge that lets legacy `createNativeView()` results render inside the
 * kernel tree. Without a bridge (headless, tests, pure-kernel apps) views keep inert placeholders.
 */
export function installNativeViewBridge(bridge: CompatNativeViewBridge | null): void {
  nativeViewBridge = bridge;
  cachedAndroidDensity = null;
}

const placeholders = new WeakSet<object>();

function isHostableNativeView(value: unknown): boolean {
  if (value === null || value === undefined) {
    return false;
  }
  return typeof value !== 'object' || !placeholders.has(value);
}

export class ViewBase extends Observable implements PropertyHost {
  static readonly loadedEvent = 'loaded';
  static readonly unloadedEvent = 'unloaded';

  override _isViewBase = true;

  id = '';
  className = '';

  /** Flat kernel `NodeId` allocated during `_setupUI()`. `0` when unmounted. */
  nodeId = 0;

  /** Active `@ns-experiment/kernel` host (or structural mock) backing this view. */
  kernelHost: CompatKernelHost<any> | null = null;

  /** Partitioned widget opcode (`0xA0..0xFF`) emitted on `createNode`. */
  _widgetOpcode: number = CompatWidgetOpcode.VIEW;

  nativeViewProtected: unknown = undefined;
  parent: ViewBase | null = null;
  isLoaded = false;
  _isAddedToNativeVisualTree = false;
  _suspendNativeUpdatesCount = 0;
  _suspendedUpdates: Record<string, PropertyDescriptorLike> | null = null;

  readonly _children: ViewBase[] = [];
  [key: symbol]: any;

  /** Native view currently hosted in this node by the platform runtime. */
  private _hostedNativeView: unknown = undefined;

  get nativeView(): unknown {
    return this.nativeViewProtected;
  }

  set nativeView(value: unknown) {
    this.setNativeView(value);
  }

  /** Android `Context` for plugins that build views in `createNativeView()`. */
  get _context(): any {
    return activeSetupContext !== undefined ? activeSetupContext : nativeViewBridge?.context;
  }

  get android(): any {
    return nativeViewBridge?.platform === 'android' ? this.nativeViewProtected : undefined;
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
    const value = this.nativeViewProtected;
    if (value === this._hostedNativeView) {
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
    if (this._suspendNativeUpdatesCount === 1) {
      this._suspendedUpdates = Object.create(null) as Record<string, PropertyDescriptorLike>;
    }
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

    let hasPending = false;
    if (pending) {
      for (const _ in pending) {
        hasPending = true;
        break;
      }
    }

    const syncedKeys = hasPending ? new Set<symbol>() : null;
    if (syncAllSetProperties) {
      const props = getRegisteredPropertiesFast(this);
      for (let i = 0; i < props.length; i++) {
        const prop = props[i]!;
        if (prop.isSet(this)) {
          prop._syncToNative(this);
          if (syncedKeys !== null) {
            syncedKeys.add(prop.key);
          }
        }
      }
    }

    if (hasPending && pending) {
      for (const propName of Object.keys(pending)) {
        const prop = pending[propName]!;
        if (syncedKeys === null || !syncedKeys.has(prop.key)) {
          prop._syncToNative(this);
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

  _setupUI(context?: CompatKernelHost<any> | null, atIndex?: number): void {
    const host = context ?? this.parent?.kernelHost ?? this.kernelHost ?? null;
    if (
      this._isAddedToNativeVisualTree &&
      this.kernelHost === host &&
      this.nativeViewProtected !== undefined
    ) {
      return;
    }

    const isTopLevelSetup = activeSetupDepth === 0;
    activeSetupDepth++;
    if (isTopLevelSetup && host === null) {
      activeSetupContext = nativeViewBridge?.context ?? undefined;
    }

    try {
      this.kernelHost = host;
      this._suspendNativeUpdates();

      try {
        if (host !== null && this.nodeId === 0) {
          this.nodeId = host.createNode(this._widgetOpcode);
        }

        if (this.nativeViewProtected === undefined) {
          const created = this.createNativeView();
          // A plugin may already have assigned `this.nativeView` inside `createNativeView()`.
          if (created !== undefined || this.nativeViewProtected === undefined) {
            this.nativeViewProtected = created;
          }
          this._syncHostedNativeView();
          this.initNativeView();
        } else {
          this._syncHostedNativeView();
        }

        if (host !== null && this.parent !== null && this.parent.nodeId !== 0 && this.nodeId !== 0) {
          this._attachToParentInKernel(host, this.parent, atIndex);
        } else if (host === null && this.parent !== null) {
          this.parent._attachChildNativeView(this, atIndex);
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

      if (host === null && this.parent !== null) {
        this.parent._syncChildNativeLayoutParams(this);
      }

      for (let i = 0; i < this._children.length; i++) {
        const child = this._children[i]!;
        child._setupUI(host, i);
      }
    } finally {
      activeSetupDepth--;
      if (activeSetupDepth === 0) {
        activeSetupContext = undefined;
        activeSetupRegisteredProps.clear();
      }
    }
  }

  /**
   * Attach a child's native platform view to this container (used on Android
   * pure-ViewGroup trees when `kernelHost === null`).
   */
  protected _attachChildNativeView(child: ViewBase, atIndex?: number): void {
    const parentNative = this.nativeViewProtected as
      | { addView?: (v: unknown, idx?: number) => void }
      | undefined;
    const childNative = child.nativeViewProtected;
    if (
      !parentNative ||
      typeof parentNative.addView !== 'function' ||
      !isHostableNativeView(childNative)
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
    const childNative = child.nativeViewProtected;
    if (
      !parentNative ||
      typeof parentNative.removeView !== 'function' ||
      !isHostableNativeView(childNative)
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

  _tearDownUI(_force?: boolean): void {
    // Unload the entire subtree first while nativeView handles are still live
    if (this.isLoaded) {
      this.onUnloaded();
    }

    for (let i = this._children.length - 1; i >= 0; i--) {
      this._children[i]!._tearDownUI(true);
    }

    const host = this.kernelHost;
    if (
      host !== null &&
      this.parent !== null &&
      this.parent.nodeId !== 0 &&
      this.nodeId !== 0 &&
      this._isAddedToNativeVisualTree
    ) {
      host.removeChild(this.parent.nodeId, this.nodeId);
    } else if (host === null && this.parent !== null && this._isAddedToNativeVisualTree) {
      this.parent._detachChildNativeView(this);
    }

    if (this.nativeViewProtected !== undefined) {
      this.disposeNativeView();
      this.nativeViewProtected = undefined;
    }
    // destroyNode below releases the hosted view natively; no separate release command.
    this._hostedNativeView = undefined;

    if (host !== null && this.nodeId !== 0) {
      host.destroyNode(this.nodeId);
    }

    this.nodeId = 0;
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
    const native = this.nativeViewProtected as { requestLayout?: () => void } | undefined;
    if (native && typeof native.requestLayout === 'function') {
      native.requestLayout();
    }
  }

  addChild(child: ViewBase): void {
    this.insertChild(child, this._children.length);
  }

  insertChild(child: ViewBase, atIndex: number): void {
    if (child === this) {
      throw new Error('Cannot add a view as a child of itself.');
    }
    if (child.parent !== null) {
      child.parent.removeChild(child);
    }

    const clampedIndex = Math.max(0, Math.min(atIndex, this._children.length));
    this._children.splice(clampedIndex, 0, child);
    child.parent = this;

    // Propagate inherited properties from parent to newly attached child (skipping O(subtree)
    // walks whenever neither parent nor child has the inherited property set).
    const inheritedProps = getInheritedProperties(this);
    for (let i = 0; i < inheritedProps.length; i++) {
      const inheritedProp = inheritedProps[i]!;
      if (inheritedProp.key in this || inheritedProp.key in child) {
        inheritedProp.propagateToChild(this, child);
      }
    }

    if (this._isAddedToNativeVisualTree) {
      child._setupUI(this.kernelHost, clampedIndex);
      if (this.isLoaded) {
        child.onLoaded();
      }
    }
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
    child.parent = null;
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
  _onChildLayoutPropChanged(_child: ViewBase): void {
    // Overridden by layout containers that react to child layout metadata.
  }
}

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

  const trimmed = raw.trim().toLowerCase();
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
  const parsed = Number.parseFloat(token.trim().replace(/(dip|px|dp)$/, ''));
  return Number.isFinite(parsed) ? parsed : 0;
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

export const widthProperty = new CssProperty<View, LengthValue>({
  name: 'width',
  cssName: 'width',
  defaultValue: 'auto',
  affectsLayout: true,
});

export const heightProperty = new CssProperty<View, LengthValue>({
  name: 'height',
  cssName: 'height',
  defaultValue: 'auto',
  affectsLayout: true,
});

export const minWidthProperty = new CssProperty<View, LengthValue>({
  name: 'minWidth',
  cssName: 'min-width',
  defaultValue: 'auto',
  affectsLayout: true,
});

export const minHeightProperty = new CssProperty<View, LengthValue>({
  name: 'minHeight',
  cssName: 'min-height',
  defaultValue: 'auto',
  affectsLayout: true,
});

export const maxWidthProperty = new CssProperty<View, LengthValue>({
  name: 'maxWidth',
  cssName: 'max-width',
  defaultValue: 'auto',
  affectsLayout: true,
});

export const maxHeightProperty = new CssProperty<View, LengthValue>({
  name: 'maxHeight',
  cssName: 'max-height',
  defaultValue: 'auto',
  affectsLayout: true,
});

export const marginTopProperty = new CssProperty<View, number>({
  name: 'marginTop',
  cssName: 'margin-top',
  defaultValue: 0,
  affectsLayout: true,
  valueConverter: parseSingleEdgeNumber,
});

export const marginRightProperty = new CssProperty<View, number>({
  name: 'marginRight',
  cssName: 'margin-right',
  defaultValue: 0,
  affectsLayout: true,
  valueConverter: parseSingleEdgeNumber,
});

export const marginBottomProperty = new CssProperty<View, number>({
  name: 'marginBottom',
  cssName: 'margin-bottom',
  defaultValue: 0,
  affectsLayout: true,
  valueConverter: parseSingleEdgeNumber,
});

export const marginLeftProperty = new CssProperty<View, number>({
  name: 'marginLeft',
  cssName: 'margin-left',
  defaultValue: 0,
  affectsLayout: true,
  valueConverter: parseSingleEdgeNumber,
});

export const marginProperty = new ShorthandProperty<View, string | number>({
  name: 'margin',
  cssName: 'margin',
  subProperties: [marginTopProperty, marginRightProperty, marginBottomProperty, marginLeftProperty],
  getter(this: View): string | number {
    if (
      this.marginTop === this.marginRight &&
      this.marginTop === this.marginBottom &&
      this.marginTop === this.marginLeft
    ) {
      return this.marginTop;
    }
    return `${this.marginTop} ${this.marginRight} ${this.marginBottom} ${this.marginLeft}`;
  },
  converter(value: string | number) {
    const [top, right, bottom, left] = parseEdgeShorthand(value);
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

export const backgroundColorProperty = new CssProperty<View, string | number | undefined>({
  name: 'backgroundColor',
  cssName: 'background-color',
  defaultValue: undefined,
});

export const borderWidthProperty = new CssProperty<View, number>({
  name: 'borderWidth',
  cssName: 'border-width',
  defaultValue: 0,
  valueConverter: parseSingleEdgeNumber,
});

export const borderColorProperty = new CssProperty<View, string | number | undefined>({
  name: 'borderColor',
  cssName: 'border-color',
  defaultValue: undefined,
});

export const borderRadiusProperty = new CssProperty<View, number>({
  name: 'borderRadius',
  cssName: 'border-radius',
  defaultValue: 0,
  valueConverter: parseSingleEdgeNumber,
});

export const opacityProperty = new CoercibleProperty<View, number>({
  name: 'opacity',
  defaultValue: 1,
  valueConverter: (v) => Number.parseFloat(v),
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
    target.parent?._onChildLayoutPropChanged(target);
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

export const colorProperty = new InheritedCssProperty<View, string | number | undefined>({
  name: 'color',
  cssName: 'color',
  defaultValue: undefined,
});

export const fontSizeProperty = new InheritedCssProperty<View, number>({
  name: 'fontSize',
  cssName: 'font-size',
  defaultValue: 14,
  affectsLayout: true,
  valueConverter: parseSingleEdgeNumber,
});

export const fontFamilyProperty = new InheritedCssProperty<View, string | undefined>({
  name: 'fontFamily',
  cssName: 'font-family',
  defaultValue: undefined,
});

export const fontWeightProperty = new InheritedCssProperty<View, string | number>({
  name: 'fontWeight',
  cssName: 'font-weight',
  defaultValue: 'normal',
});

export const textAlignmentProperty = new InheritedCssProperty<View, TextAlignmentValue>({
  name: 'textAlignment',
  cssName: 'text-align',
  defaultValue: 'initial',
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
    const normalized = v.trim().toLowerCase();
    if (normalized === 'top' || normalized === 'right' || normalized === 'bottom') {
      return normalized;
    }
    return 'left';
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
  declare width: LengthValue;
  declare height: LengthValue;
  declare minWidth: LengthValue;
  declare minHeight: LengthValue;
  declare maxWidth: LengthValue;
  declare maxHeight: LengthValue;
  declare margin: string | number;
  declare marginTop: number;
  declare marginRight: number;
  declare marginBottom: number;
  declare marginLeft: number;
  declare padding: string | number;
  declare paddingTop: number;
  declare paddingRight: number;
  declare paddingBottom: number;
  declare paddingLeft: number;
  declare backgroundColor: string | number | undefined;
  declare borderWidth: number;
  declare borderColor: string | number | undefined;
  declare borderRadius: number;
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
  declare color: string | number | undefined;
  declare fontSize: number;
  declare fontFamily: string | undefined;
  declare fontWeight: string | number;
  declare textAlignment: TextAlignmentValue;
  declare row: number;
  declare col: number;
  declare rowSpan: number;
  declare colSpan: number;
  declare dock: DockValue;
  declare left: number;
  declare top: number;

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

  private _measuredWidth = 0;
  private _measuredHeight = 0;
  private _layoutX = 0;
  private _layoutY = 0;
  private _isBatchSyncingAndroidMount = false;
  private _androidPaddingDirty = false;
  private _androidBgDirty = false;
  private _hasSyncedNonDefaultAndroidLayoutParams = false;
  private _androidBgDrawable: unknown = undefined;
  private _intrinsicMeasure?:
    | ((availW: number, availH: number) => { width: number; height: number })
    | undefined;

  override disposeNativeView(): void {
    this._isBatchSyncingAndroidMount = false;
    this._androidPaddingDirty = false;
    this._androidBgDirty = false;
    this._hasSyncedNonDefaultAndroidLayoutParams = false;
    this._androidBgDrawable = undefined;
    super.disposeNativeView();
  }

  protected override _beginAndroidMountBatch(): void {
    this._isBatchSyncingAndroidMount = true;
    this._androidPaddingDirty = false;
    this._androidBgDirty = false;
  }

  protected override _endAndroidMountBatch(): void {
    this._isBatchSyncingAndroidMount = false;
    if (this._androidPaddingDirty) {
      this._androidPaddingDirty = false;
      this._syncAndroidPadding();
    }
    if (this._androidBgDirty) {
      this._androidBgDirty = false;
      this._syncAndroidBackground();
    }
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
    this._layoutX = rect.x;
    this._layoutY = rect.y;
    this._measuredWidth = rect.width;
    this._measuredHeight = rect.height;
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

  /**
   * Pure-TS headless measurement returning this view's border/content box `(width, height)`
   * (excluding margins). Overridden via `_measureContent` by specialized layout containers.
   */
  _measure(availW: number, availH: number): { width: number; height: number } {
    const vis = (this.visibility ?? 'visible').trim().toLowerCase();
    if (vis === 'collapse' || vis === 'collapsed') {
      return { width: 0, height: 0 };
    }

    const explicitW = resolveDimensionPx(this.width, availW);
    const explicitH = resolveDimensionPx(this.height, availH);
    if (explicitW !== null && explicitH !== null) {
      return {
        width: this._clampWidth(explicitW, availW),
        height: this._clampHeight(explicitH, availH),
      };
    }

    const padX = this.paddingLeft + this.paddingRight;
    const padY = this.paddingTop + this.paddingBottom;
    const innerAvailW =
      explicitW !== null
        ? Math.max(0, explicitW - padX)
        : Number.isFinite(availW)
          ? Math.max(0, availW - padX)
          : Number.NaN;
    const innerAvailH =
      explicitH !== null
        ? Math.max(0, explicitH - padY)
        : Number.isFinite(availH)
          ? Math.max(0, availH - padY)
          : Number.NaN;

    const content = this._measureContent(innerAvailW, innerAvailH);
    return {
      width: this._clampWidth(explicitW ?? content.width + padX, availW),
      height: this._clampHeight(explicitH ?? content.height + padY, availH),
    };
  }

  /** Measure intrinsic inner content box (excluding padding). Overridden by layout containers. */
  protected _measureContent(availW: number, availH: number): { width: number; height: number } {
    if (this._intrinsicMeasure) {
      return this._intrinsicMeasure(availW, availH);
    }
    if (this._children.length === 0) {
      return { width: 0, height: 0 };
    }
    let maxW = 0;
    let totalH = 0;
    for (const child of this._children) {
      if (!(child instanceof View)) continue;
      const vis = (child.visibility ?? 'visible').trim().toLowerCase();
      if (vis === 'collapse' || vis === 'collapsed') continue;
      const measured = child._measure(availW, availH);
      const outerW = measured.width + child.marginLeft + child.marginRight;
      const outerH = measured.height + child.marginTop + child.marginBottom;
      if (outerW > maxW) maxW = outerW;
      totalH += outerH;
    }
    return { width: maxW, height: totalH };
  }

  /** Zero out this subtree's headless rects (used for `visibility: 'collapse'`). */
  _zeroSubtreeRects(): void {
    this._layoutX = 0;
    this._layoutY = 0;
    this._measuredWidth = 0;
    this._measuredHeight = 0;
    for (const child of this._children) {
      if (child instanceof View) {
        child._zeroSubtreeRects();
      }
    }
  }

  /** Pure-TS headless arrange step setting `(x, y, width, height)` and laying out children. */
  _arrange(x: number, y: number, width: number, height: number): void {
    const vis = (this.visibility ?? 'visible').trim().toLowerCase();
    if (vis === 'collapse' || vis === 'collapsed') {
      this._zeroSubtreeRects();
      return;
    }
    this._layoutX = x;
    this._layoutY = y;
    this._measuredWidth = Math.max(0, width);
    this._measuredHeight = Math.max(0, height);
    this._layoutChildren(this._measuredWidth, this._measuredHeight);
  }

  /** Lay out child views inside `(width, height)` in pure-TS headless mode. */
  protected _layoutChildren(width: number, height: number): void {
    const padL = this.paddingLeft;
    const padT = this.paddingTop;
    const innerW = Math.max(0, width - padL - this.paddingRight);
    const innerH = Math.max(0, height - padT - this.paddingBottom);
    let cursorY = padT;
    for (const child of this._children) {
      if (!(child instanceof View)) continue;
      const vis = (child.visibility ?? 'visible').trim().toLowerCase();
      if (vis === 'collapse' || vis === 'collapsed') {
        child._zeroSubtreeRects();
        continue;
      }
      const availChildW = Math.max(0, innerW - child.marginLeft - child.marginRight);
      const explicitW = resolveDimensionPx(child.width, availChildW);
      const explicitH = resolveDimensionPx(child.height, innerH);
      const measured = child._measure(explicitW ?? availChildW, explicitH ?? Number.NaN);
      const childW =
        explicitW !== null
          ? child._clampWidth(explicitW, availChildW)
          : child.horizontalAlignment === 'stretch'
            ? child._clampWidth(availChildW, availChildW)
            : measured.width;
      const childH = explicitH !== null ? child._clampHeight(explicitH, innerH) : measured.height;
      child._arrange(padL + child.marginLeft, cursorY + child.marginTop, childW, childH);
      cursorY += child.marginTop + childH + child.marginBottom;
    }
  }

  /**
   * Perform layout for this view bounds `[left, top, right, bottom]`.
   * - When mounted on a kernel host (`this.kernelHost !== null`), dispatches `computeLayout`,
   *   flushes the ring, and synchronizes measured dimensions across the subtree.
   * - Otherwise runs the standalone pure-TS layout pass with zero MasonKit dependency.
   */
  layout(left: number, top: number, right: number, bottom: number): void {
    const availW = Math.max(0, right - left);
    const availH = Math.max(0, bottom - top);

    if (this.kernelHost !== null && this.nodeId !== 0) {
      this._layoutX = left;
      this._layoutY = top;
      this._measuredWidth = availW;
      this._measuredHeight = availH;
      this.kernelHost.computeLayout(this.nodeId, availW, availH);
      this.kernelHost.flush?.();
      this._syncSubtreeRectsFromKernel();
      return;
    }

    const explicitW = resolveDimensionPx(this.width, availW);
    const explicitH = resolveDimensionPx(this.height, availH);
    const finalW = this._clampWidth(explicitW ?? availW, availW);
    const finalH = this._clampHeight(explicitH ?? availH, availH);
    this._arrange(left, top, finalW, finalH);
  }

  /** Push Android `NsLegacyLayoutGroup` child size/percent/margin/alignment/minSize onto parent native ViewGroup. */
  protected _syncSelfToAndroidParent(): void {
    if (this.kernelHost !== null || this._isBatchSyncingAndroidMount) return;
    const parentNative = this.parent?.nativeViewProtected as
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
    if (!parentNative || childNative === undefined) return;

    const hasBatched = typeof parentNative.applyChildLayoutParams === 'function';
    if (!hasBatched && typeof parentNative.setChildSize !== 'function') {
      return;
    }

    const density = this._getAndroidDensity();
    const rawW = this.width;
    const rawH = this.height;
    let wPx = -2;
    let wPct = -1;
    if (typeof rawW === 'number') {
      if (Number.isFinite(rawW)) wPx = Math.max(0, Math.round(rawW * density));
    } else if (rawW !== undefined && rawW !== 'auto' && rawW !== '') {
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
    } else if (rawH !== undefined && rawH !== 'auto' && rawH !== '') {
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

    const mL = this.marginLeft !== 0 ? Math.round(this.marginLeft * density) : 0;
    const mT = this.marginTop !== 0 ? Math.round(this.marginTop * density) : 0;
    const mR = this.marginRight !== 0 ? Math.round(this.marginRight * density) : 0;
    const mB = this.marginBottom !== 0 ? Math.round(this.marginBottom * density) : 0;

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
        minH === 0;
      if (isAllDefaults && !this._hasSyncedNonDefaultAndroidLayoutParams) {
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
      this._hasSyncedNonDefaultAndroidLayoutParams = !isAllDefaults;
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

  protected _syncAndroidPadding(): void {
    if (this.kernelHost !== null) return;
    if (this._isBatchSyncingAndroidMount) {
      this._androidPaddingDirty = true;
      return;
    }
    const native = this.nativeViewProtected as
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
    }
  }

  protected _syncAndroidBackground(): void {
    if (this.kernelHost !== null) return;
    if (this._isBatchSyncingAndroidMount) {
      this._androidBgDirty = true;
      return;
    }
    this._androidBgDrawable = applyAndroidBackgroundAndBorder(
      this.nativeViewProtected,
      this._androidBgDrawable,
      this.backgroundColor,
      this.borderWidth,
      this.borderColor,
      this.borderRadius,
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
    return this._measuredWidth;
  }

  getMeasuredHeight(): number {
    this._syncRectFromKernel();
    return this._measuredHeight;
  }

  getActualSize(): { width: number; height: number } {
    this._syncRectFromKernel();
    return { width: this._measuredWidth, height: this._measuredHeight };
  }

  getLocationInWindow(): { x: number; y: number } {
    this._syncRectFromKernel();
    return { x: this._layoutX, y: this._layoutY };
  }

  [widthProperty.setNative](value: LengthValue): void {
    if (this.kernelHost !== null && this.nodeId !== 0) {
      const dim = parseDimension(value);
      this.kernelHost.setStyleF32(this.nodeId, CompatStyleProp.WIDTH, dim.value, dim.unit);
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
    this._syncSelfToAndroidParent();
  }

  [minWidthProperty.setNative](value: LengthValue): void {
    if (this.kernelHost !== null && this.nodeId !== 0) {
      const dim = parseDimension(value);
      this.kernelHost.setStyleF32(this.nodeId, CompatStyleProp.MIN_WIDTH, dim.value, dim.unit);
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
    this._syncSelfToAndroidParent();
  }

  [maxWidthProperty.setNative](value: LengthValue): void {
    if (this.kernelHost !== null && this.nodeId !== 0) {
      const dim = parseDimension(value);
      this.kernelHost.setStyleF32(this.nodeId, CompatStyleProp.MAX_WIDTH, dim.value, dim.unit);
    }
  }

  [maxHeightProperty.setNative](value: LengthValue): void {
    if (this.kernelHost !== null && this.nodeId !== 0) {
      const dim = parseDimension(value);
      this.kernelHost.setStyleF32(this.nodeId, CompatStyleProp.MAX_HEIGHT, dim.value, dim.unit);
    }
  }

  [marginTopProperty.setNative](value: number): void {
    if (this.kernelHost !== null && this.nodeId !== 0) {
      this.kernelHost.setStyleEdgesF32(this.nodeId, CompatStyleProp.MARGIN, value, CompatEdgeMask.TOP);
      return;
    }
    this._syncSelfToAndroidParent();
  }

  [marginRightProperty.setNative](value: number): void {
    if (this.kernelHost !== null && this.nodeId !== 0) {
      this.kernelHost.setStyleEdgesF32(this.nodeId, CompatStyleProp.MARGIN, value, CompatEdgeMask.RIGHT);
      return;
    }
    this._syncSelfToAndroidParent();
  }

  [marginBottomProperty.setNative](value: number): void {
    if (this.kernelHost !== null && this.nodeId !== 0) {
      this.kernelHost.setStyleEdgesF32(this.nodeId, CompatStyleProp.MARGIN, value, CompatEdgeMask.BOTTOM);
      return;
    }
    this._syncSelfToAndroidParent();
  }

  [marginLeftProperty.setNative](value: number): void {
    if (this.kernelHost !== null && this.nodeId !== 0) {
      this.kernelHost.setStyleEdgesF32(this.nodeId, CompatStyleProp.MARGIN, value, CompatEdgeMask.LEFT);
      return;
    }
    this._syncSelfToAndroidParent();
  }

  [paddingTopProperty.setNative](value: number): void {
    if (this.kernelHost !== null && this.nodeId !== 0) {
      this.kernelHost.setStyleEdgesF32(this.nodeId, CompatStyleProp.PADDING, value, CompatEdgeMask.TOP);
      return;
    }
    this._syncAndroidPadding();
  }

  [paddingRightProperty.setNative](value: number): void {
    if (this.kernelHost !== null && this.nodeId !== 0) {
      this.kernelHost.setStyleEdgesF32(this.nodeId, CompatStyleProp.PADDING, value, CompatEdgeMask.RIGHT);
      return;
    }
    this._syncAndroidPadding();
  }

  [paddingBottomProperty.setNative](value: number): void {
    if (this.kernelHost !== null && this.nodeId !== 0) {
      this.kernelHost.setStyleEdgesF32(this.nodeId, CompatStyleProp.PADDING, value, CompatEdgeMask.BOTTOM);
      return;
    }
    this._syncAndroidPadding();
  }

  [paddingLeftProperty.setNative](value: number): void {
    if (this.kernelHost !== null && this.nodeId !== 0) {
      this.kernelHost.setStyleEdgesF32(this.nodeId, CompatStyleProp.PADDING, value, CompatEdgeMask.LEFT);
      return;
    }
    this._syncAndroidPadding();
  }

  [horizontalAlignmentProperty.setNative](_value: HorizontalAlignmentValue): void {
    this._syncSelfToAndroidParent();
  }

  [verticalAlignmentProperty.setNative](_value: VerticalAlignmentValue): void {
    this._syncSelfToAndroidParent();
  }

  [backgroundColorProperty.setNative](value: string | number | undefined): void {
    if (this.kernelHost !== null && this.nodeId !== 0) {
      this.kernelHost.setHostBgColor(this.nodeId, parseColorToRgba(value));
      return;
    }
    this._syncAndroidBackground();
  }

  [borderWidthProperty.setNative](_value: number): void {
    this._syncAndroidBackground();
  }

  [borderColorProperty.setNative](_value: string | number | undefined): void {
    this._syncAndroidBackground();
  }

  [borderRadiusProperty.setNative](_value: number): void {
    this._syncAndroidBackground();
  }

  [fontWeightProperty.setNative](value: string | number): void {
    if (this.kernelHost !== null) return;
    applyAndroidFontWeight(this.nativeViewProtected, value);
  }

  [opacityProperty.setNative](value: number): void {
    if (this.kernelHost !== null && this.nodeId !== 0) {
      this.kernelHost.setHostOpacity(this.nodeId, value);
      return;
    }
    const native = this.nativeViewProtected as { setAlpha?: (a: number) => void } | undefined;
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
    const native = this.nativeViewProtected as { setVisibility?: (v: number) => void } | undefined;
    if (native && typeof native.setVisibility === 'function') {
      const normalized = (value ?? 'visible').trim().toLowerCase();
      const androidVis =
        normalized === 'hidden' ? 4 : normalized === 'collapse' || normalized === 'collapsed' ? 8 : 0;
      native.setVisibility(androidVis);
    }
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
    this.parent?._onChildLayoutPropChanged(this);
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
    this.parent?._onChildLayoutPropChanged(this);
  }

  [flexBasisProperty.setNative](value: LengthValue): void {
    if (this.kernelHost !== null && this.nodeId !== 0) {
      const dim = parseDimension(value);
      this.kernelHost.setStyleF32(this.nodeId, CompatStyleProp.FLEX_BASIS, dim.value, dim.unit);
      return;
    }
    this.parent?._onChildLayoutPropChanged(this);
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
    this.parent?._onChildLayoutPropChanged(this);
  }
}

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
backgroundColorProperty.register(View);
borderWidthProperty.register(View);
borderColorProperty.register(View);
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
textAlignmentProperty.register(View);
rowProperty.register(View);
columnProperty.register(View);
rowSpanProperty.register(View);
columnSpanProperty.register(View);
dockProperty.register(View);
leftProperty.register(View);
topProperty.register(View);
