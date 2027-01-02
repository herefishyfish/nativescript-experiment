//! Single-pass CSS declaration block parser (`apply_css_block`).
//!
//! Splits top-level `;` declarations (respecting quotes, nested parentheses, and `/* ... */`
//! comments), strips `!important`, pre-scans `color`, `font-size`, `direction`, and `writing-mode`
//! so `currentColor`, `em`, and logical properties resolve accurately regardless of order, then
//! applies every layout, logical, shorthand, visual, and typography property in source order.

mod borders;
mod box_model;
mod flex_grid;
mod flow_sizing;
mod parser;
mod typography;
mod visual_props;

pub use parser::parse_declaration_list;

use crate::css::calc::{parse_css_length_with_ref, CssBasis};
use crate::css::color::parse_and_resolve_color;
use crate::css::visual::NsVisualStyle;
use crate::style::NodeStyle;

/// Result summary from applying a CSS declaration block to a node.
#[derive(Copy, Clone, Debug, Default)]
pub struct ApplyCssOutcome {
    pub applied_count: u32,
    pub layout_changed: bool,
    pub visual_changed: bool,
    pub grid_areas_changed: bool,
    pub font_family_hash: Option<u64>,
}

pub(super) struct DeclCtx<'a> {
    pub style: &'a mut NodeStyle,
    pub visual: &'a mut NsVisualStyle,
    pub node_flags: &'a mut u32,
    pub outcome: &'a mut ApplyCssOutcome,
    pub basis: CssBasis,
    pub font_size_basis: CssBasis,
    pub parent_font_px: f32,
    pub node_font_px: f32,
    pub current_color: u32,
    pub touched_logical: bool,
}

#[inline]
pub(super) fn opt_pos(v: f32) -> Option<f32> {
    (v.is_finite() && v > 0.0).then_some(v)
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
            if let Some(lv) =
                parse_css_length_with_ref(val, &font_size_basis, Some(parent_font_px))
            {
                if let Some(px) = lv.resolve_px(Some(parent_font_px)) {
                    if px > 0.0 {
                        node_font_px = px;
                    }
                }
            }
        } else if prop.eq_ignore_ascii_case("direction") {
            if let Some(d) = flow_sizing::parse_direction(val) {
                active_dir = d;
            }
        } else if prop.eq_ignore_ascii_case("writing-mode") {
            if let Some(wm) = flow_sizing::parse_writing_mode(val) {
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

    let touched_logical = {
        let mut ctx = DeclCtx {
            style,
            visual,
            node_flags,
            outcome: &mut outcome,
            basis,
            font_size_basis,
            parent_font_px,
            node_font_px,
            current_color,
            touched_logical: false,
        };

        for (prop_raw, val) in decls {
            let prop = prop_raw.to_ascii_lowercase();
            let p = prop.as_str();
            let matched = flow_sizing::apply_flow_sizing_prop(&mut ctx, p, val)
                .or_else(|| flex_grid::apply_flex_grid_prop(&mut ctx, p, val))
                .or_else(|| box_model::apply_box_model_prop(&mut ctx, p, val))
                .or_else(|| borders::apply_border_prop(&mut ctx, p, val))
                .or_else(|| visual_props::apply_visual_prop(&mut ctx, p, val))
                .or_else(|| typography::apply_typography_prop(&mut ctx, p, val))
                .unwrap_or(false);

            if matched {
                ctx.outcome.applied_count += 1;
            }
        }

        ctx.touched_logical
    };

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
            borders::sync_border_flags(visual, node_flags);
            borders::sync_radius_flags(visual, node_flags);
        }
    }

    outcome
}
