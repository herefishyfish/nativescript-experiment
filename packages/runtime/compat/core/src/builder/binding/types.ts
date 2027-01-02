/**
 * Core types, constants, XML binding option parsing, event/gesture detection,
 * and shared Application resources / Trace hooks for binding-builder.
 */

import type { ViewBase } from '../../view.js';

export interface CompiledBinding {
  evaluate?: ((context: unknown, target?: ViewBase) => unknown) | undefined;
  get?: ((context: unknown, changedModel?: unknown) => unknown) | undefined;
  back?: ((context: unknown, changedModel?: unknown) => unknown) | undefined;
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

const APPLICATION_RESOURCES_SYMBOL = Symbol.for('@ns-experiment/application-resources');
const TRACE_WRITE_SYMBOL = Symbol.for('@ns-experiment/trace-write');

interface BindingGlobalBridge {
  [APPLICATION_RESOURCES_SYMBOL]?: Record<string, unknown>;
  [TRACE_WRITE_SYMBOL]?: (msg: unknown, category: string, type?: number) => void;
  __nsApplication?: { getResources?: () => Record<string, unknown> };
  __nsTrace?: { write?: (msg: unknown, category: string, type?: number) => void };
}

function getBindingGlobalBridge(): BindingGlobalBridge {
  return globalThis as unknown as BindingGlobalBridge;
}

/** Shared Application resources dictionary (syncs with `@ns-experiment/core` `Application.getResources()`). */
export function getApplicationResources(): Record<string, unknown> {
  const g = getBindingGlobalBridge();
  let resources = g[APPLICATION_RESOURCES_SYMBOL];
  if (!resources || typeof resources !== 'object') {
    const appObj = g.__nsApplication;
    if (appObj && typeof appObj.getResources === 'function') {
      resources = appObj.getResources();
    } else {
      resources = {};
    }
    g[APPLICATION_RESOURCES_SYMBOL] = resources;
  }
  return resources;
}

export function setApplicationResources(resources: Record<string, unknown>): void {
  getBindingGlobalBridge()[APPLICATION_RESOURCES_SYMBOL] = resources;
}

export function emitBindingTraceError(message: string): void {
  const g = getBindingGlobalBridge();
  const traceWrite = g[TRACE_WRITE_SYMBOL];
  if (typeof traceWrite === 'function') {
    traceWrite(message, 'Binding', 3 /* TraceMessageType.error */);
    return;
  }
  const traceObj = g.__nsTrace;
  if (traceObj && typeof traceObj.write === 'function') {
    traceObj.write(message, 'Binding', 3);
  }
}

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
    if (ch === '"' && !singleQuoteBlock) {
      doubleQuoteBlock = !doubleQuoteBlock;
    }
    if (ch === "'" && !doubleQuoteBlock) {
      singleQuoteBlock = !singleQuoteBlock;
    }
    if (!singleQuoteBlock && !doubleQuoteBlock) {
      if (ch === '(' || ch === '[' || ch === '{') {
        skipComma++;
      } else if (ch === ')' || ch === ']' || ch === '}') {
        skipComma--;
      } else if (ch === ',' && skipComma === 0) {
        result.push(value.substring(indexReached, i));
        indexReached = i + 1;
      }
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

export function getEventOrGestureName(name: string): string {
  return name.indexOf('on') === 0 ? name.slice(2) : name;
}

export function isGesture(eventOrGestureName: string): boolean {
  const t = eventOrGestureName.trim().toLowerCase();
  return (
    t === 'tap' ||
    t === 'doubletap' ||
    t === 'pinch' ||
    t === 'pan' ||
    t === 'swipe' ||
    t === 'rotation' ||
    t === 'longpress' ||
    t === 'touch'
  );
}

export function isEventOrGesture(name: string, instance: unknown): boolean {
  if (!name || typeof name !== 'string') {
    return false;
  }
  const normalized = getEventOrGestureName(name);
  if (KNOWN_EVENTS.has(name) || KNOWN_EVENTS.has(normalized) || isGesture(normalized)) {
    return true;
  }
  const ctor =
    instance && typeof instance === 'object'
      ? ((instance as { constructor?: Record<string, unknown> }).constructor ?? null)
      : null;
  if (ctor && (`${normalized}Event` in ctor || `${name}Event` in ctor)) {
    return true;
  }
  return false;
}
