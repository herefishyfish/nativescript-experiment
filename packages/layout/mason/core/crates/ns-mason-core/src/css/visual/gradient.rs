//! CSS gradient parsers (`linear-gradient`, `radial-gradient`, `conic-gradient` + `repeating-*`).

use crate::css::calc::{parse_css_angle_deg, parse_css_length, CssBasis, CssLengthValue};
use crate::css::color::{parse_and_resolve_color, parse_css_color};

use super::tokens::{parse_position_pair, split_func_call, split_top_level_char, split_top_level_ws};
use super::types::{
    NsGradient, NsGradientStop, GRADIENT_CONIC, GRADIENT_LINEAR, GRADIENT_RADIAL,
    NS_MASON_MAX_GRADIENT_LAYERS, NS_MASON_MAX_GRADIENT_STOPS,
};

/// Parse comma-separated `background-image` gradient layers (up to 2).
pub fn parse_gradients(
    input: &str,
    basis: &CssBasis,
    current_color: u32,
) -> ([NsGradient; NS_MASON_MAX_GRADIENT_LAYERS], u8) {
    let mut out = [NsGradient::default(); NS_MASON_MAX_GRADIENT_LAYERS];
    let mut count = 0usize;
    let s = input.trim();
    if s.is_empty() || s.eq_ignore_ascii_case("none") {
        return (out, 0);
    }
    for layer in split_top_level_char(s, b',') {
        if count >= NS_MASON_MAX_GRADIENT_LAYERS {
            break;
        }
        if let Some(g) = parse_single_gradient(layer, basis, current_color) {
            out[count] = g;
            count += 1;
        }
    }
    (out, count as u8)
}

pub fn parse_single_gradient(
    input: &str,
    basis: &CssBasis,
    current_color: u32,
) -> Option<NsGradient> {
    let (name, inner) = split_func_call(input)?;
    let lower = name.to_ascii_lowercase();
    let (kind, repeating) = match lower.as_str() {
        "linear-gradient" => (GRADIENT_LINEAR, 0u8),
        "repeating-linear-gradient" => (GRADIENT_LINEAR, 1u8),
        "radial-gradient" => (GRADIENT_RADIAL, 0u8),
        "repeating-radial-gradient" => (GRADIENT_RADIAL, 1u8),
        "conic-gradient" => (GRADIENT_CONIC, 0u8),
        "repeating-conic-gradient" => (GRADIENT_CONIC, 1u8),
        _ => return None,
    };

    let args = split_top_level_char(inner, b',');
    if args.is_empty() {
        return None;
    }

    let mut grad = NsGradient {
        kind,
        repeating,
        shape: 0,
        stop_count: 0,
        angle_deg: if kind == GRADIENT_LINEAR { 180.0 } else { 0.0 },
        center_x: 0.5,
        center_y: 0.5,
        center_is_pct: [1, 1],
        _pad: [0; 2],
        stops: [NsGradientStop::default(); NS_MASON_MAX_GRADIENT_STOPS],
    };

    let mut stop_start_idx = 0usize;
    match kind {
        GRADIENT_LINEAR => {
            if let Some(angle) = parse_linear_direction(args[0]) {
                grad.angle_deg = angle;
                stop_start_idx = 1;
            }
        }
        GRADIENT_RADIAL => {
            if parse_radial_prelude(args[0], basis, &mut grad) {
                stop_start_idx = 1;
            }
        }
        GRADIENT_CONIC => {
            if parse_conic_prelude(args[0], basis, &mut grad) {
                stop_start_idx = 1;
            }
        }
        _ => {}
    }

    let mut stop_count = 0usize;
    for &arg in &args[stop_start_idx..] {
        if stop_count >= NS_MASON_MAX_GRADIENT_STOPS {
            break;
        }
        let toks = split_top_level_ws(arg);
        if toks.is_empty() {
            continue;
        }
        let Some(rgba) = parse_and_resolve_color(toks[0], current_color) else {
            continue;
        };
        if toks.len() == 1 {
            grad.stops[stop_count] = NsGradientStop {
                color_rgba: rgba,
                position: 0.0,
                has_position: 0,
                position_is_px: 0,
                _pad: [0; 2],
            };
            stop_count += 1;
        } else {
            // Supports 1 or 2 stop positions (CSS Color Stop Lists: `red 20% 40%`)
            for &pos_tok in &toks[1..] {
                if stop_count >= NS_MASON_MAX_GRADIENT_STOPS {
                    break;
                }
                let (pos, is_px) = parse_stop_position(pos_tok, kind == GRADIENT_CONIC, basis)
                    .unwrap_or((0.0, 0));
                grad.stops[stop_count] = NsGradientStop {
                    color_rgba: rgba,
                    position: pos,
                    has_position: 1,
                    position_is_px: is_px,
                    _pad: [0; 2],
                };
                stop_count += 1;
            }
        }
    }

    if stop_count < 2 {
        return None;
    }

    // Fill implicit stop positions per CSS Images 3/4 (first=0.0, last=1.0, linear interpolation)
    normalize_gradient_stops(&mut grad.stops[..stop_count]);
    grad.stop_count = stop_count as u8;
    Some(grad)
}

fn parse_stop_position(tok: &str, is_conic: bool, basis: &CssBasis) -> Option<(f32, u8)> {
    if is_conic {
        if let Some(deg) = parse_css_angle_deg(tok) {
            return Some((deg / 360.0, 0));
        }
    }
    match parse_css_length(tok, basis)? {
        CssLengthValue::Percent(p) => Some((p, 0)),
        CssLengthValue::Px(v) => Some((v, 1)),
        CssLengthValue::Calc { px, pct } => {
            if pct.abs() < 1e-6 {
                Some((px, 1))
            } else {
                Some((pct, 0))
            }
        }
        _ => None,
    }
}

fn normalize_gradient_stops(stops: &mut [NsGradientStop]) {
    let n = stops.len();
    if n == 0 {
        return;
    }
    if stops[0].has_position == 0 {
        stops[0].position = 0.0;
    }
    if n > 1 && stops[n - 1].has_position == 0 {
        stops[n - 1].position = 1.0;
    }
    let mut i = 1;
    while i + 1 < n {
        if stops[i].has_position == 0 {
            let start = i - 1;
            let mut end = i + 1;
            while end < n - 1 && stops[end].has_position == 0 {
                end += 1;
            }
            let p0 = stops[start].position;
            let p1 = stops[end].position;
            let span = (end - start) as f32;
            for k in (start + 1)..end {
                let t = (k - start) as f32 / span;
                stops[k].position = p0 + (p1 - p0) * t;
            }
            i = end + 1;
        } else {
            i += 1;
        }
    }
}

fn parse_linear_direction(arg: &str) -> Option<f32> {
    let s = arg.trim();
    if let Some(deg) = parse_css_angle_deg(s) {
        return Some(deg);
    }
    let toks = split_top_level_ws(s);
    if toks.len() >= 2 && toks[0].eq_ignore_ascii_case("to") {
        let mut h = 0i8; // -1 left, +1 right
        let mut v = 0i8; // -1 top, +1 bottom
        for &kw in &toks[1..] {
            if kw.eq_ignore_ascii_case("top") {
                v = -1;
            } else if kw.eq_ignore_ascii_case("bottom") {
                v = 1;
            } else if kw.eq_ignore_ascii_case("left") {
                h = -1;
            } else if kw.eq_ignore_ascii_case("right") {
                h = 1;
            } else {
                return None;
            }
        }
        let angle = match (h, v) {
            (0, -1) => 0.0,
            (1, -1) => 45.0,
            (1, 0) => 90.0,
            (1, 1) => 135.0,
            (0, 1) => 180.0,
            (-1, 1) => 225.0,
            (-1, 0) => 270.0,
            (-1, -1) => 315.0,
            _ => return None,
        };
        return Some(angle);
    }
    None
}

fn parse_radial_prelude(arg: &str, basis: &CssBasis, grad: &mut NsGradient) -> bool {
    let toks = split_top_level_ws(arg);
    if toks.is_empty() {
        return false;
    }
    // If first token is a valid color, this is a color stop, not a prelude
    if parse_css_color(toks[0]).is_some() {
        return false;
    }
    let mut matched = false;
    let mut i = 0;
    while i < toks.len() {
        let t = toks[i];
        if t.eq_ignore_ascii_case("circle") {
            grad.shape = 1;
            matched = true;
            i += 1;
        } else if t.eq_ignore_ascii_case("ellipse") {
            grad.shape = 0;
            matched = true;
            i += 1;
        } else if t.eq_ignore_ascii_case("closest-side")
            || t.eq_ignore_ascii_case("farthest-side")
            || t.eq_ignore_ascii_case("closest-corner")
            || t.eq_ignore_ascii_case("farthest-corner")
        {
            matched = true;
            i += 1;
        } else if t.eq_ignore_ascii_case("at") {
            if let Some((cx, cy, pct)) = parse_position_pair(&toks[i + 1..], basis) {
                grad.center_x = cx;
                grad.center_y = cy;
                grad.center_is_pct = pct;
            }
            return true;
        } else if parse_css_length(t, basis).is_some() {
            matched = true;
            i += 1;
        } else {
            break;
        }
    }
    matched
}

fn parse_conic_prelude(arg: &str, basis: &CssBasis, grad: &mut NsGradient) -> bool {
    let toks = split_top_level_ws(arg);
    if toks.is_empty() || parse_css_color(toks[0]).is_some() {
        return false;
    }
    let mut matched = false;
    let mut i = 0;
    while i < toks.len() {
        if toks[i].eq_ignore_ascii_case("from") && i + 1 < toks.len() {
            if let Some(deg) = parse_css_angle_deg(toks[i + 1]) {
                grad.angle_deg = deg;
                matched = true;
                i += 2;
                continue;
            }
        }
        if toks[i].eq_ignore_ascii_case("at") {
            if let Some((cx, cy, pct)) = parse_position_pair(&toks[i + 1..], basis) {
                grad.center_x = cx;
                grad.center_y = cy;
                grad.center_is_pct = pct;
            }
            return true;
        }
        i += 1;
    }
    matched
}
