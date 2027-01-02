#ifndef NS_MASON_V2_H
#define NS_MASON_V2_H

#include <stddef.h>
#include <stdint.h>

#ifdef __cplusplus
extern "C" {
#endif

/* ============================================================================
 * NativeScript Mason Core v2 (ns-mason-core) — Pure Headless C11/C++17 ABI
 *
 * First-class Web Layout (CSS Flexbox, CSS Grid, CSS Block, Position
 * Absolute/Relative, AspectRatio, Gap) + NativeScript Mobile Layouts
 * (Stack, Dock, Wrap, Absolute, MobileGrid) in the exact same tree.
 * ============================================================================ */

#define NS_MASON_V2_ABI_MAJOR 2u
#define NS_MASON_V2_ABI_MINOR 1u
#define NS_MASON_V2_ABI_PATCH 0u

/* Sentinel values for measure callbacks & unconstrained dimensions */
#define NS_MASON_DIM_INDEFINITE    (-1.0f)
#define NS_MASON_AVAIL_MAX_CONTENT (-1.0f)
#define NS_MASON_AVAIL_MIN_CONTENT (-2.0f)

typedef uint32_t ns_mason_node_id_t;
typedef struct ns_mason_engine ns_mason_engine_t;

/* Result / error codes (non-negative returns indicate success or counts) */
typedef enum ns_mason_status {
  NS_MASON_OK                  =  0,
  NS_MASON_ERR_NULL_PTR        = -1,
  NS_MASON_ERR_INVALID_NODE    = -2,
  NS_MASON_ERR_DUPLICATE_NODE  = -3,
  NS_MASON_ERR_INVALID_ARG     = -4,
  NS_MASON_ERR_INVALID_RING    = -5,
  NS_MASON_ERR_INVALID_UTF8    = -6,
  NS_MASON_ERR_CYCLE           = -7
} ns_mason_status_t;

/* Container layout mode (Web CSS + NativeScript Mobile in one unified tree) */
typedef enum ns_mason_layout_mode {
  NS_MASON_LAYOUT_CSS_FLEX        = 0,
  NS_MASON_LAYOUT_CSS_GRID        = 1,
  NS_MASON_LAYOUT_CSS_BLOCK       = 2,
  NS_MASON_LAYOUT_NONE            = 3,
  NS_MASON_LAYOUT_MOBILE_STACK    = 4,
  NS_MASON_LAYOUT_MOBILE_DOCK     = 5,
  NS_MASON_LAYOUT_MOBILE_WRAP     = 6,
  NS_MASON_LAYOUT_MOBILE_ABSOLUTE = 7,
  NS_MASON_LAYOUT_MOBILE_GRID     = 8
} ns_mason_layout_mode_t;

/* Per-node capability / view-flattening bitflags */
typedef enum ns_mason_node_flags {
  NS_MASON_NODE_NONE           = 0u,
  NS_MASON_NODE_LAYOUT_ONLY    = 1u << 0, /* Eligible for view flattening when no paint/clip/interactive flags set */
  NS_MASON_NODE_HAS_PAINT      = 1u << 1, /* Background, border, text, image, shadow, etc. */
  NS_MASON_NODE_CLIPS          = 1u << 2, /* clipToBounds / overflow hidden or scroll */
  NS_MASON_NODE_INTERACTIVE    = 1u << 3, /* Touch/pointer/focus/input target */
  NS_MASON_NODE_HAS_TRANSFORM  = 1u << 4, /* Non-identity 2D/3D transform */
  NS_MASON_NODE_HAS_OPACITY    = 1u << 5, /* Opacity != 1.0 */
  NS_MASON_NODE_COLLAPSED      = 1u << 6, /* Visibility collapsed (0x0 size, excluded from flow) */
  NS_MASON_NODE_IS_ROOT        = 1u << 7, /* Root node (never flattened away) */
  NS_MASON_NODE_CUSTOM_MEASURE = 1u << 8  /* Leaf node eligible for engine-wide fallback measure callback */
} ns_mason_node_flags_t;

/* Output flags packed in ns_layout_rect_t.flags */
typedef enum ns_mason_rect_flags {
  NS_MASON_RECT_NONE      = 0u,
  NS_MASON_RECT_FLATTENED = 1u << 0, /* Node is layout-only (host may skip creating a native view) */
  NS_MASON_RECT_COLLAPSED = 1u << 1, /* Node is display:none or visibility:collapsed */
  NS_MASON_RECT_DIRTY     = 1u << 2  /* Rect changed since last collected frame */
} ns_mason_rect_flags_t;

/* Dimension units aligned 1-to-1 with @ns-experiment/kernel StyleUnit */
typedef enum ns_mason_unit {
  NS_MASON_UNIT_AUTO    = 0u,
  NS_MASON_UNIT_POINTS  = 1u,
  NS_MASON_UNIT_PERCENT = 2u
} ns_mason_unit_t;

/* Edge bitmask aligned 1-to-1 with @ns-experiment/kernel EdgeMask */
typedef enum ns_mason_edge_mask {
  NS_MASON_EDGE_TOP        = 1u << 0,
  NS_MASON_EDGE_RIGHT      = 1u << 1,
  NS_MASON_EDGE_BOTTOM     = 1u << 2,
  NS_MASON_EDGE_LEFT       = 1u << 3,
  NS_MASON_EDGE_VERTICAL   = (1u << 0) | (1u << 2),
  NS_MASON_EDGE_HORIZONTAL = (1u << 1) | (1u << 3),
  NS_MASON_EDGE_ALL        = (1u << 0) | (1u << 1) | (1u << 2) | (1u << 3)
} ns_mason_edge_mask_t;

/* Canonical style property IDs:
 *   1..33  -> @ns-experiment/kernel StyleProp
 *  40..59  -> @ns-experiment/host / compat mobile layout props
 *  60..89  -> Extended CSS Grid & Web layout props
 */
typedef enum ns_mason_prop {
  /* Canonical kernel i32 / enum props */
  NS_MASON_PROP_DISPLAY              = 1,
  NS_MASON_PROP_FLEX_DIRECTION       = 2,
  NS_MASON_PROP_FLEX_WRAP            = 3,
  NS_MASON_PROP_JUSTIFY_CONTENT      = 4,
  NS_MASON_PROP_ALIGN_ITEMS          = 5,
  NS_MASON_PROP_ALIGN_SELF           = 6,
  NS_MASON_PROP_POSITION_TYPE        = 7,

  /* Canonical kernel f32 / dimension props */
  NS_MASON_PROP_WIDTH                = 10,
  NS_MASON_PROP_HEIGHT               = 11,
  NS_MASON_PROP_MIN_WIDTH            = 12,
  NS_MASON_PROP_MIN_HEIGHT           = 13,
  NS_MASON_PROP_MAX_WIDTH            = 14,
  NS_MASON_PROP_MAX_HEIGHT           = 15,
  NS_MASON_PROP_FLEX_GROW            = 16,
  NS_MASON_PROP_FLEX_SHRINK          = 17,
  NS_MASON_PROP_FLEX_BASIS           = 18,
  NS_MASON_PROP_GAP                  = 19,
  NS_MASON_PROP_ROW_GAP              = 20,
  NS_MASON_PROP_COLUMN_GAP           = 21,
  NS_MASON_PROP_ASPECT_RATIO         = 22,

  /* Canonical kernel edge f32 props */
  NS_MASON_PROP_MARGIN               = 30,
  NS_MASON_PROP_PADDING              = 31,
  NS_MASON_PROP_BORDER               = 32,
  NS_MASON_PROP_INSET                = 33,

  /* Mobile / desktop compat f32 props */
  NS_MASON_PROP_ABS_LEFT             = 40,
  NS_MASON_PROP_ABS_TOP              = 41,
  NS_MASON_PROP_WRAP_ITEM_WIDTH      = 42,
  NS_MASON_PROP_WRAP_ITEM_HEIGHT     = 43,

  /* Mobile / desktop compat i32 props */
  NS_MASON_PROP_HORIZONTAL_ALIGNMENT = 50,
  NS_MASON_PROP_VERTICAL_ALIGNMENT   = 51,
  NS_MASON_PROP_ORIENTATION          = 52,
  NS_MASON_PROP_GRID_ROW             = 53,
  NS_MASON_PROP_GRID_COL             = 54,
  NS_MASON_PROP_GRID_ROW_SPAN        = 55,
  NS_MASON_PROP_GRID_COL_SPAN        = 56,
  NS_MASON_PROP_DOCK                 = 57,
  NS_MASON_PROP_STRETCH_LAST_CHILD   = 58,
  NS_MASON_PROP_FLEX_ORDER           = 59,

  /* Extended CSS Grid / Web props (60..89) */
  NS_MASON_PROP_GRID_TEMPLATE_COLS   = 60, /* str: e.g. "repeat(3, 1fr)", "200px minmax(100px, 1fr)", "auto, *, 2*" */
  NS_MASON_PROP_GRID_TEMPLATE_ROWS   = 61, /* str */
  NS_MASON_PROP_GRID_AUTO_FLOW       = 62, /* i32 (0=Row,1=Col,2=RowDense,3=ColDense) or str */
  NS_MASON_PROP_GRID_AUTO_COLS       = 63, /* str */
  NS_MASON_PROP_GRID_AUTO_ROWS       = 64, /* str */
  NS_MASON_PROP_GRID_COL_START       = 65, /* i32 (1-based CSS line, neg from end, 0=auto) or str */
  NS_MASON_PROP_GRID_COL_END         = 66, /* i32 or str */
  NS_MASON_PROP_GRID_ROW_START       = 67, /* i32 or str */
  NS_MASON_PROP_GRID_ROW_END         = 68, /* i32 or str */
  NS_MASON_PROP_GRID_COLUMN          = 69, /* str shorthand: "1 / 3", "span 2", "2 / span 2" */
  NS_MASON_PROP_GRID_ROW_SHORTHAND   = 70, /* str shorthand */
  NS_MASON_PROP_ALIGN_CONTENT        = 71, /* i32 */
  NS_MASON_PROP_JUSTIFY_ITEMS        = 72, /* i32 */
  NS_MASON_PROP_JUSTIFY_SELF         = 73, /* i32 */
  NS_MASON_PROP_OVERFLOW_X           = 74, /* i32 (0=Visible,1=Clip,2=Hidden,3=Scroll) */
  NS_MASON_PROP_OVERFLOW_Y           = 75, /* i32 */
  NS_MASON_PROP_LAYOUT_MODE          = 76, /* i32 (ns_mason_layout_mode_t) */
  NS_MASON_PROP_IS_LAYOUT_ONLY       = 77, /* i32 (0=false, 1=true) */
  NS_MASON_PROP_BOX_SIZING           = 78, /* i32 (0=BorderBox, 1=ContentBox) */
  NS_MASON_PROP_SCROLLBAR_WIDTH      = 79, /* f32 */
  NS_MASON_PROP_GRID_COL_SPAN_EXACT  = 80, /* i32 positive span -> grid_column.end = Span(n) */
  NS_MASON_PROP_GRID_ROW_SPAN_EXACT  = 81, /* i32 positive span -> grid_row.end = Span(n) */

  /* Extended CSS v2.1.0 layout props (82..88) */
  NS_MASON_PROP_GRID_TEMPLATE_AREAS  = 82, /* str: e.g. "\"header header\" \"nav main\"" */
  NS_MASON_PROP_GRID_AREA            = 83, /* str: named area or "r1 / c1 / r2 / c2" */
  NS_MASON_PROP_DIRECTION            = 84, /* i32 (ns_mason_direction_t: 0=ltr, 1=rtl) */
  NS_MASON_PROP_WRITING_MODE         = 85, /* i32 (ns_mason_writing_mode_t) */
  NS_MASON_PROP_Z_INDEX              = 86, /* i32 (default 0) */
  NS_MASON_PROP_FLOAT                = 87, /* i32 (ns_mason_float_t) */
  NS_MASON_PROP_CLEAR                = 88  /* i32 (ns_mason_clear_t) */
} ns_mason_prop_t;

/* Canonical enum values matching @ns-experiment/kernel (v2.0.0: 0..3; v2.1.0: 4..8) */
typedef enum ns_mason_display {
  NS_MASON_DISPLAY_FLEX         = 0,
  NS_MASON_DISPLAY_BLOCK        = 1,
  NS_MASON_DISPLAY_NONE         = 2,
  NS_MASON_DISPLAY_GRID         = 3,
  NS_MASON_DISPLAY_INLINE       = 4,
  NS_MASON_DISPLAY_INLINE_BLOCK = 5,
  NS_MASON_DISPLAY_INLINE_FLEX  = 6,
  NS_MASON_DISPLAY_INLINE_GRID  = 7,
  NS_MASON_DISPLAY_FLOW_ROOT    = 8
} ns_mason_display_t;

typedef enum ns_mason_flex_direction {
  NS_MASON_FLEX_ROW            = 0,
  NS_MASON_FLEX_COLUMN         = 1,
  NS_MASON_FLEX_ROW_REVERSE    = 2,
  NS_MASON_FLEX_COLUMN_REVERSE = 3
} ns_mason_flex_direction_t;

typedef enum ns_mason_flex_wrap {
  NS_MASON_FLEX_NO_WRAP      = 0,
  NS_MASON_FLEX_WRAP         = 1,
  NS_MASON_FLEX_WRAP_REVERSE = 2
} ns_mason_flex_wrap_t;

typedef enum ns_mason_justify_content {
  NS_MASON_JUSTIFY_FLEX_START    = 0,
  NS_MASON_JUSTIFY_FLEX_END      = 1,
  NS_MASON_JUSTIFY_CENTER        = 2,
  NS_MASON_JUSTIFY_SPACE_BETWEEN = 3,
  NS_MASON_JUSTIFY_SPACE_AROUND  = 4,
  NS_MASON_JUSTIFY_SPACE_EVENLY  = 5,
  NS_MASON_JUSTIFY_START         = 6,
  NS_MASON_JUSTIFY_END           = 7,
  NS_MASON_JUSTIFY_STRETCH       = 8
} ns_mason_justify_content_t;

typedef enum ns_mason_align_items {
  NS_MASON_ALIGN_ITEMS_STRETCH    = 0,
  NS_MASON_ALIGN_ITEMS_FLEX_START = 1,
  NS_MASON_ALIGN_ITEMS_FLEX_END   = 2,
  NS_MASON_ALIGN_ITEMS_CENTER     = 3,
  NS_MASON_ALIGN_ITEMS_BASELINE   = 4,
  NS_MASON_ALIGN_ITEMS_START      = 5,
  NS_MASON_ALIGN_ITEMS_END        = 6
} ns_mason_align_items_t;

typedef enum ns_mason_align_self {
  NS_MASON_ALIGN_SELF_AUTO       = 0,
  NS_MASON_ALIGN_SELF_STRETCH    = 1,
  NS_MASON_ALIGN_SELF_FLEX_START = 2,
  NS_MASON_ALIGN_SELF_FLEX_END   = 3,
  NS_MASON_ALIGN_SELF_CENTER     = 4,
  NS_MASON_ALIGN_SELF_BASELINE   = 5,
  NS_MASON_ALIGN_SELF_START      = 6,
  NS_MASON_ALIGN_SELF_END        = 7
} ns_mason_align_self_t;

typedef enum ns_mason_align_content {
  NS_MASON_ALIGN_CONTENT_STRETCH       = 0,
  NS_MASON_ALIGN_CONTENT_FLEX_START    = 1,
  NS_MASON_ALIGN_CONTENT_FLEX_END      = 2,
  NS_MASON_ALIGN_CONTENT_CENTER        = 3,
  NS_MASON_ALIGN_CONTENT_SPACE_BETWEEN = 4,
  NS_MASON_ALIGN_CONTENT_SPACE_AROUND  = 5,
  NS_MASON_ALIGN_CONTENT_SPACE_EVENLY  = 6,
  NS_MASON_ALIGN_CONTENT_START         = 7,
  NS_MASON_ALIGN_CONTENT_END           = 8
} ns_mason_align_content_t;

typedef enum ns_mason_position_type {
  NS_MASON_POSITION_RELATIVE = 0,
  NS_MASON_POSITION_ABSOLUTE = 1,
  NS_MASON_POSITION_STATIC   = 2,
  NS_MASON_POSITION_FIXED    = 3,
  NS_MASON_POSITION_STICKY   = 4
} ns_mason_position_type_t;

typedef enum ns_mason_grid_auto_flow {
  NS_MASON_GRID_FLOW_ROW          = 0,
  NS_MASON_GRID_FLOW_COLUMN       = 1,
  NS_MASON_GRID_FLOW_ROW_DENSE    = 2,
  NS_MASON_GRID_FLOW_COLUMN_DENSE = 3
} ns_mason_grid_auto_flow_t;

typedef enum ns_mason_overflow {
  NS_MASON_OVERFLOW_VISIBLE = 0,
  NS_MASON_OVERFLOW_CLIP    = 1,
  NS_MASON_OVERFLOW_HIDDEN  = 2,
  NS_MASON_OVERFLOW_SCROLL  = 3
} ns_mason_overflow_t;

typedef enum ns_mason_box_sizing {
  NS_MASON_BOX_SIZING_BORDER_BOX  = 0,
  NS_MASON_BOX_SIZING_CONTENT_BOX = 1
} ns_mason_box_sizing_t;

typedef enum ns_mason_dock {
  NS_MASON_DOCK_LEFT   = 0,
  NS_MASON_DOCK_TOP    = 1,
  NS_MASON_DOCK_RIGHT  = 2,
  NS_MASON_DOCK_BOTTOM = 3
} ns_mason_dock_t;

typedef enum ns_mason_orientation {
  NS_MASON_ORIENTATION_VERTICAL   = 0,
  NS_MASON_ORIENTATION_HORIZONTAL = 1
} ns_mason_orientation_t;

typedef enum ns_mason_mobile_align {
  NS_MASON_MOBILE_ALIGN_STRETCH = 0,
  NS_MASON_MOBILE_ALIGN_START   = 1, /* left / top */
  NS_MASON_MOBILE_ALIGN_CENTER  = 2,
  NS_MASON_MOBILE_ALIGN_END     = 3  /* right / bottom */
} ns_mason_mobile_align_t;

/* Extended kernel ring opcodes for UTF-8 layout string & full CSS declaration blocks */
#define NS_MASON_RING_OP_LAYOUT_SET_STR  0x24u
#define NS_MASON_RING_OP_APPLY_CSS_BLOCK 0x25u

/* ============================================================================
 * CSS Visual & Typography Constants & Enums (v2.1.0)
 * ============================================================================ */

#define NS_MASON_MAX_GRADIENT_LAYERS  2u
#define NS_MASON_MAX_GRADIENT_STOPS   8u
#define NS_MASON_MAX_BOX_SHADOWS      4u
#define NS_MASON_MAX_TEXT_SHADOWS     2u
#define NS_MASON_MAX_FILTERS          6u
#define NS_MASON_MAX_BACKDROP_FILTERS 2u
#define NS_MASON_MAX_CLIP_POINTS      16u

typedef enum ns_mason_direction {
  NS_MASON_DIR_LTR = 0,
  NS_MASON_DIR_RTL = 1
} ns_mason_direction_t;

typedef enum ns_mason_writing_mode {
  NS_MASON_WRITING_HORIZONTAL_TB = 0,
  NS_MASON_WRITING_VERTICAL_RL   = 1,
  NS_MASON_WRITING_VERTICAL_LR   = 2
} ns_mason_writing_mode_t;

typedef enum ns_mason_float {
  NS_MASON_FLOAT_NONE         = 0,
  NS_MASON_FLOAT_LEFT         = 1,
  NS_MASON_FLOAT_RIGHT        = 2,
  NS_MASON_FLOAT_INLINE_START = 3,
  NS_MASON_FLOAT_INLINE_END   = 4
} ns_mason_float_t;

typedef enum ns_mason_clear {
  NS_MASON_CLEAR_NONE         = 0,
  NS_MASON_CLEAR_LEFT         = 1,
  NS_MASON_CLEAR_RIGHT        = 2,
  NS_MASON_CLEAR_BOTH         = 3,
  NS_MASON_CLEAR_INLINE_START = 4,
  NS_MASON_CLEAR_INLINE_END   = 5
} ns_mason_clear_t;

typedef enum ns_mason_border_style {
  NS_MASON_BORDER_NONE   = 0,
  NS_MASON_BORDER_SOLID  = 1,
  NS_MASON_BORDER_DASHED = 2,
  NS_MASON_BORDER_DOTTED = 3,
  NS_MASON_BORDER_DOUBLE = 4,
  NS_MASON_BORDER_GROOVE = 5,
  NS_MASON_BORDER_RIDGE  = 6,
  NS_MASON_BORDER_INSET  = 7,
  NS_MASON_BORDER_OUTSET = 8
} ns_mason_border_style_t;

typedef enum ns_mason_gradient_kind {
  NS_MASON_GRADIENT_NONE   = 0,
  NS_MASON_GRADIENT_LINEAR = 1,
  NS_MASON_GRADIENT_RADIAL = 2,
  NS_MASON_GRADIENT_CONIC  = 3
} ns_mason_gradient_kind_t;

typedef enum ns_mason_bg_clip {
  NS_MASON_BG_CLIP_BORDER_BOX  = 0,
  NS_MASON_BG_CLIP_PADDING_BOX = 1,
  NS_MASON_BG_CLIP_CONTENT_BOX = 2,
  NS_MASON_BG_CLIP_TEXT        = 3
} ns_mason_bg_clip_t;

typedef enum ns_mason_bg_size {
  NS_MASON_BG_SIZE_AUTO    = 0,
  NS_MASON_BG_SIZE_COVER   = 1,
  NS_MASON_BG_SIZE_CONTAIN = 2
} ns_mason_bg_size_t;

typedef enum ns_mason_filter_kind {
  NS_MASON_FILTER_NONE        = 0,
  NS_MASON_FILTER_BLUR        = 1,
  NS_MASON_FILTER_BRIGHTNESS  = 2,
  NS_MASON_FILTER_CONTRAST    = 3,
  NS_MASON_FILTER_GRAYSCALE   = 4,
  NS_MASON_FILTER_HUE_ROTATE  = 5,
  NS_MASON_FILTER_INVERT      = 6,
  NS_MASON_FILTER_OPACITY     = 7,
  NS_MASON_FILTER_SATURATE    = 8,
  NS_MASON_FILTER_SEPIA       = 9,
  NS_MASON_FILTER_DROP_SHADOW = 10
} ns_mason_filter_kind_t;

typedef enum ns_mason_clip_path_kind {
  NS_MASON_CLIP_NONE    = 0,
  NS_MASON_CLIP_INSET   = 1,
  NS_MASON_CLIP_CIRCLE  = 2,
  NS_MASON_CLIP_ELLIPSE = 3,
  NS_MASON_CLIP_POLYGON = 4
} ns_mason_clip_path_kind_t;

typedef enum ns_mason_font_style {
  NS_MASON_FONT_STYLE_NORMAL  = 0,
  NS_MASON_FONT_STYLE_ITALIC  = 1,
  NS_MASON_FONT_STYLE_OBLIQUE = 2
} ns_mason_font_style_t;

typedef enum ns_mason_text_align {
  NS_MASON_TEXT_ALIGN_START   = 0,
  NS_MASON_TEXT_ALIGN_LEFT    = 1,
  NS_MASON_TEXT_ALIGN_CENTER  = 2,
  NS_MASON_TEXT_ALIGN_RIGHT   = 3,
  NS_MASON_TEXT_ALIGN_END     = 4,
  NS_MASON_TEXT_ALIGN_JUSTIFY = 5
} ns_mason_text_align_t;

typedef enum ns_mason_text_deco_line {
  NS_MASON_TEXT_DECO_NONE         = 0u,
  NS_MASON_TEXT_DECO_UNDERLINE    = 1u << 0,
  NS_MASON_TEXT_DECO_LINE_THROUGH = 1u << 1,
  NS_MASON_TEXT_DECO_OVERLINE     = 1u << 2
} ns_mason_text_deco_line_t;

typedef enum ns_mason_text_deco_style {
  NS_MASON_TEXT_DECO_SOLID  = 0,
  NS_MASON_TEXT_DECO_DOUBLE = 1,
  NS_MASON_TEXT_DECO_DOTTED = 2,
  NS_MASON_TEXT_DECO_DASHED = 3,
  NS_MASON_TEXT_DECO_WAVY   = 4
} ns_mason_text_deco_style_t;

typedef enum ns_mason_text_transform {
  NS_MASON_TEXT_TRANSFORM_NONE       = 0,
  NS_MASON_TEXT_TRANSFORM_CAPITALIZE = 1,
  NS_MASON_TEXT_TRANSFORM_UPPERCASE  = 2,
  NS_MASON_TEXT_TRANSFORM_LOWERCASE  = 3
} ns_mason_text_transform_t;

typedef enum ns_mason_text_overflow {
  NS_MASON_TEXT_OVERFLOW_CLIP     = 0,
  NS_MASON_TEXT_OVERFLOW_ELLIPSIS = 1
} ns_mason_text_overflow_t;

typedef enum ns_mason_white_space {
  NS_MASON_WHITE_SPACE_NORMAL       = 0,
  NS_MASON_WHITE_SPACE_NOWRAP       = 1,
  NS_MASON_WHITE_SPACE_PRE          = 2,
  NS_MASON_WHITE_SPACE_PRE_WRAP     = 3,
  NS_MASON_WHITE_SPACE_PRE_LINE     = 4,
  NS_MASON_WHITE_SPACE_BREAK_SPACES = 5
} ns_mason_white_space_t;

typedef enum ns_mason_text_wrap {
  NS_MASON_TEXT_WRAP_WRAP    = 0,
  NS_MASON_TEXT_WRAP_NOWRAP  = 1,
  NS_MASON_TEXT_WRAP_BALANCE = 2,
  NS_MASON_TEXT_WRAP_PRETTY  = 3
} ns_mason_text_wrap_t;

typedef enum ns_mason_vertical_align {
  NS_MASON_VERTICAL_ALIGN_BASELINE    = 0,
  NS_MASON_VERTICAL_ALIGN_TOP         = 1,
  NS_MASON_VERTICAL_ALIGN_MIDDLE      = 2,
  NS_MASON_VERTICAL_ALIGN_BOTTOM      = 3,
  NS_MASON_VERTICAL_ALIGN_SUB         = 4,
  NS_MASON_VERTICAL_ALIGN_SUPER       = 5,
  NS_MASON_VERTICAL_ALIGN_TEXT_TOP    = 6,
  NS_MASON_VERTICAL_ALIGN_TEXT_BOTTOM = 7
} ns_mason_vertical_align_t;

typedef enum ns_mason_font_variant_numeric {
  NS_MASON_FVN_NORMAL        = 0u,
  NS_MASON_FVN_TABULAR_NUMS  = 1u << 0,
  NS_MASON_FVN_LINING_NUMS   = 1u << 1,
  NS_MASON_FVN_OLDSTYLE_NUMS = 1u << 2,
  NS_MASON_FVN_SLASHED_ZERO  = 1u << 3,
  NS_MASON_FVN_ORDINAL       = 1u << 4
} ns_mason_font_variant_numeric_t;

typedef enum ns_mason_visibility {
  NS_MASON_VISIBILITY_VISIBLE  = 0,
  NS_MASON_VISIBILITY_HIDDEN   = 1,
  NS_MASON_VISIBILITY_COLLAPSE = 2
} ns_mason_visibility_t;

typedef enum ns_mason_object_fit {
  NS_MASON_OBJECT_FIT_FILL       = 0,
  NS_MASON_OBJECT_FIT_CONTAIN    = 1,
  NS_MASON_OBJECT_FIT_COVER      = 2,
  NS_MASON_OBJECT_FIT_NONE       = 3,
  NS_MASON_OBJECT_FIT_SCALE_DOWN = 4
} ns_mason_object_fit_t;

typedef enum ns_mason_pointer_events {
  NS_MASON_POINTER_EVENTS_AUTO = 0,
  NS_MASON_POINTER_EVENTS_NONE = 1
} ns_mason_pointer_events_t;

typedef enum ns_mason_cursor {
  NS_MASON_CURSOR_AUTO        = 0,
  NS_MASON_CURSOR_DEFAULT     = 1,
  NS_MASON_CURSOR_POINTER     = 2,
  NS_MASON_CURSOR_TEXT        = 3,
  NS_MASON_CURSOR_MOVE        = 4,
  NS_MASON_CURSOR_NOT_ALLOWED = 5,
  NS_MASON_CURSOR_GRAB        = 6,
  NS_MASON_CURSOR_GRABBING    = 7,
  NS_MASON_CURSOR_CROSSHAIR   = 8,
  NS_MASON_CURSOR_WAIT        = 9,
  NS_MASON_CURSOR_HELP        = 10,
  NS_MASON_CURSOR_EW_RESIZE   = 11,
  NS_MASON_CURSOR_NS_RESIZE   = 12,
  NS_MASON_CURSOR_NESW_RESIZE = 13,
  NS_MASON_CURSOR_NWSE_RESIZE = 14,
  NS_MASON_CURSOR_ZOOM_IN     = 15,
  NS_MASON_CURSOR_ZOOM_OUT    = 16,
  NS_MASON_CURSOR_NONE        = 17
} ns_mason_cursor_t;

typedef enum ns_mason_blend_mode {
  NS_MASON_BLEND_NORMAL      = 0,
  NS_MASON_BLEND_MULTIPLY    = 1,
  NS_MASON_BLEND_SCREEN      = 2,
  NS_MASON_BLEND_OVERLAY     = 3,
  NS_MASON_BLEND_DARKEN      = 4,
  NS_MASON_BLEND_LIGHTEN     = 5,
  NS_MASON_BLEND_COLOR_DODGE = 6,
  NS_MASON_BLEND_COLOR_BURN  = 7,
  NS_MASON_BLEND_HARD_LIGHT  = 8,
  NS_MASON_BLEND_SOFT_LIGHT  = 9,
  NS_MASON_BLEND_DIFFERENCE  = 10,
  NS_MASON_BLEND_EXCLUSION   = 11,
  NS_MASON_BLEND_HUE         = 12,
  NS_MASON_BLEND_SATURATION  = 13,
  NS_MASON_BLEND_COLOR       = 14,
  NS_MASON_BLEND_LUMINOSITY  = 15
} ns_mason_blend_mode_t;

typedef enum ns_mason_list_style_type {
  NS_MASON_LIST_DISC        = 0,
  NS_MASON_LIST_CIRCLE      = 1,
  NS_MASON_LIST_SQUARE      = 2,
  NS_MASON_LIST_DECIMAL     = 3,
  NS_MASON_LIST_LOWER_ALPHA = 4,
  NS_MASON_LIST_UPPER_ALPHA = 5,
  NS_MASON_LIST_LOWER_ROMAN = 6,
  NS_MASON_LIST_UPPER_ROMAN = 7,
  NS_MASON_LIST_NONE        = 8
} ns_mason_list_style_type_t;

typedef enum ns_mason_list_style_pos {
  NS_MASON_LIST_POS_OUTSIDE = 0,
  NS_MASON_LIST_POS_INSIDE  = 1
} ns_mason_list_style_pos_t;

typedef enum ns_mason_visual_flags {
  NS_MASON_VISUAL_NONE           = 0u,
  NS_MASON_VISUAL_HAS_BG_COLOR   = 1u << 0,
  NS_MASON_VISUAL_HAS_GRADIENT   = 1u << 1,
  NS_MASON_VISUAL_HAS_BORDER     = 1u << 2,
  NS_MASON_VISUAL_HAS_RADIUS     = 1u << 3,
  NS_MASON_VISUAL_HAS_BOX_SHADOW = 1u << 4,
  NS_MASON_VISUAL_HAS_FILTER     = 1u << 5,
  NS_MASON_VISUAL_HAS_BACKDROP   = 1u << 6,
  NS_MASON_VISUAL_HAS_CLIP_PATH  = 1u << 7,
  NS_MASON_VISUAL_HAS_TRANSFORM  = 1u << 8,
  NS_MASON_VISUAL_HAS_TEXT_STYLE = 1u << 9,
  NS_MASON_VISUAL_HAS_OPACITY    = 1u << 10,
  NS_MASON_VISUAL_HAS_Z_INDEX    = 1u << 11,
  NS_MASON_VISUAL_IS_FIXED       = 1u << 12,
  NS_MASON_VISUAL_IS_STICKY      = 1u << 13,
  NS_MASON_VISUAL_HAS_BLEND_MODE = 1u << 14
} ns_mason_visual_flags_t;

/* ============================================================================
 * Flat C Data Structs (exact #[repr(C)] match with ns-mason-core/src/types.rs)
 * ============================================================================ */

typedef struct ns_layout_rect {
  uint32_t node_id;
  uint32_t flat_parent_id;
  float x;
  float y;
  float width;
  float height;
  float flat_x;
  float flat_y;
  uint32_t flags;
} ns_layout_rect_t;

typedef struct ns_mason_stats {
  uint32_t node_count;
  uint32_t dirty_rect_count;
  uint64_t measure_calls;
  uint64_t measure_cache_hits;
  uint32_t flattened_nodes;
  uint32_t layout_us;
} ns_mason_stats_t;

typedef struct ns_measure_size {
  float width;
  float height;
} ns_measure_size_t;

/* ============================================================================
 * Compact Fixed-Size Visual & Typography Structs (v2.1.0)
 * Exact #[repr(C)] match with ns-mason-core/src/css/visual.rs (zero OS headers)
 * ============================================================================ */

typedef struct ns_border_spec {
  float width[4];               /* TRBL in px */
  uint32_t color[4];            /* TRBL 0xRRGGBBAA */
  float radius_x[4];            /* TL, TR, BR, BL horizontal radius */
  float radius_y[4];            /* TL, TR, BR, BL vertical radius */
  uint8_t style[4];             /* TRBL: ns_mason_border_style_t */
  uint8_t radius_is_percent[4]; /* TL, TR, BR, BL: 0=px, 1=percent (0..100) */
} ns_border_spec_t;

typedef struct ns_gradient_stop {
  uint32_t color_rgba;          /* 0xRRGGBBAA */
  float position;               /* 0.0..1.0 fraction (or px if position_is_px != 0) */
  uint8_t has_position;
  uint8_t position_is_px;
  uint8_t _pad[2];
} ns_gradient_stop_t;

typedef struct ns_gradient {
  uint8_t kind;                 /* ns_mason_gradient_kind_t */
  uint8_t repeating;            /* 0=normal, 1=repeating-* */
  uint8_t shape;                /* radial: 0=ellipse, 1=circle */
  uint8_t stop_count;           /* 0..8 */
  float angle_deg;              /* linear angle or conic start angle in CSS deg */
  float center_x;               /* radial/conic center x (0..1 if pct, else px) */
  float center_y;               /* radial/conic center y */
  uint8_t center_is_pct[2];     /* [x_is_pct, y_is_pct] */
  uint8_t _pad[2];
  ns_gradient_stop_t stops[NS_MASON_MAX_GRADIENT_STOPS];
} ns_gradient_t;

typedef struct ns_shadow {
  float offset_x;
  float offset_y;
  float blur;
  float spread;
  uint32_t color_rgba;          /* 0xRRGGBBAA */
  uint8_t inset;                /* 0=outset, 1=inset */
  uint8_t _pad[3];
} ns_shadow_t;

typedef struct ns_filter_op {
  uint8_t kind;                 /* ns_mason_filter_kind_t */
  uint8_t _pad[3];
  float value;                  /* blur px, hue-rotate deg, or ratio (1.0 = 100%) */
  float aux_x;                  /* drop-shadow offset_x */
  float aux_y;                  /* drop-shadow offset_y */
  float aux_blur;               /* drop-shadow blur */
  uint32_t color_rgba;          /* drop-shadow color 0xRRGGBBAA */
} ns_filter_op_t;

typedef struct ns_clip_path {
  uint8_t kind;                 /* ns_mason_clip_path_kind_t */
  uint8_t point_count;          /* polygon vertices (0..16) */
  uint8_t points_is_pct;        /* 1 if polygon coords are 0..1 fractions */
  uint8_t params_is_pct;        /* bitmask of which params[0..7] are 0..1 fractions */
  float params[8];              /* inset:[t,r,b,l]; circle:[r,cx,cy]; ellipse:[rx,ry,cx,cy] */
  float round_radius;           /* inset(... round <r>) */
  float points_x[NS_MASON_MAX_CLIP_POINTS];
  float points_y[NS_MASON_MAX_CLIP_POINTS];
} ns_clip_path_t;

typedef struct ns_transform_visual {
  float matrix[6];              /* 2D affine [a, b, c, d, tx, ty] */
  float origin_x;               /* default 0.5 (50%) */
  float origin_y;               /* default 0.5 (50%) */
  float translate_pct_x;        /* fractional X translation from % args */
  float translate_pct_y;        /* fractional Y translation from % args */
  uint8_t has_transform;        /* 0=identity, 1=non-identity */
  uint8_t origin_is_pct[2];     /* default [1, 1] */
  uint8_t _pad;
} ns_transform_visual_t;

typedef struct ns_text_visual {
  uint32_t color;               /* 0xRRGGBBAA (default 0x000000FF) */
  float font_size;              /* px (default 16.0) */
  uint16_t font_weight;         /* 100..900 (default 400) */
  uint8_t font_style;           /* ns_mason_font_style_t */
  uint8_t font_stretch;         /* 50..200 percent (default 100) */
  float line_height;            /* unitless multiplier or px if line_height_is_px=1; <=0 normal */
  float letter_spacing;         /* px */
  float word_spacing;           /* px */
  uint32_t decoration_color;    /* 0xRRGGBBAA (0 means follow text color) */
  float decoration_thickness;   /* px (0.0 means auto) */
  float text_indent;            /* px */
  uint32_t caret_color;         /* 0xRRGGBBAA (0 means auto) */
  uint16_t line_clamp;          /* 0=none, >0=max lines */
  uint8_t line_height_is_px;    /* 0=multiplier, 1=px */
  uint8_t text_align;           /* ns_mason_text_align_t */
  uint8_t decoration_line;      /* ns_mason_text_deco_line_t bitmask */
  uint8_t decoration_style;     /* ns_mason_text_deco_style_t */
  uint8_t text_transform;       /* ns_mason_text_transform_t */
  uint8_t text_overflow;        /* ns_mason_text_overflow_t */
  uint8_t white_space;          /* ns_mason_white_space_t */
  uint8_t text_wrap;            /* ns_mason_text_wrap_t */
  uint8_t vertical_align;       /* ns_mason_vertical_align_t */
  uint8_t font_variant_numeric; /* ns_mason_font_variant_numeric_t bitmask */
  uint8_t text_shadow_count;    /* 0..2 */
  uint8_t _pad[3];
  ns_shadow_t text_shadows[NS_MASON_MAX_TEXT_SHADOWS];
} ns_text_visual_t;

typedef struct ns_visual_style {
  uint32_t visual_flags;        /* ns_mason_visual_flags_t bitmask */
  uint32_t background_color;    /* 0xRRGGBBAA */
  float opacity;                /* 0.0..1.0 (default 1.0) */
  int32_t z_index;              /* default 0 */
  float object_pos_x;           /* default 0.5 */
  float object_pos_y;           /* default 0.5 */
  uint8_t object_pos_is_pct[2]; /* default [1, 1] */
  uint8_t background_clip;      /* ns_mason_bg_clip_t */
  uint8_t background_size_mode; /* ns_mason_bg_size_t */
  uint8_t visibility;           /* ns_mason_visibility_t */
  uint8_t object_fit;           /* ns_mason_object_fit_t */
  uint8_t pointer_events;       /* ns_mason_pointer_events_t */
  uint8_t cursor;               /* ns_mason_cursor_t */
  uint8_t mix_blend_mode;       /* ns_mason_blend_mode_t */
  uint8_t list_style_type;      /* ns_mason_list_style_type_t */
  uint8_t list_style_position;  /* ns_mason_list_style_pos_t */
  uint8_t direction;            /* ns_mason_direction_t */
  uint8_t writing_mode;         /* ns_mason_writing_mode_t */
  uint8_t gradient_count;       /* 0..2 */
  uint8_t box_shadow_count;     /* 0..4 */
  uint8_t filter_count;         /* 0..6 */
  uint8_t backdrop_filter_count;/* 0..2 */
  uint8_t _pad[3];
  ns_border_spec_t border;
  ns_gradient_t gradients[NS_MASON_MAX_GRADIENT_LAYERS];
  ns_shadow_t box_shadows[NS_MASON_MAX_BOX_SHADOWS];
  ns_filter_op_t filters[NS_MASON_MAX_FILTERS];
  ns_filter_op_t backdrop_filters[NS_MASON_MAX_BACKDROP_FILTERS];
  ns_clip_path_t clip_path;
  ns_transform_visual_t transform;
  ns_text_visual_t text;
} ns_visual_style_t;

/*
 * Intrinsic measurement callback for leaf nodes (Text, Image, native widgets).
 * - known_width / known_height: >= 0.0f if definite, < 0.0f (or NaN) if None.
 * - available_width / available_height:
 *     >= 0.0f                       -> Definite(value)
 *     NS_MASON_AVAIL_MIN_CONTENT    -> MinContent (-2.0f)
 *     NS_MASON_AVAIL_MAX_CONTENT    -> MaxContent (-1.0f, or NaN)
 */
typedef ns_measure_size_t (*ns_mason_measure_callback_t)(
  void *user_ctx,
  uint32_t node_id,
  float known_width,
  float known_height,
  float available_width,
  float available_height
);

/* ============================================================================
 * Flat C API
 * ============================================================================ */

ns_mason_engine_t *ns_mason_create(uint32_t initial_capacity);
void ns_mason_destroy(ns_mason_engine_t *engine);

int32_t ns_mason_create_node(
  ns_mason_engine_t *engine,
  uint32_t node_id,
  uint8_t layout_mode,
  uint32_t flags
);

int32_t ns_mason_destroy_node(
  ns_mason_engine_t *engine,
  uint32_t node_id
);

int32_t ns_mason_append_child(
  ns_mason_engine_t *engine,
  uint32_t parent_id,
  uint32_t child_id
);

int32_t ns_mason_insert_before(
  ns_mason_engine_t *engine,
  uint32_t parent_id,
  uint32_t child_id,
  uint32_t ref_child_id
);

int32_t ns_mason_remove_child(
  ns_mason_engine_t *engine,
  uint32_t parent_id,
  uint32_t child_id
);

int32_t ns_mason_set_style_f32(
  ns_mason_engine_t *engine,
  uint32_t node_id,
  uint16_t prop_id,
  float value,
  uint32_t unit
);

int32_t ns_mason_set_style_i32(
  ns_mason_engine_t *engine,
  uint32_t node_id,
  uint16_t prop_id,
  int32_t value
);

int32_t ns_mason_set_edge_f32(
  ns_mason_engine_t *engine,
  uint32_t node_id,
  uint16_t prop_id,
  uint32_t edge_mask,
  float value,
  uint32_t unit
);

int32_t ns_mason_set_style_str(
  ns_mason_engine_t *engine,
  uint32_t node_id,
  uint16_t prop_id,
  const char *utf8_ptr,
  size_t utf8_len
);

int32_t ns_mason_set_node_flags(
  ns_mason_engine_t *engine,
  uint32_t node_id,
  uint32_t set_mask,
  uint32_t clear_mask
);

int32_t ns_mason_mark_dirty(
  ns_mason_engine_t *engine,
  uint32_t node_id
);

/*
 * Register a measure callback.
 * - If node_id > 0: attaches per-node callback to that node (NULL clears it).
 * - If node_id == 0: sets engine-wide fallback callback for nodes flagged with
 *   NS_MASON_NODE_CUSTOM_MEASURE that do not have a per-node callback.
 */
int32_t ns_mason_set_measure_callback(
  ns_mason_engine_t *engine,
  uint32_t node_id,
  ns_mason_measure_callback_t callback,
  void *user_ctx
);

/*
 * Directly drain an @ns-experiment/kernel SharedArrayBuffer CommandRingBuffer.
 * Returns number of commands processed (>= 0), or negative ns_mason_status_t.
 */
int32_t ns_mason_drain_ring(
  ns_mason_engine_t *engine,
  uint8_t *ring_ptr,
  size_t ring_byte_len
);

/*
 * Compute incremental layout for root_id within (avail_width, avail_height),
 * run view flattening, and collect only rects changed since the last frame.
 *
 * - Pass negative or NaN for avail_width/avail_height to indicate MaxContent.
 * - If out_rects != NULL and max_rects > 0: writes up to max_rects changed
 *   rects (marking those emitted) and returns total dirty rect count.
 * - If out_rects == NULL or max_rects == 0: computes layout and returns total
 *   dirty rect count without clearing dirty-emission state.
 */
int32_t ns_mason_compute_and_collect(
  ns_mason_engine_t *engine,
  uint32_t root_id,
  float avail_width,
  float avail_height,
  ns_layout_rect_t *out_rects,
  uint32_t max_rects
);

/* O(1) synchronous lookup of a node's latest computed + flattened rect. */
int32_t ns_mason_get_rect(
  const ns_mason_engine_t *engine,
  uint32_t node_id,
  ns_layout_rect_t *out_rect
);

int32_t ns_mason_get_stats(
  const ns_mason_engine_t *engine,
  ns_mason_stats_t *out_stats
);

/* ============================================================================
 * CSS v2.1.0 Engine API (Viewport Basis, CSS Block Parser, Visual Style, Z-Order)
 * ============================================================================ */

/* Configure viewport dimensions, root font-size (rem), and DPI scale for CSS unit evaluation. */
int32_t ns_mason_set_viewport_basis(
  ns_mason_engine_t *engine,
  float vw,
  float vh,
  float root_font_px,
  float dpi_scale
);

/*
 * Parse and apply a CSS declaration block (e.g. "display: flex; color: rebeccapurple; ...")
 * in a single pass. Returns NS_MASON_OK (0) on success, or negative ns_mason_status_t.
 */
int32_t ns_mason_apply_css_block(
  ns_mason_engine_t *engine,
  uint32_t node_id,
  const char *css_utf8,
  size_t css_len
);

/* O(1) lookup of a node's resolved visual & typography style. */
int32_t ns_mason_get_visual_style(
  const ns_mason_engine_t *engine,
  uint32_t node_id,
  ns_visual_style_t *out_visual
);

/*
 * Write children of parent_id in stable CSS paint order (z-index ascending, preserving DOM
 * order on ties). Pass out_child_ids=NULL or max_children=0 to query child count.
 * Returns total child count (>= 0), or negative ns_mason_status_t.
 */
int32_t ns_mason_get_paint_order(
  const ns_mason_engine_t *engine,
  uint32_t parent_id,
  uint32_t *out_child_ids,
  uint32_t max_children
);

uint32_t ns_mason_version(void);

#ifdef __cplusplus
}
#endif

#endif /* NS_MASON_V2_H */
