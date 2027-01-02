/**
 * `InheritedProperty<T, U>` and `InheritedCssProperty<T, U>`: propagate
 * parent property values down the view tree while respecting local and CSS
 * overrides (`keyframe > local > css > inherited > defaultValue`).
 */

import { WrappedValue, type PropertyChangeOrigin } from '../observable.js';
import { CssProperty } from './css-property.js';
import { Property } from './property.js';
import { recordInheritedProperty } from './registry.js';
import {
  deleteSymbolSlot,
  forEachChildFast,
  isResetValue,
  setSymbolSlot,
  unsetValue,
  type InheritedCssPropertyOptions,
  type InheritedPropertyOptions,
  type PropertyHost,
  type UnsetValue,
} from './types.js';

export class InheritedProperty<T extends PropertyHost, U> extends Property<T, U> {
  private readonly _localKey: symbol;

  constructor(options: InheritedPropertyOptions<T, U>) {
    super(options);
    this._localKey = Symbol(`${options.name}:inheritedLocal`);
  }

  isLocalValueSet(target: T): boolean {
    return this._localKey in target;
  }

  /** Propagate a parent's value into a child if the child has no local override. */
  propagateToChild(parent: T, child: T): void {
    if (this.isLocalValueSet(child)) {
      return;
    }
    if (this.isSet(parent)) {
      const parentVal = this._getValue(parent);
      child._hasInheritedProps = true;
      child._hasInheritedFromParent = true;
      super._setValue(child, parentVal, 'inherited');
    } else if (this.isSet(child)) {
      super._setValue(child, unsetValue, 'inherited');
    }
    forEachChildFast(child, this);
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
      } else {
        setSymbolSlot(target, this._localKey, true);
        target._hasInheritedProps = true;
      }
    } else if (!reset) {
      target._hasInheritedProps = true;
      target._hasInheritedFromParent = true;
    }
    super._setValue(target, boxedValue, origin);

    forEachChildFast(target, this);
  }

  override register(cls: { prototype: T }): void {
    super.register(cls);
    recordInheritedProperty(cls.prototype, this);
  }
}

/**
 * Legacy `@nativescript/core` `InheritedCssProperty`: combines CSS vs local precedence
 * with automatic inheritance down the view tree (`local > css > inherited > defaultValue`).
 */
export class InheritedCssProperty<T extends PropertyHost, U> extends CssProperty<T, U> {
  /** @internal */
  readonly _inheritedKey: symbol;

  constructor(options: InheritedCssPropertyOptions<T, U>) {
    super(options);
    this._inheritedKey = Symbol(`${options.name}:inheritedCssValue`);
  }

  override isLocalValueSet(target: T): boolean {
    return (
      this._localKey in target ||
      (this.key in target && !(this._cssKey in target) && !(this._inheritedKey in target))
    );
  }

  private _propagateChildren(parent: T): void {
    forEachChildFast(parent, this);
  }

  private _resolveEffectiveAndPropagate(target: T, fallbackOrigin: PropertyChangeOrigin): void {
    if (this._keyframeKey in target) {
      this._commitValue(target, target[this._keyframeKey] as U, 'animation');
    } else if (this._localKey in target) {
      this._commitValue(target, target[this._localKey] as U, 'script');
    } else if (this._cssKey in target) {
      this._commitValue(target, target[this._cssKey] as U, 'css');
    } else if (this._inheritedKey in target) {
      this._commitValue(target, target[this._inheritedKey] as U, 'inherited');
    } else {
      this._commitValue(target, unsetValue, fallbackOrigin);
    }
    this._propagateChildren(target);
  }

  override setKeyframeValue(target: T, value: U | UnsetValue): void {
    const reset = isResetValue(value);
    if (reset) {
      if (this._keyframeKey in target) {
        deleteSymbolSlot(target, this._keyframeKey);
      }
      this._resolveEffectiveAndPropagate(target, 'animation');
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
    this._propagateChildren(target);
  }

  /** Propagate a parent's effective value into a child (always updating inherited cache). */
  propagateToChild(parent: T, child: T): void {
    const hasLocal = this.isLocalValueSet(child);
    if (this.isSet(parent)) {
      if (hasLocal && !(this._localKey in child)) {
        setSymbolSlot(child, this._localKey, child[this.key]);
      }
      setSymbolSlot(child, this._inheritedKey, this._getValue(parent));
      child._hasInheritedProps = true;
      child._hasInheritedFromParent = true;
    } else if (this._inheritedKey in child) {
      deleteSymbolSlot(child, this._inheritedKey);
    }

    // Local or CSS overrides on child block inherited value from taking effect
    if (hasLocal || this._cssKey in child) {
      return;
    }

    if (this._inheritedKey in child) {
      this._commitValue(child, child[this._inheritedKey] as U, 'inherited');
    } else if (this.isSet(child)) {
      this._commitValue(child, unsetValue, 'inherited');
    }

    this._propagateChildren(child);
  }

  override setCssValue(target: T, value: U | UnsetValue): void {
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
      target._hasInheritedProps = true;
    }

    // Local value takes precedence over CSS value
    if (hasLocal) {
      return;
    }
    this._resolveEffectiveAndPropagate(target, 'css');
  }

  protected override _setValue(
    target: T,
    boxedValue: U | UnsetValue | WrappedValue,
    origin: PropertyChangeOrigin = 'script',
  ): void {
    if (origin === 'css') {
      this.setCssValue(target, boxedValue as U | UnsetValue);
      return;
    }

    const reset = isResetValue(boxedValue);
    if (origin === 'script') {
      if (reset) {
        if (this._localKey in target) {
          deleteSymbolSlot(target, this._localKey);
        }
        this._resolveEffectiveAndPropagate(target, 'script');
        return;
      }
      const wrapped = boxedValue instanceof WrappedValue;
      let stored = wrapped ? (WrappedValue.unwrap(boxedValue) as U) : (boxedValue as U);
      if (this._valueConverter && typeof stored === 'string') {
        stored = this._valueConverter.call(target, stored);
      }
      const hasOtherTier = this._cssKey in target || this._inheritedKey in target;
      if (hasOtherTier) {
        setSymbolSlot(target, this._localKey, stored);
      }
      target._hasInheritedProps = true;
      this._commitValue(target, wrapped ? boxedValue : stored, 'script');
      if (!hasOtherTier && !(this.key in target)) {
        setSymbolSlot(target, this._localKey, stored);
      }
      this._propagateChildren(target);
      return;
    }

    // origin === 'inherited'
    const hasLocal = this.isLocalValueSet(target);
    if (reset) {
      if (this._inheritedKey in target) {
        deleteSymbolSlot(target, this._inheritedKey);
      }
    } else {
      if (hasLocal && !(this._localKey in target)) {
        setSymbolSlot(target, this._localKey, target[this.key]);
      }
      setSymbolSlot(target, this._inheritedKey, boxedValue);
      target._hasInheritedProps = true;
      target._hasInheritedFromParent = true;
    }
    if (!hasLocal && !(this._cssKey in target)) {
      this._resolveEffectiveAndPropagate(target, 'inherited');
    }
  }

  override register(cls: { prototype: T }): void {
    super.register(cls);
    recordInheritedProperty(cls.prototype, this);
  }
}
