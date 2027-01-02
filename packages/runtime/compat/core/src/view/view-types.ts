/**
 * Shared types, MeasureSpec constants, bitmasks, runtime state, and platform/style
 * helpers used across the decomposed `ViewBase` / `View` modules.
 */

import {
  CssAnimationProperty,
  type CssAnimationPropertyDescriptor,
} from '../css/css-animation-property.js';
import type { CssColorLike } from '../css/style/color.js';
import type { Style } from '../css/style.js';
import type { CompatNativeViewBridge } from '../kernel-host.js';
import type { EventData } from '../observable.js';
import {
  getRegisteredProperties,
  getRegisteredPropsVersion,
  type PropertyDescriptorLike,
  type PropertyHost,
} from '../properties.js';
import type { ViewBase } from './view-base.js';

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
  context?: unknown;
  closeCallback?: (...args: any[]) => void;
  fullscreen?: boolean | undefined;
  animated?: boolean | undefined;
  stretched?: boolean | undefined;
  cancelable?: boolean | undefined;
  ios?: unknown;
  android?: unknown;
}

export interface ShownModallyData extends EventData {
  context?: unknown;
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

export type EdgeValue =
  | number
  | { readonly unit: '%' | 'px' | 'dip'; readonly value: number }
  | string;

export interface BackgroundInternalSnapshot {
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

export interface FontInternalSnapshot {
  fontFamily: string | undefined;
  fontSize: number;
  fontStyle: string;
  fontWeight: string | number;
}

export const VIEW_EVENT_LOADED = 'loaded';
export const VIEW_EVENT_UNLOADED = 'unloaded';
export const VIEW_EVENT_LAYOUT_CHANGED = 'layoutChanged';
export const VIEW_EVENT_SHOWING_MODALLY = 'showingModally';
export const VIEW_EVENT_SHOWN_MODALLY = 'shownModally';

export const DEFAULT_HEADLESS_VIEWPORT_WIDTH = 400;
export const DEFAULT_HEADLESS_VIEWPORT_HEIGHT = 800;

export const EMPTY_INHERIT_SOURCE: PropertyHost = Object.create(null) as PropertyHost;

export const INTERNAL_BG_SET = 1 << 0;
export const INTERNAL_BG_DIRTY = 1 << 1;
export const INTERNAL_FONT_SET = 1 << 2;
export const INTERNAL_FONT_DIRTY = 1 << 3;

export const ANDROID_BATCH_PADDING_DIRTY = 1 << 0;
export const ANDROID_BATCH_BG_DIRTY = 1 << 1;
export const ANDROID_BATCH_LP_DIRTY = 1 << 2;
export const ANDROID_BATCH_DEFER_LP = 1 << 3;
export const ANDROID_SYNCED_NON_DEFAULT_LP = 1 << 4;
export const ANDROID_BATCH_REQUEST_LAYOUT = 1 << 5;
export const ANDROID_BATCH_MARGIN_DIRTY = 1 << 6;

export const SAB_BG_PART_COLOR = 1 << 0;
export const SAB_BG_PART_BORDER_WIDTH = 1 << 1;
export const SAB_BG_PART_BORDER_COLOR = 1 << 2;
export const SAB_BG_PART_BORDER_RADIUS = 1 << 3;
export const SAB_BG_PART_ALL = 0x0f;

export const viewState = {
  nativeViewBridge: null as CompatNativeViewBridge | null,
  cachedAndroidDensity: null as number | null,
  activeSetupDepth: 0,
  activeStructuralMutationDepth: 0,
  activeSetupContext: undefined as unknown,
  everAddedLayoutChangedListener: false,
  nextDomId: 0,
};

/**
 * Install the platform bridge that lets legacy `createNativeView()` results render inside the
 * kernel tree. Without a bridge (headless, tests, pure-kernel apps) views keep inert placeholders.
 */
export function installNativeViewBridge(bridge: CompatNativeViewBridge | null): void {
  viewState.nativeViewBridge = bridge;
  viewState.cachedAndroidDensity = null;
}

export const placeholders = new WeakSet<object>();

/** Active root modal views stack (`@nativescript/core/ui/core/view/view-common` parity). */
export const _rootModalViews: ViewBase[] = [];

export function detectCompatPlatformCssInfo(): {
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

interface CachedMirroredHooks {
  version: number;
  styleProto: object | null;
  animCount: number;
  setNativeSyms: symbol[];
  getDefaultSyms: symbol[];
}

const mirroredHooksByViewProto = new WeakMap<object, CachedMirroredHooks>();
const sharedSetNativeForwarders = new Map<symbol, (this: Style, val: unknown) => unknown>();
const sharedGetDefaultForwarders = new Map<symbol, (this: Style) => unknown>();
const STYLE_MIRRORED_VERSION_KEY = Symbol('ns:mirroredHooksVersion');

function getSharedSetNativeForwarder(sym: symbol): (this: Style, val: unknown) => unknown {
  let fn = sharedSetNativeForwarders.get(sym);
  if (fn === undefined) {
    fn = function forwardSetNative(this: Style, val: unknown): unknown {
      const owner = this.view as Record<symbol, ((v: unknown) => unknown) | undefined> | undefined;
      return owner?.[sym]?.(val);
    };
    sharedSetNativeForwarders.set(sym, fn);
  }
  return fn;
}

function getSharedGetDefaultForwarder(sym: symbol): (this: Style) => unknown {
  let fn = sharedGetDefaultForwarders.get(sym);
  if (fn === undefined) {
    fn = function forwardGetDefault(this: Style): unknown {
      const owner = this.view as Record<symbol, (() => unknown) | undefined> | undefined;
      return owner?.[sym]?.();
    };
    sharedGetDefaultForwarders.set(sym, fn);
  }
  return fn;
}

export function mirrorCustomStyleNativeHooks(view: ViewBase, style: Style): void {
  // Forward `[prop.setNative]` / `[prop.getDefault]` symbols for custom properties registered on
  // `Style` (e.g. `customCssProperty.register(Style)` / `CssAnimationProperty.register(Style)`)
  // onto `style` so `Property._applyToNative(style, ...)` invokes the owner view's handlers.
  // Cached per `(viewProto, styleProto, registeredPropsVersion)` with shared stateless forwarders
  // (zero per-instance reflection loop or closure allocation).
  const propsVersion = getRegisteredPropsVersion();
  const animNames = CssAnimationProperty._hasAnyPropertySet()
    ? CssAnimationProperty._getPropertyNames()
    : null;
  const animCount = animNames ? animNames.length : 0;
  const combinedVersion = propsVersion * 100003 + animCount;

  const styleRecord = style as unknown as Record<symbol, unknown>;
  if (styleRecord[STYLE_MIRRORED_VERSION_KEY] === combinedVersion) {
    return;
  }

  const viewProto = Object.getPrototypeOf(view) as object | null;
  const styleProto = Object.getPrototypeOf(style) as object | null;
  let cached = viewProto ? mirroredHooksByViewProto.get(viewProto) : undefined;
  if (
    !cached ||
    cached.version !== propsVersion ||
    cached.styleProto !== styleProto ||
    cached.animCount !== animCount
  ) {
    const setNativeSyms: symbol[] = [];
    const getDefaultSyms: symbol[] = [];
    const seenSet = new Set<symbol>();
    const seenDef = new Set<symbol>();

    const styleProps = getRegisteredProperties(style);
    for (let i = 0; i < styleProps.length; i++) {
      const prop = styleProps[i] as PropertyDescriptorLike & {
        setNative?: symbol;
        getDefault?: symbol;
      };
      if (prop.setNative && typeof view[prop.setNative] === 'function' && !seenSet.has(prop.setNative)) {
        seenSet.add(prop.setNative);
        setNativeSyms.push(prop.setNative);
      }
      if (prop.getDefault && typeof view[prop.getDefault] === 'function' && !seenDef.has(prop.getDefault)) {
        seenDef.add(prop.getDefault);
        getDefaultSyms.push(prop.getDefault);
      }
    }

    if (animNames && animNames.length > 0) {
      const seenAnim = new Set<CssAnimationPropertyDescriptor>();
      for (let i = 0; i < animNames.length; i++) {
        const animProp = CssAnimationProperty._getByCssName(animNames[i]!);
        if (!animProp || seenAnim.has(animProp)) continue;
        seenAnim.add(animProp);
        if (typeof view[animProp.setNative] === 'function' && !seenSet.has(animProp.setNative)) {
          seenSet.add(animProp.setNative);
          setNativeSyms.push(animProp.setNative);
        }
        if (typeof view[animProp.getDefault] === 'function' && !seenDef.has(animProp.getDefault)) {
          seenDef.add(animProp.getDefault);
          getDefaultSyms.push(animProp.getDefault);
        }
      }
    }

    cached = {
      version: propsVersion,
      styleProto,
      animCount,
      setNativeSyms,
      getDefaultSyms,
    };
    if (viewProto) {
      mirroredHooksByViewProto.set(viewProto, cached);
    }
  }

  for (let i = 0; i < cached.setNativeSyms.length; i++) {
    const sym = cached.setNativeSyms[i]!;
    if (!(sym in style)) {
      style[sym] = getSharedSetNativeForwarder(sym);
    }
  }
  for (let i = 0; i < cached.getDefaultSyms.length; i++) {
    const sym = cached.getDefaultSyms[i]!;
    if (!(sym in style)) {
      style[sym] = getSharedGetDefaultForwarder(sym);
    }
  }
  styleRecord[STYLE_MIRRORED_VERSION_KEY] = combinedVersion;
}

type NativeViewConstructor = abstract new (...args: never[]) => unknown;

interface AndroidViewTypeGlobals {
  android?: {
    view?: { View?: NativeViewConstructor };
    widget?: { AdapterView?: NativeViewConstructor };
  };
  androidx?: {
    recyclerview?: { widget?: { RecyclerView?: NativeViewConstructor } };
  };
}

export function isHostableNativeView(value: unknown, parentNative?: unknown): boolean {
  if (value === null || value === undefined) {
    return false;
  }
  if (typeof value === 'object' && placeholders.has(value)) {
    return false;
  }
  const AndroidView = (globalThis as AndroidViewTypeGlobals).android?.view?.View;
  if (
    typeof AndroidView === 'function' &&
    (parentNative === undefined || parentNative instanceof AndroidView) &&
    !(value instanceof AndroidView)
  ) {
    return false;
  }
  return true;
}

export function isAdapterContainerNativeView(value: unknown): boolean {
  if (value === null || value === undefined) {
    return false;
  }
  const g = globalThis as AndroidViewTypeGlobals;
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
