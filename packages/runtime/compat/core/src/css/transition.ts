/**
 * CSS `transition` parser & `"NSA1"` / `AnimationClock` runtime driver for `@ns-experiment/compat`.
 *
 * Delegates shared easing/time parsing to `./animation-core.ts` and shared animatable track
 * metadata, `"NSA1"` encoding, and stop sampling to `../animation-math.ts`.
 *
 * Zero circular dependency on `view.ts` or `animation.ts`.
 */

import {
  ANIMATABLE_TRACK_BY_NAME,
  ANIMATABLE_TRACK_LIST,
  allocateAnimId,
  encodeAnimProgram,
  estimateSpringDurationMs,
  isSabAnimView,
  isTransformViewProp,
  materializeColorArgb,
  parseColorArgb,
  parseLengthNumber,
  resolveCurveSpec,
  sampleTrackStops,
  scheduleAnimationTask,
  type AnimatableTrackMeta,
  type ResolvedCurve,
} from '../animation-math.js';
import {
  CssProperty,
  getRegisteredProperties,
} from '../properties.js';
import {
  AnimControlOp,
  AnimCurveKind,
  AnimFlag,
  AnimKind,
} from '../sab-android.js';
import type { ViewBase } from '../view.js';
import {
  parseTimeMs,
  splitCssCommaList,
  timeConverter,
} from './animation-core.js';

export interface CssTransitionSpec {
  readonly property: string;
  readonly durationMs: number;
  readonly curve: ResolvedCurve;
  readonly delayMs: number;
}

const VALUE_SPLIT_RE = /\s+(?![^(]*\))/;
const TIMING_TOKEN_RE = /^(?:ease|linear|ease-in|ease-out|ease-in-out|spring|cubic-bezier\(.*\)|steps\(.*\))$/i;

function normalizeTransitionPropName(raw: string): string {
  const lower = raw.trim().toLowerCase();
  if (lower === 'all' || lower === 'none' || lower === 'transform') {
    return lower;
  }
  return ANIMATABLE_TRACK_BY_NAME.get(lower)?.cssName ?? lower;
}

/**
 * Parse CSS `transition`, `transition-property`, `transition-duration`,
 * `transition-timing-function`, and `transition-delay` declarations into normalized specs.
 */
export function parseTransitionDeclarations(
  decls: ReadonlyMap<string, string>,
): CssTransitionSpec[] {
  const shorthand = decls.get('transition');
  const propRaw = decls.get('transition-property');
  const durRaw = decls.get('transition-duration');
  const timingRaw = decls.get('transition-timing-function');
  const delayRaw = decls.get('transition-delay');

  let props: string[] = [];
  let durations: number[] = [];
  let curves: ResolvedCurve[] = [];
  let delays: number[] = [];

  if (shorthand !== undefined) {
    for (const entry of splitCssCommaList(shorthand)) {
      const tokens = entry.split(VALUE_SPLIT_RE).filter(Boolean);
      let prop = 'all';
      let dur = 0;
      let durSeen = false;
      let delay = 0;
      let curve = resolveCurveSpec('ease');

      for (const tok of tokens) {
        if (parseTimeMs(tok) !== undefined) {
          if (!durSeen) {
            dur = timeConverter(tok);
            durSeen = true;
          } else {
            delay = timeConverter(tok);
          }
        } else if (TIMING_TOKEN_RE.test(tok)) {
          curve = resolveCurveSpec(tok);
        } else {
          prop = normalizeTransitionPropName(tok);
        }
      }

      if (prop === 'none') {
        continue;
      }
      props.push(prop);
      durations.push(dur);
      curves.push(curve);
      delays.push(delay);
    }
  }

  if (propRaw !== undefined) {
    props = splitCssCommaList(propRaw)
      .map((p) => normalizeTransitionPropName(p))
      .filter((p) => p.length > 0 && p !== 'none');
  }
  if (durRaw !== undefined) {
    durations = splitCssCommaList(durRaw)
      .map((d) => timeConverter(d))
      .filter((d) => Number.isFinite(d));
  }
  if (timingRaw !== undefined) {
    curves = splitCssCommaList(timingRaw).map((t) => resolveCurveSpec(t));
  }
  if (delayRaw !== undefined) {
    delays = splitCssCommaList(delayRaw)
      .map((d) => timeConverter(d))
      .filter((d) => Number.isFinite(d));
  }

  if (props.length === 0) {
    return [];
  }

  const defaultCurve = resolveCurveSpec('ease');
  const out: CssTransitionSpec[] = [];
  for (let i = 0; i < props.length; i++) {
    const property = props[i]!;
    const durationMs = durations.length > 0 ? durations[i % durations.length]! : 0;
    const curve = curves.length > 0 ? curves[i % curves.length]! : defaultCurve;
    const delayMs = delays.length > 0 ? delays[i % delays.length]! : 0;
    const effectiveDuration =
      durationMs > 0
        ? durationMs
        : curve.kind === AnimCurveKind.SPRING
          ? estimateSpringDurationMs(curve.p0, curve.p1, curve.p2, curve.p3)
          : 0;
    if (effectiveDuration <= 0 && delayMs <= 0) {
      continue;
    }
    out.push({ property, durationMs: effectiveDuration, curve, delayMs });
  }
  return out;
}

interface ActivePropTransition {
  readonly targetValue: number;
  getCurrentValue(): number;
  cancel(commit?: boolean): void;
}

const activeTransitionsByView = new WeakMap<ViewBase, Map<string, ActivePropTransition>>();

function getPropValueNumeric(view: ViewBase, meta: AnimatableTrackMeta): number {
  const raw = (view as unknown as Record<string, unknown>)[meta.viewProp];
  if (meta.kind === 'color') {
    return parseColorArgb(raw) ?? meta.defaultValue;
  }
  if (meta.kind === 'length') {
    return parseLengthNumber(raw) ?? meta.defaultValue;
  }
  return typeof raw === 'number' && Number.isFinite(raw) ? raw : meta.defaultValue;
}

function findCssProperty(view: ViewBase, viewProp: string): CssProperty<any, any> | undefined {
  const registered = getRegisteredProperties(view);
  for (let i = 0; i < registered.length; i++) {
    const prop = registered[i]!;
    if (prop.name === viewProp && prop instanceof CssProperty) {
      return prop;
    }
  }
  return undefined;
}

function writePropValueNumeric(view: ViewBase, meta: AnimatableTrackMeta, value: number): void {
  const nextVal = meta.kind === 'color' ? materializeColorArgb(value) : value;
  const desc = findCssProperty(view, meta.viewProp);
  if (desc) {
    // Keep CSS transitions in ValueSource.Css so local overrides and future CSS changes win cleanly.
    desc.setCssValue(view, nextVal as any);
    return;
  }
  (view as unknown as Record<string, unknown>)[meta.viewProp] = nextVal;
}

function isPropertyPreviouslyApplied(
  view: ViewBase,
  meta: AnimatableTrackMeta,
  appliedKeys?: ReadonlySet<string>,
): boolean {
  if (appliedKeys?.has(meta.cssName) || appliedKeys?.has(meta.viewProp)) {
    return true;
  }
  if (isTransformViewProp(meta.viewProp) && appliedKeys?.has('transform')) {
    return true;
  }
  const desc = findCssProperty(view, meta.viewProp);
  return desc ? desc.isSet(view) : false;
}

function findMatchingSpec(
  specs: readonly CssTransitionSpec[],
  meta: AnimatableTrackMeta,
): CssTransitionSpec | undefined {
  let wildcard: CssTransitionSpec | undefined;
  let transformSpec: CssTransitionSpec | undefined;
  for (let i = specs.length - 1; i >= 0; i--) {
    const s = specs[i]!;
    if (s.property === meta.cssName) {
      return s;
    }
    if (!transformSpec && s.property === 'transform' && isTransformViewProp(meta.viewProp)) {
      transformSpec = s;
    }
    if (!wildcard && s.property === 'all') {
      wildcard = s;
    }
  }
  return transformSpec ?? wildcard;
}

export class CssTransitionManager {
  static hasActiveTransitions(view: ViewBase): boolean {
    const map = activeTransitionsByView.get(view);
    return map !== undefined && map.size > 0;
  }

  /** Capture current values for previously-styled or in-flight transitionable properties prior to CSS re-apply. */
  static snapshot(
    view: ViewBase,
    specs: readonly CssTransitionSpec[],
    appliedKeys?: ReadonlySet<string>,
  ): Map<string, number> {
    const snap = new Map<string, number>();
    const activeMap = activeTransitionsByView.get(view);
    for (const meta of ANIMATABLE_TRACK_LIST) {
      const inflight = activeMap?.get(meta.viewProp);
      if (!inflight && !findMatchingSpec(specs, meta)) {
        continue;
      }
      if (!inflight && appliedKeys !== undefined && !isPropertyPreviouslyApplied(view, meta, appliedKeys)) {
        continue;
      }
      snap.set(meta.viewProp, inflight ? inflight.getCurrentValue() : getPropValueNumeric(view, meta));
    }
    return snap;
  }

  /**
   * Compare `beforeSnapshot` with post-apply values on `view` and smoothly animate any
   * changed property matching `specs`, retargeting in-flight transitions mid-flight.
   */
  static trigger(
    view: ViewBase,
    specs: readonly CssTransitionSpec[],
    beforeSnapshot: ReadonlyMap<string, number>,
  ): void {
    let activeMap = activeTransitionsByView.get(view);

    for (const meta of ANIMATABLE_TRACK_LIST) {
      const fromVal = beforeSnapshot.get(meta.viewProp);
      if (fromVal === undefined) {
        continue;
      }
      const toVal = getPropValueNumeric(view, meta);
      const existing = activeMap?.get(meta.viewProp);
      if (!existing && fromVal === toVal) {
        continue;
      }
      if (existing && existing.targetValue === toVal) {
        writePropValueNumeric(view, meta, existing.getCurrentValue());
        continue;
      }

      const spec = findMatchingSpec(specs, meta);
      if (!spec) {
        if (existing) {
          existing.cancel(false);
          activeMap!.delete(meta.viewProp);
        }
        continue;
      }

      const startVal = existing ? existing.getCurrentValue() : fromVal;
      if (existing) {
        existing.cancel(true);
        activeMap!.delete(meta.viewProp);
      }

      if (startVal === toVal) {
        writePropValueNumeric(view, meta, toVal);
        continue;
      }

      if (!activeMap) {
        activeMap = new Map<string, ActivePropTransition>();
        activeTransitionsByView.set(view, activeMap);
      }

      writePropValueNumeric(view, meta, startVal);

      const handle = startSinglePropertyTransition(view, meta, startVal, toVal, spec, () => {
        const currentMap = activeTransitionsByView.get(view);
        if (currentMap?.get(meta.viewProp) === handle) {
          currentMap.delete(meta.viewProp);
          if (currentMap.size === 0) {
            activeTransitionsByView.delete(view);
          }
        }
      });
      activeMap.set(meta.viewProp, handle);
    }
  }

  static cancelTransitions(view: ViewBase): void {
    const activeMap = activeTransitionsByView.get(view);
    if (!activeMap) {
      return;
    }
    const entries = Array.from(activeMap.values());
    activeMap.clear();
    activeTransitionsByView.delete(view);
    for (let i = 0; i < entries.length; i++) {
      entries[i]!.cancel();
    }
  }
}

function startSinglePropertyTransition(
  view: ViewBase,
  meta: AnimatableTrackMeta,
  startVal: number,
  endVal: number,
  spec: CssTransitionSpec,
  onDone: () => void,
): ActivePropTransition {
  const isColor = meta.kind === 'color';
  const stops = [
    { offset: 0, value: startVal, curve: spec.curve },
    { offset: 1, value: endVal, curve: spec.curve },
  ];
  let currentValue = startVal;
  const startedAtMs = Date.now();

  if (isSabAnimView(view)) {
    const session = view._sabSession;
    const nodeId = view._sabNodeId;
    const animId = allocateAnimId();
    const kind = spec.curve.kind === AnimCurveKind.SPRING ? AnimKind.SPRING : AnimKind.TIMING;
    const programBytes = encodeAnimProgram({
      animId,
      kind,
      flags: AnimFlag.FILL_FORWARDS | AnimFlag.INTERRUPT_EXISTING,
      durationMs: spec.durationMs,
      delayMs: spec.delayMs,
      iterations: 1,
      curve: spec.curve,
      tracks: [
        {
          propId: meta.trackProp,
          stops: [
            { offset: 0, value: startVal },
            { offset: 1, value: endVal },
          ],
        },
      ],
    });

    let done = false;
    session.registerAnimationListener(animId, (eventName) => {
      if (eventName === 'anim:start' || done) return;
      done = true;
      if (eventName === 'anim:finish') {
        currentValue = endVal;
        writePropValueNumeric(view, meta, endVal);
      }
      onDone();
    });
    session.submitHostAnimation(nodeId, kind, programBytes);

    return {
      targetValue: endVal,
      getCurrentValue(): number {
        if (done) return currentValue;
        const elapsed = Date.now() - startedAtMs;
        if (elapsed <= spec.delayMs) return startVal;
        const p = spec.durationMs > 0 ? Math.min(1, (elapsed - spec.delayMs) / spec.durationMs) : 1;
        return sampleTrackStops(stops, p, isColor, spec.curve, spec.durationMs);
      },
      cancel(commit = false): void {
        if (done) return;
        done = true;
        session.unregisterAnimationListener(animId);
        session.controlHostAnimation(nodeId, AnimControlOp.CANCEL, animId, commit ? 1 : 0);
        onDone();
      },
    };
  }

  let elapsedMs = 0;
  let done = false;
  const totalMs = spec.delayMs + spec.durationMs;

  const cancelTask = scheduleAnimationTask((deltaMs) => {
    if (done) return false;
    elapsedMs += deltaMs;
    if (elapsedMs < spec.delayMs) {
      return true;
    }
    if (elapsedMs >= totalMs) {
      done = true;
      currentValue = endVal;
      writePropValueNumeric(view, meta, endVal);
      onDone();
      return false;
    }
    const progress = spec.durationMs > 0 ? (elapsedMs - spec.delayMs) / spec.durationMs : 1;
    const sampled = sampleTrackStops(stops, progress, isColor, spec.curve, spec.durationMs);
    currentValue = sampled;
    writePropValueNumeric(view, meta, sampled);
    return true;
  });

  return {
    targetValue: endVal,
    getCurrentValue(): number {
      return currentValue;
    },
    cancel(): void {
      if (done) return;
      done = true;
      cancelTask();
      onDone();
    },
  };
}
