/**
 * `@nativescript/core/ui/builder/binding-builder`-compatible binding expression parser
 * (`getBindingOptions`, `bindingConstants`, `parentsRegex`, `registerCompiledBinding`,
 * `getCompiledBinding`) plus lightweight `bindingContext` inheritance and `bind`/`unbind`
 * support wired onto `ViewBase` via `InheritedProperty`.
 *
 * Zero MasonKit dependency; works identically headlessly in Node/Vitest and on Android.
 */

import { Observable, type EventData, type PropertyChangeData } from '../observable.js';
import { InheritedProperty, getInheritedProperties } from '../properties.js';
import { ViewBase } from '../view.js';

export interface CompiledBinding {
  evaluate: (context: unknown, target?: ViewBase) => unknown;
  dependencies?: readonly string[] | undefined;
}

export interface BindingOptions {
  sourceProperty: string;
  targetProperty: string;
  twoWay?: boolean | undefined;
  expression?: string | undefined;
  source?: unknown;
  compiled?: CompiledBinding | undefined;
}

const expressionSymbolsRegex = /[+\-*/%?:<>=!|&()^~]|^`.*\$\{.+\}.*`$/;

const compiledBindings = new Map<string, CompiledBinding>();

export function registerCompiledBinding(key: string, binding: CompiledBinding): void {
  compiledBindings.set(key, binding);
}

export function getCompiledBinding(key: string): CompiledBinding | undefined {
  return compiledBindings.get(key);
}

export namespace bindingConstants {
  export const sourceProperty = 'sourceProperty';
  export const targetProperty = 'targetProperty';
  export const expression = 'expression';
  export const twoWay = 'twoWay';
  export const source = 'source';
  export const bindingValueKey = '$value';
  export const parentValueKey = '$parent';
  export const parentsValueKey = '$parents';
  export const newPropertyValueKey = '$newPropertyValue';
}

const hasEqualSignRegex = /=+/;
const equalSignComparisonOperatorsRegex = /(==|===|>=|<=|!=|!==)/;

/** Regex matching `$parents[...]` tokens inside binding expressions. */
export const parentsRegex = /\$parents\s*\[\s*(['"]*)\w*\1\s*\]/g;

function isNamedParam(value: string): boolean {
  const equalSignIndex = value.search(hasEqualSignRegex);
  if (equalSignIndex > -1) {
    const equalSignSurround = value.substring(
      equalSignIndex > 0 ? equalSignIndex - 1 : 0,
      equalSignIndex + 2,
    );
    if (equalSignSurround.search(equalSignComparisonOperatorsRegex) === -1) {
      return true;
    }
  }
  return false;
}

function areNamedParams(params: readonly string[]): boolean {
  for (let i = 0; i < params.length; i++) {
    if (isNamedParam(params[i]!)) {
      return true;
    }
  }
  return false;
}

const xmlBindingProperties: Readonly<Record<string, string | boolean>> = {
  sourceProperty: true,
  expression: true,
  twoWay: true,
  source: true,
  defaultProperty: bindingConstants.sourceProperty,
};

function getPropertyNameValuePair(
  param: string,
  knownOptions: Readonly<Record<string, string | boolean>>,
  callback: (prop: string, val: string) => { propName: string; propValue: unknown },
): { propName: string; propValue: unknown } | null {
  const eqIndex = param.indexOf('=');
  let propertyName: string | null =
    eqIndex >= 0 ? param.substring(0, eqIndex).trim() : '';
  const propertyValue = eqIndex >= 0 ? param.substring(eqIndex + 1).trim() : param.trim();

  if (!propertyName) {
    propertyName = String(knownOptions['defaultProperty'] ?? '');
  } else {
    propertyName = propertyName in knownOptions ? propertyName : null;
  }

  if (propertyName) {
    return callback(propertyName, propertyValue);
  }
  return null;
}

function getParamsArray(value: string): string[] {
  const result: string[] = [];
  let skipComma = 0;
  let indexReached = 0;
  let singleQuoteBlock = false;
  let doubleQuoteBlock = false;

  for (let i = 0; i < value.length; i++) {
    const ch = value[i];
    if (ch === '"') {
      doubleQuoteBlock = !doubleQuoteBlock;
    }
    if (ch === "'") {
      singleQuoteBlock = !singleQuoteBlock;
    }
    if (ch === '(' || ch === '[') {
      skipComma++;
    }
    if (ch === ')' || ch === ']') {
      skipComma--;
    }
    if (ch === ',' && skipComma === 0 && !(singleQuoteBlock || doubleQuoteBlock)) {
      result.push(value.substring(indexReached, i));
      indexReached = i + 1;
    }
  }

  result.push(value.substring(indexReached));
  return result;
}

export function isExpression(expression: string): boolean {
  return expression.search(expressionSymbolsRegex) > -1;
}

export function getBindingOptions(name: string, value: string): BindingOptions {
  let namedParams: string[] = [];
  const params = getParamsArray(value);

  if (!areNamedParams(params)) {
    if (params.length === 1) {
      const trimmedValue = (params[0] ?? '').trim();
      let sourceProp: string;
      if (isExpression(trimmedValue)) {
        sourceProp = bindingConstants.bindingValueKey;
        namedParams.push(`${bindingConstants.expression} = ${trimmedValue}`);
      } else {
        sourceProp = trimmedValue;
      }
      namedParams.push(`${bindingConstants.sourceProperty} = ${sourceProp}`);
      namedParams.push(`${bindingConstants.twoWay} = true`);
    } else {
      namedParams.push(`${bindingConstants.sourceProperty} = ${(params[0] ?? '').trim()}`);
      namedParams.push(`${bindingConstants.expression} = ${(params[1] ?? '').trim()}`);
      const twoWay = params[2] ? params[2].toLowerCase().trim() === 'true' : true;
      namedParams.push(`${bindingConstants.twoWay} = ${twoWay}`);
    }
  } else {
    namedParams = params;
  }

  const bindingPropertyHandler = (prop: string, val: string) => ({
    propName: prop,
    propValue: prop === bindingConstants.twoWay ? val === 'true' : val,
  });

  const bindOptions: Record<string, unknown> = {
    targetProperty: name,
  };

  for (let i = 0; i < namedParams.length; i++) {
    const pair = getPropertyNameValuePair(namedParams[i]!, xmlBindingProperties, bindingPropertyHandler);
    if (pair) {
      bindOptions[pair.propName] = pair.propValue;
    }
  }

  if (bindOptions[bindingConstants.twoWay] === undefined) {
    bindOptions[bindingConstants.twoWay] = true;
  }

  return bindOptions as unknown as BindingOptions;
}

/* ============================================================================
 * Runtime Binding Engine & ViewBase `bindingContext` Inheritance
 * ============================================================================ */

const KNOWN_EVENTS = new Set<string>([
  'tap',
  'doubleTap',
  'longPress',
  'pan',
  'pinch',
  'swipe',
  'rotation',
  'touch',
  'loaded',
  'unloaded',
  'navigatingTo',
  'navigatedTo',
  'navigatingFrom',
  'navigatedFrom',
  'showingModally',
  'shownModally',
  'selectedIndexChanged',
  'creatingView',
  'scroll',
  'itemTap',
  'itemLoading',
  'loadMoreItems',
  'textChange',
  'returnPress',
  'focus',
  'blur',
  'propertyChange',
  'layoutChanged',
]);

export function isEventOrGesture(name: string, instance: unknown): boolean {
  if (!name || typeof name !== 'string') {
    return false;
  }
  if (KNOWN_EVENTS.has(name)) {
    return true;
  }
  const ctor =
    instance && typeof instance === 'object'
      ? ((instance as { constructor?: Record<string, unknown> }).constructor ?? null)
      : null;
  if (ctor && `${name}Event` in ctor) {
    return true;
  }
  return false;
}

const JS_KEYWORDS = new Set<string>([
  'true',
  'false',
  'null',
  'undefined',
  'NaN',
  'Infinity',
  'typeof',
  'void',
  'in',
  'instanceof',
  'new',
  'delete',
  'return',
  'Math',
  'Number',
  'String',
  'Boolean',
  'Array',
  'Object',
  'Date',
  'JSON',
  'parseInt',
  'parseFloat',
  'isNaN',
  'isFinite',
  'encodeURIComponent',
  'decodeURIComponent',
]);

function readPath(root: unknown, path: string): unknown {
  if (!path || path === bindingConstants.bindingValueKey) {
    return root;
  }
  const parts = path.split('.');
  let current: unknown = root;
  for (let i = 0; i < parts.length; i++) {
    if (current === null || current === undefined) {
      return undefined;
    }
    const key = parts[i]!;
    if (current instanceof Observable) {
      current = current.get(key);
    } else if (typeof current === 'object') {
      current = (current as Record<string, unknown>)[key];
    } else {
      return undefined;
    }
  }
  return current;
}

function writePath(root: unknown, path: string, value: unknown): void {
  if (!path || path === bindingConstants.bindingValueKey || root === null || root === undefined) {
    return;
  }
  const parts = path.split('.');
  let current: unknown = root;
  for (let i = 0; i < parts.length - 1; i++) {
    if (current === null || current === undefined || typeof current !== 'object') {
      return;
    }
    const key = parts[i]!;
    current =
      current instanceof Observable
        ? current.get(key)
        : (current as Record<string, unknown>)[key];
  }
  const leaf = parts[parts.length - 1]!;
  if (current instanceof Observable) {
    current.set(leaf, value);
  } else if (current !== null && typeof current === 'object') {
    (current as Record<string, unknown>)[leaf] = value;
  }
}

function collectParentsMap(target: ViewBase | undefined): Record<string, unknown> {
  const parents: Record<string, unknown> = {};
  let cursor = target?.parent ?? null;
  while (cursor) {
    const typeName = cursor.constructor?.name;
    if (typeName && !(typeName in parents)) {
      parents[typeName] = cursor.bindingContext;
    }
    cursor = cursor.parent;
  }
  return parents;
}

function extractIdentifiers(expr: string): string[] {
  // Strip single/double/template string literals first so string content isn't treated as identifiers
  const stripped = expr.replace(/'(?:\\.|[^'\\])*'|"(?:\\.|[^"\\])*"/g, '""');
  const ids = new Set<string>();
  const tokenRe = /(^|[^.\w$])([A-Za-z_$][A-Za-z0-9_$]*)/g;
  let match: RegExpExecArray | null;
  while ((match = tokenRe.exec(stripped)) !== null) {
    const id = match[2]!;
    if (!JS_KEYWORDS.has(id)) {
      ids.add(id);
    }
  }
  return Array.from(ids);
}

export function evaluateBindingExpression(
  expression: string,
  context: unknown,
  target?: ViewBase,
  sourceValue?: unknown,
): unknown {
  const scope: Record<string, unknown> = Object.create(null) as Record<string, unknown>;
  if (context !== null && context !== undefined && typeof context === 'object') {
    for (const key of Object.keys(context as Record<string, unknown>)) {
      scope[key] =
        context instanceof Observable
          ? context.get(key)
          : (context as Record<string, unknown>)[key];
    }
    // Include prototype getters/methods (e.g. Observable subclasses)
    let proto = Object.getPrototypeOf(context) as object | null;
    while (proto && proto !== Object.prototype && proto !== Observable.prototype) {
      for (const key of Object.getOwnPropertyNames(proto)) {
        if (key !== 'constructor' && !(key in scope)) {
          const desc = Object.getOwnPropertyDescriptor(proto, key);
          if (desc && (typeof desc.get === 'function' || typeof desc.value === 'function')) {
            scope[key] = (context as Record<string, unknown>)[key];
          }
        }
      }
      proto = Object.getPrototypeOf(proto);
    }
  }

  scope[bindingConstants.bindingValueKey] = sourceValue !== undefined ? sourceValue : context;
  scope[bindingConstants.parentValueKey] = target?.parent?.bindingContext;
  scope[bindingConstants.parentsValueKey] = collectParentsMap(target);

  const paramNames = extractIdentifiers(expression);
  const paramValues = paramNames.map((id) => scope[id]);

  try {
    // eslint-disable-next-line @typescript-eslint/no-implied-eval
    const fn = new Function(...paramNames, `return (${expression});`) as (...args: unknown[]) => unknown;
    return fn(...paramValues);
  } catch {
    return undefined;
  }
}

interface ActiveBinding {
  options: BindingOptions;
  explicitSource: unknown;
  boundSource: unknown;
  sourceListener?: ((data: PropertyChangeData) => void) | undefined;
  targetListener?: ((data: PropertyChangeData) => void) | undefined;
  boundEventHandler?: ((data: EventData) => void) | undefined;
  updating: boolean;
}

const BINDINGS_MAP = Symbol('ns:bindingsMap');

function getBindingsMap(target: ViewBase): Map<string, ActiveBinding> {
  const host = target as unknown as Record<symbol, Map<string, ActiveBinding> | undefined>;
  let map = host[BINDINGS_MAP];
  if (!map) {
    map = new Map<string, ActiveBinding>();
    host[BINDINGS_MAP] = map;
  }
  return map;
}

function detachBindingListeners(target: ViewBase, entry: ActiveBinding): void {
  if (entry.boundSource instanceof Observable && entry.sourceListener) {
    entry.boundSource.off(Observable.propertyChangeEvent, entry.sourceListener);
  }
  entry.sourceListener = undefined;

  if (entry.targetListener) {
    target.off(`${entry.options.targetProperty}Change`, entry.targetListener);
    entry.targetListener = undefined;
  }
}

function applyBindingValue(target: ViewBase, entry: ActiveBinding, nextValue: unknown): void {
  const prop = entry.options.targetProperty;
  if (isEventOrGesture(prop, target)) {
    if (entry.boundEventHandler) {
      target.off(prop, entry.boundEventHandler);
      entry.boundEventHandler = undefined;
    }
    if (typeof nextValue === 'function') {
      const handler = nextValue as (data: EventData) => void;
      entry.boundEventHandler = handler;
      target.on(prop, handler);
    }
    return;
  }

  entry.updating = true;
  try {
    (target as unknown as Record<string, unknown>)[prop] = nextValue;
  } finally {
    entry.updating = false;
  }
}

function evaluateBinding(target: ViewBase, entry: ActiveBinding, source: unknown): void {
  if (source === undefined || source === null) {
    return;
  }

  const { options } = entry;
  let value: unknown;

  if (options.compiled) {
    value = options.compiled.evaluate(source, target);
  } else if (options.expression) {
    const rawSourceVal = readPath(source, options.sourceProperty);
    value = evaluateBindingExpression(options.expression, source, target, rawSourceVal);
  } else {
    value = readPath(source, options.sourceProperty);
  }

  applyBindingValue(target, entry, value);
}

function bindEntryToSource(target: ViewBase, entry: ActiveBinding, source: unknown): void {
  detachBindingListeners(target, entry);
  entry.boundSource = source;

  if (source === undefined || source === null) {
    return;
  }

  evaluateBinding(target, entry, source);

  const rootProp = entry.options.sourceProperty.split('.')[0] ?? '';

  if (source instanceof Observable) {
    const listener = (data: PropertyChangeData) => {
      if (entry.updating) {
        return;
      }
      if (
        entry.options.expression ||
        entry.options.sourceProperty === bindingConstants.bindingValueKey ||
        data.propertyName === entry.options.sourceProperty ||
        data.propertyName === rootProp
      ) {
        evaluateBinding(target, entry, source);
      }
    };
    entry.sourceListener = listener;
    source.on(Observable.propertyChangeEvent, listener);
  }

  if (entry.options.twoWay !== false && !isEventOrGesture(entry.options.targetProperty, target)) {
    const targetListener = (data: PropertyChangeData) => {
      if (entry.updating) {
        return;
      }
      entry.updating = true;
      try {
        writePath(source, entry.options.sourceProperty, data.value);
      } finally {
        entry.updating = false;
      }
    };
    entry.targetListener = targetListener;
    target.on(`${entry.options.targetProperty}Change`, targetListener);
  }
}

function updateBindingsForContext(target: ViewBase, newContext: unknown): void {
  const map = (target as unknown as Record<symbol, Map<string, ActiveBinding> | undefined>)[
    BINDINGS_MAP
  ];
  if (!map || map.size === 0) {
    return;
  }
  for (const entry of map.values()) {
    if (entry.explicitSource === undefined) {
      bindEntryToSource(target, entry, newContext);
    }
  }
}

export const bindingContextProperty = new InheritedProperty<ViewBase, any>({
  name: 'bindingContext',
  defaultValue: undefined,
  valueChanged(target, _oldValue, newValue) {
    updateBindingsForContext(target, newValue);
  },
});

let viewBaseSupportInstalled = false;

/**
 * Idempotently installs `@nativescript/core`-compatible `bindingContext` inheritance,
 * `bind`/`unbind`, `getViewById`, `eachDescendant`, `page`, `_addView`, `_removeView`,
 * and `_emit` onto `ViewBase.prototype` without modifying `packages/compat/src/view.ts`.
 */
export function ensureViewBaseBindingSupport(): void {
  if (viewBaseSupportInstalled) {
    return;
  }
  viewBaseSupportInstalled = true;

  const proto = ViewBase.prototype as unknown as Record<string, unknown>;

  if (!('bindingContext' in proto)) {
    bindingContextProperty.register(ViewBase);
  }

  if (typeof proto['bind'] !== 'function') {
    proto['bind'] = function bind(this: ViewBase, options: BindingOptions, source?: unknown): void {
      const map = getBindingsMap(this);
      const existing = map.get(options.targetProperty);
      if (existing) {
        detachBindingListeners(this, existing);
        if (existing.boundEventHandler && isEventOrGesture(options.targetProperty, this)) {
          this.off(options.targetProperty, existing.boundEventHandler);
        }
      }

      const entry: ActiveBinding = {
        options,
        explicitSource: source,
        boundSource: undefined,
        updating: false,
      };
      map.set(options.targetProperty, entry);

      const activeSource = source !== undefined ? source : this.bindingContext;
      bindEntryToSource(this, entry, activeSource);
    };
  }

  if (typeof proto['unbind'] !== 'function') {
    proto['unbind'] = function unbind(this: ViewBase, property: string): void {
      const map = (this as unknown as Record<symbol, Map<string, ActiveBinding> | undefined>)[
        BINDINGS_MAP
      ];
      if (!map) {
        return;
      }
      const entry = map.get(property);
      if (!entry) {
        return;
      }
      detachBindingListeners(this, entry);
      if (entry.boundEventHandler && isEventOrGesture(property, this)) {
        this.off(property, entry.boundEventHandler);
      }
      map.delete(property);
    };
  }

  if (typeof proto['eachDescendant'] !== 'function') {
    proto['eachDescendant'] = function eachDescendant(
      this: ViewBase,
      callback: (child: ViewBase) => boolean,
    ): void {
      let stopped = false;
      const visit = (node: ViewBase): void => {
        node.eachChild((child) => {
          if (stopped) {
            return false;
          }
          if (callback(child) === false) {
            stopped = true;
            return false;
          }
          visit(child);
          return !stopped;
        });
      };
      visit(this);
    };
  }

  if (typeof proto['getViewById'] !== 'function') {
    proto['getViewById'] = function getViewById<T extends ViewBase = ViewBase>(
      this: ViewBase,
      id: string,
    ): T | undefined {
      if (this.id === id) {
        return this as unknown as T;
      }
      let found: ViewBase | undefined;
      this.eachDescendant((child) => {
        if (child.id === id) {
          found = child;
          return false;
        }
        return true;
      });
      return found as T | undefined;
    };
  }

  if (!('page' in proto)) {
    Object.defineProperty(proto, 'page', {
      configurable: true,
      get(this: ViewBase): unknown {
        let cursor: ViewBase | null = this.parent;
        while (cursor) {
          if ((cursor as { _isPage?: boolean })._isPage) {
            return cursor;
          }
          cursor = cursor.parent;
        }
        return undefined;
      },
    });
  }

  if (typeof proto['_addView'] !== 'function') {
    proto['_addView'] = function _addView(
      this: ViewBase,
      view: ViewBase,
      atIndex?: number,
    ): void {
      if (!view) {
        throw new Error('Expecting a valid View instance.');
      }
      if (view.parent === this) {
        return;
      }
      if (view.parent) {
        view.parent._removeView(view);
      }
      view.parent = this;

      for (const inheritedProp of getInheritedProperties(this)) {
        inheritedProp.propagateToChild(this, view);
      }

      if (this._isAddedToNativeVisualTree) {
        view._setupUI(this.kernelHost, atIndex);
        if (this.isLoaded) {
          view.onLoaded();
        }
      }
    };
  }

  if (typeof proto['_removeView'] !== 'function') {
    proto['_removeView'] = function _removeView(this: ViewBase, view: ViewBase): void {
      if (!view || view.parent !== this) {
        return;
      }
      if (view._isAddedToNativeVisualTree) {
        view._tearDownUI(true);
      } else if (view.isLoaded) {
        view.onUnloaded();
      }
      view.parent = null;
    };
  }

  if (typeof proto['_emit'] !== 'function') {
    proto['_emit'] = function _emit(this: ViewBase, eventNames: string): void {
      const events = eventNames.split(',');
      for (const raw of events) {
        const eventName = raw.trim();
        if (eventName) {
          this.notify({ eventName, object: this });
        }
      }
    };
  }
}

/** Standalone helper matching `@nativescript/core` `eachDescendant(view, callback)`. */
export function eachDescendant(view: ViewBase, callback: (child: ViewBase) => boolean): void {
  ensureViewBaseBindingSupport();
  view.eachDescendant(callback);
}

/** Standalone helper matching `@nativescript/core` `getViewById(view, id)`. */
export function getViewById<T extends ViewBase = ViewBase>(
  view: ViewBase,
  id: string,
): T | undefined {
  ensureViewBaseBindingSupport();
  return view.getViewById<T>(id);
}

// Install ViewBase compat binding & tree helpers upon module load.
ensureViewBaseBindingSupport();

declare module '../view.js' {
  interface ViewBase {
    bindingContext: any;
    _moduleName?: string | undefined;
    exports?: any;
    readonly page: any;
    bind(options: BindingOptions, source?: unknown): void;
    unbind(property: string): void;
    getViewById<T extends ViewBase = ViewBase>(id: string): T | undefined;
    eachDescendant(callback: (child: ViewBase) => boolean): void;
    _addView(view: ViewBase, atIndex?: number): void;
    _removeView(view: ViewBase): void;
    _emit(eventNames: string): void;
  }
}
