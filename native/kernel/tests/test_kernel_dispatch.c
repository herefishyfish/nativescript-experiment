#include "ns_kernel.h"
#include "ns_test.h"

#include <stdlib.h>

/* =========================================================================
 * Mock layout engine vtable
 * ========================================================================= */
typedef struct mock_layout_state {
  uint32_t create_count;
  uint32_t destroy_count;
  uint32_t add_child_count;
  uint32_t insert_child_count;
  uint32_t last_insert_index;
  uint32_t remove_child_count;
  uint32_t style_f32_count;
  uint16_t last_f32_prop;
  float last_f32_val;
  uint32_t last_f32_unit;
  uint32_t style_i32_count;
  int32_t last_i32_val;
  uint32_t style_edges_count;
  float last_edges_val;
  uint32_t last_edges_mask;
  uint32_t reset_style_count;
  uint32_t style_str_count;
  uint16_t last_style_str_prop;
  char last_style_str[128];
  uint32_t css_block_count;
  char last_css_block[128];
  uint32_t compute_count;
  ns_node_id_t last_compute_root;
  float last_avail_w;
  float last_avail_h;
  ns_rect_t rects[32];
  ns_node_id_t destroyed_order[32];
} mock_layout_state_t;

static void mock_layout_create_node(void *ctx, ns_node_id_t node_id,
                                    uint8_t widget_opcode) {
  mock_layout_state_t *st = (mock_layout_state_t *)ctx;
  (void)widget_opcode;
  st->create_count++;
  if (node_id < 32u) {
    st->rects[node_id].x = (float)(node_id * 10u);
    st->rects[node_id].y = (float)(node_id * 5u);
    st->rects[node_id].width = 100.0f;
    st->rects[node_id].height = 40.0f;
  }
}

static void mock_layout_destroy_node(void *ctx, ns_node_id_t node_id) {
  mock_layout_state_t *st = (mock_layout_state_t *)ctx;
  if (st->destroy_count < 32u) {
    st->destroyed_order[st->destroy_count] = node_id;
  }
  st->destroy_count++;
}

static void mock_layout_add_child(void *ctx, ns_node_id_t parent_id,
                                  ns_node_id_t child_id) {
  mock_layout_state_t *st = (mock_layout_state_t *)ctx;
  (void)parent_id;
  (void)child_id;
  st->add_child_count++;
}

static void mock_layout_insert_child(void *ctx, ns_node_id_t parent_id,
                                     ns_node_id_t child_id, uint32_t index) {
  mock_layout_state_t *st = (mock_layout_state_t *)ctx;
  (void)parent_id;
  (void)child_id;
  st->insert_child_count++;
  st->last_insert_index = index;
}

static void mock_layout_remove_child(void *ctx, ns_node_id_t parent_id,
                                     ns_node_id_t child_id) {
  mock_layout_state_t *st = (mock_layout_state_t *)ctx;
  (void)parent_id;
  (void)child_id;
  st->remove_child_count++;
}

static void mock_layout_set_style_f32(void *ctx, ns_node_id_t node_id,
                                      uint16_t prop_id, float value,
                                      uint32_t unit) {
  mock_layout_state_t *st = (mock_layout_state_t *)ctx;
  (void)node_id;
  st->style_f32_count++;
  st->last_f32_prop = prop_id;
  st->last_f32_val = value;
  st->last_f32_unit = unit;
}

static void mock_layout_set_style_i32(void *ctx, ns_node_id_t node_id,
                                      uint16_t prop_id, int32_t value) {
  mock_layout_state_t *st = (mock_layout_state_t *)ctx;
  (void)node_id;
  (void)prop_id;
  st->style_i32_count++;
  st->last_i32_val = value;
}

static void mock_layout_set_style_edges_f32(void *ctx, ns_node_id_t node_id,
                                            uint16_t prop_id, float value,
                                            uint32_t edge_mask) {
  mock_layout_state_t *st = (mock_layout_state_t *)ctx;
  (void)node_id;
  (void)prop_id;
  st->style_edges_count++;
  st->last_edges_val = value;
  st->last_edges_mask = edge_mask;
}

static void mock_layout_reset_style(void *ctx, ns_node_id_t node_id) {
  mock_layout_state_t *st = (mock_layout_state_t *)ctx;
  (void)node_id;
  st->reset_style_count++;
}

static void mock_layout_compute(void *ctx, ns_node_id_t root_id,
                                float available_width,
                                float available_height) {
  mock_layout_state_t *st = (mock_layout_state_t *)ctx;
  st->compute_count++;
  st->last_compute_root = root_id;
  st->last_avail_w = available_width;
  st->last_avail_h = available_height;
  if (root_id < 32u) {
    st->rects[root_id].x = 0.0f;
    st->rects[root_id].y = 0.0f;
    st->rects[root_id].width = available_width;
    st->rects[root_id].height = available_height;
  }
}

static ns_result_t mock_layout_get_rect(void *ctx, ns_node_id_t node_id,
                                        ns_rect_t *out_rect) {
  mock_layout_state_t *st = (mock_layout_state_t *)ctx;
  if (node_id >= 32u) {
    return NS_ERR_NOT_FOUND;
  }
  *out_rect = st->rects[node_id];
  return NS_OK;
}

static void mock_layout_set_style_str(void *ctx, ns_node_id_t node_id,
                                      uint16_t prop_id,
                                      const uint8_t *slab_data,
                                      uint32_t slab_len) {
  mock_layout_state_t *st = (mock_layout_state_t *)ctx;
  (void)node_id;
  st->style_str_count++;
  st->last_style_str_prop = prop_id;
  if (slab_data != NULL && slab_len < sizeof(st->last_style_str)) {
    memcpy(st->last_style_str, slab_data, (size_t)slab_len);
    st->last_style_str[slab_len] = '\0';
  }
}

static void mock_layout_apply_css_block(void *ctx, ns_node_id_t node_id,
                                        const uint8_t *slab_data,
                                        uint32_t slab_len) {
  mock_layout_state_t *st = (mock_layout_state_t *)ctx;
  (void)node_id;
  st->css_block_count++;
  if (slab_data != NULL && slab_len < sizeof(st->last_css_block)) {
    memcpy(st->last_css_block, slab_data, (size_t)slab_len);
    st->last_css_block[slab_len] = '\0';
  }
}

static const ns_layout_vtable_t MOCK_LAYOUT_VTABLE = {
    mock_layout_create_node,      mock_layout_destroy_node,
    mock_layout_add_child,        mock_layout_insert_child,
    mock_layout_remove_child,     mock_layout_set_style_f32,
    mock_layout_set_style_i32,    mock_layout_set_style_edges_f32,
    mock_layout_reset_style,      mock_layout_compute,
    mock_layout_get_rect,         mock_layout_set_style_str,
    mock_layout_apply_css_block};

/* =========================================================================
 * Mock platform host vtable
 * ========================================================================= */
typedef struct mock_host_state {
  uint32_t create_view_count;
  uint8_t last_create_opcode;
  uint32_t last_create_flags;
  uint32_t create_dynamic_count;
  ns_node_id_t last_dynamic_node_id;
  uint16_t last_dynamic_widget_type_id;
  uint32_t last_dynamic_backend_id;
  uint32_t last_dynamic_create_flags;
  uint32_t destroy_view_count;
  uint32_t attach_child_count;
  uint32_t last_attach_index;
  uint32_t detach_child_count;
  uint32_t apply_frame_count;
  uint32_t dispatch_op_count;
  uint8_t last_op;
  uint16_t last_prop_id;
  ns_node_id_t last_node_id;
  uint32_t last_arg0;
  uint32_t last_arg1;
  uint32_t last_bg_color;
  float last_opacity;
  uint32_t last_visibility;
  uint32_t last_clip;
  ns_rect_t applied_frames[32];
  uint32_t a11y_i32_count;
  uint16_t last_a11y_prop;
  uint32_t last_a11y_i32;
  uint32_t slab_op_count;
  uint8_t last_slab_opcode;
  uint16_t last_slab_prop;
  ns_node_id_t last_slab_node_id;
  const uint8_t *last_slab_ptr;
  uint32_t last_slab_len;
  uint8_t last_slab_bytes[128];
  char last_slab_text[128];
} mock_host_state_t;

static void mock_host_create_view(void *ctx, ns_node_id_t node_id,
                                  uint8_t widget_opcode, uint32_t flags) {
  mock_host_state_t *st = (mock_host_state_t *)ctx;
  (void)node_id;
  st->create_view_count++;
  st->last_create_opcode = widget_opcode;
  st->last_create_flags = flags;
}

static void mock_host_create_dynamic_view(void *ctx, ns_node_id_t node_id,
                                          uint16_t widget_type_id,
                                          uint32_t backend_id,
                                          uint32_t create_flags) {
  mock_host_state_t *st = (mock_host_state_t *)ctx;
  st->create_dynamic_count++;
  st->last_dynamic_node_id = node_id;
  st->last_dynamic_widget_type_id = widget_type_id;
  st->last_dynamic_backend_id = backend_id;
  st->last_dynamic_create_flags = create_flags;
}

static void mock_host_destroy_view(void *ctx, ns_node_id_t node_id) {
  mock_host_state_t *st = (mock_host_state_t *)ctx;
  (void)node_id;
  st->destroy_view_count++;
}

static void mock_host_attach_child(void *ctx, ns_node_id_t parent_id,
                                   ns_node_id_t child_id, uint32_t index) {
  mock_host_state_t *st = (mock_host_state_t *)ctx;
  (void)parent_id;
  (void)child_id;
  st->attach_child_count++;
  st->last_attach_index = index;
}

static void mock_host_detach_child(void *ctx, ns_node_id_t parent_id,
                                   ns_node_id_t child_id) {
  mock_host_state_t *st = (mock_host_state_t *)ctx;
  (void)parent_id;
  (void)child_id;
  st->detach_child_count++;
}

static void mock_host_apply_frame(void *ctx, ns_node_id_t node_id,
                                  const ns_rect_t *rect) {
  mock_host_state_t *st = (mock_host_state_t *)ctx;
  st->apply_frame_count++;
  if (node_id < 32u) {
    st->applied_frames[node_id] = *rect;
  }
}

static void mock_host_dispatch_op(void *ctx, uint8_t opcode, uint16_t prop_id,
                                  ns_node_id_t node_id, uint32_t arg0,
                                  uint32_t arg1) {
  mock_host_state_t *st = (mock_host_state_t *)ctx;
  st->dispatch_op_count++;
  st->last_op = opcode;
  st->last_prop_id = prop_id;
  st->last_node_id = node_id;
  st->last_arg0 = arg0;
  st->last_arg1 = arg1;
  if (opcode == NS_OP_HOST_SET_BG_COLOR) {
    st->last_bg_color = arg0;
  } else if (opcode == NS_OP_HOST_SET_OPACITY) {
    st->last_opacity = ns_bits_to_f32(arg0);
  } else if (opcode == NS_OP_HOST_SET_VISIBILITY) {
    st->last_visibility = arg0;
  } else if (opcode == NS_OP_HOST_SET_CLIP) {
    st->last_clip = arg0;
  } else if (opcode == NS_OP_HOST_SET_A11Y_I32) {
    st->a11y_i32_count++;
    st->last_a11y_prop = prop_id;
    st->last_a11y_i32 = arg0;
  }
}

static void mock_host_dispatch_op_slab(void *ctx, uint8_t opcode,
                                       uint16_t prop_id, ns_node_id_t node_id,
                                       const uint8_t *slab_data,
                                       uint32_t slab_len) {
  mock_host_state_t *st = (mock_host_state_t *)ctx;
  st->slab_op_count++;
  st->last_slab_opcode = opcode;
  st->last_slab_prop = prop_id;
  st->last_slab_node_id = node_id;
  st->last_slab_ptr = slab_data;
  st->last_slab_len = slab_len;
  if (slab_data != NULL && slab_len < sizeof(st->last_slab_text)) {
    memcpy(st->last_slab_bytes, slab_data, (size_t)slab_len);
    memcpy(st->last_slab_text, slab_data, (size_t)slab_len);
    st->last_slab_text[slab_len] = '\0';
  }
}

static const ns_host_vtable_t MOCK_HOST_VTABLE = {
    mock_host_create_view,      mock_host_destroy_view,
    mock_host_attach_child,     mock_host_detach_child,
    mock_host_apply_frame,      mock_host_dispatch_op,
    mock_host_dispatch_op_slab, NULL};

static const ns_host_vtable_t MOCK_HOST_DYNAMIC_VTABLE = {
    mock_host_create_view,         mock_host_destroy_view,
    mock_host_attach_child,        mock_host_detach_child,
    mock_host_apply_frame,         mock_host_dispatch_op,
    mock_host_dispatch_op_slab,    mock_host_create_dynamic_view};

/* =========================================================================
 * Mock widget handler
 * ========================================================================= */
typedef struct mock_widget_state {
  uint32_t call_count;
  uint8_t last_opcode;
  uint16_t last_prop_id;
  ns_node_id_t last_node_id;
  uint32_t last_arg0;
  uint32_t last_arg1;
  const uint8_t *last_slab_ptr;
  uint32_t last_slab_len;
  char captured_text[128];
} mock_widget_state_t;

static void mock_widget_dispatch(void *ctx, uint8_t opcode, uint16_t prop_id,
                                 ns_node_id_t node_id, uint32_t arg0,
                                 uint32_t arg1, const uint8_t *slab_data,
                                 uint32_t slab_len) {
  mock_widget_state_t *st = (mock_widget_state_t *)ctx;
  st->call_count++;
  st->last_opcode = opcode;
  st->last_prop_id = prop_id;
  st->last_node_id = node_id;
  st->last_arg0 = arg0;
  st->last_arg1 = arg1;
  st->last_slab_ptr = slab_data;
  st->last_slab_len = slab_len;
  if (slab_data != NULL && slab_len < sizeof(st->captured_text)) {
    memcpy(st->captured_text, slab_data, (size_t)slab_len);
    st->captured_text[slab_len] = '\0';
  }
}

/* =========================================================================
 * Tests
 * ========================================================================= */

static void test_zero_layout_zero_host_zero_widget_boot(void) {
  ns_kernel_t *k = ns_kernel_create(NULL);
  NS_ASSERT_TRUE(k != NULL);

  size_t bytes = ns_cmd_ring_required_bytes(16u, 128u);
  void *buf = calloc(1u, bytes);
  NS_ASSERT_TRUE(buf != NULL);

  ns_cmd_ring_t ring;
  NS_ASSERT_EQ_INT(NS_OK, ns_cmd_ring_init(&ring, buf, bytes, 16u, 128u));

  /* Push full mix of kernel, layout, host, and widget commands with NO vtables
   */
  NS_ASSERT_EQ_INT(NS_OK, ns_cmd_ring_push(&ring, NS_OP_NOOP, 0u, 0u, 0u, 0u, 0u));
  NS_ASSERT_EQ_INT(NS_OK,
                   ns_cmd_ring_push(&ring, NS_OP_CREATE_NODE, 0u, 0u, 1u,
                                    NS_OP_WIDGET_VIEW, 0u));
  NS_ASSERT_EQ_INT(NS_OK,
                   ns_cmd_ring_push(&ring, NS_OP_CREATE_NODE, 0u, 0u, 2u,
                                    NS_OP_WIDGET_TEXT, 0u));
  NS_ASSERT_EQ_INT(NS_OK,
                   ns_cmd_ring_push(&ring, NS_OP_SET_ROOT, 0u, 0u, 1u, 0u, 0u));
  NS_ASSERT_EQ_INT(NS_OK,
                   ns_cmd_ring_push(&ring, NS_OP_APPEND_CHILD, 0u, 0u, 1u, 2u, 0u));
  NS_ASSERT_EQ_INT(NS_OK,
                   ns_cmd_ring_push(&ring, NS_OP_LAYOUT_SET_F32, 0u, 1u, 1u,
                                    ns_f32_to_bits(320.0f), 1u));
  NS_ASSERT_EQ_INT(NS_OK,
                   ns_cmd_ring_push(&ring, NS_OP_HOST_SET_BG_COLOR, 0u, 0u, 1u,
                                    0x112233FFu, 0u));
  NS_ASSERT_EQ_INT(NS_OK,
                   ns_cmd_ring_push_slab(&ring, NS_OP_WIDGET_TEXT, 0u, 1u, 2u,
                                         "Canvas-only boot", 16u));
  NS_ASSERT_EQ_INT(NS_OK,
                   ns_cmd_ring_push(&ring, NS_OP_COMPUTE_LAYOUT, 0u, 0u, 1u,
                                    ns_f32_to_bits(390.0f),
                                    ns_f32_to_bits(844.0f)));

  NS_ASSERT_EQ_U32(9u, ns_kernel_flush(k, &ring));
  NS_ASSERT_EQ_U32(0u, ns_cmd_ring_available(&ring));
  NS_ASSERT_EQ_U32(0u, ring.header->slab_write_pos);
  NS_ASSERT_EQ_U32(1u, ring.header->slab_reset_epoch);
  NS_ASSERT_EQ_U32(1u, ns_kernel_get_root(k));
  NS_ASSERT_EQ_U32(2u, ns_kernel_live_node_count(k));
  NS_ASSERT_EQ_U32(2u, ns_kernel_get_first_child(k, 1u));

  ns_rect_t rect = {99.0f, 99.0f, 99.0f, 99.0f};
  NS_ASSERT_EQ_INT(NS_OK, ns_kernel_get_rect(k, 1u, &rect));
  NS_ASSERT_EQ_F32(0.0f, rect.width, 0.001f);
  NS_ASSERT_EQ_F32(0.0f, rect.height, 0.001f);

  ns_kernel_destroy(k);
  free(buf);
}

static void test_full_vtable_and_widget_flush_pipeline(void) {
  mock_layout_state_t layout_st;
  mock_host_state_t host_st;
  mock_widget_state_t text_st;
  mock_widget_state_t plugin_st;
  memset(&layout_st, 0, sizeof(layout_st));
  memset(&host_st, 0, sizeof(host_st));
  memset(&text_st, 0, sizeof(text_st));
  memset(&plugin_st, 0, sizeof(plugin_st));

  ns_kernel_config_t cfg = {16u, &MOCK_LAYOUT_VTABLE, &layout_st,
                            &MOCK_HOST_VTABLE, &host_st};
  ns_kernel_t *k = ns_kernel_create(&cfg);
  NS_ASSERT_TRUE(k != NULL);

  /* Widget registration validation */
  NS_ASSERT_EQ_INT(
      NS_ERR_BAD_OPCODE,
      ns_kernel_register_widget(k, 0x9Fu, mock_widget_dispatch, &text_st));
  NS_ASSERT_EQ_INT(
      NS_OK,
      ns_kernel_register_widget(k, NS_OP_WIDGET_TEXT, mock_widget_dispatch,
                                &text_st));
  NS_ASSERT_EQ_INT(
      NS_OK,
      ns_kernel_register_widget(k, 0xB5u, mock_widget_dispatch, &plugin_st));

  size_t bytes = ns_cmd_ring_required_bytes(32u, 256u);
  void *buf = calloc(1u, bytes);
  NS_ASSERT_TRUE(buf != NULL);

  ns_cmd_ring_t ring;
  NS_ASSERT_EQ_INT(NS_OK, ns_cmd_ring_init(&ring, buf, bytes, 32u, 256u));

  /* Build tree: root(1) -> [child_a(2), child_c(4)], then insert child_b(3)
   * before child_c(4) at index 1 */
  NS_ASSERT_EQ_INT(NS_OK,
                   ns_cmd_ring_push(&ring, NS_OP_CREATE_NODE, 0u, 0u, 1u,
                                    NS_OP_WIDGET_VIEW, 0u));
  NS_ASSERT_EQ_INT(NS_OK,
                   ns_cmd_ring_push(&ring, NS_OP_CREATE_NODE, 0u, 0u, 2u,
                                    NS_OP_WIDGET_TEXT, 0u));
  NS_ASSERT_EQ_INT(NS_OK,
                   ns_cmd_ring_push(&ring, NS_OP_CREATE_NODE, 0u, 0u, 3u,
                                    0xB5u, 7u));
  NS_ASSERT_EQ_INT(NS_OK,
                   ns_cmd_ring_push(&ring, NS_OP_CREATE_NODE, 0u, 0u, 4u,
                                    NS_OP_WIDGET_IMAGE, 0u));
  NS_ASSERT_EQ_INT(NS_OK,
                   ns_cmd_ring_push(&ring, NS_OP_SET_ROOT, 0u, 0u, 1u, 0u, 0u));
  NS_ASSERT_EQ_INT(NS_OK,
                   ns_cmd_ring_push(&ring, NS_OP_APPEND_CHILD, 0u, 0u, 1u, 2u, 0u));
  NS_ASSERT_EQ_INT(NS_OK,
                   ns_cmd_ring_push(&ring, NS_OP_APPEND_CHILD, 0u, 0u, 1u, 4u, 0u));
  NS_ASSERT_EQ_INT(NS_OK,
                   ns_cmd_ring_push(&ring, NS_OP_INSERT_BEFORE, 0u, 0u, 1u, 3u, 4u));

  /* Layout ops */
  NS_ASSERT_EQ_INT(NS_OK,
                   ns_cmd_ring_push(&ring, NS_OP_LAYOUT_SET_F32, 0u, 12u, 1u,
                                    ns_f32_to_bits(240.5f), 2u));
  NS_ASSERT_EQ_INT(NS_OK,
                   ns_cmd_ring_push(&ring, NS_OP_LAYOUT_SET_I32, 0u, 3u, 1u,
                                    ns_i32_to_u32(-1), 0u));
  NS_ASSERT_EQ_INT(NS_OK,
                   ns_cmd_ring_push(&ring, NS_OP_LAYOUT_SET_EDGES_F32, 0u, 8u,
                                    1u, ns_f32_to_bits(16.0f), 0x0Fu));
  NS_ASSERT_EQ_INT(NS_OK,
                   ns_cmd_ring_push(&ring, NS_OP_LAYOUT_RESET_STYLE, 0u, 0u, 4u,
                                    0u, 0u));

  /* Host ops */
  NS_ASSERT_EQ_INT(NS_OK,
                   ns_cmd_ring_push(&ring, NS_OP_HOST_SET_BG_COLOR, 0u, 0u, 1u,
                                    0xFF00AAFFu, 0u));
  NS_ASSERT_EQ_INT(NS_OK,
                   ns_cmd_ring_push(&ring, NS_OP_HOST_SET_OPACITY, 0u, 0u, 1u,
                                    ns_f32_to_bits(0.75f), 0u));
  NS_ASSERT_EQ_INT(NS_OK,
                   ns_cmd_ring_push(&ring, NS_OP_HOST_SET_VISIBILITY, 0u, 0u, 1u,
                                    NS_VISIBILITY_HIDDEN, 0u));
  NS_ASSERT_EQ_INT(NS_OK,
                   ns_cmd_ring_push(&ring, NS_OP_HOST_SET_CLIP, 0u, 0u, 1u, 1u,
                                    0u));

  /* Widget ops: zero-copy UTF-8 slab string + custom plugin numeric prop */
  const char *msg = "Hello @ns-experiment!";
  NS_ASSERT_EQ_INT(NS_OK,
                   ns_cmd_ring_push_slab(&ring, NS_OP_WIDGET_TEXT, 0u, 1u, 2u,
                                         msg, (uint32_t)strlen(msg)));
  NS_ASSERT_EQ_INT(NS_OK,
                   ns_cmd_ring_push(&ring, 0xB5u, 0u, 42u, 3u, 1234u, 5678u));

  /* Compute layout */
  NS_ASSERT_EQ_INT(NS_OK,
                   ns_cmd_ring_push(&ring, NS_OP_COMPUTE_LAYOUT, 0u, 0u, 1u,
                                    ns_f32_to_bits(412.0f),
                                    ns_f32_to_bits(915.0f)));

  NS_ASSERT_EQ_U32(19u, ns_kernel_flush(k, &ring));

  /* Verify layout vtable invocations */
  NS_ASSERT_EQ_U32(4u, layout_st.create_count);
  NS_ASSERT_EQ_U32(2u, layout_st.add_child_count);
  NS_ASSERT_EQ_U32(1u, layout_st.insert_child_count);
  NS_ASSERT_EQ_U32(1u, layout_st.last_insert_index);
  NS_ASSERT_EQ_U32(1u, layout_st.style_f32_count);
  NS_ASSERT_EQ_U32(12u, layout_st.last_f32_prop);
  NS_ASSERT_EQ_F32(240.5f, layout_st.last_f32_val, 0.001f);
  NS_ASSERT_EQ_U32(2u, layout_st.last_f32_unit);
  NS_ASSERT_EQ_U32(1u, layout_st.style_i32_count);
  NS_ASSERT_EQ_INT(-1, layout_st.last_i32_val);
  NS_ASSERT_EQ_U32(1u, layout_st.style_edges_count);
  NS_ASSERT_EQ_F32(16.0f, layout_st.last_edges_val, 0.001f);
  NS_ASSERT_EQ_U32(0x0Fu, layout_st.last_edges_mask);
  NS_ASSERT_EQ_U32(1u, layout_st.reset_style_count);
  NS_ASSERT_EQ_U32(1u, layout_st.compute_count);
  NS_ASSERT_EQ_U32(1u, layout_st.last_compute_root);
  NS_ASSERT_EQ_F32(412.0f, layout_st.last_avail_w, 0.001f);
  NS_ASSERT_EQ_F32(915.0f, layout_st.last_avail_h, 0.001f);

  /* Verify host vtable invocations */
  NS_ASSERT_EQ_U32(4u, host_st.create_view_count);
  NS_ASSERT_EQ_U32(3u, host_st.attach_child_count);
  NS_ASSERT_EQ_U32(1u, host_st.last_attach_index);
  NS_ASSERT_EQ_U32(4u, host_st.dispatch_op_count);
  NS_ASSERT_EQ_U32(0xFF00AAFFu, host_st.last_bg_color);
  NS_ASSERT_EQ_F32(0.75f, host_st.last_opacity, 0.001f);
  NS_ASSERT_EQ_U32(NS_VISIBILITY_HIDDEN, host_st.last_visibility);
  NS_ASSERT_EQ_U32(1u, host_st.last_clip);
  NS_ASSERT_EQ_U32(4u, host_st.apply_frame_count);
  NS_ASSERT_EQ_F32(412.0f, host_st.applied_frames[1].width, 0.001f);
  NS_ASSERT_EQ_F32(915.0f, host_st.applied_frames[1].height, 0.001f);
  NS_ASSERT_EQ_F32(20.0f, host_st.applied_frames[2].x, 0.001f);

  /* Sync read API returns computed rects */
  ns_rect_t r1 = {0};
  ns_rect_t r3 = {0};
  NS_ASSERT_EQ_INT(NS_OK, ns_kernel_get_rect(k, 1u, &r1));
  NS_ASSERT_EQ_INT(NS_OK, ns_kernel_get_rect(k, 3u, &r3));
  NS_ASSERT_EQ_F32(412.0f, r1.width, 0.001f);
  NS_ASSERT_EQ_F32(30.0f, r3.x, 0.001f);

  /* Verify widget zero-copy slab pointer landed inside ring->slab */
  NS_ASSERT_EQ_U32(1u, text_st.call_count);
  NS_ASSERT_EQ_U32(NS_OP_WIDGET_TEXT, text_st.last_opcode);
  NS_ASSERT_EQ_U32(1u, text_st.last_prop_id);
  NS_ASSERT_EQ_U32(2u, text_st.last_node_id);
  NS_ASSERT_TRUE(text_st.last_slab_ptr == ring.slab);
  NS_ASSERT_EQ_U32((uint32_t)strlen(msg), text_st.last_slab_len);
  NS_ASSERT_EQ_BYTES(msg, text_st.captured_text, strlen(msg));

  NS_ASSERT_EQ_U32(1u, plugin_st.call_count);
  NS_ASSERT_EQ_U32(0xB5u, plugin_st.last_opcode);
  NS_ASSERT_EQ_U32(42u, plugin_st.last_prop_id);
  NS_ASSERT_EQ_U32(1234u, plugin_st.last_arg0);
  NS_ASSERT_EQ_U32(5678u, plugin_st.last_arg1);
  NS_ASSERT_TRUE(plugin_st.last_slab_ptr == NULL);

  /* Push remove + destroy via ring and verify post-order destruction */
  NS_ASSERT_EQ_INT(NS_OK,
                   ns_cmd_ring_push(&ring, NS_OP_REMOVE_CHILD, 0u, 0u, 1u, 4u,
                                    0u));
  NS_ASSERT_EQ_INT(NS_OK,
                   ns_cmd_ring_push(&ring, NS_OP_DESTROY_NODE, 0u, 0u, 1u, 0u,
                                    0u));
  NS_ASSERT_EQ_U32(2u, ns_kernel_flush(k, &ring));

  NS_ASSERT_EQ_U32(3u, layout_st.remove_child_count);
  NS_ASSERT_EQ_U32(3u, host_st.detach_child_count);
  NS_ASSERT_EQ_U32(3u, layout_st.destroy_count);
  NS_ASSERT_EQ_U32(3u, host_st.destroy_view_count);
  /* Children 2 and 3 must be destroyed before root 1 */
  NS_ASSERT_EQ_U32(2u, layout_st.destroyed_order[0]);
  NS_ASSERT_EQ_U32(3u, layout_st.destroyed_order[1]);
  NS_ASSERT_EQ_U32(1u, layout_st.destroyed_order[2]);
  /* Node 4 was detached before root destruction, so it remains alive */
  NS_ASSERT_EQ_U32(1u, ns_kernel_live_node_count(k));
  NS_ASSERT_EQ_INT(1, ns_kernel_node_exists(k, 4u));

  ns_kernel_destroy(k);
  /* ns_kernel_destroy must clean up remaining node 4 */
  NS_ASSERT_EQ_U32(4u, layout_st.destroy_count);
  NS_ASSERT_EQ_U32(4u, host_st.destroy_view_count);

  free(buf);
}

static void test_oob_slab_and_dead_node_safety(void) {
  mock_widget_state_t text_st;
  memset(&text_st, 0, sizeof(text_st));

  ns_kernel_t *k = ns_kernel_create(NULL);
  NS_ASSERT_TRUE(k != NULL);
  NS_ASSERT_EQ_INT(
      NS_OK,
      ns_kernel_register_widget(k, NS_OP_WIDGET_TEXT, mock_widget_dispatch,
                                &text_st));

  ns_node_id_t live = ns_kernel_create_node(k, NS_OP_WIDGET_TEXT, 0u);
  NS_ASSERT_EQ_U32(1u, live);

  size_t bytes = ns_cmd_ring_required_bytes(8u, 32u);
  void *buf = calloc(1u, bytes);
  NS_ASSERT_TRUE(buf != NULL);

  ns_cmd_ring_t ring;
  NS_ASSERT_EQ_INT(NS_OK, ns_cmd_ring_init(&ring, buf, bytes, 8u, 32u));

  /* Craft malicious/corrupt slab payload exceeding slab_capacity */
  NS_ASSERT_EQ_INT(NS_OK,
                   ns_cmd_ring_push(&ring, NS_OP_WIDGET_TEXT,
                                    NS_CMD_FLAG_SLAB_PAYLOAD, 1u, live, 20u,
                                    16u));
  /* Craft u32 addition wrap-around offset + len */
  NS_ASSERT_EQ_INT(NS_OK,
                   ns_cmd_ring_push(&ring, NS_OP_WIDGET_TEXT,
                                    NS_CMD_FLAG_SLAB_PAYLOAD, 1u, live,
                                    0xFFFFFFF0u, 32u));
  /* Command targeting nonexistent node 999 */
  NS_ASSERT_EQ_INT(NS_OK,
                   ns_cmd_ring_push(&ring, NS_OP_WIDGET_TEXT, 0u, 1u, 999u, 0u,
                                    0u));

  NS_ASSERT_EQ_U32(3u, ns_kernel_flush(k, &ring));
  NS_ASSERT_EQ_U32(0u, text_st.call_count);

  /* Unregistering widget stops further dispatches */
  NS_ASSERT_EQ_INT(NS_OK, ns_kernel_unregister_widget(k, NS_OP_WIDGET_TEXT));
  NS_ASSERT_EQ_INT(NS_OK,
                   ns_cmd_ring_push(&ring, NS_OP_WIDGET_TEXT, 0u, 1u, live, 0u,
                                    0u));
  NS_ASSERT_EQ_U32(1u, ns_kernel_flush(k, &ring));
  NS_ASSERT_EQ_U32(0u, text_st.call_count);

  /* Dead node get_rect returns NS_ERR_NOT_FOUND */
  ns_rect_t rect = {0};
  NS_ASSERT_EQ_INT(NS_ERR_NOT_FOUND, ns_kernel_get_rect(k, 999u, &rect));

  ns_kernel_destroy(k);
  free(buf);
}

static void test_runtime_vtable_swap_and_auto_alloc_create(void) {
  mock_layout_state_t layout_st;
  mock_host_state_t host_st;
  memset(&layout_st, 0, sizeof(layout_st));
  memset(&host_st, 0, sizeof(host_st));

  /* Start with zero vtables and zero slab capacity */
  ns_kernel_t *k = ns_kernel_create(NULL);
  NS_ASSERT_TRUE(k != NULL);

  size_t bytes = ns_cmd_ring_required_bytes(8u, 0u);
  void *buf = calloc(1u, bytes);
  NS_ASSERT_TRUE(buf != NULL);

  ns_cmd_ring_t ring;
  NS_ASSERT_EQ_INT(NS_OK, ns_cmd_ring_init(&ring, buf, bytes, 8u, 0u));

  /* Empty flush returns 0 and does not bump slab_reset_epoch */
  NS_ASSERT_EQ_U32(0u, ns_kernel_flush(k, &ring));
  NS_ASSERT_EQ_U32(0u, ring.header->slab_reset_epoch);

  /* Hot-swap layout & host vtables at runtime */
  ns_kernel_set_layout_vtable(k, &MOCK_LAYOUT_VTABLE, &layout_st);
  ns_kernel_set_host_vtable(k, &MOCK_HOST_VTABLE, &host_st);

  /* CREATE_NODE with node_id == 0 allocates via kernel free-list (id = 1) */
  NS_ASSERT_EQ_INT(NS_OK,
                   ns_cmd_ring_push(&ring, NS_OP_CREATE_NODE, 0u, 0u,
                                    NS_NODE_ID_NULL, NS_OP_WIDGET_VIEW, 0u));
  NS_ASSERT_EQ_INT(NS_OK,
                   ns_cmd_ring_push(&ring, NS_OP_SET_ROOT, 0u, 0u, 1u, 0u, 0u));
  /* COMPUTE_LAYOUT with node_id == 0 defaults to kernel->root_id */
  NS_ASSERT_EQ_INT(NS_OK,
                   ns_cmd_ring_push(&ring, NS_OP_COMPUTE_LAYOUT, 0u, 0u,
                                    NS_NODE_ID_NULL, ns_f32_to_bits(128.0f),
                                    ns_f32_to_bits(256.0f)));
  NS_ASSERT_EQ_U32(3u, ns_kernel_flush(k, &ring));

  NS_ASSERT_EQ_U32(1u, ns_kernel_live_node_count(k));
  NS_ASSERT_EQ_U32(1u, layout_st.compute_count);
  NS_ASSERT_EQ_U32(1u, host_st.apply_frame_count);

  /* Detach vtables back to NULL cleanly */
  ns_kernel_set_layout_vtable(k, NULL, NULL);
  ns_kernel_set_host_vtable(k, NULL, NULL);
  NS_ASSERT_EQ_INT(NS_OK,
                   ns_cmd_ring_push(&ring, NS_OP_COMPUTE_LAYOUT, 0u, 0u, 1u,
                                    ns_f32_to_bits(64.0f),
                                    ns_f32_to_bits(64.0f)));
  NS_ASSERT_EQ_U32(1u, ns_kernel_flush(k, &ring));
  NS_ASSERT_EQ_U32(1u, layout_st.compute_count);

  /* Cached rect from previous layout remains readable via sync API */
  ns_rect_t cached = {0};
  NS_ASSERT_EQ_INT(NS_OK, ns_kernel_get_rect(k, 1u, &cached));
  NS_ASSERT_EQ_F32(128.0f, cached.width, 0.001f);
  NS_ASSERT_EQ_F32(256.0f, cached.height, 0.001f);

  ns_kernel_destroy(k);
  free(buf);
}

static void test_host_a11y_numeric_and_slab_dispatch(void) {
  mock_host_state_t host_st;
  memset(&host_st, 0, sizeof(host_st));

  ns_kernel_config_t cfg = {0};
  cfg.host_vtable = &MOCK_HOST_VTABLE;
  cfg.host_ctx = &host_st;

  ns_kernel_t *k = ns_kernel_create(&cfg);
  NS_ASSERT_TRUE(k != NULL);

  size_t bytes = ns_cmd_ring_required_bytes(16u, 256u);
  void *buf = calloc(1u, bytes);
  NS_ASSERT_TRUE(buf != NULL);

  ns_cmd_ring_t ring;
  NS_ASSERT_EQ_INT(NS_OK, ns_cmd_ring_init(&ring, buf, bytes, 16u, 256u));

  /* Node 1 (plain) and Node 2 (annotated with lazy a11y role + label) */
  NS_ASSERT_EQ_INT(NS_OK,
                   ns_cmd_ring_push(&ring, NS_OP_CREATE_NODE, 0u, 0u, 1u,
                                    NS_OP_WIDGET_VIEW, 0u));
  NS_ASSERT_EQ_INT(NS_OK,
                   ns_cmd_ring_push(&ring, NS_OP_CREATE_NODE, 0u, 0u, 2u,
                                    NS_OP_WIDGET_VIEW, 0u));
  NS_ASSERT_EQ_INT(NS_OK,
                   ns_cmd_ring_push(&ring, NS_OP_HOST_SET_A11Y_I32, 0u,
                                    NS_A11Y_PROP_ROLE, 2u, 1u, 0u));
  NS_ASSERT_EQ_INT(NS_OK,
                   ns_cmd_ring_push_slab(&ring, NS_OP_HOST_SET_A11Y_STR, 0u,
                                         NS_A11Y_PROP_LABEL, 2u,
                                         "Submit Order", 12u));

  NS_ASSERT_EQ_U32(4u, ns_kernel_flush(k, &ring));
  NS_ASSERT_EQ_U32(1u, host_st.a11y_i32_count);
  NS_ASSERT_EQ_U32(NS_A11Y_PROP_ROLE, host_st.last_a11y_prop);
  NS_ASSERT_EQ_U32(1u, host_st.last_a11y_i32);
  NS_ASSERT_EQ_U32(1u, host_st.slab_op_count);
  NS_ASSERT_EQ_U32(NS_OP_HOST_SET_A11Y_STR, host_st.last_slab_opcode);
  NS_ASSERT_EQ_U32(NS_A11Y_PROP_LABEL, host_st.last_slab_prop);
  NS_ASSERT_TRUE(strcmp(host_st.last_slab_text, "Submit Order") == 0);

  ns_kernel_destroy(k);
  free(buf);
}

static void test_dynamic_wire_create_and_widget_dispatch(void) {
  mock_layout_state_t layout_st;
  mock_host_state_t host_st;
  mock_widget_state_t dyn_st;
  memset(&layout_st, 0, sizeof(layout_st));
  memset(&host_st, 0, sizeof(host_st));
  memset(&dyn_st, 0, sizeof(dyn_st));

  NS_ASSERT_EQ_U32(16u, (uint32_t)sizeof(ns_cmd_slot_t));
  NS_ASSERT_EQ_U32(0x09u, (uint32_t)NS_OP_CREATE_DYNAMIC);
  NS_ASSERT_EQ_U32(0xFFu, (uint32_t)NS_OP_WIDGET_DYNAMIC);
  NS_ASSERT_EQ_INT(NS_SUBSYSTEM_KERNEL,
                   ns_opcode_subsystem(NS_OP_CREATE_DYNAMIC));
  NS_ASSERT_EQ_INT(NS_SUBSYSTEM_WIDGET,
                   ns_opcode_subsystem(NS_OP_WIDGET_DYNAMIC));

  ns_kernel_config_t cfg = {16u, &MOCK_LAYOUT_VTABLE, &layout_st,
                            &MOCK_HOST_DYNAMIC_VTABLE, &host_st};
  ns_kernel_t *k = ns_kernel_create(&cfg);
  NS_ASSERT_TRUE(k != NULL);

  NS_ASSERT_EQ_INT(
      NS_OK,
      ns_kernel_register_widget(k, NS_OP_WIDGET_DYNAMIC, mock_widget_dispatch,
                                &dyn_st));

  size_t bytes = ns_cmd_ring_required_bytes(16u, 256u);
  void *buf = calloc(1u, bytes);
  NS_ASSERT_TRUE(buf != NULL);

  ns_cmd_ring_t ring;
  NS_ASSERT_EQ_INT(NS_OK, ns_cmd_ring_init(&ring, buf, bytes, 16u, 256u));

  /* Reject invalid widget_type_id == 0 without creating a node */
  NS_ASSERT_EQ_INT(NS_OK,
                   ns_cmd_ring_push(&ring, NS_OP_CREATE_DYNAMIC, 0u, 0u, 99u,
                                    15u, 0u));

  /* Reject UINT32_MAX node_id without u32 overflow / OOB write */
  NS_ASSERT_EQ_INT(
      NS_ERR_OUT_OF_MEMORY,
      ns_kernel_create_dynamic_node_with_id(k, UINT32_MAX, 1u, 15u, 0u));
  NS_ASSERT_EQ_INT(
      NS_ERR_OUT_OF_MEMORY,
      ns_kernel_create_node_with_id(k, UINT32_MAX, NS_OP_WIDGET_VIEW, 0u));
  NS_ASSERT_EQ_INT(NS_OK,
                   ns_cmd_ring_push(&ring, NS_OP_CREATE_DYNAMIC, 0u, 1u,
                                    UINT32_MAX, 15u, 0u));

  /* Explicit node_id = 10, max 16-bit widget_type_id = 65535, backend = 15, flags = 0x12345678 */
  NS_ASSERT_EQ_INT(NS_OK,
                   ns_cmd_ring_push(&ring, NS_OP_CREATE_DYNAMIC, 0u, 65535u,
                                    10u, 15u, 0x12345678u));

  /* Auto-allocated node_id (NS_NODE_ID_NULL -> id 1), widget_type_id = 42000, backend = 0 (auto) */
  NS_ASSERT_EQ_INT(NS_OK,
                   ns_cmd_ring_push(&ring, NS_OP_CREATE_DYNAMIC, 0u, 42000u,
                                    NS_NODE_ID_NULL, 0u, 7u));

  /* Dynamic widget numeric prop with max 16-bit prop_id = 65535 */
  NS_ASSERT_EQ_INT(NS_OK,
                   ns_cmd_ring_push(&ring, NS_OP_WIDGET_DYNAMIC, 0u, 65535u,
                                    10u, 0xDEADBEEFu, 42u));

  /* Dynamic widget zero-copy UTF-8 slab prop with high 16-bit prop_id = 60000 */
  const char *badge_text = "Dynamic Wire 65535!";
  NS_ASSERT_EQ_INT(NS_OK,
                   ns_cmd_ring_push_slab(&ring, NS_OP_WIDGET_DYNAMIC, 0u,
                                         60000u, 10u, badge_text,
                                         (uint32_t)strlen(badge_text)));

  /* Standard host op on dynamic node must work seamlessly */
  NS_ASSERT_EQ_INT(NS_OK,
                   ns_cmd_ring_push(&ring, NS_OP_HOST_SET_BG_COLOR, 0u, 0u, 10u,
                                    0xFF224466u, 0u));

  NS_ASSERT_EQ_U32(7u, ns_kernel_flush(k, &ring));

  NS_ASSERT_EQ_INT(0, ns_kernel_node_exists(k, 99u));
  NS_ASSERT_EQ_INT(0, ns_kernel_node_exists(k, UINT32_MAX));
  NS_ASSERT_EQ_INT(1, ns_kernel_node_exists(k, 10u));
  NS_ASSERT_EQ_INT(1, ns_kernel_node_exists(k, 1u));
  NS_ASSERT_EQ_U32(2u, ns_kernel_live_node_count(k));
  NS_ASSERT_EQ_U32(NS_OP_WIDGET_DYNAMIC, ns_kernel_get_widget_opcode(k, 10u));
  NS_ASSERT_EQ_U32(65535u, ns_kernel_get_widget_type_id(k, 10u));
  NS_ASSERT_EQ_U32(NS_OP_WIDGET_DYNAMIC, ns_kernel_get_widget_opcode(k, 1u));
  NS_ASSERT_EQ_U32(42000u, ns_kernel_get_widget_type_id(k, 1u));

  /* Verify host create_dynamic_view invocations */
  NS_ASSERT_EQ_U32(2u, host_st.create_dynamic_count);
  NS_ASSERT_EQ_U32(0u, host_st.create_view_count);
  NS_ASSERT_EQ_U32(1u, host_st.last_dynamic_node_id);
  NS_ASSERT_EQ_U32(42000u, host_st.last_dynamic_widget_type_id);
  NS_ASSERT_EQ_U32(0u, host_st.last_dynamic_backend_id);
  NS_ASSERT_EQ_U32(7u, host_st.last_dynamic_create_flags);
  NS_ASSERT_EQ_U32(2u, layout_st.create_count);
  NS_ASSERT_EQ_U32(0xFF224466u, host_st.last_bg_color);

  /* Verify NS_OP_WIDGET_DYNAMIC dispatched both numeric & zero-copy slab ops */
  NS_ASSERT_EQ_U32(2u, dyn_st.call_count);
  NS_ASSERT_EQ_U32(NS_OP_WIDGET_DYNAMIC, dyn_st.last_opcode);
  NS_ASSERT_EQ_U32(60000u, dyn_st.last_prop_id);
  NS_ASSERT_EQ_U32(10u, dyn_st.last_node_id);
  NS_ASSERT_TRUE(dyn_st.last_slab_ptr == ring.slab);
  NS_ASSERT_EQ_U32((uint32_t)strlen(badge_text), dyn_st.last_slab_len);
  NS_ASSERT_EQ_BYTES(badge_text, dyn_st.captured_text, strlen(badge_text));

  /* Verify create_view fallback when create_dynamic_view == NULL */
  memset(&host_st, 0, sizeof(host_st));
  ns_kernel_set_host_vtable(k, &MOCK_HOST_VTABLE, &host_st);

  NS_ASSERT_EQ_INT(NS_OK,
                   ns_cmd_ring_push(&ring, NS_OP_CREATE_DYNAMIC, 0u, 0xBEEFu,
                                    20u, 0x000Fu, 0u));
  NS_ASSERT_EQ_U32(1u, ns_kernel_flush(k, &ring));

  NS_ASSERT_EQ_U32(0u, host_st.create_dynamic_count);
  NS_ASSERT_EQ_U32(1u, host_st.create_view_count);
  NS_ASSERT_EQ_U32(NS_OP_WIDGET_DYNAMIC, host_st.last_create_opcode);
  NS_ASSERT_EQ_U32(0xBEEF000Fu, host_st.last_create_flags);

  ns_kernel_destroy(k);
  free(buf);
}

static void test_host_transform_and_animation_dispatch(void) {
  mock_host_state_t host_st;
  memset(&host_st, 0, sizeof(host_st));

  /* Verify opcode values, subsystem classification, and NSA1 header constants */
  NS_ASSERT_EQ_U32(0x67u, (uint32_t)NS_OP_HOST_SET_TRANSFORM);
  NS_ASSERT_EQ_U32(0x68u, (uint32_t)NS_OP_HOST_ANIM_SUBMIT);
  NS_ASSERT_EQ_U32(0x69u, (uint32_t)NS_OP_HOST_ANIM_CONTROL);
  NS_ASSERT_EQ_INT(NS_SUBSYSTEM_HOST,
                   ns_opcode_subsystem(NS_OP_HOST_SET_TRANSFORM));
  NS_ASSERT_EQ_INT(NS_SUBSYSTEM_HOST,
                   ns_opcode_subsystem(NS_OP_HOST_ANIM_SUBMIT));
  NS_ASSERT_EQ_INT(NS_SUBSYSTEM_HOST,
                   ns_opcode_subsystem(NS_OP_HOST_ANIM_CONTROL));
  NS_ASSERT_EQ_U32(0x4E534131u, NS_ANIM_PROGRAM_MAGIC);
  NS_ASSERT_EQ_U32(1u, NS_ANIM_PROGRAM_VERSION);

  ns_kernel_config_t cfg = {0};
  cfg.host_vtable = &MOCK_HOST_VTABLE;
  cfg.host_ctx = &host_st;

  ns_kernel_t *k = ns_kernel_create(&cfg);
  NS_ASSERT_TRUE(k != NULL);

  size_t bytes = ns_cmd_ring_required_bytes(16u, 256u);
  void *buf = calloc(1u, bytes);
  NS_ASSERT_TRUE(buf != NULL);

  ns_cmd_ring_t ring;
  NS_ASSERT_EQ_INT(NS_OK, ns_cmd_ring_init(&ring, buf, bytes, 16u, 256u));

  NS_ASSERT_EQ_INT(NS_OK,
                   ns_cmd_ring_push(&ring, NS_OP_CREATE_NODE, 0u, 0u, 1u,
                                    NS_OP_WIDGET_VIEW, 0u));

  /* NS_OP_HOST_SET_TRANSFORM: f32 bits, prop_id, and unit */
  const uint32_t tx_bits = ns_f32_to_bits(-42.5f);
  NS_ASSERT_EQ_INT(NS_OK,
                   ns_cmd_ring_push(&ring, NS_OP_HOST_SET_TRANSFORM, 0u,
                                    NS_TRANSFORM_TRANSLATE_X, 1u, tx_bits, 2u));
  NS_ASSERT_EQ_U32(2u, ns_kernel_flush(k, &ring));
  NS_ASSERT_EQ_U32(1u, host_st.dispatch_op_count);
  NS_ASSERT_EQ_U32(NS_OP_HOST_SET_TRANSFORM, host_st.last_op);
  NS_ASSERT_EQ_U32(NS_TRANSFORM_TRANSLATE_X, host_st.last_prop_id);
  NS_ASSERT_EQ_U32(1u, host_st.last_node_id);
  NS_ASSERT_EQ_U32(tx_bits, host_st.last_arg0);
  NS_ASSERT_EQ_F32(-42.5f, ns_bits_to_f32(host_st.last_arg0), 0.0001f);
  NS_ASSERT_EQ_U32(2u, host_st.last_arg1);

  /* NS_OP_HOST_ANIM_SUBMIT: zero-copy binary "NSA1" slab payload */
  const uint8_t nsa1_payload[16] = {
      0x31u, 0x41u, 0x53u, 0x4Eu, /* magic "NSA1" LE (0x4E534131) */
      0x01u, 0x00u, 0x00u, 0x00u, /* version = 1 LE */
      0x02u, 0x00u, 0x00u, 0x00u, /* kind = NS_ANIM_KIND_SPRING */
      0x31u, 0x00u, 0x00u, 0x00u  /* flags = FILL_FORWARDS | INTERRUPT_EXISTING */
  };
  NS_ASSERT_EQ_INT(NS_OK,
                   ns_cmd_ring_push_slab(&ring, NS_OP_HOST_ANIM_SUBMIT, 0u,
                                         NS_ANIM_KIND_SPRING, 1u, nsa1_payload,
                                         (uint32_t)sizeof(nsa1_payload)));
  NS_ASSERT_EQ_U32(1u, ns_kernel_flush(k, &ring));
  NS_ASSERT_EQ_U32(1u, host_st.slab_op_count);
  NS_ASSERT_EQ_U32(NS_OP_HOST_ANIM_SUBMIT, host_st.last_slab_opcode);
  NS_ASSERT_EQ_U32(NS_ANIM_KIND_SPRING, host_st.last_slab_prop);
  NS_ASSERT_EQ_U32(1u, host_st.last_slab_node_id);
  NS_ASSERT_TRUE(host_st.last_slab_ptr == ring.slab);
  NS_ASSERT_EQ_U32((uint32_t)sizeof(nsa1_payload), host_st.last_slab_len);
  NS_ASSERT_EQ_BYTES(nsa1_payload, host_st.last_slab_bytes,
                     sizeof(nsa1_payload));

  /* NS_OP_HOST_ANIM_CONTROL: action, anim_id, and arg1 */
  const uint32_t seek_bits = ns_f32_to_bits(0.5f);
  NS_ASSERT_EQ_INT(NS_OK,
                   ns_cmd_ring_push(&ring, NS_OP_HOST_ANIM_CONTROL, 0u,
                                    NS_ANIM_CTRL_SEEK, 1u, 99u, seek_bits));
  NS_ASSERT_EQ_U32(1u, ns_kernel_flush(k, &ring));
  NS_ASSERT_EQ_U32(2u, host_st.dispatch_op_count);
  NS_ASSERT_EQ_U32(NS_OP_HOST_ANIM_CONTROL, host_st.last_op);
  NS_ASSERT_EQ_U32(NS_ANIM_CTRL_SEEK, host_st.last_prop_id);
  NS_ASSERT_EQ_U32(1u, host_st.last_node_id);
  NS_ASSERT_EQ_U32(99u, host_st.last_arg0);
  NS_ASSERT_EQ_U32(seek_bits, host_st.last_arg1);
  NS_ASSERT_EQ_F32(0.5f, ns_bits_to_f32(host_st.last_arg1), 0.0001f);

  ns_kernel_destroy(k);
  free(buf);
}

static void test_layout_str_and_css_block_dispatch(void) {
  mock_layout_state_t layout_st;
  memset(&layout_st, 0, sizeof(layout_st));

  NS_ASSERT_EQ_U32(0x24u, (uint32_t)NS_OP_LAYOUT_SET_STR);
  NS_ASSERT_EQ_U32(0x25u, (uint32_t)NS_OP_APPLY_CSS_BLOCK);
  NS_ASSERT_EQ_INT(NS_SUBSYSTEM_LAYOUT,
                   ns_opcode_subsystem(NS_OP_LAYOUT_SET_STR));
  NS_ASSERT_EQ_INT(NS_SUBSYSTEM_LAYOUT,
                   ns_opcode_subsystem(NS_OP_APPLY_CSS_BLOCK));
  NS_ASSERT_EQ_U32(40u, (uint32_t)NS_STYLE_PROP_ABS_LEFT);
  NS_ASSERT_EQ_U32(60u, (uint32_t)NS_STYLE_PROP_GRID_TEMPLATE_COLS);
  NS_ASSERT_EQ_U32(82u, (uint32_t)NS_STYLE_PROP_GRID_TEMPLATE_AREAS);
  NS_ASSERT_EQ_U32(88u, (uint32_t)NS_STYLE_PROP_CLEAR);

  ns_kernel_config_t cfg = {0};
  cfg.layout_vtable = &MOCK_LAYOUT_VTABLE;
  cfg.layout_ctx = &layout_st;

  ns_kernel_t *k = ns_kernel_create(&cfg);
  NS_ASSERT_TRUE(k != NULL);

  size_t bytes = ns_cmd_ring_required_bytes(16u, 256u);
  void *buf = calloc(1u, bytes);
  NS_ASSERT_TRUE(buf != NULL);

  ns_cmd_ring_t ring;
  NS_ASSERT_EQ_INT(NS_OK, ns_cmd_ring_init(&ring, buf, bytes, 16u, 256u));

  const char *grid_cols = "repeat(3, 1fr)";
  const char *css_block = "margin-inline: 12px; z-index: 5";

  NS_ASSERT_EQ_INT(NS_OK,
                   ns_cmd_ring_push(&ring, NS_OP_CREATE_NODE, 0u, 0u, 1u,
                                    NS_OP_WIDGET_VIEW, 0u));
  NS_ASSERT_EQ_INT(
      NS_OK,
      ns_cmd_ring_push_slab(&ring, NS_OP_LAYOUT_SET_STR, 0u,
                            NS_STYLE_PROP_GRID_TEMPLATE_COLS, 1u, grid_cols,
                            (uint32_t)strlen(grid_cols)));
  NS_ASSERT_EQ_INT(NS_OK,
                   ns_cmd_ring_push_slab(&ring, NS_OP_APPLY_CSS_BLOCK, 0u, 0u,
                                         1u, css_block,
                                         (uint32_t)strlen(css_block)));
  /* Out-of-bounds slab payload on layout op must be ignored safely */
  NS_ASSERT_EQ_INT(NS_OK,
                   ns_cmd_ring_push(&ring, NS_OP_APPLY_CSS_BLOCK,
                                    NS_CMD_FLAG_SLAB_PAYLOAD, 0u, 1u, 240u,
                                    32u));

  NS_ASSERT_EQ_U32(4u, ns_kernel_flush(k, &ring));
  NS_ASSERT_EQ_U32(1u, layout_st.style_str_count);
  NS_ASSERT_EQ_U32(NS_STYLE_PROP_GRID_TEMPLATE_COLS,
                   layout_st.last_style_str_prop);
  NS_ASSERT_TRUE(strcmp(layout_st.last_style_str, grid_cols) == 0);
  NS_ASSERT_EQ_U32(1u, layout_st.css_block_count);
  NS_ASSERT_TRUE(strcmp(layout_st.last_css_block, css_block) == 0);

  ns_kernel_destroy(k);
  free(buf);
}

int main(void) {
  NS_RUN_TEST(test_zero_layout_zero_host_zero_widget_boot);
  NS_RUN_TEST(test_full_vtable_and_widget_flush_pipeline);
  NS_RUN_TEST(test_oob_slab_and_dead_node_safety);
  NS_RUN_TEST(test_runtime_vtable_swap_and_auto_alloc_create);
  NS_RUN_TEST(test_host_a11y_numeric_and_slab_dispatch);
  NS_RUN_TEST(test_dynamic_wire_create_and_widget_dispatch);
  NS_RUN_TEST(test_host_transform_and_animation_dispatch);
  NS_RUN_TEST(test_layout_str_and_css_block_dispatch);
  NS_TEST_SUMMARY();
}
