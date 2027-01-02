import {
  clamp01,
  lerpNumber,
  lerpRgba,
  resolveCurve,
  stepSpringScalar,
} from './math.js';
import { PROP_TABLE } from './sink-adapter.js';
import type {
  AnimatablePropName,
  AnimatableValues,
  AnimationDirection,
  AnimationFillMode,
  AnimationSpec,
  EasingFunction,
} from './types.js';

export interface InternalStop {
  readonly offset: number;
  value: number;
  readonly easing: EasingFunction | null;
}

export interface TrackRuntime {
  readonly prop: AnimatablePropName;
  readonly baseValue: number;
  stops: InternalStop[];
  springPos: number;
  springVel: number;
  springTarget: number;
  colorSpringProgress: number;
  readonly isColor: boolean;
}

export type TrackCommitFn = (
  prop: AnimatablePropName,
  value: number,
  velocity: number,
) => void;

export interface SpringStepParams {
  readonly stiffness: number;
  readonly damping: number;
  readonly mass: number;
  readonly restDelta: number;
  readonly restSpeed: number;
  readonly dtSec: number;
}

export interface SpringStepSummary {
  readonly allSettled: boolean;
  readonly progress: number;
}

export function applyDirection(
  direction: AnimationDirection,
  iterIndex: number,
  rawProgress: number,
): number {
  switch (direction) {
    case 'normal':
      return rawProgress;
    case 'reverse':
      return 1 - rawProgress;
    case 'alternate':
      return (iterIndex & 1) === 1 ? 1 - rawProgress : rawProgress;
    case 'alternate-reverse':
      return (iterIndex & 1) === 0 ? 1 - rawProgress : rawProgress;
    default: {
      const _exhaustive: never = direction;
      return _exhaustive;
    }
  }
}

export function finalIterationPoint(iterations: number): readonly [number, number] {
  if (!Number.isFinite(iterations) || iterations <= 0) {
    return [0, 1];
  }
  const floored = Math.floor(iterations);
  const frac = iterations - floored;
  return frac === 0 ? [Math.max(0, floored - 1), 1] : [floored, frac];
}

function sampleTrackStops(
  track: TrackRuntime,
  easedProgress: number,
  defaultEasing: EasingFunction,
  useSegmentCurve: boolean,
): number {
  const stops = track.stops;
  if (stops.length === 0) return track.baseValue;
  const first = stops[0]!;
  const last = stops[stops.length - 1]!;
  if (stops.length === 1 || easedProgress <= first.offset) return first.value;
  if (easedProgress >= last.offset) return last.value;

  let prev = first;
  let next = last;
  for (let i = 0; i < stops.length - 1; i += 1) {
    const a = stops[i]!;
    const b = stops[i + 1]!;
    if (easedProgress >= a.offset && easedProgress <= b.offset) {
      prev = a;
      next = b;
      break;
    }
  }

  const span = next.offset - prev.offset;
  const linearT = span <= 0 ? 1 : clamp01((easedProgress - prev.offset) / span);
  const localT = useSegmentCurve
    ? (prev.easing ?? defaultEasing)(linearT)
    : linearT;
  return track.isColor
    ? lerpRgba(prev.value, next.value, localT)
    : lerpNumber(prev.value, next.value, localT);
}

/** Builds per-property JS runtime tracks initialized from live values and velocities. */
export function buildJsTracks(
  spec: AnimationSpec,
  props: readonly AnimatablePropName[],
  baseSnapshot: ReadonlyMap<AnimatablePropName, number>,
  nodeLive: ReadonlyMap<AnimatablePropName, number> | undefined,
  nodeVel: ReadonlyMap<AnimatablePropName, number> | undefined,
  interruptedProps: ReadonlySet<AnimatablePropName>,
): Map<AnimatablePropName, TrackRuntime> {
  const tracks = new Map<AnimatablePropName, TrackRuntime>();

  if (spec.kind === 'keyframes') {
    const sorted = [...spec.keyframes].sort((a, b) => a.offset - b.offset);
    for (const prop of props) {
      const desc = PROP_TABLE[prop];
      const baseValue = baseSnapshot.get(prop) ?? desc.defaultValue;
      const stops: InternalStop[] = [];
      for (const kf of sorted) {
        const v = kf[prop];
        if (v === undefined) continue;
        stops.push({
          offset: clamp01(kf.offset),
          value: v,
          easing: kf.curve !== undefined ? resolveCurve(kf.curve) : null,
        });
      }
      if (stops.length === 1) {
        const only = stops[0]!;
        if (only.offset > 0) {
          stops.unshift({ offset: 0, value: baseValue, easing: null });
        } else {
          stops.push({ offset: 1, value: only.value, easing: null });
        }
      }
      const initialVal = stops[0]?.value ?? baseValue;
      tracks.set(prop, {
        prop,
        baseValue,
        stops,
        springPos: initialVal,
        springVel: 0,
        springTarget: stops[stops.length - 1]?.value ?? initialVal,
        colorSpringProgress: 0,
        isColor: desc.isColor,
      });
    }
    return tracks;
  }

  for (const prop of props) {
    const desc = PROP_TABLE[prop];
    const baseValue = baseSnapshot.get(prop) ?? desc.defaultValue;
    const explicitFrom = spec.from?.[prop];
    const startValue = interruptedProps.has(prop)
      ? (nodeLive?.get(prop) ?? explicitFrom ?? baseValue)
      : (explicitFrom ?? baseValue);
    const targetValue = spec.to[prop]!;
    const startVel =
      spec.kind === 'spring'
        ? (interruptedProps.has(prop)
            ? (nodeVel?.get(prop) ?? 0)
            : (spec.initialVelocity ?? 0))
        : 0;

    tracks.set(prop, {
      prop,
      baseValue,
      stops: [
        { offset: 0, value: startValue, easing: null },
        { offset: 1, value: targetValue, easing: null },
      ],
      springPos: startValue,
      springVel: startVel,
      springTarget: targetValue,
      colorSpringProgress: 0,
      isColor: desc.isColor,
    });
  }
  return tracks;
}

/** Samples timing/keyframe tracks at `(iterIndex, rawIterProgress)` and returns directed progress. */
export function applyJsTimingFrame(
  tracks: ReadonlyMap<AnimatablePropName, TrackRuntime>,
  direction: AnimationDirection,
  easing: EasingFunction,
  useSegmentCurve: boolean,
  iterIndex: number,
  rawIterProgress: number,
  commit: TrackCommitFn,
): number {
  const directed = applyDirection(direction, iterIndex, clamp01(rawIterProgress));
  const eased = useSegmentCurve ? directed : easing(directed);

  for (const track of tracks.values()) {
    const value = sampleTrackStops(track, eased, easing, useSegmentCurve);
    track.springPos = value;
    track.springVel = 0;
    commit(track.prop, value, 0);
  }
  return directed;
}

/** Resets every track back to its captured base value. */
export function resetJsTracksToBase(
  tracks: ReadonlyMap<AnimatablePropName, TrackRuntime>,
  commit: TrackCommitFn,
): void {
  for (const track of tracks.values()) {
    track.springPos = track.baseValue;
    track.springVel = 0;
    commit(track.prop, track.baseValue, 0);
  }
}

/** Commits the final resting frame according to animation kind and fill mode. */
export function applyJsFinalTracks(
  kind: AnimationSpec['kind'],
  fill: AnimationFillMode,
  iterations: number,
  tracks: ReadonlyMap<AnimatablePropName, TrackRuntime>,
  direction: AnimationDirection,
  easing: EasingFunction,
  commit: TrackCommitFn,
): number {
  if (kind === 'spring') {
    for (const track of tracks.values()) {
      track.springPos = track.springTarget;
      track.springVel = 0;
      track.colorSpringProgress = 1;
      commit(track.prop, track.springTarget, 0);
    }
    return 1;
  }

  if (fill === 'none' || fill === 'backwards') {
    resetJsTracksToBase(tracks, commit);
    return 1;
  }

  const [lastIter, lastFrac] = finalIterationPoint(iterations);
  return applyJsTimingFrame(
    tracks,
    direction,
    easing,
    kind === 'keyframes',
    lastIter,
    lastFrac,
    commit,
  );
}

/** Advances damped spring tracks by `params.dtSec`. */
export function stepJsSpringTracks(
  tracks: ReadonlyMap<AnimatablePropName, TrackRuntime>,
  params: SpringStepParams,
  commit: TrackCommitFn,
): SpringStepSummary {
  let allSettled = true;
  let totalProgress = 0;
  let trackCount = 0;

  for (const track of tracks.values()) {
    if (track.isColor) {
      const from = track.stops[0]?.value ?? track.baseValue;
      const next = stepSpringScalar(
        track.colorSpringProgress,
        track.springVel,
        1,
        params.stiffness,
        params.damping,
        params.mass,
        params.dtSec,
      );
      const settled =
        Math.abs(1 - next.pos) <= params.restDelta &&
        Math.abs(next.vel) <= params.restSpeed;
      const finalK = settled ? 1 : clamp01(next.pos);
      const rgba = lerpRgba(from, track.springTarget, finalK);
      track.colorSpringProgress = settled ? 1 : next.pos;
      track.springPos = rgba;
      track.springVel = settled ? 0 : next.vel;
      if (!settled) allSettled = false;
      totalProgress += finalK;
      trackCount += 1;
      commit(track.prop, rgba, track.springVel);
      continue;
    }

    const next = stepSpringScalar(
      track.springPos,
      track.springVel,
      track.springTarget,
      params.stiffness,
      params.damping,
      params.mass,
      params.dtSec,
    );
    const settled =
      Math.abs(track.springTarget - next.pos) <= params.restDelta &&
      Math.abs(next.vel) <= params.restSpeed;
    track.springPos = settled ? track.springTarget : next.pos;
    track.springVel = settled ? 0 : next.vel;
    if (!settled) allSettled = false;

    const startVal = track.stops[0]?.value ?? track.baseValue;
    const span = track.springTarget - startVal;
    const frac =
      settled || Math.abs(span) < 1e-6
        ? 1
        : clamp01((track.springPos - startVal) / span);
    totalProgress += frac;
    trackCount += 1;
    commit(track.prop, track.springPos, track.springVel);
  }

  return {
    allSettled,
    progress: trackCount > 0 ? totalProgress / trackCount : 1,
  };
}

/** Linearly scrubs spring tracks to normalized progress `p`. */
export function seekJsSpringTracks(
  tracks: ReadonlyMap<AnimatablePropName, TrackRuntime>,
  p: number,
  commit: TrackCommitFn,
): void {
  for (const track of tracks.values()) {
    const start = track.stops[0]?.value ?? track.baseValue;
    const val = track.isColor
      ? lerpRgba(start, track.springTarget, p)
      : lerpNumber(start, track.springTarget, p);
    track.springPos = val;
    track.springVel = 0;
    commit(track.prop, val, 0);
  }
}

export interface JsTimingState {
  readonly kind: AnimationSpec['kind'];
  readonly delayMs: number;
  readonly durationMs: number;
  readonly iterations: number;
  readonly direction: AnimationDirection;
  readonly fill: AnimationFillMode;
  readonly easing: EasingFunction;
  readonly stiffness: number;
  readonly damping: number;
  readonly mass: number;
  readonly restDelta: number;
  readonly restSpeed: number;
  readonly tracks: ReadonlyMap<AnimatablePropName, TrackRuntime>;
}

export interface JsStepResult {
  readonly started: boolean;
  readonly finished: boolean;
  readonly progress: number | null;
}

/** Advances a JS animation's tracks by `scaledDelta` ms at `currentTimeMs`. */
export function stepJsAnimationTracks(
  state: JsTimingState,
  currentTimeMs: number,
  scaledDelta: number,
  commit: TrackCommitFn,
): JsStepResult {
  if (currentTimeMs < state.delayMs) {
    if (state.fill === 'backwards' || state.fill === 'both') {
      const progress = applyJsTimingFrame(
        state.tracks,
        state.direction,
        state.easing,
        state.kind === 'keyframes',
        0,
        0,
        commit,
      );
      return { started: false, finished: false, progress };
    }
    return { started: false, finished: false, progress: null };
  }

  if (state.kind === 'spring') {
    const summary = stepJsSpringTracks(
      state.tracks,
      {
        stiffness: state.stiffness,
        damping: state.damping,
        mass: state.mass,
        restDelta: state.restDelta,
        restSpeed: state.restSpeed,
        dtSec: Math.max(0, scaledDelta / 1000),
      },
      commit,
    );
    return {
      started: true,
      finished: summary.allSettled,
      progress: summary.allSettled ? 1 : summary.progress,
    };
  }

  const activeMs = currentTimeMs - state.delayMs;
  const totalDuration = Number.isFinite(state.iterations)
    ? state.durationMs * state.iterations
    : Number.POSITIVE_INFINITY;

  if (state.durationMs === 0 || activeMs >= totalDuration) {
    const progress = applyJsFinalTracks(
      state.kind,
      state.fill,
      state.iterations,
      state.tracks,
      state.direction,
      state.easing,
      commit,
    );
    return { started: true, finished: true, progress };
  }

  const iterFloat = activeMs / state.durationMs;
  const iterIndex = Math.floor(iterFloat);
  const progress = applyJsTimingFrame(
    state.tracks,
    state.direction,
    state.easing,
    state.kind === 'keyframes',
    iterIndex,
    iterFloat - iterIndex,
    commit,
  );
  return { started: true, finished: false, progress };
}

/** Scrubs JS tracks to normalized progress `p` and returns the updated `currentTimeMs` (or `null` for springs). */
export function seekJsAnimationTracks(
  state: JsTimingState,
  p: number,
  commit: TrackCommitFn,
): { readonly progress: number; readonly currentTimeMs: number | null } {
  if (state.kind === 'spring') {
    seekJsSpringTracks(state.tracks, p, commit);
    return { progress: p, currentTimeMs: null };
  }
  const total = Number.isFinite(state.iterations)
    ? state.durationMs * state.iterations
    : state.durationMs;
  const currentTimeMs = state.delayMs + p * total;
  if (p >= 1 && Number.isFinite(state.iterations)) {
    const [lastIter, lastFrac] = finalIterationPoint(state.iterations);
    const progress = applyJsTimingFrame(
      state.tracks,
      state.direction,
      state.easing,
      state.kind === 'keyframes',
      lastIter,
      lastFrac,
      commit,
    );
    return { progress, currentTimeMs };
  }
  const iterFloat = state.durationMs > 0 ? (p * total) / state.durationMs : 1;
  const iterIndex = Math.floor(iterFloat);
  const progress = applyJsTimingFrame(
    state.tracks,
    state.direction,
    state.easing,
    state.kind === 'keyframes',
    iterIndex,
    iterFloat - iterIndex,
    commit,
  );
  return { progress, currentTimeMs };
}

/** Updates JS track targets in place, preserving live spring position and velocity. */
export function retargetJsTracks(
  kind: AnimationSpec['kind'],
  tracks: ReadonlyMap<AnimatablePropName, TrackRuntime>,
  nextTo: AnimatableValues,
): void {
  for (const [prop, track] of tracks) {
    const nextTarget = nextTo[prop];
    if (nextTarget === undefined) continue;
    if (kind === 'spring') {
      if (track.isColor) {
        track.stops = [
          { offset: 0, value: track.springPos, easing: null },
          { offset: 1, value: nextTarget, easing: null },
        ];
        track.colorSpringProgress = 0;
      }
      track.springTarget = nextTarget;
    } else {
      track.stops = [
        { offset: 0, value: track.springPos, easing: null },
        { offset: 1, value: nextTarget, easing: null },
      ];
      track.springTarget = nextTarget;
    }
  }
}
