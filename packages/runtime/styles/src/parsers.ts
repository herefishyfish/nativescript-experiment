import { StyleUnit } from './slab.js';

const NAMED_COLORS: Readonly<Record<string, number>> = {
  transparent: 0x00000000,
  black: 0x000000ff,
  white: 0xffffffff,
  red: 0xff0000ff,
  green: 0x008000ff,
  blue: 0x0000ffff,
  yellow: 0xffff00ff,
  cyan: 0x00ffffff,
  magenta: 0xff00ffff,
  gray: 0x808080ff,
  grey: 0x808080ff,
  'slate-50': 0xf8fafcff,
  'slate-100': 0xf1f5f9ff,
  'slate-200': 0xe2e8f0ff,
  'slate-500': 0x64748bff,
  'slate-800': 0x1e293bff,
  'slate-900': 0x0f172aff,
  'blue-500': 0x3b82f6ff,
  'blue-600': 0x2563ebff,
  'red-500': 0xef4444ff,
  'emerald-500': 0x10b981ff,
  'amber-500': 0xf59e0bff,
  'indigo-500': 0x6366f1ff,
};

/** Parses CSS hex (`#rgb`, `#rgba`, `#rrggbb`, `#rrggbbaa`), `rgb()`, `rgba()`, or named color to packed `0xRRGGBBAA` u32. */
export function parseCssColorToRgba(raw: string): number | null {
  const s = raw.trim().toLowerCase();
  const named = NAMED_COLORS[s];
  if (named !== undefined) return named;

  if (s.startsWith('#')) {
    const hex = s.slice(1);
    if (hex.length === 3 && /^[0-9a-f]{3}$/.test(hex)) {
      const r = parseInt(hex[0]! + hex[0]!, 16);
      const g = parseInt(hex[1]! + hex[1]!, 16);
      const b = parseInt(hex[2]! + hex[2]!, 16);
      return (((r << 24) | (g << 16) | (b << 8) | 0xff) >>> 0);
    }
    if (hex.length === 4 && /^[0-9a-f]{4}$/.test(hex)) {
      const r = parseInt(hex[0]! + hex[0]!, 16);
      const g = parseInt(hex[1]! + hex[1]!, 16);
      const b = parseInt(hex[2]! + hex[2]!, 16);
      const a = parseInt(hex[3]! + hex[3]!, 16);
      return (((r << 24) | (g << 16) | (b << 8) | a) >>> 0);
    }
    if (hex.length === 6 && /^[0-9a-f]{6}$/.test(hex)) {
      const rgb = parseInt(hex, 16);
      return (((rgb << 8) | 0xff) >>> 0);
    }
    if (hex.length === 8 && /^[0-9a-f]{8}$/.test(hex)) {
      return parseInt(hex, 16) >>> 0;
    }
    return null;
  }

  const rgbaMatch = s.match(
    /^rgba?\(\s*(\d+(?:\.\d+)?)\s*,\s*(\d+(?:\.\d+)?)\s*,\s*(\d+(?:\.\d+)?)(?:\s*,\s*(\d+(?:\.\d+)?))?\s*\)$/,
  );
  if (rgbaMatch) {
    const r = Math.min(255, Math.max(0, Math.round(Number(rgbaMatch[1]))));
    const g = Math.min(255, Math.max(0, Math.round(Number(rgbaMatch[2]))));
    const b = Math.min(255, Math.max(0, Math.round(Number(rgbaMatch[3]))));
    const aRaw = rgbaMatch[4] !== undefined ? Number(rgbaMatch[4]) : 1;
    const a = Math.min(255, Math.max(0, Math.round(aRaw * 255)));
    return (((r << 24) | (g << 16) | (b << 8) | a) >>> 0);
  }

  return null;
}

export function parseDimension(
  raw: string,
): { value: number; unit: number } | null {
  const s = raw.trim().toLowerCase();
  if (s === 'auto') {
    return { value: 0, unit: StyleUnit.AUTO };
  }
  if (s.endsWith('%')) {
    const num = Number(s.slice(0, -1));
    if (Number.isFinite(num)) return { value: num, unit: StyleUnit.PERCENT };
    return null;
  }
  const stripped = s.endsWith('px') || s.endsWith('dp') ? s.slice(0, -2) : s;
  const num = Number(stripped);
  if (Number.isFinite(num)) {
    return { value: num, unit: StyleUnit.POINTS };
  }
  return null;
}

export function parseAngleDegrees(raw: string): number | null {
  const s = raw.trim().toLowerCase();
  if (s.endsWith('deg')) {
    const n = Number(s.slice(0, -3));
    return Number.isFinite(n) ? n : null;
  }
  if (s.endsWith('rad')) {
    const n = Number(s.slice(0, -3));
    return Number.isFinite(n) ? (n * 180) / Math.PI : null;
  }
  if (s.endsWith('turn')) {
    const n = Number(s.slice(0, -4));
    return Number.isFinite(n) ? n * 360 : null;
  }
  if (s.endsWith('grad')) {
    const n = Number(s.slice(0, -4));
    return Number.isFinite(n) ? n * 0.9 : null;
  }
  const n = Number(s);
  return Number.isFinite(n) ? n : null;
}
