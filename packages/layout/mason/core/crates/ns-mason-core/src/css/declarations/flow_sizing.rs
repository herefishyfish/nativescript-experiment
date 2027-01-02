//! Display, position, flow, overflow, aspect-ratio, order, and sizing property handlers.

use taffy::style::{BoxSizing, Display, FlexDirection, FlexWrap, Overflow, Position};

use crate::css::calc::{parse_css_length, CssLengthValue};
use crate::css::logical::{
    is_inline_horizontal, DIR_LTR, DIR_RTL, WRITING_HORIZONTAL_TB, WRITING_VERTICAL_LR,
    WRITING_VERTICAL_RL,
};
use crate::css::visual::{
    split_top_level_ws, NsVisualStyle, CLIP_PATH_NONE, NS_MASON_VISUAL_HAS_Z_INDEX,
    NS_MASON_VISUAL_IS_FIXED, NS_MASON_VISUAL_IS_STICKY,
};
use crate::style::{
    NodeStyle, DISPLAY_BLOCK, DISPLAY_FLEX, DISPLAY_FLOW_ROOT, DISPLAY_GRID, DISPLAY_INLINE,
    DISPLAY_INLINE_BLOCK, DISPLAY_INLINE_FLEX, DISPLAY_INLINE_GRID, DISPLAY_NONE,
    POSITION_ABSOLUTE, POSITION_FIXED, POSITION_RELATIVE, POSITION_STATIC, POSITION_STICKY,
};
use crate::types::{LayoutMode, NS_MASON_NODE_CLIPS};

use super::{opt_pos, DeclCtx};

pub(super) fn apply_flow_sizing_prop(ctx: &mut DeclCtx<'_>, p: &str, val: &str) -> Option<bool> {
    let mut matched = true;

    match p {
        // ----------------------------------------------------------------
        // Display, Position, Flow, Direction, Writing Mode, Z-Index
        // ----------------------------------------------------------------
        "display" => {
            if apply_display_str(ctx.style, val) {
                ctx.outcome.layout_changed = true;
            } else {
                matched = false;
            }
        }
        "position" => {
            if apply_position_str(ctx.style, ctx.visual, val) {
                ctx.outcome.layout_changed = true;
            } else {
                matched = false;
            }
        }
        "direction" => {
            if let Some(d) = parse_direction(val) {
                ctx.style.direction = d;
                ctx.style.sync_flex_direction_for_rtl();
                ctx.visual.direction = d;
                ctx.outcome.layout_changed = true;
                ctx.outcome.visual_changed = true;
                ctx.touched_logical = true;
            } else {
                matched = false;
            }
        }
        "writing-mode" => {
            if let Some(wm) = parse_writing_mode(val) {
                ctx.style.writing_mode = wm;
                ctx.visual.writing_mode = wm;
                ctx.outcome.layout_changed = true;
                ctx.outcome.visual_changed = true;
                ctx.touched_logical = true;
            } else {
                matched = false;
            }
        }
        "float" => {
            if let Some(fl) = parse_float(val) {
                ctx.style.css_float = fl;
                ctx.outcome.layout_changed = true;
            } else {
                matched = false;
            }
        }
        "clear" => {
            if let Some(cl) = parse_clear(val) {
                ctx.style.css_clear = cl;
                ctx.outcome.layout_changed = true;
            } else {
                matched = false;
            }
        }
        "z-index" => {
            if val.eq_ignore_ascii_case("auto") {
                ctx.style.z_index = 0;
                ctx.visual.z_index = 0;
                ctx.visual.visual_flags &= !NS_MASON_VISUAL_HAS_Z_INDEX;
                ctx.outcome.visual_changed = true;
            } else if let Ok(z) = val.parse::<i32>() {
                ctx.style.z_index = z;
                ctx.visual.z_index = z;
                ctx.visual.visual_flags |= NS_MASON_VISUAL_HAS_Z_INDEX;
                ctx.outcome.visual_changed = true;
            } else {
                matched = false;
            }
        }
        "box-sizing" => {
            if val.eq_ignore_ascii_case("content-box") {
                ctx.style.taffy.box_sizing = BoxSizing::ContentBox;
                ctx.outcome.layout_changed = true;
            } else if val.eq_ignore_ascii_case("border-box") {
                ctx.style.taffy.box_sizing = BoxSizing::BorderBox;
                ctx.outcome.layout_changed = true;
            } else {
                matched = false;
            }
        }
        "overflow" => {
            let toks = split_top_level_ws(val);
            let parsed = match toks.len() {
                1 => parse_overflow(toks[0]).map(|o| (o, o)),
                2 => match (parse_overflow(toks[0]), parse_overflow(toks[1])) {
                    (Some(ox), Some(oy)) => Some((ox, oy)),
                    _ => None,
                },
                _ => None,
            };
            if let Some((ox, oy)) = parsed {
                ctx.style.taffy.overflow.x = ox;
                ctx.style.taffy.overflow.y = oy;
                sync_clip_flag(ctx.style.taffy.overflow, ctx.visual, ctx.node_flags);
                ctx.outcome.layout_changed = true;
            } else {
                matched = false;
            }
        }
        "overflow-x" => {
            if let Some(ox) = parse_overflow(val) {
                ctx.style.taffy.overflow.x = ox;
                sync_clip_flag(ctx.style.taffy.overflow, ctx.visual, ctx.node_flags);
                ctx.outcome.layout_changed = true;
            } else {
                matched = false;
            }
        }
        "overflow-y" => {
            if let Some(oy) = parse_overflow(val) {
                ctx.style.taffy.overflow.y = oy;
                sync_clip_flag(ctx.style.taffy.overflow, ctx.visual, ctx.node_flags);
                ctx.outcome.layout_changed = true;
            } else {
                matched = false;
            }
        }
        "aspect-ratio" => {
            if val.eq_ignore_ascii_case("auto") {
                ctx.style.taffy.aspect_ratio = None;
                ctx.outcome.layout_changed = true;
            } else if let Some(ar) = parse_aspect_ratio(val) {
                ctx.style.taffy.aspect_ratio = Some(ar);
                ctx.outcome.layout_changed = true;
            } else {
                matched = false;
            }
        }
        "order" => {
            if let Ok(o) = val.parse::<i32>() {
                ctx.style.mobile.flex_order = o;
                ctx.outcome.layout_changed = true;
            } else {
                matched = false;
            }
        }

        // ----------------------------------------------------------------
        // Sizing (Physical & Logical)
        // ----------------------------------------------------------------
        "width" => {
            if let Some(lv) = parse_css_length(val, &ctx.basis) {
                apply_phys_size(ctx.style, false, lv, ctx.basis.vw);
                ctx.outcome.layout_changed = true;
            } else {
                matched = false;
            }
        }
        "height" => {
            if let Some(lv) = parse_css_length(val, &ctx.basis) {
                apply_phys_size(ctx.style, true, lv, ctx.basis.vh);
                ctx.outcome.layout_changed = true;
            } else {
                matched = false;
            }
        }
        "min-width" => {
            if let Some(lv) = parse_css_length(val, &ctx.basis) {
                apply_phys_min_size(ctx.style, false, lv, ctx.basis.vw);
                ctx.outcome.layout_changed = true;
            } else {
                matched = false;
            }
        }
        "min-height" => {
            if let Some(lv) = parse_css_length(val, &ctx.basis) {
                apply_phys_min_size(ctx.style, true, lv, ctx.basis.vh);
                ctx.outcome.layout_changed = true;
            } else {
                matched = false;
            }
        }
        "max-width" => {
            if let Some(lv) = parse_css_length(val, &ctx.basis) {
                apply_phys_max_size(ctx.style, false, lv, ctx.basis.vw);
                ctx.outcome.layout_changed = true;
            } else {
                matched = false;
            }
        }
        "max-height" => {
            if let Some(lv) = parse_css_length(val, &ctx.basis) {
                apply_phys_max_size(ctx.style, true, lv, ctx.basis.vh);
                ctx.outcome.layout_changed = true;
            } else {
                matched = false;
            }
        }
        "inline-size" => {
            if let Some(lv) = parse_css_length(val, &ctx.basis) {
                let is_h = !is_inline_horizontal(ctx.style.writing_mode);
                let dim =
                    lv.to_dimension(opt_pos(if is_h { ctx.basis.vh } else { ctx.basis.vw }));
                ctx.style.logical_mut().set_log_size(false, dim);
                if let Some(mc) = lv.as_mixed_calc() {
                    if is_h {
                        ctx.style.calc_mut().height = Some(mc);
                    } else {
                        ctx.style.calc_mut().width = Some(mc);
                    }
                }
                ctx.touched_logical = true;
                ctx.outcome.layout_changed = true;
            } else {
                matched = false;
            }
        }
        "block-size" => {
            if let Some(lv) = parse_css_length(val, &ctx.basis) {
                let is_h = is_inline_horizontal(ctx.style.writing_mode);
                let dim =
                    lv.to_dimension(opt_pos(if is_h { ctx.basis.vh } else { ctx.basis.vw }));
                ctx.style.logical_mut().set_log_size(true, dim);
                if let Some(mc) = lv.as_mixed_calc() {
                    if is_h {
                        ctx.style.calc_mut().height = Some(mc);
                    } else {
                        ctx.style.calc_mut().width = Some(mc);
                    }
                }
                ctx.touched_logical = true;
                ctx.outcome.layout_changed = true;
            } else {
                matched = false;
            }
        }
        "min-inline-size" => {
            if let Some(lv) = parse_css_length(val, &ctx.basis) {
                let is_h = !is_inline_horizontal(ctx.style.writing_mode);
                let dim =
                    lv.to_dimension(opt_pos(if is_h { ctx.basis.vh } else { ctx.basis.vw }));
                ctx.style.logical_mut().set_log_min_size(false, dim);
                ctx.touched_logical = true;
                ctx.outcome.layout_changed = true;
            } else {
                matched = false;
            }
        }
        "min-block-size" => {
            if let Some(lv) = parse_css_length(val, &ctx.basis) {
                let is_h = is_inline_horizontal(ctx.style.writing_mode);
                let dim =
                    lv.to_dimension(opt_pos(if is_h { ctx.basis.vh } else { ctx.basis.vw }));
                ctx.style.logical_mut().set_log_min_size(true, dim);
                ctx.touched_logical = true;
                ctx.outcome.layout_changed = true;
            } else {
                matched = false;
            }
        }
        "max-inline-size" => {
            if let Some(lv) = parse_css_length(val, &ctx.basis) {
                let is_h = !is_inline_horizontal(ctx.style.writing_mode);
                let dim =
                    lv.to_dimension(opt_pos(if is_h { ctx.basis.vh } else { ctx.basis.vw }));
                ctx.style.logical_mut().set_log_max_size(false, dim);
                ctx.touched_logical = true;
                ctx.outcome.layout_changed = true;
            } else {
                matched = false;
            }
        }
        "max-block-size" => {
            if let Some(lv) = parse_css_length(val, &ctx.basis) {
                let is_h = is_inline_horizontal(ctx.style.writing_mode);
                let dim =
                    lv.to_dimension(opt_pos(if is_h { ctx.basis.vh } else { ctx.basis.vw }));
                ctx.style.logical_mut().set_log_max_size(true, dim);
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

fn apply_phys_size(style: &mut NodeStyle, is_height: bool, lv: CssLengthValue, fallback_ref: f32) {
    let dim = lv.to_dimension(opt_pos(fallback_ref));
    if is_height {
        style.taffy.size.height = dim;
    } else {
        style.taffy.size.width = dim;
    }
    if let Some(ls) = style.logical.as_mut() {
        ls.set_phys_size(is_height, dim);
    }
    if let Some(mc) = lv.as_mixed_calc() {
        let cb = style.calc_mut();
        if is_height {
            cb.height = Some(mc);
        } else {
            cb.width = Some(mc);
        }
    } else if let Some(cb) = style.calc_bindings.as_mut() {
        if is_height {
            cb.height = None;
        } else {
            cb.width = None;
        }
    }
}

fn apply_phys_min_size(
    style: &mut NodeStyle,
    is_height: bool,
    lv: CssLengthValue,
    fallback_ref: f32,
) {
    let dim = lv.to_dimension(opt_pos(fallback_ref));
    if is_height {
        style.taffy.min_size.height = dim;
    } else {
        style.taffy.min_size.width = dim;
    }
    if let Some(ls) = style.logical.as_mut() {
        ls.set_phys_min_size(is_height, dim);
    }
    if let Some(mc) = lv.as_mixed_calc() {
        let cb = style.calc_mut();
        if is_height {
            cb.min_height = Some(mc);
        } else {
            cb.min_width = Some(mc);
        }
    } else if let Some(cb) = style.calc_bindings.as_mut() {
        if is_height {
            cb.min_height = None;
        } else {
            cb.min_width = None;
        }
    }
}

fn apply_phys_max_size(
    style: &mut NodeStyle,
    is_height: bool,
    lv: CssLengthValue,
    fallback_ref: f32,
) {
    let dim = lv.to_dimension(opt_pos(fallback_ref));
    if is_height {
        style.taffy.max_size.height = dim;
    } else {
        style.taffy.max_size.width = dim;
    }
    if let Some(ls) = style.logical.as_mut() {
        ls.set_phys_max_size(is_height, dim);
    }
    if let Some(mc) = lv.as_mixed_calc() {
        let cb = style.calc_mut();
        if is_height {
            cb.max_height = Some(mc);
        } else {
            cb.max_width = Some(mc);
        }
    } else if let Some(cb) = style.calc_bindings.as_mut() {
        if is_height {
            cb.max_height = None;
        } else {
            cb.max_width = None;
        }
    }
}

fn sync_clip_flag(
    overflow: taffy::geometry::Point<Overflow>,
    visual: &NsVisualStyle,
    node_flags: &mut u32,
) {
    if overflow.x != Overflow::Visible
        || overflow.y != Overflow::Visible
        || visual.clip_path.kind != CLIP_PATH_NONE
    {
        *node_flags |= NS_MASON_NODE_CLIPS;
    } else {
        *node_flags &= !NS_MASON_NODE_CLIPS;
    }
}

fn apply_display_str(style: &mut NodeStyle, val: &str) -> bool {
    match val.trim().to_ascii_lowercase().as_str() {
        "flex" => {
            style.css_display = DISPLAY_FLEX;
            style.taffy.display = Display::Flex;
            if !style.layout_mode.is_mobile() {
                style.layout_mode = LayoutMode::CssFlex;
            }
        }
        "block" => {
            style.css_display = DISPLAY_BLOCK;
            style.taffy.display = Display::Block;
            style.layout_mode = LayoutMode::CssBlock;
        }
        "none" => {
            style.css_display = DISPLAY_NONE;
            style.taffy.display = Display::None;
            style.layout_mode = LayoutMode::None;
        }
        "grid" => {
            style.css_display = DISPLAY_GRID;
            style.taffy.display = Display::Grid;
            style.layout_mode = LayoutMode::CssGrid;
        }
        "inline" => {
            style.css_display = DISPLAY_INLINE;
            style.taffy.display = Display::Flex;
            style.layout_mode = LayoutMode::CssFlex;
            style.css_flex_direction = FlexDirection::Row;
            style.sync_flex_direction_for_rtl();
            style.taffy.flex_wrap = FlexWrap::Wrap;
        }
        "inline-block" => {
            style.css_display = DISPLAY_INLINE_BLOCK;
            style.taffy.display = Display::Block;
            style.layout_mode = LayoutMode::CssBlock;
        }
        "inline-flex" => {
            style.css_display = DISPLAY_INLINE_FLEX;
            style.taffy.display = Display::Flex;
            style.layout_mode = LayoutMode::CssFlex;
        }
        "inline-grid" => {
            style.css_display = DISPLAY_INLINE_GRID;
            style.taffy.display = Display::Grid;
            style.layout_mode = LayoutMode::CssGrid;
        }
        "flow-root" => {
            style.css_display = DISPLAY_FLOW_ROOT;
            style.taffy.display = Display::Block;
            style.layout_mode = LayoutMode::CssBlock;
        }
        _ => return false,
    }
    true
}

fn apply_position_str(style: &mut NodeStyle, visual: &mut NsVisualStyle, val: &str) -> bool {
    visual.visual_flags &= !(NS_MASON_VISUAL_IS_FIXED | NS_MASON_VISUAL_IS_STICKY);
    match val.trim().to_ascii_lowercase().as_str() {
        "static" => {
            style.css_position = POSITION_STATIC;
            style.taffy.position = Position::Relative;
            style.sync_inset_for_position();
        }
        "relative" => {
            style.css_position = POSITION_RELATIVE;
            style.taffy.position = Position::Relative;
            style.sync_inset_for_position();
        }
        "absolute" => {
            style.css_position = POSITION_ABSOLUTE;
            style.taffy.position = Position::Absolute;
            style.sync_inset_for_position();
        }
        "fixed" => {
            style.css_position = POSITION_FIXED;
            style.taffy.position = Position::Absolute;
            style.sync_inset_for_position();
            visual.visual_flags |= NS_MASON_VISUAL_IS_FIXED;
        }
        "sticky" => {
            style.css_position = POSITION_STICKY;
            style.taffy.position = Position::Relative;
            style.sync_inset_for_position();
            visual.visual_flags |= NS_MASON_VISUAL_IS_STICKY;
        }
        _ => return false,
    }
    true
}

pub(super) fn parse_direction(val: &str) -> Option<u8> {
    match val.trim().to_ascii_lowercase().as_str() {
        "ltr" => Some(DIR_LTR),
        "rtl" => Some(DIR_RTL),
        _ => None,
    }
}

pub(super) fn parse_writing_mode(val: &str) -> Option<u8> {
    match val.trim().to_ascii_lowercase().as_str() {
        "horizontal-tb" => Some(WRITING_HORIZONTAL_TB),
        "vertical-rl" => Some(WRITING_VERTICAL_RL),
        "vertical-lr" => Some(WRITING_VERTICAL_LR),
        _ => None,
    }
}

fn parse_float(val: &str) -> Option<u8> {
    match val.trim().to_ascii_lowercase().as_str() {
        "none" => Some(0),
        "left" => Some(1),
        "right" => Some(2),
        "inline-start" => Some(3),
        "inline-end" => Some(4),
        _ => None,
    }
}

fn parse_clear(val: &str) -> Option<u8> {
    match val.trim().to_ascii_lowercase().as_str() {
        "none" => Some(0),
        "left" => Some(1),
        "right" => Some(2),
        "both" => Some(3),
        "inline-start" => Some(4),
        "inline-end" => Some(5),
        _ => None,
    }
}

fn parse_overflow(val: &str) -> Option<Overflow> {
    match val.trim().to_ascii_lowercase().as_str() {
        "visible" => Some(Overflow::Visible),
        "clip" => Some(Overflow::Clip),
        "hidden" => Some(Overflow::Hidden),
        "scroll" | "auto" => Some(Overflow::Scroll),
        _ => None,
    }
}

fn parse_aspect_ratio(val: &str) -> Option<f32> {
    let s = val.trim();
    if let Some(slash) = s.find('/') {
        let a = s[..slash].trim().parse::<f32>().ok()?;
        let b = s[slash + 1..].trim().parse::<f32>().ok()?;
        if a.is_finite() && b.is_finite() && a > 0.0 && b > 0.0 {
            return Some(a / b);
        }
        return None;
    }
    let v = s.parse::<f32>().ok()?;
    (v.is_finite() && v > 0.0).then_some(v)
}
