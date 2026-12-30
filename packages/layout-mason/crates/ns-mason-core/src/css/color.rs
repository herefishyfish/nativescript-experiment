//! CSS Color Level 4 & Level 5 parser (`csscolorparser` + native `color-mix()`).
//!
//! Supports:
//! - All 148 CSS named colors, `#rgb`/`#rgba`/`#rrggbb`/`#rrggbbaa`,
//! - Legacy & modern `rgb()`, `rgba()`, `hsl()`, `hsla()`, `hwb()`, `lab()`, `lch()`,
//!   `oklab()`, `oklch()`, plus `"transparent"` -> `0x00000000` and `"currentcolor"`,
//! - Full CSS Color 5 `color-mix(in <colorspace> [<hue-method> hue], <color> [<p>%], <color> [<p>%])`
//!   for `srgb`, `srgb-linear`, `hsl`, `hwb`, `oklab`, and `oklch` with percentage normalization,
//!   premultiplied-alpha interpolation, powerless/missing hue carry-forward, nested `color-mix()`,
//!   and `currentcolor` resolution.

use crate::css::calc::starts_with_func_ci;
use crate::css::visual::{split_func_call, split_top_level_char, split_top_level_ws};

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

/// Parse any CSS Color Level 4/5 string into `ParsedColor`.
///
/// Note: When `color-mix()` references `currentColor` and is parsed via `parse_css_color`
/// without a `current_color` context, `currentColor` falls back to opaque black (`#000000ff`).
/// Prefer `parse_and_resolve_color(input, current_color)` whenever an element's `color` is known.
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
    if starts_with_func_ci(s, "color-mix") {
        return parse_color_mix(s, 0x0000_00FF, 0).map(|c| ParsedColor::Rgba(c.to_u32()));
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

/// Parse a CSS Color Level 4/5 string (including `color-mix()`) and resolve `currentColor`
/// against `current_color`.
#[inline]
pub fn parse_and_resolve_color(input: &str, current_color: u32) -> Option<u32> {
    let s = input.trim();
    if s.is_empty() {
        return None;
    }
    if starts_with_func_ci(s, "color-mix") {
        return parse_color_mix(s, current_color, 0).map(|c| c.to_u32());
    }
    parse_css_color(s).map(|c| resolve_color(c, current_color))
}

// ============================================================================
// CSS Color Level 5 `color-mix()` Engine (f64 precision, premultiplied alpha)
// ============================================================================

const MAX_COLOR_MIX_DEPTH: u32 = 16;

#[derive(Copy, Clone, Debug)]
struct RgbaF64 {
    r: f64,
    g: f64,
    b: f64,
    a: f64,
}

impl RgbaF64 {
    #[inline]
    fn from_u32(rgba: u32) -> Self {
        Self {
            r: ((rgba >> 24) & 0xFF) as f64 / 255.0,
            g: ((rgba >> 16) & 0xFF) as f64 / 255.0,
            b: ((rgba >> 8) & 0xFF) as f64 / 255.0,
            a: (rgba & 0xFF) as f64 / 255.0,
        }
    }

    #[inline]
    fn to_u32(self) -> u32 {
        #[inline]
        fn q(v: f64) -> u8 {
            if !v.is_finite() {
                0
            } else {
                (v.clamp(0.0, 1.0) * 255.0).round() as u8
            }
        }
        pack_rgba(q(self.r), q(self.g), q(self.b), q(self.a))
    }
}

#[derive(Copy, Clone, Debug, PartialEq, Eq)]
enum MixColorSpace {
    Srgb,
    SrgbLinear,
    Hsl,
    Hwb,
    Oklab,
    Oklch,
}

#[derive(Copy, Clone, Debug, PartialEq, Eq)]
enum HueMethod {
    Shorter,
    Longer,
    Increasing,
    Decreasing,
}

fn parse_rgba_f64(input: &str, current_color: u32, depth: u32) -> Option<RgbaF64> {
    if depth > MAX_COLOR_MIX_DEPTH {
        return None;
    }
    let s = input.trim();
    if s.is_empty() {
        return None;
    }
    if s.eq_ignore_ascii_case("currentcolor") {
        return Some(RgbaF64::from_u32(current_color));
    }
    if s.eq_ignore_ascii_case("transparent") {
        return Some(RgbaF64 {
            r: 0.0,
            g: 0.0,
            b: 0.0,
            a: 0.0,
        });
    }
    if starts_with_func_ci(s, "color-mix") {
        return parse_color_mix(s, current_color, depth + 1);
    }
    let c = csscolorparser::parse(s).ok()?;
    Some(RgbaF64 {
        r: (c.r as f64).clamp(0.0, 1.0),
        g: (c.g as f64).clamp(0.0, 1.0),
        b: (c.b as f64).clamp(0.0, 1.0),
        a: (c.a as f64).clamp(0.0, 1.0),
    })
}

fn parse_color_mix(input: &str, current_color: u32, depth: u32) -> Option<RgbaF64> {
    if depth > MAX_COLOR_MIX_DEPTH {
        return None;
    }
    let (name, inner) = split_func_call(input)?;
    if !name.eq_ignore_ascii_case("color-mix") {
        return None;
    }
    let args = split_top_level_char(inner, b',');
    if args.len() != 3 {
        return None;
    }

    let (space, hue_method) = parse_mix_interpolation_method(args[0])?;
    let (c1, pct1) = parse_mix_color_arg(args[1], current_color, depth)?;
    let (c2, pct2) = parse_mix_color_arg(args[2], current_color, depth)?;

    // CSS Color 5 §2.2 percentage normalization
    let (p1, p2) = match (pct1, pct2) {
        (None, None) => (0.5, 0.5),
        (Some(a), None) => (a, 1.0 - a),
        (None, Some(b)) => (1.0 - b, b),
        (Some(a), Some(b)) => (a, b),
    };
    let sum = p1 + p2;
    if sum <= 1e-12 {
        return None;
    }
    let alpha_mult = if sum < 1.0 { sum } else { 1.0 };
    let w1 = p1 / sum;
    let w2 = p2 / sum;

    Some(interpolate_colors(c1, c2, w1, w2, alpha_mult, space, hue_method))
}

fn parse_mix_interpolation_method(arg: &str) -> Option<(MixColorSpace, HueMethod)> {
    let toks = split_top_level_ws(arg);
    if toks.len() != 2 && toks.len() != 4 {
        return None;
    }
    if !toks[0].eq_ignore_ascii_case("in") {
        return None;
    }
    let (space, is_polar) = match toks[1].to_ascii_lowercase().as_str() {
        "srgb" => (MixColorSpace::Srgb, false),
        "srgb-linear" => (MixColorSpace::SrgbLinear, false),
        "oklab" => (MixColorSpace::Oklab, false),
        "hsl" => (MixColorSpace::Hsl, true),
        "hwb" => (MixColorSpace::Hwb, true),
        "oklch" => (MixColorSpace::Oklch, true),
        _ => return None,
    };
    if toks.len() == 2 {
        return Some((space, HueMethod::Shorter));
    }
    if !is_polar || !toks[3].eq_ignore_ascii_case("hue") {
        return None;
    }
    let hue = match toks[2].to_ascii_lowercase().as_str() {
        "shorter" => HueMethod::Shorter,
        "longer" => HueMethod::Longer,
        "increasing" => HueMethod::Increasing,
        "decreasing" => HueMethod::Decreasing,
        _ => return None,
    };
    Some((space, hue))
}

fn parse_mix_color_arg(
    arg: &str,
    current_color: u32,
    depth: u32,
) -> Option<(RgbaF64, Option<f64>)> {
    let toks = split_top_level_ws(arg);
    match toks.len() {
        1 => Some((parse_rgba_f64(toks[0], current_color, depth)?, None)),
        2 => {
            if let Some(p) = parse_mix_percent(toks[1]) {
                Some((parse_rgba_f64(toks[0], current_color, depth)?, Some(p)))
            } else if let Some(p) = parse_mix_percent(toks[0]) {
                Some((parse_rgba_f64(toks[1], current_color, depth)?, Some(p)))
            } else {
                None
            }
        }
        _ => None,
    }
}

fn parse_mix_percent(tok: &str) -> Option<f64> {
    let num_str = tok.trim().strip_suffix('%')?;
    let v = num_str.trim().parse::<f64>().ok()?;
    (v.is_finite() && (0.0..=100.0).contains(&v)).then_some(v * 0.01)
}

fn interpolate_colors(
    c1: RgbaF64,
    c2: RgbaF64,
    w1: f64,
    w2: f64,
    alpha_mult: f64,
    space: MixColorSpace,
    hue_method: HueMethod,
) -> RgbaF64 {
    let a1 = c1.a.clamp(0.0, 1.0);
    let a2 = c2.a.clamp(0.0, 1.0);
    let a_interp = w1 * a1 + w2 * a2;
    if a_interp <= 1e-12 {
        return RgbaF64 {
            r: 0.0,
            g: 0.0,
            b: 0.0,
            a: 0.0,
        };
    }

    let mix_premul = |v1: f64, v2: f64| -> f64 { (w1 * v1 * a1 + w2 * v2 * a2) / a_interp };
    let final_a = (a_interp * alpha_mult).clamp(0.0, 1.0);

    let (r, g, b) = match space {
        MixColorSpace::Srgb => (
            mix_premul(c1.r, c2.r),
            mix_premul(c1.g, c2.g),
            mix_premul(c1.b, c2.b),
        ),
        MixColorSpace::SrgbLinear => {
            let lr = mix_premul(srgb_to_linear(c1.r), srgb_to_linear(c2.r));
            let lg = mix_premul(srgb_to_linear(c1.g), srgb_to_linear(c2.g));
            let lb = mix_premul(srgb_to_linear(c1.b), srgb_to_linear(c2.b));
            (linear_to_srgb(lr), linear_to_srgb(lg), linear_to_srgb(lb))
        }
        MixColorSpace::Oklab => {
            let (l1, oa1, ob1) = srgb_to_oklab(c1.r, c1.g, c1.b);
            let (l2, oa2, ob2) = srgb_to_oklab(c2.r, c2.g, c2.b);
            oklab_to_srgb(
                mix_premul(l1, l2),
                mix_premul(oa1, oa2),
                mix_premul(ob1, ob2),
            )
        }
        MixColorSpace::Oklch => {
            let (l1, oa1, ob1) = srgb_to_oklab(c1.r, c1.g, c1.b);
            let (l2, oa2, ob2) = srgb_to_oklab(c2.r, c2.g, c2.b);
            let ch1 = (oa1 * oa1 + ob1 * ob1).sqrt();
            let ch2 = (oa2 * oa2 + ob2 * ob2).sqrt();
            let h1 = (a1 > 1e-12 && ch1 > 1e-5).then(|| ob1.atan2(oa1).to_degrees().rem_euclid(360.0));
            let h2 = (a2 > 1e-12 && ch2 > 1e-5).then(|| ob2.atan2(oa2).to_degrees().rem_euclid(360.0));
            let l = mix_premul(l1, l2);
            let ch = mix_premul(ch1, ch2);
            let h = mix_hue(h1, h2, w2, hue_method).to_radians();
            oklab_to_srgb(l, ch * h.cos(), ch * h.sin())
        }
        MixColorSpace::Hsl => {
            let (h1_raw, s1, l1) = srgb_to_hsl(c1.r, c1.g, c1.b);
            let (h2_raw, s2, l2) = srgb_to_hsl(c2.r, c2.g, c2.b);
            let h1 = (a1 > 1e-12).then_some(h1_raw).flatten();
            let h2 = (a2 > 1e-12).then_some(h2_raw).flatten();
            let h = mix_hue(h1, h2, w2, hue_method);
            let s = mix_premul(s1, s2).clamp(0.0, 1.0);
            let l = mix_premul(l1, l2).clamp(0.0, 1.0);
            hsl_to_srgb(h, s, l)
        }
        MixColorSpace::Hwb => {
            let (h1_raw, wh1, bl1) = srgb_to_hwb(c1.r, c1.g, c1.b);
            let (h2_raw, wh2, bl2) = srgb_to_hwb(c2.r, c2.g, c2.b);
            let h1 = (a1 > 1e-12).then_some(h1_raw).flatten();
            let h2 = (a2 > 1e-12).then_some(h2_raw).flatten();
            let h = mix_hue(h1, h2, w2, hue_method);
            let wh = mix_premul(wh1, wh2).clamp(0.0, 1.0);
            let bl = mix_premul(bl1, bl2).clamp(0.0, 1.0);
            hwb_to_srgb(h, wh, bl)
        }
    };

    RgbaF64 {
        r: r.clamp(0.0, 1.0),
        g: g.clamp(0.0, 1.0),
        b: b.clamp(0.0, 1.0),
        a: final_a,
    }
}

fn mix_hue(h1: Option<f64>, h2: Option<f64>, t: f64, method: HueMethod) -> f64 {
    match (h1, h2) {
        (Some(mut a), Some(mut b)) => {
            a = a.rem_euclid(360.0);
            b = b.rem_euclid(360.0);
            match method {
                HueMethod::Shorter => {
                    if b - a > 180.0 {
                        a += 360.0;
                    } else if b - a < -180.0 {
                        b += 360.0;
                    }
                }
                HueMethod::Longer => {
                    if 0.0 < b - a && b - a < 180.0 {
                        a += 360.0;
                    } else if -180.0 < b - a && b - a <= 0.0 {
                        b += 360.0;
                    }
                }
                HueMethod::Increasing => {
                    if b < a {
                        b += 360.0;
                    }
                }
                HueMethod::Decreasing => {
                    if a < b {
                        a += 360.0;
                    }
                }
            }
            ((1.0 - t) * a + t * b).rem_euclid(360.0)
        }
        (Some(a), None) => a.rem_euclid(360.0),
        (None, Some(b)) => b.rem_euclid(360.0),
        (None, None) => 0.0,
    }
}

#[inline]
fn srgb_to_linear(c: f64) -> f64 {
    if c <= 0.04045 {
        c / 12.92
    } else {
        ((c + 0.055) / 1.055).powf(2.4)
    }
}

#[inline]
fn linear_to_srgb(c: f64) -> f64 {
    let sign = if c < 0.0 { -1.0 } else { 1.0 };
    let abs = c.abs();
    if abs <= 0.0031308 {
        12.92 * c
    } else {
        sign * (1.055 * abs.powf(1.0 / 2.4) - 0.055)
    }
}

fn srgb_to_oklab(r: f64, g: f64, b: f64) -> (f64, f64, f64) {
    let lr = srgb_to_linear(r);
    let lg = srgb_to_linear(g);
    let lb = srgb_to_linear(b);

    let l = (0.4122214708 * lr + 0.5363325363 * lg + 0.0514459929 * lb).cbrt();
    let m = (0.2119034982 * lr + 0.6806995451 * lg + 0.1073969566 * lb).cbrt();
    let s = (0.0883024619 * lr + 0.2817188376 * lg + 0.6299787005 * lb).cbrt();

    let ok_l = 0.2104542553 * l + 0.7936177850 * m - 0.0040720468 * s;
    let ok_a = 1.9779984951 * l - 2.4285922050 * m + 0.4505937099 * s;
    let ok_b = 0.0259040371 * l + 0.7827717662 * m - 0.8086757660 * s;
    (ok_l, ok_a, ok_b)
}

fn oklab_to_srgb(ok_l: f64, ok_a: f64, ok_b: f64) -> (f64, f64, f64) {
    let l_ = ok_l + 0.3963377774 * ok_a + 0.2158037573 * ok_b;
    let m_ = ok_l - 0.1055613458 * ok_a - 0.0638541728 * ok_b;
    let s_ = ok_l - 0.0894841775 * ok_a - 1.2914855480 * ok_b;

    let l = l_ * l_ * l_;
    let m = m_ * m_ * m_;
    let s = s_ * s_ * s_;

    let lr = 4.0767416621 * l - 3.3077115913 * m + 0.2309699292 * s;
    let lg = -1.2684380046 * l + 2.6097574011 * m - 0.3413193965 * s;
    let lb = -0.0041960863 * l - 0.7034186147 * m + 1.7076147010 * s;

    (linear_to_srgb(lr), linear_to_srgb(lg), linear_to_srgb(lb))
}

fn srgb_to_hsl(r: f64, g: f64, b: f64) -> (Option<f64>, f64, f64) {
    let max = r.max(g).max(b);
    let min = r.min(g).min(b);
    let d = max - min;
    let l = 0.5 * (max + min);

    if d <= 1e-12 {
        return (None, 0.0, l);
    }

    let s = if l == 0.0 || l == 1.0 {
        0.0
    } else {
        (max - l) / l.min(1.0 - l)
    };
    let mut h = if (max - r).abs() <= 1e-12 {
        ((g - b) / d) + if g < b { 6.0 } else { 0.0 }
    } else if (max - g).abs() <= 1e-12 {
        ((b - r) / d) + 2.0
    } else {
        ((r - g) / d) + 4.0
    };
    h *= 60.0;
    (Some(h.rem_euclid(360.0)), s.clamp(0.0, 1.0), l.clamp(0.0, 1.0))
}

fn hsl_to_srgb(h: f64, s: f64, l: f64) -> (f64, f64, f64) {
    let h = h.rem_euclid(360.0);
    let a = s * l.min(1.0 - l);
    let f = |n: f64| -> f64 {
        let k = (n + h / 30.0) % 12.0;
        l - a * (k - 3.0).min(9.0 - k).min(1.0).max(-1.0)
    };
    (f(0.0), f(8.0), f(4.0))
}

fn srgb_to_hwb(r: f64, g: f64, b: f64) -> (Option<f64>, f64, f64) {
    let max = r.max(g).max(b);
    let min = r.min(g).min(b);
    let w = min;
    let bl = 1.0 - max;
    if w + bl >= 1.0 - 1e-9 {
        return (None, w, bl);
    }
    let (h, _, _) = srgb_to_hsl(r, g, b);
    (h, w, bl)
}

fn hwb_to_srgb(h: f64, w: f64, bl: f64) -> (f64, f64, f64) {
    if w + bl >= 1.0 {
        let gray = w / (w + bl);
        return (gray, gray, gray);
    }
    let (r, g, b) = hsl_to_srgb(h, 1.0, 0.5);
    let scale = 1.0 - w - bl;
    (r * scale + w, g * scale + w, b * scale + w)
}
