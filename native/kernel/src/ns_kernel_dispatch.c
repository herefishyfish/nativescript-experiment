#include "ns_kernel_internal.h"

/* =========================================================================
 * Zero-copy command ring flush & dispatch
 * ========================================================================= */

static void ns_kernel_dispatch_slot(ns_kernel_t *kernel,
                                    const ns_cmd_ring_t *ring,
                                    const ns_cmd_slot_t *slot) {
  uint8_t opcode = ns_cmd_opcode(slot->word0);
  uint8_t flags = ns_cmd_flags(slot->word0);
  uint16_t prop_id = ns_cmd_prop_id(slot->word0);
  ns_node_id_t node_id = slot->node_id;
  uint32_t arg0 = slot->arg0;
  uint32_t arg1 = slot->arg1;
  ns_subsystem_kind_t subsystem = ns_opcode_subsystem(opcode);

  switch (subsystem) {
    case NS_SUBSYSTEM_KERNEL:
      switch (opcode) {
        case NS_OP_NOOP:
          break;
        case NS_OP_CREATE_NODE:
          if (node_id != NS_NODE_ID_NULL) {
            (void)ns_kernel_create_node_with_id(
                kernel, node_id, (uint8_t)(arg0 & 0xFFu), arg1);
          } else {
            (void)ns_kernel_create_node(kernel, (uint8_t)(arg0 & 0xFFu), arg1);
          }
          break;
        case NS_OP_DESTROY_NODE:
          (void)ns_kernel_destroy_node(kernel, node_id);
          break;
        case NS_OP_APPEND_CHILD:
          (void)ns_kernel_append_child(kernel, node_id, (ns_node_id_t)arg0);
          break;
        case NS_OP_INSERT_BEFORE:
          (void)ns_kernel_insert_before(kernel, node_id, (ns_node_id_t)arg0,
                                        (ns_node_id_t)arg1);
          break;
        case NS_OP_REMOVE_CHILD:
          (void)ns_kernel_remove_child(kernel, node_id, (ns_node_id_t)arg0);
          break;
        case NS_OP_SET_ROOT:
          (void)ns_kernel_set_root(kernel, node_id);
          break;
        case NS_OP_MARK_DIRTY:
          (void)ns_kernel_mark_dirty(kernel, node_id,
                                     arg0 != 0u ? arg0 : (uint32_t)NS_DIRTY_ALL);
          break;
        case NS_OP_COMPUTE_LAYOUT:
          (void)ns_kernel_compute_layout(kernel, node_id, ns_bits_to_f32(arg0),
                                         ns_bits_to_f32(arg1));
          break;
        case NS_OP_CREATE_DYNAMIC:
          if (node_id != NS_NODE_ID_NULL) {
            (void)ns_kernel_create_dynamic_node_with_id(kernel, node_id,
                                                        prop_id, arg0, arg1);
          } else {
            (void)ns_kernel_create_dynamic_node(kernel, prop_id, arg0, arg1);
          }
          break;
        default:
          break;
      }
      break;

    case NS_SUBSYSTEM_LAYOUT:
      if (!ns_node_alive_internal(kernel, node_id)) {
        break;
      }
      ns_kernel_propagate_layout_dirty(kernel, node_id);
      if (kernel->layout_vtable == NULL) {
        break;
      }
      switch (opcode) {
        case NS_OP_LAYOUT_SET_F32:
          if (kernel->layout_vtable->set_style_f32 != NULL) {
            kernel->layout_vtable->set_style_f32(kernel->layout_ctx, node_id,
                                                 prop_id, ns_bits_to_f32(arg0),
                                                 arg1);
          }
          break;
        case NS_OP_LAYOUT_SET_I32:
          if (kernel->layout_vtable->set_style_i32 != NULL) {
            kernel->layout_vtable->set_style_i32(kernel->layout_ctx, node_id,
                                                 prop_id, ns_u32_to_i32(arg0));
          }
          break;
        case NS_OP_LAYOUT_SET_EDGES_F32:
          if (kernel->layout_vtable->set_style_edges_f32 != NULL) {
            kernel->layout_vtable->set_style_edges_f32(
                kernel->layout_ctx, node_id, prop_id, ns_bits_to_f32(arg0),
                arg1);
          }
          break;
        case NS_OP_LAYOUT_RESET_STYLE:
          if (kernel->layout_vtable->reset_style != NULL) {
            kernel->layout_vtable->reset_style(kernel->layout_ctx, node_id);
          }
          break;
        case NS_OP_LAYOUT_SET_STR:
          if (kernel->layout_vtable->set_style_str != NULL &&
              (flags & (uint8_t)NS_CMD_FLAG_SLAB_PAYLOAD) != 0u) {
            if (arg0 > ring->slab_capacity ||
                arg1 > (ring->slab_capacity - arg0)) {
              break;
            }
            {
              const uint8_t *slab_data = arg1 > 0u
                                             ? (const uint8_t *)(ring->slab + arg0)
                                             : (const uint8_t *)"";
              kernel->layout_vtable->set_style_str(
                  kernel->layout_ctx, node_id, prop_id, slab_data, arg1);
            }
          }
          break;
        case NS_OP_APPLY_CSS_BLOCK:
          if (kernel->layout_vtable->apply_css_block != NULL &&
              (flags & (uint8_t)NS_CMD_FLAG_SLAB_PAYLOAD) != 0u) {
            if (arg0 > ring->slab_capacity ||
                arg1 > (ring->slab_capacity - arg0)) {
              break;
            }
            {
              const uint8_t *slab_data = arg1 > 0u
                                             ? (const uint8_t *)(ring->slab + arg0)
                                             : (const uint8_t *)"";
              kernel->layout_vtable->apply_css_block(
                  kernel->layout_ctx, node_id, slab_data, arg1);
            }
          }
          break;
        default:
          break;
      }
      break;

    case NS_SUBSYSTEM_HOST:
      if (!ns_node_alive_internal(kernel, node_id)) {
        break;
      }
      kernel->nodes[node_id].dirty_flags |= (uint16_t)NS_DIRTY_HOST;
      if (kernel->host_vtable == NULL) {
        break;
      }
      if ((flags & (uint8_t)NS_CMD_FLAG_SLAB_PAYLOAD) != 0u) {
        const uint8_t *slab_data = NULL;
        uint32_t slab_len = 0u;
        if (kernel->host_vtable->dispatch_op_slab == NULL) {
          break;
        }
        if (arg0 > ring->slab_capacity ||
            arg1 > (ring->slab_capacity - arg0)) {
          break;
        }
        slab_data =
            arg1 > 0u ? (const uint8_t *)(ring->slab + arg0) : (const uint8_t *)"";
        slab_len = arg1;
        kernel->host_vtable->dispatch_op_slab(kernel->host_ctx, opcode, prop_id,
                                              node_id, slab_data, slab_len);
      } else if (kernel->host_vtable->dispatch_op != NULL) {
        kernel->host_vtable->dispatch_op(kernel->host_ctx, opcode, prop_id,
                                         node_id, arg0, arg1);
      }
      break;

    case NS_SUBSYSTEM_WIDGET: {
      uint32_t idx = (uint32_t)(opcode - NS_OPCODE_WIDGET_MIN);
      const ns_widget_entry_t *entry = &kernel->widgets[idx];
      const uint8_t *slab_data = NULL;
      uint32_t slab_len = 0u;

      if (!ns_node_alive_internal(kernel, node_id)) {
        break;
      }
      kernel->nodes[node_id].dirty_flags |= (uint16_t)NS_DIRTY_WIDGET;

      if (entry->dispatch == NULL) {
        break;
      }

      if ((flags & (uint8_t)NS_CMD_FLAG_SLAB_PAYLOAD) != 0u) {
        if (arg0 > ring->slab_capacity ||
            arg1 > (ring->slab_capacity - arg0)) {
          /* Out-of-bounds slab reference: reject safely without reading */
          break;
        }
        slab_data =
            arg1 > 0u ? (const uint8_t *)(ring->slab + arg0) : (const uint8_t *)"";
        slab_len = arg1;
      }

      entry->dispatch(entry->ctx, opcode, prop_id, node_id, arg0, arg1,
                      slab_data, slab_len);
      break;
    }

    default:
      break;
  }
}

uint32_t ns_kernel_flush(ns_kernel_t *kernel, ns_cmd_ring_t *ring) {
  ns_cmd_ring_header_t *hdr = NULL;
  uint32_t r = 0u;
  uint32_t w = 0u;
  uint32_t count = 0u;
  uint32_t processed = 0u;

  if (kernel == NULL || ring == NULL || ring->header == NULL ||
      ring->slots == NULL) {
    return 0u;
  }

  hdr = ring->header;
  r = ns_atomic_load_relaxed_u32(&hdr->read_idx);
  w = ns_atomic_load_acquire_u32(&hdr->write_idx);

  count = (uint32_t)(w - r);
  if (count == 0u) {
    return 0u;
  }
  if (count > ring->capacity) {
    count = ring->capacity;
  }

  while (processed < count) {
    const ns_cmd_slot_t *slot = &ring->slots[r & ring->mask];
    ns_kernel_dispatch_slot(kernel, ring, slot);
    r++;
    processed++;
  }

  ns_atomic_store_release_u32(&hdr->read_idx, r);

  /* Reset slab once the ring is fully drained without racing new writes */
  if (ns_atomic_load_acquire_u32(&hdr->write_idx) == r) {
    uint32_t slab_pos = ns_atomic_load_acquire_u32(&hdr->slab_write_pos);
    if (slab_pos > 0u) {
      if (ns_atomic_compare_exchange_u32(&hdr->slab_write_pos, &slab_pos, 0u)) {
        (void)ns_atomic_fetch_add_u32(&hdr->slab_reset_epoch, 1u);
      }
    }
  }

  return processed;
}

/* =========================================================================
 * Synchronous query API
 * ========================================================================= */

ns_result_t ns_kernel_get_rect(const ns_kernel_t *kernel, ns_node_id_t node_id,
                               ns_rect_t *out_rect) {
  if (kernel == NULL || out_rect == NULL) {
    return NS_ERR_INVALID_ARG;
  }
  if (!ns_node_alive_internal(kernel, node_id)) {
    return NS_ERR_NOT_FOUND;
  }

  if (kernel->layout_vtable != NULL &&
      kernel->layout_vtable->get_rect != NULL) {
    ns_result_t res =
        kernel->layout_vtable->get_rect(kernel->layout_ctx, node_id, out_rect);
    if (res == NS_OK) {
      return NS_OK;
    }
  }

  *out_rect = kernel->nodes[node_id].rect;
  return NS_OK;
}

ns_node_id_t ns_kernel_get_root(const ns_kernel_t *kernel) {
  if (kernel == NULL) {
    return NS_NODE_ID_NULL;
  }
  return kernel->root_id;
}

int ns_kernel_node_exists(const ns_kernel_t *kernel, ns_node_id_t node_id) {
  return ns_node_alive_internal(kernel, node_id);
}

uint32_t ns_kernel_live_node_count(const ns_kernel_t *kernel) {
  if (kernel == NULL) {
    return 0u;
  }
  return kernel->live_node_count;
}

ns_node_id_t ns_kernel_get_parent(const ns_kernel_t *kernel,
                                  ns_node_id_t node_id) {
  if (!ns_node_alive_internal(kernel, node_id)) {
    return NS_NODE_ID_NULL;
  }
  return kernel->nodes[node_id].parent;
}

ns_node_id_t ns_kernel_get_first_child(const ns_kernel_t *kernel,
                                       ns_node_id_t node_id) {
  if (!ns_node_alive_internal(kernel, node_id)) {
    return NS_NODE_ID_NULL;
  }
  return kernel->nodes[node_id].first_child;
}

ns_node_id_t ns_kernel_get_last_child(const ns_kernel_t *kernel,
                                      ns_node_id_t node_id) {
  if (!ns_node_alive_internal(kernel, node_id)) {
    return NS_NODE_ID_NULL;
  }
  return kernel->nodes[node_id].last_child;
}

ns_node_id_t ns_kernel_get_prev_sibling(const ns_kernel_t *kernel,
                                        ns_node_id_t node_id) {
  if (!ns_node_alive_internal(kernel, node_id)) {
    return NS_NODE_ID_NULL;
  }
  return kernel->nodes[node_id].prev_sibling;
}

ns_node_id_t ns_kernel_get_next_sibling(const ns_kernel_t *kernel,
                                        ns_node_id_t node_id) {
  if (!ns_node_alive_internal(kernel, node_id)) {
    return NS_NODE_ID_NULL;
  }
  return kernel->nodes[node_id].next_sibling;
}

uint32_t ns_kernel_get_child_count(const ns_kernel_t *kernel,
                                   ns_node_id_t node_id) {
  if (!ns_node_alive_internal(kernel, node_id)) {
    return 0u;
  }
  return kernel->nodes[node_id].child_count;
}

uint32_t ns_kernel_get_dirty_flags(const ns_kernel_t *kernel,
                                   ns_node_id_t node_id) {
  if (!ns_node_alive_internal(kernel, node_id)) {
    return 0u;
  }
  return (uint32_t)kernel->nodes[node_id].dirty_flags;
}

uint8_t ns_kernel_get_widget_opcode(const ns_kernel_t *kernel,
                                    ns_node_id_t node_id) {
  if (!ns_node_alive_internal(kernel, node_id)) {
    return 0u;
  }
  return kernel->nodes[node_id].widget_opcode;
}

uint16_t ns_kernel_get_widget_type_id(const ns_kernel_t *kernel,
                                      ns_node_id_t node_id) {
  if (!ns_node_alive_internal(kernel, node_id)) {
    return 0u;
  }
  return kernel->nodes[node_id].widget_type_id;
}
