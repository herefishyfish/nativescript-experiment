/**
 * `ShorthandProperty<T, U>`: splits a composite shorthand value (e.g.
 * `margin: "10 20"`, `borderWidth: "1 2 3 4"`, `font: ...`) into constituent
 * sub-properties via `converter`, synthesizes reads via `getter`, and supports
 * CSS precedence (`setCssValue`) as well as optional `[prop.setNative]` hooks.
 */

import type { PropertyChangeOrigin } from '../observable.js';
import { CssProperty } from './css-property.js';
import {
  getCurrentStyleWriteOrigin,
  recordRegisteredProperty,
  registerKnownSourceKey,
} from './registry.js';
import {
  asInternalHost,
  deleteSymbolSlot,
  hasNativeBacking,
  isResetValue,
  setSymbolSlot,
  trackSetNativeProp,
  untrackSetNativeProp,
  unsetValue,
  type PropertyDescriptorLike,
  type PropertyHost,
  type UnsetValue,
} from './types.js';

/** Minimal sub-property contract accepted by `ShorthandProperty` without `any` wildcards. */
export interface ShorthandSubProperty<T extends PropertyHost = PropertyHost> {
  isSet(instance: T): boolean;
  _setFromShorthand(
    target: T,
    boxedValue: unknown,
    origin?: PropertyChangeOrigin,
  ): void;
}

export interface ShorthandPropertyOptions<T extends PropertyHost, U> {
  readonly name: string;
  readonly cssName: string;
  readonly converter: (
    this: T,
    value: string | U,
  ) => ReadonlyArray<readonly [ShorthandSubProperty<T>, unknown]>;
  readonly getter: (this: T) => U;
  readonly subProperties?: readonly ShorthandSubProperty<T>[] | undefined;
  /** Optional zero-allocation fast path for applying common shorthand values directly to sub-properties. */
  readonly fastApply?:
    | ((target: T, value: string | U, origin: PropertyChangeOrigin) => boolean)
    | undefined;
}

export class ShorthandProperty<T extends PropertyHost, U> implements PropertyDescriptorLike {
  readonly name: string;
  readonly cssName: string;
  readonly cssLocalName: string;
  readonly keyframe: string;
  readonly key: symbol;
  readonly sourceKey: symbol;
  readonly getDefault: symbol;
  readonly setNative: symbol;
  readonly defaultValueKey: symbol;
  readonly isStyleProperty = true;

  private registered = false;
  private readonly _converter: (
    this: T,
    value: string | U,
  ) => ReadonlyArray<readonly [ShorthandSubProperty<T>, unknown]>;
  private readonly _getter: (this: T) => U;
  private readonly _subProperties: Set<ShorthandSubProperty<T>>;
  private readonly _fastApply?:
    | ((target: T, value: string | U, origin: PropertyChangeOrigin) => boolean)
    | undefined;

  constructor(options: ShorthandPropertyOptions<T, U>) {
    this.name = options.name;
    this.cssName = options.cssName;
    this.cssLocalName = options.cssName.toLowerCase();
    this.keyframe = `keyframe:${options.name}`;
    this.key = Symbol(`${options.name}:shorthandKey`);
    this.sourceKey = Symbol(`${options.name}:valueSource`);
    registerKnownSourceKey(this.sourceKey);
    this.getDefault = Symbol(`${options.name}:getDefault`);
    this.setNative = Symbol(`${options.name}:setNative`);
    this.defaultValueKey = Symbol(`${options.name}:nativeDefaultValue`);
    this._converter = options.converter;
    this._getter = options.getter;
    this._subProperties = new Set(options.subProperties ?? []);
    this._fastApply = options.fastApply;
  }

  isSet(instance: T): boolean {
    if (this.key in instance) {
      return true;
    }
    if (this.isStyleProperty) {
      const styleLike = asInternalHost(instance);
      if (!styleLike._isViewBase && styleLike.view) {
        return this.key in styleLike.view;
      }
    }
    return false;
  }

  private _applyToNative(target: T, value: U | UnsetValue, reset: boolean): void {
    const setNativeFn = target[this.setNative] as ((val: U | UnsetValue) => void) | undefined;
    if (typeof setNativeFn !== 'function') {
      return;
    }

    if (target._suspendNativeUpdatesCount > 0) {
      if (hasNativeBacking(target)) {
        if (target._recordSuspendedUpdate) {
          target._recordSuspendedUpdate(this);
        } else if (target._suspendedUpdates) {
          target._suspendedUpdates[this.name] = this;
        }
      }
      return;
    }

    if (!hasNativeBacking(target)) {
      return;
    }

    if (reset) {
      if (this.defaultValueKey in target) {
        const nativeDefault = target[this.defaultValueKey] as U;
        deleteSymbolSlot(target, this.defaultValueKey);
        setNativeFn.call(target, nativeDefault);
      } else {
        setNativeFn.call(target, this._getter.call(target));
      }
      return;
    }

    const getDefaultFn = target[this.getDefault] as (() => U) | undefined;
    if (typeof getDefaultFn === 'function' && !(this.defaultValueKey in target)) {
      setSymbolSlot(target, this.defaultValueKey, getDefaultFn.call(target));
    }
    setNativeFn.call(target, value as U);
  }

  _syncToNative(target: T, forceResetIfUnset = false): void {
    if (!this.isSet(target)) {
      if (forceResetIfUnset) {
        this._applyToNative(target, unsetValue, true);
      }
      return;
    }
    const value = this._getter.call(target);
    this._applyToNative(target, value, false);
  }

  /** Apply a CSS-originated shorthand value (each sub-property yields to local overrides). */
  setCssValue(target: T, value: string | U | UnsetValue): void {
    this._apply(target, value, 'css');
  }

  private _apply(
    target: T,
    rawValue: string | U | UnsetValue,
    origin: PropertyChangeOrigin,
  ): void {
    const batchHost = asInternalHost(target);
    // Skip suspend/resume ceremony when target is unmounted and not already suspended:
    // none of the sub-properties can flush to native while unmounted.
    const shouldBatch =
      (hasNativeBacking(target) || target._suspendNativeUpdatesCount > 0) &&
      typeof batchHost._suspendNativeUpdates === 'function' &&
      typeof batchHost._resumeNativeUpdates === 'function';
    if (shouldBatch) {
      batchHost._suspendNativeUpdates!();
    }
    try {
      const reset = isResetValue(rawValue);
      const hasSetNative = typeof target[this.setNative] === 'function';
      if (reset) {
        let anySubSet = false;
        for (const subProp of this._subProperties) {
          if (origin === 'css' && subProp instanceof CssProperty) {
            subProp.setCssValue(target, unsetValue);
          } else {
            subProp._setFromShorthand(target, unsetValue, origin);
          }
          if (subProp.isSet(target)) {
            anySubSet = true;
          }
        }
        if (!anySubSet) {
          if (this.key in target) {
            deleteSymbolSlot(target, this.key);
            untrackSetNativeProp(target, this);
          }
          if (hasSetNative) {
            this._applyToNative(target, unsetValue, true);
          }
        } else if (hasSetNative) {
          const wasSet = this.key in target;
          const synthesized = this._getter.call(target);
          setSymbolSlot(target, this.key, synthesized);
          if (!wasSet) {
            trackSetNativeProp(target, this);
          }
          this._applyToNative(target, synthesized, false);
        } else if (!(this.key in target)) {
          setSymbolSlot(target, this.key, true);
        }
        return;
      }

      if (!this._fastApply || !this._fastApply(target, rawValue as string | U, origin)) {
        const pairs = this._converter.call(target, rawValue as string | U);
        for (let i = 0; i < pairs.length; i++) {
          const pair = pairs[i]!;
          const subProp = pair[0];
          const subVal = pair[1];
          if (!this._subProperties.has(subProp)) {
            this._subProperties.add(subProp);
          }
          if (origin === 'css' && subProp instanceof CssProperty) {
            subProp.setCssValue(target, subVal);
          } else {
            subProp._setFromShorthand(target, subVal, origin);
          }
        }
      }

      if (hasSetNative) {
        const wasSet = this.key in target;
        const synthesized = this._getter.call(target);
        setSymbolSlot(target, this.key, synthesized);
        if (!wasSet) {
          trackSetNativeProp(target, this);
        }
        this._applyToNative(target, synthesized, false);
      } else if (!(this.key in target)) {
        setSymbolSlot(target, this.key, true);
      }
    } finally {
      if (shouldBatch) {
        batchHost._resumeNativeUpdates!(false);
      }
    }
  }

  register(cls: { prototype: T }): void {
    if (this.registered) {
      throw new Error(`ShorthandProperty "${this.name}" is already registered.`);
    }
    this.registered = true;
    const property = this;

    const descriptor: PropertyDescriptor = {
      configurable: true,
      enumerable: true,
      get(this: T): U {
        return property._getter.call(this);
      },
      set(this: T, value: string | U | UnsetValue): void {
        property._apply(this, value, getCurrentStyleWriteOrigin());
      },
    };

    Object.defineProperty(cls.prototype, this.name, descriptor);
    if (this.cssName && this.cssName !== this.name) {
      Object.defineProperty(cls.prototype, this.cssName, descriptor);
    }
    if (
      this.cssLocalName &&
      this.cssLocalName !== this.name &&
      this.cssLocalName !== this.cssName
    ) {
      Object.defineProperty(cls.prototype, this.cssLocalName, descriptor);
    }

    recordRegisteredProperty(cls.prototype, this, descriptor, this.cssName);
  }
}
