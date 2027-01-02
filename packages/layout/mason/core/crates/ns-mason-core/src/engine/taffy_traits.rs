// Taffy Trait Implementations (Hybrid CSS + Mobile Tree)

use taffy::compute::{
    compute_block_layout, compute_flexbox_layout, compute_grid_layout, compute_hidden_layout,
    compute_leaf_layout,
};
use taffy::geometry::Size;
use taffy::style::{AvailableSpace, Style};
use taffy::tree::{
    Layout, LayoutBlockContainer, LayoutFlexboxContainer, LayoutGridContainer, LayoutInput,
    LayoutOutput, LayoutPartialTree, RoundTree, RunMode, TraversePartialTree, TraverseTree,
};
use taffy::CacheTree;

use crate::flatten::FlattenTree;
use crate::mobile_layout::{
    compute_absolute_layout, compute_dock_layout, compute_mobile_grid_layout,
    compute_stack_layout, compute_wrap_layout, MobileLayoutTree,
};
use crate::style::NodeStyle;
use crate::types::{LayoutMode, NodeId};

use super::MasonEngine;

pub struct SlotChildIter<'a> {
    slice: &'a [usize],
    index: usize,
}

impl<'a> Iterator for SlotChildIter<'a> {
    type Item = taffy::NodeId;

    #[inline]
    fn next(&mut self) -> Option<Self::Item> {
        let &slot = self.slice.get(self.index)?;
        self.index += 1;
        Some(taffy::NodeId::from(slot as u64))
    }

    #[inline]
    fn size_hint(&self) -> (usize, Option<usize>) {
        let rem = self.slice.len().saturating_sub(self.index);
        (rem, Some(rem))
    }
}

impl<'a> ExactSizeIterator for SlotChildIter<'a> {}

#[inline]
fn to_slot(node_id: taffy::NodeId) -> usize {
    u64::from(node_id) as usize
}

impl TraversePartialTree for MasonEngine {
    type ChildIter<'a> = SlotChildIter<'a>;

    #[inline]
    fn child_ids(&self, parent_node_id: taffy::NodeId) -> Self::ChildIter<'_> {
        let slot = to_slot(parent_node_id);
        SlotChildIter {
            slice: &self.nodes[slot].children,
            index: 0,
        }
    }

    #[inline]
    fn child_count(&self, parent_node_id: taffy::NodeId) -> usize {
        self.nodes[to_slot(parent_node_id)].children.len()
    }

    #[inline]
    fn get_child_id(&self, parent_node_id: taffy::NodeId, child_index: usize) -> taffy::NodeId {
        let c_slot = self.nodes[to_slot(parent_node_id)].children[child_index];
        taffy::NodeId::from(c_slot as u64)
    }
}

impl TraverseTree for MasonEngine {}

impl CacheTree for MasonEngine {
    #[inline]
    fn cache_get(
        &self,
        node_id: taffy::NodeId,
        known_dimensions: Size<Option<f32>>,
        available_space: Size<AvailableSpace>,
        run_mode: RunMode,
    ) -> Option<LayoutOutput> {
        self.nodes[to_slot(node_id)]
            .taffy_cache
            .get(known_dimensions, available_space, run_mode)
    }

    #[inline]
    fn cache_store(
        &mut self,
        node_id: taffy::NodeId,
        known_dimensions: Size<Option<f32>>,
        available_space: Size<AvailableSpace>,
        run_mode: RunMode,
        layout_output: LayoutOutput,
    ) {
        self.nodes[to_slot(node_id)].taffy_cache.store(
            known_dimensions,
            available_space,
            run_mode,
            layout_output,
        );
    }

    #[inline]
    fn cache_clear(&mut self, node_id: taffy::NodeId) {
        self.nodes[to_slot(node_id)].taffy_cache.clear();
    }
}

impl LayoutPartialTree for MasonEngine {
    type CoreContainerStyle<'a> = &'a Style;

    #[inline]
    fn get_core_container_style(&self, node_id: taffy::NodeId) -> Self::CoreContainerStyle<'_> {
        &self.nodes[to_slot(node_id)].style.taffy
    }

    #[inline]
    fn set_unrounded_layout(&mut self, node_id: taffy::NodeId, layout: &Layout) {
        self.nodes[to_slot(node_id)].unrounded_layout = *layout;
    }

    fn compute_child_layout(&mut self, node_id: taffy::NodeId, inputs: LayoutInput) -> LayoutOutput {
        #[cfg(test)]
        {
            self.dbg_calls += 1;
        }
        if inputs.run_mode == RunMode::PerformHiddenLayout {
            return compute_hidden_layout(self, node_id);
        }

        if let Some(cached) = self.cache_get(
            node_id,
            inputs.known_dimensions,
            inputs.available_space,
            inputs.run_mode,
        ) {
            #[cfg(test)]
            {
                self.dbg_cache_hits += 1;
            }
            let slot = to_slot(node_id);
            if self.nodes[slot].children.is_empty() && self.resolve_measure_binding(slot).is_some() {
                self.stats.measure_cache_hits += 1;
            }
            return cached;
        }
        #[cfg(test)]
        {
            if inputs.run_mode == RunMode::ComputeSize {
                self.dbg_compute_size_misses += 1;
            } else {
                self.dbg_perform_layout_misses += 1;
            }
        }

        let output = {
            let slot = to_slot(node_id);
            let is_collapsed = self.nodes[slot].is_collapsed();
            if is_collapsed {
                compute_hidden_layout(self, node_id)
            } else {
                let has_children = !self.nodes[slot].children.is_empty();
                let has_measure = self.resolve_measure_binding(slot).is_some();
                let mode = self.nodes[slot].style.layout_mode;

                if !has_children {
                    if has_measure {
                        // In Taffy without `content_size`, `PerformLayout` with both known
                        // dimensions set discards the measure callback's return value; avoid
                        // invoking the host callback redundantly by passing a no-op measurer.
                        if inputs.run_mode == RunMode::PerformLayout
                            && inputs.known_dimensions.width.is_some()
                            && inputs.known_dimensions.height.is_some()
                        {
                            self.stats.measure_cache_hits += 1;
                            let style = &self.nodes[slot].style.taffy;
                            compute_leaf_layout(inputs, style, |_, _| Size::ZERO)
                        } else {
                            let style = self.nodes[slot].style.taffy.clone();
                            compute_leaf_layout(inputs, &style, |known_dims, avail_space| {
                                self.measure_leaf_with_cache(slot, known_dims, avail_space)
                            })
                        }
                    } else {
                        let style = &self.nodes[slot].style.taffy;
                        compute_leaf_layout(inputs, style, |_, _| Size::ZERO)
                    }
                } else {
                    match mode {
                        LayoutMode::None => compute_hidden_layout(self, node_id),
                        LayoutMode::CssFlex => compute_flexbox_layout(self, node_id, inputs),
                        LayoutMode::CssGrid => compute_grid_layout(self, node_id, inputs),
                        LayoutMode::CssBlock => compute_block_layout(self, node_id, inputs),
                        LayoutMode::MobileStack => compute_stack_layout(self, node_id, inputs),
                        LayoutMode::MobileDock => compute_dock_layout(self, node_id, inputs),
                        LayoutMode::MobileWrap => compute_wrap_layout(self, node_id, inputs),
                        LayoutMode::MobileAbsolute => compute_absolute_layout(self, node_id, inputs),
                        LayoutMode::MobileGrid => compute_mobile_grid_layout(self, node_id, inputs),
                    }
                }
            }
        };

        self.cache_store(
            node_id,
            inputs.known_dimensions,
            inputs.available_space,
            inputs.run_mode,
            output,
        );
        output
    }
}

impl LayoutFlexboxContainer for MasonEngine {
    type FlexboxContainerStyle<'a> = &'a Style;
    type FlexboxItemStyle<'a> = &'a Style;

    #[inline]
    fn get_flexbox_container_style(&self, node_id: taffy::NodeId) -> Self::FlexboxContainerStyle<'_> {
        &self.nodes[to_slot(node_id)].style.taffy
    }

    #[inline]
    fn get_flexbox_child_style(&self, child_node_id: taffy::NodeId) -> Self::FlexboxItemStyle<'_> {
        &self.nodes[to_slot(child_node_id)].style.taffy
    }
}

impl LayoutGridContainer for MasonEngine {
    type GridContainerStyle<'a> = &'a Style;
    type GridItemStyle<'a> = &'a Style;

    #[inline]
    fn get_grid_container_style(&self, node_id: taffy::NodeId) -> Self::GridContainerStyle<'_> {
        &self.nodes[to_slot(node_id)].style.taffy
    }

    #[inline]
    fn get_grid_child_style(&self, child_node_id: taffy::NodeId) -> Self::GridItemStyle<'_> {
        &self.nodes[to_slot(child_node_id)].style.taffy
    }
}

impl LayoutBlockContainer for MasonEngine {
    type BlockContainerStyle<'a> = &'a Style;
    type BlockItemStyle<'a> = &'a Style;

    #[inline]
    fn get_block_container_style(&self, node_id: taffy::NodeId) -> Self::BlockContainerStyle<'_> {
        &self.nodes[to_slot(node_id)].style.taffy
    }

    #[inline]
    fn get_block_child_style(&self, child_node_id: taffy::NodeId) -> Self::BlockItemStyle<'_> {
        &self.nodes[to_slot(child_node_id)].style.taffy
    }
}

impl RoundTree for MasonEngine {
    #[inline]
    fn get_unrounded_layout(&self, node_id: taffy::NodeId) -> &Layout {
        &self.nodes[to_slot(node_id)].unrounded_layout
    }

    #[inline]
    fn set_final_layout(&mut self, node_id: taffy::NodeId, layout: &Layout) {
        self.nodes[to_slot(node_id)].final_layout = *layout;
    }
}

impl MobileLayoutTree for MasonEngine {
    #[inline]
    fn mobile_node_style(&self, node_id: taffy::NodeId) -> &NodeStyle {
        &self.nodes[to_slot(node_id)].style
    }

    #[inline]
    fn mobile_is_collapsed(&self, node_id: taffy::NodeId) -> bool {
        self.nodes[to_slot(node_id)].is_collapsed()
    }
}

impl FlattenTree for MasonEngine {
    #[inline]
    fn child_count(&self, slot: usize) -> usize {
        self.nodes[slot].children.len()
    }

    #[inline]
    fn child_at(&self, slot: usize, idx: usize) -> usize {
        self.nodes[slot].children[idx]
    }

    #[inline]
    fn node_id(&self, slot: usize) -> NodeId {
        self.nodes[slot].id
    }

    #[inline]
    fn node_flags(&self, slot: usize) -> u32 {
        self.nodes[slot].flags
    }

    #[inline]
    fn local_xy(&self, slot: usize) -> (f32, f32) {
        let loc = self.nodes[slot].final_layout.location;
        (loc.x, loc.y)
    }

    #[inline]
    fn set_flat_coords(
        &mut self,
        slot: usize,
        flat_parent_id: NodeId,
        flat_x: f32,
        flat_y: f32,
        flattened: bool,
    ) {
        let node = &mut self.nodes[slot];
        node.flat_parent_id = flat_parent_id;
        node.flat_x = flat_x;
        node.flat_y = flat_y;
        node.flattened = flattened;
    }
}
