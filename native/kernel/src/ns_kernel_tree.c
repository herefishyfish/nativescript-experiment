#include "ns_kernel_internal.h"

/* =========================================================================
 * Node allocator & tree topology
 * ========================================================================= */

ns_result_t ns_kernel_create_node_with_id(ns_kernel_t *kernel,
                                          ns_node_id_t node_id,
                                          uint8_t widget_opcode,
                                          uint32_t flags) {
  ns_result_t res = NS_OK;
  ns_node_slot_t *slot = NULL;
  uint8_t saved_in_free_list = 0u;
  ns_node_id_t saved_free_next = NS_NODE_ID_NULL;

  if (kernel == NULL || node_id == NS_NODE_ID_NULL) {
    return NS_ERR_INVALID_ARG;
  }
  if (node_id >= NS_MAX_NODE_CAPACITY) {
    return NS_ERR_OUT_OF_MEMORY;
  }

  res = ns_kernel_ensure_capacity(kernel, node_id + 1u);
  if (res != NS_OK) {
    return res;
  }

  slot = &kernel->nodes[node_id];
  if (slot->alive) {
    return NS_ERR_ALREADY_EXISTS;
  }

  saved_in_free_list = slot->in_free_list;
  saved_free_next = slot->free_next;

  memset(slot, 0, sizeof(*slot));
  slot->alive = 1u;
  slot->widget_opcode = widget_opcode;
  slot->flags = flags;
  slot->dirty_flags = (uint16_t)NS_DIRTY_ALL;
  slot->in_free_list = saved_in_free_list;
  slot->free_next = saved_free_next;

  kernel->live_node_count++;

  if (kernel->layout_vtable != NULL &&
      kernel->layout_vtable->create_node != NULL) {
    kernel->layout_vtable->create_node(kernel->layout_ctx, node_id,
                                       widget_opcode);
  }
  if (kernel->host_vtable != NULL && kernel->host_vtable->create_view != NULL) {
    kernel->host_vtable->create_view(kernel->host_ctx, node_id, widget_opcode,
                                     flags);
  }

  return NS_OK;
}

ns_node_id_t ns_kernel_create_node(ns_kernel_t *kernel, uint8_t widget_opcode,
                                   uint32_t flags) {
  ns_node_id_t id = NS_NODE_ID_NULL;

  if (kernel == NULL) {
    return NS_NODE_ID_NULL;
  }

  id = ns_kernel_alloc_id(kernel);
  if (id == NS_NODE_ID_NULL) {
    return NS_NODE_ID_NULL;
  }

  if (ns_kernel_create_node_with_id(kernel, id, widget_opcode, flags) !=
      NS_OK) {
    return NS_NODE_ID_NULL;
  }

  return id;
}

ns_result_t ns_kernel_create_dynamic_node_with_id(ns_kernel_t *kernel,
                                                  ns_node_id_t node_id,
                                                  uint16_t widget_type_id,
                                                  uint32_t backend_id,
                                                  uint32_t create_flags) {
  ns_result_t res = NS_OK;
  ns_node_slot_t *slot = NULL;
  uint8_t saved_in_free_list = 0u;
  ns_node_id_t saved_free_next = NS_NODE_ID_NULL;

  if (kernel == NULL || node_id == NS_NODE_ID_NULL || widget_type_id == 0u) {
    return NS_ERR_INVALID_ARG;
  }
  if (node_id >= NS_MAX_NODE_CAPACITY) {
    return NS_ERR_OUT_OF_MEMORY;
  }

  res = ns_kernel_ensure_capacity(kernel, node_id + 1u);
  if (res != NS_OK) {
    return res;
  }

  slot = &kernel->nodes[node_id];
  if (slot->alive) {
    return NS_ERR_ALREADY_EXISTS;
  }

  saved_in_free_list = slot->in_free_list;
  saved_free_next = slot->free_next;

  memset(slot, 0, sizeof(*slot));
  slot->alive = 1u;
  slot->widget_opcode = NS_OP_WIDGET_DYNAMIC;
  slot->widget_type_id = widget_type_id;
  slot->flags = create_flags;
  slot->dirty_flags = (uint16_t)NS_DIRTY_ALL;
  slot->in_free_list = saved_in_free_list;
  slot->free_next = saved_free_next;

  kernel->live_node_count++;

  if (kernel->layout_vtable != NULL &&
      kernel->layout_vtable->create_node != NULL) {
    kernel->layout_vtable->create_node(kernel->layout_ctx, node_id,
                                       NS_OP_WIDGET_DYNAMIC);
  }
  if (kernel->host_vtable != NULL) {
    if (kernel->host_vtable->create_dynamic_view != NULL) {
      kernel->host_vtable->create_dynamic_view(
          kernel->host_ctx, node_id, widget_type_id, backend_id, create_flags);
    } else if (kernel->host_vtable->create_view != NULL) {
      uint32_t fallback_flags =
          ((uint32_t)widget_type_id << 16u) | (backend_id & 0xFFFFu);
      kernel->host_vtable->create_view(kernel->host_ctx, node_id,
                                       NS_OP_WIDGET_DYNAMIC, fallback_flags);
    }
  }

  return NS_OK;
}

ns_node_id_t ns_kernel_create_dynamic_node(ns_kernel_t *kernel,
                                           uint16_t widget_type_id,
                                           uint32_t backend_id,
                                           uint32_t create_flags) {
  ns_node_id_t id = NS_NODE_ID_NULL;

  if (kernel == NULL || widget_type_id == 0u) {
    return NS_NODE_ID_NULL;
  }

  id = ns_kernel_alloc_id(kernel);
  if (id == NS_NODE_ID_NULL) {
    return NS_NODE_ID_NULL;
  }

  if (ns_kernel_create_dynamic_node_with_id(kernel, id, widget_type_id,
                                            backend_id,
                                            create_flags) != NS_OK) {
    return NS_NODE_ID_NULL;
  }

  return id;
}

ns_result_t ns_kernel_destroy_node(ns_kernel_t *kernel, ns_node_id_t node_id) {
  ns_node_id_t cur = NS_NODE_ID_NULL;

  if (kernel == NULL || !ns_node_alive_internal(kernel, node_id)) {
    return NS_ERR_NOT_FOUND;
  }

  /* Detach root of destroyed subtree from its external parent first */
  if (kernel->nodes[node_id].parent != NS_NODE_ID_NULL) {
    ns_kernel_unlink_child_internal(kernel, kernel->nodes[node_id].parent,
                                    node_id, 1);
  }

  /* Iterative post-order destruction (children before parent, O(1) stack) */
  cur = node_id;
  while (cur != NS_NODE_ID_NULL) {
    ns_node_slot_t *slot = &kernel->nodes[cur];
    if (slot->first_child != NS_NODE_ID_NULL) {
      cur = slot->first_child;
      continue;
    }

    {
      ns_node_id_t parent = slot->parent;
      if (parent != NS_NODE_ID_NULL) {
        ns_kernel_unlink_child_internal(kernel, parent, cur, 1);
      }
      ns_kernel_destroy_single_node(kernel, cur);
      if (cur == node_id) {
        break;
      }
      cur = parent;
    }
  }

  return NS_OK;
}

ns_result_t ns_kernel_append_child(ns_kernel_t *kernel, ns_node_id_t parent_id,
                                   ns_node_id_t child_id) {
  ns_node_id_t anc = NS_NODE_ID_NULL;
  ns_node_slot_t *parent = NULL;
  ns_node_slot_t *child = NULL;
  uint32_t attach_index = 0u;

  if (kernel == NULL || !ns_node_alive_internal(kernel, parent_id) ||
      !ns_node_alive_internal(kernel, child_id)) {
    return NS_ERR_NOT_FOUND;
  }
  if (parent_id == child_id) {
    return NS_ERR_CYCLE;
  }

  /* Prevent cycles: child must not be an ancestor of parent */
  anc = parent_id;
  while (anc != NS_NODE_ID_NULL) {
    if (anc == child_id) {
      return NS_ERR_CYCLE;
    }
    anc = kernel->nodes[anc].parent;
  }

  /* Detach from previous parent if reparenting */
  if (kernel->nodes[child_id].parent != NS_NODE_ID_NULL) {
    ns_kernel_unlink_child_internal(kernel, kernel->nodes[child_id].parent,
                                    child_id, 1);
  }

  parent = &kernel->nodes[parent_id];
  child = &kernel->nodes[child_id];

  child->parent = parent_id;
  child->prev_sibling = parent->last_child;
  child->next_sibling = NS_NODE_ID_NULL;

  if (parent->last_child != NS_NODE_ID_NULL) {
    kernel->nodes[parent->last_child].next_sibling = child_id;
  } else {
    parent->first_child = child_id;
  }
  parent->last_child = child_id;
  attach_index = parent->child_count;
  parent->child_count++;

  parent->dirty_flags |= (uint16_t)(NS_DIRTY_TREE | NS_DIRTY_LAYOUT);
  child->dirty_flags |= (uint16_t)(NS_DIRTY_TREE | NS_DIRTY_LAYOUT);
  ns_kernel_propagate_layout_dirty(kernel, parent_id);

  if (kernel->layout_vtable != NULL &&
      kernel->layout_vtable->add_child != NULL) {
    kernel->layout_vtable->add_child(kernel->layout_ctx, parent_id, child_id);
  }
  if (kernel->host_vtable != NULL &&
      kernel->host_vtable->attach_child != NULL) {
    kernel->host_vtable->attach_child(kernel->host_ctx, parent_id, child_id,
                                      attach_index);
  }

  return NS_OK;
}

ns_result_t ns_kernel_insert_before(ns_kernel_t *kernel, ns_node_id_t parent_id,
                                    ns_node_id_t child_id,
                                    ns_node_id_t anchor_id) {
  ns_node_id_t anc = NS_NODE_ID_NULL;
  ns_node_slot_t *parent = NULL;
  ns_node_slot_t *child = NULL;
  ns_node_slot_t *anchor = NULL;
  ns_node_id_t prev = NS_NODE_ID_NULL;
  uint32_t insert_index = 0u;
  ns_node_id_t walk = NS_NODE_ID_NULL;

  if (anchor_id == NS_NODE_ID_NULL) {
    return ns_kernel_append_child(kernel, parent_id, child_id);
  }

  if (kernel == NULL || !ns_node_alive_internal(kernel, parent_id) ||
      !ns_node_alive_internal(kernel, child_id) ||
      !ns_node_alive_internal(kernel, anchor_id)) {
    return NS_ERR_NOT_FOUND;
  }
  if (kernel->nodes[anchor_id].parent != parent_id) {
    return NS_ERR_NOT_FOUND;
  }
  if (parent_id == child_id) {
    return NS_ERR_CYCLE;
  }
  if (child_id == anchor_id) {
    return NS_OK;
  }

  /* Cycle check */
  anc = parent_id;
  while (anc != NS_NODE_ID_NULL) {
    if (anc == child_id) {
      return NS_ERR_CYCLE;
    }
    anc = kernel->nodes[anc].parent;
  }

  /* Detach from previous parent if already attached */
  if (kernel->nodes[child_id].parent != NS_NODE_ID_NULL) {
    ns_kernel_unlink_child_internal(kernel, kernel->nodes[child_id].parent,
                                    child_id, 1);
  }

  parent = &kernel->nodes[parent_id];
  child = &kernel->nodes[child_id];
  anchor = &kernel->nodes[anchor_id];
  prev = anchor->prev_sibling;

  child->parent = parent_id;
  child->prev_sibling = prev;
  child->next_sibling = anchor_id;
  anchor->prev_sibling = child_id;

  if (prev != NS_NODE_ID_NULL) {
    kernel->nodes[prev].next_sibling = child_id;
  } else {
    parent->first_child = child_id;
  }
  parent->child_count++;

  /* Compute 0-based index of inserted child for layout/host vtables */
  walk = parent->first_child;
  while (walk != NS_NODE_ID_NULL && walk != child_id) {
    insert_index++;
    walk = kernel->nodes[walk].next_sibling;
  }

  parent->dirty_flags |= (uint16_t)(NS_DIRTY_TREE | NS_DIRTY_LAYOUT);
  child->dirty_flags |= (uint16_t)(NS_DIRTY_TREE | NS_DIRTY_LAYOUT);
  ns_kernel_propagate_layout_dirty(kernel, parent_id);

  if (kernel->layout_vtable != NULL &&
      kernel->layout_vtable->insert_child != NULL) {
    kernel->layout_vtable->insert_child(kernel->layout_ctx, parent_id, child_id,
                                        insert_index);
  } else if (kernel->layout_vtable != NULL &&
             kernel->layout_vtable->add_child != NULL) {
    kernel->layout_vtable->add_child(kernel->layout_ctx, parent_id, child_id);
  }
  if (kernel->host_vtable != NULL &&
      kernel->host_vtable->attach_child != NULL) {
    kernel->host_vtable->attach_child(kernel->host_ctx, parent_id, child_id,
                                      insert_index);
  }

  return NS_OK;
}

ns_result_t ns_kernel_remove_child(ns_kernel_t *kernel, ns_node_id_t parent_id,
                                   ns_node_id_t child_id) {
  if (kernel == NULL || !ns_node_alive_internal(kernel, parent_id) ||
      !ns_node_alive_internal(kernel, child_id)) {
    return NS_ERR_NOT_FOUND;
  }
  if (kernel->nodes[child_id].parent != parent_id) {
    return NS_ERR_NOT_FOUND;
  }

  ns_kernel_unlink_child_internal(kernel, parent_id, child_id, 1);
  return NS_OK;
}

ns_result_t ns_kernel_set_root(ns_kernel_t *kernel, ns_node_id_t root_id) {
  if (kernel == NULL) {
    return NS_ERR_INVALID_ARG;
  }
  if (root_id != NS_NODE_ID_NULL && !ns_node_alive_internal(kernel, root_id)) {
    return NS_ERR_NOT_FOUND;
  }

  kernel->root_id = root_id;
  return NS_OK;
}

ns_result_t ns_kernel_mark_dirty(ns_kernel_t *kernel, ns_node_id_t node_id,
                                 uint32_t dirty_flags) {
  uint16_t masked = (uint16_t)(dirty_flags & (uint32_t)NS_DIRTY_ALL);

  if (kernel == NULL || !ns_node_alive_internal(kernel, node_id)) {
    return NS_ERR_NOT_FOUND;
  }

  kernel->nodes[node_id].dirty_flags |= masked;
  if ((masked & (uint16_t)NS_DIRTY_LAYOUT) != 0u) {
    ns_kernel_propagate_layout_dirty(kernel, kernel->nodes[node_id].parent);
  }
  return NS_OK;
}

ns_result_t ns_kernel_compute_layout(ns_kernel_t *kernel, ns_node_id_t root_id,
                                     float available_width,
                                     float available_height) {
  ns_node_id_t target_root = NS_NODE_ID_NULL;
  ns_node_id_t cur = NS_NODE_ID_NULL;

  if (kernel == NULL) {
    return NS_ERR_INVALID_ARG;
  }

  target_root = root_id != NS_NODE_ID_NULL ? root_id : kernel->root_id;
  if (target_root == NS_NODE_ID_NULL ||
      !ns_node_alive_internal(kernel, target_root)) {
    return NS_ERR_NOT_FOUND;
  }

  if (kernel->layout_vtable == NULL) {
    /* Zero-layout boot: cleanly clear layout dirty flags and return NS_OK */
    cur = target_root;
    while (cur != NS_NODE_ID_NULL) {
      ns_node_slot_t *slot = &kernel->nodes[cur];
      slot->dirty_flags &= (uint16_t)(~NS_DIRTY_LAYOUT);
      if (slot->first_child != NS_NODE_ID_NULL) {
        cur = slot->first_child;
      } else {
        while (cur != target_root) {
          ns_node_id_t next = kernel->nodes[cur].next_sibling;
          if (next != NS_NODE_ID_NULL) {
            cur = next;
            break;
          }
          cur = kernel->nodes[cur].parent;
        }
        if (cur == target_root) {
          break;
        }
      }
    }
    return NS_OK;
  }

  if (kernel->layout_vtable->compute_layout != NULL) {
    kernel->layout_vtable->compute_layout(kernel->layout_ctx, target_root,
                                          available_width, available_height);
  }

  /* Iterative pre-order walk to cache computed rects and push host frames */
  cur = target_root;
  while (cur != NS_NODE_ID_NULL) {
    ns_node_slot_t *slot = &kernel->nodes[cur];
    if (kernel->layout_vtable->get_rect != NULL) {
      ns_rect_t next_rect = {0.0f, 0.0f, 0.0f, 0.0f};
      if (kernel->layout_vtable->get_rect(kernel->layout_ctx, cur,
                                          &next_rect) == NS_OK) {
        int changed = !slot->has_rect || slot->rect.x != next_rect.x ||
                      slot->rect.y != next_rect.y ||
                      slot->rect.width != next_rect.width ||
                      slot->rect.height != next_rect.height;
        slot->rect = next_rect;
        slot->has_rect = 1u;
        if ((changed || ((slot->dirty_flags & (uint16_t)NS_DIRTY_LAYOUT) != 0u)) &&
            kernel->host_vtable != NULL &&
            kernel->host_vtable->apply_frame != NULL) {
          kernel->host_vtable->apply_frame(kernel->host_ctx, cur, &slot->rect);
        }
      }
    }

    slot->dirty_flags &= (uint16_t)(~NS_DIRTY_LAYOUT);

    if (slot->first_child != NS_NODE_ID_NULL) {
      cur = slot->first_child;
    } else {
      while (cur != target_root) {
        ns_node_id_t next = kernel->nodes[cur].next_sibling;
        if (next != NS_NODE_ID_NULL) {
          cur = next;
          break;
        }
        cur = kernel->nodes[cur].parent;
      }
      if (cur == target_root) {
        break;
      }
    }
  }

  return NS_OK;
}
