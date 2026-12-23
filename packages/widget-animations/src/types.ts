declare const ANIMATION_ID_BRAND: unique symbol;

/** Branded positive uint32 handle identifying an animation instance. */
export type AnimationId = number & { readonly [ANIMATION_ID_BRAND]: never };

export function isAnimationId(value: number): value is AnimationId {
  return Number.isInteger(value) && value >= 1 && value <= 0xffffffff;
}

export function createAnimationId(raw: number): AnimationId {
  if (!isAnimationId(raw)) {
    throw new RangeError(`AnimationId must be an integer in [1, 0xFFFFFFFF], got ${raw}`);
  }
  return raw;
}

export type AnimationState =
  | 'idle'
  | 'pending'
  | 'running'
  | 'paused'
  | 'finished'
  | 'cancelled';

export type AnimationOutcome = 'finished' | 'cancelled';

export type AnimationDirection =
  | 'normal'
  | 'reverse'
  | 'alternate'
  | 'alternate-reverse';

export type AnimationFillMode = 'none' | 'forwards' | 'backwards' | 'both';

export type AnimationEngineMode = 'auto' | 'native' | 'js';

export type EasingFunction = (t: number) => number;

export type NamedCurve = 'linear' | 'ease' | 'easeIn' | 'easeOut' | 'easeInOut';

export type CurveSpec =
  | NamedCurve
  | {
      readonly kind: 'cubicBezier';
      readonly x1: number;
      readonly y1: number;
      readonly x2: number;
      readonly y2: number;
    }
  | {
      readonly kind: 'steps';
      readonly count: number;
      readonly jumpEnd?: boolean | undefined;
    }
  | EasingFunction;

export interface AnimatableValues {
  readonly opacity?: number | undefined;
  readonly translateX?: number | undefined;
  readonly translateY?: number | undefined;
  readonly scaleX?: number | undefined;
  readonly scaleY?: number | undefined;
  readonly rotate?: number | undefined;
  readonly rotateX?: number | undefined;
  readonly rotateY?: number | undefined;
  readonly backgroundColor?: number | undefined;
  readonly width?: number | undefined;
  readonly height?: number | undefined;
  readonly borderRadius?: number | undefined;
  readonly elevation?: number | undefined;
}

export type AnimatablePropName = keyof AnimatableValues;

export interface AnimationKeyframe extends AnimatableValues {
  /** Normalized progress offset in `[0, 1]`. */
  readonly offset: number;
  /** Optional segment curve overriding the animation-level curve from this stop onward. */
  readonly curve?: CurveSpec | undefined;
}

interface CommonAnimationSpec {
  readonly delayMs?: number | undefined;
  readonly fill?: AnimationFillMode | undefined;
  readonly commitOnCancel?: boolean | undefined;
  readonly interruptExisting?: boolean | undefined;
  readonly playbackRate?: number | undefined;
  readonly signal?: AbortSignal | undefined;
  readonly mode?: AnimationEngineMode | undefined;
}

export interface TimingSpec extends CommonAnimationSpec {
  readonly kind: 'timing';
  readonly durationMs: number;
  readonly iterations?: number | undefined;
  readonly direction?: AnimationDirection | undefined;
  readonly curve?: CurveSpec | undefined;
  readonly from?: AnimatableValues | undefined;
  readonly to: AnimatableValues;
}

export interface KeyframesSpec extends CommonAnimationSpec {
  readonly kind: 'keyframes';
  readonly durationMs: number;
  readonly iterations?: number | undefined;
  readonly direction?: AnimationDirection | undefined;
  readonly curve?: CurveSpec | undefined;
  readonly keyframes: readonly AnimationKeyframe[];
}

export interface SpringSpec extends CommonAnimationSpec {
  readonly kind: 'spring';
  readonly from?: AnimatableValues | undefined;
  readonly to: AnimatableValues;
  readonly stiffness?: number | undefined;
  readonly damping?: number | undefined;
  readonly mass?: number | undefined;
  readonly initialVelocity?: number | undefined;
  readonly restDelta?: number | undefined;
  readonly restSpeed?: number | undefined;
}

export type AnimationSpec = TimingSpec | KeyframesSpec | SpringSpec;

export interface CancelOptions {
  readonly commit?: boolean | undefined;
}

export interface AnimationHandle<TNode extends number = number> {
  readonly id: AnimationId;
  readonly nodeId: TNode;
  readonly state: AnimationState;
  readonly progress: number;
  readonly currentTimeMs: number;
  readonly playbackRate: number;
  readonly finished: Promise<AnimationOutcome>;
  pause(): void;
  resume(): void;
  cancel(opts?: CancelOptions): void;
  finish(): void;
  seek(progress: number): void;
  setPlaybackRate(rate: number): void;
  retarget(nextTo: AnimatableValues): void;
}

export interface TimelineEntry<TNode extends number = number> {
  readonly nodeId: TNode;
  readonly spec: AnimationSpec;
}

export interface TimelineHandle<TNode extends number = number> {
  readonly handles: readonly AnimationHandle<TNode>[];
  readonly finished: Promise<readonly AnimationOutcome[]>;
  pause(): void;
  resume(): void;
  cancel(opts?: CancelOptions): void;
  finish(): void;
}

export interface FlipRect {
  readonly x: number;
  readonly y: number;
  readonly width: number;
  readonly height: number;
}

export interface FlipTransform {
  readonly translateX: number;
  readonly translateY: number;
  readonly scaleX: number;
  readonly scaleY: number;
}

export interface SharedElementPair<TNode extends number = number> {
  readonly key: string;
  readonly targetNodeId: TNode;
  readonly fromRect: FlipRect;
  readonly toRect: FlipRect;
}

export type SharedElementOptions =
  | {
      readonly kind?: 'timing' | undefined;
      readonly durationMs?: number | undefined;
      readonly curve?: CurveSpec | undefined;
      readonly delayMs?: number | undefined;
      readonly fill?: AnimationFillMode | undefined;
      readonly mode?: AnimationEngineMode | undefined;
    }
  | {
      readonly kind: 'spring';
      readonly stiffness?: number | undefined;
      readonly damping?: number | undefined;
      readonly mass?: number | undefined;
      readonly initialVelocity?: number | undefined;
      readonly restDelta?: number | undefined;
      readonly restSpeed?: number | undefined;
      readonly delayMs?: number | undefined;
      readonly fill?: AnimationFillMode | undefined;
      readonly mode?: AnimationEngineMode | undefined;
    };

export type ExtrapolateMode = 'clamp' | 'extend' | 'identity';

export interface InterpolatorOptions {
  readonly extrapolate?: ExtrapolateMode | undefined;
  readonly extrapolateLeft?: ExtrapolateMode | undefined;
  readonly extrapolateRight?: ExtrapolateMode | undefined;
  readonly easing?: CurveSpec | undefined;
}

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
  /** Optional direct host transform hook matching `@ns-experiment/kernel`. */
  setHostTransform?(
    nodeId: TNode,
    propId: number,
    value: number,
    unit?: number,
  ): void;
  /** Optional binary `"NSA1"` animation program submit hook matching `@ns-experiment/kernel`. */
  submitHostAnimation?(
    nodeId: TNode,
    kind: number,
    programBytes: Uint8Array,
  ): void;
  /** Optional native animation lifecycle control hook matching `@ns-experiment/kernel`. */
  controlHostAnimation?(
    nodeId: TNode,
    action: number,
    animId: number,
    arg1?: number,
  ): void;
}
