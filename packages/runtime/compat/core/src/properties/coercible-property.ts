/**
 * `CoercibleProperty<T, U>`: remembers the raw uncoerced value so dependent
 * bounds changes can re-run `coerceValue` via `coerce(target)`.
 */

import { WrappedValue, type PropertyChangeOrigin } from '../observable.js';
import { Property } from './property.js';
import { recordCssAliasDescriptor, recordStyleProperty } from './registry.js';
import {
  deleteSymbolSlot,
  isResetValue,
  setSymbolSlot,
  unsetValue,
  type CoerciblePropertyOptions,
  type PropertyHost,
  type UnsetValue,
} from './types.js';

export class CoercibleProperty<T extends PropertyHost, U> extends Property<T, U> {
  readonly coerceKey: symbol;
  readonly cssName?: string | undefined;
  readonly cssLocalName?: string | undefined;
  readonly keyframe?: string | undefined;
  override readonly isStyleProperty: boolean;
  private readonly _coerceCallback: (target: T, value: U) => U;

  constructor(options: CoerciblePropertyOptions<T, U>) {
    super(options);
    this.coerceKey = Symbol(`${options.name}:coerceKey`);
    this._coerceCallback = options.coerceValue;
    if (options.cssName) {
      this.cssName = options.cssName;
      this.cssLocalName = options.cssName.toLowerCase();
      this.keyframe = `keyframe:${options.name}`;
      this.isStyleProperty = true;
    } else {
      this.isStyleProperty = false;
    }
  }

  protected override _setValue(
    target: T,
    boxedValue: U | UnsetValue | WrappedValue,
    origin: PropertyChangeOrigin = 'script',
  ): void {
    const reset = isResetValue(boxedValue);
    const wrapped = !reset && boxedValue instanceof WrappedValue;
    let rawValue: U;

    if (reset) {
      if (this.coerceKey in target) {
        deleteSymbolSlot(target, this.coerceKey);
      }
      rawValue = this.defaultValue;
    } else {
      rawValue = wrapped ? (WrappedValue.unwrap(boxedValue) as U) : (boxedValue as U);
      if (this._valueConverter && typeof rawValue === 'string') {
        rawValue = this._valueConverter.call(target, rawValue);
      }
      setSymbolSlot(target, this.coerceKey, rawValue);
    }

    const coerced = reset ? this.defaultValue : this._coerceCallback(target, rawValue);
    const forwarded: U | WrappedValue = wrapped ? WrappedValue.wrap(coerced) : coerced;
    super._setValue(target, reset ? unsetValue : forwarded, origin);
  }

  /** Re-run coercion against the last uncoerced value (e.g. when a dependent bound changed). */
  coerce(target: T): void {
    const rawValue =
      this.coerceKey in target ? (target[this.coerceKey] as U) : this.defaultValue;
    const coerced = this._coerceCallback(target, rawValue);
    super._setValue(target, coerced, 'script');
  }

  override register(cls: { prototype: T }): void {
    super.register(cls);
    if (this.cssName) {
      recordStyleProperty(this);
      const descriptor = Object.getOwnPropertyDescriptor(cls.prototype, this.name);
      if (descriptor) {
        if (this.cssName !== this.name) {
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
      if (this.keyframe) {
        const property = this;
        Object.defineProperty(cls.prototype, this.keyframe, {
          configurable: true,
          enumerable: false,
          get(this: T): U {
            return property._getValue(this);
          },
          set(this: T, value: U | UnsetValue): void {
            property._setValue(this, value, 'animation');
          },
        });
      }
    }
  }
}
