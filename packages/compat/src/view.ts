/**
 * Kernel-backed `ViewBase` and `View` backward-compatibility OOP facade.
 *
 * Bridges legacy `@nativescript/core` view lifecycle (`createNativeView`,
 * `initNativeView`, `disposeNativeView`, `onLoaded`, `onUnloaded`, `_setupUI`,
 * `_tearDownUI`) and `[prop.setNative]` hooks directly onto a flat `NodeId`
 * inside `@ns-experiment/kernel` + `@ns-experiment/layout-mason`.
 */

import {
  CompatEdgeMask,
  CompatHostVisibility,
  CompatStyleProp,
  CompatStyleUnit,
  CompatWidgetOpcode,
  parseColorToRgba,
  type CompatKernelHost,
  type CompatNativeViewBridge,
  type CompatRect,
} from './kernel-host.js';
import { Observable } from './observable.js';
import {
  CoercibleProperty,
  CssProperty,
  getInheritedProperties,
  getRegisteredProperties,
  type Property,
  type PropertyHost,
} from './properties.js';

export type LengthValue = number | 'auto' | `${number}%` | string;
export type VisibilityValue = 'visible' | 'hidden' | 'collapse' | 'collapsed';
export type FlexDirectionValue = 'row' | 'column' | 'row-reverse' | 'column-reverse';
export type JustifyContentValue =
  | 'flex-start'
  | 'flex-end'
  | 'center'
  | 'space-between'
  | 'space-around'
  | 'space-evenly';
export type AlignItemsValue = 'flex-start' | 'flex-end' | 'center' | 'stretch' | 'baseline';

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

/**
 * Install the platform bridge that lets legacy `createNativeView()` results render inside the
 * kernel tree. Without a bridge (headless, tests, pure-kernel apps) views keep inert placeholders.
 */
export function installNativeViewBridge(bridge: CompatNativeViewBridge | null): void {
  nativeViewBridge = bridge;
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
  _suspendedUpdates: Record<string, Property<any, any>> | null = null;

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
    return nativeViewBridge?.context;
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
      this._suspendedUpdates = Object.create(null) as Record<string, Property<any, any>>;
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

    const syncedKeys = new Set<symbol>();
    if (syncAllSetProperties) {
      for (const prop of getRegisteredProperties(this)) {
        if (prop.isSet(this)) {
          prop._syncToNative(this);
          syncedKeys.add(prop.key);
        }
      }
    }

    if (pending) {
      for (const propName of Object.keys(pending)) {
        const prop = pending[propName]!;
        if (!syncedKeys.has(prop.key)) {
          prop._syncToNative(this);
          syncedKeys.add(prop.key);
        }
      }
    }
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
      }

      this._isAddedToNativeVisualTree = true;
    } finally {
      this._resumeNativeUpdates(true);
    }

    for (let i = 0; i < this._children.length; i++) {
      const child = this._children[i]!;
      child._setupUI(host, i);
    }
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

    // Propagate inherited properties from parent to newly attached child
    for (const inheritedProp of getInheritedProperties(this)) {
      inheritedProp.propagateToChild(this, child);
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
}

/* ============================================================================
 * Length / Edge / Enum parsing helpers for `View` layout & host properties
 * ============================================================================ */

function parseDimension(raw: LengthValue | undefined): { value: number; unit: number } {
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

function parseSingleEdgeNumber(token: string | number): number {
  if (typeof token === 'number') {
    return Number.isFinite(token) ? token : 0;
  }
  const parsed = Number.parseFloat(token.trim().replace(/(dip|px|dp)$/, ''));
  return Number.isFinite(parsed) ? parsed : 0;
}

function applyShorthandEdges(
  view: View,
  styleProp: number,
  raw: string | number | undefined,
): void {
  const host = view.kernelHost;
  if (host === null || view.nodeId === 0) {
    return;
  }
  if (raw === undefined || raw === '') {
    host.setStyleEdgesF32(view.nodeId, styleProp, 0, CompatEdgeMask.ALL);
    return;
  }
  if (typeof raw === 'number') {
    host.setStyleEdgesF32(view.nodeId, styleProp, raw, CompatEdgeMask.ALL);
    return;
  }

  const parts = raw.trim().split(/[\s,]+/).filter(Boolean).map(parseSingleEdgeNumber);
  if (parts.length === 1) {
    host.setStyleEdgesF32(view.nodeId, styleProp, parts[0]!, CompatEdgeMask.ALL);
  } else if (parts.length === 2) {
    host.setStyleEdgesF32(view.nodeId, styleProp, parts[0]!, CompatEdgeMask.VERTICAL);
    host.setStyleEdgesF32(view.nodeId, styleProp, parts[1]!, CompatEdgeMask.HORIZONTAL);
  } else if (parts.length === 3) {
    host.setStyleEdgesF32(view.nodeId, styleProp, parts[0]!, CompatEdgeMask.TOP);
    host.setStyleEdgesF32(view.nodeId, styleProp, parts[1]!, CompatEdgeMask.HORIZONTAL);
    host.setStyleEdgesF32(view.nodeId, styleProp, parts[2]!, CompatEdgeMask.BOTTOM);
  } else if (parts.length >= 4) {
    host.setStyleEdgesF32(view.nodeId, styleProp, parts[0]!, CompatEdgeMask.TOP);
    host.setStyleEdgesF32(view.nodeId, styleProp, parts[1]!, CompatEdgeMask.RIGHT);
    host.setStyleEdgesF32(view.nodeId, styleProp, parts[2]!, CompatEdgeMask.BOTTOM);
    host.setStyleEdgesF32(view.nodeId, styleProp, parts[3]!, CompatEdgeMask.LEFT);
  }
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

function mapFlexDirection(value: FlexDirectionValue | string | undefined): number {
  switch ((value ?? 'column').trim().toLowerCase()) {
    case 'row':
      return 0;
    case 'column':
      return 1;
    case 'row-reverse':
      return 2;
    case 'column-reverse':
      return 3;
    default:
      return 1;
  }
}

function mapJustifyContent(value: JustifyContentValue | string | undefined): number {
  switch ((value ?? 'flex-start').trim().toLowerCase()) {
    case 'flex-start':
    case 'start':
      return 0;
    case 'flex-end':
    case 'end':
      return 1;
    case 'center':
      return 2;
    case 'space-between':
      return 3;
    case 'space-around':
      return 4;
    case 'space-evenly':
      return 5;
    default:
      return 0;
  }
}

function mapAlignItems(value: AlignItemsValue | string | undefined): number {
  switch ((value ?? 'stretch').trim().toLowerCase()) {
    case 'flex-start':
    case 'start':
      return 0;
    case 'flex-end':
    case 'end':
      return 1;
    case 'center':
      return 2;
    case 'stretch':
      return 3;
    case 'baseline':
      return 4;
    default:
      return 3;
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

export const marginProperty = new CssProperty<View, string | number>({
  name: 'margin',
  cssName: 'margin',
  defaultValue: 0,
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

export const paddingProperty = new CssProperty<View, string | number>({
  name: 'padding',
  cssName: 'padding',
  defaultValue: 0,
  affectsLayout: true,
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

export const backgroundColorProperty = new CssProperty<View, string | number | undefined>({
  name: 'backgroundColor',
  cssName: 'background-color',
  defaultValue: undefined,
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
  declare opacity: number;
  declare visibility: VisibilityValue;
  declare flexDirection: FlexDirectionValue;
  declare flexGrow: number;
  declare flexShrink: number;
  declare gap: number;
  declare justifyContent: JustifyContentValue;
  declare alignItems: AlignItemsValue;

  private _measuredWidth = 0;
  private _measuredHeight = 0;
  private _layoutX = 0;
  private _layoutY = 0;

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

  /**
   * Perform layout for this view bounds `[left, top, right, bottom]`.
   * When mounted on a kernel host with a layout engine (e.g. MasonKit), dispatches
   * `computeLayout`, flushes the ring, and synchronizes measured dimensions across the subtree.
   */
  layout(left: number, top: number, right: number, bottom: number): void {
    const availW = Math.max(0, right - left);
    const availH = Math.max(0, bottom - top);
    this._layoutX = left;
    this._layoutY = top;
    this._measuredWidth = availW;
    this._measuredHeight = availH;

    if (this.kernelHost !== null && this.nodeId !== 0) {
      this.kernelHost.computeLayout(this.nodeId, availW, availH);
      this.kernelHost.flush?.();
      this._syncSubtreeRectsFromKernel();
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
    }
  }

  [heightProperty.setNative](value: LengthValue): void {
    if (this.kernelHost !== null && this.nodeId !== 0) {
      const dim = parseDimension(value);
      this.kernelHost.setStyleF32(this.nodeId, CompatStyleProp.HEIGHT, dim.value, dim.unit);
    }
  }

  [minWidthProperty.setNative](value: LengthValue): void {
    if (this.kernelHost !== null && this.nodeId !== 0) {
      const dim = parseDimension(value);
      this.kernelHost.setStyleF32(this.nodeId, CompatStyleProp.MIN_WIDTH, dim.value, dim.unit);
    }
  }

  [minHeightProperty.setNative](value: LengthValue): void {
    if (this.kernelHost !== null && this.nodeId !== 0) {
      const dim = parseDimension(value);
      this.kernelHost.setStyleF32(this.nodeId, CompatStyleProp.MIN_HEIGHT, dim.value, dim.unit);
    }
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

  [marginProperty.setNative](value: string | number): void {
    applyShorthandEdges(this, CompatStyleProp.MARGIN, value);
  }

  [marginTopProperty.setNative](value: number): void {
    if (this.kernelHost !== null && this.nodeId !== 0) {
      this.kernelHost.setStyleEdgesF32(this.nodeId, CompatStyleProp.MARGIN, value, CompatEdgeMask.TOP);
    }
  }

  [marginRightProperty.setNative](value: number): void {
    if (this.kernelHost !== null && this.nodeId !== 0) {
      this.kernelHost.setStyleEdgesF32(this.nodeId, CompatStyleProp.MARGIN, value, CompatEdgeMask.RIGHT);
    }
  }

  [marginBottomProperty.setNative](value: number): void {
    if (this.kernelHost !== null && this.nodeId !== 0) {
      this.kernelHost.setStyleEdgesF32(this.nodeId, CompatStyleProp.MARGIN, value, CompatEdgeMask.BOTTOM);
    }
  }

  [marginLeftProperty.setNative](value: number): void {
    if (this.kernelHost !== null && this.nodeId !== 0) {
      this.kernelHost.setStyleEdgesF32(this.nodeId, CompatStyleProp.MARGIN, value, CompatEdgeMask.LEFT);
    }
  }

  [paddingProperty.setNative](value: string | number): void {
    applyShorthandEdges(this, CompatStyleProp.PADDING, value);
  }

  [paddingTopProperty.setNative](value: number): void {
    if (this.kernelHost !== null && this.nodeId !== 0) {
      this.kernelHost.setStyleEdgesF32(this.nodeId, CompatStyleProp.PADDING, value, CompatEdgeMask.TOP);
    }
  }

  [paddingRightProperty.setNative](value: number): void {
    if (this.kernelHost !== null && this.nodeId !== 0) {
      this.kernelHost.setStyleEdgesF32(this.nodeId, CompatStyleProp.PADDING, value, CompatEdgeMask.RIGHT);
    }
  }

  [paddingBottomProperty.setNative](value: number): void {
    if (this.kernelHost !== null && this.nodeId !== 0) {
      this.kernelHost.setStyleEdgesF32(this.nodeId, CompatStyleProp.PADDING, value, CompatEdgeMask.BOTTOM);
    }
  }

  [paddingLeftProperty.setNative](value: number): void {
    if (this.kernelHost !== null && this.nodeId !== 0) {
      this.kernelHost.setStyleEdgesF32(this.nodeId, CompatStyleProp.PADDING, value, CompatEdgeMask.LEFT);
    }
  }

  [backgroundColorProperty.setNative](value: string | number | undefined): void {
    if (this.kernelHost !== null && this.nodeId !== 0) {
      this.kernelHost.setHostBgColor(this.nodeId, parseColorToRgba(value));
    }
  }

  [opacityProperty.setNative](value: number): void {
    if (this.kernelHost !== null && this.nodeId !== 0) {
      this.kernelHost.setHostOpacity(this.nodeId, value);
    }
  }

  [visibilityProperty.setNative](value: VisibilityValue): void {
    if (this.kernelHost !== null && this.nodeId !== 0) {
      this.kernelHost.setHostVisibility(this.nodeId, mapVisibility(value));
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

  [flexGrowProperty.setNative](value: number): void {
    if (this.kernelHost !== null && this.nodeId !== 0) {
      this.kernelHost.setStyleF32(this.nodeId, CompatStyleProp.FLEX_GROW, value, CompatStyleUnit.POINTS);
    }
  }

  [flexShrinkProperty.setNative](value: number): void {
    if (this.kernelHost !== null && this.nodeId !== 0) {
      this.kernelHost.setStyleF32(
        this.nodeId,
        CompatStyleProp.FLEX_SHRINK,
        value,
        CompatStyleUnit.POINTS,
      );
    }
  }

  [gapProperty.setNative](value: number): void {
    if (this.kernelHost !== null && this.nodeId !== 0) {
      this.kernelHost.setStyleF32(this.nodeId, CompatStyleProp.GAP, value, CompatStyleUnit.POINTS);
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
}

widthProperty.register(View);
heightProperty.register(View);
minWidthProperty.register(View);
minHeightProperty.register(View);
maxWidthProperty.register(View);
maxHeightProperty.register(View);
marginProperty.register(View);
marginTopProperty.register(View);
marginRightProperty.register(View);
marginBottomProperty.register(View);
marginLeftProperty.register(View);
paddingProperty.register(View);
paddingTopProperty.register(View);
paddingRightProperty.register(View);
paddingBottomProperty.register(View);
paddingLeftProperty.register(View);
backgroundColorProperty.register(View);
opacityProperty.register(View);
visibilityProperty.register(View);
flexDirectionProperty.register(View);
flexGrowProperty.register(View);
flexShrinkProperty.register(View);
gapProperty.register(View);
justifyContentProperty.register(View);
alignItemsProperty.register(View);
