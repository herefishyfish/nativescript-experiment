import { getKnownColor, isKnownName, knownColors } from './known-colors.js';

export { knownColors };

export interface WindowsColorStruct {
  readonly A: number;
  readonly R: number;
  readonly G: number;
  readonly B: number;
}

export interface IColor {
  readonly a: number;
  readonly r: number;
  readonly g: number;
  readonly b: number;
  readonly argb: number;
  readonly android: number;
  readonly windows: WindowsColorStruct;
  readonly windowsArgb: number;
  readonly hex: string;
  readonly name: string | undefined;
  equals(value: IColor | null | undefined): boolean;
  toRgbString(): string;
}

const HEX_REGEX = /^#(?:[0-9a-f]{3}|[0-9a-f]{4}|[0-9a-f]{6}|[0-9a-f]{8})$/i;
const RGB_COMMA_REGEX = /^rgba?\(\s*([+-]?\d*\.?\d+%?)\s*,\s*([+-]?\d*\.?\d+%?)\s*,\s*([+-]?\d*\.?\d+%?)(?:\s*,\s*([+-]?\d*\.?\d+%?))?\s*\)$/i;
const RGB_SPACE_REGEX = /^rgba?\(\s*([+-]?\d*\.?\d+%?)\s+([+-]?\d*\.?\d+%?)\s+([+-]?\d*\.?\d+%?)(?:\s*\/\s*([+-]?\d*\.?\d+%?))?\s*\)$/i;
const HSL_COMMA_REGEX = /^hsla?\(\s*([+-]?\d*\.?\d+(?:deg|rad|grad|turn)?)\s*,\s*([+-]?\d*\.?\d+%?)\s*,\s*([+-]?\d*\.?\d+%?)(?:\s*,\s*([+-]?\d*\.?\d+%?))?\s*\)$/i;
const HSL_SPACE_REGEX = /^hsla?\(\s*([+-]?\d*\.?\d+(?:deg|rad|grad|turn)?)\s+([+-]?\d*\.?\d+%?)\s+([+-]?\d*\.?\d+%?)(?:\s*\/\s*([+-]?\d*\.?\d+%?))?\s*\)$/i;

function clampByte(n: number): number {
  if (!Number.isFinite(n)) return 0;
  return Math.max(0, Math.min(255, Math.round(n)));
}

function packArgb(a: number, r: number, g: number, b: number): number {
  return (
    ((clampByte(a) << 24) |
      (clampByte(r) << 16) |
      (clampByte(g) << 8) |
      clampByte(b)) >>>
    0
  );
}

function parseRgbChannel(token: string): number {
  if (token.endsWith('%')) {
    return clampByte((parseFloat(token.slice(0, -1)) / 100) * 255);
  }
  return clampByte(parseFloat(token));
}

function parseAlphaChannel(token: string | undefined): number {
  if (token === undefined) return 255;
  if (token.endsWith('%')) {
    return clampByte((parseFloat(token.slice(0, -1)) / 100) * 255);
  }
  return clampByte(parseFloat(token) * 255);
}

function parseHue(token: string): number {
  const lower = token.toLowerCase();
  if (lower.endsWith('rad')) {
    return (parseFloat(lower.slice(0, -3)) * 180) / Math.PI;
  }
  if (lower.endsWith('grad')) {
    return parseFloat(lower.slice(0, -4)) * 0.9;
  }
  if (lower.endsWith('turn')) {
    return parseFloat(lower.slice(0, -4)) * 360;
  }
  if (lower.endsWith('deg')) {
    return parseFloat(lower.slice(0, -3));
  }
  return parseFloat(lower);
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

function parseHexToArgb(hexWithHash: string, order: 'rgba' | 'argb' = 'rgba'): number | null {
  if (!HEX_REGEX.test(hexWithHash)) {
    return null;
  }
  let hex = hexWithHash.slice(1);
  if (hex.length === 3) {
    hex =
      hex[0]! + hex[0]! + hex[1]! + hex[1]! + hex[2]! + hex[2]!;
  } else if (hex.length === 4) {
    hex =
      hex[0]! + hex[0]! + hex[1]! + hex[1]! + hex[2]! + hex[2]! + hex[3]! + hex[3]!;
  }

  const intVal = parseInt(hex, 16);
  if (hex.length === 6) {
    return (0xff000000 | (intVal & 0x00ffffff)) >>> 0;
  }

  if (order === 'argb') {
    return intVal >>> 0;
  }

  // CSS 8-digit hex is #RRGGBBAA
  const a = intVal & 0xff;
  return (((a << 24) | (intVal >>> 8)) >>> 0);
}

function parseHslPercent(token: string): number {
  return token.endsWith('%') ? parseFloat(token.slice(0, -1)) : parseFloat(token);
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
  const x65 = 0.4123907992659595 * lr + 0.357584339383878 * lg + 0.1804807884018343 * lb;
  const y65 = 0.21263900587151036 * lr + 0.715168678767756 * lg + 0.07219231536073371 * lb;
  const z65 = 0.01933081871559185 * lr + 0.11919477979462599 * lg + 0.9505321522496607 * lb;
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
  const x65 = 0.9554734527042182 * x50 - 0.023098536874261423 * y50 + 0.0632593086610217 * z50;
  const y65 = -0.028369706963208136 * x50 + 1.0099954580058226 * y50 + 0.021041398966943008 * z50;
  const z65 = 0.012314001688319899 * x50 - 0.020507696433477912 * y50 + 1.3303659366080753 * z50;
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

function splitTopLevelWhitespace(input: string): string[] {
  const tokens: string[] = [];
  let depth = 0;
  let current = '';
  for (let i = 0; i < input.length; i++) {
    const ch = input[i]!;
    if (ch === '(') {
      depth++;
      current += ch;
    } else if (ch === ')') {
      depth = Math.max(0, depth - 1);
      current += ch;
    } else if (/\s/.test(ch) && depth === 0) {
      if (current.length > 0) {
        tokens.push(current);
        current = '';
      }
    } else {
      current += ch;
    }
  }
  if (current.length > 0) {
    tokens.push(current);
  }
  return tokens;
}

function parseColorRgbaFloat(
  raw: string,
  hexOrder: 'rgba' | 'argb' = 'rgba',
): [number, number, number, number] | null {
  const trimmed = raw.trim();
  const hslMatch = HSL_COMMA_REGEX.exec(trimmed) ?? HSL_SPACE_REGEX.exec(trimmed);
  if (hslMatch) {
    const h = parseHue(hslMatch[1]!);
    const s = parseHslPercent(hslMatch[2]!);
    const l = parseHslPercent(hslMatch[3]!);
    const a =
      hslMatch[4] === undefined
        ? 1
        : hslMatch[4].endsWith('%')
          ? Math.max(0, Math.min(1, parseFloat(hslMatch[4].slice(0, -1)) / 100))
          : Math.max(0, Math.min(1, parseFloat(hslMatch[4])));
    const [r, g, b] = hslFloatToRgb(h, s, l);
    return [r, g, b, a];
  }
  const parsed = parseCssString(trimmed, hexOrder);
  if (!parsed) return null;
  const a = ((parsed.argb >>> 24) & 0xff) / 255;
  const r = ((parsed.argb >>> 16) & 0xff) / 255;
  const g = ((parsed.argb >>> 8) & 0xff) / 255;
  const b = (parsed.argb & 0xff) / 255;
  return [r, g, b, a];
}

function parseColorMixArg(
  arg: string,
  hexOrder: 'rgba' | 'argb' = 'rgba',
): { rgba: [number, number, number, number]; pct: number | null } | null {
  const tokens = splitTopLevelWhitespace(arg.trim());
  if (tokens.length === 0 || tokens.length > 2) return null;
  let colorStr: string;
  let pct: number | null = null;
  const isPct = (t: string) => /^[+-]?(?:\d+\.?\d*|\.\d+)%$/.test(t);
  if (tokens.length === 1) {
    colorStr = tokens[0]!;
  } else if (isPct(tokens[1]!)) {
    colorStr = tokens[0]!;
    pct = parseFloat(tokens[1]!.slice(0, -1));
  } else if (isPct(tokens[0]!)) {
    pct = parseFloat(tokens[0]!.slice(0, -1));
    colorStr = tokens[1]!;
  } else {
    return null;
  }
  if (pct !== null && (pct < 0 || pct > 100 || !Number.isFinite(pct))) return null;
  const rgba = parseColorRgbaFloat(colorStr, hexOrder);
  if (!rgba) return null;
  return { rgba, pct };
}

function parseColorMixExpression(
  raw: string,
  hexOrder: 'rgba' | 'argb' = 'rgba',
): { argb: number; name: string | undefined } | null {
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

  const c1 = parseColorMixArg(parts[1]!, hexOrder);
  const c2 = parseColorMixArg(parts[2]!, hexOrder);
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

function parseCssString(raw: string, hexOrder: 'rgba' | 'argb' = 'rgba'): { argb: number; name: string | undefined } | null {
  const trimmed = raw.trim();
  if (!trimmed) return null;

  if (/^color-mix\(/i.test(trimmed)) {
    return parseColorMixExpression(trimmed, hexOrder);
  }

  if (trimmed.startsWith('#')) {
    const argb = parseHexToArgb(trimmed, hexOrder);
    return argb === null ? null : { argb, name: undefined };
  }

  const lowered = trimmed.toLowerCase();
  const known = getKnownColor(lowered);
  if (known !== undefined) {
    return { argb: known >>> 0, name: trimmed };
  }

  const rgbMatch = RGB_COMMA_REGEX.exec(trimmed) ?? RGB_SPACE_REGEX.exec(trimmed);
  if (rgbMatch) {
    const r = parseRgbChannel(rgbMatch[1]!);
    const g = parseRgbChannel(rgbMatch[2]!);
    const b = parseRgbChannel(rgbMatch[3]!);
    const a = parseAlphaChannel(rgbMatch[4]);
    return { argb: packArgb(a, r, g, b), name: undefined };
  }

  const hslMatch = HSL_COMMA_REGEX.exec(trimmed) ?? HSL_SPACE_REGEX.exec(trimmed);
  if (hslMatch) {
    const h = parseHue(hslMatch[1]!);
    const s = parseHslPercent(hslMatch[2]!);
    const l = parseHslPercent(hslMatch[3]!);
    const a = parseAlphaChannel(hslMatch[4]);
    const { r, g, b } = hslToRgb(h, s, l);
    return { argb: packArgb(a, r, g, b), name: undefined };
  }

  return null;
}

export class Color implements IColor {
  private readonly _argb: number;
  private readonly _name: string | undefined;

  constructor(color: number);
  constructor(color: string, hexOrder?: 'rgba' | 'argb');
  constructor(color: IColor);
  constructor(a: number, r: number, g: number, b: number);
  constructor(...args: unknown[]) {
    if (args.length === 1 || (args.length === 2 && typeof args[0] === 'string')) {
      const arg = args[0];
      if (typeof arg === 'string') {
        const order = args[1] === 'argb' ? 'argb' : 'rgba';
        const parsed = parseCssString(arg, order);
        if (!parsed) {
          throw new Error(`Invalid color: ${arg}`);
        }
        this._argb = parsed.argb;
        this._name = parsed.name;
      } else if (typeof arg === 'number') {
        this._argb = arg >>> 0;
        this._name = undefined;
      } else if (arg && typeof arg === 'object' && 'argb' in arg && typeof (arg as IColor).argb === 'number') {
        this._argb = (arg as IColor).argb >>> 0;
        this._name = 'name' in arg && typeof (arg as IColor).name === 'string' ? (arg as IColor).name : undefined;
      } else {
        throw new Error('Expected 1 or 4 constructor parameters.');
      }
    } else if (args.length === 4) {
      const a = Number(args[0]);
      const r = Number(args[1]);
      const g = Number(args[2]);
      const b = Number(args[3]);
      this._argb = packArgb(a, r, g, b);
      this._name = undefined;
    } else {
      throw new Error('Expected 1 or 4 constructor parameters.');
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

  private _windows: WindowsColorStruct | undefined;

  get windows(): WindowsColorStruct {
    if (!this._windows) {
      this._windows = {
        A: this.a,
        R: this.r,
        G: this.g,
        B: this.b,
      };
    }
    return this._windows;
  }

  get windowsArgb(): number {
    return this._argb;
  }

  static fromWindowsColor(value: WindowsColorStruct): Color {
    return new Color(Math.round(value.A), Math.round(value.R), Math.round(value.G), Math.round(value.B));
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

  equals(value: IColor | null | undefined): boolean {
    return Boolean(value && this._argb === value.argb);
  }

  setAlpha(alpha: number): Color {
    return new Color(alpha, this.r, this.g, this.b);
  }

  toRgbString(): string {
    return `rgba(${this.r}, ${this.g}, ${this.b}, ${(this.a / 255).toFixed(2)})`;
  }

  toString(): string {
    return this.hex;
  }

  static equals(value1: IColor | null | undefined, value2: IColor | null | undefined): boolean {
    if (!value1 && !value2) {
      return true;
    }
    if (!value1 || !value2) {
      return false;
    }
    return value1.equals(value2);
  }

  static isValid(value: unknown): boolean {
    if (value instanceof Color) {
      return true;
    }
    if (typeof value !== 'string') {
      return false;
    }
    if (isKnownName(value.trim())) {
      return true;
    }
    return parseCssString(value) !== null;
  }

  static fromArgbHex(hex: string): Color {
    return new Color(hex, 'argb');
  }
}
