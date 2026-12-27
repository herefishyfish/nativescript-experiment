export {
  ANIM_ITERATIONS_INFINITE_BITS,
  ANIM_PROGRAM_HEADER_BYTES,
  ANIM_PROGRAM_HEADER_WORDS,
  ANIM_PROGRAM_MAGIC,
  ANIM_PROGRAM_VERSION,
  ANIM_SEG_CURVE_INHERIT,
  ANIM_STOP_BYTES,
  ANIM_STOP_FLAG_FROM_CURRENT,
  ANIM_STOP_WORDS,
  ANIM_TRACK_HEADER_BYTES,
  AnimControlOp,
  AnimCurveKind,
  AnimFlag,
  AnimKind,
  AnimTrackProp,
  TransformProp,
  decodeAnimationProgram,
  encodeAnimationProgram,
  type AnimControlOpValue,
  type AnimCurveKindValue,
  type AnimFlagValue,
  type AnimKindValue,
  type AnimTrackPropValue,
  type DecodedAnimStop,
  type DecodedAnimTrack,
  type DecodedAnimationProgram,
  type EncodedAnimStop,
  type EncodedAnimTrack,
  type EncodedAnimationProgram,
  type TransformPropValue,
} from './protocol.js';

export {
  Easings,
  clamp,
  clamp01,
  cubicBezier,
  f32ToU32,
  lerpNumber,
  lerpRgba,
  resolveCurve,
  stepSpringScalar,
  steps,
  u32ToF32,
  type SpringStepState,
} from './math.js';

export {
  createAnimationId,
  isAnimationId,
  type AnimatablePropName,
  type AnimatableValues,
  type AnimationCommandSink,
  type AnimationDirection,
  type AnimationEngineMode,
  type AnimationFillMode,
  type AnimationHandle,
  type AnimationId,
  type AnimationKeyframe,
  type AnimationOutcome,
  type AnimationSpec,
  type AnimationState,
  type CancelOptions,
  type CurveSpec,
  type EasingFunction,
  type ExtrapolateMode,
  type FlipRect,
  type FlipTransform,
  type InterpolatorOptions,
  type KeyframesSpec,
  type NamedCurve,
  type SharedElementOptions,
  type SharedElementPair,
  type SpringSpec,
  type TimelineEntry,
  type TimelineHandle,
  type TimingSpec,
} from './types.js';

export {
  ANIMATIONS_WIDGET_OPCODE,
  AnimationProp,
  applyAnimatedValues,
  emitTrackValue,
  type AnimationPropId,
} from './sink-adapter.js';

export {
  createColorInterpolator,
  createInterpolator,
} from './interpolator.js';

export {
  animateSharedElements,
  computeFlipTransform,
  type SharedElementAnimator,
} from './shared-element.js';

export {
  createParallelTimeline,
  createSequenceTimeline,
  createStaggerTimeline,
  type TimelineHost,
} from './timeline.js';

export {
  AnimationEngine,
  type AnimationEngineOptions,
} from './engine.js';

import {
  Easings,
  clamp01,
  lerpRgba,
  stepSpringScalar,
} from './math.js';
import {
  ANIMATIONS_WIDGET_OPCODE,
  AnimationProp,
  applyAnimatedValues,
} from './sink-adapter.js';
import type {
  AnimatableValues,
  AnimationCommandSink,
  AnimationKeyframe,
  EasingFunction,
} from './types.js';

export interface TimingAnimationOptions {
  readonly durationMs: number;
  readonly delayMs?: number | undefined;
  readonly easing?: EasingFunction | undefined;
  readonly from?: AnimatableValues | undefined;
  readonly to?: AnimatableValues | undefined;
  readonly keyframes?: readonly AnimationKeyframe[] | undefined;
  readonly signal?: AbortSignal | undefined;
}

export interface SpringAnimationOptions {
  readonly from: AnimatableValues;
  readonly to: AnimatableValues;
  readonly stiffness?: number | undefined;
  readonly damping?: number | undefined;
  readonly mass?: number | undefined;
  readonly initialVelocity?: number | undefined;
  readonly restDelta?: number | undefined;
  readonly restSpeed?: number | undefined;
  readonly signal?: AbortSignal | undefined;
}

export interface AnimationController {
  readonly finished: boolean;
  readonly cancelled: boolean;
  step(elapsedOrDeltaMs: number): AnimatableValues;
  cancel(): void;
}

const LEGACY_SCALAR_KEYS = [
  'opacity',
  'translateX',
  'translateY',
  'scaleX',
  'scaleY',
  'rotate',
] as const;

function interpolateKeyframes(
  frames: readonly AnimationKeyframe[],
  easedProgress: number,
): AnimatableValues {
  if (frames.length === 0) return {};
  if (frames.length === 1) return frames[0]!;

  let prev = frames[0]!;
  let next = frames[frames.length - 1]!;
  for (let i = 0; i < frames.length - 1; i += 1) {
    const a = frames[i]!;
    const b = frames[i + 1]!;
    if (easedProgress >= a.offset && easedProgress <= b.offset) {
      prev = a;
      next = b;
      break;
    }
  }

  const span = next.offset - prev.offset;
  const localT = span <= 0 ? 1 : clamp01((easedProgress - prev.offset) / span);

  const out: Record<string, number> = {};
  for (const key of LEGACY_SCALAR_KEYS) {
    const a = prev[key];
    const b = next[key];
    if (a !== undefined && b !== undefined) {
      out[key] = a + (b - a) * localT;
    } else if (b !== undefined) {
      out[key] = b;
    } else if (a !== undefined) {
      out[key] = a;
    }
  }

  if (prev.backgroundColor !== undefined && next.backgroundColor !== undefined) {
    out['backgroundColor'] = lerpRgba(
      prev.backgroundColor,
      next.backgroundColor,
      localT,
    );
  } else if (next.backgroundColor !== undefined) {
    out['backgroundColor'] = next.backgroundColor >>> 0;
  } else if (prev.backgroundColor !== undefined) {
    out['backgroundColor'] = prev.backgroundColor >>> 0;
  }

  return out as AnimatableValues;
}

/**
 * Creates a timing / keyframe animation driver with easing curves and
 * `AbortSignal` cancellation support. Call `step(elapsedMs)` per frame tick.
 */
export function createTimingAnimation<TNode extends number>(
  sink: AnimationCommandSink<TNode>,
  nodeId: TNode,
  options: TimingAnimationOptions,
): AnimationController {
  const durationMs = Math.max(0, options.durationMs);
  const delayMs = Math.max(0, options.delayMs ?? 0);
  const easing = options.easing ?? Easings.linear;
  const frames: AnimationKeyframe[] = options.keyframes
    ? [...options.keyframes].sort((a, b) => a.offset - b.offset)
    : [
        { offset: 0, ...(options.from ?? {}) },
        { offset: 1, ...(options.to ?? {}) },
      ];

  let finished = false;
  let cancelled = options.signal?.aborted ?? false;
  let lastSnapshot: AnimatableValues = {};

  const onAbort = (): void => {
    cancelled = true;
  };
  if (options.signal && !cancelled) {
    options.signal.addEventListener('abort', onAbort, { once: true });
  }

  return {
    get finished(): boolean {
      return finished;
    },
    get cancelled(): boolean {
      return cancelled;
    },
    step(elapsedMs: number): AnimatableValues {
      if (cancelled || finished) {
        return lastSnapshot;
      }
      const activeMs = elapsedMs - delayMs;
      if (activeMs < 0) {
        return lastSnapshot;
      }
      const rawProgress = durationMs === 0 ? 1 : clamp01(activeMs / durationMs);
      const eased = easing(rawProgress);
      lastSnapshot = interpolateKeyframes(frames, eased);
      applyAnimatedValues(sink, nodeId, lastSnapshot);
      if (rawProgress >= 1) {
        finished = true;
        options.signal?.removeEventListener('abort', onAbort);
      }
      return lastSnapshot;
    },
    cancel(): void {
      cancelled = true;
      options.signal?.removeEventListener('abort', onAbort);
    },
  };
}

/**
 * Creates a physics damped-spring animation driver (`stiffness`, `damping`,
 * `mass`) with `AbortSignal` cancellation. Call `step(deltaMs)` per frame tick.
 */
export function createSpringAnimation<TNode extends number>(
  sink: AnimationCommandSink<TNode>,
  nodeId: TNode,
  options: SpringAnimationOptions,
): AnimationController {
  const stiffness = options.stiffness ?? 180;
  const damping = options.damping ?? 20;
  const mass = Math.max(0.001, options.mass ?? 1);
  const restDelta = options.restDelta ?? 0.001;
  const restSpeed = options.restSpeed ?? 0.001;

  let position = 0;
  let velocity = options.initialVelocity ?? 0;
  let finished = false;
  let cancelled = options.signal?.aborted ?? false;
  let lastSnapshot: AnimatableValues = { ...options.from };

  const onAbort = (): void => {
    cancelled = true;
  };
  if (options.signal && !cancelled) {
    options.signal.addEventListener('abort', onAbort, { once: true });
  }

  return {
    get finished(): boolean {
      return finished;
    },
    get cancelled(): boolean {
      return cancelled;
    },
    step(deltaMs: number): AnimatableValues {
      if (cancelled || finished) {
        return lastSnapshot;
      }
      const dt = Math.max(0, deltaMs / 1000);
      const next = stepSpringScalar(
        position,
        velocity,
        1,
        stiffness,
        damping,
        mass,
        dt,
      );
      position = next.pos;
      velocity = next.vel;

      const settled =
        Math.abs(1 - position) <= restDelta && Math.abs(velocity) <= restSpeed;
      if (settled) {
        position = 1;
        velocity = 0;
        finished = true;
        options.signal?.removeEventListener('abort', onAbort);
      }

      const out: Record<string, number> = {};
      for (const key of LEGACY_SCALAR_KEYS) {
        const a = options.from[key];
        const b = options.to[key];
        if (a !== undefined && b !== undefined) {
          out[key] = a + (b - a) * position;
        }
      }
      if (
        options.from.backgroundColor !== undefined &&
        options.to.backgroundColor !== undefined
      ) {
        out['backgroundColor'] = lerpRgba(
          options.from.backgroundColor,
          options.to.backgroundColor,
          clamp01(position),
        );
      }

      lastSnapshot = out as AnimatableValues;
      applyAnimatedValues(sink, nodeId, lastSnapshot);
      return lastSnapshot;
    },
    cancel(): void {
      cancelled = true;
      options.signal?.removeEventListener('abort', onAbort);
    },
  };
}

export const ANIMATIONS_AOT_METADATA = Object.freeze({
  packageName: '@ns-experiment/widget-animations',
  opcode: ANIMATIONS_WIDGET_OPCODE,
  props: Object.freeze({
    translateX: Object.freeze({ id: AnimationProp.TRANSLATE_X, type: 'f32' }),
    translateY: Object.freeze({ id: AnimationProp.TRANSLATE_Y, type: 'f32' }),
    scaleX: Object.freeze({ id: AnimationProp.SCALE_X, type: 'f32' }),
    scaleY: Object.freeze({ id: AnimationProp.SCALE_Y, type: 'f32' }),
    rotate: Object.freeze({ id: AnimationProp.ROTATE, type: 'f32' }),
    opacity: Object.freeze({ id: AnimationProp.OPACITY, type: 'f32' }),
    backgroundColor: Object.freeze({
      id: AnimationProp.BACKGROUND_COLOR,
      type: 'rgba_u32',
    }),
  }),
});
