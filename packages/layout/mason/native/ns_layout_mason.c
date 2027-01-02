/*
 * @ns-experiment/layout-mason — C11 MasonKit (`mason-core`) adapter implementing
 * `ns_layout_vtable_t` from `native/kernel/include/ns_kernel.h`.
 *
 * Define `NS_HAS_MASON_C` when linking against `libmason_c` (`mason_native.h`)
 * to forward all node/style/layout operations directly into Mason's flat CoW
 * style buffer and Taffy flexbox engine. When `NS_HAS_MASON_C` is not defined,
 * this file compiles cleanly as a standalone C11 layout adapter with a built-in
 * lightweight style/rect store for headless verification.
 */

#include "ns_layout_mason.h"

#include <stdbool.h>
#include <stdlib.h>
#include <string.h>

#ifdef NS_HAS_MASON_C
/* Forward declarations matching `mason_native.h` (crates/mason-c). */
struct CMason;
struct CMasonNode;

extern struct CMason *mason_init_with_capacity(uintptr_t capacity);
extern void mason_release(struct CMason *mason);
extern struct CMasonNode *mason_node_new_node(struct CMason *mason, bool anonymous);
extern struct CMasonNode *mason_node_new_text_node(struct CMason *mason, bool anonymous);
extern struct CMasonNode *mason_node_new_image_node(struct CMason *mason);
extern void mason_node_destroy(struct CMasonNode *node);
extern void mason_node_add_child(struct CMason *mason, struct CMasonNode *node,
                                 struct CMasonNode *child);
extern void mason_node_add_child_at(struct CMason *mason, struct CMasonNode *node,
                                    struct CMasonNode *child, uintptr_t index);
extern struct CMasonNode *mason_node_remove_child(struct CMason *mason, struct CMasonNode *node,
                                                  struct CMasonNode *child);
extern uint8_t *mason_style_prepare_mut_ptr(struct CMason *mason, struct CMasonNode *node);
extern void mason_node_compute_wh(struct CMason *mason, struct CMasonNode *node,
                                  float width, float height);
extern void *mason_node_layout(struct CMason *mason, struct CMasonNode *node,
                               void *(*layout)(const float *, uintptr_t));
extern void mason_node_mark_dirty(struct CMason *mason, struct CMasonNode *node);
#endif

/* MasonKit packed CoW style buffer byte offsets (matching `style-keys.schema`). */
enum {
  MASON_KEY_DISPLAY            = 0,
  MASON_KEY_POSITION           = 1,
  MASON_KEY_FLEX_DIRECTION     = 3,
  MASON_KEY_FLEX_WRAP          = 4,
  MASON_KEY_ALIGN_ITEMS        = 7,
  MASON_KEY_ALIGN_SELF         = 8,
  MASON_KEY_JUSTIFY_CONTENT    = 12,
  MASON_KEY_INSET_LEFT_TYPE    = 13,
  MASON_KEY_INSET_LEFT_VALUE   = 17,
  MASON_KEY_MARGIN_LEFT_TYPE   = 33,
  MASON_KEY_MARGIN_LEFT_VALUE  = 37,
  MASON_KEY_PADDING_LEFT_TYPE  = 53,
  MASON_KEY_PADDING_LEFT_VALUE = 57,
  MASON_KEY_BORDER_LEFT_TYPE   = 73,
  MASON_KEY_BORDER_LEFT_VALUE  = 77,
  MASON_KEY_FLEX_GROW          = 93,
  MASON_KEY_FLEX_SHRINK        = 97,
  MASON_KEY_FLEX_BASIS_TYPE    = 101,
  MASON_KEY_FLEX_BASIS_VALUE   = 102,
  MASON_KEY_WIDTH_TYPE         = 106,
  MASON_KEY_HEIGHT_TYPE        = 107,
  MASON_KEY_WIDTH_VALUE        = 108,
  MASON_KEY_HEIGHT_VALUE       = 112,
  MASON_KEY_MIN_WIDTH_TYPE     = 116,
  MASON_KEY_MIN_HEIGHT_TYPE    = 117,
  MASON_KEY_MIN_WIDTH_VALUE    = 118,
  MASON_KEY_MIN_HEIGHT_VALUE   = 122,
  MASON_KEY_MAX_WIDTH_TYPE     = 126,
  MASON_KEY_MAX_HEIGHT_TYPE    = 127,
  MASON_KEY_MAX_WIDTH_VALUE    = 128,
  MASON_KEY_MAX_HEIGHT_VALUE   = 132,
  MASON_KEY_GAP_ROW_TYPE       = 136,
  MASON_KEY_GAP_COLUMN_TYPE    = 137,
  MASON_KEY_GAP_ROW_VALUE      = 138,
  MASON_KEY_GAP_COLUMN_VALUE   = 142
};

typedef struct ns_mason_slot {
  bool alive;
  uint8_t widget_opcode;
#ifdef NS_HAS_MASON_C
  struct CMasonNode *mason_node;
#endif
  ns_mason_measure_fn measure_fn;
  void *measure_ctx;
  ns_rect_t rect;
} ns_mason_slot_t;

struct ns_layout_mason {
#ifdef NS_HAS_MASON_C
  struct CMason *mason;
#endif
  ns_mason_slot_t *slots;
  uint32_t capacity;
};

static inline void ns_write_f32_le(uint8_t *buf, size_t offset, float value) {
  memcpy(buf + offset, &value, sizeof(float));
}

static uint8_t ns_map_display(int32_t value) {
  switch (value) {
    case 2:  return (uint8_t)NS_MASON_DISPLAY_NONE;
    case 1:  return (uint8_t)NS_MASON_DISPLAY_BLOCK;
    default: return (uint8_t)NS_MASON_DISPLAY_FLEX;
  }
}

static int8_t ns_map_justify(int32_t value) {
  switch (value) {
    case 1:  return (int8_t)NS_MASON_JUSTIFY_FLEX_END;
    case 2:  return (int8_t)NS_MASON_JUSTIFY_CENTER;
    case 3:  return (int8_t)NS_MASON_JUSTIFY_SPACE_BETWEEN;
    case 4:  return (int8_t)NS_MASON_JUSTIFY_SPACE_AROUND;
    case 5:  return (int8_t)NS_MASON_JUSTIFY_SPACE_EVENLY;
    default: return (int8_t)NS_MASON_JUSTIFY_FLEX_START;
  }
}

static int8_t ns_map_align_items(int32_t value) {
  switch (value) {
    case 1:  return (int8_t)NS_MASON_ALIGN_FLEX_START;
    case 2:  return (int8_t)NS_MASON_ALIGN_FLEX_END;
    case 3:  return (int8_t)NS_MASON_ALIGN_CENTER;
    case 4:  return (int8_t)NS_MASON_ALIGN_BASELINE;
    default: return (int8_t)NS_MASON_ALIGN_STRETCH;
  }
}

static bool ns_ensure_slot(ns_layout_mason_t *engine, ns_node_id_t node_id) {
  if (node_id == NS_NODE_ID_NULL) {
    return false;
  }
  if (node_id < engine->capacity) {
    return true;
  }
  uint32_t new_cap = engine->capacity == 0u ? 64u : engine->capacity;
  while (new_cap <= node_id) {
    new_cap *= 2u;
  }
  ns_mason_slot_t *grown =
    (ns_mason_slot_t *)realloc(engine->slots, (size_t)new_cap * sizeof(ns_mason_slot_t));
  if (grown == NULL) {
    return false;
  }
  memset(grown + engine->capacity, 0,
         (size_t)(new_cap - engine->capacity) * sizeof(ns_mason_slot_t));
  engine->slots = grown;
  engine->capacity = new_cap;
  return true;
}

static ns_mason_slot_t *ns_get_slot(ns_layout_mason_t *engine, ns_node_id_t node_id) {
  if (engine == NULL || node_id == NS_NODE_ID_NULL || node_id >= engine->capacity) {
    return NULL;
  }
  ns_mason_slot_t *slot = &engine->slots[node_id];
  return slot->alive ? slot : NULL;
}

static void ns_mason_create_node(void *ctx, ns_node_id_t node_id, uint8_t widget_opcode) {
  ns_layout_mason_t *engine = (ns_layout_mason_t *)ctx;
  if (engine == NULL || !ns_ensure_slot(engine, node_id)) {
    return;
  }
  ns_mason_slot_t *slot = &engine->slots[node_id];
  memset(slot, 0, sizeof(*slot));
  slot->alive = true;
  slot->widget_opcode = widget_opcode;

#ifdef NS_HAS_MASON_C
  if (widget_opcode == NS_OP_WIDGET_TEXT) {
    slot->mason_node = mason_node_new_text_node(engine->mason, false);
  } else if (widget_opcode == NS_OP_WIDGET_IMAGE) {
    slot->mason_node = mason_node_new_image_node(engine->mason);
  } else {
    slot->mason_node = mason_node_new_node(engine->mason, false);
  }
#endif
}

static void ns_mason_destroy_node(void *ctx, ns_node_id_t node_id) {
  ns_layout_mason_t *engine = (ns_layout_mason_t *)ctx;
  ns_mason_slot_t *slot = ns_get_slot(engine, node_id);
  if (slot == NULL) {
    return;
  }
#ifdef NS_HAS_MASON_C
  if (slot->mason_node != NULL) {
    mason_node_destroy(slot->mason_node);
    slot->mason_node = NULL;
  }
#endif
  slot->alive = false;
  slot->measure_fn = NULL;
  slot->measure_ctx = NULL;
}

static void ns_mason_add_child(void *ctx, ns_node_id_t parent_id, ns_node_id_t child_id) {
  ns_layout_mason_t *engine = (ns_layout_mason_t *)ctx;
  ns_mason_slot_t *parent = ns_get_slot(engine, parent_id);
  ns_mason_slot_t *child = ns_get_slot(engine, child_id);
  if (parent == NULL || child == NULL) {
    return;
  }
#ifdef NS_HAS_MASON_C
  if (parent->mason_node != NULL && child->mason_node != NULL) {
    mason_node_add_child(engine->mason, parent->mason_node, child->mason_node);
  }
#else
  (void)parent;
  (void)child;
#endif
}

static void ns_mason_insert_child(void *ctx, ns_node_id_t parent_id,
                                  ns_node_id_t child_id, uint32_t index) {
  ns_layout_mason_t *engine = (ns_layout_mason_t *)ctx;
  ns_mason_slot_t *parent = ns_get_slot(engine, parent_id);
  ns_mason_slot_t *child = ns_get_slot(engine, child_id);
  if (parent == NULL || child == NULL) {
    return;
  }
#ifdef NS_HAS_MASON_C
  if (parent->mason_node != NULL && child->mason_node != NULL) {
    mason_node_add_child_at(engine->mason, parent->mason_node, child->mason_node, (uintptr_t)index);
  }
#else
  (void)index;
#endif
}

static void ns_mason_remove_child(void *ctx, ns_node_id_t parent_id, ns_node_id_t child_id) {
  ns_layout_mason_t *engine = (ns_layout_mason_t *)ctx;
  ns_mason_slot_t *parent = ns_get_slot(engine, parent_id);
  ns_mason_slot_t *child = ns_get_slot(engine, child_id);
  if (parent == NULL || child == NULL) {
    return;
  }
#ifdef NS_HAS_MASON_C
  if (parent->mason_node != NULL && child->mason_node != NULL) {
    (void)mason_node_remove_child(engine->mason, parent->mason_node, child->mason_node);
  }
#endif
}

static void ns_mason_set_style_f32(void *ctx, ns_node_id_t node_id, uint16_t prop_id,
                                   float value, uint32_t unit) {
  ns_layout_mason_t *engine = (ns_layout_mason_t *)ctx;
  ns_mason_slot_t *slot = ns_get_slot(engine, node_id);
  if (slot == NULL) {
    return;
  }
#ifdef NS_HAS_MASON_C
  if (slot->mason_node == NULL) {
    return;
  }
  uint8_t *buf = mason_style_prepare_mut_ptr(engine->mason, slot->mason_node);
  if (buf == NULL) {
    return;
  }
  uint8_t dim_type = (uint8_t)(unit & 0xFFu);
  switch ((ns_style_prop_t)prop_id) {
    case NS_STYLE_WIDTH:
      buf[MASON_KEY_WIDTH_TYPE] = dim_type;
      ns_write_f32_le(buf, MASON_KEY_WIDTH_VALUE, value);
      break;
    case NS_STYLE_HEIGHT:
      buf[MASON_KEY_HEIGHT_TYPE] = dim_type;
      ns_write_f32_le(buf, MASON_KEY_HEIGHT_VALUE, value);
      break;
    case NS_STYLE_MIN_WIDTH:
      buf[MASON_KEY_MIN_WIDTH_TYPE] = dim_type;
      ns_write_f32_le(buf, MASON_KEY_MIN_WIDTH_VALUE, value);
      break;
    case NS_STYLE_MIN_HEIGHT:
      buf[MASON_KEY_MIN_HEIGHT_TYPE] = dim_type;
      ns_write_f32_le(buf, MASON_KEY_MIN_HEIGHT_VALUE, value);
      break;
    case NS_STYLE_MAX_WIDTH:
      buf[MASON_KEY_MAX_WIDTH_TYPE] = dim_type;
      ns_write_f32_le(buf, MASON_KEY_MAX_WIDTH_VALUE, value);
      break;
    case NS_STYLE_MAX_HEIGHT:
      buf[MASON_KEY_MAX_HEIGHT_TYPE] = dim_type;
      ns_write_f32_le(buf, MASON_KEY_MAX_HEIGHT_VALUE, value);
      break;
    case NS_STYLE_FLEX_GROW:
      ns_write_f32_le(buf, MASON_KEY_FLEX_GROW, value);
      break;
    case NS_STYLE_FLEX_SHRINK:
      ns_write_f32_le(buf, MASON_KEY_FLEX_SHRINK, value);
      break;
    case NS_STYLE_FLEX_BASIS:
      buf[MASON_KEY_FLEX_BASIS_TYPE] = dim_type;
      ns_write_f32_le(buf, MASON_KEY_FLEX_BASIS_VALUE, value);
      break;
    case NS_STYLE_GAP:
      buf[MASON_KEY_GAP_ROW_TYPE] = dim_type;
      buf[MASON_KEY_GAP_COLUMN_TYPE] = dim_type;
      ns_write_f32_le(buf, MASON_KEY_GAP_ROW_VALUE, value);
      ns_write_f32_le(buf, MASON_KEY_GAP_COLUMN_VALUE, value);
      break;
    case NS_STYLE_ROW_GAP:
      buf[MASON_KEY_GAP_ROW_TYPE] = dim_type;
      ns_write_f32_le(buf, MASON_KEY_GAP_ROW_VALUE, value);
      break;
    case NS_STYLE_COLUMN_GAP:
      buf[MASON_KEY_GAP_COLUMN_TYPE] = dim_type;
      ns_write_f32_le(buf, MASON_KEY_GAP_COLUMN_VALUE, value);
      break;
    default:
      break;
  }
  mason_node_mark_dirty(engine->mason, slot->mason_node);
#else
  (void)unit;
  if (prop_id == NS_STYLE_WIDTH) {
    slot->rect.width = value;
  } else if (prop_id == NS_STYLE_HEIGHT) {
    slot->rect.height = value;
  }
#endif
}

static void ns_mason_set_style_i32(void *ctx, ns_node_id_t node_id,
                                   uint16_t prop_id, int32_t value) {
  ns_layout_mason_t *engine = (ns_layout_mason_t *)ctx;
  ns_mason_slot_t *slot = ns_get_slot(engine, node_id);
  if (slot == NULL) {
    return;
  }
#ifdef NS_HAS_MASON_C
  if (slot->mason_node == NULL) {
    return;
  }
  uint8_t *buf = mason_style_prepare_mut_ptr(engine->mason, slot->mason_node);
  if (buf == NULL) {
    return;
  }
  switch ((ns_style_prop_t)prop_id) {
    case NS_STYLE_DISPLAY:
      buf[MASON_KEY_DISPLAY] = ns_map_display(value);
      break;
    case NS_STYLE_POSITION_TYPE:
      buf[MASON_KEY_POSITION] = (uint8_t)(value == 1 ? 2u : 1u);
      break;
    case NS_STYLE_FLEX_DIRECTION:
      buf[MASON_KEY_FLEX_DIRECTION] = (uint8_t)(value & 0x03);
      break;
    case NS_STYLE_FLEX_WRAP:
      buf[MASON_KEY_FLEX_WRAP] = (uint8_t)(value & 0x03);
      break;
    case NS_STYLE_JUSTIFY_CONTENT:
      buf[MASON_KEY_JUSTIFY_CONTENT] = (uint8_t)ns_map_justify(value);
      break;
    case NS_STYLE_ALIGN_ITEMS:
      buf[MASON_KEY_ALIGN_ITEMS] = (uint8_t)ns_map_align_items(value);
      break;
    case NS_STYLE_ALIGN_SELF:
      buf[MASON_KEY_ALIGN_SELF] =
        value == 0 ? (uint8_t)NS_MASON_ALIGN_NORMAL : (uint8_t)ns_map_align_items(value - 1);
      break;
    default:
      break;
  }
  mason_node_mark_dirty(engine->mason, slot->mason_node);
#else
  (void)prop_id;
  (void)value;
  (void)ns_map_display;
  (void)ns_map_justify;
  (void)ns_map_align_items;
  (void)ns_write_f32_le;
#endif
}

static void ns_mason_set_style_edges_f32(void *ctx, ns_node_id_t node_id, uint16_t prop_id,
                                         float value, uint32_t edge_mask) {
  ns_layout_mason_t *engine = (ns_layout_mason_t *)ctx;
  ns_mason_slot_t *slot = ns_get_slot(engine, node_id);
  if (slot == NULL) {
    return;
  }
#ifdef NS_HAS_MASON_C
  if (slot->mason_node == NULL) {
    return;
  }
  uint8_t *buf = mason_style_prepare_mut_ptr(engine->mason, slot->mason_node);
  if (buf == NULL) {
    return;
  }
  size_t type_base = 0u;
  size_t val_base = 0u;
  switch ((ns_style_prop_t)prop_id) {
    case NS_STYLE_INSET:
      type_base = MASON_KEY_INSET_LEFT_TYPE;
      val_base = MASON_KEY_INSET_LEFT_VALUE;
      break;
    case NS_STYLE_MARGIN:
      type_base = MASON_KEY_MARGIN_LEFT_TYPE;
      val_base = MASON_KEY_MARGIN_LEFT_VALUE;
      break;
    case NS_STYLE_PADDING:
      type_base = MASON_KEY_PADDING_LEFT_TYPE;
      val_base = MASON_KEY_PADDING_LEFT_VALUE;
      break;
    case NS_STYLE_BORDER:
      type_base = MASON_KEY_BORDER_LEFT_TYPE;
      val_base = MASON_KEY_BORDER_LEFT_VALUE;
      break;
    default:
      return;
  }
  /* Order in Mason style buffer: left (0), right (1), top (2), bottom (3). */
  if ((edge_mask & NS_EDGE_LEFT) != 0u) {
    buf[type_base + 0u] = (uint8_t)NS_UNIT_POINTS;
    ns_write_f32_le(buf, val_base + 0u, value);
  }
  if ((edge_mask & NS_EDGE_RIGHT) != 0u) {
    buf[type_base + 1u] = (uint8_t)NS_UNIT_POINTS;
    ns_write_f32_le(buf, val_base + 4u, value);
  }
  if ((edge_mask & NS_EDGE_TOP) != 0u) {
    buf[type_base + 2u] = (uint8_t)NS_UNIT_POINTS;
    ns_write_f32_le(buf, val_base + 8u, value);
  }
  if ((edge_mask & NS_EDGE_BOTTOM) != 0u) {
    buf[type_base + 3u] = (uint8_t)NS_UNIT_POINTS;
    ns_write_f32_le(buf, val_base + 12u, value);
  }
  mason_node_mark_dirty(engine->mason, slot->mason_node);
#else
  (void)prop_id;
  (void)value;
  (void)edge_mask;
#endif
}

static void ns_mason_reset_style(void *ctx, ns_node_id_t node_id) {
  ns_layout_mason_t *engine = (ns_layout_mason_t *)ctx;
  ns_mason_slot_t *slot = ns_get_slot(engine, node_id);
  if (slot == NULL) {
    return;
  }
  slot->rect.x = 0.0f;
  slot->rect.y = 0.0f;
  slot->rect.width = 0.0f;
  slot->rect.height = 0.0f;
}

static void ns_mason_compute_layout(void *ctx, ns_node_id_t root_id,
                                    float available_width, float available_height) {
  ns_layout_mason_t *engine = (ns_layout_mason_t *)ctx;
  ns_mason_slot_t *root = ns_get_slot(engine, root_id);
  if (root == NULL) {
    return;
  }
#ifdef NS_HAS_MASON_C
  if (root->mason_node != NULL) {
    mason_node_compute_wh(engine->mason, root->mason_node, available_width, available_height);
  }
#else
  if (root->rect.width <= 0.0f) {
    root->rect.width = available_width;
  }
  if (root->rect.height <= 0.0f) {
    root->rect.height = available_height;
  }
#endif
}

static ns_result_t ns_mason_get_rect(void *ctx, ns_node_id_t node_id, ns_rect_t *out_rect) {
  ns_layout_mason_t *engine = (ns_layout_mason_t *)ctx;
  if (out_rect == NULL) {
    return NS_ERR_INVALID_ARG;
  }
  ns_mason_slot_t *slot = ns_get_slot(engine, node_id);
  if (slot == NULL) {
    out_rect->x = 0.0f;
    out_rect->y = 0.0f;
    out_rect->width = 0.0f;
    out_rect->height = 0.0f;
    return NS_ERR_NOT_FOUND;
  }
  *out_rect = slot->rect;
  return NS_OK;
}

static const ns_layout_vtable_t g_mason_vtable = {
  ns_mason_create_node,
  ns_mason_destroy_node,
  ns_mason_add_child,
  ns_mason_insert_child,
  ns_mason_remove_child,
  ns_mason_set_style_f32,
  ns_mason_set_style_i32,
  ns_mason_set_style_edges_f32,
  ns_mason_reset_style,
  ns_mason_compute_layout,
  ns_mason_get_rect
};

ns_layout_mason_t *ns_layout_mason_create(uint32_t initial_capacity) {
  uint32_t cap = initial_capacity < 64u ? 64u : initial_capacity;
  ns_layout_mason_t *engine = (ns_layout_mason_t *)calloc(1u, sizeof(ns_layout_mason_t));
  if (engine == NULL) {
    return NULL;
  }
  engine->slots = (ns_mason_slot_t *)calloc((size_t)cap, sizeof(ns_mason_slot_t));
  if (engine->slots == NULL) {
    free(engine);
    return NULL;
  }
  engine->capacity = cap;
#ifdef NS_HAS_MASON_C
  engine->mason = mason_init_with_capacity((uintptr_t)cap);
  if (engine->mason == NULL) {
    free(engine->slots);
    free(engine);
    return NULL;
  }
#endif
  return engine;
}

void ns_layout_mason_destroy(ns_layout_mason_t *engine) {
  if (engine == NULL) {
    return;
  }
#ifdef NS_HAS_MASON_C
  for (uint32_t i = 1u; i < engine->capacity; ++i) {
    if (engine->slots[i].alive && engine->slots[i].mason_node != NULL) {
      mason_node_destroy(engine->slots[i].mason_node);
      engine->slots[i].mason_node = NULL;
    }
  }
  if (engine->mason != NULL) {
    mason_release(engine->mason);
    engine->mason = NULL;
  }
#endif
  free(engine->slots);
  free(engine);
}

const ns_layout_vtable_t *ns_layout_mason_vtable(void) {
  return &g_mason_vtable;
}

ns_result_t ns_layout_mason_set_measure_fn(
  ns_layout_mason_t *engine,
  ns_node_id_t node_id,
  ns_mason_measure_fn measure_fn,
  void *measure_ctx
) {
  ns_mason_slot_t *slot = ns_get_slot(engine, node_id);
  if (slot == NULL) {
    return NS_ERR_NOT_FOUND;
  }
  slot->measure_fn = measure_fn;
  slot->measure_ctx = measure_ctx;
  return NS_OK;
}
