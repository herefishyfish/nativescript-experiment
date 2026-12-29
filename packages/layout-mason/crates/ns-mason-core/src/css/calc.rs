//! CSS Length Units & Math Functions (`calc()`, `min()`, `max()`, `clamp()`).
//!
//! Zero-regex recursive-descent parser supporting:
//! - Units: `px`, `dp`, `dip`, `pt`, `pc`, `in`, `cm`, `mm`, `q`, `em`, `rem`, `vw`, `vh`, `vmin`, `vmax`, `%`
//! - Keywords: `auto`, `none`, `min-content`, `max-content`, `fit-content`
//! - Math functions: `calc(...)`, `min(...)`, `max(...)`, `clamp(lo, mid, hi)` with `+`, `-`, `*`, `/`,
//!   nested parentheses, and mixed linear `% + px` expressions.

use taffy::style::{Dimension, LengthPercentage, LengthPercentageAuto};

/// Viewport, root font, element font, and DPI scaling basis for CSS unit resolution.
#[derive(Copy, Clone, Debug, PartialEq)]
pub struct CssBasis {
    pub vw: f32,
    pub vh: f32,
    pub root_font_px: f32,
    pub node_font_px: f32,
    pub dpi_scale: f32,
}

impl Default for CssBasis {
    fn default() -> Self {
        Self {
            vw: 0.0,
            vh: 0.0,
            root_font_px: 16.0,
            node_font_px: 16.0,
            dpi_scale: 1.0,
        }
    }
}

impl CssBasis {
    #[inline]
    pub fn with_node_font(self, font_px: f32) -> Self {
        Self {
            node_font_px: if font_px.is_finite() && font_px > 0.0 {
                font_px
            } else {
                self.root_font_px
            },
            ..self
        }
    }
}

/// Parsed CSS length/dimension value, preserving mixed linear `% + px` expressions.
#[derive(Copy, Clone, Debug, PartialEq)]
pub enum CssLengthValue {
    Auto,
    None,
    MinContent,
    MaxContent,
    FitContent,
    /// Absolute length resolved to CSS px.
    Px(f32),
    /// Percentage as fraction (`50%` => `0.5`).
    Percent(f32),
    /// Linear combination `pct * reference_size + px` (`pct` as fraction).
    Calc { px: f32, pct: f32 },
}

impl CssLengthValue {
    /// Resolve to CSS px given an optional percentage reference size.
    #[inline]
    pub fn resolve_px(self, ref_size: Option<f32>) -> Option<f32> {
        match self {
            Self::Px(v) => Some(v),
            Self::Percent(p) => ref_size.map(|r| r * p),
            Self::Calc { px, pct } => {
                if pct.abs() < 1e-6 {
                    Some(px)
                } else {
                    ref_size.map(|r| r * pct + px)
                }
            }
            _ => None,
        }
    }

    /// Resolve to a concrete pixel value using `ref_size` (or `0.0` for `%` if unknown).
    #[inline]
    pub fn resolve_px_or_zero(self, ref_size: Option<f32>) -> f32 {
        match self {
            Self::Px(v) => v,
            Self::Percent(p) => ref_size.map(|r| r * p).unwrap_or(0.0),
            Self::Calc { px, pct } => ref_size.map(|r| r * pct + px).unwrap_or(px),
            _ => 0.0,
        }
    }

    /// Returns `Some((px, pct))` if this value is a mixed `% + px` calc that needs reference resolution.
    #[inline]
    pub fn as_mixed_calc(self) -> Option<(f32, f32)> {
        match self {
            Self::Calc { px, pct } if pct.abs() >= 1e-6 && px.abs() >= 1e-6 => Some((px, pct)),
            _ => None,
        }
    }

    /// Convert to Taffy `Dimension` (using `fallback_ref` if mixed calc).
    #[inline]
    pub fn to_dimension(self, fallback_ref: Option<f32>) -> Dimension {
        match self {
            Self::Px(v) => Dimension::Length(v),
            Self::Percent(p) => Dimension::Percent(p),
            Self::Calc { px, pct } => {
                if pct.abs() < 1e-6 {
                    Dimension::Length(px)
                } else if px.abs() < 1e-6 {
                    Dimension::Percent(pct)
                } else if let Some(r) = fallback_ref.filter(|&v| v.is_finite() && v > 0.0) {
                    Dimension::Length(r * pct + px)
                } else {
                    Dimension::Percent(pct)
                }
            }
            Self::Auto | Self::None | Self::MinContent | Self::MaxContent | Self::FitContent => {
                Dimension::Auto
            }
        }
    }

    /// Convert to Taffy `LengthPercentage` (non-negative lengths for padding/border/gap).
    #[inline]
    pub fn to_length_percentage(self, fallback_ref: Option<f32>) -> LengthPercentage {
        match self {
            Self::Px(v) => LengthPercentage::Length(v.max(0.0)),
            Self::Percent(p) => LengthPercentage::Percent(p.max(0.0)),
            Self::Calc { px, pct } => {
                if pct.abs() < 1e-6 {
                    LengthPercentage::Length(px.max(0.0))
                } else if px.abs() < 1e-6 {
                    LengthPercentage::Percent(pct.max(0.0))
                } else if let Some(r) = fallback_ref.filter(|&v| v.is_finite() && v > 0.0) {
                    LengthPercentage::Length((r * pct + px).max(0.0))
                } else {
                    LengthPercentage::Length(px.max(0.0))
                }
            }
            _ => LengthPercentage::Length(0.0),
        }
    }

    /// Convert to Taffy `LengthPercentageAuto` (signed lengths for margin/inset).
    #[inline]
    pub fn to_length_percentage_auto(self, fallback_ref: Option<f32>) -> LengthPercentageAuto {
        match self {
            Self::Px(v) => LengthPercentageAuto::Length(v),
            Self::Percent(p) => LengthPercentageAuto::Percent(p),
            Self::Calc { px, pct } => {
                if pct.abs() < 1e-6 {
                    LengthPercentageAuto::Length(px)
                } else if px.abs() < 1e-6 {
                    LengthPercentageAuto::Percent(pct)
                } else if let Some(r) = fallback_ref.filter(|&v| v.is_finite() && v > 0.0) {
                    LengthPercentageAuto::Length(r * pct + px)
                } else {
                    LengthPercentageAuto::Percent(pct)
                }
            }
            _ => LengthPercentageAuto::Auto,
        }
    }
}

/// Convert a numeric quantity + CSS unit suffix into CSS px.
pub fn convert_unit_to_px(value: f32, unit: &str, basis: &CssBasis) -> Option<f32> {
    if !value.is_finite() {
        return None;
    }
    let u = unit.trim();
    if u.is_empty() {
        return if value == 0.0 { Some(0.0) } else { Some(value) };
    }
    if u.eq_ignore_ascii_case("px") || u.eq_ignore_ascii_case("dp") || u.eq_ignore_ascii_case("dip") {
        Some(value)
    } else if u.eq_ignore_ascii_case("pt") {
        Some(value * (96.0 / 72.0))
    } else if u.eq_ignore_ascii_case("pc") {
        Some(value * 16.0)
    } else if u.eq_ignore_ascii_case("in") {
        Some(value * 96.0)
    } else if u.eq_ignore_ascii_case("cm") {
        Some(value * (96.0 / 2.54))
    } else if u.eq_ignore_ascii_case("mm") {
        Some(value * (96.0 / 25.4))
    } else if u.eq_ignore_ascii_case("q") {
        Some(value * (96.0 / 101.6))
    } else if u.eq_ignore_ascii_case("em") {
        Some(value * basis.node_font_px)
    } else if u.eq_ignore_ascii_case("rem") {
        Some(value * basis.root_font_px)
    } else if u.eq_ignore_ascii_case("vw") {
        Some(value * basis.vw * 0.01)
    } else if u.eq_ignore_ascii_case("vh") {
        Some(value * basis.vh * 0.01)
    } else if u.eq_ignore_ascii_case("vmin") {
        Some(value * basis.vw.min(basis.vh) * 0.01)
    } else if u.eq_ignore_ascii_case("vmax") {
        Some(value * basis.vw.max(basis.vh) * 0.01)
    } else {
        None
    }
}

/// Parse a CSS angle (`deg`, `rad`, `grad`, `turn`) into degrees.
pub fn parse_css_angle_deg(input: &str) -> Option<f32> {
    let s = input.trim();
    if s.is_empty() {
        return None;
    }
    if let Some(n) = strip_suffix_ci(s, "deg") {
        let v = n.trim().parse::<f32>().ok()?;
        return v.is_finite().then_some(v);
    }
    if let Some(n) = strip_suffix_ci(s, "rad") {
        let v = n.trim().parse::<f32>().ok()?;
        return v.is_finite().then_some(v.to_degrees());
    }
    if let Some(n) = strip_suffix_ci(s, "grad") {
        let v = n.trim().parse::<f32>().ok()?;
        return v.is_finite().then_some(v * 0.9);
    }
    if let Some(n) = strip_suffix_ci(s, "turn") {
        let v = n.trim().parse::<f32>().ok()?;
        return v.is_finite().then_some(v * 360.0);
    }
    if let Ok(v) = s.parse::<f32>() {
        if v == 0.0 {
            return Some(0.0);
        }
    }
    None
}

/// Parse a CSS length, keyword, or math function (`calc`, `min`, `max`, `clamp`).
pub fn parse_css_length(input: &str, basis: &CssBasis) -> Option<CssLengthValue> {
    parse_css_length_with_ref(input, basis, None)
}

/// Parse a CSS length, keyword, or math function with an optional percentage reference size
/// (used when `min()`/`max()`/`clamp()` compares mixed `%` and `px` arguments).
pub fn parse_css_length_with_ref(
    input: &str,
    basis: &CssBasis,
    ref_size: Option<f32>,
) -> Option<CssLengthValue> {
    let s = input.trim();
    if s.is_empty() {
        return None;
    }
    if s.eq_ignore_ascii_case("auto") {
        return Some(CssLengthValue::Auto);
    }
    if s.eq_ignore_ascii_case("none") {
        return Some(CssLengthValue::None);
    }
    if s.eq_ignore_ascii_case("min-content") {
        return Some(CssLengthValue::MinContent);
    }
    if s.eq_ignore_ascii_case("max-content") {
        return Some(CssLengthValue::MaxContent);
    }
    if s.eq_ignore_ascii_case("fit-content") || starts_with_func_ci(s, "fit-content") {
        return Some(CssLengthValue::FitContent);
    }

    if starts_with_func_ci(s, "calc")
        || starts_with_func_ci(s, "min")
        || starts_with_func_ci(s, "max")
        || starts_with_func_ci(s, "clamp")
    {
        return eval_math_expr(s, basis, ref_size);
    }

    parse_simple_dimension(s, basis)
}

/// Parse a non-function length/percentage token like `16px`, `2rem`, `50%`, `0`.
fn parse_simple_dimension(s: &str, basis: &CssBasis) -> Option<CssLengthValue> {
    let (num_str, unit_str) = split_number_and_unit(s)?;
    let num = num_str.parse::<f32>().ok()?;
    if !num.is_finite() {
        return None;
    }
    if unit_str == "%" {
        return Some(CssLengthValue::Percent(num * 0.01));
    }
    let px = convert_unit_to_px(num, unit_str, basis)?;
    Some(CssLengthValue::Px(px))
}

/// Evaluate a CSS math function expression (`calc(...)`, `min(...)`, `max(...)`, `clamp(...)`).
pub fn eval_math_expr(
    input: &str,
    basis: &CssBasis,
    ref_size: Option<f32>,
) -> Option<CssLengthValue> {
    let mut parser = MathParser::new(input.trim(), basis, ref_size);
    let val = parser.parse_expr()?;
    parser.skip_ws();
    if !parser.is_eof() {
        return None;
    }
    Some(val.into_length_value())
}

#[derive(Copy, Clone, Debug)]
struct LinearVal {
    px: f32,
    pct: f32,
    is_number: bool,
}

impl LinearVal {
    fn number(v: f32) -> Self {
        Self {
            px: v,
            pct: 0.0,
            is_number: true,
        }
    }

    fn px(v: f32) -> Self {
        Self {
            px: v,
            pct: 0.0,
            is_number: false,
        }
    }

    fn pct(p: f32) -> Self {
        Self {
            px: 0.0,
            pct: p,
            is_number: false,
        }
    }

    fn into_length_value(self) -> CssLengthValue {
        if self.pct.abs() < 1e-6 {
            CssLengthValue::Px(self.px)
        } else if self.px.abs() < 1e-6 {
            CssLengthValue::Percent(self.pct)
        } else {
            CssLengthValue::Calc {
                px: self.px,
                pct: self.pct,
            }
        }
    }

    fn eval_comparable(&self, ref_size: Option<f32>) -> Option<f32> {
        if self.pct.abs() < 1e-6 {
            Some(self.px)
        } else {
            ref_size.map(|r| r * self.pct + self.px)
        }
    }
}

struct MathParser<'a> {
    src: &'a str,
    bytes: &'a [u8],
    pos: usize,
    basis: &'a CssBasis,
    ref_size: Option<f32>,
    depth: u32,
}

impl<'a> MathParser<'a> {
    fn new(src: &'a str, basis: &'a CssBasis, ref_size: Option<f32>) -> Self {
        Self {
            src,
            bytes: src.as_bytes(),
            pos: 0,
            basis,
            ref_size,
            depth: 0,
        }
    }

    #[inline]
    fn is_eof(&self) -> bool {
        self.pos >= self.bytes.len()
    }

    #[inline]
    fn peek(&self) -> Option<u8> {
        self.bytes.get(self.pos).copied()
    }

    fn skip_ws(&mut self) {
        while let Some(b) = self.peek() {
            if b.is_ascii_whitespace() {
                self.pos += 1;
            } else {
                break;
            }
        }
    }

    fn parse_expr(&mut self) -> Option<LinearVal> {
        self.depth += 1;
        if self.depth > 64 {
            return None;
        }
        let res = self.parse_add_sub();
        self.depth -= 1;
        res
    }

    fn parse_add_sub(&mut self) -> Option<LinearVal> {
        let mut lhs = self.parse_mul_div()?;
        loop {
            self.skip_ws();
            let op = match self.peek() {
                Some(b'+') => b'+',
                Some(b'-') => b'-',
                _ => break,
            };
            self.pos += 1;
            let rhs = self.parse_mul_div()?;
            if op == b'+' {
                lhs = LinearVal {
                    px: lhs.px + rhs.px,
                    pct: lhs.pct + rhs.pct,
                    is_number: lhs.is_number && rhs.is_number,
                };
            } else {
                lhs = LinearVal {
                    px: lhs.px - rhs.px,
                    pct: lhs.pct - rhs.pct,
                    is_number: lhs.is_number && rhs.is_number,
                };
            }
        }
        Some(lhs)
    }

    fn parse_mul_div(&mut self) -> Option<LinearVal> {
        let mut lhs = self.parse_unary()?;
        loop {
            self.skip_ws();
            let op = match self.peek() {
                Some(b'*') => b'*',
                Some(b'/') => b'/',
                _ => break,
            };
            self.pos += 1;
            let rhs = self.parse_unary()?;
            if op == b'*' {
                if lhs.is_number {
                    let s = lhs.px;
                    lhs = LinearVal {
                        px: rhs.px * s,
                        pct: rhs.pct * s,
                        is_number: rhs.is_number,
                    };
                } else if rhs.is_number {
                    let s = rhs.px;
                    lhs = LinearVal {
                        px: lhs.px * s,
                        pct: lhs.pct * s,
                        is_number: false,
                    };
                } else {
                    return None;
                }
            } else {
                // Division by scalar
                if !rhs.is_number || rhs.px.abs() < 1e-12 {
                    return None;
                }
                let s = rhs.px;
                lhs = LinearVal {
                    px: lhs.px / s,
                    pct: lhs.pct / s,
                    is_number: lhs.is_number,
                };
            }
        }
        Some(lhs)
    }

    fn parse_unary(&mut self) -> Option<LinearVal> {
        self.skip_ws();
        match self.peek() {
            Some(b'+') => {
                self.pos += 1;
                self.parse_unary()
            }
            Some(b'-') => {
                self.pos += 1;
                let v = self.parse_unary()?;
                Some(LinearVal {
                    px: -v.px,
                    pct: -v.pct,
                    is_number: v.is_number,
                })
            }
            _ => self.parse_primary(),
        }
    }

    fn parse_primary(&mut self) -> Option<LinearVal> {
        self.skip_ws();
        if self.peek() == Some(b'(') {
            self.pos += 1;
            let v = self.parse_expr()?;
            self.skip_ws();
            if self.peek() != Some(b')') {
                return None;
            }
            self.pos += 1;
            return Some(v);
        }

        // Check for math function name: calc(...), min(...), max(...), clamp(...)
        if let Some(b) = self.peek() {
            if b.is_ascii_alphabetic() {
                let start = self.pos;
                while let Some(c) = self.peek() {
                    if c.is_ascii_alphanumeric() || c == b'-' {
                        self.pos += 1;
                    } else {
                        break;
                    }
                }
                let name = &self.src[start..self.pos];
                self.skip_ws();
                if self.peek() != Some(b'(') {
                    return None;
                }
                self.pos += 1;

                let mut args = Vec::new();
                loop {
                    let arg = self.parse_expr()?;
                    args.push(arg);
                    self.skip_ws();
                    match self.peek() {
                        Some(b',') => {
                            self.pos += 1;
                        }
                        Some(b')') => {
                            self.pos += 1;
                            break;
                        }
                        _ => return None,
                    }
                }

                if name.eq_ignore_ascii_case("calc") {
                    return (args.len() == 1).then(|| args[0]);
                } else if name.eq_ignore_ascii_case("min") {
                    return self.eval_min_max(&args, true);
                } else if name.eq_ignore_ascii_case("max") {
                    return self.eval_min_max(&args, false);
                } else if name.eq_ignore_ascii_case("clamp") {
                    if args.len() != 3 {
                        return None;
                    }
                    // CSS spec: clamp(MIN, VAL, MAX) == max(MIN, min(VAL, MAX))
                    let upper = self.eval_min_max(&[args[1], args[2]], true)?;
                    return self.eval_min_max(&[args[0], upper], false);
                } else {
                    return None;
                }
            }
        }

        // Number + optional unit or `%`
        let start = self.pos;
        let mut saw_digit = false;
        while let Some(c) = self.peek() {
            if c.is_ascii_digit() {
                saw_digit = true;
                self.pos += 1;
            } else if c == b'.' {
                self.pos += 1;
            } else if (c == b'e' || c == b'E') && saw_digit {
                // Scientific notation only if followed by digit or +/- digit (not `em`)
                let next1 = self.bytes.get(self.pos + 1).copied();
                let next2 = self.bytes.get(self.pos + 2).copied();
                let is_exp = matches!(next1, Some(d) if d.is_ascii_digit())
                    || (matches!(next1, Some(b'+') | Some(b'-'))
                        && matches!(next2, Some(d) if d.is_ascii_digit()));
                if is_exp {
                    self.pos += 1;
                    if matches!(self.peek(), Some(b'+') | Some(b'-')) {
                        self.pos += 1;
                    }
                } else {
                    break;
                }
            } else {
                break;
            }
        }
        if !saw_digit {
            return None;
        }
        let num_str = &self.src[start..self.pos];
        let num = num_str.parse::<f32>().ok()?;
        if !num.is_finite() {
            return None;
        }

        // Optional unit
        if self.peek() == Some(b'%') {
            self.pos += 1;
            return Some(LinearVal::pct(num * 0.01));
        }

        let unit_start = self.pos;
        while let Some(c) = self.peek() {
            if c.is_ascii_alphabetic() {
                self.pos += 1;
            } else {
                break;
            }
        }
        let unit_str = &self.src[unit_start..self.pos];
        if unit_str.is_empty() {
            Some(LinearVal::number(num))
        } else {
            let px = convert_unit_to_px(num, unit_str, self.basis)?;
            Some(LinearVal::px(px))
        }
    }

    fn eval_min_max(&self, args: &[LinearVal], is_min: bool) -> Option<LinearVal> {
        if args.is_empty() {
            return None;
        }
        // Fast path: all pure px / numbers
        if args.iter().all(|a| a.pct.abs() < 1e-6) {
            let mut best = args[0];
            for &a in &args[1..] {
                if (is_min && a.px < best.px) || (!is_min && a.px > best.px) {
                    best = a;
                }
            }
            return Some(best);
        }
        // Fast path: all pure percentages
        if args.iter().all(|a| a.px.abs() < 1e-6) {
            let mut best = args[0];
            for &a in &args[1..] {
                if (is_min && a.pct < best.pct) || (!is_min && a.pct > best.pct) {
                    best = a;
                }
            }
            return Some(best);
        }
        // Mixed % and px: resolve using ref_size (or basis.vw if available)
        let eff_ref = self.ref_size.or_else(|| {
            if self.basis.vw > 0.0 {
                Some(self.basis.vw)
            } else {
                None
            }
        });
        if let Some(r) = eff_ref {
            let mut best_v = args[0].eval_comparable(Some(r))?;
            for &a in &args[1..] {
                let av = a.eval_comparable(Some(r))?;
                if (is_min && av < best_v) || (!is_min && av > best_v) {
                    best_v = av;
                }
            }
            Some(LinearVal::px(best_v))
        } else {
            // No reference size known yet; fall back to comparing px terms
            let mut best = args[0];
            for &a in &args[1..] {
                if (is_min && a.px < best.px) || (!is_min && a.px > best.px) {
                    best = a;
                }
            }
            Some(best)
        }
    }
}

pub(crate) fn split_number_and_unit(s: &str) -> Option<(&str, &str)> {
    let s = s.trim();
    if s.is_empty() {
        return None;
    }
    let bytes = s.as_bytes();
    let mut i = 0;
    if i < bytes.len() && (bytes[i] == b'+' || bytes[i] == b'-') {
        i += 1;
    }
    let mut saw_digit = false;
    while i < bytes.len() {
        let b = bytes[i];
        if b.is_ascii_digit() {
            saw_digit = true;
            i += 1;
        } else if b == b'.' {
            i += 1;
        } else if (b == b'e' || b == b'E') && saw_digit {
            let n1 = bytes.get(i + 1).copied();
            let n2 = bytes.get(i + 2).copied();
            let is_exp = matches!(n1, Some(d) if d.is_ascii_digit())
                || (matches!(n1, Some(b'+') | Some(b'-'))
                    && matches!(n2, Some(d) if d.is_ascii_digit()));
            if is_exp {
                i += 1;
                if i < bytes.len() && (bytes[i] == b'+' || bytes[i] == b'-') {
                    i += 1;
                }
            } else {
                break;
            }
        } else {
            break;
        }
    }
    if !saw_digit {
        return None;
    }
    Some((&s[..i], s[i..].trim()))
}

pub(crate) fn starts_with_func_ci(s: &str, name: &str) -> bool {
    let s = s.trim();
    if s.len() <= name.len() || !s[..name.len()].eq_ignore_ascii_case(name) {
        return false;
    }
    s[name.len()..].trim_start().starts_with('(')
}

pub(crate) fn strip_suffix_ci<'a>(s: &'a str, suffix: &str) -> Option<&'a str> {
    if s.len() >= suffix.len() && s[s.len() - suffix.len()..].eq_ignore_ascii_case(suffix) {
        Some(&s[..s.len() - suffix.len()])
    } else {
        None
    }
}
