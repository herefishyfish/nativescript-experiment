//! Single-pass CSS declaration block parser (`apply_css_block`).
//!
//! Splits top-level `;` declarations (respecting quotes, nested parentheses, and `/* ... */`
//! comments), strips `!important`, pre-scans `color`, `font-size`, `direction`, and `writing-mode`
//! so `currentColor`, `em`, and logical properties resolve accurately regardless of order, then
//! applies every layout, logical, shorthand, visual, and typography property in source order.

use taffy::geometry::Size;
use taffy::style::{
    AlignContent, AlignItems, AlignSelf, BoxSizing, Dimension, Display, FlexDirection, FlexWrap,
    JustifyContent, LengthPercentage, Overflow, Position,
};

use crate::css::calc::{parse_css_length, parse_css_length_with_ref, CssBasis, CssLengthValue};
use crate::css::color::parse_and_resolve_color;
use crate::css::logical::{
    is_inline_horizontal, map_logical_corner, map_logical_edge, set_rect_edge, LogicalCorner,
    LogicalEdge, PhysicalCorner, PhysicalEdge, DIR_LTR, DIR_RTL, WRITING_HORIZONTAL_TB,
    WRITING_VERTICAL_LR, WRITING_VERTICAL_RL,
};
use crate::css::visual::{
    expand_four_values, parse_background_clip, parse_background_repeat, parse_background_size_mode,
    parse_border_radius_shorthand, parse_border_shorthand, parse_border_style,
    parse_border_width_px, parse_box_shadows, parse_clip_path, parse_cursor, parse_filter_list,
    parse_font_stretch, parse_font_style, parse_font_variant_numeric, parse_font_weight,
    parse_gradients, parse_list_style_position, parse_list_style_type, parse_mix_blend_mode,
    parse_number_or_percent_ratio, parse_object_fit, parse_outline_style, parse_pointer_events,
    parse_position_pair, parse_single_corner_radius, parse_single_gradient, parse_text_align,
    parse_text_decoration_line, parse_text_decoration_style, parse_text_overflow,
    parse_text_shadows, parse_text_transform, parse_text_wrap, parse_transform,
    parse_transform_origin, parse_user_select, parse_vertical_align, parse_visibility,
    parse_white_space, split_top_level_char, split_top_level_ws, NsVisualStyle, BORDER_STYLE_NONE,
    CLIP_PATH_NONE, NS_MASON_MAX_BACKDROP_FILTERS, NS_MASON_MAX_FILTERS,
    NS_MASON_VISUAL_HAS_BACKDROP, NS_MASON_VISUAL_HAS_BG_COLOR, NS_MASON_VISUAL_HAS_BLEND_MODE,
    NS_MASON_VISUAL_HAS_BORDER, NS_MASON_VISUAL_HAS_BOX_SHADOW, NS_MASON_VISUAL_HAS_CLIP_PATH,
    NS_MASON_VISUAL_HAS_FILTER, NS_MASON_VISUAL_HAS_GRADIENT, NS_MASON_VISUAL_HAS_OPACITY,
    NS_MASON_VISUAL_HAS_OUTLINE, NS_MASON_VISUAL_HAS_RADIUS, NS_MASON_VISUAL_HAS_TEXT_STYLE,
    NS_MASON_VISUAL_HAS_TRANSFORM, NS_MASON_VISUAL_HAS_Z_INDEX, NS_MASON_VISUAL_IS_FIXED,
    NS_MASON_VISUAL_IS_STICKY,
};
use crate::grid_parser::{
    parse_auto_tracks_with_basis, parse_grid_area, parse_grid_auto_flow, parse_grid_line,
    parse_grid_placement, parse_grid_template_areas, parse_mobile_grid_tracks,
    parse_template_tracks_with_basis, GridAreaSpec,
};
use crate::style::{
    NodeStyle, DISPLAY_BLOCK, DISPLAY_FLEX, DISPLAY_FLOW_ROOT, DISPLAY_GRID, DISPLAY_INLINE,
    DISPLAY_INLINE_BLOCK, DISPLAY_INLINE_FLEX, DISPLAY_INLINE_GRID, DISPLAY_NONE,
    POSITION_ABSOLUTE, POSITION_FIXED, POSITION_RELATIVE, POSITION_STATIC, POSITION_STICKY,
};
use crate::types::{
    LayoutMode, NS_MASON_NODE_CLIPS, NS_MASON_NODE_COLLAPSED, NS_MASON_NODE_HAS_OPACITY,
    NS_MASON_NODE_HAS_PAINT, NS_MASON_NODE_HAS_TRANSFORM,
};

/// Result summary from applying a CSS declaration block to a node.
#[derive(Copy, Clone, Debug, Default)]
pub struct ApplyCssOutcome {
    pub applied_count: u32,
    pub layout_changed: bool,
    pub visual_changed: bool,
    pub grid_areas_changed: bool,
    pub font_family_hash: Option<u64>,
}

#[inline]
fn fnv1a_hash_trimmed(s: &str) -> u64 {
    let mut h: u64 = 0xcbf2_9ce4_8422_2325;
    for &b in s.trim().as_bytes() {
        h ^= b as u64;
        h = h.wrapping_mul(0x0000_0100_0000_01b3);
    }
    // Avoid colliding with the uninitialized sentinel `0`
    if h == 0 { 1 } else { h }
}

/// Apply a CSS declaration block (`"display: flex; color: rebeccapurple; padding-inline: 1rem;"`)
/// onto `(style, visual, node_flags)` using `base_basis`.
pub fn apply_css_declarations(
    style: &mut NodeStyle,
    visual: &mut NsVisualStyle,
    node_flags: &mut u32,
    base_basis: CssBasis,
    css_str: &str,
) -> ApplyCssOutcome {
    let decls = parse_declaration_list(css_str);
    if decls.is_empty() {
        return ApplyCssOutcome::default();
    }

    let mut outcome = ApplyCssOutcome::default();

    // Lightweight pre-scan so `currentColor`, `em`, `direction`, and `writing-mode`
    // are known before evaluating dependent declarations regardless of source order.
    let mut current_color = visual.text.color;
    let parent_font_px = visual.text.font_size;
    let font_size_basis = base_basis.with_node_font(parent_font_px);
    let mut node_font_px = parent_font_px;
    let mut active_dir = style.direction;
    let mut active_wm = style.writing_mode;

    for &(prop, val) in &decls {
        if prop.eq_ignore_ascii_case("color") {
            if let Some(rgba) = parse_and_resolve_color(val, current_color) {
                current_color = rgba;
            }
        } else if prop.eq_ignore_ascii_case("font-size") {
            if let Some(lv) = parse_css_length_with_ref(val, &font_size_basis, Some(parent_font_px)) {
                if let Some(px) = lv.resolve_px(Some(parent_font_px)) {
                    if px > 0.0 {
                        node_font_px = px;
                    }
                }
            }
        } else if prop.eq_ignore_ascii_case("direction") {
            if let Some(d) = parse_direction(val) {
                active_dir = d;
            }
        } else if prop.eq_ignore_ascii_case("writing-mode") {
            if let Some(wm) = parse_writing_mode(val) {
                active_wm = wm;
            }
        }
    }

    let basis = base_basis.with_node_font(node_font_px);
    if active_dir != style.direction {
        style.direction = active_dir;
        style.sync_flex_direction_for_rtl();
        visual.direction = active_dir;
        outcome.layout_changed = true;
    }
    if active_wm != style.writing_mode {
        style.writing_mode = active_wm;
        visual.writing_mode = active_wm;
        outcome.layout_changed = true;
    }

    let mut touched_logical = false;

    for (prop_raw, val) in decls {
        let prop = prop_raw.to_ascii_lowercase();
        let p = prop.as_str();
        let mut matched = true;

        match p {
            // ----------------------------------------------------------------
            // Display, Position, Flow, Direction, Writing Mode, Z-Index
            // ----------------------------------------------------------------
            "display" => {
                if apply_display_str(style, val) {
                    outcome.layout_changed = true;
                } else {
                    matched = false;
                }
            }
            "position" => {
                if apply_position_str(style, visual, val) {
                    outcome.layout_changed = true;
                } else {
                    matched = false;
                }
            }
            "direction" => {
                if let Some(d) = parse_direction(val) {
                    style.direction = d;
                    style.sync_flex_direction_for_rtl();
                    visual.direction = d;
                    outcome.layout_changed = true;
                    outcome.visual_changed = true;
                    touched_logical = true;
                } else {
                    matched = false;
                }
            }
            "writing-mode" => {
                if let Some(wm) = parse_writing_mode(val) {
                    style.writing_mode = wm;
                    visual.writing_mode = wm;
                    outcome.layout_changed = true;
                    outcome.visual_changed = true;
                    touched_logical = true;
                } else {
                    matched = false;
                }
            }
            "float" => {
                if let Some(fl) = parse_float(val) {
                    style.css_float = fl;
                    outcome.layout_changed = true;
                } else {
                    matched = false;
                }
            }
            "clear" => {
                if let Some(cl) = parse_clear(val) {
                    style.css_clear = cl;
                    outcome.layout_changed = true;
                } else {
                    matched = false;
                }
            }
            "z-index" => {
                if val.eq_ignore_ascii_case("auto") {
                    style.z_index = 0;
                    visual.z_index = 0;
                    visual.visual_flags &= !NS_MASON_VISUAL_HAS_Z_INDEX;
                    outcome.visual_changed = true;
                } else if let Ok(z) = val.parse::<i32>() {
                    style.z_index = z;
                    visual.z_index = z;
                    visual.visual_flags |= NS_MASON_VISUAL_HAS_Z_INDEX;
                    outcome.visual_changed = true;
                } else {
                    matched = false;
                }
            }
            "box-sizing" => {
                if val.eq_ignore_ascii_case("content-box") {
                    style.taffy.box_sizing = BoxSizing::ContentBox;
                    outcome.layout_changed = true;
                } else if val.eq_ignore_ascii_case("border-box") {
                    style.taffy.box_sizing = BoxSizing::BorderBox;
                    outcome.layout_changed = true;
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
                    style.taffy.overflow.x = ox;
                    style.taffy.overflow.y = oy;
                    sync_clip_flag(style.taffy.overflow, visual, node_flags);
                    outcome.layout_changed = true;
                } else {
                    matched = false;
                }
            }
            "overflow-x" => {
                if let Some(ox) = parse_overflow(val) {
                    style.taffy.overflow.x = ox;
                    sync_clip_flag(style.taffy.overflow, visual, node_flags);
                    outcome.layout_changed = true;
                } else {
                    matched = false;
                }
            }
            "overflow-y" => {
                if let Some(oy) = parse_overflow(val) {
                    style.taffy.overflow.y = oy;
                    sync_clip_flag(style.taffy.overflow, visual, node_flags);
                    outcome.layout_changed = true;
                } else {
                    matched = false;
                }
            }
            "aspect-ratio" => {
                if val.eq_ignore_ascii_case("auto") {
                    style.taffy.aspect_ratio = None;
                    outcome.layout_changed = true;
                } else if let Some(ar) = parse_aspect_ratio(val) {
                    style.taffy.aspect_ratio = Some(ar);
                    outcome.layout_changed = true;
                } else {
                    matched = false;
                }
            }
            "order" => {
                if let Ok(o) = val.parse::<i32>() {
                    style.mobile.flex_order = o;
                    outcome.layout_changed = true;
                } else {
                    matched = false;
                }
            }

            // ----------------------------------------------------------------
            // Sizing (Physical & Logical)
            // ----------------------------------------------------------------
            "width" => {
                if let Some(lv) = parse_css_length(val, &basis) {
                    apply_phys_size(style, false, lv, basis.vw);
                    outcome.layout_changed = true;
                } else {
                    matched = false;
                }
            }
            "height" => {
                if let Some(lv) = parse_css_length(val, &basis) {
                    apply_phys_size(style, true, lv, basis.vh);
                    outcome.layout_changed = true;
                } else {
                    matched = false;
                }
            }
            "min-width" => {
                if let Some(lv) = parse_css_length(val, &basis) {
                    apply_phys_min_size(style, false, lv, basis.vw);
                    outcome.layout_changed = true;
                } else {
                    matched = false;
                }
            }
            "min-height" => {
                if let Some(lv) = parse_css_length(val, &basis) {
                    apply_phys_min_size(style, true, lv, basis.vh);
                    outcome.layout_changed = true;
                } else {
                    matched = false;
                }
            }
            "max-width" => {
                if let Some(lv) = parse_css_length(val, &basis) {
                    apply_phys_max_size(style, false, lv, basis.vw);
                    outcome.layout_changed = true;
                } else {
                    matched = false;
                }
            }
            "max-height" => {
                if let Some(lv) = parse_css_length(val, &basis) {
                    apply_phys_max_size(style, true, lv, basis.vh);
                    outcome.layout_changed = true;
                } else {
                    matched = false;
                }
            }
            "inline-size" => {
                if let Some(lv) = parse_css_length(val, &basis) {
                    let is_h = !is_inline_horizontal(style.writing_mode);
                    let dim = lv.to_dimension(opt_pos(if is_h { basis.vh } else { basis.vw }));
                    style.logical_mut().set_log_size(false, dim);
                    if let Some(mc) = lv.as_mixed_calc() {
                        if is_h {
                            style.calc_mut().height = Some(mc);
                        } else {
                            style.calc_mut().width = Some(mc);
                        }
                    }
                    touched_logical = true;
                    outcome.layout_changed = true;
                } else {
                    matched = false;
                }
            }
            "block-size" => {
                if let Some(lv) = parse_css_length(val, &basis) {
                    let is_h = is_inline_horizontal(style.writing_mode);
                    let dim = lv.to_dimension(opt_pos(if is_h { basis.vh } else { basis.vw }));
                    style.logical_mut().set_log_size(true, dim);
                    if let Some(mc) = lv.as_mixed_calc() {
                        if is_h {
                            style.calc_mut().height = Some(mc);
                        } else {
                            style.calc_mut().width = Some(mc);
                        }
                    }
                    touched_logical = true;
                    outcome.layout_changed = true;
                } else {
                    matched = false;
                }
            }
            "min-inline-size" => {
                if let Some(lv) = parse_css_length(val, &basis) {
                    let is_h = !is_inline_horizontal(style.writing_mode);
                    let dim = lv.to_dimension(opt_pos(if is_h { basis.vh } else { basis.vw }));
                    style.logical_mut().set_log_min_size(false, dim);
                    touched_logical = true;
                    outcome.layout_changed = true;
                } else {
                    matched = false;
                }
            }
            "min-block-size" => {
                if let Some(lv) = parse_css_length(val, &basis) {
                    let is_h = is_inline_horizontal(style.writing_mode);
                    let dim = lv.to_dimension(opt_pos(if is_h { basis.vh } else { basis.vw }));
                    style.logical_mut().set_log_min_size(true, dim);
                    touched_logical = true;
                    outcome.layout_changed = true;
                } else {
                    matched = false;
                }
            }
            "max-inline-size" => {
                if let Some(lv) = parse_css_length(val, &basis) {
                    let is_h = !is_inline_horizontal(style.writing_mode);
                    let dim = lv.to_dimension(opt_pos(if is_h { basis.vh } else { basis.vw }));
                    style.logical_mut().set_log_max_size(false, dim);
                    touched_logical = true;
                    outcome.layout_changed = true;
                } else {
                    matched = false;
                }
            }
            "max-block-size" => {
                if let Some(lv) = parse_css_length(val, &basis) {
                    let is_h = is_inline_horizontal(style.writing_mode);
                    let dim = lv.to_dimension(opt_pos(if is_h { basis.vh } else { basis.vw }));
                    style.logical_mut().set_log_max_size(true, dim);
                    touched_logical = true;
                    outcome.layout_changed = true;
                } else {
                    matched = false;
                }
            }

            // ----------------------------------------------------------------
            // Flexbox & Alignment
            // ----------------------------------------------------------------
            "flex" => {
                if apply_flex_shorthand(style, val, &basis) {
                    outcome.layout_changed = true;
                } else {
                    matched = false;
                }
            }
            "flex-direction" => {
                if let Some(fd) = parse_flex_direction(val) {
                    style.css_flex_direction = fd;
                    style.sync_flex_direction_for_rtl();
                    outcome.layout_changed = true;
                } else {
                    matched = false;
                }
            }
            "flex-wrap" => {
                if let Some(fw) = parse_flex_wrap(val) {
                    style.taffy.flex_wrap = fw;
                    outcome.layout_changed = true;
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
                    style.css_flex_direction = fd.unwrap_or(FlexDirection::Row);
                    style.sync_flex_direction_for_rtl();
                    style.taffy.flex_wrap = fw.unwrap_or(FlexWrap::NoWrap);
                    outcome.layout_changed = true;
                } else {
                    matched = false;
                }
            }
            "flex-grow" => {
                if let Ok(v) = val.parse::<f32>() {
                    if v.is_finite() {
                        style.taffy.flex_grow = v.max(0.0);
                        outcome.layout_changed = true;
                    }
                } else {
                    matched = false;
                }
            }
            "flex-shrink" => {
                if let Ok(v) = val.parse::<f32>() {
                    if v.is_finite() {
                        style.taffy.flex_shrink = v.max(0.0);
                        outcome.layout_changed = true;
                    }
                } else {
                    matched = false;
                }
            }
            "flex-basis" => {
                if val.eq_ignore_ascii_case("content") {
                    style.taffy.flex_basis = Dimension::Auto;
                    if let Some(cb) = style.calc_bindings.as_mut() {
                        cb.flex_basis = None;
                    }
                    outcome.layout_changed = true;
                } else if let Some(lv) = parse_css_length(val, &basis) {
                    style.taffy.flex_basis = lv.to_dimension(opt_pos(basis.vw));
                    if let Some(mc) = lv.as_mixed_calc() {
                        style.calc_mut().flex_basis = Some(mc);
                    } else if let Some(cb) = style.calc_bindings.as_mut() {
                        cb.flex_basis = None;
                    }
                    outcome.layout_changed = true;
                } else {
                    matched = false;
                }
            }
            "justify-content" => {
                if let Some(jc) = parse_justify_content(val) {
                    style.taffy.justify_content = jc;
                    outcome.layout_changed = true;
                } else {
                    matched = false;
                }
            }
            "align-items" => {
                if let Some(ai) = parse_align_items(val) {
                    style.taffy.align_items = ai;
                    outcome.layout_changed = true;
                } else {
                    matched = false;
                }
            }
            "align-self" => {
                if let Some(as_) = parse_align_self(val) {
                    style.taffy.align_self = as_;
                    outcome.layout_changed = true;
                } else {
                    matched = false;
                }
            }
            "align-content" => {
                if let Some(ac) = parse_align_content(val) {
                    style.taffy.align_content = ac;
                    outcome.layout_changed = true;
                } else {
                    matched = false;
                }
            }
            "justify-items" => {
                if let Some(ji) = parse_align_items(val) {
                    style.taffy.justify_items = ji;
                    outcome.layout_changed = true;
                } else {
                    matched = false;
                }
            }
            "justify-self" => {
                if let Some(js) = parse_align_self(val) {
                    style.taffy.justify_self = js;
                    outcome.layout_changed = true;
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
                    style.taffy.align_items = a;
                    style.taffy.justify_items = j;
                    outcome.layout_changed = true;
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
                    style.taffy.align_self = a;
                    style.taffy.justify_self = j;
                    outcome.layout_changed = true;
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
                    style.taffy.align_content = ac;
                    style.taffy.justify_content = jc;
                    outcome.layout_changed = true;
                } else {
                    matched = false;
                }
            }
            "gap" | "grid-gap" => {
                let toks = split_top_level_ws(val);
                let parsed = match toks.len() {
                    1 => parse_gap_length(toks[0], &basis).map(|g| (g, g)),
                    2 => match (
                        parse_gap_length(toks[0], &basis),
                        parse_gap_length(toks[1], &basis),
                    ) {
                        (Some(rg), Some(cg)) => Some((rg, cg)),
                        _ => None,
                    },
                    _ => None,
                };
                if let Some((rg, cg)) = parsed {
                    style.taffy.gap = Size {
                        height: rg.to_length_percentage(opt_pos(basis.vh)),
                        width: cg.to_length_percentage(opt_pos(basis.vw)),
                    };
                    outcome.layout_changed = true;
                } else {
                    matched = false;
                }
            }
            "row-gap" | "grid-row-gap" => {
                if let Some(lv) = parse_gap_length(val, &basis) {
                    style.taffy.gap.height = lv.to_length_percentage(opt_pos(basis.vh));
                    outcome.layout_changed = true;
                } else {
                    matched = false;
                }
            }
            "column-gap" | "grid-column-gap" => {
                if let Some(lv) = parse_gap_length(val, &basis) {
                    style.taffy.gap.width = lv.to_length_percentage(opt_pos(basis.vw));
                    outcome.layout_changed = true;
                } else {
                    matched = false;
                }
            }

            // ----------------------------------------------------------------
            // CSS Grid
            // ----------------------------------------------------------------
            "grid-template-columns" => {
                style.taffy.grid_template_columns = parse_template_tracks_with_basis(val, &basis);
                style.mobile.grid_cols = parse_mobile_grid_tracks(val);
                outcome.layout_changed = true;
            }
            "grid-template-rows" => {
                style.taffy.grid_template_rows = parse_template_tracks_with_basis(val, &basis);
                style.mobile.grid_rows = parse_mobile_grid_tracks(val);
                outcome.layout_changed = true;
            }
            "grid-template-areas" => {
                let areas = parse_grid_template_areas(val);
                style.grid_template_areas = if areas.is_empty() {
                    None
                } else {
                    Some(Box::new(areas))
                };
                outcome.layout_changed = true;
                outcome.grid_areas_changed = true;
            }
            "grid-auto-columns" => {
                style.taffy.grid_auto_columns = parse_auto_tracks_with_basis(val, &basis);
                outcome.layout_changed = true;
            }
            "grid-auto-rows" => {
                style.taffy.grid_auto_rows = parse_auto_tracks_with_basis(val, &basis);
                outcome.layout_changed = true;
            }
            "grid-auto-flow" => {
                if let Some(flow) = parse_grid_auto_flow(val) {
                    style.taffy.grid_auto_flow = flow;
                    outcome.layout_changed = true;
                } else {
                    matched = false;
                }
            }
            "grid-column" => {
                style.grid_area_name = None;
                style.taffy.grid_column = parse_grid_line(val);
                outcome.layout_changed = true;
            }
            "grid-row" => {
                style.grid_area_name = None;
                style.taffy.grid_row = parse_grid_line(val);
                outcome.layout_changed = true;
            }
            "grid-column-start" => {
                style.taffy.grid_column.start = parse_grid_placement(val);
                outcome.layout_changed = true;
            }
            "grid-column-end" => {
                style.taffy.grid_column.end = parse_grid_placement(val);
                outcome.layout_changed = true;
            }
            "grid-row-start" => {
                style.taffy.grid_row.start = parse_grid_placement(val);
                outcome.layout_changed = true;
            }
            "grid-row-end" => {
                style.taffy.grid_row.end = parse_grid_placement(val);
                outcome.layout_changed = true;
            }
            "grid-area" => match parse_grid_area(val) {
                GridAreaSpec::Named(name) => {
                    style.grid_area_name = Some(name);
                    outcome.layout_changed = true;
                    outcome.grid_areas_changed = true;
                }
                GridAreaSpec::Lines { row, col } => {
                    style.grid_area_name = None;
                    style.taffy.grid_row = row;
                    style.taffy.grid_column = col;
                    outcome.layout_changed = true;
                }
            },

            // ----------------------------------------------------------------
            // Margin (Physical & Logical)
            // ----------------------------------------------------------------
            "margin" => {
                if let Some(vals) = parse_1_to_4_lengths(val, &basis) {
                    let edges = [
                        PhysicalEdge::Top,
                        PhysicalEdge::Right,
                        PhysicalEdge::Bottom,
                        PhysicalEdge::Left,
                    ];
                    for i in 0..4 {
                        apply_phys_margin(style, edges[i], vals[i], basis.vw);
                    }
                    outcome.layout_changed = true;
                } else {
                    matched = false;
                }
            }
            "margin-top" => {
                if let Some(lv) = parse_css_length(val, &basis) {
                    apply_phys_margin(style, PhysicalEdge::Top, lv, basis.vw);
                    outcome.layout_changed = true;
                } else {
                    matched = false;
                }
            }
            "margin-right" => {
                if let Some(lv) = parse_css_length(val, &basis) {
                    apply_phys_margin(style, PhysicalEdge::Right, lv, basis.vw);
                    outcome.layout_changed = true;
                } else {
                    matched = false;
                }
            }
            "margin-bottom" => {
                if let Some(lv) = parse_css_length(val, &basis) {
                    apply_phys_margin(style, PhysicalEdge::Bottom, lv, basis.vw);
                    outcome.layout_changed = true;
                } else {
                    matched = false;
                }
            }
            "margin-left" => {
                if let Some(lv) = parse_css_length(val, &basis) {
                    apply_phys_margin(style, PhysicalEdge::Left, lv, basis.vw);
                    outcome.layout_changed = true;
                } else {
                    matched = false;
                }
            }
            "margin-inline" => {
                if let Some((a, b)) = parse_1_or_2_lengths(val, &basis) {
                    apply_log_margin(style, LogicalEdge::InlineStart, a, basis.vw);
                    apply_log_margin(style, LogicalEdge::InlineEnd, b, basis.vw);
                    touched_logical = true;
                    outcome.layout_changed = true;
                } else {
                    matched = false;
                }
            }
            "margin-inline-start" => {
                if let Some(lv) = parse_css_length(val, &basis) {
                    apply_log_margin(style, LogicalEdge::InlineStart, lv, basis.vw);
                    touched_logical = true;
                    outcome.layout_changed = true;
                } else {
                    matched = false;
                }
            }
            "margin-inline-end" => {
                if let Some(lv) = parse_css_length(val, &basis) {
                    apply_log_margin(style, LogicalEdge::InlineEnd, lv, basis.vw);
                    touched_logical = true;
                    outcome.layout_changed = true;
                } else {
                    matched = false;
                }
            }
            "margin-block" => {
                if let Some((a, b)) = parse_1_or_2_lengths(val, &basis) {
                    apply_log_margin(style, LogicalEdge::BlockStart, a, basis.vw);
                    apply_log_margin(style, LogicalEdge::BlockEnd, b, basis.vw);
                    touched_logical = true;
                    outcome.layout_changed = true;
                } else {
                    matched = false;
                }
            }
            "margin-block-start" => {
                if let Some(lv) = parse_css_length(val, &basis) {
                    apply_log_margin(style, LogicalEdge::BlockStart, lv, basis.vw);
                    touched_logical = true;
                    outcome.layout_changed = true;
                } else {
                    matched = false;
                }
            }
            "margin-block-end" => {
                if let Some(lv) = parse_css_length(val, &basis) {
                    apply_log_margin(style, LogicalEdge::BlockEnd, lv, basis.vw);
                    touched_logical = true;
                    outcome.layout_changed = true;
                } else {
                    matched = false;
                }
            }

            // ----------------------------------------------------------------
            // Padding (Physical & Logical)
            // ----------------------------------------------------------------
            "padding" => {
                if let Some(vals) = parse_1_to_4_lengths(val, &basis) {
                    let edges = [
                        PhysicalEdge::Top,
                        PhysicalEdge::Right,
                        PhysicalEdge::Bottom,
                        PhysicalEdge::Left,
                    ];
                    for i in 0..4 {
                        apply_phys_padding(style, edges[i], vals[i], basis.vw);
                    }
                    outcome.layout_changed = true;
                } else {
                    matched = false;
                }
            }
            "padding-top" => {
                if let Some(lv) = parse_css_length(val, &basis) {
                    apply_phys_padding(style, PhysicalEdge::Top, lv, basis.vw);
                    outcome.layout_changed = true;
                } else {
                    matched = false;
                }
            }
            "padding-right" => {
                if let Some(lv) = parse_css_length(val, &basis) {
                    apply_phys_padding(style, PhysicalEdge::Right, lv, basis.vw);
                    outcome.layout_changed = true;
                } else {
                    matched = false;
                }
            }
            "padding-bottom" => {
                if let Some(lv) = parse_css_length(val, &basis) {
                    apply_phys_padding(style, PhysicalEdge::Bottom, lv, basis.vw);
                    outcome.layout_changed = true;
                } else {
                    matched = false;
                }
            }
            "padding-left" => {
                if let Some(lv) = parse_css_length(val, &basis) {
                    apply_phys_padding(style, PhysicalEdge::Left, lv, basis.vw);
                    outcome.layout_changed = true;
                } else {
                    matched = false;
                }
            }
            "padding-inline" => {
                if let Some((a, b)) = parse_1_or_2_lengths(val, &basis) {
                    apply_log_padding(style, LogicalEdge::InlineStart, a, basis.vw);
                    apply_log_padding(style, LogicalEdge::InlineEnd, b, basis.vw);
                    touched_logical = true;
                    outcome.layout_changed = true;
                } else {
                    matched = false;
                }
            }
            "padding-inline-start" => {
                if let Some(lv) = parse_css_length(val, &basis) {
                    apply_log_padding(style, LogicalEdge::InlineStart, lv, basis.vw);
                    touched_logical = true;
                    outcome.layout_changed = true;
                } else {
                    matched = false;
                }
            }
            "padding-inline-end" => {
                if let Some(lv) = parse_css_length(val, &basis) {
                    apply_log_padding(style, LogicalEdge::InlineEnd, lv, basis.vw);
                    touched_logical = true;
                    outcome.layout_changed = true;
                } else {
                    matched = false;
                }
            }
            "padding-block" => {
                if let Some((a, b)) = parse_1_or_2_lengths(val, &basis) {
                    apply_log_padding(style, LogicalEdge::BlockStart, a, basis.vw);
                    apply_log_padding(style, LogicalEdge::BlockEnd, b, basis.vw);
                    touched_logical = true;
                    outcome.layout_changed = true;
                } else {
                    matched = false;
                }
            }
            "padding-block-start" => {
                if let Some(lv) = parse_css_length(val, &basis) {
                    apply_log_padding(style, LogicalEdge::BlockStart, lv, basis.vw);
                    touched_logical = true;
                    outcome.layout_changed = true;
                } else {
                    matched = false;
                }
            }
            "padding-block-end" => {
                if let Some(lv) = parse_css_length(val, &basis) {
                    apply_log_padding(style, LogicalEdge::BlockEnd, lv, basis.vw);
                    touched_logical = true;
                    outcome.layout_changed = true;
                } else {
                    matched = false;
                }
            }

            // ----------------------------------------------------------------
            // Inset (Physical & Logical)
            // ----------------------------------------------------------------
            "inset" => {
                if let Some(vals) = parse_1_to_4_lengths(val, &basis) {
                    let edges = [
                        PhysicalEdge::Top,
                        PhysicalEdge::Right,
                        PhysicalEdge::Bottom,
                        PhysicalEdge::Left,
                    ];
                    for i in 0..4 {
                        let ref_s = if i % 2 == 0 { basis.vh } else { basis.vw };
                        apply_phys_inset(style, edges[i], vals[i], ref_s);
                    }
                    outcome.layout_changed = true;
                } else {
                    matched = false;
                }
            }
            "top" => {
                if let Some(lv) = parse_css_length(val, &basis) {
                    apply_phys_inset(style, PhysicalEdge::Top, lv, basis.vh);
                    outcome.layout_changed = true;
                } else {
                    matched = false;
                }
            }
            "right" => {
                if let Some(lv) = parse_css_length(val, &basis) {
                    apply_phys_inset(style, PhysicalEdge::Right, lv, basis.vw);
                    outcome.layout_changed = true;
                } else {
                    matched = false;
                }
            }
            "bottom" => {
                if let Some(lv) = parse_css_length(val, &basis) {
                    apply_phys_inset(style, PhysicalEdge::Bottom, lv, basis.vh);
                    outcome.layout_changed = true;
                } else {
                    matched = false;
                }
            }
            "left" => {
                if let Some(lv) = parse_css_length(val, &basis) {
                    apply_phys_inset(style, PhysicalEdge::Left, lv, basis.vw);
                    outcome.layout_changed = true;
                } else {
                    matched = false;
                }
            }
            "inset-inline" => {
                if let Some((a, b)) = parse_1_or_2_lengths(val, &basis) {
                    apply_log_inset(style, LogicalEdge::InlineStart, a, basis.vw);
                    apply_log_inset(style, LogicalEdge::InlineEnd, b, basis.vw);
                    touched_logical = true;
                    outcome.layout_changed = true;
                } else {
                    matched = false;
                }
            }
            "inset-inline-start" => {
                if let Some(lv) = parse_css_length(val, &basis) {
                    apply_log_inset(style, LogicalEdge::InlineStart, lv, basis.vw);
                    touched_logical = true;
                    outcome.layout_changed = true;
                } else {
                    matched = false;
                }
            }
            "inset-inline-end" => {
                if let Some(lv) = parse_css_length(val, &basis) {
                    apply_log_inset(style, LogicalEdge::InlineEnd, lv, basis.vw);
                    touched_logical = true;
                    outcome.layout_changed = true;
                } else {
                    matched = false;
                }
            }
            "inset-block" => {
                if let Some((a, b)) = parse_1_or_2_lengths(val, &basis) {
                    apply_log_inset(style, LogicalEdge::BlockStart, a, basis.vh);
                    apply_log_inset(style, LogicalEdge::BlockEnd, b, basis.vh);
                    touched_logical = true;
                    outcome.layout_changed = true;
                } else {
                    matched = false;
                }
            }
            "inset-block-start" => {
                if let Some(lv) = parse_css_length(val, &basis) {
                    apply_log_inset(style, LogicalEdge::BlockStart, lv, basis.vh);
                    touched_logical = true;
                    outcome.layout_changed = true;
                } else {
                    matched = false;
                }
            }
            "inset-block-end" => {
                if let Some(lv) = parse_css_length(val, &basis) {
                    apply_log_inset(style, LogicalEdge::BlockEnd, lv, basis.vh);
                    touched_logical = true;
                    outcome.layout_changed = true;
                } else {
                    matched = false;
                }
            }

            // ----------------------------------------------------------------
            // Borders (Physical & Logical)
            // ----------------------------------------------------------------
            "border" => {
                let (w, st, c) = parse_border_shorthand(val, &basis, current_color);
                for edge in [
                    PhysicalEdge::Top,
                    PhysicalEdge::Right,
                    PhysicalEdge::Bottom,
                    PhysicalEdge::Left,
                ] {
                    apply_phys_border(style, visual, edge, w, st, c);
                }
                sync_border_flags(visual, node_flags);
                outcome.layout_changed = true;
                outcome.visual_changed = true;
            }
            "border-top" | "border-right" | "border-bottom" | "border-left" => {
                let edge = phys_edge_from_border_prop(p);
                let (w, st, c) = parse_border_shorthand(val, &basis, current_color);
                apply_phys_border(style, visual, edge, w, st, c);
                sync_border_flags(visual, node_flags);
                outcome.layout_changed = true;
                outcome.visual_changed = true;
            }
            "border-width" => {
                let mut ws = Vec::new();
                for t in split_top_level_ws(val) {
                    if let Some(w) = parse_border_width_px(t, &basis) {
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
                        apply_phys_border(style, visual, edges[i], Some(w4[i]), None, None);
                    }
                    sync_border_flags(visual, node_flags);
                    outcome.layout_changed = true;
                    outcome.visual_changed = true;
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
                        apply_phys_border(style, visual, edges[i], None, Some(s4[i]), None);
                    }
                    sync_border_flags(visual, node_flags);
                    outcome.visual_changed = true;
                } else {
                    matched = false;
                }
            }
            "border-color" => {
                let mut cs = Vec::new();
                for t in split_top_level_ws(val) {
                    if let Some(c) = parse_and_resolve_color(t, current_color) {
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
                        apply_phys_border(style, visual, edges[i], None, None, Some(c4[i]));
                    }
                    sync_border_flags(visual, node_flags);
                    outcome.visual_changed = true;
                } else {
                    matched = false;
                }
            }
            "border-top-width"
            | "border-right-width"
            | "border-bottom-width"
            | "border-left-width" => {
                if let Some(w) = parse_border_width_px(val, &basis) {
                    apply_phys_border(style, visual, phys_edge_from_border_prop(p), Some(w), None, None);
                    sync_border_flags(visual, node_flags);
                    outcome.layout_changed = true;
                    outcome.visual_changed = true;
                } else {
                    matched = false;
                }
            }
            "border-top-style"
            | "border-right-style"
            | "border-bottom-style"
            | "border-left-style" => {
                if let Some(st) = parse_border_style(val) {
                    apply_phys_border(style, visual, phys_edge_from_border_prop(p), None, Some(st), None);
                    sync_border_flags(visual, node_flags);
                    outcome.visual_changed = true;
                } else {
                    matched = false;
                }
            }
            "border-top-color"
            | "border-right-color"
            | "border-bottom-color"
            | "border-left-color" => {
                if let Some(c) = parse_and_resolve_color(val, current_color) {
                    apply_phys_border(style, visual, phys_edge_from_border_prop(p), None, None, Some(c));
                    sync_border_flags(visual, node_flags);
                    outcome.visual_changed = true;
                } else {
                    matched = false;
                }
            }
            "border-inline" | "border-inline-start" | "border-inline-end" | "border-block"
            | "border-block-start" | "border-block-end" => {
                let (w, st, c) = parse_border_shorthand(val, &basis, current_color);
                for &le in log_edges_from_border_prop(p) {
                    apply_log_border(style, visual, le, w, st, c);
                }
                touched_logical = true;
                sync_border_flags(visual, node_flags);
                outcome.layout_changed = true;
                outcome.visual_changed = true;
            }
            "border-inline-width"
            | "border-inline-start-width"
            | "border-inline-end-width"
            | "border-block-width"
            | "border-block-start-width"
            | "border-block-end-width" => {
                if let Some(w) = parse_border_width_px(val, &basis) {
                    for &le in log_edges_from_border_prop(p) {
                        apply_log_border(style, visual, le, Some(w), None, None);
                    }
                    touched_logical = true;
                    sync_border_flags(visual, node_flags);
                    outcome.layout_changed = true;
                    outcome.visual_changed = true;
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
                        apply_log_border(style, visual, le, None, Some(st), None);
                    }
                    touched_logical = true;
                    sync_border_flags(visual, node_flags);
                    outcome.visual_changed = true;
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
                if let Some(c) = parse_and_resolve_color(val, current_color) {
                    for &le in log_edges_from_border_prop(p) {
                        apply_log_border(style, visual, le, None, None, Some(c));
                    }
                    touched_logical = true;
                    sync_border_flags(visual, node_flags);
                    outcome.visual_changed = true;
                } else {
                    matched = false;
                }
            }

            // ----------------------------------------------------------------
            // Border Radius (Physical & Logical, Elliptical)
            // ----------------------------------------------------------------
            "border-radius" => {
                if let Some((rx, ry, pct)) = parse_border_radius_shorthand(val, &basis) {
                    let corners = [
                        PhysicalCorner::TopLeft,
                        PhysicalCorner::TopRight,
                        PhysicalCorner::BottomRight,
                        PhysicalCorner::BottomLeft,
                    ];
                    for i in 0..4 {
                        visual.border.radius_x[i] = rx[i];
                        visual.border.radius_y[i] = ry[i];
                        visual.border.radius_is_percent[i] = pct[i];
                        if let Some(ls) = style.logical.as_mut() {
                            ls.set_phys_radius(corners[i], rx[i], ry[i], pct[i]);
                        }
                    }
                    sync_radius_flags(visual, node_flags);
                    outcome.visual_changed = true;
                } else {
                    matched = false;
                }
            }
            "border-top-left-radius"
            | "border-top-right-radius"
            | "border-bottom-right-radius"
            | "border-bottom-left-radius" => {
                if let Some((rx, ry, pct)) = parse_single_corner_radius(val, &basis) {
                    let corner = match p {
                        "border-top-left-radius" => PhysicalCorner::TopLeft,
                        "border-top-right-radius" => PhysicalCorner::TopRight,
                        "border-bottom-right-radius" => PhysicalCorner::BottomRight,
                        _ => PhysicalCorner::BottomLeft,
                    };
                    let idx = corner as usize;
                    visual.border.radius_x[idx] = rx;
                    visual.border.radius_y[idx] = ry;
                    visual.border.radius_is_percent[idx] = pct;
                    if let Some(ls) = style.logical.as_mut() {
                        ls.set_phys_radius(corner, rx, ry, pct);
                    }
                    sync_radius_flags(visual, node_flags);
                    outcome.visual_changed = true;
                } else {
                    matched = false;
                }
            }
            "border-start-start-radius"
            | "border-start-end-radius"
            | "border-end-start-radius"
            | "border-end-end-radius" => {
                if let Some((rx, ry, pct)) = parse_single_corner_radius(val, &basis) {
                    let lc = match p {
                        "border-start-start-radius" => LogicalCorner::StartStart,
                        "border-start-end-radius" => LogicalCorner::StartEnd,
                        "border-end-start-radius" => LogicalCorner::EndStart,
                        _ => LogicalCorner::EndEnd,
                    };
                    let pc = map_logical_corner(lc, style.direction, style.writing_mode) as usize;
                    visual.border.radius_x[pc] = rx;
                    visual.border.radius_y[pc] = ry;
                    visual.border.radius_is_percent[pc] = pct;
                    style.logical_mut().set_log_radius(lc, rx, ry, pct);
                    touched_logical = true;
                    sync_radius_flags(visual, node_flags);
                    outcome.visual_changed = true;
                } else {
                    matched = false;
                }
            }

            // ----------------------------------------------------------------
            // Background & Gradients
            // ----------------------------------------------------------------
            "background-color" => {
                if let Some(rgba) = parse_and_resolve_color(val, current_color) {
                    visual.background_color = rgba;
                    if (rgba & 0xFF) != 0 {
                        visual.visual_flags |= NS_MASON_VISUAL_HAS_BG_COLOR;
                        *node_flags |= NS_MASON_NODE_HAS_PAINT;
                    } else {
                        visual.visual_flags &= !NS_MASON_VISUAL_HAS_BG_COLOR;
                    }
                    outcome.visual_changed = true;
                } else {
                    matched = false;
                }
            }
            "background-image" => {
                let (grads, cnt) = parse_gradients(val, &basis, current_color);
                visual.gradients = grads;
                visual.gradient_count = cnt;
                if cnt > 0 {
                    visual.visual_flags |= NS_MASON_VISUAL_HAS_GRADIENT;
                    *node_flags |= NS_MASON_NODE_HAS_PAINT;
                } else {
                    visual.visual_flags &= !NS_MASON_VISUAL_HAS_GRADIENT;
                }
                outcome.visual_changed = true;
            }
            "background-clip" => {
                if let Some(bc) = parse_background_clip(val) {
                    visual.background_clip = bc;
                    outcome.visual_changed = true;
                } else {
                    matched = false;
                }
            }
            "background-size" => {
                if let Some(bs) = parse_background_size_mode(val) {
                    visual.background_size_mode = bs;
                    outcome.visual_changed = true;
                } else {
                    matched = false;
                }
            }
            "background-position" => {
                let toks = split_top_level_ws(val);
                if let Some((px, py, is_pct)) = parse_position_pair(&toks, &basis) {
                    let cnt = visual.gradient_count as usize;
                    for i in 0..cnt.min(visual.gradients.len()) {
                        visual.gradients[i].center_x = px;
                        visual.gradients[i].center_y = py;
                        visual.gradients[i].center_is_pct = is_pct;
                    }
                    outcome.visual_changed = true;
                } else {
                    matched = false;
                }
            }
            "background-repeat" => {
                if let Some(br) = parse_background_repeat(val) {
                    visual.background_repeat = br;
                    outcome.visual_changed = true;
                } else {
                    matched = false;
                }
            }
            "background" => {
                if apply_background_shorthand(visual, node_flags, val, &basis, current_color) {
                    outcome.visual_changed = true;
                } else {
                    matched = false;
                }
            }

            // ----------------------------------------------------------------
            // Outline (Non-layout visual ring stored in reserved ABI padding)
            // ----------------------------------------------------------------
            "outline" => {
                let s = val.trim();
                if s.eq_ignore_ascii_case("none") || s == "0" {
                    visual.outline_style = BORDER_STYLE_NONE;
                    visual.visual_flags &= !NS_MASON_VISUAL_HAS_OUTLINE;
                    outcome.visual_changed = true;
                } else {
                    let mut width: Option<f32> = None;
                    let mut ostyle: Option<u8> = None;
                    let mut color: Option<u32> = None;
                    let mut ok = false;
                    for tok in split_top_level_ws(s) {
                        if ostyle.is_none() {
                            if let Some(st) = parse_outline_style(tok) {
                                ostyle = Some(st);
                                ok = true;
                                continue;
                            }
                        }
                        if width.is_none() {
                            if let Some(w) = parse_border_width_px(tok, &basis) {
                                width = Some(w);
                                ok = true;
                                continue;
                            }
                        }
                        if color.is_none() {
                            if tok.eq_ignore_ascii_case("invert") {
                                color = Some(current_color);
                                ok = true;
                                continue;
                            }
                            if let Some(c) = parse_and_resolve_color(tok, current_color) {
                                color = Some(c);
                                ok = true;
                                continue;
                            }
                        }
                        ok = false;
                        break;
                    }
                    if ok {
                        let st = ostyle.unwrap_or(BORDER_STYLE_NONE);
                        let w = width.unwrap_or(if st != BORDER_STYLE_NONE { 3.0 } else { 0.0 });
                        visual.outline_style = st;
                        if st != BORDER_STYLE_NONE && w > 0.0 {
                            visual.visual_flags |= NS_MASON_VISUAL_HAS_OUTLINE;
                            *node_flags |= NS_MASON_NODE_HAS_PAINT;
                        } else {
                            visual.visual_flags &= !NS_MASON_VISUAL_HAS_OUTLINE;
                        }
                        outcome.visual_changed = true;
                    } else {
                        matched = false;
                    }
                }
            }
            "outline-width" => {
                if let Some(w) = parse_border_width_px(val, &basis) {
                    if w > 0.0 && visual.outline_style != BORDER_STYLE_NONE {
                        visual.visual_flags |= NS_MASON_VISUAL_HAS_OUTLINE;
                        *node_flags |= NS_MASON_NODE_HAS_PAINT;
                    } else if w <= 0.0 {
                        visual.visual_flags &= !NS_MASON_VISUAL_HAS_OUTLINE;
                    }
                    outcome.visual_changed = true;
                } else {
                    matched = false;
                }
            }
            "outline-style" => {
                if let Some(st) = parse_outline_style(val) {
                    visual.outline_style = st;
                    if st != BORDER_STYLE_NONE {
                        visual.visual_flags |= NS_MASON_VISUAL_HAS_OUTLINE;
                        *node_flags |= NS_MASON_NODE_HAS_PAINT;
                    } else {
                        visual.visual_flags &= !NS_MASON_VISUAL_HAS_OUTLINE;
                    }
                    outcome.visual_changed = true;
                } else {
                    matched = false;
                }
            }
            "outline-color" => {
                if val.eq_ignore_ascii_case("invert")
                    || parse_and_resolve_color(val, current_color).is_some()
                {
                    outcome.visual_changed = true;
                } else {
                    matched = false;
                }
            }
            "outline-offset" => {
                if let Some(lv) = parse_css_length(val, &basis) {
                    if lv.resolve_px(None).is_some() {
                        outcome.visual_changed = true;
                    } else {
                        matched = false;
                    }
                } else {
                    matched = false;
                }
            }

            // ----------------------------------------------------------------
            // Shadows, Filters, Clip-Path, Transform, Opacity, Visibility, Blend
            // ----------------------------------------------------------------
            "box-shadow" => {
                let (shadows, cnt) = parse_box_shadows(val, &basis, current_color);
                visual.box_shadows = shadows;
                visual.box_shadow_count = cnt;
                if cnt > 0 {
                    visual.visual_flags |= NS_MASON_VISUAL_HAS_BOX_SHADOW;
                    *node_flags |= NS_MASON_NODE_HAS_PAINT;
                } else {
                    visual.visual_flags &= !NS_MASON_VISUAL_HAS_BOX_SHADOW;
                }
                outcome.visual_changed = true;
            }
            "text-shadow" => {
                let (shadows, cnt) = parse_text_shadows(val, &basis, current_color);
                visual.text.text_shadows = shadows;
                visual.text.text_shadow_count = cnt;
                if cnt > 0 {
                    visual.visual_flags |= NS_MASON_VISUAL_HAS_TEXT_STYLE;
                    *node_flags |= NS_MASON_NODE_HAS_PAINT;
                }
                outcome.visual_changed = true;
            }
            "filter" => {
                let (ops, cnt) =
                    parse_filter_list::<NS_MASON_MAX_FILTERS>(val, &basis, current_color);
                visual.filters = ops;
                visual.filter_count = cnt;
                if cnt > 0 {
                    visual.visual_flags |= NS_MASON_VISUAL_HAS_FILTER;
                    *node_flags |= NS_MASON_NODE_HAS_PAINT;
                } else {
                    visual.visual_flags &= !NS_MASON_VISUAL_HAS_FILTER;
                }
                outcome.visual_changed = true;
            }
            "backdrop-filter" | "-webkit-backdrop-filter" => {
                let (ops, cnt) =
                    parse_filter_list::<NS_MASON_MAX_BACKDROP_FILTERS>(val, &basis, current_color);
                visual.backdrop_filters = ops;
                visual.backdrop_filter_count = cnt;
                if cnt > 0 {
                    visual.visual_flags |= NS_MASON_VISUAL_HAS_BACKDROP;
                    *node_flags |= NS_MASON_NODE_HAS_PAINT;
                } else {
                    visual.visual_flags &= !NS_MASON_VISUAL_HAS_BACKDROP;
                }
                outcome.visual_changed = true;
            }
            "clip-path" | "-webkit-clip-path" => {
                if let Some(cp) = parse_clip_path(val, &basis) {
                    visual.clip_path = cp;
                    if cp.kind != CLIP_PATH_NONE {
                        visual.visual_flags |= NS_MASON_VISUAL_HAS_CLIP_PATH;
                        *node_flags |= NS_MASON_NODE_CLIPS;
                    } else {
                        visual.visual_flags &= !NS_MASON_VISUAL_HAS_CLIP_PATH;
                    }
                    outcome.visual_changed = true;
                } else {
                    matched = false;
                }
            }
            "transform" => {
                if parse_transform(val, &basis, &mut visual.transform) {
                    if visual.transform.has_transform != 0 {
                        visual.visual_flags |= NS_MASON_VISUAL_HAS_TRANSFORM;
                        *node_flags |= NS_MASON_NODE_HAS_TRANSFORM;
                    } else {
                        visual.visual_flags &= !NS_MASON_VISUAL_HAS_TRANSFORM;
                        *node_flags &= !NS_MASON_NODE_HAS_TRANSFORM;
                    }
                    outcome.visual_changed = true;
                } else {
                    matched = false;
                }
            }
            "transform-origin" => {
                if parse_transform_origin(val, &basis, &mut visual.transform) {
                    outcome.visual_changed = true;
                } else {
                    matched = false;
                }
            }
            "opacity" => {
                if let Some(op) = parse_number_or_percent_ratio(val) {
                    let clamped = op.clamp(0.0, 1.0);
                    visual.opacity = clamped;
                    if clamped < 0.999 {
                        visual.visual_flags |= NS_MASON_VISUAL_HAS_OPACITY;
                        *node_flags |= NS_MASON_NODE_HAS_OPACITY;
                    } else {
                        visual.visual_flags &= !NS_MASON_VISUAL_HAS_OPACITY;
                        *node_flags &= !NS_MASON_NODE_HAS_OPACITY;
                    }
                    outcome.visual_changed = true;
                } else {
                    matched = false;
                }
            }
            "visibility" => {
                if let Some(vis) = parse_visibility(val) {
                    let prev_collapsed = (*node_flags & NS_MASON_NODE_COLLAPSED) != 0;
                    visual.visibility = vis;
                    if vis == 2 {
                        *node_flags |= NS_MASON_NODE_COLLAPSED;
                    } else {
                        *node_flags &= !NS_MASON_NODE_COLLAPSED;
                    }
                    let next_collapsed = (*node_flags & NS_MASON_NODE_COLLAPSED) != 0;
                    if prev_collapsed != next_collapsed {
                        outcome.layout_changed = true;
                    }
                    outcome.visual_changed = true;
                } else {
                    matched = false;
                }
            }
            "mix-blend-mode" => {
                if let Some(bm) = parse_mix_blend_mode(val) {
                    visual.mix_blend_mode = bm;
                    if bm != 0 {
                        visual.visual_flags |= NS_MASON_VISUAL_HAS_BLEND_MODE;
                        *node_flags |= NS_MASON_NODE_HAS_PAINT;
                    } else {
                        visual.visual_flags &= !NS_MASON_VISUAL_HAS_BLEND_MODE;
                    }
                    outcome.visual_changed = true;
                } else {
                    matched = false;
                }
            }

            // ----------------------------------------------------------------
            // Typography & Text Decoration
            // ----------------------------------------------------------------
            "color" => {
                if let Some(rgba) = parse_and_resolve_color(val, current_color) {
                    visual.text.color = rgba;
                    current_color = rgba;
                    visual.visual_flags |= NS_MASON_VISUAL_HAS_TEXT_STYLE;
                    *node_flags |= NS_MASON_NODE_HAS_PAINT;
                    outcome.visual_changed = true;
                } else {
                    matched = false;
                }
            }
            "font-size" => {
                if let Some(lv) =
                    parse_css_length_with_ref(val, &font_size_basis, Some(parent_font_px))
                {
                    if let Some(px) = lv.resolve_px(Some(parent_font_px)) {
                        if px > 0.0 {
                            visual.text.font_size = px;
                            visual.visual_flags |= NS_MASON_VISUAL_HAS_TEXT_STYLE;
                            outcome.visual_changed = true;
                            outcome.layout_changed = true;
                        }
                    }
                } else {
                    matched = false;
                }
            }
            "font-family" => {
                outcome.font_family_hash = Some(fnv1a_hash_trimmed(val));
                outcome.visual_changed = true;
            }
            "font-weight" => {
                if let Some(w) = parse_font_weight(val) {
                    visual.text.font_weight = w;
                    visual.visual_flags |= NS_MASON_VISUAL_HAS_TEXT_STYLE;
                    outcome.visual_changed = true;
                } else {
                    matched = false;
                }
            }
            "font-style" => {
                if let Some(fs) = parse_font_style(val) {
                    visual.text.font_style = fs;
                    visual.visual_flags |= NS_MASON_VISUAL_HAS_TEXT_STYLE;
                    outcome.visual_changed = true;
                } else {
                    matched = false;
                }
            }
            "font-stretch" => {
                if let Some(fs) = parse_font_stretch(val) {
                    visual.text.font_stretch = fs;
                    visual.visual_flags |= NS_MASON_VISUAL_HAS_TEXT_STYLE;
                    outcome.visual_changed = true;
                } else {
                    matched = false;
                }
            }
            "line-height" => {
                if val.eq_ignore_ascii_case("normal") {
                    visual.text.line_height = 0.0;
                    visual.text.line_height_is_px = 0;
                    visual.visual_flags |= NS_MASON_VISUAL_HAS_TEXT_STYLE;
                    outcome.visual_changed = true;
                } else if let Ok(mult) = val.parse::<f32>() {
                    if mult.is_finite() && mult >= 0.0 {
                        visual.text.line_height = mult;
                        visual.text.line_height_is_px = 0;
                        visual.visual_flags |= NS_MASON_VISUAL_HAS_TEXT_STYLE;
                        outcome.visual_changed = true;
                    }
                } else if let Some(lv) = parse_css_length(val, &basis) {
                    match lv {
                        CssLengthValue::Percent(pct) => {
                            visual.text.line_height = pct;
                            visual.text.line_height_is_px = 0;
                        }
                        _ => {
                            visual.text.line_height = lv.resolve_px_or_zero(Some(node_font_px));
                            visual.text.line_height_is_px = 1;
                        }
                    }
                    visual.visual_flags |= NS_MASON_VISUAL_HAS_TEXT_STYLE;
                    outcome.visual_changed = true;
                } else {
                    matched = false;
                }
            }
            "letter-spacing" => {
                if val.eq_ignore_ascii_case("normal") {
                    visual.text.letter_spacing = 0.0;
                    visual.visual_flags |= NS_MASON_VISUAL_HAS_TEXT_STYLE;
                    outcome.visual_changed = true;
                } else if let Some(lv) = parse_css_length(val, &basis) {
                    if let Some(px) = lv.resolve_px(Some(node_font_px)) {
                        visual.text.letter_spacing = px;
                        visual.visual_flags |= NS_MASON_VISUAL_HAS_TEXT_STYLE;
                        outcome.visual_changed = true;
                    }
                } else {
                    matched = false;
                }
            }
            "word-spacing" => {
                if val.eq_ignore_ascii_case("normal") {
                    visual.text.word_spacing = 0.0;
                    visual.visual_flags |= NS_MASON_VISUAL_HAS_TEXT_STYLE;
                    outcome.visual_changed = true;
                } else if let Some(lv) = parse_css_length(val, &basis) {
                    if let Some(px) = lv.resolve_px(Some(node_font_px)) {
                        visual.text.word_spacing = px;
                        visual.visual_flags |= NS_MASON_VISUAL_HAS_TEXT_STYLE;
                        outcome.visual_changed = true;
                    }
                } else {
                    matched = false;
                }
            }
            "text-align" => {
                if let Some(ta) = parse_text_align(val) {
                    visual.text.text_align = ta;
                    visual.visual_flags |= NS_MASON_VISUAL_HAS_TEXT_STYLE;
                    outcome.visual_changed = true;
                } else {
                    matched = false;
                }
            }
            "text-decoration" => {
                let mut ok = false;
                let mut line_mask = 0u8;
                let mut saw_line = false;
                for tok in split_top_level_ws(val) {
                    if let Some(dl) = parse_text_decoration_line(tok) {
                        saw_line = true;
                        if dl == 0 {
                            line_mask = 0;
                        } else {
                            line_mask |= dl;
                        }
                        ok = true;
                    } else if let Some(ds) = parse_text_decoration_style(tok) {
                        visual.text.decoration_style = ds;
                        ok = true;
                    } else if let Some(c) = parse_and_resolve_color(tok, current_color) {
                        visual.text.decoration_color = c;
                        ok = true;
                    } else if let Some(lv) = parse_css_length(tok, &basis) {
                        if let Some(px) = lv.resolve_px(Some(node_font_px)) {
                            visual.text.decoration_thickness = px.max(0.0);
                            ok = true;
                        }
                    }
                }
                if saw_line {
                    visual.text.decoration_line = line_mask;
                }
                if ok {
                    visual.visual_flags |= NS_MASON_VISUAL_HAS_TEXT_STYLE;
                    outcome.visual_changed = true;
                } else {
                    matched = false;
                }
            }
            "text-decoration-line" => {
                if let Some(dl) = parse_text_decoration_line(val) {
                    visual.text.decoration_line = dl;
                    visual.visual_flags |= NS_MASON_VISUAL_HAS_TEXT_STYLE;
                    outcome.visual_changed = true;
                } else {
                    matched = false;
                }
            }
            "text-decoration-style" => {
                if let Some(ds) = parse_text_decoration_style(val) {
                    visual.text.decoration_style = ds;
                    visual.visual_flags |= NS_MASON_VISUAL_HAS_TEXT_STYLE;
                    outcome.visual_changed = true;
                } else {
                    matched = false;
                }
            }
            "text-decoration-color" => {
                if let Some(c) = parse_and_resolve_color(val, current_color) {
                    visual.text.decoration_color = c;
                    visual.visual_flags |= NS_MASON_VISUAL_HAS_TEXT_STYLE;
                    outcome.visual_changed = true;
                } else {
                    matched = false;
                }
            }
            "text-decoration-thickness" => {
                if val.eq_ignore_ascii_case("auto") || val.eq_ignore_ascii_case("from-font") {
                    visual.text.decoration_thickness = 0.0;
                    visual.visual_flags |= NS_MASON_VISUAL_HAS_TEXT_STYLE;
                    outcome.visual_changed = true;
                } else if let Some(lv) = parse_css_length(val, &basis) {
                    if let Some(px) = lv.resolve_px(Some(node_font_px)) {
                        visual.text.decoration_thickness = px.max(0.0);
                        visual.visual_flags |= NS_MASON_VISUAL_HAS_TEXT_STYLE;
                        outcome.visual_changed = true;
                    }
                } else {
                    matched = false;
                }
            }
            "text-transform" => {
                if let Some(tt) = parse_text_transform(val) {
                    visual.text.text_transform = tt;
                    visual.visual_flags |= NS_MASON_VISUAL_HAS_TEXT_STYLE;
                    outcome.visual_changed = true;
                } else {
                    matched = false;
                }
            }
            "text-overflow" => {
                if let Some(to) = parse_text_overflow(val) {
                    visual.text.text_overflow = to;
                    visual.visual_flags |= NS_MASON_VISUAL_HAS_TEXT_STYLE;
                    outcome.visual_changed = true;
                } else {
                    matched = false;
                }
            }
            "white-space" => {
                if let Some(ws) = parse_white_space(val) {
                    visual.text.white_space = ws;
                    visual.visual_flags |= NS_MASON_VISUAL_HAS_TEXT_STYLE;
                    outcome.visual_changed = true;
                } else {
                    matched = false;
                }
            }
            "text-wrap" => {
                if let Some(tw) = parse_text_wrap(val) {
                    visual.text.text_wrap = tw;
                    visual.visual_flags |= NS_MASON_VISUAL_HAS_TEXT_STYLE;
                    outcome.visual_changed = true;
                } else {
                    matched = false;
                }
            }
            "text-indent" => {
                if let Some(lv) = parse_css_length(val, &basis) {
                    if let Some(px) = lv.resolve_px(opt_pos(basis.vw)) {
                        visual.text.text_indent = px;
                        visual.visual_flags |= NS_MASON_VISUAL_HAS_TEXT_STYLE;
                        outcome.visual_changed = true;
                    }
                } else {
                    matched = false;
                }
            }
            "line-clamp" | "-webkit-line-clamp" => {
                if val.eq_ignore_ascii_case("none") {
                    visual.text.line_clamp = 0;
                    visual.visual_flags |= NS_MASON_VISUAL_HAS_TEXT_STYLE;
                    outcome.visual_changed = true;
                } else if let Ok(n) = val.parse::<u16>() {
                    visual.text.line_clamp = n;
                    visual.visual_flags |= NS_MASON_VISUAL_HAS_TEXT_STYLE;
                    outcome.visual_changed = true;
                } else {
                    matched = false;
                }
            }
            "vertical-align" => {
                if let Some(va) = parse_vertical_align(val) {
                    visual.text.vertical_align = va;
                    visual.visual_flags |= NS_MASON_VISUAL_HAS_TEXT_STYLE;
                    outcome.visual_changed = true;
                } else {
                    matched = false;
                }
            }
            "caret-color" => {
                if val.eq_ignore_ascii_case("auto") {
                    visual.text.caret_color = 0;
                    outcome.visual_changed = true;
                } else if let Some(c) = parse_and_resolve_color(val, current_color) {
                    visual.text.caret_color = c;
                    visual.visual_flags |= NS_MASON_VISUAL_HAS_TEXT_STYLE;
                    outcome.visual_changed = true;
                } else {
                    matched = false;
                }
            }
            "font-variant-numeric" => {
                if let Some(fvn) = parse_font_variant_numeric(val) {
                    visual.text.font_variant_numeric = fvn;
                    visual.visual_flags |= NS_MASON_VISUAL_HAS_TEXT_STYLE;
                    outcome.visual_changed = true;
                } else {
                    matched = false;
                }
            }

            // ----------------------------------------------------------------
            // Replaced Content, Pointer Events, Cursor, List Style
            // ----------------------------------------------------------------
            "object-fit" => {
                if let Some(of) = parse_object_fit(val) {
                    visual.object_fit = of;
                    outcome.visual_changed = true;
                } else {
                    matched = false;
                }
            }
            "object-position" => {
                let toks = split_top_level_ws(val);
                if let Some((ox, oy, pct)) = parse_position_pair(&toks, &basis) {
                    visual.object_pos_x = ox;
                    visual.object_pos_y = oy;
                    visual.object_pos_is_pct = pct;
                    outcome.visual_changed = true;
                } else {
                    matched = false;
                }
            }
            "pointer-events" => {
                if let Some(pe) = parse_pointer_events(val) {
                    visual.pointer_events = pe;
                    outcome.visual_changed = true;
                } else {
                    matched = false;
                }
            }
            "user-select" | "-webkit-user-select" => {
                if let Some(us) = parse_user_select(val) {
                    visual.user_select = us;
                    outcome.visual_changed = true;
                } else {
                    matched = false;
                }
            }
            "cursor" => {
                if let Some(cur) = parse_cursor(val) {
                    visual.cursor = cur;
                    outcome.visual_changed = true;
                } else {
                    matched = false;
                }
            }
            "list-style" => {
                let mut ok = false;
                for tok in split_top_level_ws(val) {
                    if let Some(t) = parse_list_style_type(tok) {
                        visual.list_style_type = t;
                        ok = true;
                    } else if let Some(pos) = parse_list_style_position(tok) {
                        visual.list_style_position = pos;
                        ok = true;
                    }
                }
                if ok {
                    outcome.visual_changed = true;
                } else {
                    matched = false;
                }
            }
            "list-style-type" => {
                if let Some(t) = parse_list_style_type(val) {
                    visual.list_style_type = t;
                    outcome.visual_changed = true;
                } else {
                    matched = false;
                }
            }
            "list-style-position" => {
                if let Some(pos) = parse_list_style_position(val) {
                    visual.list_style_position = pos;
                    outcome.visual_changed = true;
                } else {
                    matched = false;
                }
            }

            _ => {
                matched = false;
            }
        }

        if matched {
            outcome.applied_count += 1;
        }
    }

    // Re-resolve physical-vs-logical precedence whenever logical properties or direction/writing-mode were touched
    if touched_logical {
        if let Some(ls) = style.logical.as_ref() {
            let mut stored_inset = style.stored_inset;
            ls.resolve_all(
                style.direction,
                style.writing_mode,
                &mut style.taffy.margin,
                &mut style.taffy.padding,
                &mut stored_inset,
                &mut style.taffy.border,
                &mut style.taffy.size,
                &mut style.taffy.min_size,
                &mut style.taffy.max_size,
                Some(&mut visual.border.width),
                Some(&mut visual.border.color),
                Some(&mut visual.border.style),
                Some((
                    &mut visual.border.radius_x,
                    &mut visual.border.radius_y,
                    &mut visual.border.radius_is_percent,
                )),
            );
            style.stored_inset = stored_inset;
            style.sync_inset_for_position();
            sync_border_flags(visual, node_flags);
            sync_radius_flags(visual, node_flags);
        }
    }

    outcome
}

// ============================================================================
// Declaration Splitter & Property Helpers
// ============================================================================

/// Split a CSS declaration block into `(property, value)` pairs with `!important` stripped.
pub fn parse_declaration_list(input: &str) -> Vec<(&str, &str)> {
    let mut out = Vec::new();
    let bytes = input.as_bytes();
    let n = bytes.len();
    let mut start = 0usize;
    let mut depth = 0u32;
    let mut quote: u8 = 0;
    let mut i = 0usize;

    while i <= n {
        let is_end = i == n;
        if !is_end {
            let b = bytes[i];
            if quote != 0 {
                if b == quote && (i == 0 || bytes[i - 1] != b'\\') {
                    quote = 0;
                }
                i += 1;
                continue;
            }
            // Skip /* ... */ CSS comments cleanly
            if b == b'/' && i + 1 < n && bytes[i + 1] == b'*' {
                i += 2;
                while i + 1 < n && !(bytes[i] == b'*' && bytes[i + 1] == b'/') {
                    i += 1;
                }
                i = (i + 2).min(n);
                continue;
            }
            if b == b'"' || b == b'\'' {
                quote = b;
                i += 1;
                continue;
            }
            if b == b'(' {
                depth += 1;
                i += 1;
                continue;
            }
            if b == b')' {
                depth = depth.saturating_sub(1);
                i += 1;
                continue;
            }
            if b != b';' || depth != 0 {
                i += 1;
                continue;
            }
        }

        let chunk = strip_leading_comments(input[start..i].trim());
        if let Some(colon) = find_top_level_colon(chunk) {
            let prop = chunk[..colon].trim();
            let raw_val = strip_important(chunk[colon + 1..].trim());
            if !prop.is_empty() && !raw_val.is_empty() {
                out.push((prop, raw_val));
            }
        }
        start = i + 1;
        i += 1;
    }

    out
}

fn strip_leading_comments(mut s: &str) -> &str {
    loop {
        s = s.trim_start();
        if let Some(rest) = s.strip_prefix("/*") {
            if let Some(end) = rest.find("*/") {
                s = &rest[end + 2..];
                continue;
            }
        }
        break;
    }
    s
}

fn find_top_level_colon(s: &str) -> Option<usize> {
    let bytes = s.as_bytes();
    let mut depth = 0u32;
    let mut quote: u8 = 0;
    for (i, &b) in bytes.iter().enumerate() {
        if quote != 0 {
            if b == quote && (i == 0 || bytes[i - 1] != b'\\') {
                quote = 0;
            }
            continue;
        }
        match b {
            b'"' | b'\'' => quote = b,
            b'(' => depth += 1,
            b')' => depth = depth.saturating_sub(1),
            b':' if depth == 0 => return Some(i),
            _ => {}
        }
    }
    None
}

fn strip_important(s: &str) -> &str {
    let trimmed = s.trim_end();
    if let Some(bang) = trimmed.rfind('!') {
        let after = trimmed[bang + 1..].trim();
        if after.eq_ignore_ascii_case("important") {
            return trimmed[..bang].trim_end();
        }
    }
    trimmed
}

#[inline]
fn opt_pos(v: f32) -> Option<f32> {
    (v.is_finite() && v > 0.0).then_some(v)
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

fn apply_phys_min_size(style: &mut NodeStyle, is_height: bool, lv: CssLengthValue, fallback_ref: f32) {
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

fn apply_phys_max_size(style: &mut NodeStyle, is_height: bool, lv: CssLengthValue, fallback_ref: f32) {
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

fn apply_phys_margin(style: &mut NodeStyle, edge: PhysicalEdge, lv: CssLengthValue, fallback_ref: f32) {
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

fn apply_log_margin(style: &mut NodeStyle, edge: LogicalEdge, lv: CssLengthValue, fallback_ref: f32) {
    let v = lv.to_length_percentage_auto(opt_pos(fallback_ref));
    let phys = map_logical_edge(edge, style.direction, style.writing_mode);
    set_rect_edge(&mut style.taffy.margin, phys, v);
    style.logical_mut().set_log_margin(edge, v);
    if let Some(mc) = lv.as_mixed_calc() {
        style.calc_mut().margin[phys as usize] = Some(mc);
    }
}

fn apply_phys_padding(style: &mut NodeStyle, edge: PhysicalEdge, lv: CssLengthValue, fallback_ref: f32) {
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

fn apply_log_padding(style: &mut NodeStyle, edge: LogicalEdge, lv: CssLengthValue, fallback_ref: f32) {
    let v = lv.to_length_percentage(opt_pos(fallback_ref));
    let phys = map_logical_edge(edge, style.direction, style.writing_mode);
    set_rect_edge(&mut style.taffy.padding, phys, v);
    style.logical_mut().set_log_padding(edge, v);
    if let Some(mc) = lv.as_mixed_calc() {
        style.calc_mut().padding[phys as usize] = Some(mc);
    }
}

fn apply_phys_inset(style: &mut NodeStyle, edge: PhysicalEdge, lv: CssLengthValue, fallback_ref: f32) {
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

fn apply_log_inset(style: &mut NodeStyle, edge: LogicalEdge, lv: CssLengthValue, fallback_ref: f32) {
    let v = lv.to_length_percentage_auto(opt_pos(fallback_ref));
    let phys = map_logical_edge(edge, style.direction, style.writing_mode);
    set_rect_edge(&mut style.stored_inset, phys, v);
    style.sync_inset_for_position();
    style.logical_mut().set_log_inset(edge, v);
    if let Some(mc) = lv.as_mixed_calc() {
        style.calc_mut().inset[phys as usize] = Some(mc);
    }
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

fn sync_border_flags(visual: &mut NsVisualStyle, node_flags: &mut u32) {
    let has_border = (0..4).any(|i| visual.border.width[i] > 0.0 && visual.border.style[i] != BORDER_STYLE_NONE);
    if has_border {
        visual.visual_flags |= NS_MASON_VISUAL_HAS_BORDER;
        *node_flags |= NS_MASON_NODE_HAS_PAINT;
    } else {
        visual.visual_flags &= !NS_MASON_VISUAL_HAS_BORDER;
    }
}

fn sync_radius_flags(visual: &mut NsVisualStyle, node_flags: &mut u32) {
    let has_r = (0..4).any(|i| visual.border.radius_x[i] > 0.0 || visual.border.radius_y[i] > 0.0);
    if has_r {
        visual.visual_flags |= NS_MASON_VISUAL_HAS_RADIUS;
        *node_flags |= NS_MASON_NODE_HAS_PAINT;
    } else {
        visual.visual_flags &= !NS_MASON_VISUAL_HAS_RADIUS;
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

fn apply_background_shorthand(
    visual: &mut NsVisualStyle,
    node_flags: &mut u32,
    val: &str,
    basis: &CssBasis,
    current_color: u32,
) -> bool {
    let s = val.trim();
    if s.eq_ignore_ascii_case("none") || s.eq_ignore_ascii_case("transparent") {
        visual.background_color = 0;
        visual.gradient_count = 0;
        visual.visual_flags &= !(NS_MASON_VISUAL_HAS_BG_COLOR | NS_MASON_VISUAL_HAS_GRADIENT);
        return true;
    }

    let mut matched = false;
    let mut grad_idx = 0usize;
    let mut saw_color = false;
    // Support comma-separated background layers (each may contain a gradient and/or final bg color)
    for layer in split_top_level_char(s, b',') {
        for tok in split_top_level_ws(layer) {
            if grad_idx < visual.gradients.len() {
                if let Some(g) = parse_single_gradient(tok, basis, current_color) {
                    visual.gradients[grad_idx] = g;
                    grad_idx += 1;
                    matched = true;
                    continue;
                }
            }
            if let Some(rgba) = parse_and_resolve_color(tok, current_color) {
                visual.background_color = rgba;
                saw_color = true;
                if (rgba & 0xFF) != 0 {
                    visual.visual_flags |= NS_MASON_VISUAL_HAS_BG_COLOR;
                    *node_flags |= NS_MASON_NODE_HAS_PAINT;
                } else {
                    visual.visual_flags &= !NS_MASON_VISUAL_HAS_BG_COLOR;
                }
                matched = true;
                continue;
            }
            if let Some(bc) = parse_background_clip(tok) {
                visual.background_clip = bc;
                matched = true;
            } else if let Some(bs) = parse_background_size_mode(tok) {
                visual.background_size_mode = bs;
                matched = true;
            } else if let Some(br) = parse_background_repeat(tok) {
                visual.background_repeat = br;
                matched = true;
            }
        }
    }

    if matched {
        if grad_idx > 0 {
            visual.gradient_count = grad_idx as u8;
            visual.visual_flags |= NS_MASON_VISUAL_HAS_GRADIENT;
            *node_flags |= NS_MASON_NODE_HAS_PAINT;
        } else {
            visual.gradient_count = 0;
            visual.visual_flags &= !NS_MASON_VISUAL_HAS_GRADIENT;
        }
        if !saw_color {
            visual.background_color = 0;
            visual.visual_flags &= !NS_MASON_VISUAL_HAS_BG_COLOR;
        }
    }
    matched
}

fn parse_gap_length(val: &str, basis: &CssBasis) -> Option<CssLengthValue> {
    if val.trim().eq_ignore_ascii_case("normal") {
        return Some(CssLengthValue::Px(0.0));
    }
    parse_css_length(val, basis)
}

fn parse_1_to_4_lengths(val: &str, basis: &CssBasis) -> Option<[CssLengthValue; 4]> {
    let mut list = Vec::new();
    for t in split_top_level_ws(val) {
        list.push(parse_css_length(t, basis)?);
    }
    expand_four_values(&list)
}

fn parse_1_or_2_lengths(val: &str, basis: &CssBasis) -> Option<(CssLengthValue, CssLengthValue)> {
    let toks = split_top_level_ws(val);
    match toks.len() {
        1 => {
            let a = parse_css_length(toks[0], basis)?;
            Some((a, a))
        }
        2 => {
            let a = parse_css_length(toks[0], basis)?;
            let b = parse_css_length(toks[1], basis)?;
            Some((a, b))
        }
        _ => None,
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

fn parse_direction(val: &str) -> Option<u8> {
    match val.trim().to_ascii_lowercase().as_str() {
        "ltr" => Some(DIR_LTR),
        "rtl" => Some(DIR_RTL),
        _ => None,
    }
}

fn parse_writing_mode(val: &str) -> Option<u8> {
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
