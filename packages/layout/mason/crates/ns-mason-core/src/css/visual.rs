//! Compact fixed-size `#[repr(C)]` visual & typography structs and CSS value parsers.
//!
//! All structs match `packages/layout-mason/native/ns_mason_v2.h` v2.1.0 byte-for-byte with
//! 4-byte natural alignment and zero implicit padding.

use crate::css::calc::{parse_css_angle_deg, parse_css_length, CssBasis, CssLengthValue};
use crate::css::color::{parse_and_resolve_color, parse_css_color};

pub const NS_MASON_MAX_GRADIENT_LAYERS: usize = 2;
pub const NS_MASON_MAX_GRADIENT_STOPS: usize = 8;
pub const NS_MASON_MAX_BOX_SHADOWS: usize = 4;
pub const NS_MASON_MAX_TEXT_SHADOWS: usize = 2;
pub const NS_MASON_MAX_FILTERS: usize = 6;
pub const NS_MASON_MAX_BACKDROP_FILTERS: usize = 2;
pub const NS_MASON_MAX_CLIP_POINTS: usize = 16;

// Border styles
pub const BORDER_STYLE_NONE: u8 = 0;
pub const BORDER_STYLE_SOLID: u8 = 1;
pub const BORDER_STYLE_DASHED: u8 = 2;
pub const BORDER_STYLE_DOTTED: u8 = 3;
pub const BORDER_STYLE_DOUBLE: u8 = 4;
pub const BORDER_STYLE_GROOVE: u8 = 5;
pub const BORDER_STYLE_RIDGE: u8 = 6;
pub const BORDER_STYLE_INSET: u8 = 7;
pub const BORDER_STYLE_OUTSET: u8 = 8;

// Gradient kinds
pub const GRADIENT_NONE: u8 = 0;
pub const GRADIENT_LINEAR: u8 = 1;
pub const GRADIENT_RADIAL: u8 = 2;
pub const GRADIENT_CONIC: u8 = 3;

// Background clip / size
pub const BG_CLIP_BORDER_BOX: u8 = 0;
pub const BG_CLIP_PADDING_BOX: u8 = 1;
pub const BG_CLIP_CONTENT_BOX: u8 = 2;
pub const BG_CLIP_TEXT: u8 = 3;

pub const BG_SIZE_AUTO: u8 = 0;
pub const BG_SIZE_COVER: u8 = 1;
pub const BG_SIZE_CONTAIN: u8 = 2;

// Background repeat
pub const BG_REPEAT_REPEAT: u8 = 0;
pub const BG_REPEAT_NO_REPEAT: u8 = 1;
pub const BG_REPEAT_REPEAT_X: u8 = 2;
pub const BG_REPEAT_REPEAT_Y: u8 = 3;
pub const BG_REPEAT_SPACE: u8 = 4;
pub const BG_REPEAT_ROUND: u8 = 5;

// User select
pub const USER_SELECT_AUTO: u8 = 0;
pub const USER_SELECT_NONE: u8 = 1;
pub const USER_SELECT_TEXT: u8 = 2;
pub const USER_SELECT_ALL: u8 = 3;
pub const USER_SELECT_CONTAIN: u8 = 4;

// Filter kinds
pub const FILTER_NONE: u8 = 0;
pub const FILTER_BLUR: u8 = 1;
pub const FILTER_BRIGHTNESS: u8 = 2;
pub const FILTER_CONTRAST: u8 = 3;
pub const FILTER_GRAYSCALE: u8 = 4;
pub const FILTER_HUE_ROTATE: u8 = 5;
pub const FILTER_INVERT: u8 = 6;
pub const FILTER_OPACITY: u8 = 7;
pub const FILTER_SATURATE: u8 = 8;
pub const FILTER_SEPIA: u8 = 9;
pub const FILTER_DROP_SHADOW: u8 = 10;

// Clip-path kinds
pub const CLIP_PATH_NONE: u8 = 0;
pub const CLIP_PATH_INSET: u8 = 1;
pub const CLIP_PATH_CIRCLE: u8 = 2;
pub const CLIP_PATH_ELLIPSE: u8 = 3;
pub const CLIP_PATH_POLYGON: u8 = 4;

// Text decoration bitmask
pub const TEXT_DECO_NONE: u8 = 0;
pub const TEXT_DECO_UNDERLINE: u8 = 1 << 0;
pub const TEXT_DECO_LINE_THROUGH: u8 = 1 << 1;
pub const TEXT_DECO_OVERLINE: u8 = 1 << 2;

// Visual flags bitmask
pub const NS_MASON_VISUAL_NONE: u32 = 0;
pub const NS_MASON_VISUAL_HAS_BG_COLOR: u32 = 1 << 0;
pub const NS_MASON_VISUAL_HAS_GRADIENT: u32 = 1 << 1;
pub const NS_MASON_VISUAL_HAS_BORDER: u32 = 1 << 2;
pub const NS_MASON_VISUAL_HAS_RADIUS: u32 = 1 << 3;
pub const NS_MASON_VISUAL_HAS_BOX_SHADOW: u32 = 1 << 4;
pub const NS_MASON_VISUAL_HAS_FILTER: u32 = 1 << 5;
pub const NS_MASON_VISUAL_HAS_BACKDROP: u32 = 1 << 6;
pub const NS_MASON_VISUAL_HAS_CLIP_PATH: u32 = 1 << 7;
pub const NS_MASON_VISUAL_HAS_TRANSFORM: u32 = 1 << 8;
pub const NS_MASON_VISUAL_HAS_TEXT_STYLE: u32 = 1 << 9;
pub const NS_MASON_VISUAL_HAS_OPACITY: u32 = 1 << 10;
pub const NS_MASON_VISUAL_HAS_Z_INDEX: u32 = 1 << 11;
pub const NS_MASON_VISUAL_IS_FIXED: u32 = 1 << 12;
pub const NS_MASON_VISUAL_IS_STICKY: u32 = 1 << 13;
pub const NS_MASON_VISUAL_HAS_BLEND_MODE: u32 = 1 << 14;
pub const NS_MASON_VISUAL_HAS_OUTLINE: u32 = 1 << 15;

/// Per-side borders (TRBL) and elliptical per-corner border-radius (TL, TR, BR, BL).
#[repr(C)]
#[derive(Copy, Clone, Debug, PartialEq)]
pub struct NsBorderSpec {
    pub width: [f32; 4],
    pub color: [u32; 4],
    pub radius_x: [f32; 4],
    pub radius_y: [f32; 4],
    pub style: [u8; 4],
    pub radius_is_percent: [u8; 4],
}

impl Default for NsBorderSpec {
    fn default() -> Self {
        Self {
            width: [0.0; 4],
            color: [0x0000_00FF; 4],
            radius_x: [0.0; 4],
            radius_y: [0.0; 4],
            style: [BORDER_STYLE_NONE; 4],
            radius_is_percent: [0; 4],
        }
    }
}

/// Single CSS gradient color stop.
#[repr(C)]
#[derive(Copy, Clone, Debug, Default, PartialEq)]
pub struct NsGradientStop {
    pub color_rgba: u32,
    pub position: f32,
    pub has_position: u8,
    pub position_is_px: u8,
    pub _pad: [u8; 2],
}

/// CSS `linear-gradient`, `radial-gradient`, or `conic-gradient` (including `repeating-*`).
#[repr(C)]
#[derive(Copy, Clone, Debug, PartialEq)]
pub struct NsGradient {
    pub kind: u8,
    pub repeating: u8,
    pub shape: u8, // radial: 0=ellipse, 1=circle
    pub stop_count: u8,
    pub angle_deg: f32,
    pub center_x: f32,
    pub center_y: f32,
    pub center_is_pct: [u8; 2],
    pub _pad: [u8; 2],
    pub stops: [NsGradientStop; NS_MASON_MAX_GRADIENT_STOPS],
}

impl Default for NsGradient {
    fn default() -> Self {
        Self {
            kind: GRADIENT_NONE,
            repeating: 0,
            shape: 0,
            stop_count: 0,
            angle_deg: 180.0,
            center_x: 0.5,
            center_y: 0.5,
            center_is_pct: [1, 1],
            _pad: [0; 2],
            stops: [NsGradientStop::default(); NS_MASON_MAX_GRADIENT_STOPS],
        }
    }
}

/// CSS `box-shadow` or `text-shadow` entry.
#[repr(C)]
#[derive(Copy, Clone, Debug, Default, PartialEq)]
pub struct NsShadow {
    pub offset_x: f32,
    pub offset_y: f32,
    pub blur: f32,
    pub spread: f32,
    pub color_rgba: u32,
    pub inset: u8,
    pub _pad: [u8; 3],
}

/// CSS `filter` or `backdrop-filter` operation.
#[repr(C)]
#[derive(Copy, Clone, Debug, Default, PartialEq)]
pub struct NsFilterOp {
    pub kind: u8,
    pub _pad: [u8; 3],
    pub value: f32,
    pub aux_x: f32,
    pub aux_y: f32,
    pub aux_blur: f32,
    pub color_rgba: u32,
}

/// CSS `clip-path` basic shape (`inset`, `circle`, `ellipse`, `polygon`).
#[repr(C)]
#[derive(Copy, Clone, Debug, PartialEq)]
pub struct NsClipPath {
    pub kind: u8,
    pub point_count: u8,
    pub points_is_pct: u8,
    pub params_is_pct: u8,
    pub params: [f32; 8],
    pub round_radius: f32,
    pub points_x: [f32; NS_MASON_MAX_CLIP_POINTS],
    pub points_y: [f32; NS_MASON_MAX_CLIP_POINTS],
}

impl Default for NsClipPath {
    fn default() -> Self {
        Self {
            kind: CLIP_PATH_NONE,
            point_count: 0,
            points_is_pct: 0,
            params_is_pct: 0,
            params: [0.0; 8],
            round_radius: 0.0,
            points_x: [0.0; NS_MASON_MAX_CLIP_POINTS],
            points_y: [0.0; NS_MASON_MAX_CLIP_POINTS],
        }
    }
}

/// Pre-composed 2D affine CSS `transform` (`[a, b, c, d, tx, ty]`) + `transform-origin`.
#[repr(C)]
#[derive(Copy, Clone, Debug, PartialEq)]
pub struct NsTransformVisual {
    pub matrix: [f32; 6],
    pub origin_x: f32,
    pub origin_y: f32,
    pub translate_pct_x: f32,
    pub translate_pct_y: f32,
    pub has_transform: u8,
    pub origin_is_pct: [u8; 2],
    pub _pad: u8,
}

impl Default for NsTransformVisual {
    fn default() -> Self {
        Self {
            matrix: [1.0, 0.0, 0.0, 1.0, 0.0, 0.0],
            origin_x: 0.5,
            origin_y: 0.5,
            translate_pct_x: 0.0,
            translate_pct_y: 0.0,
            has_transform: 0,
            origin_is_pct: [1, 1],
            _pad: 0,
        }
    }
}

/// Typography & text decoration visual properties.
#[repr(C)]
#[derive(Copy, Clone, Debug, PartialEq)]
pub struct NsTextVisual {
    pub color: u32,
    pub font_size: f32,
    pub font_weight: u16,
    pub font_style: u8,
    pub font_stretch: u8,
    pub line_height: f32,
    pub letter_spacing: f32,
    pub word_spacing: f32,
    pub decoration_color: u32,
    pub decoration_thickness: f32,
    pub text_indent: f32,
    pub caret_color: u32,
    pub line_clamp: u16,
    pub line_height_is_px: u8,
    pub text_align: u8,
    pub decoration_line: u8,
    pub decoration_style: u8,
    pub text_transform: u8,
    pub text_overflow: u8,
    pub white_space: u8,
    pub text_wrap: u8,
    pub vertical_align: u8,
    pub font_variant_numeric: u8,
    pub text_shadow_count: u8,
    pub _pad: [u8; 3],
    pub text_shadows: [NsShadow; NS_MASON_MAX_TEXT_SHADOWS],
}

impl Default for NsTextVisual {
    fn default() -> Self {
        Self {
            color: 0x0000_00FF,
            font_size: 16.0,
            font_weight: 400,
            font_style: 0,
            font_stretch: 100,
            line_height: 0.0,
            letter_spacing: 0.0,
            word_spacing: 0.0,
            decoration_color: 0,
            decoration_thickness: 0.0,
            text_indent: 0.0,
            caret_color: 0,
            line_clamp: 0,
            line_height_is_px: 0,
            text_align: 0,
            decoration_line: 0,
            decoration_style: 0,
            text_transform: 0,
            text_overflow: 0,
            white_space: 0,
            text_wrap: 0,
            vertical_align: 0,
            font_variant_numeric: 0,
            text_shadow_count: 0,
            _pad: [0; 3],
            text_shadows: [NsShadow::default(); NS_MASON_MAX_TEXT_SHADOWS],
        }
    }
}

/// Complete compact visual & typography style returned by `ns_mason_get_visual_style`.
#[repr(C)]
#[derive(Copy, Clone, Debug, PartialEq)]
pub struct NsVisualStyle {
    pub visual_flags: u32,
    pub background_color: u32,
    pub opacity: f32,
    pub z_index: i32,
    pub object_pos_x: f32,
    pub object_pos_y: f32,
    pub object_pos_is_pct: [u8; 2],
    pub background_clip: u8,
    pub background_size_mode: u8,
    pub visibility: u8,
    pub object_fit: u8,
    pub pointer_events: u8,
    pub cursor: u8,
    pub mix_blend_mode: u8,
    pub list_style_type: u8,
    pub list_style_position: u8,
    pub direction: u8,
    pub writing_mode: u8,
    pub gradient_count: u8,
    pub box_shadow_count: u8,
    pub filter_count: u8,
    pub backdrop_filter_count: u8,
    /// Repurposed from ABI `_pad[0..3]` (offsets 41..43) — preserves `sizeof(NsVisualStyle) == 952`
    /// and every downstream field offset identically.
    pub background_repeat: u8,
    pub user_select: u8,
    pub outline_style: u8,
    pub border: NsBorderSpec,
    pub gradients: [NsGradient; NS_MASON_MAX_GRADIENT_LAYERS],
    pub box_shadows: [NsShadow; NS_MASON_MAX_BOX_SHADOWS],
    pub filters: [NsFilterOp; NS_MASON_MAX_FILTERS],
    pub backdrop_filters: [NsFilterOp; NS_MASON_MAX_BACKDROP_FILTERS],
    pub clip_path: NsClipPath,
    pub transform: NsTransformVisual,
    pub text: NsTextVisual,
}

impl Default for NsVisualStyle {
    fn default() -> Self {
        Self {
            visual_flags: NS_MASON_VISUAL_NONE,
            background_color: 0,
            opacity: 1.0,
            z_index: 0,
            object_pos_x: 0.5,
            object_pos_y: 0.5,
            object_pos_is_pct: [1, 1],
            background_clip: BG_CLIP_BORDER_BOX,
            background_size_mode: BG_SIZE_AUTO,
            visibility: 0,
            object_fit: 0,
            pointer_events: 0,
            cursor: 0,
            mix_blend_mode: 0,
            list_style_type: 0,
            list_style_position: 0,
            direction: 0,
            writing_mode: 0,
            gradient_count: 0,
            box_shadow_count: 0,
            filter_count: 0,
            backdrop_filter_count: 0,
            background_repeat: BG_REPEAT_REPEAT,
            user_select: USER_SELECT_AUTO,
            outline_style: BORDER_STYLE_NONE,
            border: NsBorderSpec::default(),
            gradients: [NsGradient::default(); NS_MASON_MAX_GRADIENT_LAYERS],
            box_shadows: [NsShadow::default(); NS_MASON_MAX_BOX_SHADOWS],
            filters: [NsFilterOp::default(); NS_MASON_MAX_FILTERS],
            backdrop_filters: [NsFilterOp::default(); NS_MASON_MAX_BACKDROP_FILTERS],
            clip_path: NsClipPath::default(),
            transform: NsTransformVisual::default(),
            text: NsTextVisual::default(),
        }
    }
}

// ============================================================================
// Tokenization Helpers (Zero-Regex, Paren/Quote Aware)
// ============================================================================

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

// ============================================================================
// Border & Border-Radius Parsers
// ============================================================================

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

// ============================================================================
// Gradient Parsers (linear, radial, conic + repeating variants)
// ============================================================================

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

// ============================================================================
// Typography & Misc Visual Enum Parsers
// ============================================================================

pub fn parse_font_weight(s: &str) -> Option<u16> {
    let s = s.trim();
    if s.eq_ignore_ascii_case("normal") {
        return Some(400);
    }
    if s.eq_ignore_ascii_case("bold") {
        return Some(700);
    }
    if s.eq_ignore_ascii_case("lighter") {
        return Some(300);
    }
    if s.eq_ignore_ascii_case("bolder") {
        return Some(800);
    }
    let v = s.parse::<f32>().ok()?;
    if v.is_finite() && (1.0..=1000.0).contains(&v) {
        Some(v.round() as u16)
    } else {
        None
    }
}

pub fn parse_font_style(s: &str) -> Option<u8> {
    let s = s.trim();
    if s.eq_ignore_ascii_case("normal") {
        Some(0)
    } else if s.eq_ignore_ascii_case("italic") {
        Some(1)
    } else if s.len() >= 7 && s[..7].eq_ignore_ascii_case("oblique") {
        Some(2)
    } else {
        None
    }
}

pub fn parse_font_stretch(s: &str) -> Option<u8> {
    let s = s.trim();
    if let Some(num) = s.strip_suffix('%') {
        let v = num.trim().parse::<f32>().ok()?;
        return v.is_finite().then_some(v.clamp(50.0, 200.0).round() as u8);
    }
    match s.to_ascii_lowercase().as_str() {
        "ultra-condensed" => Some(50),
        "extra-condensed" => Some(63),
        "condensed" => Some(75),
        "semi-condensed" => Some(88),
        "normal" => Some(100),
        "semi-expanded" => Some(113),
        "expanded" => Some(125),
        "extra-expanded" => Some(150),
        "ultra-expanded" => Some(200),
        _ => None,
    }
}

pub fn parse_text_align(s: &str) -> Option<u8> {
    match s.trim().to_ascii_lowercase().as_str() {
        "start" => Some(0),
        "left" => Some(1),
        "center" => Some(2),
        "right" => Some(3),
        "end" => Some(4),
        "justify" => Some(5),
        _ => None,
    }
}

pub fn parse_text_decoration_line(s: &str) -> Option<u8> {
    let mut mask = 0u8;
    let mut saw = false;
    for tok in split_top_level_ws(s) {
        saw = true;
        if tok.eq_ignore_ascii_case("none") {
            return Some(TEXT_DECO_NONE);
        } else if tok.eq_ignore_ascii_case("underline") {
            mask |= TEXT_DECO_UNDERLINE;
        } else if tok.eq_ignore_ascii_case("line-through") {
            mask |= TEXT_DECO_LINE_THROUGH;
        } else if tok.eq_ignore_ascii_case("overline") {
            mask |= TEXT_DECO_OVERLINE;
        } else {
            return None;
        }
    }
    saw.then_some(mask)
}

pub fn parse_text_decoration_style(s: &str) -> Option<u8> {
    match s.trim().to_ascii_lowercase().as_str() {
        "solid" => Some(0),
        "double" => Some(1),
        "dotted" => Some(2),
        "dashed" => Some(3),
        "wavy" => Some(4),
        _ => None,
    }
}

pub fn parse_text_transform(s: &str) -> Option<u8> {
    match s.trim().to_ascii_lowercase().as_str() {
        "none" => Some(0),
        "capitalize" => Some(1),
        "uppercase" => Some(2),
        "lowercase" => Some(3),
        _ => None,
    }
}

pub fn parse_text_overflow(s: &str) -> Option<u8> {
    match s.trim().to_ascii_lowercase().as_str() {
        "clip" => Some(0),
        "ellipsis" => Some(1),
        _ => None,
    }
}

pub fn parse_white_space(s: &str) -> Option<u8> {
    match s.trim().to_ascii_lowercase().as_str() {
        "normal" => Some(0),
        "nowrap" => Some(1),
        "pre" => Some(2),
        "pre-wrap" => Some(3),
        "pre-line" => Some(4),
        "break-spaces" => Some(5),
        _ => None,
    }
}

pub fn parse_text_wrap(s: &str) -> Option<u8> {
    match s.trim().to_ascii_lowercase().as_str() {
        "wrap" => Some(0),
        "nowrap" => Some(1),
        "balance" => Some(2),
        "pretty" => Some(3),
        _ => None,
    }
}

pub fn parse_vertical_align(s: &str) -> Option<u8> {
    match s.trim().to_ascii_lowercase().as_str() {
        "baseline" => Some(0),
        "top" => Some(1),
        "middle" => Some(2),
        "bottom" => Some(3),
        "sub" => Some(4),
        "super" => Some(5),
        "text-top" => Some(6),
        "text-bottom" => Some(7),
        _ => None,
    }
}

pub fn parse_font_variant_numeric(s: &str) -> Option<u8> {
    let mut mask = 0u8;
    let mut saw = false;
    for tok in split_top_level_ws(s) {
        saw = true;
        match tok.to_ascii_lowercase().as_str() {
            "normal" => return Some(0),
            "tabular-nums" => mask |= 1 << 0,
            "lining-nums" => mask |= 1 << 1,
            "oldstyle-nums" => mask |= 1 << 2,
            "slashed-zero" => mask |= 1 << 3,
            "ordinal" => mask |= 1 << 4,
            _ => {}
        }
    }
    saw.then_some(mask)
}

pub fn parse_visibility(s: &str) -> Option<u8> {
    match s.trim().to_ascii_lowercase().as_str() {
        "visible" => Some(0),
        "hidden" => Some(1),
        "collapse" | "collapsed" => Some(2),
        _ => None,
    }
}

pub fn parse_object_fit(s: &str) -> Option<u8> {
    match s.trim().to_ascii_lowercase().as_str() {
        "fill" => Some(0),
        "contain" => Some(1),
        "cover" => Some(2),
        "none" => Some(3),
        "scale-down" => Some(4),
        _ => None,
    }
}

pub fn parse_pointer_events(s: &str) -> Option<u8> {
    match s.trim().to_ascii_lowercase().as_str() {
        "auto" | "all" | "visible" | "visiblepainted" => Some(0),
        "none" => Some(1),
        _ => None,
    }
}

pub fn parse_cursor(s: &str) -> Option<u8> {
    match s.trim().to_ascii_lowercase().as_str() {
        "auto" => Some(0),
        "default" => Some(1),
        "pointer" => Some(2),
        "text" => Some(3),
        "move" => Some(4),
        "not-allowed" => Some(5),
        "grab" => Some(6),
        "grabbing" => Some(7),
        "crosshair" => Some(8),
        "wait" => Some(9),
        "help" => Some(10),
        "ew-resize" | "col-resize" => Some(11),
        "ns-resize" | "row-resize" => Some(12),
        "nesw-resize" => Some(13),
        "nwse-resize" => Some(14),
        "zoom-in" => Some(15),
        "zoom-out" => Some(16),
        "none" => Some(17),
        _ => None,
    }
}

pub fn parse_mix_blend_mode(s: &str) -> Option<u8> {
    match s.trim().to_ascii_lowercase().as_str() {
        "normal" => Some(0),
        "multiply" => Some(1),
        "screen" => Some(2),
        "overlay" => Some(3),
        "darken" => Some(4),
        "lighten" => Some(5),
        "color-dodge" => Some(6),
        "color-burn" => Some(7),
        "hard-light" => Some(8),
        "soft-light" => Some(9),
        "difference" => Some(10),
        "exclusion" => Some(11),
        "hue" => Some(12),
        "saturation" => Some(13),
        "color" => Some(14),
        "luminosity" => Some(15),
        _ => None,
    }
}

pub fn parse_list_style_type(s: &str) -> Option<u8> {
    match s.trim().to_ascii_lowercase().as_str() {
        "disc" => Some(0),
        "circle" => Some(1),
        "square" => Some(2),
        "decimal" => Some(3),
        "lower-alpha" | "lower-latin" => Some(4),
        "upper-alpha" | "upper-latin" => Some(5),
        "lower-roman" => Some(6),
        "upper-roman" => Some(7),
        "none" => Some(8),
        _ => None,
    }
}

pub fn parse_list_style_position(s: &str) -> Option<u8> {
    match s.trim().to_ascii_lowercase().as_str() {
        "outside" => Some(0),
        "inside" => Some(1),
        _ => None,
    }
}

pub fn parse_background_clip(s: &str) -> Option<u8> {
    match s.trim().to_ascii_lowercase().as_str() {
        "border-box" => Some(BG_CLIP_BORDER_BOX),
        "padding-box" => Some(BG_CLIP_PADDING_BOX),
        "content-box" => Some(BG_CLIP_CONTENT_BOX),
        "text" => Some(BG_CLIP_TEXT),
        _ => None,
    }
}

pub fn parse_background_size_mode(s: &str) -> Option<u8> {
    match s.trim().to_ascii_lowercase().as_str() {
        "auto" => Some(BG_SIZE_AUTO),
        "cover" => Some(BG_SIZE_COVER),
        "contain" => Some(BG_SIZE_CONTAIN),
        _ => None,
    }
}

pub fn parse_background_repeat(s: &str) -> Option<u8> {
    let toks = split_top_level_ws(s);
    match toks.len() {
        1 => match toks[0].to_ascii_lowercase().as_str() {
            "repeat" => Some(BG_REPEAT_REPEAT),
            "no-repeat" => Some(BG_REPEAT_NO_REPEAT),
            "repeat-x" => Some(BG_REPEAT_REPEAT_X),
            "repeat-y" => Some(BG_REPEAT_REPEAT_Y),
            "space" => Some(BG_REPEAT_SPACE),
            "round" => Some(BG_REPEAT_ROUND),
            _ => None,
        },
        2 => {
            let a = toks[0].to_ascii_lowercase();
            let b = toks[1].to_ascii_lowercase();
            match (a.as_str(), b.as_str()) {
                ("repeat", "repeat") => Some(BG_REPEAT_REPEAT),
                ("no-repeat", "no-repeat") => Some(BG_REPEAT_NO_REPEAT),
                ("repeat", "no-repeat") => Some(BG_REPEAT_REPEAT_X),
                ("no-repeat", "repeat") => Some(BG_REPEAT_REPEAT_Y),
                ("space", "space") | ("space", "no-repeat") | ("no-repeat", "space") => {
                    Some(BG_REPEAT_SPACE)
                }
                ("round", "round") | ("round", "no-repeat") | ("no-repeat", "round") => {
                    Some(BG_REPEAT_ROUND)
                }
                ("space", "repeat") | ("repeat", "space") => Some(BG_REPEAT_SPACE),
                ("round", "repeat") | ("repeat", "round") => Some(BG_REPEAT_ROUND),
                ("space", "round") | ("round", "space") => Some(BG_REPEAT_ROUND),
                _ => None,
            }
        }
        _ => None,
    }
}

pub fn parse_user_select(s: &str) -> Option<u8> {
    match s.trim().to_ascii_lowercase().as_str() {
        "auto" => Some(USER_SELECT_AUTO),
        "none" => Some(USER_SELECT_NONE),
        "text" => Some(USER_SELECT_TEXT),
        "all" => Some(USER_SELECT_ALL),
        "contain" => Some(USER_SELECT_CONTAIN),
        _ => None,
    }
}

pub fn parse_outline_style(tok: &str) -> Option<u8> {
    if tok.trim().eq_ignore_ascii_case("auto") {
        Some(BORDER_STYLE_SOLID)
    } else {
        parse_border_style(tok)
    }
}
