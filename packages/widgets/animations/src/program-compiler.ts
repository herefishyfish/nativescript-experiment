import { clamp01 } from './math.js';
import {
  ANIM_SEG_CURVE_INHERIT,
  ANIM_STOP_FLAG_FROM_CURRENT,
  AnimCurveKind,
  AnimFlag,
  AnimKind,
  encodeAnimationProgram,
  type AnimCurveKindValue,
  type AnimKindValue,
  type EncodedAnimStop,
  type EncodedAnimTrack,
} from './protocol.js';
import { PROP_TABLE } from './sink-adapter.js';
import type {
  AnimatablePropName,
  AnimatableValues,
  AnimationDirection,
  AnimationFillMode,
  AnimationId,
  AnimationSpec,
  CurveSpec,
  KeyframesSpec,
} from './types.js';

export interface NativeTrackState {
  readonly prop: AnimatablePropName;
  readonly target: number;
  readonly fromCurrent: boolean;
}

interface EncodedCurveParams {
  readonly curveKind: AnimCurveKindValue;
  readonly p0: number;
  readonly p1: number;
  readonly p2: number;
  readonly p3: number;
}

function encodeCurveParams(curve: CurveSpec | undefined): EncodedCurveParams | null {
  if (curve === undefined || curve === 'linear') {
    return { curveKind: AnimCurveKind.LINEAR, p0: 0, p1: 0, p2: 0, p3: 0 };
  }
  if (typeof curve === 'function') {
    return null;
  }
  if (typeof curve === 'string') {
    switch (curve) {
      case 'ease':
        return { curveKind: AnimCurveKind.EASE, p0: 0, p1: 0, p2: 0, p3: 0 };
      case 'easeIn':
        return { curveKind: AnimCurveKind.EASE_IN, p0: 0, p1: 0, p2: 0, p3: 0 };
      case 'easeOut':
        return { curveKind: AnimCurveKind.EASE_OUT, p0: 0, p1: 0, p2: 0, p3: 0 };
      case 'easeInOut':
        return { curveKind: AnimCurveKind.EASE_IN_OUT, p0: 0, p1: 0, p2: 0, p3: 0 };
      default: {
        const _exhaustive: never = curve;
        return _exhaustive;
      }
    }
  }
  switch (curve.kind) {
    case 'cubicBezier':
      return {
        curveKind: AnimCurveKind.CUBIC_BEZIER,
        p0: curve.x1,
        p1: curve.y1,
        p2: curve.x2,
        p3: curve.y2,
      };
    case 'steps':
      return {
        curveKind: AnimCurveKind.STEPS,
        p0: Math.max(1, Math.round(curve.count)),
        p1: (curve.jumpEnd ?? true) ? 1 : 0,
        p2: 0,
        p3: 0,
      };
    default: {
      const _exhaustive: never = curve;
      return _exhaustive;
    }
  }
}

/** Returns whether an `AnimationSpec` uses only curves representable in `"NSA1"`. */
export function canEncodeCurveForNative(spec: AnimationSpec): boolean {
  if (spec.kind === 'spring') return true;
  if (typeof spec.curve === 'function') return false;
  if (spec.kind === 'keyframes') {
    for (const kf of spec.keyframes) {
      if (typeof kf.curve === 'function') return false;
      if (kf.curve && typeof kf.curve === 'object' && kf.curve.kind === 'steps') {
        return false;
      }
    }
  }
  return true;
}

/** Maps an `AnimationSpec` variant to its `"NSA1"` wire `AnimKind`. */
export function specAnimKind(spec: AnimationSpec): AnimKindValue {
  switch (spec.kind) {
    case 'spring':
      return AnimKind.SPRING;
    case 'keyframes':
      return AnimKind.KEYFRAMES;
    case 'timing':
      return AnimKind.TIMING;
    default: {
      const _exhaustive: never = spec;
      return _exhaustive;
    }
  }
}

function encodeFlags(
  fill: AnimationFillMode,
  direction: AnimationDirection,
  commitOnCancel: boolean,
  interruptExisting: boolean,
): number {
  let flags = AnimFlag.NONE as number;
  if (fill === 'forwards' || fill === 'both') {
    flags |= AnimFlag.FILL_FORWARDS;
  }
  if (fill === 'backwards' || fill === 'both') {
    flags |= AnimFlag.FILL_BACKWARDS;
  }
  if (direction === 'reverse' || direction === 'alternate-reverse') {
    flags |= AnimFlag.DIRECTION_REVERSE;
  }
  if (direction === 'alternate' || direction === 'alternate-reverse') {
    flags |= AnimFlag.DIRECTION_ALTERNATE;
  }
  if (commitOnCancel) {
    flags |= AnimFlag.COMMIT_ON_CANCEL;
  }
  if (interruptExisting) {
    flags |= AnimFlag.INTERRUPT_EXISTING;
  }
  return flags >>> 0;
}

function buildTwoStopTracks(
  from: AnimatableValues | undefined,
  tracks: readonly NativeTrackState[],
  baseValues: ReadonlyMap<AnimatablePropName, number>,
): EncodedAnimTrack[] {
  return tracks.map((tr) => {
    const desc = PROP_TABLE[tr.prop];
    const fromVal = from?.[tr.prop] ?? baseValues.get(tr.prop) ?? desc.defaultValue;
    const stop0Flags = tr.fromCurrent ? ANIM_STOP_FLAG_FROM_CURRENT : 0;
    return {
      propId: desc.trackProp,
      stops: [
        { offset: 0, value: fromVal, segCurve: ANIM_SEG_CURVE_INHERIT, flags: stop0Flags },
        { offset: 1, value: tr.target, segCurve: ANIM_SEG_CURVE_INHERIT, flags: 0 },
      ],
    };
  });
}

function buildKeyframeTracks(
  spec: KeyframesSpec,
  tracks: readonly NativeTrackState[],
  baseValues: ReadonlyMap<AnimatablePropName, number>,
): EncodedAnimTrack[] {
  const sorted = [...spec.keyframes].sort((a, b) => a.offset - b.offset);
  const encodedTracks: EncodedAnimTrack[] = [];

  for (const tr of tracks) {
    const desc = PROP_TABLE[tr.prop];
    const stops: EncodedAnimStop[] = [];
    for (const kf of sorted) {
      const v = kf[tr.prop];
      if (v === undefined) continue;
      let segCurve: number = ANIM_SEG_CURVE_INHERIT;
      if (kf.curve !== undefined) {
        const seg = encodeCurveParams(kf.curve);
        if (seg === null || seg.curveKind > AnimCurveKind.CUBIC_BEZIER) {
          throw new Error('Keyframe curve cannot be encoded into native NSA1 segCurve');
        }
        segCurve = seg.curveKind;
      }
      stops.push({ offset: clamp01(kf.offset), value: v, segCurve, flags: 0 });
    }
    if (stops.length === 1) {
      const only = stops[0]!;
      const base = baseValues.get(tr.prop) ?? desc.defaultValue;
      if (only.offset > 0) {
        stops.unshift({
          offset: 0,
          value: base,
          segCurve: ANIM_SEG_CURVE_INHERIT,
          flags: tr.fromCurrent ? ANIM_STOP_FLAG_FROM_CURRENT : 0,
        });
      } else {
        stops.push({ offset: 1, value: only.value, segCurve: ANIM_SEG_CURVE_INHERIT, flags: 0 });
      }
    } else if (tr.fromCurrent && stops.length > 0) {
      const first = stops[0]!;
      stops[0] = {
        ...first,
        flags: first.flags ? first.flags | ANIM_STOP_FLAG_FROM_CURRENT : ANIM_STOP_FLAG_FROM_CURRENT,
      };
    }
    encodedTracks.push({ propId: desc.trackProp, stops });
  }

  return encodedTracks;
}

export interface NativeRetargetMeta {
  readonly durationMs: number;
  readonly fill: AnimationFillMode;
  readonly direction: AnimationDirection;
  readonly commitOnCancel: boolean;
}

export interface CompiledNativeProgram {
  readonly kind: AnimKindValue;
  readonly programBytes: Uint8Array;
  readonly tracks: NativeTrackState[];
}

/** Resolves initial `"NSA1"` track metadata for every animated property. */
export function resolveNativeTracks(
  spec: AnimationSpec,
  props: readonly AnimatablePropName[],
  baseSnapshot: ReadonlyMap<AnimatablePropName, number>,
  interruptedProps: ReadonlySet<AnimatablePropName>,
): NativeTrackState[] {
  return props.map((prop) => {
    const hasExplicitFrom = spec.kind !== 'keyframes' && spec.from?.[prop] !== undefined;
    const fromCurrent =
      interruptedProps.has(prop) || (!hasExplicitFrom && spec.kind !== 'keyframes');
    const target =
      spec.kind === 'keyframes'
        ? (spec.keyframes[spec.keyframes.length - 1]?.[prop] ??
          baseSnapshot.get(prop) ??
          PROP_TABLE[prop].defaultValue)
        : spec.to[prop]!;
    return { prop, target, fromCurrent };
  });
}

/** Compiles an in-place native retarget program starting from current host values. */
export function compileNativeRetarget(
  nextNativeId: AnimationId,
  spec: AnimationSpec,
  currentTracks: ReadonlyMap<AnimatablePropName, NativeTrackState>,
  nextTo: AnimatableValues,
  meta: NativeRetargetMeta,
  baseSnapshot: ReadonlyMap<AnimatablePropName, number>,
): CompiledNativeProgram {
  const tracks: NativeTrackState[] = [];
  for (const [prop, current] of currentTracks) {
    tracks.push({
      prop,
      target: nextTo[prop] ?? current.target,
      fromCurrent: true,
    });
  }
  const retargetSpec: AnimationSpec =
    spec.kind === 'keyframes'
      ? {
          kind: 'timing',
          durationMs: meta.durationMs,
          delayMs: 0,
          fill: meta.fill,
          direction: meta.direction,
          curve: spec.curve,
          commitOnCancel: meta.commitOnCancel,
          interruptExisting: true,
          to: nextTo,
        }
      : {
          ...spec,
          delayMs: 0,
          interruptExisting: true,
          to: Object.fromEntries(tracks.map((tr) => [tr.prop, tr.target])) as AnimatableValues,
        };
  return {
    kind: specAnimKind(retargetSpec),
    programBytes: compileNativeProgram(nextNativeId, retargetSpec, tracks, baseSnapshot),
    tracks,
  };
}

/** Compiles an `AnimationSpec` and resolved tracks into `"NSA1"` wire bytes. */
export function compileNativeProgram(
  animId: AnimationId,
  spec: AnimationSpec,
  tracks: readonly NativeTrackState[],
  baseValues: ReadonlyMap<AnimatablePropName, number>,
): Uint8Array {
  const fill: AnimationFillMode = spec.fill ?? 'forwards';
  const direction: AnimationDirection =
    spec.kind === 'spring' ? 'normal' : (spec.direction ?? 'normal');
  const delayMs = Math.max(0, spec.delayMs ?? 0);
  const flags = encodeFlags(
    fill,
    direction,
    spec.commitOnCancel ?? false,
    spec.interruptExisting ?? true,
  );

  if (spec.kind === 'spring') {
    return encodeAnimationProgram({
      animId,
      kind: AnimKind.SPRING,
      flags,
      durationMs: 0,
      delayMs,
      iterations: 1,
      curveKind: AnimCurveKind.SPRING,
      p0: spec.stiffness ?? 180,
      p1: spec.damping ?? 20,
      p2: Math.max(0.001, spec.mass ?? 1),
      p3: spec.initialVelocity ?? 0,
      restDelta: spec.restDelta,
      restSpeed: spec.restSpeed,
      tracks: buildTwoStopTracks(spec.from, tracks, baseValues),
    });
  }

  const curve = encodeCurveParams(spec.curve);
  if (curve === null) {
    throw new Error('Custom JS easing functions cannot be encoded into native NSA1 programs');
  }
  const durationMs = Math.max(0, spec.durationMs);
  const iterations = spec.iterations ?? 1;

  switch (spec.kind) {
    case 'timing':
      return encodeAnimationProgram({
        animId,
        kind: AnimKind.TIMING,
        flags,
        durationMs,
        delayMs,
        iterations,
        curveKind: curve.curveKind,
        p0: curve.p0,
        p1: curve.p1,
        p2: curve.p2,
        p3: curve.p3,
        tracks: buildTwoStopTracks(spec.from, tracks, baseValues),
      });
    case 'keyframes':
      return encodeAnimationProgram({
        animId,
        kind: AnimKind.KEYFRAMES,
        flags,
        durationMs,
        delayMs,
        iterations,
        curveKind: curve.curveKind,
        p0: curve.p0,
        p1: curve.p1,
        p2: curve.p2,
        p3: curve.p3,
        tracks: buildKeyframeTracks(spec, tracks, baseValues),
      });
    default: {
      const _exhaustive: never = spec;
      return _exhaustive;
    }
  }
}
