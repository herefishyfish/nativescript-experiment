/**
 * Lightweight cross-platform CSS transition driver for Mason hosts
 * (Android SAB, Windows WinUI 3, Linux GTK4, Desktop, and Headless).
 *
 * Delegates all easing, timing, shorthand splitting, and color/length/transform
 * interpolation math to `./animation-core.ts` with deterministic test stepping
 * (`stepMasonTransitions`).
 */

import { scheduleAnimationTask } from '../animation-math.js';
import type { ViewBase } from '../view/view-base.js';
import {
  NAMED_EASINGS,
  cubicBezier,
  interpolateColorString,
  interpolateCssValue,
  interpolateLengthOrNumber,
  interpolateTransformString,
  parseEasing,
  parseTimeMs,
  splitCssCommaList,
  splitCssTransitionShorthand,
  type EasingFn,
  type ValueInterpolator,
} from './animation-core.js';
import { asCssViewHooks } from './css-assignable.js';
import { applyCssPropertyValue } from './tree/property-resolver.js';

export type MasonEasingFn = EasingFn;
export type MasonValueInterpolator<T = unknown> = ValueInterpolator<T>;

export interface MasonTransitionSpec {
  readonly property: string;
  readonly durationMs: number;
  readonly delayMs: number;
  readonly easing: MasonEasingFn;
  readonly easingName: string;
}

export {
  cubicBezier,
  parseEasing as parseMasonEasing,
  parseTimeMs as parseMasonTimeMs,
  splitCssTransitionShorthand as splitMasonTransition,
  interpolateColorString as interpolateMasonColor,
  interpolateLengthOrNumber as interpolateMasonLengthOrNumber,
  interpolateTransformString as interpolateMasonTransform,
  interpolateCssValue as interpolateMasonCssValue,
};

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
    const split = splitCssTransitionShorthand(input.transition);
    if (split) {
      propsStr ??= split[0];
      dursStr ??= split[1];
      timingsStr ??= split[2];
      delaysStr ??= split[3];
    }
  }

  const props = splitCssCommaList(propsStr ?? 'all');
  const durs = splitCssCommaList(dursStr ?? '0s');
  const timings = splitCssCommaList(timingsStr ?? 'ease');
  const delays = splitCssCommaList(delaysStr ?? '0s');

  const specs: MasonTransitionSpec[] = [];
  for (let i = 0; i < props.length; i++) {
    const prop = props[i]!.toLowerCase();
    if (!prop || prop === 'none') continue;
    const durationMs = Math.max(0, parseTimeMs(durs[i % durs.length] ?? '0s') ?? 0);
    const delayMs = parseTimeMs(delays[i % delays.length] ?? '0s') ?? 0;
    const easingName = (timings[i % timings.length] ?? 'ease').trim().toLowerCase();
    const easing = parseEasing(easingName) ?? NAMED_EASINGS['ease']!;
    if (durationMs + Math.max(0, delayMs) <= 0) continue;
    specs.push({ property: prop, durationMs, delayMs, easing, easingName });
  }
  return specs;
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
let cancelTransitionPump: (() => void) | null = null;

function stopTransitionPumpIfIdle(): void {
  if (activeRuns.size === 0 && cancelTransitionPump !== null) {
    const cancel = cancelTransitionPump;
    cancelTransitionPump = null;
    cancel();
  }
}

function ensureTransitionPump(): void {
  if (cancelTransitionPump !== null || activeRuns.size === 0) return;
  cancelTransitionPump = scheduleAnimationTask((deltaMs) => {
    if (activeRuns.size === 0) {
      cancelTransitionPump = null;
      return false;
    }
    stepMasonTransitions(Math.min(100, deltaMs));
    if (activeRuns.size === 0) {
      cancelTransitionPump = null;
      return false;
    }
    return true;
  });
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
  asCssViewHooks(view)._onStylePropChanged?.(cssProperty);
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

  const mix = interpolateCssValue(prop, startVal, to);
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
  ensureTransitionPump();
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
  stopTransitionPumpIfIdle();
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
  stopTransitionPumpIfIdle();
}

export function getActiveMasonTransitionCount(view?: ViewBase): number {
  if (view) {
    return runsByView.get(view)?.size ?? 0;
  }
  return activeRuns.size;
}
