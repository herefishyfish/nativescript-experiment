use std::time::Instant;

use taffy::compute::{compute_root_layout, round_layout};
use taffy::geometry::{Point, Size};
use taffy::style::{AvailableSpace, Dimension, LengthPercentage, LengthPercentageAuto};
use taffy::tree::{LayoutInput, LayoutPartialTree, RequestedAxis, RunMode, SizingMode};

use crate::flatten::{flatten_subtree, is_node_flattened};
use crate::style::POSITION_FIXED;
use crate::types::{NodeId, NsLayoutRect, NS_MASON_ERR_INVALID_NODE, NS_MASON_OK};

use super::MasonEngine;

impl MasonEngine {
    /// Compute incremental layout + pixel rounding + view flattening for `root_id`.
    pub fn compute_layout(
        &mut self,
        root_id: NodeId,
        avail_width: f32,
        avail_height: f32,
    ) -> i32 {
        let Some(root_slot) = self.slot_of(root_id) else {
            return NS_MASON_ERR_INVALID_NODE;
        };
        self.root_id = root_id;

        let t0 = Instant::now();

        let available_space = Size {
            width: if avail_width.is_finite() && avail_width >= 0.0 {
                AvailableSpace::Definite(avail_width)
            } else {
                AvailableSpace::MaxContent
            },
            height: if avail_height.is_finite() && avail_height >= 0.0 {
                AvailableSpace::Definite(avail_height)
            } else {
                AvailableSpace::MaxContent
            },
        };

        let root_taffy_id = taffy::NodeId::from(root_slot as u64);

        if self.has_calc_nodes {
            let vp_w = if avail_width.is_finite() && avail_width >= 0.0 {
                avail_width
            } else {
                self.viewport_basis.vw
            };
            let vp_h = if avail_height.is_finite() && avail_height >= 0.0 {
                avail_height
            } else {
                self.viewport_basis.vh
            };
            self.resolve_calc_subtree(root_slot, vp_w, vp_h);
        }

        compute_root_layout(self, root_taffy_id, available_space);
        let dpi_scale = self.viewport_basis.dpi_scale;
        let flattened = if dpi_scale.is_finite() && dpi_scale > 1.0 + 1e-4 {
            self.round_and_flatten_scaled(root_slot, dpi_scale)
        } else {
            round_layout(self, root_taffy_id);
            flatten_subtree(self, root_slot)
        };

        if self.has_fixed_nodes {
            let vp_w = if avail_width.is_finite() && avail_width >= 0.0 {
                avail_width
            } else {
                self.nodes[root_slot].final_layout.size.width
            };
            let vp_h = if avail_height.is_finite() && avail_height >= 0.0 {
                avail_height
            } else {
                self.nodes[root_slot].final_layout.size.height
            };
            self.apply_fixed_positions(root_slot, root_id, vp_w, vp_h);
        }

        let elapsed_us = t0.elapsed().as_micros().min(u32::MAX as u128) as u32;

        self.stats.node_count = self.live_count;
        self.stats.flattened_nodes = flattened;
        self.stats.layout_us = elapsed_us;

        NS_MASON_OK
    }

    /// Compute layout + flattening and collect only rects changed since last emitted frame.
    ///
    /// - If `out` is `Some(slice)` and `dirty_total <= slice.len()`: writes all changed rects,
    ///   commits their emitted snapshots, and returns `dirty_total`.
    /// - If `out` is `None` (or empty slice) OR `dirty_total > slice.len()` (caller buffer too
    ///   small): returns `dirty_total` WITHOUT committing emitted snapshots so the caller can grow
    ///   the buffer and retry without dropping the first `slice.len()` dirty rects.
    pub fn compute_and_collect(
        &mut self,
        root_id: NodeId,
        avail_width: f32,
        avail_height: f32,
        out: Option<&mut [NsLayoutRect]>,
    ) -> i32 {
        let rc = self.compute_layout(root_id, avail_width, avail_height);
        if rc != NS_MASON_OK {
            return rc;
        }
        let Some(root_slot) = self.slot_of(root_id) else {
            return NS_MASON_ERR_INVALID_NODE;
        };

        let commit = matches!(out.as_deref(), Some(s) if !s.is_empty());
        let mut out_slice = out;
        let mut written = 0usize;
        let mut dirty_total = 0u32;

        let mut stack = core::mem::take(&mut self.collect_stack);
        let mut dirty_slots = core::mem::take(&mut self.dirty_slots);
        stack.clear();
        dirty_slots.clear();
        stack.push(root_slot);

        while let Some(slot) = stack.pop() {
            let child_cnt = self.nodes[slot].children.len();
            for i in (0..child_cnt).rev() {
                let c = self.nodes[slot].children[i];
                stack.push(c);
            }

            let node = &self.nodes[slot];
            let snap = node.snapshot();
            let changed = match node.last_emitted {
                Some(prev) => !prev.approx_eq(&snap),
                None => true,
            };

            if changed {
                dirty_total += 1;
                if let Some(ref mut slice) = out_slice {
                    if written < slice.len() {
                        slice[written] = node.to_layout_rect(true);
                        written += 1;
                        dirty_slots.push(slot);
                    }
                }
            }
        }

        // Only commit emitted snapshots when the entire dirty set fit in `out_slice`.
        // Otherwise leave `last_emitted` untouched so a grow-and-retry pass collects all rects.
        if commit && (dirty_total as usize) <= written {
            for &slot in &dirty_slots {
                self.nodes[slot].last_emitted = Some(self.nodes[slot].snapshot());
            }
        }

        self.collect_stack = stack;
        self.dirty_slots = dirty_slots;
        self.stats.dirty_rect_count = dirty_total;
        dirty_total.min(i32::MAX as u32) as i32
    }

    /// Resolve any mixed linear `% + px` `calc(...)` bindings top-down using each node's parent
    /// definite size (falling back to viewport dimensions).
    fn resolve_calc_subtree(&mut self, root_slot: usize, vp_w: f32, vp_h: f32) {
        let mut stack: Vec<(usize, f32, f32)> = Vec::with_capacity(32);
        stack.push((root_slot, vp_w, vp_h));

        while let Some((slot, ref_w, ref_h)) = stack.pop() {
            if let Some(cb) = self.nodes[slot].style.calc_bindings.clone() {
                let mut changed = false;
                let t = &mut self.nodes[slot].style.taffy;
                if let Some((px, pct)) = cb.width {
                    let v = Dimension::Length((ref_w * pct + px).max(0.0));
                    if t.size.width != v {
                        t.size.width = v;
                        changed = true;
                    }
                }
                if let Some((px, pct)) = cb.height {
                    let v = Dimension::Length((ref_h * pct + px).max(0.0));
                    if t.size.height != v {
                        t.size.height = v;
                        changed = true;
                    }
                }
                if let Some((px, pct)) = cb.min_width {
                    let v = Dimension::Length((ref_w * pct + px).max(0.0));
                    if t.min_size.width != v {
                        t.min_size.width = v;
                        changed = true;
                    }
                }
                if let Some((px, pct)) = cb.min_height {
                    let v = Dimension::Length((ref_h * pct + px).max(0.0));
                    if t.min_size.height != v {
                        t.min_size.height = v;
                        changed = true;
                    }
                }
                if let Some((px, pct)) = cb.max_width {
                    let v = Dimension::Length((ref_w * pct + px).max(0.0));
                    if t.max_size.width != v {
                        t.max_size.width = v;
                        changed = true;
                    }
                }
                if let Some((px, pct)) = cb.max_height {
                    let v = Dimension::Length((ref_h * pct + px).max(0.0));
                    if t.max_size.height != v {
                        t.max_size.height = v;
                        changed = true;
                    }
                }
                if let Some((px, pct)) = cb.flex_basis {
                    let v = Dimension::Length((ref_w * pct + px).max(0.0));
                    if t.flex_basis != v {
                        t.flex_basis = v;
                        changed = true;
                    }
                }
                for (i, slot_m) in cb.margin.iter().enumerate() {
                    if let Some((px, pct)) = *slot_m {
                        let v = LengthPercentageAuto::Length(ref_w * pct + px);
                        match i {
                            0 => { if t.margin.top != v { t.margin.top = v; changed = true; } }
                            1 => { if t.margin.right != v { t.margin.right = v; changed = true; } }
                            2 => { if t.margin.bottom != v { t.margin.bottom = v; changed = true; } }
                            _ => { if t.margin.left != v { t.margin.left = v; changed = true; } }
                        }
                    }
                }
                for (i, slot_p) in cb.padding.iter().enumerate() {
                    if let Some((px, pct)) = *slot_p {
                        let v = LengthPercentage::Length((ref_w * pct + px).max(0.0));
                        match i {
                            0 => { if t.padding.top != v { t.padding.top = v; changed = true; } }
                            1 => { if t.padding.right != v { t.padding.right = v; changed = true; } }
                            2 => { if t.padding.bottom != v { t.padding.bottom = v; changed = true; } }
                            _ => { if t.padding.left != v { t.padding.left = v; changed = true; } }
                        }
                    }
                }
                for (i, slot_in) in cb.inset.iter().enumerate() {
                    if let Some((px, pct)) = *slot_in {
                        let r = if i % 2 == 0 { ref_h } else { ref_w };
                        let v = LengthPercentageAuto::Length(r * pct + px);
                        let si = &mut self.nodes[slot].style.stored_inset;
                        match i {
                            0 => { if si.top != v { si.top = v; changed = true; } }
                            1 => { if si.right != v { si.right = v; changed = true; } }
                            2 => { if si.bottom != v { si.bottom = v; changed = true; } }
                            _ => { if si.left != v { si.left = v; changed = true; } }
                        }
                    }
                }
                if changed {
                    self.nodes[slot].style.sync_inset_for_position();
                    self.invalidate_ancestors(slot);
                }
            }

            // Determine inner reference width/height to propagate to children
            let node_t = &self.nodes[slot].style.taffy;
            let next_w = match node_t.size.width {
                Dimension::Length(v) if v.is_finite() => v,
                Dimension::Percent(p) if p.is_finite() => ref_w * p,
                _ => ref_w,
            };
            let next_h = match node_t.size.height {
                Dimension::Length(v) if v.is_finite() => v,
                Dimension::Percent(p) if p.is_finite() => ref_h * p,
                _ => ref_h,
            };
            let child_cnt = self.nodes[slot].children.len();
            for i in 0..child_cnt {
                let c = self.nodes[slot].children[i];
                stack.push((c, next_w, next_h));
            }
        }
    }

    /// Position all `position: fixed` nodes relative to the root viewport `(0, 0, vp_w, vp_h)`.
    fn apply_fixed_positions(&mut self, root_slot: usize, root_id: NodeId, vp_w: f32, vp_h: f32) {
        let mut fixed_slots: Vec<usize> = Vec::new();
        let mut stack: Vec<usize> = vec![root_slot];
        while let Some(slot) = stack.pop() {
            if slot != root_slot && self.nodes[slot].style.css_position == POSITION_FIXED {
                fixed_slots.push(slot);
            }
            for &c in &self.nodes[slot].children {
                stack.push(c);
            }
        }

        let resolve_lpa = |v: LengthPercentageAuto, basis: f32| -> Option<f32> {
            match v {
                LengthPercentageAuto::Length(px) if px.is_finite() => Some(px),
                LengthPercentageAuto::Percent(p) if p.is_finite() => Some(basis * p),
                _ => None,
            }
        };

        for slot in fixed_slots {
            let (inset, margin, cur_w, cur_h, exp_w, exp_h, has_children) = {
                let n = &self.nodes[slot];
                let s = &n.style.taffy;
                let ew = match s.size.width {
                    Dimension::Length(v) if v.is_finite() => Some(v.max(0.0)),
                    Dimension::Percent(p) if p.is_finite() => Some((vp_w * p).max(0.0)),
                    _ => None,
                };
                let eh = match s.size.height {
                    Dimension::Length(v) if v.is_finite() => Some(v.max(0.0)),
                    Dimension::Percent(p) if p.is_finite() => Some((vp_h * p).max(0.0)),
                    _ => None,
                };
                (
                    n.style.stored_inset,
                    s.margin,
                    n.final_layout.size.width,
                    n.final_layout.size.height,
                    ew,
                    eh,
                    !n.children.is_empty(),
                )
            };

            let ml = resolve_lpa(margin.left, vp_w).unwrap_or(0.0);
            let mr = resolve_lpa(margin.right, vp_w).unwrap_or(0.0);
            let mt = resolve_lpa(margin.top, vp_h).unwrap_or(0.0);
            let mb = resolve_lpa(margin.bottom, vp_h).unwrap_or(0.0);

            let il = resolve_lpa(inset.left, vp_w);
            let ir = resolve_lpa(inset.right, vp_w);
            let it = resolve_lpa(inset.top, vp_h);
            let ib = resolve_lpa(inset.bottom, vp_h);

            let w = if let Some(ew) = exp_w {
                ew
            } else if let (Some(l), Some(r)) = (il, ir) {
                (vp_w - l - r - ml - mr).max(0.0)
            } else {
                cur_w
            };

            let h = if let Some(eh) = exp_h {
                eh
            } else if let (Some(t), Some(b)) = (it, ib) {
                (vp_h - t - b - mt - mb).max(0.0)
            } else {
                cur_h
            };

            let x = if let Some(l) = il {
                l + ml
            } else if let Some(r) = ir {
                vp_w - r - mr - w
            } else {
                self.nodes[slot].flat_x
            };

            let y = if let Some(t) = it {
                t + mt
            } else if let Some(b) = ib {
                vp_h - b - mb - h
            } else {
                self.nodes[slot].flat_y
            };

            let size_changed = (w - cur_w).abs() > 0.5 || (h - cur_h).abs() > 0.5;
            if size_changed && has_children {
                let tid = taffy::NodeId::from(slot as u64);
                self.nodes[slot].taffy_cache.clear();
                let _ = self.compute_child_layout(
                    tid,
                    LayoutInput {
                        run_mode: RunMode::PerformLayout,
                        sizing_mode: SizingMode::InherentSize,
                        axis: RequestedAxis::Both,
                        known_dimensions: Size {
                            width: Some(w),
                            height: Some(h),
                        },
                        parent_size: Size {
                            width: Some(vp_w),
                            height: Some(vp_h),
                        },
                        available_space: Size {
                            width: AvailableSpace::Definite(w),
                            height: AvailableSpace::Definite(h),
                        },
                        vertical_margins_are_collapsible: taffy::geometry::Line::FALSE,
                    },
                );
                let dpi_scale = self.viewport_basis.dpi_scale;
                if dpi_scale.is_finite() && dpi_scale > 1.0 + 1e-4 {
                    let _ = self.round_and_flatten_scaled(slot, dpi_scale);
                } else {
                    round_layout(self, tid);
                    let _ = flatten_subtree(self, slot);
                }
            }

            let dpi_scale = self.viewport_basis.dpi_scale;
            let snap = |v: f32| -> f32 {
                if dpi_scale.is_finite() && dpi_scale > 1.0 + 1e-4 {
                    (v * dpi_scale).round() / dpi_scale
                } else {
                    v.round()
                }
            };
            let node = &mut self.nodes[slot];
            let sx = snap(x);
            let sy = snap(y);
            let sw = snap(w);
            let sh = snap(h);
            node.final_layout.location = Point { x: sx, y: sy };
            node.final_layout.size = Size {
                width: sw,
                height: sh,
            };
            node.flat_parent_id = root_id;
            node.flat_x = sx;
            node.flat_y = sy;
        }
    }

    /// Fused cumulative edge-snapping layout rounding (in physical pixels, `scale = dpi_scale`)
    /// and top-down view flattening in a single zero-allocation DFS pass.
    fn round_and_flatten_scaled(&mut self, root_slot: usize, scale: f32) -> u32 {
        let inv_scale = 1.0 / scale;
        let mut flattened_count: u32 = 0;
        let mut stack = core::mem::take(&mut self.round_stack);
        stack.clear();
        // Tuple: (slot, parent_cum_x_dp, parent_cum_y_dp, parent_snapped_x_px, parent_snapped_y_px,
        //         flat_parent_id, flat_offset_x, flat_offset_y)
        stack.push((root_slot, 0.0, 0.0, 0.0, 0.0, 0, 0.0, 0.0));

        while let Some((
            slot,
            cum_x,
            cum_y,
            parent_x_px,
            parent_y_px,
            flat_parent_id,
            offset_x,
            offset_y,
        )) = stack.pop()
        {
            let node = &mut self.nodes[slot];
            let unrounded = node.unrounded_layout;
            let abs_x = cum_x + unrounded.location.x;
            let abs_y = cum_y + unrounded.location.y;

            let node_l_px = (abs_x * scale).round();
            let node_t_px = (abs_y * scale).round();
            let node_r_px = ((abs_x + unrounded.size.width) * scale).round();
            let node_b_px = ((abs_y + unrounded.size.height) * scale).round();

            let loc_x = (node_l_px - parent_x_px) * inv_scale;
            let loc_y = (node_t_px - parent_y_px) * inv_scale;

            let mut final_layout = unrounded;
            final_layout.location.x = loc_x;
            final_layout.location.y = loc_y;
            final_layout.size.width = (node_r_px - node_l_px).max(0.0) * inv_scale;
            final_layout.size.height = (node_b_px - node_t_px).max(0.0) * inv_scale;

            final_layout.padding.left = (unrounded.padding.left * scale).round() * inv_scale;
            final_layout.padding.right = (unrounded.padding.right * scale).round() * inv_scale;
            final_layout.padding.top = (unrounded.padding.top * scale).round() * inv_scale;
            final_layout.padding.bottom = (unrounded.padding.bottom * scale).round() * inv_scale;
            final_layout.border.left = (unrounded.border.left * scale).round() * inv_scale;
            final_layout.border.right = (unrounded.border.right * scale).round() * inv_scale;
            final_layout.border.top = (unrounded.border.top * scale).round() * inv_scale;
            final_layout.border.bottom = (unrounded.border.bottom * scale).round() * inv_scale;

            node.final_layout = final_layout;

            let (next_parent, next_ox, next_oy) = if slot == root_slot {
                node.flat_parent_id = 0;
                node.flat_x = loc_x;
                node.flat_y = loc_y;
                node.flattened = false;
                (node.id, 0.0, 0.0)
            } else {
                let flat_x = offset_x + loc_x;
                let flat_y = offset_y + loc_y;
                let flattened = is_node_flattened(node.flags);
                node.flat_parent_id = flat_parent_id;
                node.flat_x = flat_x;
                node.flat_y = flat_y;
                node.flattened = flattened;
                if flattened {
                    flattened_count += 1;
                    (flat_parent_id, flat_x, flat_y)
                } else {
                    (node.id, 0.0, 0.0)
                }
            };

            let child_cnt = node.children.len();
            for i in (0..child_cnt).rev() {
                let c = node.children[i];
                stack.push((c, abs_x, abs_y, node_l_px, node_t_px, next_parent, next_ox, next_oy));
            }
        }

        self.round_stack = stack;
        flattened_count
    }
}
