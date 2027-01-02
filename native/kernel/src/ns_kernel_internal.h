#ifndef NS_KERNEL_INTERNAL_H
#define NS_KERNEL_INTERNAL_H

#include "ns_kernel.h"

#define NS_DEFAULT_INITIAL_CAPACITY 64u
#define NS_MAX_RING_CAPACITY        0x04000000u /* 64M slots = 1 GiB max */
#define NS_MAX_NODE_CAPACITY        0x01000000u /* 16M nodes ceiling */

typedef struct ns_widget_entry {
  ns_widget_dispatch_fn dispatch;
  void *ctx;
} ns_widget_entry_t;

typedef struct ns_node_slot {
  uint8_t alive;
  uint8_t widget_opcode;
  uint8_t has_rect;
  uint8_t in_free_list;
  uint16_t dirty_flags;
  uint16_t widget_type_id;
  uint32_t flags;
  ns_node_id_t parent;
  ns_node_id_t first_child;
  ns_node_id_t last_child;
  ns_node_id_t prev_sibling;
  ns_node_id_t next_sibling;
  uint32_t child_count;
  ns_node_id_t free_next;
  ns_rect_t rect;
} ns_node_slot_t;

struct ns_kernel {
  ns_node_slot_t *nodes;
  uint32_t capacity;
  uint32_t next_node_id;
  ns_node_id_t free_head;
  uint32_t live_node_count;
  ns_node_id_t root_id;

  const ns_layout_vtable_t *layout_vtable;
  void *layout_ctx;
  const ns_host_vtable_t *host_vtable;
  void *host_ctx;

  ns_widget_entry_t widgets[NS_WIDGET_OPCODE_COUNT];
};

int ns_node_alive_internal(const ns_kernel_t *kernel, ns_node_id_t node_id);
ns_result_t ns_kernel_ensure_capacity(ns_kernel_t *kernel,
                                      uint32_t min_capacity);
void ns_kernel_propagate_layout_dirty(ns_kernel_t *kernel,
                                      ns_node_id_t node_id);
ns_node_id_t ns_kernel_alloc_id(ns_kernel_t *kernel);
void ns_kernel_unlink_child_internal(ns_kernel_t *kernel,
                                     ns_node_id_t parent_id,
                                     ns_node_id_t child_id,
                                     int notify_vtables);
void ns_kernel_destroy_single_node(ns_kernel_t *kernel, ns_node_id_t node_id);

#endif /* NS_KERNEL_INTERNAL_H */
