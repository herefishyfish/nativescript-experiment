//! CSS Color Level 4 parser — thin wrapper over `csscolorparser`.
//!
//! Supports all 148 CSS named colors, `#rgb`/`#rgba`/`#rrggbb`/`#rrggbbaa`,
//! legacy & modern `rgb()`, `rgba()`, `hsl()`, `hsla()`, `hwb()`, `lab()`, `lch()`,
//! `oklab()`, `oklch()`, plus `"transparent"` -> `0x00000000` and `"currentcolor"`.

/// Parsed CSS color value packed in `0xRRGGBBAA` or deferred `CurrentColor`.
#[derive(Copy, Clone, Debug, PartialEq, Eq)]
pub enum ParsedColor {
    Rgba(u32),
    CurrentColor,
}

/// Pack 8-bit `(r, g, b, a)` channels into `0xRRGGBBAA`.
#[inline]
pub const fn pack_rgba(r: u8, g: u8, b: u8, a: u8) -> u32 {
    ((r as u32) << 24) | ((g as u32) << 16) | ((b as u32) << 8) | (a as u32)
}

/// Parse any CSS Color Level 4 string into `ParsedColor`.
pub fn parse_css_color(input: &str) -> Option<ParsedColor> {
    let s = input.trim();
    if s.is_empty() {
        return None;
    }
    if s.eq_ignore_ascii_case("currentcolor") {
        return Some(ParsedColor::CurrentColor);
    }
    if s.eq_ignore_ascii_case("transparent") {
        return Some(ParsedColor::Rgba(0x0000_0000));
    }
    let c = csscolorparser::parse(s).ok()?;
    let [r, g, b, a] = c.to_rgba8();
    Some(ParsedColor::Rgba(pack_rgba(r, g, b, a)))
}

/// Resolve a `ParsedColor` against the element's current `color` (`0xRRGGBBAA`).
#[inline]
pub const fn resolve_color(color: ParsedColor, current_color: u32) -> u32 {
    match color {
        ParsedColor::Rgba(rgba) => rgba,
        ParsedColor::CurrentColor => current_color,
    }
}

/// Parse a CSS color and immediately resolve `currentColor` against `current_color`.
#[inline]
pub fn parse_and_resolve_color(input: &str, current_color: u32) -> Option<u32> {
    parse_css_color(input).map(|c| resolve_color(c, current_color))
}
