//! Zero-regex, paren/quote-aware CSS tokenization and shared value helpers.

use crate::css::calc::{parse_css_length, CssBasis, CssLengthValue};

/// Split `input` by top-level `delim` characters (ignoring nested `(...)` and quotes).
pub fn split_top_level_char(input: &str, delim: u8) -> Vec<&str> {
    let mut out = Vec::new();
    let bytes = input.as_bytes();
    let mut start = 0usize;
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
            c if c == delim && depth == 0 => {
                let seg = input[start..i].trim();
                if !seg.is_empty() {
                    out.push(seg);
                }
                start = i + 1;
            }
            _ => {}
        }
    }
    let tail = input[start..].trim();
    if !tail.is_empty() {
        out.push(tail);
    }
    out
}

/// Split `input` by top-level ASCII whitespace (keeping `func(...)` and quoted strings intact).
pub fn split_top_level_ws(input: &str) -> Vec<&str> {
    let mut out = Vec::new();
    let bytes = input.as_bytes();
    let n = bytes.len();
    let mut i = 0;

    while i < n {
        while i < n && bytes[i].is_ascii_whitespace() {
            i += 1;
        }
        if i >= n {
            break;
        }
        let start = i;
        let mut depth = 0u32;
        let mut quote: u8 = 0;
        while i < n {
            let b = bytes[i];
            if quote != 0 {
                if b == quote && (i == 0 || bytes[i - 1] != b'\\') {
                    quote = 0;
                }
                i += 1;
                continue;
            }
            match b {
                b'"' | b'\'' => quote = b,
                b'(' => depth += 1,
                b')' => depth = depth.saturating_sub(1),
                c if c.is_ascii_whitespace() && depth == 0 => break,
                _ => {}
            }
            i += 1;
        }
        if i > start {
            out.push(&input[start..i]);
        }
    }
    out
}

/// Parse a function call `name(inner)` returning `(name, inner)`.
pub fn split_func_call(tok: &str) -> Option<(&str, &str)> {
    let s = tok.trim();
    let open = s.find('(')?;
    if !s.ends_with(')') {
        return None;
    }
    let name = s[..open].trim();
    let inner = &s[open + 1..s.len() - 1];
    Some((name, inner))
}

/// Expand 1..4 CSS box values `[v0, v1, v2, v3]` into TRBL or TL-TR-BR-BL order.
pub fn expand_four_values<T: Copy>(vals: &[T]) -> Option<[T; 4]> {
    match vals.len() {
        1 => Some([vals[0], vals[0], vals[0], vals[0]]),
        2 => Some([vals[0], vals[1], vals[0], vals[1]]),
        3 => Some([vals[0], vals[1], vals[2], vals[1]]),
        4 => Some([vals[0], vals[1], vals[2], vals[3]]),
        _ => None,
    }
}

pub fn parse_number_or_percent_ratio(s: &str) -> Option<f32> {
    let s = s.trim();
    if let Some(num) = s.strip_suffix('%') {
        let v = num.trim().parse::<f32>().ok()?;
        v.is_finite().then_some(v * 0.01)
    } else {
        let v = s.parse::<f32>().ok()?;
        v.is_finite().then_some(v)
    }
}

/// Parse 1 or 2 CSS `<position>` tokens (`center`, `left top`, `25% 75%`, `10px 20px`).
pub fn parse_position_pair(toks: &[&str], basis: &CssBasis) -> Option<(f32, f32, [u8; 2])> {
    if toks.is_empty() {
        return None;
    }
    let parse_one = |s: &str, is_y: bool| -> Option<(f32, u8)> {
        if s.eq_ignore_ascii_case("center") {
            Some((0.5, 1))
        } else if s.eq_ignore_ascii_case("left") && !is_y {
            Some((0.0, 1))
        } else if s.eq_ignore_ascii_case("right") && !is_y {
            Some((1.0, 1))
        } else if s.eq_ignore_ascii_case("top") && is_y {
            Some((0.0, 1))
        } else if s.eq_ignore_ascii_case("bottom") && is_y {
            Some((1.0, 1))
        } else if s.eq_ignore_ascii_case("left") || s.eq_ignore_ascii_case("top") {
            Some((0.0, 1))
        } else if s.eq_ignore_ascii_case("right") || s.eq_ignore_ascii_case("bottom") {
            Some((1.0, 1))
        } else {
            match parse_css_length(s, basis)? {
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
    };

    if toks.len() == 1 {
        let t = toks[0];
        if t.eq_ignore_ascii_case("top") {
            return Some((0.5, 0.0, [1, 1]));
        }
        if t.eq_ignore_ascii_case("bottom") {
            return Some((0.5, 1.0, [1, 1]));
        }
        let (x, xp) = parse_one(t, false)?;
        return Some((x, 0.5, [xp, 1]));
    }

    // Handle swapped keywords like `top left`
    let t0 = toks[0];
    let t1 = toks[1];
    let (sx, sy) = if (t0.eq_ignore_ascii_case("top") || t0.eq_ignore_ascii_case("bottom"))
        && (t1.eq_ignore_ascii_case("left")
            || t1.eq_ignore_ascii_case("right")
            || t1.eq_ignore_ascii_case("center"))
    {
        (t1, t0)
    } else {
        (t0, t1)
    };
    let (x, xp) = parse_one(sx, false)?;
    let (y, yp) = parse_one(sy, true)?;
    Some((x, y, [xp, yp]))
}
