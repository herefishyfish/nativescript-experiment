#include "ns_kernel_internal.h"

static int ns_is_power_of_two_u32(uint32_t value) {
  return value > 0u && (value & (value - 1u)) == 0u;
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
