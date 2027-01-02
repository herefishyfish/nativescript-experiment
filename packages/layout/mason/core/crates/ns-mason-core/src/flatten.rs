//! View flattening pass: computes `(flat_parent_id, flat_x, flat_y)` relative to the nearest
//! non-layout-only (painted / clipped / interactive / transformed / opacity / root) ancestor.
//!
//! Pure layout containers flagged `NS_MASON_NODE_LAYOUT_ONLY` (with no non-flattenable flags)
//! are marked `NS_MASON_RECT_FLATTENED` so Android / iOS / Desktop hosts can skip allocating
//! native view objects for them and attach their descendants directly to `flat_parent_id` at
//! `(flat_x, flat_y)`.

use crate::types::{
    NodeId, NS_MASON_NODE_LAYOUT_ONLY, NS_MASON_NODE_NON_FLATTENABLE_MASK,
};

/// Returns `true` if a node with `flags` should be flattened away (skipped as a native host view).
#[inline]
pub fn is_node_flattened(flags: u32) -> bool {
    (flags & NS_MASON_NODE_LAYOUT_ONLY) != 0 && (flags & NS_MASON_NODE_NON_FLATTENABLE_MASK) == 0
}

/// Minimal trait exposing the per-node coordinates & hierarchy needed by the flattening pass.
pub trait FlattenTree {
    fn child_count(&self, slot: usize) -> usize;
    fn child_at(&self, slot: usize, idx: usize) -> usize;
    fn node_id(&self, slot: usize) -> NodeId;
    fn node_flags(&self, slot: usize) -> u32;
    fn local_xy(&self, slot: usize) -> (f32, f32);
    fn set_flat_coords(&mut self, slot: usize, flat_parent_id: NodeId, flat_x: f32, flat_y: f32, flattened: bool);
}

/// Runs the top-down view flattening pass starting at `root_slot`.
/// Returns the total number of flattened (layout-only) nodes in the reachable tree.
pub fn flatten_subtree<T: FlattenTree>(tree: &mut T, root_slot: usize) -> u32 {
    let mut flattened_count: u32 = 0;
    let root_id = tree.node_id(root_slot);
    let (rx, ry) = tree.local_xy(root_slot);
    // The root node itself is never flattened away; its flat_parent_id is 0 (host root).
    tree.set_flat_coords(root_slot, 0, rx, ry, false);

    // Explicit stack to avoid recursion depth limits on deep trees.
    // Tuple: (slot, current_flat_parent_id, acc_offset_x, acc_offset_y)
    let mut stack: Vec<(usize, NodeId, f32, f32)> = Vec::with_capacity(64);
    let count = tree.child_count(root_slot);
    for i in (0..count).rev() {
        let child_slot = tree.child_at(root_slot, i);
        stack.push((child_slot, root_id, 0.0, 0.0));
    }

    while let Some((slot, flat_parent_id, offset_x, offset_y)) = stack.pop() {
        let (lx, ly) = tree.local_xy(slot);
        let flat_x = offset_x + lx;
        let flat_y = offset_y + ly;
        let flags = tree.node_flags(slot);
        let flattened = is_node_flattened(flags);

        tree.set_flat_coords(slot, flat_parent_id, flat_x, flat_y, flattened);

        let (next_parent, next_ox, next_oy) = if flattened {
            flattened_count += 1;
            // Descendants continue accumulating relative to the same non-flattened ancestor
            (flat_parent_id, flat_x, flat_y)
        } else {
            // This node becomes the new concrete native parent; children start at (0, 0) inside it
            (tree.node_id(slot), 0.0, 0.0)
        };

        let child_cnt = tree.child_count(slot);
        for i in (0..child_cnt).rev() {
            let child_slot = tree.child_at(slot, i);
            stack.push((child_slot, next_parent, next_ox, next_oy));
        }
    }

    flattened_count
}
