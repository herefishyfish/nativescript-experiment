//! Physical and logical margin, padding, and inset property handlers.

use crate::css::calc::{parse_css_length, CssLengthValue};
use crate::css::logical::{map_logical_edge, set_rect_edge, LogicalEdge, PhysicalEdge};
use crate::style::NodeStyle;

use super::parser::{parse_1_or_2_lengths, parse_1_to_4_lengths};
use super::{opt_pos, DeclCtx};

pub(super) fn apply_box_model_prop(ctx: &mut DeclCtx<'_>, p: &str, val: &str) -> Option<bool> {
    let mut matched = true;

    match p {
        // ----------------------------------------------------------------
        // Margin (Physical & Logical)
        // ----------------------------------------------------------------
        "margin" => {
            if let Some(vals) = parse_1_to_4_lengths(val, &ctx.basis) {
                let edges = [
                    PhysicalEdge::Top,
                    PhysicalEdge::Right,
                    PhysicalEdge::Bottom,
                    PhysicalEdge::Left,
                ];
                for i in 0..4 {
                    apply_phys_margin(ctx.style, edges[i], vals[i], ctx.basis.vw);
                }
                ctx.outcome.layout_changed = true;
            } else {
                matched = false;
            }
        }
        "margin-top" => {
            if let Some(lv) = parse_css_length(val, &ctx.basis) {
                apply_phys_margin(ctx.style, PhysicalEdge::Top, lv, ctx.basis.vw);
                ctx.outcome.layout_changed = true;
            } else {
                matched = false;
            }
        }
        "margin-right" => {
            if let Some(lv) = parse_css_length(val, &ctx.basis) {
                apply_phys_margin(ctx.style, PhysicalEdge::Right, lv, ctx.basis.vw);
                ctx.outcome.layout_changed = true;
            } else {
                matched = false;
            }
        }
        "margin-bottom" => {
            if let Some(lv) = parse_css_length(val, &ctx.basis) {
                apply_phys_margin(ctx.style, PhysicalEdge::Bottom, lv, ctx.basis.vw);
                ctx.outcome.layout_changed = true;
            } else {
                matched = false;
            }
        }
        "margin-left" => {
            if let Some(lv) = parse_css_length(val, &ctx.basis) {
                apply_phys_margin(ctx.style, PhysicalEdge::Left, lv, ctx.basis.vw);
                ctx.outcome.layout_changed = true;
            } else {
                matched = false;
            }
        }
        "margin-inline" => {
            if let Some((a, b)) = parse_1_or_2_lengths(val, &ctx.basis) {
                apply_log_margin(ctx.style, LogicalEdge::InlineStart, a, ctx.basis.vw);
                apply_log_margin(ctx.style, LogicalEdge::InlineEnd, b, ctx.basis.vw);
                ctx.touched_logical = true;
                ctx.outcome.layout_changed = true;
            } else {
                matched = false;
            }
        }
        "margin-inline-start" => {
            if let Some(lv) = parse_css_length(val, &ctx.basis) {
                apply_log_margin(ctx.style, LogicalEdge::InlineStart, lv, ctx.basis.vw);
                ctx.touched_logical = true;
                ctx.outcome.layout_changed = true;
            } else {
                matched = false;
            }
        }
        "margin-inline-end" => {
            if let Some(lv) = parse_css_length(val, &ctx.basis) {
                apply_log_margin(ctx.style, LogicalEdge::InlineEnd, lv, ctx.basis.vw);
                ctx.touched_logical = true;
                ctx.outcome.layout_changed = true;
            } else {
                matched = false;
            }
        }
        "margin-block" => {
            if let Some((a, b)) = parse_1_or_2_lengths(val, &ctx.basis) {
                apply_log_margin(ctx.style, LogicalEdge::BlockStart, a, ctx.basis.vw);
                apply_log_margin(ctx.style, LogicalEdge::BlockEnd, b, ctx.basis.vw);
                ctx.touched_logical = true;
                ctx.outcome.layout_changed = true;
            } else {
                matched = false;
            }
        }
        "margin-block-start" => {
            if let Some(lv) = parse_css_length(val, &ctx.basis) {
                apply_log_margin(ctx.style, LogicalEdge::BlockStart, lv, ctx.basis.vw);
                ctx.touched_logical = true;
                ctx.outcome.layout_changed = true;
            } else {
                matched = false;
            }
        }
        "margin-block-end" => {
            if let Some(lv) = parse_css_length(val, &ctx.basis) {
                apply_log_margin(ctx.style, LogicalEdge::BlockEnd, lv, ctx.basis.vw);
                ctx.touched_logical = true;
                ctx.outcome.layout_changed = true;
            } else {
                matched = false;
            }
        }

        // ----------------------------------------------------------------
        // Padding (Physical & Logical)
        // ----------------------------------------------------------------
        "padding" => {
            if let Some(vals) = parse_1_to_4_lengths(val, &ctx.basis) {
                let edges = [
                    PhysicalEdge::Top,
                    PhysicalEdge::Right,
                    PhysicalEdge::Bottom,
                    PhysicalEdge::Left,
                ];
                for i in 0..4 {
                    apply_phys_padding(ctx.style, edges[i], vals[i], ctx.basis.vw);
                }
                ctx.outcome.layout_changed = true;
            } else {
                matched = false;
            }
        }
        "padding-top" => {
            if let Some(lv) = parse_css_length(val, &ctx.basis) {
                apply_phys_padding(ctx.style, PhysicalEdge::Top, lv, ctx.basis.vw);
                ctx.outcome.layout_changed = true;
            } else {
                matched = false;
            }
        }
        "padding-right" => {
            if let Some(lv) = parse_css_length(val, &ctx.basis) {
                apply_phys_padding(ctx.style, PhysicalEdge::Right, lv, ctx.basis.vw);
                ctx.outcome.layout_changed = true;
            } else {
                matched = false;
            }
        }
        "padding-bottom" => {
            if let Some(lv) = parse_css_length(val, &ctx.basis) {
                apply_phys_padding(ctx.style, PhysicalEdge::Bottom, lv, ctx.basis.vw);
                ctx.outcome.layout_changed = true;
            } else {
                matched = false;
            }
        }
        "padding-left" => {
            if let Some(lv) = parse_css_length(val, &ctx.basis) {
                apply_phys_padding(ctx.style, PhysicalEdge::Left, lv, ctx.basis.vw);
                ctx.outcome.layout_changed = true;
            } else {
                matched = false;
            }
        }
        "padding-inline" => {
            if let Some((a, b)) = parse_1_or_2_lengths(val, &ctx.basis) {
                apply_log_padding(ctx.style, LogicalEdge::InlineStart, a, ctx.basis.vw);
                apply_log_padding(ctx.style, LogicalEdge::InlineEnd, b, ctx.basis.vw);
                ctx.touched_logical = true;
                ctx.outcome.layout_changed = true;
            } else {
                matched = false;
            }
        }
        "padding-inline-start" => {
            if let Some(lv) = parse_css_length(val, &ctx.basis) {
                apply_log_padding(ctx.style, LogicalEdge::InlineStart, lv, ctx.basis.vw);
                ctx.touched_logical = true;
                ctx.outcome.layout_changed = true;
            } else {
                matched = false;
            }
        }
        "padding-inline-end" => {
            if let Some(lv) = parse_css_length(val, &ctx.basis) {
                apply_log_padding(ctx.style, LogicalEdge::InlineEnd, lv, ctx.basis.vw);
                ctx.touched_logical = true;
                ctx.outcome.layout_changed = true;
            } else {
                matched = false;
            }
        }
        "padding-block" => {
            if let Some((a, b)) = parse_1_or_2_lengths(val, &ctx.basis) {
                apply_log_padding(ctx.style, LogicalEdge::BlockStart, a, ctx.basis.vw);
                apply_log_padding(ctx.style, LogicalEdge::BlockEnd, b, ctx.basis.vw);
                ctx.touched_logical = true;
                ctx.outcome.layout_changed = true;
            } else {
                matched = false;
            }
        }
        "padding-block-start" => {
            if let Some(lv) = parse_css_length(val, &ctx.basis) {
                apply_log_padding(ctx.style, LogicalEdge::BlockStart, lv, ctx.basis.vw);
                ctx.touched_logical = true;
                ctx.outcome.layout_changed = true;
            } else {
                matched = false;
            }
        }
        "padding-block-end" => {
            if let Some(lv) = parse_css_length(val, &ctx.basis) {
                apply_log_padding(ctx.style, LogicalEdge::BlockEnd, lv, ctx.basis.vw);
                ctx.touched_logical = true;
                ctx.outcome.layout_changed = true;
            } else {
                matched = false;
            }
        }

        // ----------------------------------------------------------------
        // Inset (Physical & Logical)
        // ----------------------------------------------------------------
        "inset" => {
            if let Some(vals) = parse_1_to_4_lengths(val, &ctx.basis) {
                let edges = [
                    PhysicalEdge::Top,
                    PhysicalEdge::Right,
                    PhysicalEdge::Bottom,
                    PhysicalEdge::Left,
                ];
                for i in 0..4 {
                    let ref_s = if i % 2 == 0 {
                        ctx.basis.vh
                    } else {
                        ctx.basis.vw
                    };
                    apply_phys_inset(ctx.style, edges[i], vals[i], ref_s);
                }
                ctx.outcome.layout_changed = true;
            } else {
                matched = false;
            }
        }
        "top" => {
            if let Some(lv) = parse_css_length(val, &ctx.basis) {
                apply_phys_inset(ctx.style, PhysicalEdge::Top, lv, ctx.basis.vh);
                ctx.outcome.layout_changed = true;
            } else {
                matched = false;
            }
        }
        "right" => {
            if let Some(lv) = parse_css_length(val, &ctx.basis) {
                apply_phys_inset(ctx.style, PhysicalEdge::Right, lv, ctx.basis.vw);
                ctx.outcome.layout_changed = true;
            } else {
                matched = false;
            }
        }
        "bottom" => {
            if let Some(lv) = parse_css_length(val, &ctx.basis) {
                apply_phys_inset(ctx.style, PhysicalEdge::Bottom, lv, ctx.basis.vh);
                ctx.outcome.layout_changed = true;
            } else {
                matched = false;
            }
        }
        "left" => {
            if let Some(lv) = parse_css_length(val, &ctx.basis) {
                apply_phys_inset(ctx.style, PhysicalEdge::Left, lv, ctx.basis.vw);
                ctx.outcome.layout_changed = true;
            } else {
                matched = false;
            }
        }
        "inset-inline" => {
            if let Some((a, b)) = parse_1_or_2_lengths(val, &ctx.basis) {
                apply_log_inset(ctx.style, LogicalEdge::InlineStart, a, ctx.basis.vw);
                apply_log_inset(ctx.style, LogicalEdge::InlineEnd, b, ctx.basis.vw);
                ctx.touched_logical = true;
                ctx.outcome.layout_changed = true;
            } else {
                matched = false;
            }
        }
        "inset-inline-start" => {
            if let Some(lv) = parse_css_length(val, &ctx.basis) {
                apply_log_inset(ctx.style, LogicalEdge::InlineStart, lv, ctx.basis.vw);
                ctx.touched_logical = true;
                ctx.outcome.layout_changed = true;
            } else {
                matched = false;
            }
        }
        "inset-inline-end" => {
            if let Some(lv) = parse_css_length(val, &ctx.basis) {
                apply_log_inset(ctx.style, LogicalEdge::InlineEnd, lv, ctx.basis.vw);
                ctx.touched_logical = true;
                ctx.outcome.layout_changed = true;
            } else {
                matched = false;
            }
        }
        "inset-block" => {
            if let Some((a, b)) = parse_1_or_2_lengths(val, &ctx.basis) {
                apply_log_inset(ctx.style, LogicalEdge::BlockStart, a, ctx.basis.vh);
                apply_log_inset(ctx.style, LogicalEdge::BlockEnd, b, ctx.basis.vh);
                ctx.touched_logical = true;
                ctx.outcome.layout_changed = true;
            } else {
                matched = false;
            }
        }
        "inset-block-start" => {
            if let Some(lv) = parse_css_length(val, &ctx.basis) {
                apply_log_inset(ctx.style, LogicalEdge::BlockStart, lv, ctx.basis.vh);
                ctx.touched_logical = true;
                ctx.outcome.layout_changed = true;
            } else {
                matched = false;
            }
        }
        "inset-block-end" => {
            if let Some(lv) = parse_css_length(val, &ctx.basis) {
                apply_log_inset(ctx.style, LogicalEdge::BlockEnd, lv, ctx.basis.vh);
                ctx.touched_logical = true;
                ctx.outcome.layout_changed = true;
            } else {
                matched = false;
            }
        }

        _ => return None,
    }

    Some(matched)
}

fn apply_phys_margin(
    style: &mut NodeStyle,
    edge: PhysicalEdge,
    lv: CssLengthValue,
    fallback_ref: f32,
) {
    let v = lv.to_length_percentage_auto(opt_pos(fallback_ref));
    set_rect_edge(&mut style.taffy.margin, edge, v);
    if let Some(ls) = style.logical.as_mut() {
        ls.set_phys_margin(edge, v);
    }
    if let Some(mc) = lv.as_mixed_calc() {
        style.calc_mut().margin[edge as usize] = Some(mc);
    } else if let Some(cb) = style.calc_bindings.as_mut() {
        cb.margin[edge as usize] = None;
    }
}

fn apply_log_margin(
    style: &mut NodeStyle,
    edge: LogicalEdge,
    lv: CssLengthValue,
    fallback_ref: f32,
) {
    let v = lv.to_length_percentage_auto(opt_pos(fallback_ref));
    let phys = map_logical_edge(edge, style.direction, style.writing_mode);
    set_rect_edge(&mut style.taffy.margin, phys, v);
    style.logical_mut().set_log_margin(edge, v);
    if let Some(mc) = lv.as_mixed_calc() {
        style.calc_mut().margin[phys as usize] = Some(mc);
    }
}

fn apply_phys_padding(
    style: &mut NodeStyle,
    edge: PhysicalEdge,
    lv: CssLengthValue,
    fallback_ref: f32,
) {
    let v = lv.to_length_percentage(opt_pos(fallback_ref));
    set_rect_edge(&mut style.taffy.padding, edge, v);
    if let Some(ls) = style.logical.as_mut() {
        ls.set_phys_padding(edge, v);
    }
    if let Some(mc) = lv.as_mixed_calc() {
        style.calc_mut().padding[edge as usize] = Some(mc);
    } else if let Some(cb) = style.calc_bindings.as_mut() {
        cb.padding[edge as usize] = None;
    }
}

fn apply_log_padding(
    style: &mut NodeStyle,
    edge: LogicalEdge,
    lv: CssLengthValue,
    fallback_ref: f32,
) {
    let v = lv.to_length_percentage(opt_pos(fallback_ref));
    let phys = map_logical_edge(edge, style.direction, style.writing_mode);
    set_rect_edge(&mut style.taffy.padding, phys, v);
    style.logical_mut().set_log_padding(edge, v);
    if let Some(mc) = lv.as_mixed_calc() {
        style.calc_mut().padding[phys as usize] = Some(mc);
    }
}

fn apply_phys_inset(
    style: &mut NodeStyle,
    edge: PhysicalEdge,
    lv: CssLengthValue,
    fallback_ref: f32,
) {
    let v = lv.to_length_percentage_auto(opt_pos(fallback_ref));
    set_rect_edge(&mut style.stored_inset, edge, v);
    style.sync_inset_for_position();
    if let Some(ls) = style.logical.as_mut() {
        ls.set_phys_inset(edge, v);
    }
    if let Some(mc) = lv.as_mixed_calc() {
        style.calc_mut().inset[edge as usize] = Some(mc);
    } else if let Some(cb) = style.calc_bindings.as_mut() {
        cb.inset[edge as usize] = None;
    }
}

fn apply_log_inset(
    style: &mut NodeStyle,
    edge: LogicalEdge,
    lv: CssLengthValue,
    fallback_ref: f32,
) {
    let v = lv.to_length_percentage_auto(opt_pos(fallback_ref));
    let phys = map_logical_edge(edge, style.direction, style.writing_mode);
    set_rect_edge(&mut style.stored_inset, phys, v);
    style.sync_inset_for_position();
    style.logical_mut().set_log_inset(edge, v);
    if let Some(mc) = lv.as_mixed_calc() {
        style.calc_mut().inset[phys as usize] = Some(mc);
    }
}
