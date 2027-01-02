/**
 * Canonical CSS named colors table and color space conversion math
 * (`sRGB`, linear sRGB, HSL, CIE Lab/LCH, OKLab/OKLCH, hue interpolation).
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

export function clampColorByte(n: number): number {
  if (!Number.isFinite(n)) return 0;
  return Math.max(0, Math.min(255, Math.round(n)));
}

export function packArgb(a: number, r: number, g: number, b: number): number {
  return (
    ((clampColorByte(a) << 24) |
      (clampColorByte(r) << 16) |
      (clampColorByte(g) << 8) |
      clampColorByte(b)) >>>
    0
  );
}

/** Convert packed unsigned `0xAARRGGBB` into packed unsigned `0xRRGGBBAA`. */
export function argbToRgbaU32(argb: number): number {
  const u = argb >>> 0;
  return (((u & 0x00ffffff) << 8) | ((u >>> 24) & 0xff)) >>> 0;
}

export function toMixByte(v: number): number {
  const scaled = Math.max(0, Math.min(255, v * 255));
  const floored = Math.floor(scaled);
  const frac = scaled - floored;
  if (Math.abs(frac - 0.5) < 1e-9) {
    return floored % 2 === 0 ? floored : floored + 1;
  }
  return Math.round(scaled);
}

export function argbToParsedColor(argb: number, name?: string): ParsedCssColor {
  const u = argb >>> 0;
  const aByte = (u >>> 24) & 0xff;
  const r = (u >>> 16) & 0xff;
  const g = (u >>> 8) & 0xff;
  const b = u & 0xff;
  return { r, g, b, a: Math.round((aByte / 255) * 10000) / 10000, aByte, argb: u, name };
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

export function rgbToHslFloat(r: number, g: number, b: number): [number, number, number] {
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

export function hslFloatToRgb(h: number, s: number, l: number): [number, number, number] {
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

export function hslToRgbBytes(h: number, s: number, l: number): { r: number; g: number; b: number } {
  const [r, g, b] = hslFloatToRgb(h, Math.max(0, Math.min(100, s)), Math.max(0, Math.min(100, l)));
  return {
    r: clampColorByte(r * 255),
    g: clampColorByte(g * 255),
    b: clampColorByte(b * 255),
  };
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

export function interpolateHue(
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
