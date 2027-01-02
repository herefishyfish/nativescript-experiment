import type { CurveSpec, EasingFunction } from './types.js';

const f32Scratch = new Float32Array(1);
const u32Scratch = new Uint32Array(f32Scratch.buffer);

/** Reinterpret an IEEE-754 float32 as an unsigned 32-bit integer (zero allocation). */
export function f32ToU32(value: number): number {
  f32Scratch[0] = value;
  return u32Scratch[0] ?? 0;
}

/** Reinterpret an unsigned 32-bit integer as an IEEE-754 float32 (zero allocation). */
export function u32ToF32(bits: number): number {
  u32Scratch[0] = bits >>> 0;
  return f32Scratch[0] ?? 0;
}

export function clamp01(t: number): number {
  return t <= 0 ? 0 : t >= 1 ? 1 : t;
}

export function clamp(value: number, min: number, max: number): number {
  return value <= min ? min : value >= max ? max : value;
}

/** Linearly interpolates two scalars without clamping `t` (preserves spring/bezier overshoot). */
export function lerpNumber(from: number, to: number, t: number): number {
  return from + (to - from) * t;
}

/** Linearly interpolates two packed `0xRRGGBBAA` u32 RGBA colors. */
export function lerpRgba(fromRgba: number, toRgba: number, t: number): number {
  const k = clamp01(t);
  const r0 = (fromRgba >>> 24) & 0xff;
  const g0 = (fromRgba >>> 16) & 0xff;
  const b0 = (fromRgba >>> 8) & 0xff;
  const a0 = fromRgba & 0xff;

  const r1 = (toRgba >>> 24) & 0xff;
  const g1 = (toRgba >>> 16) & 0xff;
  const b1 = (toRgba >>> 8) & 0xff;
  const a1 = toRgba & 0xff;

  const r = Math.round(r0 + (r1 - r0) * k) & 0xff;
  const g = Math.round(g0 + (g1 - g0) * k) & 0xff;
  const b = Math.round(b0 + (b1 - b0) * k) & 0xff;
  const a = Math.round(a0 + (a1 - a0) * k) & 0xff;

  return (((r << 24) | (g << 16) | (b << 8) | a) >>> 0);
}

/**
 * Creates a standard CSS cubic-bezier easing curve using Newton-Raphson with a
 * bisection fallback so steep curves still converge accurately in `[0, 1]`.
 */
export function cubicBezier(
  x1: number,
  y1: number,
  x2: number,
  y2: number,
): EasingFunction {
  const cx = 3 * x1;
  const bx = 3 * (x2 - x1) - cx;
  const ax = 1 - cx - bx;

  const cy = 3 * y1;
  const by = 3 * (y2 - y1) - cy;
  const ay = 1 - cy - by;

  const sampleX = (u: number): number => ((ax * u + bx) * u + cx) * u;
  const sampleY = (u: number): number => ((ay * u + by) * u + cy) * u;
  const sampleDerivativeX = (u: number): number =>
    (3 * ax * u + 2 * bx) * u + cx;

  return (t: number): number => {
    const x = clamp01(t);
    if (x === 0 || x === 1) return x;

    let lo = 0;
    let hi = 1;
    let u = x;
    let converged = false;

    for (let i = 0; i < 8; i += 1) {
      const err = sampleX(u) - x;
      if (Math.abs(err) < 1e-6) {
        converged = true;
        break;
      }
      if (err < 0) {
        lo = u;
      } else {
        hi = u;
      }
      const deriv = sampleDerivativeX(u);
      if (Math.abs(deriv) < 1e-6) {
        break;
      }
      const next = u - err / deriv;
      if (next <= lo || next >= hi) {
        break;
      }
      u = next;
    }

    if (!converged) {
      u = (lo + hi) * 0.5;
      for (let i = 0; i < 16; i += 1) {
        const err = sampleX(u) - x;
        if (Math.abs(err) < 1e-6) break;
        if (err < 0) {
          lo = u;
        } else {
          hi = u;
        }
        u = (lo + hi) * 0.5;
      }
    }

    return sampleY(clamp01(u));
  };
}

/** Creates a CSS `steps(count, end | start)` easing function. */
export function steps(count: number, jumpEnd: boolean = true): EasingFunction {
  const n = Math.max(1, Math.round(count));
  return (t: number): number => {
    const x = clamp01(t);
    if (x <= 0) return 0;
    if (x >= 1) return 1;
    const raw = jumpEnd ? Math.floor(x * n) : Math.floor(x * n) + 1;
    return clamp01(raw / n);
  };
}

export const Easings = Object.freeze({
  linear: (t: number): number => clamp01(t),
  ease: cubicBezier(0.25, 0.1, 0.25, 1),
  easeIn: cubicBezier(0.42, 0, 1, 1),
  easeOut: cubicBezier(0, 0, 0.58, 1),
  easeInOut: cubicBezier(0.42, 0, 0.58, 1),
});

/** Resolves a declarative `CurveSpec` or function into an executable `EasingFunction`. */
export function resolveCurve(curve: CurveSpec | undefined): EasingFunction {
  if (curve === undefined) return Easings.linear;
  if (typeof curve === 'function') return curve;
  if (typeof curve === 'string') {
    switch (curve) {
      case 'linear':
        return Easings.linear;
      case 'ease':
        return Easings.ease;
      case 'easeIn':
        return Easings.easeIn;
      case 'easeOut':
        return Easings.easeOut;
      case 'easeInOut':
        return Easings.easeInOut;
      default: {
        const _exhaustive: never = curve;
        return _exhaustive;
      }
    }
  }
  switch (curve.kind) {
    case 'cubicBezier':
      return cubicBezier(curve.x1, curve.y1, curve.x2, curve.y2);
    case 'steps':
      return steps(curve.count, curve.jumpEnd ?? true);
    default: {
      const _exhaustive: never = curve;
      return _exhaustive;
    }
  }
}

export interface SpringStepState {
  readonly pos: number;
  readonly vel: number;
}

const MAX_SPRING_SUB_DT_SEC = 1 / 240;
const MAX_SPRING_DT_SEC = 10;
const MAX_SPRING_SUBSTEPS = 4096;

/**
 * Advances a scalar damped harmonic oscillator toward `target` using sub-stepped
 * semi-implicit Euler integration so stepping remains stable at arbitrary `dtSec`.
 */
export function stepSpringScalar(
  pos: number,
  vel: number,
  target: number,
  stiffness: number,
  damping: number,
  mass: number,
  dtSec: number,
): SpringStepState {
  if (!Number.isFinite(dtSec) || dtSec <= 0) {
    return { pos, vel };
  }

  const safeMass = Math.max(0.001, mass);
  const safeStiffness = Math.max(0, stiffness);
  const safeDamping = Math.max(0, damping);
  const totalDt = Math.min(MAX_SPRING_DT_SEC, dtSec);
  const omega = Math.sqrt(safeStiffness / safeMass);
  const maxSubDt =
    omega > 0
      ? Math.min(MAX_SPRING_SUB_DT_SEC, 0.25 / omega)
      : MAX_SPRING_SUB_DT_SEC;
  const substeps = Math.min(
    MAX_SPRING_SUBSTEPS,
    Math.max(1, Math.ceil(totalDt / maxSubDt)),
  );
  const subDt = totalDt / substeps;

  let p = pos;
  let v = vel;
  for (let i = 0; i < substeps; i += 1) {
    const accel = (-safeStiffness * (p - target) - safeDamping * v) / safeMass;
    v += accel * subDt;
    p += v * subDt;
  }

  return { pos: p, vel: v };
}
