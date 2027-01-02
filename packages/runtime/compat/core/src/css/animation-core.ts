/**
 * Canonical CSS animation & transition core for `@ns-experiment/compat`.
 *
 * Single source of truth for:
 * - Cubic-bezier, `steps(...)`, and named CSS easing functions
 * - CSS `<time>` parsing & animation/transition shorthand tokenizing
 * - Shared `@keyframes` stop/offset/direction/iteration/fill-mode helpers & frame clock utilities
 * - Re-exports pure color/length/number/transform interpolators from `./animation-interpolate.ts`
 *
 * Zero circular dependency on `view.ts`, `style.ts`, `css-tree.ts`, or `sab-android.ts`.
 */

import { CoreTypes, CubicBezierAnimationCurve } from '../core-types.js';
import {
  COLOR_CSS_PROPS,
  interpolateArgb,
  interpolateColorString,
  interpolateCssValue,
  interpolateLengthOrNumber,
  interpolateTransformString,
  parseAngleDeg,
  parseColorToArgbRaw,
  parseLengthNumber,
  sampleInterpolatedCssValue,
  transformConverter,
  type Pair,
  type Rotate3D,
  type TransformFunctionsInfo,
  type ValueInterpolator,
} from './animation-interpolate.js';
import { tokenizeCss } from './css-shorthands.js';

export {
  COLOR_CSS_PROPS,
  interpolateArgb,
  interpolateColorString,
  interpolateCssValue,
  interpolateLengthOrNumber,
  interpolateTransformString,
  parseAngleDeg,
  parseColorToArgbRaw,
  parseLengthNumber,
  sampleInterpolatedCssValue,
  transformConverter,
  type Pair,
  type Rotate3D,
  type TransformFunctionsInfo,
  type ValueInterpolator,
};

export type EasingFn = (t: number) => number;
export type StepsPosition =
  | 'start'
  | 'end'
  | 'jump-start'
  | 'jump-end'
  | 'jump-none'
  | 'jump-both';

export type CssAnimationDirection = 'normal' | 'reverse' | 'alternate' | 'alternate-reverse';
export type CssAnimationFillMode = 'none' | 'forwards' | 'backwards' | 'both';
export type CssAnimationPlayState = 'running' | 'paused';

export interface ParsedAnimationShorthandTokens {
  readonly name?: string | undefined;
  readonly duration?: string | undefined;
  readonly delay?: string | undefined;
  readonly timing?: string | undefined;
  readonly iterationCount?: string | undefined;
  readonly direction?: CssAnimationDirection | undefined;
  readonly fillMode?: CssAnimationFillMode | undefined;
  readonly playState?: CssAnimationPlayState | undefined;
}

/* ============================================================================
 * Cubic-Bezier, Steps & Named Easing Functions
 * ============================================================================ */

export const NAMED_BEZIER_POINTS: Readonly<
  Record<'linear' | 'ease' | 'ease-in' | 'ease-out' | 'ease-in-out', readonly [number, number, number, number]>
> = Object.freeze({
  linear: Object.freeze([0, 0, 1, 1] as const),
  ease: Object.freeze([0.25, 0.1, 0.25, 1] as const),
  'ease-in': Object.freeze([0.42, 0, 1, 1] as const),
  'ease-out': Object.freeze([0, 0, 0.58, 1] as const),
  'ease-in-out': Object.freeze([0.42, 0, 0.58, 1] as const),
});

function cubicCoord(u: number, p1: number, p2: number): number {
  const inv = 1 - u;
  return 3 * inv * inv * u * p1 + 3 * inv * u * u * p2 + u * u * u;
}

function cubicSlope(u: number, p1: number, p2: number): number {
  const inv = 1 - u;
  return 3 * inv * inv * p1 + 6 * inv * u * (p2 - p1) + 3 * u * u * (1 - p2);
}

/** Solve CSS `cubic-bezier(x1, y1, x2, y2)` at normalized progress `t` in `[0, 1]`. */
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
  for (let i = 0; i < 8; i++) {
    const err = cubicCoord(u, x1, x2) - t;
    if (Math.abs(err) < 1e-6) return cubicCoord(u, y1, y2);
    const slope = cubicSlope(u, x1, x2);
    if (Math.abs(slope) < 1e-6) break;
    u -= err / slope;
    if (u < 0 || u > 1) break;
  }

  let lo = 0;
  let hi = 1;
  u = t;
  for (let i = 0; i < 24; i++) {
    const x = cubicCoord(u, x1, x2);
    if (Math.abs(x - t) < 1e-6) break;
    if (x < t) lo = u;
    else hi = u;
    u = 0.5 * (lo + hi);
  }
  return cubicCoord(u, y1, y2);
}

export function cubicBezier(x1: number, y1: number, x2: number, y2: number): EasingFn {
  return (t: number): number => evaluateCubicBezier(t, x1, y1, x2, y2);
}

/** Evaluate CSS `steps(count, position)` easing at normalized progress `t`. */
export function evaluateSteps(t: number, count: number, position: string = 'end'): number {
  const safeCount = Math.max(1, count);
  const start = position === 'start' || position === 'jump-start';
  const jumps =
    position === 'jump-none'
      ? Math.max(1, safeCount - 1)
      : position === 'jump-both'
        ? safeCount + 1
        : safeCount;
  const first = start || position === 'jump-both' ? 1 : 0;
  const step = Math.min(
    jumps,
    Math.max(0, (t >= 1 ? safeCount : Math.floor(t * safeCount)) + (t < 1 ? first : jumps - safeCount)),
  );
  return step / jumps;
}

export function stepsEasing(count: number, position: string = 'end'): EasingFn {
  return (t: number): number => evaluateSteps(t, count, position);
}

export const NAMED_EASINGS: Readonly<Record<string, EasingFn>> = Object.freeze({
  linear: (t) => t,
  ease: cubicBezier(...NAMED_BEZIER_POINTS.ease),
  'ease-in': cubicBezier(...NAMED_BEZIER_POINTS['ease-in']),
  'ease-out': cubicBezier(...NAMED_BEZIER_POINTS['ease-out']),
  'ease-in-out': cubicBezier(...NAMED_BEZIER_POINTS['ease-in-out']),
  'step-start': stepsEasing(1, 'start'),
  'step-end': stepsEasing(1, 'end'),
});

const STEPS_POSITIONS = new Set<string>([
  'start',
  'end',
  'jump-start',
  'jump-end',
  'jump-none',
  'jump-both',
]);

/** Parse `cubic-bezier(x1, y1, x2, y2)` coordinates. */
export function parseCubicBezierCoords(
  text: string,
  clampX = false,
): [number, number, number, number] | null {
  const m = /^cubic-bezier\(\s*([^)]+)\s*\)$/i.exec(text.trim());
  if (!m || !m[1]) return null;
  const parts = m[1].split(',').map((s) => s.trim());
  if (parts.length !== 4) return null;
  const nums = parts.map(Number);
  if (!nums.every(Number.isFinite)) return null;
  const [rawX1, y1, rawX2, y2] = nums as [number, number, number, number];
  if (!clampX && (rawX1 < 0 || rawX1 > 1 || rawX2 < 0 || rawX2 > 1)) return null;
  return [Math.max(0, Math.min(1, rawX1)), y1, Math.max(0, Math.min(1, rawX2)), y2];
}

/** Parse `steps(count[, position])`. */
export function parseStepsSpec(
  text: string,
): { count: number; position: StepsPosition } | null {
  const m = /^steps\(\s*([^)]+)\s*\)$/i.exec(text.trim());
  if (!m || !m[1]) return null;
  const args = m[1].split(',').map((a) => a.trim().toLowerCase());
  if (args.length < 1 || args.length > 2 || !/^\d+$/.test(args[0]!)) return null;
  const count = Number.parseInt(args[0]!, 10);
  const pos = (args[1] ?? 'end') as StepsPosition;
  if (!STEPS_POSITIONS.has(pos) || !Number.isFinite(count) || count <= (pos === 'jump-none' ? 1 : 0)) {
    return null;
  }
  return { count, position: pos };
}

/** Parse any CSS timing function (`ease`, `linear`, `cubic-bezier(...)`, `steps(...)`). */
export function parseEasing(text: string): EasingFn | undefined {
  const value = text.trim().toLowerCase();
  const named = NAMED_EASINGS[value];
  if (named) return named;
  const steps = parseStepsSpec(value);
  if (steps) return stepsEasing(steps.count, steps.position);
  const coords = parseCubicBezierCoords(value, false);
  if (coords) return cubicBezier(coords[0], coords[1], coords[2], coords[3]);
  return undefined;
}

const STYLE_CURVE_MAP: Readonly<Record<string, string>> = Object.freeze({
  ease: CoreTypes.AnimationCurve.ease,
  linear: CoreTypes.AnimationCurve.linear,
  'ease-in': CoreTypes.AnimationCurve.easeIn,
  'ease-out': CoreTypes.AnimationCurve.easeOut,
  'ease-in-out': CoreTypes.AnimationCurve.easeInOut,
  spring: CoreTypes.AnimationCurve.spring,
});

function clampUnit(raw: string): number {
  const n = Number.parseFloat(raw.trim());
  if (!Number.isFinite(n)) return 0;
  return n < 0 ? 0 : n > 1 ? 1 : n;
}

/** `@nativescript/core`-compatible timing function converter for `animation-timing-function`. */
export function animationTimingFunctionConverter(
  value: string,
): string | CubicBezierAnimationCurve {
  if (!value) return CoreTypes.AnimationCurve.ease;
  const normalized = value.trim().toLowerCase();
  const mapped = STYLE_CURVE_MAP[normalized];
  if (mapped !== undefined) return mapped;

  const bezierMatch = /^cubic-bezier\(\s*([^)]+)\s*\)$/i.exec(normalized);
  if (bezierMatch && bezierMatch[1]) {
    const coords = bezierMatch[1].split(',').map(clampUnit);
    if (coords.length === 4) {
      return CoreTypes.AnimationCurve.cubicBezier(coords[0]!, coords[1]!, coords[2]!, coords[3]!);
    }
  }

  throw new Error(`Invalid value for animation: ${value}`);
}

/* ============================================================================
 * Time, Shorthand, Stop, Direction & Frame Clock Utilities
 * ============================================================================ */

const TIME_RE = /^([+-]?(?:\d+\.?\d*|\.\d+))(ms|s)$/i;
const ANIM_TIMING_TOKEN_RE = /^(?:ease|linear|ease-in|ease-out|ease-in-out|spring|step-start|step-end|cubic-bezier\(.*\)|steps\(.*\))$/i;

/** Parse strict CSS `<time>` (`200ms`, `0.3s`, `-50ms`) into milliseconds. */
export function parseTimeMs(text: string): number | undefined {
  const m = TIME_RE.exec(text.trim());
  if (!m) return undefined;
  const n = Number.parseFloat(m[1]!);
  return Number.isFinite(n) ? n * (m[2]!.toLowerCase() === 's' ? 1000 : 1) : undefined;
}

/** Compat CSS time converter (accepts bare numbers as seconds, clamps negative values to `0`). */
export function timeConverter(value: string): number {
  const trimmed = String(value).trim().toLowerCase();
  const strict = parseTimeMs(trimmed);
  if (strict !== undefined) return Math.max(0, strict);
  let result = Number.parseFloat(trimmed);
  if (!Number.isFinite(result)) return 0;
  if (!trimmed.endsWith('ms')) result *= 1000;
  return Math.max(0, result);
}

export const DIRECTION_SET: ReadonlySet<CssAnimationDirection> = new Set<CssAnimationDirection>([
  'normal',
  'reverse',
  'alternate',
  'alternate-reverse',
]);
export const FILL_MODE_SET: ReadonlySet<CssAnimationFillMode> = new Set<CssAnimationFillMode>([
  'none',
  'forwards',
  'backwards',
  'both',
]);
export const PLAY_STATE_SET: ReadonlySet<CssAnimationPlayState> = new Set<CssAnimationPlayState>([
  'running',
  'paused',
]);

/** Parenthesis-aware comma list splitter (preserves `cubic-bezier(a, b, c, d)`). */
export function splitCssCommaList(value: string): string[] {
  const out: string[] = [];
  let cur = '';
  let depth = 0;
  for (let i = 0; i < value.length; i++) {
    const ch = value[i]!;
    if (ch === '(') depth++;
    else if (ch === ')') depth = Math.max(0, depth - 1);
    else if (ch === ',' && depth === 0) {
      if (cur.trim()) out.push(cur.trim());
      cur = '';
      continue;
    }
    cur += ch;
  }
  if (cur.trim()) out.push(cur.trim());
  return out;
}

/** Expand a CSS `transition` shorthand into `[property, duration, timing-function, delay]` lists. */
export function splitCssTransitionShorthand(
  value: string,
): [property: string, duration: string, easing: string, delay: string] | undefined {
  const lists: [string[], string[], string[], string[]] = [[], [], [], []];
  let entry: [string | undefined, string | undefined, string | undefined, string | undefined] = [
    undefined,
    undefined,
    undefined,
    undefined,
  ];
  const close = (): void => {
    const initials = ['all', '0s', 'ease', '0s'] as const;
    for (let i = 0; i < 4; i++) lists[i]!.push(entry[i] ?? initials[i]!);
    entry = [undefined, undefined, undefined, undefined];
  };

  let tokens: string[];
  try {
    tokens = tokenizeCss(value);
  } catch {
    return undefined;
  }

  for (const token of tokens) {
    if (token === ',') {
      close();
      continue;
    }
    let slot: number;
    if (parseTimeMs(token) !== undefined) {
      slot = entry[1] === undefined ? 1 : 3;
    } else if (parseEasing(token)) {
      slot = 2;
    } else if (token.toLowerCase() === 'allow-discrete' || token.toLowerCase() === 'normal') {
      continue;
    } else {
      slot = 0;
    }
    if (entry[slot] !== undefined) return undefined;
    entry[slot] = token;
  }
  close();
  return [lists[0].join(', '), lists[1].join(', '), lists[2].join(', '), lists[3].join(', ')];
}

/** Shared CSS `animation` shorthand tokenizer used by both `css-keyframes.ts` and `keyframe-animation.ts`. */
export function parseAnimationShorthandEntries(
  value: string,
  allowSpring = false,
): ParsedAnimationShorthandTokens[] {
  if (!value || typeof value !== 'string') return [];
  const out: ParsedAnimationShorthandTokens[] = [];

  for (const rawEntry of splitCssCommaList(value)) {
    let tokens: string[];
    try {
      tokens = tokenizeCss(rawEntry).filter((t) => t !== ',');
    } catch {
      continue;
    }

    let duration: string | undefined;
    let delay: string | undefined;
    let timing: string | undefined;
    let iterationCount: string | undefined;
    let direction: CssAnimationDirection | undefined;
    let fillMode: CssAnimationFillMode | undefined;
    let playState: CssAnimationPlayState | undefined;
    let name: string | undefined;

    for (const token of tokens) {
      const lower = token.toLowerCase();
      if (parseTimeMs(token) !== undefined) {
        if (duration === undefined) duration = token;
        else if (delay === undefined) delay = token;
      } else if (
        timing === undefined &&
        (parseEasing(token) !== undefined || (allowSpring && lower === 'spring' && ANIM_TIMING_TOKEN_RE.test(token)))
      ) {
        timing = token;
      } else if (iterationCount === undefined && parseIterationCount(token) !== undefined) {
        iterationCount = token;
      } else if (direction === undefined && DIRECTION_SET.has(lower as CssAnimationDirection)) {
        direction = lower as CssAnimationDirection;
      } else if (fillMode === undefined && FILL_MODE_SET.has(lower as CssAnimationFillMode)) {
        fillMode = lower as CssAnimationFillMode;
      } else if (playState === undefined && PLAY_STATE_SET.has(lower as CssAnimationPlayState)) {
        playState = lower as CssAnimationPlayState;
      } else if (name === undefined && parseIterationCount(token) === undefined) {
        name = token;
      }
    }

    out.push({ name, duration, delay, timing, iterationCount, direction, fillMode, playState });
  }
  return out;
}

/** Parse a `@keyframes` stop selector (`from`, `to`, `0%..100%`) into normalized `[0, 1]`. */
export function parseKeyframeOffset(token: string | number): number | null {
  const lower = String(token).trim().toLowerCase();
  if (lower === 'from') return 0;
  if (lower === 'to') return 1;
  if (lower.endsWith('%')) {
    const n = Number.parseFloat(lower.slice(0, -1));
    if (Number.isFinite(n) && n >= 0 && n <= 100) return n / 100;
  }
  return null;
}

/** Parse CSS `animation-iteration-count` (`infinite` or finite non-negative number). */
export function parseIterationCount(token: string): number | undefined {
  const lower = token.trim().toLowerCase();
  if (lower === 'infinite') return Number.POSITIVE_INFINITY;
  if (/^[+-]?(?:\d+\.?\d*|\.\d+)$/.test(lower)) {
    const n = Number.parseFloat(lower);
    if (Number.isFinite(n) && n >= 0) return n;
  }
  return undefined;
}

/** Map raw `[0, 1]` iteration progress through `animation-direction` for `iterationIndex`. */
export function mapDirectionProgress(
  rawProgress: number,
  iterationIndex: number,
  direction: CssAnimationDirection,
): number {
  const reversed =
    direction === 'reverse' ||
    (direction === 'alternate' && iterationIndex % 2 === 1) ||
    (direction === 'alternate-reverse' && iterationIndex % 2 === 0);
  return reversed ? 1 - rawProgress : rawProgress;
}

/** Compute final resting progress in `[0, 1]` for `fill-mode: forwards | both`. */
export function computeFinalAnimationProgress(
  iterationCount: number,
  direction: CssAnimationDirection,
): number {
  if (!Number.isFinite(iterationCount) || iterationCount <= 0) {
    return mapDirectionProgress(0, 0, direction);
  }
  const lastIter = Math.max(0, Math.ceil(iterationCount) - 1);
  return mapDirectionProgress(iterationCount - lastIter, lastIter, direction);
}

/** Locate the matching `}` brace for an opening `{` at `openIdx`, skipping quoted strings. */
export function findMatchingBrace(input: string, openIdx: number): number {
  let depth = 0;
  let quote: string | null = null;
  for (let i = openIdx; i < input.length; i++) {
    const ch = input[i]!;
    if (quote !== null) {
      if (ch === '\\') {
        i++;
        continue;
      }
      if (ch === quote) quote = null;
      continue;
    }
    if (ch === '"' || ch === "'") quote = ch;
    else if (ch === '{') depth++;
    else if (ch === '}' && --depth === 0) return i;
  }
  return -1;
}

export function readMonotonicNowMs(): number {
  return typeof performance === 'object' && typeof performance.now === 'function'
    ? performance.now()
    : Date.now();
}

export function scheduleRafFallback(callback: () => void): unknown {
  const raf = (globalThis as { requestAnimationFrame?: (cb: () => void) => unknown })
    .requestAnimationFrame;
  if (typeof raf === 'function') return raf(callback);
  const handle = setTimeout(callback, 16);
  if (typeof handle === 'object' && handle !== null && 'unref' in handle) {
    (handle as { unref: () => void }).unref();
  }
  return handle;
}

export function cancelRafFallback(handle: unknown): void {
  const caf = (globalThis as { cancelAnimationFrame?: (h: unknown) => void })
    .cancelAnimationFrame;
  if (typeof caf === 'function') {
    caf(handle);
    return;
  }
  clearTimeout(handle as ReturnType<typeof setTimeout>);
}
