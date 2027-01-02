/**
 * Legacy `@nativescript/core` property descriptor system:
 * `Property`, `CssProperty`, `CoercibleProperty`, `InheritedProperty`,
 * `InheritedCssProperty`, `ShorthandProperty`, `booleanConverter`,
 * and `[prop.setNative]` / `[prop.getDefault]` symbol hooks.
 *
 * Thin barrel re-exporting focused modules under `./properties/`.
 */

export {
  booleanConverter,
  unsetValue,
  type CoerciblePropertyOptions,
  type CssPropertyOptions,
  type InheritedCssPropertyOptions,
  type InheritedPropertyDescriptorLike,
  type InheritedPropertyOptions,
  type PropertyDescriptorLike,
  type PropertyHost,
  type PropertyOptions,
  type UnsetValue,
} from './properties/types.js';

export {
  _getStyleProperties,
  _syncOwnerSourceKeysToStyle,
  applyAllNativeSetters,
  getInheritedProperties,
  getRegisteredProperties,
  getRegisteredPropertyDescriptor,
  getRegisteredPropsVersion,
  isInsidePropertyLayoutWrite,
  runWithPropertyOrigin,
} from './properties/registry.js';

export { Property } from './properties/property.js';
export { CoercibleProperty } from './properties/coercible-property.js';
export { CssProperty } from './properties/css-property.js';
export { InheritedCssProperty, InheritedProperty } from './properties/inherited-property.js';
export {
  ShorthandProperty,
  type ShorthandPropertyOptions,
  type ShorthandSubProperty,
} from './properties/shorthand-property.js';
