/**
 * Shared CSS engine contracts, typed view/style hook adapters, and property
 * dispatch boundary shared by `css/tree/*` and `css/style/*`.
 *
 * Pure leaf module: zero imports from `css/tree/*` or `css/style/*`, breaking
 * the former `css-tree.ts` <-> `style.ts` circular dependency cleanly.
 */

import type { PercentLengthType } from '../core-types.js';
import type { PropertyDescriptorLike, PropertyHost, UnsetValue } from '../properties.js';
import type { ViewBase } from '../view.js';

export enum ValueSource {
  Default = 0,
  Inherited = 1,
  Css = 2,
  Local = 3,
  Keyframe = 4,
}

/**
 * Minimal structural contract for an active `CssScope` so leaf modules
 * (`state-store.ts`, `variables.ts`, `property-resolver.ts`, `style-class.ts`)
 * interact with scopes without importing `scope.ts`.
 */
export interface CssScopeLike {
  _hasExplicitCss: boolean;
  getRootCssVariable(name: string): string | null;
  apply(root: ViewBase, options?: unknown): void;
  applyForPseudoChange(view: ViewBase, pseudoName: string, options?: unknown): void;
  applyForPseudoChanges(view: ViewBase, pseudoNames: readonly string[], options?: unknown): void;
}

/**
 * Shared mutation contract implemented by `CssProperty`, `InheritedCssProperty`,
 * `ShorthandProperty`, and `CssAnimationProperty`.
 */
export interface CssAssignable {
  readonly name: string;
  setCssValue(target: PropertyHost, value: unknown): void;
}

/** Extension of `CssAssignable` for descriptors with a dedicated local setter (e.g. `CssAnimationProperty`). */
export interface CssLocalAssignable extends CssAssignable {
  setLocalValue(target: PropertyHost, value: unknown): void;
}

/** Union of all descriptor shapes handled by the CSS property resolver. */
export type CssDescriptorLike = PropertyDescriptorLike | CssAssignable;

/** Runtime type guard for descriptors supporting `setCssValue(target, value)`. */
export function isCssAssignable(descriptor: unknown): descriptor is CssAssignable {
  return (
    descriptor !== null &&
    typeof descriptor === 'object' &&
    'setCssValue' in descriptor &&
    typeof descriptor.setCssValue === 'function'
  );
}

/** Runtime type guard for descriptors supporting `setLocalValue(target, value)`. */
export function isCssLocalAssignable(descriptor: unknown): descriptor is CssLocalAssignable {
  return (
    isCssAssignable(descriptor) &&
    'setLocalValue' in descriptor &&
    typeof (descriptor as { setLocalValue?: unknown }).setLocalValue === 'function'
  );
}

/** Assign a CSS-originated value through a `CssAssignable` descriptor without `any` casts. */
export function assignCssValue(
  descriptor: CssAssignable,
  target: PropertyHost,
  value: unknown,
): void {
  descriptor.setCssValue(target, value);
}

/** Assign a local-originated value through a `CssLocalAssignable` descriptor without `any` casts. */
export function assignLocalValue(
  descriptor: CssLocalAssignable,
  target: PropertyHost,
  value: unknown,
): void {
  descriptor.setLocalValue(target, value);
}

/**
 * Non-enumerable own marker installed on `Style.prototype` so `property-resolver.ts`
 * can distinguish the core `Style.prototype` from foreign/plugin shadow prototypes
 * (`Object.setPrototypeOf(style, foreignProto)`) without importing `Style`.
 */
export const CORE_STYLE_PROTOTYPE_MARKER: unique symbol = Symbol('ns:coreStylePrototype');

/** True iff `proto` is the core `Style.prototype` itself (not a foreign shadow prototype). */
export function isCoreStylePrototype(proto: object | null): boolean {
  return proto !== null && Object.prototype.hasOwnProperty.call(proto, CORE_STYLE_PROTOTYPE_MARKER);
}

/** Internal hooks exposed by `Style` instances to the CSS engine. */
export interface CompatCssStyleHooks extends PropertyHost {
  _setPercentEdge?(prop: string, value: PercentLengthType | undefined): void;
  _getPercentEdge?(prop: string): PercentLengthType | undefined;
}

/**
 * Typed internal hook surface on `ViewBase` / `CssNode` instances consumed by the
 * CSS tree engine and `Style`. Replaces scattered `as unknown as { ... }` casts
 * with one strongly-typed capability interface.
 */
export interface CompatCssViewHooks {
  /** Generic opt-in flag for views backed by an external CSS/layout math engine. */
  readonly _hasExternalCssSync?: boolean | undefined;
  /** Optional callback invoked when any CSS/style property changes on an externally synced node. */
  readonly _onStylePropChanged?: ((propName: string) => void) | undefined;
  /** Optional callback invoked when CSS class/id/scope state changes on an externally synced node. */
  readonly _onCssStateChanged?: (() => void) | undefined;
  /** Optional fast-path scope propagation setter on `ViewBase`. */
  _setPropagatedCssScope?(scope: CssScopeLike | undefined): void;
  /** Cached active `CssScope` reference on `ViewBase`. */
  _activeCssScope?: CssScopeLike | undefined;
  /** Optional pre-attached pseudo-class set on a view instance. */
  readonly _cssPseudoClasses?: Set<string> | undefined;
  /** Optional batch transaction wrapper coalescing multiple style writes. */
  _batchUpdate?<T>(callback: () => T): T;
  /** Associated `Style` object on `ViewBase`. */
  readonly style?: CompatCssStyleHooks | undefined;
  /** Optional font size used for `em` resolution in CSS math functions. */
  readonly fontSize?: unknown;
  /** Optional explicit root marker for `:root` selector matching. */
  readonly isRoot?: boolean | undefined;
}

/** Typed adapter viewing a `ViewBase` through `CompatCssViewHooks`. */
export function asCssViewHooks(view: ViewBase): CompatCssViewHooks {
  return view;
}

/** Read the `Style` object of `view` as a `PropertyHost` when present. */
export function getStylePropertyHost(view: ViewBase): CompatCssStyleHooks | undefined {
  const style = asCssViewHooks(view).style;
  return style && typeof style === 'object' ? style : undefined;
}

/**
 * Returns `true` when `view` delegates raw CSS math expressions (`calc()`, `min()`,
 * `max()`, `clamp()`) to an external CSS/layout engine via generic CSS sync hooks,
 * without hardcoding any layout-engine-specific flag in `css/tree/*`.
 */
export function hasExternalCssSync(view: ViewBase): boolean {
  const hooks = asCssViewHooks(view);
  return (
    hooks._hasExternalCssSync === true ||
    typeof hooks._onCssStateChanged === 'function'
  );
}

/** Typed internal descriptor shape for inspecting value-source symbol slots without `Reflect.get`. */
export interface InternalPropertyDescriptor {
  readonly _keyframeKey?: symbol | undefined;
  readonly _localKey?: symbol | undefined;
  readonly _cssKey?: symbol | undefined;
  readonly _inheritedKey?: symbol | undefined;
}

export type InternalSymbolKeyName = keyof InternalPropertyDescriptor;

export type NamedPropertyHost = PropertyHost & Record<string, unknown>;

/** Runtime type guard narrowing a `PropertyHost` to a dynamic indexable record without casts. */
export function isNamedPropertyHost(host: unknown): host is NamedPropertyHost {
  return host !== null && (typeof host === 'object' || typeof host === 'function');
}

/** Read a dynamic named property from a `PropertyHost` without `Reflect.get` or type casts. */
export function readHostProperty(host: PropertyHost, key: string): unknown {
  return isNamedPropertyHost(host) ? host[key] : undefined;
}

/** Write a dynamic named property onto a `PropertyHost` without `Reflect.set` or type casts. */
export function writeHostProperty(host: PropertyHost, key: string, value: unknown): void {
  if (isNamedPropertyHost(host)) {
    host[key] = value;
  }
}

/** Read a typed internal symbol field (`_keyframeKey`, `_localKey`, `_cssKey`, `_inheritedKey`) from a property descriptor. */
export function readInternalSymbolKey(
  descriptor: InternalPropertyDescriptor,
  fieldName: InternalSymbolKeyName,
): symbol | undefined {
  return descriptor[fieldName];
}

/**
 * Callback bridge registered by `css/tree/property-resolver.ts` so `css/style/*`
 * can dispatch `cssText`, CSS-wide keywords, and shorthand expansions without
 * creating a static import cycle back into `css/tree/property-resolver.ts`.
 */
export interface CssPropertyDispatchHooks {
  applyCssPropertyValue(
    view: ViewBase,
    cssName: string,
    rawValue: unknown,
    origin?: 'css' | 'local',
  ): unknown;
  applyInlineStyle(view: ViewBase, styleStr: string): void;
}

let registeredPropertyDispatch: CssPropertyDispatchHooks | null = null;

/** @internal Called by `css/tree/property-resolver.ts` to bind property/inline-style dispatch. */
export function registerCssPropertyDispatch(hooks: CssPropertyDispatchHooks): void {
  registeredPropertyDispatch = hooks;
}

/** Invoke the registered CSS property applier (used by `Style` for wide keywords and shorthands). */
export function dispatchApplyCssPropertyValue(
  view: ViewBase,
  cssName: string,
  rawValue: unknown,
  origin: 'css' | 'local' = 'local',
): unknown {
  return registeredPropertyDispatch?.applyCssPropertyValue(view, cssName, rawValue, origin) ?? null;
}

/** Invoke the registered inline style applier (used by `Style.cssText`). */
export function dispatchApplyInlineStyle(view: ViewBase, styleStr: string): void {
  registeredPropertyDispatch?.applyInlineStyle(view, styleStr);
}

export type { PropertyHost, UnsetValue };
