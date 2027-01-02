/* ============================================================================
 * CSS Visual, Layout & Typography Enums (v2.1.0)
 *
 * 1-to-1 mirror of `packages/layout/mason/core/native/ns_mason.h`.
 * ============================================================================ */

/** CSS text/layout direction enum mirroring `ns_mason_direction_t`. */
export enum MasonDirection {
  LTR = 0,
  RTL = 1,
}

/** CSS writing-mode enum mirroring `ns_mason_writing_mode_t`. */
export enum MasonWritingMode {
  HORIZONTAL_TB = 0,
  VERTICAL_RL = 1,
  VERTICAL_LR = 2,
}

/** CSS float enum mirroring `ns_mason_float_t`. */
export enum MasonFloat {
  NONE = 0,
  LEFT = 1,
  RIGHT = 2,
  INLINE_START = 3,
  INLINE_END = 4,
}

/** CSS clear enum mirroring `ns_mason_clear_t`. */
export enum MasonClear {
  NONE = 0,
  LEFT = 1,
  RIGHT = 2,
  BOTH = 3,
  INLINE_START = 4,
  INLINE_END = 5,
}

/** CSS border-style enum mirroring `ns_mason_border_style_t`. */
export enum MasonBorderStyle {
  NONE = 0,
  SOLID = 1,
  DASHED = 2,
  DOTTED = 3,
  DOUBLE = 4,
  GROOVE = 5,
  RIDGE = 6,
  INSET = 7,
  OUTSET = 8,
}

/** CSS gradient kind enum mirroring `ns_mason_gradient_kind_t`. */
export enum MasonGradientKind {
  NONE = 0,
  LINEAR = 1,
  RADIAL = 2,
  CONIC = 3,
}

/** CSS background-clip enum mirroring `ns_mason_bg_clip_t`. */
export enum MasonBgClip {
  BORDER_BOX = 0,
  PADDING_BOX = 1,
  CONTENT_BOX = 2,
  TEXT = 3,
}

/** CSS background-size enum mirroring `ns_mason_bg_size_t`. */
export enum MasonBgSize {
  AUTO = 0,
  COVER = 1,
  CONTAIN = 2,
}

/** CSS filter op kind enum mirroring `ns_mason_filter_kind_t`. */
export enum MasonFilterKind {
  NONE = 0,
  BLUR = 1,
  BRIGHTNESS = 2,
  CONTRAST = 3,
  GRAYSCALE = 4,
  HUE_ROTATE = 5,
  INVERT = 6,
  OPACITY = 7,
  SATURATE = 8,
  SEPIA = 9,
  DROP_SHADOW = 10,
}

/** CSS clip-path shape enum mirroring `ns_mason_clip_path_kind_t`. */
export enum MasonClipPathKind {
  NONE = 0,
  INSET = 1,
  CIRCLE = 2,
  ELLIPSE = 3,
  POLYGON = 4,
}

/** CSS font-style enum mirroring `ns_mason_font_style_t`. */
export enum MasonFontStyle {
  NORMAL = 0,
  ITALIC = 1,
  OBLIQUE = 2,
}

/** CSS text-align enum mirroring `ns_mason_text_align_t`. */
export enum MasonTextAlign {
  START = 0,
  LEFT = 1,
  CENTER = 2,
  RIGHT = 3,
  END = 4,
  JUSTIFY = 5,
}

/** CSS text-decoration-line bitmask enum mirroring `ns_mason_text_deco_line_t`. */
export enum MasonTextDecoLine {
  NONE = 0,
  UNDERLINE = 1 << 0,
  LINE_THROUGH = 1 << 1,
  OVERLINE = 1 << 2,
}

/** CSS text-decoration-style enum mirroring `ns_mason_text_deco_style_t`. */
export enum MasonTextDecoStyle {
  SOLID = 0,
  DOUBLE = 1,
  DOTTED = 2,
  DASHED = 3,
  WAVY = 4,
}

/** CSS text-transform enum mirroring `ns_mason_text_transform_t`. */
export enum MasonTextTransform {
  NONE = 0,
  CAPITALIZE = 1,
  UPPERCASE = 2,
  LOWERCASE = 3,
}

/** CSS text-overflow enum mirroring `ns_mason_text_overflow_t`. */
export enum MasonTextOverflow {
  CLIP = 0,
  ELLIPSIS = 1,
}

/** CSS white-space enum mirroring `ns_mason_white_space_t`. */
export enum MasonWhiteSpace {
  NORMAL = 0,
  NOWRAP = 1,
  PRE = 2,
  PRE_WRAP = 3,
  PRE_LINE = 4,
  BREAK_SPACES = 5,
}

/** CSS text-wrap enum mirroring `ns_mason_text_wrap_t`. */
export enum MasonTextWrap {
  WRAP = 0,
  NOWRAP = 1,
  BALANCE = 2,
  PRETTY = 3,
}

/** CSS vertical-align enum mirroring `ns_mason_vertical_align_t`. */
export enum MasonVerticalAlign {
  BASELINE = 0,
  TOP = 1,
  MIDDLE = 2,
  BOTTOM = 3,
  SUB = 4,
  SUPER = 5,
  TEXT_TOP = 6,
  TEXT_BOTTOM = 7,
}

/** CSS font-variant-numeric bitmask enum mirroring `ns_mason_font_variant_numeric_t`. */
export enum MasonFontVariantNumeric {
  NORMAL = 0,
  TABULAR_NUMS = 1 << 0,
  LINING_NUMS = 1 << 1,
  OLDSTYLE_NUMS = 1 << 2,
  SLASHED_ZERO = 1 << 3,
  ORDINAL = 1 << 4,
}

/** CSS visibility enum mirroring `ns_mason_visibility_t`. */
export enum MasonVisibility {
  VISIBLE = 0,
  HIDDEN = 1,
  COLLAPSE = 2,
}

/** CSS object-fit enum mirroring `ns_mason_object_fit_t`. */
export enum MasonObjectFit {
  FILL = 0,
  CONTAIN = 1,
  COVER = 2,
  NONE = 3,
  SCALE_DOWN = 4,
}

/** CSS pointer-events enum mirroring `ns_mason_pointer_events_t`. */
export enum MasonPointerEvents {
  AUTO = 0,
  NONE = 1,
}

/** CSS cursor enum mirroring `ns_mason_cursor_t`. */
export enum MasonCursor {
  AUTO = 0,
  DEFAULT = 1,
  POINTER = 2,
  TEXT = 3,
  MOVE = 4,
  NOT_ALLOWED = 5,
  GRAB = 6,
  GRABBING = 7,
  CROSSHAIR = 8,
  WAIT = 9,
  HELP = 10,
  EW_RESIZE = 11,
  NS_RESIZE = 12,
  NESW_RESIZE = 13,
  NWSE_RESIZE = 14,
  ZOOM_IN = 15,
  ZOOM_OUT = 16,
  NONE = 17,
}

/** CSS mix-blend-mode enum mirroring `ns_mason_blend_mode_t`. */
export enum MasonBlendMode {
  NORMAL = 0,
  MULTIPLY = 1,
  SCREEN = 2,
  OVERLAY = 3,
  DARKEN = 4,
  LIGHTEN = 5,
  COLOR_DODGE = 6,
  COLOR_BURN = 7,
  HARD_LIGHT = 8,
  SOFT_LIGHT = 9,
  DIFFERENCE = 10,
  EXCLUSION = 11,
  HUE = 12,
  SATURATION = 13,
  COLOR = 14,
  LUMINOSITY = 15,
}

/** CSS list-style-type enum mirroring `ns_mason_list_style_type_t`. */
export enum MasonListStyleType {
  DISC = 0,
  CIRCLE = 1,
  SQUARE = 2,
  DECIMAL = 3,
  LOWER_ALPHA = 4,
  UPPER_ALPHA = 5,
  LOWER_ROMAN = 6,
  UPPER_ROMAN = 7,
  NONE = 8,
}

/** CSS list-style-position enum mirroring `ns_mason_list_style_pos_t`. */
export enum MasonListStylePos {
  OUTSIDE = 0,
  INSIDE = 1,
}

/** Visual style presence bitmask mirroring `ns_mason_visual_flags_t`. */
export enum MasonVisualFlags {
  NONE = 0,
  HAS_BG_COLOR = 1 << 0,
  HAS_GRADIENT = 1 << 1,
  HAS_BORDER = 1 << 2,
  HAS_RADIUS = 1 << 3,
  HAS_BOX_SHADOW = 1 << 4,
  HAS_FILTER = 1 << 5,
  HAS_BACKDROP = 1 << 6,
  HAS_CLIP_PATH = 1 << 7,
  HAS_TRANSFORM = 1 << 8,
  HAS_TEXT_STYLE = 1 << 9,
  HAS_OPACITY = 1 << 10,
  HAS_Z_INDEX = 1 << 11,
  IS_FIXED = 1 << 12,
  IS_STICKY = 1 << 13,
  HAS_BLEND_MODE = 1 << 14,
}
