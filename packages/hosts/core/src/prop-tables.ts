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
} from '@ns-experiment/kernel';
import { GESTURE_TYPE_IDS, MASON_VIEW_STYLE_PROPS } from './protocol.js';

export { NAMED_COLORS, parseRgba } from './prop-colors.js';
export {
  camelToKebab,
  collectStyleEntries,
  isNativeCssExpr,
  normalizeStyleKey,
  parseBool,
  parseDim,
  parseEdgeShorthand,
  parseFiniteFloat,
  parseFiniteInt,
  splitWhitespaceRespectingParens,
  type CssUnitBasis,
  type ParsedDim,
} from './prop-parsers.js';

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

/** Extended Mason.1.0 style property IDs aligned 1-to-1 with `ns_kernel.h` / `ns_mason.h`. */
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
