//! `MasonEngine`: dense arena + Taffy `LayoutPartialTree` / `CacheTree` / `RoundTree` +
//! hybrid NativeScript mobile containers + view flattening + incremental dirty-rect diffing.

mod cache;
mod compute;
mod node_entry;
mod style_ops;
mod taffy_traits;
#[cfg(test)]
mod visual_only_tests;

use taffy::geometry::Size;
use taffy::style::AvailableSpace;

use crate::css::calc::CssBasis;
use crate::measure::{MeasureBinding, MeasureCacheKey};
use crate::types::{
    LayoutMode, NodeId, NsLayoutRect, NsMasonStats, NODE_ID_NULL, NS_MASON_ERR_CYCLE,
    NS_MASON_ERR_DUPLICATE_NODE, NS_MASON_ERR_INVALID_NODE, NS_MASON_NODE_COLLAPSED,
    NS_MASON_NODE_CUSTOM_MEASURE, NS_MASON_NODE_TEXT_MEASURE, NS_MASON_OK,
};

use node_entry::NodeEntry;
pub use taffy_traits::SlotChildIter;

const SLOT_EMPTY: u32 = u32::MAX;
const DIRECT_ID_TABLE_LIMIT: usize = 65_536;

/// Core layout engine holding the node arena, hybrid Taffy/Mobile solvers, view flattening state,
/// and incremental dirty-rect diffing.
pub struct MasonEngine {
    nodes: Vec<NodeEntry>,
    free_slots: Vec<usize>,
    /// O(1) sparse-to-dense table mapping `node_id -> slot_idx` (or `SLOT_EMPTY`).
    id_to_slot: Vec<u32>,
    /// Fallback map for very large sparse IDs (> 65536) so we never over-allocate `id_to_slot`.
    overflow_id_map: std::collections::HashMap<NodeId, usize>,
    live_count: u32,
    root_id: NodeId,
    global_measure: Option<MeasureBinding>,
    stats: NsMasonStats,
    /// Viewport, root font-size, and DPI basis for CSS unit resolution (`vw`, `vh`, `rem`, `em`).
    viewport_basis: CssBasis,
    /// Fast-path flags avoiding tree pre/post-passes when no nodes use mixed `calc()` or `position: fixed`.
    has_calc_nodes: bool,
    has_fixed_nodes: bool,
    /// Reusable traversal buffers avoiding per-frame heap churn.
    collect_stack: Vec<usize>,
    dirty_slots: Vec<usize>,
    round_stack: Vec<(usize, f32, f32, f32, f32, NodeId, f32, f32)>,
    #[cfg(test)]
    pub(crate) dbg_calls: u32,
    #[cfg(test)]
    pub(crate) dbg_cache_hits: u32,
    #[cfg(test)]
    pub(crate) dbg_compute_size_misses: u32,
    #[cfg(test)]
    pub(crate) dbg_perform_layout_misses: u32,
}

impl MasonEngine {
    pub fn new(initial_capacity: u32) -> Self {
        let cap = (initial_capacity as usize).clamp(16, 1_048_576);
        let direct_cap = cap.min(DIRECT_ID_TABLE_LIMIT);
        Self {
            nodes: Vec::with_capacity(cap),
            free_slots: Vec::new(),
            id_to_slot: vec![SLOT_EMPTY; direct_cap],
            overflow_id_map: std::collections::HashMap::new(),
            live_count: 0,
            root_id: NODE_ID_NULL,
            global_measure: None,
            stats: NsMasonStats::default(),
            viewport_basis: CssBasis::default(),
            has_calc_nodes: false,
            has_fixed_nodes: false,
            collect_stack: Vec::with_capacity(64),
            dirty_slots: Vec::with_capacity(64),
            round_stack: Vec::with_capacity(64),
            #[cfg(test)]
            dbg_calls: 0,
            #[cfg(test)]
            dbg_cache_hits: 0,
            #[cfg(test)]
            dbg_compute_size_misses: 0,
            #[cfg(test)]
            dbg_perform_layout_misses: 0,
        }
    }

    /// Set the viewport, root font-size, and DPI basis used for `vw`, `vh`, `vmin`, `vmax`, `rem`, `em`.
    pub fn set_viewport_basis(
        &mut self,
        vw: f32,
        vh: f32,
        root_font_px: f32,
        dpi_scale: f32,
    ) -> i32 {
        if vw.is_finite() && vw >= 0.0 {
            self.viewport_basis.vw = vw;
        }
        if vh.is_finite() && vh >= 0.0 {
            self.viewport_basis.vh = vh;
        }
        if root_font_px.is_finite() && root_font_px > 0.0 {
            self.viewport_basis.root_font_px = root_font_px;
            self.viewport_basis.node_font_px = root_font_px;
        }
        if dpi_scale.is_finite() && dpi_scale > 0.0 {
            self.viewport_basis.dpi_scale = dpi_scale;
        }
        NS_MASON_OK
    }

    #[inline]
    pub fn root_id(&self) -> NodeId {
        self.root_id
    }

    #[inline]
    pub fn set_root(&mut self, root_id: NodeId) {
        self.root_id = root_id;
    }

    #[inline]
    pub fn has_node(&self, node_id: NodeId) -> bool {
        self.slot_of(node_id).is_some()
    }

    #[inline]
    pub fn set_widget_opcode(&mut self, node_id: NodeId, wop: u8) {
        if let Some(slot) = self.slot_of(node_id) {
            self.nodes[slot].widget_opcode = wop;
        }
    }

    #[inline]
    pub fn widget_opcode(&self, node_id: NodeId) -> u8 {
        self.slot_of(node_id)
            .map(|slot| self.nodes[slot].widget_opcode)
            .unwrap_or(0)
    }

    #[inline]
    pub fn node_flags_of(&self, node_id: NodeId) -> u32 {
        self.slot_of(node_id)
            .map(|slot| self.nodes[slot].flags)
            .unwrap_or(0)
    }

    /// Lightweight visual summary `(visual_flags, pointer_events, object_fit, direction, visibility)`
    /// avoiding a 952-byte struct copy when checking visual presence during batch drain.
    #[inline]
    pub fn visual_summary(&self, node_id: NodeId) -> Option<(u32, u8, u8, u8, u8)> {
        let slot = self.slot_of(node_id)?;
        let node = &self.nodes[slot];
        if let Some(ref v) = node.visual {
            Some((v.visual_flags, v.pointer_events, v.object_fit, v.direction, v.visibility))
        } else {
            Some((0, 0, 0, node.style.direction, 0))
        }
    }

    #[inline]
    fn slot_of(&self, node_id: NodeId) -> Option<usize> {
        if node_id == NODE_ID_NULL {
            return None;
        }
        let idx = node_id as usize;
        if idx < self.id_to_slot.len() {
            let slot = self.id_to_slot[idx];
            if slot != SLOT_EMPTY {
                let s = slot as usize;
                if self.nodes.get(s).map(|n| n.alive).unwrap_or(false) {
                    return Some(s);
                }
            }
            return None;
        }
        if idx < DIRECT_ID_TABLE_LIMIT {
            return None;
        }
        self.overflow_id_map.get(&node_id).copied()
    }

    #[inline]
    fn bind_id(&mut self, node_id: NodeId, slot: usize) {
        let idx = node_id as usize;
        if idx < DIRECT_ID_TABLE_LIMIT {
            if idx >= self.id_to_slot.len() {
                let new_len = (idx + 1).next_power_of_two().min(DIRECT_ID_TABLE_LIMIT);
                self.id_to_slot.resize(new_len, SLOT_EMPTY);
            }
            self.id_to_slot[idx] = slot as u32;
        } else {
            self.overflow_id_map.insert(node_id, slot);
        }
    }

    #[inline]
    fn unbind_id(&mut self, node_id: NodeId) {
        let idx = node_id as usize;
        if idx < self.id_to_slot.len() {
            self.id_to_slot[idx] = SLOT_EMPTY;
        } else if idx >= DIRECT_ID_TABLE_LIMIT {
            self.overflow_id_map.remove(&node_id);
        }
    }

    /// Invalidate Taffy layout cache up the ancestor chain from `slot`, keeping sibling subtrees warm!
    #[inline]
    fn invalidate_ancestors(&mut self, mut slot: usize) {
        loop {
            let node = &mut self.nodes[slot];
            node.taffy_cache.clear();
            match node.parent {
                Some(p) => slot = p,
                None => break,
            }
        }
    }

    pub fn create_node(&mut self, node_id: NodeId, layout_mode: LayoutMode, flags: u32) -> i32 {
        if node_id == NODE_ID_NULL {
            return NS_MASON_ERR_INVALID_NODE;
        }
        if self.slot_of(node_id).is_some() {
            return NS_MASON_ERR_DUPLICATE_NODE;
        }

        let entry = NodeEntry::new(node_id, layout_mode, flags);
        let slot = if let Some(free) = self.free_slots.pop() {
            self.nodes[free] = entry;
            free
        } else {
            let s = self.nodes.len();
            self.nodes.push(entry);
            s
        };

        self.bind_id(node_id, slot);
        self.live_count += 1;
        self.stats.node_count = self.live_count;
        NS_MASON_OK
    }

    pub fn destroy_node(&mut self, node_id: NodeId) -> i32 {
        let Some(slot) = self.slot_of(node_id) else {
            return NS_MASON_ERR_INVALID_NODE;
        };

        // Detach from parent first
        if let Some(parent_slot) = self.nodes[slot].parent.take() {
            self.nodes[parent_slot].children.retain(|&c| c != slot);
            self.invalidate_ancestors(parent_slot);
        }

        // Destroy subtree iteratively
        let mut stack = vec![slot];
        while let Some(cur) = stack.pop() {
            if !self.nodes[cur].alive {
                continue;
            }
            let children = core::mem::take(&mut self.nodes[cur].children);
            for ch in children {
                self.nodes[ch].parent = None;
                stack.push(ch);
            }
            let cur_id = self.nodes[cur].id;
            if self.root_id == cur_id {
                self.root_id = NODE_ID_NULL;
            }
            self.nodes[cur].alive = false;
            self.nodes[cur].parent = None;
            self.nodes[cur].visual = None;
            self.nodes[cur].measure = None;
            self.nodes[cur].last_emitted = None;
            self.unbind_id(cur_id);
            self.free_slots.push(cur);
            self.live_count = self.live_count.saturating_sub(1);
        }

        self.stats.node_count = self.live_count;
        NS_MASON_OK
    }

    fn would_create_cycle(&self, parent_slot: usize, child_slot: usize) -> bool {
        let mut cur = Some(parent_slot);
        while let Some(s) = cur {
            if s == child_slot {
                return true;
            }
            cur = self.nodes[s].parent;
        }
        false
    }

    fn detach_child_slot(&mut self, child_slot: usize) {
        if let Some(old_parent) = self.nodes[child_slot].parent.take() {
            self.nodes[old_parent].children.retain(|&c| c != child_slot);
            self.invalidate_ancestors(old_parent);
        }
    }

    pub fn append_child(&mut self, parent_id: NodeId, child_id: NodeId) -> i32 {
        let (Some(p_slot), Some(c_slot)) = (self.slot_of(parent_id), self.slot_of(child_id)) else {
            return NS_MASON_ERR_INVALID_NODE;
        };
        if self.would_create_cycle(p_slot, c_slot) {
            return NS_MASON_ERR_CYCLE;
        }
        self.detach_child_slot(c_slot);
        self.nodes[p_slot].children.push(c_slot);
        self.nodes[c_slot].parent = Some(p_slot);
        self.nodes[c_slot].last_emitted = None;
        self.resolve_child_grid_area(p_slot, c_slot);
        self.invalidate_ancestors(p_slot);
        NS_MASON_OK
    }

    pub fn insert_before(&mut self, parent_id: NodeId, child_id: NodeId, ref_child_id: NodeId) -> i32 {
        let (Some(p_slot), Some(c_slot)) = (self.slot_of(parent_id), self.slot_of(child_id)) else {
            return NS_MASON_ERR_INVALID_NODE;
        };
        if self.would_create_cycle(p_slot, c_slot) {
            return NS_MASON_ERR_CYCLE;
        }
        self.detach_child_slot(c_slot);
        if let Some(ref_slot) = self.slot_of(ref_child_id) {
            if let Some(pos) = self.nodes[p_slot].children.iter().position(|&c| c == ref_slot) {
                self.nodes[p_slot].children.insert(pos, c_slot);
            } else {
                self.nodes[p_slot].children.push(c_slot);
            }
        } else {
            self.nodes[p_slot].children.push(c_slot);
        }
        self.nodes[c_slot].parent = Some(p_slot);
        self.nodes[c_slot].last_emitted = None;
        self.resolve_child_grid_area(p_slot, c_slot);
        self.invalidate_ancestors(p_slot);
        NS_MASON_OK
    }

    pub fn insert_child_at(&mut self, parent_id: NodeId, child_id: NodeId, index: i32) -> i32 {
        let (Some(p_slot), Some(c_slot)) = (self.slot_of(parent_id), self.slot_of(child_id)) else {
            return NS_MASON_ERR_INVALID_NODE;
        };
        if self.would_create_cycle(p_slot, c_slot) {
            return NS_MASON_ERR_CYCLE;
        }
        self.detach_child_slot(c_slot);
        if index < 0 || (index as usize) >= self.nodes[p_slot].children.len() {
            self.nodes[p_slot].children.push(c_slot);
        } else {
            self.nodes[p_slot].children.insert(index as usize, c_slot);
        }
        self.nodes[c_slot].parent = Some(p_slot);
        self.nodes[c_slot].last_emitted = None;
        self.resolve_child_grid_area(p_slot, c_slot);
        self.invalidate_ancestors(p_slot);
        NS_MASON_OK
    }

    pub fn remove_child(&mut self, parent_id: NodeId, child_id: NodeId) -> i32 {
        let (Some(p_slot), Some(c_slot)) = (self.slot_of(parent_id), self.slot_of(child_id)) else {
            return NS_MASON_ERR_INVALID_NODE;
        };
        let before_len = self.nodes[p_slot].children.len();
        self.nodes[p_slot].children.retain(|&c| c != c_slot);
        if self.nodes[c_slot].parent == Some(p_slot) {
            self.nodes[c_slot].parent = None;
        }
        if self.nodes[p_slot].children.len() != before_len {
            self.invalidate_ancestors(p_slot);
        }
        NS_MASON_OK
    }

    pub fn set_node_flags(&mut self, node_id: NodeId, set_mask: u32, clear_mask: u32) -> i32 {
        let Some(slot) = self.slot_of(node_id) else {
            return NS_MASON_ERR_INVALID_NODE;
        };
        let prev = self.nodes[slot].flags;
        let next = (prev | set_mask) & !clear_mask;
        self.nodes[slot].flags = next;
        if (prev ^ next) & NS_MASON_NODE_COLLAPSED != 0 {
            self.invalidate_ancestors(slot);
        }
        NS_MASON_OK
    }

    pub fn mark_dirty(&mut self, node_id: NodeId) -> i32 {
        let Some(slot) = self.slot_of(node_id) else {
            return NS_MASON_ERR_INVALID_NODE;
        };
        self.nodes[slot].style_gen = self.nodes[slot].style_gen.wrapping_add(1);
        self.nodes[slot].measure_cache.clear();
        self.invalidate_ancestors(slot);
        NS_MASON_OK
    }

    pub fn set_measure_callback(
        &mut self,
        node_id: NodeId,
        binding: Option<MeasureBinding>,
    ) -> i32 {
        if node_id == NODE_ID_NULL {
            self.global_measure = binding;
            return NS_MASON_OK;
        }
        let Some(slot) = self.slot_of(node_id) else {
            return NS_MASON_ERR_INVALID_NODE;
        };
        self.nodes[slot].measure = binding;
        self.nodes[slot].measure_cache.clear();
        self.nodes[slot].style_gen = self.nodes[slot].style_gen.wrapping_add(1);
        self.invalidate_ancestors(slot);
        NS_MASON_OK
    }

    pub fn get_rect(&self, node_id: NodeId) -> Option<NsLayoutRect> {
        let slot = self.slot_of(node_id)?;
        Some(self.nodes[slot].to_layout_rect(false))
    }

    pub fn get_stats(&self) -> NsMasonStats {
        self.stats
    }

    #[inline]
    fn resolve_measure_binding(&self, slot: usize) -> Option<MeasureBinding> {
        let node = &self.nodes[slot];
        if node.measure.is_some() {
            return node.measure;
        }
        if (node.flags & NS_MASON_NODE_CUSTOM_MEASURE) != 0 {
            return self.global_measure;
        }
        None
    }

    fn measure_leaf_with_cache(
        &mut self,
        slot: usize,
        known_dimensions: Size<Option<f32>>,
        available_space: Size<AvailableSpace>,
    ) -> Size<f32> {
        let Some(binding) = self.resolve_measure_binding(slot) else {
            return Size::ZERO;
        };
        let node_id = self.nodes[slot].id;
        let style_gen = self.nodes[slot].style_gen;
        let is_text_leaf = (self.nodes[slot].flags & NS_MASON_NODE_TEXT_MEASURE) != 0;
        let key = MeasureCacheKey::new(known_dimensions, available_space, style_gen);

        if let Some(hit) =
            self.nodes[slot]
                .measure_cache
                .lookup(&key, known_dimensions, is_text_leaf)
        {
            self.stats.measure_cache_hits += 1;
            return hit;
        }

        self.stats.measure_calls += 1;
        let measured = binding.invoke(node_id, known_dimensions, available_space);
        self.nodes[slot].measure_cache.store(key, measured);
        measured
    }
}
