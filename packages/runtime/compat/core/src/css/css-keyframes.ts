/**
 * W3C CSS `@keyframes` parser & frame-driven Mason animation engine for `@ns-experiment/compat`.
 *
 * Delegates easing, time/offset/iteration/shorthand parsing, direction/fill-mode progress math,
 * value interpolation, and frame clock helpers to `./animation-core.ts`.
 *
 * Zero import side effects.
 */

import { getAnimationClock, scheduleAnimationTask } from '../animation-math.js';
import type { ViewBase } from '../view.js';
import {
  DIRECTION_SET,
  FILL_MODE_SET,
  NAMED_EASINGS,
  PLAY_STATE_SET,
  computeFinalAnimationProgress,
  findMatchingBrace,
  mapDirectionProgress,
  parseAnimationShorthandEntries,
  parseEasing,
  parseIterationCount,
  parseKeyframeOffset,
  parseTimeMs,
  readMonotonicNowMs,
  sampleInterpolatedCssValue,
  type CssAnimationDirection,
  type CssAnimationFillMode,
  type CssAnimationPlayState,
  type EasingFn,
} from './animation-core.js';
import {
  asCssViewHooks,
  getStylePropertyHost,
  readHostProperty,
} from './css-assignable.js';
import { applyCssPropertyValue, kebabToCamel } from './tree/property-resolver.js';
import { parseDeclarations, splitTopLevel, stripCssComments } from './parser.js';

export type CssKeyframeDirection = CssAnimationDirection;
export type CssKeyframeFillMode = CssAnimationFillMode;
export type { CssAnimationPlayState };

export interface ParsedKeyframeStop {
  /** Normalized offset in `[0, 1]`. */
  readonly offset: number;
  /** CSS property declarations at this stop (lowercase property names). */
  readonly declarations: Readonly<Record<string, string>>;
  /** Optional per-keyframe interval easing (`animation-timing-function`). */
  readonly easing?: EasingFn | undefined;
  readonly easingName?: string | undefined;
}

export interface ParsedKeyframesRule {
  readonly name: string;
  readonly stops: readonly ParsedKeyframeStop[];
}

export interface MasonAnimationSpec {
  readonly name: string;
  readonly durationMs: number;
  readonly delayMs: number;
  readonly easing: EasingFn;
  readonly easingName: string;
  readonly iterationCount: number;
  readonly direction: CssKeyframeDirection;
  readonly fillMode: CssKeyframeFillMode;
  readonly playState: CssAnimationPlayState;
}

export interface ActiveMasonKeyframeAnimation {
  readonly view: ViewBase;
  readonly spec: MasonAnimationSpec;
  readonly keyframes: ParsedKeyframesRule;
  readonly startTimeMs: number;
  playState: CssAnimationPlayState;
  readonly finished: boolean;
  readonly cancelled: boolean;
  pause(nowMs?: number): void;
  resume(nowMs?: number): void;
  cancel(restoreBase?: boolean): void;
}

const DEFAULT_EASING = NAMED_EASINGS['ease']!;

/* ============================================================================
 * `@keyframes` Rule Parser
 * ============================================================================ */

/** Parse one or more `@keyframes <name> { ... }` blocks from CSS text. */
export function parseKeyframesRule(css: string): ParsedKeyframesRule[] {
  if (!css || typeof css !== 'string') return [];
  const clean = stripCssComments(css);
  const results: ParsedKeyframesRule[] = [];
  const headerRe = /@(?:-webkit-)?keyframes\s+([^\s{]+)/gi;
  let match: RegExpExecArray | null;

  while ((match = headerRe.exec(clean)) !== null) {
    const rawName = match[1]!.replace(/^['"]|['"]$/g, '').trim();
    const braceIdx = clean.indexOf('{', match.index + match[0].length);
    if (!rawName || braceIdx === -1) break;
    const closeIdx = findMatchingBrace(clean, braceIdx);
    if (closeIdx === -1) break;

    const body = clean.slice(braceIdx + 1, closeIdx);
    const mergedByOffset = new Map<
      number,
      { declarations: Record<string, string>; easing?: EasingFn; easingName?: string }
    >();

    let cursor = 0;
    while (cursor < body.length) {
      while (cursor < body.length && /\s/.test(body[cursor]!)) cursor++;
      if (cursor >= body.length) break;
      const stopOpen = body.indexOf('{', cursor);
      if (stopOpen === -1) break;
      const stopClose = findMatchingBrace(body, stopOpen);
      if (stopClose === -1) break;

      const decls = parseDeclarations(body.slice(stopOpen + 1, stopClose));
      const offsets = splitTopLevel(body.slice(cursor, stopOpen).trim(), ',')
        .map(parseKeyframeOffset)
        .filter((v): v is number => v !== null);

      for (const offset of offsets) {
        let entry = mergedByOffset.get(offset);
        if (!entry) {
          entry = { declarations: {} };
          mergedByOffset.set(offset, entry);
        }
        for (const d of decls) {
          if (d.property === 'animation-timing-function') {
            const fn = parseEasing(d.value);
            if (fn) {
              entry.easing = fn;
              entry.easingName = d.value.trim().toLowerCase();
            }
          } else {
            entry.declarations[d.property] = d.value;
          }
        }
      }

      cursor = stopClose + 1;
    }

    const stops: ParsedKeyframeStop[] = Array.from(mergedByOffset.entries())
      .sort((a, b) => a[0] - b[0])
      .map(([offset, entry]) => ({
        offset,
        declarations: Object.freeze(entry.declarations),
        ...(entry.easing ? { easing: entry.easing, easingName: entry.easingName } : {}),
      }));

    results.push({ name: rawName, stops });
    headerRe.lastIndex = closeIdx + 1;
  }

  return results;
}

/* ============================================================================
 * `animation` Shorthand & Longhand Parser
 * ============================================================================ */

/** Parse a CSS `animation` shorthand value (supports comma-separated lists) into `MasonAnimationSpec[]`. */
export function parseAnimationShorthand(value: string): MasonAnimationSpec[] {
  const specs: MasonAnimationSpec[] = [];
  for (const entry of parseAnimationShorthandEntries(value, false)) {
    const cleanName = entry.name?.replace(/^['"]|['"]$/g, '');
    if (!cleanName || cleanName.toLowerCase() === 'none') continue;
    const easingName = entry.timing ? entry.timing.toLowerCase() : 'ease';
    specs.push({
      name: cleanName,
      durationMs: entry.duration ? Math.max(0, parseTimeMs(entry.duration) ?? 0) : 0,
      delayMs: entry.delay ? (parseTimeMs(entry.delay) ?? 0) : 0,
      easing: entry.timing ? (parseEasing(entry.timing) ?? DEFAULT_EASING) : DEFAULT_EASING,
      easingName,
      iterationCount: entry.iterationCount ? (parseIterationCount(entry.iterationCount) ?? 1) : 1,
      direction: entry.direction ?? 'normal',
      fillMode: entry.fillMode ?? 'none',
      playState: entry.playState ?? 'running',
    });
  }
  return specs;
}

function parseList<T>(raw: string | undefined, mapFn: (item: string) => T): T[] | null {
  return raw ? splitTopLevel(raw, ',').map(mapFn) : null;
}

/** Parse combined `animation` shorthand + `animation-*` longhand declarations into `MasonAnimationSpec[]`. */
export function parseAnimationDeclarations(
  decls: ReadonlyMap<string, string> | Readonly<Record<string, string>>,
): MasonAnimationSpec[] {
  const get = (k: string): string | undefined =>
    decls instanceof Map ? decls.get(k) : (decls as Record<string, string>)[k];

  const shorthand = get('animation');
  let specs: MasonAnimationSpec[] = shorthand ? parseAnimationShorthand(shorthand) : [];

  const namesRaw = get('animation-name');
  if (namesRaw) {
    const names = splitTopLevel(namesRaw, ',')
      .map((s) => s.trim().replace(/^['"]|['"]$/g, ''))
      .filter((s) => s && s.toLowerCase() !== 'none');
    specs = names.map((name, idx) => {
      const existing = specs[idx];
      return {
        name,
        durationMs: existing?.durationMs ?? 0,
        delayMs: existing?.delayMs ?? 0,
        easing: existing?.easing ?? DEFAULT_EASING,
        easingName: existing?.easingName ?? 'ease',
        iterationCount: existing?.iterationCount ?? 1,
        direction: existing?.direction ?? 'normal',
        fillMode: existing?.fillMode ?? 'none',
        playState: existing?.playState ?? 'running',
      };
    });
  }

  if (specs.length === 0) return [];

  const durations = parseList(get('animation-duration'), (s) => Math.max(0, parseTimeMs(s) ?? 0));
  const delays = parseList(get('animation-delay'), (s) => parseTimeMs(s) ?? 0);
  const timings = parseList(get('animation-timing-function'), (s) => s.trim().toLowerCase());
  const iterations = parseList(get('animation-iteration-count'), (s) => parseIterationCount(s) ?? 1);
  const directions = parseList(get('animation-direction'), (s) => {
    const lower = s.trim().toLowerCase();
    return DIRECTION_SET.has(lower as CssKeyframeDirection) ? (lower as CssKeyframeDirection) : 'normal';
  });
  const fillModes = parseList(get('animation-fill-mode'), (s) => {
    const lower = s.trim().toLowerCase();
    return FILL_MODE_SET.has(lower as CssKeyframeFillMode) ? (lower as CssKeyframeFillMode) : 'none';
  });
  const playStates = parseList(get('animation-play-state'), (s) => {
    const lower = s.trim().toLowerCase();
    return PLAY_STATE_SET.has(lower as CssAnimationPlayState) ? (lower as CssAnimationPlayState) : 'running';
  });

  return specs.map((spec, i) => {
    const easingName = timings ? timings[i % timings.length]! : spec.easingName;
    const easing = timings ? (parseEasing(easingName) ?? DEFAULT_EASING) : spec.easing;
    return {
      name: spec.name,
      durationMs: durations ? durations[i % durations.length]! : spec.durationMs,
      delayMs: delays ? delays[i % delays.length]! : spec.delayMs,
      easing,
      easingName,
      iterationCount: iterations ? iterations[i % iterations.length]! : spec.iterationCount,
      direction: directions ? directions[i % directions.length]! : spec.direction,
      fillMode: fillModes ? fillModes[i % fillModes.length]! : spec.fillMode,
      playState: playStates ? playStates[i % playStates.length]! : spec.playState,
    };
  });
}

/* ============================================================================
 * Keyframe Sampling
 * ============================================================================ */

/** Sample all animated properties of `keyframes` at normalized iteration progress `progress` (`0..1`). */
export function sampleKeyframesAt(
  keyframes: ParsedKeyframesRule,
  progress: number,
  defaultEasing: EasingFn = DEFAULT_EASING,
  baseValues?: Readonly<Record<string, unknown>>,
): Record<string, unknown> {
  const clamped = Math.max(0, Math.min(1, progress));
  const propNames = new Set<string>();
  for (const stop of keyframes.stops) {
    for (const prop of Object.keys(stop.declarations)) propNames.add(prop);
  }

  const output: Record<string, unknown> = {};
  for (const prop of propNames) {
    const propStops: Array<{ offset: number; value: unknown; easing: EasingFn }> = [];
    for (const stop of keyframes.stops) {
      if (prop in stop.declarations) {
        propStops.push({ offset: stop.offset, value: stop.declarations[prop], easing: stop.easing ?? defaultEasing });
      }
    }
    if (propStops.length === 0) continue;

    if (propStops[0]!.offset > 0 && baseValues && prop in baseValues) {
      propStops.unshift({ offset: 0, value: baseValues[prop], easing: defaultEasing });
    }
    if (propStops[propStops.length - 1]!.offset < 1 && baseValues && prop in baseValues) {
      propStops.push({ offset: 1, value: baseValues[prop], easing: defaultEasing });
    }

    if (clamped <= propStops[0]!.offset) {
      output[prop] = propStops[0]!.value;
      continue;
    }
    const last = propStops[propStops.length - 1]!;
    if (clamped >= last.offset) {
      output[prop] = last.value;
      continue;
    }

    for (let i = 1; i < propStops.length; i++) {
      const prev = propStops[i - 1]!;
      const next = propStops[i]!;
      if (clamped <= next.offset) {
        const span = next.offset - prev.offset;
        const localT = span > 0 ? (clamped - prev.offset) / span : 1;
        output[prop] = sampleInterpolatedCssValue(prop, prev.value, next.value, prev.easing(localT));
        break;
      }
    }
  }

  return output;
}

/* ============================================================================
 * Global `@keyframes` Registry & Deterministic Frame Runner
 * ============================================================================ */

const registeredKeyframes = new Map<string, ParsedKeyframesRule>();

export function registerKeyframes(ruleOrCss: ParsedKeyframesRule | string): void {
  if (typeof ruleOrCss === 'string') {
    for (const parsed of parseKeyframesRule(ruleOrCss)) registeredKeyframes.set(parsed.name, parsed);
    return;
  }
  registeredKeyframes.set(ruleOrCss.name, ruleOrCss);
}

export function getRegisteredKeyframes(name: string): ParsedKeyframesRule | undefined {
  return registeredKeyframes.get(name);
}

export function clearRegisteredKeyframes(): void {
  registeredKeyframes.clear();
}

interface InternalKeyframeRun extends ActiveMasonKeyframeAnimation {
  startTimeMs: number;
  pausedAtMs: number | null;
  pausedAccumulatedMs: number;
  started: boolean;
  lastIteration: number;
  finished: boolean;
  cancelled: boolean;
  readonly baseValues: Record<string, unknown>;
  readonly animatedProps: Set<string>;
}

const activeKeyframeRuns = new Set<InternalKeyframeRun>();
const keyframeRunsByView = new WeakMap<ViewBase, Set<InternalKeyframeRun>>();
let cancelKeyframePump: (() => void) | null = null;
let customKeyframeClock: (() => number) | null = null;

function getClockNow(): number {
  if (customKeyframeClock !== null) return customKeyframeClock();
  const sharedClock = getAnimationClock();
  return sharedClock !== null ? sharedClock.now() : readMonotonicNowMs();
}

function stopKeyframePumpIfIdle(): void {
  if (activeKeyframeRuns.size === 0 && cancelKeyframePump !== null) {
    const cancel = cancelKeyframePump;
    cancelKeyframePump = null;
    cancel();
  }
}

export function setMasonKeyframeClock(clockFn: (() => number) | null): void {
  customKeyframeClock = clockFn;
  if (clockFn !== null && cancelKeyframePump !== null) {
    const cancel = cancelKeyframePump;
    cancelKeyframePump = null;
    cancel();
  }
}

function ensureKeyframePump(): void {
  if (cancelKeyframePump !== null || activeKeyframeRuns.size === 0 || customKeyframeClock !== null) {
    return;
  }
  cancelKeyframePump = scheduleAnimationTask(() => {
    if (activeKeyframeRuns.size === 0 || customKeyframeClock !== null) {
      cancelKeyframePump = null;
      return false;
    }
    stepMasonKeyframeAnimations(getClockNow());
    if (activeKeyframeRuns.size === 0) {
      cancelKeyframePump = null;
      return false;
    }
    return true;
  });
}

function readViewBaseProperty(view: ViewBase, cssProp: string): unknown {
  const camel = kebabToCamel(cssProp);
  if (camel in view) {
    const val = readHostProperty(view, camel);
    if (val !== undefined) return val;
  }
  const style = getStylePropertyHost(view);
  if (style && camel in style) {
    const val = readHostProperty(style, camel);
    if (val !== undefined) return val;
  }
  if (cssProp === 'opacity') return 1;
  if (cssProp === 'transform') return 'none';
  return 0;
}

function writeAnimatedValue(view: ViewBase, cssProp: string, value: unknown): void {
  try {
    applyCssPropertyValue(view, cssProp, value, 'local');
  } catch {
    // Ignore invalid intermediate write
  }
  asCssViewHooks(view)._onStylePropChanged?.(cssProp);
}

function dispatchAnimationEvent(
  run: InternalKeyframeRun,
  eventName: 'animationstart' | 'animationiteration' | 'animationend' | 'animationcancel',
  elapsedMs: number,
): void {
  if (run.view.hasListeners?.(eventName)) {
    run.view.notify({
      eventName,
      object: run.view,
      animationName: run.spec.name,
      elapsedTime: Math.max(0, elapsedMs) / 1000,
    });
  }
}

function applyRunAtProgress(run: InternalKeyframeRun, progress: number): void {
  const values = sampleKeyframesAt(run.keyframes, progress, run.spec.easing, run.baseValues);
  for (const [prop, val] of Object.entries(values)) writeAnimatedValue(run.view, prop, val);
}

function restoreRunBaseValues(run: InternalKeyframeRun): void {
  for (const prop of run.animatedProps) writeAnimatedValue(run.view, prop, run.baseValues[prop]);
}

function detachRun(run: InternalKeyframeRun): void {
  activeKeyframeRuns.delete(run);
  const viewSet = keyframeRunsByView.get(run.view);
  if (viewSet) {
    viewSet.delete(run);
    if (viewSet.size === 0) keyframeRunsByView.delete(run.view);
  }
  stopKeyframePumpIfIdle();
}

function evaluateRunAt(run: InternalKeyframeRun, nowMs: number): void {
  if (run.finished || run.cancelled) return;
  const effectiveNow = run.playState === 'paused' && run.pausedAtMs !== null ? run.pausedAtMs : nowMs;
  const elapsed = effectiveNow - run.startTimeMs - run.pausedAccumulatedMs - run.spec.delayMs;

  if (elapsed < 0) {
    if (run.spec.fillMode === 'backwards' || run.spec.fillMode === 'both') {
      applyRunAtProgress(run, mapDirectionProgress(0, 0, run.spec.direction));
    }
    return;
  }

  if (!run.started) {
    run.started = true;
    run.lastIteration = 0;
    dispatchAnimationEvent(run, 'animationstart', 0);
  }

  const { durationMs, iterationCount, direction, fillMode } = run.spec;
  const totalDuration =
    iterationCount === Number.POSITIVE_INFINITY ? Number.POSITIVE_INFINITY : durationMs * iterationCount;

  if (durationMs <= 0 || elapsed >= totalDuration) {
    run.finished = true;
    detachRun(run);
    if (fillMode === 'forwards' || fillMode === 'both') {
      applyRunAtProgress(run, computeFinalAnimationProgress(iterationCount, direction));
    } else {
      restoreRunBaseValues(run);
    }
    dispatchAnimationEvent(
      run,
      'animationend',
      totalDuration === Number.POSITIVE_INFINITY ? elapsed : totalDuration,
    );
    return;
  }

  const iterIndex = Math.floor(elapsed / durationMs);
  if (iterIndex > run.lastIteration) {
    run.lastIteration = iterIndex;
    dispatchAnimationEvent(run, 'animationiteration', iterIndex * durationMs);
  }

  applyRunAtProgress(run, mapDirectionProgress((elapsed - iterIndex * durationMs) / durationMs, iterIndex, direction));
}

export function startMasonKeyframeAnimation(
  view: ViewBase,
  spec: MasonAnimationSpec,
  keyframes?: ParsedKeyframesRule,
  startTimeMs?: number,
  options?: { autoSchedule?: boolean },
): ActiveMasonKeyframeAnimation | null {
  const resolvedKeyframes = keyframes ?? registeredKeyframes.get(spec.name);
  if (!resolvedKeyframes || resolvedKeyframes.stops.length === 0) return null;

  const animatedProps = new Set<string>();
  const baseValues: Record<string, unknown> = {};
  for (const stop of resolvedKeyframes.stops) {
    for (const prop of Object.keys(stop.declarations)) {
      if (!animatedProps.has(prop)) {
        animatedProps.add(prop);
        baseValues[prop] = readViewBaseProperty(view, prop);
      }
    }
  }

  const startMs = startTimeMs ?? getClockNow();
  const run: InternalKeyframeRun = {
    view,
    spec,
    keyframes: resolvedKeyframes,
    startTimeMs: startMs,
    playState: spec.playState,
    pausedAtMs: spec.playState === 'paused' ? startMs : null,
    pausedAccumulatedMs: 0,
    started: false,
    lastIteration: 0,
    finished: false,
    cancelled: false,
    baseValues,
    animatedProps,
    pause(now?: number) {
      if (run.finished || run.cancelled || run.playState === 'paused') return;
      run.playState = 'paused';
      run.pausedAtMs = now ?? getClockNow();
    },
    resume(now?: number) {
      if (run.finished || run.cancelled || run.playState === 'running') return;
      const t = now ?? getClockNow();
      if (run.pausedAtMs !== null) run.pausedAccumulatedMs += Math.max(0, t - run.pausedAtMs);
      run.pausedAtMs = null;
      run.playState = 'running';
    },
    cancel(restoreBase = true) {
      if (run.cancelled || run.finished) return;
      run.cancelled = true;
      detachRun(run);
      if (restoreBase) restoreRunBaseValues(run);
      dispatchAnimationEvent(run, 'animationcancel', getClockNow() - run.startTimeMs - run.spec.delayMs);
    },
  };

  let viewSet = keyframeRunsByView.get(view);
  if (!viewSet) {
    viewSet = new Set();
    keyframeRunsByView.set(view, viewSet);
  }
  viewSet.add(run);
  activeKeyframeRuns.add(run);

  evaluateRunAt(run, startMs);

  const shouldSchedule = options?.autoSchedule ?? startTimeMs === undefined;
  if (shouldSchedule && !run.finished) ensureKeyframePump();

  return run;
}

export function stepMasonKeyframeAnimations(nowMs: number): number {
  if (activeKeyframeRuns.size === 0) return 0;
  for (const run of Array.from(activeKeyframeRuns)) {
    if (!run.cancelled && !run.finished) evaluateRunAt(run, nowMs);
  }
  return activeKeyframeRuns.size;
}

export function cancelMasonKeyframeAnimations(view?: ViewBase, restoreBase = true): void {
  const targets = view ? keyframeRunsByView.get(view) : activeKeyframeRuns;
  if (!targets) return;
  for (const run of Array.from(targets)) run.cancel(restoreBase);
}

export function getActiveMasonKeyframeAnimationCount(view?: ViewBase): number {
  if (view) return keyframeRunsByView.get(view)?.size ?? 0;
  return activeKeyframeRuns.size;
}
