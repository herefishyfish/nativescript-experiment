//! Compact fixed-size `#[repr(C)]` visual & typography structs and constants.
//!
//! All structs match `packages/layout-mason/native/ns_mason.h` v2.1.0 byte-for-byte with
//! 4-byte natural alignment and zero implicit padding.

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
