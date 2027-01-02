export const NAMED_COLORS: Readonly<Record<string, number>> = Object.freeze({
  transparent: 0x00000000,
  black: 0x000000ff,
  white: 0xffffffff,
  red: 0xff0000ff,
  green: 0x008000ff,
  blue: 0x0000ffff,
  gray: 0x808080ff,
  grey: 0x808080ff,
  lightgray: 0xd3d3d3ff,
  darkgray: 0xa9a9a9ff,
  silver: 0xc0c0c0ff,
  yellow: 0xffff00ff,
  orange: 0xffa500ff,
  purple: 0x800080ff,
  cyan: 0x00ffffff,
  aqua: 0x00ffffff,
  magenta: 0xff00ffff,
  fuchsia: 0xff00ffff,
  pink: 0xffc0cbff,
  navy: 0x000080ff,
  teal: 0x008080ff,
  lime: 0x00ff00ff,
  maroon: 0x800000ff,
  olive: 0x808000ff,
});

function clampByte(v: number): number {
  return Math.min(255, Math.max(0, Math.round(v)));
}

function packRgba(r: number, g: number, b: number, a: number): number {
  return (((clampByte(r) << 24) | (clampByte(g) << 16) | (clampByte(b) << 8) | clampByte(a)) >>> 0);
}

function parseCssAngleDeg(raw: string): number | null {
  const s = raw.trim().toLowerCase();
  if (s === 'none') return 0;
  const m = /^([+-]?(?:\d+\.?\d*|\.\d+)(?:e[+-]?\d+)?)(deg|rad|grad|turn)?$/i.exec(s);
  if (!m) return null;
  const n = Number.parseFloat(m[1]!);
  if (!Number.isFinite(n)) return null;
  switch (m[2]?.toLowerCase()) {
    case 'rad':
      return (n * 180) / Math.PI;
    case 'grad':
      return n * 0.9;
    case 'turn':
      return n * 360;
    case 'deg':
    default:
      return n;
  }
}

function parseAlphaToken(raw: string | undefined): number | null {
  if (raw === undefined) return 255;
  const s = raw.trim().toLowerCase();
  if (s === 'none') return 0;
  if (s.endsWith('%')) {
    const p = Number.parseFloat(s.slice(0, -1));
    return Number.isFinite(p) ? clampByte((p / 100) * 255) : null;
  }
  const n = Number.parseFloat(s);
  return Number.isFinite(n) ? clampByte(n * 255) : null;
}

function parseColorChannel(raw: string, percentScale: number): number | null {
  const s = raw.trim().toLowerCase();
  if (s === 'none') return 0;
  if (s.endsWith('%')) {
    const p = Number.parseFloat(s.slice(0, -1));
    return Number.isFinite(p) ? (p / 100) * percentScale : null;
  }
  const n = Number.parseFloat(s);
  return Number.isFinite(n) ? n : null;
}

function splitColorFuncArgs(inner: string): { readonly comps: string[]; readonly alpha: string | undefined } | null {
  const trimmed = inner.trim();
  if (!trimmed) return null;
  if (trimmed.includes(',')) {
    const parts = trimmed.split(',').map((p) => p.trim()).filter(Boolean);
    if (parts.length < 3 || parts.length > 4) return null;
    return { comps: parts.slice(0, 3), alpha: parts[3] };
  }
  const slashIdx = trimmed.indexOf('/');
  const mainPart = slashIdx === -1 ? trimmed : trimmed.slice(0, slashIdx).trim();
  const alphaPart = slashIdx === -1 ? undefined : trimmed.slice(slashIdx + 1).trim();
  if (slashIdx !== -1 && (!alphaPart || alphaPart.includes('/'))) return null;
  const comps = mainPart.split(/\s+/).filter(Boolean);
  if (comps.length !== 3) return null;
  return { comps, alpha: alphaPart };
}

function hslToRgb(hDeg: number, sPct: number, lPct: number): [number, number, number] {
  const h = (((hDeg % 360) + 360) % 360) / 60;
  const s = Math.min(1, Math.max(0, sPct / 100));
  const l = Math.min(1, Math.max(0, lPct / 100));
  const c = (1 - Math.abs(2 * l - 1)) * s;
  const x = c * (1 - Math.abs((h % 2) - 1));
  const m = l - c / 2;
  let r = 0, g = 0, b = 0;
  if (h < 1) { r = c; g = x; }
  else if (h < 2) { r = x; g = c; }
  else if (h < 3) { g = c; b = x; }
  else if (h < 4) { g = x; b = c; }
  else if (h < 5) { r = x; b = c; }
  else { r = c; b = x; }
  return [(r + m) * 255, (g + m) * 255, (b + m) * 255];
}

function linearToSrgbByte(c: number): number {
  const v = Math.min(1, Math.max(0, c));
  const s = v <= 0.0031308 ? 12.92 * v : 1.055 * Math.pow(v, 1 / 2.4) - 0.055;
  return clampByte(s * 255);
}

function oklabToRgba(L: number, a: number, b: number, alphaByte: number): number {
  const l_ = L + 0.3963377774 * a + 0.2158037573 * b;
  const m_ = L - 0.1055613458 * a - 0.0638541728 * b;
  const s_ = L - 0.0894841775 * a - 1.2914855480 * b;
  const l = l_ * l_ * l_;
  const m = m_ * m_ * m_;
  const s = s_ * s_ * s_;
  const lr = +4.0767416621 * l - 3.3077115913 * m + 0.2309699292 * s;
  const lg = -1.2684380046 * l + 2.6097574011 * m - 0.3413193965 * s;
  const lb = -0.0041960863 * l - 0.7034186147 * m + 1.7076147010 * s;
  return packRgba(linearToSrgbByte(lr), linearToSrgbByte(lg), linearToSrgbByte(lb), alphaByte);
}

/**
 * Parses CSS Color 4 strings into packed `0xRRGGBBAA` uint32:
 * - Compact named colors (`NAMED_COLORS`)
 * - Hex: `#rgb`, `#rgba`, `#rrggbb`, `#rrggbbaa`
 * - `rgb()` / `rgba()` (legacy comma and modern space + `/ alpha`, numbers & `%`)
 * - `hsl()` / `hsla()`, `hwb()`, `oklab()`, `oklch()`
 * (Full 148 CSS named colors are handled natively in Rust via `csscolorparser` over opcode `0x25`.)
 */
export function parseRgba(value: unknown): number | null {
  if (typeof value === 'number' && Number.isFinite(value)) return value >>> 0;
  if (typeof value !== 'string') return null;
  const s = value.trim();
  if (!s) return null;
  const named = NAMED_COLORS[s.toLowerCase()];
  if (named !== undefined) return named;

  if (s.startsWith('#')) {
    const hex = s.slice(1);
    if (!/^[0-9a-fA-F]+$/.test(hex)) return null;
    if (hex.length === 3) {
      const r = Number.parseInt(hex[0]! + hex[0]!, 16);
      const g = Number.parseInt(hex[1]! + hex[1]!, 16);
      const b = Number.parseInt(hex[2]! + hex[2]!, 16);
      return ((r << 24) | (g << 16) | (b << 8) | 0xff) >>> 0;
    }
    if (hex.length === 4) {
      const r = Number.parseInt(hex[0]! + hex[0]!, 16);
      const g = Number.parseInt(hex[1]! + hex[1]!, 16);
      const b = Number.parseInt(hex[2]! + hex[2]!, 16);
      const a = Number.parseInt(hex[3]! + hex[3]!, 16);
      return ((r << 24) | (g << 16) | (b << 8) | a) >>> 0;
    }
    if (hex.length === 6) {
      const n = Number.parseInt(hex, 16);
      return ((n << 8) | 0xff) >>> 0;
    }
    if (hex.length === 8) {
      return Number.parseInt(hex, 16) >>> 0;
    }
    return null;
  }

  const fnMatch = /^([a-z]+)\(([^)]+)\)$/i.exec(s);
  if (!fnMatch) return null;
  const fnName = fnMatch[1]!.toLowerCase();
  const parsedArgs = splitColorFuncArgs(fnMatch[2]!);
  if (!parsedArgs) return null;
  const { comps, alpha: alphaRaw } = parsedArgs;
  const alphaByte = parseAlphaToken(alphaRaw);
  if (alphaByte === null) return null;

  switch (fnName) {
    case 'rgb':
    case 'rgba': {
      const r = parseColorChannel(comps[0]!, 255);
      const g = parseColorChannel(comps[1]!, 255);
      const b = parseColorChannel(comps[2]!, 255);
      if (r === null || g === null || b === null) return null;
      return packRgba(r, g, b, alphaByte);
    }
    case 'hsl':
    case 'hsla': {
      const h = parseCssAngleDeg(comps[0]!);
      const sat = parseColorChannel(comps[1]!, 100);
      const lig = parseColorChannel(comps[2]!, 100);
      if (h === null || sat === null || lig === null) return null;
      const [r, g, b] = hslToRgb(h, sat, lig);
      return packRgba(r, g, b, alphaByte);
    }
    case 'hwb': {
      const h = parseCssAngleDeg(comps[0]!);
      const wRaw = parseColorChannel(comps[1]!, 100);
      const bRaw = parseColorChannel(comps[2]!, 100);
      if (h === null || wRaw === null || bRaw === null) return null;
      const w = Math.min(1, Math.max(0, wRaw / 100));
      const bl = Math.min(1, Math.max(0, bRaw / 100));
      if (w + bl >= 1) {
        const gray = (w / (w + bl)) * 255;
        return packRgba(gray, gray, gray, alphaByte);
      }
      const [r0, g0, b0] = hslToRgb(h, 100, 50);
      const factor = 1 - w - bl;
      return packRgba(
        (r0 / 255 * factor + w) * 255,
        (g0 / 255 * factor + w) * 255,
        (b0 / 255 * factor + w) * 255,
        alphaByte,
      );
    }
    case 'oklab': {
      const L = parseColorChannel(comps[0]!, 1);
      const a = parseColorChannel(comps[1]!, 0.4);
      const b = parseColorChannel(comps[2]!, 0.4);
      if (L === null || a === null || b === null) return null;
      return oklabToRgba(Math.min(1, Math.max(0, L)), a, b, alphaByte);
    }
    case 'oklch': {
      const L = parseColorChannel(comps[0]!, 1);
      const C = parseColorChannel(comps[1]!, 0.4);
      const H = parseCssAngleDeg(comps[2]!);
      if (L === null || C === null || H === null) return null;
      const rad = (H * Math.PI) / 180;
      const cClamped = Math.max(0, C);
      return oklabToRgba(Math.min(1, Math.max(0, L)), cClamped * Math.cos(rad), cClamped * Math.sin(rad), alphaByte);
    }
    default:
      return null;
  }
}
