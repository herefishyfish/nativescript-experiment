import {
  A11yLiveRegion,
  A11yRole,
  A11yState,
  AlignItems,
  AlignSelf,
  DisplayMode,
  EdgeMask,
  FlexDirection,
  FlexWrap,
  HostVisibility,
  JustifyContent,
  StyleProp,
  StyleUnit,
} from '@ns-experiment/kernel';
import { GESTURE_TYPE_IDS, MASON_VIEW_STYLE_PROPS } from './protocol.js';
import { splitDeclarations } from './css-parser.js';

export const NAMED_COLORS: Readonly<Record<string, number>> = Object.freeze({
  transparent: 0x00000000,
  black: 0x000000ff,
  white: 0xffffffff,
  red: 0xff0000ff,
  green: 0x008000ff,
  blue: 0x0000ffff,
  gray: 0x808080ff,
  grey: 0x808080ff,
  lightgray: 0xd3d3d3ff,
  darkgray: 0xa9a9a9ff,
  silver: 0xc0c0c0ff,
  yellow: 0xffff00ff,
  orange: 0xffa500ff,
  purple: 0x800080ff,
  cyan: 0x00ffffff,
  aqua: 0x00ffffff,
  magenta: 0xff00ffff,
  fuchsia: 0xff00ffff,
  pink: 0xffc0cbff,
  navy: 0x000080ff,
  teal: 0x008080ff,
  lime: 0x00ff00ff,
  maroon: 0x800000ff,
  olive: 0x808000ff,
});

export const DISPLAY_MAP: Readonly<Record<string, number>> = Object.freeze({
  flex: DisplayMode.FLEX,
  block: DisplayMode.BLOCK,
  none: DisplayMode.NONE,
  grid: DisplayMode.GRID,
  inline: 4,
  'inline-block': 5,
  'inline-flex': 6,
  'inline-grid': 7,
});

export const FLEX_DIRECTION_MAP: Readonly<Record<string, FlexDirection>> = Object.freeze({
  row: FlexDirection.ROW,
  column: FlexDirection.COLUMN,
  'row-reverse': FlexDirection.ROW_REVERSE,
  'column-reverse': FlexDirection.COLUMN_REVERSE,
});

export const FLEX_WRAP_MAP: Readonly<Record<string, FlexWrap>> = Object.freeze({
  nowrap: FlexWrap.NO_WRAP,
  'no-wrap': FlexWrap.NO_WRAP,
  wrap: FlexWrap.WRAP,
  'wrap-reverse': FlexWrap.WRAP_REVERSE,
});

export const JUSTIFY_CONTENT_MAP: Readonly<Record<string, JustifyContent>> = Object.freeze({
  'flex-start': JustifyContent.FLEX_START,
  start: JustifyContent.FLEX_START,
  'flex-end': JustifyContent.FLEX_END,
  end: JustifyContent.FLEX_END,
  center: JustifyContent.CENTER,
  'space-between': JustifyContent.SPACE_BETWEEN,
  'space-around': JustifyContent.SPACE_AROUND,
  'space-evenly': JustifyContent.SPACE_EVENLY,
});

export const ALIGN_ITEMS_MAP: Readonly<Record<string, AlignItems>> = Object.freeze({
  stretch: AlignItems.STRETCH,
  'flex-start': AlignItems.FLEX_START,
  start: AlignItems.FLEX_START,
  'flex-end': AlignItems.FLEX_END,
  end: AlignItems.FLEX_END,
  center: AlignItems.CENTER,
  baseline: AlignItems.BASELINE,
});

export const ALIGN_SELF_MAP: Readonly<Record<string, AlignSelf>> = Object.freeze({
  auto: AlignSelf.AUTO,
  stretch: AlignSelf.STRETCH,
  'flex-start': AlignSelf.FLEX_START,
  start: AlignSelf.FLEX_START,
  'flex-end': AlignSelf.FLEX_END,
  end: AlignSelf.FLEX_END,
  center: AlignSelf.CENTER,
  baseline: AlignSelf.BASELINE,
});

export const VISIBILITY_MAP: Readonly<Record<string, HostVisibility>> = Object.freeze({
  visible: HostVisibility.VISIBLE,
  hidden: HostVisibility.HIDDEN,
  collapse: HostVisibility.COLLAPSED,
  collapsed: HostVisibility.COLLAPSED,
});

export const TEXT_ALIGN_MAP: Readonly<Record<string, number>> = Object.freeze({
  initial: 0,
  left: 0,
  start: 0,
  center: 1,
  right: 2,
  end: 2,
});

export const IMAGE_STRETCH_MAP: Readonly<Record<string, number>> = Object.freeze({
  none: 0,
  aspectFit: 1,
  'aspect-fit': 1,
  aspectfit: 1,
  contain: 1,
  aspectFill: 2,
  'aspect-fill': 2,
  aspectfill: 2,
  cover: 2,
  fill: 3,
  'scale-down': 4,
  scaleDown: 4,
  scaledown: 4,
});

export const A11Y_ROLE_MAP: Readonly<Record<string, A11yRole>> = Object.freeze({
  none: A11yRole.NONE,
  button: A11yRole.BUTTON,
  link: A11yRole.LINK,
  header: A11yRole.HEADER,
  heading: A11yRole.HEADER,
  image: A11yRole.IMAGE,
  img: A11yRole.IMAGE,
  imagebutton: A11yRole.IMAGE_BUTTON,
  'image-button': A11yRole.IMAGE_BUTTON,
  search: A11yRole.SEARCH,
  summary: A11yRole.SUMMARY,
  statictext: A11yRole.STATIC_TEXT,
  'static-text': A11yRole.STATIC_TEXT,
  text: A11yRole.STATIC_TEXT,
  adjustable: A11yRole.ADJUSTABLE,
  slider: A11yRole.ADJUSTABLE,
  checkbox: A11yRole.CHECKBOX,
  switch: A11yRole.SWITCH,
  radiobutton: A11yRole.RADIO_BUTTON,
  'radio-button': A11yRole.RADIO_BUTTON,
  radio: A11yRole.RADIO_BUTTON,
  tab: A11yRole.TAB,
  progressbar: A11yRole.PROGRESS_BAR,
  'progress-bar': A11yRole.PROGRESS_BAR,
  spinbutton: A11yRole.SPIN_BUTTON,
  'spin-button': A11yRole.SPIN_BUTTON,
  playssound: A11yRole.PLAYS_SOUND,
  keyboardkey: A11yRole.KEYBOARD_KEY,
});

export const A11Y_STATE_MAP: Readonly<Record<string, A11yState>> = Object.freeze({
  normal: A11yState.NORMAL,
  selected: A11yState.SELECTED,
  checked: A11yState.CHECKED,
  unchecked: A11yState.UNCHECKED,
  disabled: A11yState.DISABLED,
});

export const A11Y_LIVE_MAP: Readonly<Record<string, A11yLiveRegion>> = Object.freeze({
  none: A11yLiveRegion.NONE,
  off: A11yLiveRegion.NONE,
  polite: A11yLiveRegion.POLITE,
  assertive: A11yLiveRegion.ASSERTIVE,
});

export const KEYBOARD_TYPE_MAP: Readonly<Record<string, number>> = Object.freeze({
  default: 0,
  text: 0,
  email: 1,
  number: 2,
  phone: 3,
  url: 4,
  decimal: 5,
});

export const CANVAS_CONTEXT_TYPE_MAP: Readonly<Record<string, number>> = Object.freeze({
  '2d': 0,
  webgl: 1,
  webgl2: 2,
});

export const GESTURE_EVENT_TO_TYPE: Readonly<Record<string, number>> = Object.freeze({
  gestureTap: GESTURE_TYPE_IDS.TAP,
  doubleTap: GESTURE_TYPE_IDS.DOUBLE_TAP,
  longPress: GESTURE_TYPE_IDS.LONG_PRESS,
  pan: GESTURE_TYPE_IDS.PAN,
  pinch: GESTURE_TYPE_IDS.PINCH,
  swipe: GESTURE_TYPE_IDS.SWIPE,
  rotation: GESTURE_TYPE_IDS.ROTATION,
});

export const GESTURE_TYPE_TO_EVENT: Readonly<Record<number, string>> = Object.freeze({
  [GESTURE_TYPE_IDS.TAP]: 'gestureTap',
  [GESTURE_TYPE_IDS.DOUBLE_TAP]: 'doubleTap',
  [GESTURE_TYPE_IDS.LONG_PRESS]: 'longPress',
  [GESTURE_TYPE_IDS.PAN]: 'pan',
  [GESTURE_TYPE_IDS.PINCH]: 'pinch',
  [GESTURE_TYPE_IDS.SWIPE]: 'swipe',
  [GESTURE_TYPE_IDS.ROTATION]: 'rotation',
});

export const DIM_STYLE_PROPS: Readonly<Record<string, StyleProp>> = Object.freeze({
  width: StyleProp.WIDTH,
  height: StyleProp.HEIGHT,
  minWidth: StyleProp.MIN_WIDTH,
  minHeight: StyleProp.MIN_HEIGHT,
  maxWidth: StyleProp.MAX_WIDTH,
  maxHeight: StyleProp.MAX_HEIGHT,
  flexBasis: StyleProp.FLEX_BASIS,
});

export const SCALAR_STYLE_PROPS: Readonly<Record<string, StyleProp>> = Object.freeze({
  flexGrow: StyleProp.FLEX_GROW,
  flexShrink: StyleProp.FLEX_SHRINK,
  gap: StyleProp.GAP,
  rowGap: StyleProp.ROW_GAP,
  columnGap: StyleProp.COLUMN_GAP,
  aspectRatio: StyleProp.ASPECT_RATIO,
});

export const PADDING_SIDE_EDGES: Readonly<Record<string, EdgeMask>> = Object.freeze({
  paddingTop: EdgeMask.TOP,
  paddingRight: EdgeMask.RIGHT,
  paddingBottom: EdgeMask.BOTTOM,
  paddingLeft: EdgeMask.LEFT,
  paddingHorizontal: EdgeMask.HORIZONTAL,
  paddingVertical: EdgeMask.VERTICAL,
});

export const MARGIN_SIDE_EDGES: Readonly<Record<string, EdgeMask>> = Object.freeze({
  marginTop: EdgeMask.TOP,
  marginRight: EdgeMask.RIGHT,
  marginBottom: EdgeMask.BOTTOM,
  marginLeft: EdgeMask.LEFT,
  marginHorizontal: EdgeMask.HORIZONTAL,
  marginVertical: EdgeMask.VERTICAL,
});

export const INSET_SIDE_EDGES: Readonly<Record<string, EdgeMask>> = Object.freeze({
  top: EdgeMask.TOP,
  right: EdgeMask.RIGHT,
  bottom: EdgeMask.BOTTOM,
  left: EdgeMask.LEFT,
});

export const MASON_VIEW_STRING_ATTRS: Readonly<Record<string, number>> = Object.freeze({
  gridTemplateColumns: MASON_VIEW_STYLE_PROPS.GRID_TEMPLATE_COLUMNS,
  gridTemplateRows: MASON_VIEW_STYLE_PROPS.GRID_TEMPLATE_ROWS,
  gridColumn: MASON_VIEW_STYLE_PROPS.GRID_COLUMN,
  gridRow: MASON_VIEW_STYLE_PROPS.GRID_ROW,
  gridAutoFlow: MASON_VIEW_STYLE_PROPS.GRID_AUTO_FLOW,
  gridAutoRows: MASON_VIEW_STYLE_PROPS.GRID_AUTO_ROWS,
  gridAutoColumns: MASON_VIEW_STYLE_PROPS.GRID_AUTO_COLUMNS,
  boxShadow: MASON_VIEW_STYLE_PROPS.BOX_SHADOW,
});

export const ENUM_LAYOUT_PROPS: Readonly<
  Record<string, { readonly prop: StyleProp; readonly table: Readonly<Record<string, number>> }>
> = Object.freeze({
  display: { prop: StyleProp.DISPLAY, table: DISPLAY_MAP },
  flexDirection: { prop: StyleProp.FLEX_DIRECTION, table: FLEX_DIRECTION_MAP },
  flexWrap: { prop: StyleProp.FLEX_WRAP, table: FLEX_WRAP_MAP },
  justifyContent: { prop: StyleProp.JUSTIFY_CONTENT, table: JUSTIFY_CONTENT_MAP },
  alignItems: { prop: StyleProp.ALIGN_ITEMS, table: ALIGN_ITEMS_MAP },
  alignSelf: { prop: StyleProp.ALIGN_SELF, table: ALIGN_SELF_MAP },
});

export const LAYOUT_AFFECTING_PROPS: ReadonlySet<string> = new Set([
  'width', 'height', 'minWidth', 'minHeight', 'maxWidth', 'maxHeight',
  'flex', 'flexGrow', 'flexShrink', 'flexBasis', 'flexDirection', 'flexWrap',
  'justifyContent', 'alignItems', 'alignSelf', 'display', 'position',
  'gap', 'rowGap', 'columnGap', 'aspectRatio',
  'padding', 'paddingTop', 'paddingRight', 'paddingBottom', 'paddingLeft', 'paddingHorizontal', 'paddingVertical',
  'margin', 'marginTop', 'marginRight', 'marginBottom', 'marginLeft', 'marginHorizontal', 'marginVertical',
  'left', 'top', 'right', 'bottom',
  'gridTemplateColumns', 'gridTemplateRows', 'gridColumn', 'gridRow',
  'gridAutoFlow', 'gridAutoRows', 'gridAutoColumns', 'orientation',
]);

/** Normalizes kebab-case CSS/attribute keys (e.g. `background-color`) to camelCase. */
export function normalizeStyleKey(key: string): string {
  return key.includes('-')
    ? key.replace(/-([a-z])/g, (_m, c: string) => c.toUpperCase())
    : key;
}

/** Parses HTML/XML/JS boolean attributes (`true`, `1`, `""`, `"true"`, `"1"`, `"yes"`). */
export function parseBool(value: unknown): boolean {
  if (typeof value === 'boolean') return value;
  if (typeof value === 'number') return value !== 0 && !Number.isNaN(value);
  const s = String(value ?? '').trim().toLowerCase();
  return s === '' || s === 'true' || s === '1' || s === 'yes';
}

/** Parses named colors, `#rgb`, `#rrggbb`, `#rrggbbaa`, `rgb()`, `rgba()`, or uint32 into `0xRRGGBBAA`. */
export function parseRgba(value: unknown): number | null {
  if (typeof value === 'number' && Number.isFinite(value)) return value >>> 0;
  if (typeof value !== 'string') return null;
  const s = value.trim();
  if (!s) return null;
  const named = NAMED_COLORS[s.toLowerCase()];
  if (named !== undefined) return named;

  if (s.startsWith('#')) {
    const hex = s.slice(1);
    if (hex.length === 3) {
      const r = Number.parseInt(hex[0]! + hex[0]!, 16);
      const g = Number.parseInt(hex[1]! + hex[1]!, 16);
      const b = Number.parseInt(hex[2]! + hex[2]!, 16);
      if (Number.isNaN(r) || Number.isNaN(g) || Number.isNaN(b)) return null;
      return ((r << 24) | (g << 16) | (b << 8) | 0xff) >>> 0;
    }
    if (hex.length === 6) {
      const n = Number.parseInt(hex, 16);
      return Number.isNaN(n) ? null : ((n << 8) | 0xff) >>> 0;
    }
    if (hex.length === 8) {
      const n = Number.parseInt(hex, 16);
      return Number.isNaN(n) ? null : n >>> 0;
    }
    return null;
  }

  const m = /^rgba?\(\s*(\d+)\s*,\s*(\d+)\s*,\s*(\d+)(?:\s*,\s*([0-9.]+))?\s*\)$/i.exec(s);
  if (m) {
    const r = Math.min(255, Math.max(0, Number.parseInt(m[1]!, 10)));
    const g = Math.min(255, Math.max(0, Number.parseInt(m[2]!, 10)));
    const b = Math.min(255, Math.max(0, Number.parseInt(m[3]!, 10)));
    const aRaw = m[4] !== undefined ? Number.parseFloat(m[4]) : 1;
    const a = Math.min(255, Math.max(0, Math.round((Number.isFinite(aRaw) ? aRaw : 1) * 255)));
    return ((r << 24) | (g << 16) | (b << 8) | a) >>> 0;
  }
  return null;
}

/** Parses CSS/NativeScript dimension values into `{ value, unit }`. */
export function parseDim(value: unknown): { value: number; unit: StyleUnit } | null {
  if (typeof value === 'number' && Number.isFinite(value)) {
    return { value, unit: StyleUnit.POINTS };
  }
  if (typeof value === 'string') {
    const s = value.trim();
    if (!s) return null;
    if (s === 'auto') return { value: 0, unit: StyleUnit.AUTO };
    if (s.endsWith('%')) {
      const n = Number.parseFloat(s.slice(0, -1));
      if (Number.isFinite(n)) return { value: n, unit: StyleUnit.PERCENT };
    }
    const n = Number.parseFloat(s);
    if (Number.isFinite(n)) return { value: n, unit: StyleUnit.POINTS };
  }
  return null;
}

/** Parses 1-, 2-, 3-, or 4-value CSS/NativeScript edge shorthands (`padding`, `margin`). */
export function parseEdgeShorthand(
  value: unknown,
): Array<{ edge: EdgeMask; amount: number }> | null {
  if (typeof value === 'number' && Number.isFinite(value)) {
    return [{ edge: EdgeMask.ALL, amount: value }];
  }
  if (typeof value !== 'string') return null;
  const parts = value
    .trim()
    .split(/[\s,]+/)
    .map((p) => Number.parseFloat(p))
    .filter((n) => Number.isFinite(n));
  if (parts.length === 1) return [{ edge: EdgeMask.ALL, amount: parts[0]! }];
  if (parts.length === 2) {
    return [
      { edge: EdgeMask.VERTICAL, amount: parts[0]! },
      { edge: EdgeMask.HORIZONTAL, amount: parts[1]! },
    ];
  }
  if (parts.length === 3) {
    return [
      { edge: EdgeMask.TOP, amount: parts[0]! },
      { edge: EdgeMask.HORIZONTAL, amount: parts[1]! },
      { edge: EdgeMask.BOTTOM, amount: parts[2]! },
    ];
  }
  if (parts.length >= 4) {
    return [
      { edge: EdgeMask.TOP, amount: parts[0]! },
      { edge: EdgeMask.RIGHT, amount: parts[1]! },
      { edge: EdgeMask.BOTTOM, amount: parts[2]! },
      { edge: EdgeMask.LEFT, amount: parts[3]! },
    ];
  }
  return null;
}

/** Collects normalized style entries from a CSS string, object, or nested array of style values. */
export function collectStyleEntries(
  value: unknown,
  out: Map<string, unknown> = new Map<string, unknown>(),
): Map<string, unknown> {
  if (!value) return out;
  if (typeof value === 'string') {
    for (const [prop, propVal] of splitDeclarations(value)) {
      if (!prop.startsWith('--')) out.set(normalizeStyleKey(prop), propVal);
    }
    return out;
  }
  if (Array.isArray(value)) {
    for (const item of value) collectStyleEntries(item, out);
    return out;
  }
  if (typeof value === 'object') {
    for (const [sk, sv] of Object.entries(value as Record<string, unknown>)) {
      if (sv !== undefined && sv !== null) out.set(normalizeStyleKey(sk), sv);
    }
  }
  return out;
}

export function splitWhitespaceRespectingParens(input: string): string[] {
  const tokens: string[] = [];
  let start = 0;
  let depth = 0;
  for (let i = 0; i < input.length; i++) {
    const ch = input.charCodeAt(i);
    if (ch === 40) depth++;
    else if (ch === 41 && depth > 0) depth--;
    else if (ch <= 32 && depth === 0) {
      if (i > start) tokens.push(input.slice(start, i));
      start = i + 1;
    }
  }
  if (start < input.length) tokens.push(input.slice(start));
  return tokens;
}

export function parseFiniteFloat(value: unknown): number | null {
  const n = typeof value === 'number' ? value : Number.parseFloat(String(value));
  return Number.isFinite(n) ? n : null;
}

export function parseFiniteInt(value: unknown): number | null {
  const n = typeof value === 'number' ? Math.trunc(value) : Number.parseInt(String(value), 10);
  return Number.isFinite(n) ? n : null;
}
