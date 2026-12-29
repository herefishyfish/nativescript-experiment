#ifndef NS_KERNEL_H
#define NS_KERNEL_H

#include <stddef.h>
#include <stdint.h>
#include <string.h>

#include "ns_atomic.h"

#ifdef __cplusplus
extern "C" {
#endif

#define NS_KERNEL_ABI_MAJOR 0u
#define NS_KERNEL_ABI_MINOR 1u
#define NS_KERNEL_ABI_PATCH 0u

#define NS_CMD_RING_MAGIC        0x4E534B31u /* "NSK1" */
#define NS_CMD_RING_VERSION      1u
#define NS_CMD_RING_HEADER_BYTES 64u
#define NS_CMD_SLOT_BYTES        16u
#define NS_WIDGET_OPCODE_COUNT   96u /* 0xA0 .. 0xFF inclusive */

#define NS_ANIM_PROGRAM_MAGIC    0x4E534131u /* "NSA1" */
#define NS_ANIM_PROGRAM_VERSION  1u

typedef uint32_t ns_node_id_t;

enum {
  NS_NODE_ID_NULL = 0u
};

/*
 * Partitioned opcode ranges for swappable subsystems:
 *   0x00 - 0x1F : Kernel (node lifecycle, tree topology, flush)
 *   0x20 - 0x5F : Layout (swappable layout vtable, e.g. MasonKit)
 *   0x60 - 0x9F : Host / Views (platform view host vtable)
 *   0xA0 - 0xFF : Widgets / Plugins (registered widget vtables)
 */
typedef enum ns_opcode_range {
  NS_OPCODE_KERNEL_MIN = 0x00,
  NS_OPCODE_KERNEL_MAX = 0x1F,
  NS_OPCODE_LAYOUT_MIN = 0x20,
  NS_OPCODE_LAYOUT_MAX = 0x5F,
  NS_OPCODE_HOST_MIN   = 0x60,
  NS_OPCODE_HOST_MAX   = 0x9F,
  NS_OPCODE_WIDGET_MIN = 0xA0,
  NS_OPCODE_WIDGET_MAX = 0xFF
} ns_opcode_range_t;

typedef enum ns_subsystem_kind {
  NS_SUBSYSTEM_KERNEL = 0,
  NS_SUBSYSTEM_LAYOUT = 1,
  NS_SUBSYSTEM_HOST   = 2,
  NS_SUBSYSTEM_WIDGET = 3
} ns_subsystem_kind_t;

typedef enum ns_result {
  NS_OK                 = 0,
  NS_ERR_INVALID_ARG    = -1,
  NS_ERR_OUT_OF_MEMORY  = -2,
  NS_ERR_NOT_FOUND      = -3,
  NS_ERR_RING_FULL      = -4,
  NS_ERR_SLAB_FULL      = -5,
  NS_ERR_INVALID_RING   = -6,
  NS_ERR_CYCLE          = -7,
  NS_ERR_ALREADY_EXISTS = -8,
  NS_ERR_BAD_OPCODE     = -9
} ns_result_t;

typedef enum ns_opcode {
  /* Kernel opcodes: 0x00 - 0x1F */
  NS_OP_NOOP                 = 0x00,
  NS_OP_CREATE_NODE          = 0x01,
  NS_OP_DESTROY_NODE         = 0x02,
  NS_OP_APPEND_CHILD         = 0x03,
  NS_OP_INSERT_BEFORE        = 0x04,
  NS_OP_REMOVE_CHILD         = 0x05,
  NS_OP_SET_ROOT             = 0x06,
  NS_OP_MARK_DIRTY           = 0x07,
  NS_OP_COMPUTE_LAYOUT       = 0x08,
  NS_OP_CREATE_DYNAMIC       = 0x09,

  /* Layout opcodes: 0x20 - 0x5F */
  NS_OP_LAYOUT_SET_F32       = 0x20,
  NS_OP_LAYOUT_SET_I32       = 0x21,
  NS_OP_LAYOUT_SET_EDGES_F32 = 0x22,
  NS_OP_LAYOUT_RESET_STYLE   = 0x23,
  /* UTF-8 string layout property (prop_id = ns_style_prop_t, slab = UTF-8 string). */
  NS_OP_LAYOUT_SET_STR       = 0x24,
  /* Full CSS declaration block (prop_id = 0, slab = UTF-8 CSS declarations). */
  NS_OP_APPLY_CSS_BLOCK      = 0x25,

  /* Host opcodes: 0x60 - 0x9F */
  NS_OP_HOST_SET_BG_COLOR    = 0x60,
  NS_OP_HOST_SET_OPACITY     = 0x61,
  NS_OP_HOST_SET_VISIBILITY  = 0x62,
  NS_OP_HOST_SET_CLIP        = 0x63,
  NS_OP_HOST_SET_A11Y_I32    = 0x64,
  NS_OP_HOST_SET_A11Y_STR    = 0x65,
  /* arg0 = platform handle of a native view created outside the kernel (0 releases it). */
  NS_OP_HOST_ADOPT_VIEW      = 0x66,
  /* prop_id = ns_transform_prop_t, arg0 = f32 bits, arg1 = unit */
  NS_OP_HOST_SET_TRANSFORM   = 0x67,
  /* prop_id = ns_anim_kind_t, slab = binary "NSA1" animation program */
  NS_OP_HOST_ANIM_SUBMIT     = 0x68,
  /* prop_id = ns_anim_control_t, arg0 = anim_id, arg1 = control payload */
  NS_OP_HOST_ANIM_CONTROL    = 0x69,

  /* Built-in widget opcodes: 0xA0 - 0xFF */
  NS_OP_WIDGET_VIEW               = 0xA0,
  NS_OP_WIDGET_TEXT               = 0xA1,
  NS_OP_WIDGET_IMAGE              = 0xA2,
  NS_OP_WIDGET_SCROLL             = 0xA3,
  NS_OP_WIDGET_INPUT              = 0xA4,
  NS_OP_WIDGET_BUTTON             = 0xAA,
  NS_OP_WIDGET_SWITCH             = 0xAB,
  NS_OP_WIDGET_SLIDER             = 0xAC,
  NS_OP_WIDGET_PROGRESS           = 0xAD,
  NS_OP_WIDGET_ACTIVITY_INDICATOR = 0xAE,
  /* Dynamic wire widget dispatch (16-bit prop_id = 1..65535) */
  NS_OP_WIDGET_DYNAMIC            = 0xFF
} ns_opcode_t;

/*
 * Canonical layout style property IDs (word0.prop_id for 0x20..0x24):
 *    1..33 -> Core flexbox/box style props
 *   40..59 -> Extended mobile/desktop compat layout props
 *   60..88 -> Extended CSS Grid & Web layout props (aligned 1-to-1 with ns_mason_v2.h)
 */
typedef enum ns_style_prop {
  /* Core enum / i32 properties (NS_OP_LAYOUT_SET_I32) */
  NS_STYLE_PROP_DISPLAY              = 1,
  NS_STYLE_PROP_FLEX_DIRECTION       = 2,
  NS_STYLE_PROP_FLEX_WRAP            = 3,
  NS_STYLE_PROP_JUSTIFY_CONTENT      = 4,
  NS_STYLE_PROP_ALIGN_ITEMS          = 5,
  NS_STYLE_PROP_ALIGN_SELF           = 6,
  NS_STYLE_PROP_POSITION_TYPE        = 7,

  /* Core scalar / dimension f32 properties (NS_OP_LAYOUT_SET_F32) */
  NS_STYLE_PROP_WIDTH                = 10,
  NS_STYLE_PROP_HEIGHT               = 11,
  NS_STYLE_PROP_MIN_WIDTH            = 12,
  NS_STYLE_PROP_MIN_HEIGHT           = 13,
  NS_STYLE_PROP_MAX_WIDTH            = 14,
  NS_STYLE_PROP_MAX_HEIGHT           = 15,
  NS_STYLE_PROP_FLEX_GROW            = 16,
  NS_STYLE_PROP_FLEX_SHRINK          = 17,
  NS_STYLE_PROP_FLEX_BASIS           = 18,
  NS_STYLE_PROP_GAP                  = 19,
  NS_STYLE_PROP_ROW_GAP              = 20,
  NS_STYLE_PROP_COLUMN_GAP           = 21,
  NS_STYLE_PROP_ASPECT_RATIO         = 22,

  /* Core edge f32 properties (NS_OP_LAYOUT_SET_EDGES_F32) */
  NS_STYLE_PROP_MARGIN               = 30,
  NS_STYLE_PROP_PADDING              = 31,
  NS_STYLE_PROP_BORDER               = 32,
  NS_STYLE_PROP_INSET                = 33,

  /* Extended compat / desktop f32 layout properties (40..43) */
  NS_STYLE_PROP_ABS_LEFT             = 40,
  NS_STYLE_PROP_ABS_TOP              = 41,
  NS_STYLE_PROP_WRAP_ITEM_WIDTH      = 42,
  NS_STYLE_PROP_WRAP_ITEM_HEIGHT     = 43,

  /* Extended compat / desktop i32 layout properties (50..59) */
  NS_STYLE_PROP_HORIZONTAL_ALIGNMENT = 50,
  NS_STYLE_PROP_VERTICAL_ALIGNMENT   = 51,
  NS_STYLE_PROP_ORIENTATION          = 52,
  NS_STYLE_PROP_GRID_ROW             = 53,
  NS_STYLE_PROP_GRID_COL             = 54,
  NS_STYLE_PROP_GRID_ROW_SPAN        = 55,
  NS_STYLE_PROP_GRID_COL_SPAN        = 56,
  NS_STYLE_PROP_DOCK                 = 57,
  NS_STYLE_PROP_STRETCH_LAST_CHILD   = 58,
  NS_STYLE_PROP_FLEX_ORDER           = 59,

  /* Extended CSS Grid & Web layout properties (60..81) */
  NS_STYLE_PROP_GRID_TEMPLATE_COLS   = 60,
  NS_STYLE_PROP_GRID_TEMPLATE_ROWS   = 61,
  NS_STYLE_PROP_GRID_AUTO_FLOW       = 62,
  NS_STYLE_PROP_GRID_AUTO_COLS       = 63,
  NS_STYLE_PROP_GRID_AUTO_ROWS       = 64,
  NS_STYLE_PROP_GRID_COL_START       = 65,
  NS_STYLE_PROP_GRID_COL_END         = 66,
  NS_STYLE_PROP_GRID_ROW_START       = 67,
  NS_STYLE_PROP_GRID_ROW_END         = 68,
  NS_STYLE_PROP_GRID_COLUMN          = 69,
  NS_STYLE_PROP_GRID_ROW_SHORTHAND   = 70,
  NS_STYLE_PROP_ALIGN_CONTENT        = 71,
  NS_STYLE_PROP_JUSTIFY_ITEMS        = 72,
  NS_STYLE_PROP_JUSTIFY_SELF         = 73,
  NS_STYLE_PROP_OVERFLOW_X           = 74,
  NS_STYLE_PROP_OVERFLOW_Y           = 75,
  NS_STYLE_PROP_LAYOUT_MODE          = 76,
  NS_STYLE_PROP_IS_LAYOUT_ONLY       = 77,
  NS_STYLE_PROP_BOX_SIZING           = 78,
  NS_STYLE_PROP_SCROLLBAR_WIDTH      = 79,
  NS_STYLE_PROP_GRID_COL_SPAN_EXACT  = 80,
  NS_STYLE_PROP_GRID_ROW_SPAN_EXACT  = 81,

  /* Extended CSS v2.1.0 layout properties (82..88) */
  NS_STYLE_PROP_GRID_TEMPLATE_AREAS  = 82,
  NS_STYLE_PROP_GRID_AREA            = 83,
  NS_STYLE_PROP_DIRECTION            = 84,
  NS_STYLE_PROP_WRITING_MODE         = 85,
  NS_STYLE_PROP_Z_INDEX              = 86,
  NS_STYLE_PROP_FLOAT                = 87,
  NS_STYLE_PROP_CLEAR                = 88
} ns_style_prop_t;

typedef enum ns_cmd_flag {
  NS_CMD_FLAG_NONE         = 0x00,
  NS_CMD_FLAG_SLAB_PAYLOAD = 0x01
} ns_cmd_flag_t;

typedef enum ns_ring_flag {
  NS_RING_FLAG_NONE          = 0x00,
  NS_RING_FLAG_OVERFLOW      = 0x01,
  NS_RING_FLAG_SLAB_OVERFLOW = 0x02
} ns_ring_flag_t;

typedef enum ns_dirty_flag {
  NS_DIRTY_NONE   = 0x00,
  NS_DIRTY_TREE   = 0x01,
  NS_DIRTY_LAYOUT = 0x02,
  NS_DIRTY_HOST   = 0x04,
  NS_DIRTY_WIDGET = 0x08,
  NS_DIRTY_ALL    = 0x0F
} ns_dirty_flag_t;

typedef enum ns_a11y_prop {
  /* Numeric props sent via NS_OP_HOST_SET_A11Y_I32 */
  NS_A11Y_PROP_ENABLED     = 1,
  NS_A11Y_PROP_HIDDEN      = 2,
  NS_A11Y_PROP_ROLE        = 3,
  NS_A11Y_PROP_STATE       = 4,
  NS_A11Y_PROP_LIVE_REGION = 5,
  NS_A11Y_PROP_HEADING     = 6,

  /* UTF-8 string props sent via NS_OP_HOST_SET_A11Y_STR (slab payload) */
  NS_A11Y_PROP_LABEL       = 10,
  NS_A11Y_PROP_HINT        = 11,
  NS_A11Y_PROP_VALUE       = 12,
  NS_A11Y_PROP_IDENTIFIER  = 13
} ns_a11y_prop_t;

typedef enum ns_host_visibility {
  NS_VISIBILITY_VISIBLE   = 0,
  NS_VISIBILITY_HIDDEN    = 1,
  NS_VISIBILITY_COLLAPSED = 2
} ns_host_visibility_t;

typedef enum ns_transform_prop {
  NS_TRANSFORM_TRANSLATE_X = 1,
  NS_TRANSFORM_TRANSLATE_Y = 2,
  NS_TRANSFORM_SCALE_X     = 3,
  NS_TRANSFORM_SCALE_Y     = 4,
  NS_TRANSFORM_ROTATE      = 5,
  NS_TRANSFORM_ROTATE_X    = 6,
  NS_TRANSFORM_ROTATE_Y    = 7,
  NS_TRANSFORM_ORIGIN_X    = 8,
  NS_TRANSFORM_ORIGIN_Y    = 9,
  NS_TRANSFORM_RESET       = 10
} ns_transform_prop_t;

typedef enum ns_anim_kind {
  NS_ANIM_KIND_TIMING         = 1,
  NS_ANIM_KIND_SPRING         = 2,
  NS_ANIM_KIND_KEYFRAMES      = 3,
  NS_ANIM_KIND_SHARED_ELEMENT = 4
} ns_anim_kind_t;

typedef enum ns_anim_control {
  NS_ANIM_CTRL_CANCEL            = 1,
  NS_ANIM_CTRL_PAUSE             = 2,
  NS_ANIM_CTRL_RESUME            = 3,
  NS_ANIM_CTRL_FINISH            = 4,
  NS_ANIM_CTRL_SEEK              = 5,
  NS_ANIM_CTRL_CANCEL_NODE       = 6,
  NS_ANIM_CTRL_SET_PLAYBACK_RATE = 7
} ns_anim_control_t;

typedef enum ns_anim_track_prop {
  NS_ANIM_PROP_TRANSLATE_X      = 1,
  NS_ANIM_PROP_TRANSLATE_Y      = 2,
  NS_ANIM_PROP_SCALE_X          = 3,
  NS_ANIM_PROP_SCALE_Y          = 4,
  NS_ANIM_PROP_ROTATE           = 5,
  NS_ANIM_PROP_ROTATE_X         = 6,
  NS_ANIM_PROP_ROTATE_Y         = 7,
  NS_ANIM_PROP_OPACITY          = 8,
  NS_ANIM_PROP_BACKGROUND_COLOR = 9,
  NS_ANIM_PROP_WIDTH            = 10,
  NS_ANIM_PROP_HEIGHT           = 11,
  NS_ANIM_PROP_BORDER_RADIUS    = 12,
  NS_ANIM_PROP_ELEVATION        = 13
} ns_anim_track_prop_t;

typedef enum ns_anim_curve_kind {
  NS_ANIM_CURVE_LINEAR       = 0,
  NS_ANIM_CURVE_EASE         = 1,
  NS_ANIM_CURVE_EASE_IN      = 2,
  NS_ANIM_CURVE_EASE_OUT     = 3,
  NS_ANIM_CURVE_EASE_IN_OUT  = 4,
  NS_ANIM_CURVE_CUBIC_BEZIER = 5,
  NS_ANIM_CURVE_SPRING       = 6,
  NS_ANIM_CURVE_STEPS        = 7
} ns_anim_curve_kind_t;

typedef enum ns_anim_flag {
  NS_ANIM_FLAG_NONE                = 0x00,
  NS_ANIM_FLAG_FILL_FORWARDS       = 0x01,
  NS_ANIM_FLAG_FILL_BACKWARDS      = 0x02,
  NS_ANIM_FLAG_DIRECTION_REVERSE   = 0x04,
  NS_ANIM_FLAG_DIRECTION_ALTERNATE = 0x08,
  NS_ANIM_FLAG_COMMIT_ON_CANCEL    = 0x10,
  NS_ANIM_FLAG_INTERRUPT_EXISTING  = 0x20
} ns_anim_flag_t;

typedef struct ns_rect {
  float x;
  float y;
  float width;
  float height;
} ns_rect_t;

/*
 * Lock-free SPSC command ring wire header (64 bytes = 16 x uint32_t, little-endian).
 */
typedef struct ns_cmd_ring_header {
  uint32_t magic;            /* [0]  NS_CMD_RING_MAGIC (0x4E534B31) */
  uint32_t version;          /* [1]  NS_CMD_RING_VERSION (1) */
  uint32_t capacity;         /* [2]  power-of-two slot count */
  uint32_t slot_bytes;       /* [3]  NS_CMD_SLOT_BYTES (16) */
  uint32_t write_idx;        /* [4]  atomic u32 (producer cursor) */
  uint32_t pad0[3];          /* [5..7] reserved */
  uint32_t read_idx;         /* [8]  atomic u32 (consumer cursor) */
  uint32_t dropped_count;    /* [9]  atomic u32 */
  uint32_t flags;            /* [10] atomic u32 (ns_ring_flag_t bitmask) */
  uint32_t pad1;             /* [11] reserved */
  uint32_t slab_offset;      /* [12] bytes from buffer start */
  uint32_t slab_capacity;    /* [13] bytes */
  uint32_t slab_write_pos;   /* [14] atomic u32 (bytes from slab_offset) */
  uint32_t slab_reset_epoch; /* [15] atomic u32 (incremented on slab reset) */
} ns_cmd_ring_header_t;

/*
 * Lock-free SPSC command slot (16 bytes = 4 x uint32_t, little-endian).
 */
typedef struct ns_cmd_slot {
  uint32_t word0;   /* opcode | (flags << 8) | (prop_id << 16) */
  uint32_t node_id; /* target ns_node_id_t */
  uint32_t arg0;    /* payload word 0 (or slab byte offset) */
  uint32_t arg1;    /* payload word 1 (or slab byte length) */
} ns_cmd_slot_t;

NS_STATIC_ASSERT(sizeof(ns_cmd_ring_header_t) == NS_CMD_RING_HEADER_BYTES,
                 "ns_cmd_ring_header_t must be exactly 64 bytes");
NS_STATIC_ASSERT(offsetof(ns_cmd_ring_header_t, write_idx) == 16u,
                 "write_idx must be at word [4] (byte 16)");
NS_STATIC_ASSERT(offsetof(ns_cmd_ring_header_t, read_idx) == 32u,
                 "read_idx must be at word [8] (byte 32)");
NS_STATIC_ASSERT(offsetof(ns_cmd_ring_header_t, dropped_count) == 36u,
                 "dropped_count must be at word [9] (byte 36)");
NS_STATIC_ASSERT(offsetof(ns_cmd_ring_header_t, flags) == 40u,
                 "flags must be at word [10] (byte 40)");
NS_STATIC_ASSERT(offsetof(ns_cmd_ring_header_t, slab_offset) == 48u,
                 "slab_offset must be at word [12] (byte 48)");
NS_STATIC_ASSERT(offsetof(ns_cmd_ring_header_t, slab_capacity) == 52u,
                 "slab_capacity must be at word [13] (byte 52)");
NS_STATIC_ASSERT(offsetof(ns_cmd_ring_header_t, slab_write_pos) == 56u,
                 "slab_write_pos must be at word [14] (byte 56)");
NS_STATIC_ASSERT(offsetof(ns_cmd_ring_header_t, slab_reset_epoch) == 60u,
                 "slab_reset_epoch must be at word [15] (byte 60)");
NS_STATIC_ASSERT(sizeof(ns_cmd_slot_t) == NS_CMD_SLOT_BYTES,
                 "ns_cmd_slot_t must be exactly 16 bytes");

typedef struct ns_cmd_ring {
  uint8_t *buffer;
  size_t buffer_bytes;
  ns_cmd_ring_header_t *header;
  ns_cmd_slot_t *slots;
  uint8_t *slab;
  uint32_t capacity;
  uint32_t mask;
  uint32_t slab_capacity;
} ns_cmd_ring_t;

/*
 * Swappable layout engine C vtable (e.g., MasonKit / Yoga / custom).
 * All callbacks are optional (NULL-checked) and the entire vtable may be NULL.
 */
typedef struct ns_layout_vtable {
  void (*create_node)(void *ctx, ns_node_id_t node_id, uint8_t widget_opcode);
  void (*destroy_node)(void *ctx, ns_node_id_t node_id);
  void (*add_child)(void *ctx, ns_node_id_t parent_id, ns_node_id_t child_id);
  void (*insert_child)(void *ctx, ns_node_id_t parent_id, ns_node_id_t child_id,
                       uint32_t index);
  void (*remove_child)(void *ctx, ns_node_id_t parent_id,
                       ns_node_id_t child_id);
  void (*set_style_f32)(void *ctx, ns_node_id_t node_id, uint16_t prop_id,
                        float value, uint32_t unit);
  void (*set_style_i32)(void *ctx, ns_node_id_t node_id, uint16_t prop_id,
                        int32_t value);
  void (*set_style_edges_f32)(void *ctx, ns_node_id_t node_id, uint16_t prop_id,
                              float value, uint32_t edge_mask);
  void (*reset_style)(void *ctx, ns_node_id_t node_id);
  void (*compute_layout)(void *ctx, ns_node_id_t root_id, float available_width,
                         float available_height);
  ns_result_t (*get_rect)(void *ctx, ns_node_id_t node_id, ns_rect_t *out_rect);
  void (*set_style_str)(void *ctx, ns_node_id_t node_id, uint16_t prop_id,
                        const uint8_t *slab_data, uint32_t slab_len);
  void (*apply_css_block)(void *ctx, ns_node_id_t node_id,
                          const uint8_t *slab_data, uint32_t slab_len);
} ns_layout_vtable_t;

/*
 * Swappable platform view host C vtable (UIKit, AppKit, Android, WinUI, GTK).
 * All callbacks are optional (NULL-checked) and the entire vtable may be NULL.
 */
typedef struct ns_host_vtable {
  void (*create_view)(void *ctx, ns_node_id_t node_id, uint8_t widget_opcode,
                      uint32_t flags);
  void (*destroy_view)(void *ctx, ns_node_id_t node_id);
  void (*attach_child)(void *ctx, ns_node_id_t parent_id, ns_node_id_t child_id,
                       uint32_t index);
  void (*detach_child)(void *ctx, ns_node_id_t parent_id,
                       ns_node_id_t child_id);
  void (*apply_frame)(void *ctx, ns_node_id_t node_id, const ns_rect_t *rect);
  void (*dispatch_op)(void *ctx, uint8_t opcode, uint16_t prop_id,
                      ns_node_id_t node_id, uint32_t arg0, uint32_t arg1);
  void (*dispatch_op_slab)(void *ctx, uint8_t opcode, uint16_t prop_id,
                           ns_node_id_t node_id, const uint8_t *slab_data,
                           uint32_t slab_len);
  void (*create_dynamic_view)(void *ctx, ns_node_id_t node_id,
                              uint16_t widget_type_id, uint32_t backend_id,
                              uint32_t create_flags);
} ns_host_vtable_t;

/*
 * Registered widget handler callback (opcodes 0xA0 - 0xFF).
 * When NS_CMD_FLAG_SLAB_PAYLOAD is set, slab_data points directly into the
 * command ring's UTF-8/binary data slab (zero-copy) for the duration of flush.
 */
typedef void (*ns_widget_dispatch_fn)(void *ctx, uint8_t opcode,
                                      uint16_t prop_id, ns_node_id_t node_id,
                                      uint32_t arg0, uint32_t arg1,
                                      const uint8_t *slab_data,
                                      uint32_t slab_len);

typedef struct ns_kernel_config {
  uint32_t initial_node_capacity;
  const ns_layout_vtable_t *layout_vtable;
  void *layout_ctx;
  const ns_host_vtable_t *host_vtable;
  void *host_ctx;
} ns_kernel_config_t;

typedef struct ns_kernel ns_kernel_t;

/* Strict-aliasing safe bit conversion helpers */
static inline uint32_t ns_f32_to_bits(float value) {
  uint32_t bits = 0u;
  memcpy(&bits, &value, sizeof(bits));
  return bits;
}

static inline float ns_bits_to_f32(uint32_t bits) {
  float value = 0.0f;
  memcpy(&value, &bits, sizeof(value));
  return value;
}

static inline uint32_t ns_i32_to_u32(int32_t value) {
  uint32_t bits = 0u;
  memcpy(&bits, &value, sizeof(bits));
  return bits;
}

static inline int32_t ns_u32_to_i32(uint32_t bits) {
  int32_t value = 0;
  memcpy(&value, &bits, sizeof(value));
  return value;
}

static inline uint32_t ns_cmd_pack_word0(uint8_t opcode, uint8_t flags,
                                         uint16_t prop_id) {
  return (uint32_t)opcode | ((uint32_t)flags << 8u) |
         ((uint32_t)prop_id << 16u);
}

static inline uint8_t ns_cmd_opcode(uint32_t word0) {
  return (uint8_t)(word0 & 0xFFu);
}

static inline uint8_t ns_cmd_flags(uint32_t word0) {
  return (uint8_t)((word0 >> 8u) & 0xFFu);
}

static inline uint16_t ns_cmd_prop_id(uint32_t word0) {
  return (uint16_t)((word0 >> 16u) & 0xFFFFu);
}

/* ABI & Opcode classification */
uint32_t ns_kernel_abi_version(void);
ns_subsystem_kind_t ns_opcode_subsystem(uint8_t opcode);

/* Lock-free SPSC command ring API */
size_t ns_cmd_ring_required_bytes(uint32_t slot_capacity,
                                  uint32_t slab_capacity);
ns_result_t ns_cmd_ring_init(ns_cmd_ring_t *ring, void *buffer,
                             size_t buffer_bytes, uint32_t slot_capacity,
                             uint32_t slab_capacity);
ns_result_t ns_cmd_ring_attach(ns_cmd_ring_t *ring, void *buffer,
                               size_t buffer_bytes);
uint32_t ns_cmd_ring_available(const ns_cmd_ring_t *ring);
ns_result_t ns_cmd_ring_push(ns_cmd_ring_t *ring, uint8_t opcode, uint8_t flags,
                             uint16_t prop_id, ns_node_id_t node_id,
                             uint32_t arg0, uint32_t arg1);
ns_result_t ns_cmd_ring_push_slab(ns_cmd_ring_t *ring, uint8_t opcode,
                                  uint8_t flags, uint16_t prop_id,
                                  ns_node_id_t node_id, const void *data,
                                  uint32_t data_len);
ns_result_t ns_cmd_ring_pop(ns_cmd_ring_t *ring, ns_cmd_slot_t *out_slot);

/* Kernel lifecycle & swappable subsystem registration */
ns_kernel_t *ns_kernel_create(const ns_kernel_config_t *config);
void ns_kernel_destroy(ns_kernel_t *kernel);
void ns_kernel_set_layout_vtable(ns_kernel_t *kernel,
                                 const ns_layout_vtable_t *vtable, void *ctx);
void ns_kernel_set_host_vtable(ns_kernel_t *kernel,
                               const ns_host_vtable_t *vtable, void *ctx);
ns_result_t ns_kernel_register_widget(ns_kernel_t *kernel, uint8_t opcode,
                                      ns_widget_dispatch_fn dispatch,
                                      void *ctx);
ns_result_t ns_kernel_unregister_widget(ns_kernel_t *kernel, uint8_t opcode);

/* Direct node allocator & tree topology API */
ns_node_id_t ns_kernel_create_node(ns_kernel_t *kernel, uint8_t widget_opcode,
                                   uint32_t flags);
ns_result_t ns_kernel_create_node_with_id(ns_kernel_t *kernel,
                                          ns_node_id_t node_id,
                                          uint8_t widget_opcode,
                                          uint32_t flags);
ns_node_id_t ns_kernel_create_dynamic_node(ns_kernel_t *kernel,
                                           uint16_t widget_type_id,
                                           uint32_t backend_id,
                                           uint32_t create_flags);
ns_result_t ns_kernel_create_dynamic_node_with_id(ns_kernel_t *kernel,
                                                  ns_node_id_t node_id,
                                                  uint16_t widget_type_id,
                                                  uint32_t backend_id,
                                                  uint32_t create_flags);
ns_result_t ns_kernel_destroy_node(ns_kernel_t *kernel, ns_node_id_t node_id);
ns_result_t ns_kernel_append_child(ns_kernel_t *kernel, ns_node_id_t parent_id,
                                   ns_node_id_t child_id);
ns_result_t ns_kernel_insert_before(ns_kernel_t *kernel, ns_node_id_t parent_id,
                                    ns_node_id_t child_id,
                                    ns_node_id_t anchor_id);
ns_result_t ns_kernel_remove_child(ns_kernel_t *kernel, ns_node_id_t parent_id,
                                   ns_node_id_t child_id);
ns_result_t ns_kernel_set_root(ns_kernel_t *kernel, ns_node_id_t root_id);
ns_result_t ns_kernel_mark_dirty(ns_kernel_t *kernel, ns_node_id_t node_id,
                                 uint32_t dirty_flags);
ns_result_t ns_kernel_compute_layout(ns_kernel_t *kernel, ns_node_id_t root_id,
                                     float available_width,
                                     float available_height);

/* Zero-copy ring flush & synchronous queries */
uint32_t ns_kernel_flush(ns_kernel_t *kernel, ns_cmd_ring_t *ring);
ns_result_t ns_kernel_get_rect(const ns_kernel_t *kernel, ns_node_id_t node_id,
                               ns_rect_t *out_rect);
ns_node_id_t ns_kernel_get_root(const ns_kernel_t *kernel);
int ns_kernel_node_exists(const ns_kernel_t *kernel, ns_node_id_t node_id);
uint32_t ns_kernel_live_node_count(const ns_kernel_t *kernel);
ns_node_id_t ns_kernel_get_parent(const ns_kernel_t *kernel,
                                  ns_node_id_t node_id);
ns_node_id_t ns_kernel_get_first_child(const ns_kernel_t *kernel,
                                       ns_node_id_t node_id);
ns_node_id_t ns_kernel_get_last_child(const ns_kernel_t *kernel,
                                      ns_node_id_t node_id);
ns_node_id_t ns_kernel_get_prev_sibling(const ns_kernel_t *kernel,
                                        ns_node_id_t node_id);
ns_node_id_t ns_kernel_get_next_sibling(const ns_kernel_t *kernel,
                                        ns_node_id_t node_id);
uint32_t ns_kernel_get_child_count(const ns_kernel_t *kernel,
                                   ns_node_id_t node_id);
uint32_t ns_kernel_get_dirty_flags(const ns_kernel_t *kernel,
                                   ns_node_id_t node_id);
uint8_t ns_kernel_get_widget_opcode(const ns_kernel_t *kernel,
                                    ns_node_id_t node_id);
uint16_t ns_kernel_get_widget_type_id(const ns_kernel_t *kernel,
                                      ns_node_id_t node_id);

#ifdef __cplusplus
}
#endif

#endif /* NS_KERNEL_H */
