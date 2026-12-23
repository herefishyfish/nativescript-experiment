/**
 * `@nativescript/core`-compatible `CssAnimationProperty`, `CssAnimationParser`,
 * `KeyframeAnimation`, `KeyframeAnimationInfo`, `KeyframeInfo`, `KeyframeDeclaration`,
 * and transform/timing converters.
 *
 * Zero MasonKit dependency and zero import side effects (100% tree-shakeable).
 */

import {
  allocateAnimId,
  encodeAnimProgram,
  materializeColorArgb,
  parseColorArgb,
  parseLengthNumber,
  resolveCurveSpec,
  sampleTrackStops,
  scheduleAnimationTask,
  type AnimTrack,
  type AnimTrackStop,
  type EvaluatedStop,
  type ResolvedCurve,
} from '../animation-math.js';
import { CoreTypes, CubicBezierAnimationCurve } from '../core-types.js';
import type { PropertyChangeData, PropertyChangeOrigin } from '../observable.js';
import {
  CssProperty,
  getRegisteredProperties,
  unsetValue,
  type PropertyDescriptorLike,
  type PropertyHost,
  type UnsetValue,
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
import { cleanupImportantFlags } from './parser.js';
import { hasExternalColorConstructor, parseCssColorValue } from './style.js';

/* ============================================================================
 * CssAnimationProperty (default < css < local < keyframe)
 * ============================================================================ */

export interface CssAnimationPropertyOptions<T extends PropertyHost, U> {
  readonly name: string;
  readonly cssName?: string | undefined;
  readonly defaultValue?: U | undefined;
  readonly affectsLayout?: boolean | undefined;
  readonly equalityComparer?: ((x: U, y: U) => boolean) | undefined;
  readonly valueChanged?: ((target: T, oldValue: U, newValue: U) => void) | undefined;
  readonly valueConverter?: ((value: string) => U) | undefined;
}

const enum AnimationPropSource {
  Default = 0,
  Css = 2,
  Local = 3,
  Keyframe = 4,
}

function isResetValue(value: unknown): boolean {
  return value === unsetValue || value === undefined || value === '';
}

function setSymbolSlot(target: PropertyHost, key: symbol, value: unknown): void {
  target[key] = value;
}

function deleteSymbolSlot(target: PropertyHost, key: symbol): void {
  delete target[key];
}

/**
 * Legacy `@nativescript/core` `CssAnimationProperty`: tracks `default < css < local < keyframe`
 * value sources so active `@keyframes` playback overrides local/CSS values and cleanly
 * restores the highest remaining source on completion or cancellation.
 */
export class CssAnimationProperty<T extends PropertyHost, U> implements PropertyDescriptorLike {
  readonly name: string;
  readonly cssName: string;
  readonly cssLocalName: string;
  readonly keyframe: string;
  readonly key: symbol;
  readonly getDefault: symbol;
  readonly setNative: symbol;
  readonly defaultValueKey: symbol;
  readonly defaultValue: U;
  readonly isStyleProperty = true;

  private readonly _sourceKey: symbol;
  private readonly _cssKey: symbol;
  private readonly _localKey: symbol;
  private readonly _keyframeKey: symbol;
  private readonly _affectsLayout: boolean;
  private readonly _equalityComparer?: ((x: U, y: U) => boolean) | undefined;
  private readonly _valueChanged?: ((target: T, oldValue: U, newValue: U) => void) | undefined;
  readonly _valueConverter?: ((value: string) => U) | undefined;

  private registered = false;

  private static readonly _properties: Record<string, CssAnimationProperty<any, any>> = Object.create(
    null,
  );
  private static _hasAnySet = false;

  constructor(options: CssAnimationPropertyOptions<T, U>) {
    this.name = options.name;
    this.cssLocalName = options.cssName || options.name;
    this.cssName = `css:${this.cssLocalName}`;
    this.keyframe = `keyframe:${this.name}`;
    this.defaultValue = options.defaultValue as U;
    this._affectsLayout = options.affectsLayout ?? false;
    this._equalityComparer = options.equalityComparer;
    this._valueChanged = options.valueChanged;
    this._valueConverter = options.valueConverter;

    this.key = Symbol(`computed-value:${this.name}`);
    this._sourceKey = Symbol(`computed-source:${this.name}`);
    this._cssKey = Symbol(this.cssName);
    this._localKey = Symbol(`local:${this.name}`);
    this._keyframeKey = Symbol(this.keyframe);
    this.getDefault = Symbol(`${this.name}:getDefault`);
    this.setNative = Symbol(`${this.name}:setNative`);
    this.defaultValueKey = Symbol(`default:${this.name}`);

    CssAnimationProperty._properties[this.name] = this;
    if (options.cssName && options.cssName !== this.name) {
      CssAnimationProperty._properties[options.cssName] = this;
    }
  }

  static _getByCssName(name: string): CssAnimationProperty<any, any> | undefined {
    return CssAnimationProperty._properties[name];
  }

  static _getPropertyNames(): string[] {
    return Object.keys(CssAnimationProperty._properties);
  }

  /** Fast-path check: true only after at least one `CssAnimationProperty` value has been written. */
  static _hasAnyPropertySet(): boolean {
    return CssAnimationProperty._hasAnySet;
  }

  isSet(instance: T): boolean {
    return (instance[this._sourceKey] ?? AnimationPropSource.Default) !== AnimationPropSource.Default;
  }

  private _getComputed(target: T): U {
    return this.key in target ? (target[this.key] as U) : this.defaultValue;
  }

  private _equals(a: U, b: U): boolean {
    return this._equalityComparer ? this._equalityComparer(a, b) : a === b;
  }

  private _slotForSource(source: AnimationPropSource): symbol {
    switch (source) {
      case AnimationPropSource.Keyframe:
        return this._keyframeKey;
      case AnimationPropSource.Local:
        return this._localKey;
      case AnimationPropSource.Css:
      default:
        return this._cssKey;
    }
  }

  private _applyToNative(target: T, value: U, isSet: boolean, wasSet: boolean): void {
    const setNativeFn = target[this.setNative] as ((val: U) => void) | undefined;
    if (typeof setNativeFn !== 'function') {
      return;
    }
    const hasNative =
      target._hasNativeView !== undefined
        ? target._hasNativeView
        : target.nativeViewProtected !== undefined;
    if (target._suspendNativeUpdatesCount > 0) {
      if (hasNative) {
        if (target._recordSuspendedUpdate) {
          target._recordSuspendedUpdate(this);
        } else if (target._suspendedUpdates) {
          target._suspendedUpdates[this.name] = this;
        }
      }
      return;
    }
    if (!hasNative) {
      return;
    }

    if (isSet) {
      if (!wasSet && !(this.defaultValueKey in target)) {
        const getDefaultFn = target[this.getDefault] as (() => U) | undefined;
        setSymbolSlot(
          target,
          this.defaultValueKey,
          typeof getDefaultFn === 'function' ? getDefaultFn.call(target) : this.defaultValue,
        );
      }
      setNativeFn.call(target, value);
    } else if (wasSet) {
      if (this.defaultValueKey in target) {
        const nativeDefault = target[this.defaultValueKey] as U;
        deleteSymbolSlot(target, this.defaultValueKey);
        setNativeFn.call(target, nativeDefault);
      } else {
        setNativeFn.call(target, this.defaultValue);
      }
    }
  }

  _syncToNative(target: T): void {
    if (!this.isSet(target)) {
      return;
    }
    this._applyToNative(target, this._getComputed(target), true, false);
  }

  private _write(target: T, boxedValue: U | string | UnsetValue, source: AnimationPropSource): void {
    const oldValue = this._getComputed(target);
    const oldSource: AnimationPropSource = target[this._sourceKey] ?? AnimationPropSource.Default;
    const wasSet = oldSource !== AnimationPropSource.Default;
    const slot = this._slotForSource(source);
    const reset = isResetValue(boxedValue);

    if (!reset) {
      CssAnimationProperty._hasAnySet = true;
    }
    if (reset) {
      deleteSymbolSlot(target, slot);
      if (oldSource === source) {
        if (this._keyframeKey in target) {
          setSymbolSlot(target, this._sourceKey, AnimationPropSource.Keyframe);
          setSymbolSlot(target, this.key, target[this._keyframeKey]);
        } else if (this._localKey in target) {
          setSymbolSlot(target, this._sourceKey, AnimationPropSource.Local);
          setSymbolSlot(target, this.key, target[this._localKey]);
        } else if (this._cssKey in target) {
          setSymbolSlot(target, this._sourceKey, AnimationPropSource.Css);
          setSymbolSlot(target, this.key, target[this._cssKey]);
        } else {
          deleteSymbolSlot(target, this._sourceKey);
          deleteSymbolSlot(target, this.key);
        }
      }
    } else {
      let converted = boxedValue as U;
      if (this._valueConverter && typeof converted === 'string') {
        converted = this._valueConverter.call(target, converted);
      }
      setSymbolSlot(target, slot, converted);
      if (oldSource <= source) {
        setSymbolSlot(target, this._sourceKey, source);
        setSymbolSlot(target, this.key, converted);
      }
    }

    const newValue = this._getComputed(target);
    const newSource: AnimationPropSource = target[this._sourceKey] ?? AnimationPropSource.Default;
    const isSet = newSource !== AnimationPropSource.Default;
    const changed = !this._equals(oldValue, newValue);

    if (changed && this._affectsLayout) {
      target.requestLayout();
    }

    if (changed && this._valueChanged) {
      this._valueChanged(target, oldValue, newValue);
    }

    if (changed || isSet !== wasSet) {
      this._applyToNative(target, newValue, isSet, wasSet);
    }

    const origin: PropertyChangeOrigin =
      source === AnimationPropSource.Keyframe
        ? 'animation'
        : source === AnimationPropSource.Css
          ? 'css'
          : 'script';
    const eventName = `${this.name}Change`;
    if (changed && target.hasListeners(eventName)) {
      target.notify<PropertyChangeData>({
        object: target,
        eventName,
        propertyName: this.name,
        value: newValue,
        oldValue,
        origin,
      });
    }
  }

  setCssValue(target: T, value: U | string | UnsetValue): void {
    this._write(target, value, AnimationPropSource.Css);
  }

  setLocalValue(target: T, value: U | string | UnsetValue): void {
    this._write(target, value, AnimationPropSource.Local);
  }

  setKeyframeValue(target: T, value: U | string | UnsetValue): void {
    this._write(target, value, AnimationPropSource.Keyframe);
  }

  register(cls: { prototype: T }): void {
    if (this.registered) {
      throw new Error(`CssAnimationProperty "${this.name}" is already registered.`);
    }
    this.registered = true;
    const prop = this;

    const localDescriptor: PropertyDescriptor = {
      configurable: true,
      enumerable: true,
      get(this: T): U {
        return prop._getComputed(this);
      },
      set(this: T, val: U | string | UnsetValue): void {
        prop.setLocalValue(this, val);
      },
    };

    Object.defineProperty(cls.prototype, this.name, localDescriptor);
    if (this.cssLocalName !== this.name) {
      Object.defineProperty(cls.prototype, this.cssLocalName, localDescriptor);
    }

    Object.defineProperty(cls.prototype, this.cssName, {
      configurable: true,
      enumerable: false,
      get(this: T): U | undefined {
        return this[prop._cssKey] as U | undefined;
      },
      set(this: T, val: U | string | UnsetValue): void {
        prop.setCssValue(this, val);
      },
    });

    Object.defineProperty(cls.prototype, this.keyframe, {
      configurable: true,
      enumerable: false,
      get(this: T): U | undefined {
        return this[prop._keyframeKey] as U | undefined;
      },
      set(this: T, val: U | string | UnsetValue): void {
        prop.setKeyframeValue(this, val);
      },
    });
  }
}

/* ============================================================================
 * Timing & Transform Converters
 * ============================================================================ */

const STYLE_CURVE_MAP: Readonly<Record<string, string>> = Object.freeze({
  ease: CoreTypes.AnimationCurve.ease,
  linear: CoreTypes.AnimationCurve.linear,
  'ease-in': CoreTypes.AnimationCurve.easeIn,
  'ease-out': CoreTypes.AnimationCurve.easeOut,
  'ease-in-out': CoreTypes.AnimationCurve.easeInOut,
  spring: CoreTypes.AnimationCurve.spring,
});

export function timeConverter(value: string): number {
  const trimmed = String(value).trim().toLowerCase();
  let result = Number.parseFloat(trimmed);
  if (!Number.isFinite(result)) {
    return 0;
  }
  if (!trimmed.endsWith('ms')) {
    result *= 1000;
  }
  return Math.max(0, result);
}

function clampBezierCoord(raw: string): number {
  const n = Number.parseFloat(raw.trim());
  if (!Number.isFinite(n)) {
    return 0;
  }
  if (n < 0) return 0;
  if (n > 1) return 1;
  return n;
}

export function animationTimingFunctionConverter(
  value: string,
): string | CubicBezierAnimationCurve {
  if (!value) {
    return CoreTypes.AnimationCurve.ease;
  }
  const normalized = value.trim().toLowerCase();
  const mapped = STYLE_CURVE_MAP[normalized];
  if (mapped !== undefined) {
    return mapped;
  }

  const bezierMatch = /^cubic-bezier\(\s*([^)]+)\s*\)$/i.exec(normalized);
  if (bezierMatch && bezierMatch[1]) {
    const coords = bezierMatch[1].split(',').map(clampBezierCoord);
    if (coords.length === 4) {
      return CoreTypes.AnimationCurve.cubicBezier(
        coords[0]!,
        coords[1]!,
        coords[2]!,
        coords[3]!,
      );
    }
  }

  throw new Error(`Invalid value for animation: ${value}`);
}

export interface Pair {
  x: number;
  y: number;
}

export interface Rotate3D {
  x: number;
  y: number;
  z: number;
}

export interface TransformFunctionsInfo {
  translate: Pair;
  rotate: Rotate3D;
  scale: Pair;
}

function createIdentityTransform(): TransformFunctionsInfo {
  return {
    translate: { x: 0, y: 0 },
    rotate: { x: 0, y: 0, z: 0 },
    scale: { x: 1, y: 1 },
  };
}

function radiansToDegrees(rad: number): number {
  return (rad * 180) / Math.PI;
}

function parseAngleDeg(raw: string): number {
  const trimmed = raw.trim().toLowerCase();
  const num = Number.parseFloat(trimmed);
  if (!Number.isFinite(num)) {
    return 0;
  }
  if (trimmed.endsWith('rad')) {
    return radiansToDegrees(num);
  }
  if (trimmed.endsWith('turn')) {
    return num * 360;
  }
  if (trimmed.endsWith('grad')) {
    return num * 0.9;
  }
  return num;
}

/**
 * Parse a CSS `transform` value string into `{ translate, rotate, scale }`.
 * Key order is strictly `translate`, `rotate`, `scale` for `@nativescript/core` parity.
 */
export function transformConverter(text: string): TransformFunctionsInfo {
  const result = createIdentityTransform();
  if (!text || text.trim().toLowerCase() === 'none') {
    return result;
  }

  const fnRe = /\s*([a-zA-Z0-9_-]+)\(([^)]*)\)/g;
  let match: RegExpExecArray | null;

  while ((match = fnRe.exec(text)) !== null) {
    const fnName = match[1]!;
    const rawArgs = match[2]!.trim();
    const parts = rawArgs.split(',').map((s) => s.trim());
    const nums = parts.map((s) => Number.parseFloat(s));
    const n0 = Number.isFinite(nums[0]) ? nums[0]! : 0;
    const n1 = Number.isFinite(nums[1]) ? nums[1]! : undefined;
    const n2 = Number.isFinite(nums[2]) ? nums[2]! : undefined;

    switch (fnName) {
      case 'translate': {
        result.translate.x += n0;
        result.translate.y += n1 ?? 0;
        break;
      }
      case 'translate3d': {
        result.translate.x += n0;
        result.translate.y += n1 ?? 0;
        break;
      }
      case 'translateX': {
        result.translate.x += n0;
        break;
      }
      case 'translateY': {
        result.translate.y += n0;
        break;
      }
      case 'scale': {
        result.scale.x *= n0;
        result.scale.y *= n1 ?? n0;
        break;
      }
      case 'scale3d': {
        result.scale.x *= n0;
        result.scale.y *= n1 ?? n0;
        break;
      }
      case 'scaleX': {
        result.scale.x *= n0;
        break;
      }
      case 'scaleY': {
        result.scale.y *= n0;
        break;
      }
      case 'rotate': {
        result.rotate.z += parseAngleDeg(parts[0] ?? '0');
        break;
      }
      case 'rotateX': {
        result.rotate.x += parseAngleDeg(parts[0] ?? '0');
        break;
      }
      case 'rotateY': {
        result.rotate.y += parseAngleDeg(parts[0] ?? '0');
        break;
      }
      case 'rotate3d': {
        result.rotate.x += n0;
        result.rotate.y += n1 ?? n0;
        result.rotate.z += n2 ?? n1 ?? n0;
        break;
      }
      default:
        break;
    }
  }

  return result;
}

/* ============================================================================
 * Keyframe Data Classes & CSS Animation Parser
 * ============================================================================ */

export interface Keyframes {
  name: string;
  keyframes: UnparsedKeyframe[];
  tag?: string | number | undefined;
  scopedTag?: string | null | undefined;
  mediaQueryString?: string | string[] | undefined;
}

export class UnparsedKeyframe {
  values: Array<string | number> = [];
  declarations: KeyframeDeclaration[] = [];
}

export class KeyframeDeclaration {
  property = '';
  value: any = undefined;
}

export class KeyframeInfo {
  duration = 0;
  declarations: KeyframeDeclaration[] = [];
  curve?: string | CubicBezierAnimationCurve | undefined;
}

export type KeyframeDirection = 'normal' | 'reverse' | 'alternate' | 'alternate-reverse';
export type KeyframeFillMode = 'none' | 'forwards' | 'backwards' | 'both';

export class KeyframeAnimationInfo {
  keyframes: KeyframeInfo[] | null = null;
  name = '';
  duration = 0.3;
  delay = 0;
  iterations = 1;
  curve: string | CubicBezierAnimationCurve = CoreTypes.AnimationCurve.ease;
  direction: KeyframeDirection = 'normal';
  fillMode: KeyframeFillMode = 'none';
  isForwards = false;
  isReverse = false;
}

export interface Keyframe {
  backgroundColor?: unknown;
  scale?: Pair;
  translate?: Pair;
  rotate?: Rotate3D;
  opacity?: number;
  width?: unknown;
  height?: unknown;
  valueSource?: 'keyframe' | 'animation';
  duration?: number;
  curve?: string | CubicBezierAnimationCurve | undefined;
  forceLayer?: boolean;
  [key: string]: unknown;
}

export interface KeyframePlaybackHooks {
  /** If true, applies keyframes synchronously without waiting on `setTimeout` timers. */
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

const ANIMATION_PROPERTY_HANDLERS: Readonly<
  Record<string, (info: KeyframeAnimationInfo, value: string) => void>
> = Object.freeze({
  'animation-name': (info, value) => {
    info.name = value.replace(/['"]/g, '').trim();
  },
  'animation-duration': (info, value) => {
    info.duration = timeConverter(value);
  },
  'animation-delay': (info, value) => {
    info.delay = timeConverter(value);
  },
  'animation-timing-function': (info, value) => {
    info.curve = animationTimingFunctionConverter(value);
  },
  'animation-iteration-count': (info, value) => {
    info.iterations =
      value.trim().toLowerCase() === 'infinite'
        ? Number.POSITIVE_INFINITY
        : Number.parseFloat(value);
  },
  'animation-direction': (info, value) => {
    const normalized = value.trim().toLowerCase();
    if (
      normalized === 'reverse' ||
      normalized === 'alternate' ||
      normalized === 'alternate-reverse'
    ) {
      info.direction = normalized;
    } else {
      info.direction = 'normal';
    }
    info.isReverse = normalized === 'reverse' || normalized === 'alternate-reverse';
  },
  'animation-fill-mode': (info, value) => {
    const normalized = value.trim().toLowerCase();
    if (normalized === 'forwards' || normalized === 'backwards' || normalized === 'both') {
      info.fillMode = normalized;
    } else {
      info.fillMode = 'none';
    }
    info.isForwards = normalized === 'forwards' || normalized === 'both';
  },
});

const BUILTIN_KEYFRAME_PROPERTIES: Readonly<
  Record<string, { name: string; convert?: (v: string) => unknown }>
> = Object.freeze({
  'background-color': { name: 'backgroundColor' },
  backgroundColor: { name: 'backgroundColor' },
  opacity: { name: 'opacity', convert: (v) => Number.parseFloat(v) },
  width: { name: 'width' },
  height: { name: 'height' },
  'scale-x': { name: 'scaleX', convert: (v) => Number.parseFloat(v) },
  scaleX: { name: 'scaleX', convert: (v) => Number.parseFloat(v) },
  'scale-y': { name: 'scaleY', convert: (v) => Number.parseFloat(v) },
  scaleY: { name: 'scaleY', convert: (v) => Number.parseFloat(v) },
  'translate-x': { name: 'translateX', convert: (v) => Number.parseFloat(v) },
  translateX: { name: 'translateX', convert: (v) => Number.parseFloat(v) },
  'translate-y': { name: 'translateY', convert: (v) => Number.parseFloat(v) },
  translateY: { name: 'translateY', convert: (v) => Number.parseFloat(v) },
  rotate: { name: 'rotate', convert: parseAngleDeg },
  'rotate-x': { name: 'rotateX', convert: parseAngleDeg },
  rotateX: { name: 'rotateX', convert: parseAngleDeg },
  'rotate-y': { name: 'rotateY', convert: parseAngleDeg },
  rotateY: { name: 'rotateY', convert: parseAngleDeg },
  'border-radius': { name: 'borderRadius', convert: (v) => Number.parseFloat(v) },
  borderRadius: { name: 'borderRadius', convert: (v) => Number.parseFloat(v) },
  'android-elevation': { name: 'androidElevation', convert: (v) => Number.parseFloat(v) },
  androidElevation: { name: 'androidElevation', convert: (v) => Number.parseFloat(v) },
});

const VALUE_SPLIT_RE = /\s+(?![^(]*\))/;
const MULTIPLE_SPLIT_RE = /,(?![^(]*\))/;
const TIME_TOKEN_RE = /^[+-]?(?:\d+\.?\d*|\.\d+)m?s$/i;
const TIMING_TOKEN_RE = /^(?:ease|linear|ease-in|ease-out|ease-in-out|spring|cubic-bezier\(.*\))$/i;
const ITERATION_TOKEN_RE = /^(?:infinite|[+-]?(?:\d+\.?\d*|\.\d+))$/i;
const DIRECTION_TOKEN_RE = /^(?:normal|reverse|alternate|alternate-reverse)$/i;
const FILL_MODE_TOKEN_RE = /^(?:none|forwards|backwards|both)$/i;
const PLAY_STATE_TOKEN_RE = /^(?:running|paused)$/i;

/** Parse shorthand `animation:` CSS declaration into one or more `KeyframeAnimationInfo` entries. */
export function keyframeAnimationsFromCSSProperty(
  value: unknown,
  animations: KeyframeAnimationInfo[],
): void {
  if (typeof value !== 'string' || value.trim().length === 0) {
    return;
  }

  const entries = value.split(MULTIPLE_SPLIT_RE);
  for (const rawEntry of entries) {
    const trimmed = rawEntry.trim();
    if (!trimmed) {
      continue;
    }
    const animationInfo = new KeyframeAnimationInfo();
    const parts = trimmed.split(VALUE_SPLIT_RE).filter(Boolean);

    let duration: string | undefined;
    let delay: string | undefined;
    let timing: string | undefined;
    let iterationCount: string | undefined;
    let direction: string | undefined;
    let fillMode: string | undefined;
    let name: string | undefined;

    for (const token of parts) {
      if (TIME_TOKEN_RE.test(token)) {
        if (duration === undefined) {
          duration = token;
        } else if (delay === undefined) {
          delay = token;
        }
      } else if (timing === undefined && TIMING_TOKEN_RE.test(token)) {
        timing = token;
      } else if (iterationCount === undefined && ITERATION_TOKEN_RE.test(token)) {
        iterationCount = token;
      } else if (direction === undefined && DIRECTION_TOKEN_RE.test(token)) {
        direction = token;
      } else if (fillMode === undefined && FILL_MODE_TOKEN_RE.test(token)) {
        fillMode = token;
      } else if (PLAY_STATE_TOKEN_RE.test(token)) {
        // Play state token recognized and consumed
      } else if (name === undefined && !ITERATION_TOKEN_RE.test(token)) {
        name = token;
      }
    }

    if (duration !== undefined) {
      ANIMATION_PROPERTY_HANDLERS['animation-duration']!(animationInfo, duration);
    }
    if (delay !== undefined) {
      ANIMATION_PROPERTY_HANDLERS['animation-delay']!(animationInfo, delay);
    }
    if (timing !== undefined) {
      ANIMATION_PROPERTY_HANDLERS['animation-timing-function']!(animationInfo, timing);
    }
    if (iterationCount !== undefined) {
      ANIMATION_PROPERTY_HANDLERS['animation-iteration-count']!(animationInfo, iterationCount);
    }
    if (direction !== undefined) {
      ANIMATION_PROPERTY_HANDLERS['animation-direction']!(animationInfo, direction);
    }
    if (fillMode !== undefined) {
      ANIMATION_PROPERTY_HANDLERS['animation-fill-mode']!(animationInfo, fillMode);
    }
    if (name !== undefined) {
      ANIMATION_PROPERTY_HANDLERS['animation-name']!(animationInfo, name);
    }

    animations.push(animationInfo);
  }
}

/** Convert raw declarations inside a `@keyframes` stop into typed `KeyframeDeclaration[]`. */
export function parseKeyframeDeclarations(
  unparsedKeyframeDeclarations: readonly KeyframeDeclaration[],
): KeyframeDeclaration[] {
  const map: Record<string, unknown> = Object.create(null);

  for (const { property: rawProperty, value: rawValue } of unparsedKeyframeDeclarations) {
    const cleanedValue = cleanupImportantFlags(rawValue);
    if (rawProperty === 'animation-timing-function') {
      continue;
    }

    const registeredAnimProp = CssAnimationProperty._getByCssName(rawProperty);
    if (registeredAnimProp) {
      map[registeredAnimProp.name] =
        registeredAnimProp._valueConverter && typeof cleanedValue === 'string'
          ? registeredAnimProp._valueConverter(cleanedValue)
          : cleanedValue;
      continue;
    }

    if (rawProperty === 'transform') {
      const transforms = transformConverter(String(cleanedValue));
      map['translate'] = transforms.translate;
      map['rotate'] = transforms.rotate;
      map['scale'] = transforms.scale;
      continue;
    }

    const builtin = BUILTIN_KEYFRAME_PROPERTIES[rawProperty];
    if (builtin) {
      map[builtin.name] =
        builtin.convert && typeof cleanedValue === 'string'
          ? builtin.convert(cleanedValue)
          : cleanedValue;
    }
  }

  return Object.keys(map).map((property) => ({
    property,
    value: map[property],
  }));
}

export class CssAnimationParser {
  static keyframeAnimationsFromCSSDeclarations(
    declarations: readonly KeyframeDeclaration[] | null | undefined,
  ): KeyframeAnimationInfo[] | undefined {
    if (!declarations) {
      return undefined;
    }

    const animations: KeyframeAnimationInfo[] = [];
    let animationInfo: KeyframeAnimationInfo | undefined;

    for (const { property, value } of declarations) {
      if (property === 'animation') {
        keyframeAnimationsFromCSSProperty(value, animations);
      } else {
        const handler = ANIMATION_PROPERTY_HANDLERS[property];
        if (handler) {
          if (animationInfo === undefined) {
            animationInfo = new KeyframeAnimationInfo();
            animations.push(animationInfo);
          }
          handler(animationInfo, String(value));
        }
      }
    }

    return animations.length === 0 ? undefined : animations;
  }

  static keyframesArrayFromCSS(keyframes: readonly UnparsedKeyframe[]): KeyframeInfo[] {
    const byDuration = new Map<number, KeyframeInfo>();

    for (const keyframe of keyframes) {
      const parsedDecls = parseKeyframeDeclarations(keyframe.declarations);

      for (const rawStop of keyframe.values) {
        let stopDuration: number;
        if (rawStop === 'from') {
          stopDuration = 0;
        } else if (rawStop === 'to') {
          stopDuration = 1;
        } else {
          stopDuration = Number.parseFloat(String(rawStop)) / 100;
          if (!Number.isFinite(stopDuration) || stopDuration < 0) {
            stopDuration = 0;
          } else if (stopDuration > 1) {
            stopDuration = 1;
          }
        }

        let current = byDuration.get(stopDuration);
        if (!current) {
          current = {
            duration: stopDuration,
            declarations: [],
          };
          byDuration.set(stopDuration, current);
        }

        for (const decl of keyframe.declarations) {
          if (decl.property === 'animation-timing-function') {
            current.curve = animationTimingFunctionConverter(String(decl.value));
          }
        }

        current.declarations = current.declarations.concat(parsedDecls);
      }
    }

    const sorted = Array.from(byDuration.values());
    sorted.sort((a, b) => a.duration - b.duration);
    return sorted;
  }
}

/* ============================================================================
 * KeyframeAnimation Runtime & Playback Hooks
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
  const registered = getRegisteredProperties(view);
  const byName = new Map<string, PropertyDescriptorLike>();
  for (const prop of registered) {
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
  if ('opacity' in keyframe) {
    writeProp('opacity', keyframe.opacity);
  }
  if ('width' in keyframe) {
    writeProp('width', keyframe.width);
  }
  if ('height' in keyframe) {
    writeProp('height', keyframe.height);
  }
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
  const registered = getRegisteredProperties(view);
  const byName = new Map<string, PropertyDescriptorLike>();
  for (const prop of registered) {
    byName.set(prop.name, prop);
  }

  const resetProp = (propName: string): void => {
    const animProp = CssAnimationProperty._getByCssName(propName);
    if (animProp) {
      animProp.setKeyframeValue(view, unsetValue);
      return;
    }
    const reg = byName.get(propName);
    if (reg instanceof CssProperty) {
      reg.setCssValue(view, unsetValue);
    }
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
  readonly trackProp: (typeof AnimTrackProp)[keyof typeof AnimTrackProp] | 0;
  readonly isColor: boolean;
  readonly defaultValue: number;
  readonly stops: EvaluatedStop[];
}

const KEYFRAME_TRACK_META: Readonly<
  Record<
    string,
    { trackProp: (typeof AnimTrackProp)[keyof typeof AnimTrackProp]; isColor: boolean; defaultValue: number }
  >
> = Object.freeze({
  opacity: { trackProp: AnimTrackProp.OPACITY, isColor: false, defaultValue: 1 },
  backgroundColor: {
    trackProp: AnimTrackProp.BACKGROUND_COLOR,
    isColor: true,
    defaultValue: 0x00000000,
  },
  translateX: { trackProp: AnimTrackProp.TRANSLATE_X, isColor: false, defaultValue: 0 },
  translateY: { trackProp: AnimTrackProp.TRANSLATE_Y, isColor: false, defaultValue: 0 },
  scaleX: { trackProp: AnimTrackProp.SCALE_X, isColor: false, defaultValue: 1 },
  scaleY: { trackProp: AnimTrackProp.SCALE_Y, isColor: false, defaultValue: 1 },
  rotate: { trackProp: AnimTrackProp.ROTATE, isColor: false, defaultValue: 0 },
  rotateX: { trackProp: AnimTrackProp.ROTATE_X, isColor: false, defaultValue: 0 },
  rotateY: { trackProp: AnimTrackProp.ROTATE_Y, isColor: false, defaultValue: 0 },
  width: { trackProp: AnimTrackProp.WIDTH, isColor: false, defaultValue: 0 },
  height: { trackProp: AnimTrackProp.HEIGHT, isColor: false, defaultValue: 0 },
  borderRadius: { trackProp: AnimTrackProp.BORDER_RADIUS, isColor: false, defaultValue: 0 },
  androidElevation: { trackProp: AnimTrackProp.ELEVATION, isColor: false, defaultValue: 0 },
});

function readKeyframeNumericValue(
  raw: unknown,
  meta: { isColor: boolean; defaultValue: number },
): number {
  if (meta.isColor) {
    return parseColorArgb(raw) ?? meta.defaultValue;
  }
  if (typeof raw === 'number' && Number.isFinite(raw)) {
    return raw;
  }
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
      let meta: {
        trackProp: (typeof AnimTrackProp)[keyof typeof AnimTrackProp] | 0;
        isColor: boolean;
        defaultValue: number;
      } | undefined = KEYFRAME_TRACK_META[propName];
      if (!meta) {
        const customAnimProp = CssAnimationProperty._getByCssName(propName);
        if (!customAnimProp || typeof rawVal !== 'number' || !Number.isFinite(rawVal)) {
          return;
        }
        meta = {
          trackProp: 0,
          isColor: false,
          defaultValue:
            typeof customAnimProp.defaultValue === 'number' && Number.isFinite(customAnimProp.defaultValue)
              ? customAnimProp.defaultValue
              : 0,
        };
      }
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
    const builtinMeta = KEYFRAME_TRACK_META[propName];
    const customAnimProp = builtinMeta ? undefined : CssAnimationProperty._getByCssName(propName);
    const meta = builtinMeta ?? {
      trackProp: 0 as const,
      isColor: false,
      defaultValue:
        customAnimProp && typeof customAnimProp.defaultValue === 'number' && Number.isFinite(customAnimProp.defaultValue)
          ? customAnimProp.defaultValue
          : 0,
    };
    list.sort((a, b) => a.offset - b.offset);
    const currentViewVal = readKeyframeNumericValue(
      (view as unknown as Record<string, unknown>)[propName],
      meta,
    );
    if (list[0]!.offset > 0) {
      list.unshift({ offset: 0, value: currentViewVal, curve: defaultCurve });
    }
    const last = list[list.length - 1]!;
    if (last.offset < 1) {
      list.push({ offset: 1, value: currentViewVal, curve: defaultCurve });
    }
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

function isSabView(view: ViewBase): view is ViewBase & { _sabSession: StandardSabSession } {
  return view._sabNodeId !== 0 && view._sabSession !== null && !view._sabHosted;
}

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
    if (!info?.keyframes?.length) {
      return null;
    }

    const keyframes = info.keyframes.slice();
    if (keyframes[0]!.duration > 0) {
      keyframes.unshift({ duration: 0, declarations: [] });
    }
    if (keyframes[keyframes.length - 1]!.duration < 1) {
      keyframes.push({ duration: 1, declarations: [] });
    }

    const length = keyframes.length;
    const animations: Keyframe[] = [];
    let startDuration = 0;

    if (info.isReverse) {
      for (let index = length - 1; index >= 0; index--) {
        startDuration = KeyframeAnimation._parseKeyframe(
          info,
          keyframes[index]!,
          animations,
          startDuration,
        );
      }
    } else {
      for (let index = 0; index < length; index++) {
        startDuration = KeyframeAnimation._parseKeyframe(
          info,
          keyframes[index]!,
          animations,
          startDuration,
        );
      }
      // Shift per-keyframe timing function from stop `i - 1` onto segment `i`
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
      if (anim.curve === undefined) {
        anim.curve = info.curve;
      }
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
    for (const declaration of keyframe.declarations) {
      frame[declaration.property] = declaration.value;
    }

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
    if (this._isPlaying) {
      return Promise.resolve();
    }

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

    const isReverseInit =
      this._direction === 'reverse' || this._direction === 'alternate-reverse';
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
        const value = track.isColor ? materializeColorArgb(sampled) : sampled;
        writeKeyframePropValue(view, byName, track.propName, value);
      }
    };

    const getFinalProgress = (): number => {
      const loops = Number.isFinite(this.iterations) ? Math.max(1, Math.ceil(this.iterations)) : 1;
      const lastIter = loops - 1;
      const rev =
        this._direction === 'reverse' ||
        (this._direction === 'alternate' && lastIter % 2 === 1) ||
        (this._direction === 'alternate-reverse' && lastIter % 2 === 0);
      return rev ? 0 : 1;
    };

    if (isBackwardsFill) {
      applySample(isReverseInit ? 1 : 0);
    }

    return new Promise<void>((resolve) => {
      this._resolve = resolve;

      const finishComplete = (): void => {
        if (!this._isPlaying) {
          return;
        }
        if (isForwardsFill) {
          applySample(getFinalProgress());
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

      // Native SAB "NSA1" offload when view is SAB-backed
      if (isSabView(view)) {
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
          .filter((track): track is InterpolatedKeyframeTrack & { trackProp: (typeof AnimTrackProp)[keyof typeof AnimTrackProp] } => track.trackProp !== 0)
          .map((track) => {
            const stops: AnimTrackStop[] = track.stops.map((s) => ({
              offset: s.offset,
              value: s.value,
              segCurve:
                s.curve && s.curve.kind !== this._defaultCurve.kind
                  ? s.curve.kind
                  : undefined,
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
          if (eventName === 'anim:finish') {
            finishComplete();
            return;
          }
          if (eventName === 'anim:cancel') {
            this._finishCancel(byName);
          }
        });
        session.submitHostAnimation(nodeId, AnimKind.KEYFRAMES, programBytes);

        this._cancelDriver = () => {
          session.unregisterAnimationListener(animId);
          session.controlHostAnimation(nodeId, AnimControlOp.CANCEL, animId, 0);
        };
        return;
      }

      // Headless / non-SAB deterministic frame interpolation
      const durationMs = this._totalDurationMs;
      const delayMs = Math.max(0, this.delay);
      const iterations = this.iterations;
      const totalActiveMs = Number.isFinite(iterations)
        ? delayMs + durationMs * Math.max(0, iterations)
        : Number.POSITIVE_INFINITY;
      let elapsedMs = 0;
      let lastKeyframeIter = -1;
      let lastKeyframeIdx = -1;

      const cancelTask = scheduleAnimationTask((deltaMs) => {
        if (!this._isPlaying) {
          return false;
        }
        elapsedMs += deltaMs;

        if (elapsedMs < delayMs) {
          return true;
        }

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
        const reverse =
          this._direction === 'reverse' ||
          (this._direction === 'alternate' && iterIdx % 2 === 1) ||
          (this._direction === 'alternate-reverse' && iterIdx % 2 === 0);
        const localProgress = reverse ? 1 - iterT : iterT;

        applySample(localProgress);

        if (this._hooks?.onKeyframe) {
          if (iterIdx !== lastKeyframeIter) {
            lastKeyframeIter = iterIdx;
            lastKeyframeIdx = -1;
          }
          for (let i = lastKeyframeIdx + 1; i < this._rawStops.length; i++) {
            if (iterT >= this._rawStops[i]!.duration) {
              lastKeyframeIdx = i;
              const frame = this.animations[Math.min(i, this.animations.length - 1)];
              if (frame) {
                this._hooks.onKeyframe(view, frame, i);
              }
            }
          }
        }
        return true;
      });

      this._cancelDriver = cancelTask;
    });
  }

  private _restoreProperties(
    view: ViewBase,
    byName: ReadonlyMap<string, PropertyDescriptorLike>,
  ): void {
    for (let i = 0; i < this._savedValues.length; i++) {
      const saved = this._savedValues[i]!;
      if (saved.isAnimProp) {
        const animProp = CssAnimationProperty._getByCssName(saved.propName);
        animProp?.setKeyframeValue(view, unsetValue);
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
    for (const frame of this.animations) {
      resetKeyframePropertiesOnView(view, frame);
    }
  }

  private _finishCancel(byName: ReadonlyMap<string, PropertyDescriptorLike>): void {
    if (!this._isPlaying) {
      return;
    }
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
    if (!this._isPlaying) {
      return;
    }
    const driver = this._cancelDriver;
    this._cancelDriver = null;
    driver?.();
    const view = this._target;
    const byName = view ? buildPropDescriptorMap(view) : new Map<string, PropertyDescriptorLike>();
    this._finishCancel(byName);
  }
}
