/**
 * Core contracts, sentinel symbols, option interfaces, internal host capability
 * view, and low-level slot/tree helpers shared across `src/properties/*`.
 *
 * Pure leaf module: imports only `../observable.js`.
 */

import type { Observable } from '../observable.js';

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

/**
 * Optional internal capability surface on `ViewBase` / `Style` instances read by
 * the property system without `as unknown as` casts.
 */
export interface PropertyHostInternal extends PropertyHost {
  _children?: readonly PropertyHost[] | undefined;
  style?: PropertyHost | undefined;
  _style?: (PropertyHost & { _isForwardingFromStyle?: boolean | undefined }) | undefined;
  view?: PropertyHost | undefined;
  _syncFontInternal?: (() => void) | undefined;
  _sabBackendId?: number | undefined;
  _sabHosted?: boolean | undefined;
  _sabNodeId?: number | undefined;
  _onStylePropChanged?: ((propName: string) => void) | undefined;
  _onMasonStylePropChanged?: ((propName: string) => void) | undefined;
  _suspendNativeUpdates?: (() => void) | undefined;
  _resumeNativeUpdates?: ((syncAll?: boolean) => void) | undefined;
}

/** Typed adapter viewing any `PropertyHost` through `PropertyHostInternal`. */
export function asInternalHost(host: PropertyHost): PropertyHostInternal {
  return host;
}

export interface PropertyDescriptorLike {
  readonly name: string;
  readonly key: symbol;
  isSet(instance: PropertyHost): boolean;
  _syncToNative(target: PropertyHost, forceResetIfUnset?: boolean): void;
}

export interface InheritedPropertyDescriptorLike {
  readonly key: symbol;
  propagateToChild(parent: PropertyHost, child: PropertyHost): void;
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

export function trackSetNativeProp(target: PropertyHost, prop: PropertyDescriptorLike): void {
  const list = target._setNativeProps;
  if (list === undefined) {
    target._setNativeProps = [prop];
  } else {
    list.push(prop);
  }
}

export function untrackSetNativeProp(target: PropertyHost, prop: PropertyDescriptorLike): void {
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

export function forEachChildFast<T extends PropertyHost>(
  parent: T,
  prop: InheritedPropertyDescriptorLike,
): void {
  if (!parent || typeof parent.eachChild !== 'function') {
    return;
  }
  if ((parent.eachChild as { _usesChildrenArray?: boolean })._usesChildrenArray === true) {
    const children = asInternalHost(parent)._children;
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
    if (child && typeof child.eachChild === 'function') {
      prop.propagateToChild(parent, child);
    }
    return true;
  });
}

export function isResetValue(value: unknown): value is UnsetValue | undefined {
  return value === unsetValue || value === undefined;
}

export function hasNativeBacking(target: PropertyHost): boolean {
  const flag = target._hasNativeView;
  return flag !== undefined ? flag : target.nativeViewProtected !== undefined;
}

export function setSymbolSlot(target: PropertyHost, key: symbol, value: unknown): void {
  target[key] = value;
}

export function deleteSymbolSlot(target: PropertyHost, key: symbol): void {
  delete target[key];
}
