use taffy::geometry::{Line, Point, Rect, Size};
use taffy::style::{AvailableSpace, BoxSizing, Dimension, LengthPercentage, LengthPercentageAuto};
use taffy::tree::{Layout, LayoutInput, RequestedAxis, RunMode, SizingMode};
use taffy::util::ResolveOrZero;

use crate::style::NodeStyle;

use super::MobileLayoutTree;

#[inline]
pub(super) fn rect_sum_axes(r: Rect<f32>) -> Size<f32> {
    Size {
        width: r.left + r.right,
        height: r.top + r.bottom,
    }
}

#[derive(Copy, Clone, Debug)]
pub(super) struct ResolvedBox {
    pub(super) pb: Rect<f32>,
    pub(super) pb_sum: Size<f32>,
    pub(super) explicit_w: Option<f32>,
    pub(super) explicit_h: Option<f32>,
    pub(super) min_w: Option<f32>,
    pub(super) min_h: Option<f32>,
    pub(super) max_w: Option<f32>,
    pub(super) max_h: Option<f32>,
    pub(super) inner_avail_w: Option<f32>,
    pub(super) inner_avail_h: Option<f32>,
}

#[inline]
pub(super) fn resolve_dim(dim: Dimension, parent: Option<f32>) -> Option<f32> {
    match dim {
        Dimension::Length(v) if v.is_finite() => Some(v.max(0.0)),
        Dimension::Percent(p) if p.is_finite() => parent.map(|pv| (pv * p).max(0.0)),
        _ => None,
    }
}

#[inline]
pub(super) fn resolve_lp(lp: LengthPercentage, parent: Option<f32>) -> f32 {
    match lp {
        LengthPercentage::Length(v) if v.is_finite() => v.max(0.0),
        LengthPercentage::Percent(p) if p.is_finite() => parent.map(|pv| (pv * p).max(0.0)).unwrap_or(0.0),
        _ => 0.0,
    }
}

#[inline]
pub(super) fn resolve_lpa_zero(lpa: LengthPercentageAuto, parent: Option<f32>) -> f32 {
    match lpa {
        LengthPercentageAuto::Length(v) if v.is_finite() => v,
        LengthPercentageAuto::Percent(p) if p.is_finite() => parent.map(|pv| pv * p).unwrap_or(0.0),
        _ => 0.0,
    }
}

#[inline]
pub(super) fn resolve_margin(style: &NodeStyle, parent_w: Option<f32>) -> Rect<f32> {
    let m = style.taffy.margin;
    Rect {
        left: resolve_lpa_zero(m.left, parent_w),
        right: resolve_lpa_zero(m.right, parent_w),
        top: resolve_lpa_zero(m.top, parent_w),
        bottom: resolve_lpa_zero(m.bottom, parent_w),
    }
}

#[inline]
pub(super) fn clamp_opt(v: f32, min_v: Option<f32>, max_v: Option<f32>) -> f32 {
    let mut r = v.max(0.0);
    if let Some(mx) = max_v {
        r = r.min(mx);
    }
    if let Some(mn) = min_v {
        r = r.max(mn);
    }
    r.max(0.0)
}

pub(super) fn resolve_container_box(style: &NodeStyle, inputs: LayoutInput) -> ResolvedBox {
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
pub(super) fn finalize_outer_size(
    rbox: &ResolvedBox,
    style: &NodeStyle,
    content_w: f32,
    content_h: f32,
) -> Size<f32> {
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

pub(super) fn measure_child<T: MobileLayoutTree>(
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

pub(super) fn place_child_aligned<T: MobileLayoutTree>(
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
pub(super) fn collect_children<T: MobileLayoutTree>(tree: &T, node_id: taffy::NodeId) -> Vec<taffy::NodeId> {
    tree.child_ids(node_id).collect()
}
