/**
 * Legacy `@nativescript/core` property descriptor system:
 * `Property`, `CssProperty`, `CoercibleProperty`, `InheritedProperty`,
 * `InheritedCssProperty`, `ShorthandProperty`, `booleanConverter`,
 * and `[prop.setNative]` / `[prop.getDefault]` symbol hooks.
 */

import {
  Observable,
  WrappedValue,
  type PropertyChangeData,
  type PropertyChangeOrigin,
} from './observable.js';

export const unsetValue: unique symbol = Symbol('ns:unsetValue');
export type UnsetValue = typeof unsetValue;

export interface PropertyHost extends Observable {
  nativeViewProtected?: unknown;
  parent?: PropertyHost | null | undefined;
  _suspendNativeUpdatesCount: number;
  _suspendedUpdates: Record<string, PropertyDescriptorLike> | null;
  requestLayout(): void;
  eachChild(callback: (child: PropertyHost) => boolean): void;
  [key: symbol]: any;
}

export interface PropertyDescriptorLike {
  readonly name: string;
  readonly key: symbol;
  isSet(instance: any): boolean;
  _syncToNative(target: any, forceResetIfUnset?: boolean): void;
}

export interface InheritedPropertyDescriptorLike {
  readonly key: symbol;
  propagateToChild(parent: any, child: any): void;
}

export interface PropertyOptions<T extends PropertyHost, U> {
  name: string;
  defaultValue?: U | undefined;
  affectsLayout?: boolean | undefined;
  equalityComparer?: ((x: U, y: U) => boolean) | undefined;
  valueChanged?: ((target: T, oldValue: U, newValue: U) => void) | undefined;
  valueConverter?: ((value: string) => U) | undefined;
}

export interface CoerciblePropertyOptions<T extends PropertyHost, U>
  extends PropertyOptions<T, U> {
  coerceValue: (target: T, value: U) => U;
}

export interface CssPropertyOptions<T extends PropertyHost, U>
  extends PropertyOptions<T, U> {
  cssName: string;
}

export interface InheritedPropertyOptions<T extends PropertyHost, U>
  extends PropertyOptions<T, U> {}

export interface InheritedCssPropertyOptions<T extends PropertyHost, U>
  extends CssPropertyOptions<T, U> {}

export interface ShorthandPropertyOptions<T extends PropertyHost, U> {
  readonly name: string;
  readonly cssName: string;
  readonly converter: (
    this: T,
    value: string | U,
  ) => ReadonlyArray<readonly [Property<any, any>, any]>;
  readonly getter: (this: T) => U;
  readonly subProperties?: readonly Property<any, any>[] | undefined;
}

export function booleanConverter(value: string | boolean): boolean {
  if (typeof value === 'boolean') {
    return value;
  }
  const normalized = value.trim().toLowerCase();
  if (normalized === 'true') {
    return true;
  }
  if (normalized === 'false') {
    return false;
  }
  throw new Error(`Property value "${value}" cannot be converted to boolean.`);
}

const REGISTERED_PROPERTIES = Symbol('ns:registeredProperties');
const INHERITED_PROPERTIES = Symbol('ns:inheritedProperties');

function recordRegisteredProperty(proto: object, prop: PropertyDescriptorLike): void {
  const host = proto as Record<symbol, PropertyDescriptorLike[] | undefined>;
  const existing = Object.prototype.hasOwnProperty.call(proto, REGISTERED_PROPERTIES)
    ? host[REGISTERED_PROPERTIES]!
    : (host[REGISTERED_PROPERTIES] = []);
  existing.push(prop);
}

function recordInheritedProperty(proto: object, prop: InheritedPropertyDescriptorLike): void {
  const host = proto as Record<symbol, InheritedPropertyDescriptorLike[] | undefined>;
  const existing = Object.prototype.hasOwnProperty.call(proto, INHERITED_PROPERTIES)
    ? host[INHERITED_PROPERTIES]!
    : (host[INHERITED_PROPERTIES] = []);
  existing.push(prop);
}

/** Collect all `Property` / `ShorthandProperty` descriptors registered along an instance's prototype chain. */
export function getRegisteredProperties(instance: object): PropertyDescriptorLike[] {
  const collected: PropertyDescriptorLike[] = [];
  const seen = new Set<symbol>();
  let proto: object | null = Object.getPrototypeOf(instance);
  while (proto && proto !== Object.prototype) {
    if (Object.prototype.hasOwnProperty.call(proto, REGISTERED_PROPERTIES)) {
      const props = (proto as Record<symbol, PropertyDescriptorLike[]>)[REGISTERED_PROPERTIES]!;
      for (const prop of props) {
        if (!seen.has(prop.key)) {
          seen.add(prop.key);
          collected.push(prop);
        }
      }
    }
    proto = Object.getPrototypeOf(proto);
  }
  return collected;
}

/** Collect all `InheritedProperty` and `InheritedCssProperty` descriptors registered along an instance's prototype chain. */
export function getInheritedProperties(instance: object): InheritedPropertyDescriptorLike[] {
  const collected: InheritedPropertyDescriptorLike[] = [];
  const seen = new Set<symbol>();
  let proto: object | null = Object.getPrototypeOf(instance);
  while (proto && proto !== Object.prototype) {
    if (Object.prototype.hasOwnProperty.call(proto, INHERITED_PROPERTIES)) {
      const props = (proto as Record<symbol, InheritedPropertyDescriptorLike[]>)[
        INHERITED_PROPERTIES
      ]!;
      for (const prop of props) {
        if (!seen.has(prop.key)) {
          seen.add(prop.key);
          collected.push(prop);
        }
      }
    }
    proto = Object.getPrototypeOf(proto);
  }
  return collected;
}

function isResetValue(value: unknown): boolean {
  return value === unsetValue || value === undefined;
}

function setSymbolSlot(target: PropertyHost, key: symbol, value: unknown): void {
  target[key] = value;
}

function deleteSymbolSlot(target: PropertyHost, key: symbol): void {
  delete target[key];
}

export class Property<T extends PropertyHost, U> {
  readonly name: string;
  readonly key: symbol;
  readonly getDefault: symbol;
  readonly setNative: symbol;
  readonly defaultValueKey: symbol;
  readonly defaultValue: U;
  readonly isStyleProperty: boolean = false;

  protected registered = false;
  protected _affectsLayout: boolean;
  protected _equalityComparer?: ((x: U, y: U) => boolean) | undefined;
  protected _valueChanged?: ((target: T, oldValue: U, newValue: U) => void) | undefined;
  protected _valueConverter?: ((value: string) => U) | undefined;

  constructor(options: PropertyOptions<T, U>) {
    this.name = options.name;
    this.key = Symbol(`${options.name}:propertyKey`);
    this.getDefault = Symbol(`${options.name}:getDefault`);
    this.setNative = Symbol(`${options.name}:setNative`);
    this.defaultValueKey = Symbol(`${options.name}:nativeDefaultValue`);
    this.defaultValue = options.defaultValue as U;
    this._affectsLayout = options.affectsLayout ?? false;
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
      this._valueChanged = options.valueChanged;
    }
    if (options.valueConverter !== undefined) {
      this._valueConverter = options.valueConverter;
    }
  }

  isSet(instance: T): boolean {
    return this.key in instance;
  }

  protected _getValue(target: T): U {
    return this.key in target ? (target[this.key] as U) : this.defaultValue;
  }

  protected _equals(a: U, b: U): boolean {
    return this._equalityComparer ? this._equalityComparer(a, b) : a === b;
  }

  protected _applyToNative(target: T, value: U, reset: boolean): void {
    const setNativeFn = target[this.setNative] as ((val: U) => void) | undefined;
    if (typeof setNativeFn !== 'function') {
      return;
    }

    if (target._suspendNativeUpdatesCount > 0) {
      if (target._suspendedUpdates) {
        target._suspendedUpdates[this.name] = this;
      }
      return;
    }

    if (target.nativeViewProtected === undefined) {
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

    if (!(this.defaultValueKey in target)) {
      const getDefaultFn = target[this.getDefault] as (() => U) | undefined;
      setSymbolSlot(
        target,
        this.defaultValueKey,
        typeof getDefaultFn === 'function' ? getDefaultFn.call(target) : this.defaultValue,
      );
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
    boxedValue: U | UnsetValue,
    origin: PropertyChangeOrigin = 'script',
  ): void {
    this._setValue(target, boxedValue, origin);
  }

  protected _commitValue(
    target: T,
    boxedValue: U | UnsetValue,
    origin: PropertyChangeOrigin = 'script',
  ): void {
    const reset = isResetValue(boxedValue);
    const wrapped = !reset && boxedValue instanceof WrappedValue;
    let value: U;

    if (reset) {
      value = this.defaultValue;
    } else {
      value = wrapped ? (WrappedValue.unwrap(boxedValue as WrappedValue) as U) : (boxedValue as U);
      if (this._valueConverter && typeof value === 'string') {
        value = this._valueConverter.call(target, value);
      }
    }

    const oldValue = this._getValue(target);
    const changed = !this._equals(oldValue, value);

    if (!wrapped && !changed && !(reset && this.isSet(target))) {
      return;
    }

    if (this._affectsLayout) {
      target.requestLayout();
    }

    if (reset) {
      deleteSymbolSlot(target, this.key);
    } else {
      setSymbolSlot(target, this.key, value);
    }

    if (this._valueChanged) {
      this._valueChanged(target, oldValue, value);
    }

    this._applyToNative(target, value, reset);

    const eventName = `${this.name}Change`;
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
    if (this.isStyleProperty) {
      const styleObj = (
        target as unknown as {
          _style?: (Observable & { _isForwardingFromStyle?: boolean }) | undefined;
        }
      )._style;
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

  protected _setValue(target: T, boxedValue: U | UnsetValue, origin: PropertyChangeOrigin = 'script'): void {
    this._commitValue(target, boxedValue, origin);
  }

  nativeValueChange(owner: T, value: U): void {
    const oldValue = this._getValue(owner);
    if (this._equals(oldValue, value)) {
      return;
    }

    setSymbolSlot(owner, this.key, value);
    if (owner.nativeViewProtected !== undefined && !(this.defaultValueKey in owner)) {
      const getDefaultFn = owner[this.getDefault] as (() => U) | undefined;
      setSymbolSlot(
        owner,
        this.defaultValueKey,
        typeof getDefaultFn === 'function' ? getDefaultFn.call(owner) : this.defaultValue,
      );
    }

    if (this._valueChanged) {
      this._valueChanged(owner, oldValue, value);
    }

    const eventName = `${this.name}Change`;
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
      owner.requestLayout();
    }
  }

  register(cls: { prototype: T }): void {
    if (this.registered) {
      throw new Error(`Property "${this.name}" is already registered.`);
    }
    this.registered = true;
    const property = this;

    Object.defineProperty(cls.prototype, this.name, {
      configurable: true,
      enumerable: true,
      get(this: T): U {
        return property._getValue(this);
      },
      set(this: T, value: U | UnsetValue): void {
        property._setValue(this, value, 'script');
      },
    });

    recordRegisteredProperty(cls.prototype, this);
  }
}

export class CoercibleProperty<T extends PropertyHost, U> extends Property<T, U> {
  readonly coerceKey: symbol;
  private readonly _coerceCallback: (target: T, value: U) => U;

  constructor(options: CoerciblePropertyOptions<T, U>) {
    super(options);
    this.coerceKey = Symbol(`${options.name}:coerceKey`);
    this._coerceCallback = options.coerceValue;
  }

  protected override _setValue(
    target: T,
    boxedValue: U | UnsetValue,
    origin: PropertyChangeOrigin = 'script',
  ): void {
    const reset = isResetValue(boxedValue);
    const wrapped = !reset && boxedValue instanceof WrappedValue;
    let rawValue: U;

    if (reset) {
      deleteSymbolSlot(target, this.coerceKey);
      rawValue = this.defaultValue;
    } else {
      rawValue = wrapped ? (WrappedValue.unwrap(boxedValue as WrappedValue) as U) : (boxedValue as U);
      if (this._valueConverter && typeof rawValue === 'string') {
        rawValue = this._valueConverter.call(target, rawValue);
      }
      setSymbolSlot(target, this.coerceKey, rawValue);
    }

    const coerced = reset ? this.defaultValue : this._coerceCallback(target, rawValue);
    const forwarded = wrapped ? (WrappedValue.wrap(coerced) as unknown as U) : coerced;
    super._setValue(target, reset ? unsetValue : forwarded, origin);
  }

  /** Re-run coercion against the last uncoerced value (e.g. when a dependent bound changed). */
  coerce(target: T): void {
    const rawValue =
      this.coerceKey in target ? (target[this.coerceKey] as U) : this.defaultValue;
    const coerced = this._coerceCallback(target, rawValue);
    super._setValue(target, coerced, 'script');
  }
}

export class CssProperty<T extends PropertyHost, U> extends Property<T, U> {
  readonly cssName: string;
  override readonly isStyleProperty: boolean = true;

  protected readonly _cssKey: symbol;
  protected readonly _localKey: symbol;

  constructor(options: CssPropertyOptions<T, U>) {
    super(options);
    this.cssName = options.cssName;
    this._cssKey = Symbol(`${options.name}:cssValue`);
    this._localKey = Symbol(`${options.name}:localValue`);
  }

  isLocalValueSet(target: T): boolean {
    return this._localKey in target;
  }

  isCssValueSet(target: T): boolean {
    return this._cssKey in target;
  }

  /** Apply a CSS-originated value (yields to any explicit local script value). */
  setCssValue(target: T, value: U | UnsetValue): void {
    const reset = isResetValue(value);
    if (reset) {
      deleteSymbolSlot(target, this._cssKey);
    } else {
      let converted = value as U;
      if (this._valueConverter && typeof converted === 'string') {
        converted = this._valueConverter.call(target, converted);
      }
      setSymbolSlot(target, this._cssKey, converted);
    }

    // Local script value takes precedence over CSS value
    if (this._localKey in target) {
      return;
    }
    super._setValue(target, reset ? unsetValue : (target[this._cssKey] as U), 'css');
  }

  protected override _setValue(
    target: T,
    boxedValue: U | UnsetValue,
    origin: PropertyChangeOrigin = 'script',
  ): void {
    const reset = isResetValue(boxedValue);
    if (origin === 'script') {
      if (reset) {
        deleteSymbolSlot(target, this._localKey);
        if (this._cssKey in target) {
          super._setValue(target, target[this._cssKey] as U, 'css');
          return;
        }
      } else {
        setSymbolSlot(target, this._localKey, boxedValue);
      }
    }
    super._setValue(target, boxedValue, origin);
  }

  override register(cls: { prototype: T }): void {
    super.register(cls);
    if (this.cssName && this.cssName !== this.name) {
      const descriptor = Object.getOwnPropertyDescriptor(cls.prototype, this.name);
      if (descriptor) {
        Object.defineProperty(cls.prototype, this.cssName, descriptor);
      }
    }
  }
}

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
      super._setValue(child, parentVal, 'inherited');
    } else if (this.isSet(child)) {
      super._setValue(child, unsetValue, 'inherited');
    }
    child.eachChild((grandChild) => {
      this.propagateToChild(child, grandChild as T);
      return true;
    });
  }

  protected override _setValue(
    target: T,
    boxedValue: U | UnsetValue,
    origin: PropertyChangeOrigin = 'script',
  ): void {
    const reset = isResetValue(boxedValue);
    if (origin === 'script') {
      if (reset) {
        deleteSymbolSlot(target, this._localKey);
      } else {
        setSymbolSlot(target, this._localKey, true);
      }
    }
    super._setValue(target, boxedValue, origin);

    target.eachChild((child) => {
      this.propagateToChild(target, child as T);
      return true;
    });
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
  protected readonly _inheritedKey: symbol;

  constructor(options: InheritedCssPropertyOptions<T, U>) {
    super(options);
    this._inheritedKey = Symbol(`${options.name}:inheritedCssValue`);
  }

  private _propagateChildren(parent: T): void {
    parent.eachChild((child) => {
      this.propagateToChild(parent, child as T);
      return true;
    });
  }

  private _resolveEffectiveAndPropagate(target: T, fallbackOrigin: PropertyChangeOrigin): void {
    if (this._localKey in target) {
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

  /** Propagate a parent's effective value into a child (always updating inherited cache). */
  propagateToChild(parent: T, child: T): void {
    if (this.isSet(parent)) {
      setSymbolSlot(child, this._inheritedKey, this._getValue(parent));
    } else {
      deleteSymbolSlot(child, this._inheritedKey);
    }

    // Local or CSS overrides on child block inherited value from taking effect
    if (this._localKey in child || this._cssKey in child) {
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
    if (reset) {
      deleteSymbolSlot(target, this._cssKey);
    } else {
      let converted = value as U;
      if (this._valueConverter && typeof converted === 'string') {
        converted = this._valueConverter.call(target, converted);
      }
      setSymbolSlot(target, this._cssKey, converted);
    }

    // Local value takes precedence over CSS value
    if (this._localKey in target) {
      return;
    }
    this._resolveEffectiveAndPropagate(target, 'css');
  }

  protected override _setValue(
    target: T,
    boxedValue: U | UnsetValue,
    origin: PropertyChangeOrigin = 'script',
  ): void {
    if (origin === 'css') {
      this.setCssValue(target, boxedValue);
      return;
    }

    const reset = isResetValue(boxedValue);
    if (origin === 'script') {
      if (reset) {
        deleteSymbolSlot(target, this._localKey);
        this._resolveEffectiveAndPropagate(target, 'script');
        return;
      }
      const wrapped = boxedValue instanceof WrappedValue;
      let stored = wrapped ? (WrappedValue.unwrap(boxedValue as WrappedValue) as U) : (boxedValue as U);
      if (this._valueConverter && typeof stored === 'string') {
        stored = this._valueConverter.call(target, stored);
      }
      setSymbolSlot(target, this._localKey, stored);
      this._commitValue(target, wrapped ? boxedValue : stored, 'script');
      this._propagateChildren(target);
      return;
    }

    // origin === 'inherited'
    if (reset) {
      deleteSymbolSlot(target, this._inheritedKey);
    } else {
      setSymbolSlot(target, this._inheritedKey, boxedValue);
    }
    if (!(this._localKey in target) && !(this._cssKey in target)) {
      this._resolveEffectiveAndPropagate(target, 'inherited');
    }
  }

  override register(cls: { prototype: T }): void {
    super.register(cls);
    recordInheritedProperty(cls.prototype, this);
  }
}

/**
 * Legacy `@nativescript/core` `ShorthandProperty`: splits a composite shorthand value
 * (e.g. `margin: "10 20"`, `borderWidth: "1 2 3 4"`, `font: ...`) into constituent
 * sub-properties via `converter`, synthesizes reads via `getter`, and supports
 * CSS precedence (`setCssValue`) as well as optional `[prop.setNative]` hooks.
 */
export class ShorthandProperty<T extends PropertyHost, U> implements PropertyDescriptorLike {
  readonly name: string;
  readonly cssName: string;
  readonly key: symbol;
  readonly getDefault: symbol;
  readonly setNative: symbol;
  readonly defaultValueKey: symbol;
  readonly isStyleProperty = true;

  private registered = false;
  private readonly _converter: (
    this: T,
    value: string | U,
  ) => ReadonlyArray<readonly [Property<any, any>, any]>;
  private readonly _getter: (this: T) => U;
  private readonly _subProperties: Set<Property<any, any>>;

  constructor(options: ShorthandPropertyOptions<T, U>) {
    this.name = options.name;
    this.cssName = options.cssName;
    this.key = Symbol(`${options.name}:shorthandKey`);
    this.getDefault = Symbol(`${options.name}:getDefault`);
    this.setNative = Symbol(`${options.name}:setNative`);
    this.defaultValueKey = Symbol(`${options.name}:nativeDefaultValue`);
    this._converter = options.converter;
    this._getter = options.getter;
    this._subProperties = new Set(options.subProperties ?? []);
  }

  isSet(instance: T): boolean {
    return this.key in instance;
  }

  private _applyToNative(target: T, value: U | UnsetValue, reset: boolean): void {
    const setNativeFn = target[this.setNative] as ((val: U | UnsetValue) => void) | undefined;
    if (typeof setNativeFn !== 'function') {
      return;
    }

    if (target._suspendNativeUpdatesCount > 0) {
      if (target._suspendedUpdates) {
        target._suspendedUpdates[this.name] = this;
      }
      return;
    }

    if (target.nativeViewProtected === undefined) {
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

    if (!(this.defaultValueKey in target)) {
      const getDefaultFn = target[this.getDefault] as (() => U) | undefined;
      setSymbolSlot(
        target,
        this.defaultValueKey,
        typeof getDefaultFn === 'function' ? getDefaultFn.call(target) : this._getter.call(target),
      );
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
    const batchHost = target as unknown as {
      _suspendNativeUpdates?: () => void;
      _resumeNativeUpdates?: (syncAll?: boolean) => void;
    };
    const canBatch =
      typeof batchHost._suspendNativeUpdates === 'function' &&
      typeof batchHost._resumeNativeUpdates === 'function';
    if (canBatch) {
      batchHost._suspendNativeUpdates!();
    }
    try {
      const reset = isResetValue(rawValue);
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
          deleteSymbolSlot(target, this.key);
          this._applyToNative(target, unsetValue, true);
        } else {
          const synthesized = this._getter.call(target);
          setSymbolSlot(target, this.key, synthesized);
          this._applyToNative(target, synthesized, false);
        }
        return;
      }

      const pairs = this._converter.call(target, rawValue as string | U);
      for (const [subProp, subVal] of pairs) {
        this._subProperties.add(subProp);
        if (origin === 'css' && subProp instanceof CssProperty) {
          subProp.setCssValue(target, subVal);
        } else {
          subProp._setFromShorthand(target, subVal, origin);
        }
      }

      const synthesized = this._getter.call(target);
      setSymbolSlot(target, this.key, synthesized);
      this._applyToNative(target, synthesized, false);
    } finally {
      if (canBatch) {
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
        property._apply(this, value, 'script');
      },
    };

    Object.defineProperty(cls.prototype, this.name, descriptor);
    if (this.cssName && this.cssName !== this.name) {
      Object.defineProperty(cls.prototype, this.cssName, descriptor);
    }

    recordRegisteredProperty(cls.prototype, this);
  }
}
