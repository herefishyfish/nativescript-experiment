/**
 * W3C CSS `@keyframes` parser & frame-driven animation engine for `@ns-experiment/compat`.
 *
 * Supports:
 * - `@keyframes <name> { from { ... } 50% { ... } to { ... } }` (including comma-separated stops
 *   and per-keyframe `animation-timing-function`)
 * - Full `animation` shorthand & longhand declarations: `name`, `duration`, `timing-function`,
 *   `delay`, `iteration-count` (incl. `infinite`), `direction` (`normal | reverse | alternate |
 *   alternate-reverse`), `fill-mode` (`none | forwards | backwards | both`), `play-state`
 *   (`running | paused`)
 * - Property interpolation reusing `css-transitions.ts` easings + `css-colors.ts` color
 *   interpolation + length/number/transform interpolation
 * - Deterministic stepping via `stepMasonKeyframeAnimations(nowMs)` for unit tests & frame loops!
 *
 * Zero import side effects.
 */

import type { ViewBase } from '../view.js';
import { interpolateCssColor, parseCssColor } from './css-colors.js';
import { tokenizeCss } from './css-shorthands.js';
import {
  interpolateMasonLengthOrNumber,
  interpolateMasonTransform,
  parseMasonEasing,
  parseMasonTimeMs,
  type MasonEasingFn,
} from './css-transitions.js';
import { applyCssPropertyValue } from './css-tree.js';
import { parseDeclarations, splitTopLevel, stripCssComments } from './parser.js';

export type CssKeyframeDirection = 'normal' | 'reverse' | 'alternate' | 'alternate-reverse';
export type CssKeyframeFillMode = 'none' | 'forwards' | 'backwards' | 'both';
export type CssAnimationPlayState = 'running' | 'paused';

export interface ParsedKeyframeStop {
  /** Normalized offset in `[0, 1]`. */
  readonly offset: number;
  /** CSS property declarations at this stop (lowercase property names). */
  readonly declarations: Readonly<Record<string, string>>;
  /** Optional per-keyframe interval easing (`animation-timing-function`). */
  readonly easing?: MasonEasingFn | undefined;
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
  readonly easing: MasonEasingFn;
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

const DEFAULT_EASING = parseMasonEasing('ease')!;

const COLOR_PROPS = new Set([
  'color',
  'background-color',
  'border-color',
  'border-top-color',
  'border-right-color',
  'border-bottom-color',
  'border-left-color',
  'outline-color',
]);

/* ============================================================================
 * `@keyframes` Rule Parser
 * ============================================================================ */

function findMatchingBrace(input: string, openIdx: number): number {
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
    if (ch === '"' || ch === "'") {
      quote = ch;
      continue;
    }
    if (ch === '{') depth++;
    else if (ch === '}') {
      depth--;
      if (depth === 0) return i;
    }
  }
  return -1;
}

function parseKeyframeOffset(token: string): number | null {
  const lower = token.trim().toLowerCase();
  if (lower === 'from') return 0;
  if (lower === 'to') return 1;
  if (lower.endsWith('%')) {
    const n = Number.parseFloat(lower.slice(0, -1));
    if (Number.isFinite(n) && n >= 0 && n <= 100) {
      return n / 100;
    }
  }
  return null;
}

/**
 * Parse one or more `@keyframes <name> { ... }` blocks from CSS text.
 * Merges duplicate offsets in declaration order and preserves per-stop `animation-timing-function`.
 */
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
      { declarations: Record<string, string>; easing?: MasonEasingFn; easingName?: string }
    >();

    let cursor = 0;
    while (cursor < body.length) {
      while (cursor < body.length && /\s/.test(body[cursor]!)) cursor++;
      if (cursor >= body.length) break;
      const stopOpen = body.indexOf('{', cursor);
      if (stopOpen === -1) break;
      const stopClose = findMatchingBrace(body, stopOpen);
      if (stopClose === -1) break;

      const selectorHeader = body.slice(cursor, stopOpen).trim();
      const stopBody = body.slice(stopOpen + 1, stopClose);
      const decls = parseDeclarations(stopBody);

      const offsets = splitTopLevel(selectorHeader, ',')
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
            const fn = parseMasonEasing(d.value);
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

const DIRECTION_SET = new Set<CssKeyframeDirection>([
  'normal',
  'reverse',
  'alternate',
  'alternate-reverse',
]);
const FILL_MODE_SET = new Set<CssKeyframeFillMode>(['none', 'forwards', 'backwards', 'both']);
const PLAY_STATE_SET = new Set<CssAnimationPlayState>(['running', 'paused']);

function parseIterationCount(token: string): number | undefined {
  const lower = token.trim().toLowerCase();
  if (lower === 'infinite') return Number.POSITIVE_INFINITY;
  if (/^[+-]?(?:\d+\.?\d*|\.\d+)$/.test(lower)) {
    const n = Number.parseFloat(lower);
    if (Number.isFinite(n) && n >= 0) return n;
  }
  return undefined;
}

/**
 * Parse a CSS `animation` shorthand value (supports comma-separated animation lists)
 * into `MasonAnimationSpec[]`.
 */
export function parseAnimationShorthand(value: string): MasonAnimationSpec[] {
  if (!value || typeof value !== 'string') return [];
  const entries = splitTopLevel(value, ',');
  const specs: MasonAnimationSpec[] = [];

  for (const rawEntry of entries) {
    const trimmed = rawEntry.trim();
    if (!trimmed) continue;

    let tokens: string[];
    try {
      tokens = tokenizeCss(trimmed).filter((t) => t !== ',');
    } catch {
      continue;
    }

    let durationMs: number | undefined;
    let delayMs: number | undefined;
    let easing: MasonEasingFn | undefined;
    let easingName: string | undefined;
    let iterationCount: number | undefined;
    let direction: CssKeyframeDirection | undefined;
    let fillMode: CssKeyframeFillMode | undefined;
    let playState: CssAnimationPlayState | undefined;
    let name: string | undefined;

    for (const token of tokens) {
      const lower = token.toLowerCase();
      const timeMs = parseMasonTimeMs(token);
      if (timeMs !== undefined) {
        if (durationMs === undefined) {
          durationMs = Math.max(0, timeMs);
        } else if (delayMs === undefined) {
          delayMs = timeMs;
        }
        continue;
      }

      if (easing === undefined) {
        const parsedEasing = parseMasonEasing(token);
        if (parsedEasing) {
          easing = parsedEasing;
          easingName = lower;
          continue;
        }
      }

      if (iterationCount === undefined) {
        const iter = parseIterationCount(token);
        if (iter !== undefined) {
          iterationCount = iter;
          continue;
        }
      }

      if (direction === undefined && DIRECTION_SET.has(lower as CssKeyframeDirection)) {
        direction = lower as CssKeyframeDirection;
        continue;
      }

      if (fillMode === undefined && FILL_MODE_SET.has(lower as CssKeyframeFillMode)) {
        fillMode = lower as CssKeyframeFillMode;
        continue;
      }

      if (playState === undefined && PLAY_STATE_SET.has(lower as CssAnimationPlayState)) {
        playState = lower as CssAnimationPlayState;
        continue;
      }

      if (name === undefined) {
        name = token.replace(/^['"]|['"]$/g, '');
      }
    }

    if (!name || name.toLowerCase() === 'none') {
      continue;
    }

    specs.push({
      name,
      durationMs: durationMs ?? 0,
      delayMs: delayMs ?? 0,
      easing: easing ?? DEFAULT_EASING,
      easingName: easingName ?? 'ease',
      iterationCount: iterationCount ?? 1,
      direction: direction ?? 'normal',
      fillMode: fillMode ?? 'none',
      playState: playState ?? 'running',
    });
  }

  return specs;
}

/**
 * Parse combined `animation` shorthand + `animation-*` longhand declarations into `MasonAnimationSpec[]`.
 */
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

  const durations = get('animation-duration')
    ? splitTopLevel(get('animation-duration')!, ',').map((s) => Math.max(0, parseMasonTimeMs(s) ?? 0))
    : null;
  const delays = get('animation-delay')
    ? splitTopLevel(get('animation-delay')!, ',').map((s) => parseMasonTimeMs(s) ?? 0)
    : null;
  const timings = get('animation-timing-function')
    ? splitTopLevel(get('animation-timing-function')!, ',').map((s) => s.trim().toLowerCase())
    : null;
  const iterations = get('animation-iteration-count')
    ? splitTopLevel(get('animation-iteration-count')!, ',').map((s) => parseIterationCount(s) ?? 1)
    : null;
  const directions = get('animation-direction')
    ? splitTopLevel(get('animation-direction')!, ',').map((s) => {
        const lower = s.trim().toLowerCase();
        return DIRECTION_SET.has(lower as CssKeyframeDirection)
          ? (lower as CssKeyframeDirection)
          : 'normal';
      })
    : null;
  const fillModes = get('animation-fill-mode')
    ? splitTopLevel(get('animation-fill-mode')!, ',').map((s) => {
        const lower = s.trim().toLowerCase();
        return FILL_MODE_SET.has(lower as CssKeyframeFillMode)
          ? (lower as CssKeyframeFillMode)
          : 'none';
      })
    : null;
  const playStates = get('animation-play-state')
    ? splitTopLevel(get('animation-play-state')!, ',').map((s) => {
        const lower = s.trim().toLowerCase();
        return PLAY_STATE_SET.has(lower as CssAnimationPlayState)
          ? (lower as CssAnimationPlayState)
          : 'running';
      })
    : null;

  return specs.map((spec, i) => {
    const easingName = timings ? timings[i % timings.length]! : spec.easingName;
    const easing = timings ? (parseMasonEasing(easingName) ?? DEFAULT_EASING) : spec.easing;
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
 * Keyframe Value Interpolation & Sampling
 * ============================================================================ */

function interpolateKeyframeProperty(
  prop: string,
  from: unknown,
  to: unknown,
  t: number,
): unknown {
  if (t <= 0) return from;
  if (t >= 1) return to;
  if (from === to) return from;

  const lower = prop.toLowerCase();
  if (COLOR_PROPS.has(lower) || (typeof from === 'string' && typeof to === 'string' && parseCssColor(from) && parseCssColor(to))) {
    const mixed = interpolateCssColor(String(from), String(to), t, 'srgb');
    if (mixed !== null) return mixed;
  }

  if (lower === 'transform') {
    const mixFn = interpolateMasonTransform(String(from ?? 'none'), String(to ?? 'none'));
    if (mixFn) return mixFn(t);
  }

  const numMix = interpolateMasonLengthOrNumber(from, to);
  if (numMix) {
    return numMix(t);
  }

  // Discrete fallback per CSS Animations Level 1
  return t < 0.5 ? from : to;
}

/**
 * Sample all animated properties of `keyframes` at normalized iteration progress `progress` (`0..1`).
 */
export function sampleKeyframesAt(
  keyframes: ParsedKeyframesRule,
  progress: number,
  defaultEasing: MasonEasingFn = DEFAULT_EASING,
  baseValues?: Readonly<Record<string, unknown>>,
): Record<string, unknown> {
  const clamped = Math.max(0, Math.min(1, progress));
  const propNames = new Set<string>();
  for (const stop of keyframes.stops) {
    for (const prop of Object.keys(stop.declarations)) {
      propNames.add(prop);
    }
  }

  const output: Record<string, unknown> = {};
  for (const prop of propNames) {
    const propStops: Array<{ offset: number; value: unknown; easing: MasonEasingFn }> = [];
    for (const stop of keyframes.stops) {
      if (prop in stop.declarations) {
        propStops.push({
          offset: stop.offset,
          value: stop.declarations[prop],
          easing: stop.easing ?? defaultEasing,
        });
      }
    }
    if (propStops.length === 0) continue;

    // Synthesize implicit 0% / 100% stops from base value if absent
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
        const eased = prev.easing(localT);
        output[prop] = interpolateKeyframeProperty(prop, prev.value, next.value, eased);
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

/** Register a parsed `@keyframes` rule (or raw CSS string containing `@keyframes`). */
export function registerKeyframes(ruleOrCss: ParsedKeyframesRule | string): void {
  if (typeof ruleOrCss === 'string') {
    for (const parsed of parseKeyframesRule(ruleOrCss)) {
      registeredKeyframes.set(parsed.name, parsed);
    }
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
let keyframeFrameScheduled = false;
let customKeyframeClock: (() => number) | null = null;

function getClockNow(): number {
  if (customKeyframeClock) {
    return customKeyframeClock();
  }
  return typeof performance === 'object' && typeof performance.now === 'function'
    ? performance.now()
    : Date.now();
}

/** Install a custom clock for `@keyframes` animations (pass `null` to restore default clock). */
export function setMasonKeyframeClock(clockFn: (() => number) | null): void {
  customKeyframeClock = clockFn;
}

function scheduleKeyframeFrame(): void {
  if (keyframeFrameScheduled || activeKeyframeRuns.size === 0 || customKeyframeClock !== null) {
    return;
  }
  keyframeFrameScheduled = true;
  const tick = (): void => {
    keyframeFrameScheduled = false;
    stepMasonKeyframeAnimations(getClockNow());
    if (activeKeyframeRuns.size > 0) {
      scheduleKeyframeFrame();
    }
  };
  const raf = (globalThis as { requestAnimationFrame?: (fn: () => void) => unknown })
    .requestAnimationFrame;
  if (typeof raf === 'function') {
    raf(tick);
  } else {
    setTimeout(tick, 16);
  }
}

function kebabToCamel(prop: string): string {
  return prop.replace(/-([a-z])/g, (_, ch: string) => ch.toUpperCase());
}

function readViewBaseProperty(view: ViewBase, cssProp: string): unknown {
  const camel = kebabToCamel(cssProp);
  const v = view as unknown as Record<string, unknown>;
  if (camel in v && v[camel] !== undefined) return v[camel];
  const style = v['style'] as Record<string, unknown> | undefined;
  if (style && camel in style && style[camel] !== undefined) return style[camel];
  if (cssProp === 'opacity') return 1;
  if (cssProp === 'transform') return 'none';
  return 0;
}

function writeAnimatedValue(view: ViewBase, cssProp: string, value: unknown): void {
  try {
    // Keyframe animations override both stylesheet and local values during playback (CSS Cascade).
    applyCssPropertyValue(view, cssProp, value, 'local');
  } catch {
    // Ignore invalid intermediate write
  }
  const onChange = (view as unknown as { _onMasonStylePropChanged?: (p: string) => void })
    ._onMasonStylePropChanged;
  if (typeof onChange === 'function') {
    onChange(cssProp);
  }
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

function mapDirectionProgress(
  rawProgress: number,
  iterationIndex: number,
  direction: CssKeyframeDirection,
): number {
  const reversed =
    direction === 'reverse' ||
    (direction === 'alternate' && iterationIndex % 2 === 1) ||
    (direction === 'alternate-reverse' && iterationIndex % 2 === 0);
  return reversed ? 1 - rawProgress : rawProgress;
}

function applyRunAtProgress(run: InternalKeyframeRun, progress: number): void {
  const values = sampleKeyframesAt(run.keyframes, progress, run.spec.easing, run.baseValues);
  for (const [prop, val] of Object.entries(values)) {
    writeAnimatedValue(run.view, prop, val);
  }
}

function restoreRunBaseValues(run: InternalKeyframeRun): void {
  for (const prop of run.animatedProps) {
    writeAnimatedValue(run.view, prop, run.baseValues[prop]);
  }
}

function detachRun(run: InternalKeyframeRun): void {
  activeKeyframeRuns.delete(run);
  const viewSet = keyframeRunsByView.get(run.view);
  if (viewSet) {
    viewSet.delete(run);
    if (viewSet.size === 0) {
      keyframeRunsByView.delete(run.view);
    }
  }
}

function evaluateRunAt(run: InternalKeyframeRun, nowMs: number): void {
  if (run.finished || run.cancelled) return;

  const effectiveNow =
    run.playState === 'paused' && run.pausedAtMs !== null ? run.pausedAtMs : nowMs;
  const elapsed = effectiveNow - run.startTimeMs - run.pausedAccumulatedMs - run.spec.delayMs;

  if (elapsed < 0) {
    if (run.spec.fillMode === 'backwards' || run.spec.fillMode === 'both') {
      const startProgress = mapDirectionProgress(0, 0, run.spec.direction);
      applyRunAtProgress(run, startProgress);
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
    iterationCount === Number.POSITIVE_INFINITY
      ? Number.POSITIVE_INFINITY
      : durationMs * iterationCount;

  if (durationMs <= 0 || elapsed >= totalDuration) {
    run.finished = true;
    detachRun(run);
    if (fillMode === 'forwards' || fillMode === 'both') {
      let finalProgress: number;
      if (iterationCount === 0) {
        finalProgress = mapDirectionProgress(0, 0, direction);
      } else {
        const lastIter = Math.max(0, Math.ceil(iterationCount) - 1);
        const endFrac = iterationCount - lastIter;
        finalProgress = mapDirectionProgress(endFrac, lastIter, direction);
      }
      applyRunAtProgress(run, finalProgress);
    } else {
      restoreRunBaseValues(run);
    }
    dispatchAnimationEvent(run, 'animationend', totalDuration === Number.POSITIVE_INFINITY ? elapsed : totalDuration);
    return;
  }

  const iterIndex = Math.floor(elapsed / durationMs);
  if (iterIndex > run.lastIteration) {
    run.lastIteration = iterIndex;
    dispatchAnimationEvent(run, 'animationiteration', iterIndex * durationMs);
  }

  const rawProgress = (elapsed - iterIndex * durationMs) / durationMs;
  const progress = mapDirectionProgress(rawProgress, iterIndex, direction);
  applyRunAtProgress(run, progress);
}

/**
 * Start a CSS `@keyframes` animation on `view`.
 *
 * When `startTimeMs` is explicitly provided (e.g. `0`), the animation runs deterministically
 * driven by `stepMasonKeyframeAnimations(nowMs)` unless `options.autoSchedule` is `true`.
 */
export function startMasonKeyframeAnimation(
  view: ViewBase,
  spec: MasonAnimationSpec,
  keyframes?: ParsedKeyframesRule,
  startTimeMs?: number,
  options?: { autoSchedule?: boolean },
): ActiveMasonKeyframeAnimation | null {
  const resolvedKeyframes = keyframes ?? registeredKeyframes.get(spec.name);
  if (!resolvedKeyframes || resolvedKeyframes.stops.length === 0) {
    return null;
  }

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
      if (run.pausedAtMs !== null) {
        run.pausedAccumulatedMs += Math.max(0, t - run.pausedAtMs);
      }
      run.pausedAtMs = null;
      run.playState = 'running';
    },
    cancel(restoreBase = true) {
      if (run.cancelled || run.finished) return;
      run.cancelled = true;
      detachRun(run);
      if (restoreBase) {
        restoreRunBaseValues(run);
      }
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

  // Immediately apply backwards/initial frame at `startMs`
  evaluateRunAt(run, startMs);

  const shouldSchedule = options?.autoSchedule ?? startTimeMs === undefined;
  if (shouldSchedule && !run.finished) {
    scheduleKeyframeFrame();
  }

  return run;
}

/**
 * Deterministically evaluate all active `@keyframes` animations at absolute timestamp `nowMs`.
 * Returns the number of animations still active after this step.
 */
export function stepMasonKeyframeAnimations(nowMs: number): number {
  if (activeKeyframeRuns.size === 0) return 0;
  const runs = Array.from(activeKeyframeRuns);
  for (let i = 0; i < runs.length; i++) {
    const run = runs[i]!;
    if (!run.cancelled && !run.finished) {
      evaluateRunAt(run, nowMs);
    }
  }
  return activeKeyframeRuns.size;
}

/** Cancel all active `@keyframes` animations on `view` (or globally when `view` is omitted). */
export function cancelMasonKeyframeAnimations(view?: ViewBase, restoreBase = true): void {
  if (view) {
    const set = keyframeRunsByView.get(view);
    if (!set) return;
    for (const run of Array.from(set)) {
      run.cancel(restoreBase);
    }
    return;
  }
  for (const run of Array.from(activeKeyframeRuns)) {
    run.cancel(restoreBase);
  }
}

/** Return the count of currently active `@keyframes` animations (for `view` or globally). */
export function getActiveMasonKeyframeAnimationCount(view?: ViewBase): number {
  if (view) {
    return keyframeRunsByView.get(view)?.size ?? 0;
  }
  return activeKeyframeRuns.size;
}
