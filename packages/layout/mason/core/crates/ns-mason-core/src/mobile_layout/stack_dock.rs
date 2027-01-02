use taffy::compute::compute_hidden_layout;
use taffy::geometry::{Rect, Size};
use taffy::style::AvailableSpace;
use taffy::tree::{LayoutInput, LayoutOutput, RunMode};

use super::helpers::{
    collect_children, finalize_outer_size, measure_child, place_child_aligned,
    resolve_container_box, resolve_dim, resolve_lp, resolve_margin,
};
use super::MobileLayoutTree;

/// NativeScript `StackLayout` (vertical or horizontal).
pub fn compute_stack_layout<T: MobileLayoutTree>(
    tree: &mut T,
    node_id: taffy::NodeId,
    inputs: LayoutInput,
) -> LayoutOutput {
    let (rbox, horiz, gap_lp, style_clone) = {
        let style = tree.mobile_node_style(node_id);
        let rbox = resolve_container_box(style, inputs);
        let horiz = style.mobile.orientation != 0;
        let gap_lp = if horiz {
            style.taffy.gap.width
        } else {
            style.taffy.gap.height
        };
        (rbox, horiz, gap_lp, style.clone())
    };

    let parent_inner = Size {
        width: rbox.inner_avail_w,
        height: rbox.inner_avail_h,
    };
    let gap = resolve_lp(gap_lp, if horiz { rbox.inner_avail_w } else { rbox.inner_avail_h });
    let children = collect_children(tree, node_id);

    let mut measured: Vec<(taffy::NodeId, Size<f32>, Rect<f32>, bool)> =
        Vec::with_capacity(children.len());
    let mut main_total = 0.0f32;
    let mut cross_max = 0.0f32;
    let mut visible_count = 0u32;

    for &cid in &children {
        if tree.mobile_is_collapsed(cid) {
            measured.push((cid, Size::ZERO, Rect::zero(), true));
            continue;
        }
        let (margin, h_align, v_align, has_exp_w, has_exp_h) = {
            let cs = tree.mobile_node_style(cid);
            (
                resolve_margin(cs, parent_inner.width),
                cs.mobile.h_align,
                cs.mobile.v_align,
                resolve_dim(cs.taffy.size.width, parent_inner.width).is_some(),
                resolve_dim(cs.taffy.size.height, parent_inner.height).is_some(),
            )
        };
        let mh = margin.left + margin.right;
        let mv = margin.top + margin.bottom;

        let (kw, kh, aw, ah) = if horiz {
            let ch_avail = rbox.inner_avail_h.map(|h| (h - mv).max(0.0));
            let known_h = if v_align == 0 && !has_exp_h { ch_avail } else { None };
            (
                None,
                known_h,
                AvailableSpace::MaxContent,
                ch_avail.map(AvailableSpace::Definite).unwrap_or(AvailableSpace::MaxContent),
            )
        } else {
            let cw_avail = rbox.inner_avail_w.map(|w| (w - mh).max(0.0));
            let known_w = if h_align == 0 && !has_exp_w { cw_avail } else { None };
            (
                known_w,
                None,
                cw_avail.map(AvailableSpace::Definite).unwrap_or(AvailableSpace::MaxContent),
                AvailableSpace::MaxContent,
            )
        };

        let sz = measure_child(tree, cid, kw, kh, aw, ah, parent_inner);
        if horiz {
            main_total += sz.width + mh;
            cross_max = cross_max.max(sz.height + mv);
        } else {
            main_total += sz.height + mv;
            cross_max = cross_max.max(sz.width + mh);
        }
        visible_count += 1;
        measured.push((cid, sz, margin, false));
    }

    if visible_count > 1 {
        main_total += gap * (visible_count - 1) as f32;
    }

    let (content_w, content_h) = if horiz {
        (main_total, cross_max)
    } else {
        (cross_max, main_total)
    };
    let outer = finalize_outer_size(&rbox, &style_clone, content_w, content_h);

    if inputs.run_mode == RunMode::PerformLayout {
        let inner_l = rbox.pb.left;
        let inner_t = rbox.pb.top;
        let inner_r = (outer.width - rbox.pb.right).max(inner_l);
        let inner_b = (outer.height - rbox.pb.bottom).max(inner_t);
        let final_inner = Size {
            width: Some((inner_r - inner_l).max(0.0)),
            height: Some((inner_b - inner_t).max(0.0)),
        };

        let mut cursor = if horiz { inner_l } else { inner_t };
        let mut vis_idx = 0u32;
        for (order, (cid, sz, margin, collapsed)) in measured.into_iter().enumerate() {
            if collapsed {
                compute_hidden_layout(tree, cid);
                continue;
            }
            if vis_idx > 0 {
                cursor += gap;
            }
            if horiz {
                let slot_w = sz.width + margin.left + margin.right;
                place_child_aligned(
                    tree,
                    cid,
                    order as u32,
                    cursor,
                    inner_t,
                    cursor + slot_w,
                    inner_b,
                    sz,
                    final_inner,
                );
                cursor += slot_w;
            } else {
                let slot_h = sz.height + margin.top + margin.bottom;
                place_child_aligned(
                    tree,
                    cid,
                    order as u32,
                    inner_l,
                    cursor,
                    inner_r,
                    cursor + slot_h,
                    sz,
                    final_inner,
                );
                cursor += slot_h;
            }
            vis_idx += 1;
        }
    }

    LayoutOutput::from_outer_size(outer)
}

/// NativeScript `DockLayout` (`dock = left/top/right/bottom`, `stretchLastChild`).
pub fn compute_dock_layout<T: MobileLayoutTree>(
    tree: &mut T,
    node_id: taffy::NodeId,
    inputs: LayoutInput,
) -> LayoutOutput {
    let (rbox, stretch_last, style_clone) = {
        let style = tree.mobile_node_style(node_id);
        (
            resolve_container_box(style, inputs),
            style.mobile.stretch_last_child,
            style.clone(),
        )
    };

    let parent_inner = Size {
        width: rbox.inner_avail_w,
        height: rbox.inner_avail_h,
    };
    let children = collect_children(tree, node_id);
    let last_visible = children
        .iter()
        .enumerate()
        .rev()
        .find(|&(_, &cid)| !tree.mobile_is_collapsed(cid))
        .map(|(i, _)| i);

    let mut rem_w = rbox.inner_avail_w.unwrap_or(f32::INFINITY);
    let mut rem_h = rbox.inner_avail_h.unwrap_or(f32::INFINITY);
    let mut acc_w = 0.0f32;
    let mut acc_h = 0.0f32;
    let mut max_w = 0.0f32;
    let mut max_h = 0.0f32;

    let mut measured: Vec<(taffy::NodeId, Size<f32>, Rect<f32>, u8, bool)> =
        Vec::with_capacity(children.len());

    for (idx, &cid) in children.iter().enumerate() {
        if tree.mobile_is_collapsed(cid) {
            measured.push((cid, Size::ZERO, Rect::zero(), 0, true));
            continue;
        }
        let (margin, dock) = {
            let cs = tree.mobile_node_style(cid);
            (resolve_margin(cs, parent_inner.width), cs.mobile.dock)
        };
        let mh = margin.left + margin.right;
        let mv = margin.top + margin.bottom;
        let is_stretch_last = stretch_last && Some(idx) == last_visible;

        let aw = if rem_w.is_finite() {
            AvailableSpace::Definite((rem_w - mh).max(0.0))
        } else {
            AvailableSpace::MaxContent
        };
        let ah = if rem_h.is_finite() {
            AvailableSpace::Definite((rem_h - mv).max(0.0))
        } else {
            AvailableSpace::MaxContent
        };

        let kw = if is_stretch_last && rem_w.is_finite() {
            Some((rem_w - mh).max(0.0))
        } else {
            None
        };
        let kh = if is_stretch_last && rem_h.is_finite() {
            Some((rem_h - mv).max(0.0))
        } else {
            None
        };

        let sz = measure_child(tree, cid, kw, kh, aw, ah, parent_inner);
        let cw = sz.width + mh;
        let ch = sz.height + mv;

        if is_stretch_last {
            max_w = max_w.max(acc_w + cw);
            max_h = max_h.max(acc_h + ch);
        } else if dock == 0 || dock == 2 {
            acc_w += cw;
            if rem_w.is_finite() {
                rem_w = (rem_w - cw).max(0.0);
            }
            max_h = max_h.max(acc_h + ch);
        } else {
            acc_h += ch;
            if rem_h.is_finite() {
                rem_h = (rem_h - ch).max(0.0);
            }
            max_w = max_w.max(acc_w + cw);
        }

        measured.push((cid, sz, margin, dock, false));
    }

    let content_w = max_w.max(acc_w);
    let content_h = max_h.max(acc_h);
    let outer = finalize_outer_size(&rbox, &style_clone, content_w, content_h);

    if inputs.run_mode == RunMode::PerformLayout {
        let mut l = rbox.pb.left;
        let mut t = rbox.pb.top;
        let mut r = (outer.width - rbox.pb.right).max(l);
        let mut b = (outer.height - rbox.pb.bottom).max(t);
        let final_inner = Size {
            width: Some((r - l).max(0.0)),
            height: Some((b - t).max(0.0)),
        };

        for (idx, (cid, sz, margin, dock, collapsed)) in measured.into_iter().enumerate() {
            if collapsed {
                compute_hidden_layout(tree, cid);
                continue;
            }
            let is_stretch_last = stretch_last && Some(idx) == last_visible;
            let cw = sz.width + margin.left + margin.right;
            let ch = sz.height + margin.top + margin.bottom;

            if is_stretch_last {
                place_child_aligned(tree, cid, idx as u32, l, t, r, b, sz, final_inner);
            } else {
                match dock {
                    0 => {
                        // Left
                        let right = (l + cw).min(r);
                        place_child_aligned(tree, cid, idx as u32, l, t, right, b, sz, final_inner);
                        l = right;
                    }
                    1 => {
                        // Top
                        let bottom = (t + ch).min(b);
                        place_child_aligned(tree, cid, idx as u32, l, t, r, bottom, sz, final_inner);
                        t = bottom;
                    }
                    2 => {
                        // Right
                        let left = (r - cw).max(l);
                        place_child_aligned(tree, cid, idx as u32, left, t, r, b, sz, final_inner);
                        r = left;
                    }
                    _ => {
                        // Bottom
                        let top = (b - ch).max(t);
                        place_child_aligned(tree, cid, idx as u32, l, top, r, b, sz, final_inner);
                        b = top;
                    }
                }
            }
        }
    }

    LayoutOutput::from_outer_size(outer)
}
