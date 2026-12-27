/**
 * `@nativescript/core`-compatible `CoreTypes`, `Enums`, `CubicBezierAnimationCurve`,
 * `Length`, `FixedLength`, and `PercentLength` utilities.
 *
 * Zero MasonKit dependency; works identically headlessly in Node/Vitest and on Android.
 */

export function makeValidator<T>(...values: T[]): (value: unknown) => value is T {
  return function (value: unknown): value is T {
    return values.indexOf(value as T) !== -1;
  };
}

export function makeParser<T>(
  isValid: (value: unknown) => boolean,
  allowNumbers = false,
): (value: unknown) => T {
  return (value: unknown): T => {
    const lower = typeof value === 'string' ? value.toLowerCase() : value;
    if (isValid(value)) {
      return value as T;
    }
    if (isValid(lower)) {
      return lower as T;
    }
    if (allowNumbers && value !== '' && value !== null && value !== undefined) {
      const convNumber = Number(value);
      if (!Number.isNaN(convNumber)) {
        return value as T;
      }
    }
    throw new Error('Invalid value: ' + String(value));
  };
}

/**
 * Defines a custom animation timing curve using a cubic-bezier control point pair.
 */
export class CubicBezierAnimationCurve {
  public x1: number;
  public y1: number;
  public x2: number;
  public y2: number;

  constructor(x1: number, y1: number, x2: number, y2: number) {
    this.x1 = x1;
    this.y1 = y1;
    this.x2 = x2;
    this.y2 = y2;
  }
}

export namespace CoreTypes {
  export type CSSWideKeywords = 'initial' | 'inherit' | 'unset' | 'revert';

  /** Denotes a length number in device-independent pixel units. */
  export type dip = number;

  /** Denotes a length number in physical device pixels. */
  export type px = number;

  /** Denotes a normalized percent number (`50%` => `0.5`, `100%` => `1`). */
  export type percent = number;

  export type LengthDipUnit = { readonly unit: 'dip'; readonly value: dip };
  export type LengthPxUnit = { readonly unit: 'px'; readonly value: px };
  export type LengthPercentUnit = { readonly unit: '%'; readonly value: percent };

  export type FixedLengthType =
    | dip
    | LengthDipUnit
    | LengthPxUnit
    | `${number}dip`
    | `${number}px`
    | CSSWideKeywords;
  export type LengthType = 'auto' | FixedLengthType;
  export type PercentLengthType = 'auto' | FixedLengthType | LengthPercentUnit | `${number}%`;

  export const zeroLength: LengthPxUnit = {
    value: 0,
    unit: 'px',
  };

  export type KeyboardInputType =
    | 'datetime'
    | 'phone'
    | 'number'
    | 'decimal'
    | 'url'
    | 'email'
    | 'integer';
  export namespace KeyboardType {
    export const datetime: KeyboardInputType = 'datetime';
    export const phone: KeyboardInputType = 'phone';
    export const number: KeyboardInputType = 'number';
    export const decimal: KeyboardInputType = 'decimal';
    export const url: KeyboardInputType = 'url';
    export const email: KeyboardInputType = 'email';
    export const integer: KeyboardInputType = 'integer';
  }

  export type AutofillTypeValue =
    | 'username'
    | 'password'
    | 'newUsername'
    | 'newPassword'
    | 'oneTimeCode'
    | 'none'
    | string;
  export namespace AutofillType {
    export const username = 'username';
    export const password = 'password';
    export const newUsername = 'newUsername';
    export const newPassword = 'newPassword';
    export const oneTimeCode = 'oneTimeCode';
    export const none = 'none';
  }

  export type ReturnKeyButtonType = 'done' | 'next' | 'go' | 'search' | 'send';
  export namespace ReturnKeyType {
    export const done: ReturnKeyButtonType = 'done';
    export const next: ReturnKeyButtonType = 'next';
    export const go: ReturnKeyButtonType = 'go';
    export const search: ReturnKeyButtonType = 'search';
    export const send: ReturnKeyButtonType = 'send';
  }

  export type TextAlignmentType = 'left' | 'center' | 'right' | 'justify' | 'start' | 'end' | CSSWideKeywords;
  export namespace TextAlignment {
    export const left = 'left';
    export const center = 'center';
    export const right = 'right';
    export const justify = 'justify';
    export const start = 'start';
    export const end = 'end';
    export const isValid = makeValidator<TextAlignmentType>(left, center, right, justify, start, end);
    export const parse = makeParser<TextAlignmentType>(isValid);
  }
}

export function getPhysicalTextAlignment(
  value: CoreTypes.TextAlignmentType | string,
  direction: CoreTypes.LayoutDirectionType | string,
): CoreTypes.TextAlignmentType {
  const normalizedValue = typeof value === 'string' ? value.trim().toLowerCase() : String(value);
  const isRtl =
    typeof direction === 'string' && direction.trim().toLowerCase() === CoreTypes.LayoutDirection.rtl;
  switch (normalizedValue) {
    case CoreTypes.TextAlignment.start:
      return isRtl ? CoreTypes.TextAlignment.right : CoreTypes.TextAlignment.left;
    case CoreTypes.TextAlignment.end:
      return isRtl ? CoreTypes.TextAlignment.left : CoreTypes.TextAlignment.right;
    default:
      return normalizedValue as CoreTypes.TextAlignmentType;
  }
}

export namespace CoreTypes {

  export type TextDecorationType =
    | 'none'
    | 'underline'
    | 'line-through'
    | 'underline line-through'
    | CSSWideKeywords;
  export namespace TextDecoration {
    export const none = 'none';
    export const underline = 'underline';
    export const lineThrough = 'line-through';
  }

  export type TextTransformType =
    | 'none'
    | 'capitalize'
    | 'uppercase'
    | 'lowercase'
    | CSSWideKeywords;
  export namespace TextTransform {
    export const none = 'none';
    export const capitalize = 'capitalize';
    export const uppercase = 'uppercase';
    export const lowercase = 'lowercase';
  }

  export type WhiteSpaceType = 'normal' | 'nowrap' | 'wrap' | CSSWideKeywords;
  export namespace WhiteSpace {
    export const normal = 'normal';
    export const nowrap = 'nowrap';
    export const wrap = 'wrap';
  }

  export type TextOverflowType = 'clip' | 'ellipsis' | CSSWideKeywords;
  export namespace TextOverflow {
    export const clip = 'clip';
    export const ellipsis = 'ellipsis';
  }

  export type MaxLinesType = number;

  export type OrientationType = 'horizontal' | 'vertical';
  export namespace Orientation {
    export const horizontal: OrientationType = 'horizontal';
    export const vertical: OrientationType = 'vertical';
  }

  export type DeviceOrientationType = 'portrait' | 'landscape' | 'unknown';
  export namespace DeviceOrientation {
    export const portrait: DeviceOrientationType = 'portrait';
    export const landscape: DeviceOrientationType = 'landscape';
    export const unknown: DeviceOrientationType = 'unknown';
  }

  export type HorizontalAlignmentType =
    | 'start'
    | 'left'
    | 'center'
    | 'right'
    | 'end'
    | 'stretch'
    | CSSWideKeywords;
  export namespace HorizontalAlignment {
    export const start = 'start';
    export const left = 'left';
    export const center = 'center';
    export const right = 'right';
    export const end = 'end';
    export const stretch = 'stretch';
    export const isValid = makeValidator<HorizontalAlignmentType>(
      start,
      left,
      center,
      right,
      end,
      stretch,
    );
    export const parse = makeParser<HorizontalAlignmentType>(isValid);
  }

  export type VerticalAlignmentType = 'top' | 'middle' | 'bottom' | 'stretch' | CSSWideKeywords;
  export namespace VerticalAlignment {
    export const top = 'top';
    export const middle = 'middle';
    export const bottom = 'bottom';
    export const stretch = 'stretch';
    export const isValid = makeValidator<VerticalAlignmentType>(top, middle, bottom, stretch);
    const parseStrict = makeParser<VerticalAlignmentType>(isValid);
    export const parse = (value: string): VerticalAlignmentType =>
      typeof value === 'string' && value.toLowerCase() === 'center' ? middle : parseStrict(value);
  }

  export type VerticalAlignmentTextType =
    | VerticalAlignmentType
    | 'text-top'
    | 'text-bottom'
    | 'sup'
    | 'sub'
    | 'baseline';
  export namespace VerticalAlignmentText {
    export const top = 'top';
    export const middle = 'middle';
    export const bottom = 'bottom';
    export const stretch = 'stretch';
    export const texttop = 'text-top';
    export const textbottom = 'text-bottom';
    export const sup = 'sup';
    export const sub = 'sub';
    export const baseline = 'baseline';
    export const isValid = makeValidator<VerticalAlignmentTextType>(
      top,
      middle,
      bottom,
      stretch,
      texttop,
      textbottom,
      sup,
      sub,
      baseline,
    );
    const parseStrict = makeParser<VerticalAlignmentTextType>(isValid);
    export const parse = (value: string): VerticalAlignmentTextType =>
      typeof value === 'string' && value.toLowerCase() === 'center' ? middle : parseStrict(value);
  }

  export type ImageStretchType = 'none' | 'aspectFill' | 'aspectFit' | 'fill';
  export namespace ImageStretch {
    export const none: ImageStretchType = 'none';
    export const aspectFill: ImageStretchType = 'aspectFill';
    export const aspectFit: ImageStretchType = 'aspectFit';
    export const fill: ImageStretchType = 'fill';
  }

  /** Alias for `CoreTypes.ImageStretch`. */
  export const Stretch = ImageStretch;

  export type VisibilityType = 'visible' | 'hidden' | 'collapse' | 'collapsed' | CSSWideKeywords;
  export namespace Visibility {
    export const visible: VisibilityType = 'visible';
    export const collapse: VisibilityType = 'collapse';
    export const collapsed: VisibilityType = 'collapsed';
    export const hidden: VisibilityType = 'hidden';
    export const isValid = makeValidator<VisibilityType>(visible, hidden, collapse);
    const parseStrict = makeParser<VisibilityType>(isValid);
    export const parse = (value: string): VisibilityType =>
      typeof value === 'string' && value.toLowerCase() === 'collapsed'
        ? collapse
        : parseStrict(value);
  }

  export namespace FontAttributes {
    export const Normal = 0;
    export const Bold = 1;
    export const Italic = 1 << 1;
  }

  export namespace DeviceType {
    export const Phone: string = 'Phone';
    export const Tablet: string = 'Tablet';
  }

  export type UpdateTextTriggerType = 'focusLost' | 'textChanged';
  export namespace UpdateTextTrigger {
    export const focusLost: UpdateTextTriggerType = 'focusLost';
    export const textChanged: UpdateTextTriggerType = 'textChanged';
  }

  export namespace Accuracy {
    export const any = 300;
    export const high = 3;
  }

  export type DockType = 'left' | 'top' | 'right' | 'bottom';
  export namespace Dock {
    export const left: DockType = 'left';
    export const top: DockType = 'top';
    export const right: DockType = 'right';
    export const bottom: DockType = 'bottom';
  }

  export type AutocapitalizationInputType = 'none' | 'words' | 'sentences' | 'allcharacters';
  export namespace AutocapitalizationType {
    export const none: AutocapitalizationInputType = 'none';
    export const words: AutocapitalizationInputType = 'words';
    export const sentences: AutocapitalizationInputType = 'sentences';
    export const allCharacters: AutocapitalizationInputType = 'allcharacters';
  }

  export namespace NavigationBarVisibility {
    export const auto: string = 'auto';
    export const never: string = 'never';
    export const always: string = 'always';
  }

  export namespace AndroidActionBarIconVisibility {
    export const auto: string = 'auto';
    export const never: string = 'never';
    export const always: string = 'always';
  }

  export namespace AndroidActionItemPosition {
    export const actionBar: string = 'actionBar';
    export const actionBarIfRoom: string = 'actionBarIfRoom';
    export const popup: string = 'popup';
  }

  export namespace IOSActionItemPosition {
    export const left: string = 'left';
    export const right: string = 'right';
  }

  export namespace ImageFormat {
    export const png: string = 'png';
    export const jpeg: string = 'jpeg';
    export const jpg: string = 'jpg';
  }

  export namespace FontStyle {
    export const normal: string = 'normal';
    export const italic: string = 'italic';
  }

  export namespace FontWeight {
    export const thin: string = '100';
    export const extraLight: string = '200';
    export const light: string = '300';
    export const normal: string = 'normal';
    export const medium: string = '500';
    export const semiBold: string = '600';
    export const bold: string = 'bold';
    export const extraBold: string = '800';
    export const black: string = '900';
  }

  export type BackgroundRepeatType =
    | 'repeat'
    | 'repeat-x'
    | 'repeat-y'
    | 'no-repeat'
    | CSSWideKeywords;
  export namespace BackgroundRepeat {
    export const repeat: BackgroundRepeatType = 'repeat';
    export const repeatX: BackgroundRepeatType = 'repeat-x';
    export const repeatY: BackgroundRepeatType = 'repeat-y';
    export const noRepeat: BackgroundRepeatType = 'no-repeat';
    export const isValid = makeValidator<BackgroundRepeatType>(repeat, repeatX, repeatY, noRepeat);
    export const parse = makeParser<BackgroundRepeatType>(isValid);
  }

  export type CornerShapeKeyword = 'round' | 'squircle' | 'scoop' | 'bevel' | 'notch' | 'square';
  export type CornerShapeType =
    | CornerShapeKeyword
    | `superellipse(${string})`
    | (string & {});

  const CORNER_SHAPE_KEYWORDS = new Set<string>([
    'round',
    'squircle',
    'scoop',
    'bevel',
    'notch',
    'square',
  ]);

  const SUPERELLIPSE_RE = /^superellipse\(\s*([+-]?(?:\d+(?:\.\d+)?|\.\d+)|[+-]?infinity)\s*\)$/i;

  function normalizeSingleCornerShapeToken(token: string): string | null {
    const trimmed = token.trim().toLowerCase();
    if (!trimmed) {
      return null;
    }
    if (CORNER_SHAPE_KEYWORDS.has(trimmed)) {
      return trimmed;
    }
    const seMatch = SUPERELLIPSE_RE.exec(trimmed);
    if (!seMatch) {
      return null;
    }
    const rawArg = seMatch[1]!.toLowerCase();
    if (rawArg === 'infinity' || rawArg === '+infinity') {
      return 'superellipse(infinity)';
    }
    if (rawArg === '-infinity') {
      return 'superellipse(-infinity)';
    }
    const num = Number.parseFloat(rawArg);
    if (!Number.isFinite(num)) {
      return null;
    }
    const normalizedNum = Object.is(num, -0) ? '0' : String(num);
    return `superellipse(${normalizedNum})`;
  }

  function splitCornerShapeTokens(raw: string): string[] {
    const tokens: string[] = [];
    let current = '';
    let depth = 0;
    for (let i = 0; i < raw.length; i++) {
      const ch = raw[i]!;
      if (ch === '(') {
        depth++;
        current += ch;
      } else if (ch === ')') {
        if (depth === 0) return [];
        depth--;
        current += ch;
      } else if (depth === 0 && /\s/.test(ch)) {
        if (current) {
          tokens.push(current);
          current = '';
        }
      } else {
        current += ch;
      }
    }
    if (depth !== 0) {
      return [];
    }
    if (current) {
      tokens.push(current);
    }
    return tokens;
  }

  export namespace CornerShape {
    export const round: CornerShapeKeyword = 'round';
    export const squircle: CornerShapeKeyword = 'squircle';
    export const scoop: CornerShapeKeyword = 'scoop';
    export const bevel: CornerShapeKeyword = 'bevel';
    export const notch: CornerShapeKeyword = 'notch';
    export const square: CornerShapeKeyword = 'square';

    export function superellipse(value: number | 'infinity' | '-infinity'): CornerShapeType {
      if (value === 'infinity' || value === Number.POSITIVE_INFINITY) {
        return 'superellipse(infinity)';
      }
      if (value === '-infinity' || value === Number.NEGATIVE_INFINITY) {
        return 'superellipse(-infinity)';
      }
      if (typeof value !== 'number' || !Number.isFinite(value)) {
        throw new TypeError(`Invalid superellipse value: ${String(value)}`);
      }
      const normalized = Object.is(value, -0) ? '0' : String(value);
      return `superellipse(${normalized})`;
    }

    export function normalize(value: unknown): CornerShapeType | null {
      if (typeof value !== 'string') {
        return null;
      }
      const tokens = splitCornerShapeTokens(value.trim());
      if (tokens.length === 0 || tokens.length > 4) {
        return null;
      }
      const out: string[] = [];
      for (const token of tokens) {
        const norm = normalizeSingleCornerShapeToken(token);
        if (norm === null) {
          return null;
        }
        out.push(norm);
      }
      return out.join(' ') as CornerShapeType;
    }

    export function isValid(value: unknown): value is CornerShapeType {
      return normalize(value) !== null;
    }

    export function parse(value: string): CornerShapeType {
      const normalized = normalize(value);
      if (normalized === null) {
        throw new TypeError(`Invalid value: ${value}`);
      }
      return normalized;
    }
  }

  export type IosCornerShapeType = 'continuous' | 'circular';
  export namespace IosCornerShape {
    export const continuous: IosCornerShapeType = 'continuous';
    export const circular: IosCornerShapeType = 'circular';
    export function isValid(value: unknown): value is IosCornerShapeType {
      if (typeof value !== 'string') return false;
      const norm = value.trim().toLowerCase();
      return norm === continuous || norm === circular;
    }
    export function parse(value: string): IosCornerShapeType {
      if (typeof value === 'string') {
        const norm = value.trim().toLowerCase();
        if (norm === continuous || norm === circular) {
          return norm;
        }
      }
      throw new TypeError(`Invalid value: ${String(value)}`);
    }
  }

  export namespace AnimationCurve {
    export const ease = 'ease';
    export const easeIn = 'easeIn';
    export const easeOut = 'easeOut';
    export const easeInOut = 'easeInOut';
    export const linear = 'linear';
    export const spring = 'spring';
    export function cubicBezier(
      x1: number,
      y1: number,
      x2: number,
      y2: number,
    ): CubicBezierAnimationCurve {
      return new CubicBezierAnimationCurve(x1, y1, x2, y2);
    }
  }

  export namespace StatusBarStyle {
    export const light = 'light';
    export const dark = 'dark';
  }

  export namespace SystemAppearance {
    export const light = 'light';
    export const dark = 'dark';
  }

  export type LayoutDirectionType = 'ltr' | 'rtl';
  export namespace LayoutDirection {
    export const ltr: LayoutDirectionType = 'ltr';
    export const rtl: LayoutDirectionType = 'rtl';
  }

  export type ScrollEdgeEffectType = 'automatic' | 'soft' | 'hard' | 'none';
  export namespace ScrollEdgeEffect {
    export const automatic: ScrollEdgeEffectType = 'automatic';
    export const soft: ScrollEdgeEffectType = 'soft';
    export const hard: ScrollEdgeEffectType = 'hard';
    export const none: ScrollEdgeEffectType = 'none';
  }

  export type ScrollEdgeType = 'top' | 'bottom' | 'left' | 'right';
  export namespace ScrollEdge {
    export const top: ScrollEdgeType = 'top';
    export const bottom: ScrollEdgeType = 'bottom';
    export const left: ScrollEdgeType = 'left';
    export const right: ScrollEdgeType = 'right';
  }
}

export type dip = CoreTypes.dip;
export type px = CoreTypes.px;
export type percent = CoreTypes.percent;
export type LengthDipUnit = CoreTypes.LengthDipUnit;
export type LengthPxUnit = CoreTypes.LengthPxUnit;
export type LengthPercentUnit = CoreTypes.LengthPercentUnit;
export type LengthType = CoreTypes.LengthType;
export type PercentLengthType = CoreTypes.PercentLengthType;
export type HorizontalAlignment = CoreTypes.HorizontalAlignmentType;
export type VerticalAlignment = CoreTypes.VerticalAlignmentType;
export const AnimationCurve = CoreTypes.AnimationCurve;

export const Enums = {
  Accuracy: CoreTypes.Accuracy,
  AndroidActionBarIconVisibility: CoreTypes.AndroidActionBarIconVisibility,
  AndroidActionItemPosition: CoreTypes.AndroidActionItemPosition,
  AnimationCurve: CoreTypes.AnimationCurve,
  AutocapitalizationType: CoreTypes.AutocapitalizationType,
  BackgroundRepeat: CoreTypes.BackgroundRepeat,
  DeviceOrientation: CoreTypes.DeviceOrientation,
  DeviceType: CoreTypes.DeviceType,
  Dock: CoreTypes.Dock,
  FontAttributes: CoreTypes.FontAttributes,
  FontStyle: CoreTypes.FontStyle,
  FontWeight: CoreTypes.FontWeight,
  HorizontalAlignment: CoreTypes.HorizontalAlignment,
  IOSActionItemPosition: CoreTypes.IOSActionItemPosition,
  ImageFormat: CoreTypes.ImageFormat,
  KeyboardType: CoreTypes.KeyboardType,
  LayoutDirection: CoreTypes.LayoutDirection,
  NavigationBarVisibility: CoreTypes.NavigationBarVisibility,
  Orientation: CoreTypes.Orientation,
  ReturnKeyType: CoreTypes.ReturnKeyType,
  ScrollEdge: CoreTypes.ScrollEdge,
  ScrollEdgeEffect: CoreTypes.ScrollEdgeEffect,
  StatusBarStyle: CoreTypes.StatusBarStyle,
  Stretch: CoreTypes.ImageStretch,
  SystemAppearance: CoreTypes.SystemAppearance,
  TextAlignment: CoreTypes.TextAlignment,
  TextDecoration: CoreTypes.TextDecoration,
  TextTransform: CoreTypes.TextTransform,
  UpdateTextTrigger: CoreTypes.UpdateTextTrigger,
  VerticalAlignment: CoreTypes.VerticalAlignment,
  Visibility: CoreTypes.Visibility,
  WhiteSpace: CoreTypes.WhiteSpace,
};

/* ============================================================================
 * Length, FixedLength, and PercentLength
 * ============================================================================ */

const CSS_WIDE_KEYWORDS = new Set<string>(['initial', 'inherit', 'unset', 'revert']);
const STRICT_NUMBER_RE = /^[+-]?(?:\d+\.?\d*|\.\d+)(?:e[+-]?\d+)?$/i;

let rootFontSize = 16;
let displayDensityOverride: number | null = null;

function isCssWideKeyword(value: unknown): value is CoreTypes.CSSWideKeywords {
  return typeof value === 'string' && CSS_WIDE_KEYWORDS.has(value);
}

/** Override display scale density used by `Length.toDevicePixels` / `PercentLength.toDevicePixels`. */
export function setDisplayDensity(density: number | null): void {
  displayDensityOverride =
    density !== null && Number.isFinite(density) && density > 0 ? density : null;
}

/** Return active display density (defaults to `1` headlessly, or Android `DisplayMetrics.density` when present). */
export function getDisplayDensity(): number {
  if (displayDensityOverride !== null) {
    return displayDensityOverride;
  }
  try {
    const g = globalThis as {
      android?: {
        content?: {
          res?: {
            Resources?: { getSystem?: () => { getDisplayMetrics?: () => { density?: number } } };
          };
        };
      };
    };
    const d = g.android?.content?.res?.Resources?.getSystem?.()?.getDisplayMetrics?.()?.density;
    if (typeof d === 'number' && Number.isFinite(d) && d > 0) {
      return d;
    }
  } catch {
    // Ignore headless environment errors
  }
  return 1;
}

function layoutRound(d: number): number {
  if (d === 0) {
    return 0;
  }
  return Math.floor(d + 0.5);
}

function parseStrictNumber(raw: string, original: string): number {
  const trimmed = raw.trim();
  if (!STRICT_NUMBER_RE.test(trimmed)) {
    throw new Error(`Invalid value: ${original}`);
  }
  const value = Number.parseFloat(trimmed);
  if (Number.isNaN(value) || !Number.isFinite(value)) {
    throw new Error(`Invalid value: ${original}`);
  }
  return value;
}

function parseRem(value: string): CoreTypes.dip {
  const numPart = value.substring(0, value.length - 3);
  return parseStrictNumber(numPart, value) * rootFontSize;
}

function equalsCommon(
  a: CoreTypes.LengthType | CoreTypes.PercentLengthType,
  b: CoreTypes.LengthType | CoreTypes.PercentLengthType,
): boolean {
  if (a === 'auto' || isCssWideKeyword(a)) {
    return b === 'auto' || isCssWideKeyword(b);
  }
  if (b === 'auto' || isCssWideKeyword(b)) {
    return false;
  }
  if (typeof a === 'number') {
    if (typeof b === 'number') {
      return a === b;
    }
    if (!b || typeof b !== 'object') {
      return false;
    }
    return b.unit === 'dip' && a === b.value;
  }
  if (typeof b === 'number') {
    if (!a || typeof a !== 'object') {
      return false;
    }
    return a.unit === 'dip' && a.value === b;
  }
  if (!a || !b || typeof a !== 'object' || typeof b !== 'object') {
    return a === b;
  }
  return a.value === b.value && a.unit === b.unit;
}

function convertToStringCommon(
  length: CoreTypes.LengthType | CoreTypes.PercentLengthType,
): string {
  if (length === 'auto' || isCssWideKeyword(length)) {
    return 'auto';
  }
  if (typeof length === 'number') {
    return length.toString();
  }
  if (typeof length === 'string') {
    return length;
  }
  if (!length || typeof length !== 'object') {
    return String(length);
  }
  let val = length.value;
  if (length.unit === '%') {
    val = Number((val * 100).toPrecision(12));
  }
  return val + length.unit;
}

function toDevicePixelsCommon(
  length: CoreTypes.PercentLengthType,
  auto: number = Number.NaN,
  parentAvailableWidth: number = Number.NaN,
): number {
  if (length === 'auto' || isCssWideKeyword(length)) {
    return auto;
  }
  if (typeof length === 'number') {
    return layoutRound(length * getDisplayDensity());
  }
  if (typeof length === 'string') {
    return toDevicePixelsCommon(PercentLength.parse(length), auto, parentAvailableWidth);
  }
  if (!length) {
    return auto;
  }
  switch (length.unit) {
    case 'px':
      return layoutRound(length.value);
    case '%':
      return layoutRound(parentAvailableWidth * length.value);
    case 'dip':
    default:
      return layoutRound(length.value * getDisplayDensity());
  }
}

export namespace PercentLength {
  export const zero: CoreTypes.LengthPxUnit = CoreTypes.zeroLength;

  export function parse(
    fromValue: string | CoreTypes.PercentLengthType,
  ): CoreTypes.PercentLengthType {
    if (fromValue === 'auto' || isCssWideKeyword(fromValue)) {
      return fromValue;
    }

    if (typeof fromValue === 'string') {
      const stringValue = fromValue.trim();
      const percentIndex = stringValue.indexOf('%');
      if (percentIndex !== -1) {
        if (percentIndex !== stringValue.length - 1 || percentIndex === 0) {
          throw new Error(`Invalid value: ${fromValue}`);
        }
        const rawNum = parseStrictNumber(
          stringValue.substring(0, stringValue.length - 1),
          fromValue,
        );
        return { unit: '%', value: rawNum / 100 };
      }
      if (stringValue.endsWith('rem')) {
        return parseRem(stringValue);
      }
      if (stringValue.endsWith('px')) {
        const value = parseStrictNumber(
          stringValue.substring(0, stringValue.length - 2),
          fromValue,
        );
        return { unit: 'px', value };
      }
      if (stringValue.endsWith('dip')) {
        return parseStrictNumber(stringValue.substring(0, stringValue.length - 3), fromValue);
      }
      if (stringValue.endsWith('dp')) {
        return parseStrictNumber(stringValue.substring(0, stringValue.length - 2), fromValue);
      }
      return parseStrictNumber(stringValue, fromValue);
    }

    return fromValue;
  }

  export const equals: (
    a: CoreTypes.PercentLengthType,
    b: CoreTypes.PercentLengthType,
  ) => boolean = equalsCommon;

  export const toDevicePixels: (
    length: CoreTypes.PercentLengthType,
    auto?: number,
    parentAvailableWidth?: number,
  ) => number = toDevicePixelsCommon;

  export const convertToString: (length: CoreTypes.PercentLengthType) => string =
    convertToStringCommon;
}

export namespace FixedLength {
  export const zero: CoreTypes.LengthPxUnit = CoreTypes.zeroLength;

  export function parse(
    fromValue: string | CoreTypes.FixedLengthType,
  ): CoreTypes.FixedLengthType {
    if (isCssWideKeyword(fromValue)) {
      return fromValue;
    }
    if (typeof fromValue === 'string') {
      const stringValue = fromValue.trim();
      if (stringValue.endsWith('rem')) {
        return parseRem(stringValue);
      }
      if (stringValue.endsWith('px')) {
        const value = parseStrictNumber(
          stringValue.substring(0, stringValue.length - 2),
          stringValue,
        );
        return { unit: 'px', value };
      }
      if (stringValue.endsWith('dip')) {
        return parseStrictNumber(stringValue.substring(0, stringValue.length - 3), stringValue);
      }
      if (stringValue.endsWith('dp')) {
        return parseStrictNumber(stringValue.substring(0, stringValue.length - 2), stringValue);
      }
      return parseStrictNumber(stringValue, stringValue);
    }
    return fromValue;
  }

  export const equals: (a: CoreTypes.FixedLengthType, b: CoreTypes.FixedLengthType) => boolean =
    equalsCommon;

  export const toDevicePixels: (length: CoreTypes.FixedLengthType) => number =
    toDevicePixelsCommon;

  export const convertToString: (length: CoreTypes.FixedLengthType) => string =
    convertToStringCommon;
}

export namespace Length {
  export const zero: CoreTypes.LengthPxUnit = CoreTypes.zeroLength;

  export function parse(fromValue: string | CoreTypes.LengthType): CoreTypes.LengthType {
    if (fromValue === 'auto' || isCssWideKeyword(fromValue)) {
      return fromValue;
    }
    return FixedLength.parse(fromValue);
  }

  export const equals: (a: CoreTypes.LengthType, b: CoreTypes.LengthType) => boolean =
    equalsCommon;

  export const toDevicePixels: (length: CoreTypes.LengthType, auto?: number) => number =
    toDevicePixelsCommon;

  export const convertToString: (length: CoreTypes.LengthType) => string = convertToStringCommon;

  export function getRootFontSize(): number {
    return rootFontSize;
  }

  export function setRootFontSize(size: number): void {
    if (size > 0 && Number.isFinite(size)) {
      rootFontSize = size;
    }
  }
}

export enum AccessibilityRole {
  Adjustable = 'adjustable',
  Button = 'button',
  Checkbox = 'checkbox',
  Header = 'header',
  Image = 'image',
  ImageButton = 'imagebutton',
  KeyboardKey = 'keyboardkey',
  Link = 'link',
  None = 'none',
  PlaysSound = 'plays',
  ProgressBar = 'progressbar',
  RadioButton = 'radiobutton',
  Search = 'search',
  SpinButton = 'spinbutton',
  StaticText = 'text',
  Summary = 'summary',
  Switch = 'switch',
  Tab = 'tab',
}
