/**
 * Visual, flexbox, alignment, typography, transform, accessibility, and layout-attached
 * `Property` / `CssProperty` / `InheritedCssProperty` descriptors registered on `View`.
 */

import { CoreTypes } from '../core-types.js';
import { Font, FontStyle, FontWeight, parseFont } from '../css/font.js';
import { parseCssColorValue, type CssColorLike } from '../css/style.js';
import {
  CoercibleProperty,
  CssProperty,
  InheritedCssProperty,
  Property,
  ShorthandProperty,
  booleanConverter,
} from '../properties.js';
import {
  colorsEqual,
  onHeadlessLayoutPropChanged,
  parseNonNegativeInt,
  parsePositiveInt,
  parseSingleEdgeNumber,
  parseStrictFixedLengthString,
  validateColorOrThrow,
} from './view-parsers.js';
import type {
  AlignContentValue,
  AlignItemsValue,
  AlignSelfValue,
  DockValue,
  FlexDirectionValue,
  FlexWrapValue,
  HorizontalAlignmentValue,
  JustifyContentValue,
  LengthValue,
  TextAlignmentValue,
  VerticalAlignmentValue,
  VisibilityValue,
} from './view-types.js';
import type { View } from './view.js';

export const opacityProperty = new CoercibleProperty<View, number>({
  name: 'opacity',
  cssName: 'opacity',
  defaultValue: 1,
  valueConverter: (v) => {
    const parsed = Number.parseFloat(v);
    if (!Number.isFinite(parsed)) {
      throw new Error(`Invalid opacity value: ${v}`);
    }
    return parsed;
  },
  coerceValue: (_target, value) => {
    if (!Number.isFinite(value)) {
      return 1;
    }
    return Math.max(0, Math.min(1, value));
  },
});

export const visibilityProperty = new CssProperty<View, VisibilityValue>({
  name: 'visibility',
  cssName: 'visibility',
  defaultValue: 'visible',
  affectsLayout: true,
  valueConverter: (v) => CoreTypes.Visibility.parse(v) as VisibilityValue,
});

export const flexDirectionProperty = new CssProperty<View, FlexDirectionValue>({
  name: 'flexDirection',
  cssName: 'flex-direction',
  defaultValue: 'row',
  affectsLayout: true,
});

export const flexGrowProperty = new CssProperty<View, number>({
  name: 'flexGrow',
  cssName: 'flex-grow',
  defaultValue: 0,
  affectsLayout: true,
  valueConverter: (v) => Number.parseFloat(v),
});

export const flexShrinkProperty = new CssProperty<View, number>({
  name: 'flexShrink',
  cssName: 'flex-shrink',
  defaultValue: 1,
  affectsLayout: true,
  valueConverter: (v) => Number.parseFloat(v),
});

export const gapProperty = new CssProperty<View, number>({
  name: 'gap',
  cssName: 'gap',
  defaultValue: 0,
  affectsLayout: true,
  valueConverter: parseSingleEdgeNumber,
});

export const justifyContentProperty = new CssProperty<View, JustifyContentValue>({
  name: 'justifyContent',
  cssName: 'justify-content',
  defaultValue: 'flex-start',
  affectsLayout: true,
});

export const alignItemsProperty = new CssProperty<View, AlignItemsValue>({
  name: 'alignItems',
  cssName: 'align-items',
  defaultValue: 'stretch',
  affectsLayout: true,
});

export const flexWrapProperty = new CssProperty<View, FlexWrapValue>({
  name: 'flexWrap',
  cssName: 'flex-wrap',
  defaultValue: 'nowrap',
  affectsLayout: true,
});

export const flexBasisProperty = new CssProperty<View, LengthValue>({
  name: 'flexBasis',
  cssName: 'flex-basis',
  defaultValue: 'auto',
  affectsLayout: true,
});

export const alignSelfProperty = new CssProperty<View, AlignSelfValue>({
  name: 'alignSelf',
  cssName: 'align-self',
  defaultValue: 'auto',
  affectsLayout: true,
});

export const alignContentProperty = new CssProperty<View, AlignContentValue>({
  name: 'alignContent',
  cssName: 'align-content',
  defaultValue: 'stretch',
  affectsLayout: true,
});

export const orderProperty = new CssProperty<View, number>({
  name: 'order',
  cssName: 'order',
  defaultValue: 0,
  affectsLayout: true,
  valueConverter: (v) => {
    const parsed = Number.parseInt(v, 10);
    return Number.isFinite(parsed) ? parsed : 0;
  },
  valueChanged: (target) => {
    target.parent?._onChildLayoutPropChanged(target, 'order');
  },
});

export const rowGapProperty = new CssProperty<View, number>({
  name: 'rowGap',
  cssName: 'row-gap',
  defaultValue: 0,
  affectsLayout: true,
  valueConverter: parseSingleEdgeNumber,
});

export const columnGapProperty = new CssProperty<View, number>({
  name: 'columnGap',
  cssName: 'column-gap',
  defaultValue: 0,
  affectsLayout: true,
  valueConverter: parseSingleEdgeNumber,
});

export const horizontalAlignmentProperty = new CssProperty<View, HorizontalAlignmentValue>({
  name: 'horizontalAlignment',
  cssName: 'horizontal-align',
  defaultValue: 'stretch',
  affectsLayout: true,
});

export const verticalAlignmentProperty = new CssProperty<View, VerticalAlignmentValue>({
  name: 'verticalAlignment',
  cssName: 'vertical-align',
  defaultValue: 'stretch',
  affectsLayout: true,
});

export const colorProperty = new InheritedCssProperty<
  View,
  string | number | CssColorLike | undefined
>({
  name: 'color',
  cssName: 'color',
  defaultValue: undefined,
  equalityComparer: colorsEqual,
  valueConverter: validateColorOrThrow,
});

export const fontSizeProperty = new InheritedCssProperty<View, number>({
  name: 'fontSize',
  cssName: 'font-size',
  defaultValue: 14,
  affectsLayout: true,
  valueConverter: (v) => {
    const parsed = Number.parseFloat(v.trim().replace(/(dip|px|dp|pt)$/, ''));
    if (!Number.isFinite(parsed)) {
      throw new Error(`Invalid font-size value: ${v}`);
    }
    return parsed;
  },
  valueChanged: (target) => target._syncFontInternal?.(),
});

export const fontFamilyProperty = new InheritedCssProperty<View, string | undefined>({
  name: 'fontFamily',
  cssName: 'font-family',
  defaultValue: undefined,
  valueChanged: (target) => target._syncFontInternal?.(),
});

export const fontWeightProperty = new InheritedCssProperty<View, string | number>({
  name: 'fontWeight',
  cssName: 'font-weight',
  defaultValue: 'normal',
  valueConverter: (v) => FontWeight.parse(v),
  valueChanged: (target) => target._syncFontInternal?.(),
});

export const fontStyleProperty = new InheritedCssProperty<View, string>({
  name: 'fontStyle',
  cssName: 'font-style',
  defaultValue: 'normal',
  valueConverter: (v) => FontStyle.parse(v),
  valueChanged: (target) => target._syncFontInternal?.(),
});

export const fontProperty = new ShorthandProperty<View, string>({
  name: 'font',
  cssName: 'font',
  subProperties: [fontFamilyProperty, fontSizeProperty, fontStyleProperty, fontWeightProperty],
  getter(this: View): string {
    return `${this.fontStyle} ${this.fontWeight} ${this.fontSize} ${this.fontFamily ?? ''}`.trim();
  },
  converter(value: string) {
    const parsed = parseFont(String(value));
    const entries: Array<[Property<any, any>, any]> = [];
    if (parsed.fontSize !== undefined) {
      const size = Number.parseFloat(parsed.fontSize.replace(/(dip|px|dp|pt)$/, ''));
      if (!Number.isFinite(size)) {
        throw new Error(`Invalid font value: ${value}`);
      }
      entries.push([fontSizeProperty, size]);
    }
    if (parsed.fontFamily !== undefined) {
      entries.push([fontFamilyProperty, parsed.fontFamily]);
    }
    if (parsed.fontStyle !== undefined) {
      entries.push([fontStyleProperty, parsed.fontStyle]);
    }
    if (parsed.fontWeight !== undefined) {
      entries.push([fontWeightProperty, parsed.fontWeight]);
    }
    if (entries.length === 0) {
      throw new Error(`Invalid font value: ${value}`);
    }
    return entries;
  },
});

export const textAlignmentProperty = new InheritedCssProperty<View, TextAlignmentValue>({
  name: 'textAlignment',
  cssName: 'text-align',
  defaultValue: 'initial',
  valueConverter: (v) => {
    const lower = v.trim().toLowerCase();
    if (lower === 'initial') return 'initial';
    return CoreTypes.TextAlignment.parse(v) as TextAlignmentValue;
  },
});

export const textDecorationProperty = new CssProperty<View, string>({
  name: 'textDecoration',
  cssName: 'text-decoration',
  defaultValue: 'none',
});

export const textTransformProperty = new CssProperty<View, string>({
  name: 'textTransform',
  cssName: 'text-transform',
  defaultValue: 'initial',
});

export const whiteSpaceProperty = new CssProperty<View, string>({
  name: 'whiteSpace',
  cssName: 'white-space',
  defaultValue: 'normal',
});

export const textOverflowProperty = new CssProperty<View, string>({
  name: 'textOverflow',
  cssName: 'text-overflow',
  defaultValue: 'clip',
});

export const letterSpacingProperty = new CssProperty<View, number>({
  name: 'letterSpacing',
  cssName: 'letter-spacing',
  defaultValue: 0,
  valueConverter: (v) => {
    const parsed = Number.parseFloat(v);
    return Number.isFinite(parsed) ? parsed : 0;
  },
});

export const lineHeightProperty = new CssProperty<View, number>({
  name: 'lineHeight',
  cssName: 'line-height',
  defaultValue: 0,
  valueConverter: (v) => {
    const parsed = Number.parseFloat(v);
    return Number.isFinite(parsed) ? parsed : 0;
  },
});

export const clipPathProperty = new CssProperty<View, string | undefined>({
  name: 'clipPath',
  cssName: 'clip-path',
  defaultValue: undefined,
});

export const zIndexProperty = new CssProperty<View, number>({
  name: 'zIndex',
  cssName: 'z-index',
  defaultValue: 0,
  valueConverter: (v) => Number.parseFloat(v) || 0,
});

export const boxShadowProperty = new CssProperty<View, string | undefined>({
  name: 'boxShadow',
  cssName: 'box-shadow',
  defaultValue: undefined,
});

export const textShadowProperty = new CssProperty<View, any>({
  name: 'textShadow',
  cssName: 'text-shadow',
  defaultValue: undefined,
});

export const perspectiveProperty = new CssProperty<View, number>({
  name: 'perspective',
  cssName: 'perspective',
  defaultValue: 300,
  valueConverter: (v) => {
    const n = Number.parseFloat(v);
    return Number.isFinite(n) ? n : 300;
  },
});

export const fontScaleInternalProperty = new InheritedCssProperty<View, number>({
  name: 'fontScaleInternal',
  cssName: 'font-scale-internal',
  defaultValue: 1,
  valueConverter: (v) => {
    const n = Number.parseFloat(v);
    return Number.isFinite(n) && n > 0 ? n : 1;
  },
});

export const iosAccessibilityAdjustsFontSizeProperty = new InheritedCssProperty<View, boolean>({
  name: 'iosAccessibilityAdjustsFontSize',
  cssName: 'ios-accessibility-adjusts-font-size',
  defaultValue: false,
  valueConverter: booleanConverter,
});

export const iosAccessibilityMinFontScaleProperty = new InheritedCssProperty<View, number>({
  name: 'iosAccessibilityMinFontScale',
  cssName: 'ios-accessibility-min-font-scale',
  defaultValue: 0,
  valueConverter: (v) => {
    const n = Number.parseFloat(v);
    return Number.isFinite(n) ? n : 0;
  },
});

export const iosAccessibilityMaxFontScaleProperty = new InheritedCssProperty<View, number>({
  name: 'iosAccessibilityMaxFontScale',
  cssName: 'ios-accessibility-max-font-scale',
  defaultValue: 0,
  valueConverter: (v) => {
    const n = Number.parseFloat(v);
    return Number.isFinite(n) ? n : 0;
  },
});

export const directionProperty = new CssProperty<View, string | undefined>({
  name: 'direction',
  cssName: 'direction',
  defaultValue: undefined,
});

export const cornerShapeProperty = new CssProperty<View, CoreTypes.CornerShapeType | undefined>({
  name: 'cornerShape',
  cssName: 'corner-shape',
  defaultValue: undefined,
  valueConverter: (v) => CoreTypes.CornerShape.parse(v),
});

export const iosCornerShapeProperty = new CssProperty<View, CoreTypes.IosCornerShapeType | undefined>({
  name: 'iosCornerShape',
  cssName: '-ios-corner-shape',
  defaultValue: undefined,
  valueConverter: (v) => CoreTypes.IosCornerShape.parse(v),
});

export const translateXProperty = new CssProperty<View, number>({
  name: 'translateX',
  cssName: 'translate-x',
  defaultValue: 0,
  valueConverter: (v) => Number.parseFloat(v) || 0,
});

export const translateYProperty = new CssProperty<View, number>({
  name: 'translateY',
  cssName: 'translate-y',
  defaultValue: 0,
  valueConverter: (v) => Number.parseFloat(v) || 0,
});

export const scaleXProperty = new CssProperty<View, number>({
  name: 'scaleX',
  cssName: 'scale-x',
  defaultValue: 1,
  valueConverter: (v) => {
    const n = Number.parseFloat(v);
    return Number.isFinite(n) ? n : 1;
  },
});

export const scaleYProperty = new CssProperty<View, number>({
  name: 'scaleY',
  cssName: 'scale-y',
  defaultValue: 1,
  valueConverter: (v) => {
    const n = Number.parseFloat(v);
    return Number.isFinite(n) ? n : 1;
  },
});

export const rotateProperty = new CssProperty<View, number>({
  name: 'rotate',
  cssName: 'rotate',
  defaultValue: 0,
  valueConverter: (v) => Number.parseFloat(v) || 0,
});

export const rotateXProperty = new CssProperty<View, number>({
  name: 'rotateX',
  cssName: 'rotate-x',
  defaultValue: 0,
  valueConverter: (v) => Number.parseFloat(v) || 0,
});

export const rotateYProperty = new CssProperty<View, number>({
  name: 'rotateY',
  cssName: 'rotate-y',
  defaultValue: 0,
  valueConverter: (v) => Number.parseFloat(v) || 0,
});

export const originXProperty = new CssProperty<View, number>({
  name: 'originX',
  cssName: 'origin-x',
  defaultValue: 0.5,
  valueConverter: (v) => {
    const n = Number.parseFloat(v);
    return Number.isFinite(n) ? n : 0.5;
  },
});

export const originYProperty = new CssProperty<View, number>({
  name: 'originY',
  cssName: 'origin-y',
  defaultValue: 0.5,
  valueConverter: (v) => {
    const n = Number.parseFloat(v);
    return Number.isFinite(n) ? n : 0.5;
  },
});

export const androidElevationProperty = new CssProperty<View, number>({
  name: 'androidElevation',
  cssName: 'android-elevation',
  defaultValue: 0,
  valueConverter: (v) => {
    const n = Number.parseFloat(v);
    return Number.isFinite(n) && n > 0 ? n : 0;
  },
});

export const clipToOutlineProperty = new Property<View, boolean>({
  name: 'clipToOutline',
  defaultValue: false,
  valueConverter: booleanConverter,
});

export const isEnabledProperty = new Property<View, boolean>({
  name: 'isEnabled',
  defaultValue: true,
  valueConverter: booleanConverter,
  valueChanged(target, _oldValue, newValue) {
    if (!newValue) {
      target.addPseudoClass('disabled');
    } else {
      target.deletePseudoClass('disabled');
    }
  },
});

export const accessibilityLabelProperty = new Property<View, string | undefined>({
  name: 'accessibilityLabel',
  defaultValue: undefined,
});

export const accessibilityRoleProperty = new Property<View, string | undefined>({
  name: 'accessibilityRole',
  defaultValue: undefined,
});

export const testIDProperty = new Property<View, string | undefined>({
  name: 'testID',
  defaultValue: undefined,
});

export const isUserInteractionEnabledProperty = new Property<View, boolean>({
  name: 'isUserInteractionEnabled',
  defaultValue: true,
  valueConverter: booleanConverter,
});

export const automationTextProperty = new Property<View, string | undefined>({
  name: 'automationText',
  defaultValue: undefined,
});

export const rowProperty = new Property<View, number>({
  name: 'row',
  defaultValue: 0,
  affectsLayout: true,
  valueConverter: parseNonNegativeInt,
  valueChanged: (target) => target.parent?._onChildLayoutPropChanged(target),
});

export const columnProperty = new Property<View, number>({
  name: 'col',
  defaultValue: 0,
  affectsLayout: true,
  valueConverter: parseNonNegativeInt,
  valueChanged: (target) => target.parent?._onChildLayoutPropChanged(target),
});

export const rowSpanProperty = new Property<View, number>({
  name: 'rowSpan',
  defaultValue: 1,
  affectsLayout: true,
  valueConverter: parsePositiveInt,
  valueChanged: (target) => target.parent?._onChildLayoutPropChanged(target),
});

export const columnSpanProperty = new Property<View, number>({
  name: 'colSpan',
  defaultValue: 1,
  affectsLayout: true,
  valueConverter: parsePositiveInt,
  valueChanged: (target) => target.parent?._onChildLayoutPropChanged(target),
});

export const dockProperty = new Property<View, DockValue>({
  name: 'dock',
  defaultValue: 'left',
  affectsLayout: true,
  valueConverter: (v) => {
    const normalized = String(v).trim().toLowerCase();
    if (
      normalized === 'left' ||
      normalized === 'top' ||
      normalized === 'right' ||
      normalized === 'bottom'
    ) {
      return normalized;
    }
    throw new Error(`Invalid dock value: ${String(v)}`);
  },
  valueChanged: (target) => target.parent?._onChildLayoutPropChanged(target),
});

export const leftProperty = new CssProperty<View, number>({
  name: 'left',
  cssName: 'left',
  defaultValue: 0,
  affectsLayout: true,
  trackExplicitDefault: true,
  valueConverter: parseSingleEdgeNumber,
  valueChanged: (target) => target.parent?._onChildLayoutPropChanged(target),
});

export const topProperty = new CssProperty<View, number>({
  name: 'top',
  cssName: 'top',
  defaultValue: 0,
  affectsLayout: true,
  trackExplicitDefault: true,
  valueConverter: parseSingleEdgeNumber,
  valueChanged: (target) => target.parent?._onChildLayoutPropChanged(target),
});

export const rightProperty = new CssProperty<View, number | string | undefined>({
  name: 'right',
  cssName: 'right',
  defaultValue: undefined,
  affectsLayout: true,
});

export const bottomProperty = new CssProperty<View, number | string | undefined>({
  name: 'bottom',
  cssName: 'bottom',
  defaultValue: undefined,
  affectsLayout: true,
});

export const displayProperty = new CssProperty<View, string | undefined>({
  name: 'display',
  cssName: 'display',
  defaultValue: undefined,
  affectsLayout: true,
  valueConverter: (v) => v.trim().toLowerCase(),
});

export const positionProperty = new CssProperty<View, string | undefined>({
  name: 'position',
  cssName: 'position',
  defaultValue: undefined,
  affectsLayout: true,
  valueConverter: (v) => v.trim().toLowerCase(),
});

export const overflowProperty = new CssProperty<View, string | undefined>({
  name: 'overflow',
  cssName: 'overflow',
  defaultValue: undefined,
  affectsLayout: true,
  valueConverter: (v) => v.trim().toLowerCase(),
});

export const overflowXProperty = new CssProperty<View, string | undefined>({
  name: 'overflowX',
  cssName: 'overflow-x',
  defaultValue: undefined,
  affectsLayout: true,
  valueConverter: (v) => v.trim().toLowerCase(),
});

export const overflowYProperty = new CssProperty<View, string | undefined>({
  name: 'overflowY',
  cssName: 'overflow-y',
  defaultValue: undefined,
  affectsLayout: true,
  valueConverter: (v) => v.trim().toLowerCase(),
});

export const objectFitProperty = new CssProperty<View, string | undefined>({
  name: 'objectFit',
  cssName: 'object-fit',
  defaultValue: undefined,
  valueConverter: (v) => v.trim().toLowerCase(),
});

export const pointerEventsProperty = new CssProperty<View, string | undefined>({
  name: 'pointerEvents',
  cssName: 'pointer-events',
  defaultValue: undefined,
  valueConverter: (v) => v.trim().toLowerCase(),
});

export const aspectRatioProperty = new CssProperty<View, number | string | undefined>({
  name: 'aspectRatio',
  cssName: 'aspect-ratio',
  defaultValue: undefined,
  affectsLayout: true,
});

export const gridTemplateColumnsProperty = new CssProperty<View, string | undefined>({
  name: 'gridTemplateColumns',
  cssName: 'grid-template-columns',
  defaultValue: undefined,
  affectsLayout: true,
});

export const gridTemplateRowsProperty = new CssProperty<View, string | undefined>({
  name: 'gridTemplateRows',
  cssName: 'grid-template-rows',
  defaultValue: undefined,
  affectsLayout: true,
});

export const gridColumnProperty = new CssProperty<View, string | undefined>({
  name: 'gridColumn',
  cssName: 'grid-column',
  defaultValue: undefined,
  affectsLayout: true,
});

export const gridRowProperty = new CssProperty<View, string | undefined>({
  name: 'gridRow',
  cssName: 'grid-row',
  defaultValue: undefined,
  affectsLayout: true,
});

export const gridAreaProperty = new CssProperty<View, string | undefined>({
  name: 'gridArea',
  cssName: 'grid-area',
  defaultValue: undefined,
  affectsLayout: true,
});

export const lineClampProperty = new CssProperty<View, number | undefined>({
  name: 'lineClamp',
  cssName: 'line-clamp',
  defaultValue: undefined,
  valueConverter: (v) => {
    const n = Number.parseInt(v, 10);
    return Number.isFinite(n) && n > 0 ? n : undefined;
  },
});

export const cursorProperty = new CssProperty<View, string | undefined>({
  name: 'cursor',
  cssName: 'cursor',
  defaultValue: undefined,
  valueConverter: (v) => v.trim().toLowerCase(),
});

export const userSelectProperty = new CssProperty<View, string | undefined>({
  name: 'userSelect',
  cssName: 'user-select',
  defaultValue: undefined,
  valueConverter: (v) => v.trim().toLowerCase(),
});

export const wordBreakProperty = new CssProperty<View, string | undefined>({
  name: 'wordBreak',
  cssName: 'word-break',
  defaultValue: undefined,
  valueConverter: (v) => v.trim().toLowerCase(),
});

export const overflowWrapProperty = new CssProperty<View, string | undefined>({
  name: 'overflowWrap',
  cssName: 'overflow-wrap',
  defaultValue: undefined,
  valueConverter: (v) => v.trim().toLowerCase(),
});

export const filterProperty = new CssProperty<View, string | undefined>({
  name: 'filter',
  cssName: 'filter',
  defaultValue: undefined,
});

export const backdropFilterProperty = new CssProperty<View, string | undefined>({
  name: 'backdropFilter',
  cssName: 'backdrop-filter',
  defaultValue: undefined,
});

export const mixBlendModeProperty = new CssProperty<View, string | undefined>({
  name: 'mixBlendMode',
  cssName: 'mix-blend-mode',
  defaultValue: undefined,
  valueConverter: (v) => v.trim().toLowerCase(),
});

export const transformOriginProperty = new CssProperty<View, string | undefined>({
  name: 'transformOrigin',
  cssName: 'transform-origin',
  defaultValue: undefined,
});

export const gridAutoFlowProperty = new CssProperty<View, string | undefined>({
  name: 'gridAutoFlow',
  cssName: 'grid-auto-flow',
  defaultValue: undefined,
  affectsLayout: true,
});

export const gridAutoRowsProperty = new CssProperty<View, string | undefined>({
  name: 'gridAutoRows',
  cssName: 'grid-auto-rows',
  defaultValue: undefined,
  affectsLayout: true,
});

export const gridAutoColumnsProperty = new CssProperty<View, string | undefined>({
  name: 'gridAutoColumns',
  cssName: 'grid-auto-columns',
  defaultValue: undefined,
  affectsLayout: true,
});

export const gridTemplateAreasProperty = new CssProperty<View, string | undefined>({
  name: 'gridTemplateAreas',
  cssName: 'grid-template-areas',
  defaultValue: undefined,
  affectsLayout: true,
});

export const justifyItemsProperty = new CssProperty<View, string | undefined>({
  name: 'justifyItems',
  cssName: 'justify-items',
  defaultValue: undefined,
  affectsLayout: true,
  valueConverter: (v) => v.trim().toLowerCase(),
});

export const justifySelfProperty = new CssProperty<View, string | undefined>({
  name: 'justifySelf',
  cssName: 'justify-self',
  defaultValue: undefined,
  affectsLayout: true,
  valueConverter: (v) => v.trim().toLowerCase(),
});

export const borderTopStyleProperty = new CssProperty<View, string | undefined>({
  name: 'borderTopStyle',
  cssName: 'border-top-style',
  defaultValue: undefined,
  valueConverter: (v) => v.trim().toLowerCase(),
});

export const borderRightStyleProperty = new CssProperty<View, string | undefined>({
  name: 'borderRightStyle',
  cssName: 'border-right-style',
  defaultValue: undefined,
  valueConverter: (v) => v.trim().toLowerCase(),
});

export const borderBottomStyleProperty = new CssProperty<View, string | undefined>({
  name: 'borderBottomStyle',
  cssName: 'border-bottom-style',
  defaultValue: undefined,
  valueConverter: (v) => v.trim().toLowerCase(),
});

export const borderLeftStyleProperty = new CssProperty<View, string | undefined>({
  name: 'borderLeftStyle',
  cssName: 'border-left-style',
  defaultValue: undefined,
  valueConverter: (v) => v.trim().toLowerCase(),
});

export const transitionProperty = new CssProperty<View, string | undefined>({
  name: 'transition',
  cssName: 'transition',
  defaultValue: undefined,
});

export const transitionPropertyProperty = new CssProperty<View, string | undefined>({
  name: 'transitionProperty',
  cssName: 'transition-property',
  defaultValue: undefined,
});

export const transitionDurationProperty = new CssProperty<View, string | undefined>({
  name: 'transitionDuration',
  cssName: 'transition-duration',
  defaultValue: undefined,
});

export const transitionTimingFunctionProperty = new CssProperty<View, string | undefined>({
  name: 'transitionTimingFunction',
  cssName: 'transition-timing-function',
  defaultValue: undefined,
});

export const transitionDelayProperty = new CssProperty<View, string | undefined>({
  name: 'transitionDelay',
  cssName: 'transition-delay',
  defaultValue: undefined,
});

export const animationProperty = new CssProperty<View, string | undefined>({
  name: 'animation',
  cssName: 'animation',
  defaultValue: undefined,
});

export const listStyleTypeProperty = new InheritedCssProperty<View, string | undefined>({
  name: 'listStyleType',
  cssName: 'list-style-type',
  defaultValue: undefined,
  valueConverter: (v) => v.trim().toLowerCase(),
});

export const boxSizingProperty = new CssProperty<View, string | undefined>({
  name: 'boxSizing',
  cssName: 'box-sizing',
  defaultValue: undefined,
  affectsLayout: true,
  valueConverter: (v) => v.trim().toLowerCase(),
});

export const outlineProperty = new CssProperty<View, string | undefined>({
  name: 'outline',
  cssName: 'outline',
  defaultValue: undefined,
});

export const outlineOffsetProperty = new CssProperty<View, string | number | undefined>({
  name: 'outlineOffset',
  cssName: 'outline-offset',
  defaultValue: undefined,
});
