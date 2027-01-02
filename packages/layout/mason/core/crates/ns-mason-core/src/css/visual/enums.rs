//! Typography and miscellaneous visual enum CSS value parsers.

use super::tokens::split_top_level_ws;
use super::types::{
    BG_CLIP_BORDER_BOX, BG_CLIP_CONTENT_BOX, BG_CLIP_PADDING_BOX, BG_CLIP_TEXT,
    BG_REPEAT_NO_REPEAT, BG_REPEAT_REPEAT, BG_REPEAT_REPEAT_X, BG_REPEAT_REPEAT_Y,
    BG_REPEAT_ROUND, BG_REPEAT_SPACE, BG_SIZE_AUTO, BG_SIZE_CONTAIN, BG_SIZE_COVER,
    TEXT_DECO_LINE_THROUGH, TEXT_DECO_NONE, TEXT_DECO_OVERLINE, TEXT_DECO_UNDERLINE,
    USER_SELECT_ALL, USER_SELECT_AUTO, USER_SELECT_CONTAIN, USER_SELECT_NONE, USER_SELECT_TEXT,
};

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
