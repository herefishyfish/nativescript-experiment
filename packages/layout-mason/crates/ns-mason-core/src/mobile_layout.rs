//! Native solvers for NativeScript mobile layout containers (`MobileStack`, `MobileDock`,
//! `MobileWrap`, `MobileAbsolute`, `MobileGrid`) operating directly on `LayoutPartialTree`.
//!
//! Because every solver dispatches child layout via `LayoutPartialTree::compute_child_layout`,
//! Web CSS containers (`CssFlex`, `CssGrid`, `CssBlock`) and NativeScript mobile containers
//! nest arbitrarily inside each other with zero wrapper boxes and full `CacheTree` caching.

use taffy::compute::compute_hidden_layout;
use taffy::geometry::{Line, Point, Rect, Size};
use taffy::style::{AvailableSpace, BoxSizing, Dimension, LengthPercentage, LengthPercentageAuto};
use taffy::tree::{Layout, LayoutInput, LayoutOutput, LayoutPartialTree, RequestedAxis, RunMode, SizingMode};
use taffy::util::ResolveOrZero;
use taffy::CacheTree;

use crate::style::NodeStyle;
use crate::types::MobileGridTrack;

/// Extension trait implemented by `MasonEngine` so mobile solvers can read styles and commit
/// child layouts cleanly without exposing internal arena details.
pub trait MobileLayoutTree: LayoutPartialTree + CacheTree {
    fn mobile_node_style(&self, node_id: taffy::NodeId) -> &NodeStyle;
    fn mobile_is_collapsed(&self, node_id: taffy::NodeId) -> bool;
}

#[inline]
fn rect_sum_axes(r: Rect<f32>) -> Size<f32> {
    Size {
        width: r.left + r.right,
        height: r.top + r.bottom,
    }
}

#[derive(Copy, Clone, Debug)]
struct ResolvedBox {
    pb: Rect<f32>,
    pb_sum: Size<f32>,
    explicit_w: Option<f32>,
    explicit_h: Option<f32>,
    min_w: Option<f32>,
    min_h: Option<f32>,
    max_w: Option<f32>,
    max_h: Option<f32>,
    inner_avail_w: Option<f32>,
    inner_avail_h: Option<f32>,
}

#[inline]
fn resolve_dim(dim: Dimension, parent: Option<f32>) -> Option<f32> {
    match dim {
        Dimension::Length(v) if v.is_finite() => Some(v.max(0.0)),
        Dimension::Percent(p) if p.is_finite() => parent.map(|pv| (pv * p).max(0.0)),
        _ => None,
    }
}

#[inline]
fn resolve_lp(lp: LengthPercentage, parent: Option<f32>) -> f32 {
    match lp {
        LengthPercentage::Length(v) if v.is_finite() => v.max(0.0),
        LengthPercentage::Percent(p) if p.is_finite() => parent.map(|pv| (pv * p).max(0.0)).unwrap_or(0.0),
        _ => 0.0,
    }
}

#[inline]
fn resolve_lpa_zero(lpa: LengthPercentageAuto, parent: Option<f32>) -> f32 {
    match lpa {
        LengthPercentageAuto::Length(v) if v.is_finite() => v,
        LengthPercentageAuto::Percent(p) if p.is_finite() => parent.map(|pv| pv * p).unwrap_or(0.0),
        _ => 0.0,
    }
}

#[inline]
fn resolve_margin(style: &NodeStyle, parent_w: Option<f32>) -> Rect<f32> {
    let m = style.taffy.margin;
    Rect {
        left: resolve_lpa_zero(m.left, parent_w),
        right: resolve_lpa_zero(m.right, parent_w),
        top: resolve_lpa_zero(m.top, parent_w),
        bottom: resolve_lpa_zero(m.bottom, parent_w),
    }
}

#[inline]
fn clamp_opt(v: f32, min_v: Option<f32>, max_v: Option<f32>) -> f32 {
    let mut r = v.max(0.0);
    if let Some(mx) = max_v {
        r = r.min(mx);
    }
    if let Some(mn) = min_v {
        r = r.max(mn);
    }
    r.max(0.0)
}

fn resolve_container_box(style: &NodeStyle, inputs: LayoutInput) -> ResolvedBox {
    let padding = style.taffy.padding.resolve_or_zero(inputs.parent_size.width);
    let border = style.taffy.border.resolve_or_zero(inputs.parent_size.width);
    let pb = padding + border;
    let pb_sum = rect_sum_axes(pb);
    let cb_adj = if style.taffy.box_sizing == BoxSizing::ContentBox {
        pb_sum
    } else {
        Size::ZERO
    };

    let (min_w, min_h, max_w, max_h, style_w, style_h) = match inputs.sizing_mode {
        SizingMode::ContentSize => (None, None, None, None, None, None),
        SizingMode::InherentSize => {
            let min_w = resolve_dim(style.taffy.min_size.width, inputs.parent_size.width).map(|v| v + cb_adj.width);
            let min_h = resolve_dim(style.taffy.min_size.height, inputs.parent_size.height).map(|v| v + cb_adj.height);
            let max_w = resolve_dim(style.taffy.max_size.width, inputs.parent_size.width).map(|v| v + cb_adj.width);
            let max_h = resolve_dim(style.taffy.max_size.height, inputs.parent_size.height).map(|v| v + cb_adj.height);
            let mut sw = resolve_dim(style.taffy.size.width, inputs.parent_size.width).map(|v| v + cb_adj.width);
            let mut sh = resolve_dim(style.taffy.size.height, inputs.parent_size.height).map(|v| v + cb_adj.height);
            if let Some(ar) = style.taffy.aspect_ratio {
                if ar > 0.0 {
                    match (sw, sh) {
                        (Some(w), None) => sh = Some(w / ar),
                        (None, Some(h)) => sw = Some(h * ar),
                        _ => {}
                    }
                }
            }
            (min_w, min_h, max_w, max_h, sw, sh)
        }
    };

    let explicit_w = inputs
        .known_dimensions
        .width
        .or(style_w)
        .map(|w| clamp_opt(w, min_w, max_w).max(pb_sum.width));
    let explicit_h = inputs
        .known_dimensions
        .height
        .or(style_h)
        .map(|h| clamp_opt(h, min_h, max_h).max(pb_sum.height));

    let avail_outer_w = explicit_w.or_else(|| match inputs.available_space.width {
        AvailableSpace::Definite(v) => Some(clamp_opt(v, None, max_w)),
        AvailableSpace::MinContent => Some(0.0),
        AvailableSpace::MaxContent => max_w,
    });
    let avail_outer_h = explicit_h.or_else(|| match inputs.available_space.height {
        AvailableSpace::Definite(v) => Some(clamp_opt(v, None, max_h)),
        AvailableSpace::MinContent => Some(0.0),
        AvailableSpace::MaxContent => max_h,
    });

    ResolvedBox {
        pb,
        pb_sum,
        explicit_w,
        explicit_h,
        min_w,
        min_h,
        max_w,
        max_h,
        inner_avail_w: avail_outer_w.map(|v| (v - pb_sum.width).max(0.0)),
        inner_avail_h: avail_outer_h.map(|v| (v - pb_sum.height).max(0.0)),
    }
}

#[inline]
fn finalize_outer_size(rbox: &ResolvedBox, style: &NodeStyle, content_w: f32, content_h: f32) -> Size<f32> {
    let mut w = rbox
        .explicit_w
        .unwrap_or_else(|| content_w + rbox.pb_sum.width);
    let mut h = rbox
        .explicit_h
        .unwrap_or_else(|| content_h + rbox.pb_sum.height);

    if let Some(ar) = style.taffy.aspect_ratio {
        if ar > 0.0 {
            if rbox.explicit_w.is_some() && rbox.explicit_h.is_none() {
                h = w / ar;
            } else if rbox.explicit_h.is_some() && rbox.explicit_w.is_none() {
                w = h * ar;
            }
        }
    }

    w = clamp_opt(w, rbox.min_w, rbox.max_w).max(rbox.pb_sum.width);
    h = clamp_opt(h, rbox.min_h, rbox.max_h).max(rbox.pb_sum.height);
    Size { width: w, height: h }
}

fn measure_child<T: MobileLayoutTree>(
    tree: &mut T,
    child_id: taffy::NodeId,
    known_w: Option<f32>,
    known_h: Option<f32>,
    avail_w: AvailableSpace,
    avail_h: AvailableSpace,
    parent_size: Size<Option<f32>>,
) -> Size<f32> {
    tree.compute_child_layout(
        child_id,
        LayoutInput {
            run_mode: RunMode::ComputeSize,
            sizing_mode: SizingMode::InherentSize,
            axis: RequestedAxis::Both,
            known_dimensions: Size {
                width: known_w,
                height: known_h,
            },
            parent_size,
            available_space: Size {
                width: avail_w,
                height: avail_h,
            },
            vertical_margins_are_collapsible: Line::FALSE,
        },
    )
    .size
}

fn place_child_aligned<T: MobileLayoutTree>(
    tree: &mut T,
    child_id: taffy::NodeId,
    order: u32,
    slot_left: f32,
    slot_top: f32,
    slot_right: f32,
    slot_bottom: f32,
    measured_size: Size<f32>,
    parent_inner: Size<Option<f32>>,
) {
    let slot_w = (slot_right - slot_left).max(0.0);
    let slot_h = (slot_bottom - slot_top).max(0.0);

    let (margin, padding, border, h_align, v_align, has_exp_w, has_exp_h, min_w, max_w, min_h, max_h) = {
        let cs = tree.mobile_node_style(child_id);
        let m = resolve_margin(cs, parent_inner.width);
        let p = cs.taffy.padding.resolve_or_zero(parent_inner.width);
        let b = cs.taffy.border.resolve_or_zero(parent_inner.width);
        let has_ew = resolve_dim(cs.taffy.size.width, Some(slot_w)).is_some();
        let has_eh = resolve_dim(cs.taffy.size.height, Some(slot_h)).is_some();
        let min_w = resolve_dim(cs.taffy.min_size.width, Some(slot_w));
        let max_w = resolve_dim(cs.taffy.max_size.width, Some(slot_w));
        let min_h = resolve_dim(cs.taffy.min_size.height, Some(slot_h));
        let max_h = resolve_dim(cs.taffy.max_size.height, Some(slot_h));
        (m, p, b, cs.mobile.h_align, cs.mobile.v_align, has_ew, has_eh, min_w, max_w, min_h, max_h)
    };

    let mut cw = measured_size.width;
    let mut ch = measured_size.height;

    let eff_h = if has_exp_w && h_align == 0 { 2 } else { h_align };
    let eff_v = if has_exp_h && v_align == 0 { 2 } else { v_align };

    let cx = match eff_h {
        1 => slot_left + margin.left,
        2 => slot_left + (slot_w - cw + margin.left - margin.right) * 0.5,
        3 => slot_right - cw - margin.right,
        _ => {
            cw = clamp_opt((slot_w - margin.left - margin.right).max(0.0), min_w, max_w);
            slot_left + margin.left
        }
    };

    let cy = match eff_v {
        1 => slot_top + margin.top,
        2 => slot_top + (slot_h - ch + margin.top - margin.bottom) * 0.5,
        3 => slot_bottom - ch - margin.bottom,
        _ => {
            ch = clamp_opt((slot_h - margin.top - margin.bottom).max(0.0), min_h, max_h);
            slot_top + margin.top
        }
    };

    let _ = tree.compute_child_layout(
        child_id,
        LayoutInput {
            run_mode: RunMode::PerformLayout,
            sizing_mode: SizingMode::InherentSize,
            axis: RequestedAxis::Both,
            known_dimensions: Size {
                width: Some(cw),
                height: Some(ch),
            },
            parent_size: parent_inner,
            available_space: Size {
                width: AvailableSpace::Definite(cw),
                height: AvailableSpace::Definite(ch),
            },
            vertical_margins_are_collapsible: Line::FALSE,
        },
    );

    let layout = Layout {
        order,
        location: Point { x: cx, y: cy },
        size: Size { width: cw, height: ch },
        scrollbar_size: Size::ZERO,
        border,
        padding,
        margin,
    };
    tree.set_unrounded_layout(child_id, &layout);
}

#[inline]
fn collect_children<T: MobileLayoutTree>(tree: &T, node_id: taffy::NodeId) -> Vec<taffy::NodeId> {
    tree.child_ids(node_id).collect()
}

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

/// NativeScript `WrapLayout` (horizontal or vertical flow wrapping with optional fixed `itemWidth`/`itemHeight`).
pub fn compute_wrap_layout<T: MobileLayoutTree>(
    tree: &mut T,
    node_id: taffy::NodeId,
    inputs: LayoutInput,
) -> LayoutOutput {
    let (rbox, horiz, item_w, item_h, gap_h_lp, gap_v_lp, style_clone) = {
        let style = tree.mobile_node_style(node_id);
        (
            resolve_container_box(style, inputs),
            style.mobile.orientation != 0,
            style.mobile.wrap_item_width,
            style.mobile.wrap_item_height,
            style.taffy.gap.width,
            style.taffy.gap.height,
            style.clone(),
        )
    };

    let parent_inner = Size {
        width: rbox.inner_avail_w,
        height: rbox.inner_avail_h,
    };
    let gap_h = resolve_lp(gap_h_lp, rbox.inner_avail_w);
    let gap_v = resolve_lp(gap_v_lp, rbox.inner_avail_h);
    let main_gap = if horiz { gap_h } else { gap_v };
    let cross_gap = if horiz { gap_v } else { gap_h };
    let main_limit = if horiz { rbox.inner_avail_w } else { rbox.inner_avail_h };

    let children = collect_children(tree, node_id);
    struct WrapItem {
        cid: taffy::NodeId,
        order: u32,
        sz: Size<f32>,
        slot_w: f32,
        slot_h: f32,
        line_idx: usize,
        main_pos: f32,
        collapsed: bool,
    }

    let mut items: Vec<WrapItem> = Vec::with_capacity(children.len());
    let mut line_cross_sizes: Vec<f32> = Vec::new();
    let mut line_main = 0.0f32;
    let mut line_cross = 0.0f32;
    let mut max_main = 0.0f32;
    let mut in_line = 0u32;

    for (order, &cid) in children.iter().enumerate() {
        if tree.mobile_is_collapsed(cid) {
            items.push(WrapItem {
                cid,
                order: order as u32,
                sz: Size::ZERO,
                slot_w: 0.0,
                slot_h: 0.0,
                line_idx: 0,
                main_pos: 0.0,
                collapsed: true,
            });
            continue;
        }
        let margin = {
            let cs = tree.mobile_node_style(cid);
            resolve_margin(cs, parent_inner.width)
        };
        let mh = margin.left + margin.right;
        let mv = margin.top + margin.bottom;

        let kw = if item_w > 0.0 {
            Some((item_w - mh).max(0.0))
        } else {
            None
        };
        let kh = if item_h > 0.0 {
            Some((item_h - mv).max(0.0))
        } else {
            None
        };
        let aw = kw
            .map(AvailableSpace::Definite)
            .or_else(|| rbox.inner_avail_w.map(|w| AvailableSpace::Definite((w - mh).max(0.0))))
            .unwrap_or(AvailableSpace::MaxContent);
        let ah = kh
            .map(AvailableSpace::Definite)
            .or_else(|| rbox.inner_avail_h.map(|h| AvailableSpace::Definite((h - mv).max(0.0))))
            .unwrap_or(AvailableSpace::MaxContent);

        let sz = measure_child(tree, cid, kw, kh, aw, ah, parent_inner);
        let slot_w = if item_w > 0.0 { item_w } else { sz.width + mh };
        let slot_h = if item_h > 0.0 { item_h } else { sz.height + mv };
        let c_main = if horiz { slot_w } else { slot_h };
        let c_cross = if horiz { slot_h } else { slot_w };

        let next_main = if in_line > 0 {
            line_main + main_gap + c_main
        } else {
            c_main
        };

        let wraps = in_line > 0
            && main_limit.map(|lim| next_main > lim + 0.5).unwrap_or(false);

        if wraps {
            max_main = max_main.max(line_main);
            line_cross_sizes.push(line_cross);
            let line_idx = line_cross_sizes.len();
            line_main = c_main;
            line_cross = c_cross;
            in_line = 1;
            items.push(WrapItem {
                cid,
                order: order as u32,
                sz,
                slot_w,
                slot_h,
                line_idx,
                main_pos: 0.0,
                collapsed: false,
            });
        } else {
            let main_pos = if in_line > 0 {
                line_main + main_gap
            } else {
                0.0
            };
            let line_idx = line_cross_sizes.len();
            line_main = next_main;
            line_cross = line_cross.max(c_cross);
            in_line += 1;
            items.push(WrapItem {
                cid,
                order: order as u32,
                sz,
                slot_w,
                slot_h,
                line_idx,
                main_pos,
                collapsed: false,
            });
        }
    }

    if in_line > 0 {
        max_main = max_main.max(line_main);
        line_cross_sizes.push(line_cross);
    }

    let total_cross: f32 = if line_cross_sizes.is_empty() {
        0.0
    } else {
        line_cross_sizes.iter().sum::<f32>()
            + cross_gap * (line_cross_sizes.len().saturating_sub(1) as f32)
    };

    let (content_w, content_h) = if horiz {
        (max_main, total_cross)
    } else {
        (total_cross, max_main)
    };
    let outer = finalize_outer_size(&rbox, &style_clone, content_w, content_h);

    if inputs.run_mode == RunMode::PerformLayout {
        let mut line_offsets = Vec::with_capacity(line_cross_sizes.len());
        let mut acc = 0.0f32;
        for (i, &csz) in line_cross_sizes.iter().enumerate() {
            if i > 0 {
                acc += cross_gap;
            }
            line_offsets.push(acc);
            acc += csz;
        }

        let inner_l = rbox.pb.left;
        let inner_t = rbox.pb.top;
        let final_inner = Size {
            width: Some((outer.width - rbox.pb_sum.width).max(0.0)),
            height: Some((outer.height - rbox.pb_sum.height).max(0.0)),
        };

        for item in items {
            if item.collapsed {
                compute_hidden_layout(tree, item.cid);
                continue;
            }
            let cross_off = line_offsets.get(item.line_idx).copied().unwrap_or(0.0);
            let line_c = line_cross_sizes.get(item.line_idx).copied().unwrap_or(0.0);
            let (sl, st, sr, sb) = if horiz {
                (
                    inner_l + item.main_pos,
                    inner_t + cross_off,
                    inner_l + item.main_pos + item.slot_w,
                    inner_t + cross_off + line_c.max(item.slot_h),
                )
            } else {
                (
                    inner_l + cross_off,
                    inner_t + item.main_pos,
                    inner_l + cross_off + line_c.max(item.slot_w),
                    inner_t + item.main_pos + item.slot_h,
                )
            };
            place_child_aligned(tree, item.cid, item.order, sl, st, sr, sb, item.sz, final_inner);
        }
    }

    LayoutOutput::from_outer_size(outer)
}

/// NativeScript `AbsoluteLayout` (`left` / `top` offsets).
pub fn compute_absolute_layout<T: MobileLayoutTree>(
    tree: &mut T,
    node_id: taffy::NodeId,
    inputs: LayoutInput,
) -> LayoutOutput {
    let (rbox, style_clone) = {
        let style = tree.mobile_node_style(node_id);
        (resolve_container_box(style, inputs), style.clone())
    };
    let parent_inner = Size {
        width: rbox.inner_avail_w,
        height: rbox.inner_avail_h,
    };
    let children = collect_children(tree, node_id);

    let mut max_r = 0.0f32;
    let mut max_b = 0.0f32;
    let mut measured: Vec<(taffy::NodeId, Size<f32>, Rect<f32>, f32, f32, bool)> =
        Vec::with_capacity(children.len());

    for &cid in &children {
        if tree.mobile_is_collapsed(cid) {
            measured.push((cid, Size::ZERO, Rect::zero(), 0.0, 0.0, true));
            continue;
        }
        let (margin, abs_l, abs_t) = {
            let cs = tree.mobile_node_style(cid);
            let m = resolve_margin(cs, parent_inner.width);
            let al = if cs.mobile.abs_left != 0.0 {
                cs.mobile.abs_left
            } else {
                resolve_lpa_zero(cs.taffy.inset.left, parent_inner.width)
            };
            let at = if cs.mobile.abs_top != 0.0 {
                cs.mobile.abs_top
            } else {
                resolve_lpa_zero(cs.taffy.inset.top, parent_inner.height)
            };
            (m, al, at)
        };
        let sz = measure_child(
            tree,
            cid,
            None,
            None,
            AvailableSpace::MaxContent,
            AvailableSpace::MaxContent,
            parent_inner,
        );
        max_r = max_r.max(abs_l + sz.width + margin.left + margin.right);
        max_b = max_b.max(abs_t + sz.height + margin.top + margin.bottom);
        measured.push((cid, sz, margin, abs_l, abs_t, false));
    }

    let outer = finalize_outer_size(&rbox, &style_clone, max_r, max_b);

    if inputs.run_mode == RunMode::PerformLayout {
        let inner_l = rbox.pb.left;
        let inner_t = rbox.pb.top;
        let final_inner = Size {
            width: Some((outer.width - rbox.pb_sum.width).max(0.0)),
            height: Some((outer.height - rbox.pb_sum.height).max(0.0)),
        };

        for (order, (cid, sz, margin, abs_l, abs_t, collapsed)) in measured.into_iter().enumerate() {
            if collapsed {
                compute_hidden_layout(tree, cid);
                continue;
            }
            let cx = inner_l + abs_l + margin.left;
            let cy = inner_t + abs_t + margin.top;
            let (padding, border) = {
                let cs = tree.mobile_node_style(cid);
                (
                    cs.taffy.padding.resolve_or_zero(final_inner.width),
                    cs.taffy.border.resolve_or_zero(final_inner.width),
                )
            };
            let _ = tree.compute_child_layout(
                cid,
                LayoutInput {
                    run_mode: RunMode::PerformLayout,
                    sizing_mode: SizingMode::InherentSize,
                    axis: RequestedAxis::Both,
                    known_dimensions: Size {
                        width: Some(sz.width),
                        height: Some(sz.height),
                    },
                    parent_size: final_inner,
                    available_space: Size {
                        width: AvailableSpace::Definite(sz.width),
                        height: AvailableSpace::Definite(sz.height),
                    },
                    vertical_margins_are_collapsible: Line::FALSE,
                },
            );
            let layout = Layout {
                order: order as u32,
                location: Point { x: cx, y: cy },
                size: sz,
                scrollbar_size: Size::ZERO,
                border,
                padding,
                margin,
            };
            tree.set_unrounded_layout(cid, &layout);
        }
    }

    LayoutOutput::from_outer_size(outer)
}

/// NativeScript `GridLayout` (`rows`/`columns` with `auto`, `px`, `*` / `2*`, 0-based `row`/`col`/`rowSpan`/`colSpan`).
pub fn compute_mobile_grid_layout<T: MobileLayoutTree>(
    tree: &mut T,
    node_id: taffy::NodeId,
    inputs: LayoutInput,
) -> LayoutOutput {
    let (rbox, mut rows, mut cols, r_gap_lp, c_gap_lp, style_clone) = {
        let style = tree.mobile_node_style(node_id);
        (
            resolve_container_box(style, inputs),
            style.mobile.grid_rows.clone(),
            style.mobile.grid_cols.clone(),
            style.taffy.gap.height,
            style.taffy.gap.width,
            style.clone(),
        )
    };

    if rows.is_empty() {
        rows.push(MobileGridTrack::Star(1.0));
    }
    if cols.is_empty() {
        cols.push(MobileGridTrack::Star(1.0));
    }

    let n_r = rows.len();
    let n_c = cols.len();
    let r_gap = resolve_lp(r_gap_lp, rbox.inner_avail_h);
    let c_gap = resolve_lp(c_gap_lp, rbox.inner_avail_w);
    let parent_inner = Size {
        width: rbox.inner_avail_w,
        height: rbox.inner_avail_h,
    };

    let mut col_w = vec![0.0f32; n_c];
    let mut row_h = vec![0.0f32; n_r];
    let mut star_sum_w = 0.0f32;
    let mut star_sum_h = 0.0f32;

    for (c, &tr) in cols.iter().enumerate() {
        match tr {
            MobileGridTrack::Pixel(v) => col_w[c] = v.max(0.0),
            MobileGridTrack::Star(w) => star_sum_w += w.max(0.0),
            MobileGridTrack::Auto => {}
        }
    }
    for (r, &tr) in rows.iter().enumerate() {
        match tr {
            MobileGridTrack::Pixel(v) => row_h[r] = v.max(0.0),
            MobileGridTrack::Star(w) => star_sum_h += w.max(0.0),
            MobileGridTrack::Auto => {}
        }
    }

    let children = collect_children(tree, node_id);
    struct CellChild {
        cid: taffy::NodeId,
        order: u32,
        r: usize,
        c: usize,
        rs: usize,
        cs: usize,
        margin: Rect<f32>,
        h_align: u8,
        v_align: u8,
        measured: Size<f32>,
        collapsed: bool,
    }

    let mut cells: Vec<CellChild> = Vec::with_capacity(children.len());
    for (order, &cid) in children.iter().enumerate() {
        if tree.mobile_is_collapsed(cid) {
            cells.push(CellChild {
                cid,
                order: order as u32,
                r: 0,
                c: 0,
                rs: 1,
                cs: 1,
                margin: Rect::zero(),
                h_align: 0,
                v_align: 0,
                measured: Size::ZERO,
                collapsed: true,
            });
            continue;
        }
        let (r, c, rs, cs, margin, h_align, v_align) = {
            let st = tree.mobile_node_style(cid);
            let r = (st.mobile.grid_row as usize).min(n_r - 1);
            let c = (st.mobile.grid_col as usize).min(n_c - 1);
            let rs = (st.mobile.grid_row_span as usize).clamp(1, n_r - r);
            let cs = (st.mobile.grid_col_span as usize).clamp(1, n_c - c);
            (
                r,
                c,
                rs,
                cs,
                resolve_margin(st, parent_inner.width),
                st.mobile.h_align,
                st.mobile.v_align,
            )
        };
        cells.push(CellChild {
            cid,
            order: order as u32,
            r,
            c,
            rs,
            cs,
            margin,
            h_align,
            v_align,
            measured: Size::ZERO,
            collapsed: false,
        });
    }

    // Pass 1: measure children in Auto tracks
    for cell in &mut cells {
        if cell.collapsed {
            continue;
        }
        let auto_c = cell.cs == 1 && matches!(cols[cell.c], MobileGridTrack::Auto);
        let auto_r = cell.rs == 1 && matches!(rows[cell.r], MobileGridTrack::Auto);
        if !auto_c && !auto_r {
            continue;
        }
        let mh = cell.margin.left + cell.margin.right;
        let mv = cell.margin.top + cell.margin.bottom;

        let aw = if cell.cs == 1 && matches!(cols[cell.c], MobileGridTrack::Pixel(_)) {
            AvailableSpace::Definite((col_w[cell.c] - mh).max(0.0))
        } else if auto_c {
            AvailableSpace::MaxContent
        } else {
            rbox.inner_avail_w
                .map(|w| AvailableSpace::Definite((w - mh).max(0.0)))
                .unwrap_or(AvailableSpace::MaxContent)
        };
        let ah = if cell.rs == 1 && matches!(rows[cell.r], MobileGridTrack::Pixel(_)) {
            AvailableSpace::Definite((row_h[cell.r] - mv).max(0.0))
        } else if auto_r {
            AvailableSpace::MaxContent
        } else {
            rbox.inner_avail_h
                .map(|h| AvailableSpace::Definite((h - mv).max(0.0)))
                .unwrap_or(AvailableSpace::MaxContent)
        };

        let sz = measure_child(tree, cell.cid, None, None, aw, ah, parent_inner);
        cell.measured = sz;
        if auto_c {
            col_w[cell.c] = col_w[cell.c].max(sz.width + mh);
        }
        if auto_r {
            row_h[cell.r] = row_h[cell.r].max(sz.height + mv);
        }
    }

    // Distribute remaining definite space to Star tracks
    let used_w = c_gap * (n_c.saturating_sub(1) as f32)
        + cols
            .iter()
            .enumerate()
            .filter(|&(_, tr)| !matches!(tr, MobileGridTrack::Star(_)))
            .map(|(i, _)| col_w[i])
            .sum::<f32>();
    let used_h = r_gap * (n_r.saturating_sub(1) as f32)
        + rows
            .iter()
            .enumerate()
            .filter(|&(_, tr)| !matches!(tr, MobileGridTrack::Star(_)))
            .map(|(i, _)| row_h[i])
            .sum::<f32>();

    if star_sum_w > 0.0 {
        if let Some(avail_w) = rbox.inner_avail_w {
            let rem = (avail_w - used_w).max(0.0);
            for (c, &tr) in cols.iter().enumerate() {
                if let MobileGridTrack::Star(w) = tr {
                    col_w[c] = rem * (w / star_sum_w);
                }
            }
        }
    }
    if star_sum_h > 0.0 {
        if let Some(avail_h) = rbox.inner_avail_h {
            let rem = (avail_h - used_h).max(0.0);
            for (r, &tr) in rows.iter().enumerate() {
                if let MobileGridTrack::Star(w) = tr {
                    row_h[r] = rem * (w / star_sum_h);
                }
            }
        }
    }

    // Pass 2: measure all children in resolved column widths to finalize auto rows & unbound stars
    for cell in &mut cells {
        if cell.collapsed {
            continue;
        }
        let cell_w: f32 = c_gap * (cell.cs.saturating_sub(1) as f32)
            + (0..cell.cs).map(|k| col_w[cell.c + k]).sum::<f32>();
        let cell_h: f32 = r_gap * (cell.rs.saturating_sub(1) as f32)
            + (0..cell.rs).map(|k| row_h[cell.r + k]).sum::<f32>();
        let mh = cell.margin.left + cell.margin.right;
        let mv = cell.margin.top + cell.margin.bottom;

        let col_star_unbound =
            matches!(cols[cell.c], MobileGridTrack::Star(_)) && rbox.inner_avail_w.is_none();
        let row_is_auto = cell.rs == 1 && matches!(rows[cell.r], MobileGridTrack::Auto);
        let row_star_unbound =
            matches!(rows[cell.r], MobileGridTrack::Star(_)) && rbox.inner_avail_h.is_none();

        let (has_exp_w, has_exp_h) = {
            let cs = tree.mobile_node_style(cell.cid);
            (
                resolve_dim(cs.taffy.size.width, Some(cell_w)).is_some(),
                resolve_dim(cs.taffy.size.height, Some(cell_h)).is_some(),
            )
        };

        let kw = if !col_star_unbound && cell.h_align == 0 && !has_exp_w {
            Some((cell_w - mh).max(0.0))
        } else {
            None
        };
        let kh = if !row_is_auto && !row_star_unbound && cell.v_align == 0 && !has_exp_h {
            Some((cell_h - mv).max(0.0))
        } else {
            None
        };
        let aw = if col_star_unbound {
            AvailableSpace::MaxContent
        } else {
            AvailableSpace::Definite((cell_w - mh).max(0.0))
        };
        let ah = if row_is_auto || row_star_unbound {
            AvailableSpace::MaxContent
        } else {
            AvailableSpace::Definite((cell_h - mv).max(0.0))
        };

        let sz = measure_child(tree, cell.cid, kw, kh, aw, ah, parent_inner);
        cell.measured = sz;
        if row_is_auto {
            row_h[cell.r] = row_h[cell.r].max(sz.height + mv);
        }
        if col_star_unbound && cell.cs == 1 {
            col_w[cell.c] = col_w[cell.c].max(sz.width + mh);
        }
        if row_star_unbound && cell.rs == 1 {
            row_h[cell.r] = row_h[cell.r].max(sz.height + mv);
        }
    }

    let total_w = c_gap * (n_c.saturating_sub(1) as f32) + col_w.iter().sum::<f32>();
    let total_h = r_gap * (n_r.saturating_sub(1) as f32) + row_h.iter().sum::<f32>();
    let outer = finalize_outer_size(&rbox, &style_clone, total_w, total_h);

    if inputs.run_mode == RunMode::PerformLayout {
        // Re-distribute stars against final outer size if container was stretched/constrained
        let final_inner_w = (outer.width - rbox.pb_sum.width).max(0.0);
        let final_inner_h = (outer.height - rbox.pb_sum.height).max(0.0);
        if star_sum_w > 0.0 && rbox.inner_avail_w.is_none() {
            let fixed_w = c_gap * (n_c.saturating_sub(1) as f32)
                + cols
                    .iter()
                    .enumerate()
                    .filter(|&(_, tr)| !matches!(tr, MobileGridTrack::Star(_)))
                    .map(|(i, _)| col_w[i])
                    .sum::<f32>();
            let rem = (final_inner_w - fixed_w).max(0.0);
            for (c, &tr) in cols.iter().enumerate() {
                if let MobileGridTrack::Star(w) = tr {
                    col_w[c] = rem * (w / star_sum_w);
                }
            }
        }
        if star_sum_h > 0.0 && rbox.inner_avail_h.is_none() {
            let fixed_h = r_gap * (n_r.saturating_sub(1) as f32)
                + rows
                    .iter()
                    .enumerate()
                    .filter(|&(_, tr)| !matches!(tr, MobileGridTrack::Star(_)))
                    .map(|(i, _)| row_h[i])
                    .sum::<f32>();
            let rem = (final_inner_h - fixed_h).max(0.0);
            for (r, &tr) in rows.iter().enumerate() {
                if let MobileGridTrack::Star(w) = tr {
                    row_h[r] = rem * (w / star_sum_h);
                }
            }
        }

        let mut col_x = Vec::with_capacity(n_c);
        let mut cx = rbox.pb.left;
        for (c, &w) in col_w.iter().enumerate() {
            if c > 0 {
                cx += c_gap;
            }
            col_x.push(cx);
            cx += w;
        }

        let mut row_y = Vec::with_capacity(n_r);
        let mut ry = rbox.pb.top;
        for (r, &h) in row_h.iter().enumerate() {
            if r > 0 {
                ry += r_gap;
            }
            row_y.push(ry);
            ry += h;
        }

        let final_inner = Size {
            width: Some(final_inner_w),
            height: Some(final_inner_h),
        };

        for cell in cells {
            if cell.collapsed {
                compute_hidden_layout(tree, cell.cid);
                continue;
            }
            let x0 = col_x[cell.c];
            let y0 = row_y[cell.r];
            let x1 = col_x[cell.c + cell.cs - 1] + col_w[cell.c + cell.cs - 1];
            let y1 = row_y[cell.r + cell.rs - 1] + row_h[cell.r + cell.rs - 1];
            place_child_aligned(
                tree,
                cell.cid,
                cell.order,
                x0,
                y0,
                x1,
                y1,
                cell.measured,
                final_inner,
            );
        }
    }

    LayoutOutput::from_outer_size(outer)
}
