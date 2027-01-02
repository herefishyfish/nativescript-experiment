#include "ns_kernel_internal.h"

#include <stdlib.h>

int ns_node_alive_internal(const ns_kernel_t *kernel, ns_node_id_t node_id) {
  if (kernel == NULL || node_id == NS_NODE_ID_NULL ||
      node_id >= kernel->capacity) {
    return 0;
  }
  return kernel->nodes[node_id].alive != 0u;
}

ns_result_t ns_kernel_ensure_capacity(ns_kernel_t *kernel,
                                      uint32_t min_capacity) {
  uint32_t new_capacity = 0u;
  ns_node_slot_t *grown = NULL;

  if (min_capacity <= kernel->capacity) {
    return NS_OK;
  }
  if (min_capacity > NS_MAX_NODE_CAPACITY) {
    return NS_ERR_OUT_OF_MEMORY;
  }

  new_capacity =
      kernel->capacity > 0u ? kernel->capacity : NS_DEFAULT_INITIAL_CAPACITY;
  while (new_capacity < min_capacity) {
    if (new_capacity >= (NS_MAX_NODE_CAPACITY / 2u)) {
      new_capacity = min_capacity;
      break;
    }
    new_capacity *= 2u;
  }

  grown = (ns_node_slot_t *)realloc(
      kernel->nodes, (size_t)new_capacity * sizeof(ns_node_slot_t));
  if (grown == NULL) {
    return NS_ERR_OUT_OF_MEMORY;
  }

  memset(grown + kernel->capacity, 0,
         (size_t)(new_capacity - kernel->capacity) * sizeof(ns_node_slot_t));
  kernel->nodes = grown;
  kernel->capacity = new_capacity;
  return NS_OK;
}

void ns_kernel_propagate_layout_dirty(ns_kernel_t *kernel,
                                      ns_node_id_t node_id) {
  ns_node_id_t cur = node_id;
  while (cur != NS_NODE_ID_NULL && cur < kernel->capacity &&
         kernel->nodes[cur].alive) {
    kernel->nodes[cur].dirty_flags |= (uint16_t)NS_DIRTY_LAYOUT;
    cur = kernel->nodes[cur].parent;
  }
}

ns_node_id_t ns_kernel_alloc_id(ns_kernel_t *kernel) {
  while (kernel->free_head != NS_NODE_ID_NULL) {
    ns_node_id_t id = kernel->free_head;
    ns_node_slot_t *slot = &kernel->nodes[id];
    kernel->free_head = slot->free_next;
    slot->free_next = NS_NODE_ID_NULL;
    slot->in_free_list = 0u;
    if (!slot->alive) {
      return id;
    }
  }

  while (kernel->next_node_id < NS_MAX_NODE_CAPACITY) {
    ns_node_id_t id = kernel->next_node_id++;
    if (ns_kernel_ensure_capacity(kernel, id + 1u) != NS_OK) {
      return NS_NODE_ID_NULL;
    }
    if (!kernel->nodes[id].alive) {
      return id;
    }
  }

  return NS_NODE_ID_NULL;
}

void ns_kernel_unlink_child_internal(ns_kernel_t *kernel,
                                     ns_node_id_t parent_id,
                                     ns_node_id_t child_id,
                                     int notify_vtables) {
  ns_node_slot_t *parent = &kernel->nodes[parent_id];
  ns_node_slot_t *child = &kernel->nodes[child_id];
  ns_node_id_t prev = child->prev_sibling;
  ns_node_id_t next = child->next_sibling;

  if (prev != NS_NODE_ID_NULL) {
    kernel->nodes[prev].next_sibling = next;
  } else {
    parent->first_child = next;
  }

  if (next != NS_NODE_ID_NULL) {
    kernel->nodes[next].prev_sibling = prev;
  } else {
    parent->last_child = prev;
  }

  child->parent = NS_NODE_ID_NULL;
  child->prev_sibling = NS_NODE_ID_NULL;
  child->next_sibling = NS_NODE_ID_NULL;
  if (parent->child_count > 0u) {
    parent->child_count--;
  }

  parent->dirty_flags |= (uint16_t)(NS_DIRTY_TREE | NS_DIRTY_LAYOUT);
  ns_kernel_propagate_layout_dirty(kernel, parent_id);

  if (notify_vtables) {
    if (kernel->layout_vtable != NULL &&
        kernel->layout_vtable->remove_child != NULL) {
      kernel->layout_vtable->remove_child(kernel->layout_ctx, parent_id,
                                          child_id);
    }
    if (kernel->host_vtable != NULL &&
        kernel->host_vtable->detach_child != NULL) {
      kernel->host_vtable->detach_child(kernel->host_ctx, parent_id, child_id);
    }
  }
}

void ns_kernel_destroy_single_node(ns_kernel_t *kernel, ns_node_id_t node_id) {
  ns_node_slot_t *slot = &kernel->nodes[node_id];
  uint8_t was_in_free_list = slot->in_free_list;
  ns_node_id_t saved_free_next = slot->free_next;

  if (kernel->host_vtable != NULL && kernel->host_vtable->destroy_view != NULL) {
    kernel->host_vtable->destroy_view(kernel->host_ctx, node_id);
  }
  if (kernel->layout_vtable != NULL &&
      kernel->layout_vtable->destroy_node != NULL) {
    kernel->layout_vtable->destroy_node(kernel->layout_ctx, node_id);
  }

  if (kernel->root_id == node_id) {
    kernel->root_id = NS_NODE_ID_NULL;
  }

  memset(slot, 0, sizeof(*slot));
  if (kernel->live_node_count > 0u) {
    kernel->live_node_count--;
  }

  if (was_in_free_list) {
    slot->in_free_list = 1u;
    slot->free_next = saved_free_next;
  } else {
    slot->in_free_list = 1u;
    slot->free_next = kernel->free_head;
    kernel->free_head = node_id;
  }
}

/* =========================================================================
 * ABI & Opcode classification
 * ========================================================================= */

uint32_t ns_kernel_abi_version(void) {
  return (NS_KERNEL_ABI_MAJOR << 16u) | (NS_KERNEL_ABI_MINOR << 8u) |
         NS_KERNEL_ABI_PATCH;
}

ns_subsystem_kind_t ns_opcode_subsystem(uint8_t opcode) {
  if (opcode <= NS_OPCODE_KERNEL_MAX) {
    return NS_SUBSYSTEM_KERNEL;
  }
  if (opcode <= NS_OPCODE_LAYOUT_MAX) {
    return NS_SUBSYSTEM_LAYOUT;
  }
  if (opcode <= NS_OPCODE_HOST_MAX) {
    return NS_SUBSYSTEM_HOST;
  }
  return NS_SUBSYSTEM_WIDGET;
}

/* =========================================================================
 * Kernel lifecycle & subsystem registration
 * ========================================================================= */

ns_kernel_t *ns_kernel_create(const ns_kernel_config_t *config) {
  ns_kernel_t *kernel = NULL;
  uint32_t initial_cap = NS_DEFAULT_INITIAL_CAPACITY;

  kernel = (ns_kernel_t *)calloc(1u, sizeof(ns_kernel_t));
  if (kernel == NULL) {
    return NULL;
  }

  if (config != NULL) {
    if (config->initial_node_capacity > 0u) {
      initial_cap = config->initial_node_capacity;
    }
    kernel->layout_vtable = config->layout_vtable;
    kernel->layout_ctx = config->layout_ctx;
    kernel->host_vtable = config->host_vtable;
    kernel->host_ctx = config->host_ctx;
  }

  /* Ensure slot 0 (NS_NODE_ID_NULL) and at least 1 usable node slot exist */
  if (initial_cap < 2u) {
    initial_cap = 2u;
  }
  if (initial_cap > NS_MAX_NODE_CAPACITY) {
    initial_cap = NS_MAX_NODE_CAPACITY;
  }

  kernel->nodes =
      (ns_node_slot_t *)calloc((size_t)initial_cap, sizeof(ns_node_slot_t));
  if (kernel->nodes == NULL) {
    free(kernel);
    return NULL;
  }

  kernel->capacity = initial_cap;
  kernel->next_node_id = 1u;
  kernel->free_head = NS_NODE_ID_NULL;
  kernel->live_node_count = 0u;
  kernel->root_id = NS_NODE_ID_NULL;

  return kernel;
}

void ns_kernel_destroy(ns_kernel_t *kernel) {
  uint32_t id = 0u;

  if (kernel == NULL) {
    return;
  }

  /* Destroy any remaining live nodes so host/layout vtables release cleanly */
  for (id = 1u; id < kernel->capacity; ++id) {
    if (kernel->nodes[id].alive) {
      ns_kernel_destroy_single_node(kernel, id);
    }
  }

  free(kernel->nodes);
  free(kernel);
}

void ns_kernel_set_layout_vtable(ns_kernel_t *kernel,
                                 const ns_layout_vtable_t *vtable, void *ctx) {
  if (kernel == NULL) {
    return;
  }
  kernel->layout_vtable = vtable;
  kernel->layout_ctx = ctx;
}

void ns_kernel_set_host_vtable(ns_kernel_t *kernel,
                               const ns_host_vtable_t *vtable, void *ctx) {
  if (kernel == NULL) {
    return;
  }
  kernel->host_vtable = vtable;
  kernel->host_ctx = ctx;
}

ns_result_t ns_kernel_register_widget(ns_kernel_t *kernel, uint8_t opcode,
                                      ns_widget_dispatch_fn dispatch,
                                      void *ctx) {
  uint32_t idx = 0u;

  if (kernel == NULL || dispatch == NULL) {
    return NS_ERR_INVALID_ARG;
  }
  if (opcode < NS_OPCODE_WIDGET_MIN) {
    return NS_ERR_BAD_OPCODE;
  }

  idx = (uint32_t)(opcode - NS_OPCODE_WIDGET_MIN);
  kernel->widgets[idx].dispatch = dispatch;
  kernel->widgets[idx].ctx = ctx;
  return NS_OK;
}

ns_result_t ns_kernel_unregister_widget(ns_kernel_t *kernel, uint8_t opcode) {
  uint32_t idx = 0u;

  if (kernel == NULL) {
    return NS_ERR_INVALID_ARG;
  }
  if (opcode < NS_OPCODE_WIDGET_MIN) {
    return NS_ERR_BAD_OPCODE;
  }

  idx = (uint32_t)(opcode - NS_OPCODE_WIDGET_MIN);
  kernel->widgets[idx].dispatch = NULL;
  kernel->widgets[idx].ctx = NULL;
  return NS_OK;
}
