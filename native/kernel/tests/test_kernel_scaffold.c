#include "ns_kernel.h"
#include "ns_test.h"

static void test_abi_version_encoding(void) {
  uint32_t expected = (0u << 16u) | (1u << 8u) | 0u;
  NS_ASSERT_EQ_U32(expected, ns_kernel_abi_version());
}

static void test_node_id_invariants(void) {
  NS_ASSERT_EQ_U32(4u, (uint32_t)sizeof(ns_node_id_t));
  NS_ASSERT_EQ_U32(0u, NS_NODE_ID_NULL);
}

static void test_opcode_partition_boundaries(void) {
  NS_ASSERT_EQ_INT(NS_SUBSYSTEM_KERNEL, ns_opcode_subsystem(0x00));
  NS_ASSERT_EQ_INT(NS_SUBSYSTEM_KERNEL, ns_opcode_subsystem(0x1F));

  NS_ASSERT_EQ_INT(NS_SUBSYSTEM_LAYOUT, ns_opcode_subsystem(0x20));
  NS_ASSERT_EQ_INT(NS_SUBSYSTEM_LAYOUT, ns_opcode_subsystem(0x5F));

  NS_ASSERT_EQ_INT(NS_SUBSYSTEM_HOST, ns_opcode_subsystem(0x60));
  NS_ASSERT_EQ_INT(NS_SUBSYSTEM_HOST, ns_opcode_subsystem(0x9F));

  NS_ASSERT_EQ_INT(NS_SUBSYSTEM_WIDGET, ns_opcode_subsystem(0xA0));
  NS_ASSERT_EQ_INT(NS_SUBSYSTEM_WIDGET, ns_opcode_subsystem(0xFF));
}

static void test_opcode_partition_exhaustive(void) {
  for (uint32_t op = 0u; op <= 0xFFu; ++op) {
    ns_subsystem_kind_t got = ns_opcode_subsystem((uint8_t)op);
    if (op <= 0x1Fu) {
      NS_ASSERT_EQ_INT(NS_SUBSYSTEM_KERNEL, got);
    } else if (op <= 0x5Fu) {
      NS_ASSERT_EQ_INT(NS_SUBSYSTEM_LAYOUT, got);
    } else if (op <= 0x9Fu) {
      NS_ASSERT_EQ_INT(NS_SUBSYSTEM_HOST, got);
    } else {
      NS_ASSERT_EQ_INT(NS_SUBSYSTEM_WIDGET, got);
    }
  }
}

int main(void) {
  NS_RUN_TEST(test_abi_version_encoding);
  NS_RUN_TEST(test_node_id_invariants);
  NS_RUN_TEST(test_opcode_partition_boundaries);
  NS_RUN_TEST(test_opcode_partition_exhaustive);
  NS_TEST_SUMMARY();
}
