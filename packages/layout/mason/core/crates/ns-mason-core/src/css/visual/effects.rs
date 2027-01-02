//! CSS shadows, filters, clip-path, and 2D affine transform parsers.

use crate::css::calc::{parse_css_angle_deg, parse_css_length, CssBasis, CssLengthValue};
use crate::css::color::parse_and_resolve_color;

use super::tokens::{
    expand_four_values, parse_number_or_percent_ratio, parse_position_pair, split_func_call,
    split_top_level_char, split_top_level_ws,
};
use super::types::{
    NsClipPath, NsFilterOp, NsShadow, NsTransformVisual, CLIP_PATH_CIRCLE, CLIP_PATH_ELLIPSE,
    CLIP_PATH_INSET, CLIP_PATH_POLYGON, FILTER_BLUR, FILTER_BRIGHTNESS, FILTER_CONTRAST,
    FILTER_DROP_SHADOW, FILTER_GRAYSCALE, FILTER_HUE_ROTATE, FILTER_INVERT, FILTER_OPACITY,
    FILTER_SATURATE, FILTER_SEPIA, NS_MASON_MAX_BOX_SHADOWS, NS_MASON_MAX_CLIP_POINTS,
    NS_MASON_MAX_TEXT_SHADOWS,
};

// ============================================================================
// Shadow Parsers (box-shadow & text-shadow)
// ============================================================================

/// Parse comma-separated CSS `box-shadow` list (up to 4).
pub fn parse_box_shadows(
    input: &str,
    basis: &CssBasis,
    current_color: u32,
) -> ([NsShadow; NS_MASON_MAX_BOX_SHADOWS], u8) {
    let mut out = [NsShadow::default(); NS_MASON_MAX_BOX_SHADOWS];
    let s = input.trim();
    if s.is_empty() || s.eq_ignore_ascii_case("none") {
        return (out, 0);
    }
    let mut count = 0usize;
    for part in split_top_level_char(s, b',') {
        if count >= NS_MASON_MAX_BOX_SHADOWS {
            break;
        }
        if let Some(sh) = parse_single_shadow(part, true, basis, current_color) {
            out[count] = sh;
            count += 1;
        }
    }
    (out, count as u8)
}

/// Parse comma-separated CSS `text-shadow` list (up to 2).
pub fn parse_text_shadows(
    input: &str,
    basis: &CssBasis,
    current_color: u32,
) -> ([NsShadow; NS_MASON_MAX_TEXT_SHADOWS], u8) {
    let mut out = [NsShadow::default(); NS_MASON_MAX_TEXT_SHADOWS];
    let s = input.trim();
    if s.is_empty() || s.eq_ignore_ascii_case("none") {
        return (out, 0);
    }
    let mut count = 0usize;
    for part in split_top_level_char(s, b',') {
        if count >= NS_MASON_MAX_TEXT_SHADOWS {
            break;
        }
        if let Some(sh) = parse_single_shadow(part, false, basis, current_color) {
            out[count] = sh;
            count += 1;
        }
    }
    (out, count as u8)
}

fn parse_single_shadow(
    input: &str,
    allow_inset_and_spread: bool,
    basis: &CssBasis,
    current_color: u32,
) -> Option<NsShadow> {
    let mut inset = 0u8;
    let mut color: Option<u32> = None;
    let mut lengths = [0.0f32; 4];
    let mut len_count = 0usize;

    for tok in split_top_level_ws(input) {
        if allow_inset_and_spread && tok.eq_ignore_ascii_case("inset") {
            inset = 1;
            continue;
        }
        if len_count < 4 {
            if let Some(lv) = parse_css_length(tok, basis) {
                if let Some(px) = lv.resolve_px(None) {
                    lengths[len_count] = px;
                    len_count += 1;
                    continue;
                }
            }
        }
        if color.is_none() {
            if let Some(c) = parse_and_resolve_color(tok, current_color) {
                color = Some(c);
            }
        }
    }

    if len_count < 2 {
        return None;
    }

    Some(NsShadow {
        offset_x: lengths[0],
        offset_y: lengths[1],
        blur: if len_count >= 3 { lengths[2].max(0.0) } else { 0.0 },
        spread: if allow_inset_and_spread && len_count >= 4 {
            lengths[3]
        } else {
            0.0
        },
        color_rgba: color.unwrap_or(current_color),
        inset,
        _pad: [0; 3],
    })
}

// ============================================================================
// Filter & Backdrop-Filter Parsers
// ============================================================================

pub fn parse_filter_list<const N: usize>(
    input: &str,
    basis: &CssBasis,
    current_color: u32,
) -> ([NsFilterOp; N], u8) {
    let mut out = [NsFilterOp::default(); N];
    let s = input.trim();
    if s.is_empty() || s.eq_ignore_ascii_case("none") {
        return (out, 0);
    }
    let mut count = 0usize;
    for tok in split_top_level_ws(s) {
        if count >= N {
            break;
        }
        if let Some(op) = parse_single_filter_op(tok, basis, current_color) {
            out[count] = op;
            count += 1;
        }
    }
    (out, count as u8)
}

fn parse_single_filter_op(
    tok: &str,
    basis: &CssBasis,
    current_color: u32,
) -> Option<NsFilterOp> {
    let (name, inner) = split_func_call(tok)?;
    let arg = inner.trim();
    let mut op = NsFilterOp::default();

    if name.eq_ignore_ascii_case("blur") {
        op.kind = FILTER_BLUR;
        op.value = if arg.is_empty() {
            0.0
        } else {
            parse_css_length(arg, basis)?.resolve_px(None)?.max(0.0)
        };
        return Some(op);
    }
    if name.eq_ignore_ascii_case("hue-rotate") {
        op.kind = FILTER_HUE_ROTATE;
        op.value = if arg.is_empty() {
            0.0
        } else {
            parse_css_angle_deg(arg)?
        };
        return Some(op);
    }
    if name.eq_ignore_ascii_case("drop-shadow") {
        let sh = parse_single_shadow(arg, false, basis, current_color)?;
        op.kind = FILTER_DROP_SHADOW;
        op.aux_x = sh.offset_x;
        op.aux_y = sh.offset_y;
        op.aux_blur = sh.blur;
        op.color_rgba = sh.color_rgba;
        return Some(op);
    }

    let kind = if name.eq_ignore_ascii_case("brightness") {
        FILTER_BRIGHTNESS
    } else if name.eq_ignore_ascii_case("contrast") {
        FILTER_CONTRAST
    } else if name.eq_ignore_ascii_case("grayscale") {
        FILTER_GRAYSCALE
    } else if name.eq_ignore_ascii_case("invert") {
        FILTER_INVERT
    } else if name.eq_ignore_ascii_case("opacity") {
        FILTER_OPACITY
    } else if name.eq_ignore_ascii_case("saturate") {
        FILTER_SATURATE
    } else if name.eq_ignore_ascii_case("sepia") {
        FILTER_SEPIA
    } else {
        return None;
    };

    op.kind = kind;
    op.value = if arg.is_empty() {
        1.0
    } else {
        parse_number_or_percent_ratio(arg)?
    };
    Some(op)
}

// ============================================================================
// Clip-Path Parser
// ============================================================================

pub fn parse_clip_path(input: &str, basis: &CssBasis) -> Option<NsClipPath> {
    let s = input.trim();
    if s.is_empty() || s.eq_ignore_ascii_case("none") {
        return Some(NsClipPath::default());
    }
    let (name, inner) = split_func_call(s)?;
    let mut cp = NsClipPath::default();

    if name.eq_ignore_ascii_case("inset") {
        cp.kind = CLIP_PATH_INSET;
        let toks = split_top_level_ws(inner);
        let round_pos = toks.iter().position(|t| t.eq_ignore_ascii_case("round"));
        let edge_toks = match round_pos {
            Some(idx) => {
                if let Some(&r_tok) = toks.get(idx + 1) {
                    if let Some(lv) = parse_css_length(r_tok, basis) {
                        cp.round_radius = lv.resolve_px_or_zero(None).max(0.0);
                    }
                }
                &toks[..idx]
            }
            None => &toks[..],
        };
        let mut vals = Vec::new();
        for &t in edge_toks {
            vals.push(parse_clip_coord(t, basis)?);
        }
        let expanded = expand_four_values(&vals)?;
        for i in 0..4 {
            cp.params[i] = expanded[i].0;
            if expanded[i].1 != 0 {
                cp.params_is_pct |= 1 << i;
            }
        }
        return Some(cp);
    }

    if name.eq_ignore_ascii_case("circle") {
        cp.kind = CLIP_PATH_CIRCLE;
        let toks = split_top_level_ws(inner);
        let at_pos = toks.iter().position(|t| t.eq_ignore_ascii_case("at"));
        let r_toks = at_pos.map(|idx| &toks[..idx]).unwrap_or(&toks[..]);
        if let Some(&r_tok) = r_toks.first() {
            if let Some((v, is_pct)) = parse_clip_coord(r_tok, basis) {
                cp.params[0] = v;
                if is_pct != 0 {
                    cp.params_is_pct |= 1 << 0;
                }
            } else {
                // closest-side / farthest-side default
                cp.params[0] = 0.5;
                cp.params_is_pct |= 1 << 0;
            }
        } else {
            cp.params[0] = 0.5;
            cp.params_is_pct |= 1 << 0;
        }
        let (cx, cy, pct) = at_pos
            .and_then(|idx| parse_position_pair(&toks[idx + 1..], basis))
            .unwrap_or((0.5, 0.5, [1, 1]));
        cp.params[1] = cx;
        cp.params[2] = cy;
        if pct[0] != 0 {
            cp.params_is_pct |= 1 << 1;
        }
        if pct[1] != 0 {
            cp.params_is_pct |= 1 << 2;
        }
        return Some(cp);
    }

    if name.eq_ignore_ascii_case("ellipse") {
        cp.kind = CLIP_PATH_ELLIPSE;
        let toks = split_top_level_ws(inner);
        let at_pos = toks.iter().position(|t| t.eq_ignore_ascii_case("at"));
        let r_toks = at_pos.map(|idx| &toks[..idx]).unwrap_or(&toks[..]);
        if r_toks.len() >= 2 {
            if let (Some((rx, xp)), Some((ry, yp))) = (
                parse_clip_coord(r_toks[0], basis),
                parse_clip_coord(r_toks[1], basis),
            ) {
                cp.params[0] = rx;
                cp.params[1] = ry;
                if xp != 0 {
                    cp.params_is_pct |= 1 << 0;
                }
                if yp != 0 {
                    cp.params_is_pct |= 1 << 1;
                }
            }
        } else {
            cp.params[0] = 0.5;
            cp.params[1] = 0.5;
            cp.params_is_pct |= (1 << 0) | (1 << 1);
        }
        let (cx, cy, pct) = at_pos
            .and_then(|idx| parse_position_pair(&toks[idx + 1..], basis))
            .unwrap_or((0.5, 0.5, [1, 1]));
        cp.params[2] = cx;
        cp.params[3] = cy;
        if pct[0] != 0 {
            cp.params_is_pct |= 1 << 2;
        }
        if pct[1] != 0 {
            cp.params_is_pct |= 1 << 3;
        }
        return Some(cp);
    }

    if name.eq_ignore_ascii_case("polygon") {
        cp.kind = CLIP_PATH_POLYGON;
        let mut count = 0usize;
        let mut any_pct = false;
        for part in split_top_level_char(inner, b',') {
            if count >= NS_MASON_MAX_CLIP_POINTS {
                break;
            }
            let toks = split_top_level_ws(part);
            if toks.len() == 1
                && (toks[0].eq_ignore_ascii_case("nonzero")
                    || toks[0].eq_ignore_ascii_case("evenodd"))
            {
                continue;
            }
            if toks.len() >= 2 {
                if let (Some((x, xp)), Some((y, yp))) = (
                    parse_clip_coord(toks[0], basis),
                    parse_clip_coord(toks[1], basis),
                ) {
                    cp.points_x[count] = x;
                    cp.points_y[count] = y;
                    if xp != 0 || yp != 0 {
                        any_pct = true;
                    }
                    count += 1;
                }
            }
        }
        if count < 3 {
            return None;
        }
        cp.point_count = count as u8;
        cp.points_is_pct = if any_pct { 1 } else { 0 };
        return Some(cp);
    }

    None
}

fn parse_clip_coord(tok: &str, basis: &CssBasis) -> Option<(f32, u8)> {
    match parse_css_length(tok, basis)? {
        CssLengthValue::Percent(p) => Some((p, 1)),
        CssLengthValue::Px(v) => Some((v, 0)),
        CssLengthValue::Calc { px, pct } => {
            if pct.abs() < 1e-6 {
                Some((px, 0))
            } else {
                Some((pct, 1))
            }
        }
        _ => None,
    }
}

// ============================================================================
// Transform & Transform-Origin Parsers
// ============================================================================

#[inline]
fn mat_mul(m1: [f32; 6], m2: [f32; 6]) -> [f32; 6] {
    let [a1, b1, c1, d1, tx1, ty1] = m1;
    let [a2, b2, c2, d2, tx2, ty2] = m2;
    [
        a1 * a2 + c1 * b2,
        b1 * a2 + d1 * b2,
        a1 * c2 + c1 * d2,
        b1 * c2 + d1 * d2,
        a1 * tx2 + c1 * ty2 + tx1,
        b1 * tx2 + d1 * ty2 + ty1,
    ]
}

/// Parse ordered CSS `transform` functions into a pre-composed 2D affine matrix `[a, b, c, d, tx, ty]`.
pub fn parse_transform(input: &str, basis: &CssBasis, target: &mut NsTransformVisual) -> bool {
    let s = input.trim();
    if s.is_empty() || s.eq_ignore_ascii_case("none") {
        target.matrix = [1.0, 0.0, 0.0, 1.0, 0.0, 0.0];
        target.translate_pct_x = 0.0;
        target.translate_pct_y = 0.0;
        target.has_transform = 0;
        return true;
    }

    let mut mat = [1.0f32, 0.0, 0.0, 1.0, 0.0, 0.0];
    let mut pct_tx = 0.0f32;
    let mut pct_ty = 0.0f32;
    let mut applied = false;

    for tok in split_top_level_ws(s) {
        let Some((name, inner)) = split_func_call(tok) else {
            continue;
        };
        let args = split_top_level_char(inner, b',');
        let lower = name.to_ascii_lowercase();
        let step: Option<[f32; 6]> = match lower.as_str() {
            "translate" => {
                if let Some(&a0) = args.first() {
                    let (dx, px) = parse_translate_arg(a0, basis).unwrap_or((0.0, 0.0));
                    let (dy, py) = args
                        .get(1)
                        .and_then(|a| parse_translate_arg(a, basis))
                        .unwrap_or((0.0, 0.0));
                    pct_tx += px;
                    pct_ty += py;
                    Some([1.0, 0.0, 0.0, 1.0, dx, dy])
                } else {
                    None
                }
            }
            "translatex" => args.first().and_then(|a| {
                let (dx, px) = parse_translate_arg(a, basis)?;
                pct_tx += px;
                Some([1.0, 0.0, 0.0, 1.0, dx, 0.0])
            }),
            "translatey" => args.first().and_then(|a| {
                let (dy, py) = parse_translate_arg(a, basis)?;
                pct_ty += py;
                Some([1.0, 0.0, 0.0, 1.0, 0.0, dy])
            }),
            "translate3d" => {
                let (dx, px) = args
                    .first()
                    .and_then(|a| parse_translate_arg(a, basis))
                    .unwrap_or((0.0, 0.0));
                let (dy, py) = args
                    .get(1)
                    .and_then(|a| parse_translate_arg(a, basis))
                    .unwrap_or((0.0, 0.0));
                pct_tx += px;
                pct_ty += py;
                Some([1.0, 0.0, 0.0, 1.0, dx, dy])
            }
            "scale" => args.first().and_then(|a| {
                let sx = parse_number_or_percent_ratio(a)?;
                let sy = args
                    .get(1)
                    .and_then(|b| parse_number_or_percent_ratio(b))
                    .unwrap_or(sx);
                Some([sx, 0.0, 0.0, sy, 0.0, 0.0])
            }),
            "scalex" => args
                .first()
                .and_then(|a| parse_number_or_percent_ratio(a))
                .map(|sx| [sx, 0.0, 0.0, 1.0, 0.0, 0.0]),
            "scaley" => args
                .first()
                .and_then(|a| parse_number_or_percent_ratio(a))
                .map(|sy| [1.0, 0.0, 0.0, sy, 0.0, 0.0]),
            "rotate" | "rotatez" => args.first().and_then(|a| parse_css_angle_deg(a)).map(|deg| {
                let rad = deg.to_radians();
                let (sn, cs) = rad.sin_cos();
                [cs, sn, -sn, cs, 0.0, 0.0]
            }),
            "skew" => args.first().and_then(|a| parse_css_angle_deg(a)).map(|ax| {
                let ay = args
                    .get(1)
                    .and_then(|b| parse_css_angle_deg(b))
                    .unwrap_or(0.0);
                [1.0, ay.to_radians().tan(), ax.to_radians().tan(), 1.0, 0.0, 0.0]
            }),
            "skewx" => args
                .first()
                .and_then(|a| parse_css_angle_deg(a))
                .map(|ax| [1.0, 0.0, ax.to_radians().tan(), 1.0, 0.0, 0.0]),
            "skewy" => args
                .first()
                .and_then(|a| parse_css_angle_deg(a))
                .map(|ay| [1.0, ay.to_radians().tan(), 0.0, 1.0, 0.0, 0.0]),
            "matrix" if args.len() == 6 => {
                let mut m = [0.0f32; 6];
                let mut ok = true;
                for i in 0..6 {
                    if let Ok(v) = args[i].trim().parse::<f32>() {
                        if v.is_finite() {
                            m[i] = v;
                        } else {
                            ok = false;
                        }
                    } else {
                        ok = false;
                    }
                }
                ok.then_some(m)
            }
            _ => None,
        };
        if let Some(m) = step {
            mat = mat_mul(mat, m);
            applied = true;
        }
    }

    if applied {
        target.matrix = mat;
        target.translate_pct_x = pct_tx;
        target.translate_pct_y = pct_ty;
        target.has_transform = 1;
    }
    applied
}

fn parse_translate_arg(arg: &str, basis: &CssBasis) -> Option<(f32, f32)> {
    match parse_css_length(arg, basis)? {
        CssLengthValue::Px(v) => Some((v, 0.0)),
        CssLengthValue::Percent(p) => Some((0.0, p)),
        CssLengthValue::Calc { px, pct } => Some((px, pct)),
        _ => None,
    }
}

pub fn parse_transform_origin(input: &str, basis: &CssBasis, target: &mut NsTransformVisual) -> bool {
    let toks = split_top_level_ws(input);
    if let Some((ox, oy, pct)) = parse_position_pair(&toks, basis) {
        target.origin_x = ox;
        target.origin_y = oy;
        target.origin_is_pct = pct;
        true
    } else {
        false
    }
}
