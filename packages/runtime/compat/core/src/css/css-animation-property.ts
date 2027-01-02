/**
 * `@nativescript/core`-compatible `CssAnimationProperty` (`default < css < local < keyframe`).
 *
 * Extracted from `keyframe-animation.ts` to keep every CSS module cleanly bounded (<800L)
 * with zero circular dependencies and zero import side effects.
 */

import type { PropertyChangeData, PropertyChangeOrigin } from '../observable.js';
import {
  unsetValue,
  type PropertyDescriptorLike,
  type PropertyHost,
  type UnsetValue,
} from '../properties.js';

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

export interface CssAnimationPropertyDescriptor extends PropertyDescriptorLike {
  readonly cssName: string;
  readonly cssLocalName: string;
  readonly keyframe: string;
  readonly getDefault: symbol;
  readonly setNative: symbol;
  readonly defaultValueKey: symbol;
  readonly defaultValue: unknown;
  readonly isStyleProperty: true;
  /** @internal */ readonly _cssKey: symbol;
  /** @internal */ readonly _localKey: symbol;
  /** @internal */ readonly _keyframeKey: symbol;
  readonly _valueConverter?: ((value: string) => unknown) | undefined;
  setCssValue(target: PropertyHost, value: unknown): void;
  setLocalValue(target: PropertyHost, value: unknown): void;
  setKeyframeValue(target: PropertyHost, value: unknown): void;
}

/**
 * Legacy `@nativescript/core` `CssAnimationProperty`: tracks `default < css < local < keyframe`
 * value sources so active `@keyframes` playback overrides local/CSS values and cleanly
 * restores the highest remaining source on completion or cancellation.
 */
export class CssAnimationProperty<T extends PropertyHost, U>
  implements CssAnimationPropertyDescriptor
{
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
  /** @internal */ readonly _cssKey: symbol;
  /** @internal */ readonly _localKey: symbol;
  /** @internal */ readonly _keyframeKey: symbol;
  private readonly _affectsLayout: boolean;
  private readonly _equalityComparer?: ((x: U, y: U) => boolean) | undefined;
  private readonly _valueChanged?: ((target: T, oldValue: U, newValue: U) => void) | undefined;
  readonly _valueConverter?: ((value: string) => U) | undefined;

  private registered = false;

  private static readonly _properties: Record<string, CssAnimationPropertyDescriptor> =
    Object.create(null);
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

  static _getByCssName(name: string): CssAnimationPropertyDescriptor | undefined {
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
