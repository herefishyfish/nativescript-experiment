/**
 * `@nativescript/core`-compatible `KeyframeAnimation` runtime driver (SAB `"NSA1"` offload +
 * headless `AnimationClock`), re-exporting `CssAnimationProperty`, `CssAnimationParser`,
 * keyframe data classes, and timing/transform converters.
 *
 * Zero MasonKit dependency and zero import side effects (100% tree-shakeable).
 */

import {
  ANIMATABLE_TRACK_BY_NAME,
  allocateAnimId,
  encodeAnimProgram,
  isSabAnimView,
  materializeColorArgb,
  parseColorArgb,
  parseLengthNumber,
  resolveCurveSpec,
  sampleTrackStops,
  scheduleAnimationTask,
  type AnimTrack,
  type AnimTrackPropValue,
  type AnimTrackStop,
  type EvaluatedStop,
  type ResolvedCurve,
} from '../animation-math.js';
import { CoreTypes } from '../core-types.js';
import {
  CssProperty,
  getRegisteredProperties,
  unsetValue,
  type PropertyDescriptorLike,
} from '../properties.js';
import {
  AnimControlOp,
  AnimFlag,
  AnimKind,
} from '../sab-android.js';
import type { ViewBase } from '../view.js';
import {
  animationTimingFunctionConverter,
  computeFinalAnimationProgress,
  mapDirectionProgress,
  timeConverter,
  transformConverter,
  type Pair,
  type Rotate3D,
  type TransformFunctionsInfo,
} from './animation-core.js';
import {
  CssAnimationProperty,
  type CssAnimationPropertyOptions,
} from './css-animation-property.js';
import {
  CssAnimationParser,
  KeyframeAnimationInfo,
  KeyframeDeclaration,
  KeyframeInfo,
  UnparsedKeyframe,
  keyframeAnimationsFromCSSProperty,
  parseKeyframeDeclarations,
  type Keyframe,
  type KeyframeDirection,
  type KeyframeFillMode,
  type Keyframes,
} from './keyframe-parser.js';
import { hasExternalColorConstructor, parseCssColorValue } from './style/color.js';

export {
  CssAnimationParser,
  CssAnimationProperty,
  KeyframeAnimationInfo,
  KeyframeDeclaration,
  KeyframeInfo,
  UnparsedKeyframe,
  animationTimingFunctionConverter,
  keyframeAnimationsFromCSSProperty,
  parseKeyframeDeclarations,
  timeConverter,
  transformConverter,
  type CssAnimationPropertyOptions,
  type Keyframe,
  type KeyframeDirection,
  type KeyframeFillMode,
  type Keyframes,
  type Pair,
  type Rotate3D,
  type TransformFunctionsInfo,
};

export interface KeyframePlaybackHooks {
  /** If true, applies keyframes synchronously without waiting on frame timers. */
  immediate?: boolean | undefined;
  /** Called once before the first keyframe starts. */
  onStart?: ((view: ViewBase, animation: KeyframeAnimation) => void) | undefined;
  /** Called as each keyframe step is applied. */
  onKeyframe?: ((view: ViewBase, keyframe: Keyframe, index: number) => void) | undefined;
  /** Called when playback completes normally. */
  onComplete?: ((view: ViewBase, animation: KeyframeAnimation) => void) | undefined;
  /** Called when playback is cancelled. */
  onCancel?: ((view: ViewBase, animation: KeyframeAnimation) => void) | undefined;
}

/* ============================================================================
 * View Property Application & Track Compilation
 * ============================================================================ */

function writeKeyframePropValue(
  view: ViewBase,
  byName: ReadonlyMap<string, PropertyDescriptorLike>,
  propName: string,
  value: unknown,
): void {
  const animProp = CssAnimationProperty._getByCssName(propName);
  if (animProp) {
    animProp.setKeyframeValue(view, value);
    return;
  }
  const reg = byName.get(propName);
  if (reg instanceof CssProperty) {
    reg.setCssValue(view, value);
    return;
  }
  if (propName in view) {
    (view as unknown as Record<string, unknown>)[propName] = value;
  }
}

function buildPropDescriptorMap(view: ViewBase): Map<string, PropertyDescriptorLike> {
  const byName = new Map<string, PropertyDescriptorLike>();
  for (const prop of getRegisteredProperties(view)) {
    byName.set(prop.name, prop);
  }
  return byName;
}

function applyKeyframePropertiesToView(view: ViewBase, keyframe: Keyframe): void {
  const byName = buildPropDescriptorMap(view);
  const writeProp = (propName: string, value: unknown): void => {
    writeKeyframePropValue(view, byName, propName, value);
  };

  if ('backgroundColor' in keyframe) {
    let bgVal = keyframe.backgroundColor;
    if (typeof bgVal === 'string' && hasExternalColorConstructor()) {
      try {
        bgVal = parseCssColorValue(bgVal);
      } catch {
        // Keep raw value if not parseable
      }
    }
    writeProp('backgroundColor', bgVal);
  }
  if ('opacity' in keyframe) writeProp('opacity', keyframe.opacity);
  if ('width' in keyframe) writeProp('width', keyframe.width);
  if ('height' in keyframe) writeProp('height', keyframe.height);
  if (keyframe.scale) {
    writeProp('scaleX', keyframe.scale.x);
    writeProp('scaleY', keyframe.scale.y);
  }
  if (keyframe.translate) {
    writeProp('translateX', keyframe.translate.x);
    writeProp('translateY', keyframe.translate.y);
  }
  if (keyframe.rotate) {
    writeProp('rotateX', keyframe.rotate.x);
    writeProp('rotateY', keyframe.rotate.y);
    writeProp('rotate', keyframe.rotate.z);
  }
}

function resetKeyframePropertiesOnView(view: ViewBase, keyframe: Keyframe): void {
  const byName = buildPropDescriptorMap(view);
  const resetProp = (propName: string): void => {
    const animProp = CssAnimationProperty._getByCssName(propName);
    if (animProp) {
      animProp.setKeyframeValue(view, unsetValue);
      return;
    }
    const reg = byName.get(propName);
    if (reg instanceof CssProperty) reg.setCssValue(view, unsetValue);
  };

  if ('backgroundColor' in keyframe) resetProp('backgroundColor');
  if ('opacity' in keyframe) resetProp('opacity');
  if ('width' in keyframe) resetProp('width');
  if ('height' in keyframe) resetProp('height');
  if ('scale' in keyframe) {
    resetProp('scaleX');
    resetProp('scaleY');
  }
  if ('translate' in keyframe) {
    resetProp('translateX');
    resetProp('translateY');
  }
  if ('rotate' in keyframe) {
    resetProp('rotateX');
    resetProp('rotateY');
    resetProp('rotate');
  }
}

interface InterpolatedKeyframeTrack {
  readonly propName: string;
  readonly trackProp: AnimTrackPropValue | 0;
  readonly isColor: boolean;
  readonly defaultValue: number;
  readonly stops: EvaluatedStop[];
}

function resolveKeyframeTrackMeta(
  propName: string,
  rawVal?: unknown,
): { trackProp: AnimTrackPropValue | 0; isColor: boolean; defaultValue: number } | undefined {
  const builtin = ANIMATABLE_TRACK_BY_NAME.get(propName);
  if (builtin) {
    return {
      trackProp: builtin.trackProp,
      isColor: builtin.kind === 'color',
      defaultValue: builtin.defaultValue,
    };
  }
  const customAnimProp = CssAnimationProperty._getByCssName(propName);
  if (!customAnimProp) return undefined;
  if (rawVal !== undefined && (typeof rawVal !== 'number' || !Number.isFinite(rawVal))) {
    return undefined;
  }
  return {
    trackProp: 0,
    isColor: false,
    defaultValue:
      typeof customAnimProp.defaultValue === 'number' && Number.isFinite(customAnimProp.defaultValue)
        ? customAnimProp.defaultValue
        : 0,
  };
}

function readKeyframeNumericValue(
  raw: unknown,
  meta: { isColor: boolean; defaultValue: number },
): number {
  if (meta.isColor) return parseColorArgb(raw) ?? meta.defaultValue;
  if (typeof raw === 'number' && Number.isFinite(raw)) return raw;
  const len = parseLengthNumber(raw);
  return len !== null ? len : meta.defaultValue;
}

function buildKeyframeTracks(
  stops: readonly KeyframeInfo[],
  defaultCurve: ResolvedCurve,
  view: ViewBase,
): InterpolatedKeyframeTrack[] {
  const byProp = new Map<string, EvaluatedStop[]>();
  let pendingCurve: ResolvedCurve | undefined;

  for (let i = 0; i < stops.length; i++) {
    const stop = stops[i]!;
    const segCurve = pendingCurve ?? defaultCurve;
    pendingCurve = stop.curve !== undefined ? resolveCurveSpec(stop.curve) : undefined;

    const recordValue = (propName: string, rawVal: unknown): void => {
      const meta = resolveKeyframeTrackMeta(propName, rawVal);
      if (!meta) return;
      const numeric = readKeyframeNumericValue(rawVal, meta);
      let list = byProp.get(propName);
      if (!list) {
        list = [];
        byProp.set(propName, list);
      }
      list.push({ offset: stop.duration, value: numeric, curve: segCurve });
    };

    for (const decl of stop.declarations) {
      if (decl.property === 'translate' && decl.value && typeof decl.value === 'object') {
        const pair = decl.value as Pair;
        recordValue('translateX', pair.x);
        recordValue('translateY', pair.y);
      } else if (decl.property === 'scale' && decl.value && typeof decl.value === 'object') {
        const pair = decl.value as Pair;
        recordValue('scaleX', pair.x);
        recordValue('scaleY', pair.y);
      } else if (decl.property === 'rotate' && decl.value && typeof decl.value === 'object') {
        const rot = decl.value as Rotate3D;
        recordValue('rotateX', rot.x);
        recordValue('rotateY', rot.y);
        recordValue('rotate', rot.z);
      } else {
        recordValue(decl.property, decl.value);
      }
    }
  }

  const tracks: InterpolatedKeyframeTrack[] = [];
  for (const [propName, list] of byProp) {
    const meta = resolveKeyframeTrackMeta(propName) ?? { trackProp: 0 as const, isColor: false, defaultValue: 0 };
    list.sort((a, b) => a.offset - b.offset);
    const currentViewVal = readKeyframeNumericValue(
      (view as unknown as Record<string, unknown>)[propName],
      meta,
    );
    if (list[0]!.offset > 0) list.unshift({ offset: 0, value: currentViewVal, curve: defaultCurve });
    if (list[list.length - 1]!.offset < 1) list.push({ offset: 1, value: currentViewVal, curve: defaultCurve });
    tracks.push({
      propName,
      trackProp: meta.trackProp,
      isColor: meta.isColor,
      defaultValue: meta.defaultValue,
      stops: list,
    });
  }
  return tracks;
}

/* ============================================================================
 * KeyframeAnimation Dual-Mode Runtime Driver
 * ============================================================================ */

export class KeyframeAnimation {
  animations: Keyframe[] = [];
  delay = 0;
  iterations = 1;

  private _isPlaying = false;
  private _isForwards = false;
  private _direction: KeyframeDirection = 'normal';
  private _fillMode: KeyframeFillMode = 'none';
  private _totalDurationMs = 0;
  private _defaultCurve: ResolvedCurve = resolveCurveSpec(CoreTypes.AnimationCurve.ease);
  private _rawStops: KeyframeInfo[] = [];
  private _target: ViewBase | null = null;
  private _resolve: (() => void) | null = null;
  private _cancelDriver: (() => void) | null = null;
  private _hooks: KeyframePlaybackHooks | undefined;
  private _savedValues: Array<{ propName: string; value: unknown; isAnimProp: boolean }> = [];

  static keyframeAnimationFromInfo(info: KeyframeAnimationInfo | null | undefined): KeyframeAnimation | null {
    if (!info?.keyframes?.length) return null;

    const keyframes = info.keyframes.slice();
    if (keyframes[0]!.duration > 0) keyframes.unshift({ duration: 0, declarations: [] });
    if (keyframes[keyframes.length - 1]!.duration < 1) keyframes.push({ duration: 1, declarations: [] });

    const length = keyframes.length;
    const animations: Keyframe[] = [];
    let startDuration = 0;

    if (info.isReverse) {
      for (let index = length - 1; index >= 0; index--) {
        startDuration = KeyframeAnimation._parseKeyframe(info, keyframes[index]!, animations, startDuration);
      }
    } else {
      for (let index = 0; index < length; index++) {
        startDuration = KeyframeAnimation._parseKeyframe(info, keyframes[index]!, animations, startDuration);
      }
      for (let index = length - 1; index > 0; index--) {
        const current = animations[index]!;
        const prev = animations[index - 1]!;
        if (prev.curve !== undefined) {
          current.curve = prev.curve;
          prev.curve = undefined;
        }
      }
    }

    for (const anim of animations) {
      if (anim.curve === undefined) anim.curve = info.curve;
    }

    const animation = new KeyframeAnimation();
    animation.delay = info.delay;
    animation.iterations = info.iterations;
    animation.animations = animations;
    animation._isForwards = info.isForwards;
    animation._direction =
      info.direction !== 'normal' ? info.direction : info.isReverse ? 'reverse' : 'normal';
    animation._fillMode =
      info.fillMode !== 'none' ? info.fillMode : info.isForwards ? 'forwards' : 'none';
    animation._totalDurationMs = Math.max(0, info.duration);
    animation._defaultCurve = resolveCurveSpec(info.curve);
    animation._rawStops = keyframes;
    return animation;
  }

  private static _parseKeyframe(
    info: KeyframeAnimationInfo,
    keyframe: KeyframeInfo,
    animations: Keyframe[],
    startDuration: number,
  ): number {
    const frame: Keyframe = {};
    for (const declaration of keyframe.declarations) frame[declaration.property] = declaration.value;

    let duration = keyframe.duration;
    if (duration === 0) {
      duration = 0.01;
    } else {
      duration = info.duration * duration - startDuration;
      startDuration += duration;
    }
    frame.duration = info.isReverse ? info.duration - duration : duration;
    frame.curve = keyframe.curve;
    frame.forceLayer = true;
    frame.valueSource = 'keyframe';
    animations.push(frame);
    return startDuration;
  }

  get isPlaying(): boolean {
    return this._isPlaying;
  }

  get isForwards(): boolean {
    return this._isForwards;
  }

  get direction(): KeyframeDirection {
    return this._direction;
  }

  get fillMode(): KeyframeFillMode {
    return this._fillMode;
  }

  play(view: ViewBase, hooks?: KeyframePlaybackHooks): Promise<void> {
    if (this._isPlaying) return Promise.resolve();

    this._isPlaying = true;
    this._target = view;
    this._hooks = hooks;
    hooks?.onStart?.(view, this);

    if (hooks?.immediate) {
      const loops = Number.isFinite(this.iterations) ? Math.max(1, Math.floor(this.iterations)) : 1;
      for (let iter = 0; iter < loops; iter++) {
        for (let i = 0; i < this.animations.length; i++) {
          const frame = this.animations[i]!;
          applyKeyframePropertiesToView(view, frame);
          hooks.onKeyframe?.(view, frame, i);
        }
      }
      if (!this._isForwards && this.animations.length > 0) {
        resetKeyframePropertiesOnView(view, this.animations[this.animations.length - 1]!);
      }
      this._isPlaying = false;
      this._target = null;
      hooks.onComplete?.(view, this);
      return Promise.resolve();
    }

    const byName = buildPropDescriptorMap(view);
    const tracks = buildKeyframeTracks(this._rawStops, this._defaultCurve, view);
    this._savedValues = tracks.map((track) => ({
      propName: track.propName,
      value: (view as unknown as Record<string, unknown>)[track.propName],
      isAnimProp: CssAnimationProperty._getByCssName(track.propName) !== undefined,
    }));

    const isForwardsFill =
      this._isForwards || this._fillMode === 'forwards' || this._fillMode === 'both';
    const isBackwardsFill = this._fillMode === 'backwards' || this._fillMode === 'both';

    const applySample = (localProgress: number): void => {
      for (let i = 0; i < tracks.length; i++) {
        const track = tracks[i]!;
        const sampled = sampleTrackStops(
          track.stops,
          localProgress,
          track.isColor,
          this._defaultCurve,
          this._totalDurationMs,
        );
        writeKeyframePropValue(view, byName, track.propName, track.isColor ? materializeColorArgb(sampled) : sampled);
      }
    };

    if (isBackwardsFill) applySample(mapDirectionProgress(0, 0, this._direction));

    return new Promise<void>((resolve) => {
      this._resolve = resolve;

      const finishComplete = (): void => {
        if (!this._isPlaying) return;
        if (isForwardsFill) {
          const loops = Number.isFinite(this.iterations) ? Math.max(1, Math.ceil(this.iterations)) : 1;
          applySample(computeFinalAnimationProgress(loops, this._direction));
        } else {
          this._restoreProperties(view, byName);
        }
        this._isPlaying = false;
        this._cancelDriver = null;
        this._target = null;
        this._hooks?.onComplete?.(view, this);
        const done = this._resolve;
        this._resolve = null;
        done?.();
      };

      if (isSabAnimView(view)) {
        const session = view._sabSession;
        const nodeId = view._sabNodeId;
        const animId = allocateAnimId();
        const flags =
          AnimFlag.INTERRUPT_EXISTING |
          (isForwardsFill ? AnimFlag.FILL_FORWARDS : 0) |
          (isBackwardsFill ? AnimFlag.FILL_BACKWARDS : 0) |
          (this._direction === 'reverse' || this._direction === 'alternate-reverse'
            ? AnimFlag.DIRECTION_REVERSE
            : 0) |
          (this._direction === 'alternate' || this._direction === 'alternate-reverse'
            ? AnimFlag.DIRECTION_ALTERNATE
            : 0);

        const sabTracks: AnimTrack[] = tracks
          .filter((track): track is InterpolatedKeyframeTrack & { trackProp: AnimTrackPropValue } => track.trackProp !== 0)
          .map((track) => {
            const stops: AnimTrackStop[] = track.stops.map((s) => ({
              offset: s.offset,
              value: s.value,
              segCurve: s.curve && s.curve.kind !== this._defaultCurve.kind ? s.curve.kind : undefined,
            }));
            return { propId: track.trackProp, stops };
          });

        const programBytes = encodeAnimProgram({
          animId,
          kind: AnimKind.KEYFRAMES,
          flags,
          durationMs: this._totalDurationMs,
          delayMs: this.delay,
          iterations: this.iterations,
          curve: this._defaultCurve,
          tracks: sabTracks,
        });

        session.registerAnimationListener(animId, (eventName) => {
          if (eventName === 'anim:start') return;
          if (eventName === 'anim:finish') finishComplete();
          else if (eventName === 'anim:cancel') this._finishCancel(byName);
        });
        session.submitHostAnimation(nodeId, AnimKind.KEYFRAMES, programBytes);

        this._cancelDriver = () => {
          session.unregisterAnimationListener(animId);
          session.controlHostAnimation(nodeId, AnimControlOp.CANCEL, animId, 0);
        };
        return;
      }

      const durationMs = this._totalDurationMs;
      const delayMs = Math.max(0, this.delay);
      const iterations = this.iterations;
      const totalActiveMs = Number.isFinite(iterations)
        ? delayMs + durationMs * Math.max(0, iterations)
        : Number.POSITIVE_INFINITY;
      let elapsedMs = 0;
      let lastKeyframeIter = -1;
      let lastKeyframeIdx = -1;

      this._cancelDriver = scheduleAnimationTask((deltaMs) => {
        if (!this._isPlaying) return false;
        elapsedMs += deltaMs;
        if (elapsedMs < delayMs) return true;

        if (elapsedMs >= totalActiveMs || (durationMs <= 0 && Number.isFinite(iterations))) {
          for (let i = 0; i < this.animations.length; i++) {
            this._hooks?.onKeyframe?.(view, this.animations[i]!, i);
          }
          finishComplete();
          return false;
        }

        const activeMs = elapsedMs - delayMs;
        const iterIdx = durationMs > 0 ? Math.floor(activeMs / durationMs) : 0;
        const iterT = durationMs > 0 ? (activeMs % durationMs) / durationMs : 1;
        applySample(mapDirectionProgress(iterT, iterIdx, this._direction));

        if (this._hooks?.onKeyframe) {
          if (iterIdx !== lastKeyframeIter) {
            lastKeyframeIter = iterIdx;
            lastKeyframeIdx = -1;
          }
          for (let i = lastKeyframeIdx + 1; i < this._rawStops.length; i++) {
            if (iterT >= this._rawStops[i]!.duration) {
              lastKeyframeIdx = i;
              const frame = this.animations[Math.min(i, this.animations.length - 1)];
              if (frame) this._hooks.onKeyframe(view, frame, i);
            }
          }
        }
        return true;
      });
    });
  }

  private _restoreProperties(
    view: ViewBase,
    byName: ReadonlyMap<string, PropertyDescriptorLike>,
  ): void {
    for (let i = 0; i < this._savedValues.length; i++) {
      const saved = this._savedValues[i]!;
      if (saved.isAnimProp) {
        CssAnimationProperty._getByCssName(saved.propName)?.setKeyframeValue(view, unsetValue);
      } else {
        const reg = byName.get(saved.propName);
        if (reg instanceof CssProperty && saved.value === undefined) {
          reg.setCssValue(view, unsetValue);
        } else if (saved.propName in view) {
          (view as unknown as Record<string, unknown>)[saved.propName] = saved.value;
        }
      }
    }
    this._savedValues = [];
    for (const frame of this.animations) resetKeyframePropertiesOnView(view, frame);
  }

  private _finishCancel(byName: ReadonlyMap<string, PropertyDescriptorLike>): void {
    if (!this._isPlaying) return;
    this._isPlaying = false;
    this._cancelDriver = null;
    const view = this._target;
    if (view && this.animations.length > 0) {
      this._restoreProperties(view, byName);
      this._hooks?.onCancel?.(view, this);
    }
    const resolve = this._resolve;
    this._resolve = null;
    this._target = null;
    resolve?.();
  }

  cancel(): void {
    if (!this._isPlaying) return;
    const driver = this._cancelDriver;
    this._cancelDriver = null;
    driver?.();
    const view = this._target;
    const byName = view ? buildPropDescriptorMap(view) : new Map<string, PropertyDescriptorLike>();
    this._finishCancel(byName);
  }
}
