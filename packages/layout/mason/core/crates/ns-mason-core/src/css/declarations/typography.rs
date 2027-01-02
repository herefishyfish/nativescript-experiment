//! Typography and text decoration property handlers.

use crate::css::calc::{parse_css_length, parse_css_length_with_ref, CssLengthValue};
use crate::css::color::parse_and_resolve_color;
use crate::css::visual::{
    parse_font_stretch, parse_font_style, parse_font_variant_numeric, parse_font_weight,
    parse_text_align, parse_text_decoration_line, parse_text_decoration_style,
    parse_text_overflow, parse_text_transform, parse_text_wrap, parse_vertical_align,
    parse_white_space, split_top_level_ws, NS_MASON_VISUAL_HAS_TEXT_STYLE,
};
use crate::types::NS_MASON_NODE_HAS_PAINT;

use super::parser::fnv1a_hash_trimmed;
use super::{opt_pos, DeclCtx};

pub(super) fn apply_typography_prop(ctx: &mut DeclCtx<'_>, p: &str, val: &str) -> Option<bool> {
    let mut matched = true;

    match p {
        // ----------------------------------------------------------------
        // Typography & Text Decoration
        // ----------------------------------------------------------------
        "color" => {
            if let Some(rgba) = parse_and_resolve_color(val, ctx.current_color) {
                ctx.visual.text.color = rgba;
                ctx.current_color = rgba;
                ctx.visual.visual_flags |= NS_MASON_VISUAL_HAS_TEXT_STYLE;
                *ctx.node_flags |= NS_MASON_NODE_HAS_PAINT;
                ctx.outcome.visual_changed = true;
            } else {
                matched = false;
            }
        }
        "font-size" => {
            if let Some(lv) =
                parse_css_length_with_ref(val, &ctx.font_size_basis, Some(ctx.parent_font_px))
            {
                if let Some(px) = lv.resolve_px(Some(ctx.parent_font_px)) {
                    if px > 0.0 {
                        ctx.visual.text.font_size = px;
                        ctx.visual.visual_flags |= NS_MASON_VISUAL_HAS_TEXT_STYLE;
                        ctx.outcome.visual_changed = true;
                        ctx.outcome.layout_changed = true;
                    }
                }
            } else {
                matched = false;
            }
        }
        "font-family" => {
            ctx.outcome.font_family_hash = Some(fnv1a_hash_trimmed(val));
            ctx.outcome.visual_changed = true;
        }
        "font-weight" => {
            if let Some(w) = parse_font_weight(val) {
                ctx.visual.text.font_weight = w;
                ctx.visual.visual_flags |= NS_MASON_VISUAL_HAS_TEXT_STYLE;
                ctx.outcome.visual_changed = true;
            } else {
                matched = false;
            }
        }
        "font-style" => {
            if let Some(fs) = parse_font_style(val) {
                ctx.visual.text.font_style = fs;
                ctx.visual.visual_flags |= NS_MASON_VISUAL_HAS_TEXT_STYLE;
                ctx.outcome.visual_changed = true;
            } else {
                matched = false;
            }
        }
        "font-stretch" => {
            if let Some(fs) = parse_font_stretch(val) {
                ctx.visual.text.font_stretch = fs;
                ctx.visual.visual_flags |= NS_MASON_VISUAL_HAS_TEXT_STYLE;
                ctx.outcome.visual_changed = true;
            } else {
                matched = false;
            }
        }
        "line-height" => {
            if val.eq_ignore_ascii_case("normal") {
                ctx.visual.text.line_height = 0.0;
                ctx.visual.text.line_height_is_px = 0;
                ctx.visual.visual_flags |= NS_MASON_VISUAL_HAS_TEXT_STYLE;
                ctx.outcome.visual_changed = true;
            } else if let Ok(mult) = val.parse::<f32>() {
                if mult.is_finite() && mult >= 0.0 {
                    ctx.visual.text.line_height = mult;
                    ctx.visual.text.line_height_is_px = 0;
                    ctx.visual.visual_flags |= NS_MASON_VISUAL_HAS_TEXT_STYLE;
                    ctx.outcome.visual_changed = true;
                }
            } else if let Some(lv) = parse_css_length(val, &ctx.basis) {
                match lv {
                    CssLengthValue::Percent(pct) => {
                        ctx.visual.text.line_height = pct;
                        ctx.visual.text.line_height_is_px = 0;
                    }
                    _ => {
                        ctx.visual.text.line_height = lv.resolve_px_or_zero(Some(ctx.node_font_px));
                        ctx.visual.text.line_height_is_px = 1;
                    }
                }
                ctx.visual.visual_flags |= NS_MASON_VISUAL_HAS_TEXT_STYLE;
                ctx.outcome.visual_changed = true;
            } else {
                matched = false;
            }
        }
        "letter-spacing" => {
            if val.eq_ignore_ascii_case("normal") {
                ctx.visual.text.letter_spacing = 0.0;
                ctx.visual.visual_flags |= NS_MASON_VISUAL_HAS_TEXT_STYLE;
                ctx.outcome.visual_changed = true;
            } else if let Some(lv) = parse_css_length(val, &ctx.basis) {
                if let Some(px) = lv.resolve_px(Some(ctx.node_font_px)) {
                    ctx.visual.text.letter_spacing = px;
                    ctx.visual.visual_flags |= NS_MASON_VISUAL_HAS_TEXT_STYLE;
                    ctx.outcome.visual_changed = true;
                }
            } else {
                matched = false;
            }
        }
        "word-spacing" => {
            if val.eq_ignore_ascii_case("normal") {
                ctx.visual.text.word_spacing = 0.0;
                ctx.visual.visual_flags |= NS_MASON_VISUAL_HAS_TEXT_STYLE;
                ctx.outcome.visual_changed = true;
            } else if let Some(lv) = parse_css_length(val, &ctx.basis) {
                if let Some(px) = lv.resolve_px(Some(ctx.node_font_px)) {
                    ctx.visual.text.word_spacing = px;
                    ctx.visual.visual_flags |= NS_MASON_VISUAL_HAS_TEXT_STYLE;
                    ctx.outcome.visual_changed = true;
                }
            } else {
                matched = false;
            }
        }
        "text-align" => {
            if let Some(ta) = parse_text_align(val) {
                ctx.visual.text.text_align = ta;
                ctx.visual.visual_flags |= NS_MASON_VISUAL_HAS_TEXT_STYLE;
                ctx.outcome.visual_changed = true;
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
                    ctx.visual.text.decoration_style = ds;
                    ok = true;
                } else if let Some(c) = parse_and_resolve_color(tok, ctx.current_color) {
                    ctx.visual.text.decoration_color = c;
                    ok = true;
                } else if let Some(lv) = parse_css_length(tok, &ctx.basis) {
                    if let Some(px) = lv.resolve_px(Some(ctx.node_font_px)) {
                        ctx.visual.text.decoration_thickness = px.max(0.0);
                        ok = true;
                    }
                }
            }
            if saw_line {
                ctx.visual.text.decoration_line = line_mask;
            }
            if ok {
                ctx.visual.visual_flags |= NS_MASON_VISUAL_HAS_TEXT_STYLE;
                ctx.outcome.visual_changed = true;
            } else {
                matched = false;
            }
        }
        "text-decoration-line" => {
            if let Some(dl) = parse_text_decoration_line(val) {
                ctx.visual.text.decoration_line = dl;
                ctx.visual.visual_flags |= NS_MASON_VISUAL_HAS_TEXT_STYLE;
                ctx.outcome.visual_changed = true;
            } else {
                matched = false;
            }
        }
        "text-decoration-style" => {
            if let Some(ds) = parse_text_decoration_style(val) {
                ctx.visual.text.decoration_style = ds;
                ctx.visual.visual_flags |= NS_MASON_VISUAL_HAS_TEXT_STYLE;
                ctx.outcome.visual_changed = true;
            } else {
                matched = false;
            }
        }
        "text-decoration-color" => {
            if let Some(c) = parse_and_resolve_color(val, ctx.current_color) {
                ctx.visual.text.decoration_color = c;
                ctx.visual.visual_flags |= NS_MASON_VISUAL_HAS_TEXT_STYLE;
                ctx.outcome.visual_changed = true;
            } else {
                matched = false;
            }
        }
        "text-decoration-thickness" => {
            if val.eq_ignore_ascii_case("auto") || val.eq_ignore_ascii_case("from-font") {
                ctx.visual.text.decoration_thickness = 0.0;
                ctx.visual.visual_flags |= NS_MASON_VISUAL_HAS_TEXT_STYLE;
                ctx.outcome.visual_changed = true;
            } else if let Some(lv) = parse_css_length(val, &ctx.basis) {
                if let Some(px) = lv.resolve_px(Some(ctx.node_font_px)) {
                    ctx.visual.text.decoration_thickness = px.max(0.0);
                    ctx.visual.visual_flags |= NS_MASON_VISUAL_HAS_TEXT_STYLE;
                    ctx.outcome.visual_changed = true;
                }
            } else {
                matched = false;
            }
        }
        "text-transform" => {
            if let Some(tt) = parse_text_transform(val) {
                ctx.visual.text.text_transform = tt;
                ctx.visual.visual_flags |= NS_MASON_VISUAL_HAS_TEXT_STYLE;
                ctx.outcome.visual_changed = true;
            } else {
                matched = false;
            }
        }
        "text-overflow" => {
            if let Some(to) = parse_text_overflow(val) {
                ctx.visual.text.text_overflow = to;
                ctx.visual.visual_flags |= NS_MASON_VISUAL_HAS_TEXT_STYLE;
                ctx.outcome.visual_changed = true;
            } else {
                matched = false;
            }
        }
        "white-space" => {
            if let Some(ws) = parse_white_space(val) {
                ctx.visual.text.white_space = ws;
                ctx.visual.visual_flags |= NS_MASON_VISUAL_HAS_TEXT_STYLE;
                ctx.outcome.visual_changed = true;
            } else {
                matched = false;
            }
        }
        "text-wrap" => {
            if let Some(tw) = parse_text_wrap(val) {
                ctx.visual.text.text_wrap = tw;
                ctx.visual.visual_flags |= NS_MASON_VISUAL_HAS_TEXT_STYLE;
                ctx.outcome.visual_changed = true;
            } else {
                matched = false;
            }
        }
        "text-indent" => {
            if let Some(lv) = parse_css_length(val, &ctx.basis) {
                if let Some(px) = lv.resolve_px(opt_pos(ctx.basis.vw)) {
                    ctx.visual.text.text_indent = px;
                    ctx.visual.visual_flags |= NS_MASON_VISUAL_HAS_TEXT_STYLE;
                    ctx.outcome.visual_changed = true;
                }
            } else {
                matched = false;
            }
        }
        "line-clamp" | "-webkit-line-clamp" => {
            if val.eq_ignore_ascii_case("none") {
                ctx.visual.text.line_clamp = 0;
                ctx.visual.visual_flags |= NS_MASON_VISUAL_HAS_TEXT_STYLE;
                ctx.outcome.visual_changed = true;
            } else if let Ok(n) = val.parse::<u16>() {
                ctx.visual.text.line_clamp = n;
                ctx.visual.visual_flags |= NS_MASON_VISUAL_HAS_TEXT_STYLE;
                ctx.outcome.visual_changed = true;
            } else {
                matched = false;
            }
        }
        "vertical-align" => {
            if let Some(va) = parse_vertical_align(val) {
                ctx.visual.text.vertical_align = va;
                ctx.visual.visual_flags |= NS_MASON_VISUAL_HAS_TEXT_STYLE;
                ctx.outcome.visual_changed = true;
            } else {
                matched = false;
            }
        }
        "caret-color" => {
            if val.eq_ignore_ascii_case("auto") {
                ctx.visual.text.caret_color = 0;
                ctx.outcome.visual_changed = true;
            } else if let Some(c) = parse_and_resolve_color(val, ctx.current_color) {
                ctx.visual.text.caret_color = c;
                ctx.visual.visual_flags |= NS_MASON_VISUAL_HAS_TEXT_STYLE;
                ctx.outcome.visual_changed = true;
            } else {
                matched = false;
            }
        }
        "font-variant-numeric" => {
            if let Some(fvn) = parse_font_variant_numeric(val) {
                ctx.visual.text.font_variant_numeric = fvn;
                ctx.visual.visual_flags |= NS_MASON_VISUAL_HAS_TEXT_STYLE;
                ctx.outcome.visual_changed = true;
            } else {
                matched = false;
            }
        }

        _ => return None,
    }

    Some(matched)
}
