/**
 * Lightweight cross-platform CSS transition & property interpolation engine for
 * Mason v2 hosts (Android SAB, Windows WinUI 3, Linux GTK4, Desktop, and Headless).
 *
 * Ported from `@triniwiz/nativescript-masonkit/{css-transitions,css-interpolate,css-keyframes}.ts`
 * with zero circular dependencies and deterministic test stepping (`stepMasonTransitions`).
 */

import { tokenizeCss } from './css-shorthands.js';
import { CompatColor, parseCssColorValue } from './style.js';
import type { ViewBase } from '../view/view-base.js';
import { applyCssPropertyValue } from './css-tree.js';

export type MasonEasingFn = (t: number) => number;
export type MasonValueInterpolator<T = unknown> = (t: number) => T;

export interface MasonTransitionSpec {
  readonly property: string;
  readonly durationMs: number;
  readonly delayMs: number;
  readonly easing: MasonEasingFn;
  readonly easingName: string;
}

/* ============================================================================
 * Easing Functions (`cubic-bezier`, `steps`, `linear(...)`, named keywords)
 * ============================================================================ */

export function cubicBezier(x1: number, y1: number, x2: number, y2: number): MasonEasingFn {
  const sample = (a1: number, a2: number, s: number): number =>
    ((1 - 3 * a2 + 3 * a1) * s + (3 * a2 - 6 * a1)) * s * s + 3 * a1 * s;
  const slope = (a1: number, a2: number, s: number): number =>
    3 * (1 - 3 * a2 + 3 * a1) * s * s + 2 * (3 * a2 - 6 * a1) * s + 3 * a1;

  return (t: number): number => {
    if (t <= 0 || t >= 1) return t;
    let s = t;
    for (let i = 0; i < 8; i++) {
      const err = sample(x1, x2, s) - t;
      if (Math.abs(err) < 1e-6) return sample(y1, y2, s);
      const d = slope(x1, x2, s);
      if (Math.abs(d) < 1e-6) break;
      s -= err / d;
    }
    let lo = 0;
    let hi = 1;
    s = t;
    for (let i = 0; i < 30; i++) {
      const x = sample(x1, x2, s);
      if (Math.abs(x - t) < 1e-6) break;
      if (x < t) lo = s;
      else hi = s;
      s = (lo + hi) / 2;
    }
    return sample(y1, y2, s);
  };
}

function stepsEasing(count: number, position: string): MasonEasingFn {
  const start = position === 'start' || position === 'jump-start';
  const jumps =
    position === 'jump-none' ? count - 1 : position === 'jump-both' ? count + 1 : count;
  const first = start || position === 'jump-both' ? 1 : 0;
  return (t: number): number =>
    Math.min(
      jumps,
      Math.max(0, (t >= 1 ? count : Math.floor(t * count)) + (t < 1 ? first : jumps - count)),
    ) / jumps;
}

const NAMED_EASINGS: Readonly<Record<string, MasonEasingFn>> = Object.freeze({
  linear: (t) => t,
  ease: cubicBezier(0.25, 0.1, 0.25, 1),
  'ease-in': cubicBezier(0.42, 0, 1, 1),
  'ease-out': cubicBezier(0, 0, 0.58, 1),
  'ease-in-out': cubicBezier(0.42, 0, 0.58, 1),
  'step-start': stepsEasing(1, 'start'),
  'step-end': stepsEasing(1, 'end'),
});

export function parseMasonEasing(text: string): MasonEasingFn | undefined {
  const value = text.trim().toLowerCase();
  const named = NAMED_EASINGS[value];
  if (named) return named;

  const match = /^(cubic-bezier|steps)\((.*)\)$/.exec(value);
  if (!match) return undefined;
  const args = match[2]!.split(',').map((a) => a.trim());
  if (match[1] === 'steps') {
    const count = Number.parseInt(args[0] ?? '', 10);
    const pos = args[1] ?? 'end';
    return Number.isFinite(count) && count > (pos === 'jump-none' ? 1 : 0)
      ? stepsEasing(count, pos)
      : undefined;
  }
  if (args.length !== 4) return undefined;
  const nums = args.map(Number);
  const [x1, y1, x2, y2] = nums as [number, number, number, number];
  if (!nums.every(Number.isFinite) || x1 < 0 || x1 > 1 || x2 < 0 || x2 > 1) {
    return undefined;
  }
  return cubicBezier(x1, y1, x2, y2);
}

const TIME_RE = /^([+-]?(?:\d+\.?\d*|\.\d+))(ms|s)$/i;

export function parseMasonTimeMs(text: string): number | undefined {
  const m = TIME_RE.exec(text.trim());
  if (!m) return undefined;
  const n = Number.parseFloat(m[1]!);
  return Number.isFinite(n) ? n * (m[2]!.toLowerCase() === 's' ? 1000 : 1) : undefined;
}

/** Expand a CSS `transition` shorthand into `[property, duration, timing-function, delay]` lists. */
export function splitMasonTransition(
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
    for (let i = 0; i < 4; i++) {
      lists[i]!.push(entry[i] ?? initials[i]!);
    }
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
    if (parseMasonTimeMs(token) !== undefined) {
      slot = entry[1] === undefined ? 1 : 3;
    } else if (parseMasonEasing(token)) {
      slot = 2;
    } else if (
      token.toLowerCase() === 'allow-discrete' ||
      token.toLowerCase() === 'normal'
    ) {
      continue;
    } else {
      slot = 0;
    }
    if (entry[slot] !== undefined) return undefined;
    entry[slot] = token;
  }
  close();
  return [
    lists[0].join(', '),
    lists[1].join(', '),
    lists[2].join(', '),
    lists[3].join(', '),
  ];
}

function splitCommaList(value: string): string[] {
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

/** Parse CSS `transition` + longhands into executable `MasonTransitionSpec[]`. */
export function parseMasonTransitionSpecs(input: {
  transition?: string;
  transitionProperty?: string;
  transitionDuration?: string;
  transitionTimingFunction?: string;
  transitionDelay?: string;
}): MasonTransitionSpec[] {
  let propsStr = input.transitionProperty;
  let dursStr = input.transitionDuration;
  let timingsStr = input.transitionTimingFunction;
  let delaysStr = input.transitionDelay;

  if (input.transition) {
    const split = splitMasonTransition(input.transition);
    if (split) {
      propsStr ??= split[0];
      dursStr ??= split[1];
      timingsStr ??= split[2];
      delaysStr ??= split[3];
    }
  }

  const props = splitCommaList(propsStr ?? 'all');
  const durs = splitCommaList(dursStr ?? '0s');
  const timings = splitCommaList(timingsStr ?? 'ease');
  const delays = splitCommaList(delaysStr ?? '0s');

  const specs: MasonTransitionSpec[] = [];
  for (let i = 0; i < props.length; i++) {
    const prop = props[i]!.toLowerCase();
    if (!prop || prop === 'none') continue;
    const durationMs = Math.max(0, parseMasonTimeMs(durs[i % durs.length] ?? '0s') ?? 0);
    const delayMs = parseMasonTimeMs(delays[i % delays.length] ?? '0s') ?? 0;
    const easingName = (timings[i % timings.length] ?? 'ease').trim().toLowerCase();
    const easing = parseMasonEasing(easingName) ?? NAMED_EASINGS['ease']!;
    if (durationMs + Math.max(0, delayMs) <= 0) continue;
    specs.push({ property: prop, durationMs, delayMs, easing, easingName });
  }
  return specs;
}

/* ============================================================================
 * Property Value Interpolation (numeric, length, color, transform)
 * ============================================================================ */

const NUMERIC_RE = /^([+-]?(?:\d+\.?\d*|\.\d+)(?:e[+-]?\d+)?)([a-z]+|%)?$/i;
const COLOR_PROPS = new Set([
  'color',
  'background-color',
  'border-color',
  'border-top-color',
  'border-right-color',
  'border-bottom-color',
  'border-left-color',
]);

function round4(n: number): number {
  return Math.round(n * 10000) / 10000;
}

function lerp(a: number, b: number, t: number): number {
  return a + (b - a) * t;
}

function clampByte(n: number): number {
  return Math.max(0, Math.min(255, Math.round(n)));
}

/** Premultiplied-alpha RGBA color interpolator. */
export function interpolateMasonColor(
  from: unknown,
  to: unknown,
): MasonValueInterpolator<string> | null {
  let c1: CompatColor;
  let c2: CompatColor;
  try {
    const p1 = parseCssColorValue(from as any);
    const p2 = parseCssColorValue(to as any);
    if (!p1 || !p2) return null;
    c1 = new CompatColor(p1);
    c2 = new CompatColor(p2);
  } catch {
    return null;
  }
  return (t: number): string => {
    const a = Math.max(0, Math.min(255, lerp(c1.a, c2.a, t)));
    if (a <= 0.001) return 'rgba(0,0,0,0)';
    const r = clampByte(lerp(c1.r * c1.a, c2.r * c2.a, t) / a);
    const g = clampByte(lerp(c1.g * c1.a, c2.g * c2.a, t) / a);
    const b = clampByte(lerp(c1.b * c1.a, c2.b * c2.a, t) / a);
    const alphaByte = clampByte(a);
    if (alphaByte === 255) {
      return `#${((r << 16) | (g << 8) | b).toString(16).padStart(6, '0')}`;
    }
    return `rgba(${r},${g},${b},${round4(alphaByte / 255)})`;
  };
}

/** Interpolate CSS length/number strings (e.g. `10px` -> `40px`, `0` -> `50%`, `0.2` -> `1`). */
export function interpolateMasonLengthOrNumber(
  from: unknown,
  to: unknown,
): MasonValueInterpolator<number | string> | null {
  if (typeof from === 'number' && typeof to === 'number') {
    if (!Number.isFinite(from) || !Number.isFinite(to) || from === to) return null;
    return (t) => round4(lerp(from, to, t));
  }
  const s1 = String(from ?? '').trim();
  const s2 = String(to ?? '').trim();
  const m1 = NUMERIC_RE.exec(s1);
  const m2 = NUMERIC_RE.exec(s2);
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
  if (!u1) {
    return (t) => round4(lerp(a, b, t));
  }
  return (t) => `${round4(lerp(a, b, t))}${u1}`;
}

/** Interpolate transform function lists (e.g. `translate(0px, 0px) scale(1)` -> `translate(20px, 10px) scale(1.2)`). */
export function interpolateMasonTransform(
  from: string,
  to: string,
): MasonValueInterpolator<string> | null {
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
        args: match[2]!
          .split(',')
          .map((s) => s.trim())
          .filter(Boolean),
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
    const c1 = aCalls[i] ?? {
      name: bCalls[i]!.name,
      args: bCalls[i]!.args.map(() => identityArg(bCalls[i]!.name)),
    };
    const c2 = bCalls[i] ?? {
      name: aCalls[i]!.name,
      args: aCalls[i]!.args.map(() => identityArg(aCalls[i]!.name)),
    };
    if (c1.name !== c2.name || c1.args.length !== c2.args.length) {
      return null;
    }
    const argMixers: Array<(t: number) => string> = [];
    for (let j = 0; j < c1.args.length; j++) {
      const aArg = c1.args[j]!;
      const bArg = c2.args[j]!;
      if (aArg === bArg) {
        argMixers.push(() => aArg);
      } else {
        const m = interpolateMasonLengthOrNumber(aArg, bArg);
        if (!m) return null;
        argMixers.push((t) => String(m(t)));
      }
    }
    const fnName = c1.name;
    mixers.push((t) => `${fnName}(${argMixers.map((fn) => fn(t)).join(', ')})`);
  }

  return (t: number) => mixers.map((m) => m(t)).join(' ');
}

/** Create an interpolator for a CSS property name and `(from, to)` values. */
export function interpolateMasonCssValue(
  cssProperty: string,
  from: unknown,
  to: unknown,
): MasonValueInterpolator | null {
  const prop = cssProperty.trim().toLowerCase();
  if (COLOR_PROPS.has(prop)) {
    return interpolateMasonColor(from, to);
  }
  if (prop === 'transform') {
    return interpolateMasonTransform(String(from ?? 'none'), String(to ?? 'none'));
  }
  return interpolateMasonLengthOrNumber(from, to);
}

/* ============================================================================
 * Lightweight Frame-Driven Mason CSS Transition Runner
 * ============================================================================ */

interface ActiveMasonTransition {
  readonly view: ViewBase;
  readonly property: string;
  readonly from: unknown;
  readonly to: unknown;
  readonly mix: MasonValueInterpolator;
  readonly durationMs: number;
  readonly delayMs: number;
  readonly easing: MasonEasingFn;
  elapsedMs: number;
  started: boolean;
  currentValue: unknown;
  cancelled: boolean;
}

const activeRuns = new Set<ActiveMasonTransition>();
const runsByView = new WeakMap<ViewBase, Map<string, ActiveMasonTransition>>();
let frameScheduled = false;
let lastFrameTime = 0;

function nowMs(): number {
  return typeof performance === 'object' && typeof performance.now === 'function'
    ? performance.now()
    : Date.now();
}

function scheduleNextFrame(): void {
  if (frameScheduled || activeRuns.size === 0) return;
  frameScheduled = true;
  lastFrameTime = nowMs();
  const cb = (): void => {
    frameScheduled = false;
    const now = nowMs();
    const dt = Math.max(0, Math.min(100, now - lastFrameTime));
    lastFrameTime = now;
    stepMasonTransitions(dt);
    if (activeRuns.size > 0) {
      scheduleNextFrame();
    }
  };
  const raf = (globalThis as { requestAnimationFrame?: (fn: () => void) => unknown })
    .requestAnimationFrame;
  if (typeof raf === 'function') {
    raf(cb);
  } else {
    setTimeout(cb, 16);
  }
}

function dispatchTransitionEvent(
  run: ActiveMasonTransition,
  eventName: 'transitionrun' | 'transitionstart' | 'transitionend' | 'transitioncancel',
  elapsedMs: number,
): void {
  if (run.view.hasListeners?.(eventName)) {
    run.view.notify({
      eventName,
      object: run.view,
      propertyName: run.property,
      elapsedTime: Math.max(0, elapsedMs) / 1000,
    });
  }
}

function applyInterpolatedValue(view: ViewBase, cssProperty: string, value: unknown): void {
  try {
    applyCssPropertyValue(view, cssProperty, value, 'css');
  } catch {
    // ignore invalid intermediate write
  }
  const onChange = (view as unknown as { _onMasonStylePropChanged?: (p: string) => void })
    ._onMasonStylePropChanged;
  if (typeof onChange === 'function') {
    onChange(cssProperty);
  }
}

/**
 * Start a smooth CSS transition on `view` for `cssProperty` from `from` to `to`.
 * Replaces/retargets any existing transition on the same `(view, cssProperty)`.
 */
export function startMasonTransition(
  view: ViewBase,
  cssProperty: string,
  from: unknown,
  to: unknown,
  spec: Pick<MasonTransitionSpec, 'durationMs' | 'delayMs' | 'easing'>,
): boolean {
  const prop = cssProperty.trim().toLowerCase();
  let viewMap = runsByView.get(view);
  const existing = viewMap?.get(prop);
  const startVal = existing ? existing.currentValue : from;
  if (existing) {
    existing.cancelled = true;
    activeRuns.delete(existing);
    viewMap!.delete(prop);
    dispatchTransitionEvent(existing, 'transitioncancel', existing.elapsedMs - existing.delayMs);
  }

  const mix = interpolateMasonCssValue(prop, startVal, to);
  if (!mix || spec.durationMs <= 0) {
    applyInterpolatedValue(view, prop, to);
    return false;
  }

  const initialVal = mix(0);
  const run: ActiveMasonTransition = {
    view,
    property: prop,
    from: startVal,
    to,
    mix,
    durationMs: spec.durationMs,
    delayMs: spec.delayMs ?? 0,
    easing: spec.easing,
    elapsedMs: 0,
    started: false,
    currentValue: initialVal,
    cancelled: false,
  };

  if (!viewMap) {
    viewMap = new Map();
    runsByView.set(view, viewMap);
  }
  viewMap.set(prop, run);
  activeRuns.add(run);
  applyInterpolatedValue(view, prop, initialVal);
  dispatchTransitionEvent(run, 'transitionrun', 0);
  scheduleNextFrame();
  return true;
}

/** Deterministically advance all active Mason CSS transitions by `deltaMs` (for tests & frame ticks). */
export function stepMasonTransitions(deltaMs: number): number {
  if (activeRuns.size === 0) return 0;
  const runs = Array.from(activeRuns);
  for (let i = 0; i < runs.length; i++) {
    const run = runs[i]!;
    if (run.cancelled || !activeRuns.has(run)) continue;
    run.elapsedMs += deltaMs;
    const activeElapsed = run.elapsedMs - run.delayMs;
    if (activeElapsed < 0) continue;
    if (!run.started) {
      run.started = true;
      dispatchTransitionEvent(run, 'transitionstart', 0);
    }
    if (activeElapsed >= run.durationMs) {
      activeRuns.delete(run);
      const map = runsByView.get(run.view);
      if (map?.get(run.property) === run) {
        map.delete(run.property);
        if (map.size === 0) runsByView.delete(run.view);
      }
      run.currentValue = run.to;
      applyInterpolatedValue(run.view, run.property, run.to);
      dispatchTransitionEvent(run, 'transitionend', run.durationMs);
      continue;
    }
    const eased = run.easing(activeElapsed / run.durationMs);
    const val = run.mix(eased);
    run.currentValue = val;
    applyInterpolatedValue(run.view, run.property, val);
  }
  return activeRuns.size;
}

/** Cancel all active Mason CSS transitions on `view`. */
export function cancelMasonTransitions(view: ViewBase, commitFinal = false): void {
  const map = runsByView.get(view);
  if (!map) return;
  const runs = Array.from(map.values());
  map.clear();
  runsByView.delete(view);
  for (let i = 0; i < runs.length; i++) {
    const run = runs[i]!;
    run.cancelled = true;
    activeRuns.delete(run);
    if (commitFinal) {
      applyInterpolatedValue(run.view, run.property, run.to);
    }
    dispatchTransitionEvent(run, 'transitioncancel', run.elapsedMs - run.delayMs);
  }
}

export function getActiveMasonTransitionCount(view?: ViewBase): number {
  if (view) {
    return runsByView.get(view)?.size ?? 0;
  }
  return activeRuns.size;
}
