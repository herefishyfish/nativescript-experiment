#include "ns_kernel.h"
#include "ns_test.h"

#include <stdlib.h>

static void test_ring_wire_format_and_attach(void) {
  size_t bytes = ns_cmd_ring_required_bytes(8u, 256u);
  NS_ASSERT_EQ_U32(64u + 8u * 16u + 256u, (uint32_t)bytes);

  uint32_t *backing = (uint32_t *)calloc(1u, bytes);
  NS_ASSERT_TRUE(backing != NULL);

  ns_cmd_ring_t producer;
  NS_ASSERT_EQ_INT(NS_OK, ns_cmd_ring_init(&producer, backing, bytes, 8u, 256u));

  /* Verify exact canonical 16 x uint32_t header words */
  NS_ASSERT_EQ_U32(0x4E534B31u, backing[0]); /* magic "NSK1" */
  NS_ASSERT_EQ_U32(1u, backing[1]);          /* version */
  NS_ASSERT_EQ_U32(8u, backing[2]);          /* capacity */
  NS_ASSERT_EQ_U32(16u, backing[3]);         /* slot_bytes */
  NS_ASSERT_EQ_U32(0u, backing[4]);          /* write_idx */
  NS_ASSERT_EQ_U32(0u, backing[8]);          /* read_idx */
  NS_ASSERT_EQ_U32(0u, backing[9]);          /* dropped_count */
  NS_ASSERT_EQ_U32(0u, backing[10]);         /* flags */
  NS_ASSERT_EQ_U32(64u + 8u * 16u, backing[12]); /* slab_offset */
  NS_ASSERT_EQ_U32(256u, backing[13]);           /* slab_capacity */
  NS_ASSERT_EQ_U32(0u, backing[14]);             /* slab_write_pos */
  NS_ASSERT_EQ_U32(0u, backing[15]);             /* slab_reset_epoch */

  /* Consumer attaches to the exact same SharedArrayBuffer backing */
  ns_cmd_ring_t consumer;
  NS_ASSERT_EQ_INT(NS_OK, ns_cmd_ring_attach(&consumer, backing, bytes));
  NS_ASSERT_EQ_U32(8u, consumer.capacity);
  NS_ASSERT_EQ_U32(256u, consumer.slab_capacity);

  /* Reject invalid rings */
  NS_ASSERT_EQ_INT(NS_ERR_INVALID_ARG,
                   ns_cmd_ring_init(&producer, backing, bytes, 6u, 64u));
  NS_ASSERT_EQ_INT(NS_ERR_INVALID_ARG,
                   ns_cmd_ring_init(&producer, backing, 32u, 8u, 64u));

  backing[0] = 0xDEADBEEFu;
  NS_ASSERT_EQ_INT(NS_ERR_INVALID_RING,
                   ns_cmd_ring_attach(&consumer, backing, bytes));
  backing[0] = NS_CMD_RING_MAGIC;

  backing[2] = 6u; /* non-power-of-two capacity */
  NS_ASSERT_EQ_INT(NS_ERR_INVALID_RING,
                   ns_cmd_ring_attach(&consumer, backing, bytes));

  free(backing);
}

static void test_ring_full_empty_and_wraparound(void) {
  const uint32_t cap = 4u;
  size_t bytes = ns_cmd_ring_required_bytes(cap, 64u);
  uint32_t *backing = (uint32_t *)calloc(1u, bytes);
  NS_ASSERT_TRUE(backing != NULL);

  ns_cmd_ring_t ring;
  NS_ASSERT_EQ_INT(NS_OK, ns_cmd_ring_init(&ring, backing, bytes, cap, 64u));
  NS_ASSERT_EQ_U32(0u, ns_cmd_ring_available(&ring));

  /* Pop from empty ring fails cleanly */
  ns_cmd_slot_t slot;
  NS_ASSERT_EQ_INT(NS_ERR_NOT_FOUND, ns_cmd_ring_pop(&ring, &slot));

  /* Fill all 4 slots */
  for (uint32_t i = 0u; i < cap; ++i) {
    NS_ASSERT_EQ_INT(NS_OK,
                     ns_cmd_ring_push(&ring, NS_OP_MARK_DIRTY, NS_CMD_FLAG_NONE,
                                      (uint16_t)(100u + i), i + 1u, i * 10u,
                                      i * 20u));
  }
  NS_ASSERT_EQ_U32(cap, ns_cmd_ring_available(&ring));

  /* 5th push detects full, increments dropped_count, sets overflow flag */
  NS_ASSERT_EQ_INT(NS_ERR_RING_FULL,
                   ns_cmd_ring_push(&ring, NS_OP_NOOP, 0u, 0u, 0u, 0u, 0u));
  NS_ASSERT_EQ_U32(1u, ring.header->dropped_count);
  NS_ASSERT_TRUE((ring.header->flags & NS_RING_FLAG_OVERFLOW) != 0u);

  /* Drain 2 slots, then push 2 more (wraps around ring slot indices) */
  for (uint32_t i = 0u; i < 2u; ++i) {
    NS_ASSERT_EQ_INT(NS_OK, ns_cmd_ring_pop(&ring, &slot));
    NS_ASSERT_EQ_U32(NS_OP_MARK_DIRTY, ns_cmd_opcode(slot.word0));
    NS_ASSERT_EQ_U32(100u + i, ns_cmd_prop_id(slot.word0));
    NS_ASSERT_EQ_U32(i + 1u, slot.node_id);
    NS_ASSERT_EQ_U32(i * 10u, slot.arg0);
    NS_ASSERT_EQ_U32(i * 20u, slot.arg1);
  }
  NS_ASSERT_EQ_U32(2u, ns_cmd_ring_available(&ring));

  for (uint32_t i = 4u; i < 6u; ++i) {
    NS_ASSERT_EQ_INT(NS_OK,
                     ns_cmd_ring_push(&ring, NS_OP_MARK_DIRTY, NS_CMD_FLAG_NONE,
                                      (uint16_t)(100u + i), i + 1u, i * 10u,
                                      i * 20u));
  }
  NS_ASSERT_EQ_U32(cap, ns_cmd_ring_available(&ring));

  /* Drain remaining 4 slots in strict FIFO order */
  for (uint32_t i = 2u; i < 6u; ++i) {
    NS_ASSERT_EQ_INT(NS_OK, ns_cmd_ring_pop(&ring, &slot));
    NS_ASSERT_EQ_U32(100u + i, ns_cmd_prop_id(slot.word0));
    NS_ASSERT_EQ_U32(i + 1u, slot.node_id);
    NS_ASSERT_EQ_U32(i * 10u, slot.arg0);
  }
  NS_ASSERT_EQ_U32(0u, ns_cmd_ring_available(&ring));

  /* Test 32-bit unsigned index wrap-around across 0xFFFFFFFF -> 0x00000000 */
  ring.header->write_idx = 0xFFFFFFFEu;
  ring.header->read_idx = 0xFFFFFFFEu;
  NS_ASSERT_EQ_U32(0u, ns_cmd_ring_available(&ring));

  for (uint32_t i = 0u; i < 4u; ++i) {
    NS_ASSERT_EQ_INT(NS_OK, ns_cmd_ring_push(&ring, NS_OP_NOOP, 0u,
                                             (uint16_t)i, i + 10u, 0u, 0u));
  }
  NS_ASSERT_EQ_U32(4u, ns_cmd_ring_available(&ring));
  NS_ASSERT_EQ_U32(2u, ring.header->write_idx);

  for (uint32_t i = 0u; i < 4u; ++i) {
    NS_ASSERT_EQ_INT(NS_OK, ns_cmd_ring_pop(&ring, &slot));
    NS_ASSERT_EQ_U32(i, ns_cmd_prop_id(slot.word0));
    NS_ASSERT_EQ_U32(i + 10u, slot.node_id);
  }
  NS_ASSERT_EQ_U32(0u, ns_cmd_ring_available(&ring));
  NS_ASSERT_EQ_U32(2u, ring.header->read_idx);

  free(backing);
}

static void test_ring_slab_utf8_and_overflow_reset(void) {
  size_t bytes = ns_cmd_ring_required_bytes(8u, 32u);
  uint32_t *backing = (uint32_t *)calloc(1u, bytes);
  NS_ASSERT_TRUE(backing != NULL);

  ns_cmd_ring_t ring;
  NS_ASSERT_EQ_INT(NS_OK, ns_cmd_ring_init(&ring, backing, bytes, 8u, 32u));

  const char *s1 = "Hello, NativeScript!"; /* 20 bytes */
  const char *s2 = "UTF8:\xF0\x9F\x9A\x80"; /* 9 bytes (rocket emoji) */
  const char *s3 = "TooBigForRemainingSlab";

  NS_ASSERT_EQ_INT(NS_OK,
                   ns_cmd_ring_push_slab(&ring, NS_OP_WIDGET_TEXT, 0u, 1u, 1u,
                                         s1, (uint32_t)strlen(s1)));
  NS_ASSERT_EQ_INT(NS_OK,
                   ns_cmd_ring_push_slab(&ring, NS_OP_WIDGET_TEXT, 0u, 1u, 2u,
                                         s2, (uint32_t)strlen(s2)));
  /* Empty string payload is allowed and consumes 0 slab bytes */
  NS_ASSERT_EQ_INT(NS_OK,
                   ns_cmd_ring_push_slab(&ring, NS_OP_WIDGET_TEXT, 0u, 1u, 3u,
                                         "", 0u));
  NS_ASSERT_EQ_U32(29u, ring.header->slab_write_pos);

  /* s3 exceeds remaining 3 bytes -> NS_ERR_SLAB_FULL without pushing slot */
  NS_ASSERT_EQ_INT(NS_ERR_SLAB_FULL,
                   ns_cmd_ring_push_slab(&ring, NS_OP_WIDGET_TEXT, 0u, 1u, 4u,
                                         s3, (uint32_t)strlen(s3)));
  NS_ASSERT_EQ_U32(3u, ns_cmd_ring_available(&ring));
  NS_ASSERT_EQ_U32(1u, ring.header->dropped_count);
  NS_ASSERT_TRUE((ring.header->flags & NS_RING_FLAG_SLAB_OVERFLOW) != 0u);

  /* Flush via kernel resets slab_write_pos to 0 and increments reset epoch */
  ns_kernel_t *k = ns_kernel_create(NULL);
  NS_ASSERT_TRUE(k != NULL);
  NS_ASSERT_EQ_U32(3u, ns_kernel_flush(k, &ring));
  NS_ASSERT_EQ_U32(0u, ns_cmd_ring_available(&ring));
  NS_ASSERT_EQ_U32(0u, ring.header->slab_write_pos);
  NS_ASSERT_EQ_U32(1u, ring.header->slab_reset_epoch);

  /* Now s3 fits in the reset slab */
  NS_ASSERT_EQ_INT(NS_OK,
                   ns_cmd_ring_push_slab(&ring, NS_OP_WIDGET_TEXT, 0u, 1u, 4u,
                                         s3, (uint32_t)strlen(s3)));
  NS_ASSERT_EQ_U32((uint32_t)strlen(s3), ring.header->slab_write_pos);

  ns_kernel_destroy(k);
  free(backing);
}

int main(void) {
  NS_RUN_TEST(test_ring_wire_format_and_attach);
  NS_RUN_TEST(test_ring_full_empty_and_wraparound);
  NS_RUN_TEST(test_ring_slab_utf8_and_overflow_reset);
  NS_TEST_SUMMARY();
}
