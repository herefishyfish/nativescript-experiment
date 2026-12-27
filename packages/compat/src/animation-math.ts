/**
 * Pure animation math, `"NSA1"` binary wire encoder, color interpolation, and deterministic
 * frame clock shared by `animation.ts`, `css/keyframe-animation.ts`, `css/transition.ts`,
 * and `navigation/transition.ts`.
 *
 * Intentionally avoids importing `view.ts` or `animation.ts` so CSS modules can consume it
 * with zero circular initialization risk.
 */

import { CubicBezierAnimationCurve } from './core-types.js';
import { parseCssColorValue, type CssColorLike } from './css/style.js';
import {
  ANIM_PROGRAM_MAGIC,
  ANIM_PROGRAM_VERSION,
  AnimCurveKind,
  AnimTrackProp,
} from './sab-android.js';

export type AnimCurveKindValue = (typeof AnimCurveKind)[keyof typeof AnimCurveKind];
export type AnimTrackPropValue = (typeof AnimTrackProp)[keyof typeof AnimTrackProp];

export interface SpringCurveConfig {
  readonly kind?: 'spring' | undefined;
  readonly tension?: number | undefined;
  readonly friction?: number | undefined;
  readonly mass?: number | undefined;
  readonly velocity?: number | undefined;
}

export type AnimationCurveInput = string | CubicBezierAnimationCurve | SpringCurveConfig;

export interface ResolvedCurve {
  readonly kind: AnimCurveKindValue;
  readonly p0: number;
  readonly p1: number;
  readonly p2: number;
  readonly p3: number;
}

export interface AnimTrackStop {
  readonly offset: number;
  /** Numeric value (or packed uint32 ARGB when `propId === AnimTrackProp.BACKGROUND_COLOR`). */
  readonly value: number;
  readonly segCurve?: AnimCurveKindValue | undefined;
  readonly stopFlags?: number | undefined;
}

export interface AnimTrack {
  readonly propId: AnimTrackPropValue;
  readonly stops: readonly AnimTrackStop[];
}

export interface AnimProgram {
  readonly animId: number;
  readonly kind: number;
  readonly flags: number;
  readonly durationMs: number;
  readonly delayMs: number;
  readonly iterations: number;
  readonly curve: ResolvedCurve;
  readonly restParams?: number | undefined;
  readonly tracks: readonly AnimTrack[];
  readonly auxNodeId?: number | undefined;
}

export const DEFAULT_ANIM_DURATION_MS = 300;
export const DEFAULT_SPRING_TENSION = 140;
export const DEFAULT_SPRING_FRICTION = 10;
export const DEFAULT_SPRING_MASS = 1;
export const DEFAULT_SPRING_VELOCITY = 0;

let nextAnimId = 1;

/** Allocate a non-zero monotonically wrapping uint32 animation ID. */
export function allocateAnimId(): number {
  const id = nextAnimId >>> 0;
  nextAnimId = ((id + 1) >>> 0) || 1;
  return id;
}

/* ============================================================================
 * `"NSA1"` Binary Program Encoder (byte-for-byte match to ns_kernel.h spec)
 * ============================================================================ */

const NSA1_HEADER_BYTES = 64;
const NSA1_TRACK_HEADER_BYTES = 8;
const NSA1_STOP_BYTES = 16;

/**
 * Encode an `AnimProgram` into the canonical `"NSA1"` little-endian binary format:
 *
 * Header (64 bytes = 16 x u32 LE):
 *   [0] magic (0x4E534131)   [1] version (1)
 *   [2] animId               [3] kind
 *   [4] flags                [5] durationMs (f32 bits)
 *   [6] delayMs (f32 bits)   [7] iterations (f32 bits)
 *   [8] curveKind            [9..12] p0..p3 (f32 bits)
 *   [13] restParams          [14] trackCount
 *   [15] auxNodeId
 *
 * Followed by `trackCount` tracks:
 *   propId (u32), stopCount (u32),
 *   stopCount * (offset f32, value f32/u32, segCurve u32, stopFlags u32)
 */
let compatScratchBuf = new ArrayBuffer(2048);
let compatScratchU8 = new Uint8Array(compatScratchBuf);
let compatScratchView = new DataView(compatScratchBuf);

function ensureCompatScratch(bytes: number): void {
  if (bytes <= compatScratchBuf.byteLength) return;
  let nextSize = compatScratchBuf.byteLength;
  while (nextSize < bytes) nextSize *= 2;
  compatScratchBuf = new ArrayBuffer(nextSize);
  compatScratchU8 = new Uint8Array(compatScratchBuf);
  compatScratchView = new DataView(compatScratchBuf);
}

function writeCompatAnimProgram(program: AnimProgram, view: DataView): void {
  view.setUint32(0, ANIM_PROGRAM_MAGIC, true);
  view.setUint32(4, ANIM_PROGRAM_VERSION, true);
  view.setUint32(8, program.animId >>> 0, true);
  view.setUint32(12, program.kind >>> 0, true);
  view.setUint32(16, program.flags >>> 0, true);
  view.setFloat32(20, program.durationMs, true);
  view.setFloat32(24, program.delayMs, true);
  view.setFloat32(28, program.iterations, true);
  view.setUint32(32, program.curve.kind >>> 0, true);
  view.setFloat32(36, program.curve.p0, true);
  view.setFloat32(40, program.curve.p1, true);
  view.setFloat32(44, program.curve.p2, true);
  view.setFloat32(48, program.curve.p3, true);
  view.setUint32(52, (program.restParams ?? 0) >>> 0, true);
  view.setUint32(56, program.tracks.length >>> 0, true);
  view.setUint32(60, (program.auxNodeId ?? 0) >>> 0, true);

  let offset = NSA1_HEADER_BYTES;
  for (let i = 0; i < program.tracks.length; i++) {
    const track = program.tracks[i]!;
    view.setUint32(offset, track.propId >>> 0, true);
    view.setUint32(offset + 4, track.stops.length >>> 0, true);
    offset += NSA1_TRACK_HEADER_BYTES;

    const isColor = track.propId === AnimTrackProp.BACKGROUND_COLOR;
    for (let s = 0; s < track.stops.length; s++) {
      const stop = track.stops[s]!;
      view.setFloat32(offset, stop.offset, true);
      if (isColor) {
        const argb = stop.value >>> 0;
        const rgba = (((argb & 0x00ffffff) << 8) | ((argb >>> 24) & 0xff)) >>> 0;
        view.setUint32(offset + 4, rgba, true);
      } else {
        view.setFloat32(offset + 4, stop.value, true);
      }
      const rawSeg = stop.segCurve;
      const wireSeg =
        rawSeg !== undefined && rawSeg >= AnimCurveKind.LINEAR && rawSeg <= AnimCurveKind.CUBIC_BEZIER
          ? rawSeg
          : 0xffffffff;
      view.setUint32(offset + 8, wireSeg >>> 0, true);
      view.setUint32(offset + 12, (stop.stopFlags ?? 0) >>> 0, true);
      offset += NSA1_STOP_BYTES;
    }
  }
}

/** Zero-allocation scratch-backed `"NSA1"` encoder for immediate SAB slab copy. */
export function encodeAnimProgramScratch(program: AnimProgram): Uint8Array {
  let totalBytes = NSA1_HEADER_BYTES;
  for (let i = 0; i < program.tracks.length; i++) {
    totalBytes += NSA1_TRACK_HEADER_BYTES + program.tracks[i]!.stops.length * NSA1_STOP_BYTES;
  }
  ensureCompatScratch(totalBytes);
  writeCompatAnimProgram(program, compatScratchView);
  return compatScratchU8.subarray(0, totalBytes);
}

export function encodeAnimProgram(program: AnimProgram): Uint8Array {
  let totalBytes = NSA1_HEADER_BYTES;
  for (let i = 0; i < program.tracks.length; i++) {
    totalBytes += NSA1_TRACK_HEADER_BYTES + program.tracks[i]!.stops.length * NSA1_STOP_BYTES;
  }
  const out = new Uint8Array(totalBytes);
  const view = new DataView(out.buffer, out.byteOffset, out.byteLength);
  writeCompatAnimProgram(program, view);
  return out;
}

/* ============================================================================
 * Curve Resolution & Deterministic Evaluators (Cubic-Bezier & Spring)
 * ============================================================================ */

const CURVE_LINEAR: ResolvedCurve = Object.freeze({
  kind: AnimCurveKind.LINEAR,
  p0: 0,
  p1: 0,
  p2: 1,
  p3: 1,
});
const CURVE_EASE: ResolvedCurve = Object.freeze({
  kind: AnimCurveKind.EASE,
  p0: 0.25,
  p1: 0.1,
  p2: 0.25,
  p3: 1,
});
const CURVE_EASE_IN: ResolvedCurve = Object.freeze({
  kind: AnimCurveKind.EASE_IN,
  p0: 0.42,
  p1: 0,
  p2: 1,
  p3: 1,
});
const CURVE_EASE_OUT: ResolvedCurve = Object.freeze({
  kind: AnimCurveKind.EASE_OUT,
  p0: 0,
  p1: 0,
  p2: 0.58,
  p3: 1,
});
const CURVE_EASE_IN_OUT: ResolvedCurve = Object.freeze({
  kind: AnimCurveKind.EASE_IN_OUT,
  p0: 0.42,
  p1: 0,
  p2: 0.58,
  p3: 1,
});
const CURVE_DEFAULT_SPRING: ResolvedCurve = Object.freeze({
  kind: AnimCurveKind.SPRING,
  p0: DEFAULT_SPRING_TENSION,
  p1: DEFAULT_SPRING_FRICTION,
  p2: DEFAULT_SPRING_MASS,
  p3: DEFAULT_SPRING_VELOCITY,
});

export function isSpringCurveConfig(value: unknown): value is SpringCurveConfig {
  return (
    value !== null &&
    typeof value === 'object' &&
    !(value instanceof CubicBezierAnimationCurve) &&
    ('tension' in value || 'friction' in value || 'mass' in value || (value as { kind?: unknown }).kind === 'spring')
  );
}

export function resolveCurveSpec(input: AnimationCurveInput | undefined): ResolvedCurve {
  if (input === undefined) {
    return CURVE_EASE;
  }
  if (input instanceof CubicBezierAnimationCurve) {
    return {
      kind: AnimCurveKind.CUBIC_BEZIER,
      p0: input.x1,
      p1: input.y1,
      p2: input.x2,
      p3: input.y2,
    };
  }
  if (typeof input === 'object') {
    return {
      kind: AnimCurveKind.SPRING,
      p0: typeof input.tension === 'number' && Number.isFinite(input.tension) && input.tension > 0
        ? input.tension
        : DEFAULT_SPRING_TENSION,
      p1: typeof input.friction === 'number' && Number.isFinite(input.friction) && input.friction >= 0
        ? input.friction
        : DEFAULT_SPRING_FRICTION,
      p2: typeof input.mass === 'number' && Number.isFinite(input.mass) && input.mass > 0
        ? input.mass
        : DEFAULT_SPRING_MASS,
      p3: typeof input.velocity === 'number' && Number.isFinite(input.velocity)
        ? input.velocity
        : DEFAULT_SPRING_VELOCITY,
    };
  }

  const normalized = input.trim().toLowerCase();
  switch (normalized) {
    case 'linear':
      return CURVE_LINEAR;
    case 'ease':
    case '':
      return CURVE_EASE;
    case 'easein':
    case 'ease-in':
      return CURVE_EASE_IN;
    case 'easeout':
    case 'ease-out':
      return CURVE_EASE_OUT;
    case 'easeinout':
    case 'ease-in-out':
      return CURVE_EASE_IN_OUT;
    case 'spring':
      return CURVE_DEFAULT_SPRING;
    default: {
      const bezierMatch = /^cubic-bezier\(\s*([^)]+)\s*\)$/i.exec(normalized);
      if (bezierMatch && bezierMatch[1]) {
        const nums = bezierMatch[1].split(',').map((s) => Number.parseFloat(s.trim()));
        if (nums.length === 4 && nums.every((n) => Number.isFinite(n))) {
          return {
            kind: AnimCurveKind.CUBIC_BEZIER,
            p0: Math.max(0, Math.min(1, nums[0]!)),
            p1: nums[1]!,
            p2: Math.max(0, Math.min(1, nums[2]!)),
            p3: nums[3]!,
          };
        }
      }
      const stepsMatch = /^steps\(\s*(\d+)(?:\s*,\s*(start|end|jump-start|jump-end))?\s*\)$/i.exec(
        normalized,
      );
      if (stepsMatch && stepsMatch[1]) {
        const count = Math.max(1, Number.parseInt(stepsMatch[1], 10));
        const pos = stepsMatch[2]?.toLowerCase();
        const isStart = pos === 'start' || pos === 'jump-start' ? 1 : 0;
        return { kind: AnimCurveKind.STEPS, p0: count, p1: isStart, p2: 0, p3: 0 };
      }
      return CURVE_EASE;
    }
  }
}

function cubicCoord(u: number, p1: number, p2: number): number {
  const inv = 1 - u;
  return 3 * inv * inv * u * p1 + 3 * inv * u * u * p2 + u * u * u;
}

function cubicSlope(u: number, p1: number, p2: number): number {
  const inv = 1 - u;
  return 3 * inv * inv * p1 + 6 * inv * u * (p2 - p1) + 3 * u * u * (1 - p2);
}

/** Solve CSS cubic-bezier(x1, y1, x2, y2) at normalized progress `t` in `[0, 1]`. */
export function evaluateCubicBezier(
  t: number,
  x1: number,
  y1: number,
  x2: number,
  y2: number,
): number {
  if (t <= 0) return 0;
  if (t >= 1) return 1;
  if (x1 === y1 && x2 === y2) return t;

  let u = t;
  for (let i = 0; i < 6; i++) {
    const err = cubicCoord(u, x1, x2) - t;
    if (Math.abs(err) < 1e-6) {
      return cubicCoord(u, y1, y2);
    }
    const slope = cubicSlope(u, x1, x2);
    if (Math.abs(slope) < 1e-6) {
      break;
    }
    u -= err / slope;
    if (u < 0 || u > 1) {
      break;
    }
  }

  let lo = 0;
  let hi = 1;
  u = t;
  for (let i = 0; i < 16; i++) {
    const x = cubicCoord(u, x1, x2);
    if (Math.abs(x - t) < 1e-6) {
      break;
    }
    if (x < t) {
      lo = u;
    } else {
      hi = u;
    }
    u = 0.5 * (lo + hi);
  }
  return cubicCoord(u, y1, y2);
}

/**
 * Analytical damped harmonic oscillator progressing from `0` toward `1`.
 * Handles underdamped, critically damped, and overdamped regimes identically to native.
 */
export function evaluateSpring(
  timeSec: number,
  tension = DEFAULT_SPRING_TENSION,
  friction = DEFAULT_SPRING_FRICTION,
  mass = DEFAULT_SPRING_MASS,
  initialVelocity = DEFAULT_SPRING_VELOCITY,
): number {
  if (timeSec <= 0) return 0;
  const k = tension > 0 ? tension : DEFAULT_SPRING_TENSION;
  const c = friction >= 0 ? friction : DEFAULT_SPRING_FRICTION;
  const m = mass > 0 ? mass : DEFAULT_SPRING_MASS;
  const omega0 = Math.sqrt(k / m);
  const zeta = c / (2 * Math.sqrt(k * m));
  const x0 = -1;
  const v0 = initialVelocity;

  let displacement: number;
  if (zeta < 1 - 1e-5) {
    const omegaD = omega0 * Math.sqrt(1 - zeta * zeta);
    const decay = Math.exp(-zeta * omega0 * timeSec);
    const b = (v0 + zeta * omega0 * x0) / omegaD;
    displacement = decay * (x0 * Math.cos(omegaD * timeSec) + b * Math.sin(omegaD * timeSec));
  } else if (zeta <= 1 + 1e-5) {
    const decay = Math.exp(-omega0 * timeSec);
    displacement = decay * (x0 + (v0 + omega0 * x0) * timeSec);
  } else {
    const root = Math.sqrt(zeta * zeta - 1);
    const r1 = -omega0 * (zeta - root);
    const r2 = -omega0 * (zeta + root);
    const c2 = (v0 - r1 * x0) / (r2 - r1);
    const c1 = x0 - c2;
    displacement = c1 * Math.exp(r1 * timeSec) + c2 * Math.exp(r2 * timeSec);
  }
  return 1 + displacement;
}

/** Estimate settling duration (in ms) for a damped spring within `0.001` of target. */
export function estimateSpringDurationMs(
  tension = DEFAULT_SPRING_TENSION,
  friction = DEFAULT_SPRING_FRICTION,
  mass = DEFAULT_SPRING_MASS,
  initialVelocity = DEFAULT_SPRING_VELOCITY,
): number {
  const stepSec = 0.016;
  const maxSec = 4;
  let consecutiveSettled = 0;
  for (let t = stepSec; t <= maxSec; t += stepSec) {
    const val = evaluateSpring(t, tension, friction, mass, initialVelocity);
    const next = evaluateSpring(t + 0.004, tension, friction, mass, initialVelocity);
    if (Math.abs(1 - val) < 0.001 && Math.abs(next - val) / 0.004 < 0.01) {
      consecutiveSettled++;
      if (consecutiveSettled >= 3) {
        return Math.max(100, Math.round(t * 1000));
      }
    } else {
      consecutiveSettled = 0;
    }
  }
  return maxSec * 1000;
}

export function evaluateCurve(t: number, curve: ResolvedCurve, durationMs = DEFAULT_ANIM_DURATION_MS): number {
  if (t <= 0) return 0;
  if (t >= 1) return 1;

  switch (curve.kind) {
    case AnimCurveKind.LINEAR:
      return t;
    case AnimCurveKind.EASE:
    case AnimCurveKind.EASE_IN:
    case AnimCurveKind.EASE_OUT:
    case AnimCurveKind.EASE_IN_OUT:
    case AnimCurveKind.CUBIC_BEZIER:
      return evaluateCubicBezier(t, curve.p0, curve.p1, curve.p2, curve.p3);
    case AnimCurveKind.SPRING: {
      const totalMs = durationMs > 0 ? durationMs : estimateSpringDurationMs(curve.p0, curve.p1, curve.p2, curve.p3);
      return evaluateSpring((t * totalMs) / 1000, curve.p0, curve.p1, curve.p2, curve.p3);
    }
    case AnimCurveKind.STEPS: {
      const count = Math.max(1, curve.p0);
      const raw = t * count;
      const step = curve.p1 !== 0 ? Math.ceil(raw) : Math.floor(raw);
      return Math.max(0, Math.min(1, step / count));
    }
    default:
      return t;
  }
}

/* ============================================================================
 * Color & Length Interpolation Helpers
 * ============================================================================ */

export function parseColorArgb(value: unknown): number | null {
  if (value === undefined || value === null) {
    return null;
  }
  if (typeof value === 'number' && Number.isFinite(value)) {
    return value >>> 0;
  }
  if (typeof value === 'object' && 'argb' in value && typeof (value as CssColorLike).argb === 'number') {
    return ((value as CssColorLike).argb) >>> 0;
  }
  try {
    const parsed = parseCssColorValue(value);
    return parsed ? (parsed.argb >>> 0) : null;
  } catch {
    return null;
  }
}

export function interpolateArgb(fromArgb: number, toArgb: number, t: number): number {
  const f = fromArgb >>> 0;
  const g = toArgb >>> 0;
  const a0 = (f >>> 24) & 0xff;
  const r0 = (f >>> 16) & 0xff;
  const g0 = (f >>> 8) & 0xff;
  const b0 = f & 0xff;

  const a1 = (g >>> 24) & 0xff;
  const r1 = (g >>> 16) & 0xff;
  const g1 = (g >>> 8) & 0xff;
  const b1 = g & 0xff;

  const clampByte = (v: number): number => (v < 0 ? 0 : v > 255 ? 255 : Math.round(v));
  const a = clampByte(a0 + (a1 - a0) * t);
  const r = clampByte(r0 + (r1 - r0) * t);
  const gr = clampByte(g0 + (g1 - g0) * t);
  const b = clampByte(b0 + (b1 - b0) * t);
  return ((a << 24) | (r << 16) | (gr << 8) | b) >>> 0;
}

export function materializeColorArgb(argb: number): CssColorLike {
  return parseCssColorValue(argb >>> 0)!;
}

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

export interface EvaluatedStop {
  readonly offset: number;
  readonly value: number;
  readonly curve?: ResolvedCurve | undefined;
}

/** Sample a sorted array of stops (`offset` in `[0, 1]`) at normalized progress `progress`. */
export function sampleTrackStops(
  stops: readonly EvaluatedStop[],
  progress: number,
  isColor: boolean,
  fallbackCurve: ResolvedCurve,
  durationMs: number,
): number {
  if (stops.length === 0) {
    return 0;
  }
  if (stops.length === 1 || progress <= stops[0]!.offset) {
    return stops[0]!.value;
  }
  const last = stops[stops.length - 1]!;
  if (progress >= last.offset) {
    return last.value;
  }

  for (let i = 0; i < stops.length - 1; i++) {
    const start = stops[i]!;
    const end = stops[i + 1]!;
    if (progress <= end.offset) {
      const span = end.offset - start.offset;
      const localT = span > 0 ? (progress - start.offset) / span : 1;
      const segCurve = end.curve ?? fallbackCurve;
      const eased = evaluateCurve(localT, segCurve, durationMs * (span > 0 ? span : 1));
      return isColor
        ? interpolateArgb(start.value, end.value, eased)
        : start.value + (end.value - start.value) * eased;
    }
  }
  return last.value;
}

/* ============================================================================
 * Deterministic AnimationClock & Shared Frame Scheduler
 * ============================================================================ */

export interface AnimationClock {
  now(): number;
  schedule(callback: () => void): unknown;
  cancel(handle: unknown): void;
}

interface ActiveTask {
  readonly tick: (deltaMs: number) => boolean;
  cancelled: boolean;
}

let customClock: AnimationClock | null = null;
const activeTasks: ActiveTask[] = [];
let scheduledHandle: unknown = null;
let lastTickAt = 0;

function readNow(): number {
  if (customClock !== null) {
    return customClock.now();
  }
  return typeof performance !== 'undefined' && typeof performance.now === 'function'
    ? performance.now()
    : Date.now();
}

function defaultSchedule(callback: () => void): unknown {
  const raf = (globalThis as { requestAnimationFrame?: (cb: () => void) => unknown })
    .requestAnimationFrame;
  if (typeof raf === 'function') {
    return raf(callback);
  }
  const handle = setTimeout(callback, 16);
  if (typeof handle === 'object' && handle !== null && 'unref' in handle) {
    (handle as { unref: () => void }).unref();
  }
  return handle;
}

function defaultCancel(handle: unknown): void {
  const caf = (globalThis as { cancelAnimationFrame?: (h: unknown) => void })
    .cancelAnimationFrame;
  if (typeof caf === 'function') {
    caf(handle);
    return;
  }
  clearTimeout(handle as ReturnType<typeof setTimeout>);
}

function cancelScheduledPump(): void {
  if (scheduledHandle === null) {
    return;
  }
  const h = scheduledHandle;
  scheduledHandle = null;
  if (customClock !== null) {
    customClock.cancel(h);
  } else {
    defaultCancel(h);
  }
}

function ensurePumpScheduled(): void {
  if (scheduledHandle !== null || activeTasks.length === 0) {
    return;
  }
  lastTickAt = readNow();
  const pump = (): void => {
    scheduledHandle = null;
    const now = readNow();
    const deltaMs = Math.max(0, now - lastTickAt);
    lastTickAt = now;
    runTaskTicks(deltaMs);
    if (activeTasks.length > 0) {
      ensurePumpScheduled();
    }
  };
  scheduledHandle = customClock !== null ? customClock.schedule(pump) : defaultSchedule(pump);
}

function runTaskTicks(deltaMs: number): number {
  const snapshot = activeTasks.slice();
  let stepped = 0;
  for (let i = 0; i < snapshot.length; i++) {
    const task = snapshot[i]!;
    if (task.cancelled) {
      continue;
    }
    stepped++;
    const keepRunning = task.tick(deltaMs);
    if (!keepRunning) {
      task.cancelled = true;
      const idx = activeTasks.indexOf(task);
      if (idx !== -1) {
        activeTasks.splice(idx, 1);
      }
    }
  }
  return stepped;
}

/** Install a deterministic test/runtime animation clock (`null` restores rAF/timer fallback). */
export function setAnimationClock(clock: AnimationClock | null): void {
  cancelScheduledPump();
  customClock = clock;
  if (activeTasks.length > 0) {
    ensurePumpScheduled();
  }
}

export function getAnimationClock(): AnimationClock | null {
  return customClock;
}

export function hasCustomAnimationClock(): boolean {
  return customClock !== null;
}

export function getActiveAnimationCount(): number {
  return activeTasks.length;
}

/**
 * Register a per-frame animation task receiving relative `deltaMs`.
 * Returns an idempotent cancel function.
 */
export function scheduleAnimationTask(tick: (deltaMs: number) => boolean): () => void {
  const task: ActiveTask = { tick, cancelled: false };
  activeTasks.push(task);
  ensurePumpScheduled();
  return () => {
    if (task.cancelled) {
      return;
    }
    task.cancelled = true;
    const idx = activeTasks.indexOf(task);
    if (idx !== -1) {
      activeTasks.splice(idx, 1);
    }
    if (activeTasks.length === 0) {
      cancelScheduledPump();
    }
  };
}

/**
 * Deterministically advance all active headless animation tasks by `deltaMs`.
 * Resets any pending pump timer so stepping works identically with or without a custom clock.
 */
export function stepCompatAnimations(deltaMs: number): number {
  const step = Math.max(0, deltaMs);
  cancelScheduledPump();
  const stepped = runTaskTicks(step);
  if (activeTasks.length > 0) {
    ensurePumpScheduled();
  }
  return stepped;
}
