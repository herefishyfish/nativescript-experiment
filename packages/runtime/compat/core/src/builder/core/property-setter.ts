/**
 * XML attribute assignment (`setPropertyValue`, `applyComponentAttributes`),
 * inline `style="..."` parsing, binding/event wiring, and `getExports`.
 */

import { CssProperty, getRegisteredProperties } from '../../properties.js';
import { ViewBase } from '../../view.js';
import {
  getBindingOptions,
  getCompiledBinding,
  isEventOrGesture,
} from '../binding-builder.js';
import { getCurrentPlatform, isPlatformName } from './module-loader.js';
import { CODE_FILE, CSS_FILE, IMPORT, KNOWN_FUNCTIONS } from './types.js';

function isBindingAttribute(value: unknown): value is string {
  if (typeof value !== 'string') {
    return false;
  }
  const trimmed = value.trim();
  return trimmed.startsWith('{{') && trimmed.endsWith('}}') && trimmed.length >= 4;
}

function getBindingExpressionFromAttribute(value: string): string {
  const trimmed = value.trim();
  return trimmed.slice(2, -2).trim();
}

function isKnownFunction(name: string, instance: unknown): boolean {
  if (!instance || typeof instance !== 'object') {
    return false;
  }
  const ctor = (instance as { constructor?: Record<string, unknown> }).constructor;
  if (!ctor || !(KNOWN_FUNCTIONS in ctor)) {
    return false;
  }
  const known = ctor[KNOWN_FUNCTIONS];
  return Array.isArray(known) && known.includes(name);
}

function applyInlineStyle(instance: ViewBase, styleText: string): void {
  const registered = getRegisteredProperties(instance);
  for (const part of styleText.split(';')) {
    const colonIdx = part.indexOf(':');
    if (colonIdx === -1) {
      continue;
    }
    const cssName = part.slice(0, colonIdx).trim().toLowerCase();
    const rawValue = part.slice(colonIdx + 1).trim();
    if (!cssName || !rawValue) {
      continue;
    }
    let applied = false;
    for (const prop of registered) {
      if (prop instanceof CssProperty && (prop.cssName === cssName || prop.name === cssName)) {
        Reflect.set(instance, prop.name, rawValue);
        applied = true;
        break;
      }
    }
    if (!applied) {
      const camel = cssName.replace(/-([a-z])/g, (_, ch: string) => ch.toUpperCase());
      Reflect.set(instance, camel, rawValue);
    }
  }
}

export function setPropertyValue(
  instance: object,
  _instanceModule: unknown,
  exports: Record<string, unknown> | undefined,
  propertyName: string,
  propertyValue: unknown,
  bindingKey?: string,
): void {
  if (propertyName === 'xmlns' || propertyName.startsWith('xmlns:')) {
    return;
  }
  if (propertyName === CODE_FILE || propertyName === CSS_FILE || propertyName === IMPORT) {
    return;
  }

  if (propertyName === 'class') {
    Reflect.set(instance, 'className', propertyValue);
    return;
  }

  if (propertyName === 'style' && typeof propertyValue === 'string' && instance instanceof ViewBase) {
    applyInlineStyle(instance, propertyValue);
    return;
  }

  if (isBindingAttribute(propertyValue)) {
    const bindFn = Reflect.get(instance, 'bind');
    if (typeof bindFn === 'function') {
      const bindOptions = getBindingOptions(
        propertyName,
        getBindingExpressionFromAttribute(propertyValue),
      );
      (bindFn as (options: Record<string, unknown>, source?: unknown) => void).call(
        instance,
        {
          sourceProperty: bindOptions.sourceProperty,
          targetProperty: bindOptions.targetProperty,
          expression: bindOptions.expression,
          twoWay: bindOptions.twoWay,
          compiled: bindingKey ? getCompiledBinding(bindingKey) : undefined,
        },
        bindOptions.source,
      );
      return;
    }
  }

  if (isEventOrGesture(propertyName, instance)) {
    const handler =
      exports && typeof propertyValue === 'string' ? exports[propertyValue] : undefined;
    const onFn = Reflect.get(instance, 'on');
    if (typeof handler === 'function' && typeof onFn === 'function') {
      (onFn as (eventName: string, cb: (...args: unknown[]) => void) => void).call(
        instance,
        propertyName,
        handler as (...args: unknown[]) => void,
      );
    }
    return;
  }

  if (
    isKnownFunction(propertyName, instance) &&
    exports &&
    typeof propertyValue === 'string' &&
    typeof exports[propertyValue] === 'function'
  ) {
    Reflect.set(instance, propertyName, exports[propertyValue]);
    return;
  }

  Reflect.set(instance, propertyName, propertyValue);
}

export function applyComponentAttributes(
  instance: ViewBase,
  instanceModule: Record<string, unknown>,
  moduleExports: Record<string, unknown> | undefined,
  attributes: Record<string, string> | undefined,
  bindingKey?: string,
): void {
  if (!attributes) {
    return;
  }
  const currentOs = getCurrentPlatform();
  for (const rawAttr of Object.keys(attributes)) {
    const attrValue = attributes[rawAttr]!;
    const attrKey = bindingKey ? bindingKey + rawAttr : undefined;
    let attr = rawAttr;

    if (attr === 'xmlns' || attr.startsWith('xmlns:')) {
      continue;
    }

    if (attr.includes(':')) {
      const [platformPrefix, rest] = attr.split(':', 2);
      const trimmedPrefix = (platformPrefix ?? '').trim().toLowerCase();
      if (isPlatformName(trimmedPrefix)) {
        if (trimmedPrefix === currentOs || (trimmedPrefix === 'apple' && currentOs === 'ios')) {
          attr = (rest ?? '').trim();
        } else {
          continue;
        }
      }
    }

    if (attr.includes('.')) {
      let subObj: unknown = instance;
      const parts = attr.split('.');
      const leaf = parts[parts.length - 1]!;
      for (let i = 0; i < parts.length - 1; i++) {
        if (subObj !== undefined && subObj !== null && typeof subObj === 'object') {
          subObj = Reflect.get(subObj, parts[i]!);
        } else {
          subObj = undefined;
        }
      }
      if (subObj !== undefined && subObj !== null && typeof subObj === 'object') {
        setPropertyValue(subObj, instanceModule, moduleExports, leaf, attrValue, attrKey);
      } else if (parts.length === 2 && parts[0] === 'style') {
        setPropertyValue(instance, instanceModule, moduleExports, leaf, attrValue, attrKey);
      }
    } else {
      setPropertyValue(instance, instanceModule, moduleExports, attr, attrValue, attrKey);
    }
  }
}

export function getExports(instance: unknown): Record<string, unknown> | undefined {
  if (!instance || typeof instance !== 'object') {
    return undefined;
  }
  if (!(instance instanceof ViewBase)) {
    return (
      ((instance as { exports?: Record<string, unknown> }).exports ??
        (instance as Record<string, unknown>)) ||
      undefined
    );
  }
  let exportObject = instance.exports as Record<string, unknown> | undefined;
  let parent = instance.parent;
  while (exportObject === undefined && parent) {
    exportObject = parent.exports as Record<string, unknown> | undefined;
    parent = parent.parent;
  }
  return exportObject;
}
