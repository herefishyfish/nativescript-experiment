import {
  clamp01,
  f32ToU32,
  lerpNumber,
  lerpRgba,
  resolveCurve,
  stepSpringScalar,
} from './math.js';
import {
  ANIM_SEG_CURVE_INHERIT,
  ANIM_STOP_FLAG_FROM_CURRENT,
  AnimControlOp,
  AnimCurveKind,
  AnimFlag,
  AnimKind,
  AnimTrackProp,
  TransformProp,
  encodeAnimationProgram,
  type AnimCurveKindValue,
  type AnimTrackPropValue,
  type EncodedAnimStop,
  type EncodedAnimTrack,
} from './protocol.js';
import {
  createAnimationId,
  type AnimatablePropName,
  type AnimatableValues,
  type AnimationCommandSink,
  type AnimationDirection,
  type AnimationEngineMode,
  type AnimationFillMode,
  type AnimationHandle,
  type AnimationId,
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
  type SharedElementOptions,
  type SharedElementPair,
  type TimelineEntry,
  type TimelineHandle,
} from './types.js';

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

interface PropDescriptor {
  readonly trackProp: AnimTrackPropValue;
  readonly transformProp: number | null;
  readonly widgetProp: number;
  readonly defaultValue: number;
  readonly isColor: boolean;
}

const PROP_TABLE: Readonly<Record<AnimatablePropName, PropDescriptor>> = {
  translateX: {
    trackProp: AnimTrackProp.TRANSLATE_X,
    transformProp: TransformProp.TRANSLATE_X,
    widgetProp: AnimationProp.TRANSLATE_X,
    defaultValue: 0,
    isColor: false,
  },
  translateY: {
    trackProp: AnimTrackProp.TRANSLATE_Y,
    transformProp: TransformProp.TRANSLATE_Y,
    widgetProp: AnimationProp.TRANSLATE_Y,
    defaultValue: 0,
    isColor: false,
  },
  scaleX: {
    trackProp: AnimTrackProp.SCALE_X,
    transformProp: TransformProp.SCALE_X,
    widgetProp: AnimationProp.SCALE_X,
    defaultValue: 1,
    isColor: false,
  },
  scaleY: {
    trackProp: AnimTrackProp.SCALE_Y,
    transformProp: TransformProp.SCALE_Y,
    widgetProp: AnimationProp.SCALE_Y,
    defaultValue: 1,
    isColor: false,
  },
  rotate: {
    trackProp: AnimTrackProp.ROTATE,
    transformProp: TransformProp.ROTATE,
    widgetProp: AnimationProp.ROTATE,
    defaultValue: 0,
    isColor: false,
  },
  rotateX: {
    trackProp: AnimTrackProp.ROTATE_X,
    transformProp: TransformProp.ROTATE_X,
    widgetProp: AnimTrackProp.ROTATE_X,
    defaultValue: 0,
    isColor: false,
  },
  rotateY: {
    trackProp: AnimTrackProp.ROTATE_Y,
    transformProp: TransformProp.ROTATE_Y,
    widgetProp: AnimTrackProp.ROTATE_Y,
    defaultValue: 0,
    isColor: false,
  },
  opacity: {
    trackProp: AnimTrackProp.OPACITY,
    transformProp: null,
    widgetProp: AnimationProp.OPACITY,
    defaultValue: 1,
    isColor: false,
  },
  backgroundColor: {
    trackProp: AnimTrackProp.BACKGROUND_COLOR,
    transformProp: null,
    widgetProp: AnimationProp.BACKGROUND_COLOR,
    defaultValue: 0x00000000,
    isColor: true,
  },
  width: {
    trackProp: AnimTrackProp.WIDTH,
    transformProp: null,
    widgetProp: AnimTrackProp.WIDTH,
    defaultValue: 0,
    isColor: false,
  },
  height: {
    trackProp: AnimTrackProp.HEIGHT,
    transformProp: null,
    widgetProp: AnimTrackProp.HEIGHT,
    defaultValue: 0,
    isColor: false,
  },
  borderRadius: {
    trackProp: AnimTrackProp.BORDER_RADIUS,
    transformProp: null,
    widgetProp: AnimTrackProp.BORDER_RADIUS,
    defaultValue: 0,
    isColor: false,
  },
  elevation: {
    trackProp: AnimTrackProp.ELEVATION,
    transformProp: null,
    widgetProp: AnimTrackProp.ELEVATION,
    defaultValue: 0,
    isColor: false,
  },
};

const ALL_PROP_NAMES = Object.keys(PROP_TABLE) as readonly AnimatablePropName[];

function emitProp<TNode extends number>(
  sink: AnimationCommandSink<TNode>,
  nodeId: TNode,
  prop: AnimatablePropName,
  value: number,
): void {
  const desc = PROP_TABLE[prop];
  if (prop === 'opacity') {
    if (sink.setHostOpacity) {
      sink.setHostOpacity(nodeId, value);
    } else {
      sink.setWidgetProp(nodeId, ANIMATIONS_WIDGET_OPCODE, desc.widgetProp, f32ToU32(value));
    }
    return;
  }
  if (prop === 'backgroundColor') {
    const rgba = value >>> 0;
    if (sink.setHostBgColor) {
      sink.setHostBgColor(nodeId, rgba);
    } else {
      sink.setWidgetProp(nodeId, ANIMATIONS_WIDGET_OPCODE, desc.widgetProp, rgba);
    }
    return;
  }
  if (desc.transformProp !== null && sink.setHostTransform) {
    sink.setHostTransform(nodeId, desc.transformProp, value, 0);
    return;
  }
  sink.setWidgetProp(nodeId, ANIMATIONS_WIDGET_OPCODE, desc.widgetProp, f32ToU32(value));
}

/** Applies a numeric animation snapshot to the kernel/host sink with zero strings. */
export function applyAnimatedValues<TNode extends number>(
  sink: AnimationCommandSink<TNode>,
  nodeId: TNode,
  values: AnimatableValues,
): void {
  for (const prop of ALL_PROP_NAMES) {
    const v = values[prop];
    if (v !== undefined) {
      emitProp(sink, nodeId, prop, v);
    }
  }
}

function encodeCurveParams(curve: CurveSpec | undefined): {
  readonly curveKind: AnimCurveKindValue;
  readonly p0: number;
  readonly p1: number;
  readonly p2: number;
  readonly p3: number;
} | null {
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

function canEncodeCurveForNative(spec: AnimationSpec): boolean {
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

function applyDirection(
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

function isTerminal(state: AnimationState): boolean {
  return state === 'finished' || state === 'cancelled';
}

interface InternalStop {
  readonly offset: number;
  value: number;
  readonly easing: EasingFunction | null;
}

interface TrackRuntime {
  readonly prop: AnimatablePropName;
  readonly baseValue: number;
  stops: InternalStop[];
  springPos: number;
  springVel: number;
  springTarget: number;
  colorSpringProgress: number;
  readonly isColor: boolean;
}

interface NativeTrackState {
  readonly prop: AnimatablePropName;
  readonly target: number;
  readonly fromCurrent: boolean;
}

interface InternalAnimation<TNode extends number> {
  readonly id: AnimationId;
  activeNativeAnimId: AnimationId;
  readonly nodeId: TNode;
  readonly isNative: boolean;
  readonly spec: AnimationSpec;
  state: AnimationState;
  progress: number;
  currentTimeMs: number;
  playbackRate: number;
  readonly delayMs: number;
  readonly durationMs: number;
  readonly iterations: number;
  readonly direction: AnimationDirection;
  readonly fill: AnimationFillMode;
  readonly commitOnCancel: boolean;
  readonly easing: EasingFunction;
  readonly ownedProps: Set<AnimatablePropName>;
  readonly tracks: Map<AnimatablePropName, TrackRuntime>;
  readonly nativeTracks: Map<AnimatablePropName, NativeTrackState>;
  readonly stiffness: number;
  readonly damping: number;
  readonly mass: number;
  readonly restDelta: number;
  readonly restSpeed: number;
  resolveFinished: (outcome: AnimationOutcome) => void;
  readonly finished: Promise<AnimationOutcome>;
  abortCleanup: (() => void) | null;
  onSettle: ((outcome: AnimationOutcome) => void) | null;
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

function collectSpecProps(spec: AnimationSpec): AnimatablePropName[] {
  const set = new Set<AnimatablePropName>();
  if (spec.kind === 'keyframes') {
    for (const kf of spec.keyframes) {
      for (const prop of ALL_PROP_NAMES) {
        if (kf[prop] !== undefined) set.add(prop);
      }
    }
  } else {
    for (const prop of ALL_PROP_NAMES) {
      if (spec.to[prop] !== undefined) set.add(prop);
    }
  }
  return [...set];
}

function buildNativeProgram(
  animId: AnimationId,
  spec: AnimationSpec,
  tracks: readonly NativeTrackState[],
  baseValues: ReadonlyMap<AnimatablePropName, number>,
): Uint8Array {
  const fill: AnimationFillMode = spec.fill ?? 'forwards';
  const direction: AnimationDirection =
    spec.kind === 'spring' ? 'normal' : (spec.direction ?? 'normal');
  const delayMs = Math.max(0, spec.delayMs ?? 0);
  const commitOnCancel = spec.commitOnCancel ?? false;
  const interruptExisting = spec.interruptExisting ?? true;
  const flags = encodeFlags(fill, direction, commitOnCancel, interruptExisting);

  const encodedTracks: EncodedAnimTrack[] = [];

  if (spec.kind === 'spring') {
    for (const tr of tracks) {
      const desc = PROP_TABLE[tr.prop];
      const fromVal = spec.from?.[tr.prop] ?? baseValues.get(tr.prop) ?? desc.defaultValue;
      const stop0Flags = tr.fromCurrent ? ANIM_STOP_FLAG_FROM_CURRENT : 0;
      encodedTracks.push({
        propId: desc.trackProp,
        stops: [
          { offset: 0, value: fromVal, segCurve: ANIM_SEG_CURVE_INHERIT, flags: stop0Flags },
          { offset: 1, value: tr.target, segCurve: ANIM_SEG_CURVE_INHERIT, flags: 0 },
        ],
      });
    }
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
      tracks: encodedTracks,
    });
  }

  const curve = encodeCurveParams(spec.curve);
  if (curve === null) {
    throw new Error('Custom JS easing functions cannot be encoded into native NSA1 programs');
  }
  const durationMs = Math.max(0, spec.durationMs);
  const iterations = spec.iterations ?? 1;

  if (spec.kind === 'timing') {
    for (const tr of tracks) {
      const desc = PROP_TABLE[tr.prop];
      const fromVal = spec.from?.[tr.prop] ?? baseValues.get(tr.prop) ?? desc.defaultValue;
      const stop0Flags = tr.fromCurrent ? ANIM_STOP_FLAG_FROM_CURRENT : 0;
      encodedTracks.push({
        propId: desc.trackProp,
        stops: [
          { offset: 0, value: fromVal, segCurve: ANIM_SEG_CURVE_INHERIT, flags: stop0Flags },
          { offset: 1, value: tr.target, segCurve: ANIM_SEG_CURVE_INHERIT, flags: 0 },
        ],
      });
    }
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
      tracks: encodedTracks,
    });
  }

  // keyframes
  const sorted = [...spec.keyframes].sort((a, b) => a.offset - b.offset);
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
          throw new Error(`Keyframe curve cannot be encoded into native NSA1 segCurve`);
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
      stops[0] = { ...first, flags: first.flags ? first.flags | ANIM_STOP_FLAG_FROM_CURRENT : ANIM_STOP_FLAG_FROM_CURRENT };
    }
    encodedTracks.push({ propId: desc.trackProp, stops });
  }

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
    tracks: encodedTracks,
  });
}

function estimateSequenceDelay(spec: AnimationSpec): number | null {
  if (spec.kind === 'spring') return null;
  const iterations = spec.iterations ?? 1;
  if (!Number.isFinite(iterations)) return null;
  return Math.max(0, spec.delayMs ?? 0) + Math.max(0, spec.durationMs) * iterations;
}

function withAddedDelay(spec: AnimationSpec, extraDelayMs: number): AnimationSpec {
  if (extraDelayMs <= 0) return spec;
  return { ...spec, delayMs: Math.max(0, spec.delayMs ?? 0) + extraDelayMs };
}

export interface AnimationEngineOptions {
  readonly mode?: AnimationEngineMode | undefined;
  readonly requestFrame?: ((cb: (nowMs: number) => void) => number) | undefined;
  readonly cancelFrame?: ((handle: number) => void) | undefined;
}

/**
 * Unified native-driven SAB animation engine with a deterministic JS mirror.
 *
 * Single owner of active animation handles, per-(node, prop) track ownership,
 * velocity-preserving interruption/retargeting, timelines, and native event settlement.
 */
export class AnimationEngine<TNode extends number = number> {
  private readonly sink: AnimationCommandSink<TNode>;
  private readonly defaultMode: AnimationEngineMode;
  private readonly requestFrameFn: ((cb: (nowMs: number) => void) => number) | null;
  private readonly cancelFrameFn: ((handle: number) => void) | null;

  private nextRawId = 1;
  private readonly activeAnims = new Map<AnimationId, InternalAnimation<TNode>>();
  private readonly nativeIdMap = new Map<AnimationId, InternalAnimation<TNode>>();
  private readonly nodePropOwner = new Map<
    TNode,
    Map<AnimatablePropName, InternalAnimation<TNode>>
  >();
  private readonly liveValues = new Map<TNode, Map<AnimatablePropName, number>>();
  private readonly liveVelocities = new Map<TNode, Map<AnimatablePropName, number>>();

  private lastAdvanceMs: number | null = null;
  private frameLoopHandle: number | null = null;
  private lastLoopMs: number | null = null;

  constructor(
    sink: AnimationCommandSink<TNode>,
    options: AnimationEngineOptions = {},
  ) {
    this.sink = sink;
    this.defaultMode = options.mode ?? 'auto';
    const g = globalThis as {
      requestAnimationFrame?: (cb: (nowMs: number) => void) => number;
      cancelAnimationFrame?: (handle: number) => void;
    };
    this.requestFrameFn =
      options.requestFrame ??
      (typeof g.requestAnimationFrame === 'function'
        ? (cb) => g.requestAnimationFrame!(cb)
        : null);
    this.cancelFrameFn =
      options.cancelFrame ??
      (typeof g.cancelAnimationFrame === 'function'
        ? (id) => g.cancelAnimationFrame!(id)
        : null);
  }

  get activeCount(): number {
    return this.activeAnims.size;
  }

  getLiveValue(nodeId: TNode, prop: AnimatablePropName): number | undefined {
    return this.liveValues.get(nodeId)?.get(prop);
  }

  getLiveVelocity(nodeId: TNode, prop: AnimatablePropName): number {
    return this.liveVelocities.get(nodeId)?.get(prop) ?? 0;
  }

  private allocateId(): AnimationId {
    const raw = this.nextRawId;
    this.nextRawId = raw >= 0xffffffff ? 1 : raw + 1;
    return createAnimationId(raw);
  }

  private hasNativeOffload(): boolean {
    return (
      typeof this.sink.submitHostAnimation === 'function' &&
      typeof this.sink.controlHostAnimation === 'function'
    );
  }

  private resolveNativeMode(spec: AnimationSpec): boolean {
    const requested = spec.mode ?? this.defaultMode;
    const canOffload = this.hasNativeOffload();
    if (requested === 'js') return false;
    if (requested === 'native') {
      if (!canOffload) {
        throw new Error(
          'AnimationEngine mode "native" requires sink.submitHostAnimation and sink.controlHostAnimation',
        );
      }
      if (!canEncodeCurveForNative(spec)) {
        throw new Error(
          'AnimationEngine mode "native" cannot encode custom JS easing functions or keyframe step curves',
        );
      }
      return true;
    }
    return canOffload && canEncodeCurveForNative(spec);
  }

  private getNodeMap<V>(
    outer: Map<TNode, Map<AnimatablePropName, V>>,
    nodeId: TNode,
  ): Map<AnimatablePropName, V> {
    let m = outer.get(nodeId);
    if (!m) {
      m = new Map();
      outer.set(nodeId, m);
    }
    return m;
  }

  private setLive(nodeId: TNode, prop: AnimatablePropName, value: number, vel: number): void {
    this.getNodeMap(this.liveValues, nodeId).set(prop, value);
    this.getNodeMap(this.liveVelocities, nodeId).set(prop, vel);
  }

  private releaseOwnership(anim: InternalAnimation<TNode>): void {
    const owners = this.nodePropOwner.get(anim.nodeId);
    if (!owners) return;
    for (const prop of anim.ownedProps) {
      if (owners.get(prop) === anim) {
        owners.delete(prop);
      }
    }
    if (owners.size === 0) {
      this.nodePropOwner.delete(anim.nodeId);
    }
  }

  private settleAnimation(
    anim: InternalAnimation<TNode>,
    outcome: AnimationOutcome,
  ): void {
    if (isTerminal(anim.state)) return;
    anim.state = outcome;
    this.releaseOwnership(anim);
    this.activeAnims.delete(anim.id);
    if (anim.isNative) {
      this.nativeIdMap.delete(anim.activeNativeAnimId);
    }
    anim.abortCleanup?.();
    anim.abortCleanup = null;
    const settleCb = anim.onSettle;
    anim.onSettle = null;
    anim.resolveFinished(outcome);
    settleCb?.(outcome);
  }

  private interruptConflicts(
    nodeId: TNode,
    props: readonly AnimatablePropName[],
  ): Set<AnimatablePropName> {
    const interrupted = new Set<AnimatablePropName>();
    const owners = this.nodePropOwner.get(nodeId);
    if (!owners) return interrupted;

    for (const prop of props) {
      const existing = owners.get(prop);
      if (!existing || isTerminal(existing.state)) continue;
      interrupted.add(prop);

      // Snapshot velocity from live JS spring before tearing down the conflicting track.
      if (!existing.isNative) {
        const track = existing.tracks.get(prop);
        if (track) {
          this.setLive(nodeId, prop, track.springPos, track.springVel);
        }
      }

      existing.ownedProps.delete(prop);
      existing.tracks.delete(prop);
      existing.nativeTracks.delete(prop);
      owners.delete(prop);

      if (existing.ownedProps.size === 0) {
        this.settleAnimation(existing, 'cancelled');
      }
    }

    if (owners.size === 0) {
      this.nodePropOwner.delete(nodeId);
    }
    return interrupted;
  }

  /** Starts a timing, keyframe, or spring animation on `nodeId`. */
  animate(nodeId: TNode, spec: AnimationSpec): AnimationHandle<TNode> {
    const id = this.allocateId();
    const isNative = this.resolveNativeMode(spec);
    const props = collectSpecProps(spec);
    const interruptExisting = spec.interruptExisting ?? true;
    const interruptedProps = interruptExisting
      ? this.interruptConflicts(nodeId, props)
      : new Set<AnimatablePropName>();

    const delayMs = Math.max(0, spec.delayMs ?? 0);
    const fill: AnimationFillMode = spec.fill ?? 'forwards';
    const direction: AnimationDirection =
      spec.kind === 'spring' ? 'normal' : (spec.direction ?? 'normal');
    const durationMs = spec.kind === 'spring' ? 0 : Math.max(0, spec.durationMs);
    const iterations = spec.kind === 'spring' ? 1 : (spec.iterations ?? 1);
    const playbackRate =
      spec.playbackRate !== undefined && Number.isFinite(spec.playbackRate)
        ? spec.playbackRate
        : 1;
    const commitOnCancel = spec.commitOnCancel ?? false;
    const easing =
      spec.kind === 'spring' ? resolveCurve('linear') : resolveCurve(spec.curve);

    let resolveFinished!: (outcome: AnimationOutcome) => void;
    const finished = new Promise<AnimationOutcome>((resolve) => {
      resolveFinished = resolve;
    });

    const anim: InternalAnimation<TNode> = {
      id,
      activeNativeAnimId: id,
      nodeId,
      isNative,
      spec,
      state: delayMs > 0 ? 'pending' : 'running',
      progress: 0,
      currentTimeMs: 0,
      playbackRate,
      delayMs,
      durationMs,
      iterations,
      direction,
      fill,
      commitOnCancel,
      easing,
      ownedProps: new Set(props),
      tracks: new Map(),
      nativeTracks: new Map(),
      stiffness: spec.kind === 'spring' ? (spec.stiffness ?? 180) : 180,
      damping: spec.kind === 'spring' ? (spec.damping ?? 20) : 20,
      mass: spec.kind === 'spring' ? Math.max(0.001, spec.mass ?? 1) : 1,
      restDelta: spec.kind === 'spring' ? (spec.restDelta ?? 0.001) : 0.001,
      restSpeed: spec.kind === 'spring' ? (spec.restSpeed ?? 0.001) : 0.001,
      resolveFinished,
      finished,
      abortCleanup: null,
      onSettle: null,
    };

    const handle: AnimationHandle<TNode> = {
      get id(): AnimationId {
        return anim.id;
      },
      get nodeId(): TNode {
        return anim.nodeId;
      },
      get state(): AnimationState {
        return anim.state;
      },
      get progress(): number {
        return anim.progress;
      },
      get currentTimeMs(): number {
        return anim.currentTimeMs;
      },
      get playbackRate(): number {
        return anim.playbackRate;
      },
      get finished(): Promise<AnimationOutcome> {
        return anim.finished;
      },
      pause: () => this.pauseAnimation(anim),
      resume: () => this.resumeAnimation(anim),
      cancel: (opts) => this.cancelAnimation(anim, opts),
      finish: () => this.finishAnimation(anim),
      seek: (progress) => this.seekAnimation(anim, progress),
      setPlaybackRate: (rate) => this.setAnimationPlaybackRate(anim, rate),
      retarget: (nextTo) => this.retargetAnimation(anim, nextTo),
    };

    if (spec.signal?.aborted) {
      anim.state = 'cancelled';
      resolveFinished('cancelled');
      return handle;
    }

    if (props.length === 0) {
      anim.state = 'finished';
      anim.progress = 1;
      resolveFinished('finished');
      return handle;
    }

    const baseSnapshot = new Map<AnimatablePropName, number>();
    const nodeLive = this.liveValues.get(nodeId);
    for (const prop of props) {
      const desc = PROP_TABLE[prop];
      const live = nodeLive?.get(prop);
      baseSnapshot.set(prop, live ?? desc.defaultValue);
    }

    if (isNative) {
      const nativeTracks: NativeTrackState[] = [];
      for (const prop of props) {
        const hasExplicitFrom =
          spec.kind !== 'keyframes' && spec.from?.[prop] !== undefined;
        const fromCurrent =
          interruptedProps.has(prop) ||
          (!hasExplicitFrom && spec.kind !== 'keyframes');
        const target =
          spec.kind === 'keyframes'
            ? (spec.keyframes[spec.keyframes.length - 1]?.[prop] ??
              baseSnapshot.get(prop) ??
              PROP_TABLE[prop].defaultValue)
            : spec.to[prop]!;
        const state: NativeTrackState = { prop, target, fromCurrent };
        anim.nativeTracks.set(prop, state);
        nativeTracks.push(state);
      }

      const programBytes = buildNativeProgram(id, spec, nativeTracks, baseSnapshot);
      const kind =
        spec.kind === 'spring'
          ? AnimKind.SPRING
          : spec.kind === 'keyframes'
            ? AnimKind.KEYFRAMES
            : AnimKind.TIMING;

      this.registerActive(anim);
      this.nativeIdMap.set(id, anim);
      this.sink.submitHostAnimation!(nodeId, kind, programBytes);
    } else {
      this.buildJsTracks(anim, props, baseSnapshot, interruptedProps);
      this.registerActive(anim);

      if (delayMs > 0 && (fill === 'backwards' || fill === 'both')) {
        this.applyTimingFrame(anim, 0, 0);
      } else if (delayMs === 0 && spec.kind !== 'spring' && durationMs === 0) {
        this.finishAnimation(anim);
      }
    }

    if (spec.signal && !isTerminal(anim.state)) {
      const onAbort = (): void => {
        this.cancelAnimation(anim);
      };
      spec.signal.addEventListener('abort', onAbort, { once: true });
      anim.abortCleanup = () => {
        spec.signal?.removeEventListener('abort', onAbort);
      };
    }

    return handle;
  }

  private registerActive(anim: InternalAnimation<TNode>): void {
    this.activeAnims.set(anim.id, anim);
    const owners = this.getNodeMap(this.nodePropOwner, anim.nodeId);
    for (const prop of anim.ownedProps) {
      owners.set(prop, anim);
    }
  }

  private buildJsTracks(
    anim: InternalAnimation<TNode>,
    props: readonly AnimatablePropName[],
    baseSnapshot: ReadonlyMap<AnimatablePropName, number>,
    interruptedProps: ReadonlySet<AnimatablePropName>,
  ): void {
    const spec = anim.spec;
    const nodeVel = this.liveVelocities.get(anim.nodeId);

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
        anim.tracks.set(prop, {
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
      return;
    }

    for (const prop of props) {
      const desc = PROP_TABLE[prop];
      const baseValue = baseSnapshot.get(prop) ?? desc.defaultValue;
      const explicitFrom = spec.from?.[prop];
      const startValue = interruptedProps.has(prop)
        ? (this.liveValues.get(anim.nodeId)?.get(prop) ?? explicitFrom ?? baseValue)
        : (explicitFrom ?? baseValue);
      const targetValue = spec.to[prop]!;
      const startVel =
        spec.kind === 'spring'
          ? (interruptedProps.has(prop)
              ? (nodeVel?.get(prop) ?? 0)
              : (spec.initialVelocity ?? 0))
          : 0;

      anim.tracks.set(prop, {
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
  }

  private applyTimingFrame(
    anim: InternalAnimation<TNode>,
    iterIndex: number,
    rawIterProgress: number,
  ): void {
    const directed = applyDirection(anim.direction, iterIndex, clamp01(rawIterProgress));
    const useSegmentCurve = anim.spec.kind === 'keyframes';
    const eased = useSegmentCurve ? directed : anim.easing(directed);
    anim.progress = directed;

    for (const track of anim.tracks.values()) {
      const value = sampleTrackStops(track, eased, anim.easing, useSegmentCurve);
      track.springPos = value;
      track.springVel = 0;
      this.setLive(anim.nodeId, track.prop, value, 0);
      emitProp(this.sink, anim.nodeId, track.prop, value);
    }
  }

  private finalIterationPoint(iterations: number): readonly [number, number] {
    if (!Number.isFinite(iterations) || iterations <= 0) {
      return [0, 1];
    }
    const floored = Math.floor(iterations);
    const frac = iterations - floored;
    if (frac === 0) {
      return [Math.max(0, floored - 1), 1];
    }
    return [floored, frac];
  }

  private applyFinalFrame(anim: InternalAnimation<TNode>): void {
    if (anim.spec.kind === 'spring') {
      anim.progress = 1;
      for (const track of anim.tracks.values()) {
        track.springPos = track.springTarget;
        track.springVel = 0;
        track.colorSpringProgress = 1;
        this.setLive(anim.nodeId, track.prop, track.springTarget, 0);
        emitProp(this.sink, anim.nodeId, track.prop, track.springTarget);
      }
      return;
    }

    if (anim.fill === 'none' || anim.fill === 'backwards') {
      anim.progress = 1;
      for (const track of anim.tracks.values()) {
        track.springPos = track.baseValue;
        track.springVel = 0;
        this.setLive(anim.nodeId, track.prop, track.baseValue, 0);
        emitProp(this.sink, anim.nodeId, track.prop, track.baseValue);
      }
      return;
    }

    const [lastIter, lastFrac] = this.finalIterationPoint(anim.iterations);
    this.applyTimingFrame(anim, lastIter, lastFrac);
  }

  private stepJsAnimation(anim: InternalAnimation<TNode>, deltaMs: number): void {
    if (isTerminal(anim.state) || anim.state === 'paused' || anim.isNative) {
      return;
    }

    const scaledDelta = deltaMs * anim.playbackRate;
    anim.currentTimeMs = Math.max(0, anim.currentTimeMs + scaledDelta);

    if (anim.currentTimeMs < anim.delayMs) {
      if (anim.fill === 'backwards' || anim.fill === 'both') {
        this.applyTimingFrame(anim, 0, 0);
      }
      return;
    }

    if (anim.state === 'pending') {
      anim.state = 'running';
    }

    if (anim.spec.kind === 'spring') {
      const dtSec = Math.max(0, scaledDelta / 1000);
      let allSettled = true;
      let totalProgress = 0;
      let trackCount = 0;

      for (const track of anim.tracks.values()) {
        if (track.isColor) {
          const from = track.stops[0]?.value ?? track.baseValue;
          const next = stepSpringScalar(
            track.colorSpringProgress,
            track.springVel,
            1,
            anim.stiffness,
            anim.damping,
            anim.mass,
            dtSec,
          );
          const curK = clamp01(next.pos);
          const settled =
            Math.abs(1 - next.pos) <= anim.restDelta &&
            Math.abs(next.vel) <= anim.restSpeed;
          const finalK = settled ? 1 : curK;
          const rgba = lerpRgba(from, track.springTarget, finalK);
          track.colorSpringProgress = settled ? 1 : next.pos;
          track.springPos = rgba;
          track.springVel = settled ? 0 : next.vel;
          if (!settled) allSettled = false;
          totalProgress += finalK;
          trackCount += 1;
          this.setLive(anim.nodeId, track.prop, rgba, track.springVel);
          emitProp(this.sink, anim.nodeId, track.prop, rgba);
        } else {
          const next = stepSpringScalar(
            track.springPos,
            track.springVel,
            track.springTarget,
            anim.stiffness,
            anim.damping,
            anim.mass,
            dtSec,
          );
          const settled =
            Math.abs(track.springTarget - next.pos) <= anim.restDelta &&
            Math.abs(next.vel) <= anim.restSpeed;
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
          this.setLive(anim.nodeId, track.prop, track.springPos, track.springVel);
          emitProp(this.sink, anim.nodeId, track.prop, track.springPos);
        }
      }

      anim.progress = trackCount > 0 ? totalProgress / trackCount : 1;
      if (allSettled) {
        anim.progress = 1;
        this.settleAnimation(anim, 'finished');
      }
      return;
    }

    const activeMs = anim.currentTimeMs - anim.delayMs;
    if (anim.durationMs === 0) {
      this.applyFinalFrame(anim);
      this.settleAnimation(anim, 'finished');
      return;
    }

    const totalDuration = Number.isFinite(anim.iterations)
      ? anim.durationMs * anim.iterations
      : Number.POSITIVE_INFINITY;

    if (activeMs >= totalDuration) {
      this.applyFinalFrame(anim);
      this.settleAnimation(anim, 'finished');
      return;
    }

    const iterFloat = activeMs / anim.durationMs;
    const iterIndex = Math.floor(iterFloat);
    const rawIterProgress = iterFloat - iterIndex;
    this.applyTimingFrame(anim, iterIndex, rawIterProgress);
  }

  private pauseAnimation(anim: InternalAnimation<TNode>): void {
    if (anim.state !== 'pending' && anim.state !== 'running') return;
    anim.state = 'paused';
    if (anim.isNative) {
      this.sink.controlHostAnimation?.(
        anim.nodeId,
        AnimControlOp.PAUSE,
        anim.activeNativeAnimId,
        0,
      );
    }
  }

  private resumeAnimation(anim: InternalAnimation<TNode>): void {
    if (anim.state !== 'paused') return;
    anim.state = anim.currentTimeMs < anim.delayMs ? 'pending' : 'running';
    if (anim.isNative) {
      this.sink.controlHostAnimation?.(
        anim.nodeId,
        AnimControlOp.RESUME,
        anim.activeNativeAnimId,
        0,
      );
    }
  }

  private cancelAnimation(
    anim: InternalAnimation<TNode>,
    opts?: CancelOptions,
  ): void {
    if (isTerminal(anim.state)) return;
    const explicitCommit = opts?.commit;
    if (anim.isNative) {
      const commitBit = (explicitCommit ?? anim.commitOnCancel) ? 1 : 0;
      this.sink.controlHostAnimation?.(
        anim.nodeId,
        AnimControlOp.CANCEL,
        anim.activeNativeAnimId,
        commitBit,
      );
    } else if (explicitCommit === false && !anim.commitOnCancel) {
      for (const track of anim.tracks.values()) {
        track.springPos = track.baseValue;
        track.springVel = 0;
        this.setLive(anim.nodeId, track.prop, track.baseValue, 0);
        emitProp(this.sink, anim.nodeId, track.prop, track.baseValue);
      }
    }
    this.settleAnimation(anim, 'cancelled');
  }

  private finishAnimation(anim: InternalAnimation<TNode>): void {
    if (isTerminal(anim.state)) return;
    if (anim.isNative) {
      anim.progress = 1;
      this.sink.controlHostAnimation?.(
        anim.nodeId,
        AnimControlOp.FINISH,
        anim.activeNativeAnimId,
        0,
      );
    } else {
      this.applyFinalFrame(anim);
    }
    this.settleAnimation(anim, 'finished');
  }

  private seekAnimation(anim: InternalAnimation<TNode>, progress: number): void {
    if (isTerminal(anim.state)) return;
    const p = clamp01(progress);
    anim.progress = p;

    if (anim.isNative) {
      this.sink.controlHostAnimation?.(
        anim.nodeId,
        AnimControlOp.SEEK,
        anim.activeNativeAnimId,
        f32ToU32(p),
      );
      return;
    }

    if (anim.spec.kind === 'spring') {
      for (const track of anim.tracks.values()) {
        const start = track.stops[0]?.value ?? track.baseValue;
        const val = track.isColor
          ? lerpRgba(start, track.springTarget, p)
          : lerpNumber(start, track.springTarget, p);
        track.springPos = val;
        track.springVel = 0;
        this.setLive(anim.nodeId, track.prop, val, 0);
        emitProp(this.sink, anim.nodeId, track.prop, val);
      }
      return;
    }

    const total = Number.isFinite(anim.iterations)
      ? anim.durationMs * anim.iterations
      : anim.durationMs;
    anim.currentTimeMs = anim.delayMs + p * total;
    if (p >= 1 && Number.isFinite(anim.iterations)) {
      const [lastIter, lastFrac] = this.finalIterationPoint(anim.iterations);
      this.applyTimingFrame(anim, lastIter, lastFrac);
      return;
    }
    const iterFloat = anim.durationMs > 0 ? (p * total) / anim.durationMs : 1;
    const iterIndex = Math.floor(iterFloat);
    const localProgress = iterFloat - iterIndex;
    this.applyTimingFrame(anim, iterIndex, localProgress);
  }

  private setAnimationPlaybackRate(
    anim: InternalAnimation<TNode>,
    rate: number,
  ): void {
    if (!Number.isFinite(rate) || isTerminal(anim.state)) return;
    anim.playbackRate = rate;
    if (anim.isNative) {
      this.sink.controlHostAnimation?.(
        anim.nodeId,
        AnimControlOp.SET_PLAYBACK_RATE,
        anim.activeNativeAnimId,
        f32ToU32(rate),
      );
    }
  }

  private retargetAnimation(
    anim: InternalAnimation<TNode>,
    nextTo: AnimatableValues,
  ): void {
    if (isTerminal(anim.state)) return;

    if (anim.isNative) {
      const prevNativeId = anim.activeNativeAnimId;
      const nextNativeId = this.allocateId();
      const baseSnapshot = new Map<AnimatablePropName, number>();
      const nextNativeTracks: NativeTrackState[] = [];

      for (const [prop, current] of anim.nativeTracks) {
        const target = nextTo[prop] ?? current.target;
        const updated: NativeTrackState = { prop, target, fromCurrent: true };
        anim.nativeTracks.set(prop, updated);
        nextNativeTracks.push(updated);
        baseSnapshot.set(
          prop,
          this.liveValues.get(anim.nodeId)?.get(prop) ?? PROP_TABLE[prop].defaultValue,
        );
      }

      const retargetSpec: AnimationSpec =
        anim.spec.kind === 'keyframes'
          ? {
              kind: 'timing',
              durationMs: anim.durationMs,
              delayMs: 0,
              fill: anim.fill,
              direction: anim.direction,
              curve: anim.spec.curve,
              commitOnCancel: anim.commitOnCancel,
              interruptExisting: true,
              to: nextTo,
            }
          : {
              ...anim.spec,
              delayMs: 0,
              interruptExisting: true,
              to: Object.fromEntries(
                nextNativeTracks.map((tr) => [tr.prop, tr.target]),
              ) as AnimatableValues,
            };

      const programBytes = buildNativeProgram(
        nextNativeId,
        retargetSpec,
        nextNativeTracks,
        baseSnapshot,
      );
      const kind =
        retargetSpec.kind === 'spring' ? AnimKind.SPRING : AnimKind.TIMING;

      this.nativeIdMap.delete(prevNativeId);
      anim.activeNativeAnimId = nextNativeId;
      this.nativeIdMap.set(nextNativeId, anim);
      this.sink.submitHostAnimation!(anim.nodeId, kind, programBytes);
      return;
    }

    for (const [prop, track] of anim.tracks) {
      const nextTarget = nextTo[prop];
      if (nextTarget === undefined) continue;
      if (anim.spec.kind === 'spring') {
        // Preserve live spring position and velocity for continuous velocity-preserving retargeting.
        if (track.isColor) {
          track.stops = [
            { offset: 0, value: track.springPos, easing: null },
            { offset: 1, value: nextTarget, easing: null },
          ];
          track.colorSpringProgress = 0;
        }
        track.springTarget = nextTarget;
      } else {
        const currentPos = track.springPos;
        track.stops = [
          { offset: 0, value: currentPos, easing: null },
          { offset: 1, value: nextTarget, easing: null },
        ];
        track.springTarget = nextTarget;
      }
    }

    if (anim.spec.kind !== 'spring') {
      anim.currentTimeMs = anim.delayMs;
      anim.progress = 0;
    }
  }

  /** Deterministically advances all running JS animations by `deltaMs`. */
  tick(deltaMs: number): void {
    const dt = Number.isFinite(deltaMs) ? Math.max(0, deltaMs) : 0;
    const snapshot = [...this.activeAnims.values()];
    for (const anim of snapshot) {
      if (!anim.isNative) {
        this.stepJsAnimation(anim, dt);
      }
    }
  }

  /** Advances the engine to monotonic timestamp `nowMs`. */
  advanceTo(nowMs: number): void {
    if (this.lastAdvanceMs === null) {
      this.lastAdvanceMs = nowMs;
      this.tick(0);
      return;
    }
    const delta = Math.max(0, nowMs - this.lastAdvanceMs);
    this.lastAdvanceMs = nowMs;
    this.tick(delta);
  }

  /** Settles or updates a native-driven animation when `NsUiEventListener` fires. */
  handleNativeEvent(
    animId: number,
    event: 'start' | 'finish' | 'cancel',
  ): void {
    const anim = this.nativeIdMap.get(animId as AnimationId);
    if (!anim) return;
    switch (event) {
      case 'start':
        if (anim.state === 'pending') {
          anim.state = 'running';
        }
        return;
      case 'finish':
        anim.progress = 1;
        this.settleAnimation(anim, 'finished');
        return;
      case 'cancel':
        this.settleAnimation(anim, 'cancelled');
        return;
      default: {
        const _exhaustive: never = event;
        return _exhaustive;
      }
    }
  }

  /** Cancels all active animations targeting `nodeId`. */
  cancelNode(nodeId: TNode, opts?: CancelOptions): void {
    let emittedNativeCancelNode = false;
    const snapshot = [...this.activeAnims.values()];
    for (const anim of snapshot) {
      if (anim.nodeId !== nodeId) continue;
      if (anim.isNative && !emittedNativeCancelNode) {
        const commitBit = (opts?.commit ?? anim.commitOnCancel) ? 1 : 0;
        this.sink.controlHostAnimation?.(
          nodeId,
          AnimControlOp.CANCEL_NODE,
          0,
          commitBit,
        );
        emittedNativeCancelNode = true;
        this.settleAnimation(anim, 'cancelled');
      } else if (anim.isNative) {
        this.settleAnimation(anim, 'cancelled');
      } else {
        this.cancelAnimation(anim, opts);
      }
    }
  }

  /** Cancels all active animations across all nodes. */
  cancelAll(opts?: CancelOptions): void {
    const snapshot = [...this.activeAnims.values()];
    for (const anim of snapshot) {
      this.cancelAnimation(anim, opts);
    }
  }

  /** Starts an optional `requestAnimationFrame` driver loop (idempotent). */
  startFrameLoop(): boolean {
    if (this.frameLoopHandle !== null) return true;
    if (!this.requestFrameFn) return false;

    const step = (nowMs: number): void => {
      this.frameLoopHandle = null;
      const delta = this.lastLoopMs === null ? 0 : Math.max(0, nowMs - this.lastLoopMs);
      this.lastLoopMs = nowMs;
      this.tick(delta);
      if (this.requestFrameFn && this.activeAnims.size > 0) {
        this.frameLoopHandle = this.requestFrameFn(step);
      } else {
        this.lastLoopMs = null;
      }
    };

    this.lastLoopMs = null;
    this.frameLoopHandle = this.requestFrameFn(step);
    return true;
  }

  /** Stops the `requestAnimationFrame` driver loop if active. */
  stopFrameLoop(): void {
    if (this.frameLoopHandle !== null && this.cancelFrameFn) {
      this.cancelFrameFn(this.frameLoopHandle);
    }
    this.frameLoopHandle = null;
    this.lastLoopMs = null;
  }

  /** Runs entries concurrently and returns a unified `TimelineHandle`. */
  parallel(entries: readonly TimelineEntry<TNode>[]): TimelineHandle<TNode> {
    const handles = entries.map((entry) => this.animate(entry.nodeId, entry.spec));
    return {
      handles,
      finished: Promise.all(handles.map((h) => h.finished)),
      pause: () => {
        for (const h of handles) h.pause();
      },
      resume: () => {
        for (const h of handles) h.resume();
      },
      cancel: (opts) => {
        for (const h of handles) h.cancel(opts);
      },
      finish: () => {
        for (const h of handles) h.finish();
      },
    };
  }

  /** Runs entries sequentially, chaining synchronously on settle when durations are unknown or props overlap. */
  sequence(entries: readonly TimelineEntry<TNode>[]): TimelineHandle<TNode> {
    if (entries.length === 0) {
      return {
        handles: [],
        finished: Promise.resolve([]),
        pause: () => {},
        resume: () => {},
        cancel: () => {},
        finish: () => {},
      };
    }

    const allKnown = entries.every((e) => estimateSequenceDelay(e.spec) !== null);
    let hasOverlap = false;
    if (allKnown) {
      const seen = new Set<string>();
      for (const entry of entries) {
        for (const prop of collectSpecProps(entry.spec)) {
          const key = `${entry.nodeId}:${prop}`;
          if (seen.has(key)) {
            hasOverlap = true;
            break;
          }
          seen.add(key);
        }
        if (hasOverlap) break;
      }
    }

    if (allKnown && !hasOverlap) {
      let offsetMs = 0;
      const staggered: TimelineEntry<TNode>[] = [];
      for (const entry of entries) {
        staggered.push({
          nodeId: entry.nodeId,
          spec: withAddedDelay(entry.spec, offsetMs),
        });
        offsetMs += estimateSequenceDelay(entry.spec)!;
      }
      return this.parallel(staggered);
    }

    const handles: AnimationHandle<TNode>[] = [];
    const outcomes: AnimationOutcome[] = [];
    let cancelled = false;
    let paused = false;
    let nextIndex = 0;
    let resolveAll!: (result: readonly AnimationOutcome[]) => void;
    const finished = new Promise<readonly AnimationOutcome[]>((resolve) => {
      resolveAll = resolve;
    });

    const startNext = (): void => {
      if (cancelled) {
        while (outcomes.length < entries.length) {
          outcomes.push('cancelled');
        }
        resolveAll(outcomes);
        return;
      }
      if (nextIndex >= entries.length) {
        resolveAll(outcomes);
        return;
      }
      const entry = entries[nextIndex]!;
      nextIndex += 1;
      const h = this.animate(entry.nodeId, entry.spec);
      handles.push(h);
      if (paused) h.pause();
      const internal = this.activeAnims.get(h.id);
      if (!internal) {
        // Already settled synchronously (e.g. duration 0 or pre-aborted signal).
        void h.finished.then((outcome) => {
          outcomes.push(outcome);
          if (outcome === 'cancelled') cancelled = true;
          startNext();
        });
        return;
      }
      internal.onSettle = (outcome) => {
        outcomes.push(outcome);
        if (outcome === 'cancelled') {
          cancelled = true;
        }
        startNext();
      };
    };

    startNext();

    return {
      handles,
      finished,
      pause: () => {
        paused = true;
        for (const h of handles) h.pause();
      },
      resume: () => {
        paused = false;
        for (const h of handles) h.resume();
      },
      cancel: (opts) => {
        cancelled = true;
        for (const h of handles) h.cancel(opts);
      },
      finish: () => {
        for (const h of handles) h.finish();
      },
    };
  }

  /** Starts entries staggered by `stepMs` per index. */
  stagger(
    stepMs: number,
    entries: readonly TimelineEntry<TNode>[],
  ): TimelineHandle<TNode> {
    const step = Math.max(0, stepMs);
    return this.parallel(
      entries.map((entry, idx) => ({
        nodeId: entry.nodeId,
        spec: withAddedDelay(entry.spec, idx * step),
      })),
    );
  }
}

function validateInterpolationRange(
  inputRange: readonly number[],
  outputRange: readonly number[],
): void {
  if (inputRange.length < 2) {
    throw new RangeError('inputRange must contain at least 2 points');
  }
  if (inputRange.length !== outputRange.length) {
    throw new RangeError(
      `inputRange (${inputRange.length}) and outputRange (${outputRange.length}) must have equal length`,
    );
  }
  for (let i = 1; i < inputRange.length; i += 1) {
    if (inputRange[i]! < inputRange[i - 1]!) {
      throw new RangeError('inputRange must be monotonically non-decreasing');
    }
  }
}

/** Creates a scroll/gesture-linked scalar interpolator over piecewise ranges. */
export function createInterpolator(
  inputRange: readonly number[],
  outputRange: readonly number[],
  options: InterpolatorOptions = {},
): (value: number) => number {
  validateInterpolationRange(inputRange, outputRange);
  const inCopy = [...inputRange];
  const outCopy = [...outputRange];
  const lastIdx = inCopy.length - 1;
  const leftMode: ExtrapolateMode =
    options.extrapolateLeft ?? options.extrapolate ?? 'clamp';
  const rightMode: ExtrapolateMode =
    options.extrapolateRight ?? options.extrapolate ?? 'clamp';
  const easing = options.easing ? resolveCurve(options.easing) : null;

  return (value: number): number => {
    const firstIn = inCopy[0]!;
    const lastIn = inCopy[lastIdx]!;

    if (value < firstIn) {
      if (leftMode === 'identity') return value;
      if (leftMode === 'clamp') return outCopy[0]!;
      const span = inCopy[1]! - firstIn;
      if (span === 0) return outCopy[0]!;
      const t = (value - firstIn) / span;
      return lerpNumber(outCopy[0]!, outCopy[1]!, t);
    }

    if (value > lastIn) {
      if (rightMode === 'identity') return value;
      if (rightMode === 'clamp') return outCopy[lastIdx]!;
      const prevIn = inCopy[lastIdx - 1]!;
      const span = lastIn - prevIn;
      if (span === 0) return outCopy[lastIdx]!;
      const t = (value - prevIn) / span;
      return lerpNumber(outCopy[lastIdx - 1]!, outCopy[lastIdx]!, t);
    }

    let idx = 0;
    for (let i = 0; i < lastIdx; i += 1) {
      if (value >= inCopy[i]! && value <= inCopy[i + 1]!) {
        idx = i;
        break;
      }
    }

    const inA = inCopy[idx]!;
    const inB = inCopy[idx + 1]!;
    const outA = outCopy[idx]!;
    const outB = outCopy[idx + 1]!;
    const span = inB - inA;
    const rawT = span === 0 ? 1 : (value - inA) / span;
    const t = easing ? easing(rawT) : rawT;
    return lerpNumber(outA, outB, t);
  };
}

/** Creates a scroll/gesture-linked RGBA color (`0xRRGGBBAA`) interpolator. */
export function createColorInterpolator(
  inputRange: readonly number[],
  rgbaOutputRange: readonly number[],
  options: Omit<InterpolatorOptions, 'extrapolate' | 'extrapolateLeft' | 'extrapolateRight'> = {},
): (value: number) => number {
  validateInterpolationRange(inputRange, rgbaOutputRange);
  const inCopy = [...inputRange];
  const outCopy = rgbaOutputRange.map((c) => c >>> 0);
  const lastIdx = inCopy.length - 1;
  const easing = options.easing ? resolveCurve(options.easing) : null;

  return (value: number): number => {
    if (value <= inCopy[0]!) return outCopy[0]!;
    if (value >= inCopy[lastIdx]!) return outCopy[lastIdx]!;

    let idx = 0;
    for (let i = 0; i < lastIdx; i += 1) {
      if (value >= inCopy[i]! && value <= inCopy[i + 1]!) {
        idx = i;
        break;
      }
    }

    const inA = inCopy[idx]!;
    const inB = inCopy[idx + 1]!;
    const span = inB - inA;
    const rawT = span === 0 ? 1 : clamp01((value - inA) / span);
    const t = easing ? easing(rawT) : rawT;
    return lerpRgba(outCopy[idx]!, outCopy[idx + 1]!, t);
  };
}

/** Computes the inverse FLIP transform mapping `toRect` visually onto `fromRect`. */
export function computeFlipTransform(
  fromRect: FlipRect,
  toRect: FlipRect,
): FlipTransform {
  const translateX = fromRect.x - toRect.x;
  const translateY = fromRect.y - toRect.y;
  const scaleX =
    Number.isFinite(fromRect.width) &&
    Number.isFinite(toRect.width) &&
    fromRect.width > 0 &&
    toRect.width > 0
      ? fromRect.width / toRect.width
      : 1;
  const scaleY =
    Number.isFinite(fromRect.height) &&
    Number.isFinite(toRect.height) &&
    fromRect.height > 0 &&
    toRect.height > 0
      ? fromRect.height / toRect.height
      : 1;
  return { translateX, translateY, scaleX, scaleY };
}

/** Drives smooth FLIP shared-element transitions from `fromRect` to identity at `toRect`. */
export function animateSharedElements<TNode extends number>(
  engine: AnimationEngine<TNode>,
  pairs: readonly SharedElementPair<TNode>[],
  options: SharedElementOptions = {},
): TimelineHandle<TNode> {
  const entries: TimelineEntry<TNode>[] = pairs.map((pair) => {
    const flip = computeFlipTransform(pair.fromRect, pair.toRect);
    const from: AnimatableValues = {
      translateX: flip.translateX,
      translateY: flip.translateY,
      scaleX: flip.scaleX,
      scaleY: flip.scaleY,
    };
    const to: AnimatableValues = {
      translateX: 0,
      translateY: 0,
      scaleX: 1,
      scaleY: 1,
    };
    if (options.kind === 'spring') {
      return {
        nodeId: pair.targetNodeId,
        spec: {
          kind: 'spring',
          from,
          to,
          stiffness: options.stiffness,
          damping: options.damping,
          mass: options.mass,
          initialVelocity: options.initialVelocity,
          restDelta: options.restDelta,
          restSpeed: options.restSpeed,
          delayMs: options.delayMs,
          fill: options.fill,
          mode: options.mode,
        },
      };
    }
    return {
      nodeId: pair.targetNodeId,
      spec: {
        kind: 'timing',
        from,
        to,
        durationMs: options.durationMs ?? 300,
        curve: options.curve ?? 'easeInOut',
        delayMs: options.delayMs,
        fill: options.fill,
        mode: options.mode,
      },
    };
  });
  return engine.parallel(entries);
}
