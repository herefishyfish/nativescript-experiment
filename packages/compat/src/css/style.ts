/**
 * `@nativescript/core/ui/styling/style`-compatible `Style` class attached as `view.style`
 * on `ViewBase`.
 *
 * Forwards CSS properties bidirectionally to/from its owner `ViewBase`, supports
 * `ValueSource` (`Default`, `Inherited`, `Css`, `Local`, `Keyframe`), CSS wide keywords
 * (`initial`, `unset`, `revert`, `inherit`), `unsetValue`, `cssText`, `fontInternal`,
 * `backgroundInternal`, `linearGradient`, CSS custom properties (`--var`), and
 * value-aware `<prop>Change` notifications.
 *
 * Zero MasonKit dependency and zero import side effects.
 */

import {
  CoreTypes,
  Length,
  PercentLength,
  type LengthType,
  type PercentLengthType,
} from '../core-types.js';
import { Observable, type PropertyChangeData } from '../observable.js';
import {
  CssProperty,
  InheritedCssProperty,
  ShorthandProperty,
  _syncOwnerSourceKeysToStyle,
  getRegisteredProperties,
  getRegisteredPropertyDescriptor,
  unsetValue,
  type PropertyDescriptorLike,
  type PropertyHost,
  type UnsetValue,
} from '../properties.js';
import type { ViewBase } from '../view.js';
import {
  ValueSource,
  _evaluateCssExpressions,
  applyCssPropertyValue,
  applyInlineStyle,
  getCssVariable,
  resetInlineCssVariables,
  resetScopedCssVariables,
  setCssVariable,
} from './css-tree.js';
import { expandMasonShorthand } from './css-shorthands.js';
import {
  Font,
  FontStyle,
  FontWeight,
  parseFont,
  type FontStyleType,
  type FontVariationSettingsType,
  type FontWeightType,
} from './font.js';
import { CssAnimationProperty, transformConverter } from './keyframe-animation.js';
import { LinearGradient } from './linear-gradient.js';

/* ============================================================================
 * Self-contained CSS Color Value (`CompatColor`) + optional external Color ctor
 * ============================================================================ */

export interface CssColorLike {
  readonly a: number;
  readonly r: number;
  readonly g: number;
  readonly b: number;
  readonly argb: number;
  readonly android?: number;
  readonly hex: string;
  readonly name: string | undefined;
  equals(other: CssColorLike | null | undefined): boolean;
  toRgbString(): string;
  toString(): string;
}

export type ExternalColorConstructor = new (value: string | number) => CssColorLike;

let externalColorCtor: ExternalColorConstructor | null = null;

/**
 * Optionally register an external `Color` constructor (e.g. `@ns-experiment/core`'s `Color`)
 * so `style.color` / `style.backgroundColor` / `style.borderColor` return instances sharing
 * that exact prototype.
 */
export function setColorConstructor(ctor: ExternalColorConstructor | null): void {
  externalColorCtor = ctor;
}

/** Whether an external `Color` constructor (e.g. `@nativescript/core`'s `Color`) is currently registered. */
export function hasExternalColorConstructor(): boolean {
  return getActiveColorConstructor() !== null;
}

function getActiveColorConstructor(): ExternalColorConstructor | null {
  if (externalColorCtor) {
    return externalColorCtor;
  }
  const globalCtor = (globalThis as Record<string, unknown>)['__NS_COLOR_CTOR__'];
  if (typeof globalCtor === 'function') {
    return globalCtor as ExternalColorConstructor;
  }
  return null;
}

function maybeAdoptColorConstructor(value: unknown): void {
  if (
    externalColorCtor === null &&
    value !== null &&
    typeof value === 'object' &&
    !(value instanceof CompatColor) &&
    'argb' in value &&
    typeof (value as CssColorLike).argb === 'number' &&
    typeof (value as CssColorLike).equals === 'function'
  ) {
    const ctor = (value as { constructor?: unknown }).constructor;
    if (typeof ctor === 'function' && ctor !== Object) {
      externalColorCtor = ctor as ExternalColorConstructor;
    }
  }
}

const CSS_NAMED_COLORS: Readonly<Record<string, number>> = Object.freeze({
  aliceblue: 0xfff0f8ff,
  antiquewhite: 0xfffaebd7,
  aqua: 0xff00ffff,
  aquamarine: 0xff7fffd4,
  azure: 0xfff0ffff,
  beige: 0xfff5f5dc,
  bisque: 0xffffe4c4,
  black: 0xff000000,
  blanchedalmond: 0xffffebcd,
  blue: 0xff0000ff,
  blueviolet: 0xff8a2be2,
  brown: 0xffa52a2a,
  burlywood: 0xffdeb887,
  cadetblue: 0xff5f9ea0,
  chartreuse: 0xff7fff00,
  chocolate: 0xffd2691e,
  coral: 0xffff7f50,
  cornflowerblue: 0xff6495ed,
  cornsilk: 0xfffff8dc,
  crimson: 0xffdc143c,
  cyan: 0xff00ffff,
  darkblue: 0xff00008b,
  darkcyan: 0xff008b8b,
  darkgoldenrod: 0xffb8860b,
  darkgray: 0xffa9a9a9,
  darkgreen: 0xff006400,
  darkgrey: 0xffa9a9a9,
  darkkhaki: 0xffbdb76b,
  darkmagenta: 0xff8b008b,
  darkolivegreen: 0xff556b2f,
  darkorange: 0xffff8c00,
  darkorchid: 0xff9932cc,
  darkred: 0xff8b0000,
  darksalmon: 0xffe9967a,
  darkseagreen: 0xff8fbc8f,
  darkslateblue: 0xff483d8b,
  darkslategray: 0xff2f4f4f,
  darkslategrey: 0xff2f4f4f,
  darkturquoise: 0xff00ced1,
  darkviolet: 0xff9400d3,
  deeppink: 0xffff1493,
  deepskyblue: 0xff00bfff,
  dimgray: 0xff696969,
  dimgrey: 0xff696969,
  dodgerblue: 0xff1e90ff,
  firebrick: 0xffb22222,
  floralwhite: 0xfffffaf0,
  forestgreen: 0xff228b22,
  fuchsia: 0xffff00ff,
  gainsboro: 0xffdcdcdc,
  ghostwhite: 0xfff8f8ff,
  gold: 0xffffd700,
  goldenrod: 0xffdaa520,
  gray: 0xff808080,
  green: 0xff008000,
  greenyellow: 0xffadff2f,
  grey: 0xff808080,
  honeydew: 0xfff0fff0,
  hotpink: 0xffff69b4,
  indianred: 0xffcd5c5c,
  indigo: 0xff4b0082,
  ivory: 0xfffffff0,
  khaki: 0xfff0e68c,
  lavender: 0xffe6e6fa,
  lavenderblush: 0xfffff0f5,
  lawngreen: 0xff7cfc00,
  lemonchiffon: 0xfffffacd,
  lightblue: 0xffadd8e6,
  lightcoral: 0xfff08080,
  lightcyan: 0xffe0ffff,
  lightgoldenrodyellow: 0xfffafad2,
  lightgray: 0xffd3d3d3,
  lightgreen: 0xff90ee90,
  lightgrey: 0xffd3d3d3,
  lightpink: 0xffffb6c1,
  lightsalmon: 0xffffa07a,
  lightseagreen: 0xff20b2aa,
  lightskyblue: 0xff87cefa,
  lightslategray: 0xff778899,
  lightslategrey: 0xff778899,
  lightsteelblue: 0xffb0c4de,
  lightyellow: 0xffffffe0,
  lime: 0xff00ff00,
  limegreen: 0xff32cd32,
  linen: 0xfffaf0e6,
  magenta: 0xffff00ff,
  maroon: 0xff800000,
  mediumaquamarine: 0xff66cdaa,
  mediumblue: 0xff0000cd,
  mediumorchid: 0xffba55d3,
  mediumpurple: 0xff9370db,
  mediumseagreen: 0xff3cb371,
  mediumslateblue: 0xff7b68ee,
  mediumspringgreen: 0xff00fa9a,
  mediumturquoise: 0xff48d1cc,
  mediumvioletred: 0xffc71585,
  midnightblue: 0xff191970,
  mintcream: 0xfff5fffa,
  mistyrose: 0xffffe4e1,
  moccasin: 0xffffe4b5,
  navajowhite: 0xffffdead,
  navy: 0xff000080,
  oldlace: 0xfffdf5e6,
  olive: 0xff808000,
  olivedrab: 0xff6b8e23,
  orange: 0xffffa500,
  orangered: 0xffff4500,
  orchid: 0xffda70d6,
  palegoldenrod: 0xffeee8aa,
  palegreen: 0xff98fb98,
  paleturquoise: 0xffafeeee,
  palevioletred: 0xffdb7093,
  papayawhip: 0xffffefd5,
  peachpuff: 0xffffdab9,
  peru: 0xffcd853f,
  pink: 0xffffc0cb,
  plum: 0xffdda0dd,
  powderblue: 0xffb0e0e6,
  purple: 0xff800080,
  rebeccapurple: 0xff663399,
  red: 0xffff0000,
  rosybrown: 0xffbc8f8f,
  royalblue: 0xff4169e1,
  saddlebrown: 0xff8b4513,
  salmon: 0xfffa8072,
  sandybrown: 0xfff4a460,
  seagreen: 0xff2e8b57,
  seashell: 0xfffff5ee,
  sienna: 0xffa0522d,
  silver: 0xffc0c0c0,
  skyblue: 0xff87ceeb,
  slateblue: 0xff6a5acd,
  slategray: 0xff708090,
  slategrey: 0xff708090,
  snow: 0xfffffafa,
  springgreen: 0xff00ff7f,
  steelblue: 0xff4682b4,
  tan: 0xffd2b48c,
  teal: 0xff008080,
  thistle: 0xffd8bfd8,
  tomato: 0xffff6347,
  transparent: 0x00000000,
  turquoise: 0xff40e0d0,
  violet: 0xffee82ee,
  wheat: 0xfff5deb3,
  white: 0xffffffff,
  whitesmoke: 0xfff5f5f5,
  yellow: 0xffffff00,
  yellowgreen: 0xff9acd32,
});

const HEX_COLOR_RE = /^#(?:[0-9a-f]{3}|[0-9a-f]{4}|[0-9a-f]{6}|[0-9a-f]{8})$/i;
const RGB_COMMA_RE =
  /^rgba?\(\s*([+-]?\d*\.?\d+%?)\s*,\s*([+-]?\d*\.?\d+%?)\s*,\s*([+-]?\d*\.?\d+%?)(?:\s*,\s*([+-]?\d*\.?\d+%?))?\s*\)$/i;
const RGB_SPACE_RE =
  /^rgba?\(\s*([+-]?\d*\.?\d+%?)\s+([+-]?\d*\.?\d+%?)\s+([+-]?\d*\.?\d+%?)(?:\s*\/\s*([+-]?\d*\.?\d+%?))?\s*\)$/i;
const HSL_COMMA_RE =
  /^hsla?\(\s*([+-]?\d*\.?\d+(?:deg|rad|grad|turn)?)\s*,\s*([+-]?\d*\.?\d+%?)\s*,\s*([+-]?\d*\.?\d+%?)(?:\s*,\s*([+-]?\d*\.?\d+%?))?\s*\)$/i;
const HSL_SPACE_RE =
  /^hsla?\(\s*([+-]?\d*\.?\d+(?:deg|rad|grad|turn)?)\s+([+-]?\d*\.?\d+%?)\s+([+-]?\d*\.?\d+%?)(?:\s*\/\s*([+-]?\d*\.?\d+%?))?\s*\)$/i;
const OKLAB_RE =
  /^oklab\(\s*([+-]?\d*\.?\d+%?)\s+([+-]?\d*\.?\d+%?)\s+([+-]?\d*\.?\d+%?)(?:\s*\/\s*([+-]?\d*\.?\d+%?))?\s*\)$/i;
const OKLCH_RE =
  /^oklch\(\s*([+-]?\d*\.?\d+%?)\s+([+-]?\d*\.?\d+%?)\s+([+-]?\d*\.?\d+(?:deg|rad|grad|turn)?)(?:\s*\/\s*([+-]?\d*\.?\d+%?))?\s*\)$/i;
const LAB_RE =
  /^lab\(\s*([+-]?\d*\.?\d+%?)\s+([+-]?\d*\.?\d+%?)\s+([+-]?\d*\.?\d+%?)(?:\s*\/\s*([+-]?\d*\.?\d+%?))?\s*\)$/i;
const LCH_RE =
  /^lch\(\s*([+-]?\d*\.?\d+%?)\s+([+-]?\d*\.?\d+%?)\s+([+-]?\d*\.?\d+(?:deg|rad|grad|turn)?)(?:\s*\/\s*([+-]?\d*\.?\d+%?))?\s*\)$/i;
const HWB_RE =
  /^hwb\(\s*([+-]?\d*\.?\d+(?:deg|rad|grad|turn)?)\s+([+-]?\d*\.?\d+%?)\s+([+-]?\d*\.?\d+%?)(?:\s*\/\s*([+-]?\d*\.?\d+%?))?\s*\)$/i;

function clampByte(n: number): number {
  if (!Number.isFinite(n)) return 0;
  return Math.max(0, Math.min(255, Math.round(n)));
}

function packArgb(a: number, r: number, g: number, b: number): number {
  return (((clampByte(a) << 24) | (clampByte(r) << 16) | (clampByte(g) << 8) | clampByte(b)) >>> 0);
}

function parseRgbChannel(token: string): number {
  if (token.endsWith('%')) {
    return clampByte((Number.parseFloat(token.slice(0, -1)) / 100) * 255);
  }
  return clampByte(Number.parseFloat(token));
}

function parseAlphaChannel(token: string | undefined): number {
  if (token === undefined) return 255;
  if (token.endsWith('%')) {
    return clampByte((Number.parseFloat(token.slice(0, -1)) / 100) * 255);
  }
  return clampByte(Number.parseFloat(token) * 255);
}

function parseHueDeg(token: string): number {
  const lower = token.toLowerCase();
  if (lower.endsWith('rad')) return (Number.parseFloat(lower.slice(0, -3)) * 180) / Math.PI;
  if (lower.endsWith('grad')) return Number.parseFloat(lower.slice(0, -4)) * 0.9;
  if (lower.endsWith('turn')) return Number.parseFloat(lower.slice(0, -4)) * 360;
  if (lower.endsWith('deg')) return Number.parseFloat(lower.slice(0, -3));
  return Number.parseFloat(lower);
}

function hslToRgb(h: number, s: number, l: number): { r: number; g: number; b: number } {
  const hue = (((h % 360) + 360) % 360) / 360;
  const sat = Math.max(0, Math.min(100, s)) / 100;
  const light = Math.max(0, Math.min(100, l)) / 100;
  if (sat === 0) {
    const v = clampByte(light * 255);
    return { r: v, g: v, b: v };
  }
  const q = light < 0.5 ? light * (1 + sat) : light + sat - light * sat;
  const p = 2 * light - q;
  const hue2rgb = (t: number): number => {
    let tt = t;
    if (tt < 0) tt += 1;
    if (tt > 1) tt -= 1;
    if (tt < 1 / 6) return p + (q - p) * 6 * tt;
    if (tt < 1 / 2) return q;
    if (tt < 2 / 3) return p + (q - p) * (2 / 3 - tt) * 6;
    return p;
  };
  return {
    r: clampByte(hue2rgb(hue + 1 / 3) * 255),
    g: clampByte(hue2rgb(hue) * 255),
    b: clampByte(hue2rgb(hue - 1 / 3) * 255),
  };
}

function parseHslPercent(token: string): number {
  return token.endsWith('%') ? Number.parseFloat(token.slice(0, -1)) : Number.parseFloat(token);
}

/* ---- W3C CSS Color Level 5 `color-mix()` evaluation ---- */

function srgbToLinear(c: number): number {
  const abs = Math.abs(c);
  if (abs <= 0.04045) return c / 12.92;
  return Math.sign(c) * Math.pow((abs + 0.055) / 1.055, 2.4);
}

function linearToSrgb(c: number): number {
  const abs = Math.abs(c);
  if (abs <= 0.0031308) return 12.92 * c;
  return Math.sign(c) * (1.055 * Math.pow(abs, 1 / 2.4) - 0.055);
}

function rgbToHslFloat(r: number, g: number, b: number): [number, number, number] {
  const max = Math.max(r, g, b);
  const min = Math.min(r, g, b);
  const d = max - min;
  const l = (max + min) / 2;
  let h = 0;
  let s = 0;
  if (d !== 0) {
    s = d / (1 - Math.abs(2 * l - 1));
    if (max === r) h = ((g - b) / d + (g < b ? 6 : 0)) * 60;
    else if (max === g) h = ((b - r) / d + 2) * 60;
    else h = ((r - g) / d + 4) * 60;
  }
  return [h, s * 100, l * 100];
}

function hslFloatToRgb(h: number, s: number, l: number): [number, number, number] {
  const hue = (((h % 360) + 360) % 360) / 360;
  const sat = s / 100;
  const light = l / 100;
  if (sat === 0) return [light, light, light];
  const q = light < 0.5 ? light * (1 + sat) : light + sat - light * sat;
  const p = 2 * light - q;
  const f = (t: number): number => {
    let tt = t;
    if (tt < 0) tt += 1;
    if (tt > 1) tt -= 1;
    if (tt < 1 / 6) return p + (q - p) * 6 * tt;
    if (tt < 1 / 2) return q;
    if (tt < 2 / 3) return p + (q - p) * (2 / 3 - tt) * 6;
    return p;
  };
  return [f(hue + 1 / 3), f(hue), f(hue - 1 / 3)];
}

function srgbToLab(r: number, g: number, b: number): [number, number, number] {
  const lr = srgbToLinear(r);
  const lg = srgbToLinear(g);
  const lb = srgbToLinear(b);
  // Linear sRGB -> XYZ D65
  const x65 = 0.4123907992659595 * lr + 0.357584339383878 * lg + 0.1804807884018343 * lb;
  const y65 = 0.21263900587151036 * lr + 0.715168678767756 * lg + 0.07219231536073371 * lb;
  const z65 = 0.01933081871559185 * lr + 0.11919477979462599 * lg + 0.9505321522496607 * lb;
  // Bradford chromatic adaptation D65 -> D50
  const x50 = 1.0479298208405488 * x65 + 0.022946793341019088 * y65 - 0.05019222954313557 * z65;
  const y50 = 0.029627815688159344 * x65 + 0.990434484573249 * y65 - 0.01707382502938514 * z65;
  const z50 = -0.009243058152591178 * x65 + 0.015055144896577895 * y65 + 0.7518742899580008 * z65;
  // XYZ D50 -> CIE Lab (D50 whitepoint: 0.3457/0.3585, 1.0, (1-0.3457-0.3585)/0.3585)
  const xn = x50 / (0.3457 / 0.3585);
  const yn = y50;
  const zn = z50 / ((1 - 0.3457 - 0.3585) / 0.3585);
  const eps = 216 / 24389;
  const kappa = 24389 / 27;
  const f = (t: number) => (t > eps ? Math.cbrt(t) : (kappa * t + 16) / 116);
  const fx = f(xn);
  const fy = f(yn);
  const fz = f(zn);
  return [116 * fy - 16, 500 * (fx - fy), 200 * (fy - fz)];
}

function labToSrgb(L: number, a: number, b: number): [number, number, number] {
  const eps = 216 / 24389;
  const kappa = 24389 / 27;
  const fy = (L + 16) / 116;
  const fx = a / 500 + fy;
  const fz = fy - b / 200;
  const fx3 = fx * fx * fx;
  const fz3 = fz * fz * fz;
  const xn = fx3 > eps ? fx3 : (116 * fx - 16) / kappa;
  const yn = L > kappa * eps ? Math.pow((L + 16) / 116, 3) : L / kappa;
  const zn = fz3 > eps ? fz3 : (116 * fz - 16) / kappa;
  const x50 = xn * (0.3457 / 0.3585);
  const y50 = yn;
  const z50 = zn * ((1 - 0.3457 - 0.3585) / 0.3585);
  // Bradford D50 -> D65
  const x65 = 0.9554734527042182 * x50 - 0.023098536874261423 * y50 + 0.0632593086610217 * z50;
  const y65 = -0.028369706963208136 * x50 + 1.0099954580058226 * y50 + 0.021041398966943008 * z50;
  const z65 = 0.012314001688319899 * x50 - 0.020507696433477912 * y50 + 1.3303659366080753 * z50;
  // XYZ D65 -> Linear sRGB
  const lr = 3.2409699419045213 * x65 - 1.5373831775700935 * y65 - 0.4986107602930033 * z65;
  const lg = -0.9692436362808798 * x65 + 1.8759675015077206 * y65 + 0.04155505740717561 * z65;
  const lb = 0.05563007969699361 * x65 - 0.20397695888897657 * y65 + 1.0569715142428786 * z65;
  return [linearToSrgb(lr), linearToSrgb(lg), linearToSrgb(lb)];
}

function srgbToOklab(r: number, g: number, b: number): [number, number, number] {
  const lr = srgbToLinear(r);
  const lg = srgbToLinear(g);
  const lb = srgbToLinear(b);
  const l = Math.cbrt(0.4122214708 * lr + 0.5363325363 * lg + 0.0514459929 * lb);
  const m = Math.cbrt(0.2119034982 * lr + 0.6806995451 * lg + 0.1073969566 * lb);
  const s = Math.cbrt(0.0883024619 * lr + 0.2817188376 * lg + 0.6299787005 * lb);
  return [
    0.2104542553 * l + 0.793617785 * m - 0.0040720468 * s,
    1.9779984951 * l - 2.428592205 * m + 0.4505937099 * s,
    0.0259040371 * l + 0.7827717662 * m - 0.808675766 * s,
  ];
}

function oklabToSrgb(L: number, a: number, b: number): [number, number, number] {
  const l_ = L + 0.3963377774 * a + 0.2158037573 * b;
  const m_ = L - 0.1055613458 * a - 0.0638541728 * b;
  const s_ = L - 0.0894841775 * a - 1.291485548 * b;
  const l = l_ * l_ * l_;
  const m = m_ * m_ * m_;
  const s = s_ * s_ * s_;
  return [
    linearToSrgb(+4.0767416621 * l - 3.3077115913 * m + 0.2309699292 * s),
    linearToSrgb(-1.2684380046 * l + 2.6097574011 * m - 0.3413193965 * s),
    linearToSrgb(-0.0041960863 * l - 0.7034186147 * m + 1.707614701 * s),
  ];
}

function interpolateHue(h1: number, h2: number, w1: number, w2: number, method: string): number {
  let a = ((h1 % 360) + 360) % 360;
  let b = ((h2 % 360) + 360) % 360;
  const diff = b - a;
  if (method === 'shorter') {
    if (diff > 180) a += 360;
    else if (diff < -180) b += 360;
  } else if (method === 'longer') {
    if (diff > 0 && diff < 180) a += 360;
    else if (diff > -180 && diff <= 0) b += 360;
  } else if (method === 'increasing') {
    if (b < a) b += 360;
  } else if (method === 'decreasing') {
    if (a < b) a += 360;
  }
  return (((a * w1 + b * w2) % 360) + 360) % 360;
}

function splitTopLevelCommas(input: string): string[] {
  const parts: string[] = [];
  let depth = 0;
  let start = 0;
  for (let i = 0; i < input.length; i++) {
    const ch = input[i]!;
    if (ch === '(') depth++;
    else if (ch === ')') depth = Math.max(0, depth - 1);
    else if (ch === ',' && depth === 0) {
      parts.push(input.slice(start, i).trim());
      start = i + 1;
    }
  }
  parts.push(input.slice(start).trim());
  return parts;
}

function parseColorRgbaFloat(raw: string): [number, number, number, number] | null {
  const trimmed = raw.trim();
  const hslMatch = HSL_COMMA_RE.exec(trimmed) ?? HSL_SPACE_RE.exec(trimmed);
  if (hslMatch) {
    const h = parseHueDeg(hslMatch[1]!);
    const s = parseHslPercent(hslMatch[2]!);
    const l = parseHslPercent(hslMatch[3]!);
    const a = hslMatch[4] === undefined
      ? 1
      : hslMatch[4].endsWith('%')
        ? Math.max(0, Math.min(1, Number.parseFloat(hslMatch[4].slice(0, -1)) / 100))
        : Math.max(0, Math.min(1, Number.parseFloat(hslMatch[4])));
    const [r, g, b] = hslFloatToRgb(h, s, l);
    return [r, g, b, a];
  }
  const parsed = parseColorStringRaw(trimmed);
  if (!parsed) return null;
  const a = ((parsed.argb >>> 24) & 0xff) / 255;
  const r = ((parsed.argb >>> 16) & 0xff) / 255;
  const g = ((parsed.argb >>> 8) & 0xff) / 255;
  const b = (parsed.argb & 0xff) / 255;
  return [r, g, b, a];
}

function parseColorMixArg(arg: string): { rgba: [number, number, number, number]; pct: number | null } | null {
  const tokens = splitCssTokens(arg.trim());
  if (tokens.length === 0 || tokens.length > 2) return null;
  let colorStr: string;
  let pct: number | null = null;
  const isPct = (t: string) => /^[+-]?(?:\d+\.?\d*|\.\d+)%$/.test(t);
  if (tokens.length === 1) {
    colorStr = tokens[0]!;
  } else if (isPct(tokens[1]!)) {
    colorStr = tokens[0]!;
    pct = Number.parseFloat(tokens[1]!.slice(0, -1));
  } else if (isPct(tokens[0]!)) {
    pct = Number.parseFloat(tokens[0]!.slice(0, -1));
    colorStr = tokens[1]!;
  } else {
    return null;
  }
  if (pct !== null && (pct < 0 || pct > 100 || !Number.isFinite(pct))) return null;
  const rgba = parseColorRgbaFloat(colorStr);
  if (!rgba) return null;
  return { rgba, pct };
}

function parseColorMixExpression(raw: string): { argb: number; name: string | undefined } | null {
  const trimmed = raw.trim();
  if (!/^color-mix\(/i.test(trimmed) || !trimmed.endsWith(')')) return null;
  const inner = trimmed.slice(trimmed.indexOf('(') + 1, -1).trim();
  const parts = splitTopLevelCommas(inner);
  if (parts.length !== 3) return null;

  const specTokens = parts[0]!.toLowerCase().split(/\s+/).filter(Boolean);
  if (specTokens[0] !== 'in' || specTokens.length < 2) return null;
  const space = specTokens[1]!;
  const validRect = new Set(['srgb', 'srgb-linear', 'lab', 'oklab']);
  const validPolar = new Set(['hsl', 'hwb', 'lch', 'oklch']);
  if (!validRect.has(space) && !validPolar.has(space)) return null;

  let hueMethod = 'shorter';
  if (specTokens.length === 4 && specTokens[3] === 'hue' && validPolar.has(space)) {
    if (!['shorter', 'longer', 'increasing', 'decreasing'].includes(specTokens[2]!)) return null;
    hueMethod = specTokens[2]!;
  } else if (specTokens.length !== 2) {
    return null;
  }

  const c1 = parseColorMixArg(parts[1]!);
  const c2 = parseColorMixArg(parts[2]!);
  if (!c1 || !c2) return null;

  let p1 = c1.pct;
  let p2 = c2.pct;
  if (p1 === null && p2 === null) {
    p1 = 50;
    p2 = 50;
  } else if (p1 === null) {
    p1 = 100 - p2!;
  } else if (p2 === null) {
    p2 = 100 - p1;
  }
  const resolvedP1 = p1;
  const resolvedP2 = p2!;
  const sum = resolvedP1 + resolvedP2;
  if (sum === 0) return null;
  let alphaMultiplier = 1;
  if (sum < 100) {
    alphaMultiplier = sum / 100;
  }
  const w1 = resolvedP1 / sum;
  const w2 = resolvedP2 / sum;

  const [r1, g1, b1, a1] = c1.rgba;
  const [r2, g2, b2, a2] = c2.rgba;
  const outAlpha = (a1 * w1 + a2 * w2) * alphaMultiplier;
  const premulAlpha = a1 * w1 + a2 * w2;
  const mixChannel = (v1: number, v2: number): number =>
    premulAlpha === 0 ? v1 * w1 + v2 * w2 : (v1 * a1 * w1 + v2 * a2 * w2) / premulAlpha;

  let outRgb: [number, number, number];
  if (space === 'srgb') {
    outRgb = [mixChannel(r1, r2), mixChannel(g1, g2), mixChannel(b1, b2)];
  } else if (space === 'srgb-linear') {
    outRgb = [
      linearToSrgb(mixChannel(srgbToLinear(r1), srgbToLinear(r2))),
      linearToSrgb(mixChannel(srgbToLinear(g1), srgbToLinear(g2))),
      linearToSrgb(mixChannel(srgbToLinear(b1), srgbToLinear(b2))),
    ];
  } else if (space === 'hsl') {
    const [h1, s1, l1] = rgbToHslFloat(r1, g1, b1);
    const [h2, s2, l2] = rgbToHslFloat(r2, g2, b2);
    const h = interpolateHue(h1, h2, w1, w2, hueMethod);
    outRgb = hslFloatToRgb(h, mixChannel(s1, s2), mixChannel(l1, l2));
  } else if (space === 'hwb') {
    const [h1] = rgbToHslFloat(r1, g1, b1);
    const [h2] = rgbToHslFloat(r2, g2, b2);
    const wh1 = Math.min(r1, g1, b1);
    const bl1 = 1 - Math.max(r1, g1, b1);
    const wh2 = Math.min(r2, g2, b2);
    const bl2 = 1 - Math.max(r2, g2, b2);
    const h = interpolateHue(h1, h2, w1, w2, hueMethod);
    const wh = mixChannel(wh1, wh2);
    const bl = mixChannel(bl1, bl2);
    if (wh + bl >= 1) {
      const gray = wh / (wh + bl);
      outRgb = [gray, gray, gray];
    } else {
      const [pr, pg, pb] = hslFloatToRgb(h, 100, 50);
      const scale = 1 - wh - bl;
      outRgb = [pr * scale + wh, pg * scale + wh, pb * scale + wh];
    }
  } else if (space === 'lab') {
    const [L1, A1, B1] = srgbToLab(r1, g1, b1);
    const [L2, A2, B2] = srgbToLab(r2, g2, b2);
    outRgb = labToSrgb(mixChannel(L1, L2), mixChannel(A1, A2), mixChannel(B1, B2));
  } else if (space === 'lch') {
    const [L1, A1, B1] = srgbToLab(r1, g1, b1);
    const [L2, A2, B2] = srgbToLab(r2, g2, b2);
    const C1 = Math.hypot(A1, B1);
    const C2 = Math.hypot(A2, B2);
    const H1 = ((Math.atan2(B1, A1) * 180) / Math.PI + 360) % 360;
    const H2 = ((Math.atan2(B2, A2) * 180) / Math.PI + 360) % 360;
    const L = mixChannel(L1, L2);
    const C = mixChannel(C1, C2);
    const H = interpolateHue(H1, H2, w1, w2, hueMethod);
    const rad = (H * Math.PI) / 180;
    outRgb = labToSrgb(L, C * Math.cos(rad), C * Math.sin(rad));
  } else if (space === 'oklab') {
    const [L1, A1, B1] = srgbToOklab(r1, g1, b1);
    const [L2, A2, B2] = srgbToOklab(r2, g2, b2);
    outRgb = oklabToSrgb(mixChannel(L1, L2), mixChannel(A1, A2), mixChannel(B1, B2));
  } else {
    // oklch
    const [L1, A1, B1] = srgbToOklab(r1, g1, b1);
    const [L2, A2, B2] = srgbToOklab(r2, g2, b2);
    const C1 = Math.hypot(A1, B1);
    const C2 = Math.hypot(A2, B2);
    const H1 = ((Math.atan2(B1, A1) * 180) / Math.PI + 360) % 360;
    const H2 = ((Math.atan2(B2, A2) * 180) / Math.PI + 360) % 360;
    const L = mixChannel(L1, L2);
    const C = mixChannel(C1, C2);
    const H = interpolateHue(H1, H2, w1, w2, hueMethod);
    const rad = (H * Math.PI) / 180;
    outRgb = oklabToSrgb(L, C * Math.cos(rad), C * Math.sin(rad));
  }

  const toByte = (v: number): number => {
    const scaled = Math.max(0, Math.min(255, v * 255));
    const floored = Math.floor(scaled);
    const frac = scaled - floored;
    if (Math.abs(frac - 0.5) < 1e-9) {
      return floored % 2 === 0 ? floored : floored + 1;
    }
    return Math.round(scaled);
  };

  return {
    argb: packArgb(toByte(outAlpha), toByte(outRgb[0]), toByte(outRgb[1]), toByte(outRgb[2])),
    name: undefined,
  };
}

function parseColorStringRaw(raw: string): { argb: number; name: string | undefined } | null {
  const trimmed = raw.trim();
  if (!trimmed) return null;

  if (/^color-mix\(/i.test(trimmed)) {
    return parseColorMixExpression(trimmed);
  }

  if (trimmed.startsWith('#')) {
    if (!HEX_COLOR_RE.test(trimmed)) return null;
    let hex = trimmed.slice(1);
    if (hex.length === 3) {
      hex = hex[0]! + hex[0]! + hex[1]! + hex[1]! + hex[2]! + hex[2]!;
    } else if (hex.length === 4) {
      hex = hex[0]! + hex[0]! + hex[1]! + hex[1]! + hex[2]! + hex[2]! + hex[3]! + hex[3]!;
    }
    const intVal = Number.parseInt(hex, 16);
    if (hex.length === 6) {
      return { argb: (0xff000000 | (intVal & 0x00ffffff)) >>> 0, name: undefined };
    }
    // CSS 8-digit hex is #RRGGBBAA
    const a = intVal & 0xff;
    return { argb: (((a << 24) | (intVal >>> 8)) >>> 0), name: undefined };
  }

  const lowered = trimmed.toLowerCase();
  const known = CSS_NAMED_COLORS[lowered];
  if (known !== undefined) {
    return { argb: known >>> 0, name: trimmed };
  }

  const rgbMatch = RGB_COMMA_RE.exec(trimmed) ?? RGB_SPACE_RE.exec(trimmed);
  if (rgbMatch) {
    const r = parseRgbChannel(rgbMatch[1]!);
    const g = parseRgbChannel(rgbMatch[2]!);
    const b = parseRgbChannel(rgbMatch[3]!);
    const a = parseAlphaChannel(rgbMatch[4]);
    return { argb: packArgb(a, r, g, b), name: undefined };
  }

  const hslMatch = HSL_COMMA_RE.exec(trimmed) ?? HSL_SPACE_RE.exec(trimmed);
  if (hslMatch) {
    const h = parseHueDeg(hslMatch[1]!);
    const s = parseHslPercent(hslMatch[2]!);
    const l = parseHslPercent(hslMatch[3]!);
    const a = parseAlphaChannel(hslMatch[4]);
    const { r, g, b } = hslToRgb(h, s, l);
    return { argb: packArgb(a, r, g, b), name: undefined };
  }

  const oklabMatch = OKLAB_RE.exec(trimmed);
  if (oklabMatch) {
    const L = oklabMatch[1]!.endsWith('%')
      ? Number.parseFloat(oklabMatch[1]!.slice(0, -1)) / 100
      : Number.parseFloat(oklabMatch[1]!);
    const aCh = oklabMatch[2]!.endsWith('%')
      ? (Number.parseFloat(oklabMatch[2]!.slice(0, -1)) / 100) * 0.4
      : Number.parseFloat(oklabMatch[2]!);
    const bCh = oklabMatch[3]!.endsWith('%')
      ? (Number.parseFloat(oklabMatch[3]!.slice(0, -1)) / 100) * 0.4
      : Number.parseFloat(oklabMatch[3]!);
    const alpha = parseAlphaChannel(oklabMatch[4]);
    const [r, g, b] = oklabToSrgb(L, aCh, bCh);
    return { argb: packArgb(alpha, r * 255, g * 255, b * 255), name: undefined };
  }

  const oklchMatch = OKLCH_RE.exec(trimmed);
  if (oklchMatch) {
    const L = oklchMatch[1]!.endsWith('%')
      ? Number.parseFloat(oklchMatch[1]!.slice(0, -1)) / 100
      : Number.parseFloat(oklchMatch[1]!);
    const C = oklchMatch[2]!.endsWith('%')
      ? (Number.parseFloat(oklchMatch[2]!.slice(0, -1)) / 100) * 0.4
      : Number.parseFloat(oklchMatch[2]!);
    const H = parseHueDeg(oklchMatch[3]!);
    const alpha = parseAlphaChannel(oklchMatch[4]);
    const rad = (H * Math.PI) / 180;
    const [r, g, b] = oklabToSrgb(L, C * Math.cos(rad), C * Math.sin(rad));
    return { argb: packArgb(alpha, r * 255, g * 255, b * 255), name: undefined };
  }

  const labMatch = LAB_RE.exec(trimmed);
  if (labMatch) {
    const L = labMatch[1]!.endsWith('%')
      ? Number.parseFloat(labMatch[1]!.slice(0, -1))
      : Number.parseFloat(labMatch[1]!);
    const aCh = labMatch[2]!.endsWith('%')
      ? (Number.parseFloat(labMatch[2]!.slice(0, -1)) / 100) * 125
      : Number.parseFloat(labMatch[2]!);
    const bCh = labMatch[3]!.endsWith('%')
      ? (Number.parseFloat(labMatch[3]!.slice(0, -1)) / 100) * 125
      : Number.parseFloat(labMatch[3]!);
    const alpha = parseAlphaChannel(labMatch[4]);
    const [r, g, b] = labToSrgb(L, aCh, bCh);
    return { argb: packArgb(alpha, r * 255, g * 255, b * 255), name: undefined };
  }

  const lchMatch = LCH_RE.exec(trimmed);
  if (lchMatch) {
    const L = lchMatch[1]!.endsWith('%')
      ? Number.parseFloat(lchMatch[1]!.slice(0, -1))
      : Number.parseFloat(lchMatch[1]!);
    const C = lchMatch[2]!.endsWith('%')
      ? (Number.parseFloat(lchMatch[2]!.slice(0, -1)) / 100) * 150
      : Number.parseFloat(lchMatch[2]!);
    const H = parseHueDeg(lchMatch[3]!);
    const alpha = parseAlphaChannel(lchMatch[4]);
    const rad = (H * Math.PI) / 180;
    const [r, g, b] = labToSrgb(L, C * Math.cos(rad), C * Math.sin(rad));
    return { argb: packArgb(alpha, r * 255, g * 255, b * 255), name: undefined };
  }

  const hwbMatch = HWB_RE.exec(trimmed);
  if (hwbMatch) {
    const h = parseHueDeg(hwbMatch[1]!);
    const wh = parseHslPercent(hwbMatch[2]!) / 100;
    const bl = parseHslPercent(hwbMatch[3]!) / 100;
    const alpha = parseAlphaChannel(hwbMatch[4]);
    let r: number;
    let g: number;
    let b: number;
    if (wh + bl >= 1) {
      const gray = wh / (wh + bl);
      r = g = b = gray;
    } else {
      const [pr, pg, pb] = hslFloatToRgb(h, 100, 50);
      const scale = 1 - wh - bl;
      r = pr * scale + wh;
      g = pg * scale + wh;
      b = pb * scale + wh;
    }
    return { argb: packArgb(alpha, r * 255, g * 255, b * 255), name: undefined };
  }

  return null;
}

export class CompatColor implements CssColorLike {
  private readonly _argb: number;
  private readonly _name: string | undefined;

  constructor(value: string | number | CssColorLike) {
    if (typeof value === 'string') {
      const parsed = parseColorStringRaw(value);
      if (!parsed) {
        throw new Error(`Invalid color: ${value}`);
      }
      this._argb = parsed.argb;
      this._name = parsed.name;
    } else if (typeof value === 'number') {
      this._argb = value >>> 0;
      this._name = undefined;
    } else if (value && typeof value === 'object' && 'argb' in value) {
      this._argb = value.argb >>> 0;
      this._name = value.name;
    } else {
      throw new Error(`Invalid color: ${String(value)}`);
    }
  }

  get a(): number {
    return (this._argb >>> 24) & 0xff;
  }

  get r(): number {
    return (this._argb >>> 16) & 0xff;
  }

  get g(): number {
    return (this._argb >>> 8) & 0xff;
  }

  get b(): number {
    return this._argb & 0xff;
  }

  get argb(): number {
    return this._argb;
  }

  get android(): number {
    return this._argb | 0;
  }

  get hex(): string {
    const rgbHex = (this._argb & 0xffffff).toString(16).padStart(6, '0').toUpperCase();
    if (this.a !== 0xff) {
      const aHex = this.a.toString(16).padStart(2, '0').toUpperCase();
      return `#${rgbHex}${aHex}`;
    }
    return `#${rgbHex}`;
  }

  get name(): string | undefined {
    return this._name;
  }

  equals(other: CssColorLike | null | undefined): boolean {
    return Boolean(other && this._argb === other.argb);
  }

  toRgbString(): string {
    return `rgba(${this.r}, ${this.g}, ${this.b}, ${(this.a / 255).toFixed(2)})`;
  }

  toString(): string {
    return this.hex;
  }
}

const VALID_CSS_COLOR_ARGB_CACHE = new Map<string, number>();
const VALID_CSS_COLOR_ARGB_CACHE_MAX = 1024;

/**
 * Fast allocation-free CSS color string parser returning packed 32-bit unsigned ARGB
 * (`0xAARRGGBB`) or `null` if invalid. Caches valid color strings (bounded) so repeated
 * hex/named color validations and equality checks allocate zero objects.
 */
export function tryParseCssColorArgb(raw: string): number | null {
  const cached = VALID_CSS_COLOR_ARGB_CACHE.get(raw);
  if (cached !== undefined) {
    return cached;
  }
  const parsed = parseColorStringRaw(raw);
  if (parsed === null) {
    return null;
  }
  if (VALID_CSS_COLOR_ARGB_CACHE.size >= VALID_CSS_COLOR_ARGB_CACHE_MAX) {
    VALID_CSS_COLOR_ARGB_CACHE.clear();
  }
  VALID_CSS_COLOR_ARGB_CACHE.set(raw, parsed.argb);
  return parsed.argb;
}

export function isCssColorValid(value: unknown): boolean {
  if (value === null || value === undefined) {
    return false;
  }
  if (typeof value === 'object' && 'argb' in value && typeof (value as CssColorLike).argb === 'number') {
    return true;
  }
  if (typeof value === 'number') {
    return Number.isFinite(value);
  }
  if (typeof value !== 'string') {
    return false;
  }
  if (tryParseCssColorArgb(value) !== null) {
    return true;
  }
  const ext = getActiveColorConstructor();
  if (ext) {
    try {
      new ext(value);
      return true;
    } catch {
      return false;
    }
  }
  return false;
}

export function parseCssColorValue(value: unknown): CssColorLike | undefined {
  if (value === undefined || value === null || value === unsetValue) {
    return undefined;
  }
  maybeAdoptColorConstructor(value);
  if (typeof value === 'object' && 'argb' in value && typeof (value as CssColorLike).argb === 'number') {
    return value as CssColorLike;
  }
  const ext = getActiveColorConstructor();
  if (typeof value === 'string') {
    if (ext) {
      try {
        return new ext(value);
      } catch {
        const parsed = parseColorStringRaw(value);
        if (parsed) {
          return new ext(parsed.argb);
        }
        throw new Error(`Invalid color: ${value}`);
      }
    }
    return new CompatColor(value);
  }
  if (typeof value === 'number') {
    if (ext) {
      return new ext(value);
    }
    return new CompatColor(value);
  }
  throw new Error(`Invalid color: ${String(value)}`);
}

/** Split space-separated CSS color tokens while keeping `rgb(...)`, `hsl(...)`, `color-mix(...)` intact. */
export function splitCssTokens(raw: string): string[] {
  const tokens: string[] = [];
  let current = '';
  let depth = 0;
  let quote: string | null = null;

  for (let i = 0; i < raw.length; i++) {
    const ch = raw[i]!;
    if (quote !== null) {
      current += ch;
      if (ch === '\\' && i + 1 < raw.length) {
        current += raw[++i]!;
        continue;
      }
      if (ch === quote) quote = null;
      continue;
    }
    if (ch === '"' || ch === "'") {
      quote = ch;
      current += ch;
      continue;
    }
    if (ch === '(') {
      depth++;
      current += ch;
      continue;
    }
    if (ch === ')' && depth > 0) {
      depth--;
      current += ch;
      continue;
    }
    if (depth === 0 && /\s/.test(ch)) {
      if (current.length > 0) {
        tokens.push(current);
        current = '';
      }
      continue;
    }
    current += ch;
  }

  if (current.length > 0) {
    tokens.push(current);
  }
  return tokens;
}

export function splitColorShorthand(value: unknown): [CssColorLike | undefined, CssColorLike | undefined, CssColorLike | undefined, CssColorLike | undefined] {
  if (value === undefined || value === null || value === unsetValue) {
    return [undefined, undefined, undefined, undefined];
  }
  if (typeof value !== 'string') {
    const c = parseCssColorValue(value);
    return [c, c, c, c];
  }
  const trimmed = value.trim();
  if (!trimmed) {
    return [undefined, undefined, undefined, undefined];
  }
  const tokens = splitCssTokens(trimmed);
  if (tokens.length === 0) {
    return [undefined, undefined, undefined, undefined];
  }
  const parsed = tokens.map((t) => parseCssColorValue(t)!);
  if (parsed.length === 1) {
    return [parsed[0], parsed[0], parsed[0], parsed[0]];
  }
  if (parsed.length === 2) {
    return [parsed[0], parsed[1], parsed[0], parsed[1]];
  }
  if (parsed.length === 3) {
    return [parsed[0], parsed[1], parsed[2], parsed[1]];
  }
  return [parsed[0], parsed[1], parsed[2], parsed[3]];
}

/* ============================================================================
 * BackgroundInternal value object
 * ============================================================================ */

export interface BackgroundInternal {
  readonly color: CssColorLike | undefined;
  readonly image: string | LinearGradient | undefined;
  readonly repeat: string;
  readonly position: string;
  readonly size: string;
  readonly borderTopColor: CssColorLike | undefined;
  readonly borderRightColor: CssColorLike | undefined;
  readonly borderBottomColor: CssColorLike | undefined;
  readonly borderLeftColor: CssColorLike | undefined;
  readonly borderTopWidth: number;
  readonly borderRightWidth: number;
  readonly borderBottomWidth: number;
  readonly borderLeftWidth: number;
  readonly borderTopLeftRadius: number;
  readonly borderTopRightRadius: number;
  readonly borderBottomRightRadius: number;
  readonly borderBottomLeftRadius: number;
  readonly clipPath: string | undefined;
  hasBorderColor(): boolean;
  hasBorderWidth(): boolean;
  hasBorderRadius(): boolean;
  isEmpty(): boolean;
}

/* ============================================================================
 * Equality & Length helpers
 * ============================================================================ */

const CSS_WIDE_KEYWORDS = new Set(['initial', 'unset', 'revert', 'inherit']);

function isCssWideKeyword(value: unknown): value is CoreTypes.CSSWideKeywords {
  return typeof value === 'string' && CSS_WIDE_KEYWORDS.has(value.trim().toLowerCase());
}

function valuesEqual(a: unknown, b: unknown): boolean {
  if (a === b) {
    return true;
  }
  if (a === null || a === undefined || b === null || b === undefined) {
    return false;
  }
  if (typeof a === 'object' && typeof b === 'object') {
    if (typeof (a as { equals?: unknown }).equals === 'function') {
      return Boolean((a as { equals: (x: unknown) => boolean }).equals(b));
    }
    if ('argb' in a && 'argb' in b) {
      return (a as CssColorLike).argb === (b as CssColorLike).argb;
    }
    if ('unit' in a && 'value' in a && 'unit' in b && 'value' in b) {
      return PercentLength.equals(a as PercentLengthType, b as PercentLengthType);
    }
  }
  if (
    (typeof a === 'number' && typeof b === 'object' && b !== null && 'unit' in b) ||
    (typeof b === 'number' && typeof a === 'object' && a !== null && 'unit' in a)
  ) {
    return PercentLength.equals(a as PercentLengthType, b as PercentLengthType);
  }
  return false;
}

function toNumericDip(val: unknown): number {
  if (typeof val === 'number') {
    return Number.isFinite(val) ? val : 0;
  }
  if (typeof val === 'string') {
    const parsed = PercentLength.parse(val);
    return toNumericDip(parsed);
  }
  if (val && typeof val === 'object' && 'unit' in val && 'value' in val) {
    const u = val as { unit: string; value: number };
    if (u.unit === 'dip' || u.unit === 'px') {
      return u.value;
    }
    return 0;
  }
  return 0;
}

function parsePercentLengthOrDefault(raw: unknown, fallback: PercentLengthType): PercentLengthType {
  if (raw === undefined || raw === null || raw === '') {
    return fallback;
  }
  if (typeof raw === 'string') {
    const trimmed = raw.trim();
    if (!trimmed) return fallback;
    try {
      return PercentLength.parse(trimmed);
    } catch {
      return raw as PercentLengthType;
    }
  }
  return raw as PercentLengthType;
}

function parseLengthOrDefault(raw: unknown, fallback: LengthType): LengthType {
  if (raw === undefined || raw === null || raw === '') {
    return fallback;
  }
  if (typeof raw === 'string') {
    const trimmed = raw.trim();
    if (!trimmed) return fallback;
    try {
      return Length.parse(trimmed);
    } catch {
      return raw as LengthType;
    }
  }
  return raw as LengthType;
}

function expandFourShorthand<T>(tokens: readonly T[]): [T, T, T, T] {
  if (tokens.length === 1) {
    return [tokens[0]!, tokens[0]!, tokens[0]!, tokens[0]!];
  }
  if (tokens.length === 2) {
    return [tokens[0]!, tokens[1]!, tokens[0]!, tokens[1]!];
  }
  if (tokens.length === 3) {
    return [tokens[0]!, tokens[1]!, tokens[2]!, tokens[1]!];
  }
  return [tokens[0]!, tokens[1]!, tokens[2]!, tokens[3]!];
}

function formatFourLengths(
  t: PercentLengthType,
  r: PercentLengthType,
  b: PercentLengthType,
  l: PercentLengthType,
): string | PercentLengthType {
  if (
    PercentLength.equals(t, r) &&
    PercentLength.equals(t, b) &&
    PercentLength.equals(t, l)
  ) {
    return t;
  }
  return `${PercentLength.convertToString(t)} ${PercentLength.convertToString(r)} ${PercentLength.convertToString(b)} ${PercentLength.convertToString(l)}`;
}

function formatFourFixedLengths(
  t: LengthType,
  r: LengthType,
  b: LengthType,
  l: LengthType,
): string | LengthType {
  if (Length.equals(t, r) && Length.equals(t, b) && Length.equals(t, l)) {
    return t;
  }
  return `${Length.convertToString(t)} ${Length.convertToString(r)} ${Length.convertToString(b)} ${Length.convertToString(l)}`;
}

export function normalizeCornerShape(value: unknown): CoreTypes.CornerShapeType | null {
  return CoreTypes.CornerShape.normalize(value);
}

export function isCornerShapeValid(value: unknown): value is CoreTypes.CornerShapeType {
  return CoreTypes.CornerShape.isValid(value);
}

export function parseCornerShape(value: string): CoreTypes.CornerShapeType {
  return CoreTypes.CornerShape.parse(value);
}

export function isIosCornerShapeValid(value: unknown): value is CoreTypes.IosCornerShapeType {
  return CoreTypes.IosCornerShape.isValid(value);
}

export function parseIosCornerShape(value: string): CoreTypes.IosCornerShapeType {
  return CoreTypes.IosCornerShape.parse(value);
}

/* ============================================================================
 * Style Class
 * ============================================================================ */

const CAMEL_TO_KEBAB_RE = /([A-Z])/g;
function camelToKebab(name: string): string {
  return name.replace(CAMEL_TO_KEBAB_RE, '-$1').toLowerCase();
}

const stylesWithVarExprs = new Set<WeakRef<Style>>();
const styleVarExprRefs = new WeakMap<Style, WeakRef<Style>>();
let cssVarMutationEpoch = 0;
let lastFlushedCssVarEpoch = 0;
let pendingCssVarRefresh = false;

function registerStyleWithVarExprs(style: Style): void {
  if (styleVarExprRefs.has(style)) {
    return;
  }
  const ref = new WeakRef(style);
  styleVarExprRefs.set(style, ref);
  stylesWithVarExprs.add(ref);
}

function unregisterStyleWithVarExprs(style: Style): void {
  const ref = styleVarExprRefs.get(style);
  if (ref) {
    stylesWithVarExprs.delete(ref);
    styleVarExprRefs.delete(style);
  }
}

/** Flush any coalesced CSS custom property refreshes onto styles that hold `var(...)` expressions. */
export function flushPendingCssVarRefreshes(): void {
  if (lastFlushedCssVarEpoch === cssVarMutationEpoch) {
    pendingCssVarRefresh = false;
    return;
  }
  pendingCssVarRefresh = false;
  lastFlushedCssVarEpoch = cssVarMutationEpoch;
  if (stylesWithVarExprs.size === 0) {
    return;
  }
  for (const ref of Array.from(stylesWithVarExprs)) {
    const s = ref.deref();
    if (!s) {
      stylesWithVarExprs.delete(ref);
      continue;
    }
    s._reapplyCssVarProps();
  }
}

function scheduleCssVarRefresh(): void {
  cssVarMutationEpoch++;
  if (stylesWithVarExprs.size === 0) {
    lastFlushedCssVarEpoch = cssVarMutationEpoch;
    return;
  }
  if (!pendingCssVarRefresh) {
    pendingCssVarRefresh = true;
    queueMicrotask(flushPendingCssVarRefreshes);
  }
}

export class Style extends Observable implements PropertyHost {
  public readonly viewRef: WeakRef<ViewBase>;
  public _localValueVersion = 0;
  public _isForwardingFromStyle = false;
  public PropertyBag: new () => Record<string, any>;

  private readonly _owner: ViewBase;
  private _inlineCssText = '';
  private _extraProps: Map<string, unknown> | null = null;
  private _percentEdges: Map<string, PercentLengthType> | null = null;
  private _varExprs: Map<string, { cssName: string; expr: string }> | null = null;
  private _isReapplyingCssVars = false;

  [key: symbol]: any;

  constructor(ownerView: ViewBase | WeakRef<ViewBase>) {
    super();
    const isWeak =
      typeof WeakRef !== 'undefined' && ownerView instanceof WeakRef;
    if (isWeak) {
      this.viewRef = ownerView;
      this._owner = ownerView.deref() as ViewBase;
    } else {
      this._owner = ownerView as ViewBase;
      this.viewRef = new WeakRef(ownerView as ViewBase);
    }
    const refObj = this.viewRef as WeakRef<ViewBase> & {
      get?: () => ViewBase | undefined;
      deref?: () => ViewBase | undefined;
    };
    if (typeof refObj.get !== 'function') {
      Object.defineProperty(refObj, 'get', {
        configurable: true,
        writable: true,
        value: () => this.viewRef.deref(),
      });
    } else if (typeof refObj.deref !== 'function') {
      Object.defineProperty(refObj, 'deref', {
        configurable: true,
        writable: true,
        value: () => refObj.get?.(),
      });
    }
    this.PropertyBag = Style.prototype.PropertyBag;
    _syncOwnerSourceKeysToStyle(this._owner, this);
  }

  get view(): ViewBase | undefined {
    return this.viewRef.deref() ?? this._owner;
  }

  get nativeViewProtected(): unknown {
    return this.view?.nativeViewProtected;
  }

  get _hasNativeView(): boolean {
    return this.view?._hasNativeView === true;
  }

  get parent(): PropertyHost | null {
    const parentView = this.view?.parent;
    return parentView ? parentView.style : null;
  }

  get _suspendNativeUpdatesCount(): number {
    return this.view?._suspendNativeUpdatesCount ?? 0;
  }

  get _suspendedUpdates(): Record<string, PropertyDescriptorLike> | null {
    return this.view?._suspendedUpdates ?? null;
  }

  _recordSuspendedUpdate(prop: PropertyDescriptorLike): void {
    this.view?._recordSuspendedUpdate(prop);
  }

  requestLayout(): void {
    this.view?.requestLayout();
  }

  eachChild(callback: (child: PropertyHost) => boolean): void {
    this.view?.eachChild((child) => {
      if (!child || !child.style) return true;
      return callback(child.style);
    });
  }

  override toString(): string {
    const v = this.view;
    return v ? `${v}.style` : '';
  }

  /* ---- CSS Variables ---- */

  private _resolveCssVarInput(
    propName: string,
    cssName: string,
    value: unknown,
  ): { resolved: unknown; unresolved: boolean } {
    if (typeof value === 'string' && (value.includes('var(') || value.includes('calc('))) {
      if (!this._isReapplyingCssVars) {
        if (!this._varExprs) this._varExprs = new Map();
        this._varExprs.set(propName, { cssName, expr: value });
        registerStyleWithVarExprs(this);
      }
      const v = this.view;
      if (!v) {
        return { resolved: undefined, unresolved: true };
      }
      const evaluated = _evaluateCssExpressions(v, cssName, value);
      if (
        evaluated === unsetValue ||
        typeof evaluated !== 'string' ||
        evaluated.trim() === '' ||
        evaluated.includes('var(')
      ) {
        return { resolved: undefined, unresolved: true };
      }
      return { resolved: evaluated, unresolved: false };
    }
    if (!this._isReapplyingCssVars && this._varExprs?.has(propName)) {
      this._varExprs.delete(propName);
      if (this._varExprs.size === 0) {
        unregisterStyleWithVarExprs(this);
      }
    }
    return { resolved: value, unresolved: false };
  }

  /** @internal Re-evaluate direct `Style` properties that were bound to `var(--...)` / `calc(...)`. */
  _reapplyCssVarProps(): void {
    if (!this._varExprs || this._varExprs.size === 0 || this._isReapplyingCssVars) {
      return;
    }
    this._isReapplyingCssVars = true;
    try {
      const self = this as unknown as Record<string, unknown>;
      for (const [propName, { expr }] of this._varExprs) {
        try {
          self[propName] = expr;
        } catch {
          // Ignore while referenced custom property is not yet defined
        }
      }
    } finally {
      this._isReapplyingCssVars = false;
    }
  }

  private _refreshSubtreeCssVarProps(): void {
    // Coalesce per microtask across all styles that actually hold `var(...)` expressions
    // instead of synchronously walking the entire view tree on every CSS variable write.
    scheduleCssVarRefresh();
  }

  setScopedCssVariable(varName: string, value: string): void {
    const v = this.view;
    if (v) {
      setCssVariable(v, varName, value, false);
      this._refreshSubtreeCssVarProps();
    }
  }

  setUnscopedCssVariable(varName: string, value: string): void {
    const v = this.view;
    if (v) {
      setCssVariable(v, varName, value, true);
      this._refreshSubtreeCssVarProps();
    }
  }

  removeScopedCssVariable(varName: string): void {
    const v = this.view;
    if (v) {
      setCssVariable(v, varName, null, false);
      this._refreshSubtreeCssVarProps();
    }
  }

  removeUnscopedCssVariable(varName: string): void {
    const v = this.view;
    if (v) {
      setCssVariable(v, varName, null, true);
      this._refreshSubtreeCssVarProps();
    }
  }

  getCssVariable(varName: string): string | null {
    const v = this.view;
    return v ? getCssVariable(v, varName) : null;
  }

  resetScopedCssVariables(): void {
    const v = this.view;
    if (v) {
      resetScopedCssVariables(v);
      this._refreshSubtreeCssVarProps();
    }
  }

  resetUnscopedCssVariables(): void {
    const v = this.view;
    if (v) {
      resetInlineCssVariables(v);
      this._refreshSubtreeCssVarProps();
    }
  }

  /* ---- cssText ---- */

  get cssText(): string {
    return this._inlineCssText;
  }

  set cssText(value: string) {
    this._inlineCssText = value ?? '';
    const v = this.view;
    if (v) {
      applyInlineStyle(v, this._inlineCssText);
    }
  }

  /* ---- ValueSource introspection ---- */

  getValueSource(propertyName: string): ValueSource {
    const v = this.view;
    if (!v) {
      return ValueSource.Default;
    }

    const animProp = CssAnimationProperty._getByCssName(propertyName);
    if (animProp) {
      if (animProp.isSet(v)) {
        const kfKey = (animProp as unknown as { _keyframeKey?: symbol })._keyframeKey;
        const localKey = (animProp as unknown as { _localKey?: symbol })._localKey;
        const cssKey = (animProp as unknown as { _cssKey?: symbol })._cssKey;
        if (kfKey && kfKey in v) return ValueSource.Keyframe;
        if (localKey && localKey in v) return ValueSource.Local;
        if (cssKey && cssKey in v) return ValueSource.Css;
      }
      return ValueSource.Default;
    }

    const kebab = camelToKebab(propertyName);
    const props = getRegisteredProperties(v);
    for (const prop of props) {
      if (
        prop.name === propertyName ||
        (prop instanceof CssProperty && prop.cssName === kebab) ||
        (prop instanceof ShorthandProperty && prop.cssName === kebab)
      ) {
        if (prop instanceof InheritedCssProperty) {
          if (prop.isLocalValueSet(v)) return ValueSource.Local;
          if (prop.isCssValueSet(v)) return ValueSource.Css;
          const inhKey = (prop as unknown as { _inheritedKey?: symbol })._inheritedKey;
          if (inhKey && inhKey in v) return ValueSource.Inherited;
          return ValueSource.Default;
        }
        if (prop instanceof CssProperty) {
          if (prop.isLocalValueSet(v)) return ValueSource.Local;
          if (prop.isCssValueSet(v)) return ValueSource.Css;
          return ValueSource.Default;
        }
        if (prop.isSet(v)) {
          return ValueSource.Local;
        }
        return ValueSource.Default;
      }
    }

    if (this._extraProps?.has(propertyName)) {
      return ValueSource.Local;
    }
    return ValueSource.Default;
  }

  /* ---- Internal helpers for property forwarding & notifications ---- */

  private _notifyChange(propName: string, newValue: unknown, oldValue: unknown): void {
    if (valuesEqual(oldValue, newValue)) {
      return;
    }
    const eventName = `${propName}Change`;
    if (this.hasListeners(eventName)) {
      this.notify<PropertyChangeData>({
        object: this,
        eventName,
        propertyName: propName,
        value: newValue,
        oldValue,
        origin: 'script',
      });
    }
    if (this.hasListeners(Observable.propertyChangeEvent)) {
      this.notifyPropertyChange(propName, newValue, oldValue);
    }
  }

  private _getViewProp(propName: string): any {
    if (this._varExprs !== null && this._varExprs.size > 0 && lastFlushedCssVarEpoch !== cssVarMutationEpoch) {
      flushPendingCssVarRefreshes();
    }
    const v = this.view as unknown as Record<string, any> | undefined;
    if (!v) return undefined;
    const regDesc = getRegisteredPropertyDescriptor(v, propName);
    if (regDesc && typeof regDesc.get === 'function') {
      return regDesc.get.call(v);
    }
    if (propName in v) {
      return v[propName];
    }
    return this._extraProps?.get(propName);
  }

  private _batchViewUpdate<T>(fn: () => T): T {
    const v = this.view as
      | (ViewBase & { _batchUpdate?: <R>(cb: () => R) => R })
      | undefined;
    if (v && typeof v._batchUpdate === 'function') {
      return v._batchUpdate(fn);
    }
    return fn();
  }

  private _setViewProp(propName: string, cssName: string, value: unknown): void {
    const v = this.view;
    if (!v) return;
    this._localValueVersion++;
    const prevForwarding = this._isForwardingFromStyle;
    this._isForwardingFromStyle = true;
    try {
      const regDesc = getRegisteredPropertyDescriptor(v, propName);
      if (value === unsetValue || value === undefined) {
        if (regDesc && typeof regDesc.set === 'function') {
          regDesc.set.call(v, unsetValue);
        } else {
          const rec = v as unknown as Record<string, any>;
          if (propName in rec) {
            rec[propName] = unsetValue;
          } else {
            this._extraProps?.delete(propName);
          }
        }
        return;
      }
      if (isCssWideKeyword(value)) {
        applyCssPropertyValue(v, cssName, value, 'local');
        return;
      }
      if (regDesc && typeof regDesc.set === 'function') {
        regDesc.set.call(v, value);
      } else {
        const rec = v as unknown as Record<string, any>;
        if (propName in rec) {
          rec[propName] = value;
        } else {
          if (!this._extraProps) this._extraProps = new Map();
          this._extraProps.set(propName, value);
        }
      }
    } finally {
      this._isForwardingFromStyle = prevForwarding;
    }
  }

  /** @internal Record an exact PercentLength value (e.g. `{ unit: '%', value: 0.05 }`) for edge properties whose View field stays numeric for layout safety. */
  _setPercentEdge(propName: string, value: PercentLengthType | undefined): void {
    if (value === undefined) {
      this._percentEdges?.delete(propName);
      return;
    }
    if (!this._percentEdges) {
      this._percentEdges = new Map();
    }
    this._percentEdges.set(propName, value);
  }

  /** @internal Read an exact PercentLength edge override if set. */
  _getPercentEdge(propName: string): PercentLengthType | undefined {
    return this._percentEdges?.get(propName);
  }

  /* ---- Color properties ---- */

  private _readColor(propName: string): CssColorLike | undefined {
    const raw = this._getViewProp(propName);
    if (raw === undefined || raw === null || raw === '') {
      return undefined;
    }
    try {
      return parseCssColorValue(raw);
    } catch {
      return undefined;
    }
  }

  private _writeColor(propName: string, cssName: string, value: unknown): void {
    const oldVal = this._readColor(propName);
    if (value === unsetValue || value === undefined) {
      if (!this._isReapplyingCssVars) this._varExprs?.delete(propName);
      this._setViewProp(propName, cssName, unsetValue);
      this._notifyChange(propName, this._readColor(propName), oldVal);
      return;
    }
    if (isCssWideKeyword(value)) {
      if (!this._isReapplyingCssVars) this._varExprs?.delete(propName);
      this._setViewProp(propName, cssName, value);
      this._notifyChange(propName, this._readColor(propName), oldVal);
      return;
    }
    const { resolved, unresolved } = this._resolveCssVarInput(propName, cssName, value);
    if (unresolved) {
      return;
    }
    const parsed = parseCssColorValue(resolved);
    if (valuesEqual(oldVal, parsed)) {
      // Ensure local override is still recorded even if equal to inherited/CSS
      const src = this.getValueSource(propName);
      if (src !== ValueSource.Local) {
        this._setViewProp(propName, cssName, parsed);
      }
      return;
    }
    this._setViewProp(propName, cssName, parsed);
    this._notifyChange(propName, this._readColor(propName), oldVal);
  }

  get color(): CssColorLike | undefined {
    return this._readColor('color');
  }
  set color(value: CssColorLike | string | UnsetValue | undefined) {
    this._writeColor('color', 'color', value);
  }

  get backgroundColor(): CssColorLike | undefined {
    return this._readColor('backgroundColor');
  }
  set backgroundColor(value: CssColorLike | string | UnsetValue | undefined) {
    this._writeColor('backgroundColor', 'background-color', value);
  }

  get tintColor(): CssColorLike | undefined {
    return this._readColor('tintColor');
  }
  set tintColor(value: CssColorLike | string | UnsetValue | undefined) {
    this._writeColor('tintColor', 'tint-color', value);
  }

  get placeholderColor(): CssColorLike | undefined {
    return this._readColor('placeholderColor');
  }
  set placeholderColor(value: CssColorLike | string | UnsetValue | undefined) {
    this._writeColor('placeholderColor', 'placeholder-color', value);
  }

  get borderTopColor(): CssColorLike | undefined {
    return this._readColor('borderTopColor');
  }
  set borderTopColor(value: CssColorLike | string | UnsetValue | undefined) {
    this._writeColor('borderTopColor', 'border-top-color', value);
  }

  get borderRightColor(): CssColorLike | undefined {
    return this._readColor('borderRightColor');
  }
  set borderRightColor(value: CssColorLike | string | UnsetValue | undefined) {
    this._writeColor('borderRightColor', 'border-right-color', value);
  }

  get borderBottomColor(): CssColorLike | undefined {
    return this._readColor('borderBottomColor');
  }
  set borderBottomColor(value: CssColorLike | string | UnsetValue | undefined) {
    this._writeColor('borderBottomColor', 'border-bottom-color', value);
  }

  get borderLeftColor(): CssColorLike | undefined {
    return this._readColor('borderLeftColor');
  }
  set borderLeftColor(value: CssColorLike | string | UnsetValue | undefined) {
    this._writeColor('borderLeftColor', 'border-left-color', value);
  }

  get borderColor(): CssColorLike | string | undefined {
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
  }
  set borderColor(value: CssColorLike | string | UnsetValue | undefined) {
    const oldVal = this.borderColor;
    if (value === unsetValue || value === undefined || isCssWideKeyword(value)) {
      if (!this._isReapplyingCssVars) this._varExprs?.delete('borderColor');
      this._setViewProp('borderColor', 'border-color', value);
      this._notifyChange('borderColor', this.borderColor, oldVal);
      return;
    }
    const { resolved, unresolved } = this._resolveCssVarInput('borderColor', 'border-color', value);
    if (unresolved) {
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
  }

  get tabTextColor(): CssColorLike | undefined {
    return this._readColor('tabTextColor');
  }
  set tabTextColor(value: CssColorLike | string | UnsetValue | undefined) {
    this._writeColor('tabTextColor', 'tab-text-color', value);
  }

  get tabBackgroundColor(): CssColorLike | undefined {
    return this._readColor('tabBackgroundColor');
  }
  set tabBackgroundColor(value: CssColorLike | string | UnsetValue | undefined) {
    this._writeColor('tabBackgroundColor', 'tab-background-color', value);
  }

  get selectedTabTextColor(): CssColorLike | undefined {
    return this._readColor('selectedTabTextColor');
  }
  set selectedTabTextColor(value: CssColorLike | string | UnsetValue | undefined) {
    this._writeColor('selectedTabTextColor', 'selected-tab-text-color', value);
  }

  get androidSelectedTabHighlightColor(): CssColorLike | undefined {
    return this._readColor('androidSelectedTabHighlightColor');
  }
  set androidSelectedTabHighlightColor(value: CssColorLike | string | UnsetValue | undefined) {
    this._writeColor('androidSelectedTabHighlightColor', 'android-selected-tab-highlight-color', value);
  }

  get separatorColor(): CssColorLike | undefined {
    return this._readColor('separatorColor');
  }
  set separatorColor(value: CssColorLike | string | UnsetValue | undefined) {
    this._writeColor('separatorColor', 'separator-color', value);
  }

  get selectedBackgroundColor(): CssColorLike | undefined {
    return this._readColor('selectedBackgroundColor');
  }
  set selectedBackgroundColor(value: CssColorLike | string | UnsetValue | undefined) {
    this._writeColor('selectedBackgroundColor', 'selected-background-color', value);
  }

  get selectedTextColor(): CssColorLike | undefined {
    return this._readColor('selectedTextColor');
  }
  set selectedTextColor(value: CssColorLike | string | UnsetValue | undefined) {
    this._writeColor('selectedTextColor', 'selected-text-color', value);
  }

  get androidStatusBarBackground(): CssColorLike | undefined {
    return this._readColor('androidStatusBarBackground');
  }
  set androidStatusBarBackground(value: CssColorLike | string | UnsetValue | undefined) {
    this._writeColor('androidStatusBarBackground', 'android-status-bar-background', value);
  }

  /* ---- Background & LinearGradient ---- */

  get background(): string {
    return String(this._getViewProp('background') ?? '');
  }
  set background(value: string | UnsetValue | undefined) {
    const oldVal = this.background;
    if (value === unsetValue || value === undefined || isCssWideKeyword(value)) {
      this._setViewProp('background', 'background', value);
      this._notifyChange('background', this.background, oldVal);
      return;
    }
    this._setViewProp('background', 'background', value);
    this._notifyChange('background', this.background, oldVal);
  }

  get backgroundImage(): string | LinearGradient | undefined {
    return this._getViewProp('backgroundImage');
  }
  set backgroundImage(value: string | LinearGradient | UnsetValue | undefined) {
    const oldVal = this.backgroundImage;
    if (value === unsetValue || value === undefined || isCssWideKeyword(value)) {
      this._setViewProp('backgroundImage', 'background-image', value);
      this._notifyChange('backgroundImage', this.backgroundImage, oldVal);
      return;
    }
    this._setViewProp('backgroundImage', 'background-image', value);
    this._notifyChange('backgroundImage', this.backgroundImage, oldVal);
  }

  get linearGradient(): LinearGradient | undefined {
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
  }
  set linearGradient(value: LinearGradient | string | UnsetValue | undefined) {
    if (value === unsetValue || value === undefined) {
      this.backgroundImage = unsetValue;
      return;
    }
    this.backgroundImage =
      typeof value === 'string' ? LinearGradient.parse(value) : value;
  }

  get backgroundRepeat(): CoreTypes.BackgroundRepeatType {
    return (this._getViewProp('backgroundRepeat') ?? 'repeat') as CoreTypes.BackgroundRepeatType;
  }
  set backgroundRepeat(value: CoreTypes.BackgroundRepeatType | UnsetValue | undefined) {
    const oldVal = this.backgroundRepeat;
    if (value !== unsetValue && value !== undefined && !isCssWideKeyword(value)) {
      const parsed = CoreTypes.BackgroundRepeat.parse(value);
      this._setViewProp('backgroundRepeat', 'background-repeat', parsed);
    } else {
      this._setViewProp('backgroundRepeat', 'background-repeat', value);
    }
    this._notifyChange('backgroundRepeat', this.backgroundRepeat, oldVal);
  }

  get backgroundSize(): string {
    return (this._getViewProp('backgroundSize') ?? 'auto') as string;
  }
  set backgroundSize(value: string | UnsetValue | undefined) {
    const oldVal = this.backgroundSize;
    this._setViewProp('backgroundSize', 'background-size', value);
    this._notifyChange('backgroundSize', this.backgroundSize, oldVal);
  }

  get backgroundPosition(): string {
    return (this._getViewProp('backgroundPosition') ?? '') as string;
  }
  set backgroundPosition(value: string | UnsetValue | undefined) {
    const oldVal = this.backgroundPosition;
    this._setViewProp('backgroundPosition', 'background-position', value);
    this._notifyChange('backgroundPosition', this.backgroundPosition, oldVal);
  }

  get backgroundInternal(): BackgroundInternal {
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
    const borderTopWidth = toNumericDip(this.borderTopWidth);
    const borderRightWidth = toNumericDip(this.borderRightWidth);
    const borderBottomWidth = toNumericDip(this.borderBottomWidth);
    const borderLeftWidth = toNumericDip(this.borderLeftWidth);
    const borderTopLeftRadius = toNumericDip(this.borderTopLeftRadius);
    const borderTopRightRadius = toNumericDip(this.borderTopRightRadius);
    const borderBottomRightRadius = toNumericDip(this.borderBottomRightRadius);
    const borderBottomLeftRadius = toNumericDip(this.borderBottomLeftRadius);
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
        return borderTopWidth > 0 || borderRightWidth > 0 || borderBottomWidth > 0 || borderLeftWidth > 0;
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
  }

  /* ---- Sizing properties ---- */

  get width(): PercentLengthType {
    return parsePercentLengthOrDefault(this._getViewProp('width'), 'auto');
  }
  set width(value: PercentLengthType | string | UnsetValue | undefined) {
    const oldVal = this.width;
    if (value === unsetValue || value === undefined || isCssWideKeyword(value)) {
      if (!this._isReapplyingCssVars) this._varExprs?.delete('width');
      this._setViewProp('width', 'width', value);
    } else {
      const { resolved, unresolved } = this._resolveCssVarInput('width', 'width', value);
      if (unresolved) return;
      const parsed = typeof resolved === 'string' ? PercentLength.parse(resolved) : resolved;
      this._setViewProp('width', 'width', parsed);
    }
    this._notifyChange('width', this.width, oldVal);
  }

  get height(): PercentLengthType {
    return parsePercentLengthOrDefault(this._getViewProp('height'), 'auto');
  }
  set height(value: PercentLengthType | string | UnsetValue | undefined) {
    const oldVal = this.height;
    if (value === unsetValue || value === undefined || isCssWideKeyword(value)) {
      if (!this._isReapplyingCssVars) this._varExprs?.delete('height');
      this._setViewProp('height', 'height', value);
    } else {
      const { resolved, unresolved } = this._resolveCssVarInput('height', 'height', value);
      if (unresolved) return;
      const parsed = typeof resolved === 'string' ? PercentLength.parse(resolved) : resolved;
      this._setViewProp('height', 'height', parsed);
    }
    this._notifyChange('height', this.height, oldVal);
  }

  get minWidth(): LengthType {
    return parseLengthOrDefault(this._getViewProp('minWidth'), 'auto');
  }
  set minWidth(value: LengthType | string | UnsetValue | undefined) {
    const oldVal = this.minWidth;
    if (value === unsetValue || value === undefined || isCssWideKeyword(value)) {
      this._setViewProp('minWidth', 'min-width', value);
    } else {
      const parsed = typeof value === 'string' ? Length.parse(value) : value;
      this._setViewProp('minWidth', 'min-width', parsed);
    }
    this._notifyChange('minWidth', this.minWidth, oldVal);
  }

  get minHeight(): LengthType {
    return parseLengthOrDefault(this._getViewProp('minHeight'), 'auto');
  }
  set minHeight(value: LengthType | string | UnsetValue | undefined) {
    const oldVal = this.minHeight;
    if (value === unsetValue || value === undefined || isCssWideKeyword(value)) {
      this._setViewProp('minHeight', 'min-height', value);
    } else {
      const parsed = typeof value === 'string' ? Length.parse(value) : value;
      this._setViewProp('minHeight', 'min-height', parsed);
    }
    this._notifyChange('minHeight', this.minHeight, oldVal);
  }

  get maxWidth(): PercentLengthType {
    return parsePercentLengthOrDefault(this._getViewProp('maxWidth'), 'auto');
  }
  set maxWidth(value: PercentLengthType | string | UnsetValue | undefined) {
    const oldVal = this.maxWidth;
    if (value === unsetValue || value === undefined || isCssWideKeyword(value)) {
      this._setViewProp('maxWidth', 'max-width', value);
    } else {
      const parsed = typeof value === 'string' ? PercentLength.parse(value) : value;
      this._setViewProp('maxWidth', 'max-width', parsed);
    }
    this._notifyChange('maxWidth', this.maxWidth, oldVal);
  }

  get maxHeight(): PercentLengthType {
    return parsePercentLengthOrDefault(this._getViewProp('maxHeight'), 'auto');
  }
  set maxHeight(value: PercentLengthType | string | UnsetValue | undefined) {
    const oldVal = this.maxHeight;
    if (value === unsetValue || value === undefined || isCssWideKeyword(value)) {
      this._setViewProp('maxHeight', 'max-height', value);
    } else {
      const parsed = typeof value === 'string' ? PercentLength.parse(value) : value;
      this._setViewProp('maxHeight', 'max-height', parsed);
    }
    this._notifyChange('maxHeight', this.maxHeight, oldVal);
  }

  /* ---- Margin properties ---- */

  private _readMarginEdge(propName: string): PercentLengthType {
    const override = this._percentEdges?.get(propName);
    if (override !== undefined) {
      return override;
    }
    return parsePercentLengthOrDefault(this._getViewProp(propName), 0);
  }

  private _writeMarginEdge(propName: string, cssName: string, value: unknown): void {
    const oldVal = this._readMarginEdge(propName);
    if (value === unsetValue || value === undefined || isCssWideKeyword(value)) {
      if (!this._isReapplyingCssVars) this._varExprs?.delete(propName);
      this._percentEdges?.delete(propName);
      this._setViewProp(propName, cssName, value);
    } else {
      const { resolved, unresolved } = this._resolveCssVarInput(propName, cssName, value);
      if (unresolved) return;
      const parsed = typeof resolved === 'string' ? PercentLength.parse(resolved) : (resolved as PercentLengthType);
      if (parsed && typeof parsed === 'object' && 'unit' in parsed) {
        this._setPercentEdge(propName, parsed);
        this._setViewProp(propName, cssName, toNumericDip(parsed));
      } else {
        this._percentEdges?.delete(propName);
        this._setViewProp(propName, cssName, parsed);
      }
    }
    this._notifyChange(propName, this._readMarginEdge(propName), oldVal);
  }

  get marginTop(): PercentLengthType {
    return this._readMarginEdge('marginTop');
  }
  set marginTop(value: PercentLengthType | string | UnsetValue | undefined) {
    this._writeMarginEdge('marginTop', 'margin-top', value);
  }

  get marginRight(): PercentLengthType {
    return this._readMarginEdge('marginRight');
  }
  set marginRight(value: PercentLengthType | string | UnsetValue | undefined) {
    this._writeMarginEdge('marginRight', 'margin-right', value);
  }

  get marginBottom(): PercentLengthType {
    return this._readMarginEdge('marginBottom');
  }
  set marginBottom(value: PercentLengthType | string | UnsetValue | undefined) {
    this._writeMarginEdge('marginBottom', 'margin-bottom', value);
  }

  get marginLeft(): PercentLengthType {
    return this._readMarginEdge('marginLeft');
  }
  set marginLeft(value: PercentLengthType | string | UnsetValue | undefined) {
    this._writeMarginEdge('marginLeft', 'margin-left', value);
  }

  get margin(): string | PercentLengthType {
    return formatFourLengths(
      this.marginTop,
      this.marginRight,
      this.marginBottom,
      this.marginLeft,
    );
  }
  set margin(value: string | PercentLengthType | UnsetValue | undefined) {
    const oldVal = this.margin;
    if (value === unsetValue || value === undefined || isCssWideKeyword(value)) {
      this._percentEdges?.delete('marginTop');
      this._percentEdges?.delete('marginRight');
      this._percentEdges?.delete('marginBottom');
      this._percentEdges?.delete('marginLeft');
      this._setViewProp('margin', 'margin', value);
      this._notifyChange('margin', this.margin, oldVal);
      return;
    }
    this._batchViewUpdate(() => {
      if (typeof value === 'string') {
        const tokens = value.trim().split(/[\s,]+/).filter(Boolean);
        const parsed = tokens.map((t) => PercentLength.parse(t));
        const [t, r, b, l] = expandFourShorthand(parsed);
        this.marginTop = t;
        this.marginRight = r;
        this.marginBottom = b;
        this.marginLeft = l;
      } else {
        this.marginTop = value;
        this.marginRight = value;
        this.marginBottom = value;
        this.marginLeft = value;
      }
    });
    this._notifyChange('margin', this.margin, oldVal);
  }

  /* ---- Padding properties ---- */

  private _readLengthEdge(propName: string): LengthType {
    const override = this._percentEdges?.get(propName);
    if (override !== undefined) {
      return override as LengthType;
    }
    return parseLengthOrDefault(this._getViewProp(propName), 0);
  }

  private _writeLengthEdge(propName: string, cssName: string, value: unknown): void {
    const oldVal = this._readLengthEdge(propName);
    if (value === unsetValue || value === undefined || isCssWideKeyword(value)) {
      if (!this._isReapplyingCssVars) this._varExprs?.delete(propName);
      this._percentEdges?.delete(propName);
      this._setViewProp(propName, cssName, value);
    } else {
      const { resolved, unresolved } = this._resolveCssVarInput(propName, cssName, value);
      if (unresolved) return;
      const parsed = typeof resolved === 'string' ? Length.parse(resolved) : (resolved as LengthType);
      if (parsed && typeof parsed === 'object' && 'unit' in parsed) {
        this._setPercentEdge(propName, parsed);
        this._setViewProp(propName, cssName, toNumericDip(parsed));
      } else {
        this._percentEdges?.delete(propName);
        this._setViewProp(propName, cssName, parsed);
      }
    }
    this._notifyChange(propName, this._readLengthEdge(propName), oldVal);
  }

  get paddingTop(): LengthType {
    return this._readLengthEdge('paddingTop');
  }
  set paddingTop(value: LengthType | string | UnsetValue | undefined) {
    this._writeLengthEdge('paddingTop', 'padding-top', value);
  }

  get paddingRight(): LengthType {
    return this._readLengthEdge('paddingRight');
  }
  set paddingRight(value: LengthType | string | UnsetValue | undefined) {
    this._writeLengthEdge('paddingRight', 'padding-right', value);
  }

  get paddingBottom(): LengthType {
    return this._readLengthEdge('paddingBottom');
  }
  set paddingBottom(value: LengthType | string | UnsetValue | undefined) {
    this._writeLengthEdge('paddingBottom', 'padding-bottom', value);
  }

  get paddingLeft(): LengthType {
    return this._readLengthEdge('paddingLeft');
  }
  set paddingLeft(value: LengthType | string | UnsetValue | undefined) {
    this._writeLengthEdge('paddingLeft', 'padding-left', value);
  }

  get padding(): string | LengthType {
    return formatFourFixedLengths(
      this.paddingTop,
      this.paddingRight,
      this.paddingBottom,
      this.paddingLeft,
    );
  }
  set padding(value: string | LengthType | UnsetValue | undefined) {
    const oldVal = this.padding;
    if (value === unsetValue || value === undefined || isCssWideKeyword(value)) {
      this._percentEdges?.delete('paddingTop');
      this._percentEdges?.delete('paddingRight');
      this._percentEdges?.delete('paddingBottom');
      this._percentEdges?.delete('paddingLeft');
      this._setViewProp('padding', 'padding', value);
      this._notifyChange('padding', this.padding, oldVal);
      return;
    }
    this._batchViewUpdate(() => {
      if (typeof value === 'string') {
        const tokens = value.trim().split(/[\s,]+/).filter(Boolean);
        const parsed = tokens.map((t) => Length.parse(t));
        const [t, r, b, l] = expandFourShorthand(parsed);
        this.paddingTop = t;
        this.paddingRight = r;
        this.paddingBottom = b;
        this.paddingLeft = l;
      } else {
        this.paddingTop = value;
        this.paddingRight = value;
        this.paddingBottom = value;
        this.paddingLeft = value;
      }
    });
    this._notifyChange('padding', this.padding, oldVal);
  }

  /* ---- Border Width & Radius properties ---- */

  get borderTopWidth(): LengthType {
    return this._readLengthEdge('borderTopWidth');
  }
  set borderTopWidth(value: LengthType | string | UnsetValue | undefined) {
    this._writeLengthEdge('borderTopWidth', 'border-top-width', value);
  }

  get borderRightWidth(): LengthType {
    return this._readLengthEdge('borderRightWidth');
  }
  set borderRightWidth(value: LengthType | string | UnsetValue | undefined) {
    this._writeLengthEdge('borderRightWidth', 'border-right-width', value);
  }

  get borderBottomWidth(): LengthType {
    return this._readLengthEdge('borderBottomWidth');
  }
  set borderBottomWidth(value: LengthType | string | UnsetValue | undefined) {
    this._writeLengthEdge('borderBottomWidth', 'border-bottom-width', value);
  }

  get borderLeftWidth(): LengthType {
    return this._readLengthEdge('borderLeftWidth');
  }
  set borderLeftWidth(value: LengthType | string | UnsetValue | undefined) {
    this._writeLengthEdge('borderLeftWidth', 'border-left-width', value);
  }

  get borderWidth(): string | LengthType {
    return formatFourFixedLengths(
      this.borderTopWidth,
      this.borderRightWidth,
      this.borderBottomWidth,
      this.borderLeftWidth,
    );
  }
  set borderWidth(value: string | LengthType | UnsetValue | undefined) {
    const oldVal = this.borderWidth;
    if (value === unsetValue || value === undefined || isCssWideKeyword(value)) {
      this._setViewProp('borderWidth', 'border-width', value);
      this._notifyChange('borderWidth', this.borderWidth, oldVal);
      return;
    }
    this._batchViewUpdate(() => {
      if (typeof value === 'string') {
        const tokens = value.trim().split(/[\s,]+/).filter(Boolean);
        const parsed = tokens.map((t) => Length.parse(t));
        const [t, r, b, l] = expandFourShorthand(parsed);
        this.borderTopWidth = t;
        this.borderRightWidth = r;
        this.borderBottomWidth = b;
        this.borderLeftWidth = l;
      } else {
        this.borderTopWidth = value;
        this.borderRightWidth = value;
        this.borderBottomWidth = value;
        this.borderLeftWidth = value;
      }
    });
    this._notifyChange('borderWidth', this.borderWidth, oldVal);
  }

  get borderTopLeftRadius(): LengthType {
    return this._readLengthEdge('borderTopLeftRadius');
  }
  set borderTopLeftRadius(value: LengthType | string | UnsetValue | undefined) {
    this._writeLengthEdge('borderTopLeftRadius', 'border-top-left-radius', value);
  }

  get borderTopRightRadius(): LengthType {
    return this._readLengthEdge('borderTopRightRadius');
  }
  set borderTopRightRadius(value: LengthType | string | UnsetValue | undefined) {
    this._writeLengthEdge('borderTopRightRadius', 'border-top-right-radius', value);
  }

  get borderBottomRightRadius(): LengthType {
    return this._readLengthEdge('borderBottomRightRadius');
  }
  set borderBottomRightRadius(value: LengthType | string | UnsetValue | undefined) {
    this._writeLengthEdge('borderBottomRightRadius', 'border-bottom-right-radius', value);
  }

  get borderBottomLeftRadius(): LengthType {
    return this._readLengthEdge('borderBottomLeftRadius');
  }
  set borderBottomLeftRadius(value: LengthType | string | UnsetValue | undefined) {
    this._writeLengthEdge('borderBottomLeftRadius', 'border-bottom-left-radius', value);
  }

  get borderRadius(): string | LengthType {
    return formatFourFixedLengths(
      this.borderTopLeftRadius,
      this.borderTopRightRadius,
      this.borderBottomRightRadius,
      this.borderBottomLeftRadius,
    );
  }
  set borderRadius(value: string | LengthType | UnsetValue | undefined) {
    const oldVal = this.borderRadius;
    if (value === unsetValue || value === undefined || isCssWideKeyword(value)) {
      this._setViewProp('borderRadius', 'border-radius', value);
      this._notifyChange('borderRadius', this.borderRadius, oldVal);
      return;
    }
    this._batchViewUpdate(() => {
      if (typeof value === 'string') {
        const tokens = value.trim().split(/[\s,]+/).filter(Boolean);
        const parsed = tokens.map((t) => Length.parse(t));
        const [tl, tr, br, bl] = expandFourShorthand(parsed);
        this.borderTopLeftRadius = tl;
        this.borderTopRightRadius = tr;
        this.borderBottomRightRadius = br;
        this.borderBottomLeftRadius = bl;
      } else {
        this.borderTopLeftRadius = value;
        this.borderTopRightRadius = value;
        this.borderBottomRightRadius = value;
        this.borderBottomLeftRadius = value;
      }
    });
    this._notifyChange('borderRadius', this.borderRadius, oldVal);
  }

  /* ---- Font & Text properties ---- */

  get fontSize(): number {
    return this._getViewProp('fontSize') as number;
  }
  set fontSize(value: number | string | UnsetValue | undefined) {
    const oldVal = this.fontSize;
    if (value === unsetValue || value === undefined || isCssWideKeyword(value)) {
      if (!this._isReapplyingCssVars) this._varExprs?.delete('fontSize');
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
  }

  get fontFamily(): string | undefined {
    return this._getViewProp('fontFamily') as string | undefined;
  }
  set fontFamily(value: string | UnsetValue | undefined) {
    const oldVal = this.fontFamily;
    this._setViewProp('fontFamily', 'font-family', value);
    this._notifyChange('fontFamily', this.fontFamily, oldVal);
  }

  get fontWeight(): FontWeightType {
    return (this._getViewProp('fontWeight') ?? FontWeight.NORMAL) as FontWeightType;
  }
  set fontWeight(value: FontWeightType | number | string | UnsetValue | undefined) {
    const oldVal = this.fontWeight;
    if (value === unsetValue || value === undefined || isCssWideKeyword(value)) {
      this._setViewProp('fontWeight', 'font-weight', value);
    } else {
      const parsed = FontWeight.parse(value);
      this._setViewProp('fontWeight', 'font-weight', parsed);
    }
    this._notifyChange('fontWeight', this.fontWeight, oldVal);
  }

  get fontStyle(): FontStyleType {
    return (this._getViewProp('fontStyle') ?? FontStyle.NORMAL) as FontStyleType;
  }
  set fontStyle(value: FontStyleType | string | UnsetValue | undefined) {
    const oldVal = this.fontStyle;
    if (value === unsetValue || value === undefined || isCssWideKeyword(value)) {
      this._setViewProp('fontStyle', 'font-style', value);
    } else {
      const parsed = FontStyle.parse(value);
      this._setViewProp('fontStyle', 'font-style', parsed);
    }
    this._notifyChange('fontStyle', this.fontStyle, oldVal);
  }

  get fontVariationSettings(): FontVariationSettingsType[] | undefined {
    return this._getViewProp('fontVariationSettings') as FontVariationSettingsType[] | undefined;
  }
  set fontVariationSettings(value: FontVariationSettingsType[] | UnsetValue | undefined) {
    const oldVal = this.fontVariationSettings;
    this._setViewProp('fontVariationSettings', 'font-variation-settings', value);
    this._notifyChange('fontVariationSettings', this.fontVariationSettings, oldVal);
  }

  get font(): string {
    return `${this.fontStyle} ${this.fontWeight} ${this.fontSize} ${this.fontFamily ?? ''}`.trim();
  }
  set font(value: string | UnsetValue | undefined) {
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
  }

  get fontInternal(): Font {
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
  }
  set fontInternal(value: Font | UnsetValue | undefined) {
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
  }

  get textAlignment(): CoreTypes.TextAlignmentType | 'initial' {
    return (this._getViewProp('textAlignment') ?? 'initial') as CoreTypes.TextAlignmentType | 'initial';
  }
  set textAlignment(value: CoreTypes.TextAlignmentType | string | UnsetValue | undefined) {
    const oldVal = this.textAlignment;
    if (value === unsetValue || value === undefined || isCssWideKeyword(value)) {
      this._setViewProp('textAlignment', 'text-align', value);
    } else {
      const parsed = CoreTypes.TextAlignment.parse(value);
      this._setViewProp('textAlignment', 'text-align', parsed);
    }
    this._notifyChange('textAlignment', this.textAlignment, oldVal);
  }

  get textDecoration(): CoreTypes.TextDecorationType {
    return (this._getViewProp('textDecoration') ?? 'none') as CoreTypes.TextDecorationType;
  }
  set textDecoration(value: CoreTypes.TextDecorationType | string | UnsetValue | undefined) {
    const oldVal = this.textDecoration;
    this._setViewProp('textDecoration', 'text-decoration', value);
    this._notifyChange('textDecoration', this.textDecoration, oldVal);
  }

  get textTransform(): CoreTypes.TextTransformType {
    return (this._getViewProp('textTransform') ?? 'none') as CoreTypes.TextTransformType;
  }
  set textTransform(value: CoreTypes.TextTransformType | string | UnsetValue | undefined) {
    const oldVal = this.textTransform;
    this._setViewProp('textTransform', 'text-transform', value);
    this._notifyChange('textTransform', this.textTransform, oldVal);
  }

  get whiteSpace(): CoreTypes.WhiteSpaceType {
    return (this._getViewProp('whiteSpace') ?? 'normal') as CoreTypes.WhiteSpaceType;
  }
  set whiteSpace(value: CoreTypes.WhiteSpaceType | string | UnsetValue | undefined) {
    const oldVal = this.whiteSpace;
    this._setViewProp('whiteSpace', 'white-space', value);
    this._notifyChange('whiteSpace', this.whiteSpace, oldVal);
  }

  get textOverflow(): CoreTypes.TextOverflowType {
    return (this._getViewProp('textOverflow') ?? 'clip') as CoreTypes.TextOverflowType;
  }
  set textOverflow(value: CoreTypes.TextOverflowType | string | UnsetValue | undefined) {
    const oldVal = this.textOverflow;
    this._setViewProp('textOverflow', 'text-overflow', value);
    this._notifyChange('textOverflow', this.textOverflow, oldVal);
  }

  get letterSpacing(): number {
    return (this._getViewProp('letterSpacing') ?? 0) as number;
  }
  set letterSpacing(value: number | string | UnsetValue | undefined) {
    const oldVal = this.letterSpacing;
    this._setViewProp('letterSpacing', 'letter-spacing', value);
    this._notifyChange('letterSpacing', this.letterSpacing, oldVal);
  }

  get lineHeight(): number {
    return (this._getViewProp('lineHeight') ?? 0) as number;
  }
  set lineHeight(value: number | string | UnsetValue | undefined) {
    const oldVal = this.lineHeight;
    this._setViewProp('lineHeight', 'line-height', value);
    this._notifyChange('lineHeight', this.lineHeight, oldVal);
  }

  get maxLines(): number {
    return (this._getViewProp('maxLines') ?? 0) as number;
  }
  set maxLines(value: number | string | UnsetValue | undefined) {
    const oldVal = this.maxLines;
    this._setViewProp('maxLines', 'max-lines', value);
    this._notifyChange('maxLines', this.maxLines, oldVal);
  }

  /* ---- Visual, Alignment, Transform & Flexbox properties ---- */

  get opacity(): number {
    return (this._getViewProp('opacity') ?? 1) as number;
  }
  set opacity(value: number | string | UnsetValue | undefined) {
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
  }

  get visibility(): CoreTypes.VisibilityType {
    return (this._getViewProp('visibility') ?? 'visible') as CoreTypes.VisibilityType;
  }
  set visibility(value: CoreTypes.VisibilityType | string | UnsetValue | undefined) {
    const oldVal = this.visibility;
    if (value === unsetValue || value === undefined || isCssWideKeyword(value)) {
      this._setViewProp('visibility', 'visibility', value);
    } else {
      const parsed = CoreTypes.Visibility.parse(value);
      this._setViewProp('visibility', 'visibility', parsed);
    }
    this._notifyChange('visibility', this.visibility, oldVal);
  }

  get horizontalAlignment(): CoreTypes.HorizontalAlignmentType {
    return (this._getViewProp('horizontalAlignment') ?? 'stretch') as CoreTypes.HorizontalAlignmentType;
  }
  set horizontalAlignment(value: CoreTypes.HorizontalAlignmentType | string | UnsetValue | undefined) {
    const oldVal = this.horizontalAlignment;
    if (value === unsetValue || value === undefined || isCssWideKeyword(value)) {
      this._setViewProp('horizontalAlignment', 'horizontal-align', value);
    } else {
      const parsed = CoreTypes.HorizontalAlignment.parse(value);
      this._setViewProp('horizontalAlignment', 'horizontal-align', parsed);
    }
    this._notifyChange('horizontalAlignment', this.horizontalAlignment, oldVal);
  }

  get verticalAlignment(): CoreTypes.VerticalAlignmentType {
    return (this._getViewProp('verticalAlignment') ?? 'stretch') as CoreTypes.VerticalAlignmentType;
  }
  set verticalAlignment(value: CoreTypes.VerticalAlignmentType | string | UnsetValue | undefined) {
    const oldVal = this.verticalAlignment;
    if (value === unsetValue || value === undefined || isCssWideKeyword(value)) {
      this._setViewProp('verticalAlignment', 'vertical-align', value);
    } else {
      const parsed = CoreTypes.VerticalAlignment.parse(value);
      this._setViewProp('verticalAlignment', 'vertical-align', parsed);
    }
    this._notifyChange('verticalAlignment', this.verticalAlignment, oldVal);
  }

  get zIndex(): number {
    return (this._getViewProp('zIndex') ?? 0) as number;
  }
  set zIndex(value: number | string | UnsetValue | undefined) {
    const oldVal = this.zIndex;
    this._setViewProp('zIndex', 'z-index', value);
    this._notifyChange('zIndex', this.zIndex, oldVal);
  }

  get clipPath(): string | undefined {
    return this._getViewProp('clipPath') as string | undefined;
  }
  set clipPath(value: string | UnsetValue | undefined) {
    const oldVal = this.clipPath;
    this._setViewProp('clipPath', 'clip-path', value);
    this._notifyChange('clipPath', this.clipPath, oldVal);
  }

  get boxShadow(): string | undefined {
    return this._getViewProp('boxShadow') as string | undefined;
  }
  set boxShadow(value: string | UnsetValue | undefined) {
    const oldVal = this.boxShadow;
    this._setViewProp('boxShadow', 'box-shadow', value);
    this._notifyChange('boxShadow', this.boxShadow, oldVal);
  }

  get direction(): CoreTypes.LayoutDirectionType | undefined {
    return this._getViewProp('direction') as CoreTypes.LayoutDirectionType | undefined;
  }
  set direction(value: CoreTypes.LayoutDirectionType | UnsetValue | undefined) {
    const oldVal = this.direction;
    this._setViewProp('direction', 'direction', value);
    this._notifyChange('direction', this.direction, oldVal);
  }

  get cornerShape(): CoreTypes.CornerShapeType | undefined {
    return this._getViewProp('cornerShape') as CoreTypes.CornerShapeType | undefined;
  }
  set cornerShape(value: CoreTypes.CornerShapeType | string | UnsetValue | undefined) {
    const oldVal = this.cornerShape;
    if (value === unsetValue || value === undefined || isCssWideKeyword(value)) {
      this._setViewProp('cornerShape', 'corner-shape', value);
    } else {
      const parsed = CoreTypes.CornerShape.parse(String(value));
      this._setViewProp('cornerShape', 'corner-shape', parsed);
    }
    this._notifyChange('cornerShape', this.cornerShape, oldVal);
  }

  get iosCornerShape(): CoreTypes.IosCornerShapeType | undefined {
    return this._getViewProp('iosCornerShape') as CoreTypes.IosCornerShapeType | undefined;
  }
  set iosCornerShape(value: CoreTypes.IosCornerShapeType | string | UnsetValue | undefined) {
    const oldVal = this.iosCornerShape;
    if (value === unsetValue || value === undefined || isCssWideKeyword(value)) {
      this._setViewProp('iosCornerShape', '-ios-corner-shape', value);
    } else {
      const parsed = CoreTypes.IosCornerShape.parse(String(value));
      this._setViewProp('iosCornerShape', '-ios-corner-shape', parsed);
    }
    this._notifyChange('iosCornerShape', this.iosCornerShape, oldVal);
  }

  get rotate(): number {
    return (this._getViewProp('rotate') ?? 0) as number;
  }
  set rotate(value: number | string | UnsetValue | undefined) {
    const oldVal = this.rotate;
    this._setViewProp('rotate', 'rotate', value);
    this._notifyChange('rotate', this.rotate, oldVal);
  }

  get rotateX(): number {
    return (this._getViewProp('rotateX') ?? 0) as number;
  }
  set rotateX(value: number | string | UnsetValue | undefined) {
    const oldVal = this.rotateX;
    this._setViewProp('rotateX', 'rotate-x', value);
    this._notifyChange('rotateX', this.rotateX, oldVal);
  }

  get rotateY(): number {
    return (this._getViewProp('rotateY') ?? 0) as number;
  }
  set rotateY(value: number | string | UnsetValue | undefined) {
    const oldVal = this.rotateY;
    this._setViewProp('rotateY', 'rotate-y', value);
    this._notifyChange('rotateY', this.rotateY, oldVal);
  }

  get scaleX(): number {
    return (this._getViewProp('scaleX') ?? 1) as number;
  }
  set scaleX(value: number | string | UnsetValue | undefined) {
    const oldVal = this.scaleX;
    this._setViewProp('scaleX', 'scale-x', value);
    this._notifyChange('scaleX', this.scaleX, oldVal);
  }

  get scaleY(): number {
    return (this._getViewProp('scaleY') ?? 1) as number;
  }
  set scaleY(value: number | string | UnsetValue | undefined) {
    const oldVal = this.scaleY;
    this._setViewProp('scaleY', 'scale-y', value);
    this._notifyChange('scaleY', this.scaleY, oldVal);
  }

  get translateX(): number {
    return (this._getViewProp('translateX') ?? 0) as number;
  }
  set translateX(value: number | string | UnsetValue | undefined) {
    const oldVal = this.translateX;
    this._setViewProp('translateX', 'translate-x', value);
    this._notifyChange('translateX', this.translateX, oldVal);
  }

  get translateY(): number {
    return (this._getViewProp('translateY') ?? 0) as number;
  }
  set translateY(value: number | string | UnsetValue | undefined) {
    const oldVal = this.translateY;
    this._setViewProp('translateY', 'translate-y', value);
    this._notifyChange('translateY', this.translateY, oldVal);
  }

  get transform(): string {
    return `translate(${this.translateX}, ${this.translateY}) scale(${this.scaleX}, ${this.scaleY}) rotate(${this.rotate})`;
  }
  set transform(value: string | UnsetValue | undefined) {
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
  }

  get flexDirection(): string {
    return (this._getViewProp('flexDirection') ?? 'column') as string;
  }
  set flexDirection(value: string | UnsetValue | undefined) {
    const oldVal = this.flexDirection;
    this._setViewProp('flexDirection', 'flex-direction', value);
    this._notifyChange('flexDirection', this.flexDirection, oldVal);
  }

  get flexWrap(): string {
    return (this._getViewProp('flexWrap') ?? 'nowrap') as string;
  }
  set flexWrap(value: string | UnsetValue | undefined) {
    const oldVal = this.flexWrap;
    this._setViewProp('flexWrap', 'flex-wrap', value);
    this._notifyChange('flexWrap', this.flexWrap, oldVal);
  }

  get justifyContent(): string {
    return (this._getViewProp('justifyContent') ?? 'flex-start') as string;
  }
  set justifyContent(value: string | UnsetValue | undefined) {
    const oldVal = this.justifyContent;
    this._setViewProp('justifyContent', 'justify-content', value);
    this._notifyChange('justifyContent', this.justifyContent, oldVal);
  }

  get alignItems(): string {
    return (this._getViewProp('alignItems') ?? 'stretch') as string;
  }
  set alignItems(value: string | UnsetValue | undefined) {
    const oldVal = this.alignItems;
    this._setViewProp('alignItems', 'align-items', value);
    this._notifyChange('alignItems', this.alignItems, oldVal);
  }

  get alignContent(): string {
    return (this._getViewProp('alignContent') ?? 'stretch') as string;
  }
  set alignContent(value: string | UnsetValue | undefined) {
    const oldVal = this.alignContent;
    this._setViewProp('alignContent', 'align-content', value);
    this._notifyChange('alignContent', this.alignContent, oldVal);
  }

  get alignSelf(): string {
    return (this._getViewProp('alignSelf') ?? 'auto') as string;
  }
  set alignSelf(value: string | UnsetValue | undefined) {
    const oldVal = this.alignSelf;
    this._setViewProp('alignSelf', 'align-self', value);
    this._notifyChange('alignSelf', this.alignSelf, oldVal);
  }

  get order(): number {
    return (this._getViewProp('order') ?? 0) as number;
  }
  set order(value: number | string | UnsetValue | undefined) {
    const oldVal = this.order;
    this._setViewProp('order', 'order', value);
    this._notifyChange('order', this.order, oldVal);
  }

  get flexGrow(): number {
    return (this._getViewProp('flexGrow') ?? 0) as number;
  }
  set flexGrow(value: number | string | UnsetValue | undefined) {
    const oldVal = this.flexGrow;
    this._setViewProp('flexGrow', 'flex-grow', value);
    this._notifyChange('flexGrow', this.flexGrow, oldVal);
  }

  get flexShrink(): number {
    return (this._getViewProp('flexShrink') ?? 1) as number;
  }
  set flexShrink(value: number | string | UnsetValue | undefined) {
    const oldVal = this.flexShrink;
    this._setViewProp('flexShrink', 'flex-shrink', value);
    this._notifyChange('flexShrink', this.flexShrink, oldVal);
  }

  get flexBasis(): PercentLengthType {
    return parsePercentLengthOrDefault(this._getViewProp('flexBasis'), 'auto');
  }
  set flexBasis(value: PercentLengthType | string | UnsetValue | undefined) {
    const oldVal = this.flexBasis;
    this._setViewProp('flexBasis', 'flex-basis', value);
    this._notifyChange('flexBasis', this.flexBasis, oldVal);
  }

  get flexWrapBefore(): boolean {
    return Boolean(this._getViewProp('flexWrapBefore'));
  }
  set flexWrapBefore(value: boolean | string | UnsetValue | undefined) {
    const oldVal = this.flexWrapBefore;
    this._setViewProp('flexWrapBefore', 'flex-wrap-before', value);
    this._notifyChange('flexWrapBefore', this.flexWrapBefore, oldVal);
  }

  get gap(): LengthType {
    return this._readLengthEdge('gap');
  }
  set gap(value: LengthType | string | UnsetValue | undefined) {
    if (typeof value === 'string') {
      const expanded = expandMasonShorthand('gap', value);
      if (expanded && this.view) {
        this._batchViewUpdate(() => {
          for (const [subProp, subVal] of expanded) {
            applyCssPropertyValue(this.view!, subProp, subVal, 'local');
          }
        });
        return;
      }
    }
    this._writeLengthEdge('gap', 'gap', value);
  }

  get rowGap(): LengthType {
    return this._readLengthEdge('rowGap');
  }
  set rowGap(value: LengthType | string | UnsetValue | undefined) {
    this._writeLengthEdge('rowGap', 'row-gap', value);
  }

  get columnGap(): LengthType {
    return this._readLengthEdge('columnGap');
  }
  set columnGap(value: LengthType | string | UnsetValue | undefined) {
    this._writeLengthEdge('columnGap', 'column-gap', value);
  }

  /* ---- Mason v2 W3C CSS Shorthands ---- */

  private _applyShorthandLocal(cssName: string, value: unknown): void {
    const v = this.view;
    if (!v) return;
    this._batchViewUpdate(() => {
      applyCssPropertyValue(v, cssName, value, 'local');
    });
  }

  get flex(): string {
    return `${this.flexGrow} ${this.flexShrink} ${typeof this.flexBasis === 'string' ? this.flexBasis : 'auto'}`;
  }
  set flex(value: string | number | UnsetValue | undefined) {
    this._applyShorthandLocal('flex', value);
  }

  get flexFlow(): string {
    return `${this.flexDirection} ${this.flexWrap}`;
  }
  set flexFlow(value: string | UnsetValue | undefined) {
    this._applyShorthandLocal('flex-flow', value);
  }

  get inset(): string {
    return `${this._getViewProp('top') ?? 'auto'} ${this._getViewProp('right') ?? 'auto'} ${this._getViewProp('bottom') ?? 'auto'} ${this._getViewProp('left') ?? 'auto'}`;
  }
  set inset(value: string | number | UnsetValue | undefined) {
    this._applyShorthandLocal('inset', value);
  }

  get insetInline(): string {
    return `${this._getViewProp('left') ?? 'auto'} ${this._getViewProp('right') ?? 'auto'}`;
  }
  set insetInline(value: string | number | UnsetValue | undefined) {
    this._applyShorthandLocal('inset-inline', value);
  }

  get insetBlock(): string {
    return `${this._getViewProp('top') ?? 'auto'} ${this._getViewProp('bottom') ?? 'auto'}`;
  }
  set insetBlock(value: string | number | UnsetValue | undefined) {
    this._applyShorthandLocal('inset-block', value);
  }

  get placeItems(): string {
    return `${this.alignItems} ${this._getViewProp('justifyItems') ?? 'stretch'}`;
  }
  set placeItems(value: string | UnsetValue | undefined) {
    this._applyShorthandLocal('place-items', value);
  }

  get placeContent(): string {
    return `${this.alignContent} ${this.justifyContent}`;
  }
  set placeContent(value: string | UnsetValue | undefined) {
    this._applyShorthandLocal('place-content', value);
  }

  get placeSelf(): string {
    return `${this.alignSelf} ${this._getViewProp('justifySelf') ?? 'auto'}`;
  }
  set placeSelf(value: string | UnsetValue | undefined) {
    this._applyShorthandLocal('place-self', value);
  }

  get marginInline(): string {
    return `${this._getViewProp('marginLeft') ?? 0} ${this._getViewProp('marginRight') ?? 0}`;
  }
  set marginInline(value: string | number | UnsetValue | undefined) {
    this._applyShorthandLocal('margin-inline', value);
  }

  get marginBlock(): string {
    return `${this._getViewProp('marginTop') ?? 0} ${this._getViewProp('marginBottom') ?? 0}`;
  }
  set marginBlock(value: string | number | UnsetValue | undefined) {
    this._applyShorthandLocal('margin-block', value);
  }

  get paddingInline(): string {
    return `${this._getViewProp('paddingLeft') ?? 0} ${this._getViewProp('paddingRight') ?? 0}`;
  }
  set paddingInline(value: string | number | UnsetValue | undefined) {
    this._applyShorthandLocal('padding-inline', value);
  }

  get paddingBlock(): string {
    return `${this._getViewProp('paddingTop') ?? 0} ${this._getViewProp('paddingBottom') ?? 0}`;
  }
  set paddingBlock(value: string | number | UnsetValue | undefined) {
    this._applyShorthandLocal('padding-block', value);
  }

  get border(): string {
    return `${this.borderTopWidth} ${this._getViewProp('borderTopStyle') ?? 'solid'} ${this.borderTopColor?.hex ?? ''}`.trim();
  }
  set border(value: string | UnsetValue | undefined) {
    this._applyShorthandLocal('border', value);
  }

  get borderTop(): string {
    return `${this.borderTopWidth} ${this._getViewProp('borderTopStyle') ?? 'solid'} ${this.borderTopColor?.hex ?? ''}`.trim();
  }
  set borderTop(value: string | UnsetValue | undefined) {
    this._applyShorthandLocal('border-top', value);
  }

  get borderRight(): string {
    return `${this.borderRightWidth} ${this._getViewProp('borderRightStyle') ?? 'solid'} ${this.borderRightColor?.hex ?? ''}`.trim();
  }
  set borderRight(value: string | UnsetValue | undefined) {
    this._applyShorthandLocal('border-right', value);
  }

  get borderBottom(): string {
    return `${this.borderBottomWidth} ${this._getViewProp('borderBottomStyle') ?? 'solid'} ${this.borderBottomColor?.hex ?? ''}`.trim();
  }
  set borderBottom(value: string | UnsetValue | undefined) {
    this._applyShorthandLocal('border-bottom', value);
  }

  get borderLeft(): string {
    return `${this.borderLeftWidth} ${this._getViewProp('borderLeftStyle') ?? 'solid'} ${this.borderLeftColor?.hex ?? ''}`.trim();
  }
  set borderLeft(value: string | UnsetValue | undefined) {
    this._applyShorthandLocal('border-left', value);
  }

  get borderStyle(): string {
    return String(this._getViewProp('borderTopStyle') ?? 'none');
  }
  set borderStyle(value: string | UnsetValue | undefined) {
    this._applyShorthandLocal('border-style', value);
  }

  get statusBarStyle(): 'light' | 'dark' | undefined {
    return this._getViewProp('statusBarStyle') as 'light' | 'dark' | undefined;
  }
  set statusBarStyle(value: 'light' | 'dark' | UnsetValue | undefined) {
    const oldVal = this.statusBarStyle;
    this._setViewProp('statusBarStyle', 'status-bar-style', value);
    this._notifyChange('statusBarStyle', this.statusBarStyle, oldVal);
  }
}

Style.prototype.PropertyBag = class {
  [property: string]: any;
};

// Install kebab-case CSS property aliases on Style.prototype
const STYLE_KEBAB_ALIASES: ReadonlyArray<readonly [string, string]> = [
  ['background-color', 'backgroundColor'],
  ['background-image', 'backgroundImage'],
  ['background-repeat', 'backgroundRepeat'],
  ['background-size', 'backgroundSize'],
  ['background-position', 'backgroundPosition'],
  ['border-color', 'borderColor'],
  ['border-top-color', 'borderTopColor'],
  ['border-right-color', 'borderRightColor'],
  ['border-bottom-color', 'borderBottomColor'],
  ['border-left-color', 'borderLeftColor'],
  ['border-width', 'borderWidth'],
  ['border-top-width', 'borderTopWidth'],
  ['border-right-width', 'borderRightWidth'],
  ['border-bottom-width', 'borderBottomWidth'],
  ['border-left-width', 'borderLeftWidth'],
  ['border-radius', 'borderRadius'],
  ['border-top-left-radius', 'borderTopLeftRadius'],
  ['border-top-right-radius', 'borderTopRightRadius'],
  ['border-bottom-right-radius', 'borderBottomRightRadius'],
  ['border-bottom-left-radius', 'borderBottomLeftRadius'],
  ['font-size', 'fontSize'],
  ['font-family', 'fontFamily'],
  ['font-weight', 'fontWeight'],
  ['font-style', 'fontStyle'],
  ['font-variation-settings', 'fontVariationSettings'],
  ['text-align', 'textAlignment'],
  ['text-decoration', 'textDecoration'],
  ['text-transform', 'textTransform'],
  ['white-space', 'whiteSpace'],
  ['text-overflow', 'textOverflow'],
  ['letter-spacing', 'letterSpacing'],
  ['line-height', 'lineHeight'],
  ['max-lines', 'maxLines'],
  ['min-width', 'minWidth'],
  ['min-height', 'minHeight'],
  ['max-width', 'maxWidth'],
  ['max-height', 'maxHeight'],
  ['margin-top', 'marginTop'],
  ['margin-right', 'marginRight'],
  ['margin-bottom', 'marginBottom'],
  ['margin-left', 'marginLeft'],
  ['padding-top', 'paddingTop'],
  ['padding-right', 'paddingRight'],
  ['padding-bottom', 'paddingBottom'],
  ['padding-left', 'paddingLeft'],
  ['horizontal-align', 'horizontalAlignment'],
  ['vertical-align', 'verticalAlignment'],
  ['z-index', 'zIndex'],
  ['clip-path', 'clipPath'],
  ['box-shadow', 'boxShadow'],
  ['corner-shape', 'cornerShape'],
  ['-ios-corner-shape', 'iosCornerShape'],
  ['ios-corner-shape', 'iosCornerShape'],
  ['rotate-x', 'rotateX'],
  ['rotate-y', 'rotateY'],
  ['scale-x', 'scaleX'],
  ['scale-y', 'scaleY'],
  ['translate-x', 'translateX'],
  ['translate-y', 'translateY'],
  ['flex-direction', 'flexDirection'],
  ['flex-wrap', 'flexWrap'],
  ['justify-content', 'justifyContent'],
  ['align-items', 'alignItems'],
  ['align-content', 'alignContent'],
  ['align-self', 'alignSelf'],
  ['flex-grow', 'flexGrow'],
  ['flex-shrink', 'flexShrink'],
  ['flex-basis', 'flexBasis'],
  ['flex-wrap-before', 'flexWrapBefore'],
  ['row-gap', 'rowGap'],
  ['column-gap', 'columnGap'],
  ['tint-color', 'tintColor'],
  ['placeholder-color', 'placeholderColor'],
  ['tab-text-color', 'tabTextColor'],
  ['tab-background-color', 'tabBackgroundColor'],
  ['selected-tab-text-color', 'selectedTabTextColor'],
  ['android-selected-tab-highlight-color', 'androidSelectedTabHighlightColor'],
  ['separator-color', 'separatorColor'],
  ['selected-background-color', 'selectedBackgroundColor'],
  ['selected-text-color', 'selectedTextColor'],
  ['status-bar-style', 'statusBarStyle'],
  ['android-status-bar-background', 'androidStatusBarBackground'],
  ['flex-flow', 'flexFlow'],
  ['inset-inline', 'insetInline'],
  ['inset-block', 'insetBlock'],
  ['place-items', 'placeItems'],
  ['place-content', 'placeContent'],
  ['place-self', 'placeSelf'],
  ['margin-inline', 'marginInline'],
  ['margin-block', 'marginBlock'],
  ['padding-inline', 'paddingInline'],
  ['padding-block', 'paddingBlock'],
  ['border-top', 'borderTop'],
  ['border-right', 'borderRight'],
  ['border-bottom', 'borderBottom'],
  ['border-left', 'borderLeft'],
  ['border-style', 'borderStyle'],
];

for (const [kebab, camel] of STYLE_KEBAB_ALIASES) {
  const desc = Object.getOwnPropertyDescriptor(Style.prototype, camel);
  if (desc) {
    const aliasDesc: PropertyDescriptor = {
      configurable: true,
      enumerable: false,
    };
    if (desc.get) {
      aliasDesc.get = desc.get;
    }
    if (desc.set) {
      aliasDesc.set = desc.set;
    }
    Object.defineProperty(Style.prototype, kebab, aliasDesc);
  }
}
