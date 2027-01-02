use taffy::compute::compute_hidden_layout;
use taffy::geometry::{Line, Point, Rect, Size};
use taffy::style::AvailableSpace;
use taffy::tree::{Layout, LayoutInput, LayoutOutput, RequestedAxis, RunMode, SizingMode};
use taffy::util::ResolveOrZero;

use super::helpers::{
    collect_children, finalize_outer_size, measure_child, place_child_aligned,
    resolve_container_box, resolve_lp, resolve_lpa_zero, resolve_margin,
};
use super::MobileLayoutTree;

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
