//! Background, outline, shadow, filter, clip-path, transform, opacity, visibility,
//! blend mode, replaced content, interaction, and list-style property handlers.

use crate::css::calc::{parse_css_length, CssBasis};
use crate::css::color::parse_and_resolve_color;
use crate::css::visual::{
    parse_background_clip, parse_background_repeat, parse_background_size_mode,
    parse_border_width_px, parse_box_shadows, parse_clip_path, parse_cursor, parse_filter_list,
    parse_gradients, parse_list_style_position, parse_list_style_type, parse_mix_blend_mode,
    parse_number_or_percent_ratio, parse_object_fit, parse_outline_style, parse_pointer_events,
    parse_position_pair, parse_single_gradient, parse_text_shadows, parse_transform,
    parse_transform_origin, parse_user_select, parse_visibility, split_top_level_char,
    split_top_level_ws, NsVisualStyle, BORDER_STYLE_NONE, CLIP_PATH_NONE,
    NS_MASON_MAX_BACKDROP_FILTERS, NS_MASON_MAX_FILTERS, NS_MASON_VISUAL_HAS_BACKDROP,
    NS_MASON_VISUAL_HAS_BG_COLOR, NS_MASON_VISUAL_HAS_BLEND_MODE, NS_MASON_VISUAL_HAS_BOX_SHADOW,
    NS_MASON_VISUAL_HAS_CLIP_PATH, NS_MASON_VISUAL_HAS_FILTER, NS_MASON_VISUAL_HAS_GRADIENT,
    NS_MASON_VISUAL_HAS_OPACITY, NS_MASON_VISUAL_HAS_OUTLINE, NS_MASON_VISUAL_HAS_TEXT_STYLE,
    NS_MASON_VISUAL_HAS_TRANSFORM,
};
use crate::types::{
    NS_MASON_NODE_CLIPS, NS_MASON_NODE_COLLAPSED, NS_MASON_NODE_HAS_OPACITY,
    NS_MASON_NODE_HAS_PAINT, NS_MASON_NODE_HAS_TRANSFORM,
};

use super::DeclCtx;

pub(super) fn apply_visual_prop(ctx: &mut DeclCtx<'_>, p: &str, val: &str) -> Option<bool> {
    let mut matched = true;

    match p {
        // ----------------------------------------------------------------
        // Background & Gradients
        // ----------------------------------------------------------------
        "background-color" => {
            if let Some(rgba) = parse_and_resolve_color(val, ctx.current_color) {
                ctx.visual.background_color = rgba;
                if (rgba & 0xFF) != 0 {
                    ctx.visual.visual_flags |= NS_MASON_VISUAL_HAS_BG_COLOR;
                    *ctx.node_flags |= NS_MASON_NODE_HAS_PAINT;
                } else {
                    ctx.visual.visual_flags &= !NS_MASON_VISUAL_HAS_BG_COLOR;
                }
                ctx.outcome.visual_changed = true;
            } else {
                matched = false;
            }
        }
        "background-image" => {
            let (grads, cnt) = parse_gradients(val, &ctx.basis, ctx.current_color);
            ctx.visual.gradients = grads;
            ctx.visual.gradient_count = cnt;
            if cnt > 0 {
                ctx.visual.visual_flags |= NS_MASON_VISUAL_HAS_GRADIENT;
                *ctx.node_flags |= NS_MASON_NODE_HAS_PAINT;
            } else {
                ctx.visual.visual_flags &= !NS_MASON_VISUAL_HAS_GRADIENT;
            }
            ctx.outcome.visual_changed = true;
        }
        "background-clip" => {
            if let Some(bc) = parse_background_clip(val) {
                ctx.visual.background_clip = bc;
                ctx.outcome.visual_changed = true;
            } else {
                matched = false;
            }
        }
        "background-size" => {
            if let Some(bs) = parse_background_size_mode(val) {
                ctx.visual.background_size_mode = bs;
                ctx.outcome.visual_changed = true;
            } else {
                matched = false;
            }
        }
        "background-position" => {
            let toks = split_top_level_ws(val);
            if let Some((px, py, is_pct)) = parse_position_pair(&toks, &ctx.basis) {
                let cnt = ctx.visual.gradient_count as usize;
                for i in 0..cnt.min(ctx.visual.gradients.len()) {
                    ctx.visual.gradients[i].center_x = px;
                    ctx.visual.gradients[i].center_y = py;
                    ctx.visual.gradients[i].center_is_pct = is_pct;
                }
                ctx.outcome.visual_changed = true;
            } else {
                matched = false;
            }
        }
        "background-repeat" => {
            if let Some(br) = parse_background_repeat(val) {
                ctx.visual.background_repeat = br;
                ctx.outcome.visual_changed = true;
            } else {
                matched = false;
            }
        }
        "background" => {
            if apply_background_shorthand(
                ctx.visual,
                ctx.node_flags,
                val,
                &ctx.basis,
                ctx.current_color,
            ) {
                ctx.outcome.visual_changed = true;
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
                ctx.visual.outline_style = BORDER_STYLE_NONE;
                ctx.visual.visual_flags &= !NS_MASON_VISUAL_HAS_OUTLINE;
                ctx.outcome.visual_changed = true;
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
                        if let Some(w) = parse_border_width_px(tok, &ctx.basis) {
                            width = Some(w);
                            ok = true;
                            continue;
                        }
                    }
                    if color.is_none() {
                        if tok.eq_ignore_ascii_case("invert") {
                            color = Some(ctx.current_color);
                            ok = true;
                            continue;
                        }
                        if let Some(c) = parse_and_resolve_color(tok, ctx.current_color) {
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
                    ctx.visual.outline_style = st;
                    if st != BORDER_STYLE_NONE && w > 0.0 {
                        ctx.visual.visual_flags |= NS_MASON_VISUAL_HAS_OUTLINE;
                        *ctx.node_flags |= NS_MASON_NODE_HAS_PAINT;
                    } else {
                        ctx.visual.visual_flags &= !NS_MASON_VISUAL_HAS_OUTLINE;
                    }
                    ctx.outcome.visual_changed = true;
                } else {
                    matched = false;
                }
            }
        }
        "outline-width" => {
            if let Some(w) = parse_border_width_px(val, &ctx.basis) {
                if w > 0.0 && ctx.visual.outline_style != BORDER_STYLE_NONE {
                    ctx.visual.visual_flags |= NS_MASON_VISUAL_HAS_OUTLINE;
                    *ctx.node_flags |= NS_MASON_NODE_HAS_PAINT;
                } else if w <= 0.0 {
                    ctx.visual.visual_flags &= !NS_MASON_VISUAL_HAS_OUTLINE;
                }
                ctx.outcome.visual_changed = true;
            } else {
                matched = false;
            }
        }
        "outline-style" => {
            if let Some(st) = parse_outline_style(val) {
                ctx.visual.outline_style = st;
                if st != BORDER_STYLE_NONE {
                    ctx.visual.visual_flags |= NS_MASON_VISUAL_HAS_OUTLINE;
                    *ctx.node_flags |= NS_MASON_NODE_HAS_PAINT;
                } else {
                    ctx.visual.visual_flags &= !NS_MASON_VISUAL_HAS_OUTLINE;
                }
                ctx.outcome.visual_changed = true;
            } else {
                matched = false;
            }
        }
        "outline-color" => {
            if val.eq_ignore_ascii_case("invert")
                || parse_and_resolve_color(val, ctx.current_color).is_some()
            {
                ctx.outcome.visual_changed = true;
            } else {
                matched = false;
            }
        }
        "outline-offset" => {
            if let Some(lv) = parse_css_length(val, &ctx.basis) {
                if lv.resolve_px(None).is_some() {
                    ctx.outcome.visual_changed = true;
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
            let (shadows, cnt) = parse_box_shadows(val, &ctx.basis, ctx.current_color);
            ctx.visual.box_shadows = shadows;
            ctx.visual.box_shadow_count = cnt;
            if cnt > 0 {
                ctx.visual.visual_flags |= NS_MASON_VISUAL_HAS_BOX_SHADOW;
                *ctx.node_flags |= NS_MASON_NODE_HAS_PAINT;
            } else {
                ctx.visual.visual_flags &= !NS_MASON_VISUAL_HAS_BOX_SHADOW;
            }
            ctx.outcome.visual_changed = true;
        }
        "text-shadow" => {
            let (shadows, cnt) = parse_text_shadows(val, &ctx.basis, ctx.current_color);
            ctx.visual.text.text_shadows = shadows;
            ctx.visual.text.text_shadow_count = cnt;
            if cnt > 0 {
                ctx.visual.visual_flags |= NS_MASON_VISUAL_HAS_TEXT_STYLE;
                *ctx.node_flags |= NS_MASON_NODE_HAS_PAINT;
            }
            ctx.outcome.visual_changed = true;
        }
        "filter" => {
            let (ops, cnt) =
                parse_filter_list::<NS_MASON_MAX_FILTERS>(val, &ctx.basis, ctx.current_color);
            ctx.visual.filters = ops;
            ctx.visual.filter_count = cnt;
            if cnt > 0 {
                ctx.visual.visual_flags |= NS_MASON_VISUAL_HAS_FILTER;
                *ctx.node_flags |= NS_MASON_NODE_HAS_PAINT;
            } else {
                ctx.visual.visual_flags &= !NS_MASON_VISUAL_HAS_FILTER;
            }
            ctx.outcome.visual_changed = true;
        }
        "backdrop-filter" | "-webkit-backdrop-filter" => {
            let (ops, cnt) = parse_filter_list::<NS_MASON_MAX_BACKDROP_FILTERS>(
                val,
                &ctx.basis,
                ctx.current_color,
            );
            ctx.visual.backdrop_filters = ops;
            ctx.visual.backdrop_filter_count = cnt;
            if cnt > 0 {
                ctx.visual.visual_flags |= NS_MASON_VISUAL_HAS_BACKDROP;
                *ctx.node_flags |= NS_MASON_NODE_HAS_PAINT;
            } else {
                ctx.visual.visual_flags &= !NS_MASON_VISUAL_HAS_BACKDROP;
            }
            ctx.outcome.visual_changed = true;
        }
        "clip-path" | "-webkit-clip-path" => {
            if let Some(cp) = parse_clip_path(val, &ctx.basis) {
                ctx.visual.clip_path = cp;
                if cp.kind != CLIP_PATH_NONE {
                    ctx.visual.visual_flags |= NS_MASON_VISUAL_HAS_CLIP_PATH;
                    *ctx.node_flags |= NS_MASON_NODE_CLIPS;
                } else {
                    ctx.visual.visual_flags &= !NS_MASON_VISUAL_HAS_CLIP_PATH;
                }
                ctx.outcome.visual_changed = true;
            } else {
                matched = false;
            }
        }
        "transform" => {
            if parse_transform(val, &ctx.basis, &mut ctx.visual.transform) {
                if ctx.visual.transform.has_transform != 0 {
                    ctx.visual.visual_flags |= NS_MASON_VISUAL_HAS_TRANSFORM;
                    *ctx.node_flags |= NS_MASON_NODE_HAS_TRANSFORM;
                } else {
                    ctx.visual.visual_flags &= !NS_MASON_VISUAL_HAS_TRANSFORM;
                    *ctx.node_flags &= !NS_MASON_NODE_HAS_TRANSFORM;
                }
                ctx.outcome.visual_changed = true;
            } else {
                matched = false;
            }
        }
        "transform-origin" => {
            if parse_transform_origin(val, &ctx.basis, &mut ctx.visual.transform) {
                ctx.outcome.visual_changed = true;
            } else {
                matched = false;
            }
        }
        "opacity" => {
            if let Some(op) = parse_number_or_percent_ratio(val) {
                let clamped = op.clamp(0.0, 1.0);
                ctx.visual.opacity = clamped;
                if clamped < 0.999 {
                    ctx.visual.visual_flags |= NS_MASON_VISUAL_HAS_OPACITY;
                    *ctx.node_flags |= NS_MASON_NODE_HAS_OPACITY;
                } else {
                    ctx.visual.visual_flags &= !NS_MASON_VISUAL_HAS_OPACITY;
                    *ctx.node_flags &= !NS_MASON_NODE_HAS_OPACITY;
                }
                ctx.outcome.visual_changed = true;
            } else {
                matched = false;
            }
        }
        "visibility" => {
            if let Some(vis) = parse_visibility(val) {
                let prev_collapsed = (*ctx.node_flags & NS_MASON_NODE_COLLAPSED) != 0;
                ctx.visual.visibility = vis;
                if vis == 2 {
                    *ctx.node_flags |= NS_MASON_NODE_COLLAPSED;
                } else {
                    *ctx.node_flags &= !NS_MASON_NODE_COLLAPSED;
                }
                let next_collapsed = (*ctx.node_flags & NS_MASON_NODE_COLLAPSED) != 0;
                if prev_collapsed != next_collapsed {
                    ctx.outcome.layout_changed = true;
                }
                ctx.outcome.visual_changed = true;
            } else {
                matched = false;
            }
        }
        "mix-blend-mode" => {
            if let Some(bm) = parse_mix_blend_mode(val) {
                ctx.visual.mix_blend_mode = bm;
                if bm != 0 {
                    ctx.visual.visual_flags |= NS_MASON_VISUAL_HAS_BLEND_MODE;
                    *ctx.node_flags |= NS_MASON_NODE_HAS_PAINT;
                } else {
                    ctx.visual.visual_flags &= !NS_MASON_VISUAL_HAS_BLEND_MODE;
                }
                ctx.outcome.visual_changed = true;
            } else {
                matched = false;
            }
        }

        // ----------------------------------------------------------------
        // Replaced Content, Pointer Events, Cursor, List Style
        // ----------------------------------------------------------------
        "object-fit" => {
            if let Some(of) = parse_object_fit(val) {
                ctx.visual.object_fit = of;
                ctx.outcome.visual_changed = true;
            } else {
                matched = false;
            }
        }
        "object-position" => {
            let toks = split_top_level_ws(val);
            if let Some((ox, oy, pct)) = parse_position_pair(&toks, &ctx.basis) {
                ctx.visual.object_pos_x = ox;
                ctx.visual.object_pos_y = oy;
                ctx.visual.object_pos_is_pct = pct;
                ctx.outcome.visual_changed = true;
            } else {
                matched = false;
            }
        }
        "pointer-events" => {
            if let Some(pe) = parse_pointer_events(val) {
                ctx.visual.pointer_events = pe;
                ctx.outcome.visual_changed = true;
            } else {
                matched = false;
            }
        }
        "user-select" | "-webkit-user-select" => {
            if let Some(us) = parse_user_select(val) {
                ctx.visual.user_select = us;
                ctx.outcome.visual_changed = true;
            } else {
                matched = false;
            }
        }
        "cursor" => {
            if let Some(cur) = parse_cursor(val) {
                ctx.visual.cursor = cur;
                ctx.outcome.visual_changed = true;
            } else {
                matched = false;
            }
        }
        "list-style" => {
            let mut ok = false;
            for tok in split_top_level_ws(val) {
                if let Some(t) = parse_list_style_type(tok) {
                    ctx.visual.list_style_type = t;
                    ok = true;
                } else if let Some(pos) = parse_list_style_position(tok) {
                    ctx.visual.list_style_position = pos;
                    ok = true;
                }
            }
            if ok {
                ctx.outcome.visual_changed = true;
            } else {
                matched = false;
            }
        }
        "list-style-type" => {
            if let Some(t) = parse_list_style_type(val) {
                ctx.visual.list_style_type = t;
                ctx.outcome.visual_changed = true;
            } else {
                matched = false;
            }
        }
        "list-style-position" => {
            if let Some(pos) = parse_list_style_position(val) {
                ctx.visual.list_style_position = pos;
                ctx.outcome.visual_changed = true;
            } else {
                matched = false;
            }
        }

        _ => return None,
    }

    Some(matched)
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
