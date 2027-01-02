/**
 * Font and text styling property accessors installed on `Style.prototype`.
 */

import { CoreTypes } from '../../core-types.js';
import { unsetValue, type UnsetValue } from '../../properties.js';
import {
  Font,
  FontStyle,
  FontWeight,
  parseFont,
  type FontStyleType,
  type FontVariationSettingsType,
  type FontWeightType,
} from '../font.js';
import { isCssWideKeyword } from './converters.js';
import type { StyleInternalHost } from './types.js';

export interface StyleTextProperties {
  get fontSize(): number;
  set fontSize(value: number | string | UnsetValue | undefined);

  get fontFamily(): string | undefined;
  set fontFamily(value: string | UnsetValue | undefined);

  get fontWeight(): FontWeightType;
  set fontWeight(value: FontWeightType | number | string | UnsetValue | undefined);

  get fontStyle(): FontStyleType;
  set fontStyle(value: FontStyleType | string | UnsetValue | undefined);

  get fontVariationSettings(): FontVariationSettingsType[] | undefined;
  set fontVariationSettings(value: FontVariationSettingsType[] | UnsetValue | undefined);

  get font(): string;
  set font(value: string | UnsetValue | undefined);

  get fontInternal(): Font;
  set fontInternal(value: Font | UnsetValue | undefined);

  get textAlignment(): CoreTypes.TextAlignmentType | 'initial';
  set textAlignment(value: CoreTypes.TextAlignmentType | string | UnsetValue | undefined);

  get textDecoration(): CoreTypes.TextDecorationType;
  set textDecoration(value: CoreTypes.TextDecorationType | string | UnsetValue | undefined);

  get textTransform(): CoreTypes.TextTransformType;
  set textTransform(value: CoreTypes.TextTransformType | string | UnsetValue | undefined);

  get whiteSpace(): CoreTypes.WhiteSpaceType;
  set whiteSpace(value: CoreTypes.WhiteSpaceType | string | UnsetValue | undefined);

  get textOverflow(): CoreTypes.TextOverflowType;
  set textOverflow(value: CoreTypes.TextOverflowType | string | UnsetValue | undefined);

  get letterSpacing(): number;
  set letterSpacing(value: number | string | UnsetValue | undefined);

  get lineHeight(): number;
  set lineHeight(value: number | string | UnsetValue | undefined);

  get maxLines(): number;
  set maxLines(value: number | string | UnsetValue | undefined);
}

type TextHost = StyleInternalHost & StyleTextProperties;

function defineAccessor<G, S>(
  proto: object,
  name: string,
  get: (this: TextHost) => G,
  set: (this: TextHost, value: S) => void,
): void {
  Object.defineProperty(proto, name, {
    configurable: true,
    enumerable: false,
    get,
    set,
  });
}

function defineSimpleTextProp<T>(
  proto: object,
  propName: string,
  cssName: string,
  fallback?: T,
): void {
  const read = (host: TextHost): T => (host._getViewProp(propName) ?? fallback) as T;
  defineAccessor<T, unknown>(
    proto,
    propName,
    function () {
      return read(this);
    },
    function (value) {
      const oldVal = read(this);
      this._setViewProp(propName, cssName, value);
      this._notifyChange(propName, read(this), oldVal);
    },
  );
}

export function installTextProperties(proto: object): void {
  defineAccessor<number, number | string | UnsetValue | undefined>(
    proto,
    'fontSize',
    function () {
      return this._getViewProp('fontSize') as number;
    },
    function (value) {
      const oldVal = this.fontSize;
      if (value === unsetValue || value === undefined || isCssWideKeyword(value)) {
        if (!this._isReapplyingCssVars) this._clearVarExpr('fontSize');
        this._setViewProp('fontSize', 'font-size', value);
      } else {
        const { resolved, unresolved } = this._resolveCssVarInput('fontSize', 'font-size', value);
        if (unresolved) return;
        if (typeof resolved === 'string') {
          const n = Number.parseFloat(resolved.trim().replace(/(dip|px|dp|pt)$/, ''));
          if (!Number.isFinite(n)) {
            throw new Error(`Invalid font-size value: ${resolved}`);
          }
          this._setViewProp('fontSize', 'font-size', n);
        } else {
          this._setViewProp('fontSize', 'font-size', resolved);
        }
      }
      this._notifyChange('fontSize', this.fontSize, oldVal);
    },
  );

  defineSimpleTextProp<string | undefined>(proto, 'fontFamily', 'font-family');

  defineAccessor<FontWeightType, FontWeightType | number | string | UnsetValue | undefined>(
    proto,
    'fontWeight',
    function () {
      return (this._getViewProp('fontWeight') ?? FontWeight.NORMAL) as FontWeightType;
    },
    function (value) {
      const oldVal = this.fontWeight;
      if (value === unsetValue || value === undefined || isCssWideKeyword(value)) {
        this._setViewProp('fontWeight', 'font-weight', value);
      } else {
        const parsed = FontWeight.parse(value);
        this._setViewProp('fontWeight', 'font-weight', parsed);
      }
      this._notifyChange('fontWeight', this.fontWeight, oldVal);
    },
  );

  defineAccessor<FontStyleType, FontStyleType | string | UnsetValue | undefined>(
    proto,
    'fontStyle',
    function () {
      return (this._getViewProp('fontStyle') ?? FontStyle.NORMAL) as FontStyleType;
    },
    function (value) {
      const oldVal = this.fontStyle;
      if (value === unsetValue || value === undefined || isCssWideKeyword(value)) {
        this._setViewProp('fontStyle', 'font-style', value);
      } else {
        const parsed = FontStyle.parse(value);
        this._setViewProp('fontStyle', 'font-style', parsed);
      }
      this._notifyChange('fontStyle', this.fontStyle, oldVal);
    },
  );

  defineSimpleTextProp<FontVariationSettingsType[] | undefined>(
    proto,
    'fontVariationSettings',
    'font-variation-settings',
  );

  defineAccessor<string, string | UnsetValue | undefined>(
    proto,
    'font',
    function () {
      return `${this.fontStyle} ${this.fontWeight} ${this.fontSize} ${this.fontFamily ?? ''}`.trim();
    },
    function (value) {
      const oldVal = this.font;
      if (value === unsetValue || value === undefined || isCssWideKeyword(value)) {
        this._setViewProp('font', 'font', value);
        this._notifyChange('font', this.font, oldVal);
        return;
      }
      const parsed = parseFont(String(value));
      this._batchViewUpdate(() => {
        if (parsed.fontSize !== undefined) {
          const sizeNum = Number.parseFloat(parsed.fontSize.replace(/(dip|px|dp|pt)$/, ''));
          if (!Number.isFinite(sizeNum)) {
            throw new Error(`Invalid font value: ${value}`);
          }
          this.fontSize = sizeNum;
        }
        if (parsed.fontFamily !== undefined) {
          this.fontFamily = parsed.fontFamily;
        }
        if (parsed.fontStyle !== undefined) {
          this.fontStyle = parsed.fontStyle;
        }
        if (parsed.fontWeight !== undefined) {
          this.fontWeight = parsed.fontWeight;
        }
      });
      this._notifyChange('font', this.font, oldVal);
    },
  );

  defineAccessor<Font, Font | UnsetValue | undefined>(
    proto,
    'fontInternal',
    function () {
      let f = Font.default;
      if (this.fontFamily !== undefined) {
        f = f.withFontFamily(this.fontFamily);
      }
      if (this.fontSize !== undefined) {
        f = f.withFontSize(this.fontSize);
      }
      if (this.fontStyle !== undefined) {
        f = f.withFontStyle(this.fontStyle);
      }
      if (this.fontWeight !== undefined) {
        f = f.withFontWeight(this.fontWeight);
      }
      if (this.fontVariationSettings !== undefined) {
        f = f.withFontVariationSettings(this.fontVariationSettings);
      }
      return f;
    },
    function (value) {
      const oldVal = this.fontInternal;
      if (value === unsetValue || value === undefined) {
        this.fontFamily = unsetValue;
        this.fontSize = unsetValue;
        this.fontStyle = unsetValue;
        this.fontWeight = unsetValue;
      } else {
        this.fontFamily = value.fontFamily;
        this.fontSize = value.fontSize;
        this.fontStyle = value.fontStyle;
        this.fontWeight = value.fontWeight;
      }
      this._notifyChange('fontInternal', this.fontInternal, oldVal);
    },
  );

  defineAccessor<
    CoreTypes.TextAlignmentType | 'initial',
    CoreTypes.TextAlignmentType | string | UnsetValue | undefined
  >(
    proto,
    'textAlignment',
    function () {
      return (this._getViewProp('textAlignment') ?? 'initial') as
        | CoreTypes.TextAlignmentType
        | 'initial';
    },
    function (value) {
      const oldVal = this.textAlignment;
      if (value === unsetValue || value === undefined || isCssWideKeyword(value)) {
        this._setViewProp('textAlignment', 'text-align', value);
      } else {
        const parsed = CoreTypes.TextAlignment.parse(value);
        this._setViewProp('textAlignment', 'text-align', parsed);
      }
      this._notifyChange('textAlignment', this.textAlignment, oldVal);
    },
  );

  defineSimpleTextProp<CoreTypes.TextDecorationType>(
    proto,
    'textDecoration',
    'text-decoration',
    'none',
  );
  defineSimpleTextProp<CoreTypes.TextTransformType>(
    proto,
    'textTransform',
    'text-transform',
    'none',
  );
  defineSimpleTextProp<CoreTypes.WhiteSpaceType>(proto, 'whiteSpace', 'white-space', 'normal');
  defineSimpleTextProp<CoreTypes.TextOverflowType>(proto, 'textOverflow', 'text-overflow', 'clip');
  defineSimpleTextProp<number>(proto, 'letterSpacing', 'letter-spacing', 0);
  defineSimpleTextProp<number>(proto, 'lineHeight', 'line-height', 0);
  defineSimpleTextProp<number>(proto, 'maxLines', 'max-lines', 0);
}
