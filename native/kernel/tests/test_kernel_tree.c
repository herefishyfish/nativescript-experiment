#include "ns_kernel.h"
#include "ns_test.h"

static void test_allocator_sequential_and_freelist_reuse(void) {
  ns_kernel_config_t cfg = {4u, NULL, NULL, NULL, NULL};
  ns_kernel_t *k = ns_kernel_create(&cfg);
  NS_ASSERT_TRUE(k != NULL);

  ns_node_id_t a = ns_kernel_create_node(k, NS_OP_WIDGET_VIEW, 0u);
  ns_node_id_t b = ns_kernel_create_node(k, NS_OP_WIDGET_TEXT, 1u);
  ns_node_id_t c = ns_kernel_create_node(k, NS_OP_WIDGET_IMAGE, 2u);
  NS_ASSERT_EQ_U32(1u, a);
  NS_ASSERT_EQ_U32(2u, b);
  NS_ASSERT_EQ_U32(3u, c);
  NS_ASSERT_EQ_U32(3u, ns_kernel_live_node_count(k));
  NS_ASSERT_EQ_U32(NS_OP_WIDGET_TEXT, ns_kernel_get_widget_opcode(k, b));

  /* Destroy b and a; free-list reuses LIFO (a then b) */
  NS_ASSERT_EQ_INT(NS_OK, ns_kernel_destroy_node(k, b));
  NS_ASSERT_EQ_INT(NS_OK, ns_kernel_destroy_node(k, a));
  NS_ASSERT_EQ_U32(1u, ns_kernel_live_node_count(k));
  NS_ASSERT_EQ_INT(0, ns_kernel_node_exists(k, a));
  NS_ASSERT_EQ_INT(0, ns_kernel_node_exists(k, b));
  NS_ASSERT_EQ_INT(1, ns_kernel_node_exists(k, c));

  ns_node_id_t r1 = ns_kernel_create_node(k, NS_OP_WIDGET_VIEW, 0u);
  ns_node_id_t r2 = ns_kernel_create_node(k, NS_OP_WIDGET_VIEW, 0u);
  ns_node_id_t r3 = ns_kernel_create_node(k, NS_OP_WIDGET_VIEW, 0u);
  NS_ASSERT_EQ_U32(a, r1);
  NS_ASSERT_EQ_U32(b, r2);
  NS_ASSERT_EQ_U32(4u, r3);
  NS_ASSERT_EQ_U32(4u, ns_kernel_live_node_count(k));

  /* Growth beyond initial capacity (4 slots -> grows smoothly) */
  for (uint32_t i = 0u; i < 100u; ++i) {
    ns_node_id_t id = ns_kernel_create_node(k, NS_OP_WIDGET_VIEW, i);
    NS_ASSERT_TRUE(id != NS_NODE_ID_NULL);
    NS_ASSERT_EQ_INT(1, ns_kernel_node_exists(k, id));
  }
  NS_ASSERT_EQ_U32(104u, ns_kernel_live_node_count(k));

  ns_kernel_destroy(k);
}

static void test_explicit_id_and_allocator_interplay(void) {
  ns_kernel_t *k = ns_kernel_create(NULL);
  NS_ASSERT_TRUE(k != NULL);

  /* Cannot create null id */
  NS_ASSERT_EQ_INT(NS_ERR_INVALID_ARG,
                   ns_kernel_create_node_with_id(k, NS_NODE_ID_NULL,
                                                 NS_OP_WIDGET_VIEW, 0u));

  /* Claim explicit IDs 2 and 10 */
  NS_ASSERT_EQ_INT(NS_OK, ns_kernel_create_node_with_id(k, 2u, NS_OP_WIDGET_VIEW,
                                                        0u));
  NS_ASSERT_EQ_INT(NS_OK, ns_kernel_create_node_with_id(k, 10u,
                                                        NS_OP_WIDGET_TEXT, 0u));
  NS_ASSERT_EQ_INT(NS_ERR_ALREADY_EXISTS,
                   ns_kernel_create_node_with_id(k, 2u, NS_OP_WIDGET_VIEW, 0u));

  /* Allocator must skip alive ID 2 (gets 1, then 3) */
  NS_ASSERT_EQ_U32(1u, ns_kernel_create_node(k, NS_OP_WIDGET_VIEW, 0u));
  NS_ASSERT_EQ_U32(3u, ns_kernel_create_node(k, NS_OP_WIDGET_VIEW, 0u));

  /* Destroy 2 (puts 2 on free list), then reclaim 2 explicitly, then destroy
   * again — free list must never form a cycle or duplicate 2 */
  NS_ASSERT_EQ_INT(NS_OK, ns_kernel_destroy_node(k, 2u));
  NS_ASSERT_EQ_INT(NS_OK, ns_kernel_create_node_with_id(k, 2u, NS_OP_WIDGET_VIEW,
                                                        0u));
  NS_ASSERT_EQ_INT(NS_OK, ns_kernel_destroy_node(k, 2u));
  NS_ASSERT_EQ_U32(2u, ns_kernel_create_node(k, NS_OP_WIDGET_VIEW, 0u));
  NS_ASSERT_EQ_U32(4u, ns_kernel_create_node(k, NS_OP_WIDGET_VIEW, 0u));

  ns_kernel_destroy(k);
}

static void test_tree_append_insert_remove_reparent(void) {
  ns_kernel_t *k = ns_kernel_create(NULL);
  NS_ASSERT_TRUE(k != NULL);

  ns_node_id_t root = ns_kernel_create_node(k, NS_OP_WIDGET_VIEW, 0u);
  ns_node_id_t c1 = ns_kernel_create_node(k, NS_OP_WIDGET_VIEW, 0u);
  ns_node_id_t c2 = ns_kernel_create_node(k, NS_OP_WIDGET_VIEW, 0u);
  ns_node_id_t c3 = ns_kernel_create_node(k, NS_OP_WIDGET_VIEW, 0u);
  ns_node_id_t c0 = ns_kernel_create_node(k, NS_OP_WIDGET_VIEW, 0u);
  ns_node_id_t other = ns_kernel_create_node(k, NS_OP_WIDGET_VIEW, 0u);

  NS_ASSERT_EQ_INT(NS_OK, ns_kernel_set_root(k, root));
  NS_ASSERT_EQ_U32(root, ns_kernel_get_root(k));

  /* Append c1, c3 -> [c1, c3] */
  NS_ASSERT_EQ_INT(NS_OK, ns_kernel_append_child(k, root, c1));
  NS_ASSERT_EQ_INT(NS_OK, ns_kernel_append_child(k, root, c3));
  NS_ASSERT_EQ_U32(2u, ns_kernel_get_child_count(k, root));

  /* Insert c2 before c3 -> [c1, c2, c3] */
  NS_ASSERT_EQ_INT(NS_OK, ns_kernel_insert_before(k, root, c2, c3));
  /* Insert c0 before c1 -> [c0, c1, c2, c3] */
  NS_ASSERT_EQ_INT(NS_OK, ns_kernel_insert_before(k, root, c0, c1));
  NS_ASSERT_EQ_U32(4u, ns_kernel_get_child_count(k, root));

  /* Verify forward and backward sibling chains */
  NS_ASSERT_EQ_U32(c0, ns_kernel_get_first_child(k, root));
  NS_ASSERT_EQ_U32(c1, ns_kernel_get_next_sibling(k, c0));
  NS_ASSERT_EQ_U32(c2, ns_kernel_get_next_sibling(k, c1));
  NS_ASSERT_EQ_U32(c3, ns_kernel_get_next_sibling(k, c2));
  NS_ASSERT_EQ_U32(NS_NODE_ID_NULL, ns_kernel_get_next_sibling(k, c3));

  NS_ASSERT_EQ_U32(c3, ns_kernel_get_last_child(k, root));
  NS_ASSERT_EQ_U32(c2, ns_kernel_get_prev_sibling(k, c3));
  NS_ASSERT_EQ_U32(c1, ns_kernel_get_prev_sibling(k, c2));
  NS_ASSERT_EQ_U32(c0, ns_kernel_get_prev_sibling(k, c1));
  NS_ASSERT_EQ_U32(NS_NODE_ID_NULL, ns_kernel_get_prev_sibling(k, c0));

  /* insert_before with NULL anchor appends at end; reparenting c0 to end ->
   * [c1, c2, c3, c0] */
  NS_ASSERT_EQ_INT(NS_OK,
                   ns_kernel_insert_before(k, root, c0, NS_NODE_ID_NULL));
  NS_ASSERT_EQ_U32(4u, ns_kernel_get_child_count(k, root));
  NS_ASSERT_EQ_U32(c1, ns_kernel_get_first_child(k, root));
  NS_ASSERT_EQ_U32(c0, ns_kernel_get_last_child(k, root));

  /* Reparent c2 into other -> root has [c1, c3, c0], other has [c2] */
  NS_ASSERT_EQ_INT(NS_OK, ns_kernel_append_child(k, other, c2));
  NS_ASSERT_EQ_U32(3u, ns_kernel_get_child_count(k, root));
  NS_ASSERT_EQ_U32(1u, ns_kernel_get_child_count(k, other));
  NS_ASSERT_EQ_U32(other, ns_kernel_get_parent(k, c2));
  NS_ASSERT_EQ_U32(c3, ns_kernel_get_next_sibling(k, c1));
  NS_ASSERT_EQ_U32(c1, ns_kernel_get_prev_sibling(k, c3));

  /* Remove c3 from root */
  NS_ASSERT_EQ_INT(NS_OK, ns_kernel_remove_child(k, root, c3));
  NS_ASSERT_EQ_U32(NS_NODE_ID_NULL, ns_kernel_get_parent(k, c3));
  NS_ASSERT_EQ_U32(2u, ns_kernel_get_child_count(k, root));
  NS_ASSERT_EQ_INT(NS_ERR_NOT_FOUND, ns_kernel_remove_child(k, root, c3));

  ns_kernel_destroy(k);
}

static void test_cycle_prevention(void) {
  ns_kernel_t *k = ns_kernel_create(NULL);
  NS_ASSERT_TRUE(k != NULL);

  ns_node_id_t a = ns_kernel_create_node(k, NS_OP_WIDGET_VIEW, 0u);
  ns_node_id_t b = ns_kernel_create_node(k, NS_OP_WIDGET_VIEW, 0u);
  ns_node_id_t c = ns_kernel_create_node(k, NS_OP_WIDGET_VIEW, 0u);

  NS_ASSERT_EQ_INT(NS_ERR_CYCLE, ns_kernel_append_child(k, a, a));
  NS_ASSERT_EQ_INT(NS_OK, ns_kernel_append_child(k, a, b));
  NS_ASSERT_EQ_INT(NS_OK, ns_kernel_append_child(k, b, c));
  NS_ASSERT_EQ_INT(NS_ERR_CYCLE, ns_kernel_append_child(k, c, a));
  NS_ASSERT_EQ_INT(NS_ERR_CYCLE, ns_kernel_insert_before(k, b, a, c));

  ns_kernel_destroy(k);
}

static void test_recursive_destroy_and_dirty_propagation(void) {
  ns_kernel_t *k = ns_kernel_create(NULL);
  NS_ASSERT_TRUE(k != NULL);

  ns_node_id_t root = ns_kernel_create_node(k, NS_OP_WIDGET_VIEW, 0u);
  ns_node_id_t branch = ns_kernel_create_node(k, NS_OP_WIDGET_VIEW, 0u);
  ns_node_id_t leaf1 = ns_kernel_create_node(k, NS_OP_WIDGET_TEXT, 0u);
  ns_node_id_t leaf2 = ns_kernel_create_node(k, NS_OP_WIDGET_IMAGE, 0u);
  ns_node_id_t sibling = ns_kernel_create_node(k, NS_OP_WIDGET_VIEW, 0u);

  NS_ASSERT_EQ_INT(NS_OK, ns_kernel_set_root(k, root));
  NS_ASSERT_EQ_INT(NS_OK, ns_kernel_append_child(k, root, branch));
  NS_ASSERT_EQ_INT(NS_OK, ns_kernel_append_child(k, root, sibling));
  NS_ASSERT_EQ_INT(NS_OK, ns_kernel_append_child(k, branch, leaf1));
  NS_ASSERT_EQ_INT(NS_OK, ns_kernel_append_child(k, branch, leaf2));

  /* Clear layout dirty flags via compute_layout (zero-layout boot) */
  NS_ASSERT_EQ_INT(NS_OK, ns_kernel_compute_layout(k, root, 400.0f, 800.0f));
  NS_ASSERT_EQ_U32(0u, ns_kernel_get_dirty_flags(k, root) & NS_DIRTY_LAYOUT);
  NS_ASSERT_EQ_U32(0u, ns_kernel_get_dirty_flags(k, branch) & NS_DIRTY_LAYOUT);
  NS_ASSERT_EQ_U32(0u, ns_kernel_get_dirty_flags(k, leaf1) & NS_DIRTY_LAYOUT);

  /* Marking leaf1 layout-dirty propagates up to branch and root */
  NS_ASSERT_EQ_INT(NS_OK, ns_kernel_mark_dirty(k, leaf1, NS_DIRTY_LAYOUT));
  NS_ASSERT_TRUE((ns_kernel_get_dirty_flags(k, leaf1) & NS_DIRTY_LAYOUT) != 0u);
  NS_ASSERT_TRUE((ns_kernel_get_dirty_flags(k, branch) & NS_DIRTY_LAYOUT) != 0u);
  NS_ASSERT_TRUE((ns_kernel_get_dirty_flags(k, root) & NS_DIRTY_LAYOUT) != 0u);
  NS_ASSERT_EQ_U32(0u, ns_kernel_get_dirty_flags(k, sibling) & NS_DIRTY_LAYOUT);

  /* Destroy branch recursively -> destroys leaf1, leaf2, branch; root retains
   * sibling */
  NS_ASSERT_EQ_INT(NS_OK, ns_kernel_destroy_node(k, branch));
  NS_ASSERT_EQ_U32(2u, ns_kernel_live_node_count(k));
  NS_ASSERT_EQ_INT(0, ns_kernel_node_exists(k, branch));
  NS_ASSERT_EQ_INT(0, ns_kernel_node_exists(k, leaf1));
  NS_ASSERT_EQ_INT(0, ns_kernel_node_exists(k, leaf2));
  NS_ASSERT_EQ_INT(1, ns_kernel_node_exists(k, root));
  NS_ASSERT_EQ_INT(1, ns_kernel_node_exists(k, sibling));
  NS_ASSERT_EQ_U32(1u, ns_kernel_get_child_count(k, root));
  NS_ASSERT_EQ_U32(sibling, ns_kernel_get_first_child(k, root));

  /* Destroy root clears root_id and destroys sibling */
  NS_ASSERT_EQ_INT(NS_OK, ns_kernel_destroy_node(k, root));
  NS_ASSERT_EQ_U32(0u, ns_kernel_live_node_count(k));
  NS_ASSERT_EQ_U32(NS_NODE_ID_NULL, ns_kernel_get_root(k));

  ns_kernel_destroy(k);
}

static void test_deep_tree_iterative_destroy_and_layout(void) {
  ns_kernel_t *k = ns_kernel_create(NULL);
  NS_ASSERT_TRUE(k != NULL);

  ns_node_id_t root = ns_kernel_create_node(k, NS_OP_WIDGET_VIEW, 0u);
  ns_node_id_t prev = root;
  for (uint32_t i = 0u; i < 512u; ++i) {
    ns_node_id_t child = ns_kernel_create_node(k, NS_OP_WIDGET_VIEW, 0u);
    NS_ASSERT_EQ_INT(NS_OK, ns_kernel_append_child(k, prev, child));
    prev = child;
  }
  NS_ASSERT_EQ_U32(513u, ns_kernel_live_node_count(k));
  NS_ASSERT_EQ_INT(NS_OK, ns_kernel_set_root(k, root));
  NS_ASSERT_EQ_INT(NS_OK,
                   ns_kernel_compute_layout(k, NS_NODE_ID_NULL, 300.0f, 600.0f));
  NS_ASSERT_EQ_U32(0u, ns_kernel_get_dirty_flags(k, prev) & NS_DIRTY_LAYOUT);

  NS_ASSERT_EQ_INT(NS_OK, ns_kernel_destroy_node(k, root));
  NS_ASSERT_EQ_U32(0u, ns_kernel_live_node_count(k));

  ns_kernel_destroy(k);
}

int main(void) {
  NS_RUN_TEST(test_allocator_sequential_and_freelist_reuse);
  NS_RUN_TEST(test_explicit_id_and_allocator_interplay);
  NS_RUN_TEST(test_tree_append_insert_remove_reparent);
  NS_RUN_TEST(test_cycle_prevention);
  NS_RUN_TEST(test_recursive_destroy_and_dirty_propagation);
  NS_RUN_TEST(test_deep_tree_iterative_destroy_and_layout);
  NS_TEST_SUMMARY();
}
