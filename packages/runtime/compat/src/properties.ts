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
  /** Fast O(1) native backing presence flag (avoids triggering lazy SAB `nativeViewProtected` getters). */
  _hasNativeView?: boolean | undefined;
  parent?: PropertyHost | null | undefined;
  _suspendNativeUpdatesCount: number;
  _suspendedUpdates: Record<string, PropertyDescriptorLike> | null;
  _recordSuspendedUpdate?: (prop: PropertyDescriptorLike) => void;
  _setNativeProps?: PropertyDescriptorLike[] | undefined;
  _hasInheritedProps?: boolean | undefined;
  _hasInheritedFromParent?: boolean | undefined;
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
  /**
   * When true, explicitly assigning `defaultValue` (e.g. CSS `top: 0; left: 0;`)
   * still marks the property as set (`isSet(target) === true`) so CSS engines can
   * distinguish explicit `0` from unset/`auto`.
   */
  trackExplicitDefault?: boolean | undefined;
}

export interface CoerciblePropertyOptions<T extends PropertyHost, U>
  extends PropertyOptions<T, U> {
  coerceValue: (target: T, value: U) => U;
  cssName?: string | undefined;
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
  /** Optional zero-allocation fast path for applying common shorthand values directly to sub-properties. */
  readonly fastApply?:
    | ((target: T, value: string | U, origin: PropertyChangeOrigin) => boolean)
    | undefined;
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

// Store per-prototype property registries in WeakMaps rather than prototype Symbols so
// third-party mixin helpers (e.g. `@nativescript-community/ui-core`'s `applyMixins`, which
// wraps every own Symbol property on base prototypes as a function) never clobber metadata.
const registeredPropsByProto = new WeakMap<object, PropertyDescriptorLike[]>();
const registeredDescsByProto = new WeakMap<object, Map<string, PropertyDescriptor>>();
const inheritedPropsByProto = new WeakMap<object, InheritedPropertyDescriptorLike[]>();
const registeredStyleProperties: PropertyDescriptorLike[] = [];
const knownSourceKeys = new Set<symbol>();

/** @internal Copy any tracked `ValueSource` symbol slots from an owner view onto its newly-created `Style`. */
export function _syncOwnerSourceKeysToStyle(owner: PropertyHost | null | undefined, style: PropertyHost): void {
  if (!owner || owner === style) return;
  const syms = Object.getOwnPropertySymbols(owner);
  for (let i = 0; i < syms.length; i++) {
    const sym = syms[i]!;
    if (knownSourceKeys.has(sym) && !(sym in style)) {
      style[sym] = owner[sym];
    }
  }
}

let registeredPropsVersion = 0;
let inheritedPropsVersion = 0;
let currentStyleWriteOrigin: PropertyChangeOrigin = 'script';

/** Monotonic counter incremented whenever a property is registered on any prototype. */
export function getRegisteredPropsVersion(): number {
  return registeredPropsVersion;
}

/**
 * Temporarily set the property write origin used by registered `Property` / `CssProperty` /
 * `ShorthandProperty` setters (e.g. when `css-tree` dispatches through a `Style.prototype`
 * wrapper installed by a plugin such as MasonKit's `registerAlongsideCore`).
 */
export function runWithPropertyOrigin<R>(origin: PropertyChangeOrigin, fn: () => R): R {
  const prev = currentStyleWriteOrigin;
  currentStyleWriteOrigin = origin;
  try {
    return fn();
  } finally {
    currentStyleWriteOrigin = prev;
  }
}
let propertyAffectsLayoutDepth = 0;

/** True while a `Property` / `CssProperty` with `affectsLayout: true` is dispatching `requestLayout()`. */
export function isInsidePropertyLayoutWrite(): boolean {
  return propertyAffectsLayoutDepth > 0;
}
const registeredPropsCache = new WeakMap<
  object,
  { version: number; props: PropertyDescriptorLike[] }
>();
const registeredDescCache = new WeakMap<
  object,
  { version: number; map: Map<string, PropertyDescriptor> }
>();
const inheritedPropsCache = new WeakMap<
  object,
  { version: number; props: InheritedPropertyDescriptorLike[] }
>();

function recordRegisteredProperty(
  proto: object,
  prop: PropertyDescriptorLike,
  descriptor?: PropertyDescriptor,
  extraName?: string,
): void {
  let existing = registeredPropsByProto.get(proto);
  if (existing === undefined) {
    existing = [];
    registeredPropsByProto.set(proto, existing);
  }
  existing.push(prop);
  if (descriptor) {
    let descMap = registeredDescsByProto.get(proto);
    if (descMap === undefined) {
      descMap = new Map();
      registeredDescsByProto.set(proto, descMap);
    }
    descMap.set(prop.name, descriptor);
    if (extraName && extraName !== prop.name) {
      descMap.set(extraName, descriptor);
    }
  }
  registeredPropsVersion++;
}

/**
 * Look up the `PropertyDescriptor` originally installed by `Property.register` or
 * `ShorthandProperty.register` along an instance's prototype chain, bypassing any
 * subclass `@cssProperty` wrapper that forwards back to `this.style`.
 */
export function getRegisteredPropertyDescriptor(
  instance: object,
  propName: string,
): PropertyDescriptor | undefined {
  const startProto = Object.getPrototypeOf(instance) as object | null;
  if (startProto === null || startProto === Object.prototype) {
    return undefined;
  }
  let cached = registeredDescCache.get(startProto);
  if (cached === undefined || cached.version !== registeredPropsVersion) {
    const map = new Map<string, PropertyDescriptor>();
    let proto: object | null = startProto;
    while (proto && proto !== Object.prototype) {
      const descMap = registeredDescsByProto.get(proto);
      if (descMap !== undefined) {
        for (const [k, v] of descMap) {
          if (!map.has(k)) {
            map.set(k, v);
          }
        }
      }
      proto = Object.getPrototypeOf(proto);
    }
    cached = { version: registeredPropsVersion, map };
    registeredDescCache.set(startProto, cached);
  }
  return cached.map.get(propName);
}

function recordInheritedProperty(proto: object, prop: InheritedPropertyDescriptorLike): void {
  let existing = inheritedPropsByProto.get(proto);
  if (existing === undefined) {
    existing = [];
    inheritedPropsByProto.set(proto, existing);
  }
  existing.push(prop);
  inheritedPropsVersion++;
}

/** Collect all `Property` / `ShorthandProperty` descriptors registered along an instance's prototype chain. */
export function getRegisteredProperties(instance: object): PropertyDescriptorLike[] {
  const startProto = Object.getPrototypeOf(instance) as object | null;
  if (startProto === null || startProto === Object.prototype) {
    return [];
  }
  const cached = registeredPropsCache.get(startProto);
  if (cached !== undefined && cached.version === registeredPropsVersion) {
    return cached.props;
  }
  const collected: PropertyDescriptorLike[] = [];
  const seen = new Set<symbol>();
  let proto: object | null = startProto;
  while (proto && proto !== Object.prototype) {
    const props = registeredPropsByProto.get(proto);
    if (props !== undefined) {
      for (let i = 0; i < props.length; i++) {
        const prop = props[i]!;
        if (!seen.has(prop.key)) {
          seen.add(prop.key);
          collected.push(prop);
        }
      }
    }
    proto = Object.getPrototypeOf(proto);
  }
  registeredPropsCache.set(startProto, { version: registeredPropsVersion, props: collected });
  return collected;
}

/** Collect all `InheritedProperty` and `InheritedCssProperty` descriptors registered along an instance's prototype chain. */
export function getInheritedProperties(instance: object): InheritedPropertyDescriptorLike[] {
  const startProto = Object.getPrototypeOf(instance) as object | null;
  if (startProto === null || startProto === Object.prototype) {
    return [];
  }
  const cached = inheritedPropsCache.get(startProto);
  if (cached !== undefined && cached.version === inheritedPropsVersion) {
    return cached.props;
  }
  const collected: InheritedPropertyDescriptorLike[] = [];
  const seen = new Set<symbol>();
  let proto: object | null = startProto;
  while (proto && proto !== Object.prototype) {
    const props = inheritedPropsByProto.get(proto);
    if (props !== undefined) {
      for (let i = 0; i < props.length; i++) {
        const prop = props[i]!;
        if (!seen.has(prop.key)) {
          seen.add(prop.key);
          collected.push(prop);
        }
      }
    }
    proto = Object.getPrototypeOf(proto);
  }
  inheritedPropsCache.set(startProto, { version: inheritedPropsVersion, props: collected });
  return collected;
}

function trackSetNativeProp(target: PropertyHost, prop: PropertyDescriptorLike): void {
  const list = target._setNativeProps;
  if (list === undefined) {
    target._setNativeProps = [prop];
  } else {
    list.push(prop);
  }
}

function untrackSetNativeProp(target: PropertyHost, prop: PropertyDescriptorLike): void {
  const list = target._setNativeProps;
  if (list === undefined) {
    return;
  }
  const idx = list.indexOf(prop);
  if (idx !== -1) {
    const last = list.length - 1;
    if (idx !== last) {
      list[idx] = list[last]!;
    }
    list.pop();
  }
}

function forEachChildFast<T extends PropertyHost>(
  parent: T,
  prop: InheritedPropertyDescriptorLike,
): void {
  if (!parent || typeof parent.eachChild !== 'function') {
    return;
  }
  if ((parent.eachChild as { _usesChildrenArray?: boolean })._usesChildrenArray === true) {
    const children = (parent as unknown as { _children?: readonly T[] })._children;
    if (children !== undefined) {
      const len = children.length;
      for (let i = 0; i < len; i++) {
        const child = children[i];
        if (child && typeof child.eachChild === 'function') {
          prop.propagateToChild(parent, child);
        }
      }
      return;
    }
  }
  parent.eachChild((child) => {
    if (child && typeof (child as T).eachChild === 'function') {
      prop.propagateToChild(parent, child as T);
    }
    return true;
  });
}

function isResetValue(value: unknown): boolean {
  return value === unsetValue || value === undefined;
}

function hasNativeBacking(target: PropertyHost): boolean {
  const flag = target._hasNativeView;
  return flag !== undefined ? flag : target.nativeViewProtected !== undefined;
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
    knownSourceKeys.add(this.sourceKey);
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
          const viewLike = target as unknown as {
            _isViewBase?: boolean;
            style?: T;
            _syncFontInternal?: () => void;
          };
          const styleTarget = viewLike._isViewBase && viewLike.style ? viewLike.style : target;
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
            const viewLike = this as unknown as { _isViewBase?: boolean; style?: T };
            const styleTarget = viewLike._isViewBase && viewLike.style ? viewLike.style : this;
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
      const styleLike = instance as unknown as {
        _isViewBase?: boolean;
        view?: PropertyHost;
      };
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
    // Pure Mason v2 nodes (`_sabBackendId === 2 && !_sabHosted`) synchronize all CSS/style
    // properties through Rust `applyCssBlock` via `_onMasonStylePropChanged` instead of emitting
    // `BACKEND_STANDARD`-numbered `StandardLayoutF32Prop` / `StandardLayoutI32Prop` commands.
    if (this.isStyleProperty) {
      const targetMeta = target as unknown as {
        _sabBackendId?: number;
        _sabHosted?: boolean;
        _sabNodeId?: number;
      };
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
      propertyAffectsLayoutDepth++;
      try {
        target.requestLayout();
      } finally {
        propertyAffectsLayoutDepth--;
      }
    }

    if (reset) {
      if (wasSet) {
        deleteSymbolSlot(target, this.key);
        untrackSetNativeProp(target, this);
      }
      if (this.sourceKey in target) {
        deleteSymbolSlot(target, this.sourceKey);
      }
      if (this.isStyleProperty) {
        const styleObj = (target as unknown as { _style?: PropertyHost | undefined })._style;
        if (styleObj && styleObj !== target && this.sourceKey in styleObj) {
          deleteSymbolSlot(styleObj, this.sourceKey);
        }
      }
    } else {
      setSymbolSlot(target, this.key, value);
      const sourceCode =
        origin === 'inherited' ? 1 : origin === 'css' ? 2 : origin === 'animation' ? 4 : 3;
      setSymbolSlot(target, this.sourceKey, sourceCode);
      if (this.isStyleProperty) {
        const styleObj = (target as unknown as { _style?: PropertyHost | undefined })._style;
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

    if (this.isStyleProperty) {
      const masonHook = (
        target as unknown as { _onMasonStylePropChanged?: (propName: string) => void }
      )._onMasonStylePropChanged;
      if (masonHook !== undefined) {
        masonHook.call(target, this.name);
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
      propertyAffectsLayoutDepth++;
      try {
        owner.requestLayout();
      } finally {
        propertyAffectsLayoutDepth--;
      }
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
        const origin = currentStyleWriteOrigin;
        if (origin === 'css' && property instanceof CssProperty) {
          property.setCssValue(this, value);
        } else {
          property._setValue(this, value, origin);
        }
      },
    };

    Object.defineProperty(cls.prototype, this.name, descriptor);

    recordRegisteredProperty(cls.prototype, this, descriptor);
  }
}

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
    boxedValue: U | UnsetValue,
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

  override register(cls: { prototype: T }): void {
    super.register(cls);
    if (this.cssName) {
      registeredStyleProperties.push(this);
      const descriptor = Object.getOwnPropertyDescriptor(cls.prototype, this.name);
      if (descriptor) {
        if (this.cssName !== this.name) {
          Object.defineProperty(cls.prototype, this.cssName, descriptor);
          registeredDescsByProto.get(cls.prototype)?.set(this.cssName, descriptor);
          registeredPropsVersion++;
        }
        if (this.cssLocalName && this.cssLocalName !== this.name && this.cssLocalName !== this.cssName) {
          Object.defineProperty(cls.prototype, this.cssLocalName, descriptor);
          registeredDescsByProto.get(cls.prototype)?.set(this.cssLocalName, descriptor);
          registeredPropsVersion++;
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

export class CssProperty<T extends PropertyHost, U> extends Property<T, U> {
  readonly cssName: string;
  readonly cssLocalName: string;
  readonly keyframe: string;
  override readonly isStyleProperty: boolean = true;

  protected readonly _cssKey: symbol;
  protected readonly _localKey: symbol;
  protected readonly _keyframeKey: symbol;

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

  protected override _setValue(
    target: T,
    boxedValue: U | UnsetValue,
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
    registeredStyleProperties.push(this);
    const descriptor = Object.getOwnPropertyDescriptor(cls.prototype, this.name);
    if (descriptor) {
      if (this.cssName && this.cssName !== this.name) {
        Object.defineProperty(cls.prototype, this.cssName, descriptor);
        registeredDescsByProto.get(cls.prototype)?.set(this.cssName, descriptor);
        registeredPropsVersion++;
      }
      if (this.cssLocalName && this.cssLocalName !== this.name && this.cssLocalName !== this.cssName) {
        Object.defineProperty(cls.prototype, this.cssLocalName, descriptor);
        registeredDescsByProto.get(cls.prototype)?.set(this.cssLocalName, descriptor);
        registeredPropsVersion++;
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
    boxedValue: U | UnsetValue,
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
  protected readonly _inheritedKey: symbol;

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
        if (this._localKey in target) {
          deleteSymbolSlot(target, this._localKey);
        }
        this._resolveEffectiveAndPropagate(target, 'script');
        return;
      }
      const wrapped = boxedValue instanceof WrappedValue;
      let stored = wrapped ? (WrappedValue.unwrap(boxedValue as WrappedValue) as U) : (boxedValue as U);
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

/**
 * Legacy `@nativescript/core` `ShorthandProperty`: splits a composite shorthand value
 * (e.g. `margin: "10 20"`, `borderWidth: "1 2 3 4"`, `font: ...`) into constituent
 * sub-properties via `converter`, synthesizes reads via `getter`, and supports
 * CSS precedence (`setCssValue`) as well as optional `[prop.setNative]` hooks.
 */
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
  ) => ReadonlyArray<readonly [Property<any, any>, any]>;
  private readonly _getter: (this: T) => U;
  private readonly _subProperties: Set<Property<any, any>>;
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
    knownSourceKeys.add(this.sourceKey);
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
      const styleLike = instance as unknown as {
        _isViewBase?: boolean;
        view?: PropertyHost;
      };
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
    const batchHost = target as unknown as {
      _suspendNativeUpdates?: () => void;
      _resumeNativeUpdates?: (syncAll?: boolean) => void;
    };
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
        property._apply(this, value, currentStyleWriteOrigin);
      },
    };

    Object.defineProperty(cls.prototype, this.name, descriptor);
    if (this.cssName && this.cssName !== this.name) {
      Object.defineProperty(cls.prototype, this.cssName, descriptor);
    }
    if (this.cssLocalName && this.cssLocalName !== this.name && this.cssLocalName !== this.cssName) {
      Object.defineProperty(cls.prototype, this.cssLocalName, descriptor);
    }

    recordRegisteredProperty(cls.prototype, this, descriptor, this.cssName);
  }
}

/**
 * Compatibility helper matching `@nativescript/core/ui/core/properties`'s `_getStyleProperties()`.
 * Returns all registered `CssProperty` / `InheritedCssProperty` descriptors.
 */
export function _getStyleProperties(): PropertyDescriptorLike[] {
  return registeredStyleProperties.slice();
}

/**
 * Compatibility helper matching `@nativescript/core/ui/core/properties`'s `applyAllNativeSetters(view)`.
 * Synchronizes every set property on `target` (and `target.style` if present) to its native setter.
 */
export function applyAllNativeSetters(target: PropertyHost | null | undefined): void {
  if (!target || typeof target !== 'object') {
    return;
  }
  const props = getRegisteredProperties(target);
  for (let i = 0; i < props.length; i++) {
    const prop = props[i]!;
    if (prop.isSet(target)) {
      prop._syncToNative(target);
    }
  }
  const style = (target as unknown as { _style?: PropertyHost })._style;
  if (style && style !== target) {
    const styleProps = getRegisteredProperties(style);
    for (let i = 0; i < styleProps.length; i++) {
      const prop = styleProps[i]!;
      if (prop.isSet(style)) {
        prop._syncToNative(style);
      }
    }
  }
}
