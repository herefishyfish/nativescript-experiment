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
  'flow-root': 8,
});

export const POSITION_MAP: Readonly<Record<string, number>> = Object.freeze({
  relative: 0,
  absolute: 1,
  static: 2,
  fixed: 3,
  sticky: 4,
});

export const ALIGN_CONTENT_MAP: Readonly<Record<string, number>> = Object.freeze({
  stretch: 0,
  'flex-start': 1,
  'flex-end': 2,
  center: 3,
  'space-between': 4,
  'space-around': 5,
  'space-evenly': 6,
  start: 7,
  end: 8,
});

export const JUSTIFY_ITEMS_MAP: Readonly<Record<string, number>> = Object.freeze({
  stretch: 0,
  'flex-start': 1,
  'flex-end': 2,
  center: 3,
  baseline: 4,
  start: 5,
  end: 6,
});

export const JUSTIFY_SELF_MAP: Readonly<Record<string, number>> = Object.freeze({
  auto: 0,
  stretch: 1,
  'flex-start': 2,
  'flex-end': 3,
  center: 4,
  baseline: 5,
  start: 6,
  end: 7,
});

export const OVERFLOW_MAP: Readonly<Record<string, number>> = Object.freeze({
  visible: 0,
  clip: 1,
  hidden: 2,
  scroll: 3,
});

export const BOX_SIZING_MAP: Readonly<Record<string, number>> = Object.freeze({
  'border-box': 0,
  'content-box': 1,
});

export const DIRECTION_MAP: Readonly<Record<string, number>> = Object.freeze({
  ltr: 0,
  rtl: 1,
});

export const WRITING_MODE_MAP: Readonly<Record<string, number>> = Object.freeze({
  'horizontal-tb': 0,
  'vertical-rl': 1,
  'vertical-lr': 2,
});

export const FLOAT_MAP: Readonly<Record<string, number>> = Object.freeze({
  none: 0,
  left: 1,
  right: 2,
  'inline-start': 3,
  'inline-end': 4,
});

export const CLEAR_MAP: Readonly<Record<string, number>> = Object.freeze({
  none: 0,
  left: 1,
  right: 2,
  both: 3,
  'inline-start': 4,
  'inline-end': 5,
});

export const GRID_AUTO_FLOW_MAP: Readonly<Record<string, number>> = Object.freeze({
  row: 0,
  column: 1,
  'row dense': 2,
  'row-dense': 2,
  dense: 2,
  'column dense': 3,
  'column-dense': 3,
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
  justify: 3,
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

/** Extended Mason v2.1.0 style property IDs aligned 1-to-1 with `ns_kernel.h` / `ns_mason_v2.h`. */
export const MASON_EXT_STYLE_PROPS = Object.freeze({
  FLEX_ORDER: StyleProp.FLEX_ORDER,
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
  BOX_SIZING: StyleProp.BOX_SIZING,
  SCROLLBAR_WIDTH: StyleProp.SCROLLBAR_WIDTH,
  GRID_TEMPLATE_AREAS: StyleProp.GRID_TEMPLATE_AREAS,
  GRID_AREA: StyleProp.GRID_AREA,
  DIRECTION: StyleProp.DIRECTION,
  WRITING_MODE: StyleProp.WRITING_MODE,
  Z_INDEX: StyleProp.Z_INDEX,
  FLOAT: StyleProp.FLOAT,
  CLEAR: StyleProp.CLEAR,
});

export const ENUM_LAYOUT_PROPS: Readonly<
  Record<string, { readonly prop: number; readonly table: Readonly<Record<string, number>> }>
> = Object.freeze({
  display: { prop: StyleProp.DISPLAY, table: DISPLAY_MAP },
  flexDirection: { prop: StyleProp.FLEX_DIRECTION, table: FLEX_DIRECTION_MAP },
  flexWrap: { prop: StyleProp.FLEX_WRAP, table: FLEX_WRAP_MAP },
  justifyContent: { prop: StyleProp.JUSTIFY_CONTENT, table: JUSTIFY_CONTENT_MAP },
  alignItems: { prop: StyleProp.ALIGN_ITEMS, table: ALIGN_ITEMS_MAP },
  alignSelf: { prop: StyleProp.ALIGN_SELF, table: ALIGN_SELF_MAP },
  alignContent: { prop: MASON_EXT_STYLE_PROPS.ALIGN_CONTENT, table: ALIGN_CONTENT_MAP },
  justifyItems: { prop: MASON_EXT_STYLE_PROPS.JUSTIFY_ITEMS, table: JUSTIFY_ITEMS_MAP },
  justifySelf: { prop: MASON_EXT_STYLE_PROPS.JUSTIFY_SELF, table: JUSTIFY_SELF_MAP },
  boxSizing: { prop: MASON_EXT_STYLE_PROPS.BOX_SIZING, table: BOX_SIZING_MAP },
  direction: { prop: MASON_EXT_STYLE_PROPS.DIRECTION, table: DIRECTION_MAP },
  writingMode: { prop: MASON_EXT_STYLE_PROPS.WRITING_MODE, table: WRITING_MODE_MAP },
  float: { prop: MASON_EXT_STYLE_PROPS.FLOAT, table: FLOAT_MAP },
  clear: { prop: MASON_EXT_STYLE_PROPS.CLEAR, table: CLEAR_MAP },
});

/**
 * Full set of camelCase CSS properties routed cleanly to Rust `ns_mason_apply_css_block`
 * (`NS_MASON_RING_OP_APPLY_CSS_BLOCK = 0x25`) for rich visual, typography, logical,
 * placement, and math-expression CSS parity.
 */
export const CSS_BLOCK_STYLE_PROPS: ReadonlySet<string> = new Set([
  // Placement & grid areas
  'placeItems', 'placeSelf', 'placeContent', 'gridTemplateAreas', 'gridArea',
  'gridColumnStart', 'gridColumnEnd', 'gridRowStart', 'gridRowEnd',
  // Logical properties (margins, paddings, insets, sizes, borders, radii)
  'inset', 'insetInline', 'insetInlineStart', 'insetInlineEnd',
  'insetBlock', 'insetBlockStart', 'insetBlockEnd',
  'marginInline', 'marginInlineStart', 'marginInlineEnd',
  'marginBlock', 'marginBlockStart', 'marginBlockEnd',
  'paddingInline', 'paddingInlineStart', 'paddingInlineEnd',
  'paddingBlock', 'paddingBlockStart', 'paddingBlockEnd',
  'inlineSize', 'blockSize', 'minInlineSize', 'minBlockSize', 'maxInlineSize', 'maxBlockSize',
  'borderInline', 'borderInlineStart', 'borderInlineEnd',
  'borderInlineWidth', 'borderInlineStartWidth', 'borderInlineEndWidth',
  'borderInlineColor', 'borderInlineStartColor', 'borderInlineEndColor',
  'borderInlineStyle', 'borderInlineStartStyle', 'borderInlineEndStyle',
  'borderBlock', 'borderBlockStart', 'borderBlockEnd',
  'borderBlockWidth', 'borderBlockStartWidth', 'borderBlockEndWidth',
  'borderBlockColor', 'borderBlockStartColor', 'borderBlockEndColor',
  'borderBlockStyle', 'borderBlockStartStyle', 'borderBlockEndStyle',
  'borderStartStartRadius', 'borderStartEndRadius', 'borderEndStartRadius', 'borderEndEndRadius',
  // Per-side borders & per-corner radii
  'borderTop', 'borderRight', 'borderBottom', 'borderLeft',
  'borderTopWidth', 'borderRightWidth', 'borderBottomWidth', 'borderLeftWidth',
  'borderTopColor', 'borderRightColor', 'borderBottomColor', 'borderLeftColor',
  'borderStyle', 'borderTopStyle', 'borderRightStyle', 'borderBottomStyle', 'borderLeftStyle',
  'borderTopLeftRadius', 'borderTopRightRadius', 'borderBottomRightRadius', 'borderBottomLeftRadius',
  // Backgrounds, gradients, shadows, filters, clip-path, transforms
  'backgroundImage', 'backgroundSize', 'backgroundPosition', 'backgroundRepeat', 'backgroundClip',
  'textShadow', 'filter', 'backdropFilter', 'clipPath', 'transform', 'transformOrigin',
  // Web typography
  'fontStyle', 'fontStretch', 'fontFamily', 'lineHeight', 'letterSpacing', 'wordSpacing',
  'textDecoration', 'textDecorationLine', 'textDecorationStyle', 'textDecorationColor', 'textDecorationThickness',
  'textTransform', 'textOverflow', 'textIndent', 'lineClamp', 'webkitLineClamp',
  'verticalAlign', 'caretColor', 'fontVariantNumeric',
  // Misc web visuals & interaction
  'objectPosition', 'pointerEvents', 'cursor', 'mixBlendMode',
  'listStyleType', 'listStylePosition', 'listStyle',
]);

export const LAYOUT_AFFECTING_PROPS: ReadonlySet<string> = new Set([
  'width', 'height', 'minWidth', 'minHeight', 'maxWidth', 'maxHeight',
  'inlineSize', 'blockSize', 'minInlineSize', 'minBlockSize', 'maxInlineSize', 'maxBlockSize',
  'flex', 'flexGrow', 'flexShrink', 'flexBasis', 'flexDirection', 'flexWrap', 'order', 'flexOrder',
  'justifyContent', 'alignItems', 'alignSelf', 'alignContent', 'justifyItems', 'justifySelf',
  'placeItems', 'placeSelf', 'placeContent',
  'display', 'position', 'boxSizing', 'direction', 'writingMode', 'zIndex', 'float', 'clear',
  'overflow', 'overflowX', 'overflowY', 'scrollbarWidth',
  'gap', 'rowGap', 'columnGap', 'aspectRatio',
  'padding', 'paddingTop', 'paddingRight', 'paddingBottom', 'paddingLeft', 'paddingHorizontal', 'paddingVertical',
  'paddingInline', 'paddingInlineStart', 'paddingInlineEnd', 'paddingBlock', 'paddingBlockStart', 'paddingBlockEnd',
  'margin', 'marginTop', 'marginRight', 'marginBottom', 'marginLeft', 'marginHorizontal', 'marginVertical',
  'marginInline', 'marginInlineStart', 'marginInlineEnd', 'marginBlock', 'marginBlockStart', 'marginBlockEnd',
  'inset', 'left', 'top', 'right', 'bottom',
  'insetInline', 'insetInlineStart', 'insetInlineEnd', 'insetBlock', 'insetBlockStart', 'insetBlockEnd',
  'border', 'borderWidth', 'borderTop', 'borderRight', 'borderBottom', 'borderLeft',
  'borderTopWidth', 'borderRightWidth', 'borderBottomWidth', 'borderLeftWidth',
  'borderInline', 'borderInlineStart', 'borderInlineEnd', 'borderInlineWidth', 'borderInlineStartWidth', 'borderInlineEndWidth',
  'borderBlock', 'borderBlockStart', 'borderBlockEnd', 'borderBlockWidth', 'borderBlockStartWidth', 'borderBlockEndWidth',
  'gridTemplateColumns', 'gridTemplateRows', 'gridTemplateAreas', 'gridArea',
  'gridColumn', 'gridRow', 'gridColumnStart', 'gridColumnEnd', 'gridRowStart', 'gridRowEnd',
  'gridAutoFlow', 'gridAutoRows', 'gridAutoColumns', 'orientation',
  'fontSize', 'fontWeight', 'fontStyle', 'fontFamily', 'lineHeight', 'letterSpacing', 'wordSpacing',
  'whiteSpace', 'textWrap', 'lineClamp', 'maxLines', 'textTransform',
]);

/** Converts camelCase style property name to kebab-case CSS property name. */
export function camelToKebab(key: string): string {
  if (key.startsWith('webkit') && key.length > 6 && key[6]! >= 'A' && key[6]! <= 'Z') {
    return '-' + key.replace(/[A-Z]/g, (m) => '-' + m.toLowerCase());
  }
  return key.replace(/[A-Z]/g, (m) => '-' + m.toLowerCase());
}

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

function clampByte(v: number): number {
  return Math.min(255, Math.max(0, Math.round(v)));
}

function packRgba(r: number, g: number, b: number, a: number): number {
  return (((clampByte(r) << 24) | (clampByte(g) << 16) | (clampByte(b) << 8) | clampByte(a)) >>> 0);
}

function parseCssAngleDeg(raw: string): number | null {
  const s = raw.trim().toLowerCase();
  if (s === 'none') return 0;
  const m = /^([+-]?(?:\d+\.?\d*|\.\d+)(?:e[+-]?\d+)?)(deg|rad|grad|turn)?$/i.exec(s);
  if (!m) return null;
  const n = Number.parseFloat(m[1]!);
  if (!Number.isFinite(n)) return null;
  switch (m[2]?.toLowerCase()) {
    case 'rad':
      return (n * 180) / Math.PI;
    case 'grad':
      return n * 0.9;
    case 'turn':
      return n * 360;
    case 'deg':
    default:
      return n;
  }
}

function parseAlphaToken(raw: string | undefined): number | null {
  if (raw === undefined) return 255;
  const s = raw.trim().toLowerCase();
  if (s === 'none') return 0;
  if (s.endsWith('%')) {
    const p = Number.parseFloat(s.slice(0, -1));
    return Number.isFinite(p) ? clampByte((p / 100) * 255) : null;
  }
  const n = Number.parseFloat(s);
  return Number.isFinite(n) ? clampByte(n * 255) : null;
}

function parseColorChannel(raw: string, percentScale: number): number | null {
  const s = raw.trim().toLowerCase();
  if (s === 'none') return 0;
  if (s.endsWith('%')) {
    const p = Number.parseFloat(s.slice(0, -1));
    return Number.isFinite(p) ? (p / 100) * percentScale : null;
  }
  const n = Number.parseFloat(s);
  return Number.isFinite(n) ? n : null;
}

function splitColorFuncArgs(inner: string): { readonly comps: string[]; readonly alpha: string | undefined } | null {
  const trimmed = inner.trim();
  if (!trimmed) return null;
  if (trimmed.includes(',')) {
    const parts = trimmed.split(',').map((p) => p.trim()).filter(Boolean);
    if (parts.length < 3 || parts.length > 4) return null;
    return { comps: parts.slice(0, 3), alpha: parts[3] };
  }
  const slashIdx = trimmed.indexOf('/');
  const mainPart = slashIdx === -1 ? trimmed : trimmed.slice(0, slashIdx).trim();
  const alphaPart = slashIdx === -1 ? undefined : trimmed.slice(slashIdx + 1).trim();
  if (slashIdx !== -1 && (!alphaPart || alphaPart.includes('/'))) return null;
  const comps = mainPart.split(/\s+/).filter(Boolean);
  if (comps.length !== 3) return null;
  return { comps, alpha: alphaPart };
}

function hslToRgb(hDeg: number, sPct: number, lPct: number): [number, number, number] {
  const h = (((hDeg % 360) + 360) % 360) / 60;
  const s = Math.min(1, Math.max(0, sPct / 100));
  const l = Math.min(1, Math.max(0, lPct / 100));
  const c = (1 - Math.abs(2 * l - 1)) * s;
  const x = c * (1 - Math.abs((h % 2) - 1));
  const m = l - c / 2;
  let r = 0, g = 0, b = 0;
  if (h < 1) { r = c; g = x; }
  else if (h < 2) { r = x; g = c; }
  else if (h < 3) { g = c; b = x; }
  else if (h < 4) { g = x; b = c; }
  else if (h < 5) { r = x; b = c; }
  else { r = c; b = x; }
  return [(r + m) * 255, (g + m) * 255, (b + m) * 255];
}

function linearToSrgbByte(c: number): number {
  const v = Math.min(1, Math.max(0, c));
  const s = v <= 0.0031308 ? 12.92 * v : 1.055 * Math.pow(v, 1 / 2.4) - 0.055;
  return clampByte(s * 255);
}

function oklabToRgba(L: number, a: number, b: number, alphaByte: number): number {
  const l_ = L + 0.3963377774 * a + 0.2158037573 * b;
  const m_ = L - 0.1055613458 * a - 0.0638541728 * b;
  const s_ = L - 0.0894841775 * a - 1.2914855480 * b;
  const l = l_ * l_ * l_;
  const m = m_ * m_ * m_;
  const s = s_ * s_ * s_;
  const lr = +4.0767416621 * l - 3.3077115913 * m + 0.2309699292 * s;
  const lg = -1.2684380046 * l + 2.6097574011 * m - 0.3413193965 * s;
  const lb = -0.0041960863 * l - 0.7034186147 * m + 1.7076147010 * s;
  return packRgba(linearToSrgbByte(lr), linearToSrgbByte(lg), linearToSrgbByte(lb), alphaByte);
}

/**
 * Parses CSS Color 4 strings into packed `0xRRGGBBAA` uint32:
 * - Compact named colors (`NAMED_COLORS`)
 * - Hex: `#rgb`, `#rgba`, `#rrggbb`, `#rrggbbaa`
 * - `rgb()` / `rgba()` (legacy comma and modern space + `/ alpha`, numbers & `%`)
 * - `hsl()` / `hsla()`, `hwb()`, `oklab()`, `oklch()`
 * (Full 148 CSS named colors are handled natively in Rust via `csscolorparser` over opcode `0x25`.)
 */
export function parseRgba(value: unknown): number | null {
  if (typeof value === 'number' && Number.isFinite(value)) return value >>> 0;
  if (typeof value !== 'string') return null;
  const s = value.trim();
  if (!s) return null;
  const named = NAMED_COLORS[s.toLowerCase()];
  if (named !== undefined) return named;

  if (s.startsWith('#')) {
    const hex = s.slice(1);
    if (!/^[0-9a-fA-F]+$/.test(hex)) return null;
    if (hex.length === 3) {
      const r = Number.parseInt(hex[0]! + hex[0]!, 16);
      const g = Number.parseInt(hex[1]! + hex[1]!, 16);
      const b = Number.parseInt(hex[2]! + hex[2]!, 16);
      return ((r << 24) | (g << 16) | (b << 8) | 0xff) >>> 0;
    }
    if (hex.length === 4) {
      const r = Number.parseInt(hex[0]! + hex[0]!, 16);
      const g = Number.parseInt(hex[1]! + hex[1]!, 16);
      const b = Number.parseInt(hex[2]! + hex[2]!, 16);
      const a = Number.parseInt(hex[3]! + hex[3]!, 16);
      return ((r << 24) | (g << 16) | (b << 8) | a) >>> 0;
    }
    if (hex.length === 6) {
      const n = Number.parseInt(hex, 16);
      return ((n << 8) | 0xff) >>> 0;
    }
    if (hex.length === 8) {
      return Number.parseInt(hex, 16) >>> 0;
    }
    return null;
  }

  const fnMatch = /^([a-z]+)\(([^)]+)\)$/i.exec(s);
  if (!fnMatch) return null;
  const fnName = fnMatch[1]!.toLowerCase();
  const parsedArgs = splitColorFuncArgs(fnMatch[2]!);
  if (!parsedArgs) return null;
  const { comps, alpha: alphaRaw } = parsedArgs;
  const alphaByte = parseAlphaToken(alphaRaw);
  if (alphaByte === null) return null;

  switch (fnName) {
    case 'rgb':
    case 'rgba': {
      const r = parseColorChannel(comps[0]!, 255);
      const g = parseColorChannel(comps[1]!, 255);
      const b = parseColorChannel(comps[2]!, 255);
      if (r === null || g === null || b === null) return null;
      return packRgba(r, g, b, alphaByte);
    }
    case 'hsl':
    case 'hsla': {
      const h = parseCssAngleDeg(comps[0]!);
      const sat = parseColorChannel(comps[1]!, 100);
      const lig = parseColorChannel(comps[2]!, 100);
      if (h === null || sat === null || lig === null) return null;
      const [r, g, b] = hslToRgb(h, sat, lig);
      return packRgba(r, g, b, alphaByte);
    }
    case 'hwb': {
      const h = parseCssAngleDeg(comps[0]!);
      const wRaw = parseColorChannel(comps[1]!, 100);
      const bRaw = parseColorChannel(comps[2]!, 100);
      if (h === null || wRaw === null || bRaw === null) return null;
      const w = Math.min(1, Math.max(0, wRaw / 100));
      const bl = Math.min(1, Math.max(0, bRaw / 100));
      if (w + bl >= 1) {
        const gray = (w / (w + bl)) * 255;
        return packRgba(gray, gray, gray, alphaByte);
      }
      const [r0, g0, b0] = hslToRgb(h, 100, 50);
      const factor = 1 - w - bl;
      return packRgba(
        (r0 / 255 * factor + w) * 255,
        (g0 / 255 * factor + w) * 255,
        (b0 / 255 * factor + w) * 255,
        alphaByte,
      );
    }
    case 'oklab': {
      const L = parseColorChannel(comps[0]!, 1);
      const a = parseColorChannel(comps[1]!, 0.4);
      const b = parseColorChannel(comps[2]!, 0.4);
      if (L === null || a === null || b === null) return null;
      return oklabToRgba(Math.min(1, Math.max(0, L)), a, b, alphaByte);
    }
    case 'oklch': {
      const L = parseColorChannel(comps[0]!, 1);
      const C = parseColorChannel(comps[1]!, 0.4);
      const H = parseCssAngleDeg(comps[2]!);
      if (L === null || C === null || H === null) return null;
      const rad = (H * Math.PI) / 180;
      const cClamped = Math.max(0, C);
      return oklabToRgba(Math.min(1, Math.max(0, L)), cClamped * Math.cos(rad), cClamped * Math.sin(rad), alphaByte);
    }
    default:
      return null;
  }
}

export interface CssUnitBasis {
  readonly viewportWidth?: number | undefined;
  readonly viewportHeight?: number | undefined;
  readonly rootFontSize?: number | undefined;
  readonly fontSize?: number | undefined;
  readonly containerSize?: number | undefined;
}

export interface ParsedDim {
  readonly value: number;
  readonly unit: StyleUnit;
  readonly keyword?: 'min-content' | 'max-content' | 'fit-content' | undefined;
  readonly cssExpr?: string | undefined;
}

interface CalcValue {
  readonly px: number;
  readonly pct: number;
  readonly kind: 'px' | 'pct' | 'num' | 'mixed';
}

const DEFAULT_VIEWPORT_WIDTH = 390;
const DEFAULT_VIEWPORT_HEIGHT = 844;
const DEFAULT_ROOT_FONT_PX = 16;

function resolveSingleLengthToken(token: string, basis: CssUnitBasis): CalcValue | null {
  const m = /^([+-]?(?:\d+\.?\d*|\.\d+)(?:e[+-]?\d+)?)(px|dp|dip|rem|em|vw|vh|vmin|vmax|pt|pc|in|cm|mm|%)?$/i.exec(
    token.trim(),
  );
  if (!m) return null;
  const n = Number.parseFloat(m[1]!);
  if (!Number.isFinite(n)) return null;
  const unit = (m[2] ?? '').toLowerCase();
  const vw = basis.viewportWidth ?? DEFAULT_VIEWPORT_WIDTH;
  const vh = basis.viewportHeight ?? DEFAULT_VIEWPORT_HEIGHT;
  const rootFs = basis.rootFontSize ?? DEFAULT_ROOT_FONT_PX;
  const fs = basis.fontSize ?? rootFs;

  switch (unit) {
    case '':
      return { px: n, pct: 0, kind: 'num' };
    case '%':
      return { px: 0, pct: n, kind: 'pct' };
    case 'px':
    case 'dp':
    case 'dip':
      return { px: n, pct: 0, kind: 'px' };
    case 'rem':
      return { px: n * rootFs, pct: 0, kind: 'px' };
    case 'em':
      return { px: n * fs, pct: 0, kind: 'px' };
    case 'vw':
      return { px: (n * vw) / 100, pct: 0, kind: 'px' };
    case 'vh':
      return { px: (n * vh) / 100, pct: 0, kind: 'px' };
    case 'vmin':
      return { px: (n * Math.min(vw, vh)) / 100, pct: 0, kind: 'px' };
    case 'vmax':
      return { px: (n * Math.max(vw, vh)) / 100, pct: 0, kind: 'px' };
    case 'pt':
      return { px: (n * 96) / 72, pct: 0, kind: 'px' };
    case 'pc':
      return { px: n * 16, pct: 0, kind: 'px' };
    case 'in':
      return { px: n * 96, pct: 0, kind: 'px' };
    case 'cm':
      return { px: (n * 96) / 2.54, pct: 0, kind: 'px' };
    case 'mm':
      return { px: (n * 96) / 25.4, pct: 0, kind: 'px' };
    default:
      return null;
  }
}

function combineCalcKind(a: CalcValue['kind'], b: CalcValue['kind']): CalcValue['kind'] {
  if (a === 'num') return b;
  if (b === 'num') return a;
  return a === b ? a : 'mixed';
}

function splitTopLevelCommasSimple(input: string): string[] {
  const out: string[] = [];
  let depth = 0;
  let start = 0;
  for (let i = 0; i < input.length; i++) {
    const c = input.charCodeAt(i);
    if (c === 40) depth++;
    else if (c === 41 && depth > 0) depth--;
    else if (c === 44 && depth === 0) {
      out.push(input.slice(start, i).trim());
      start = i + 1;
    }
  }
  out.push(input.slice(start).trim());
  return out;
}

function evalCssMathExpr(expr: string, basis: CssUnitBasis): CalcValue | null {
  let pos = 0;
  const len = expr.length;
  const skipWs = (): void => {
    while (pos < len && expr.charCodeAt(pos) <= 32) pos++;
  };

  const parseAddSub = (): CalcValue | null => {
    let left = parseMulDiv();
    if (!left) return null;
    while (true) {
      skipWs();
      if (pos >= len) break;
      const ch = expr[pos];
      if (ch !== '+' && ch !== '-') break;
      // CSS spec requires whitespace around + / - inside calc, or allow unambiguous operator
      pos++;
      const right = parseMulDiv();
      if (!right) return null;
      const sign = ch === '+' ? 1 : -1;
      left = {
        px: left.px + sign * right.px,
        pct: left.pct + sign * right.pct,
        kind: combineCalcKind(left.kind, right.kind),
      };
    }
    return left;
  };

  const parseMulDiv = (): CalcValue | null => {
    let left = parseUnary();
    if (!left) return null;
    while (true) {
      skipWs();
      if (pos >= len) break;
      const ch = expr[pos];
      if (ch !== '*' && ch !== '/') break;
      pos++;
      const right = parseUnary();
      if (!right) return null;
      if (ch === '*') {
        if (left.kind === 'num') {
          left = { px: left.px * right.px, pct: left.px * right.pct, kind: right.kind };
        } else if (right.kind === 'num') {
          left = { px: left.px * right.px, pct: left.pct * right.px, kind: left.kind };
        } else {
          return null;
        }
      } else {
        if (right.kind !== 'num' || right.px === 0) return null;
        left = { px: left.px / right.px, pct: left.pct / right.px, kind: left.kind };
      }
    }
    return left;
  };

  const parseUnary = (): CalcValue | null => {
    skipWs();
    if (pos < len && (expr[pos] === '+' || expr[pos] === '-')) {
      const neg = expr[pos] === '-';
      pos++;
      const inner = parseUnary();
      if (!inner) return null;
      return neg ? { px: -inner.px, pct: -inner.pct, kind: inner.kind } : inner;
    }
    return parsePrimary();
  };

  const parsePrimary = (): CalcValue | null => {
    skipWs();
    if (pos >= len) return null;
    if (expr[pos] === '(') {
      pos++;
      const inner = parseAddSub();
      skipWs();
      if (!inner || expr[pos] !== ')') return null;
      pos++;
      return inner;
    }
    // Check nested math functions: calc(), min(), max(), clamp()
    const fnMatch = /^(calc|min|max|clamp)\(/i.exec(expr.slice(pos));
    if (fnMatch) {
      const fnName = fnMatch[1]!.toLowerCase();
      pos += fnMatch[0].length;
      const startInner = pos;
      let depth = 1;
      while (pos < len && depth > 0) {
        const ch = expr.charCodeAt(pos);
        if (ch === 40) depth++;
        else if (ch === 41) depth--;
        pos++;
      }
      if (depth !== 0) return null;
      const innerText = expr.slice(startInner, pos - 1);
      if (fnName === 'calc') {
        return evalCssMathExpr(innerText, basis);
      }
      const argStrs = splitTopLevelCommasSimple(innerText);
      const args: CalcValue[] = [];
      for (const a of argStrs) {
        const ev = evalCssMathExpr(a, basis);
        if (!ev) return null;
        args.push(ev);
      }
      if (args.length === 0) return null;
      const allPx = args.every((a) => a.kind === 'px' || a.kind === 'num');
      const allPct = args.every((a) => a.kind === 'pct');
      const canResolveMixed = basis.containerSize !== undefined;
      if (!allPx && !allPct && !canResolveMixed) {
        return { px: 0, pct: 0, kind: 'mixed' };
      }
      const toScalar = (v: CalcValue): number => {
        if (allPct) return v.pct;
        if (allPx) return v.px;
        return v.px + (v.pct / 100) * (basis.containerSize ?? 0);
      };
      let chosen: number;
      if (fnName === 'min') {
        chosen = Math.min(...args.map(toScalar));
      } else if (fnName === 'max') {
        chosen = Math.max(...args.map(toScalar));
      } else {
        if (args.length !== 3) return null;
        const lo = toScalar(args[0]!);
        const mid = toScalar(args[1]!);
        const hi = toScalar(args[2]!);
        chosen = Math.max(lo, Math.min(mid, hi));
      }
      return allPct ? { px: 0, pct: chosen, kind: 'pct' } : { px: chosen, pct: 0, kind: 'px' };
    }

    // Numeric token with optional CSS unit
    const tokMatch = /^(?:\d+\.?\d*|\.\d+)(?:e[+-]?\d+)?(?:%|px|dp|dip|rem|em|vw|vh|vmin|vmax|pt|pc|in|cm|mm)?/i.exec(
      expr.slice(pos),
    );
    if (!tokMatch || tokMatch[0].length === 0) return null;
    pos += tokMatch[0].length;
    return resolveSingleLengthToken(tokMatch[0], basis);
  };

  const result = parseAddSub();
  skipWs();
  return result && pos === len ? result : null;
}

/** Returns `true` when a CSS dimension string relies on viewport/font basis, math functions, or intrinsic keywords. */
export function isNativeCssExpr(value: unknown): boolean {
  if (typeof value !== 'string') return false;
  const s = value.trim().toLowerCase();
  return (
    s.startsWith('calc(') ||
    s.startsWith('min(') ||
    s.startsWith('max(') ||
    s.startsWith('clamp(') ||
    s === 'min-content' ||
    s === 'max-content' ||
    s === 'fit-content' ||
    s.startsWith('fit-content(') ||
    /(rem|em|vw|vh|vmin|vmax|pt|pc|in|cm|mm)$/.test(s)
  );
}

/**
 * Parses CSS/NativeScript dimension values into `{ value, unit }` (with optional `keyword`/`cssExpr`
 * for intrinsic sizing and mixed `calc()` expressions).
 * Supports `px`, `dp`, `dip`, `%`, `auto`, `rem`, `em`, `vw`, `vh`, `vmin`, `vmax`,
 * `pt`, `pc`, `in`, `cm`, `mm`, `calc()`, `min()`, `max()`, `clamp()`, `min-content`,
 * `max-content`, and `fit-content`.
 */
export function parseDim(value: unknown, basis: CssUnitBasis = {}): ParsedDim | null {
  if (typeof value === 'number' && Number.isFinite(value)) {
    return { value, unit: StyleUnit.POINTS };
  }
  if (typeof value === 'string') {
    const s = value.trim();
    if (!s) return null;
    const lower = s.toLowerCase();
    if (lower === 'auto') return { value: 0, unit: StyleUnit.AUTO };
    if (lower === 'min-content' || lower === 'max-content' || lower === 'fit-content') {
      return { value: 0, unit: StyleUnit.AUTO, keyword: lower, cssExpr: s };
    }
    if (lower.startsWith('fit-content(') && lower.endsWith(')')) {
      return { value: 0, unit: StyleUnit.AUTO, keyword: 'fit-content', cssExpr: s };
    }
    if (/^(calc|min|max|clamp)\(/i.test(lower)) {
      const evaluated = evalCssMathExpr(s, basis);
      if (!evaluated) return { value: 0, unit: StyleUnit.AUTO, cssExpr: s };
      if (evaluated.kind === 'mixed') {
        if (basis.containerSize !== undefined) {
          return {
            value: evaluated.px + (evaluated.pct / 100) * basis.containerSize,
            unit: StyleUnit.POINTS,
          };
        }
        return { value: 0, unit: StyleUnit.AUTO, cssExpr: s };
      }
      if (evaluated.kind === 'pct') {
        return { value: evaluated.pct, unit: StyleUnit.PERCENT };
      }
      return { value: evaluated.px, unit: StyleUnit.POINTS };
    }
    const single = resolveSingleLengthToken(lower, basis);
    if (single) {
      if (single.kind === 'pct') return { value: single.pct, unit: StyleUnit.PERCENT };
      return { value: single.px, unit: StyleUnit.POINTS };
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
