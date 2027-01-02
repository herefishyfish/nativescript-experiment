use taffy::style_helpers::TaffyGridLine;

use crate::css::declarations::apply_css_declarations;
use crate::css::visual::{
    NsVisualStyle, NS_MASON_VISUAL_HAS_Z_INDEX, NS_MASON_VISUAL_IS_FIXED,
    NS_MASON_VISUAL_IS_STICKY,
};
use crate::style::{
    apply_edge_f32, apply_style_f32, apply_style_i32, apply_style_str, POSITION_FIXED,
    POSITION_STICKY, PROP_DIRECTION, PROP_GRID_AREA, PROP_GRID_TEMPLATE_AREAS,
    PROP_POSITION_TYPE, PROP_WRITING_MODE, PROP_Z_INDEX,
};
use crate::types::{NodeId, NS_MASON_ERR_INVALID_ARG, NS_MASON_ERR_INVALID_NODE, NS_MASON_OK};

use super::node_entry::{LayoutStyleSnapshot, TextMeasureSnapshot};
use super::MasonEngine;

impl MasonEngine {
    pub fn set_style_f32(&mut self, node_id: NodeId, prop_id: u16, value: f32, unit: u32) -> i32 {
        let Some(slot) = self.slot_of(node_id) else {
            return NS_MASON_ERR_INVALID_NODE;
        };
        if !apply_style_f32(&mut self.nodes[slot].style, prop_id, value, unit) {
            return NS_MASON_ERR_INVALID_ARG;
        }
        self.nodes[slot].style_gen = self.nodes[slot].style_gen.wrapping_add(1);
        self.invalidate_ancestors(slot);
        NS_MASON_OK
    }

    pub fn set_style_i32(&mut self, node_id: NodeId, prop_id: u16, value: i32) -> i32 {
        let Some(slot) = self.slot_of(node_id) else {
            return NS_MASON_ERR_INVALID_NODE;
        };
        let node = &mut self.nodes[slot];
        if !apply_style_i32(&mut node.style, &mut node.flags, prop_id, value) {
            return NS_MASON_ERR_INVALID_ARG;
        }
        match prop_id {
            PROP_DIRECTION | PROP_WRITING_MODE => {
                let dir = node.style.direction;
                let wm = node.style.writing_mode;
                if let Some(v) = node.visual.as_mut() {
                    v.direction = dir;
                    v.writing_mode = wm;
                }
                if let Some(ls) = node.style.logical.take() {
                    let mut stored_inset = node.style.stored_inset;
                    if let Some(v) = node.visual.as_mut() {
                        ls.resolve_all(
                            dir,
                            wm,
                            &mut node.style.taffy.margin,
                            &mut node.style.taffy.padding,
                            &mut stored_inset,
                            &mut node.style.taffy.border,
                            &mut node.style.taffy.size,
                            &mut node.style.taffy.min_size,
                            &mut node.style.taffy.max_size,
                            Some(&mut v.border.width),
                            Some(&mut v.border.color),
                            Some(&mut v.border.style),
                            Some((
                                &mut v.border.radius_x,
                                &mut v.border.radius_y,
                                &mut v.border.radius_is_percent,
                            )),
                        );
                    } else {
                        ls.resolve_all(
                            dir,
                            wm,
                            &mut node.style.taffy.margin,
                            &mut node.style.taffy.padding,
                            &mut stored_inset,
                            &mut node.style.taffy.border,
                            &mut node.style.taffy.size,
                            &mut node.style.taffy.min_size,
                            &mut node.style.taffy.max_size,
                            None,
                            None,
                            None,
                            None,
                        );
                    }
                    node.style.stored_inset = stored_inset;
                    node.style.sync_inset_for_position();
                    node.style.logical = Some(ls);
                }
            }
            PROP_Z_INDEX => {
                let z = node.style.z_index;
                let v = node.visual_mut();
                v.z_index = z;
                v.visual_flags |= NS_MASON_VISUAL_HAS_Z_INDEX;
            }
            PROP_POSITION_TYPE => {
                let pos = node.style.css_position;
                if pos == POSITION_FIXED {
                    let v = node.visual_mut();
                    v.visual_flags = (v.visual_flags & !NS_MASON_VISUAL_IS_STICKY) | NS_MASON_VISUAL_IS_FIXED;
                    self.has_fixed_nodes = true;
                } else if pos == POSITION_STICKY {
                    let v = node.visual_mut();
                    v.visual_flags = (v.visual_flags & !NS_MASON_VISUAL_IS_FIXED) | NS_MASON_VISUAL_IS_STICKY;
                } else if let Some(v) = node.visual.as_mut() {
                    v.visual_flags &= !(NS_MASON_VISUAL_IS_FIXED | NS_MASON_VISUAL_IS_STICKY);
                }
            }
            _ => {}
        }
        self.nodes[slot].style_gen = self.nodes[slot].style_gen.wrapping_add(1);
        self.invalidate_ancestors(slot);
        NS_MASON_OK
    }

    pub fn set_edge_f32(
        &mut self,
        node_id: NodeId,
        prop_id: u16,
        edge_mask: u32,
        value: f32,
        unit: u32,
    ) -> i32 {
        let Some(slot) = self.slot_of(node_id) else {
            return NS_MASON_ERR_INVALID_NODE;
        };
        if !apply_edge_f32(&mut self.nodes[slot].style, prop_id, edge_mask, value, unit) {
            return NS_MASON_ERR_INVALID_ARG;
        }
        self.nodes[slot].style_gen = self.nodes[slot].style_gen.wrapping_add(1);
        self.invalidate_ancestors(slot);
        NS_MASON_OK
    }

    pub fn set_style_str(&mut self, node_id: NodeId, prop_id: u16, value: &str) -> i32 {
        let Some(slot) = self.slot_of(node_id) else {
            return NS_MASON_ERR_INVALID_NODE;
        };
        if !apply_style_str(&mut self.nodes[slot].style, prop_id, value) {
            return NS_MASON_ERR_INVALID_ARG;
        }
        if prop_id == PROP_GRID_TEMPLATE_AREAS {
            self.resolve_children_grid_areas(slot);
        } else if prop_id == PROP_GRID_AREA {
            if let Some(p_slot) = self.nodes[slot].parent {
                self.resolve_child_grid_area(p_slot, slot);
            }
        }
        self.nodes[slot].style_gen = self.nodes[slot].style_gen.wrapping_add(1);
        self.invalidate_ancestors(slot);
        NS_MASON_OK
    }

    /// Apply a CSS declaration block (`"display: flex; color: rebeccapurple; padding-inline: 1rem;"`)
    /// directly onto `node_id` in a single pass.
    ///
    /// Returns:
    /// - `0`: applied successfully, NO layout-affecting or text-measure-affecting fields changed
    ///   (keeps `MeasureCache` hot and skips ancestor Taffy cache invalidation).
    /// - `1`: applied successfully and at least one layout-affecting or text-measure-affecting field changed.
    /// - `< 0`: error (`NS_MASON_ERR_*`).
    pub fn apply_css_block_ex(&mut self, node_id: NodeId, css_str: &str) -> i32 {
        let Some(slot) = self.slot_of(node_id) else {
            return NS_MASON_ERR_INVALID_NODE;
        };
        let basis = self.viewport_basis;
        let prev_layout = LayoutStyleSnapshot::capture(&self.nodes[slot].style, self.nodes[slot].flags);
        let prev_text = TextMeasureSnapshot::capture(self.nodes[slot].visual.as_deref());

        let outcome = {
            let node = &mut self.nodes[slot];
            let dir = node.style.direction;
            let wm = node.style.writing_mode;
            let z = node.style.z_index;
            let visual = node.visual.get_or_insert_with(|| {
                let mut v = NsVisualStyle::default();
                v.direction = dir;
                v.writing_mode = wm;
                v.z_index = z;
                Box::new(v)
            });
            apply_css_declarations(&mut node.style, visual, &mut node.flags, basis, css_str)
        };

        if self.nodes[slot]
            .style
            .calc_bindings
            .as_ref()
            .map(|cb| !cb.is_empty())
            .unwrap_or(false)
        {
            self.has_calc_nodes = true;
        }
        if self.nodes[slot].style.css_position == POSITION_FIXED {
            self.has_fixed_nodes = true;
        }

        let grid_areas_actually_changed = outcome.grid_areas_changed
            && (self.nodes[slot].style.grid_template_areas != prev_layout.grid_template_areas
                || self.nodes[slot].style.grid_area_name != prev_layout.grid_area_name);
        if grid_areas_actually_changed {
            self.resolve_children_grid_areas(slot);
            if let Some(p_slot) = self.nodes[slot].parent {
                self.resolve_child_grid_area(p_slot, slot);
            }
        }

        let mut font_family_changed = false;
        if let Some(h) = outcome.font_family_hash {
            if h != self.nodes[slot].last_font_family_hash {
                self.nodes[slot].last_font_family_hash = h;
                font_family_changed = true;
            }
        }

        let after_text = TextMeasureSnapshot::capture(self.nodes[slot].visual.as_deref());
        let layout_changed = font_family_changed
            || after_text != prev_text
            || !prev_layout.matches(&self.nodes[slot].style, self.nodes[slot].flags);

        if layout_changed {
            self.nodes[slot].style_gen = self.nodes[slot].style_gen.wrapping_add(1);
            self.invalidate_ancestors(slot);
            1
        } else {
            0
        }
    }

    /// Apply a CSS declaration block directly onto `node_id` in a single pass.
    /// Returns `NS_MASON_OK` (`0`) on success for full backward compatibility.
    pub fn apply_css_block(&mut self, node_id: NodeId, css_str: &str) -> i32 {
        let rc = self.apply_css_block_ex(node_id, css_str);
        if rc < 0 {
            rc
        } else {
            NS_MASON_OK
        }
    }

    /// O(1) lookup of a node's resolved visual & typography style.
    pub fn get_visual_style(&self, node_id: NodeId) -> Option<NsVisualStyle> {
        let slot = self.slot_of(node_id)?;
        let node = &self.nodes[slot];
        if let Some(ref v) = node.visual {
            Some(**v)
        } else {
            let mut v = NsVisualStyle::default();
            v.direction = node.style.direction;
            v.writing_mode = node.style.writing_mode;
            v.z_index = node.style.z_index;
            Some(v)
        }
    }

    /// Return children of `parent_id` in stable CSS paint order (`z-index` ascending, preserving
    /// DOM tree order for equal `z-index`). Returns total child count, or negative error code.
    pub fn get_paint_order(
        &self,
        parent_id: NodeId,
        out_child_ids: Option<&mut [NodeId]>,
    ) -> i32 {
        let Some(p_slot) = self.slot_of(parent_id) else {
            return NS_MASON_ERR_INVALID_NODE;
        };
        let children = &self.nodes[p_slot].children;
        let total = children.len();
        if let Some(out) = out_child_ids {
            if !out.is_empty() && total > 0 {
                let mut pairs: Vec<(NodeId, i32)> = Vec::with_capacity(total);
                for &c_slot in children {
                    let c = &self.nodes[c_slot];
                    pairs.push((c.id, c.style.z_index));
                }
                // Rust slice::sort_by_key is guaranteed stable -> equal z-index preserves DOM order!
                pairs.sort_by_key(|&(_, z)| z);
                let count = total.min(out.len());
                for i in 0..count {
                    out[i] = pairs[i].0;
                }
            }
        }
        total.min(i32::MAX as usize) as i32
    }

    pub(super) fn resolve_child_grid_area(&mut self, parent_slot: usize, child_slot: usize) {
        let Some(area_name) = self.nodes[child_slot].style.grid_area_name.as_deref() else {
            return;
        };
        let Some(areas) = self.nodes[parent_slot].style.grid_template_areas.as_deref() else {
            return;
        };
        if let Some((_, rect)) = areas.iter().find(|(n, _)| n == area_name) {
            let row_start = rect.row_start;
            let row_end = rect.row_end;
            let col_start = rect.col_start;
            let col_end = rect.col_end;
            let taffy = &mut self.nodes[child_slot].style.taffy;
            taffy.grid_row.start = taffy::style::GridPlacement::from_line_index(row_start);
            taffy.grid_row.end = taffy::style::GridPlacement::from_line_index(row_end);
            taffy.grid_column.start = taffy::style::GridPlacement::from_line_index(col_start);
            taffy.grid_column.end = taffy::style::GridPlacement::from_line_index(col_end);
        }
    }

    fn resolve_children_grid_areas(&mut self, parent_slot: usize) {
        if self.nodes[parent_slot].style.grid_template_areas.is_none() {
            return;
        }
        let child_count = self.nodes[parent_slot].children.len();
        for i in 0..child_count {
            let c_slot = self.nodes[parent_slot].children[i];
            self.resolve_child_grid_area(parent_slot, c_slot);
        }
    }

    pub fn reset_style(&mut self, node_id: NodeId) -> i32 {
        let Some(slot) = self.slot_of(node_id) else {
            return NS_MASON_ERR_INVALID_NODE;
        };
        self.nodes[slot].style.reset();
        self.nodes[slot].visual = None;
        self.nodes[slot].last_font_family_hash = 0;
        self.nodes[slot].style_gen = self.nodes[slot].style_gen.wrapping_add(1);
        self.invalidate_ancestors(slot);
        NS_MASON_OK
    }
}
