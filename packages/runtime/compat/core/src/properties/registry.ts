/**
 * Per-prototype property & inherited-property registries, origin/layout-write
 * ambient state, and native-setter synchronization helpers.
 */

import type { PropertyChangeOrigin } from '../observable.js';
import {
  asInternalHost,
  type InheritedPropertyDescriptorLike,
  type PropertyDescriptorLike,
  type PropertyHost,
} from './types.js';

// Store per-prototype property registries in WeakMaps rather than prototype Symbols so
// third-party mixin helpers (e.g. `@nativescript-community/ui-core`'s `applyMixins`, which
// wraps every own Symbol property on base prototypes as a function) never clobber metadata.
const registeredPropsByProto = new WeakMap<object, PropertyDescriptorLike[]>();
const registeredDescsByProto = new WeakMap<object, Map<string, PropertyDescriptor>>();
const inheritedPropsByProto = new WeakMap<object, InheritedPropertyDescriptorLike[]>();
const registeredStyleProperties: PropertyDescriptorLike[] = [];
const knownSourceKeys = new Set<symbol>();

let registeredPropsVersion = 0;
let inheritedPropsVersion = 0;
let currentStyleWriteOrigin: PropertyChangeOrigin = 'script';
let propertyAffectsLayoutDepth = 0;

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

/** @internal Register a `sourceKey` symbol so owner-to-style sync can copy it. */
export function registerKnownSourceKey(key: symbol): void {
  knownSourceKeys.add(key);
}

/** @internal Copy any tracked `ValueSource` symbol slots from an owner view onto its newly-created `Style`. */
export function _syncOwnerSourceKeysToStyle(
  owner: PropertyHost | null | undefined,
  style: PropertyHost,
): void {
  if (!owner || owner === style) return;
  const syms = Object.getOwnPropertySymbols(owner);
  for (let i = 0; i < syms.length; i++) {
    const sym = syms[i]!;
    if (knownSourceKeys.has(sym) && !(sym in style)) {
      style[sym] = owner[sym];
    }
  }
}

/** Monotonic counter incremented whenever a property is registered on any prototype. */
export function getRegisteredPropsVersion(): number {
  return registeredPropsVersion;
}

/** @internal Read the active write origin for registered property setters. */
export function getCurrentStyleWriteOrigin(): PropertyChangeOrigin {
  return currentStyleWriteOrigin;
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

/** @internal Trigger `target.requestLayout()` inside a tracked property layout-write frame. */
export function runPropertyLayoutWrite(target: PropertyHost): void {
  propertyAffectsLayoutDepth++;
  try {
    target.requestLayout();
  } finally {
    propertyAffectsLayoutDepth--;
  }
}

/** True while a `Property` / `CssProperty` with `affectsLayout: true` is dispatching `requestLayout()`. */
export function isInsidePropertyLayoutWrite(): boolean {
  return propertyAffectsLayoutDepth > 0;
}

/** @internal Record a newly registered property descriptor on `proto`. */
export function recordRegisteredProperty(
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

/** @internal Record an additional CSS alias descriptor on `proto` and bump the cache version. */
export function recordCssAliasDescriptor(
  proto: object,
  aliasName: string,
  descriptor: PropertyDescriptor,
): void {
  registeredDescsByProto.get(proto)?.set(aliasName, descriptor);
  registeredPropsVersion++;
}

/** @internal Append a style property descriptor to the global style-property list. */
export function recordStyleProperty(prop: PropertyDescriptorLike): void {
  registeredStyleProperties.push(prop);
}

/** @internal Record an inherited property descriptor on `proto`. */
export function recordInheritedProperty(
  proto: object,
  prop: InheritedPropertyDescriptorLike,
): void {
  let existing = inheritedPropsByProto.get(proto);
  if (existing === undefined) {
    existing = [];
    inheritedPropsByProto.set(proto, existing);
  }
  existing.push(prop);
  inheritedPropsVersion++;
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
  const style = asInternalHost(target)._style;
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
