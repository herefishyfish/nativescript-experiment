/**
 * Base `Property<T, U>` descriptor implementing symbol-backed storage,
 * value conversion, native setter synchronization, and change notification.
 */

import {
  WrappedValue,
  type PropertyChangeData,
  type PropertyChangeOrigin,
} from '../observable.js';
import {
  getCurrentStyleWriteOrigin,
  recordRegisteredProperty,
  registerKnownSourceKey,
  runPropertyLayoutWrite,
} from './registry.js';
import {
  asInternalHost,
  deleteSymbolSlot,
  hasNativeBacking,
  isResetValue,
  setSymbolSlot,
  trackSetNativeProp,
  untrackSetNativeProp,
  type PropertyHost,
  type PropertyOptions,
  type UnsetValue,
} from './types.js';

export class Property<T extends PropertyHost, U> {
  readonly name: string;
  readonly key: symbol;
  readonly sourceKey: symbol;
  readonly getDefault: symbol;
  readonly setNative: symbol;
  readonly defaultValueKey: symbol;
  readonly defaultValue: U;
  readonly isStyleProperty: boolean = false;

  protected registered = false;
  protected _affectsLayout: boolean;
  protected _trackExplicitDefault: boolean;
  protected _equalityComparer?: ((x: U, y: U) => boolean) | undefined;
  protected _valueChanged?: ((target: T, oldValue: U, newValue: U) => void) | undefined;
  protected _valueConverter?: ((value: string) => U) | undefined;
  protected readonly _changeEventName: string;

  constructor(options: PropertyOptions<T, U>) {
    this.name = options.name;
    this._changeEventName = `${options.name}Change`;
    this.key = Symbol(`${options.name}:propertyKey`);
    this.sourceKey = Symbol(`${options.name}:valueSource`);
    registerKnownSourceKey(this.sourceKey);
    this.getDefault = Symbol(`${options.name}:getDefault`);
    this.setNative = Symbol(`${options.name}:setNative`);
    this.defaultValueKey = Symbol(`${options.name}:nativeDefaultValue`);
    this.defaultValue = options.defaultValue as U;
    this._affectsLayout = options.affectsLayout ?? false;
    this._trackExplicitDefault = options.trackExplicitDefault ?? false;
    this._equalityComparer = options.equalityComparer;
    this._valueChanged = options.valueChanged;
    this._valueConverter = options.valueConverter;
  }

  get affectsLayout(): boolean {
    return this._affectsLayout;
  }

  overrideHandlers(options: Partial<PropertyOptions<T, U>>): void {
    if (options.equalityComparer !== undefined) {
      this._equalityComparer = options.equalityComparer;
    }
    if (options.affectsLayout !== undefined) {
      this._affectsLayout = options.affectsLayout;
    }
    if (options.valueChanged !== undefined) {
      const userValueChanged = options.valueChanged;
      if (this.isStyleProperty) {
        const isFontSubProp =
          this.name === 'fontFamily' ||
          this.name === 'fontSize' ||
          this.name === 'fontWeight' ||
          this.name === 'fontStyle';
        this._valueChanged = (target: T, oldValue: U, newValue: U) => {
          const viewLike = asInternalHost(target);
          const styleTarget = (viewLike._isViewBase && viewLike.style ? viewLike.style : target) as T;
          userValueChanged(styleTarget, oldValue, newValue);
          if (isFontSubProp && viewLike._isViewBase) {
            viewLike._syncFontInternal?.();
          }
        };
      } else {
        this._valueChanged = userValueChanged;
      }
    }
    if (options.valueConverter !== undefined) {
      const userValueConverter = options.valueConverter;
      this._valueConverter = this.isStyleProperty
        ? function (this: T, value: string): U {
            const viewLike = asInternalHost(this);
            const styleTarget = (viewLike._isViewBase && viewLike.style ? viewLike.style : this) as T;
            return userValueConverter.call(styleTarget, value);
          }
        : userValueConverter;
    }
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

  protected _getValue(target: T): U {
    return this.key in target ? (target[this.key] as U) : this.defaultValue;
  }

  protected _equals(a: U, b: U): boolean {
    return this._equalityComparer ? this._equalityComparer(a, b) : a === b;
  }

  protected _applyToNative(target: T, value: U, reset: boolean): void {
    // Pure Mason nodes (`_sabBackendId === 2 && !_sabHosted`) synchronize all CSS/style
    // properties through Rust `applyCssBlock` via `_onMasonStylePropChanged` instead of emitting
    // `BACKEND_STANDARD`-numbered `StandardLayoutF32Prop` / `StandardLayoutI32Prop` commands.
    if (this.isStyleProperty) {
      const targetMeta = asInternalHost(target);
      if (targetMeta._sabBackendId === 2 && !targetMeta._sabHosted && (targetMeta._sabNodeId ?? 0) !== 0) {
        return;
      }
    }

    const setNativeFn = target[this.setNative] as ((val: U) => void) | undefined;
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
        setNativeFn.call(target, this.defaultValue);
      }
      return;
    }

    const getDefaultFn = target[this.getDefault] as (() => U) | undefined;
    if (typeof getDefaultFn === 'function' && !(this.defaultValueKey in target)) {
      setSymbolSlot(target, this.defaultValueKey, getDefaultFn.call(target));
    }
    setNativeFn.call(target, value);
  }

  /** Called by `ViewBase` once native view creation completes to push set values to native. */
  _syncToNative(target: T, forceResetIfUnset = false): void {
    if (!this.isSet(target)) {
      if (forceResetIfUnset) {
        this._applyToNative(target, this.defaultValue, true);
      }
      return;
    }
    const value = this._getValue(target);
    this._applyToNative(target, value, false);
  }

  /** Internal entry point used by `ShorthandProperty` to apply sub-property updates. */
  _setFromShorthand(
    target: T,
    boxedValue: U | UnsetValue | WrappedValue,
    origin: PropertyChangeOrigin = 'script',
  ): void {
    this._setValue(target, boxedValue, origin);
  }

  protected _commitValue(
    target: T,
    boxedValue: U | UnsetValue | WrappedValue,
    origin: PropertyChangeOrigin = 'script',
  ): void {
    const reset = isResetValue(boxedValue);
    const wrapped = !reset && boxedValue instanceof WrappedValue;
    let value: U;

    if (reset) {
      value = this.defaultValue;
    } else {
      value = wrapped ? (WrappedValue.unwrap(boxedValue) as U) : (boxedValue as U);
      if (this._valueConverter && typeof value === 'string') {
        value = this._valueConverter.call(target, value);
      }
    }

    const wasSet = this.key in target;
    const oldValue = wasSet ? (target[this.key] as U) : this.defaultValue;
    const changed = !this._equals(oldValue, value);

    if (
      !wrapped &&
      !changed &&
      !(reset && wasSet) &&
      !(!reset && !wasSet && this._trackExplicitDefault)
    ) {
      return;
    }

    if (this._affectsLayout) {
      runPropertyLayoutWrite(target);
    }

    const hostInternal = this.isStyleProperty ? asInternalHost(target) : undefined;

    if (reset) {
      if (wasSet) {
        deleteSymbolSlot(target, this.key);
        untrackSetNativeProp(target, this);
      }
      if (this.sourceKey in target) {
        deleteSymbolSlot(target, this.sourceKey);
      }
      if (hostInternal) {
        const styleObj = hostInternal._style;
        if (styleObj && styleObj !== target && this.sourceKey in styleObj) {
          deleteSymbolSlot(styleObj, this.sourceKey);
        }
      }
    } else {
      setSymbolSlot(target, this.key, value);
      const sourceCode =
        origin === 'inherited' ? 1 : origin === 'css' ? 2 : origin === 'animation' ? 4 : 3;
      setSymbolSlot(target, this.sourceKey, sourceCode);
      if (hostInternal) {
        const styleObj = hostInternal._style;
        if (styleObj && styleObj !== target) {
          setSymbolSlot(styleObj, this.sourceKey, sourceCode);
        }
      }
      if (!wasSet && typeof target[this.setNative] === 'function') {
        trackSetNativeProp(target, this);
      }
    }

    if (this._valueChanged) {
      this._valueChanged(target, oldValue, value);
    }

    this._applyToNative(target, value, reset);

    if (hostInternal) {
      const styleHook = hostInternal._onStylePropChanged ?? hostInternal._onMasonStylePropChanged;
      if (styleHook !== undefined) {
        styleHook.call(target, this.name);
      }
    }

    const eventName = this._changeEventName;
    if (target.hasListeners(eventName)) {
      target.notify<PropertyChangeData>({
        object: target,
        eventName,
        propertyName: this.name,
        value,
        oldValue,
        origin,
      });
    }
    if (hostInternal) {
      const styleObj = hostInternal._style;
      if (
        styleObj &&
        styleObj !== target &&
        !styleObj._isForwardingFromStyle &&
        styleObj.hasListeners(eventName)
      ) {
        styleObj.notify<PropertyChangeData>({
          object: styleObj,
          eventName,
          propertyName: this.name,
          value,
          oldValue,
          origin,
        });
      }
    }
  }

  protected _setValue(
    target: T,
    boxedValue: U | UnsetValue | WrappedValue,
    origin: PropertyChangeOrigin = 'script',
  ): void {
    this._commitValue(target, boxedValue, origin);
  }

  /**
   * Dispatch hook invoked by the prototype setter installed in `register()`.
   * Overridden by `CssProperty` to route `origin === 'css'` to `setCssValue()`
   * without importing `CssProperty` from this base module.
   */
  protected _setFromSetter(
    target: T,
    value: U | UnsetValue | WrappedValue,
    origin: PropertyChangeOrigin,
  ): void {
    this._setValue(target, value, origin);
  }

  nativeValueChange(owner: T, value: U): void {
    const wasSet = this.key in owner;
    const oldValue = wasSet ? (owner[this.key] as U) : this.defaultValue;
    if (this._equals(oldValue, value)) {
      return;
    }

    setSymbolSlot(owner, this.key, value);
    if (!wasSet && typeof owner[this.setNative] === 'function') {
      trackSetNativeProp(owner, this);
    }
    if (hasNativeBacking(owner) && !(this.defaultValueKey in owner)) {
      const getDefaultFn = owner[this.getDefault] as (() => U) | undefined;
      if (typeof getDefaultFn === 'function') {
        setSymbolSlot(owner, this.defaultValueKey, getDefaultFn.call(owner));
      }
    }

    if (this._valueChanged) {
      this._valueChanged(owner, oldValue, value);
    }

    const eventName = this._changeEventName;
    if (owner.hasListeners(eventName)) {
      owner.notify<PropertyChangeData>({
        object: owner,
        eventName,
        propertyName: this.name,
        value,
        oldValue,
        origin: 'native',
      });
    }

    if (this._affectsLayout) {
      runPropertyLayoutWrite(owner);
    }
  }

  register(cls: { prototype: T }): void {
    if (this.registered) {
      throw new Error(`Property "${this.name}" is already registered.`);
    }
    this.registered = true;
    const property = this;

    const descriptor: PropertyDescriptor = {
      configurable: true,
      enumerable: true,
      get(this: T): U {
        return property._getValue(this);
      },
      set(this: T, value: U | UnsetValue): void {
        property._setFromSetter(this, value, getCurrentStyleWriteOrigin());
      },
    };

    Object.defineProperty(cls.prototype, this.name, descriptor);

    recordRegisteredProperty(cls.prototype, this, descriptor);
  }
}
