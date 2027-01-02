/**
 * Zero-MasonKit bridge to pure-Kotlin Android default layout containers
 * (`org.nativescript.experiment.NsLegacyLayouts`) and standard Android widgets
 * (`android.widget.*`).
 *
 * When running in Node/Vitest (no Android runtime globals or `_context`),
 * all helpers cleanly return `null` / no-op so compat falls back to the
 * self-contained pure-TS layout engine.
 */

import { parseColorToRgba } from '../kernel-host.js';
import { resolveDimensionPx } from '../view/view-parsers.js';
import type {
  AlignContentValue,
  AlignItemsValue,
  AlignSelfValue,
  DockValue,
  FlexDirectionValue,
  FlexWrapValue,
  HorizontalAlignmentValue,
  LengthValue,
  VerticalAlignmentValue,
  VisibilityValue,
} from '../view/view-types.js';

export const ANDROID_MATCH_PARENT = -1;
export const ANDROID_WRAP_CONTENT = -2;

export const AndroidVisibility = {
  VISIBLE: 0,
  INVISIBLE: 4,
  GONE: 8,
} as const;

export const AndroidLegacyAlignment = {
  STRETCH: 0,
  START: 1,
  CENTER: 2,
  END: 3,
} as const;

export const AndroidLegacyOrientation = {
  VERTICAL: 0,
  HORIZONTAL: 1,
} as const;

export const AndroidLegacyDock = {
  LEFT: 0,
  TOP: 1,
  RIGHT: 2,
  BOTTOM: 3,
} as const;

export interface AndroidLegacyLayoutGroup {
  addView(child: unknown, index?: number): void;
  removeView(child: unknown): void;
  removeAllViews?(): void;
  setPadding?(left: number, top: number, right: number, bottom: number): void;
  setClipChildren?(clip: boolean): void;
  setClipToPadding?(clip: boolean): void;
  applyChildLayoutParams?(
    child: unknown,
    widthPx: number,
    heightPx: number,
    widthPercent: number,
    heightPercent: number,
    marginLeftPx: number,
    marginTopPx: number,
    marginRightPx: number,
    marginBottomPx: number,
    horizontalAlignment: number,
    verticalAlignment: number,
    minWidthPx: number,
    minHeightPx: number,
  ): void;
  setChildSize?(child: unknown, widthPx: number, heightPx: number): void;
  setChildSizePercent?(child: unknown, widthPercent: number, heightPercent: number): void;
  setChildMargins?(
    child: unknown,
    leftPx: number,
    topPx: number,
    rightPx: number,
    bottomPx: number,
  ): void;
  setChildAlignment?(child: unknown, horizontalAlignment: number, verticalAlignment: number): void;
  setChildMinSize?(child: unknown, minWidthPx: number, minHeightPx: number): void;
  requestLayout?(): void;
}

export interface AndroidExperimentNamespace {
  NsContentView?: new (context: unknown) => AndroidLegacyLayoutGroup & {
    setContent?(child: unknown): void;
  };
  NsStackLayout?: new (context: unknown) => AndroidLegacyLayoutGroup & {
    setOrientation(orientation: number): void;
    getOrientation?(): number;
  };
  NsGridLayout?: new (context: unknown) => AndroidLegacyLayoutGroup & {
    setRows(spec: string): void;
    setColumns(spec: string): void;
    setSpecs?(rows: string | null, cols: string | null): void;
    setChildCell(child: unknown, row: number, col: number, rowSpan: number, colSpan: number): void;
  };
  NsDockLayout?: new (context: unknown) => AndroidLegacyLayoutGroup & {
    setStretchLastChild(stretch: boolean): void;
    getStretchLastChild?(): boolean;
    setChildDock(child: unknown, dock: number): void;
  };
  NsWrapLayout?: new (context: unknown) => AndroidLegacyLayoutGroup & {
    setOrientation(orientation: number): void;
    setItemWidth(widthPx: number): void;
    setItemHeight(heightPx: number): void;
  };
  NsAbsoluteLayout?: new (context: unknown) => AndroidLegacyLayoutGroup & {
    setChildPosition(child: unknown, leftPx: number, topPx: number): void;
  };
  NsFlexboxLayout?: new (context: unknown) => AndroidLegacyLayoutGroup & {
    setFlexDirection(direction: number): void;
    setFlexWrap(wrap: number): void;
    setJustifyContent(justify: number): void;
    setAlignItems(align: number): void;
    setAlignContent?(align: number): void;
    applyContainerProps?(
      flexDirection: number,
      flexWrap: number,
      justifyContent: number,
      alignItems: number,
      alignContent: number,
    ): void;
    setChildFlex(child: unknown, grow: number, shrink: number, alignSelf: number): void;
    setChildOrder?(child: unknown, order: number): void;
    setChildFlexBasis?(child: unknown, basisPx: number): void;
    applyChildFlexAll?(
      child: unknown,
      grow: number,
      shrink: number,
      alignSelf: number,
      order: number,
      basisPx: number,
      basisPercent: number,
      wrapBefore: boolean,
    ): void;
  };
  NsAndroidRuntime?: {
    applyAccessibilityRole?(view: unknown, role: string | null, testID: string | null): void;
  };
  NsImageHelper?: AndroidImageHelperNamespace;
  standard?: {
    NsCompatHelpers?: AndroidCompatHelpersNamespace;
  };
}

export interface AndroidCompatHelpersNamespace {
  applyBackgroundAndBorder?(
    view: unknown,
    bgColor: number,
    hasBg: boolean,
    radiusPx: number,
    borderPx: number,
    borderColor: number,
    clipToOutline: boolean,
  ): void;
  applyStandardLayoutParams?(
    parent: unknown,
    child: unknown,
    wPx: number,
    hPx: number,
    mL: number,
    mT: number,
    mR: number,
    mB: number,
    minW: number,
    minH: number,
    gravity: number,
  ): void;
  getScrollMetrics?(scrollView: unknown): number[] | ArrayLike<number> | null;
  setTopPadding?(view: unknown, topPx: number): void;
  applyFormattedSpans?(tv: unknown, spansJson: string): void;
  applyTextTransform?(tv: unknown, mode: number): void;
  applyTextAlignment?(tv: unknown, align: number): void;
  applySegmentedBarItems?(
    tabHost: unknown,
    titles: string[],
    selectedIdx: number,
    selectedBg: number,
    hasSelectedBg: boolean,
    textColor: number,
    hasTextColor: boolean,
  ): ArrayLike<any> | void;
  bindListRowByNodeId?(runtime: unknown, wrapper: unknown, nodeId: number): boolean;
}

export interface AndroidImageHelperNamespace {
  loadResourceInto?(view: unknown, resName: string): boolean;
  setTint?(view: unknown, argb: number): void;
  clearTint?(view: unknown): void;
}

export interface AndroidGlobalsNamespace {
  graphics?: {
    Typeface?: {
      DEFAULT?: unknown;
      DEFAULT_BOLD?: unknown;
    };
    drawable?: {
      GradientDrawable?: new () => {
        setColor(argb: number): void;
        setCornerRadius(radiusPx: number): void;
        setStroke(widthPx: number, argb: number): void;
      };
    };
  };
  view?: {
    View?: new (context: unknown) => any;
    Gravity?: {
      LEFT?: number;
      CENTER_HORIZONTAL?: number;
      CENTER_VERTICAL?: number;
      RIGHT?: number;
      START?: number;
      END?: number;
    };
  };
  widget?: {
    TextView?: new (context: unknown) => any;
    Button?: new (context: unknown) => any;
    ImageView?: (new (context: unknown) => any) & {
      ScaleType?: {
        CENTER?: unknown;
        FIT_CENTER?: unknown;
        CENTER_CROP?: unknown;
        FIT_XY?: unknown;
      };
    };
    ScrollView?: new (context: unknown) => any;
    HorizontalScrollView?: new (context: unknown) => any;
  };
}

export function getAndroidExperimentNamespace(): AndroidExperimentNamespace | null {
  const g = globalThis as { org?: { nativescript?: { experiment?: AndroidExperimentNamespace } } };
  return g.org?.nativescript?.experiment ?? null;
}

export function getAndroidCompatHelpers(): AndroidCompatHelpersNamespace | null {
  return getAndroidExperimentNamespace()?.standard?.NsCompatHelpers ?? null;
}

export function getAndroidImageHelper(): AndroidImageHelperNamespace | null {
  return getAndroidExperimentNamespace()?.NsImageHelper ?? null;
}

export function getAndroidNamespace(): AndroidGlobalsNamespace | null {
  const g = globalThis as { android?: AndroidGlobalsNamespace };
  return g.android ?? null;
}

const androidDensityCache = new WeakMap<object, number>();

/** Read display density from an Android `Context` (cached per context), defaulting cleanly to `1` in tests/mocks. */
export function getAndroidDensity(context: unknown): number {
  if (context === null || context === undefined || typeof context !== 'object') {
    return 1;
  }
  const cached = androidDensityCache.get(context);
  if (cached !== undefined) {
    return cached;
  }
  try {
    const ctx = context as {
      getResources?: () => { getDisplayMetrics?: () => { density?: number } };
    };
    const d = ctx.getResources?.()?.getDisplayMetrics?.()?.density;
    if (typeof d === 'number' && Number.isFinite(d) && d > 0) {
      androidDensityCache.set(context, d);
      return d;
    }
    return 1;
  } catch {
    return 1;
  }
}

export function dipToAndroidPx(dip: number, context: unknown): number {
  if (!Number.isFinite(dip)) {
    return 0;
  }
  return Math.round(dip * getAndroidDensity(context));
}

/**
 * Parse a compat `LengthValue` into either exact pixels / `MATCH_PARENT` / `WRAP_CONTENT`
 * or a fractional percentage (`0.8` for `'80%'`, `-1` when not a fractional percent).
 * `'100%'` maps to `MATCH_PARENT` (`px = -1, percent = -1`).
 */
export function parseAndroidLengthParam(
  raw: LengthValue | { unit?: string; value?: number } | undefined,
  density: number,
): { px: number; percent: number } {
  if (raw === undefined || raw === 'auto' || raw === '') {
    return { px: ANDROID_WRAP_CONTENT, percent: -1 };
  }
  if (typeof raw === 'number') {
    return Number.isFinite(raw)
      ? { px: Math.max(0, Math.round(raw * density)), percent: -1 }
      : { px: ANDROID_WRAP_CONTENT, percent: -1 };
  }
  if (typeof raw === 'object' && raw !== null && 'unit' in raw && 'value' in raw) {
    const val = Number(raw.value);
    if (!Number.isFinite(val)) {
      return { px: ANDROID_WRAP_CONTENT, percent: -1 };
    }
    if (raw.unit === 'px') {
      return { px: Math.max(0, Math.round(val)), percent: -1 };
    }
    if (raw.unit === '%') {
      if (val === 1) {
        return { px: ANDROID_MATCH_PARENT, percent: -1 };
      }
      return val >= 0
        ? { px: ANDROID_WRAP_CONTENT, percent: val }
        : { px: ANDROID_WRAP_CONTENT, percent: -1 };
    }
    return { px: Math.max(0, Math.round(val * density)), percent: -1 };
  }
  const trimmed = String(raw).trim().toLowerCase();
  if (trimmed === '' || trimmed === 'auto') {
    return { px: ANDROID_WRAP_CONTENT, percent: -1 };
  }
  if (trimmed === '100%') {
    return { px: ANDROID_MATCH_PARENT, percent: -1 };
  }
  if (trimmed.endsWith('%')) {
    const pct = Number.parseFloat(trimmed.slice(0, -1));
    return Number.isFinite(pct) && pct >= 0
      ? { px: ANDROID_WRAP_CONTENT, percent: pct / 100 }
      : { px: ANDROID_WRAP_CONTENT, percent: -1 };
  }
  if (trimmed.endsWith('px')) {
    const px = Number.parseFloat(trimmed.slice(0, -2));
    return Number.isFinite(px)
      ? { px: Math.max(0, Math.round(px)), percent: -1 }
      : { px: ANDROID_WRAP_CONTENT, percent: -1 };
  }
  const dip = resolveDimensionPx(trimmed, Number.NaN);
  return dip !== null
    ? { px: Math.max(0, Math.round(dip * density)), percent: -1 }
    : { px: ANDROID_WRAP_CONTENT, percent: -1 };
}

/**
 * Convert a compat `LengthValue` to an Android `NsLegacyLayoutGroup.setChildSize` int:
 * `-1` = MATCH_PARENT (`100%`), `-2` = WRAP_CONTENT (`auto`), `>= 0` = exact px.
 */
export function lengthToAndroidSizePx(raw: LengthValue | undefined, context: unknown): number {
  return parseAndroidLengthParam(raw, getAndroidDensity(context)).px;
}

let cachedAndroidRoot: unknown = undefined;
let cachedGradientDrawableCtor:
  | (new () => {
      setColor(argb: number): void;
      setCornerRadius(radiusPx: number): void;
      setStroke(widthPx: number, argb: number): void;
    })
  | null = null;
let cachedTypefaceDefault: unknown = undefined;
let cachedTypefaceBold: unknown = undefined;

function refreshAndroidGraphicsCache(): void {
  const g = getAndroidNamespace();
  if (g === cachedAndroidRoot) {
    return;
  }
  cachedAndroidRoot = g;
  const gd = g?.graphics?.drawable?.GradientDrawable;
  cachedGradientDrawableCtor = typeof gd === 'function' ? gd : null;
  const tf = g?.graphics?.Typeface;
  cachedTypefaceDefault = tf?.DEFAULT;
  cachedTypefaceBold = tf?.DEFAULT_BOLD;
}

function isBoldFontWeight(weight: string | number | undefined): boolean {
  if (weight === undefined || weight === null) {
    return false;
  }
  if (typeof weight === 'number') {
    return Number.isFinite(weight) && weight >= 600;
  }
  const normalized = weight.trim().toLowerCase();
  if (
    normalized === 'bold' ||
    normalized === 'semibold' ||
    normalized === 'semi-bold' ||
    normalized === 'extrabold' ||
    normalized === 'extra-bold' ||
    normalized === 'black'
  ) {
    return true;
  }
  const parsed = Number.parseInt(normalized, 10);
  return Number.isFinite(parsed) && parsed >= 600;
}

/** Apply CSS `fontWeight` onto an Android `TextView` subclass (`Label`, `Button`, etc.). */
export function applyAndroidFontWeight(
  nativeView: unknown,
  weight: string | number | undefined,
): void {
  const tv = nativeView as { setTypeface?: (tf: unknown) => void } | undefined;
  if (!tv || typeof tv.setTypeface !== 'function') {
    return;
  }
  refreshAndroidGraphicsCache();
  const tf = isBoldFontWeight(weight) ? cachedTypefaceBold : cachedTypefaceDefault;
  if (tf !== undefined) {
    tv.setTypeface(tf);
  }
}

/**
 * Apply `backgroundColor`, `borderWidth`, `borderColor`, and `borderRadius` onto an Android `View`.
 * Avoids allocating a `GradientDrawable` unless border width or corner radius is actually set (> 0),
 * and reuses any previously attached `GradientDrawable` on subsequent style mutations.
 */
export function applyAndroidBackgroundAndBorder(
  nativeView: unknown,
  existingDrawable: unknown,
  bgColor: string | number | undefined,
  borderWidth: number,
  borderColor: string | number | undefined,
  borderRadius: number,
  density: number,
): unknown {
  const native = nativeView as
    | {
        setBackgroundColor?: (argb: number) => void;
        setBackground?: (drawable: unknown) => void;
        setClipToOutline?: (clip: boolean) => void;
      }
    | undefined;
  if (!native) {
    return existingDrawable;
  }

  const bw = Number.isFinite(borderWidth) && borderWidth > 0 ? borderWidth : 0;
  const br = Number.isFinite(borderRadius) && borderRadius > 0 ? borderRadius : 0;

  const helpers = getAndroidCompatHelpers();
  if (helpers && typeof helpers.applyBackgroundAndBorder === 'function') {
    const hasBg = bgColor !== undefined;
    const bgArgb = hasBg ? colorToAndroidArgb(bgColor) : 0;
    const radiusPx = br > 0 ? br * density : 0;
    const borderPx = bw > 0 ? Math.max(1, Math.round(bw * density)) : 0;
    const borderArgb = borderColor !== undefined ? colorToAndroidArgb(borderColor) : 0xff000000 | 0;
    helpers.applyBackgroundAndBorder(
      nativeView,
      bgArgb,
      hasBg,
      radiusPx,
      borderPx,
      borderArgb,
      br > 0,
    );
    return undefined;
  }

  const needsDrawable = bw > 0 || br > 0;

  if (!needsDrawable) {
    if (bgColor !== undefined) {
      native.setBackgroundColor?.(colorToAndroidArgb(bgColor));
    } else if (existingDrawable !== undefined) {
      native.setBackground?.(null);
    }
    return undefined;
  }

  refreshAndroidGraphicsCache();
  const GradientDrawableCtor = cachedGradientDrawableCtor;
  if (!GradientDrawableCtor || typeof native.setBackground !== 'function') {
    // Graceful fallback when running with minimal mock views that only implement setBackgroundColor
    if (bgColor !== undefined) {
      native.setBackgroundColor?.(colorToAndroidArgb(bgColor));
    }
    return undefined;
  }

  const gd = (existingDrawable ?? new GradientDrawableCtor()) as {
    setColor(argb: number): void;
    setCornerRadius(radiusPx: number): void;
    setStroke(widthPx: number, argb: number): void;
  };
  gd.setColor(bgColor !== undefined ? colorToAndroidArgb(bgColor) : 0);
  gd.setCornerRadius(br > 0 ? br * density : 0);
  if (bw > 0) {
    const strokePx = Math.max(1, Math.round(bw * density));
    const strokeArgb = borderColor !== undefined ? colorToAndroidArgb(borderColor) : 0xff000000 | 0;
    gd.setStroke(strokePx, strokeArgb);
  } else {
    gd.setStroke(0, 0);
  }
  if (existingDrawable === undefined) {
    native.setBackground(gd);
  }
  native.setClipToOutline?.(br > 0);
  return gd;
}

/** Convert canonical `0xRRGGBBAA` uint32 to Android `0xAARRGGBB` signed 32-bit int. */
export function rgbaToAndroidArgb(rgba: number): number {
  const u = rgba >>> 0;
  const a = u & 0xff;
  const rgb = u >>> 8;
  return ((a << 24) | rgb) | 0;
}

export function colorToAndroidArgb(
  input: Parameters<typeof parseColorToRgba>[0] | { readonly argb?: number; readonly android?: number },
): number {
  if (input && typeof input === 'object') {
    if ('argb' in input && typeof input.argb === 'number') {
      return input.argb | 0;
    }
    if ('android' in input && typeof input.android === 'number') {
      return input.android | 0;
    }
  }
  return rgbaToAndroidArgb(parseColorToRgba(input as Parameters<typeof parseColorToRgba>[0]));
}

export function mapAndroidVisibility(value: VisibilityValue | string | undefined): number {
  const normalized = (value ?? 'visible').trim().toLowerCase();
  if (normalized === 'hidden') {
    return AndroidVisibility.INVISIBLE;
  }
  if (normalized === 'collapse' || normalized === 'collapsed') {
    return AndroidVisibility.GONE;
  }
  return AndroidVisibility.VISIBLE;
}

export function mapAndroidHorizontalAlignment(value: HorizontalAlignmentValue | undefined): number {
  switch ((value ?? 'stretch').trim().toLowerCase()) {
    case 'left':
      return AndroidLegacyAlignment.START;
    case 'center':
      return AndroidLegacyAlignment.CENTER;
    case 'right':
      return AndroidLegacyAlignment.END;
    case 'stretch':
    default:
      return AndroidLegacyAlignment.STRETCH;
  }
}

export function mapAndroidVerticalAlignment(value: VerticalAlignmentValue | undefined): number {
  switch ((value ?? 'stretch').trim().toLowerCase()) {
    case 'top':
      return AndroidLegacyAlignment.START;
    case 'middle':
    case 'center':
      return AndroidLegacyAlignment.CENTER;
    case 'bottom':
      return AndroidLegacyAlignment.END;
    case 'stretch':
    default:
      return AndroidLegacyAlignment.STRETCH;
  }
}

export function mapAndroidDock(value: DockValue | string | undefined): number {
  switch ((value ?? 'left').trim().toLowerCase()) {
    case 'top':
      return AndroidLegacyDock.TOP;
    case 'right':
      return AndroidLegacyDock.RIGHT;
    case 'bottom':
      return AndroidLegacyDock.BOTTOM;
    case 'left':
    default:
      return AndroidLegacyDock.LEFT;
  }
}

export function mapAndroidFlexDirection(value: FlexDirectionValue | string | undefined): number {
  switch ((value ?? 'row').trim().toLowerCase()) {
    case 'column':
      return 1;
    case 'row-reverse':
      return 2;
    case 'column-reverse':
      return 3;
    case 'row':
    default:
      return 0;
  }
}

export function mapAndroidFlexWrap(value: FlexWrapValue | string | undefined): number {
  switch ((value ?? 'nowrap').trim().toLowerCase()) {
    case 'wrap':
      return 1;
    case 'wrap-reverse':
      return 2;
    case 'nowrap':
    default:
      return 0;
  }
}

export function mapAndroidAlignContent(value: AlignContentValue | string | undefined): number {
  switch ((value ?? 'stretch').trim().toLowerCase()) {
    case 'flex-start':
    case 'start':
      return 1;
    case 'flex-end':
    case 'end':
      return 2;
    case 'center':
      return 3;
    case 'space-between':
      return 4;
    case 'space-around':
      return 5;
    case 'stretch':
    default:
      return 0;
  }
}

export function mapAndroidAlignItems(value: AlignItemsValue | string | undefined): number {
  switch ((value ?? 'stretch').trim().toLowerCase()) {
    case 'flex-start':
    case 'start':
      return 1;
    case 'flex-end':
    case 'end':
      return 2;
    case 'center':
      return 3;
    case 'baseline':
      return 4;
    case 'stretch':
    default:
      return 0;
  }
}

export function mapAndroidAlignSelf(value: AlignSelfValue | string | undefined): number {
  switch ((value ?? 'auto').trim().toLowerCase()) {
    case 'stretch':
      return 1;
    case 'flex-start':
    case 'start':
      return 2;
    case 'flex-end':
    case 'end':
      return 3;
    case 'center':
      return 4;
    case 'baseline':
      return 5;
    case 'auto':
    default:
      return 0;
  }
}

export function isAndroidViewGroup(nativeView: unknown): nativeView is AndroidLegacyLayoutGroup {
  return (
    typeof nativeView === 'object' &&
    nativeView !== null &&
    typeof (nativeView as AndroidLegacyLayoutGroup).addView === 'function' &&
    typeof (nativeView as AndroidLegacyLayoutGroup).removeView === 'function'
  );
}
