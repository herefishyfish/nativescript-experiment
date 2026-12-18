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
import {
  resolveDimensionPx,
  type AlignContentValue,
  type AlignItemsValue,
  type AlignSelfValue,
  type DockValue,
  type FlexDirectionValue,
  type FlexWrapValue,
  type HorizontalAlignmentValue,
  type LengthValue,
  type VerticalAlignmentValue,
  type VisibilityValue,
} from '../view.js';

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
  setChildSize?(child: unknown, widthPx: number, heightPx: number): void;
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
    setChildFlex(child: unknown, grow: number, shrink: number, alignSelf: number): void;
    setChildOrder?(child: unknown, order: number): void;
    setChildFlexBasis?(child: unknown, basisPx: number): void;
  };
}

export interface AndroidGlobalsNamespace {
  view?: {
    View?: new (context: unknown) => any;
    Gravity?: {
      LEFT?: number;
      CENTER_HORIZONTAL?: number;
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

export function getAndroidNamespace(): AndroidGlobalsNamespace | null {
  const g = globalThis as { android?: AndroidGlobalsNamespace };
  return g.android ?? null;
}

/** Read display density from an Android `Context`, defaulting cleanly to `1` in tests/mocks. */
export function getAndroidDensity(context: unknown): number {
  if (context === null || context === undefined || typeof context !== 'object') {
    return 1;
  }
  try {
    const ctx = context as {
      getResources?: () => { getDisplayMetrics?: () => { density?: number } };
    };
    const d = ctx.getResources?.()?.getDisplayMetrics?.()?.density;
    return typeof d === 'number' && Number.isFinite(d) && d > 0 ? d : 1;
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
 * Convert a compat `LengthValue` to an Android `NsLegacyLayoutGroup.setChildSize` int:
 * `-1` = MATCH_PARENT (`100%`), `-2` = WRAP_CONTENT (`auto`), `>= 0` = exact px.
 */
export function lengthToAndroidSizePx(raw: LengthValue | undefined, context: unknown): number {
  if (raw === undefined || raw === 'auto' || raw === '') {
    return ANDROID_WRAP_CONTENT;
  }
  if (typeof raw === 'number') {
    return Number.isFinite(raw) ? Math.max(0, dipToAndroidPx(raw, context)) : ANDROID_WRAP_CONTENT;
  }
  const trimmed = raw.trim().toLowerCase();
  if (trimmed === '' || trimmed === 'auto') {
    return ANDROID_WRAP_CONTENT;
  }
  if (trimmed === '100%') {
    return ANDROID_MATCH_PARENT;
  }
  if (trimmed.endsWith('px')) {
    const px = Number.parseFloat(trimmed.slice(0, -2));
    return Number.isFinite(px) ? Math.max(0, Math.round(px)) : ANDROID_WRAP_CONTENT;
  }
  const dip = resolveDimensionPx(trimmed, Number.NaN);
  return dip !== null ? Math.max(0, dipToAndroidPx(dip, context)) : ANDROID_WRAP_CONTENT;
}

/** Convert canonical `0xRRGGBBAA` uint32 to Android `0xAARRGGBB` signed 32-bit int. */
export function rgbaToAndroidArgb(rgba: number): number {
  const u = rgba >>> 0;
  const a = u & 0xff;
  const rgb = u >>> 8;
  return ((a << 24) | rgb) | 0;
}

export function colorToAndroidArgb(input: string | number | undefined | null): number {
  return rgbaToAndroidArgb(parseColorToRgba(input));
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
