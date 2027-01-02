//! CSS border, border-radius, and outline value parsers.

use crate::css::calc::{parse_css_length, CssBasis, CssLengthValue};
use crate::css::color::parse_and_resolve_color;

use super::tokens::{expand_four_values, split_top_level_char, split_top_level_ws};
use super::types::{
    BORDER_STYLE_DASHED, BORDER_STYLE_DOTTED, BORDER_STYLE_DOUBLE, BORDER_STYLE_GROOVE,
    BORDER_STYLE_INSET, BORDER_STYLE_NONE, BORDER_STYLE_OUTSET, BORDER_STYLE_RIDGE,
    BORDER_STYLE_SOLID,
};

pub fn parse_border_style(tok: &str) -> Option<u8> {
    let s = tok.trim();
    if s.eq_ignore_ascii_case("none") || s.eq_ignore_ascii_case("hidden") {
        Some(BORDER_STYLE_NONE)
    } else if s.eq_ignore_ascii_case("solid") {
        Some(BORDER_STYLE_SOLID)
    } else if s.eq_ignore_ascii_case("dashed") {
        Some(BORDER_STYLE_DASHED)
    } else if s.eq_ignore_ascii_case("dotted") {
        Some(BORDER_STYLE_DOTTED)
    } else if s.eq_ignore_ascii_case("double") {
        Some(BORDER_STYLE_DOUBLE)
    } else if s.eq_ignore_ascii_case("groove") {
        Some(BORDER_STYLE_GROOVE)
    } else if s.eq_ignore_ascii_case("ridge") {
        Some(BORDER_STYLE_RIDGE)
    } else if s.eq_ignore_ascii_case("inset") {
        Some(BORDER_STYLE_INSET)
    } else if s.eq_ignore_ascii_case("outset") {
        Some(BORDER_STYLE_OUTSET)
    } else {
        None
    }
}

pub fn parse_border_width_px(tok: &str, basis: &CssBasis) -> Option<f32> {
    let s = tok.trim();
    if s.eq_ignore_ascii_case("thin") {
        return Some(1.0);
    }
    if s.eq_ignore_ascii_case("medium") {
        return Some(3.0);
    }
    if s.eq_ignore_ascii_case("thick") {
        return Some(5.0);
    }
    match parse_css_length(s, basis)? {
        CssLengthValue::Px(v) => Some(v.max(0.0)),
        CssLengthValue::Calc { px, pct } if pct.abs() < 1e-6 => Some(px.max(0.0)),
        _ => None,
    }
}

/// Parse a `border` / `border-top` shorthand (`<width> || <style> || <color>`).
pub fn parse_border_shorthand(
    input: &str,
    basis: &CssBasis,
    current_color: u32,
) -> (Option<f32>, Option<u8>, Option<u32>) {
    let s = input.trim();
    if s.eq_ignore_ascii_case("none") || s == "0" {
        return (Some(0.0), Some(BORDER_STYLE_NONE), None);
    }
    let mut width = None;
    let mut style = None;
    let mut color = None;
    for tok in split_top_level_ws(s) {
        if style.is_none() {
            if let Some(st) = parse_border_style(tok) {
                style = Some(st);
                continue;
            }
        }
        if width.is_none() {
            if let Some(w) = parse_border_width_px(tok, basis) {
                width = Some(w);
                continue;
            }
        }
        if color.is_none() {
            if let Some(c) = parse_and_resolve_color(tok, current_color) {
                color = Some(c);
            }
        }
    }
    // CSS default border-width when style is specified without width is medium (3px),
    // and default color is currentColor.
    if style.is_some() && style != Some(BORDER_STYLE_NONE) {
        if width.is_none() {
            width = Some(3.0);
        }
        if color.is_none() {
            color = Some(current_color);
        }
    }
    (width, style, color)
}

/// Parse a single corner radius pair (`"12px"` or `"12px 6px"` or `"50%"`).
pub fn parse_single_corner_radius(input: &str, basis: &CssBasis) -> Option<(f32, f32, u8)> {
    let toks = split_top_level_ws(input);
    if toks.is_empty() {
        return None;
    }
    let (rx, p1) = parse_radius_atom(toks[0], basis)?;
    let (ry, p2) = if toks.len() >= 2 {
        parse_radius_atom(toks[1], basis)?
    } else {
        (rx, p1)
    };
    Some((rx, ry, p1 | p2))
}

fn parse_radius_atom(tok: &str, basis: &CssBasis) -> Option<(f32, u8)> {
    match parse_css_length(tok, basis)? {
        CssLengthValue::Px(v) => Some((v.max(0.0), 0)),
        CssLengthValue::Percent(p) => Some(((p * 100.0).max(0.0), 1)),
        CssLengthValue::Calc { px, pct } => {
            if pct.abs() < 1e-6 {
                Some((px.max(0.0), 0))
            } else {
                Some(((pct * 100.0).max(0.0), 1))
            }
        }
        _ => None,
    }
}

/// Parse CSS `border-radius` shorthand including elliptical `rx1 rx2 rx3 rx4 / ry1 ry2 ry3 ry4`.
pub fn parse_border_radius_shorthand(
    input: &str,
    basis: &CssBasis,
) -> Option<([f32; 4], [f32; 4], [u8; 4])> {
    let parts = split_top_level_char(input, b'/');
    if parts.is_empty() {
        return None;
    }
    let mut xs = Vec::new();
    for t in split_top_level_ws(parts[0]) {
        xs.push(parse_radius_atom(t, basis)?);
    }
    let x4 = expand_four_values(&xs)?;

    let y4 = if parts.len() >= 2 {
        let mut ys = Vec::new();
        for t in split_top_level_ws(parts[1]) {
            ys.push(parse_radius_atom(t, basis)?);
        }
        expand_four_values(&ys)?
    } else {
        x4
    };

    Some((
        [x4[0].0, x4[1].0, x4[2].0, x4[3].0],
        [y4[0].0, y4[1].0, y4[2].0, y4[3].0],
        [
            x4[0].1 | y4[0].1,
            x4[1].1 | y4[1].1,
            x4[2].1 | y4[2].1,
            x4[3].1 | y4[3].1,
        ],
    ))
}

pub fn parse_outline_style(tok: &str) -> Option<u8> {
    if tok.trim().eq_ignore_ascii_case("auto") {
        Some(BORDER_STYLE_SOLID)
    } else {
        parse_border_style(tok)
    }
}
