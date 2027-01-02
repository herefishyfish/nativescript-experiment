#ifndef NS_LAYOUT_MASON_H
#define NS_LAYOUT_MASON_H

#include <stdint.h>
#include <stddef.h>

#include "ns_kernel.h"

#ifdef __cplusplus
extern "C" {
#endif

/*
 * Canonical style property IDs matching `@ns-experiment/kernel` `StyleProp`.
 */
typedef enum ns_style_prop {
  NS_STYLE_DISPLAY         = 1,
  NS_STYLE_FLEX_DIRECTION  = 2,
  NS_STYLE_FLEX_WRAP       = 3,
  NS_STYLE_JUSTIFY_CONTENT = 4,
  NS_STYLE_ALIGN_ITEMS     = 5,
  NS_STYLE_ALIGN_SELF      = 6,
  NS_STYLE_POSITION_TYPE   = 7,

  NS_STYLE_WIDTH           = 10,
  NS_STYLE_HEIGHT          = 11,
  NS_STYLE_MIN_WIDTH       = 12,
  NS_STYLE_MIN_HEIGHT      = 13,
  NS_STYLE_MAX_WIDTH       = 14,
  NS_STYLE_MAX_HEIGHT      = 15,
  NS_STYLE_FLEX_GROW       = 16,
  NS_STYLE_FLEX_SHRINK     = 17,
  NS_STYLE_FLEX_BASIS      = 18,
  NS_STYLE_GAP             = 19,
  NS_STYLE_ROW_GAP         = 20,
  NS_STYLE_COLUMN_GAP      = 21,
  NS_STYLE_ASPECT_RATIO    = 22,

  NS_STYLE_MARGIN          = 30,
  NS_STYLE_PADDING         = 31,
  NS_STYLE_BORDER          = 32,
  NS_STYLE_INSET           = 33
} ns_style_prop_t;

typedef enum ns_style_unit {
  NS_UNIT_AUTO    = 0,
  NS_UNIT_POINTS  = 1,
  NS_UNIT_PERCENT = 2
} ns_style_unit_t;

typedef enum ns_edge_mask {
  NS_EDGE_TOP        = 1 << 0,
  NS_EDGE_RIGHT      = 1 << 1,
  NS_EDGE_BOTTOM     = 1 << 2,
  NS_EDGE_LEFT       = 1 << 3,
  NS_EDGE_VERTICAL   = NS_EDGE_TOP | NS_EDGE_BOTTOM,
  NS_EDGE_HORIZONTAL = NS_EDGE_LEFT | NS_EDGE_RIGHT,
  NS_EDGE_ALL        = NS_EDGE_TOP | NS_EDGE_RIGHT | NS_EDGE_BOTTOM | NS_EDGE_LEFT
} ns_edge_mask_t;

/*
 * MasonKit (`mason-core`) C ABI enum values (triniwiz/nativescript-mason).
 */
typedef enum ns_mason_display {
  NS_MASON_DISPLAY_NONE      = 0,
  NS_MASON_DISPLAY_FLEX      = 1,
  NS_MASON_DISPLAY_GRID      = 2,
  NS_MASON_DISPLAY_BLOCK     = 3,
  NS_MASON_DISPLAY_FLOW_ROOT = 4
} ns_mason_display_t;

typedef enum ns_mason_flex_direction {
  NS_MASON_FLEX_ROW            = 0,
  NS_MASON_FLEX_COLUMN         = 1,
  NS_MASON_FLEX_ROW_REVERSE    = 2,
  NS_MASON_FLEX_COLUMN_REVERSE = 3
} ns_mason_flex_direction_t;

typedef enum ns_mason_justify_content {
  NS_MASON_JUSTIFY_NORMAL        = -1,
  NS_MASON_JUSTIFY_START         = 0,
  NS_MASON_JUSTIFY_END           = 1,
  NS_MASON_JUSTIFY_CENTER        = 2,
  NS_MASON_JUSTIFY_STRETCH       = 3,
  NS_MASON_JUSTIFY_SPACE_BETWEEN = 4,
  NS_MASON_JUSTIFY_SPACE_AROUND  = 5,
  NS_MASON_JUSTIFY_SPACE_EVENLY  = 6,
  NS_MASON_JUSTIFY_FLEX_START    = 7,
  NS_MASON_JUSTIFY_FLEX_END      = 8
} ns_mason_justify_content_t;

typedef enum ns_mason_align_items {
  NS_MASON_ALIGN_NORMAL     = -1,
  NS_MASON_ALIGN_START      = 0,
  NS_MASON_ALIGN_END        = 1,
  NS_MASON_ALIGN_CENTER     = 2,
  NS_MASON_ALIGN_BASELINE   = 3,
  NS_MASON_ALIGN_STRETCH    = 4,
  NS_MASON_ALIGN_FLEX_START = 5,
  NS_MASON_ALIGN_FLEX_END   = 6
} ns_mason_align_items_t;

typedef struct ns_measure_size {
  float width;
  float height;
} ns_measure_size_t;

typedef ns_measure_size_t (*ns_mason_measure_fn)(
  void *measure_ctx,
  ns_node_id_t node_id,
  float known_width,
  float known_height,
  float available_width,
  float available_height
);

typedef struct ns_layout_mason ns_layout_mason_t;

ns_layout_mason_t *ns_layout_mason_create(uint32_t initial_capacity);
void ns_layout_mason_destroy(ns_layout_mason_t *engine);

/* Returns the swappable `ns_layout_vtable_t` wired to this MasonKit adapter. */
const ns_layout_vtable_t *ns_layout_mason_vtable(void);

/* Register an intrinsic measure callback (Text, Image, etc.) for a node. */
ns_result_t ns_layout_mason_set_measure_fn(
  ns_layout_mason_t *engine,
  ns_node_id_t node_id,
  ns_mason_measure_fn measure_fn,
  void *measure_ctx
);

#ifdef __cplusplus
}
#endif

#endif /* NS_LAYOUT_MASON_H */
