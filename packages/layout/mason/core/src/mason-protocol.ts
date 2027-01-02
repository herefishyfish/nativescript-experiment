import {
  RingOverflowError,
  StyleUnit,
  WidgetOpcode,
  type CommandRingBuffer,
  type CommandSink,
  type NodeId,
} from '@ns-experiment/kernel';

/* ============================================================================
 * NativeScript Mason Core v2 (ns-mason-core) — TypeScript Protocol & Constants
 *
 * 1-to-1 mirror of `packages/layout/mason/core/native/ns_mason.h`.
 * Zero drift is enforced by `tests/mason.spec.ts`.
 * ============================================================================ */

export const MASON_ABI_MAJOR = 2 as const;
export const MASON_ABI_MINOR = 1 as const;
export const MASON_ABI_PATCH = 0 as const;
export const MASON_VERSION =
  ((MASON_ABI_MAJOR << 16) | (MASON_ABI_MINOR << 8) | MASON_ABI_PATCH) >>> 0;

/** Sentinel values for measure callbacks & unconstrained dimensions. */
export const MASON_DIM_INDEFINITE = -1.0 as const;
export const MASON_AVAIL_MAX_CONTENT = -1.0 as const;
export const MASON_AVAIL_MIN_CONTENT = -2.0 as const;

/** Extended kernel ring opcode for UTF-8 layout string properties (grid templates, placements). */
export const MASON_RING_OP_LAYOUT_SET_STR = 0x24 as const;
/** Extended kernel ring opcode for single-pass UTF-8 CSS declaration blocks (`ns_mason_apply_css_block`). */
export const MASON_RING_OP_APPLY_CSS_BLOCK = 0x25 as const;

/** Visual / CSS fixed array capacities mirroring `NS_MASON_MAX_*` in `ns_mason.h` v2.1.0. */
export const MASON_MAX_GRADIENT_LAYERS = 2 as const;
export const MASON_MAX_GRADIENT_STOPS = 8 as const;
export const MASON_MAX_BOX_SHADOWS = 4 as const;
export const MASON_MAX_TEXT_SHADOWS = 2 as const;
export const MASON_MAX_FILTERS = 6 as const;
export const MASON_MAX_BACKDROP_FILTERS = 2 as const;
export const MASON_MAX_CLIP_POINTS = 16 as const;

/** Legacy desktop/view string prop IDs also accepted by `ns_mason_drain_ring`. */
export const MASON_VIEW_PROP_GRID_ROWS_SPEC = 9 as const;
export const MASON_VIEW_PROP_GRID_COLS_SPEC = 10 as const;

/** Result / error codes mirroring `ns_mason_status_t`. */
export enum MasonStatus {
  OK = 0,
  ERR_NULL_PTR = -1,
  ERR_INVALID_NODE = -2,
  ERR_DUPLICATE_NODE = -3,
  ERR_INVALID_ARG = -4,
  ERR_INVALID_RING = -5,
  ERR_INVALID_UTF8 = -6,
  ERR_CYCLE = -7,
}

/** Container layout mode mirroring `ns_mason_layout_mode_t` (Web CSS + NativeScript Mobile in one tree). */
export enum MasonLayoutMode {
  CSS_FLEX = 0,
  CSS_GRID = 1,
  CSS_BLOCK = 2,
  NONE = 3,
  MOBILE_STACK = 4,
  MOBILE_DOCK = 5,
  MOBILE_WRAP = 6,
  MOBILE_ABSOLUTE = 7,
  MOBILE_GRID = 8,
}

/** Per-node capability / view-flattening bitflags mirroring `ns_mason_node_flags_t`. */
export enum MasonNodeFlags {
  NONE = 0,
  LAYOUT_ONLY = 1 << 0,
  HAS_PAINT = 1 << 1,
  CLIPS = 1 << 2,
  INTERACTIVE = 1 << 3,
  HAS_TRANSFORM = 1 << 4,
  HAS_OPACITY = 1 << 5,
  COLLAPSED = 1 << 6,
  IS_ROOT = 1 << 7,
  CUSTOM_MEASURE = 1 << 8,
}

/** Bitmask of flags that prevent a node from being flattened away even when `LAYOUT_ONLY` is set. */
export const MASON_NON_FLATTENABLE_MASK =
  MasonNodeFlags.HAS_PAINT |
  MasonNodeFlags.CLIPS |
  MasonNodeFlags.INTERACTIVE |
  MasonNodeFlags.HAS_TRANSFORM |
  MasonNodeFlags.HAS_OPACITY |
  MasonNodeFlags.IS_ROOT;

/** Output flags packed in `ns_layout_rect_t.flags` mirroring `ns_mason_rect_flags_t`. */
export enum MasonRectFlags {
  NONE = 0,
  FLATTENED = 1 << 0,
  COLLAPSED = 1 << 1,
  DIRTY = 1 << 2,
}

/** Dimension units mirroring `ns_mason_unit_t` (aligned 1-to-1 with kernel `StyleUnit`). */
export enum MasonUnit {
  AUTO = 0,
  POINTS = 1,
  PERCENT = 2,
}

/** Edge bitmask mirroring `ns_mason_edge_mask_t` (aligned 1-to-1 with kernel `EdgeMask`). */
export enum MasonEdgeMask {
  TOP = 1 << 0,
  RIGHT = 1 << 1,
  BOTTOM = 1 << 2,
  LEFT = 1 << 3,
  VERTICAL = (1 << 0) | (1 << 2),
  HORIZONTAL = (1 << 1) | (1 << 3),
  ALL = (1 << 0) | (1 << 1) | (1 << 2) | (1 << 3),
}

/**
 * Canonical Mason style property IDs mirroring `ns_mason_prop_t`:
 * - `1..33`  : `@ns-experiment/kernel` canonical `StyleProp`
 * - `40..59` : Mobile / desktop compat layout props
 * - `60..81` : Extended CSS Grid & Web layout props
 */
export enum MasonStyleProp {
  // Canonical kernel i32 / enum props
  DISPLAY = 1,
  FLEX_DIRECTION = 2,
  FLEX_WRAP = 3,
  JUSTIFY_CONTENT = 4,
  ALIGN_ITEMS = 5,
  ALIGN_SELF = 6,
  POSITION_TYPE = 7,

  // Canonical kernel f32 / dimension props
  WIDTH = 10,
  HEIGHT = 11,
  MIN_WIDTH = 12,
  MIN_HEIGHT = 13,
  MAX_WIDTH = 14,
  MAX_HEIGHT = 15,
  FLEX_GROW = 16,
  FLEX_SHRINK = 17,
  FLEX_BASIS = 18,
  GAP = 19,
  ROW_GAP = 20,
  COLUMN_GAP = 21,
  ASPECT_RATIO = 22,

  // Canonical kernel edge f32 props
  MARGIN = 30,
  PADDING = 31,
  BORDER = 32,
  INSET = 33,

  // Mobile / desktop compat f32 props
  ABS_LEFT = 40,
  ABS_TOP = 41,
  WRAP_ITEM_WIDTH = 42,
  WRAP_ITEM_HEIGHT = 43,

  // Mobile / desktop compat i32 props
  HORIZONTAL_ALIGNMENT = 50,
  VERTICAL_ALIGNMENT = 51,
  ORIENTATION = 52,
  GRID_ROW = 53,
  GRID_COL = 54,
  GRID_ROW_SPAN = 55,
  GRID_COL_SPAN = 56,
  DOCK = 57,
  STRETCH_LAST_CHILD = 58,
  FLEX_ORDER = 59,

  // Extended CSS Grid / Web props (60..81)
  GRID_TEMPLATE_COLS = 60,
  GRID_TEMPLATE_ROWS = 61,
  GRID_AUTO_FLOW = 62,
  GRID_AUTO_COLS = 63,
  GRID_AUTO_ROWS = 64,
  GRID_COL_START = 65,
  GRID_COL_END = 66,
  GRID_ROW_START = 67,
  GRID_ROW_END = 68,
  GRID_COLUMN = 69,
  GRID_ROW_SHORTHAND = 70,
  ALIGN_CONTENT = 71,
  JUSTIFY_ITEMS = 72,
  JUSTIFY_SELF = 73,
  OVERFLOW_X = 74,
  OVERFLOW_Y = 75,
  LAYOUT_MODE = 76,
  IS_LAYOUT_ONLY = 77,
  BOX_SIZING = 78,
  SCROLLBAR_WIDTH = 79,
  GRID_COL_SPAN_EXACT = 80,
  GRID_ROW_SPAN_EXACT = 81,

  // Extended CSS v2.1.0 layout props (82..88)
  GRID_TEMPLATE_AREAS = 82,
  GRID_AREA = 83,
  DIRECTION = 84,
  WRITING_MODE = 85,
  Z_INDEX = 86,
  FLOAT = 87,
  CLEAR = 88,
}

/** Display enum mirroring `ns_mason_display_t`. */
export enum MasonWireDisplay {
  FLEX = 0,
  BLOCK = 1,
  NONE = 2,
  GRID = 3,
  INLINE = 4,
  INLINE_BLOCK = 5,
  INLINE_FLEX = 6,
  INLINE_GRID = 7,
  FLOW_ROOT = 8,
}

/** Flex direction enum mirroring `ns_mason_flex_direction_t`. */
export enum MasonWireFlexDirection {
  ROW = 0,
  COLUMN = 1,
  ROW_REVERSE = 2,
  COLUMN_REVERSE = 3,
}

/** Flex wrap enum mirroring `ns_mason_flex_wrap_t`. */
export enum MasonWireFlexWrap {
  NO_WRAP = 0,
  WRAP = 1,
  WRAP_REVERSE = 2,
}

/** Justify-content enum mirroring `ns_mason_justify_content_t`. */
export enum MasonWireJustifyContent {
  FLEX_START = 0,
  FLEX_END = 1,
  CENTER = 2,
  SPACE_BETWEEN = 3,
  SPACE_AROUND = 4,
  SPACE_EVENLY = 5,
  START = 6,
  END = 7,
  STRETCH = 8,
}

/** Align-items / justify-items enum mirroring `ns_mason_align_items_t`. */
export enum MasonWireAlignItems {
  STRETCH = 0,
  FLEX_START = 1,
  FLEX_END = 2,
  CENTER = 3,
  BASELINE = 4,
  START = 5,
  END = 6,
}

/** Align-self / justify-self enum mirroring `ns_mason_align_self_t`. */
export enum MasonAlignSelf {
  AUTO = 0,
  STRETCH = 1,
  FLEX_START = 2,
  FLEX_END = 3,
  CENTER = 4,
  BASELINE = 5,
  START = 6,
  END = 7,
}

/** Align-content enum mirroring `ns_mason_align_content_t`. */
export enum MasonAlignContent {
  STRETCH = 0,
  FLEX_START = 1,
  FLEX_END = 2,
  CENTER = 3,
  SPACE_BETWEEN = 4,
  SPACE_AROUND = 5,
  SPACE_EVENLY = 6,
  START = 7,
  END = 8,
}

/** Position type enum mirroring `ns_mason_position_type_t`. */
export enum MasonPositionType {
  RELATIVE = 0,
  ABSOLUTE = 1,
  STATIC = 2,
  FIXED = 3,
  STICKY = 4,
}

/** CSS Grid auto-flow enum mirroring `ns_mason_grid_auto_flow_t`. */
export enum MasonGridAutoFlow {
  ROW = 0,
  COLUMN = 1,
  ROW_DENSE = 2,
  COLUMN_DENSE = 3,
}

/** CSS Overflow enum mirroring `ns_mason_overflow_t`. */
export enum MasonOverflow {
  VISIBLE = 0,
  CLIP = 1,
  HIDDEN = 2,
  SCROLL = 3,
}

/** CSS Box-sizing enum mirroring `ns_mason_box_sizing_t`. */
export enum MasonBoxSizing {
  BORDER_BOX = 0,
  CONTENT_BOX = 1,
}

/** NativeScript DockLayout edge enum mirroring `ns_mason_dock_t`. */
export enum MasonDock {
  LEFT = 0,
  TOP = 1,
  RIGHT = 2,
  BOTTOM = 3,
}

/** NativeScript Stack/Wrap orientation enum mirroring `ns_mason_orientation_t`. */
export enum MasonOrientation {
  VERTICAL = 0,
  HORIZONTAL = 1,
}

/** NativeScript mobile alignment enum mirroring `ns_mason_mobile_align_t`. */
export enum MasonMobileAlign {
  STRETCH = 0,
  START = 1,
  CENTER = 2,
  END = 3,
}

/* ============================================================================
 * CSS Visual, Layout & Typography Enums (v2.1.0)
 * ============================================================================ */

/** CSS text/layout direction enum mirroring `ns_mason_direction_t`. */
export enum MasonDirection {
  LTR = 0,
  RTL = 1,
}

/** CSS writing-mode enum mirroring `ns_mason_writing_mode_t`. */
export enum MasonWritingMode {
  HORIZONTAL_TB = 0,
  VERTICAL_RL = 1,
  VERTICAL_LR = 2,
}

/** CSS float enum mirroring `ns_mason_float_t`. */
export enum MasonFloat {
  NONE = 0,
  LEFT = 1,
  RIGHT = 2,
  INLINE_START = 3,
  INLINE_END = 4,
}

/** CSS clear enum mirroring `ns_mason_clear_t`. */
export enum MasonClear {
  NONE = 0,
  LEFT = 1,
  RIGHT = 2,
  BOTH = 3,
  INLINE_START = 4,
  INLINE_END = 5,
}

/** CSS border-style enum mirroring `ns_mason_border_style_t`. */
export enum MasonBorderStyle {
  NONE = 0,
  SOLID = 1,
  DASHED = 2,
  DOTTED = 3,
  DOUBLE = 4,
  GROOVE = 5,
  RIDGE = 6,
  INSET = 7,
  OUTSET = 8,
}

/** CSS gradient kind enum mirroring `ns_mason_gradient_kind_t`. */
export enum MasonGradientKind {
  NONE = 0,
  LINEAR = 1,
  RADIAL = 2,
  CONIC = 3,
}

/** CSS background-clip enum mirroring `ns_mason_bg_clip_t`. */
export enum MasonBgClip {
  BORDER_BOX = 0,
  PADDING_BOX = 1,
  CONTENT_BOX = 2,
  TEXT = 3,
}

/** CSS background-size enum mirroring `ns_mason_bg_size_t`. */
export enum MasonBgSize {
  AUTO = 0,
  COVER = 1,
  CONTAIN = 2,
}

/** CSS filter op kind enum mirroring `ns_mason_filter_kind_t`. */
export enum MasonFilterKind {
  NONE = 0,
  BLUR = 1,
  BRIGHTNESS = 2,
  CONTRAST = 3,
  GRAYSCALE = 4,
  HUE_ROTATE = 5,
  INVERT = 6,
  OPACITY = 7,
  SATURATE = 8,
  SEPIA = 9,
  DROP_SHADOW = 10,
}

/** CSS clip-path shape enum mirroring `ns_mason_clip_path_kind_t`. */
export enum MasonClipPathKind {
  NONE = 0,
  INSET = 1,
  CIRCLE = 2,
  ELLIPSE = 3,
  POLYGON = 4,
}

/** CSS font-style enum mirroring `ns_mason_font_style_t`. */
export enum MasonFontStyle {
  NORMAL = 0,
  ITALIC = 1,
  OBLIQUE = 2,
}

/** CSS text-align enum mirroring `ns_mason_text_align_t`. */
export enum MasonTextAlign {
  START = 0,
  LEFT = 1,
  CENTER = 2,
  RIGHT = 3,
  END = 4,
  JUSTIFY = 5,
}

/** CSS text-decoration-line bitmask enum mirroring `ns_mason_text_deco_line_t`. */
export enum MasonTextDecoLine {
  NONE = 0,
  UNDERLINE = 1 << 0,
  LINE_THROUGH = 1 << 1,
  OVERLINE = 1 << 2,
}

/** CSS text-decoration-style enum mirroring `ns_mason_text_deco_style_t`. */
export enum MasonTextDecoStyle {
  SOLID = 0,
  DOUBLE = 1,
  DOTTED = 2,
  DASHED = 3,
  WAVY = 4,
}

/** CSS text-transform enum mirroring `ns_mason_text_transform_t`. */
export enum MasonTextTransform {
  NONE = 0,
  CAPITALIZE = 1,
  UPPERCASE = 2,
  LOWERCASE = 3,
}

/** CSS text-overflow enum mirroring `ns_mason_text_overflow_t`. */
export enum MasonTextOverflow {
  CLIP = 0,
  ELLIPSIS = 1,
}

/** CSS white-space enum mirroring `ns_mason_white_space_t`. */
export enum MasonWhiteSpace {
  NORMAL = 0,
  NOWRAP = 1,
  PRE = 2,
  PRE_WRAP = 3,
  PRE_LINE = 4,
  BREAK_SPACES = 5,
}

/** CSS text-wrap enum mirroring `ns_mason_text_wrap_t`. */
export enum MasonTextWrap {
  WRAP = 0,
  NOWRAP = 1,
  BALANCE = 2,
  PRETTY = 3,
}

/** CSS vertical-align enum mirroring `ns_mason_vertical_align_t`. */
export enum MasonVerticalAlign {
  BASELINE = 0,
  TOP = 1,
  MIDDLE = 2,
  BOTTOM = 3,
  SUB = 4,
  SUPER = 5,
  TEXT_TOP = 6,
  TEXT_BOTTOM = 7,
}

/** CSS font-variant-numeric bitmask enum mirroring `ns_mason_font_variant_numeric_t`. */
export enum MasonFontVariantNumeric {
  NORMAL = 0,
  TABULAR_NUMS = 1 << 0,
  LINING_NUMS = 1 << 1,
  OLDSTYLE_NUMS = 1 << 2,
  SLASHED_ZERO = 1 << 3,
  ORDINAL = 1 << 4,
}

/** CSS visibility enum mirroring `ns_mason_visibility_t`. */
export enum MasonVisibility {
  VISIBLE = 0,
  HIDDEN = 1,
  COLLAPSE = 2,
}

/** CSS object-fit enum mirroring `ns_mason_object_fit_t`. */
export enum MasonObjectFit {
  FILL = 0,
  CONTAIN = 1,
  COVER = 2,
  NONE = 3,
  SCALE_DOWN = 4,
}

/** CSS pointer-events enum mirroring `ns_mason_pointer_events_t`. */
export enum MasonPointerEvents {
  AUTO = 0,
  NONE = 1,
}

/** CSS cursor enum mirroring `ns_mason_cursor_t`. */
export enum MasonCursor {
  AUTO = 0,
  DEFAULT = 1,
  POINTER = 2,
  TEXT = 3,
  MOVE = 4,
  NOT_ALLOWED = 5,
  GRAB = 6,
  GRABBING = 7,
  CROSSHAIR = 8,
  WAIT = 9,
  HELP = 10,
  EW_RESIZE = 11,
  NS_RESIZE = 12,
  NESW_RESIZE = 13,
  NWSE_RESIZE = 14,
  ZOOM_IN = 15,
  ZOOM_OUT = 16,
  NONE = 17,
}

/** CSS mix-blend-mode enum mirroring `ns_mason_blend_mode_t`. */
export enum MasonBlendMode {
  NORMAL = 0,
  MULTIPLY = 1,
  SCREEN = 2,
  OVERLAY = 3,
  DARKEN = 4,
  LIGHTEN = 5,
  COLOR_DODGE = 6,
  COLOR_BURN = 7,
  HARD_LIGHT = 8,
  SOFT_LIGHT = 9,
  DIFFERENCE = 10,
  EXCLUSION = 11,
  HUE = 12,
  SATURATION = 13,
  COLOR = 14,
  LUMINOSITY = 15,
}

/** CSS list-style-type enum mirroring `ns_mason_list_style_type_t`. */
export enum MasonListStyleType {
  DISC = 0,
  CIRCLE = 1,
  SQUARE = 2,
  DECIMAL = 3,
  LOWER_ALPHA = 4,
  UPPER_ALPHA = 5,
  LOWER_ROMAN = 6,
  UPPER_ROMAN = 7,
  NONE = 8,
}

/** CSS list-style-position enum mirroring `ns_mason_list_style_pos_t`. */
export enum MasonListStylePos {
  OUTSIDE = 0,
  INSIDE = 1,
}

/** Visual style presence bitmask mirroring `ns_mason_visual_flags_t`. */
export enum MasonVisualFlags {
  NONE = 0,
  HAS_BG_COLOR = 1 << 0,
  HAS_GRADIENT = 1 << 1,
  HAS_BORDER = 1 << 2,
  HAS_RADIUS = 1 << 3,
  HAS_BOX_SHADOW = 1 << 4,
  HAS_FILTER = 1 << 5,
  HAS_BACKDROP = 1 << 6,
  HAS_CLIP_PATH = 1 << 7,
  HAS_TRANSFORM = 1 << 8,
  HAS_TEXT_STYLE = 1 << 9,
  HAS_OPACITY = 1 << 10,
  HAS_Z_INDEX = 1 << 11,
  IS_FIXED = 1 << 12,
  IS_STICKY = 1 << 13,
  HAS_BLEND_MODE = 1 << 14,
}

/* ============================================================================
 * Flat C Data Structs & Binary Layout Constants
 * ============================================================================ */

/** Computed & flattened layout rectangle mirroring `ns_layout_rect_t` (36 bytes). */
export interface MasonRect {
  readonly nodeId: number;
  readonly flatParentId: number;
  readonly x: number;
  readonly y: number;
  readonly width: number;
  readonly height: number;
  readonly flatX: number;
  readonly flatY: number;
  readonly flags: number;
}

/** Binary layout constants for `ns_layout_rect_t` (36 bytes = 9 x 32-bit words). */
export const MASON_RECT_BYTES = 36 as const;
export const MASON_RECT_WORDS = 9 as const;
export const MASON_RECT_OFFSET = Object.freeze({
  NODE_ID: 0,
  FLAT_PARENT_ID: 4,
  X: 8,
  Y: 12,
  WIDTH: 16,
  HEIGHT: 20,
  FLAT_X: 24,
  FLAT_Y: 28,
  FLAGS: 32,
});

/** Engine telemetry & performance counters mirroring `ns_mason_stats_t` (32 bytes). */
export interface MasonStats {
  readonly nodeCount: number;
  readonly dirtyRectCount: number;
  readonly measureCalls: number;
  readonly measureCacheHits: number;
  readonly flattenedNodes: number;
  readonly layoutUs: number;
}

/** Binary layout constants for `ns_mason_stats_t` (32 bytes = 8 x 32-bit words, zero padding). */
export const MASON_STATS_BYTES = 32 as const;
export const MASON_STATS_WORDS = 8 as const;
export const MASON_STATS_OFFSET = Object.freeze({
  NODE_COUNT: 0,
  DIRTY_RECT_COUNT: 4,
  MEASURE_CALLS: 8,
  MEASURE_CACHE_HITS: 16,
  FLATTENED_NODES: 24,
  LAYOUT_US: 28,
});

/** Intrinsic size mirroring `ns_measure_size_t` (8 bytes). */
export interface MasonMeasureSize {
  readonly width: number;
  readonly height: number;
}

export const MASON_MEASURE_SIZE_BYTES = 8 as const;

/** Binary struct byte sizes for v2.1.0 `ns_visual_style_t` and nested structs. */
export const MASON_BORDER_SPEC_BYTES = 72 as const;
export const MASON_GRADIENT_STOP_BYTES = 12 as const;
export const MASON_GRADIENT_BYTES = 116 as const;
export const MASON_SHADOW_BYTES = 24 as const;
export const MASON_FILTER_OP_BYTES = 24 as const;
export const MASON_CLIP_PATH_BYTES = 168 as const;
export const MASON_TRANSFORM_VISUAL_BYTES = 44 as const;
export const MASON_TEXT_VISUAL_BYTES = 104 as const;
export const MASON_VISUAL_STYLE_BYTES = 952 as const;

export interface MasonBorderSpec {
  readonly width: readonly [number, number, number, number];
  readonly color: readonly [number, number, number, number];
  readonly radiusX: readonly [number, number, number, number];
  readonly radiusY: readonly [number, number, number, number];
  readonly style: readonly [MasonBorderStyle, MasonBorderStyle, MasonBorderStyle, MasonBorderStyle];
  readonly radiusIsPercent: readonly [boolean, boolean, boolean, boolean];
}

export interface MasonGradientStop {
  readonly colorRgba: number;
  readonly position: number;
  readonly hasPosition: boolean;
  readonly positionIsPx: boolean;
}

export interface MasonGradient {
  readonly kind: MasonGradientKind;
  readonly repeating: boolean;
  readonly shape: number;
  readonly angleDeg: number;
  readonly centerX: number;
  readonly centerY: number;
  readonly centerIsPct: readonly [boolean, boolean];
  readonly stops: readonly MasonGradientStop[];
}

export interface MasonShadow {
  readonly offsetX: number;
  readonly offsetY: number;
  readonly blur: number;
  readonly spread: number;
  readonly colorRgba: number;
  readonly inset: boolean;
}

export interface MasonFilterOp {
  readonly kind: MasonFilterKind;
  readonly value: number;
  readonly auxX: number;
  readonly auxY: number;
  readonly auxBlur: number;
  readonly colorRgba: number;
}

export interface MasonClipPath {
  readonly kind: MasonClipPathKind;
  readonly params: readonly number[];
  readonly paramsIsPct: number;
  readonly roundRadius: number;
  readonly pointsX: readonly number[];
  readonly pointsY: readonly number[];
  readonly pointsIsPct: boolean;
}

export interface MasonTransformVisual {
  readonly matrix: readonly [number, number, number, number, number, number];
  readonly originX: number;
  readonly originY: number;
  readonly translatePctX: number;
  readonly translatePctY: number;
  readonly hasTransform: boolean;
  readonly originIsPct: readonly [boolean, boolean];
}

export interface MasonTextVisual {
  readonly color: number;
  readonly fontSize: number;
  readonly fontWeight: number;
  readonly fontStyle: MasonFontStyle;
  readonly fontStretch: number;
  readonly lineHeight: number;
  readonly lineHeightIsPx: boolean;
  readonly letterSpacing: number;
  readonly wordSpacing: number;
  readonly decorationColor: number;
  readonly decorationThickness: number;
  readonly textIndent: number;
  readonly caretColor: number;
  readonly lineClamp: number;
  readonly textAlign: MasonTextAlign;
  readonly decorationLine: number;
  readonly decorationStyle: MasonTextDecoStyle;
  readonly textTransform: MasonTextTransform;
  readonly textOverflow: MasonTextOverflow;
  readonly whiteSpace: MasonWhiteSpace;
  readonly textWrap: MasonTextWrap;
  readonly verticalAlign: MasonVerticalAlign;
  readonly fontVariantNumeric: number;
  readonly textShadows: readonly MasonShadow[];
}

export interface MasonVisualStyle {
  readonly visualFlags: number;
  readonly backgroundColor: number;
  readonly opacity: number;
  readonly zIndex: number;
  readonly objectPosX: number;
  readonly objectPosY: number;
  readonly objectPosIsPct: readonly [boolean, boolean];
  readonly backgroundClip: MasonBgClip;
  readonly backgroundSizeMode: MasonBgSize;
  readonly visibility: MasonVisibility;
  readonly objectFit: MasonObjectFit;
  readonly pointerEvents: MasonPointerEvents;
  readonly cursor: MasonCursor;
  readonly mixBlendMode: MasonBlendMode;
  readonly listStyleType: MasonListStyleType;
  readonly listStylePosition: MasonListStylePos;
  readonly direction: MasonDirection;
  readonly writingMode: MasonWritingMode;
  readonly border: MasonBorderSpec;
  readonly gradients: readonly MasonGradient[];
  readonly boxShadows: readonly MasonShadow[];
  readonly filters: readonly MasonFilterOp[];
  readonly backdropFilters: readonly MasonFilterOp[];
  readonly clipPath: MasonClipPath;
  readonly transform: MasonTransformVisual;
  readonly text: MasonTextVisual;
}

/* ============================================================================
 * Command Sink Interface & SAB Encoding Helpers
 * ============================================================================ */

/**
 * Extended command sink accepted by Mason SAB command helpers.
 * Compatible with `@ns-experiment/kernel` `Kernel`, `CommandProducer`, and custom `CommandSink` mocks.
 */
export interface MasonCommandSink<TNode extends number = NodeId> extends CommandSink<TNode> {
  /** Optional direct UTF-8 layout string property setter (`NS_MASON_RING_OP_LAYOUT_SET_STR`). */
  setStyleStr?(nodeId: TNode, propId: number, value: string): void;
  /** Optional direct UTF-8 CSS declaration block applier (`NS_MASON_RING_OP_APPLY_CSS_BLOCK`). */
  applyCssBlock?(nodeId: TNode, css: string): void;
  /** Underlying SAB ring buffer when targeting `Kernel` or `CommandProducer` directly. */
  readonly ring?: CommandRingBuffer | undefined;
  /** Optional synchronous flush hook (present on `Kernel`) invoked if the SAB ring fills up. */
  flush?(): number;
}

/**
 * Encode a UTF-8 layout string style property into the SAB ring (`OP_LAYOUT_SET_STR = 0x24`).
 * Falls back to `setStyleStr` if provided on the sink, or `setWidgetStringProp(VIEW, ...)` on
 * minimal `CommandSink` implementations without direct ring access.
 */
export function setStyleStr<TNode extends number>(
  sink: MasonCommandSink<TNode>,
  nodeId: TNode,
  propId: number,
  value: string,
): void {
  if (typeof sink.setStyleStr === 'function') {
    sink.setStyleStr(nodeId, propId, value);
    return;
  }

  if (sink.ring) {
    if (sink.ring.pushString(MASON_RING_OP_LAYOUT_SET_STR, nodeId, propId, value)) {
      return;
    }
    if (typeof sink.flush === 'function') {
      sink.flush();
      if (sink.ring.pushString(MASON_RING_OP_LAYOUT_SET_STR, nodeId, propId, value)) {
        return;
      }
    }
    throw new RingOverflowError(
      `Command ring or slab full; LAYOUT_SET_STR (0x24) for node ${nodeId} (prop ${propId}) could not be enqueued`,
    );
  }

  // Fallback for plain CommandSink implementations: map grid template specs to View props recognized by ns_mason_drain_ring.
  const fallbackProp =
    propId === MasonStyleProp.GRID_TEMPLATE_COLS
      ? MASON_VIEW_PROP_GRID_COLS_SPEC
      : propId === MasonStyleProp.GRID_TEMPLATE_ROWS
        ? MASON_VIEW_PROP_GRID_ROWS_SPEC
        : propId;
  sink.setWidgetStringProp(nodeId, WidgetOpcode.VIEW, fallbackProp, value);
}

/**
 * Encode a UTF-8 CSS declaration block into the SAB ring (`NS_MASON_RING_OP_APPLY_CSS_BLOCK = 0x25`).
 * Parsed in a single zero-allocation pass by Rust `ns_mason_apply_css_block`.
 */
export function applyCssBlock<TNode extends number>(
  sink: MasonCommandSink<TNode>,
  nodeId: TNode,
  css: string,
): void {
  const trimmed = css.trim();
  if (!trimmed) return;

  if (typeof sink.applyCssBlock === 'function') {
    sink.applyCssBlock(nodeId, trimmed);
    return;
  }

  if (sink.ring) {
    if (sink.ring.pushString(MASON_RING_OP_APPLY_CSS_BLOCK, nodeId, 0, trimmed)) {
      return;
    }
    if (typeof sink.flush === 'function') {
      sink.flush();
      if (sink.ring.pushString(MASON_RING_OP_APPLY_CSS_BLOCK, nodeId, 0, trimmed)) {
        return;
      }
    }
    throw new RingOverflowError(
      `Command ring or slab full; APPLY_CSS_BLOCK (0x25) for node ${nodeId} could not be enqueued`,
    );
  }

  sink.setWidgetStringProp(nodeId, MASON_RING_OP_APPLY_CSS_BLOCK, 0, trimmed);
}

/* ============================================================================
 * Ergonomic Value Parsing & String-Union Types
 * ============================================================================ */

export type WebDisplayInput =
  | MasonWireDisplay
  | 'flex'
  | 'grid'
  | 'block'
  | 'none'
  | 'inline'
  | 'inline-block'
  | 'inline-flex'
  | 'inline-grid'
  | 'flow-root';
export type WebLayoutModeInput =
  | MasonLayoutMode
  | 'flex'
  | 'css-flex'
  | 'grid'
  | 'css-grid'
  | 'block'
  | 'css-block'
  | 'none'
  | 'stack'
  | 'mobile-stack'
  | 'dock'
  | 'mobile-dock'
  | 'wrap'
  | 'mobile-wrap'
  | 'absolute'
  | 'mobile-absolute'
  | 'mobile-grid'
  | 'ns-grid';
export type WebGridAutoFlowInput =
  | MasonGridAutoFlow
  | 'row'
  | 'column'
  | 'row dense'
  | 'column dense'
  | 'row-dense'
  | 'column-dense';
export type WebBoxSizingInput = MasonBoxSizing | 'border-box' | 'content-box';
export type WebOverflowInput = MasonOverflow | 'visible' | 'clip' | 'hidden' | 'scroll';
export type WebFlexDirectionInput =
  | MasonWireFlexDirection
  | 'row'
  | 'column'
  | 'row-reverse'
  | 'column-reverse';
export type WebFlexWrapInput = MasonWireFlexWrap | 'nowrap' | 'no-wrap' | 'wrap' | 'wrap-reverse';
export type WebJustifyContentInput =
  | MasonWireJustifyContent
  | 'flex-start'
  | 'flex-end'
  | 'center'
  | 'space-between'
  | 'space-around'
  | 'space-evenly'
  | 'start'
  | 'end'
  | 'stretch';
export type WebAlignItemsInput =
  | MasonWireAlignItems
  | 'stretch'
  | 'flex-start'
  | 'flex-end'
  | 'center'
  | 'baseline'
  | 'start'
  | 'end';
export type WebAlignSelfInput =
  | MasonAlignSelf
  | 'auto'
  | 'stretch'
  | 'flex-start'
  | 'flex-end'
  | 'center'
  | 'baseline'
  | 'start'
  | 'end';
export type WebAlignContentInput =
  | MasonAlignContent
  | 'stretch'
  | 'flex-start'
  | 'flex-end'
  | 'center'
  | 'space-between'
  | 'space-around'
  | 'space-evenly'
  | 'start'
  | 'end';
export type WebPositionInput =
  | MasonPositionType
  | 'relative'
  | 'absolute'
  | 'static'
  | 'fixed'
  | 'sticky';
export type WebDirectionInput = MasonDirection | 'ltr' | 'rtl';
export type WebWritingModeInput =
  | MasonWritingMode
  | 'horizontal-tb'
  | 'vertical-rl'
  | 'vertical-lr';
export type WebFloatInput =
  | MasonFloat
  | 'none'
  | 'left'
  | 'right'
  | 'inline-start'
  | 'inline-end';
export type WebClearInput =
  | MasonClear
  | 'none'
  | 'left'
  | 'right'
  | 'both'
  | 'inline-start'
  | 'inline-end';
export type MobileDockInput = MasonDock | 'left' | 'top' | 'right' | 'bottom';
export type MobileOrientationInput = MasonOrientation | 'vertical' | 'horizontal';
export type MobileAlignInput =
  | MasonMobileAlign
  | 'stretch'
  | 'start'
  | 'left'
  | 'top'
  | 'center'
  | 'end'
  | 'right'
  | 'bottom';

export type WebDimensionInput =
  | number
  | 'auto'
  | 'min-content'
  | 'max-content'
  | 'fit-content'
  | `${number}%`
  | `${number}px`
  | `${number}dp`
  | `${number}dip`
  | `${number}rem`
  | `${number}em`
  | `${number}vw`
  | `${number}vh`
  | `${number}vmin`
  | `${number}vmax`
  | (string & {})
  | { readonly value: number; readonly unit: StyleUnit | MasonUnit | 'px' | '%' | 'auto' };

export type WebLengthValue = number | string;

export interface WebEdgesInput {
  readonly all?: number | undefined;
  readonly horizontal?: number | undefined;
  readonly vertical?: number | undefined;
  readonly top?: number | undefined;
  readonly right?: number | undefined;
  readonly bottom?: number | undefined;
  readonly left?: number | undefined;
}

export interface WebLogicalEdgesInput {
  readonly inline?: WebLengthValue | undefined;
  readonly inlineStart?: WebLengthValue | undefined;
  readonly inlineEnd?: WebLengthValue | undefined;
  readonly block?: WebLengthValue | undefined;
  readonly blockStart?: WebLengthValue | undefined;
  readonly blockEnd?: WebLengthValue | undefined;
}

export interface MasonGridPlacement {
  /** CSS shorthand `grid-column`, e.g. `"1 / 3"`, `"span 2"`, `"2 / span 2"`. */
  readonly column?: string | undefined;
  /** CSS shorthand `grid-row`, e.g. `"1 / span 2"`, `"2 / 4"`. */
  readonly row?: string | undefined;
  /** 1-based CSS line index (`0` = auto, negative from end) or string (`"span 2"`). */
  readonly columnStart?: number | string | undefined;
  /** 1-based CSS line index (`0` = auto, negative from end) or string (`"span 2"`). */
  readonly columnEnd?: number | string | undefined;
  /** Positive integer column span (`PROP_GRID_COL_SPAN_EXACT`). */
  readonly columnSpan?: number | undefined;
  /** 1-based CSS line index (`0` = auto, negative from end) or string (`"span 2"`). */
  readonly rowStart?: number | string | undefined;
  /** 1-based CSS line index (`0` = auto, negative from end) or string (`"span 2"`). */
  readonly rowEnd?: number | string | undefined;
  /** Positive integer row span (`PROP_GRID_ROW_SPAN_EXACT`). */
  readonly rowSpan?: number | undefined;
}

/** Declarative Web Layout + Hybrid Mobile style payload for `applyWebStyleToKernel`. */
export interface MasonWebStyle {
  readonly display?: WebDisplayInput | undefined;
  readonly layoutMode?: WebLayoutModeInput | undefined;
  readonly isLayoutOnly?: boolean | undefined;

  // Box sizing & overflow
  readonly boxSizing?: WebBoxSizingInput | undefined;
  readonly overflow?: WebOverflowInput | undefined;
  readonly overflowX?: WebOverflowInput | undefined;
  readonly overflowY?: WebOverflowInput | undefined;
  readonly scrollbarWidth?: number | undefined;

  // Flexbox
  readonly flexDirection?: WebFlexDirectionInput | undefined;
  readonly flexWrap?: WebFlexWrapInput | undefined;
  readonly justifyContent?: WebJustifyContentInput | undefined;
  readonly alignItems?: WebAlignItemsInput | undefined;
  readonly alignSelf?: WebAlignSelfInput | undefined;
  readonly alignContent?: WebAlignContentInput | undefined;
  readonly justifyItems?: WebAlignItemsInput | undefined;
  readonly justifySelf?: WebAlignSelfInput | undefined;
  readonly flexGrow?: number | undefined;
  readonly flexShrink?: number | undefined;
  readonly flexBasis?: WebDimensionInput | undefined;
  readonly flexOrder?: number | undefined;

  // CSS Grid container & item props
  readonly gridTemplateColumns?: string | undefined;
  readonly gridTemplateRows?: string | undefined;
  readonly gridTemplateAreas?: string | readonly string[] | undefined;
  readonly gridAutoColumns?: string | undefined;
  readonly gridAutoRows?: string | undefined;
  readonly gridAutoFlow?: WebGridAutoFlowInput | undefined;
  readonly gridColumn?: string | undefined;
  readonly gridRow?: string | undefined;
  readonly gridArea?: string | undefined;
  readonly gridPlacement?: MasonGridPlacement | undefined;
  readonly placeItems?: string | undefined;
  readonly placeSelf?: string | undefined;
  readonly placeContent?: string | undefined;

  // CSS v2.1.0 direction, writing-mode, stacking & float/clear
  readonly direction?: WebDirectionInput | undefined;
  readonly writingMode?: WebWritingModeInput | undefined;
  readonly zIndex?: number | undefined;
  readonly float?: WebFloatInput | undefined;
  readonly clear?: WebClearInput | undefined;

  // Logical edges & sizes
  readonly logicalMargin?: WebLogicalEdgesInput | undefined;
  readonly logicalPadding?: WebLogicalEdgesInput | undefined;
  readonly logicalInset?: WebLogicalEdgesInput | undefined;
  readonly inlineSize?: WebDimensionInput | undefined;
  readonly blockSize?: WebDimensionInput | undefined;
  readonly minInlineSize?: WebDimensionInput | undefined;
  readonly minBlockSize?: WebDimensionInput | undefined;
  readonly maxInlineSize?: WebDimensionInput | undefined;
  readonly maxBlockSize?: WebDimensionInput | undefined;

  // Rich CSS visual / typography props (batched into one `OP_APPLY_CSS_BLOCK` 0x25 call)
  readonly cssBlock?: string | undefined;
  readonly background?: string | undefined;
  readonly backgroundColor?: string | undefined;
  readonly backgroundImage?: string | undefined;
  readonly borderRadius?: WebLengthValue | undefined;
  readonly borderStyle?: string | undefined;
  readonly borderColor?: string | undefined;
  readonly boxShadow?: string | undefined;
  readonly textShadow?: string | undefined;
  readonly filter?: string | undefined;
  readonly backdropFilter?: string | undefined;
  readonly clipPath?: string | undefined;
  readonly transform?: string | undefined;
  readonly transformOrigin?: string | undefined;
  readonly opacity?: number | undefined;
  readonly visibility?: string | undefined;
  readonly objectFit?: string | undefined;
  readonly objectPosition?: string | undefined;
  readonly pointerEvents?: string | undefined;
  readonly cursor?: string | undefined;
  readonly mixBlendMode?: string | undefined;
  readonly color?: string | undefined;
  readonly fontSize?: WebLengthValue | undefined;
  readonly fontWeight?: number | string | undefined;
  readonly fontStyle?: string | undefined;
  readonly lineHeight?: number | string | undefined;
  readonly letterSpacing?: WebLengthValue | undefined;
  readonly wordSpacing?: WebLengthValue | undefined;
  readonly textAlign?: string | undefined;
  readonly textDecoration?: string | undefined;
  readonly textTransform?: string | undefined;
  readonly textOverflow?: string | undefined;
  readonly whiteSpace?: string | undefined;
  readonly textIndent?: WebLengthValue | undefined;
  readonly lineClamp?: number | undefined;
  readonly fontVariantNumeric?: string | undefined;
  readonly caretColor?: string | undefined;

  // Sizing & aspect ratio
  readonly width?: WebDimensionInput | undefined;
  readonly height?: WebDimensionInput | undefined;
  readonly minWidth?: WebDimensionInput | undefined;
  readonly minHeight?: WebDimensionInput | undefined;
  readonly maxWidth?: WebDimensionInput | undefined;
  readonly maxHeight?: WebDimensionInput | undefined;
  readonly aspectRatio?: number | undefined;

  // Gaps
  readonly gap?: number | undefined;
  readonly rowGap?: number | undefined;
  readonly columnGap?: number | undefined;

  // Edges & positioning
  readonly position?: WebPositionInput | undefined;
  readonly margin?: number | WebEdgesInput | undefined;
  readonly padding?: number | WebEdgesInput | undefined;
  readonly border?: number | WebEdgesInput | undefined;
  readonly inset?: number | WebEdgesInput | undefined;
  readonly top?: number | undefined;
  readonly right?: number | undefined;
  readonly bottom?: number | undefined;
  readonly left?: number | undefined;

  // Hybrid NativeScript Mobile layout props
  readonly orientation?: MobileOrientationInput | undefined;
  readonly dock?: MobileDockInput | undefined;
  readonly stretchLastChild?: boolean | undefined;
  readonly horizontalAlignment?: MobileAlignInput | undefined;
  readonly verticalAlignment?: MobileAlignInput | undefined;
  readonly absLeft?: number | undefined;
  readonly absTop?: number | undefined;
  readonly wrapItemWidth?: number | undefined;
  readonly wrapItemHeight?: number | undefined;
  readonly mobileGridRow?: number | undefined;
  readonly mobileGridCol?: number | undefined;
  readonly mobileGridRowSpan?: number | undefined;
  readonly mobileGridColSpan?: number | undefined;
}

export function resolveWebDisplay(input: WebDisplayInput): MasonWireDisplay {
  if (typeof input === 'number') {
    return input;
  }
  switch (input.trim().toLowerCase()) {
    case 'grid':
      return MasonWireDisplay.GRID;
    case 'block':
      return MasonWireDisplay.BLOCK;
    case 'none':
      return MasonWireDisplay.NONE;
    case 'inline':
      return MasonWireDisplay.INLINE;
    case 'inline-block':
      return MasonWireDisplay.INLINE_BLOCK;
    case 'inline-flex':
      return MasonWireDisplay.INLINE_FLEX;
    case 'inline-grid':
      return MasonWireDisplay.INLINE_GRID;
    case 'flow-root':
      return MasonWireDisplay.FLOW_ROOT;
    case 'flex':
    default:
      return MasonWireDisplay.FLEX;
  }
}

export function resolveLayoutMode(input: WebLayoutModeInput): MasonLayoutMode {
  if (typeof input === 'number') {
    return input;
  }
  switch (input.trim().toLowerCase()) {
    case 'grid':
    case 'css-grid':
      return MasonLayoutMode.CSS_GRID;
    case 'block':
    case 'css-block':
      return MasonLayoutMode.CSS_BLOCK;
    case 'none':
      return MasonLayoutMode.NONE;
    case 'stack':
    case 'mobile-stack':
      return MasonLayoutMode.MOBILE_STACK;
    case 'dock':
    case 'mobile-dock':
      return MasonLayoutMode.MOBILE_DOCK;
    case 'wrap':
    case 'mobile-wrap':
      return MasonLayoutMode.MOBILE_WRAP;
    case 'absolute':
    case 'mobile-absolute':
      return MasonLayoutMode.MOBILE_ABSOLUTE;
    case 'mobile-grid':
    case 'ns-grid':
      return MasonLayoutMode.MOBILE_GRID;
    case 'flex':
    case 'css-flex':
    default:
      return MasonLayoutMode.CSS_FLEX;
  }
}

export function resolveGridAutoFlow(input: WebGridAutoFlowInput): MasonGridAutoFlow {
  if (typeof input === 'number') {
    return input;
  }
  const normalized = input.trim().toLowerCase().replace(/\s+/g, ' ');
  switch (normalized) {
    case 'column':
    case 'col':
      return MasonGridAutoFlow.COLUMN;
    case 'row dense':
    case 'row-dense':
    case 'dense':
      return MasonGridAutoFlow.ROW_DENSE;
    case 'column dense':
    case 'column-dense':
    case 'col dense':
    case 'col-dense':
      return MasonGridAutoFlow.COLUMN_DENSE;
    case 'row':
    default:
      return MasonGridAutoFlow.ROW;
  }
}

export function resolveBoxSizing(input: WebBoxSizingInput): MasonBoxSizing {
  if (typeof input === 'number') {
    return input;
  }
  return input.trim().toLowerCase() === 'content-box'
    ? MasonBoxSizing.CONTENT_BOX
    : MasonBoxSizing.BORDER_BOX;
}

export function resolveOverflow(input: WebOverflowInput): MasonOverflow {
  if (typeof input === 'number') {
    return input;
  }
  switch (input.trim().toLowerCase()) {
    case 'clip':
      return MasonOverflow.CLIP;
    case 'hidden':
      return MasonOverflow.HIDDEN;
    case 'scroll':
      return MasonOverflow.SCROLL;
    case 'visible':
    default:
      return MasonOverflow.VISIBLE;
  }
}

export function resolveWebDimension(
  input: WebDimensionInput,
): { readonly value: number; readonly unit: StyleUnit } {
  if (typeof input === 'number') {
    return Number.isFinite(input)
      ? { value: input, unit: StyleUnit.POINTS }
      : { value: 0, unit: StyleUnit.AUTO };
  }
  if (typeof input === 'object' && input !== null) {
    const u = input.unit;
    if (u === 'auto' || u === StyleUnit.AUTO) {
      return { value: 0, unit: StyleUnit.AUTO };
    }
    if (u === '%' || u === StyleUnit.PERCENT) {
      return { value: input.value, unit: StyleUnit.PERCENT };
    }
    return { value: input.value, unit: StyleUnit.POINTS };
  }
  const trimmed = input.trim().toLowerCase();
  if (trimmed === '' || trimmed === 'auto') {
    return { value: 0, unit: StyleUnit.AUTO };
  }
  if (trimmed.endsWith('%')) {
    const pct = Number.parseFloat(trimmed.slice(0, -1));
    return Number.isFinite(pct)
      ? { value: pct, unit: StyleUnit.PERCENT }
      : { value: 0, unit: StyleUnit.AUTO };
  }
  const px = Number.parseFloat(trimmed.replace(/(dip|dp|px)$/, ''));
  return Number.isFinite(px)
    ? { value: px, unit: StyleUnit.POINTS }
    : { value: 0, unit: StyleUnit.AUTO };
}

function resolveFlexDirection(input: WebFlexDirectionInput): MasonWireFlexDirection {
  if (typeof input === 'number') return input;
  switch (input.trim().toLowerCase()) {
    case 'column':
      return MasonWireFlexDirection.COLUMN;
    case 'row-reverse':
      return MasonWireFlexDirection.ROW_REVERSE;
    case 'column-reverse':
      return MasonWireFlexDirection.COLUMN_REVERSE;
    case 'row':
    default:
      return MasonWireFlexDirection.ROW;
  }
}

function resolveFlexWrap(input: WebFlexWrapInput): MasonWireFlexWrap {
  if (typeof input === 'number') return input;
  switch (input.trim().toLowerCase()) {
    case 'wrap':
      return MasonWireFlexWrap.WRAP;
    case 'wrap-reverse':
      return MasonWireFlexWrap.WRAP_REVERSE;
    case 'nowrap':
    case 'no-wrap':
    default:
      return MasonWireFlexWrap.NO_WRAP;
  }
}

function resolveJustifyContent(input: WebJustifyContentInput): MasonWireJustifyContent {
  if (typeof input === 'number') return input;
  switch (input.trim().toLowerCase()) {
    case 'flex-end':
      return MasonWireJustifyContent.FLEX_END;
    case 'center':
      return MasonWireJustifyContent.CENTER;
    case 'space-between':
      return MasonWireJustifyContent.SPACE_BETWEEN;
    case 'space-around':
      return MasonWireJustifyContent.SPACE_AROUND;
    case 'space-evenly':
      return MasonWireJustifyContent.SPACE_EVENLY;
    case 'start':
      return MasonWireJustifyContent.START;
    case 'end':
      return MasonWireJustifyContent.END;
    case 'stretch':
      return MasonWireJustifyContent.STRETCH;
    case 'flex-start':
    default:
      return MasonWireJustifyContent.FLEX_START;
  }
}

function resolveAlignItems(input: WebAlignItemsInput): MasonWireAlignItems {
  if (typeof input === 'number') return input;
  switch (input.trim().toLowerCase()) {
    case 'flex-start':
      return MasonWireAlignItems.FLEX_START;
    case 'flex-end':
      return MasonWireAlignItems.FLEX_END;
    case 'center':
      return MasonWireAlignItems.CENTER;
    case 'baseline':
      return MasonWireAlignItems.BASELINE;
    case 'start':
      return MasonWireAlignItems.START;
    case 'end':
      return MasonWireAlignItems.END;
    case 'stretch':
    default:
      return MasonWireAlignItems.STRETCH;
  }
}

function resolveAlignSelf(input: WebAlignSelfInput): MasonAlignSelf {
  if (typeof input === 'number') return input;
  switch (input.trim().toLowerCase()) {
    case 'stretch':
      return MasonAlignSelf.STRETCH;
    case 'flex-start':
      return MasonAlignSelf.FLEX_START;
    case 'flex-end':
      return MasonAlignSelf.FLEX_END;
    case 'center':
      return MasonAlignSelf.CENTER;
    case 'baseline':
      return MasonAlignSelf.BASELINE;
    case 'start':
      return MasonAlignSelf.START;
    case 'end':
      return MasonAlignSelf.END;
    case 'auto':
    default:
      return MasonAlignSelf.AUTO;
  }
}

function resolveAlignContent(input: WebAlignContentInput): MasonAlignContent {
  if (typeof input === 'number') return input;
  switch (input.trim().toLowerCase()) {
    case 'flex-start':
      return MasonAlignContent.FLEX_START;
    case 'flex-end':
      return MasonAlignContent.FLEX_END;
    case 'center':
      return MasonAlignContent.CENTER;
    case 'space-between':
      return MasonAlignContent.SPACE_BETWEEN;
    case 'space-around':
      return MasonAlignContent.SPACE_AROUND;
    case 'space-evenly':
      return MasonAlignContent.SPACE_EVENLY;
    case 'start':
      return MasonAlignContent.START;
    case 'end':
      return MasonAlignContent.END;
    case 'stretch':
    default:
      return MasonAlignContent.STRETCH;
  }
}

export function resolvePosition(input: WebPositionInput): MasonPositionType {
  if (typeof input === 'number') return input;
  switch (input.trim().toLowerCase()) {
    case 'absolute':
      return MasonPositionType.ABSOLUTE;
    case 'static':
      return MasonPositionType.STATIC;
    case 'fixed':
      return MasonPositionType.FIXED;
    case 'sticky':
      return MasonPositionType.STICKY;
    case 'relative':
    default:
      return MasonPositionType.RELATIVE;
  }
}

export function resolveDirection(input: WebDirectionInput): MasonDirection {
  if (typeof input === 'number') return input;
  return input.trim().toLowerCase() === 'rtl' ? MasonDirection.RTL : MasonDirection.LTR;
}

export function resolveWritingMode(input: WebWritingModeInput): MasonWritingMode {
  if (typeof input === 'number') return input;
  switch (input.trim().toLowerCase()) {
    case 'vertical-rl':
      return MasonWritingMode.VERTICAL_RL;
    case 'vertical-lr':
      return MasonWritingMode.VERTICAL_LR;
    case 'horizontal-tb':
    default:
      return MasonWritingMode.HORIZONTAL_TB;
  }
}

export function resolveFloat(input: WebFloatInput): MasonFloat {
  if (typeof input === 'number') return input;
  switch (input.trim().toLowerCase()) {
    case 'left':
      return MasonFloat.LEFT;
    case 'right':
      return MasonFloat.RIGHT;
    case 'inline-start':
      return MasonFloat.INLINE_START;
    case 'inline-end':
      return MasonFloat.INLINE_END;
    case 'none':
    default:
      return MasonFloat.NONE;
  }
}

export function resolveClear(input: WebClearInput): MasonClear {
  if (typeof input === 'number') return input;
  switch (input.trim().toLowerCase()) {
    case 'left':
      return MasonClear.LEFT;
    case 'right':
      return MasonClear.RIGHT;
    case 'both':
      return MasonClear.BOTH;
    case 'inline-start':
      return MasonClear.INLINE_START;
    case 'inline-end':
      return MasonClear.INLINE_END;
    case 'none':
    default:
      return MasonClear.NONE;
  }
}

function resolveDock(input: MobileDockInput): MasonDock {
  if (typeof input === 'number') return input;
  switch (input.trim().toLowerCase()) {
    case 'top':
      return MasonDock.TOP;
    case 'right':
      return MasonDock.RIGHT;
    case 'bottom':
      return MasonDock.BOTTOM;
    case 'left':
    default:
      return MasonDock.LEFT;
  }
}

function resolveOrientation(input: MobileOrientationInput): MasonOrientation {
  if (typeof input === 'number') return input;
  return input.trim().toLowerCase() === 'horizontal'
    ? MasonOrientation.HORIZONTAL
    : MasonOrientation.VERTICAL;
}

function resolveMobileAlign(input: MobileAlignInput): MasonMobileAlign {
  if (typeof input === 'number') return input;
  switch (input.trim().toLowerCase()) {
    case 'start':
    case 'left':
    case 'top':
      return MasonMobileAlign.START;
    case 'center':
      return MasonMobileAlign.CENTER;
    case 'end':
    case 'right':
    case 'bottom':
      return MasonMobileAlign.END;
    case 'stretch':
    default:
      return MasonMobileAlign.STRETCH;
  }
}

function emitEdges<TNode extends number>(
  sink: MasonCommandSink<TNode>,
  nodeId: TNode,
  propId: MasonStyleProp,
  edges: number | WebEdgesInput,
): void {
  if (typeof edges === 'number') {
    sink.setStyleEdgesF32(nodeId, propId, edges, MasonEdgeMask.ALL);
    return;
  }
  if (edges.all !== undefined) {
    sink.setStyleEdgesF32(nodeId, propId, edges.all, MasonEdgeMask.ALL);
  }
  if (edges.horizontal !== undefined) {
    sink.setStyleEdgesF32(nodeId, propId, edges.horizontal, MasonEdgeMask.HORIZONTAL);
  }
  if (edges.vertical !== undefined) {
    sink.setStyleEdgesF32(nodeId, propId, edges.vertical, MasonEdgeMask.VERTICAL);
  }
  if (edges.top !== undefined) {
    sink.setStyleEdgesF32(nodeId, propId, edges.top, MasonEdgeMask.TOP);
  }
  if (edges.right !== undefined) {
    sink.setStyleEdgesF32(nodeId, propId, edges.right, MasonEdgeMask.RIGHT);
  }
  if (edges.bottom !== undefined) {
    sink.setStyleEdgesF32(nodeId, propId, edges.bottom, MasonEdgeMask.BOTTOM);
  }
  if (edges.left !== undefined) {
    sink.setStyleEdgesF32(nodeId, propId, edges.left, MasonEdgeMask.LEFT);
  }
}

/* ============================================================================
 * Typed CSS Grid / Web Layout / Hybrid Mobile SAB Command Helpers
 * ============================================================================ */

/** Set CSS display mode (`flex`, `grid`, `block`, `none`). */
export function setWebDisplay<TNode extends number>(
  sink: MasonCommandSink<TNode>,
  nodeId: TNode,
  display: WebDisplayInput,
): void {
  sink.setStyleI32(nodeId, MasonStyleProp.DISPLAY, resolveWebDisplay(display));
}

/** Set CSS `grid-template-columns` (e.g. `"repeat(3, 1fr)"`, `"200px minmax(100px, 1fr)"`, `"auto, *, 2*"`). */
export function setGridTemplateColumns<TNode extends number>(
  sink: MasonCommandSink<TNode>,
  nodeId: TNode,
  template: string,
): void {
  setStyleStr(sink, nodeId, MasonStyleProp.GRID_TEMPLATE_COLS, template);
}

/** Set CSS `grid-template-rows` (e.g. `"auto 1fr auto"`, `"repeat(2, 80px)"`). */
export function setGridTemplateRows<TNode extends number>(
  sink: MasonCommandSink<TNode>,
  nodeId: TNode,
  template: string,
): void {
  setStyleStr(sink, nodeId, MasonStyleProp.GRID_TEMPLATE_ROWS, template);
}

/** Set CSS `grid-auto-columns` track sizing list. */
export function setGridAutoColumns<TNode extends number>(
  sink: MasonCommandSink<TNode>,
  nodeId: TNode,
  template: string,
): void {
  setStyleStr(sink, nodeId, MasonStyleProp.GRID_AUTO_COLS, template);
}

/** Set CSS `grid-auto-rows` track sizing list. */
export function setGridAutoRows<TNode extends number>(
  sink: MasonCommandSink<TNode>,
  nodeId: TNode,
  template: string,
): void {
  setStyleStr(sink, nodeId, MasonStyleProp.GRID_AUTO_ROWS, template);
}

/** Set CSS Grid item placement (`grid-column`, `grid-row`, line starts/ends, and exact spans). */
export function setGridPlacement<TNode extends number>(
  sink: MasonCommandSink<TNode>,
  nodeId: TNode,
  placement: MasonGridPlacement,
): void {
  if (placement.column !== undefined) {
    setStyleStr(sink, nodeId, MasonStyleProp.GRID_COLUMN, placement.column);
  }
  if (placement.row !== undefined) {
    setStyleStr(sink, nodeId, MasonStyleProp.GRID_ROW_SHORTHAND, placement.row);
  }
  if (placement.columnStart !== undefined) {
    if (typeof placement.columnStart === 'string') {
      setStyleStr(sink, nodeId, MasonStyleProp.GRID_COL_START, placement.columnStart);
    } else {
      sink.setStyleI32(nodeId, MasonStyleProp.GRID_COL_START, placement.columnStart | 0);
    }
  }
  if (placement.columnEnd !== undefined) {
    if (typeof placement.columnEnd === 'string') {
      setStyleStr(sink, nodeId, MasonStyleProp.GRID_COL_END, placement.columnEnd);
    } else {
      sink.setStyleI32(nodeId, MasonStyleProp.GRID_COL_END, placement.columnEnd | 0);
    }
  }
  if (placement.columnSpan !== undefined) {
    sink.setStyleI32(
      nodeId,
      MasonStyleProp.GRID_COL_SPAN_EXACT,
      Math.max(1, placement.columnSpan | 0),
    );
  }
  if (placement.rowStart !== undefined) {
    if (typeof placement.rowStart === 'string') {
      setStyleStr(sink, nodeId, MasonStyleProp.GRID_ROW_START, placement.rowStart);
    } else {
      sink.setStyleI32(nodeId, MasonStyleProp.GRID_ROW_START, placement.rowStart | 0);
    }
  }
  if (placement.rowEnd !== undefined) {
    if (typeof placement.rowEnd === 'string') {
      setStyleStr(sink, nodeId, MasonStyleProp.GRID_ROW_END, placement.rowEnd);
    } else {
      sink.setStyleI32(nodeId, MasonStyleProp.GRID_ROW_END, placement.rowEnd | 0);
    }
  }
  if (placement.rowSpan !== undefined) {
    sink.setStyleI32(
      nodeId,
      MasonStyleProp.GRID_ROW_SPAN_EXACT,
      Math.max(1, placement.rowSpan | 0),
    );
  }
}

/** Set CSS `grid-auto-flow` (`row`, `column`, `row dense`, `column dense`). */
export function setGridAutoFlow<TNode extends number>(
  sink: MasonCommandSink<TNode>,
  nodeId: TNode,
  flow: WebGridAutoFlowInput,
): void {
  sink.setStyleI32(nodeId, MasonStyleProp.GRID_AUTO_FLOW, resolveGridAutoFlow(flow));
}

/** Set unified Web/Mobile container layout mode (`CSS_FLEX`, `CSS_GRID`, `MOBILE_STACK`, `MOBILE_DOCK`, etc.). */
export function setLayoutMode<TNode extends number>(
  sink: MasonCommandSink<TNode>,
  nodeId: TNode,
  mode: WebLayoutModeInput,
): void {
  sink.setStyleI32(nodeId, MasonStyleProp.LAYOUT_MODE, resolveLayoutMode(mode));
}

/** Hint to Mason's view-flattening pass whether a container is pure layout-only (`true`) or must remain materialized (`false`). */
export function setLayoutOnlyHint<TNode extends number>(
  sink: MasonCommandSink<TNode>,
  nodeId: TNode,
  isLayoutOnly: boolean,
): void {
  sink.setStyleI32(nodeId, MasonStyleProp.IS_LAYOUT_ONLY, isLayoutOnly ? 1 : 0);
}

/** Set CSS `box-sizing` (`border-box` or `content-box`). */
export function setBoxSizing<TNode extends number>(
  sink: MasonCommandSink<TNode>,
  nodeId: TNode,
  boxSizing: WebBoxSizingInput,
): void {
  sink.setStyleI32(nodeId, MasonStyleProp.BOX_SIZING, resolveBoxSizing(boxSizing));
}

/** Set CSS `overflow-x` and `overflow-y`. */
export function setOverflow<TNode extends number>(
  sink: MasonCommandSink<TNode>,
  nodeId: TNode,
  overflowX: WebOverflowInput,
  overflowY: WebOverflowInput = overflowX,
): void {
  sink.setStyleI32(nodeId, MasonStyleProp.OVERFLOW_X, resolveOverflow(overflowX));
  sink.setStyleI32(nodeId, MasonStyleProp.OVERFLOW_Y, resolveOverflow(overflowY));
}

/** Set CSS `aspect-ratio` (width / height). Pass `0` or non-positive to clear. */
export function setAspectRatio<TNode extends number>(
  sink: MasonCommandSink<TNode>,
  nodeId: TNode,
  ratio: number,
): void {
  sink.setStyleF32(nodeId, MasonStyleProp.ASPECT_RATIO, ratio, StyleUnit.POINTS);
}

function formatCssLength(v: WebLengthValue): string {
  return typeof v === 'number' ? `${v}px` : v.trim();
}

function buildLogicalEdgeDecls(prefix: string, edges: WebLogicalEdgesInput): string[] {
  const decls: string[] = [];
  if (edges.inline !== undefined) decls.push(`${prefix}-inline: ${formatCssLength(edges.inline)}`);
  if (edges.inlineStart !== undefined) decls.push(`${prefix}-inline-start: ${formatCssLength(edges.inlineStart)}`);
  if (edges.inlineEnd !== undefined) decls.push(`${prefix}-inline-end: ${formatCssLength(edges.inlineEnd)}`);
  if (edges.block !== undefined) decls.push(`${prefix}-block: ${formatCssLength(edges.block)}`);
  if (edges.blockStart !== undefined) decls.push(`${prefix}-block-start: ${formatCssLength(edges.blockStart)}`);
  if (edges.blockEnd !== undefined) decls.push(`${prefix}-block-end: ${formatCssLength(edges.blockEnd)}`);
  return decls;
}

function formatGridTemplateAreas(areas: string | readonly string[]): string {
  if (typeof areas === 'string') return areas.trim();
  return areas
    .map((row) => {
      const t = row.trim();
      return t.startsWith('"') || t.startsWith("'") ? t : `"${t}"`;
    })
    .join(' ');
}

function isDynamicCssDimension(input: WebDimensionInput): boolean {
  if (typeof input !== 'string') return false;
  const s = input.trim().toLowerCase();
  return (
    s.includes('(') ||
    s === 'min-content' ||
    s === 'max-content' ||
    s === 'fit-content' ||
    /(rem|em|vw|vh|vmin|vmax|pt|pc|in|cm|mm)$/.test(s)
  );
}

/** Set CSS `grid-template-areas` (accepts raw CSS string or array of row strings). */
export function setGridTemplateAreas<TNode extends number>(
  sink: MasonCommandSink<TNode>,
  nodeId: TNode,
  areas: string | readonly string[],
): void {
  setStyleStr(sink, nodeId, MasonStyleProp.GRID_TEMPLATE_AREAS, formatGridTemplateAreas(areas));
}

/** Set CSS `grid-area` (named area or `r1 / c1 / r2 / c2`). */
export function setGridArea<TNode extends number>(
  sink: MasonCommandSink<TNode>,
  nodeId: TNode,
  area: string,
): void {
  setStyleStr(sink, nodeId, MasonStyleProp.GRID_AREA, area.trim());
}

/** Set CSS logical margins (`margin-inline*` / `margin-block*`) via `NS_MASON_RING_OP_APPLY_CSS_BLOCK` (`0x25`). */
export function setLogicalMargins<TNode extends number>(
  sink: MasonCommandSink<TNode>,
  nodeId: TNode,
  margins: WebLogicalEdgesInput,
): void {
  const decls = buildLogicalEdgeDecls('margin', margins);
  if (decls.length > 0) applyCssBlock(sink, nodeId, decls.join('; '));
}

/** Set CSS logical paddings (`padding-inline*` / `padding-block*`) via `NS_MASON_RING_OP_APPLY_CSS_BLOCK` (`0x25`). */
export function setLogicalPaddings<TNode extends number>(
  sink: MasonCommandSink<TNode>,
  nodeId: TNode,
  paddings: WebLogicalEdgesInput,
): void {
  const decls = buildLogicalEdgeDecls('padding', paddings);
  if (decls.length > 0) applyCssBlock(sink, nodeId, decls.join('; '));
}

/** Set CSS logical insets (`inset-inline*` / `inset-block*`) via `NS_MASON_RING_OP_APPLY_CSS_BLOCK` (`0x25`). */
export function setLogicalInsets<TNode extends number>(
  sink: MasonCommandSink<TNode>,
  nodeId: TNode,
  insets: WebLogicalEdgesInput,
): void {
  const decls = buildLogicalEdgeDecls('inset', insets);
  if (decls.length > 0) applyCssBlock(sink, nodeId, decls.join('; '));
}

/** Set CSS `z-index` for stacking & paint order. */
export function setZIndex<TNode extends number>(
  sink: MasonCommandSink<TNode>,
  nodeId: TNode,
  zIndex: number,
): void {
  sink.setStyleI32(nodeId, MasonStyleProp.Z_INDEX, zIndex | 0);
}

/** Set CSS `direction` (`ltr` or `rtl`). */
export function setDirection<TNode extends number>(
  sink: MasonCommandSink<TNode>,
  nodeId: TNode,
  direction: WebDirectionInput,
): void {
  sink.setStyleI32(nodeId, MasonStyleProp.DIRECTION, resolveDirection(direction));
}

/** Set CSS `writing-mode` (`horizontal-tb`, `vertical-rl`, `vertical-lr`). */
export function setWritingMode<TNode extends number>(
  sink: MasonCommandSink<TNode>,
  nodeId: TNode,
  mode: WebWritingModeInput,
): void {
  sink.setStyleI32(nodeId, MasonStyleProp.WRITING_MODE, resolveWritingMode(mode));
}

/** Set CSS `float` (`none`, `left`, `right`, `inline-start`, `inline-end`). */
export function setFloat<TNode extends number>(
  sink: MasonCommandSink<TNode>,
  nodeId: TNode,
  value: WebFloatInput,
): void {
  sink.setStyleI32(nodeId, MasonStyleProp.FLOAT, resolveFloat(value));
}

/** Set CSS `clear` (`none`, `left`, `right`, `both`, `inline-start`, `inline-end`). */
export function setClear<TNode extends number>(
  sink: MasonCommandSink<TNode>,
  nodeId: TNode,
  value: WebClearInput,
): void {
  sink.setStyleI32(nodeId, MasonStyleProp.CLEAR, resolveClear(value));
}

/** Set CSS `position` (`static`, `relative`, `absolute`, `fixed`, `sticky`). */
export function setPosition<TNode extends number>(
  sink: MasonCommandSink<TNode>,
  nodeId: TNode,
  position: WebPositionInput,
): void {
  sink.setStyleI32(nodeId, MasonStyleProp.POSITION_TYPE, resolvePosition(position));
}

/** Set `position: fixed` with optional inset edges. */
export function setPositionFixed<TNode extends number>(
  sink: MasonCommandSink<TNode>,
  nodeId: TNode,
  insets?: number | WebEdgesInput,
): void {
  sink.setStyleI32(nodeId, MasonStyleProp.POSITION_TYPE, MasonPositionType.FIXED);
  if (insets !== undefined) {
    emitEdges(sink, nodeId, MasonStyleProp.INSET, insets);
  }
}

/** Set `position: sticky` with optional inset edges. */
export function setPositionSticky<TNode extends number>(
  sink: MasonCommandSink<TNode>,
  nodeId: TNode,
  insets?: number | WebEdgesInput,
): void {
  sink.setStyleI32(nodeId, MasonStyleProp.POSITION_TYPE, MasonPositionType.STICKY);
  if (insets !== undefined) {
    emitEdges(sink, nodeId, MasonStyleProp.INSET, insets);
  }
}

/** Apply a declarative Web Layout + Hybrid Mobile style object to a kernel node via SAB commands. */
export function applyWebStyleToKernel<TNode extends number>(
  sink: MasonCommandSink<TNode>,
  nodeId: TNode,
  style: MasonWebStyle,
): void {
  if (style.display !== undefined) {
    setWebDisplay(sink, nodeId, style.display);
  }
  if (style.layoutMode !== undefined) {
    setLayoutMode(sink, nodeId, style.layoutMode);
  }
  if (style.isLayoutOnly !== undefined) {
    setLayoutOnlyHint(sink, nodeId, style.isLayoutOnly);
  }

  // Box sizing & overflow
  if (style.boxSizing !== undefined) {
    setBoxSizing(sink, nodeId, style.boxSizing);
  }
  if (style.overflow !== undefined) {
    setOverflow(sink, nodeId, style.overflow);
  }
  if (style.overflowX !== undefined) {
    sink.setStyleI32(nodeId, MasonStyleProp.OVERFLOW_X, resolveOverflow(style.overflowX));
  }
  if (style.overflowY !== undefined) {
    sink.setStyleI32(nodeId, MasonStyleProp.OVERFLOW_Y, resolveOverflow(style.overflowY));
  }
  if (style.scrollbarWidth !== undefined) {
    sink.setStyleF32(
      nodeId,
      MasonStyleProp.SCROLLBAR_WIDTH,
      style.scrollbarWidth,
      StyleUnit.POINTS,
    );
  }

  // Flexbox & alignment
  if (style.flexDirection !== undefined) {
    sink.setStyleI32(
      nodeId,
      MasonStyleProp.FLEX_DIRECTION,
      resolveFlexDirection(style.flexDirection),
    );
  }
  if (style.flexWrap !== undefined) {
    sink.setStyleI32(nodeId, MasonStyleProp.FLEX_WRAP, resolveFlexWrap(style.flexWrap));
  }
  if (style.justifyContent !== undefined) {
    sink.setStyleI32(
      nodeId,
      MasonStyleProp.JUSTIFY_CONTENT,
      resolveJustifyContent(style.justifyContent),
    );
  }
  if (style.alignItems !== undefined) {
    sink.setStyleI32(nodeId, MasonStyleProp.ALIGN_ITEMS, resolveAlignItems(style.alignItems));
  }
  if (style.alignSelf !== undefined) {
    sink.setStyleI32(nodeId, MasonStyleProp.ALIGN_SELF, resolveAlignSelf(style.alignSelf));
  }
  if (style.alignContent !== undefined) {
    sink.setStyleI32(
      nodeId,
      MasonStyleProp.ALIGN_CONTENT,
      resolveAlignContent(style.alignContent),
    );
  }
  if (style.justifyItems !== undefined) {
    sink.setStyleI32(
      nodeId,
      MasonStyleProp.JUSTIFY_ITEMS,
      resolveAlignItems(style.justifyItems),
    );
  }
  if (style.justifySelf !== undefined) {
    sink.setStyleI32(nodeId, MasonStyleProp.JUSTIFY_SELF, resolveAlignSelf(style.justifySelf));
  }
  if (style.flexGrow !== undefined) {
    sink.setStyleF32(nodeId, MasonStyleProp.FLEX_GROW, style.flexGrow, StyleUnit.POINTS);
  }
  if (style.flexShrink !== undefined) {
    sink.setStyleF32(nodeId, MasonStyleProp.FLEX_SHRINK, style.flexShrink, StyleUnit.POINTS);
  }
  if (style.flexBasis !== undefined) {
    const dim = resolveWebDimension(style.flexBasis);
    sink.setStyleF32(nodeId, MasonStyleProp.FLEX_BASIS, dim.value, dim.unit);
  }
  if (style.flexOrder !== undefined) {
    sink.setStyleI32(nodeId, MasonStyleProp.FLEX_ORDER, style.flexOrder | 0);
  }

  // CSS Grid
  if (style.gridTemplateColumns !== undefined) {
    setGridTemplateColumns(sink, nodeId, style.gridTemplateColumns);
  }
  if (style.gridTemplateRows !== undefined) {
    setGridTemplateRows(sink, nodeId, style.gridTemplateRows);
  }
  if (style.gridTemplateAreas !== undefined) {
    setGridTemplateAreas(sink, nodeId, style.gridTemplateAreas);
  }
  if (style.gridAutoColumns !== undefined) {
    setGridAutoColumns(sink, nodeId, style.gridAutoColumns);
  }
  if (style.gridAutoRows !== undefined) {
    setGridAutoRows(sink, nodeId, style.gridAutoRows);
  }
  if (style.gridAutoFlow !== undefined) {
    setGridAutoFlow(sink, nodeId, style.gridAutoFlow);
  }
  if (style.gridColumn !== undefined) {
    setStyleStr(sink, nodeId, MasonStyleProp.GRID_COLUMN, style.gridColumn);
  }
  if (style.gridRow !== undefined) {
    setStyleStr(sink, nodeId, MasonStyleProp.GRID_ROW_SHORTHAND, style.gridRow);
  }
  if (style.gridArea !== undefined) {
    setGridArea(sink, nodeId, style.gridArea);
  }
  if (style.gridPlacement !== undefined) {
    setGridPlacement(sink, nodeId, style.gridPlacement);
  }

  // CSS v2.1.0 direction, writing-mode, stacking, float/clear
  if (style.direction !== undefined) {
    setDirection(sink, nodeId, style.direction);
  }
  if (style.writingMode !== undefined) {
    setWritingMode(sink, nodeId, style.writingMode);
  }
  if (style.zIndex !== undefined) {
    setZIndex(sink, nodeId, style.zIndex);
  }
  if (style.float !== undefined) {
    setFloat(sink, nodeId, style.float);
  }
  if (style.clear !== undefined) {
    setClear(sink, nodeId, style.clear);
  }

  // Batch rich CSS v2.1.0 visual, typography, logical & calc() declarations into one `0x25` command
  const cssDecls: string[] = [];
  const emitDimOrCss = (propId: MasonStyleProp, cssProp: string, raw: WebDimensionInput): void => {
    if (isDynamicCssDimension(raw)) {
      cssDecls.push(`${cssProp}: ${String(raw).trim()}`);
    } else {
      const dim = resolveWebDimension(raw);
      sink.setStyleF32(nodeId, propId, dim.value, dim.unit);
    }
  };

  // Sizing & aspect ratio
  if (style.width !== undefined) {
    emitDimOrCss(MasonStyleProp.WIDTH, 'width', style.width);
  }
  if (style.height !== undefined) {
    emitDimOrCss(MasonStyleProp.HEIGHT, 'height', style.height);
  }
  if (style.minWidth !== undefined) {
    emitDimOrCss(MasonStyleProp.MIN_WIDTH, 'min-width', style.minWidth);
  }
  if (style.minHeight !== undefined) {
    emitDimOrCss(MasonStyleProp.MIN_HEIGHT, 'min-height', style.minHeight);
  }
  if (style.maxWidth !== undefined) {
    emitDimOrCss(MasonStyleProp.MAX_WIDTH, 'max-width', style.maxWidth);
  }
  if (style.maxHeight !== undefined) {
    emitDimOrCss(MasonStyleProp.MAX_HEIGHT, 'max-height', style.maxHeight);
  }
  if (style.aspectRatio !== undefined) {
    setAspectRatio(sink, nodeId, style.aspectRatio);
  }

  // Gaps
  if (style.gap !== undefined) {
    sink.setStyleF32(nodeId, MasonStyleProp.GAP, style.gap, StyleUnit.POINTS);
  }
  if (style.rowGap !== undefined) {
    sink.setStyleF32(nodeId, MasonStyleProp.ROW_GAP, style.rowGap, StyleUnit.POINTS);
  }
  if (style.columnGap !== undefined) {
    sink.setStyleF32(nodeId, MasonStyleProp.COLUMN_GAP, style.columnGap, StyleUnit.POINTS);
  }

  // Positioning & edges
  if (style.position !== undefined) {
    sink.setStyleI32(nodeId, MasonStyleProp.POSITION_TYPE, resolvePosition(style.position));
  }
  if (style.margin !== undefined) {
    emitEdges(sink, nodeId, MasonStyleProp.MARGIN, style.margin);
  }
  if (style.padding !== undefined) {
    emitEdges(sink, nodeId, MasonStyleProp.PADDING, style.padding);
  }
  if (style.border !== undefined) {
    emitEdges(sink, nodeId, MasonStyleProp.BORDER, style.border);
  }
  if (style.inset !== undefined) {
    emitEdges(sink, nodeId, MasonStyleProp.INSET, style.inset);
  }
  if (style.top !== undefined) {
    sink.setStyleEdgesF32(nodeId, MasonStyleProp.INSET, style.top, MasonEdgeMask.TOP);
  }
  if (style.right !== undefined) {
    sink.setStyleEdgesF32(nodeId, MasonStyleProp.INSET, style.right, MasonEdgeMask.RIGHT);
  }
  if (style.bottom !== undefined) {
    sink.setStyleEdgesF32(nodeId, MasonStyleProp.INSET, style.bottom, MasonEdgeMask.BOTTOM);
  }
  if (style.left !== undefined) {
    sink.setStyleEdgesF32(nodeId, MasonStyleProp.INSET, style.left, MasonEdgeMask.LEFT);
  }

  // Hybrid NativeScript Mobile layout props
  if (style.orientation !== undefined) {
    sink.setStyleI32(nodeId, MasonStyleProp.ORIENTATION, resolveOrientation(style.orientation));
  }
  if (style.dock !== undefined) {
    sink.setStyleI32(nodeId, MasonStyleProp.DOCK, resolveDock(style.dock));
  }
  if (style.stretchLastChild !== undefined) {
    sink.setStyleI32(nodeId, MasonStyleProp.STRETCH_LAST_CHILD, style.stretchLastChild ? 1 : 0);
  }
  if (style.horizontalAlignment !== undefined) {
    sink.setStyleI32(
      nodeId,
      MasonStyleProp.HORIZONTAL_ALIGNMENT,
      resolveMobileAlign(style.horizontalAlignment),
    );
  }
  if (style.verticalAlignment !== undefined) {
    sink.setStyleI32(
      nodeId,
      MasonStyleProp.VERTICAL_ALIGNMENT,
      resolveMobileAlign(style.verticalAlignment),
    );
  }
  if (style.absLeft !== undefined) {
    sink.setStyleF32(nodeId, MasonStyleProp.ABS_LEFT, style.absLeft, StyleUnit.POINTS);
  }
  if (style.absTop !== undefined) {
    sink.setStyleF32(nodeId, MasonStyleProp.ABS_TOP, style.absTop, StyleUnit.POINTS);
  }
  if (style.wrapItemWidth !== undefined) {
    sink.setStyleF32(
      nodeId,
      MasonStyleProp.WRAP_ITEM_WIDTH,
      style.wrapItemWidth,
      StyleUnit.POINTS,
    );
  }
  if (style.wrapItemHeight !== undefined) {
    sink.setStyleF32(
      nodeId,
      MasonStyleProp.WRAP_ITEM_HEIGHT,
      style.wrapItemHeight,
      StyleUnit.POINTS,
    );
  }
  if (style.mobileGridRow !== undefined) {
    sink.setStyleI32(nodeId, MasonStyleProp.GRID_ROW, Math.max(0, style.mobileGridRow | 0));
  }
  if (style.mobileGridCol !== undefined) {
    sink.setStyleI32(nodeId, MasonStyleProp.GRID_COL, Math.max(0, style.mobileGridCol | 0));
  }
  if (style.mobileGridRowSpan !== undefined) {
    sink.setStyleI32(
      nodeId,
      MasonStyleProp.GRID_ROW_SPAN,
      Math.max(1, style.mobileGridRowSpan | 0),
    );
  }
  if (style.mobileGridColSpan !== undefined) {
    sink.setStyleI32(
      nodeId,
      MasonStyleProp.GRID_COL_SPAN,
      Math.max(1, style.mobileGridColSpan | 0),
    );
  }

  // Collect remaining CSS v2.1.0 logical, placement, visual & typography declarations into one 0x25 block
  const pushDimDecl = (cssProp: string, v: WebDimensionInput | undefined): void => {
    if (v === undefined) return;
    if (typeof v === 'number') cssDecls.push(`${cssProp}: ${v}px`);
    else if (typeof v === 'string') cssDecls.push(`${cssProp}: ${v.trim()}`);
    else if (v.unit === 'auto' || v.unit === StyleUnit.AUTO) cssDecls.push(`${cssProp}: auto`);
    else if (v.unit === '%' || v.unit === StyleUnit.PERCENT) cssDecls.push(`${cssProp}: ${v.value}%`);
    else cssDecls.push(`${cssProp}: ${v.value}px`);
  };

  if (style.placeItems !== undefined) cssDecls.push(`place-items: ${style.placeItems}`);
  if (style.placeSelf !== undefined) cssDecls.push(`place-self: ${style.placeSelf}`);
  if (style.placeContent !== undefined) cssDecls.push(`place-content: ${style.placeContent}`);
  if (style.logicalMargin !== undefined) cssDecls.push(...buildLogicalEdgeDecls('margin', style.logicalMargin));
  if (style.logicalPadding !== undefined) cssDecls.push(...buildLogicalEdgeDecls('padding', style.logicalPadding));
  if (style.logicalInset !== undefined) cssDecls.push(...buildLogicalEdgeDecls('inset', style.logicalInset));
  pushDimDecl('inline-size', style.inlineSize);
  pushDimDecl('block-size', style.blockSize);
  pushDimDecl('min-inline-size', style.minInlineSize);
  pushDimDecl('min-block-size', style.minBlockSize);
  pushDimDecl('max-inline-size', style.maxInlineSize);
  pushDimDecl('max-block-size', style.maxBlockSize);

  if (style.background !== undefined) cssDecls.push(`background: ${style.background}`);
  if (style.backgroundColor !== undefined) cssDecls.push(`background-color: ${style.backgroundColor}`);
  if (style.backgroundImage !== undefined) cssDecls.push(`background-image: ${style.backgroundImage}`);
  if (style.borderRadius !== undefined) cssDecls.push(`border-radius: ${formatCssLength(style.borderRadius)}`);
  if (style.borderStyle !== undefined) cssDecls.push(`border-style: ${style.borderStyle}`);
  if (style.borderColor !== undefined) cssDecls.push(`border-color: ${style.borderColor}`);
  if (style.boxShadow !== undefined) cssDecls.push(`box-shadow: ${style.boxShadow}`);
  if (style.textShadow !== undefined) cssDecls.push(`text-shadow: ${style.textShadow}`);
  if (style.filter !== undefined) cssDecls.push(`filter: ${style.filter}`);
  if (style.backdropFilter !== undefined) cssDecls.push(`backdrop-filter: ${style.backdropFilter}`);
  if (style.clipPath !== undefined) cssDecls.push(`clip-path: ${style.clipPath}`);
  if (style.transform !== undefined) cssDecls.push(`transform: ${style.transform}`);
  if (style.transformOrigin !== undefined) cssDecls.push(`transform-origin: ${style.transformOrigin}`);
  if (style.opacity !== undefined) cssDecls.push(`opacity: ${style.opacity}`);
  if (style.visibility !== undefined) cssDecls.push(`visibility: ${style.visibility}`);
  if (style.objectFit !== undefined) cssDecls.push(`object-fit: ${style.objectFit}`);
  if (style.objectPosition !== undefined) cssDecls.push(`object-position: ${style.objectPosition}`);
  if (style.pointerEvents !== undefined) cssDecls.push(`pointer-events: ${style.pointerEvents}`);
  if (style.cursor !== undefined) cssDecls.push(`cursor: ${style.cursor}`);
  if (style.mixBlendMode !== undefined) cssDecls.push(`mix-blend-mode: ${style.mixBlendMode}`);
  if (style.color !== undefined) cssDecls.push(`color: ${style.color}`);
  if (style.fontSize !== undefined) cssDecls.push(`font-size: ${formatCssLength(style.fontSize)}`);
  if (style.fontWeight !== undefined) cssDecls.push(`font-weight: ${style.fontWeight}`);
  if (style.fontStyle !== undefined) cssDecls.push(`font-style: ${style.fontStyle}`);
  if (style.lineHeight !== undefined) cssDecls.push(`line-height: ${style.lineHeight}`);
  if (style.letterSpacing !== undefined) cssDecls.push(`letter-spacing: ${formatCssLength(style.letterSpacing)}`);
  if (style.wordSpacing !== undefined) cssDecls.push(`word-spacing: ${formatCssLength(style.wordSpacing)}`);
  if (style.textAlign !== undefined) cssDecls.push(`text-align: ${style.textAlign}`);
  if (style.textDecoration !== undefined) cssDecls.push(`text-decoration: ${style.textDecoration}`);
  if (style.textTransform !== undefined) cssDecls.push(`text-transform: ${style.textTransform}`);
  if (style.textOverflow !== undefined) cssDecls.push(`text-overflow: ${style.textOverflow}`);
  if (style.whiteSpace !== undefined) cssDecls.push(`white-space: ${style.whiteSpace}`);
  if (style.textIndent !== undefined) cssDecls.push(`text-indent: ${formatCssLength(style.textIndent)}`);
  if (style.lineClamp !== undefined) cssDecls.push(`line-clamp: ${style.lineClamp}`);
  if (style.fontVariantNumeric !== undefined) cssDecls.push(`font-variant-numeric: ${style.fontVariantNumeric}`);
  if (style.caretColor !== undefined) cssDecls.push(`caret-color: ${style.caretColor}`);
  if (style.cssBlock !== undefined && style.cssBlock.trim().length > 0) {
    cssDecls.push(style.cssBlock.trim());
  }

  if (cssDecls.length > 0) {
    applyCssBlock(sink, nodeId, cssDecls.join('; '));
  }
}
