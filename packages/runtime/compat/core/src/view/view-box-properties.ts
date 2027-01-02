/**
 * Box-model, sizing, margin, padding, background, and border `CssProperty` /
 * `ShorthandProperty` descriptors registered on `View`.
 */

import { CoreTypes } from '../core-types.js';
import {
  isCssColorValid,
  parseCssColorValue,
  splitColorShorthand,
  splitCssTokens,
  tryParseCssColorArgb,
  type CssColorLike,
} from '../css/style.js';
import {
  CssProperty,
  InheritedCssProperty,
  Property,
  ShorthandProperty,
  unsetValue,
} from '../properties.js';
import {
  backgroundInternalEquals,
  colorsEqual,
  fontInternalEquals,
  onHeadlessLayoutPropChanged,
  parseEdgeShorthand,
  parseMarginEdgeShorthand,
  parseMarginEdgeValue,
  parseSingleEdgeNumber,
  parseStrictEdgeNumber,
  parseStrictFixedLengthString,
  parseStrictLengthString,
  validateColorOrThrow,
} from './view-parsers.js';
import {
  SAB_BG_PART_BORDER_COLOR,
  SAB_BG_PART_BORDER_RADIUS,
  SAB_BG_PART_BORDER_WIDTH,
  SAB_BG_PART_COLOR,
  type LengthValue,
} from './view-types.js';
import type { View } from './view.js';

export const widthProperty = new CssProperty<View, LengthValue>({
  name: 'width',
  cssName: 'width',
  defaultValue: 'auto',
  affectsLayout: true,
  valueConverter: parseStrictLengthString,
  valueChanged: onHeadlessLayoutPropChanged,
});

export const heightProperty = new CssProperty<View, LengthValue>({
  name: 'height',
  cssName: 'height',
  defaultValue: 'auto',
  affectsLayout: true,
  valueConverter: parseStrictLengthString,
  valueChanged: onHeadlessLayoutPropChanged,
});

export const minWidthProperty = new CssProperty<View, LengthValue>({
  name: 'minWidth',
  cssName: 'min-width',
  defaultValue: 'auto',
  affectsLayout: true,
  valueConverter: parseStrictFixedLengthString,
  valueChanged: onHeadlessLayoutPropChanged,
});

export const minHeightProperty = new CssProperty<View, LengthValue>({
  name: 'minHeight',
  cssName: 'min-height',
  defaultValue: 'auto',
  affectsLayout: true,
  valueConverter: parseStrictFixedLengthString,
  valueChanged: onHeadlessLayoutPropChanged,
});

export const maxWidthProperty = new CssProperty<View, LengthValue>({
  name: 'maxWidth',
  cssName: 'max-width',
  defaultValue: 'auto',
  affectsLayout: true,
  valueConverter: parseStrictLengthString,
  valueChanged: onHeadlessLayoutPropChanged,
});

export const maxHeightProperty = new CssProperty<View, LengthValue>({
  name: 'maxHeight',
  cssName: 'max-height',
  defaultValue: 'auto',
  affectsLayout: true,
  valueConverter: parseStrictLengthString,
  valueChanged: onHeadlessLayoutPropChanged,
});

export const marginTopProperty = new CssProperty<View, any>({
  name: 'marginTop',
  cssName: 'margin-top',
  defaultValue: 0,
  affectsLayout: true,
  valueConverter: parseMarginEdgeValue,
  valueChanged: onHeadlessLayoutPropChanged,
});

export const marginRightProperty = new CssProperty<View, any>({
  name: 'marginRight',
  cssName: 'margin-right',
  defaultValue: 0,
  affectsLayout: true,
  valueConverter: parseMarginEdgeValue,
  valueChanged: onHeadlessLayoutPropChanged,
});

export const marginBottomProperty = new CssProperty<View, any>({
  name: 'marginBottom',
  cssName: 'margin-bottom',
  defaultValue: 0,
  affectsLayout: true,
  valueConverter: parseMarginEdgeValue,
  valueChanged: onHeadlessLayoutPropChanged,
});

export const marginLeftProperty = new CssProperty<View, any>({
  name: 'marginLeft',
  cssName: 'margin-left',
  defaultValue: 0,
  affectsLayout: true,
  valueConverter: parseMarginEdgeValue,
  valueChanged: onHeadlessLayoutPropChanged,
});

export const marginProperty = new ShorthandProperty<View, any>({
  name: 'margin',
  cssName: 'margin',
  subProperties: [marginTopProperty, marginRightProperty, marginBottomProperty, marginLeftProperty],
  fastApply(target, value, origin) {
    if (typeof value === 'number') {
      const n = Number.isFinite(value) ? value : 0;
      if (origin === 'css') {
        marginTopProperty.setCssValue(target, n);
        marginRightProperty.setCssValue(target, n);
        marginBottomProperty.setCssValue(target, n);
        marginLeftProperty.setCssValue(target, n);
      } else {
        marginTopProperty._setFromShorthand(target, n, origin);
        marginRightProperty._setFromShorthand(target, n, origin);
        marginBottomProperty._setFromShorthand(target, n, origin);
        marginLeftProperty._setFromShorthand(target, n, origin);
      }
      return true;
    }
    return false;
  },
  getter(this: View): any {
    if (
      this.marginTop === this.marginRight &&
      this.marginTop === this.marginBottom &&
      this.marginTop === this.marginLeft
    ) {
      return this.marginTop;
    }
    return `${this.marginTop} ${this.marginRight} ${this.marginBottom} ${this.marginLeft}`;
  },
  converter(value: any) {
    const [top, right, bottom, left] = parseMarginEdgeShorthand(value);
    return [
      [marginTopProperty, top],
      [marginRightProperty, right],
      [marginBottomProperty, bottom],
      [marginLeftProperty, left],
    ];
  },
});

export const paddingTopProperty = new CssProperty<View, number>({
  name: 'paddingTop',
  cssName: 'padding-top',
  defaultValue: 0,
  affectsLayout: true,
  valueConverter: parseSingleEdgeNumber,
});

export const paddingRightProperty = new CssProperty<View, number>({
  name: 'paddingRight',
  cssName: 'padding-right',
  defaultValue: 0,
  affectsLayout: true,
  valueConverter: parseSingleEdgeNumber,
});

export const paddingBottomProperty = new CssProperty<View, number>({
  name: 'paddingBottom',
  cssName: 'padding-bottom',
  defaultValue: 0,
  affectsLayout: true,
  valueConverter: parseSingleEdgeNumber,
});

export const paddingLeftProperty = new CssProperty<View, number>({
  name: 'paddingLeft',
  cssName: 'padding-left',
  defaultValue: 0,
  affectsLayout: true,
  valueConverter: parseSingleEdgeNumber,
});

export const paddingProperty = new ShorthandProperty<View, string | number>({
  name: 'padding',
  cssName: 'padding',
  subProperties: [
    paddingTopProperty,
    paddingRightProperty,
    paddingBottomProperty,
    paddingLeftProperty,
  ],
  fastApply(target, value, origin) {
    if (typeof value === 'number') {
      const n = Number.isFinite(value) ? value : 0;
      if (origin === 'css') {
        paddingTopProperty.setCssValue(target, n);
        paddingRightProperty.setCssValue(target, n);
        paddingBottomProperty.setCssValue(target, n);
        paddingLeftProperty.setCssValue(target, n);
      } else {
        paddingTopProperty._setFromShorthand(target, n, origin);
        paddingRightProperty._setFromShorthand(target, n, origin);
        paddingBottomProperty._setFromShorthand(target, n, origin);
        paddingLeftProperty._setFromShorthand(target, n, origin);
      }
      return true;
    }
    return false;
  },
  getter(this: View): string | number {
    if (
      this.paddingTop === this.paddingRight &&
      this.paddingTop === this.paddingBottom &&
      this.paddingTop === this.paddingLeft
    ) {
      return this.paddingTop;
    }
    return `${this.paddingTop} ${this.paddingRight} ${this.paddingBottom} ${this.paddingLeft}`;
  },
  converter(value: string | number) {
    const [top, right, bottom, left] = parseEdgeShorthand(value);
    return [
      [paddingTopProperty, top],
      [paddingRightProperty, right],
      [paddingBottomProperty, bottom],
      [paddingLeftProperty, left],
    ];
  },
});

export const backgroundInternalProperty = new CssProperty<View, unknown>({
  name: 'backgroundInternal',
  cssName: 'background-internal',
  defaultValue: undefined,
  equalityComparer: backgroundInternalEquals,
});

export const fontInternalProperty = new InheritedCssProperty<View, unknown>({
  name: 'fontInternal',
  cssName: 'font-internal',
  defaultValue: undefined,
  equalityComparer: fontInternalEquals,
});

export const backgroundColorProperty = new CssProperty<
  View,
  string | number | CssColorLike | undefined
>({
  name: 'backgroundColor',
  cssName: 'background-color',
  defaultValue: undefined,
  equalityComparer: colorsEqual,
  valueConverter: validateColorOrThrow,
  valueChanged: (target) => target._syncBackgroundInternal?.(SAB_BG_PART_COLOR),
});

export const backgroundImageProperty = new CssProperty<View, any>({
  name: 'backgroundImage',
  cssName: 'background-image',
  defaultValue: undefined,
  valueChanged: (target) => target._syncBackgroundInternal?.(),
});

export const backgroundRepeatProperty = new CssProperty<View, string>({
  name: 'backgroundRepeat',
  cssName: 'background-repeat',
  defaultValue: 'repeat',
  valueConverter: (v) => CoreTypes.BackgroundRepeat.parse(v),
  valueChanged: (target) => target._syncBackgroundInternal?.(),
});

export const backgroundSizeProperty = new CssProperty<View, string>({
  name: 'backgroundSize',
  cssName: 'background-size',
  defaultValue: 'auto',
  valueChanged: (target) => target._syncBackgroundInternal?.(),
});

export const backgroundPositionProperty = new CssProperty<View, string>({
  name: 'backgroundPosition',
  cssName: 'background-position',
  defaultValue: '',
  valueChanged: (target) => target._syncBackgroundInternal?.(),
});

export const backgroundProperty = new ShorthandProperty<View, string>({
  name: 'background',
  cssName: 'background',
  subProperties: [
    backgroundColorProperty,
    backgroundImageProperty,
    backgroundRepeatProperty,
    backgroundPositionProperty,
    backgroundSizeProperty,
  ],
  getter(this: View): string {
    return `${this.backgroundColor ?? ''} ${this.backgroundImage ?? ''}`.trim();
  },
  converter(value: string) {
    const trimmed = String(value).trim();
    if (!trimmed || trimmed.toLowerCase() === 'none') {
      return [
        [backgroundColorProperty, 'transparent'],
        [backgroundImageProperty, unsetValue],
      ];
    }
    const tokens = splitCssTokens(trimmed);
    const out: Array<[Property<any, any>, any]> = [];
    for (const tok of tokens) {
      const lower = tok.toLowerCase();
      if (lower.startsWith('url(') || lower.startsWith('linear-gradient(')) {
        out.push([backgroundImageProperty, tok]);
      } else if (
        lower === 'repeat' ||
        lower === 'repeat-x' ||
        lower === 'repeat-y' ||
        lower === 'no-repeat'
      ) {
        out.push([backgroundRepeatProperty, lower]);
      } else if (isCssColorValid(tok)) {
        out.push([backgroundColorProperty, tok]);
      }
    }
    if (out.length === 0) {
      throw new Error(`Invalid background value: ${value}`);
    }
    return out;
  },
});

export const borderTopWidthProperty = new CssProperty<View, number>({
  name: 'borderTopWidth',
  cssName: 'border-top-width',
  defaultValue: 0,
  valueConverter: parseStrictEdgeNumber,
  valueChanged: (target) => target._syncBackgroundInternal?.(SAB_BG_PART_BORDER_WIDTH),
});

export const borderRightWidthProperty = new CssProperty<View, number>({
  name: 'borderRightWidth',
  cssName: 'border-right-width',
  defaultValue: 0,
  valueConverter: parseStrictEdgeNumber,
  valueChanged: (target) => target._syncBackgroundInternal?.(SAB_BG_PART_BORDER_WIDTH),
});

export const borderBottomWidthProperty = new CssProperty<View, number>({
  name: 'borderBottomWidth',
  cssName: 'border-bottom-width',
  defaultValue: 0,
  valueConverter: parseStrictEdgeNumber,
  valueChanged: (target) => target._syncBackgroundInternal?.(SAB_BG_PART_BORDER_WIDTH),
});

export const borderLeftWidthProperty = new CssProperty<View, number>({
  name: 'borderLeftWidth',
  cssName: 'border-left-width',
  defaultValue: 0,
  valueConverter: parseStrictEdgeNumber,
  valueChanged: (target) => target._syncBackgroundInternal?.(SAB_BG_PART_BORDER_WIDTH),
});

export const borderWidthProperty = new ShorthandProperty<View, string | number>({
  name: 'borderWidth',
  cssName: 'border-width',
  subProperties: [
    borderTopWidthProperty,
    borderRightWidthProperty,
    borderBottomWidthProperty,
    borderLeftWidthProperty,
  ],
  fastApply(target, value, origin) {
    if (typeof value === 'number') {
      const n = parseStrictEdgeNumber(value);
      if (origin === 'css') {
        borderTopWidthProperty.setCssValue(target, n);
        borderRightWidthProperty.setCssValue(target, n);
        borderBottomWidthProperty.setCssValue(target, n);
        borderLeftWidthProperty.setCssValue(target, n);
      } else {
        borderTopWidthProperty._setFromShorthand(target, n, origin);
        borderRightWidthProperty._setFromShorthand(target, n, origin);
        borderBottomWidthProperty._setFromShorthand(target, n, origin);
        borderLeftWidthProperty._setFromShorthand(target, n, origin);
      }
      return true;
    }
    return false;
  },
  getter(this: View): string | number {
    if (
      this.borderTopWidth === this.borderRightWidth &&
      this.borderTopWidth === this.borderBottomWidth &&
      this.borderTopWidth === this.borderLeftWidth
    ) {
      return this.borderTopWidth;
    }
    return `${this.borderTopWidth} ${this.borderRightWidth} ${this.borderBottomWidth} ${this.borderLeftWidth}`;
  },
  converter(value: string | number) {
    if (typeof value === 'number') {
      const n = parseStrictEdgeNumber(value);
      return [
        [borderTopWidthProperty, n],
        [borderRightWidthProperty, n],
        [borderBottomWidthProperty, n],
        [borderLeftWidthProperty, n],
      ];
    }
    const parts = String(value).trim().split(/[\s,]+/).filter(Boolean).map(parseStrictEdgeNumber);
    if (parts.length === 0) {
      throw new Error(`Invalid border-width value: ${value}`);
    }
    const [t, r, b, l] =
      parts.length === 1
        ? [parts[0]!, parts[0]!, parts[0]!, parts[0]!]
        : parts.length === 2
          ? [parts[0]!, parts[1]!, parts[0]!, parts[1]!]
          : parts.length === 3
            ? [parts[0]!, parts[1]!, parts[2]!, parts[1]!]
            : [parts[0]!, parts[1]!, parts[2]!, parts[3]!];
    return [
      [borderTopWidthProperty, t],
      [borderRightWidthProperty, r],
      [borderBottomWidthProperty, b],
      [borderLeftWidthProperty, l],
    ];
  },
});

export const borderTopColorProperty = new CssProperty<
  View,
  string | number | CssColorLike | undefined
>({
  name: 'borderTopColor',
  cssName: 'border-top-color',
  defaultValue: undefined,
  equalityComparer: colorsEqual,
  valueConverter: validateColorOrThrow,
  valueChanged: (target) => target._syncBackgroundInternal?.(SAB_BG_PART_BORDER_COLOR),
});

export const borderRightColorProperty = new CssProperty<
  View,
  string | number | CssColorLike | undefined
>({
  name: 'borderRightColor',
  cssName: 'border-right-color',
  defaultValue: undefined,
  equalityComparer: colorsEqual,
  valueConverter: validateColorOrThrow,
  valueChanged: (target) => target._syncBackgroundInternal?.(SAB_BG_PART_BORDER_COLOR),
});

export const borderBottomColorProperty = new CssProperty<
  View,
  string | number | CssColorLike | undefined
>({
  name: 'borderBottomColor',
  cssName: 'border-bottom-color',
  defaultValue: undefined,
  equalityComparer: colorsEqual,
  valueConverter: validateColorOrThrow,
  valueChanged: (target) => target._syncBackgroundInternal?.(SAB_BG_PART_BORDER_COLOR),
});

export const borderLeftColorProperty = new CssProperty<
  View,
  string | number | CssColorLike | undefined
>({
  name: 'borderLeftColor',
  cssName: 'border-left-color',
  defaultValue: undefined,
  equalityComparer: colorsEqual,
  valueConverter: validateColorOrThrow,
  valueChanged: (target) => target._syncBackgroundInternal?.(SAB_BG_PART_BORDER_COLOR),
});

export const borderColorProperty = new ShorthandProperty<
  View,
  string | number | CssColorLike | undefined
>({
  name: 'borderColor',
  cssName: 'border-color',
  subProperties: [
    borderTopColorProperty,
    borderRightColorProperty,
    borderBottomColorProperty,
    borderLeftColorProperty,
  ],
  fastApply(target, value, origin) {
    if (typeof value === 'string' && tryParseCssColorArgb(value) !== null) {
      if (origin === 'css') {
        borderTopColorProperty.setCssValue(target, value);
        borderRightColorProperty.setCssValue(target, value);
        borderBottomColorProperty.setCssValue(target, value);
        borderLeftColorProperty.setCssValue(target, value);
      } else {
        borderTopColorProperty._setFromShorthand(target, value, origin);
        borderRightColorProperty._setFromShorthand(target, value, origin);
        borderBottomColorProperty._setFromShorthand(target, value, origin);
        borderLeftColorProperty._setFromShorthand(target, value, origin);
      }
      return true;
    }
    return false;
  },
  getter(this: View): string | number | CssColorLike | undefined {
    if (
      this.borderTopColor === this.borderRightColor &&
      this.borderTopColor === this.borderBottomColor &&
      this.borderTopColor === this.borderLeftColor
    ) {
      return this.borderTopColor;
    }
    return `${this.borderTopColor ?? ''} ${this.borderRightColor ?? ''} ${this.borderBottomColor ?? ''} ${this.borderLeftColor ?? ''}`.trim();
  },
  converter(value: string | number | CssColorLike | undefined) {
    if (typeof value === 'string') {
      if (tryParseCssColorArgb(value) !== null) {
        return [
          [borderTopColorProperty, value],
          [borderRightColorProperty, value],
          [borderBottomColorProperty, value],
          [borderLeftColorProperty, value],
        ];
      }
      const tokens = splitCssTokens(value.trim());
      if (tokens.length === 0) {
        throw new Error(`Invalid border-color value: ${value}`);
      }
      for (const tok of tokens) {
        validateColorOrThrow(tok);
      }
      const [t, r, b, l] =
        tokens.length === 1
          ? [tokens[0]!, tokens[0]!, tokens[0]!, tokens[0]!]
          : tokens.length === 2
            ? [tokens[0]!, tokens[1]!, tokens[0]!, tokens[1]!]
            : tokens.length === 3
              ? [tokens[0]!, tokens[1]!, tokens[2]!, tokens[1]!]
              : [tokens[0]!, tokens[1]!, tokens[2]!, tokens[3]!];
      return [
        [borderTopColorProperty, t],
        [borderRightColorProperty, r],
        [borderBottomColorProperty, b],
        [borderLeftColorProperty, l],
      ];
    }
    const [t, r, b, l] = splitColorShorthand(value);
    return [
      [borderTopColorProperty, t],
      [borderRightColorProperty, r],
      [borderBottomColorProperty, b],
      [borderLeftColorProperty, l],
    ];
  },
});

export const borderTopLeftRadiusProperty = new CssProperty<View, number>({
  name: 'borderTopLeftRadius',
  cssName: 'border-top-left-radius',
  defaultValue: 0,
  valueConverter: parseStrictEdgeNumber,
  valueChanged: (target) => target._syncBackgroundInternal?.(SAB_BG_PART_BORDER_RADIUS),
});

export const borderTopRightRadiusProperty = new CssProperty<View, number>({
  name: 'borderTopRightRadius',
  cssName: 'border-top-right-radius',
  defaultValue: 0,
  valueConverter: parseStrictEdgeNumber,
  valueChanged: (target) => target._syncBackgroundInternal?.(SAB_BG_PART_BORDER_RADIUS),
});

export const borderBottomRightRadiusProperty = new CssProperty<View, number>({
  name: 'borderBottomRightRadius',
  cssName: 'border-bottom-right-radius',
  defaultValue: 0,
  valueConverter: parseStrictEdgeNumber,
  valueChanged: (target) => target._syncBackgroundInternal?.(SAB_BG_PART_BORDER_RADIUS),
});

export const borderBottomLeftRadiusProperty = new CssProperty<View, number>({
  name: 'borderBottomLeftRadius',
  cssName: 'border-bottom-left-radius',
  defaultValue: 0,
  valueConverter: parseStrictEdgeNumber,
  valueChanged: (target) => target._syncBackgroundInternal?.(SAB_BG_PART_BORDER_RADIUS),
});

export const borderRadiusProperty = new ShorthandProperty<View, string | number>({
  name: 'borderRadius',
  cssName: 'border-radius',
  subProperties: [
    borderTopLeftRadiusProperty,
    borderTopRightRadiusProperty,
    borderBottomRightRadiusProperty,
    borderBottomLeftRadiusProperty,
  ],
  fastApply(target, value, origin) {
    if (typeof value === 'number') {
      const n = parseStrictEdgeNumber(value);
      if (origin === 'css') {
        borderTopLeftRadiusProperty.setCssValue(target, n);
        borderTopRightRadiusProperty.setCssValue(target, n);
        borderBottomRightRadiusProperty.setCssValue(target, n);
        borderBottomLeftRadiusProperty.setCssValue(target, n);
      } else {
        borderTopLeftRadiusProperty._setFromShorthand(target, n, origin);
        borderTopRightRadiusProperty._setFromShorthand(target, n, origin);
        borderBottomRightRadiusProperty._setFromShorthand(target, n, origin);
        borderBottomLeftRadiusProperty._setFromShorthand(target, n, origin);
      }
      return true;
    }
    return false;
  },
  getter(this: View): string | number {
    if (
      this.borderTopLeftRadius === this.borderTopRightRadius &&
      this.borderTopLeftRadius === this.borderBottomRightRadius &&
      this.borderTopLeftRadius === this.borderBottomLeftRadius
    ) {
      return this.borderTopLeftRadius;
    }
    return `${this.borderTopLeftRadius} ${this.borderTopRightRadius} ${this.borderBottomRightRadius} ${this.borderBottomLeftRadius}`;
  },
  converter(value: string | number) {
    if (typeof value === 'number') {
      const n = parseStrictEdgeNumber(value);
      return [
        [borderTopLeftRadiusProperty, n],
        [borderTopRightRadiusProperty, n],
        [borderBottomRightRadiusProperty, n],
        [borderBottomLeftRadiusProperty, n],
      ];
    }
    const parts = String(value).trim().split(/[\s,]+/).filter(Boolean).map(parseStrictEdgeNumber);
    if (parts.length === 0) {
      throw new Error(`Invalid border-radius value: ${value}`);
    }
    const [tl, tr, br, bl] =
      parts.length === 1
        ? [parts[0]!, parts[0]!, parts[0]!, parts[0]!]
        : parts.length === 2
          ? [parts[0]!, parts[1]!, parts[0]!, parts[1]!]
          : parts.length === 3
            ? [parts[0]!, parts[1]!, parts[2]!, parts[1]!]
            : [parts[0]!, parts[1]!, parts[2]!, parts[3]!];
    return [
      [borderTopLeftRadiusProperty, tl],
      [borderTopRightRadiusProperty, tr],
      [borderBottomRightRadiusProperty, br],
      [borderBottomLeftRadiusProperty, bl],
    ];
  },
});
