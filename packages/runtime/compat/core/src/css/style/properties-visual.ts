/**
 * Visual, color, background, gradient, alignment, transform, and container
 * property accessors installed on `Style.prototype`.
 */

import { CoreTypes } from '../../core-types.js';
import { unsetValue, type UnsetValue } from '../../properties.js';
import { transformConverter } from '../keyframe-animation.js';
import { LinearGradient } from '../linear-gradient.js';
import { splitColorShorthand, type CssColorLike } from './color.js';
import { isCssWideKeyword, toNumericDip, valuesEqual } from './converters.js';
import type { BackgroundInternal, StyleInternalHost } from './types.js';

export interface StyleVisualProperties {
  get color(): CssColorLike | undefined;
  set color(value: CssColorLike | string | UnsetValue | undefined);

  get backgroundColor(): CssColorLike | undefined;
  set backgroundColor(value: CssColorLike | string | UnsetValue | undefined);

  get tintColor(): CssColorLike | undefined;
  set tintColor(value: CssColorLike | string | UnsetValue | undefined);

  get placeholderColor(): CssColorLike | undefined;
  set placeholderColor(value: CssColorLike | string | UnsetValue | undefined);

  get borderTopColor(): CssColorLike | undefined;
  set borderTopColor(value: CssColorLike | string | UnsetValue | undefined);

  get borderRightColor(): CssColorLike | undefined;
  set borderRightColor(value: CssColorLike | string | UnsetValue | undefined);

  get borderBottomColor(): CssColorLike | undefined;
  set borderBottomColor(value: CssColorLike | string | UnsetValue | undefined);

  get borderLeftColor(): CssColorLike | undefined;
  set borderLeftColor(value: CssColorLike | string | UnsetValue | undefined);

  get borderColor(): CssColorLike | string | undefined;
  set borderColor(value: CssColorLike | string | UnsetValue | undefined);

  get tabTextColor(): CssColorLike | undefined;
  set tabTextColor(value: CssColorLike | string | UnsetValue | undefined);

  get tabBackgroundColor(): CssColorLike | undefined;
  set tabBackgroundColor(value: CssColorLike | string | UnsetValue | undefined);

  get selectedTabTextColor(): CssColorLike | undefined;
  set selectedTabTextColor(value: CssColorLike | string | UnsetValue | undefined);

  get androidSelectedTabHighlightColor(): CssColorLike | undefined;
  set androidSelectedTabHighlightColor(value: CssColorLike | string | UnsetValue | undefined);

  get separatorColor(): CssColorLike | undefined;
  set separatorColor(value: CssColorLike | string | UnsetValue | undefined);

  get selectedBackgroundColor(): CssColorLike | undefined;
  set selectedBackgroundColor(value: CssColorLike | string | UnsetValue | undefined);

  get selectedTextColor(): CssColorLike | undefined;
  set selectedTextColor(value: CssColorLike | string | UnsetValue | undefined);

  get androidStatusBarBackground(): CssColorLike | undefined;
  set androidStatusBarBackground(value: CssColorLike | string | UnsetValue | undefined);

  get background(): string;
  set background(value: string | UnsetValue | undefined);

  get backgroundImage(): string | LinearGradient | undefined;
  set backgroundImage(value: string | LinearGradient | UnsetValue | undefined);

  get linearGradient(): LinearGradient | undefined;
  set linearGradient(value: LinearGradient | string | UnsetValue | undefined);

  get backgroundRepeat(): CoreTypes.BackgroundRepeatType;
  set backgroundRepeat(value: CoreTypes.BackgroundRepeatType | UnsetValue | undefined);

  get backgroundSize(): string;
  set backgroundSize(value: string | UnsetValue | undefined);

  get backgroundPosition(): string;
  set backgroundPosition(value: string | UnsetValue | undefined);

  readonly backgroundInternal: BackgroundInternal;

  get opacity(): number;
  set opacity(value: number | string | UnsetValue | undefined);

  get visibility(): CoreTypes.VisibilityType;
  set visibility(value: CoreTypes.VisibilityType | string | UnsetValue | undefined);

  get horizontalAlignment(): CoreTypes.HorizontalAlignmentType;
  set horizontalAlignment(value: CoreTypes.HorizontalAlignmentType | string | UnsetValue | undefined);

  get verticalAlignment(): CoreTypes.VerticalAlignmentType;
  set verticalAlignment(value: CoreTypes.VerticalAlignmentType | string | UnsetValue | undefined);

  get zIndex(): number;
  set zIndex(value: number | string | UnsetValue | undefined);

  get clipPath(): string | undefined;
  set clipPath(value: string | UnsetValue | undefined);

  get boxShadow(): string | undefined;
  set boxShadow(value: string | UnsetValue | undefined);

  get direction(): CoreTypes.LayoutDirectionType | undefined;
  set direction(value: CoreTypes.LayoutDirectionType | UnsetValue | undefined);

  get cornerShape(): CoreTypes.CornerShapeType | undefined;
  set cornerShape(value: CoreTypes.CornerShapeType | string | UnsetValue | undefined);

  get iosCornerShape(): CoreTypes.IosCornerShapeType | undefined;
  set iosCornerShape(value: CoreTypes.IosCornerShapeType | string | UnsetValue | undefined);

  get rotate(): number;
  set rotate(value: number | string | UnsetValue | undefined);

  get rotateX(): number;
  set rotateX(value: number | string | UnsetValue | undefined);

  get rotateY(): number;
  set rotateY(value: number | string | UnsetValue | undefined);

  get scaleX(): number;
  set scaleX(value: number | string | UnsetValue | undefined);

  get scaleY(): number;
  set scaleY(value: number | string | UnsetValue | undefined);

  get translateX(): number;
  set translateX(value: number | string | UnsetValue | undefined);

  get translateY(): number;
  set translateY(value: number | string | UnsetValue | undefined);

  get transform(): string;
  set transform(value: string | UnsetValue | undefined);

  get statusBarStyle(): 'light' | 'dark' | undefined;
  set statusBarStyle(value: 'light' | 'dark' | UnsetValue | undefined);

  get containerType(): string;
  set containerType(value: string | UnsetValue | undefined);

  get containerName(): string;
  set containerName(value: string | UnsetValue | undefined);

  get content(): string | undefined;
  set content(value: string | UnsetValue | undefined);
}

type VisualHost = StyleInternalHost & StyleVisualProperties;

function defineAccessor<G, S>(
  proto: object,
  name: string,
  get: (this: VisualHost) => G,
  set?: (this: VisualHost, value: S) => void,
): void {
  Object.defineProperty(proto, name, {
    configurable: true,
    enumerable: false,
    get,
    ...(set ? { set } : {}),
  });
}

const COLOR_PROPS: ReadonlyArray<readonly [string, string]> = [
  ['color', 'color'],
  ['backgroundColor', 'background-color'],
  ['tintColor', 'tint-color'],
  ['placeholderColor', 'placeholder-color'],
  ['borderTopColor', 'border-top-color'],
  ['borderRightColor', 'border-right-color'],
  ['borderBottomColor', 'border-bottom-color'],
  ['borderLeftColor', 'border-left-color'],
  ['tabTextColor', 'tab-text-color'],
  ['tabBackgroundColor', 'tab-background-color'],
  ['selectedTabTextColor', 'selected-tab-text-color'],
  ['androidSelectedTabHighlightColor', 'android-selected-tab-highlight-color'],
  ['separatorColor', 'separator-color'],
  ['selectedBackgroundColor', 'selected-background-color'],
  ['selectedTextColor', 'selected-text-color'],
  ['androidStatusBarBackground', 'android-status-bar-background'],
];

function defineSimpleProp<T>(
  proto: object,
  propName: string,
  cssName: string,
  fallback?: T,
  stringify = false,
): void {
  const read = (host: VisualHost): T => {
    const raw = host._getViewProp(propName);
    if (stringify) {
      return String(raw ?? fallback ?? '') as T;
    }
    return (raw ?? fallback) as T;
  };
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

function defineParsedProp<T>(
  proto: object,
  propName: string,
  cssName: string,
  fallback: T,
  parse: (value: unknown) => unknown,
): void {
  const read = (host: VisualHost): T => (host._getViewProp(propName) ?? fallback) as T;
  defineAccessor<T, unknown>(
    proto,
    propName,
    function () {
      return read(this);
    },
    function (value) {
      const oldVal = read(this);
      if (value === unsetValue || value === undefined || isCssWideKeyword(value)) {
        this._setViewProp(propName, cssName, value);
      } else {
        this._setViewProp(propName, cssName, parse(value));
      }
      this._notifyChange(propName, read(this), oldVal);
    },
  );
}

export function installVisualProperties(proto: object): void {
  for (const [propName, cssName] of COLOR_PROPS) {
    defineAccessor<CssColorLike | undefined, CssColorLike | string | UnsetValue | undefined>(
      proto,
      propName,
      function () {
        return this._readColor(propName);
      },
      function (value) {
        this._writeColor(propName, cssName, value);
      },
    );
  }

  defineAccessor<CssColorLike | string | undefined, CssColorLike | string | UnsetValue | undefined>(
    proto,
    'borderColor',
    function () {
      const t = this.borderTopColor;
      const r = this.borderRightColor;
      const b = this.borderBottomColor;
      const l = this.borderLeftColor;
      if (t === undefined && r === undefined && b === undefined && l === undefined) {
        return undefined;
      }
      if (valuesEqual(t, r) && valuesEqual(t, b) && valuesEqual(t, l)) {
        return t;
      }
      return `${t?.hex ?? ''} ${r?.hex ?? ''} ${b?.hex ?? ''} ${l?.hex ?? ''}`.trim();
    },
    function (value) {
      const oldVal = this.borderColor;
      if (value === unsetValue || value === undefined || isCssWideKeyword(value)) {
        if (!this._isReapplyingCssVars) this._clearVarExpr('borderColor');
        this._setViewProp('borderColor', 'border-color', value);
        this._notifyChange('borderColor', this.borderColor, oldVal);
        return;
      }
      const { resolved, unresolved } = this._resolveCssVarInput('borderColor', 'border-color', value);
      if (unresolved) {
        if (typeof value === 'string' && value.includes('var(')) {
          this._setViewProp('borderColor', 'border-color', value.trim());
        }
        return;
      }
      const [t, r, b, l] = splitColorShorthand(resolved as CssColorLike | string);
      this._batchViewUpdate(() => {
        this.borderTopColor = t;
        this.borderRightColor = r;
        this.borderBottomColor = b;
        this.borderLeftColor = l;
      });
      this._notifyChange('borderColor', this.borderColor, oldVal);
    },
  );

  defineSimpleProp<string>(proto, 'background', 'background', '', true);
  defineSimpleProp<string | LinearGradient | undefined>(
    proto,
    'backgroundImage',
    'background-image',
  );

  defineAccessor<LinearGradient | undefined, LinearGradient | string | UnsetValue | undefined>(
    proto,
    'linearGradient',
    function () {
      const img = this.backgroundImage;
      if (img instanceof LinearGradient) {
        return img;
      }
      if (typeof img === 'string' && /^\s*linear-gradient\(/i.test(img)) {
        try {
          return LinearGradient.parse(img);
        } catch {
          return undefined;
        }
      }
      return undefined;
    },
    function (value) {
      if (value === unsetValue || value === undefined) {
        this.backgroundImage = unsetValue;
        return;
      }
      this.backgroundImage = typeof value === 'string' ? LinearGradient.parse(value) : value;
    },
  );

  defineParsedProp<CoreTypes.BackgroundRepeatType>(
    proto,
    'backgroundRepeat',
    'background-repeat',
    'repeat',
    (v) => CoreTypes.BackgroundRepeat.parse(String(v)),
  );
  defineSimpleProp<string>(proto, 'backgroundSize', 'background-size', 'auto');
  defineSimpleProp<string>(proto, 'backgroundPosition', 'background-position', '');

  defineAccessor<BackgroundInternal, never>(proto, 'backgroundInternal', function () {
    const color = this.backgroundColor;
    const rawImage = this.backgroundImage;
    let image: string | LinearGradient | undefined = rawImage;
    if (typeof rawImage === 'string' && /^\s*linear-gradient\(/i.test(rawImage)) {
      try {
        image = LinearGradient.parse(rawImage);
      } catch {
        image = rawImage;
      }
    }
    const repeat = this.backgroundRepeat;
    const position = this.backgroundPosition;
    const size = this.backgroundSize;
    const borderTopColor = this.borderTopColor;
    const borderRightColor = this.borderRightColor;
    const borderBottomColor = this.borderBottomColor;
    const borderLeftColor = this.borderLeftColor;
    const borderTopWidth = toNumericDip(this._readLengthEdge('borderTopWidth'));
    const borderRightWidth = toNumericDip(this._readLengthEdge('borderRightWidth'));
    const borderBottomWidth = toNumericDip(this._readLengthEdge('borderBottomWidth'));
    const borderLeftWidth = toNumericDip(this._readLengthEdge('borderLeftWidth'));
    const borderTopLeftRadius = toNumericDip(this._readLengthEdge('borderTopLeftRadius'));
    const borderTopRightRadius = toNumericDip(this._readLengthEdge('borderTopRightRadius'));
    const borderBottomRightRadius = toNumericDip(this._readLengthEdge('borderBottomRightRadius'));
    const borderBottomLeftRadius = toNumericDip(this._readLengthEdge('borderBottomLeftRadius'));
    const clipPath = this.clipPath;

    return {
      color,
      image,
      repeat,
      position,
      size,
      borderTopColor,
      borderRightColor,
      borderBottomColor,
      borderLeftColor,
      borderTopWidth,
      borderRightWidth,
      borderBottomWidth,
      borderLeftWidth,
      borderTopLeftRadius,
      borderTopRightRadius,
      borderBottomRightRadius,
      borderBottomLeftRadius,
      clipPath,
      hasBorderColor(): boolean {
        return Boolean(borderTopColor || borderRightColor || borderBottomColor || borderLeftColor);
      },
      hasBorderWidth(): boolean {
        return (
          borderTopWidth > 0 ||
          borderRightWidth > 0 ||
          borderBottomWidth > 0 ||
          borderLeftWidth > 0
        );
      },
      hasBorderRadius(): boolean {
        return (
          borderTopLeftRadius > 0 ||
          borderTopRightRadius > 0 ||
          borderBottomRightRadius > 0 ||
          borderBottomLeftRadius > 0
        );
      },
      isEmpty(): boolean {
        return (
          !color &&
          !image &&
          !this.hasBorderColor() &&
          !this.hasBorderWidth() &&
          !this.hasBorderRadius() &&
          !clipPath
        );
      },
    };
  });

  defineAccessor<number, number | string | UnsetValue | undefined>(
    proto,
    'opacity',
    function () {
      return (this._getViewProp('opacity') ?? 1) as number;
    },
    function (value) {
      const oldVal = this.opacity;
      if (value === unsetValue || value === undefined || isCssWideKeyword(value)) {
        this._setViewProp('opacity', 'opacity', value);
      } else if (typeof value === 'string') {
        const n = Number.parseFloat(value.trim());
        if (!Number.isFinite(n)) {
          throw new Error(`Invalid opacity value: ${value}`);
        }
        this._setViewProp('opacity', 'opacity', n);
      } else {
        this._setViewProp('opacity', 'opacity', value);
      }
      this._notifyChange('opacity', this.opacity, oldVal);
    },
  );

  defineParsedProp<CoreTypes.VisibilityType>(
    proto,
    'visibility',
    'visibility',
    'visible',
    (v) => CoreTypes.Visibility.parse(String(v)),
  );
  defineParsedProp<CoreTypes.HorizontalAlignmentType>(
    proto,
    'horizontalAlignment',
    'horizontal-align',
    'stretch',
    (v) => CoreTypes.HorizontalAlignment.parse(String(v)),
  );
  defineParsedProp<CoreTypes.VerticalAlignmentType>(
    proto,
    'verticalAlignment',
    'vertical-align',
    'stretch',
    (v) => CoreTypes.VerticalAlignment.parse(String(v)),
  );
  defineSimpleProp<number>(proto, 'zIndex', 'z-index', 0);
  defineSimpleProp<string | undefined>(proto, 'clipPath', 'clip-path');
  defineSimpleProp<string | undefined>(proto, 'boxShadow', 'box-shadow');
  defineSimpleProp<CoreTypes.LayoutDirectionType | undefined>(proto, 'direction', 'direction');
  defineParsedProp<CoreTypes.CornerShapeType | undefined>(
    proto,
    'cornerShape',
    'corner-shape',
    undefined,
    (v) => CoreTypes.CornerShape.parse(String(v)),
  );
  defineParsedProp<CoreTypes.IosCornerShapeType | undefined>(
    proto,
    'iosCornerShape',
    '-ios-corner-shape',
    undefined,
    (v) => CoreTypes.IosCornerShape.parse(String(v)),
  );

  defineSimpleProp<number>(proto, 'rotate', 'rotate', 0);
  defineSimpleProp<number>(proto, 'rotateX', 'rotate-x', 0);
  defineSimpleProp<number>(proto, 'rotateY', 'rotate-y', 0);
  defineSimpleProp<number>(proto, 'scaleX', 'scale-x', 1);
  defineSimpleProp<number>(proto, 'scaleY', 'scale-y', 1);
  defineSimpleProp<number>(proto, 'translateX', 'translate-x', 0);
  defineSimpleProp<number>(proto, 'translateY', 'translate-y', 0);

  defineAccessor<string, string | UnsetValue | undefined>(
    proto,
    'transform',
    function () {
      return `translate(${this.translateX}, ${this.translateY}) scale(${this.scaleX}, ${this.scaleY}) rotate(${this.rotate})`;
    },
    function (value) {
      if (value === unsetValue || value === undefined || isCssWideKeyword(value)) {
        this.translateX = unsetValue;
        this.translateY = unsetValue;
        this.scaleX = unsetValue;
        this.scaleY = unsetValue;
        this.rotate = unsetValue;
        this.rotateX = unsetValue;
        this.rotateY = unsetValue;
        return;
      }
      const t = transformConverter(String(value));
      this.translateX = t.translate.x;
      this.translateY = t.translate.y;
      this.scaleX = t.scale.x;
      this.scaleY = t.scale.y;
      this.rotate = t.rotate.z;
      this.rotateX = t.rotate.x;
      this.rotateY = t.rotate.y;
    },
  );

  defineSimpleProp<'light' | 'dark' | undefined>(proto, 'statusBarStyle', 'status-bar-style');
  defineSimpleProp<string>(proto, 'containerType', 'container-type', 'normal', true);
  defineSimpleProp<string>(proto, 'containerName', 'container-name', 'none', true);
  defineSimpleProp<string | undefined>(proto, 'content', 'content');
}
