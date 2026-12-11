/*
 * @ns-experiment/kernel — Compiled Node-API (N-API v8) C11 native addon.
 *
 * Links directly against `native/kernel/src/ns_kernel.c` and executes real
 * zero-copy C11 `ns_kernel_flush()` over JS `SharedArrayBuffer` memory.
 */

#ifndef NAPI_VERSION
#define NAPI_VERSION 8
#endif
#include <node_api.h>

#include <stdbool.h>
#include <stddef.h>
#include <stdint.h>
#include <stdlib.h>
#include <string.h>

#include "ns_kernel.h"

#define NS_NAPI_MAX_TEST_NODES 256u
#define NS_NAPI_MAX_STR_BYTES  256u

/* Canonical StyleProp IDs matching `packages/kernel/src/abi.ts` */
enum {
  NS_STYLE_PROP_FLEX_DIRECTION = 2,
  NS_STYLE_PROP_WIDTH          = 10,
  NS_STYLE_PROP_HEIGHT         = 11,
  NS_STYLE_PROP_GAP            = 19,
  NS_STYLE_PROP_MARGIN         = 30,
  NS_STYLE_PROP_PADDING        = 31
};

typedef struct ns_napi_test_node {
  uint8_t active;
  uint8_t has_width;
  uint8_t has_height;
  uint8_t flex_direction; /* 0 = row, 1 = column */
  float width;
  float height;
  float gap;
  float padding;
  ns_rect_t rect;
  char text[NS_NAPI_MAX_STR_BYTES];
  char image_src[NS_NAPI_MAX_STR_BYTES];
} ns_napi_test_node_t;

typedef struct ns_napi_test_state {
  ns_kernel_t *kernel;
  ns_napi_test_node_t nodes[NS_NAPI_MAX_TEST_NODES];
  uint32_t layout_compute_count;
  uint32_t host_apply_frame_count;
  uint32_t host_dispatch_count;
  uint32_t widget_dispatch_count;
  uint32_t last_bg_color;
} ns_napi_test_state_t;

typedef struct ns_napi_kernel_box {
  ns_kernel_t *kernel;
  ns_napi_test_state_t *test_state;
} ns_napi_kernel_box_t;

/* =========================================================================
 * Built-in C11 Layout + Host + Widget vtables for native E2E inspection
 * ========================================================================= */

static void test_layout_create_node(void *ctx, ns_node_id_t node_id,
                                    uint8_t widget_opcode) {
  ns_napi_test_state_t *st = (ns_napi_test_state_t *)ctx;
  (void)widget_opcode;
  if (node_id < NS_NAPI_MAX_TEST_NODES) {
    memset(&st->nodes[node_id], 0, sizeof(st->nodes[node_id]));
    st->nodes[node_id].active = 1u;
    st->nodes[node_id].flex_direction = 1u; /* column default */
  }
}

static void test_layout_destroy_node(void *ctx, ns_node_id_t node_id) {
  ns_napi_test_state_t *st = (ns_napi_test_state_t *)ctx;
  if (node_id < NS_NAPI_MAX_TEST_NODES) {
    memset(&st->nodes[node_id], 0, sizeof(st->nodes[node_id]));
  }
}

static void test_layout_set_style_f32(void *ctx, ns_node_id_t node_id,
                                      uint16_t prop_id, float value,
                                      uint32_t unit) {
  ns_napi_test_state_t *st = (ns_napi_test_state_t *)ctx;
  (void)unit;
  if (node_id >= NS_NAPI_MAX_TEST_NODES) {
    return;
  }
  if (prop_id == NS_STYLE_PROP_WIDTH) {
    st->nodes[node_id].width = value;
    st->nodes[node_id].has_width = 1u;
  } else if (prop_id == NS_STYLE_PROP_HEIGHT) {
    st->nodes[node_id].height = value;
    st->nodes[node_id].has_height = 1u;
  } else if (prop_id == NS_STYLE_PROP_GAP) {
    st->nodes[node_id].gap = value;
  }
}

static void test_layout_set_style_i32(void *ctx, ns_node_id_t node_id,
                                      uint16_t prop_id, int32_t value) {
  ns_napi_test_state_t *st = (ns_napi_test_state_t *)ctx;
  if (node_id >= NS_NAPI_MAX_TEST_NODES) {
    return;
  }
  if (prop_id == NS_STYLE_PROP_FLEX_DIRECTION) {
    st->nodes[node_id].flex_direction = (uint8_t)(value == 0 ? 0u : 1u);
  }
}

static void test_layout_set_style_edges_f32(void *ctx, ns_node_id_t node_id,
                                            uint16_t prop_id, float value,
                                            uint32_t edge_mask) {
  ns_napi_test_state_t *st = (ns_napi_test_state_t *)ctx;
  (void)edge_mask;
  if (node_id >= NS_NAPI_MAX_TEST_NODES) {
    return;
  }
  if (prop_id == NS_STYLE_PROP_PADDING) {
    st->nodes[node_id].padding = value;
  }
}

static void test_layout_compute_subtree(ns_napi_test_state_t *st,
                                        ns_node_id_t node_id, float origin_x,
                                        float origin_y, float avail_w,
                                        float avail_h) {
  ns_napi_test_node_t *node = NULL;
  float w = 0.0f;
  float h = 0.0f;
  float cursor_x = 0.0f;
  float cursor_y = 0.0f;
  float pad = 0.0f;
  float gap = 0.0f;
  ns_node_id_t child = NS_NODE_ID_NULL;

  if (node_id >= NS_NAPI_MAX_TEST_NODES || !st->nodes[node_id].active) {
    return;
  }

  node = &st->nodes[node_id];
  w = node->has_width ? node->width : avail_w;
  h = node->has_height ? node->height : avail_h;
  node->rect.x = origin_x;
  node->rect.y = origin_y;
  node->rect.width = w;
  node->rect.height = h;

  pad = node->padding;
  gap = node->gap;
  cursor_x = origin_x + pad;
  cursor_y = origin_y + pad;

  child = ns_kernel_get_first_child(st->kernel, node_id);
  while (child != NS_NODE_ID_NULL) {
    float inner_w = w - 2.0f * pad;
    float inner_h = h - 2.0f * pad;
    if (inner_w < 0.0f) {
      inner_w = 0.0f;
    }
    if (inner_h < 0.0f) {
      inner_h = 0.0f;
    }

    test_layout_compute_subtree(st, child, cursor_x, cursor_y, inner_w,
                                inner_h);
    if (child < NS_NAPI_MAX_TEST_NODES) {
      if (node->flex_direction == 0u) {
        cursor_x += st->nodes[child].rect.width + gap;
      } else {
        cursor_y += st->nodes[child].rect.height + gap;
      }
    }
    child = ns_kernel_get_next_sibling(st->kernel, child);
  }
}

static void test_layout_compute(void *ctx, ns_node_id_t root_id,
                                float available_width,
                                float available_height) {
  ns_napi_test_state_t *st = (ns_napi_test_state_t *)ctx;
  st->layout_compute_count++;
  test_layout_compute_subtree(st, root_id, 0.0f, 0.0f, available_width,
                              available_height);
}

static ns_result_t test_layout_get_rect(void *ctx, ns_node_id_t node_id,
                                        ns_rect_t *out_rect) {
  ns_napi_test_state_t *st = (ns_napi_test_state_t *)ctx;
  if (node_id >= NS_NAPI_MAX_TEST_NODES || !st->nodes[node_id].active) {
    return NS_ERR_NOT_FOUND;
  }
  *out_rect = st->nodes[node_id].rect;
  return NS_OK;
}

static const ns_layout_vtable_t TEST_LAYOUT_VTABLE = {
    test_layout_create_node,
    test_layout_destroy_node,
    NULL,
    NULL,
    NULL,
    test_layout_set_style_f32,
    test_layout_set_style_i32,
    test_layout_set_style_edges_f32,
    NULL,
    test_layout_compute,
    test_layout_get_rect};

static void test_host_apply_frame(void *ctx, ns_node_id_t node_id,
                                  const ns_rect_t *rect) {
  ns_napi_test_state_t *st = (ns_napi_test_state_t *)ctx;
  (void)node_id;
  (void)rect;
  st->host_apply_frame_count++;
}

static void test_host_dispatch_op(void *ctx, uint8_t opcode, uint16_t prop_id,
                                  ns_node_id_t node_id, uint32_t arg0,
                                  uint32_t arg1) {
  ns_napi_test_state_t *st = (ns_napi_test_state_t *)ctx;
  (void)prop_id;
  (void)node_id;
  (void)arg1;
  st->host_dispatch_count++;
  if (opcode == NS_OP_HOST_SET_BG_COLOR) {
    st->last_bg_color = arg0;
  }
}

static const ns_host_vtable_t TEST_HOST_VTABLE = {
    NULL, NULL, NULL, NULL, test_host_apply_frame, test_host_dispatch_op};

static void test_widget_dispatch(void *ctx, uint8_t opcode, uint16_t prop_id,
                                 ns_node_id_t node_id, uint32_t arg0,
                                 uint32_t arg1, const uint8_t *slab_data,
                                 uint32_t slab_len) {
  ns_napi_test_state_t *st = (ns_napi_test_state_t *)ctx;
  (void)arg0;
  (void)arg1;
  st->widget_dispatch_count++;

  if (node_id >= NS_NAPI_MAX_TEST_NODES || slab_data == NULL) {
    return;
  }

  size_t copy_len =
      slab_len < (NS_NAPI_MAX_STR_BYTES - 1u) ? (size_t)slab_len : (NS_NAPI_MAX_STR_BYTES - 1u);

  if (opcode == NS_OP_WIDGET_TEXT && prop_id == 1u) {
    memcpy(st->nodes[node_id].text, slab_data, copy_len);
    st->nodes[node_id].text[copy_len] = '\0';
  } else if (opcode == NS_OP_WIDGET_IMAGE && prop_id == 1u) {
    memcpy(st->nodes[node_id].image_src, slab_data, copy_len);
    st->nodes[node_id].image_src[copy_len] = '\0';
  }
}

/* =========================================================================
 * N-API handle lifecycle & zero-copy SAB memory extraction
 * ========================================================================= */

static void ns_napi_kernel_finalize(napi_env env, void *finalize_data,
                                    void *finalize_hint) {
  ns_napi_kernel_box_t *box = (ns_napi_kernel_box_t *)finalize_data;
  (void)env;
  (void)finalize_hint;
  if (box != NULL) {
    if (box->kernel != NULL) {
      ns_kernel_destroy(box->kernel);
      box->kernel = NULL;
    }
    if (box->test_state != NULL) {
      free(box->test_state);
      box->test_state = NULL;
    }
    free(box);
  }
}

static bool ns_napi_unwrap_box(napi_env env, napi_value value,
                               ns_napi_kernel_box_t **out_box) {
  void *raw = NULL;
  if (napi_get_value_external(env, value, &raw) != napi_ok || raw == NULL) {
    napi_throw_type_error(env, "ERR_NS_KERNEL_HANDLE",
                          "Expected valid ns_kernel external handle");
    return false;
  }
  *out_box = (ns_napi_kernel_box_t *)raw;
  return true;
}

static bool ns_napi_extract_ring_memory(napi_env env, napi_value arg,
                                        void **out_data, size_t *out_len) {
  bool is_typedarray = false;
  if (napi_is_typedarray(env, arg, &is_typedarray) == napi_ok &&
      is_typedarray) {
    napi_typedarray_type ta_type = napi_uint8_array;
    size_t elem_len = 0u;
    void *data = NULL;
    napi_value arraybuffer = NULL;
    size_t byte_offset = 0u;
    if (napi_get_typedarray_info(env, arg, &ta_type, &elem_len, &data,
                                 &arraybuffer, &byte_offset) == napi_ok) {
      size_t elem_size = 1u;
      switch (ta_type) {
        case napi_int16_array:
        case napi_uint16_array:
          elem_size = 2u;
          break;
        case napi_int32_array:
        case napi_uint32_array:
        case napi_float32_array:
          elem_size = 4u;
          break;
        case napi_float64_array:
        case napi_bigint64_array:
        case napi_biguint64_array:
          elem_size = 8u;
          break;
        default:
          elem_size = 1u;
          break;
      }
      *out_data = data;
      *out_len = elem_len * elem_size;
      return true;
    }
  }

  bool is_dataview = false;
  if (napi_is_dataview(env, arg, &is_dataview) == napi_ok && is_dataview) {
    size_t byte_len = 0u;
    void *data = NULL;
    napi_value arraybuffer = NULL;
    size_t byte_offset = 0u;
    if (napi_get_dataview_info(env, arg, &byte_len, &data, &arraybuffer,
                               &byte_offset) == napi_ok) {
      *out_data = data;
      *out_len = byte_len;
      return true;
    }
  }

  bool is_arraybuffer = false;
  if (napi_is_arraybuffer(env, arg, &is_arraybuffer) == napi_ok &&
      is_arraybuffer) {
    if (napi_get_arraybuffer_info(env, arg, out_data, out_len) == napi_ok) {
      return true;
    }
  }

  bool is_buffer = false;
  if (napi_is_buffer(env, arg, &is_buffer) == napi_ok && is_buffer) {
    if (napi_get_buffer_info(env, arg, out_data, out_len) == napi_ok) {
      return true;
    }
  }

  /* Direct SharedArrayBuffer fallback if runtime exposes it via arraybuffer info */
  if (napi_get_arraybuffer_info(env, arg, out_data, out_len) == napi_ok &&
      *out_data != NULL) {
    return true;
  }

  napi_throw_type_error(
      env, "ERR_NS_KERNEL_BUFFER",
      "Expected Uint8Array(SharedArrayBuffer), DataView, ArrayBuffer, or Buffer");
  return false;
}

static void ns_set_u32_prop(napi_env env, napi_value obj, const char *name,
                            uint32_t value) {
  napi_value val = NULL;
  if (napi_create_uint32(env, value, &val) == napi_ok) {
    (void)napi_set_named_property(env, obj, name, val);
  }
}

static void ns_set_f64_prop(napi_env env, napi_value obj, const char *name,
                            double value) {
  napi_value val = NULL;
  if (napi_create_double(env, value, &val) == napi_ok) {
    (void)napi_set_named_property(env, obj, name, val);
  }
}

static void ns_set_str_prop(napi_env env, napi_value obj, const char *name,
                            const char *str) {
  napi_value val = NULL;
  if (napi_create_string_utf8(env, str, NAPI_AUTO_LENGTH, &val) == napi_ok) {
    (void)napi_set_named_property(env, obj, name, val);
  }
}

/* =========================================================================
 * Exported N-API methods
 * ========================================================================= */

static napi_value napi_ns_kernel_create(napi_env env, napi_callback_info info) {
  ns_napi_kernel_box_t *box = NULL;
  napi_value external = NULL;
  (void)info;

  box = (ns_napi_kernel_box_t *)calloc(1u, sizeof(ns_napi_kernel_box_t));
  if (box == NULL) {
    napi_throw_error(env, "ERR_NS_KERNEL_OOM",
                     "Failed to allocate ns_napi_kernel_box_t");
    return NULL;
  }

  box->kernel = ns_kernel_create(NULL);
  if (box->kernel == NULL) {
    free(box);
    napi_throw_error(env, "ERR_NS_KERNEL_CREATE",
                     "ns_kernel_create() returned NULL");
    return NULL;
  }

  if (napi_create_external(env, box, ns_napi_kernel_finalize, NULL,
                           &external) != napi_ok) {
    ns_kernel_destroy(box->kernel);
    free(box);
    napi_throw_error(env, "ERR_NS_KERNEL_EXT",
                     "Failed to wrap ns_kernel_t as napi_external");
    return NULL;
  }

  return external;
}

static napi_value napi_ns_kernel_destroy(napi_env env,
                                         napi_callback_info info) {
  size_t argc = 1u;
  napi_value argv[1];
  ns_napi_kernel_box_t *box = NULL;
  napi_value undef = NULL;

  if (napi_get_cb_info(env, info, &argc, argv, NULL, NULL) != napi_ok ||
      argc < 1u) {
    napi_throw_type_error(env, "ERR_NS_KERNEL_ARGS",
                          "ns_kernel_destroy(handle) requires 1 argument");
    return NULL;
  }
  if (!ns_napi_unwrap_box(env, argv[0], &box)) {
    return NULL;
  }

  if (box->kernel != NULL) {
    ns_kernel_destroy(box->kernel);
    box->kernel = NULL;
  }
  if (box->test_state != NULL) {
    free(box->test_state);
    box->test_state = NULL;
  }

  (void)napi_get_undefined(env, &undef);
  return undef;
}

static napi_value napi_ns_kernel_attach_test_vtables(napi_env env,
                                                     napi_callback_info info) {
  size_t argc = 1u;
  napi_value argv[1];
  ns_napi_kernel_box_t *box = NULL;
  napi_value undef = NULL;

  if (napi_get_cb_info(env, info, &argc, argv, NULL, NULL) != napi_ok ||
      argc < 1u) {
    napi_throw_type_error(
        env, "ERR_NS_KERNEL_ARGS",
        "ns_kernel_attach_test_vtables(handle) requires 1 argument");
    return NULL;
  }
  if (!ns_napi_unwrap_box(env, argv[0], &box) || box->kernel == NULL) {
    return NULL;
  }

  if (box->test_state == NULL) {
    box->test_state =
        (ns_napi_test_state_t *)calloc(1u, sizeof(ns_napi_test_state_t));
    if (box->test_state == NULL) {
      napi_throw_error(env, "ERR_NS_KERNEL_OOM",
                       "Failed to allocate test vtable state");
      return NULL;
    }
    box->test_state->kernel = box->kernel;
    ns_kernel_set_layout_vtable(box->kernel, &TEST_LAYOUT_VTABLE,
                                box->test_state);
    ns_kernel_set_host_vtable(box->kernel, &TEST_HOST_VTABLE, box->test_state);
    (void)ns_kernel_register_widget(box->kernel, NS_OP_WIDGET_VIEW,
                                    test_widget_dispatch, box->test_state);
    (void)ns_kernel_register_widget(box->kernel, NS_OP_WIDGET_TEXT,
                                    test_widget_dispatch, box->test_state);
    (void)ns_kernel_register_widget(box->kernel, NS_OP_WIDGET_IMAGE,
                                    test_widget_dispatch, box->test_state);
  }

  (void)napi_get_undefined(env, &undef);
  return undef;
}

static napi_value napi_ns_kernel_flush(napi_env env, napi_callback_info info) {
  size_t argc = 2u;
  napi_value argv[2];
  ns_napi_kernel_box_t *box = NULL;
  void *data = NULL;
  size_t byte_len = 0u;
  ns_cmd_ring_t ring;
  uint32_t drained = 0u;
  napi_value result = NULL;

  if (napi_get_cb_info(env, info, &argc, argv, NULL, NULL) != napi_ok ||
      argc < 2u) {
    napi_throw_type_error(
        env, "ERR_NS_KERNEL_ARGS",
        "ns_kernel_flush(handle, ringBuffer) requires 2 arguments");
    return NULL;
  }
  if (!ns_napi_unwrap_box(env, argv[0], &box)) {
    return NULL;
  }
  if (box->kernel == NULL) {
    (void)napi_create_uint32(env, 0u, &result);
    return result;
  }
  if (!ns_napi_extract_ring_memory(env, argv[1], &data, &byte_len)) {
    return NULL;
  }
  if (ns_cmd_ring_attach(&ring, data, byte_len) != NS_OK) {
    napi_throw_error(env, "ERR_NS_RING_ATTACH",
                     "Invalid or corrupted ns_cmd_ring_t header");
    return NULL;
  }

  drained = ns_kernel_flush(box->kernel, &ring);
  (void)napi_create_uint32(env, drained, &result);
  return result;
}

static napi_value napi_ns_kernel_get_rect(napi_env env,
                                          napi_callback_info info) {
  size_t argc = 3u;
  napi_value argv[3];
  ns_napi_kernel_box_t *box = NULL;
  uint32_t raw_id = 0u;
  ns_rect_t rect = {0.0f, 0.0f, 0.0f, 0.0f};
  napi_value obj = NULL;

  if (napi_get_cb_info(env, info, &argc, argv, NULL, NULL) != napi_ok ||
      argc < 2u) {
    napi_throw_type_error(
        env, "ERR_NS_KERNEL_ARGS",
        "ns_kernel_get_rect(handle, nodeId[, outFloat32Array]) requires 2 or 3 arguments");
    return NULL;
  }
  if (!ns_napi_unwrap_box(env, argv[0], &box)) {
    return NULL;
  }
  if (napi_get_value_uint32(env, argv[1], &raw_id) != napi_ok) {
    napi_throw_type_error(env, "ERR_NS_NODE_ID",
                          "nodeId must be an unsigned 32-bit integer");
    return NULL;
  }

  if (box->kernel != NULL) {
    (void)ns_kernel_get_rect(box->kernel, (ns_node_id_t)raw_id, &rect);
  }

  /* Zero-allocation fast path when caller passes Float32Array(4) */
  if (argc >= 3u) {
    bool is_ta = false;
    if (napi_is_typedarray(env, argv[2], &is_ta) == napi_ok && is_ta) {
      napi_typedarray_type ta_type = napi_uint8_array;
      size_t elem_len = 0u;
      void *ta_data = NULL;
      napi_value ab = NULL;
      size_t byte_offset = 0u;
      if (napi_get_typedarray_info(env, argv[2], &ta_type, &elem_len, &ta_data,
                                   &ab, &byte_offset) == napi_ok &&
          ta_type == napi_float32_array && elem_len >= 4u && ta_data != NULL) {
        float *out = (float *)ta_data;
        out[0] = rect.x;
        out[1] = rect.y;
        out[2] = rect.width;
        out[3] = rect.height;
        return argv[2];
      }
    }
  }

  if (napi_create_object(env, &obj) != napi_ok) {
    return NULL;
  }
  ns_set_f64_prop(env, obj, "x", (double)rect.x);
  ns_set_f64_prop(env, obj, "y", (double)rect.y);
  ns_set_f64_prop(env, obj, "width", (double)rect.width);
  ns_set_f64_prop(env, obj, "height", (double)rect.height);
  return obj;
}

static napi_value napi_ns_kernel_inspect(napi_env env,
                                         napi_callback_info info) {
  size_t argc = 1u;
  napi_value argv[1];
  ns_napi_kernel_box_t *box = NULL;
  napi_value obj = NULL;

  if (napi_get_cb_info(env, info, &argc, argv, NULL, NULL) != napi_ok ||
      argc < 1u) {
    napi_throw_type_error(env, "ERR_NS_KERNEL_ARGS",
                          "ns_kernel_inspect(handle) requires 1 argument");
    return NULL;
  }
  if (!ns_napi_unwrap_box(env, argv[0], &box)) {
    return NULL;
  }

  if (napi_create_object(env, &obj) != napi_ok) {
    return NULL;
  }

  ns_set_u32_prop(env, obj, "abiVersion", ns_kernel_abi_version());
  ns_set_u32_prop(env, obj, "liveNodeCount",
                  box->kernel != NULL ? ns_kernel_live_node_count(box->kernel)
                                      : 0u);
  ns_set_u32_prop(env, obj, "rootId",
                  box->kernel != NULL ? ns_kernel_get_root(box->kernel) : 0u);
  ns_set_u32_prop(
      env, obj, "layoutComputeCount",
      box->test_state != NULL ? box->test_state->layout_compute_count : 0u);
  ns_set_u32_prop(
      env, obj, "hostApplyFrameCount",
      box->test_state != NULL ? box->test_state->host_apply_frame_count : 0u);
  ns_set_u32_prop(
      env, obj, "hostDispatchCount",
      box->test_state != NULL ? box->test_state->host_dispatch_count : 0u);
  ns_set_u32_prop(
      env, obj, "widgetDispatchCount",
      box->test_state != NULL ? box->test_state->widget_dispatch_count : 0u);
  ns_set_u32_prop(env, obj, "lastBgColor",
                  box->test_state != NULL ? box->test_state->last_bg_color : 0u);
  return obj;
}

static napi_value napi_ns_kernel_get_node_info(napi_env env,
                                               napi_callback_info info) {
  size_t argc = 2u;
  napi_value argv[2];
  ns_napi_kernel_box_t *box = NULL;
  uint32_t raw_id = 0u;
  napi_value obj = NULL;
  napi_value exists_val = NULL;
  int exists = 0;

  if (napi_get_cb_info(env, info, &argc, argv, NULL, NULL) != napi_ok ||
      argc < 2u) {
    napi_throw_type_error(
        env, "ERR_NS_KERNEL_ARGS",
        "ns_kernel_get_node_info(handle, nodeId) requires 2 arguments");
    return NULL;
  }
  if (!ns_napi_unwrap_box(env, argv[0], &box)) {
    return NULL;
  }
  if (napi_get_value_uint32(env, argv[1], &raw_id) != napi_ok) {
    napi_throw_type_error(env, "ERR_NS_NODE_ID",
                          "nodeId must be an unsigned 32-bit integer");
    return NULL;
  }
  if (napi_create_object(env, &obj) != napi_ok) {
    return NULL;
  }

  exists = box->kernel != NULL
               ? ns_kernel_node_exists(box->kernel, (ns_node_id_t)raw_id)
               : 0;
  if (napi_get_boolean(env, exists != 0, &exists_val) == napi_ok) {
    (void)napi_set_named_property(env, obj, "exists", exists_val);
  }

  if (box->kernel != NULL && exists) {
    ns_set_u32_prop(env, obj, "parent",
                    ns_kernel_get_parent(box->kernel, (ns_node_id_t)raw_id));
    ns_set_u32_prop(
        env, obj, "firstChild",
        ns_kernel_get_first_child(box->kernel, (ns_node_id_t)raw_id));
    ns_set_u32_prop(
        env, obj, "lastChild",
        ns_kernel_get_last_child(box->kernel, (ns_node_id_t)raw_id));
    ns_set_u32_prop(
        env, obj, "nextSibling",
        ns_kernel_get_next_sibling(box->kernel, (ns_node_id_t)raw_id));
    ns_set_u32_prop(
        env, obj, "childCount",
        ns_kernel_get_child_count(box->kernel, (ns_node_id_t)raw_id));
    ns_set_u32_prop(
        env, obj, "widgetOpcode",
        (uint32_t)ns_kernel_get_widget_opcode(box->kernel, (ns_node_id_t)raw_id));
  }

  if (box->test_state != NULL && raw_id < NS_NAPI_MAX_TEST_NODES) {
    ns_set_str_prop(env, obj, "text", box->test_state->nodes[raw_id].text);
    ns_set_str_prop(env, obj, "imageSrc",
                    box->test_state->nodes[raw_id].image_src);
  } else {
    ns_set_str_prop(env, obj, "text", "");
    ns_set_str_prop(env, obj, "imageSrc", "");
  }

  return obj;
}

static void ns_export_fn(napi_env env, napi_value exports, const char *name,
                         napi_callback cb) {
  napi_value fn = NULL;
  if (napi_create_function(env, name, NAPI_AUTO_LENGTH, cb, NULL, &fn) ==
      napi_ok) {
    (void)napi_set_named_property(env, exports, name, fn);
  }
}

NAPI_MODULE_INIT() {
  ns_export_fn(env, exports, "ns_kernel_create", napi_ns_kernel_create);
  ns_export_fn(env, exports, "ns_kernel_destroy", napi_ns_kernel_destroy);
  ns_export_fn(env, exports, "ns_kernel_flush", napi_ns_kernel_flush);
  ns_export_fn(env, exports, "ns_kernel_get_rect", napi_ns_kernel_get_rect);
  ns_export_fn(env, exports, "ns_kernel_attach_test_vtables",
               napi_ns_kernel_attach_test_vtables);
  ns_export_fn(env, exports, "ns_kernel_inspect", napi_ns_kernel_inspect);
  ns_export_fn(env, exports, "ns_kernel_get_node_info",
               napi_ns_kernel_get_node_info);
  return exports;
}
