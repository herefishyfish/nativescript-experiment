/**
 * Canonical W3C CSS Color Level 4 & Level 5 parser, evaluator, and interpolator shared
 * across `@ns-experiment/layout-mason` and `@ns-experiment/compat`.
 *
 * Supports:
 * - Hex colors: `#rgb`, `#rgba`, `#rrggbb`, `#rrggbbaa`
 * - All 148 CSS named colors + `transparent`
 * - `rgb()` / `rgba()` (legacy comma-separated & Color 4 space-separated with `/ alpha`)
 * - `hsl()` / `hsla()` (legacy & Color 4 space-separated, `deg`/`rad`/`grad`/`turn`)
 * - `hwb()`, `lab()`, `lch()`, `oklab()`, `oklch()`
 * - `color-mix(in srgb | srgb-linear | hsl | hwb | lab | lch | oklab | oklch [hue method], c1 p1, c2 p2)`
 * - `resolveCssColors()` & `interpolateCssColor()`
 *
 * Zero dependencies and zero import side effects.
 */

import {
  CSS_NAMED_COLORS,
  argbToParsedColor,
  argbToRgbaU32,
  clampColorByte,
  hslFloatToRgb,
  hslToRgbBytes,
  interpolateHue,
  labToSrgb,
  linearToSrgb,
  oklabToSrgb,
  packArgb,
  rgbToHslFloat,
  srgbToLab,
  srgbToLinear,
  srgbToOklab,
  toMixByte,
  type ColorMixSpace,
  type CssRgbaColor,
  type HueInterpolationMethod,
  type ParsedCssColor,
} from './css-color-spaces.js';

export {
  CSS_NAMED_COLORS,
  argbToRgbaU32,
  labToSrgb,
  linearToSrgb,
  oklabToSrgb,
  srgbToLab,
  srgbToLinear,
  srgbToOklab,
  type ColorMixSpace,
  type CssRgbaColor,
  type HueInterpolationMethod,
  type ParsedCssColor,
};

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

function parseRgbChannel(token: string): number {
  if (token.toLowerCase() === 'none') return 0;
  if (token.endsWith('%')) {
    return clampColorByte((Number.parseFloat(token.slice(0, -1)) / 100) * 255);
  }
  return clampColorByte(Number.parseFloat(token));
}

function parseAlphaChannel(token: string | undefined): number {
  if (token === undefined) return 255;
  if (token.toLowerCase() === 'none') return 0;
  if (token.endsWith('%')) {
    return clampColorByte((Number.parseFloat(token.slice(0, -1)) / 100) * 255);
  }
  return clampColorByte(Number.parseFloat(token) * 255);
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

export function splitTopLevelSpaces(raw: string): string[] {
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
  const r = clampColorByte(color.r);
  const g = clampColorByte(color.g);
  const b = clampColorByte(color.b);
  const a = Math.max(0, Math.min(1, color.a));
  if (a >= 0.9999) {
    return `rgb(${r}, ${g}, ${b})`;
  }
  const cleanA = Math.round(a * 10000) / 10000;
  return `rgba(${r}, ${g}, ${b}, ${cleanA})`;
}

/** Format a `{ r, g, b, a }` color as `#rrggbb` or `#rrggbbaa`. */
export function formatCssHex(color: CssRgbaColor): string {
  const r = clampColorByte(color.r);
  const g = clampColorByte(color.g);
  const b = clampColorByte(color.b);
  const aByte = clampColorByte(Math.max(0, Math.min(1, color.a)) * 255);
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
