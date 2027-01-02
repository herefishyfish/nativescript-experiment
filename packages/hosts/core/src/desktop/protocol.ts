import { Opcode, StyleProp, StyleUnit, WidgetOpcode } from '@ns-experiment/kernel';

/**
 * Canonical desktop native widget opcodes aligned with `ns_kernel.h`, `NsDesktopTypes.h` & `@ns-experiment/compat`.
 */
export const DesktopWidgetOpcode = {
  VIEW: WidgetOpcode.VIEW,
  TEXT: WidgetOpcode.TEXT,
  IMAGE: WidgetOpcode.IMAGE,
  SCROLL: WidgetOpcode.SCROLL,
  INPUT: WidgetOpcode.INPUT,
  GESTURES: 0xa8,
  BUTTON: WidgetOpcode.BUTTON,
  SWITCH: WidgetOpcode.SWITCH,
  SLIDER: WidgetOpcode.SLIDER,
  PROGRESS: WidgetOpcode.PROGRESS,
  ACTIVITY_INDICATOR: WidgetOpcode.ACTIVITY_INDICATOR,
  DYNAMIC: WidgetOpcode.DYNAMIC,

  // StandardSabOpcode container & widget opcodes (0xB0..0xC2)
  CONTENT_VIEW: 0xb0,
  STACK_LAYOUT: 0xb1,
  GRID_LAYOUT: 0xb2,
  FLEXBOX_LAYOUT: 0xb3,
  DOCK_LAYOUT: 0xb4,
  WRAP_LAYOUT: 0xb5,
  ABSOLUTE_LAYOUT: 0xb6,
  SCROLL_VIEW: 0xb7,
  LABEL: 0xb8,
  STD_BUTTON: 0xb9,
  STD_IMAGE: 0xba,
  VIEW_HOST: 0xbb,
  TEXT_FIELD: 0xbc,
  TEXT_VIEW: 0xbd,
  STD_SWITCH: 0xbe,
  STD_SLIDER: 0xbf,
  STD_PROGRESS: 0xc0,
  STD_ACTIVITY_INDICATOR: 0xc1,
  SEARCH_BAR: 0xc2,
} as const;

/** Extended desktop layout opcodes aligned with `ns_kernel.h` & `ns_mason.h`. */
export const DesktopLayoutOpcode = {
  LAYOUT_SET_STR: Opcode.LAYOUT_SET_STR,
  APPLY_CSS_BLOCK: Opcode.APPLY_CSS_BLOCK,
} as const;

/** Extended desktop layout style prop IDs aligned with `ns_kernel.h`, `NsDesktopTypes.h` & `ns_mason.h`. */
export const DesktopStyleProp = {
  ABS_LEFT: StyleProp.ABS_LEFT,
  ABS_TOP: StyleProp.ABS_TOP,
  WRAP_ITEM_WIDTH: StyleProp.WRAP_ITEM_WIDTH,
  WRAP_ITEM_HEIGHT: StyleProp.WRAP_ITEM_HEIGHT,

  HORIZONTAL_ALIGNMENT: StyleProp.HORIZONTAL_ALIGNMENT,
  VERTICAL_ALIGNMENT: StyleProp.VERTICAL_ALIGNMENT,
  ORIENTATION: StyleProp.ORIENTATION,
  GRID_ROW: StyleProp.GRID_ROW,
  GRID_COL: StyleProp.GRID_COL,
  GRID_ROW_SPAN: StyleProp.GRID_ROW_SPAN,
  GRID_COL_SPAN: StyleProp.GRID_COL_SPAN,
  DOCK: StyleProp.DOCK,
  STRETCH_LAST_CHILD: StyleProp.STRETCH_LAST_CHILD,
  FLEX_ORDER: StyleProp.FLEX_ORDER,

  // Extended CSS Grid & Web Layout props (60..81)
  GRID_TEMPLATE_COLS: StyleProp.GRID_TEMPLATE_COLS,
  GRID_TEMPLATE_ROWS: StyleProp.GRID_TEMPLATE_ROWS,
  GRID_AUTO_FLOW: StyleProp.GRID_AUTO_FLOW,
  GRID_AUTO_COLS: StyleProp.GRID_AUTO_COLS,
  GRID_AUTO_ROWS: StyleProp.GRID_AUTO_ROWS,
  GRID_COL_START: StyleProp.GRID_COL_START,
  GRID_COL_END: StyleProp.GRID_COL_END,
  GRID_ROW_START: StyleProp.GRID_ROW_START,
  GRID_ROW_END: StyleProp.GRID_ROW_END,
  GRID_COLUMN: StyleProp.GRID_COLUMN,
  GRID_ROW_SHORTHAND: StyleProp.GRID_ROW_SHORTHAND,
  ALIGN_CONTENT: StyleProp.ALIGN_CONTENT,
  JUSTIFY_ITEMS: StyleProp.JUSTIFY_ITEMS,
  JUSTIFY_SELF: StyleProp.JUSTIFY_SELF,
  OVERFLOW_X: StyleProp.OVERFLOW_X,
  OVERFLOW_Y: StyleProp.OVERFLOW_Y,
  LAYOUT_MODE: StyleProp.LAYOUT_MODE,
  IS_LAYOUT_ONLY: StyleProp.IS_LAYOUT_ONLY,
  BOX_SIZING: StyleProp.BOX_SIZING,
  SCROLLBAR_WIDTH: StyleProp.SCROLLBAR_WIDTH,
  GRID_COL_SPAN_EXACT: StyleProp.GRID_COL_SPAN_EXACT,
  GRID_ROW_SPAN_EXACT: StyleProp.GRID_ROW_SPAN_EXACT,

  // Extended CSS v2.1.0 layout props (82..88)
  GRID_TEMPLATE_AREAS: StyleProp.GRID_TEMPLATE_AREAS,
  GRID_AREA: StyleProp.GRID_AREA,
  DIRECTION: StyleProp.DIRECTION,
  WRITING_MODE: StyleProp.WRITING_MODE,
  Z_INDEX: StyleProp.Z_INDEX,
  FLOAT: StyleProp.FLOAT,
  CLEAR: StyleProp.CLEAR,
} as const;

export const DesktopViewProp = {
  CORNER_RADIUS: 1,
  BORDER_WIDTH: 2,
  BORDER_COLOR: 3,
  FRAME_POS: 4,
  FRAME_SIZE: 5,
  TAP_ENABLED: 8,
  GRID_ROWS_SPEC: 9,
  GRID_COLS_SPEC: 10,
} as const;

export const DesktopTextProp = {
  TEXT: 1,
  FONT_SIZE: 2,
  COLOR: 3,
  TEXT_ALIGN: 4,
  MAX_LINES: 5,
  FONT_WEIGHT: 6,
  FONT_ITALIC: 7,
  TEXT_WRAP: 8,
  FONT_FAMILY: 9,
  VERTICAL_ALIGN: 10,
} as const;

export const DesktopInputProp = {
  HINT: 20,
  PLACEHOLDER_COLOR: 21,
  EDITABLE: 22,
  SECURE: 23,
  MAX_LENGTH: 24,
} as const;

export const DesktopSwitchProp = {
  CHECKED: 1,
  ACCENT_COLOR: 2,
  OFF_BG_COLOR: 3,
} as const;

export const DesktopSliderProp = {
  VALUE: 1,
  MIN_VALUE: 2,
  MAX_VALUE: 3,
  ACCENT_COLOR: 4,
} as const;

export const DesktopProgressProp = {
  VALUE: 1,
  MAX_VALUE: 2,
  ACCENT_COLOR: 3,
  TRACK_COLOR: 4,
} as const;

export const DesktopActivityProp = {
  BUSY: 1,
  ACCENT_COLOR: 2,
} as const;

export const DesktopScrollProp = {
  ORIENTATION: 1,
  SCROLL_X: 2,
  SCROLL_Y: 3,
  SCROLL_TO: 4,
  SHOW_INDICATOR: 5,
  CONTENT_SIZE: 6,
} as const;

export const DesktopImageProp = {
  SRC: 1,
  STRETCH: 2,
  TINT_COLOR: 3,
} as const;

export const DesktopGestureProp = {
  ENABLE_RECOGNIZER: 1,
  DISABLE_RECOGNIZER: 2,
} as const;

export const DesktopGestureType = {
  TAP: 1,
  DOUBLE_TAP: 2,
  LONG_PRESS: 3,
  PAN: 4,
  PINCH: 5,
  SWIPE: 6,
  ROTATION: 7,
} as const;

export const DesktopGestureMask = {
  NONE: 0,
  TAP: 1 << 1,
  DOUBLE_TAP: 1 << 2,
  LONG_PRESS: 1 << 3,
  PAN: 1 << 4,
  PINCH: 1 << 5,
  SWIPE: 1 << 6,
  ROTATION: 1 << 7,
} as const;

export const DesktopSwipeDirection = {
  RIGHT: 1 << 0,
  LEFT: 1 << 1,
  UP: 1 << 2,
  DOWN: 1 << 3,
  ALL: 0x0f,
} as const;

const DESKTOP_NAMED_COLORS: Record<string, number> = {
  transparent: 0x00000000,
  black: 0x000000ff,
  white: 0xffffffff,
  red: 0xff0000ff,
  green: 0x008000ff,
  lime: 0x00ff00ff,
  blue: 0x0000ffff,
  yellow: 0xffff00ff,
  cyan: 0x00ffffff,
  magenta: 0xff00ffff,
  gray: 0x808080ff,
  grey: 0x808080ff,
  orange: 0xffa500ff,
  purple: 0x800080ff,
  pink: 0xffc0cbff,
};

/** Parse a CSS color string, CompatColor-like object, or numeric 0xRRGGBBAA into canonical uint32 RGBA. */
export function parseDesktopColorRgba(input: unknown, fallback = 0): number {
  if (input === undefined || input === null || input === '') return fallback >>> 0;
  if (typeof input === 'number') return Number.isFinite(input) ? input >>> 0 : fallback >>> 0;
  if (typeof input === 'object') {
    const o = input as { r?: number; g?: number; b?: number; a?: number; argb?: number; hex?: string };
    if (typeof o.r === 'number' && typeof o.g === 'number' && typeof o.b === 'number') {
      const a = typeof o.a === 'number' ? o.a : 255;
      return (((o.r & 0xff) << 24) | ((o.g & 0xff) << 16) | ((o.b & 0xff) << 8) | (a & 0xff)) >>> 0;
    }
    if (typeof o.argb === 'number') {
      const u = o.argb >>> 0;
      return (((u & 0xffffff) << 8) | ((u >>> 24) & 0xff)) >>> 0;
    }
    if (typeof o.hex === 'string') return parseDesktopColorRgba(o.hex, fallback);
    return parseDesktopColorRgba(String(input), fallback);
  }
  const s = String(input).trim().toLowerCase();
  if (!s) return fallback >>> 0;
  const named = DESKTOP_NAMED_COLORS[s];
  if (named !== undefined) return named >>> 0;

  if (s.startsWith('#')) {
    const h = s.slice(1);
    if (h.length === 3) {
      const r = parseInt(h[0]! + h[0]!, 16);
      const g = parseInt(h[1]! + h[1]!, 16);
      const b = parseInt(h[2]! + h[2]!, 16);
      if (!Number.isNaN(r) && !Number.isNaN(g) && !Number.isNaN(b)) {
        return (((r & 0xff) << 24) | ((g & 0xff) << 16) | ((b & 0xff) << 8) | 0xff) >>> 0;
      }
    } else if (h.length === 4) {
      const r = parseInt(h[0]! + h[0]!, 16);
      const g = parseInt(h[1]! + h[1]!, 16);
      const b = parseInt(h[2]! + h[2]!, 16);
      const a = parseInt(h[3]! + h[3]!, 16);
      if (!Number.isNaN(r) && !Number.isNaN(g) && !Number.isNaN(b) && !Number.isNaN(a)) {
        return (((r & 0xff) << 24) | ((g & 0xff) << 16) | ((b & 0xff) << 8) | (a & 0xff)) >>> 0;
      }
    } else if (h.length === 6) {
      const rgb = parseInt(h, 16);
      if (!Number.isNaN(rgb)) return (((rgb & 0xffffff) << 8) | 0xff) >>> 0;
    } else if (h.length === 8) {
      const rgba = parseInt(h, 16);
      if (!Number.isNaN(rgba)) return rgba >>> 0;
    }
  }

  const m = /^rgba?\(\s*([0-9.]+)\s*,\s*([0-9.]+)\s*,\s*([0-9.]+)(?:\s*,\s*([0-9.]+))?\s*\)$/.exec(s);
  if (m) {
    const r = Math.max(0, Math.min(255, Math.round(Number(m[1]))));
    const g = Math.max(0, Math.min(255, Math.round(Number(m[2]))));
    const b = Math.max(0, Math.min(255, Math.round(Number(m[3]))));
    const aRaw = m[4] !== undefined ? Number(m[4]) : 1;
    const a = Math.max(0, Math.min(255, Math.round(aRaw <= 1 ? aRaw * 255 : aRaw)));
    return (((r & 0xff) << 24) | ((g & 0xff) << 16) | ((b & 0xff) << 8) | (a & 0xff)) >>> 0;
  }
  return fallback >>> 0;
}

/** Parse a NativeScript LengthValue into `(unit, value)` for SAB `LAYOUT_SET_F32`. */
export function parseDesktopDim(raw: unknown): { unit: StyleUnit; value: number } {
  if (raw === undefined || raw === null || raw === '' || raw === 'auto' || raw === 'none') {
    return { unit: StyleUnit.AUTO, value: 0 };
  }
  if (typeof raw === 'number') {
    return Number.isFinite(raw) ? { unit: StyleUnit.POINTS, value: raw } : { unit: StyleUnit.AUTO, value: 0 };
  }
  if (typeof raw === 'object' && raw !== null && 'unit' in raw && 'value' in raw) {
    const o = raw as { unit?: string; value?: number };
    const v = Number(o.value);
    if (!Number.isFinite(v)) return { unit: StyleUnit.AUTO, value: 0 };
    if (o.unit === '%') return { unit: StyleUnit.PERCENT, value: v };
    return { unit: StyleUnit.POINTS, value: v };
  }
  const s = String(raw).trim().toLowerCase();
  if (!s || s === 'auto' || s === 'none') return { unit: StyleUnit.AUTO, value: 0 };
  if (s.endsWith('%')) {
    const p = Number.parseFloat(s.slice(0, -1));
    return Number.isFinite(p) ? { unit: StyleUnit.PERCENT, value: p / 100 } : { unit: StyleUnit.AUTO, value: 0 };
  }
  const n = Number.parseFloat(s.replace(/(dip|dp|px)$/, ''));
  return Number.isFinite(n) ? { unit: StyleUnit.POINTS, value: n } : { unit: StyleUnit.AUTO, value: 0 };
}

/** Parse a margin/padding/edge length into DIP pixels. */
export function parseDesktopEdgePx(raw: unknown): number {
  if (typeof raw === 'number') return Number.isFinite(raw) ? raw : 0;
  if (typeof raw === 'object' && raw !== null && 'value' in raw) {
    const v = Number((raw as { value?: number }).value);
    return Number.isFinite(v) ? v : 0;
  }
  if (typeof raw === 'string') {
    const n = Number.parseFloat(raw.trim().replace(/(dip|dp|px)$/, ''));
    return Number.isFinite(n) ? n : 0;
  }
  return 0;
}
