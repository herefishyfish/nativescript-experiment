/**
 * Pure CSS value parsers & interpolators (angle, length, color, transform) shared by
 * `animation-core.ts`, `animation-math.ts`, `css-transitions.ts`, `css-keyframes.ts`,
 * and `keyframe-animation.ts`.
 *
 * Zero circular dependencies and zero import side effects.
 */

import {
  interpolateCssColor,
  parseCssColor,
  parseCssColorRaw,
} from './css-colors.js';

export type ValueInterpolator<T = unknown> = (t: number) => T;

export interface Pair {
  x: number;
  y: number;
}

export interface Rotate3D {
  x: number;
  y: number;
  z: number;
}

export interface TransformFunctionsInfo {
  translate: Pair;
  rotate: Rotate3D;
  scale: Pair;
}

export const COLOR_CSS_PROPS: ReadonlySet<string> = new Set([
  'color',
  'background-color',
  'border-color',
  'border-top-color',
  'border-right-color',
  'border-bottom-color',
  'border-left-color',
  'outline-color',
]);

const NUMERIC_UNIT_RE = /^([+-]?(?:\d+\.?\d*|\.\d+)(?:e[+-]?\d+)?)([a-z]+|%)?$/i;

function round4(n: number): number {
  return Math.round(n * 10000) / 10000;
}

function lerp(a: number, b: number, t: number): number {
  return a + (b - a) * t;
}

function clampByte(n: number): number {
  return n < 0 ? 0 : n > 255 ? 255 : Math.round(n);
}

/** Parse CSS `<angle>` (`deg`, `rad`, `turn`, `grad`, or bare degrees) into degrees. */
export function parseAngleDeg(raw: string): number {
  const trimmed = raw.trim().toLowerCase();
  const num = Number.parseFloat(trimmed);
  if (!Number.isFinite(num)) {
    return 0;
  }
  if (trimmed.endsWith('rad')) {
    return (num * 180) / Math.PI;
  }
  if (trimmed.endsWith('turn')) {
    return num * 360;
  }
  if (trimmed.endsWith('grad')) {
    return num * 0.9;
  }
  return num;
}

/** Extract a numeric DIP/pixel length from a number, `{ value }`, or non-percent CSS string. */
export function parseLengthNumber(value: unknown): number | null {
  if (typeof value === 'number') {
    return Number.isFinite(value) ? value : null;
  }
  if (typeof value === 'object' && value !== null && 'value' in value) {
    const v = Number((value as { value: unknown }).value);
    return Number.isFinite(v) ? v : null;
  }
  if (typeof value === 'string') {
    const trimmed = value.trim().toLowerCase();
    if (!trimmed || trimmed === 'auto' || trimmed === 'none' || trimmed.endsWith('%')) {
      return null;
    }
    const n = Number.parseFloat(trimmed);
    return Number.isFinite(n) ? n : null;
  }
  return null;
}

/**
 * Parse a CSS `transform` value string into `{ translate, rotate, scale }`.
 * Key order is strictly `translate`, `rotate`, `scale` for `@nativescript/core` parity.
 */
export function transformConverter(text: string): TransformFunctionsInfo {
  const result: TransformFunctionsInfo = {
    translate: { x: 0, y: 0 },
    rotate: { x: 0, y: 0, z: 0 },
    scale: { x: 1, y: 1 },
  };
  if (!text || text.trim().toLowerCase() === 'none') {
    return result;
  }

  const fnRe = /\s*([a-zA-Z0-9_-]+)\(([^)]*)\)/g;
  let match: RegExpExecArray | null;

  while ((match = fnRe.exec(text)) !== null) {
    const fnName = match[1]!;
    const parts = match[2]!.trim().split(',').map((s) => s.trim());
    const nums = parts.map((s) => Number.parseFloat(s));
    const n0 = Number.isFinite(nums[0]) ? nums[0]! : 0;
    const n1 = Number.isFinite(nums[1]) ? nums[1]! : undefined;
    const n2 = Number.isFinite(nums[2]) ? nums[2]! : undefined;

    switch (fnName) {
      case 'translate':
      case 'translate3d':
        result.translate.x += n0;
        result.translate.y += n1 ?? 0;
        break;
      case 'translateX':
        result.translate.x += n0;
        break;
      case 'translateY':
        result.translate.y += n0;
        break;
      case 'scale':
      case 'scale3d':
        result.scale.x *= n0;
        result.scale.y *= n1 ?? n0;
        break;
      case 'scaleX':
        result.scale.x *= n0;
        break;
      case 'scaleY':
        result.scale.y *= n0;
        break;
      case 'rotate':
        result.rotate.z += parseAngleDeg(parts[0] ?? '0');
        break;
      case 'rotateX':
        result.rotate.x += parseAngleDeg(parts[0] ?? '0');
        break;
      case 'rotateY':
        result.rotate.y += parseAngleDeg(parts[0] ?? '0');
        break;
      case 'rotate3d':
        result.rotate.x += n0;
        result.rotate.y += n1 ?? n0;
        result.rotate.z += n2 ?? n1 ?? n0;
        break;
      default:
        break;
    }
  }

  return result;
}

/** Parse a CSS color string, packed uint32 ARGB, or `{ argb }` color object into unsigned `0xAARRGGBB`. */
export function parseColorToArgbRaw(value: unknown): number | null {
  if (value === undefined || value === null) return null;
  if (typeof value === 'number' && Number.isFinite(value)) return value >>> 0;
  if (
    typeof value === 'object' &&
    'argb' in value &&
    typeof (value as { argb?: unknown }).argb === 'number'
  ) {
    return ((value as { argb: number }).argb) >>> 0;
  }
  if (typeof value === 'string') {
    const parsed = parseCssColorRaw(value);
    return parsed ? parsed.argb : null;
  }
  return null;
}

/** Straight-channel ARGB uint32 interpolation for `"NSA1"` / `AnimationClock` tracks. */
export function interpolateArgb(fromArgb: number, toArgb: number, t: number): number {
  const f = fromArgb >>> 0;
  const g = toArgb >>> 0;
  const a = clampByte(lerp((f >>> 24) & 0xff, (g >>> 24) & 0xff, t));
  const r = clampByte(lerp((f >>> 16) & 0xff, (g >>> 16) & 0xff, t));
  const gr = clampByte(lerp((f >>> 8) & 0xff, (g >>> 8) & 0xff, t));
  const b = clampByte(lerp(f & 0xff, g & 0xff, t));
  return ((a << 24) | (r << 16) | (gr << 8) | b) >>> 0;
}

/** Premultiplied-alpha RGBA color interpolator returning CSS `#rrggbb` / `rgba(...)`. */
export function interpolateColorString(
  from: unknown,
  to: unknown,
): ValueInterpolator<string> | null {
  const u1 = parseColorToArgbRaw(from);
  const u2 = parseColorToArgbRaw(to);
  if (u1 === null || u2 === null) return null;

  const a1 = (u1 >>> 24) & 0xff;
  const r1 = (u1 >>> 16) & 0xff;
  const g1 = (u1 >>> 8) & 0xff;
  const b1 = u1 & 0xff;

  const a2 = (u2 >>> 24) & 0xff;
  const r2 = (u2 >>> 16) & 0xff;
  const g2 = (u2 >>> 8) & 0xff;
  const b2 = u2 & 0xff;

  return (t: number): string => {
    const a = Math.max(0, Math.min(255, lerp(a1, a2, t)));
    if (a <= 0.001) return 'rgba(0,0,0,0)';
    const r = clampByte(lerp(r1 * a1, r2 * a2, t) / a);
    const g = clampByte(lerp(g1 * a1, g2 * a2, t) / a);
    const b = clampByte(lerp(b1 * a1, b2 * a2, t) / a);
    const alphaByte = clampByte(a);
    if (alphaByte === 255) {
      return `#${((r << 16) | (g << 8) | b).toString(16).padStart(6, '0')}`;
    }
    return `rgba(${r},${g},${b},${round4(alphaByte / 255)})`;
  };
}

/** Interpolate CSS length/number values (e.g. `10px` -> `40px`, `0` -> `50%`, `0.2` -> `1`). */
export function interpolateLengthOrNumber(
  from: unknown,
  to: unknown,
): ValueInterpolator<number | string> | null {
  if (typeof from === 'number' && typeof to === 'number') {
    if (!Number.isFinite(from) || !Number.isFinite(to) || from === to) return null;
    return (t) => round4(lerp(from, to, t));
  }
  const m1 = NUMERIC_UNIT_RE.exec(String(from ?? '').trim());
  const m2 = NUMERIC_UNIT_RE.exec(String(to ?? '').trim());
  if (!m1 || !m2) return null;
  const a = Number.parseFloat(m1[1]!);
  const b = Number.parseFloat(m2[1]!);
  let u1 = (m1[2] ?? '').toLowerCase();
  let u2 = (m2[2] ?? '').toLowerCase();
  if (u1 !== u2) {
    if (!u1 && a === 0) u1 = u2;
    else if (!u2 && b === 0) u2 = u1;
    else if (!u1 && u2 === 'px') u1 = 'px';
    else if (!u2 && u1 === 'px') u2 = 'px';
    else return null;
  }
  if (a === b) return null;
  if (!u1) return (t) => round4(lerp(a, b, t));
  return (t) => `${round4(lerp(a, b, t))}${u1}`;
}

/** Interpolate CSS `transform` function lists (`translate(...) scale(...)`). */
export function interpolateTransformString(
  from: string,
  to: string,
): ValueInterpolator<string> | null {
  const fnRe = /([a-z][a-z0-9]*)\(([^)]*)\)/gi;
  const parseCalls = (raw: string): Array<{ name: string; args: string[] }> => {
    const trimmed = raw.trim().toLowerCase();
    if (!trimmed || trimmed === 'none') return [];
    const calls: Array<{ name: string; args: string[] }> = [];
    let match: RegExpExecArray | null;
    fnRe.lastIndex = 0;
    while ((match = fnRe.exec(trimmed)) !== null) {
      calls.push({
        name: match[1]!.toLowerCase(),
        args: match[2]!.split(',').map((s) => s.trim()).filter(Boolean),
      });
    }
    return calls;
  };

  const aCalls = parseCalls(from);
  const bCalls = parseCalls(to);
  if (aCalls.length === 0 && bCalls.length === 0) return null;

  const identityArg = (name: string): string =>
    name.startsWith('scale') ? '1' : name.startsWith('rotate') || name.startsWith('skew') ? '0deg' : '0px';

  const count = Math.max(aCalls.length, bCalls.length);
  const mixers: Array<(t: number) => string> = [];
  for (let i = 0; i < count; i++) {
    const c1 = aCalls[i] ?? { name: bCalls[i]!.name, args: bCalls[i]!.args.map(() => identityArg(bCalls[i]!.name)) };
    const c2 = bCalls[i] ?? { name: aCalls[i]!.name, args: aCalls[i]!.args.map(() => identityArg(aCalls[i]!.name)) };
    if (c1.name !== c2.name || c1.args.length !== c2.args.length) return null;
    const argMixers: Array<(t: number) => string> = [];
    for (let j = 0; j < c1.args.length; j++) {
      const aArg = c1.args[j]!;
      const bArg = c2.args[j]!;
      if (aArg === bArg) {
        argMixers.push(() => aArg);
      } else {
        const m = interpolateLengthOrNumber(aArg, bArg);
        if (!m) return null;
        argMixers.push((t) => String(m(t)));
      }
    }
    const fnName = c1.name;
    mixers.push((t) => `${fnName}(${argMixers.map((fn) => fn(t)).join(', ')})`);
  }

  return (t: number) => mixers.map((m) => m(t)).join(' ');
}

/** Create a reusable interpolator for a CSS property and `(from, to)` values. */
export function interpolateCssValue(
  cssProperty: string,
  from: unknown,
  to: unknown,
): ValueInterpolator | null {
  const prop = cssProperty.trim().toLowerCase();
  if (COLOR_CSS_PROPS.has(prop)) {
    return interpolateColorString(from, to);
  }
  if (prop === 'transform') {
    return interpolateTransformString(String(from ?? 'none'), String(to ?? 'none'));
  }
  return interpolateLengthOrNumber(from, to);
}

/** Sample a single interpolated CSS property value at progress `t` (with CSS discrete fallback). */
export function sampleInterpolatedCssValue(
  prop: string,
  from: unknown,
  to: unknown,
  t: number,
): unknown {
  if (t <= 0) return from;
  if (t >= 1) return to;
  if (from === to) return from;

  const lower = prop.toLowerCase();
  if (
    COLOR_CSS_PROPS.has(lower) ||
    (typeof from === 'string' && typeof to === 'string' && parseCssColor(from) && parseCssColor(to))
  ) {
    const mixed = interpolateCssColor(String(from), String(to), t, 'srgb');
    if (mixed !== null) return mixed;
  }

  if (lower === 'transform') {
    const mixFn = interpolateTransformString(String(from ?? 'none'), String(to ?? 'none'));
    if (mixFn) return mixFn(t);
  }

  const numMix = interpolateLengthOrNumber(from, to);
  if (numMix) {
    return numMix(t);
  }

  return t < 0.5 ? from : to;
}
