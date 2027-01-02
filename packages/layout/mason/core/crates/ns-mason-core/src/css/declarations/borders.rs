//! Physical and logical border and border-radius property handlers.

use taffy::style::LengthPercentage;

use crate::css::color::parse_and_resolve_color;
use crate::css::logical::{
    map_logical_corner, map_logical_edge, set_rect_edge, LogicalCorner, LogicalEdge,
    PhysicalCorner, PhysicalEdge,
};
use crate::css::visual::{
    expand_four_values, parse_border_radius_shorthand, parse_border_shorthand, parse_border_style,
    parse_border_width_px, parse_single_corner_radius, split_top_level_ws, NsVisualStyle,
    BORDER_STYLE_NONE, NS_MASON_VISUAL_HAS_BORDER, NS_MASON_VISUAL_HAS_RADIUS,
};
use crate::style::NodeStyle;
use crate::types::NS_MASON_NODE_HAS_PAINT;

use super::DeclCtx;

pub(super) fn apply_border_prop(ctx: &mut DeclCtx<'_>, p: &str, val: &str) -> Option<bool> {
    let mut matched = true;

    match p {
        // ----------------------------------------------------------------
        // Borders (Physical & Logical)
        // ----------------------------------------------------------------
        "border" => {
            let (w, st, c) = parse_border_shorthand(val, &ctx.basis, ctx.current_color);
            for edge in [
                PhysicalEdge::Top,
                PhysicalEdge::Right,
                PhysicalEdge::Bottom,
                PhysicalEdge::Left,
            ] {
                apply_phys_border(ctx.style, ctx.visual, edge, w, st, c);
            }
            sync_border_flags(ctx.visual, ctx.node_flags);
            ctx.outcome.layout_changed = true;
            ctx.outcome.visual_changed = true;
        }
        "border-top" | "border-right" | "border-bottom" | "border-left" => {
            let edge = phys_edge_from_border_prop(p);
            let (w, st, c) = parse_border_shorthand(val, &ctx.basis, ctx.current_color);
            apply_phys_border(ctx.style, ctx.visual, edge, w, st, c);
            sync_border_flags(ctx.visual, ctx.node_flags);
            ctx.outcome.layout_changed = true;
            ctx.outcome.visual_changed = true;
        }
        "border-width" => {
            let mut ws = Vec::new();
            for t in split_top_level_ws(val) {
                if let Some(w) = parse_border_width_px(t, &ctx.basis) {
                    ws.push(w);
                }
            }
            if let Some(w4) = expand_four_values(&ws) {
                let edges = [
                    PhysicalEdge::Top,
                    PhysicalEdge::Right,
                    PhysicalEdge::Bottom,
                    PhysicalEdge::Left,
                ];
                for i in 0..4 {
                    apply_phys_border(ctx.style, ctx.visual, edges[i], Some(w4[i]), None, None);
                }
                sync_border_flags(ctx.visual, ctx.node_flags);
                ctx.outcome.layout_changed = true;
                ctx.outcome.visual_changed = true;
            } else {
                matched = false;
            }
        }
        "border-style" => {
            let mut ss = Vec::new();
            for t in split_top_level_ws(val) {
                if let Some(st) = parse_border_style(t) {
                    ss.push(st);
                }
            }
            if let Some(s4) = expand_four_values(&ss) {
                let edges = [
                    PhysicalEdge::Top,
                    PhysicalEdge::Right,
                    PhysicalEdge::Bottom,
                    PhysicalEdge::Left,
                ];
                for i in 0..4 {
                    apply_phys_border(ctx.style, ctx.visual, edges[i], None, Some(s4[i]), None);
                }
                sync_border_flags(ctx.visual, ctx.node_flags);
                ctx.outcome.visual_changed = true;
            } else {
                matched = false;
            }
        }
        "border-color" => {
            let mut cs = Vec::new();
            for t in split_top_level_ws(val) {
                if let Some(c) = parse_and_resolve_color(t, ctx.current_color) {
                    cs.push(c);
                }
            }
            if let Some(c4) = expand_four_values(&cs) {
                let edges = [
                    PhysicalEdge::Top,
                    PhysicalEdge::Right,
                    PhysicalEdge::Bottom,
                    PhysicalEdge::Left,
                ];
                for i in 0..4 {
                    apply_phys_border(ctx.style, ctx.visual, edges[i], None, None, Some(c4[i]));
                }
                sync_border_flags(ctx.visual, ctx.node_flags);
                ctx.outcome.visual_changed = true;
            } else {
                matched = false;
            }
        }
        "border-top-width"
        | "border-right-width"
        | "border-bottom-width"
        | "border-left-width" => {
            if let Some(w) = parse_border_width_px(val, &ctx.basis) {
                apply_phys_border(
                    ctx.style,
                    ctx.visual,
                    phys_edge_from_border_prop(p),
                    Some(w),
                    None,
                    None,
                );
                sync_border_flags(ctx.visual, ctx.node_flags);
                ctx.outcome.layout_changed = true;
                ctx.outcome.visual_changed = true;
            } else {
                matched = false;
            }
        }
        "border-top-style"
        | "border-right-style"
        | "border-bottom-style"
        | "border-left-style" => {
            if let Some(st) = parse_border_style(val) {
                apply_phys_border(
                    ctx.style,
                    ctx.visual,
                    phys_edge_from_border_prop(p),
                    None,
                    Some(st),
                    None,
                );
                sync_border_flags(ctx.visual, ctx.node_flags);
                ctx.outcome.visual_changed = true;
            } else {
                matched = false;
            }
        }
        "border-top-color"
        | "border-right-color"
        | "border-bottom-color"
        | "border-left-color" => {
            if let Some(c) = parse_and_resolve_color(val, ctx.current_color) {
                apply_phys_border(
                    ctx.style,
                    ctx.visual,
                    phys_edge_from_border_prop(p),
                    None,
                    None,
                    Some(c),
                );
                sync_border_flags(ctx.visual, ctx.node_flags);
                ctx.outcome.visual_changed = true;
            } else {
                matched = false;
            }
        }
        "border-inline" | "border-inline-start" | "border-inline-end" | "border-block"
        | "border-block-start" | "border-block-end" => {
            let (w, st, c) = parse_border_shorthand(val, &ctx.basis, ctx.current_color);
            for &le in log_edges_from_border_prop(p) {
                apply_log_border(ctx.style, ctx.visual, le, w, st, c);
            }
            ctx.touched_logical = true;
            sync_border_flags(ctx.visual, ctx.node_flags);
            ctx.outcome.layout_changed = true;
            ctx.outcome.visual_changed = true;
        }
        "border-inline-width"
        | "border-inline-start-width"
        | "border-inline-end-width"
        | "border-block-width"
        | "border-block-start-width"
        | "border-block-end-width" => {
            if let Some(w) = parse_border_width_px(val, &ctx.basis) {
                for &le in log_edges_from_border_prop(p) {
                    apply_log_border(ctx.style, ctx.visual, le, Some(w), None, None);
                }
                ctx.touched_logical = true;
                sync_border_flags(ctx.visual, ctx.node_flags);
                ctx.outcome.layout_changed = true;
                ctx.outcome.visual_changed = true;
            } else {
                matched = false;
            }
        }
        "border-inline-style"
        | "border-inline-start-style"
        | "border-inline-end-style"
        | "border-block-style"
        | "border-block-start-style"
        | "border-block-end-style" => {
            if let Some(st) = parse_border_style(val) {
                for &le in log_edges_from_border_prop(p) {
                    apply_log_border(ctx.style, ctx.visual, le, None, Some(st), None);
                }
                ctx.touched_logical = true;
                sync_border_flags(ctx.visual, ctx.node_flags);
                ctx.outcome.visual_changed = true;
            } else {
                matched = false;
            }
        }
        "border-inline-color"
        | "border-inline-start-color"
        | "border-inline-end-color"
        | "border-block-color"
        | "border-block-start-color"
        | "border-block-end-color" => {
            if let Some(c) = parse_and_resolve_color(val, ctx.current_color) {
                for &le in log_edges_from_border_prop(p) {
                    apply_log_border(ctx.style, ctx.visual, le, None, None, Some(c));
                }
                ctx.touched_logical = true;
                sync_border_flags(ctx.visual, ctx.node_flags);
                ctx.outcome.visual_changed = true;
            } else {
                matched = false;
            }
        }

        // ----------------------------------------------------------------
        // Border Radius (Physical & Logical, Elliptical)
        // ----------------------------------------------------------------
        "border-radius" => {
            if let Some((rx, ry, pct)) = parse_border_radius_shorthand(val, &ctx.basis) {
                let corners = [
                    PhysicalCorner::TopLeft,
                    PhysicalCorner::TopRight,
                    PhysicalCorner::BottomRight,
                    PhysicalCorner::BottomLeft,
                ];
                for i in 0..4 {
                    ctx.visual.border.radius_x[i] = rx[i];
                    ctx.visual.border.radius_y[i] = ry[i];
                    ctx.visual.border.radius_is_percent[i] = pct[i];
                    if let Some(ls) = ctx.style.logical.as_mut() {
                        ls.set_phys_radius(corners[i], rx[i], ry[i], pct[i]);
                    }
                }
                sync_radius_flags(ctx.visual, ctx.node_flags);
                ctx.outcome.visual_changed = true;
            } else {
                matched = false;
            }
        }
        "border-top-left-radius"
        | "border-top-right-radius"
        | "border-bottom-right-radius"
        | "border-bottom-left-radius" => {
            if let Some((rx, ry, pct)) = parse_single_corner_radius(val, &ctx.basis) {
                let corner = match p {
                    "border-top-left-radius" => PhysicalCorner::TopLeft,
                    "border-top-right-radius" => PhysicalCorner::TopRight,
                    "border-bottom-right-radius" => PhysicalCorner::BottomRight,
                    _ => PhysicalCorner::BottomLeft,
                };
                let idx = corner as usize;
                ctx.visual.border.radius_x[idx] = rx;
                ctx.visual.border.radius_y[idx] = ry;
                ctx.visual.border.radius_is_percent[idx] = pct;
                if let Some(ls) = ctx.style.logical.as_mut() {
                    ls.set_phys_radius(corner, rx, ry, pct);
                }
                sync_radius_flags(ctx.visual, ctx.node_flags);
                ctx.outcome.visual_changed = true;
            } else {
                matched = false;
            }
        }
        "border-start-start-radius"
        | "border-start-end-radius"
        | "border-end-start-radius"
        | "border-end-end-radius" => {
            if let Some((rx, ry, pct)) = parse_single_corner_radius(val, &ctx.basis) {
                let lc = match p {
                    "border-start-start-radius" => LogicalCorner::StartStart,
                    "border-start-end-radius" => LogicalCorner::StartEnd,
                    "border-end-start-radius" => LogicalCorner::EndStart,
                    _ => LogicalCorner::EndEnd,
                };
                let pc =
                    map_logical_corner(lc, ctx.style.direction, ctx.style.writing_mode) as usize;
                ctx.visual.border.radius_x[pc] = rx;
                ctx.visual.border.radius_y[pc] = ry;
                ctx.visual.border.radius_is_percent[pc] = pct;
                ctx.style.logical_mut().set_log_radius(lc, rx, ry, pct);
                ctx.touched_logical = true;
                sync_radius_flags(ctx.visual, ctx.node_flags);
                ctx.outcome.visual_changed = true;
            } else {
                matched = false;
            }
        }

        _ => return None,
    }

    Some(matched)
}

fn apply_phys_border(
    style: &mut NodeStyle,
    visual: &mut NsVisualStyle,
    edge: PhysicalEdge,
    width: Option<f32>,
    bstyle: Option<u8>,
    color: Option<u32>,
) {
    let idx = edge as usize;
    if let Some(w) = width {
        let lp = LengthPercentage::Length(w.max(0.0));
        set_rect_edge(&mut style.taffy.border, edge, lp);
        visual.border.width[idx] = w.max(0.0);
        if let Some(ls) = style.logical.as_mut() {
            ls.set_phys_border_width(edge, lp);
        }
    }
    if let Some(st) = bstyle {
        visual.border.style[idx] = st;
        if st == BORDER_STYLE_NONE && width.is_none() {
            set_rect_edge(&mut style.taffy.border, edge, LengthPercentage::Length(0.0));
            visual.border.width[idx] = 0.0;
        }
        if let Some(ls) = style.logical.as_mut() {
            ls.set_phys_border_style(edge, st);
        }
    }
    if let Some(c) = color {
        visual.border.color[idx] = c;
        if let Some(ls) = style.logical.as_mut() {
            ls.set_phys_border_color(edge, c);
        }
    }
}

fn apply_log_border(
    style: &mut NodeStyle,
    visual: &mut NsVisualStyle,
    edge: LogicalEdge,
    width: Option<f32>,
    bstyle: Option<u8>,
    color: Option<u32>,
) {
    let phys = map_logical_edge(edge, style.direction, style.writing_mode);
    let idx = phys as usize;
    if let Some(w) = width {
        let lp = LengthPercentage::Length(w.max(0.0));
        set_rect_edge(&mut style.taffy.border, phys, lp);
        visual.border.width[idx] = w.max(0.0);
        style.logical_mut().set_log_border_width(edge, lp);
    }
    if let Some(st) = bstyle {
        visual.border.style[idx] = st;
        if st == BORDER_STYLE_NONE && width.is_none() {
            let zero = LengthPercentage::Length(0.0);
            set_rect_edge(&mut style.taffy.border, phys, zero);
            visual.border.width[idx] = 0.0;
            style.logical_mut().set_log_border_width(edge, zero);
        }
        style.logical_mut().set_log_border_style(edge, st);
    }
    if let Some(c) = color {
        visual.border.color[idx] = c;
        style.logical_mut().set_log_border_color(edge, c);
    }
}

fn phys_edge_from_border_prop(prop: &str) -> PhysicalEdge {
    if prop.starts_with("border-top") {
        PhysicalEdge::Top
    } else if prop.starts_with("border-right") {
        PhysicalEdge::Right
    } else if prop.starts_with("border-bottom") {
        PhysicalEdge::Bottom
    } else {
        PhysicalEdge::Left
    }
}

fn log_edges_from_border_prop(prop: &str) -> &'static [LogicalEdge] {
    if prop.starts_with("border-inline-start") {
        &[LogicalEdge::InlineStart]
    } else if prop.starts_with("border-inline-end") {
        &[LogicalEdge::InlineEnd]
    } else if prop.starts_with("border-inline") {
        &[LogicalEdge::InlineStart, LogicalEdge::InlineEnd]
    } else if prop.starts_with("border-block-start") {
        &[LogicalEdge::BlockStart]
    } else if prop.starts_with("border-block-end") {
        &[LogicalEdge::BlockEnd]
    } else {
        &[LogicalEdge::BlockStart, LogicalEdge::BlockEnd]
    }
}

pub(super) fn sync_border_flags(visual: &mut NsVisualStyle, node_flags: &mut u32) {
    let has_border = (0..4)
        .any(|i| visual.border.width[i] > 0.0 && visual.border.style[i] != BORDER_STYLE_NONE);
    if has_border {
        visual.visual_flags |= NS_MASON_VISUAL_HAS_BORDER;
        *node_flags |= NS_MASON_NODE_HAS_PAINT;
    } else {
        visual.visual_flags &= !NS_MASON_VISUAL_HAS_BORDER;
    }
}

pub(super) fn sync_radius_flags(visual: &mut NsVisualStyle, node_flags: &mut u32) {
    let has_r = (0..4).any(|i| visual.border.radius_x[i] > 0.0 || visual.border.radius_y[i] > 0.0);
    if has_r {
        visual.visual_flags |= NS_MASON_VISUAL_HAS_RADIUS;
        *node_flags |= NS_MASON_NODE_HAS_PAINT;
    } else {
        visual.visual_flags &= !NS_MASON_VISUAL_HAS_RADIUS;
    }
}
