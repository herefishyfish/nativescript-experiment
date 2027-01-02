import {
  applyJsFinalTracks,
  applyJsTimingFrame,
  buildJsTracks,
  resetJsTracksToBase,
  retargetJsTracks,
  seekJsAnimationTracks,
  stepJsAnimationTracks,
  type JsTimingState,
  type TrackRuntime,
} from './js-stepper.js';
import { clamp01, f32ToU32, resolveCurve } from './math.js';
import { AnimControlOp, type AnimControlOpValue } from './protocol.js';
import {
  canEncodeCurveForNative,
  compileNativeProgram,
  compileNativeRetarget,
  resolveNativeTracks,
  specAnimKind,
  type NativeTrackState,
} from './program-compiler.js';
import { PROP_TABLE, collectSpecProps, emitTrackValue } from './sink-adapter.js';
import {
  createParallelTimeline,
  createSequenceTimeline,
  createStaggerTimeline,
  type TimelineHost,
} from './timeline.js';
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
  type TimelineEntry,
  type TimelineHandle,
} from './types.js';

function isTerminal(state: AnimationState): boolean {
  return state === 'finished' || state === 'cancelled';
}

interface InternalAnimation<TNode extends number> extends JsTimingState {
  readonly id: AnimationId;
  activeNativeAnimId: AnimationId;
  readonly nodeId: TNode;
  readonly isNative: boolean;
  readonly spec: AnimationSpec;
  readonly kind: AnimationSpec['kind'];
  state: AnimationState;
  progress: number;
  currentTimeMs: number;
  playbackRate: number;
  readonly commitOnCancel: boolean;
  readonly ownedProps: Set<AnimatablePropName>;
  tracks: Map<AnimatablePropName, TrackRuntime>;
  readonly nativeTracks: Map<AnimatablePropName, NativeTrackState>;
  resolveFinished: (outcome: AnimationOutcome) => void;
  readonly finished: Promise<AnimationOutcome>;
  abortCleanup: (() => void) | null;
  onSettle: ((outcome: AnimationOutcome) => void) | null;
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
  private readonly timelineHost: TimelineHost<TNode>;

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

  constructor(sink: AnimationCommandSink<TNode>, options: AnimationEngineOptions = {}) {
    this.sink = sink;
    this.defaultMode = options.mode ?? 'auto';
    const g = globalThis as {
      requestAnimationFrame?: (cb: (nowMs: number) => void) => number;
      cancelAnimationFrame?: (handle: number) => void;
    };
    this.requestFrameFn =
      options.requestFrame ??
      (typeof g.requestAnimationFrame === 'function' ? (cb) => g.requestAnimationFrame!(cb) : null);
    this.cancelFrameFn =
      options.cancelFrame ??
      (typeof g.cancelAnimationFrame === 'function' ? (id) => g.cancelAnimationFrame!(id) : null);
    this.timelineHost = {
      animate: (nodeId, spec) => this.animate(nodeId, spec),
      onSettle: (id, callback) => this.registerSettleListener(id, callback),
    };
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

  private commitFor(nodeId: TNode) {
    return (prop: AnimatablePropName, value: number, vel: number): void => {
      this.setLive(nodeId, prop, value, vel);
      emitTrackValue(this.sink, nodeId, prop, value);
    };
  }

  private buildBaseSnapshot(
    nodeId: TNode,
    props: readonly AnimatablePropName[],
  ): Map<AnimatablePropName, number> {
    const snapshot = new Map<AnimatablePropName, number>();
    const nodeLive = this.liveValues.get(nodeId);
    for (const prop of props) {
      snapshot.set(prop, nodeLive?.get(prop) ?? PROP_TABLE[prop].defaultValue);
    }
    return snapshot;
  }

  private controlNative(
    nodeId: TNode,
    op: AnimControlOpValue,
    animId: number,
    arg1: number,
  ): void {
    this.sink.controlHostAnimation?.(nodeId, op, animId, arg1);
  }

  private registerActive(anim: InternalAnimation<TNode>): void {
    this.activeAnims.set(anim.id, anim);
    const owners = this.getNodeMap(this.nodePropOwner, anim.nodeId);
    for (const prop of anim.ownedProps) owners.set(prop, anim);
  }

  private registerSettleListener(
    id: AnimationId,
    callback: (outcome: AnimationOutcome) => void,
  ): boolean {
    const internal = this.activeAnims.get(id);
    if (!internal) return false;
    internal.onSettle = callback;
    return true;
  }

  private releaseOwnership(anim: InternalAnimation<TNode>): void {
    const owners = this.nodePropOwner.get(anim.nodeId);
    if (!owners) return;
    for (const prop of anim.ownedProps) {
      if (owners.get(prop) === anim) owners.delete(prop);
    }
    if (owners.size === 0) this.nodePropOwner.delete(anim.nodeId);
  }

  private settleAnimation(anim: InternalAnimation<TNode>, outcome: AnimationOutcome): void {
    if (isTerminal(anim.state)) return;
    anim.state = outcome;
    this.releaseOwnership(anim);
    this.activeAnims.delete(anim.id);
    if (anim.isNative) this.nativeIdMap.delete(anim.activeNativeAnimId);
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
        if (track) this.setLive(nodeId, prop, track.springPos, track.springVel);
      }

      existing.ownedProps.delete(prop);
      existing.tracks.delete(prop);
      existing.nativeTracks.delete(prop);
      owners.delete(prop);
      if (existing.ownedProps.size === 0) this.settleAnimation(existing, 'cancelled');
    }

    if (owners.size === 0) this.nodePropOwner.delete(nodeId);
    return interrupted;
  }

  private createHandle(anim: InternalAnimation<TNode>): AnimationHandle<TNode> {
    return {
      get id(): AnimationId { return anim.id; },
      get nodeId(): TNode { return anim.nodeId; },
      get state(): AnimationState { return anim.state; },
      get progress(): number { return anim.progress; },
      get currentTimeMs(): number { return anim.currentTimeMs; },
      get playbackRate(): number { return anim.playbackRate; },
      get finished(): Promise<AnimationOutcome> { return anim.finished; },
      pause: () => this.pauseAnimation(anim),
      resume: () => this.resumeAnimation(anim),
      cancel: (opts) => this.cancelAnimation(anim, opts),
      finish: () => this.finishAnimation(anim),
      seek: (progress) => this.seekAnimation(anim, progress),
      setPlaybackRate: (rate) => this.setAnimationPlaybackRate(anim, rate),
      retarget: (nextTo) => this.retargetAnimation(anim, nextTo),
    };
  }

  /** Starts a timing, keyframe, or spring animation on `nodeId`. */
  animate(nodeId: TNode, spec: AnimationSpec): AnimationHandle<TNode> {
    const id = this.allocateId();
    const isNative = this.resolveNativeMode(spec);
    const props = collectSpecProps(spec);
    const interruptedProps = (spec.interruptExisting ?? true)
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
      kind: spec.kind,
      state: delayMs > 0 ? 'pending' : 'running',
      progress: 0,
      currentTimeMs: 0,
      playbackRate,
      delayMs,
      durationMs,
      iterations,
      direction,
      fill,
      commitOnCancel: spec.commitOnCancel ?? false,
      easing: spec.kind === 'spring' ? resolveCurve('linear') : resolveCurve(spec.curve),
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

    const handle = this.createHandle(anim);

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

    const baseSnapshot = this.buildBaseSnapshot(nodeId, props);

    if (isNative) {
      const nativeTracks = resolveNativeTracks(spec, props, baseSnapshot, interruptedProps);
      for (const tr of nativeTracks) anim.nativeTracks.set(tr.prop, tr);
      const programBytes = compileNativeProgram(id, spec, nativeTracks, baseSnapshot);
      this.registerActive(anim);
      this.nativeIdMap.set(id, anim);
      this.sink.submitHostAnimation!(nodeId, specAnimKind(spec), programBytes);
    } else {
      anim.tracks = buildJsTracks(
        spec,
        props,
        baseSnapshot,
        this.liveValues.get(nodeId),
        this.liveVelocities.get(nodeId),
        interruptedProps,
      );
      this.registerActive(anim);

      if (delayMs > 0 && (fill === 'backwards' || fill === 'both')) {
        anim.progress = applyJsTimingFrame(
          anim.tracks,
          anim.direction,
          anim.easing,
          anim.kind === 'keyframes',
          0,
          0,
          this.commitFor(nodeId),
        );
      } else if (delayMs === 0 && spec.kind !== 'spring' && durationMs === 0) {
        this.finishAnimation(anim);
      }
    }

    if (spec.signal && !isTerminal(anim.state)) {
      const onAbort = (): void => this.cancelAnimation(anim);
      spec.signal.addEventListener('abort', onAbort, { once: true });
      anim.abortCleanup = () => spec.signal?.removeEventListener('abort', onAbort);
    }

    return handle;
  }

  private stepJsAnimation(anim: InternalAnimation<TNode>, deltaMs: number): void {
    if (isTerminal(anim.state) || anim.state === 'paused' || anim.isNative) return;
    const scaledDelta = deltaMs * anim.playbackRate;
    anim.currentTimeMs = Math.max(0, anim.currentTimeMs + scaledDelta);
    const result = stepJsAnimationTracks(
      anim,
      anim.currentTimeMs,
      scaledDelta,
      this.commitFor(anim.nodeId),
    );
    if (result.started && anim.state === 'pending') anim.state = 'running';
    if (result.progress !== null) anim.progress = result.progress;
    if (result.finished) this.settleAnimation(anim, 'finished');
  }

  private pauseAnimation(anim: InternalAnimation<TNode>): void {
    if (anim.state !== 'pending' && anim.state !== 'running') return;
    anim.state = 'paused';
    if (anim.isNative) {
      this.controlNative(anim.nodeId, AnimControlOp.PAUSE, anim.activeNativeAnimId, 0);
    }
  }

  private resumeAnimation(anim: InternalAnimation<TNode>): void {
    if (anim.state !== 'paused') return;
    anim.state = anim.currentTimeMs < anim.delayMs ? 'pending' : 'running';
    if (anim.isNative) {
      this.controlNative(anim.nodeId, AnimControlOp.RESUME, anim.activeNativeAnimId, 0);
    }
  }

  private cancelAnimation(anim: InternalAnimation<TNode>, opts?: CancelOptions): void {
    if (isTerminal(anim.state)) return;
    const explicitCommit = opts?.commit;
    if (anim.isNative) {
      const commitBit = (explicitCommit ?? anim.commitOnCancel) ? 1 : 0;
      this.controlNative(anim.nodeId, AnimControlOp.CANCEL, anim.activeNativeAnimId, commitBit);
    } else if (explicitCommit === false && !anim.commitOnCancel) {
      resetJsTracksToBase(anim.tracks, this.commitFor(anim.nodeId));
    }
    this.settleAnimation(anim, 'cancelled');
  }

  private finishAnimation(anim: InternalAnimation<TNode>): void {
    if (isTerminal(anim.state)) return;
    if (anim.isNative) {
      anim.progress = 1;
      this.controlNative(anim.nodeId, AnimControlOp.FINISH, anim.activeNativeAnimId, 0);
    } else {
      anim.progress = applyJsFinalTracks(
        anim.kind,
        anim.fill,
        anim.iterations,
        anim.tracks,
        anim.direction,
        anim.easing,
        this.commitFor(anim.nodeId),
      );
    }
    this.settleAnimation(anim, 'finished');
  }

  private seekAnimation(anim: InternalAnimation<TNode>, progress: number): void {
    if (isTerminal(anim.state)) return;
    const p = clamp01(progress);
    if (anim.isNative) {
      anim.progress = p;
      this.controlNative(anim.nodeId, AnimControlOp.SEEK, anim.activeNativeAnimId, f32ToU32(p));
      return;
    }
    const result = seekJsAnimationTracks(anim, p, this.commitFor(anim.nodeId));
    anim.progress = result.progress;
    if (result.currentTimeMs !== null) anim.currentTimeMs = result.currentTimeMs;
  }

  private setAnimationPlaybackRate(anim: InternalAnimation<TNode>, rate: number): void {
    if (!Number.isFinite(rate) || isTerminal(anim.state)) return;
    anim.playbackRate = rate;
    if (anim.isNative) {
      this.controlNative(
        anim.nodeId,
        AnimControlOp.SET_PLAYBACK_RATE,
        anim.activeNativeAnimId,
        f32ToU32(rate),
      );
    }
  }

  private retargetAnimation(anim: InternalAnimation<TNode>, nextTo: AnimatableValues): void {
    if (isTerminal(anim.state)) return;

    if (anim.isNative) {
      const prevNativeId = anim.activeNativeAnimId;
      const nextNativeId = this.allocateId();
      const baseSnapshot = this.buildBaseSnapshot(anim.nodeId, [...anim.nativeTracks.keys()]);
      const compiled = compileNativeRetarget(
        nextNativeId,
        anim.spec,
        anim.nativeTracks,
        nextTo,
        {
          durationMs: anim.durationMs,
          fill: anim.fill,
          direction: anim.direction,
          commitOnCancel: anim.commitOnCancel,
        },
        baseSnapshot,
      );
      for (const tr of compiled.tracks) anim.nativeTracks.set(tr.prop, tr);
      this.nativeIdMap.delete(prevNativeId);
      anim.activeNativeAnimId = nextNativeId;
      this.nativeIdMap.set(nextNativeId, anim);
      this.sink.submitHostAnimation!(anim.nodeId, compiled.kind, compiled.programBytes);
      return;
    }

    retargetJsTracks(anim.kind, anim.tracks, nextTo);
    if (anim.kind !== 'spring') {
      anim.currentTimeMs = anim.delayMs;
      anim.progress = 0;
    }
  }

  /** Deterministically advances all running JS animations by `deltaMs`. */
  tick(deltaMs: number): void {
    const dt = Number.isFinite(deltaMs) ? Math.max(0, deltaMs) : 0;
    for (const anim of [...this.activeAnims.values()]) {
      if (!anim.isNative) this.stepJsAnimation(anim, dt);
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
  handleNativeEvent(animId: number, event: 'start' | 'finish' | 'cancel'): void {
    const anim = this.nativeIdMap.get(animId as AnimationId);
    if (!anim) return;
    switch (event) {
      case 'start':
        if (anim.state === 'pending') anim.state = 'running';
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
    for (const anim of [...this.activeAnims.values()]) {
      if (anim.nodeId !== nodeId) continue;
      if (anim.isNative && !emittedNativeCancelNode) {
        const commitBit = (opts?.commit ?? anim.commitOnCancel) ? 1 : 0;
        this.controlNative(nodeId, AnimControlOp.CANCEL_NODE, 0, commitBit);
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
    for (const anim of [...this.activeAnims.values()]) {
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
    return createParallelTimeline(this.timelineHost, entries);
  }

  /** Runs entries sequentially, chaining synchronously on settle when durations are unknown or props overlap. */
  sequence(entries: readonly TimelineEntry<TNode>[]): TimelineHandle<TNode> {
    return createSequenceTimeline(this.timelineHost, entries);
  }

  /** Starts entries staggered by `stepMs` per index. */
  stagger(stepMs: number, entries: readonly TimelineEntry<TNode>[]): TimelineHandle<TNode> {
    return createStaggerTimeline(this.timelineHost, stepMs, entries);
  }
}
