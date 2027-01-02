//! CSS declaration list splitter and shared value list helpers.

use crate::css::calc::{parse_css_length, CssBasis, CssLengthValue};
use crate::css::visual::{expand_four_values, split_top_level_ws};

#[inline]
pub(super) fn fnv1a_hash_trimmed(s: &str) -> u64 {
    let mut h: u64 = 0xcbf2_9ce4_8422_2325;
    for &b in s.trim().as_bytes() {
        h ^= b as u64;
        h = h.wrapping_mul(0x0000_0100_0000_01b3);
    }
    // Avoid colliding with the uninitialized sentinel `0`
    if h == 0 { 1 } else { h }
}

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

pub(super) fn parse_1_to_4_lengths(val: &str, basis: &CssBasis) -> Option<[CssLengthValue; 4]> {
    let mut list = Vec::new();
    for t in split_top_level_ws(val) {
        list.push(parse_css_length(t, basis)?);
    }
    expand_four_values(&list)
}

pub(super) fn parse_1_or_2_lengths(
    val: &str,
    basis: &CssBasis,
) -> Option<(CssLengthValue, CssLengthValue)> {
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
