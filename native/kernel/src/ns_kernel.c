#include "ns_kernel.h"

#include <stdlib.h>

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

static int ns_is_power_of_two_u32(uint32_t value) {
  return value > 0u && (value & (value - 1u)) == 0u;
}

static int ns_node_alive_internal(const ns_kernel_t *kernel,
                                  ns_node_id_t node_id) {
  if (kernel == NULL || node_id == NS_NODE_ID_NULL ||
      node_id >= kernel->capacity) {
    return 0;
  }
  return kernel->nodes[node_id].alive != 0u;
}

static ns_result_t ns_kernel_ensure_capacity(ns_kernel_t *kernel,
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

static void ns_kernel_propagate_layout_dirty(ns_kernel_t *kernel,
                                             ns_node_id_t node_id) {
  ns_node_id_t cur = node_id;
  while (cur != NS_NODE_ID_NULL && cur < kernel->capacity &&
         kernel->nodes[cur].alive) {
    kernel->nodes[cur].dirty_flags |= (uint16_t)NS_DIRTY_LAYOUT;
    cur = kernel->nodes[cur].parent;
  }
}

static ns_node_id_t ns_kernel_alloc_id(ns_kernel_t *kernel) {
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

static void ns_kernel_unlink_child_internal(ns_kernel_t *kernel,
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

static void ns_kernel_destroy_single_node(ns_kernel_t *kernel,
                                          ns_node_id_t node_id) {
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
 * Lock-free SPSC command ring
 * ========================================================================= */

size_t ns_cmd_ring_required_bytes(uint32_t slot_capacity,
                                  uint32_t slab_capacity) {
  size_t slots_bytes = 0u;
  size_t header_and_slots = 0u;

  if (!ns_is_power_of_two_u32(slot_capacity) ||
      slot_capacity > NS_MAX_RING_CAPACITY) {
    return 0u;
  }

  slots_bytes = (size_t)slot_capacity * (size_t)NS_CMD_SLOT_BYTES;
  header_and_slots = (size_t)NS_CMD_RING_HEADER_BYTES + slots_bytes;
  if (header_and_slots < slots_bytes) {
    return 0u;
  }
  if (header_and_slots + (size_t)slab_capacity < header_and_slots) {
    return 0u;
  }
  return header_and_slots + (size_t)slab_capacity;
}

ns_result_t ns_cmd_ring_init(ns_cmd_ring_t *ring, void *buffer,
                             size_t buffer_bytes, uint32_t slot_capacity,
                             uint32_t slab_capacity) {
  size_t required = 0u;
  uint8_t *bytes = NULL;
  ns_cmd_ring_header_t *hdr = NULL;
  uint32_t slab_offset = 0u;

  if (ring == NULL || buffer == NULL) {
    return NS_ERR_INVALID_ARG;
  }
  if (((uintptr_t)buffer % 4u) != 0u) {
    return NS_ERR_INVALID_ARG;
  }

  required = ns_cmd_ring_required_bytes(slot_capacity, slab_capacity);
  if (required == 0u || buffer_bytes < required) {
    return NS_ERR_INVALID_ARG;
  }

  slab_offset = NS_CMD_RING_HEADER_BYTES + slot_capacity * NS_CMD_SLOT_BYTES;
  bytes = (uint8_t *)buffer;
  hdr = (ns_cmd_ring_header_t *)buffer;

  memset(hdr, 0, sizeof(*hdr));
  hdr->magic = NS_CMD_RING_MAGIC;
  hdr->version = NS_CMD_RING_VERSION;
  hdr->capacity = slot_capacity;
  hdr->slot_bytes = NS_CMD_SLOT_BYTES;
  hdr->slab_offset = slab_offset;
  hdr->slab_capacity = slab_capacity;

  ns_atomic_store_release_u32(&hdr->write_idx, 0u);
  ns_atomic_store_release_u32(&hdr->read_idx, 0u);
  ns_atomic_store_release_u32(&hdr->dropped_count, 0u);
  ns_atomic_store_release_u32(&hdr->flags, 0u);
  ns_atomic_store_release_u32(&hdr->slab_write_pos, 0u);
  ns_atomic_store_release_u32(&hdr->slab_reset_epoch, 0u);

  ring->buffer = bytes;
  ring->buffer_bytes = buffer_bytes;
  ring->header = hdr;
  ring->slots = (ns_cmd_slot_t *)(bytes + NS_CMD_RING_HEADER_BYTES);
  ring->slab = slab_capacity > 0u ? (bytes + slab_offset) : NULL;
  ring->capacity = slot_capacity;
  ring->mask = slot_capacity - 1u;
  ring->slab_capacity = slab_capacity;

  return NS_OK;
}

ns_result_t ns_cmd_ring_attach(ns_cmd_ring_t *ring, void *buffer,
                               size_t buffer_bytes) {
  uint8_t *bytes = NULL;
  ns_cmd_ring_header_t *hdr = NULL;
  size_t slots_end = 0u;

  if (ring == NULL || buffer == NULL ||
      buffer_bytes < NS_CMD_RING_HEADER_BYTES) {
    return NS_ERR_INVALID_ARG;
  }
  if (((uintptr_t)buffer % 4u) != 0u) {
    return NS_ERR_INVALID_ARG;
  }

  bytes = (uint8_t *)buffer;
  hdr = (ns_cmd_ring_header_t *)buffer;

  if (hdr->magic != NS_CMD_RING_MAGIC || hdr->version != NS_CMD_RING_VERSION ||
      hdr->slot_bytes != NS_CMD_SLOT_BYTES) {
    return NS_ERR_INVALID_RING;
  }
  if (!ns_is_power_of_two_u32(hdr->capacity) ||
      hdr->capacity > NS_MAX_RING_CAPACITY) {
    return NS_ERR_INVALID_RING;
  }

  slots_end = (size_t)NS_CMD_RING_HEADER_BYTES +
              (size_t)hdr->capacity * (size_t)NS_CMD_SLOT_BYTES;
  if (slots_end > buffer_bytes) {
    return NS_ERR_INVALID_RING;
  }
  if ((size_t)hdr->slab_offset < slots_end ||
      (size_t)hdr->slab_offset > buffer_bytes ||
      (size_t)hdr->slab_capacity > (buffer_bytes - (size_t)hdr->slab_offset)) {
    return NS_ERR_INVALID_RING;
  }

  ring->buffer = bytes;
  ring->buffer_bytes = buffer_bytes;
  ring->header = hdr;
  ring->slots = (ns_cmd_slot_t *)(bytes + NS_CMD_RING_HEADER_BYTES);
  ring->slab = hdr->slab_capacity > 0u ? (bytes + hdr->slab_offset) : NULL;
  ring->capacity = hdr->capacity;
  ring->mask = hdr->capacity - 1u;
  ring->slab_capacity = hdr->slab_capacity;

  return NS_OK;
}

uint32_t ns_cmd_ring_available(const ns_cmd_ring_t *ring) {
  uint32_t w = 0u;
  uint32_t r = 0u;

  if (ring == NULL || ring->header == NULL) {
    return 0u;
  }

  w = ns_atomic_load_acquire_u32(&ring->header->write_idx);
  r = ns_atomic_load_acquire_u32(&ring->header->read_idx);
  return (uint32_t)(w - r);
}

ns_result_t ns_cmd_ring_push(ns_cmd_ring_t *ring, uint8_t opcode, uint8_t flags,
                             uint16_t prop_id, ns_node_id_t node_id,
                             uint32_t arg0, uint32_t arg1) {
  ns_cmd_ring_header_t *hdr = NULL;
  uint32_t w = 0u;
  uint32_t r = 0u;
  ns_cmd_slot_t *slot = NULL;

  if (ring == NULL || ring->header == NULL || ring->slots == NULL) {
    return NS_ERR_INVALID_ARG;
  }

  hdr = ring->header;
  w = ns_atomic_load_relaxed_u32(&hdr->write_idx);
  r = ns_atomic_load_acquire_u32(&hdr->read_idx);

  if ((uint32_t)(w - r) >= ring->capacity) {
    (void)ns_atomic_fetch_add_u32(&hdr->dropped_count, 1u);
    (void)ns_atomic_fetch_or_u32(&hdr->flags, NS_RING_FLAG_OVERFLOW);
    return NS_ERR_RING_FULL;
  }

  slot = &ring->slots[w & ring->mask];
  slot->word0 = ns_cmd_pack_word0(opcode, flags, prop_id);
  slot->node_id = node_id;
  slot->arg0 = arg0;
  slot->arg1 = arg1;

  ns_atomic_store_release_u32(&hdr->write_idx, w + 1u);
  return NS_OK;
}

ns_result_t ns_cmd_ring_push_slab(ns_cmd_ring_t *ring, uint8_t opcode,
                                  uint8_t flags, uint16_t prop_id,
                                  ns_node_id_t node_id, const void *data,
                                  uint32_t data_len) {
  ns_cmd_ring_header_t *hdr = NULL;
  uint32_t w = 0u;
  uint32_t r = 0u;
  uint32_t slab_pos = 0u;
  ns_cmd_slot_t *slot = NULL;

  if (ring == NULL || ring->header == NULL || ring->slots == NULL) {
    return NS_ERR_INVALID_ARG;
  }
  if (data_len > 0u && data == NULL) {
    return NS_ERR_INVALID_ARG;
  }

  hdr = ring->header;
  w = ns_atomic_load_relaxed_u32(&hdr->write_idx);
  r = ns_atomic_load_acquire_u32(&hdr->read_idx);

  if ((uint32_t)(w - r) >= ring->capacity) {
    (void)ns_atomic_fetch_add_u32(&hdr->dropped_count, 1u);
    (void)ns_atomic_fetch_or_u32(&hdr->flags, NS_RING_FLAG_OVERFLOW);
    return NS_ERR_RING_FULL;
  }

  slab_pos = ns_atomic_load_acquire_u32(&hdr->slab_write_pos);
  if (slab_pos > ring->slab_capacity ||
      data_len > (ring->slab_capacity - slab_pos)) {
    (void)ns_atomic_fetch_add_u32(&hdr->dropped_count, 1u);
    (void)ns_atomic_fetch_or_u32(
        &hdr->flags, NS_RING_FLAG_OVERFLOW | NS_RING_FLAG_SLAB_OVERFLOW);
    return NS_ERR_SLAB_FULL;
  }

  if (data_len > 0u) {
    memcpy(ring->slab + slab_pos, data, (size_t)data_len);
    ns_atomic_store_release_u32(&hdr->slab_write_pos, slab_pos + data_len);
  }

  slot = &ring->slots[w & ring->mask];
  slot->word0 = ns_cmd_pack_word0(
      opcode, (uint8_t)(flags | NS_CMD_FLAG_SLAB_PAYLOAD), prop_id);
  slot->node_id = node_id;
  slot->arg0 = slab_pos;
  slot->arg1 = data_len;

  ns_atomic_store_release_u32(&hdr->write_idx, w + 1u);
  return NS_OK;
}

ns_result_t ns_cmd_ring_pop(ns_cmd_ring_t *ring, ns_cmd_slot_t *out_slot) {
  ns_cmd_ring_header_t *hdr = NULL;
  uint32_t r = 0u;
  uint32_t w = 0u;

  if (ring == NULL || ring->header == NULL || ring->slots == NULL ||
      out_slot == NULL) {
    return NS_ERR_INVALID_ARG;
  }

  hdr = ring->header;
  r = ns_atomic_load_relaxed_u32(&hdr->read_idx);
  w = ns_atomic_load_acquire_u32(&hdr->write_idx);

  if (r == w) {
    return NS_ERR_NOT_FOUND;
  }

  *out_slot = ring->slots[r & ring->mask];
  ns_atomic_store_release_u32(&hdr->read_idx, r + 1u);
  return NS_OK;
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
