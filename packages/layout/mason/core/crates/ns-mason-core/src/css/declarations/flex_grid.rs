//! Flexbox, alignment, gap, and CSS Grid property handlers.

use taffy::geometry::Size;
use taffy::style::{
    AlignContent, AlignItems, AlignSelf, Dimension, FlexDirection, FlexWrap, JustifyContent,
};

use crate::css::calc::{parse_css_length, CssBasis, CssLengthValue};
use crate::css::visual::split_top_level_ws;
use crate::grid_parser::{
    parse_auto_tracks_with_basis, parse_grid_area, parse_grid_auto_flow, parse_grid_line,
    parse_grid_placement, parse_grid_template_areas, parse_mobile_grid_tracks,
    parse_template_tracks_with_basis, GridAreaSpec,
};
use crate::style::NodeStyle;

use super::{opt_pos, DeclCtx};

pub(super) fn apply_flex_grid_prop(ctx: &mut DeclCtx<'_>, p: &str, val: &str) -> Option<bool> {
    let mut matched = true;

    match p {
        // ----------------------------------------------------------------
        // Flexbox & Alignment
        // ----------------------------------------------------------------
        "flex" => {
            if apply_flex_shorthand(ctx.style, val, &ctx.basis) {
                ctx.outcome.layout_changed = true;
            } else {
                matched = false;
            }
        }
        "flex-direction" => {
            if let Some(fd) = parse_flex_direction(val) {
                ctx.style.css_flex_direction = fd;
                ctx.style.sync_flex_direction_for_rtl();
                ctx.outcome.layout_changed = true;
            } else {
                matched = false;
            }
        }
        "flex-wrap" => {
            if let Some(fw) = parse_flex_wrap(val) {
                ctx.style.taffy.flex_wrap = fw;
                ctx.outcome.layout_changed = true;
            } else {
                matched = false;
            }
        }
        "flex-flow" => {
            let toks = split_top_level_ws(val);
            let mut fd: Option<FlexDirection> = None;
            let mut fw: Option<FlexWrap> = None;
            let mut ok = !toks.is_empty() && toks.len() <= 2;
            for &t in &toks {
                if fd.is_none() {
                    if let Some(d) = parse_flex_direction(t) {
                        fd = Some(d);
                        continue;
                    }
                }
                if fw.is_none() {
                    if let Some(w) = parse_flex_wrap(t) {
                        fw = Some(w);
                        continue;
                    }
                }
                ok = false;
                break;
            }
            if ok {
                ctx.style.css_flex_direction = fd.unwrap_or(FlexDirection::Row);
                ctx.style.sync_flex_direction_for_rtl();
                ctx.style.taffy.flex_wrap = fw.unwrap_or(FlexWrap::NoWrap);
                ctx.outcome.layout_changed = true;
            } else {
                matched = false;
            }
        }
        "flex-grow" => {
            if let Ok(v) = val.parse::<f32>() {
                if v.is_finite() {
                    ctx.style.taffy.flex_grow = v.max(0.0);
                    ctx.outcome.layout_changed = true;
                }
            } else {
                matched = false;
            }
        }
        "flex-shrink" => {
            if let Ok(v) = val.parse::<f32>() {
                if v.is_finite() {
                    ctx.style.taffy.flex_shrink = v.max(0.0);
                    ctx.outcome.layout_changed = true;
                }
            } else {
                matched = false;
            }
        }
        "flex-basis" => {
            if val.eq_ignore_ascii_case("content") {
                ctx.style.taffy.flex_basis = Dimension::Auto;
                if let Some(cb) = ctx.style.calc_bindings.as_mut() {
                    cb.flex_basis = None;
                }
                ctx.outcome.layout_changed = true;
            } else if let Some(lv) = parse_css_length(val, &ctx.basis) {
                ctx.style.taffy.flex_basis = lv.to_dimension(opt_pos(ctx.basis.vw));
                if let Some(mc) = lv.as_mixed_calc() {
                    ctx.style.calc_mut().flex_basis = Some(mc);
                } else if let Some(cb) = ctx.style.calc_bindings.as_mut() {
                    cb.flex_basis = None;
                }
                ctx.outcome.layout_changed = true;
            } else {
                matched = false;
            }
        }
        "justify-content" => {
            if let Some(jc) = parse_justify_content(val) {
                ctx.style.taffy.justify_content = jc;
                ctx.outcome.layout_changed = true;
            } else {
                matched = false;
            }
        }
        "align-items" => {
            if let Some(ai) = parse_align_items(val) {
                ctx.style.taffy.align_items = ai;
                ctx.outcome.layout_changed = true;
            } else {
                matched = false;
            }
        }
        "align-self" => {
            if let Some(as_) = parse_align_self(val) {
                ctx.style.taffy.align_self = as_;
                ctx.outcome.layout_changed = true;
            } else {
                matched = false;
            }
        }
        "align-content" => {
            if let Some(ac) = parse_align_content(val) {
                ctx.style.taffy.align_content = ac;
                ctx.outcome.layout_changed = true;
            } else {
                matched = false;
            }
        }
        "justify-items" => {
            if let Some(ji) = parse_align_items(val) {
                ctx.style.taffy.justify_items = ji;
                ctx.outcome.layout_changed = true;
            } else {
                matched = false;
            }
        }
        "justify-self" => {
            if let Some(js) = parse_align_self(val) {
                ctx.style.taffy.justify_self = js;
                ctx.outcome.layout_changed = true;
            } else {
                matched = false;
            }
        }
        "place-items" => {
            let toks = split_top_level_ws(val);
            let parsed = match toks.len() {
                1 => parse_align_items(toks[0]).map(|a| (a, a)),
                2 => match (parse_align_items(toks[0]), parse_align_items(toks[1])) {
                    (Some(a), Some(j)) => Some((a, j)),
                    _ => None,
                },
                _ => None,
            };
            if let Some((a, j)) = parsed {
                ctx.style.taffy.align_items = a;
                ctx.style.taffy.justify_items = j;
                ctx.outcome.layout_changed = true;
            } else {
                matched = false;
            }
        }
        "place-self" => {
            let toks = split_top_level_ws(val);
            let parsed = match toks.len() {
                1 => parse_align_self(toks[0]).map(|a| (a, a)),
                2 => match (parse_align_self(toks[0]), parse_align_self(toks[1])) {
                    (Some(a), Some(j)) => Some((a, j)),
                    _ => None,
                },
                _ => None,
            };
            if let Some((a, j)) = parsed {
                ctx.style.taffy.align_self = a;
                ctx.style.taffy.justify_self = j;
                ctx.outcome.layout_changed = true;
            } else {
                matched = false;
            }
        }
        "place-content" => {
            let toks = split_top_level_ws(val);
            let parsed = match toks.len() {
                1 => parse_align_content(toks[0]).map(|ac| {
                    let jc = parse_justify_content(toks[0]).unwrap_or(None);
                    (ac, jc)
                }),
                2 => match (parse_align_content(toks[0]), parse_justify_content(toks[1])) {
                    (Some(ac), Some(jc)) => Some((ac, jc)),
                    _ => None,
                },
                _ => None,
            };
            if let Some((ac, jc)) = parsed {
                ctx.style.taffy.align_content = ac;
                ctx.style.taffy.justify_content = jc;
                ctx.outcome.layout_changed = true;
            } else {
                matched = false;
            }
        }
        "gap" | "grid-gap" => {
            let toks = split_top_level_ws(val);
            let parsed = match toks.len() {
                1 => parse_gap_length(toks[0], &ctx.basis).map(|g| (g, g)),
                2 => match (
                    parse_gap_length(toks[0], &ctx.basis),
                    parse_gap_length(toks[1], &ctx.basis),
                ) {
                    (Some(rg), Some(cg)) => Some((rg, cg)),
                    _ => None,
                },
                _ => None,
            };
            if let Some((rg, cg)) = parsed {
                ctx.style.taffy.gap = Size {
                    height: rg.to_length_percentage(opt_pos(ctx.basis.vh)),
                    width: cg.to_length_percentage(opt_pos(ctx.basis.vw)),
                };
                ctx.outcome.layout_changed = true;
            } else {
                matched = false;
            }
        }
        "row-gap" | "grid-row-gap" => {
            if let Some(lv) = parse_gap_length(val, &ctx.basis) {
                ctx.style.taffy.gap.height = lv.to_length_percentage(opt_pos(ctx.basis.vh));
                ctx.outcome.layout_changed = true;
            } else {
                matched = false;
            }
        }
        "column-gap" | "grid-column-gap" => {
            if let Some(lv) = parse_gap_length(val, &ctx.basis) {
                ctx.style.taffy.gap.width = lv.to_length_percentage(opt_pos(ctx.basis.vw));
                ctx.outcome.layout_changed = true;
            } else {
                matched = false;
            }
        }

        // ----------------------------------------------------------------
        // CSS Grid
        // ----------------------------------------------------------------
        "grid-template-columns" => {
            ctx.style.taffy.grid_template_columns =
                parse_template_tracks_with_basis(val, &ctx.basis);
            ctx.style.mobile.grid_cols = parse_mobile_grid_tracks(val);
            ctx.outcome.layout_changed = true;
        }
        "grid-template-rows" => {
            ctx.style.taffy.grid_template_rows =
                parse_template_tracks_with_basis(val, &ctx.basis);
            ctx.style.mobile.grid_rows = parse_mobile_grid_tracks(val);
            ctx.outcome.layout_changed = true;
        }
        "grid-template-areas" => {
            let areas = parse_grid_template_areas(val);
            ctx.style.grid_template_areas = if areas.is_empty() {
                None
            } else {
                Some(Box::new(areas))
            };
            ctx.outcome.layout_changed = true;
            ctx.outcome.grid_areas_changed = true;
        }
        "grid-auto-columns" => {
            ctx.style.taffy.grid_auto_columns = parse_auto_tracks_with_basis(val, &ctx.basis);
            ctx.outcome.layout_changed = true;
        }
        "grid-auto-rows" => {
            ctx.style.taffy.grid_auto_rows = parse_auto_tracks_with_basis(val, &ctx.basis);
            ctx.outcome.layout_changed = true;
        }
        "grid-auto-flow" => {
            if let Some(flow) = parse_grid_auto_flow(val) {
                ctx.style.taffy.grid_auto_flow = flow;
                ctx.outcome.layout_changed = true;
            } else {
                matched = false;
            }
        }
        "grid-column" => {
            ctx.style.grid_area_name = None;
            ctx.style.taffy.grid_column = parse_grid_line(val);
            ctx.outcome.layout_changed = true;
        }
        "grid-row" => {
            ctx.style.grid_area_name = None;
            ctx.style.taffy.grid_row = parse_grid_line(val);
            ctx.outcome.layout_changed = true;
        }
        "grid-column-start" => {
            ctx.style.taffy.grid_column.start = parse_grid_placement(val);
            ctx.outcome.layout_changed = true;
        }
        "grid-column-end" => {
            ctx.style.taffy.grid_column.end = parse_grid_placement(val);
            ctx.outcome.layout_changed = true;
        }
        "grid-row-start" => {
            ctx.style.taffy.grid_row.start = parse_grid_placement(val);
            ctx.outcome.layout_changed = true;
        }
        "grid-row-end" => {
            ctx.style.taffy.grid_row.end = parse_grid_placement(val);
            ctx.outcome.layout_changed = true;
        }
        "grid-area" => match parse_grid_area(val) {
            GridAreaSpec::Named(name) => {
                ctx.style.grid_area_name = Some(name);
                ctx.outcome.layout_changed = true;
                ctx.outcome.grid_areas_changed = true;
            }
            GridAreaSpec::Lines { row, col } => {
                ctx.style.grid_area_name = None;
                ctx.style.taffy.grid_row = row;
                ctx.style.taffy.grid_column = col;
                ctx.outcome.layout_changed = true;
            }
        },

        _ => return None,
    }

    Some(matched)
}

fn parse_gap_length(val: &str, basis: &CssBasis) -> Option<CssLengthValue> {
    if val.trim().eq_ignore_ascii_case("normal") {
        return Some(CssLengthValue::Px(0.0));
    }
    parse_css_length(val, basis)
}

fn parse_flex_basis_val(tok: &str, basis: &CssBasis) -> Option<CssLengthValue> {
    if tok.eq_ignore_ascii_case("content") {
        return Some(CssLengthValue::Auto);
    }
    parse_css_length(tok, basis)
}

fn parse_non_neg_number(tok: &str) -> Option<f32> {
    let v = tok.parse::<f32>().ok()?;
    (v.is_finite() && v >= 0.0).then_some(v)
}

fn set_flex_values(
    style: &mut NodeStyle,
    grow: f32,
    shrink: f32,
    basis_lv: Option<CssLengthValue>,
    basis: &CssBasis,
) {
    style.taffy.flex_grow = grow;
    style.taffy.flex_shrink = shrink;
    match basis_lv {
        Some(lv) => {
            style.taffy.flex_basis = lv.to_dimension(opt_pos(basis.vw));
            if let Some(mc) = lv.as_mixed_calc() {
                style.calc_mut().flex_basis = Some(mc);
            } else if let Some(cb) = style.calc_bindings.as_mut() {
                cb.flex_basis = None;
            }
        }
        None => {
            style.taffy.flex_basis = Dimension::Auto;
            if let Some(cb) = style.calc_bindings.as_mut() {
                cb.flex_basis = None;
            }
        }
    }
}

fn apply_flex_shorthand(style: &mut NodeStyle, val: &str, basis: &CssBasis) -> bool {
    let s = val.trim();
    if s.eq_ignore_ascii_case("none") {
        set_flex_values(style, 0.0, 0.0, None, basis);
        return true;
    }
    if s.eq_ignore_ascii_case("auto") {
        set_flex_values(style, 1.0, 1.0, None, basis);
        return true;
    }
    if s.eq_ignore_ascii_case("initial") {
        set_flex_values(style, 0.0, 1.0, None, basis);
        return true;
    }

    let toks = split_top_level_ws(s);
    match toks.len() {
        1 => {
            if let Some(g) = parse_non_neg_number(toks[0]) {
                set_flex_values(style, g, 1.0, Some(CssLengthValue::Px(0.0)), basis);
                return true;
            }
            if let Some(lv) = parse_flex_basis_val(toks[0], basis) {
                set_flex_values(style, 1.0, 1.0, Some(lv), basis);
                return true;
            }
            false
        }
        2 => {
            if let Some(g) = parse_non_neg_number(toks[0]) {
                if let Some(sh) = parse_non_neg_number(toks[1]) {
                    set_flex_values(style, g, sh, Some(CssLengthValue::Px(0.0)), basis);
                    return true;
                }
                if let Some(lv) = parse_flex_basis_val(toks[1], basis) {
                    set_flex_values(style, g, 1.0, Some(lv), basis);
                    return true;
                }
                return false;
            }
            // CSS Flexbox allows `<flex-basis> <flex-grow>` order too
            if let (Some(lv), Some(g)) = (
                parse_flex_basis_val(toks[0], basis),
                parse_non_neg_number(toks[1]),
            ) {
                set_flex_values(style, g, 1.0, Some(lv), basis);
                return true;
            }
            false
        }
        3 => {
            if let (Some(g), Some(sh), Some(lv)) = (
                parse_non_neg_number(toks[0]),
                parse_non_neg_number(toks[1]),
                parse_flex_basis_val(toks[2], basis),
            ) {
                set_flex_values(style, g, sh, Some(lv), basis);
                return true;
            }
            // CSS Flexbox allows `<flex-basis> <flex-grow> <flex-shrink>` order too
            if let (Some(lv), Some(g), Some(sh)) = (
                parse_flex_basis_val(toks[0], basis),
                parse_non_neg_number(toks[1]),
                parse_non_neg_number(toks[2]),
            ) {
                set_flex_values(style, g, sh, Some(lv), basis);
                return true;
            }
            false
        }
        _ => false,
    }
}

fn parse_flex_direction(val: &str) -> Option<FlexDirection> {
    match val.trim().to_ascii_lowercase().as_str() {
        "row" => Some(FlexDirection::Row),
        "column" => Some(FlexDirection::Column),
        "row-reverse" => Some(FlexDirection::RowReverse),
        "column-reverse" => Some(FlexDirection::ColumnReverse),
        _ => None,
    }
}

fn parse_flex_wrap(val: &str) -> Option<FlexWrap> {
    match val.trim().to_ascii_lowercase().as_str() {
        "nowrap" => Some(FlexWrap::NoWrap),
        "wrap" => Some(FlexWrap::Wrap),
        "wrap-reverse" => Some(FlexWrap::WrapReverse),
        _ => None,
    }
}

fn parse_justify_content(val: &str) -> Option<Option<JustifyContent>> {
    match val.trim().to_ascii_lowercase().as_str() {
        "normal" | "auto" => Some(None),
        "flex-start" => Some(Some(JustifyContent::FlexStart)),
        "flex-end" => Some(Some(JustifyContent::FlexEnd)),
        "center" => Some(Some(JustifyContent::Center)),
        "space-between" => Some(Some(JustifyContent::SpaceBetween)),
        "space-around" => Some(Some(JustifyContent::SpaceAround)),
        "space-evenly" => Some(Some(JustifyContent::SpaceEvenly)),
        "start" | "left" => Some(Some(JustifyContent::Start)),
        "end" | "right" => Some(Some(JustifyContent::End)),
        "stretch" => Some(Some(JustifyContent::Stretch)),
        _ => None,
    }
}

fn parse_align_items(val: &str) -> Option<Option<AlignItems>> {
    match val.trim().to_ascii_lowercase().as_str() {
        "normal" | "auto" => Some(None),
        "stretch" => Some(Some(AlignItems::Stretch)),
        "flex-start" => Some(Some(AlignItems::FlexStart)),
        "flex-end" => Some(Some(AlignItems::FlexEnd)),
        "center" => Some(Some(AlignItems::Center)),
        "baseline" => Some(Some(AlignItems::Baseline)),
        "start" => Some(Some(AlignItems::Start)),
        "end" => Some(Some(AlignItems::End)),
        _ => None,
    }
}

fn parse_align_self(val: &str) -> Option<Option<AlignSelf>> {
    match val.trim().to_ascii_lowercase().as_str() {
        "auto" | "normal" => Some(None),
        "stretch" => Some(Some(AlignSelf::Stretch)),
        "flex-start" => Some(Some(AlignSelf::FlexStart)),
        "flex-end" => Some(Some(AlignSelf::FlexEnd)),
        "center" => Some(Some(AlignSelf::Center)),
        "baseline" => Some(Some(AlignSelf::Baseline)),
        "start" => Some(Some(AlignSelf::Start)),
        "end" => Some(Some(AlignSelf::End)),
        _ => None,
    }
}

fn parse_align_content(val: &str) -> Option<Option<AlignContent>> {
    match val.trim().to_ascii_lowercase().as_str() {
        "normal" | "auto" => Some(None),
        "stretch" => Some(Some(AlignContent::Stretch)),
        "flex-start" => Some(Some(AlignContent::FlexStart)),
        "flex-end" => Some(Some(AlignContent::FlexEnd)),
        "center" => Some(Some(AlignContent::Center)),
        "space-between" => Some(Some(AlignContent::SpaceBetween)),
        "space-around" => Some(Some(AlignContent::SpaceAround)),
        "space-evenly" => Some(Some(AlignContent::SpaceEvenly)),
        "start" => Some(Some(AlignContent::Start)),
        "end" => Some(Some(AlignContent::End)),
        _ => None,
    }
}
