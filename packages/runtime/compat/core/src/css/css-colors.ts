/**
 * W3C CSS Color Level 4 & Level 5 parser, evaluator, and interpolator for `@ns-experiment/compat`.
 *
 * Supports:
 * - Hex colors: `#rgb`, `#rgba`, `#rrggbb`, `#rrggbbaa`
 * - All 148 CSS named colors + `transparent`
 * - `rgb()` / `rgba()` (legacy comma-separated & Color 4 space-separated with `/ alpha`)
 * - `hsl()` / `hsla()` (legacy & Color 4 space-separated, `deg`/`rad`/`grad`/`turn`)
 * - `hwb()`, `lab()`, `lch()`, `oklab()`, `oklch()`
 * - `color-mix(in srgb | srgb-linear | hsl | hwb | lab | lch | oklab | oklch [hue method], c1 p1, c2 p2)`
 *   with nested `color-mix()`, W3C percentage normalization, and premultiplied alpha interpolation
 * - `resolveCssColors()` for resolving modern color functions inside compound CSS values
 * - `interpolateCssColor()` for animations & transitions in `srgb`, `oklab`, `oklch`, `hsl`, etc.
 *
 * Zero dependencies and zero import side effects.
 */

export type ColorMixSpace =
  | 'srgb'
  | 'srgb-linear'
  | 'hsl'
  | 'hwb'
  | 'lab'
  | 'lch'
  | 'oklab'
  | 'oklch';

export type HueInterpolationMethod = 'shorter' | 'longer' | 'increasing' | 'decreasing';

export interface CssRgbaColor {
  /** Red channel `0..255`. */
  readonly r: number;
  /** Green channel `0..255`. */
  readonly g: number;
  /** Blue channel `0..255`. */
  readonly b: number;
  /** Alpha channel `0..1`. */
  readonly a: number;
}

export interface ParsedCssColor extends CssRgbaColor {
  /** Packed unsigned 32-bit `0xAARRGGBB`. */
  readonly argb: number;
  /** Alpha byte `0..255`. */
  readonly aByte: number;
  /** Original named color if parsed from a CSS color keyword. */
  readonly name: string | undefined;
}

export const CSS_NAMED_COLORS: Readonly<Record<string, number>> = Object.freeze({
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
const NUM_OR_NONE = '(?:none|[+-]?(?:\\d+\\.?\\d*|\\.\\d+)%?)';
const ANGLE_OR_NONE = '(?:none|[+-]?(?:\\d+\\.?\\d*|\\.\\d+)(?:deg|rad|grad|turn)?)';

const RGB_COMMA_RE =
  /^rgba?\(\s*([+-]?(?:\d+\.?\d*|\.\d+)%?)\s*,\s*([+-]?(?:\d+\.?\d*|\.\d+)%?)\s*,\s*([+-]?(?:\d+\.?\d*|\.\d+)%?)(?:\s*,\s*([+-]?(?:\d+\.?\d*|\.\d+)%?))?\s*\)$/i;
const RGB_SPACE_RE = new RegExp(
  `^rgba?\\(\\s*(${NUM_OR_NONE})\\s+(${NUM_OR_NONE})\\s+(${NUM_OR_NONE})(?:\\s*\\/\\s*(${NUM_OR_NONE}))?\\s*\\)$`,
  'i',
);
const HSL_COMMA_RE =
  /^hsla?\(\s*([+-]?(?:\d+\.?\d*|\.\d+)(?:deg|rad|grad|turn)?)\s*,\s*([+-]?(?:\d+\.?\d*|\.\d+)%?)\s*,\s*([+-]?(?:\d+\.?\d*|\.\d+)%?)(?:\s*,\s*([+-]?(?:\d+\.?\d*|\.\d+)%?))?\s*\)$/i;
const HSL_SPACE_RE = new RegExp(
  `^hsla?\\(\\s*(${ANGLE_OR_NONE})\\s+(${NUM_OR_NONE})\\s+(${NUM_OR_NONE})(?:\\s*\\/\\s*(${NUM_OR_NONE}))?\\s*\\)$`,
  'i',
);
const OKLAB_RE = new RegExp(
  `^oklab\\(\\s*(${NUM_OR_NONE})\\s+(${NUM_OR_NONE})\\s+(${NUM_OR_NONE})(?:\\s*\\/\\s*(${NUM_OR_NONE}))?\\s*\\)$`,
  'i',
);
const OKLCH_RE = new RegExp(
  `^oklch\\(\\s*(${NUM_OR_NONE})\\s+(${NUM_OR_NONE})\\s+(${ANGLE_OR_NONE})(?:\\s*\\/\\s*(${NUM_OR_NONE}))?\\s*\\)$`,
  'i',
);
const LAB_RE = new RegExp(
  `^lab\\(\\s*(${NUM_OR_NONE})\\s+(${NUM_OR_NONE})\\s+(${NUM_OR_NONE})(?:\\s*\\/\\s*(${NUM_OR_NONE}))?\\s*\\)$`,
  'i',
);
const LCH_RE = new RegExp(
  `^lch\\(\\s*(${NUM_OR_NONE})\\s+(${NUM_OR_NONE})\\s+(${ANGLE_OR_NONE})(?:\\s*\\/\\s*(${NUM_OR_NONE}))?\\s*\\)$`,
  'i',
);
const HWB_RE = new RegExp(
  `^hwb\\(\\s*(${ANGLE_OR_NONE})\\s+(${NUM_OR_NONE})\\s+(${NUM_OR_NONE})(?:\\s*\\/\\s*(${NUM_OR_NONE}))?\\s*\\)$`,
  'i',
);

function clampByte(n: number): number {
  if (!Number.isFinite(n)) return 0;
  return Math.max(0, Math.min(255, Math.round(n)));
}

function packArgb(a: number, r: number, g: number, b: number): number {
  return (((clampByte(a) << 24) | (clampByte(r) << 16) | (clampByte(g) << 8) | clampByte(b)) >>> 0);
}

function parseRgbChannel(token: string): number {
  if (token.toLowerCase() === 'none') return 0;
  if (token.endsWith('%')) {
    return clampByte((Number.parseFloat(token.slice(0, -1)) / 100) * 255);
  }
  return clampByte(Number.parseFloat(token));
}

function parseAlphaChannel(token: string | undefined): number {
  if (token === undefined) return 255;
  if (token.toLowerCase() === 'none') return 0;
  if (token.endsWith('%')) {
    return clampByte((Number.parseFloat(token.slice(0, -1)) / 100) * 255);
  }
  return clampByte(Number.parseFloat(token) * 255);
}

function parseAlphaFloat(token: string | undefined): number {
  if (token === undefined) return 1;
  if (token.toLowerCase() === 'none') return 0;
  if (token.endsWith('%')) {
    return Math.max(0, Math.min(1, Number.parseFloat(token.slice(0, -1)) / 100));
  }
  return Math.max(0, Math.min(1, Number.parseFloat(token)));
}

function parseHueDeg(token: string): number {
  const lower = token.toLowerCase();
  if (lower === 'none') return 0;
  if (lower.endsWith('rad')) return (Number.parseFloat(lower.slice(0, -3)) * 180) / Math.PI;
  if (lower.endsWith('grad')) return Number.parseFloat(lower.slice(0, -4)) * 0.9;
  if (lower.endsWith('turn')) return Number.parseFloat(lower.slice(0, -4)) * 360;
  if (lower.endsWith('deg')) return Number.parseFloat(lower.slice(0, -3));
  return Number.parseFloat(lower);
}

function parsePercentOrNumber(token: string, scaleForPercent = 1): number {
  if (token.toLowerCase() === 'none') return 0;
  if (token.endsWith('%')) {
    return (Number.parseFloat(token.slice(0, -1)) / 100) * scaleForPercent;
  }
  return Number.parseFloat(token);
}

function parseHslPercent(token: string): number {
  if (token.toLowerCase() === 'none') return 0;
  return token.endsWith('%') ? Number.parseFloat(token.slice(0, -1)) : Number.parseFloat(token);
}

/* ============================================================================
 * Color Space Conversions (sRGB <-> Linear sRGB, HSL, CIE Lab/LCH, OKLab/OKLCH)
 * ============================================================================ */

export function srgbToLinear(c: number): number {
  const abs = Math.abs(c);
  if (abs <= 0.04045) return c / 12.92;
  return Math.sign(c) * Math.pow((abs + 0.055) / 1.055, 2.4);
}

export function linearToSrgb(c: number): number {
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

function hslToRgbBytes(h: number, s: number, l: number): { r: number; g: number; b: number } {
  const [r, g, b] = hslFloatToRgb(h, Math.max(0, Math.min(100, s)), Math.max(0, Math.min(100, l)));
  return { r: clampByte(r * 255), g: clampByte(g * 255), b: clampByte(b * 255) };
}

export function srgbToLab(r: number, g: number, b: number): [number, number, number] {
  const lr = srgbToLinear(r);
  const lg = srgbToLinear(g);
  const lb = srgbToLinear(b);
  const x65 = 0.4123907992659595 * lr + 0.357584339383878 * lg + 0.1804807884018343 * lb;
  const y65 = 0.21263900587151036 * lr + 0.715168678767756 * lg + 0.07219231536073371 * lb;
  const z65 = 0.01933081871559185 * lr + 0.11919477979462599 * lg + 0.9505321522496607 * lb;
  // Bradford chromatic adaptation D65 -> D50
  const x50 = 1.0479298208405488 * x65 + 0.022946793341019088 * y65 - 0.05019222954313557 * z65;
  const y50 = 0.029627815688159344 * x65 + 0.990434484573249 * y65 - 0.01707382502938514 * z65;
  const z50 = -0.009243058152591178 * x65 + 0.015055144896577895 * y65 + 0.7518742899580008 * z65;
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

export function labToSrgb(L: number, a: number, b: number): [number, number, number] {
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
  const lr = 3.2409699419045213 * x65 - 1.5373831775700935 * y65 - 0.4986107602930033 * z65;
  const lg = -0.9692436362808798 * x65 + 1.8759675015077206 * y65 + 0.04155505740717561 * z65;
  const lb = 0.05563007969699361 * x65 - 0.20397695888897657 * y65 + 1.0569715142428786 * z65;
  return [linearToSrgb(lr), linearToSrgb(lg), linearToSrgb(lb)];
}

export function srgbToOklab(r: number, g: number, b: number): [number, number, number] {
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

export function oklabToSrgb(L: number, a: number, b: number): [number, number, number] {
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

function interpolateHue(
  h1: number,
  h2: number,
  w1: number,
  w2: number,
  method: HueInterpolationMethod,
): number {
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

/* ============================================================================
 * Tokenizing Helpers
 * ============================================================================ */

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

function splitTopLevelSpaces(raw: string): string[] {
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
  if (current.length > 0) tokens.push(current);
  return tokens;
}

function closingParen(value: string, open: number): number {
  let depth = 0;
  for (let i = open; i < value.length; i++) {
    if (value[i] === '(') depth++;
    else if (value[i] === ')' && --depth === 0) return i;
  }
  return -1;
}

function toMixByte(v: number): number {
  const scaled = Math.max(0, Math.min(255, v * 255));
  const floored = Math.floor(scaled);
  const frac = scaled - floored;
  if (Math.abs(frac - 0.5) < 1e-9) {
    return floored % 2 === 0 ? floored : floored + 1;
  }
  return Math.round(scaled);
}

function argbToParsedColor(argb: number, name?: string): ParsedCssColor {
  const u = argb >>> 0;
  const aByte = (u >>> 24) & 0xff;
  const r = (u >>> 16) & 0xff;
  const g = (u >>> 8) & 0xff;
  const b = u & 0xff;
  return { r, g, b, a: Math.round((aByte / 255) * 10000) / 10000, aByte, argb: u, name };
}

/* ============================================================================
 * W3C CSS Color 5 `color-mix()` Engine
 * ============================================================================ */

const VALID_RECT_SPACES = new Set<string>(['srgb', 'srgb-linear', 'lab', 'oklab']);
const VALID_POLAR_SPACES = new Set<string>(['hsl', 'hwb', 'lch', 'oklch']);
const VALID_HUE_METHODS = new Set<string>(['shorter', 'longer', 'increasing', 'decreasing']);

function parseColorRgbaFloat(raw: string): [number, number, number, number] | null {
  const trimmed = raw.trim();
  const hslMatch = HSL_COMMA_RE.exec(trimmed) ?? HSL_SPACE_RE.exec(trimmed);
  if (hslMatch) {
    const h = parseHueDeg(hslMatch[1]!);
    const s = parseHslPercent(hslMatch[2]!);
    const l = parseHslPercent(hslMatch[3]!);
    const a = parseAlphaFloat(hslMatch[4]);
    const [r, g, b] = hslFloatToRgb(h, s, l);
    return [r, g, b, a];
  }
  const parsed = parseCssColorRaw(trimmed);
  if (!parsed) return null;
  const a = ((parsed.argb >>> 24) & 0xff) / 255;
  const r = ((parsed.argb >>> 16) & 0xff) / 255;
  const g = ((parsed.argb >>> 8) & 0xff) / 255;
  const b = (parsed.argb & 0xff) / 255;
  return [r, g, b, a];
}

function mixFloatColors(
  rgba1: [number, number, number, number],
  rgba2: [number, number, number, number],
  w1: number,
  w2: number,
  alphaMultiplier: number,
  space: ColorMixSpace,
  hueMethod: HueInterpolationMethod = 'shorter',
): number {
  const [r1, g1, b1, a1] = rgba1;
  const [r2, g2, b2, a2] = rgba2;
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
    const h =
      s1 < 1e-6 && s2 >= 1e-6
        ? h2
        : s2 < 1e-6 && s1 >= 1e-6
          ? h1
          : interpolateHue(h1, h2, w1, w2, hueMethod);
    outRgb = hslFloatToRgb(h, mixChannel(s1, s2), mixChannel(l1, l2));
  } else if (space === 'hwb') {
    const [h1, s1] = rgbToHslFloat(r1, g1, b1);
    const [h2, s2] = rgbToHslFloat(r2, g2, b2);
    const wh1 = Math.min(r1, g1, b1);
    const bl1 = 1 - Math.max(r1, g1, b1);
    const wh2 = Math.min(r2, g2, b2);
    const bl2 = 1 - Math.max(r2, g2, b2);
    const h =
      s1 < 1e-6 && s2 >= 1e-6
        ? h2
        : s2 < 1e-6 && s1 >= 1e-6
          ? h1
          : interpolateHue(h1, h2, w1, w2, hueMethod);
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
    const H =
      C1 < 1e-4 && C2 >= 1e-4
        ? H2
        : C2 < 1e-4 && C1 >= 1e-4
          ? H1
          : interpolateHue(H1, H2, w1, w2, hueMethod);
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
    const H =
      C1 < 1e-5 && C2 >= 1e-5
        ? H2
        : C2 < 1e-5 && C1 >= 1e-5
          ? H1
          : interpolateHue(H1, H2, w1, w2, hueMethod);
    const rad = (H * Math.PI) / 180;
    outRgb = oklabToSrgb(L, C * Math.cos(rad), C * Math.sin(rad));
  }

  return packArgb(toMixByte(outAlpha), toMixByte(outRgb[0]), toMixByte(outRgb[1]), toMixByte(outRgb[2]));
}

function parseColorMixArg(
  arg: string,
): { rgba: [number, number, number, number]; pct: number | null } | null {
  const tokens = splitTopLevelSpaces(arg.trim());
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

function parseColorMixRaw(raw: string): { argb: number; name: string | undefined } | null {
  const trimmed = raw.trim();
  if (!/^color-mix\(/i.test(trimmed) || !trimmed.endsWith(')')) return null;
  const openIdx = trimmed.indexOf('(');
  if (closingParen(trimmed, openIdx) !== trimmed.length - 1) return null;
  const inner = trimmed.slice(openIdx + 1, -1).trim();
  const parts = splitTopLevelCommas(inner);
  if (parts.length !== 3) return null;

  const specTokens = parts[0]!.toLowerCase().split(/\s+/).filter(Boolean);
  if (specTokens[0] !== 'in' || specTokens.length < 2) return null;
  const space = specTokens[1]!;
  if (!VALID_RECT_SPACES.has(space) && !VALID_POLAR_SPACES.has(space)) return null;

  let hueMethod: HueInterpolationMethod = 'shorter';
  if (specTokens.length === 4 && specTokens[3] === 'hue' && VALID_POLAR_SPACES.has(space)) {
    if (!VALID_HUE_METHODS.has(specTokens[2]!)) return null;
    hueMethod = specTokens[2]! as HueInterpolationMethod;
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
  const alphaMultiplier = sum < 100 ? sum / 100 : 1;
  const w1 = resolvedP1 / sum;
  const w2 = resolvedP2 / sum;

  return {
    argb: mixFloatColors(
      c1.rgba,
      c2.rgba,
      w1,
      w2,
      alphaMultiplier,
      space as ColorMixSpace,
      hueMethod,
    ),
    name: undefined,
  };
}

/* ============================================================================
 * Raw CSS Color 4/5 Parser
 * ============================================================================ */

/** @internal Fast raw parser returning packed ARGB and optional color name. */
export function parseCssColorRaw(raw: string): { argb: number; name: string | undefined } | null {
  const trimmed = raw.trim();
  if (!trimmed) return null;

  if (/^color-mix\(/i.test(trimmed)) {
    return parseColorMixRaw(trimmed);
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
    const { r, g, b } = hslToRgbBytes(h, s, l);
    return { argb: packArgb(a, r, g, b), name: undefined };
  }

  const oklabMatch = OKLAB_RE.exec(trimmed);
  if (oklabMatch) {
    const L = parsePercentOrNumber(oklabMatch[1]!, 1);
    const aCh = parsePercentOrNumber(oklabMatch[2]!, 0.4);
    const bCh = parsePercentOrNumber(oklabMatch[3]!, 0.4);
    const alpha = parseAlphaChannel(oklabMatch[4]);
    const [r, g, b] = oklabToSrgb(L, aCh, bCh);
    return { argb: packArgb(alpha, r * 255, g * 255, b * 255), name: undefined };
  }

  const oklchMatch = OKLCH_RE.exec(trimmed);
  if (oklchMatch) {
    const L = parsePercentOrNumber(oklchMatch[1]!, 1);
    const C = parsePercentOrNumber(oklchMatch[2]!, 0.4);
    const H = parseHueDeg(oklchMatch[3]!);
    const alpha = parseAlphaChannel(oklchMatch[4]);
    const rad = (H * Math.PI) / 180;
    const [r, g, b] = oklabToSrgb(L, C * Math.cos(rad), C * Math.sin(rad));
    return { argb: packArgb(alpha, r * 255, g * 255, b * 255), name: undefined };
  }

  const labMatch = LAB_RE.exec(trimmed);
  if (labMatch) {
    const L = parsePercentOrNumber(labMatch[1]!, 100);
    const aCh = parsePercentOrNumber(labMatch[2]!, 125);
    const bCh = parsePercentOrNumber(labMatch[3]!, 125);
    const alpha = parseAlphaChannel(labMatch[4]);
    const [r, g, b] = labToSrgb(L, aCh, bCh);
    return { argb: packArgb(alpha, r * 255, g * 255, b * 255), name: undefined };
  }

  const lchMatch = LCH_RE.exec(trimmed);
  if (lchMatch) {
    const L = parsePercentOrNumber(lchMatch[1]!, 100);
    const C = parsePercentOrNumber(lchMatch[2]!, 150);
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

/* ============================================================================
 * Public CSS Color 4/5 API
 * ============================================================================ */

/** Parse any CSS Color 4/5 string into `{ r, g, b, a, aByte, argb, name }`, or `null` if invalid. */
export function parseCssColor(raw: string): ParsedCssColor | null {
  if (typeof raw !== 'string') return null;
  const parsed = parseCssColorRaw(raw);
  return parsed ? argbToParsedColor(parsed.argb, parsed.name) : null;
}

/** Parse any CSS Color 4/5 string into packed unsigned 32-bit `0xAARRGGBB`, or `null` if invalid. */
export function parseCssColorToArgb(raw: string): number | null {
  if (typeof raw !== 'string') return null;
  const parsed = parseCssColorRaw(raw);
  return parsed ? parsed.argb : null;
}

/** Evaluate a `color-mix(...)` expression into a `ParsedCssColor`, or `null` if invalid. */
export function evaluateColorMix(expr: string): ParsedCssColor | null {
  if (typeof expr !== 'string') return null;
  const parsed = parseColorMixRaw(expr);
  return parsed ? argbToParsedColor(parsed.argb) : null;
}

function toFloatTuple(color: string | CssRgbaColor): [number, number, number, number] | null {
  if (typeof color === 'string') {
    return parseColorRgbaFloat(color);
  }
  if (!color || typeof color !== 'object') return null;
  return [
    Math.max(0, Math.min(1, color.r / 255)),
    Math.max(0, Math.min(1, color.g / 255)),
    Math.max(0, Math.min(1, color.b / 255)),
    Math.max(0, Math.min(1, color.a)),
  ];
}

/** Mix two CSS colors at `ratio` (`0..1` weight of `c2`, default `0.5`) in `space` (default `'srgb'`). */
export function mixCssColors(
  c1: string | CssRgbaColor,
  c2: string | CssRgbaColor,
  ratio = 0.5,
  space: ColorMixSpace = 'srgb',
  hueMethod: HueInterpolationMethod = 'shorter',
): ParsedCssColor | null {
  const f1 = toFloatTuple(c1);
  const f2 = toFloatTuple(c2);
  if (!f1 || !f2) return null;
  const t = Math.max(0, Math.min(1, ratio));
  const argb = mixFloatColors(f1, f2, 1 - t, t, 1, space, hueMethod);
  return argbToParsedColor(argb);
}

/** Format a `{ r, g, b, a }` color as CSS `rgb(...)` or `rgba(...)`. */
export function formatCssRgba(color: CssRgbaColor): string {
  const r = clampByte(color.r);
  const g = clampByte(color.g);
  const b = clampByte(color.b);
  const a = Math.max(0, Math.min(1, color.a));
  if (a >= 0.9999) {
    return `rgb(${r}, ${g}, ${b})`;
  }
  const cleanA = Math.round(a * 10000) / 10000;
  return `rgba(${r}, ${g}, ${b}, ${cleanA})`;
}

/** Format a `{ r, g, b, a }` color as `#rrggbb` or `#rrggbbaa`. */
export function formatCssHex(color: CssRgbaColor): string {
  const r = clampByte(color.r);
  const g = clampByte(color.g);
  const b = clampByte(color.b);
  const aByte = clampByte(Math.max(0, Math.min(1, color.a)) * 255);
  const rgbHex = ((r << 16) | (g << 8) | b).toString(16).padStart(6, '0');
  if (aByte === 255) {
    return `#${rgbHex}`;
  }
  return `#${rgbHex}${aByte.toString(16).padStart(2, '0')}`;
}

/** Interpolate between two CSS colors at progress `t` (`0..1`), returning a CSS hex/rgba string. */
export function interpolateCssColor(
  from: string | CssRgbaColor,
  to: string | CssRgbaColor,
  t: number,
  space: ColorMixSpace = 'srgb',
  hueMethod: HueInterpolationMethod = 'shorter',
): string | null {
  const mixed = mixCssColors(from, to, t, space, hueMethod);
  if (!mixed) return null;
  if (mixed.aByte === 255) {
    return formatCssHex(mixed);
  }
  return formatCssRgba(mixed);
}

const COLOR_FUNCTION_RE = /(?<![\w-])(color-mix|oklch|oklab|lab|lch|hwb|rgba?|hsla?)\(/gi;
const LEGACY_COLOR_FN_RE = /^(rgba?|hsla?)$/i;
const VAR_RE = /var\(/i;

/**
 * Resolve modern CSS Color 4/5 functions (`color-mix()`, `oklch()`, `oklab()`, `lab()`,
 * `lch()`, `hwb()`, space-separated `rgb()`/`hsl()`) embedded in any CSS value string
 * into `rgb(...)` / `rgba(...)`, leaving unresolved `var()` calls untouched.
 */
export function resolveCssColors(
  value: string,
  customResolver?: (color: string) => string | null,
): string {
  if (!value || !value.includes('(')) {
    return value;
  }
  const toRgba =
    customResolver ??
    ((call: string): string | null => {
      const parsed = parseCssColor(call);
      return parsed ? formatCssRgba(parsed) : null;
    });
  let out = '';
  let last = 0;
  COLOR_FUNCTION_RE.lastIndex = 0;
  let match: RegExpExecArray | null;
  while ((match = COLOR_FUNCTION_RE.exec(value)) !== null) {
    const open = match.index + match[0].length - 1;
    const close = closingParen(value, open);
    if (close === -1) break;
    const call = value.slice(match.index, close + 1);
    const skip = (LEGACY_COLOR_FN_RE.test(match[1]!) && call.includes(',')) || VAR_RE.test(call);
    const replacement = skip ? null : toRgba(call);
    out += value.slice(last, match.index) + (replacement ?? call);
    last = close + 1;
    COLOR_FUNCTION_RE.lastIndex = last;
  }
  return last === 0 ? value : out + value.slice(last);
}
