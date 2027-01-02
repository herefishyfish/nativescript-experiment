/**
 * CSS `transition` parser & runtime manager for `@ns-experiment/compat`.
 *
 * Supports `transition` shorthand and `transition-property`, `transition-duration`,
 * `transition-timing-function`, `transition-delay` longhands (comma-separated lists,
 * `all`, `none`, `cubic-bezier(...)`, `spring`, seconds/ms).
 *
 * Offloads to `"NSA1"` via `HOST_ANIM_SUBMIT` on SAB-backed views and runs deterministic
 * frame interpolation via `AnimationClock` in headless mode, retargeting seamlessly when
 * a property changes mid-flight (e.g. class toggle or `:pressed` visual state).
 *
 * Zero circular dependency on `view.ts` or `animation.ts`.
 */

import {
  allocateAnimId,
  encodeAnimProgram,
  estimateSpringDurationMs,
  materializeColorArgb,
  parseColorArgb,
  parseLengthNumber,
  resolveCurveSpec,
  sampleTrackStops,
  scheduleAnimationTask,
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
  AnimTrackProp,
  type StandardSabSession,
} from '../sab-android.js';
import type { ViewBase } from '../view.js';
import { timeConverter } from './keyframe-animation.js';

export interface CssTransitionSpec {
  readonly property: string;
  readonly durationMs: number;
  readonly curve: ResolvedCurve;
  readonly delayMs: number;
}

interface TransitionPropMeta {
  readonly viewProp: string;
  readonly cssName: string;
  readonly trackProp: (typeof AnimTrackProp)[keyof typeof AnimTrackProp];
  readonly kind: 'number' | 'color' | 'length';
  readonly defaultValue: number;
}

const TRANSITIONABLE_LIST: readonly TransitionPropMeta[] = [
  { viewProp: 'opacity', cssName: 'opacity', trackProp: AnimTrackProp.OPACITY, kind: 'number', defaultValue: 1 },
  {
    viewProp: 'backgroundColor',
    cssName: 'background-color',
    trackProp: AnimTrackProp.BACKGROUND_COLOR,
    kind: 'color',
    defaultValue: 0x00000000,
  },
  {
    viewProp: 'translateX',
    cssName: 'translate-x',
    trackProp: AnimTrackProp.TRANSLATE_X,
    kind: 'number',
    defaultValue: 0,
  },
  {
    viewProp: 'translateY',
    cssName: 'translate-y',
    trackProp: AnimTrackProp.TRANSLATE_Y,
    kind: 'number',
    defaultValue: 0,
  },
  { viewProp: 'scaleX', cssName: 'scale-x', trackProp: AnimTrackProp.SCALE_X, kind: 'number', defaultValue: 1 },
  { viewProp: 'scaleY', cssName: 'scale-y', trackProp: AnimTrackProp.SCALE_Y, kind: 'number', defaultValue: 1 },
  { viewProp: 'rotate', cssName: 'rotate', trackProp: AnimTrackProp.ROTATE, kind: 'number', defaultValue: 0 },
  { viewProp: 'rotateX', cssName: 'rotate-x', trackProp: AnimTrackProp.ROTATE_X, kind: 'number', defaultValue: 0 },
  { viewProp: 'rotateY', cssName: 'rotate-y', trackProp: AnimTrackProp.ROTATE_Y, kind: 'number', defaultValue: 0 },
  { viewProp: 'width', cssName: 'width', trackProp: AnimTrackProp.WIDTH, kind: 'length', defaultValue: 0 },
  { viewProp: 'height', cssName: 'height', trackProp: AnimTrackProp.HEIGHT, kind: 'length', defaultValue: 0 },
  {
    viewProp: 'borderRadius',
    cssName: 'border-radius',
    trackProp: AnimTrackProp.BORDER_RADIUS,
    kind: 'number',
    defaultValue: 0,
  },
  {
    viewProp: 'androidElevation',
    cssName: 'android-elevation',
    trackProp: AnimTrackProp.ELEVATION,
    kind: 'number',
    defaultValue: 0,
  },
];

const TRANSITIONABLE_BY_NAME = new Map<string, TransitionPropMeta>();
for (const meta of TRANSITIONABLE_LIST) {
  TRANSITIONABLE_BY_NAME.set(meta.cssName, meta);
  TRANSITIONABLE_BY_NAME.set(meta.viewProp, meta);
  TRANSITIONABLE_BY_NAME.set(meta.viewProp.toLowerCase(), meta);
}

const VALUE_SPLIT_RE = /\s+(?![^(]*\))/;
const MULTIPLE_SPLIT_RE = /,(?![^(]*\))/;
const TIME_TOKEN_RE = /^[+-]?(?:\d+\.?\d*|\.\d+)m?s$/i;
const TIMING_TOKEN_RE = /^(?:ease|linear|ease-in|ease-out|ease-in-out|spring|cubic-bezier\(.*\)|steps\(.*\))$/i;

function normalizeTransitionPropName(raw: string): string {
  const lower = raw.trim().toLowerCase();
  if (lower === 'all' || lower === 'none' || lower === 'transform') {
    return lower;
  }
  return TRANSITIONABLE_BY_NAME.get(lower)?.cssName ?? lower;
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
    const entries = shorthand.split(MULTIPLE_SPLIT_RE);
    for (const entry of entries) {
      const trimmed = entry.trim();
      if (!trimmed) continue;
      const tokens = trimmed.split(VALUE_SPLIT_RE).filter(Boolean);
      let prop = 'all';
      let dur = 0;
      let durSeen = false;
      let delay = 0;
      let curve = resolveCurveSpec('ease');

      for (const tok of tokens) {
        if (TIME_TOKEN_RE.test(tok)) {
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
    props = propRaw
      .split(MULTIPLE_SPLIT_RE)
      .map((p) => normalizeTransitionPropName(p))
      .filter((p) => p.length > 0 && p !== 'none');
  }
  if (durRaw !== undefined) {
    durations = durRaw
      .split(MULTIPLE_SPLIT_RE)
      .map((d) => timeConverter(d.trim()))
      .filter((d) => Number.isFinite(d));
  }
  if (timingRaw !== undefined) {
    curves = timingRaw
      .split(MULTIPLE_SPLIT_RE)
      .map((t) => resolveCurveSpec(t.trim()));
  }
  if (delayRaw !== undefined) {
    delays = delayRaw
      .split(MULTIPLE_SPLIT_RE)
      .map((d) => timeConverter(d.trim()))
      .filter((d) => Number.isFinite(d));
  }

  if (props.length === 0) {
    return [];
  }

  const defaultCurve = resolveCurveSpec('ease');
  const out: CssTransitionSpec[] = [];
  for (let i = 0; i < props.length; i++) {
    const property = props[i]!;
    const durationMs =
      durations.length > 0 ? durations[i % durations.length]! : 0;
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

function getPropValueNumeric(view: ViewBase, meta: TransitionPropMeta): number {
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

function writePropValueNumeric(view: ViewBase, meta: TransitionPropMeta, value: number): void {
  const nextVal = meta.kind === 'color' ? materializeColorArgb(value) : value;
  const desc = findCssProperty(view, meta.viewProp);
  if (desc) {
    // Keep CSS transitions in ValueSource.Css so local overrides and future CSS changes win cleanly.
    desc.setCssValue(view, nextVal as any);
    return;
  }
  const rec = view as unknown as Record<string, unknown>;
  rec[meta.viewProp] = nextVal;
}

function isPropertyPreviouslyApplied(
  view: ViewBase,
  meta: TransitionPropMeta,
  appliedKeys?: ReadonlySet<string>,
): boolean {
  if (appliedKeys?.has(meta.cssName) || appliedKeys?.has(meta.viewProp)) {
    return true;
  }
  if (isTransformProp(meta.viewProp) && appliedKeys?.has('transform')) {
    return true;
  }
  const desc = findCssProperty(view, meta.viewProp);
  return desc ? desc.isSet(view) : false;
}

function findMatchingSpec(
  specs: readonly CssTransitionSpec[],
  meta: TransitionPropMeta,
): CssTransitionSpec | undefined {
  let wildcard: CssTransitionSpec | undefined;
  let transformSpec: CssTransitionSpec | undefined;
  for (let i = specs.length - 1; i >= 0; i--) {
    const s = specs[i]!;
    if (s.property === meta.cssName) {
      return s;
    }
    if (!transformSpec && s.property === 'transform' && isTransformProp(meta.viewProp)) {
      transformSpec = s;
    }
    if (!wildcard && s.property === 'all') {
      wildcard = s;
    }
  }
  return transformSpec ?? wildcard;
}

function isTransformProp(viewProp: string): boolean {
  return (
    viewProp === 'translateX' ||
    viewProp === 'translateY' ||
    viewProp === 'scaleX' ||
    viewProp === 'scaleY' ||
    viewProp === 'rotate' ||
    viewProp === 'rotateX' ||
    viewProp === 'rotateY'
  );
}

function isSabView(view: ViewBase): view is ViewBase & { _sabSession: StandardSabSession } {
  return view._sabNodeId !== 0 && view._sabSession !== null && !view._sabHosted;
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
    for (const meta of TRANSITIONABLE_LIST) {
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

    for (const meta of TRANSITIONABLE_LIST) {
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

      // Retarget any in-flight transition cleanly from its current interpolated value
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

      // Prevent 1-frame snap to `toVal` before interpolation starts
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
  meta: TransitionPropMeta,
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

  if (isSabView(view)) {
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
      if (eventName === 'anim:start') return;
      if (done) return;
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
