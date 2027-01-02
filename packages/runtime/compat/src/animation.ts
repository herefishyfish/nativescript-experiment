/**
 * `@nativescript/core`-compatible `Animation`, `AnimationDefinition`, `AnimationPromise`,
 * `CancelablePromise`, `Pair`, `originXProperty`, `originYProperty`, and `View.animate()` /
 * `View.createAnimation()` wired onto `View.prototype` via `ensureViewAnimationSupport()`.
 *
 * Dual-mode execution:
 * - On SAB-backed views (`_sabNodeId !== 0 && _sabSession !== null && !_sabHosted`):
 *   encodes the canonical `"NSA1"` binary program, registers lifecycle callbacks on the
 *   session, and emits `HOST_ANIM_SUBMIT (0x68)` with zero per-frame JS work.
 * - In headless / non-SAB mode:
 *   drives deterministic cubic-bezier and damped-spring interpolation through `AnimationClock`
 *   (controllable via `setAnimationClock` / `stepCompatAnimations`, with automatic rAF/timer fallback).
 *
 * Zero runtime dependencies (does not import `@ns-experiment/widget-animations`).
 */

import {
  DEFAULT_ANIM_DURATION_MS,
  allocateAnimId,
  encodeAnimProgram,
  encodeAnimProgramScratch,
  estimateSpringDurationMs,
  isSpringCurveConfig,
  materializeColorArgb,
  parseColorArgb,
  parseLengthNumber,
  resolveCurveSpec,
  sampleTrackStops,
  type AnimTrack,
  type AnimationCurveInput,
  type EvaluatedStop,
  type ResolvedCurve,
  type SpringCurveConfig,
} from './animation-math.js';
import { AnimationCurve, CubicBezierAnimationCurve } from './core-types.js';
import type { CssColorLike } from './css/style.js';
import { unsetValue } from './properties.js';
import {
  ANIM_PROGRAM_MAGIC,
  ANIM_PROGRAM_VERSION,
  AnimControlOp,
  AnimCurveKind,
  AnimFlag,
  AnimKind,
  AnimTrackProp,
  TransformProp,
  type StandardSabSession,
} from './sab-android.js';
import type { View } from './view.js';
import { scheduleAnimationTask } from './animation-math.js';

export {
  ANIM_PROGRAM_MAGIC,
  ANIM_PROGRAM_VERSION,
  AnimControlOp,
  AnimCurveKind,
  AnimFlag,
  AnimKind,
  AnimTrackProp,
  TransformProp,
} from './sab-android.js';

export { AnimationCurve, CubicBezierAnimationCurve } from './core-types.js';

export {
  DEFAULT_ANIM_DURATION_MS,
  allocateAnimId,
  encodeAnimProgram,
  estimateSpringDurationMs,
  evaluateCubicBezier,
  evaluateCurve,
  evaluateSpring,
  getActiveAnimationCount,
  getAnimationClock,
  hasCustomAnimationClock,
  interpolateArgb,
  isSpringCurveConfig,
  materializeColorArgb,
  parseColorArgb,
  parseLengthNumber,
  resolveCurveSpec,
  sampleTrackStops,
  scheduleAnimationTask,
  setAnimationClock,
  stepCompatAnimations,
  type AnimCurveKindValue,
  type AnimProgram,
  type AnimTrack,
  type AnimTrackPropValue,
  type AnimTrackStop,
  type AnimationClock,
  type AnimationCurveInput,
  type EvaluatedStop,
  type ResolvedCurve,
  type SpringCurveConfig,
} from './animation-math.js';

export interface Pair {
  x?: number | undefined;
  y?: number | undefined;
}

export interface Rotate3DLike {
  x?: number | undefined;
  y?: number | undefined;
  z?: number | undefined;
}

export interface AnimationDefinition {
  target?: View | undefined;
  opacity?: number | undefined;
  backgroundColor?: string | number | CssColorLike | undefined;
  translate?: Pair | undefined;
  scale?: Pair | undefined;
  rotate?: number | Rotate3DLike | undefined;
  rotateX?: number | undefined;
  rotateY?: number | undefined;
  width?: number | string | { readonly unit: string; readonly value: number } | undefined;
  height?: number | string | { readonly unit: string; readonly value: number } | undefined;
  borderRadius?: number | undefined;
  elevation?: number | undefined;
  duration?: number | undefined;
  delay?: number | undefined;
  iterations?: number | undefined;
  curve?: AnimationCurveInput | undefined;
  commitOnCancel?: boolean | undefined;
  rejectOnCancel?: boolean | undefined;
}

export interface AnimationOptions {
  playSequentially?: boolean | undefined;
  rejectOnCancel?: boolean | undefined;
}

export interface CancelablePromise<T = void> extends Promise<T> {
  cancel(): void;
}

export type AnimationPromise = CancelablePromise<void>;

const activeAnimationsByView = new WeakMap<View, Set<Animation>>();

export function registerViewAnimation(view: View, animation: Animation): void {
  let set = activeAnimationsByView.get(view);
  if (!set) {
    set = new Set();
    activeAnimationsByView.set(view, set);
  }
  set.add(animation);
}

export function unregisterViewAnimation(view: View, animation: Animation): boolean {
  const set = activeAnimationsByView.get(view);
  if (!set || !set.has(animation)) {
    return false;
  }
  set.delete(animation);
  if (set.size === 0) {
    activeAnimationsByView.delete(view);
  }
  return true;
}

export function stopViewAnimations(view: View): void {
  const set = activeAnimationsByView.get(view);
  if (!set) {
    return;
  }
  for (const animation of Array.from(set)) {
    animation._stopForTearDown();
  }
}

export function createCancelError(): Error {
  const error = new Error('Animation cancelled.');
  error.name = 'AbortError';
  return error;
}

export function isCancelError(error: unknown): boolean {
  return Boolean(error && typeof error === 'object' && (error as { name?: unknown }).name === 'AbortError');
}

interface TrackPlan {
  readonly propId: (typeof AnimTrackProp)[keyof typeof AnimTrackProp];
  readonly propName: string;
  readonly isColor: boolean;
  readonly targetRaw: unknown;
  readonly targetNumeric: number;
  readonly defaultStart: number;
}

function makeCancelablePromise(
  executor: (resolve: () => void, reject: (reason?: unknown) => void) => void,
  onCancel: () => void,
): AnimationPromise {
  const promise = new Promise<void>(executor) as AnimationPromise;
  promise.cancel = onCancel;
  return promise;
}

function readViewNumericProp(view: View, propName: string, fallback: number): number {
  const raw = (view as unknown as Record<string, unknown>)[propName];
  if (typeof raw === 'number' && Number.isFinite(raw)) {
    return raw;
  }
  const parsed = parseLengthNumber(raw);
  return parsed !== null ? parsed : fallback;
}

function readViewColorArgb(view: View, fallback = 0x00000000): number {
  const raw = (view as unknown as Record<string, unknown>)['backgroundColor'];
  return parseColorArgb(raw) ?? fallback;
}

function writeViewAnimProp(view: View, propName: string, value: number, isColor: boolean): void {
  const target = view as unknown as Record<string, unknown>;
  if (isColor) {
    target[propName] = materializeColorArgb(value);
  } else {
    target[propName] = value;
  }
}

function commitViewAnimProp(view: View, plan: TrackPlan): void {
  const target = view as unknown as Record<string, unknown>;
  target[plan.propName] = plan.isColor
    ? materializeColorArgb(plan.targetNumeric)
    : plan.targetNumeric;
}

function buildTrackPlans(def: AnimationDefinition): TrackPlan[] {
  const plans: TrackPlan[] = [];

  if (typeof def.opacity === 'number' && Number.isFinite(def.opacity)) {
    plans.push({
      propId: AnimTrackProp.OPACITY,
      propName: 'opacity',
      isColor: false,
      targetRaw: def.opacity,
      targetNumeric: def.opacity,
      defaultStart: 1,
    });
  }

  if (def.backgroundColor !== undefined) {
    const argb = parseColorArgb(def.backgroundColor);
    if (argb !== null) {
      plans.push({
        propId: AnimTrackProp.BACKGROUND_COLOR,
        propName: 'backgroundColor',
        isColor: true,
        targetRaw: def.backgroundColor,
        targetNumeric: argb,
        defaultStart: 0x00000000,
      });
    }
  }

  if (def.translate !== undefined) {
    if (typeof def.translate.x === 'number' && Number.isFinite(def.translate.x)) {
      plans.push({
        propId: AnimTrackProp.TRANSLATE_X,
        propName: 'translateX',
        isColor: false,
        targetRaw: def.translate.x,
        targetNumeric: def.translate.x,
        defaultStart: 0,
      });
    }
    if (typeof def.translate.y === 'number' && Number.isFinite(def.translate.y)) {
      plans.push({
        propId: AnimTrackProp.TRANSLATE_Y,
        propName: 'translateY',
        isColor: false,
        targetRaw: def.translate.y,
        targetNumeric: def.translate.y,
        defaultStart: 0,
      });
    }
  }

  if (def.scale !== undefined) {
    if (typeof def.scale.x === 'number' && Number.isFinite(def.scale.x)) {
      plans.push({
        propId: AnimTrackProp.SCALE_X,
        propName: 'scaleX',
        isColor: false,
        targetRaw: def.scale.x,
        targetNumeric: def.scale.x,
        defaultStart: 1,
      });
    }
    if (typeof def.scale.y === 'number' && Number.isFinite(def.scale.y)) {
      plans.push({
        propId: AnimTrackProp.SCALE_Y,
        propName: 'scaleY',
        isColor: false,
        targetRaw: def.scale.y,
        targetNumeric: def.scale.y,
        defaultStart: 1,
      });
    }
  }

  if (def.rotate !== undefined) {
    if (typeof def.rotate === 'number' && Number.isFinite(def.rotate)) {
      plans.push({
        propId: AnimTrackProp.ROTATE,
        propName: 'rotate',
        isColor: false,
        targetRaw: def.rotate,
        targetNumeric: def.rotate,
        defaultStart: 0,
      });
    } else if (typeof def.rotate === 'object' && def.rotate !== null) {
      if (typeof def.rotate.x === 'number' && Number.isFinite(def.rotate.x)) {
        plans.push({
          propId: AnimTrackProp.ROTATE_X,
          propName: 'rotateX',
          isColor: false,
          targetRaw: def.rotate.x,
          targetNumeric: def.rotate.x,
          defaultStart: 0,
        });
      }
      if (typeof def.rotate.y === 'number' && Number.isFinite(def.rotate.y)) {
        plans.push({
          propId: AnimTrackProp.ROTATE_Y,
          propName: 'rotateY',
          isColor: false,
          targetRaw: def.rotate.y,
          targetNumeric: def.rotate.y,
          defaultStart: 0,
        });
      }
      if (typeof def.rotate.z === 'number' && Number.isFinite(def.rotate.z)) {
        plans.push({
          propId: AnimTrackProp.ROTATE,
          propName: 'rotate',
          isColor: false,
          targetRaw: def.rotate.z,
          targetNumeric: def.rotate.z,
          defaultStart: 0,
        });
      }
    }
  }

  if (typeof def.rotateX === 'number' && Number.isFinite(def.rotateX)) {
    plans.push({
      propId: AnimTrackProp.ROTATE_X,
      propName: 'rotateX',
      isColor: false,
      targetRaw: def.rotateX,
      targetNumeric: def.rotateX,
      defaultStart: 0,
    });
  }
  if (typeof def.rotateY === 'number' && Number.isFinite(def.rotateY)) {
    plans.push({
      propId: AnimTrackProp.ROTATE_Y,
      propName: 'rotateY',
      isColor: false,
      targetRaw: def.rotateY,
      targetNumeric: def.rotateY,
      defaultStart: 0,
    });
  }

  if (def.width !== undefined) {
    const w = parseLengthNumber(def.width);
    if (w !== null) {
      plans.push({
        propId: AnimTrackProp.WIDTH,
        propName: 'width',
        isColor: false,
        targetRaw: def.width,
        targetNumeric: w,
        defaultStart: 0,
      });
    }
  }
  if (def.height !== undefined) {
    const h = parseLengthNumber(def.height);
    if (h !== null) {
      plans.push({
        propId: AnimTrackProp.HEIGHT,
        propName: 'height',
        isColor: false,
        targetRaw: def.height,
        targetNumeric: h,
        defaultStart: 0,
      });
    }
  }

  if (typeof def.borderRadius === 'number' && Number.isFinite(def.borderRadius)) {
    plans.push({
      propId: AnimTrackProp.BORDER_RADIUS,
      propName: 'borderRadius',
      isColor: false,
      targetRaw: def.borderRadius,
      targetNumeric: def.borderRadius,
      defaultStart: 0,
    });
  }
  if (typeof def.elevation === 'number' && Number.isFinite(def.elevation)) {
    plans.push({
      propId: AnimTrackProp.ELEVATION,
      propName: 'androidElevation',
      isColor: false,
      targetRaw: def.elevation,
      targetNumeric: def.elevation,
      defaultStart: 0,
    });
  }

  return plans;
}

interface ActiveDefinitionHandle {
  cancel(): void;
  end(): void;
}

function resolveDefinitionTiming(def: AnimationDefinition): {
  curve: ResolvedCurve;
  durationMs: number;
  delayMs: number;
  iterations: number;
  isSpring: boolean;
} {
  const curve = resolveCurveSpec(def.curve);
  const isSpring = curve.kind === AnimCurveKind.SPRING || isSpringCurveConfig(def.curve);
  const durationMs =
    typeof def.duration === 'number' && Number.isFinite(def.duration)
      ? Math.max(0, def.duration)
      : isSpring
        ? estimateSpringDurationMs(curve.p0, curve.p1, curve.p2, curve.p3)
        : DEFAULT_ANIM_DURATION_MS;
  const delayMs =
    typeof def.delay === 'number' && Number.isFinite(def.delay) ? Math.max(0, def.delay) : 0;
  const iterations =
    def.iterations === Number.POSITIVE_INFINITY
      ? Number.POSITIVE_INFINITY
      : typeof def.iterations === 'number' && Number.isFinite(def.iterations)
        ? Math.max(0, def.iterations)
        : 1;
  return { curve, durationMs, delayMs, iterations, isSpring };
}

function isSabDrivenView(view: View): view is View & { _sabSession: StandardSabSession } {
  return view._sabNodeId !== 0 && view._sabSession !== null && !view._sabHosted;
}

function runDefinition(
  def: AnimationDefinition,
  onDone: (cancelled?: boolean) => void,
): ActiveDefinitionHandle {
  const target = def.target;
  const plans = buildTrackPlans(def);
  if (!target || plans.length === 0) {
    onDone(false);
    return { cancel() {}, end() {} };
  }

  const { curve, durationMs, delayMs, iterations, isSpring } = resolveDefinitionTiming(def);
  if (iterations === 0) {
    onDone(false);
    return { cancel() {}, end() {} };
  }

  const startValues = plans.map((plan) =>
    plan.isColor
      ? readViewColorArgb(target, plan.defaultStart)
      : readViewNumericProp(target, plan.propName, plan.defaultStart),
  );

  let finished = false;
  const commitAllPlans = (): void => {
    for (let i = 0; i < plans.length; i++) {
      commitViewAnimProp(target, plans[i]!);
    }
  };
  const finishOnce = (cancelled = false): void => {
    if (finished) return;
    finished = true;
    onDone(cancelled);
  };

  // Native SAB offload path (zero per-frame JS ticks)
  if (isSabDrivenView(target)) {
    const session = target._sabSession;
    const nodeId = target._sabNodeId;
    const animId = allocateAnimId();
    const kind = isSpring ? AnimKind.SPRING : AnimKind.TIMING;
    const flags =
      AnimFlag.FILL_FORWARDS |
      AnimFlag.INTERRUPT_EXISTING |
      (def.commitOnCancel ? AnimFlag.COMMIT_ON_CANCEL : 0);

    const tracks: AnimTrack[] = plans.map((plan, idx) => ({
      propId: plan.propId,
      stops: [
        { offset: 0, value: startValues[idx]! },
        { offset: 1, value: plan.targetNumeric },
      ],
    }));

    const programBytes = encodeAnimProgramScratch({
      animId,
      kind,
      flags,
      durationMs,
      delayMs,
      iterations,
      curve,
      tracks,
    });

    session.registerAnimationListener(animId, (eventName) => {
      if (eventName === 'anim:start') {
        return;
      }
      if (eventName === 'anim:finish') {
        commitAllPlans();
        finishOnce(false);
        return;
      }
      if (eventName === 'anim:cancel') {
        if (def.commitOnCancel) {
          commitAllPlans();
        }
        finishOnce(true);
      }
    });

    session.submitHostAnimation(nodeId, kind, programBytes);

    const stopSab = (shouldCommit: boolean, cancelled: boolean): void => {
      if (finished) return;
      session.unregisterAnimationListener(animId);
      session.controlHostAnimation(nodeId, AnimControlOp.CANCEL, animId, 0);
      if (shouldCommit) {
        commitAllPlans();
      }
      finishOnce(cancelled);
    };

    return {
      cancel: () => stopSab(Boolean(def.commitOnCancel), true),
      end: () => stopSab(true, false),
    };
  }

  // Zero-duration completion fast path (still respects delay via scheduler)
  if (durationMs === 0 && delayMs === 0) {
    commitAllPlans();
    finishOnce(false);
    return { cancel() {}, end() {} };
  }

  // Deterministic TS mirror path
  const trackStops: readonly (readonly EvaluatedStop[])[] = plans.map((plan, idx) => [
    { offset: 0, value: startValues[idx]!, curve },
    { offset: 1, value: plan.targetNumeric, curve },
  ]);
  const totalActiveMs = Number.isFinite(iterations)
    ? delayMs + durationMs * iterations
    : Number.POSITIVE_INFINITY;
  let elapsedMs = 0;

  const cancelTask = scheduleAnimationTask((deltaMs) => {
    if (finished) {
      return false;
    }
    elapsedMs += deltaMs;

    if (elapsedMs < delayMs) {
      return true;
    }

    if (elapsedMs >= totalActiveMs) {
      commitAllPlans();
      finishOnce(false);
      return false;
    }

    const activeElapsed = elapsedMs - delayMs;
    const progress =
      durationMs > 0
        ? Number.isFinite(iterations) && activeElapsed >= durationMs * iterations
          ? 1
          : (activeElapsed % durationMs) / durationMs
        : 1;

    for (let i = 0; i < plans.length; i++) {
      const plan = plans[i]!;
      const sampled = sampleTrackStops(trackStops[i]!, progress, plan.isColor, curve, durationMs);
      writeViewAnimProp(target, plan.propName, sampled, plan.isColor);
    }
    return true;
  });

  const stopMirror = (shouldCommit: boolean, cancelled: boolean): void => {
    if (finished) return;
    cancelTask();
    if (shouldCommit) {
      commitAllPlans();
    }
    finishOnce(cancelled);
  };

  return {
    cancel: () => stopMirror(Boolean(def.commitOnCancel), true),
    end: () => stopMirror(true, false),
  };
}

/**
 * `@nativescript/core`-compatible `Animation` orchestrating parallel or sequential
 * `AnimationDefinition` tracks over the unified `"NSA1"` SAB / deterministic TS engine.
 */
export class Animation {
  static rejectOnCancel = false;

  private readonly _definitions: AnimationDefinition[];
  private readonly _playSequentially: boolean;
  private _rejectOnCancel: boolean | undefined;
  private _isPlaying = false;
  private _cancelled = false;
  private _stopping = false;
  private _activeHandles: ActiveDefinitionHandle[] = [];
  private _finishedPromise: AnimationPromise | null = null;
  private _resolveFinished: (() => void) | null = null;
  private _rejectFinished: ((reason?: unknown) => void) | null = null;

  constructor(
    animationDefinitions: AnimationDefinition[],
    playSequentiallyOrOptions: boolean | AnimationOptions = false,
    options?: Pick<AnimationOptions, 'rejectOnCancel'>,
  ) {
    if (!Array.isArray(animationDefinitions) || animationDefinitions.length === 0) {
      throw new Error('Animation definitions array must not be empty.');
    }
    this._definitions = animationDefinitions.slice();
    const isOptsObj = typeof playSequentiallyOrOptions === 'object' && playSequentiallyOrOptions !== null;
    this._playSequentially = Boolean(isOptsObj ? playSequentiallyOrOptions.playSequentially : playSequentiallyOrOptions);
    const defExplicit = this._definitions.find((d) => d.rejectOnCancel !== undefined)?.rejectOnCancel;
    const explicit =
      (isOptsObj ? playSequentiallyOrOptions.rejectOnCancel : undefined) ??
      options?.rejectOnCancel ??
      defExplicit;
    this._rejectOnCancel = explicit !== undefined ? Boolean(explicit) : undefined;
  }

  get isPlaying(): boolean {
    return this._isPlaying;
  }

  get rejectOnCancel(): boolean {
    return this._rejectOnCancel ?? (this.constructor as typeof Animation).rejectOnCancel;
  }

  set rejectOnCancel(value: boolean) {
    this._rejectOnCancel = Boolean(value);
  }

  private _getTargets(): Set<View> {
    const targets = new Set<View>();
    for (const def of this._definitions) {
      if (def.target) {
        targets.add(def.target);
      }
    }
    return targets;
  }

  private _syncTargetRegistration(register: boolean): void {
    for (const target of this._getTargets()) {
      if (register) {
        registerViewAnimation(target, this);
      } else {
        unregisterViewAnimation(target, this);
      }
    }
  }

  play(): AnimationPromise {
    if (this._isPlaying) {
      return makeCancelablePromise(
        (resolve) => resolve(),
        () => this.cancel(),
      );
    }

    this._isPlaying = true;
    this._cancelled = false;
    this._stopping = false;
    this._activeHandles = [];
    this._syncTargetRegistration(true);

    const promise = makeCancelablePromise(
      (resolve, reject) => {
        this._resolveFinished = resolve;
        this._rejectFinished = reject;
      },
      () => this.cancel(),
    );
    this._finishedPromise = promise;

    if (this._playSequentially) {
      this._playNextSequential(0);
    } else {
      this._playParallel();
    }

    if (!this._isPlaying) {
      this._finishedPromise = null;
    }
    return promise;
  }

  cancel(): void {
    this._stop('cancel');
  }

  _stopForTearDown(): void {
    this._stop('teardown');
  }

  private _stop(mode: 'cancel' | 'teardown'): void {
    if (!this._isPlaying || this._stopping) {
      return;
    }
    this._stopping = true;
    const isCancel = mode === 'cancel';
    if (isCancel) {
      this._cancelled = true;
    }
    const handles = this._activeHandles.slice();
    this._activeHandles.length = 0;
    for (let i = 0; i < handles.length; i++) {
      if (isCancel) {
        handles[i]!.cancel();
      } else {
        handles[i]!.end();
      }
    }
    this._finish(isCancel);
  }

  private _finish(cancelled = false): void {
    if (!this._isPlaying) {
      return;
    }
    this._isPlaying = false;
    this._stopping = false;
    this._activeHandles.length = 0;
    this._syncTargetRegistration(false);
    const resolve = this._resolveFinished;
    const reject = this._rejectFinished;
    const finishedPromise = this._finishedPromise;
    this._resolveFinished = null;
    this._rejectFinished = null;
    this._finishedPromise = null;
    if (cancelled && this.rejectOnCancel) {
      // Matches @nativescript/core 9.2.2 animation-common.js:201-203 (web Animation.finished semantics)
      finishedPromise?.catch(() => {});
      reject?.(createCancelError());
    } else {
      resolve?.();
    }
  }

  private _playParallel(): void {
    const defs = this._definitions;
    let remaining = defs.length;
    let anyCancelled = false;
    const handles: ActiveDefinitionHandle[] = [];
    this._activeHandles = handles;

    for (let i = 0; i < defs.length; i++) {
      if (this._cancelled || this._stopping) {
        break;
      }
      const handle = runDefinition(defs[i]!, (cancelled) => {
        if (cancelled) {
          anyCancelled = true;
        }
        remaining--;
        if (remaining <= 0 && !this._cancelled && !this._stopping) {
          this._finish(anyCancelled);
        }
      });
      handles.push(handle);
    }
  }

  private _playNextSequential(index: number): void {
    if (this._cancelled || this._stopping) {
      return;
    }
    if (index >= this._definitions.length) {
      this._finish(false);
      return;
    }
    let advanced = false;
    const handle = runDefinition(this._definitions[index]!, (cancelled) => {
      if (advanced || this._cancelled || this._stopping) {
        return;
      }
      advanced = true;
      this._activeHandles.length = 0;
      if (cancelled) {
        this._cancelled = true;
        this._finish(true);
        return;
      }
      this._playNextSequential(index + 1);
    });
    if (!advanced && !this._cancelled && !this._stopping) {
      this._activeHandles = [handle];
    }
  }
}

/* ============================================================================
 * Compatibility Hook (`View` defines originX/Y, createAnimation, animate directly)
 * ============================================================================ */

/**
 * Kept as an idempotent compatibility hook; `originX`, `originY`, `createAnimation()`,
 * and `animate()` are now defined directly on `View` so bundlers with `"sideEffects": false`
 * never tree-shake them away.
 */
export function ensureViewAnimationSupport(): void {
  // No-op: View defines originX, originY, createAnimation(), and animate() directly.
}

export { unsetValue };
