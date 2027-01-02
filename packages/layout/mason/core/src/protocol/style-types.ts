import type { StyleUnit } from '@ns-experiment/kernel';
import type {
  MasonAlignContent,
  MasonAlignSelf,
  MasonBoxSizing,
  MasonDock,
  MasonGridAutoFlow,
  MasonLayoutMode,
  MasonMobileAlign,
  MasonOrientation,
  MasonOverflow,
  MasonPositionType,
  MasonUnit,
  MasonWireAlignItems,
  MasonWireDisplay,
  MasonWireFlexDirection,
  MasonWireFlexWrap,
  MasonWireJustifyContent,
} from './constants.js';
import type {
  MasonClear,
  MasonDirection,
  MasonFloat,
  MasonWritingMode,
} from './visual-enums.js';

/* ============================================================================
 * Ergonomic Value String-Union Types & Declarative Style Payloads
 * ============================================================================ */

export type WebDisplayInput =
  | MasonWireDisplay
  | 'flex'
  | 'grid'
  | 'block'
  | 'none'
  | 'inline'
  | 'inline-block'
  | 'inline-flex'
  | 'inline-grid'
  | 'flow-root';

export type WebLayoutModeInput =
  | MasonLayoutMode
  | 'flex'
  | 'css-flex'
  | 'grid'
  | 'css-grid'
  | 'block'
  | 'css-block'
  | 'none'
  | 'stack'
  | 'mobile-stack'
  | 'dock'
  | 'mobile-dock'
  | 'wrap'
  | 'mobile-wrap'
  | 'absolute'
  | 'mobile-absolute'
  | 'mobile-grid'
  | 'ns-grid';

export type WebGridAutoFlowInput =
  | MasonGridAutoFlow
  | 'row'
  | 'column'
  | 'row dense'
  | 'column dense'
  | 'row-dense'
  | 'column-dense';

export type WebBoxSizingInput = MasonBoxSizing | 'border-box' | 'content-box';
export type WebOverflowInput = MasonOverflow | 'visible' | 'clip' | 'hidden' | 'scroll';

export type WebFlexDirectionInput =
  | MasonWireFlexDirection
  | 'row'
  | 'column'
  | 'row-reverse'
  | 'column-reverse';

export type WebFlexWrapInput = MasonWireFlexWrap | 'nowrap' | 'no-wrap' | 'wrap' | 'wrap-reverse';

export type WebJustifyContentInput =
  | MasonWireJustifyContent
  | 'flex-start'
  | 'flex-end'
  | 'center'
  | 'space-between'
  | 'space-around'
  | 'space-evenly'
  | 'start'
  | 'end'
  | 'stretch';

export type WebAlignItemsInput =
  | MasonWireAlignItems
  | 'stretch'
  | 'flex-start'
  | 'flex-end'
  | 'center'
  | 'baseline'
  | 'start'
  | 'end';

export type WebAlignSelfInput =
  | MasonAlignSelf
  | 'auto'
  | 'stretch'
  | 'flex-start'
  | 'flex-end'
  | 'center'
  | 'baseline'
  | 'start'
  | 'end';

export type WebAlignContentInput =
  | MasonAlignContent
  | 'stretch'
  | 'flex-start'
  | 'flex-end'
  | 'center'
  | 'space-between'
  | 'space-around'
  | 'space-evenly'
  | 'start'
  | 'end';

export type WebPositionInput =
  | MasonPositionType
  | 'relative'
  | 'absolute'
  | 'static'
  | 'fixed'
  | 'sticky';

export type WebDirectionInput = MasonDirection | 'ltr' | 'rtl';

export type WebWritingModeInput =
  | MasonWritingMode
  | 'horizontal-tb'
  | 'vertical-rl'
  | 'vertical-lr';

export type WebFloatInput =
  | MasonFloat
  | 'none'
  | 'left'
  | 'right'
  | 'inline-start'
  | 'inline-end';

export type WebClearInput =
  | MasonClear
  | 'none'
  | 'left'
  | 'right'
  | 'both'
  | 'inline-start'
  | 'inline-end';

export type MobileDockInput = MasonDock | 'left' | 'top' | 'right' | 'bottom';
export type MobileOrientationInput = MasonOrientation | 'vertical' | 'horizontal';

export type MobileAlignInput =
  | MasonMobileAlign
  | 'stretch'
  | 'start'
  | 'left'
  | 'top'
  | 'center'
  | 'end'
  | 'right'
  | 'bottom';

export type WebDimensionInput =
  | number
  | 'auto'
  | 'min-content'
  | 'max-content'
  | 'fit-content'
  | `${number}%`
  | `${number}px`
  | `${number}dp`
  | `${number}dip`
  | `${number}rem`
  | `${number}em`
  | `${number}vw`
  | `${number}vh`
  | `${number}vmin`
  | `${number}vmax`
  | (string & {})
  | { readonly value: number; readonly unit: StyleUnit | MasonUnit | 'px' | '%' | 'auto' };

export type WebLengthValue = number | string;

export interface WebEdgesInput {
  readonly all?: number | undefined;
  readonly horizontal?: number | undefined;
  readonly vertical?: number | undefined;
  readonly top?: number | undefined;
  readonly right?: number | undefined;
  readonly bottom?: number | undefined;
  readonly left?: number | undefined;
}

export interface WebLogicalEdgesInput {
  readonly inline?: WebLengthValue | undefined;
  readonly inlineStart?: WebLengthValue | undefined;
  readonly inlineEnd?: WebLengthValue | undefined;
  readonly block?: WebLengthValue | undefined;
  readonly blockStart?: WebLengthValue | undefined;
  readonly blockEnd?: WebLengthValue | undefined;
}

export interface MasonGridPlacement {
  /** CSS shorthand `grid-column`, e.g. `"1 / 3"`, `"span 2"`, `"2 / span 2"`. */
  readonly column?: string | undefined;
  /** CSS shorthand `grid-row`, e.g. `"1 / span 2"`, `"2 / 4"`. */
  readonly row?: string | undefined;
  /** 1-based CSS line index (`0` = auto, negative from end) or string (`"span 2"`). */
  readonly columnStart?: number | string | undefined;
  /** 1-based CSS line index (`0` = auto, negative from end) or string (`"span 2"`). */
  readonly columnEnd?: number | string | undefined;
  /** Positive integer column span (`PROP_GRID_COL_SPAN_EXACT`). */
  readonly columnSpan?: number | undefined;
  /** 1-based CSS line index (`0` = auto, negative from end) or string (`"span 2"`). */
  readonly rowStart?: number | string | undefined;
  /** 1-based CSS line index (`0` = auto, negative from end) or string (`"span 2"`). */
  readonly rowEnd?: number | string | undefined;
  /** Positive integer row span (`PROP_GRID_ROW_SPAN_EXACT`). */
  readonly rowSpan?: number | undefined;
}

/** Declarative Web Layout + Hybrid Mobile style payload for `applyWebStyleToKernel`. */
export interface MasonWebStyle {
  readonly display?: WebDisplayInput | undefined;
  readonly layoutMode?: WebLayoutModeInput | undefined;
  readonly isLayoutOnly?: boolean | undefined;

  // Box sizing & overflow
  readonly boxSizing?: WebBoxSizingInput | undefined;
  readonly overflow?: WebOverflowInput | undefined;
  readonly overflowX?: WebOverflowInput | undefined;
  readonly overflowY?: WebOverflowInput | undefined;
  readonly scrollbarWidth?: number | undefined;

  // Flexbox
  readonly flexDirection?: WebFlexDirectionInput | undefined;
  readonly flexWrap?: WebFlexWrapInput | undefined;
  readonly justifyContent?: WebJustifyContentInput | undefined;
  readonly alignItems?: WebAlignItemsInput | undefined;
  readonly alignSelf?: WebAlignSelfInput | undefined;
  readonly alignContent?: WebAlignContentInput | undefined;
  readonly justifyItems?: WebAlignItemsInput | undefined;
  readonly justifySelf?: WebAlignSelfInput | undefined;
  readonly flexGrow?: number | undefined;
  readonly flexShrink?: number | undefined;
  readonly flexBasis?: WebDimensionInput | undefined;
  readonly flexOrder?: number | undefined;

  // CSS Grid container & item props
  readonly gridTemplateColumns?: string | undefined;
  readonly gridTemplateRows?: string | undefined;
  readonly gridTemplateAreas?: string | readonly string[] | undefined;
  readonly gridAutoColumns?: string | undefined;
  readonly gridAutoRows?: string | undefined;
  readonly gridAutoFlow?: WebGridAutoFlowInput | undefined;
  readonly gridColumn?: string | undefined;
  readonly gridRow?: string | undefined;
  readonly gridArea?: string | undefined;
  readonly gridPlacement?: MasonGridPlacement | undefined;
  readonly placeItems?: string | undefined;
  readonly placeSelf?: string | undefined;
  readonly placeContent?: string | undefined;

  // CSS v2.1.0 direction, writing-mode, stacking & float/clear
  readonly direction?: WebDirectionInput | undefined;
  readonly writingMode?: WebWritingModeInput | undefined;
  readonly zIndex?: number | undefined;
  readonly float?: WebFloatInput | undefined;
  readonly clear?: WebClearInput | undefined;

  // Logical edges & sizes
  readonly logicalMargin?: WebLogicalEdgesInput | undefined;
  readonly logicalPadding?: WebLogicalEdgesInput | undefined;
  readonly logicalInset?: WebLogicalEdgesInput | undefined;
  readonly inlineSize?: WebDimensionInput | undefined;
  readonly blockSize?: WebDimensionInput | undefined;
  readonly minInlineSize?: WebDimensionInput | undefined;
  readonly minBlockSize?: WebDimensionInput | undefined;
  readonly maxInlineSize?: WebDimensionInput | undefined;
  readonly maxBlockSize?: WebDimensionInput | undefined;

  // Rich CSS visual / typography props (batched into one `OP_APPLY_CSS_BLOCK` 0x25 call)
  readonly cssBlock?: string | undefined;
  readonly background?: string | undefined;
  readonly backgroundColor?: string | undefined;
  readonly backgroundImage?: string | undefined;
  readonly borderRadius?: WebLengthValue | undefined;
  readonly borderStyle?: string | undefined;
  readonly borderColor?: string | undefined;
  readonly boxShadow?: string | undefined;
  readonly textShadow?: string | undefined;
  readonly filter?: string | undefined;
  readonly backdropFilter?: string | undefined;
  readonly clipPath?: string | undefined;
  readonly transform?: string | undefined;
  readonly transformOrigin?: string | undefined;
  readonly opacity?: number | undefined;
  readonly visibility?: string | undefined;
  readonly objectFit?: string | undefined;
  readonly objectPosition?: string | undefined;
  readonly pointerEvents?: string | undefined;
  readonly cursor?: string | undefined;
  readonly mixBlendMode?: string | undefined;
  readonly color?: string | undefined;
  readonly fontSize?: WebLengthValue | undefined;
  readonly fontWeight?: number | string | undefined;
  readonly fontStyle?: string | undefined;
  readonly lineHeight?: number | string | undefined;
  readonly letterSpacing?: WebLengthValue | undefined;
  readonly wordSpacing?: WebLengthValue | undefined;
  readonly textAlign?: string | undefined;
  readonly textDecoration?: string | undefined;
  readonly textTransform?: string | undefined;
  readonly textOverflow?: string | undefined;
  readonly whiteSpace?: string | undefined;
  readonly textIndent?: WebLengthValue | undefined;
  readonly lineClamp?: number | undefined;
  readonly fontVariantNumeric?: string | undefined;
  readonly caretColor?: string | undefined;

  // Sizing & aspect ratio
  readonly width?: WebDimensionInput | undefined;
  readonly height?: WebDimensionInput | undefined;
  readonly minWidth?: WebDimensionInput | undefined;
  readonly minHeight?: WebDimensionInput | undefined;
  readonly maxWidth?: WebDimensionInput | undefined;
  readonly maxHeight?: WebDimensionInput | undefined;
  readonly aspectRatio?: number | undefined;

  // Gaps
  readonly gap?: number | undefined;
  readonly rowGap?: number | undefined;
  readonly columnGap?: number | undefined;

  // Edges & positioning
  readonly position?: WebPositionInput | undefined;
  readonly margin?: number | WebEdgesInput | undefined;
  readonly padding?: number | WebEdgesInput | undefined;
  readonly border?: number | WebEdgesInput | undefined;
  readonly inset?: number | WebEdgesInput | undefined;
  readonly top?: number | undefined;
  readonly right?: number | undefined;
  readonly bottom?: number | undefined;
  readonly left?: number | undefined;

  // Hybrid NativeScript Mobile layout props
  readonly orientation?: MobileOrientationInput | undefined;
  readonly dock?: MobileDockInput | undefined;
  readonly stretchLastChild?: boolean | undefined;
  readonly horizontalAlignment?: MobileAlignInput | undefined;
  readonly verticalAlignment?: MobileAlignInput | undefined;
  readonly absLeft?: number | undefined;
  readonly absTop?: number | undefined;
  readonly wrapItemWidth?: number | undefined;
  readonly wrapItemHeight?: number | undefined;
  readonly mobileGridRow?: number | undefined;
  readonly mobileGridCol?: number | undefined;
  readonly mobileGridRowSpan?: number | undefined;
  readonly mobileGridColSpan?: number | undefined;
}
