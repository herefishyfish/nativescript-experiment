/* ============================================================================
 * NativeScript Mason Core v2 (ns-mason-core) — ABI Constants & Core Enums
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
