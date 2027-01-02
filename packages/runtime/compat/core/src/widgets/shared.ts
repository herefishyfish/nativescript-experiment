import { CoreTypes, getPhysicalTextAlignment } from '../core-types.js';
import { parseColorToRgba } from '../kernel-host.js';
import { getAndroidNamespace } from '../layouts/index.js';
import type { TextAlignmentValue, View } from '../view.js';

/** Canonical prop IDs aligned with `@ns-experiment/widget-text`. */
export const TextWidgetProp = {
  TEXT: 1,
  FONT_SIZE: 2,
  COLOR: 3,
  TEXT_ALIGN: 4,
  MAX_LINES: 5,
} as const;

/** Canonical prop IDs aligned with `@ns-experiment/widget-image`. */
export const ImageWidgetProp = {
  SRC: 1,
  STRETCH: 2,
  TINT_COLOR: 3,
} as const;

/** Canonical prop IDs aligned with `@ns-experiment/widget-scroll`. */
export const ScrollWidgetProp = {
  ORIENTATION: 1,
  SCROLL_OFFSET_X: 2,
  SCROLL_OFFSET_Y: 3,
  SCROLL_TO: 4,
  SHOWS_SCROLL_INDICATOR: 5,
} as const;

export type ImageStretchValue = 'none' | 'aspectFit' | 'aspectFill' | 'fill';
export type ImageLoadModeValue = 'sync' | 'async';

export interface CompatColorValue {
  readonly name: string | undefined;
  readonly hex: string;
  readonly argb: number;
  readonly a: number;
  readonly r: number;
  readonly g: number;
  readonly b: number;
  toString(): string;
}

export function toCompatColor(value: string | number | CompatColorValue | undefined): CompatColorValue | undefined {
  if (value === undefined || value === null) {
    return undefined;
  }
  if (typeof value === 'object') {
    return value;
  }
  const rgba = parseColorToRgba(value) >>> 0;
  const r = (rgba >>> 24) & 0xff;
  const g = (rgba >>> 16) & 0xff;
  const b = (rgba >>> 8) & 0xff;
  const a = rgba & 0xff;
  const argb = (((a << 24) | (r << 16) | (g << 8) | b) >>> 0);
  const toHex = (n: number) => n.toString(16).padStart(2, '0');
  const hex =
    a === 255
      ? `#${toHex(r)}${toHex(g)}${toHex(b)}`
      : `#${toHex(a)}${toHex(r)}${toHex(g)}${toHex(b)}`;
  const name = typeof value === 'string' && !value.trim().startsWith('#') ? value.trim() : undefined;
  return {
    name,
    hex,
    argb,
    a,
    r,
    g,
    b,
    toString() {
      return name ?? hex;
    },
  };
}

export function getAndroidGlobals(): Record<string, any> | null {
  const g = globalThis as Record<string, any>;
  return g.android ?? null;
}

export function getAndroidXWidget(): Record<string, any> | null {
  const g = globalThis as Record<string, any>;
  return g.androidx?.appcompat?.widget ?? null;
}

export { getPhysicalTextAlignment };

export function getTextAlignmentDirection(view: View): CoreTypes.LayoutDirectionType {
  const dir = view.direction;
  if (dir === CoreTypes.LayoutDirection.ltr || dir === CoreTypes.LayoutDirection.rtl) {
    return dir;
  }
  const winDir = (view as { getNativeWindow?: () => { layoutDirection?: () => CoreTypes.LayoutDirectionType } | undefined })
    .getNativeWindow?.()
    ?.layoutDirection?.();
  if (winDir === CoreTypes.LayoutDirection.ltr || winDir === CoreTypes.LayoutDirection.rtl) {
    return winDir;
  }
  return CoreTypes.LayoutDirection.ltr;
}

export function mapTextAlignment(value: TextAlignmentValue | string | undefined): number {
  switch ((value ?? 'left').trim().toLowerCase()) {
    case 'center':
      return 1;
    case 'right':
      return 2;
    case 'left':
    case 'initial':
    default:
      return 0;
  }
}

export function mapAndroidGravity(value: TextAlignmentValue | string | undefined): number {
  const gravity = getAndroidNamespace()?.view?.Gravity;
  switch ((value ?? 'left').trim().toLowerCase()) {
    case 'center':
      return gravity?.CENTER_HORIZONTAL ?? 1;
    case 'right':
      return gravity?.RIGHT ?? 5;
    case 'left':
    case 'initial':
    default:
      return gravity?.LEFT ?? 3;
  }
}

export function mapImageStretch(value: ImageStretchValue | string | undefined): number {
  switch ((value ?? 'aspectFit').trim().toLowerCase()) {
    case 'none':
      return 0;
    case 'aspectfill':
      return 2;
    case 'fill':
      return 3;
    case 'aspectfit':
    default:
      return 1;
  }
}

export function mapAndroidScaleType(value: ImageStretchValue | string | undefined): unknown {
  const scaleTypes = getAndroidNamespace()?.widget?.ImageView?.ScaleType as
    | { MATRIX?: unknown; CENTER?: unknown; FIT_CENTER?: unknown; CENTER_CROP?: unknown; FIT_XY?: unknown }
    | undefined;
  if (!scaleTypes) return undefined;
  switch ((value ?? 'aspectFit').trim().toLowerCase()) {
    case 'none':
      return scaleTypes.MATRIX ?? scaleTypes.CENTER;
    case 'aspectfill':
      return scaleTypes.CENTER_CROP;
    case 'fill':
      return scaleTypes.FIT_XY;
    case 'aspectfit':
    default:
      return scaleTypes.FIT_CENTER;
  }
}
