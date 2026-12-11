/** Canonical 8-bit widget opcode for Animations driver (0xA9). */
export const ANIMATIONS_WIDGET_OPCODE = 0xa9 as const;

export const AnimationProp = {
  TRANSLATE_X: 1,
  TRANSLATE_Y: 2,
  SCALE_X: 3,
  SCALE_Y: 4,
  ROTATE: 5,
  OPACITY: 6,
  BACKGROUND_COLOR: 7,
} as const;

export type AnimationPropId =
  (typeof AnimationProp)[keyof typeof AnimationProp];

export interface AnimationCommandSink<TNode extends number = number> {
  createNode?(widgetOpcode: number, flags?: number): TNode;
  setWidgetProp(
    nodeId: TNode,
    widgetOpcode: number,
    propId: number,
    arg0: number,
    arg1?: number,
  ): void;
  setWidgetStringProp?(
    nodeId: TNode,
    widgetOpcode: number,
    propId: number,
    value: string,
  ): void;
  /** Optional direct host opacity hook matching `@ns-experiment/kernel`. */
  setHostOpacity?(nodeId: TNode, opacity: number): void;
  /** Optional direct host backgroundColor hook matching `@ns-experiment/kernel`. */
  setHostBgColor?(nodeId: TNode, rgba: number): void;
}

const f32Scratch = new Float32Array(1);
const u32Scratch = new Uint32Array(f32Scratch.buffer);

export function f32ToU32(value: number): number {
  f32Scratch[0] = value;
  return u32Scratch[0]!;
}

export function u32ToF32(bits: number): number {
  u32Scratch[0] = bits >>> 0;
  return f32Scratch[0]!;
}

export type EasingFunction = (t: number) => number;

function clamp01(t: number): number {
  return t <= 0 ? 0 : t >= 1 ? 1 : t;
}

/** Creates a standard CSS cubic-bezier easing curve. */
export function cubicBezier(
  x1: number,
  y1: number,
  x2: number,
  y2: number,
): EasingFunction {
  const cx = 3 * x1;
  const bx = 3 * (x2 - x1) - cx;
  const ax = 1 - cx - bx;

  const cy = 3 * y1;
  const by = 3 * (y2 - y1) - cy;
  const ay = 1 - cy - by;

  const sampleX = (u: number): number => ((ax * u + bx) * u + cx) * u;
  const sampleY = (u: number): number => ((ay * u + by) * u + cy) * u;
  const sampleDerivativeX = (u: number): number =>
    (3 * ax * u + 2 * bx) * u + cx;

  return (t: number): number => {
    const x = clamp01(t);
    if (x === 0 || x === 1) return x;
    let u = x;
    for (let i = 0; i < 6; i += 1) {
      const err = sampleX(u) - x;
      if (Math.abs(err) < 1e-6) break;
      const deriv = sampleDerivativeX(u);
      if (Math.abs(deriv) < 1e-6) break;
      u -= err / deriv;
    }
    return sampleY(clamp01(u));
  };
}

export const Easings = Object.freeze({
  linear: (t: number): number => clamp01(t),
  easeIn: cubicBezier(0.42, 0, 1, 1),
  easeOut: cubicBezier(0, 0, 0.58, 1),
  easeInOut: cubicBezier(0.42, 0, 0.58, 1),
});

/** Linearly interpolates two packed `0xRRGGBBAA` u32 RGBA colors. */
export function lerpRgba(fromRgba: number, toRgba: number, t: number): number {
  const k = clamp01(t);
  const r0 = (fromRgba >>> 24) & 0xff;
  const g0 = (fromRgba >>> 16) & 0xff;
  const b0 = (fromRgba >>> 8) & 0xff;
  const a0 = fromRgba & 0xff;

  const r1 = (toRgba >>> 24) & 0xff;
  const g1 = (toRgba >>> 16) & 0xff;
  const b1 = (toRgba >>> 8) & 0xff;
  const a1 = toRgba & 0xff;

  const r = Math.round(r0 + (r1 - r0) * k) & 0xff;
  const g = Math.round(g0 + (g1 - g0) * k) & 0xff;
  const b = Math.round(b0 + (b1 - b0) * k) & 0xff;
  const a = Math.round(a0 + (a1 - a0) * k) & 0xff;

  return (((r << 24) | (g << 16) | (b << 8) | a) >>> 0);
}

export interface AnimatableValues {
  readonly opacity?: number;
  readonly translateX?: number;
  readonly translateY?: number;
  readonly scaleX?: number;
  readonly scaleY?: number;
  readonly rotate?: number;
  readonly backgroundColor?: number;
}

export interface AnimationKeyframe extends AnimatableValues {
  /** Normalized progress offset in `[0, 1]`. */
  readonly offset: number;
}

export interface TimingAnimationOptions {
  readonly durationMs: number;
  readonly delayMs?: number;
  readonly easing?: EasingFunction;
  readonly from?: AnimatableValues;
  readonly to?: AnimatableValues;
  readonly keyframes?: readonly AnimationKeyframe[];
  readonly signal?: AbortSignal;
}

export interface SpringAnimationOptions {
  readonly from: AnimatableValues;
  readonly to: AnimatableValues;
  readonly stiffness?: number;
  readonly damping?: number;
  readonly mass?: number;
  readonly initialVelocity?: number;
  readonly restDelta?: number;
  readonly restSpeed?: number;
  readonly signal?: AbortSignal;
}

export interface AnimationController {
  readonly finished: boolean;
  readonly cancelled: boolean;
  step(elapsedOrDeltaMs: number): AnimatableValues;
  cancel(): void;
}

/** Applies a numeric animation snapshot to the kernel/host sink with zero strings. */
export function applyAnimatedValues<TNode extends number>(
  sink: AnimationCommandSink<TNode>,
  nodeId: TNode,
  values: AnimatableValues,
): void {
  if (values.opacity !== undefined) {
    if (sink.setHostOpacity) {
      sink.setHostOpacity(nodeId, values.opacity);
    } else {
      sink.setWidgetProp(
        nodeId,
        ANIMATIONS_WIDGET_OPCODE,
        AnimationProp.OPACITY,
        f32ToU32(values.opacity),
      );
    }
  }
  if (values.translateX !== undefined) {
    sink.setWidgetProp(
      nodeId,
      ANIMATIONS_WIDGET_OPCODE,
      AnimationProp.TRANSLATE_X,
      f32ToU32(values.translateX),
    );
  }
  if (values.translateY !== undefined) {
    sink.setWidgetProp(
      nodeId,
      ANIMATIONS_WIDGET_OPCODE,
      AnimationProp.TRANSLATE_Y,
      f32ToU32(values.translateY),
    );
  }
  if (values.scaleX !== undefined) {
    sink.setWidgetProp(
      nodeId,
      ANIMATIONS_WIDGET_OPCODE,
      AnimationProp.SCALE_X,
      f32ToU32(values.scaleX),
    );
  }
  if (values.scaleY !== undefined) {
    sink.setWidgetProp(
      nodeId,
      ANIMATIONS_WIDGET_OPCODE,
      AnimationProp.SCALE_Y,
      f32ToU32(values.scaleY),
    );
  }
  if (values.rotate !== undefined) {
    sink.setWidgetProp(
      nodeId,
      ANIMATIONS_WIDGET_OPCODE,
      AnimationProp.ROTATE,
      f32ToU32(values.rotate),
    );
  }
  if (values.backgroundColor !== undefined) {
    const rgba = values.backgroundColor >>> 0;
    if (sink.setHostBgColor) {
      sink.setHostBgColor(nodeId, rgba);
    } else {
      sink.setWidgetProp(
        nodeId,
        ANIMATIONS_WIDGET_OPCODE,
        AnimationProp.BACKGROUND_COLOR,
        rgba,
      );
    }
  }
}

const SCALAR_KEYS = [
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
  for (const key of SCALAR_KEYS) {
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
      const dt = Math.min(0.064, Math.max(0, deltaMs / 1000));
      const displacement = position - 1;
      const springForce = -stiffness * displacement;
      const dampingForce = -damping * velocity;
      const acceleration = (springForce + dampingForce) / mass;

      velocity += acceleration * dt;
      position += velocity * dt;

      const settled =
        Math.abs(1 - position) <= restDelta && Math.abs(velocity) <= restSpeed;
      if (settled) {
        position = 1;
        velocity = 0;
        finished = true;
        options.signal?.removeEventListener('abort', onAbort);
      }

      const out: Record<string, number> = {};
      for (const key of SCALAR_KEYS) {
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
