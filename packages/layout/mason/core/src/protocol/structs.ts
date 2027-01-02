import type {
  MasonBgClip,
  MasonBgSize,
  MasonBlendMode,
  MasonBorderStyle,
  MasonClipPathKind,
  MasonCursor,
  MasonDirection,
  MasonFilterKind,
  MasonFontStyle,
  MasonGradientKind,
  MasonListStylePos,
  MasonListStyleType,
  MasonObjectFit,
  MasonPointerEvents,
  MasonTextAlign,
  MasonTextDecoStyle,
  MasonTextOverflow,
  MasonTextTransform,
  MasonTextWrap,
  MasonVerticalAlign,
  MasonVisibility,
  MasonWhiteSpace,
  MasonWritingMode,
} from './visual-enums.js';

/* ============================================================================
 * Flat C Data Structs & Binary Layout Constants
 * ============================================================================ */

/** Computed & flattened layout rectangle mirroring `ns_layout_rect_t` (36 bytes). */
export interface MasonRect {
  readonly nodeId: number;
  readonly flatParentId: number;
  readonly x: number;
  readonly y: number;
  readonly width: number;
  readonly height: number;
  readonly flatX: number;
  readonly flatY: number;
  readonly flags: number;
}

/** Binary layout constants for `ns_layout_rect_t` (36 bytes = 9 x 32-bit words). */
export const MASON_RECT_BYTES = 36 as const;
export const MASON_RECT_WORDS = 9 as const;
export const MASON_RECT_OFFSET = Object.freeze({
  NODE_ID: 0,
  FLAT_PARENT_ID: 4,
  X: 8,
  Y: 12,
  WIDTH: 16,
  HEIGHT: 20,
  FLAT_X: 24,
  FLAT_Y: 28,
  FLAGS: 32,
});

/** Engine telemetry & performance counters mirroring `ns_mason_stats_t` (32 bytes). */
export interface MasonStats {
  readonly nodeCount: number;
  readonly dirtyRectCount: number;
  readonly measureCalls: number;
  readonly measureCacheHits: number;
  readonly flattenedNodes: number;
  readonly layoutUs: number;
}

/** Binary layout constants for `ns_mason_stats_t` (32 bytes = 8 x 32-bit words, zero padding). */
export const MASON_STATS_BYTES = 32 as const;
export const MASON_STATS_WORDS = 8 as const;
export const MASON_STATS_OFFSET = Object.freeze({
  NODE_COUNT: 0,
  DIRTY_RECT_COUNT: 4,
  MEASURE_CALLS: 8,
  MEASURE_CACHE_HITS: 16,
  FLATTENED_NODES: 24,
  LAYOUT_US: 28,
});

/** Intrinsic size mirroring `ns_measure_size_t` (8 bytes). */
export interface MasonMeasureSize {
  readonly width: number;
  readonly height: number;
}

export const MASON_MEASURE_SIZE_BYTES = 8 as const;

/** Binary struct byte sizes for v2.1.0 `ns_visual_style_t` and nested structs. */
export const MASON_BORDER_SPEC_BYTES = 72 as const;
export const MASON_GRADIENT_STOP_BYTES = 12 as const;
export const MASON_GRADIENT_BYTES = 116 as const;
export const MASON_SHADOW_BYTES = 24 as const;
export const MASON_FILTER_OP_BYTES = 24 as const;
export const MASON_CLIP_PATH_BYTES = 168 as const;
export const MASON_TRANSFORM_VISUAL_BYTES = 44 as const;
export const MASON_TEXT_VISUAL_BYTES = 104 as const;
export const MASON_VISUAL_STYLE_BYTES = 952 as const;

export interface MasonBorderSpec {
  readonly width: readonly [number, number, number, number];
  readonly color: readonly [number, number, number, number];
  readonly radiusX: readonly [number, number, number, number];
  readonly radiusY: readonly [number, number, number, number];
  readonly style: readonly [MasonBorderStyle, MasonBorderStyle, MasonBorderStyle, MasonBorderStyle];
  readonly radiusIsPercent: readonly [boolean, boolean, boolean, boolean];
}

export interface MasonGradientStop {
  readonly colorRgba: number;
  readonly position: number;
  readonly hasPosition: boolean;
  readonly positionIsPx: boolean;
}

export interface MasonGradient {
  readonly kind: MasonGradientKind;
  readonly repeating: boolean;
  readonly shape: number;
  readonly angleDeg: number;
  readonly centerX: number;
  readonly centerY: number;
  readonly centerIsPct: readonly [boolean, boolean];
  readonly stops: readonly MasonGradientStop[];
}

export interface MasonShadow {
  readonly offsetX: number;
  readonly offsetY: number;
  readonly blur: number;
  readonly spread: number;
  readonly colorRgba: number;
  readonly inset: boolean;
}

export interface MasonFilterOp {
  readonly kind: MasonFilterKind;
  readonly value: number;
  readonly auxX: number;
  readonly auxY: number;
  readonly auxBlur: number;
  readonly colorRgba: number;
}

export interface MasonClipPath {
  readonly kind: MasonClipPathKind;
  readonly params: readonly number[];
  readonly paramsIsPct: number;
  readonly roundRadius: number;
  readonly pointsX: readonly number[];
  readonly pointsY: readonly number[];
  readonly pointsIsPct: boolean;
}

export interface MasonTransformVisual {
  readonly matrix: readonly [number, number, number, number, number, number];
  readonly originX: number;
  readonly originY: number;
  readonly translatePctX: number;
  readonly translatePctY: number;
  readonly hasTransform: boolean;
  readonly originIsPct: readonly [boolean, boolean];
}

export interface MasonTextVisual {
  readonly color: number;
  readonly fontSize: number;
  readonly fontWeight: number;
  readonly fontStyle: MasonFontStyle;
  readonly fontStretch: number;
  readonly lineHeight: number;
  readonly lineHeightIsPx: boolean;
  readonly letterSpacing: number;
  readonly wordSpacing: number;
  readonly decorationColor: number;
  readonly decorationThickness: number;
  readonly textIndent: number;
  readonly caretColor: number;
  readonly lineClamp: number;
  readonly textAlign: MasonTextAlign;
  readonly decorationLine: number;
  readonly decorationStyle: MasonTextDecoStyle;
  readonly textTransform: MasonTextTransform;
  readonly textOverflow: MasonTextOverflow;
  readonly whiteSpace: MasonWhiteSpace;
  readonly textWrap: MasonTextWrap;
  readonly verticalAlign: MasonVerticalAlign;
  readonly fontVariantNumeric: number;
  readonly textShadows: readonly MasonShadow[];
}

export interface MasonVisualStyle {
  readonly visualFlags: number;
  readonly backgroundColor: number;
  readonly opacity: number;
  readonly zIndex: number;
  readonly objectPosX: number;
  readonly objectPosY: number;
  readonly objectPosIsPct: readonly [boolean, boolean];
  readonly backgroundClip: MasonBgClip;
  readonly backgroundSizeMode: MasonBgSize;
  readonly visibility: MasonVisibility;
  readonly objectFit: MasonObjectFit;
  readonly pointerEvents: MasonPointerEvents;
  readonly cursor: MasonCursor;
  readonly mixBlendMode: MasonBlendMode;
  readonly listStyleType: MasonListStyleType;
  readonly listStylePosition: MasonListStylePos;
  readonly direction: MasonDirection;
  readonly writingMode: MasonWritingMode;
  readonly border: MasonBorderSpec;
  readonly gradients: readonly MasonGradient[];
  readonly boxShadows: readonly MasonShadow[];
  readonly filters: readonly MasonFilterOp[];
  readonly backdropFilters: readonly MasonFilterOp[];
  readonly clipPath: MasonClipPath;
  readonly transform: MasonTransformVisual;
  readonly text: MasonTextVisual;
}
