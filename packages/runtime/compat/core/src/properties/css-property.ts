/**
 * `CssProperty<T, U>`: style property with tiered precedence
 * (`keyframe > local > css > defaultValue`) and CSS alias registration.
 */

import type { PropertyChangeOrigin, WrappedValue } from '../observable.js';
import { Property } from './property.js';
import { recordCssAliasDescriptor, recordStyleProperty } from './registry.js';
import {
  deleteSymbolSlot,
  isResetValue,
  setSymbolSlot,
  unsetValue,
  type CssPropertyOptions,
  type PropertyHost,
  type UnsetValue,
} from './types.js';

export class CssProperty<T extends PropertyHost, U> extends Property<T, U> {
  readonly cssName: string;
  readonly cssLocalName: string;
  readonly keyframe: string;
  override readonly isStyleProperty: boolean = true;

  /** @internal */ readonly _cssKey: symbol;
  /** @internal */ readonly _localKey: symbol;
  /** @internal */ readonly _keyframeKey: symbol;

  constructor(options: CssPropertyOptions<T, U>) {
    super(options);
    this.cssName = options.cssName;
    this.cssLocalName = options.cssName.toLowerCase();
    this.keyframe = `keyframe:${options.name}`;
    this._cssKey = Symbol(`${options.name}:cssValue`);
    this._localKey = Symbol(`${options.name}:localValue`);
    this._keyframeKey = Symbol(`${options.name}:keyframeValue`);
  }

  setKeyframeValue(target: T, value: U | UnsetValue): void {
    const reset = isResetValue(value);
    if (reset) {
      if (this._keyframeKey in target) {
        deleteSymbolSlot(target, this._keyframeKey);
      }
      if (this._localKey in target) {
        this._commitValue(target, target[this._localKey] as U, 'script');
      } else if (this._cssKey in target) {
        this._commitValue(target, target[this._cssKey] as U, 'css');
      } else {
        this._commitValue(target, unsetValue, 'animation');
      }
      return;
    }
    if (this.isLocalValueSet(target) && !(this._localKey in target)) {
      setSymbolSlot(target, this._localKey, target[this.key]);
    }
    let converted = value as U;
    if (this._valueConverter && typeof converted === 'string') {
      converted = this._valueConverter.call(target, converted);
    }
    setSymbolSlot(target, this._keyframeKey, converted);
    this._commitValue(target, converted, 'animation');
  }

  isLocalValueSet(target: T): boolean {
    return this._localKey in target || (this.key in target && !(this._cssKey in target));
  }

  isCssValueSet(target: T): boolean {
    return this._cssKey in target;
  }

  /** Apply a CSS-originated value (yields to any explicit local script value). */
  setCssValue(target: T, value: U | UnsetValue): void {
    const reset = isResetValue(value);
    const hasLocal = this.isLocalValueSet(target);
    if (reset) {
      if (this._cssKey in target) {
        deleteSymbolSlot(target, this._cssKey);
      }
    } else {
      if (hasLocal && !(this._localKey in target)) {
        setSymbolSlot(target, this._localKey, target[this.key]);
      }
      let converted = value as U;
      if (this._valueConverter && typeof converted === 'string') {
        converted = this._valueConverter.call(target, converted);
      }
      setSymbolSlot(target, this._cssKey, converted);
    }

    // Local script value takes precedence over CSS value
    if (hasLocal) {
      return;
    }
    super._setValue(target, reset ? unsetValue : (target[this._cssKey] as U), 'css');
  }

  protected override _setFromSetter(
    target: T,
    value: U | UnsetValue | WrappedValue,
    origin: PropertyChangeOrigin,
  ): void {
    if (origin === 'css') {
      this.setCssValue(target, value as U | UnsetValue);
    } else {
      this._setValue(target, value, origin);
    }
  }

  protected override _setValue(
    target: T,
    boxedValue: U | UnsetValue | WrappedValue,
    origin: PropertyChangeOrigin = 'script',
  ): void {
    const reset = isResetValue(boxedValue);
    if (origin === 'script') {
      if (reset) {
        if (this._localKey in target) {
          deleteSymbolSlot(target, this._localKey);
        }
        if (this._cssKey in target) {
          super._setValue(target, target[this._cssKey] as U, 'css');
          return;
        }
        super._setValue(target, boxedValue, origin);
        return;
      }
      const hasCss = this._cssKey in target;
      if (hasCss) {
        setSymbolSlot(target, this._localKey, boxedValue);
      }
      super._setValue(target, boxedValue, origin);
      // Preserve explicit local override even when `boxedValue` matched `defaultValue` and left `this.key` unset
      if (!hasCss && !(this.key in target)) {
        setSymbolSlot(target, this._localKey, boxedValue);
      }
      return;
    }
    super._setValue(target, boxedValue, origin);
  }

  override register(cls: { prototype: T }): void {
    super.register(cls);
    recordStyleProperty(this);
    const descriptor = Object.getOwnPropertyDescriptor(cls.prototype, this.name);
    if (descriptor) {
      if (this.cssName && this.cssName !== this.name) {
        Object.defineProperty(cls.prototype, this.cssName, descriptor);
        recordCssAliasDescriptor(cls.prototype, this.cssName, descriptor);
      }
      if (
        this.cssLocalName &&
        this.cssLocalName !== this.name &&
        this.cssLocalName !== this.cssName
      ) {
        Object.defineProperty(cls.prototype, this.cssLocalName, descriptor);
        recordCssAliasDescriptor(cls.prototype, this.cssLocalName, descriptor);
      }
    }
    const property = this;
    Object.defineProperty(cls.prototype, this.keyframe, {
      configurable: true,
      enumerable: false,
      get(this: T): U {
        return property._getValue(this);
      },
      set(this: T, value: U | UnsetValue): void {
        property.setKeyframeValue(this, value);
      },
    });
  }
}
