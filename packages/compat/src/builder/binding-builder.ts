/**
 * `@nativescript/core/ui/builder/binding-builder`-compatible binding expression parser
 * (`getBindingOptions`, `bindingConstants`, `parentsRegex`, `registerCompiledBinding`,
 * `getCompiledBinding`) plus full `@nativescript/core` `Binding` runtime (`bind`,
 * `unbind`, `bindingContext` inheritance, nested Observable paths, `$value`, `$parent`,
 * `$parents[N]`/`$parents['Type']`, pipe converters, app-level resources, two-way
 * sync, and `ViewBase` tree helpers).
 *
 * Zero MasonKit dependency; works identically headlessly in Node/Vitest and on Android.
 */

import { ensureViewGestureSupport } from '../gestures.js';
import { Observable, type EventData, type PropertyChangeData } from '../observable.js';
import {
  InheritedProperty,
  getInheritedProperties,
  getRegisteredProperties,
  unsetValue,
} from '../properties.js';
import { View, ViewBase } from '../view.js';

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
const parentParamRegex = /\[\s*(['"])*(\w*)\1\s*\]/;

const APPLICATION_RESOURCES_SYMBOL = Symbol.for('@ns-experiment/application-resources');
const TRACE_WRITE_SYMBOL = Symbol.for('@ns-experiment/trace-write');

/** Shared Application resources dictionary (syncs with `@ns-experiment/core` `Application.getResources()`). */
export function getApplicationResources(): Record<string, unknown> {
  const g = globalThis as Record<symbol | string, unknown>;
  let resources = g[APPLICATION_RESOURCES_SYMBOL] as Record<string, unknown> | undefined;
  if (!resources) {
    const appObj = g['__nsApplication'] as
      | { getResources?: () => Record<string, unknown> }
      | undefined;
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
  (globalThis as Record<symbol, unknown>)[APPLICATION_RESOURCES_SYMBOL] = resources;
}

function emitBindingTraceError(message: string): void {
  const g = globalThis as Record<symbol | string, unknown>;
  const traceWrite = g[TRACE_WRITE_SYMBOL] as
    | ((msg: unknown, category: string, type?: number) => void)
    | undefined;
  if (typeof traceWrite === 'function') {
    traceWrite(message, 'Binding', 3 /* TraceMessageType.error */);
    return;
  }
  const traceObj = g['__nsTrace'] as
    | { write?: (msg: unknown, category: string, type?: number) => void }
    | undefined;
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
 * Event / Gesture Detection Helpers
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

/* ============================================================================
 * Property Path Parsing & Parent Resolution
 * ============================================================================ */

const pathCache = new Map<string, readonly string[]>();

function parsePropertyPath(property: string | null | undefined): readonly string[] {
  if (!property) {
    return [];
  }
  const cached = pathCache.get(property);
  if (cached) {
    return cached;
  }

  const parentsMatches = property.match(parentsRegex);
  const result = property.replace(parentsRegex, 'parentsMatch').replace(/\]/g, '').split(/\.|\[/);
  let matchIdx = 0;
  for (let i = 0; i < result.length; i++) {
    if (result[i] === 'parentsMatch' && parentsMatches) {
      result[i] = parentsMatches[matchIdx++]!;
    }
  }

  pathCache.set(property, result);
  return result;
}

function getViewTypeName(view: ViewBase): string {
  const anyView = view as unknown as { typeName?: string };
  return anyView.typeName || view.constructor?.name || '';
}

function getViewCssType(view: ViewBase): string {
  const anyView = view as unknown as { cssType?: string };
  return (anyView.cssType || getViewTypeName(view)).toLowerCase();
}

function resolveParentView(
  target: ViewBase | undefined,
  token: string,
): { view: ViewBase | null; index: string | number | null } {
  if (!target) {
    return { view: null, index: null };
  }

  if (token === bindingConstants.parentValueKey) {
    return { view: target.parent ?? null, index: null };
  }

  if (token.startsWith(bindingConstants.parentsValueKey)) {
    let cursor: ViewBase | null = target.parent ?? null;
    const match = parentParamRegex.exec(token);
    const rawKey = match && match.length > 2 ? match[2]! : null;
    if (rawKey === null) {
      return { view: cursor, index: null };
    }

    if (rawKey !== '' && !Number.isNaN(Number(rawKey))) {
      let remaining = Number.parseInt(rawKey, 10);
      while (remaining > 0 && cursor) {
        cursor = cursor.parent ?? null;
        remaining--;
      }
      return { view: cursor, index: remaining === 0 ? rawKey : rawKey };
    }

    const normalized = rawKey.toLowerCase();
    while (
      cursor &&
      getViewTypeName(cursor) !== rawKey &&
      getViewCssType(cursor) !== normalized
    ) {
      cursor = cursor.parent ?? null;
    }
    return { view: cursor, index: rawKey };
  }

  return { view: null, index: null };
}

function collectParentsMap(target: ViewBase | undefined): Record<string, unknown> {
  const parents: Record<string, unknown> = Object.create(null) as Record<string, unknown>;
  let cursor = target?.parent ?? null;
  let idx = 0;
  while (cursor) {
    parents[String(idx)] = cursor.bindingContext;
    const typeName = getViewTypeName(cursor);
    if (typeName && !(typeName in parents)) {
      parents[typeName] = cursor.bindingContext;
    }
    const cssType = getViewCssType(cursor);
    if (cssType && !(cssType in parents)) {
      parents[cssType] = cursor.bindingContext;
    }
    idx++;
    cursor = cursor.parent ?? null;
  }
  return parents;
}

function readPropertyValue(obj: unknown, key: string): { found: boolean; value: unknown } {
  if (obj === null || obj === undefined) {
    return { found: false, value: undefined };
  }
  if (!key) {
    return { found: false, value: undefined };
  }
  if (obj instanceof Observable) {
    return { found: true, value: obj.get(key) };
  }
  const boxed = typeof obj === 'object' ? (obj as Record<string, unknown>) : (Object(obj) as Record<string, unknown>);
  if (key in boxed) {
    return { found: true, value: boxed[key] };
  }
  return { found: false, value: undefined };
}

function readPathFromSegments(
  root: unknown,
  segments: readonly string[],
  target?: ViewBase,
): { found: boolean; value: unknown; invalidProperty?: string } {
  if (segments.length === 0) {
    return { found: true, value: root };
  }

  let current: unknown = root;
  for (let i = 0; i < segments.length; i++) {
    const seg = segments[i]!;
    if (seg === bindingConstants.bindingValueKey) {
      continue;
    }
    if (
      seg === bindingConstants.parentValueKey ||
      seg.startsWith(bindingConstants.parentsValueKey)
    ) {
      const resolved = resolveParentView(target, seg);
      current = resolved.view ? resolved.view.bindingContext : undefined;
      continue;
    }
    if (!seg) {
      return { found: false, value: undefined, invalidProperty: seg };
    }
    if (current === null || current === undefined) {
      return { found: false, value: undefined };
    }
    const read = readPropertyValue(current, seg);
    if (!read.found && i === segments.length - 1) {
      return { found: false, value: undefined, invalidProperty: seg };
    }
    current = read.value;
  }

  return { found: true, value: current };
}

function writePathWithSegments(
  root: unknown,
  segments: readonly string[],
  value: unknown,
  target?: ViewBase,
): void {
  if (segments.length === 0 || root === null || root === undefined) {
    return;
  }

  let current: unknown = root;
  for (let i = 0; i < segments.length - 1; i++) {
    const seg = segments[i]!;
    if (seg === bindingConstants.bindingValueKey) {
      continue;
    }
    if (
      seg === bindingConstants.parentValueKey ||
      seg.startsWith(bindingConstants.parentsValueKey)
    ) {
      const resolved = resolveParentView(target, seg);
      current = resolved.view ? resolved.view.bindingContext : undefined;
      continue;
    }
    if (current === null || current === undefined) {
      return;
    }
    current = readPropertyValue(current, seg).value;
  }

  const leaf = segments[segments.length - 1]!;
  if (!leaf || leaf === bindingConstants.bindingValueKey || current === null || current === undefined) {
    return;
  }

  try {
    if (current instanceof Observable) {
      current.set(leaf, value);
    } else if (typeof current === 'object') {
      (current as Record<string, unknown>)[leaf] = value;
    }
  } catch (ex) {
    emitBindingTraceError(`Binding error while setting source property ${leaf}: ${String(ex)}`);
  }
}

/* ============================================================================
 * Expression Parser / Pipe Converter Rewriter / Evaluator
 * ============================================================================ */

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
  'RegExp',
  'parseInt',
  'parseFloat',
  'isNaN',
  'isFinite',
  'encodeURIComponent',
  'decodeURIComponent',
  '__nsPipe',
  '__nsBack',
]);

function applyPipeConverter(
  left: unknown,
  right: unknown,
  isBackConvert: boolean,
  ...args: unknown[]
): unknown {
  if (right !== null && right !== undefined && typeof right === 'object') {
    const conv = right as {
      toView?: (...a: unknown[]) => unknown;
      toModel?: (...a: unknown[]) => unknown;
    };
    if (typeof conv.toView === 'function' || typeof conv.toModel === 'function') {
      const fn = isBackConvert ? conv.toModel : conv.toView;
      return typeof fn === 'function' ? fn.call(right, left, ...args) : undefined;
    }
  }
  if (typeof right === 'function') {
    if (isBackConvert) {
      return undefined;
    }
    return (right as (...a: unknown[]) => unknown)(left, ...args);
  }
  if (typeof left === 'number' && typeof right === 'number' && args.length === 0) {
    return left | right;
  }
  throw new Error('Invalid converter syntax');
}

function splitTopLevelPipeSegments(expr: string): string[] {
  const segments: string[] = [];
  let start = 0;
  let parenDepth = 0;
  let bracketDepth = 0;
  let braceDepth = 0;
  let quote: string | null = null;

  for (let i = 0; i < expr.length; i++) {
    const ch = expr[i]!;
    if (quote) {
      if (ch === '\\') {
        i++;
      } else if (ch === quote) {
        quote = null;
      }
      continue;
    }
    if (ch === "'" || ch === '"' || ch === '`') {
      quote = ch;
      continue;
    }
    if (ch === '(') parenDepth++;
    else if (ch === ')') parenDepth--;
    else if (ch === '[') bracketDepth++;
    else if (ch === ']') bracketDepth--;
    else if (ch === '{') braceDepth++;
    else if (ch === '}') braceDepth--;
    else if (
      ch === '|' &&
      parenDepth === 0 &&
      bracketDepth === 0 &&
      braceDepth === 0 &&
      expr[i - 1] !== '|' &&
      expr[i + 1] !== '|' &&
      expr[i + 1] !== '='
    ) {
      segments.push(expr.slice(start, i));
      start = i + 1;
    }
  }

  segments.push(expr.slice(start));
  return segments;
}

function splitCallCalleeAndArgs(segment: string): { callee: string; args: string } | null {
  const trimmed = segment.trim();
  if (!trimmed.endsWith(')')) {
    return null;
  }
  // Find matching '(' for the trailing ')'
  let depth = 0;
  let quote: string | null = null;
  let openIdx = -1;
  for (let i = trimmed.length - 1; i >= 0; i--) {
    const ch = trimmed[i]!;
    if (quote) {
      if (ch === quote && trimmed[i - 1] !== '\\') {
        quote = null;
      }
      continue;
    }
    if (ch === "'" || ch === '"' || ch === '`') {
      quote = ch;
      continue;
    }
    if (ch === ')') {
      depth++;
    } else if (ch === '(') {
      depth--;
      if (depth === 0) {
        openIdx = i;
        break;
      }
    }
  }
  if (openIdx <= 0) {
    return null;
  }
  const callee = trimmed.slice(0, openIdx).trim();
  if (!callee) {
    return null;
  }
  const args = trimmed.slice(openIdx + 1, -1).trim();
  return { callee, args };
}

function rewritePipeExpressions(expr: string): string {
  // Rewrite nested parenthesized sub-expressions first if they contain single '|'
  if (expr.indexOf('|') === -1) {
    return expr;
  }

  const segments = splitTopLevelPipeSegments(expr);
  if (segments.length > 1) {
    let acc = rewritePipeExpressions(segments[0]!.trim());
    for (let i = 1; i < segments.length; i++) {
      const rhs = segments[i]!.trim();
      const call = splitCallCalleeAndArgs(rhs);
      if (call) {
        const calleeExpr = rewritePipeExpressions(call.callee);
        const argsExpr = call.args ? `, ${rewritePipeExpressions(call.args)}` : '';
        acc = `__nsPipe((${acc}), (${calleeExpr}), __nsBack${argsExpr})`;
      } else {
        const rhsExpr = rewritePipeExpressions(rhs);
        acc = `__nsPipe((${acc}), (${rhsExpr}), __nsBack)`;
      }
    }
    return acc;
  }

  // No top-level pipe, but check parenthesized subexpressions (e.g. `flag ? (a | conv) : b`)
  let out = '';
  let quote: string | null = null;
  for (let i = 0; i < expr.length; i++) {
    const ch = expr[i]!;
    if (quote) {
      out += ch;
      if (ch === '\\' && i + 1 < expr.length) {
        out += expr[++i]!;
      } else if (ch === quote) {
        quote = null;
      }
      continue;
    }
    if (ch === "'" || ch === '"' || ch === '`') {
      quote = ch;
      out += ch;
      continue;
    }
    if (ch === '(') {
      let depth = 1;
      let innerQuote: string | null = null;
      let j = i + 1;
      for (; j < expr.length && depth > 0; j++) {
        const c = expr[j]!;
        if (innerQuote) {
          if (c === '\\') {
            j++;
          } else if (c === innerQuote) {
            innerQuote = null;
          }
          continue;
        }
        if (c === "'" || c === '"' || c === '`') {
          innerQuote = c;
          continue;
        }
        if (c === '(') depth++;
        else if (c === ')') depth--;
      }
      if (depth === 0) {
        const inner = expr.slice(i + 1, j - 1);
        out += `(${rewritePipeExpressions(inner)})`;
        i = j - 1;
        continue;
      }
    }
    out += ch;
  }
  return out;
}

function stripStringLiteralsKeepTemplates(expr: string): string {
  let result = '';
  for (let i = 0; i < expr.length; i++) {
    const ch = expr[i]!;
    if (ch === "'" || ch === '"') {
      const q = ch;
      i++;
      while (i < expr.length) {
        if (expr[i] === '\\') {
          i += 2;
          continue;
        }
        if (expr[i] === q) {
          break;
        }
        i++;
      }
      result += '""';
      continue;
    }
    if (ch === '`') {
      i++;
      result += ' ';
      while (i < expr.length) {
        if (expr[i] === '\\') {
          i += 2;
          continue;
        }
        if (expr[i] === '$' && expr[i + 1] === '{') {
          i += 2;
          let depth = 1;
          const exprStart = i;
          while (i < expr.length && depth > 0) {
            if (expr[i] === '{') depth++;
            else if (expr[i] === '}') depth--;
            if (depth > 0) i++;
          }
          result += ' ' + stripStringLiteralsKeepTemplates(expr.slice(exprStart, i)) + ' ';
          continue;
        }
        if (expr[i] === '`') {
          break;
        }
        i++;
      }
      result += ' ';
      continue;
    }
    result += ch;
  }
  return result;
}

function extractIdentifiers(expr: string): string[] {
  const stripped = stripStringLiteralsKeepTemplates(expr);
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

function resolveIdentifierValue(
  id: string,
  context: unknown,
  target: ViewBase | undefined,
  sourceValue: unknown,
  changedModel: Record<string, unknown> | undefined,
  resources: Record<string, unknown>,
): unknown {
  if (changedModel && id in changedModel) {
    return changedModel[id];
  }
  if (id === bindingConstants.bindingValueKey) {
    return sourceValue !== undefined ? sourceValue : context;
  }
  if (id === bindingConstants.parentValueKey) {
    return target?.parent?.bindingContext;
  }
  if (id === bindingConstants.parentsValueKey) {
    return collectParentsMap(target);
  }

  if (context !== null && context !== undefined) {
    const read = readPropertyValue(context, id);
    if (read.found) {
      const val = read.value;
      if (typeof val === 'function') {
        return (val as (...args: unknown[]) => unknown).bind(context);
      }
      if (val !== undefined) {
        return val;
      }
      // Own property explicitly set to undefined / null on context takes precedence unless resource exists
      if (typeof context === 'object' && Object.prototype.hasOwnProperty.call(context, id)) {
        return val;
      }
    }
  }

  if (id in resources) {
    return resources[id];
  }

  const g = globalThis as Record<string, unknown>;
  if (id in g) {
    return g[id];
  }

  return undefined;
}

export function evaluateBindingExpression(
  expression: string,
  context: unknown,
  target?: ViewBase,
  sourceValue?: unknown,
  isBackConvert = false,
  changedModel?: Record<string, unknown>,
): unknown {
  const rewritten = rewritePipeExpressions(expression);
  const paramNames = extractIdentifiers(rewritten);
  const resources = getApplicationResources();
  const paramValues = paramNames.map((id) =>
    resolveIdentifierValue(id, context, target, sourceValue, changedModel, resources),
  );

  try {
    // eslint-disable-next-line @typescript-eslint/no-implied-eval
    const fn = new Function(
      '__nsPipe',
      '__nsBack',
      ...paramNames,
      `return (${rewritten});`,
    ) as (...args: unknown[]) => unknown;
    return fn(applyPipeConverter, isBackConvert, ...paramValues);
  } catch (ex) {
    emitBindingTraceError(`Binding expression error for "${expression}": ${String(ex)}`);
    return undefined;
  }
}

/* ============================================================================
 * Runtime Binding Engine & ViewBase `bindingContext` Inheritance
 * ============================================================================ */

interface HopListenerRecord {
  target: Observable;
  eventName: string;
  handler: (data: PropertyChangeData) => void;
}

interface ActiveBinding {
  options: BindingOptions;
  sourceProperties: readonly string[];
  sourceIsBindingContext: boolean;
  explicitSource: unknown;
  boundSource: unknown;
  hopListeners: HopListenerRecord[];
  parentContextListeners: Array<{ parent: ViewBase; handler: (data: PropertyChangeData) => void }>;
  targetListeners: HopListenerRecord[];
  boundEventHandler?: ((data: EventData) => void) | undefined;
  loadedHandler?: ((data: EventData) => void) | undefined;
  updating: boolean;
}

const BINDINGS_MAP = Symbol('ns:bindingsMap');
const PARENT_BC_HANDLER = Symbol('ns:parentBindingContextHandler');
const PARENT_BC_HOST = Symbol('ns:parentBindingContextHost');
const PENDING_PARENT_BC = Symbol('ns:pendingParentBindingContext');

function getBindingsMap(target: ViewBase): Map<string, ActiveBinding> {
  const host = target as unknown as Record<symbol, Map<string, ActiveBinding> | undefined>;
  let map = host[BINDINGS_MAP];
  if (!map) {
    map = new Map<string, ActiveBinding>();
    host[BINDINGS_MAP] = map;
  }
  return map;
}

function isRegisteredViewProperty(target: ViewBase, propName: string): boolean {
  const registered = getRegisteredProperties(target);
  for (let i = 0; i < registered.length; i++) {
    if (registered[i]!.name === propName) {
      return true;
    }
  }
  return false;
}

function clearSourceListeners(target: ViewBase, entry: ActiveBinding): void {
  for (const rec of entry.hopListeners) {
    rec.target.off(rec.eventName, rec.handler);
  }
  entry.hopListeners.length = 0;

  for (const rec of entry.parentContextListeners) {
    rec.parent.off('bindingContextChange', rec.handler);
  }
  entry.parentContextListeners.length = 0;

  if (entry.loadedHandler) {
    target.off(ViewBase.loadedEvent, entry.loadedHandler);
    entry.loadedHandler = undefined;
  }
}

function clearTargetListeners(entry: ActiveBinding): void {
  for (const rec of entry.targetListeners) {
    rec.target.off(rec.eventName, rec.handler);
  }
  entry.targetListeners.length = 0;
}

function detachAllListeners(target: ViewBase, entry: ActiveBinding): void {
  clearSourceListeners(target, entry);
  clearTargetListeners(entry);
}

function applyBindingValue(target: ViewBase, entry: ActiveBinding, nextValue: unknown): void {
  if (entry.updating) {
    return;
  }

  const prop = entry.options.targetProperty;
  if (isEventOrGesture(prop, target)) {
    const eventName = getEventOrGestureName(prop);
    if (entry.boundEventHandler) {
      target.off(eventName, entry.boundEventHandler);
      entry.boundEventHandler = undefined;
    }
    if (typeof nextValue === 'function') {
      const handler = nextValue as (data: EventData) => void;
      entry.boundEventHandler = handler;
      target.on(eventName, handler, target.bindingContext);
    }
    return;
  }

  const valueToApply =
    (nextValue === null || nextValue === undefined) && isRegisteredViewProperty(target, prop)
      ? unsetValue
      : nextValue;

  entry.updating = true;
  try {
    if (target instanceof Observable && !isRegisteredViewProperty(target, prop) && !(prop in target)) {
      target.set(prop, valueToApply);
    } else {
      (target as unknown as Record<string, unknown>)[prop] = valueToApply;
    }
  } catch (ex) {
    emitBindingTraceError(`Binding error while setting property ${prop}: ${String(ex)}`);
  } finally {
    entry.updating = false;
  }
}

function escapeRegExp(value: string): string {
  return value.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
}

function attachTargetTwoWayListeners(target: ViewBase, entry: ActiveBinding): void {
  clearTargetListeners(entry);

  if (
    entry.options.twoWay !== true ||
    isEventOrGesture(entry.options.targetProperty, target)
  ) {
    return;
  }

  const targetProp = entry.options.targetProperty;
  const handleTargetChange = (data: PropertyChangeData): void => {
    if (entry.updating || entry.boundSource === undefined || entry.boundSource === null) {
      return;
    }
    if (data.origin === 'inherited') {
      return;
    }
    if (data.eventName === Observable.propertyChangeEvent && data.propertyName !== targetProp) {
      return;
    }
    if (targetProp === 'bindingContext' && data.value !== target.bindingContext) {
      return;
    }

    let nextValue = data.value;
    if (entry.options.expression) {
      const srcProp = entry.options.sourceProperty ?? '';
      const updateExpr = srcProp
        ? entry.options.expression.replace(
            new RegExp(escapeRegExp(srcProp), 'g'),
            bindingConstants.newPropertyValueKey,
          )
        : entry.options.expression;
      const changedModel: Record<string, unknown> = {
        [bindingConstants.bindingValueKey]: nextValue,
        [bindingConstants.newPropertyValueKey]: nextValue,
      };
      if (srcProp && !srcProp.includes('.')) {
        changedModel[srcProp] = nextValue;
      }
      nextValue = evaluateBindingExpression(
        updateExpr,
        entry.boundSource,
        target,
        nextValue,
        true,
        changedModel,
      );
    }

    entry.updating = true;
    try {
      writePathWithSegments(entry.boundSource, entry.sourceProperties, nextValue, target);
    } finally {
      entry.updating = false;
    }
  };

  const specificEvent = `${targetProp}Change`;
  target.on(specificEvent, handleTargetChange);
  entry.targetListeners.push({ target, eventName: specificEvent, handler: handleTargetChange });

  target.on(Observable.propertyChangeEvent, handleTargetChange);
  entry.targetListeners.push({
    target,
    eventName: Observable.propertyChangeEvent,
    handler: handleTargetChange,
  });
}

function scheduleLoadedRebind(target: ViewBase, entry: ActiveBinding): void {
  if (entry.loadedHandler) {
    return;
  }
  const onLoaded = (): void => {
    entry.loadedHandler = undefined;
    const activeSource = entry.sourceIsBindingContext
      ? entry.options.targetProperty === 'bindingContext'
        ? target.parent?.bindingContext
        : target.bindingContext
      : entry.explicitSource;
    if (activeSource !== undefined && activeSource !== null) {
      bindEntryToSource(target, entry, activeSource);
    }
  };
  entry.loadedHandler = onLoaded;
  target.once(ViewBase.loadedEvent, onLoaded);
}

function expressionUsesParent(expr: string | undefined): boolean {
  return Boolean(
    expr &&
      (expr.includes(bindingConstants.parentValueKey) ||
        expr.includes(bindingConstants.parentsValueKey)),
  );
}

function wireExpressionParentListeners(target: ViewBase, entry: ActiveBinding): boolean {
  const expr = entry.options.expression;
  if (!expr || !expressionUsesParent(expr)) {
    return true;
  }

  let allResolved = true;
  const parentsTokens = expr.match(parentsRegex) ?? [];
  const seenParents = new Set<ViewBase>();

  const hookParent = (parentView: ViewBase | null): void => {
    if (!parentView) {
      allResolved = false;
      return;
    }
    if (seenParents.has(parentView)) {
      return;
    }
    seenParents.add(parentView);

    const onParentBcChanged = (): void => {
      if (entry.updating) {
        return;
      }
      bindEntryToSource(target, entry, entry.boundSource);
    };
    parentView.on('bindingContextChange', onParentBcChanged);
    entry.parentContextListeners.push({ parent: parentView, handler: onParentBcChanged });

    const parentCtx = parentView.bindingContext;
    if (parentCtx instanceof Observable) {
      const onParentCtxProp = (): void => {
        if (entry.updating) {
          return;
        }
        evaluateAndApply(target, entry, entry.boundSource);
      };
      parentCtx.on(Observable.propertyChangeEvent, onParentCtxProp);
      entry.hopListeners.push({
        target: parentCtx,
        eventName: Observable.propertyChangeEvent,
        handler: onParentCtxProp,
      });
    }
  };

  let remainingExpr = expr;
  for (const token of parentsTokens) {
    remainingExpr = remainingExpr.replace(token, '');
    hookParent(resolveParentView(target, token).view);
  }
  if (remainingExpr.includes(bindingConstants.parentValueKey)) {
    hookParent(resolveParentView(target, bindingConstants.parentValueKey).view);
  }

  return allResolved;
}

function evaluateAndApply(target: ViewBase, entry: ActiveBinding, source: unknown): void {
  const { options } = entry;
  let value: unknown;

  if (options.compiled) {
    if (typeof options.compiled.evaluate === 'function') {
      value = options.compiled.evaluate(source, target);
    } else if (typeof options.compiled.get === 'function') {
      value = options.compiled.get(source, source);
    }
  } else if (options.expression) {
    value = evaluateBindingExpression(options.expression, source, target, source, false);
  } else {
    const read = readPathFromSegments(source, entry.sourceProperties, target);
    if (!read.found && read.invalidProperty !== undefined) {
      emitBindingTraceError(
        `Property: '${read.invalidProperty}' is invalid or does not exist. SourceProperty: '${options.sourceProperty}'`,
      );
      return;
    }
    value = read.value;
  }

  applyBindingValue(target, entry, value);
}

function wireSourceHops(
  target: ViewBase,
  entry: ActiveBinding,
  startObject: unknown,
  startHopIndex: number,
): void {
  const segments = entry.sourceProperties;
  if (segments.length === 0) {
    if (startObject instanceof Observable && entry.options.expression) {
      const handler = (): void => {
        if (!entry.updating) {
          evaluateAndApply(target, entry, entry.boundSource);
        }
      };
      startObject.on(Observable.propertyChangeEvent, handler);
      entry.hopListeners.push({
        target: startObject,
        eventName: Observable.propertyChangeEvent,
        handler,
      });
    }
    return;
  }

  let current: unknown = startObject;

  for (let i = startHopIndex; i < segments.length; i++) {
    const seg = segments[i]!;
    let currentChanged = false;

    if (seg === bindingConstants.bindingValueKey) {
      currentChanged = true;
    } else if (
      seg === bindingConstants.parentValueKey ||
      seg.startsWith(bindingConstants.parentsValueKey)
    ) {
      const resolved = resolveParentView(target, seg);
      if (resolved.view) {
        const parentView = resolved.view;
        const onParentBcChanged = (): void => {
          if (!entry.updating) {
            bindEntryToSource(target, entry, entry.boundSource);
          }
        };
        parentView.on('bindingContextChange', onParentBcChanged);
        entry.parentContextListeners.push({ parent: parentView, handler: onParentBcChanged });
        current = parentView.bindingContext;
      } else {
        scheduleLoadedRebind(target, entry);
        return;
      }
      currentChanged = true;
    }

    if (current === null || current === undefined) {
      return;
    }

    if (current instanceof Observable) {
      const hopIndex = i;
      const expectedProp = seg;
      const isWildcardValueHop =
        expectedProp === bindingConstants.bindingValueKey && hopIndex === segments.length - 1;
      const shouldListen = !currentChanged || isWildcardValueHop;

      if (shouldListen) {
        const hopHandler = (data: PropertyChangeData): void => {
          if (entry.updating) {
            return;
          }
          if (
            !isWildcardValueHop &&
            !entry.options.expression &&
            data.propertyName !== expectedProp
          ) {
            return;
          }
          if (
            !isWildcardValueHop &&
            entry.options.expression &&
            hopIndex > 0 &&
            data.propertyName !== expectedProp
          ) {
            return;
          }

          if (entry.options.expression) {
            if (hopIndex < segments.length - 1 && data.propertyName === expectedProp) {
              // Re-wire downstream hops if an intermediate object changed
              bindEntryToSource(target, entry, entry.boundSource);
              return;
            }
            evaluateAndApply(target, entry, entry.boundSource);
            return;
          }

          if (hopIndex === segments.length - 1) {
            applyBindingValue(target, entry, data.value);
            return;
          }

          // Intermediate hop changed: compute leaf from data.value and re-wire downstream hops
          const tailSegments = segments.slice(hopIndex + 1);
          const read = readPathFromSegments(data.value, tailSegments, target);
          applyBindingValue(target, entry, read.value);

          // Re-wire all hops cleanly from boundSource without re-evaluating target
          clearSourceListeners(target, entry);
          wireSourceHops(target, entry, entry.boundSource, 0);
        };

        current.on(Observable.propertyChangeEvent, hopHandler);
        entry.hopListeners.push({
          target: current,
          eventName: Observable.propertyChangeEvent,
          handler: hopHandler,
        });

        if (current._isViewBase && !isWildcardValueHop && expectedProp) {
          const changeEvent = `${expectedProp}Change`;
          current.on(changeEvent, hopHandler);
          entry.hopListeners.push({
            target: current,
            eventName: changeEvent,
            handler: hopHandler,
          });
        }
      }
    }

    // Do NOT dereference the leaf property (prevents redundant getter invocations)
    if (!currentChanged && i < segments.length - 1) {
      current = readPropertyValue(current, seg).value;
    }
  }
}

function bindEntryToSource(target: ViewBase, entry: ActiveBinding, source: unknown): void {
  clearSourceListeners(target, entry);
  entry.boundSource = source;

  if (source === undefined || source === null) {
    if (!entry.sourceIsBindingContext) {
      evaluateAndApply(target, entry, source);
    }
    return;
  }

  // Evaluate first (so getter side-effects during initial read don't re-trigger our listener)
  const parentsReady = wireExpressionParentListeners(target, entry);
  if (parentsReady) {
    evaluateAndApply(target, entry, source);
  } else {
    scheduleLoadedRebind(target, entry);
  }

  // Wire listeners for subsequent changes
  wireSourceHops(target, entry, source, 0);
}

function clearEntryBinding(target: ViewBase, entry: ActiveBinding): void {
  clearSourceListeners(target, entry);
  entry.boundSource = undefined;
  applyBindingValue(target, entry, undefined);
}

function attachParentBindingContextListener(target: ViewBase): void {
  const host = target as unknown as Record<symbol, unknown>;
  const prevParent = host[PARENT_BC_HOST] as ViewBase | undefined;
  const prevHandler = host[PARENT_BC_HANDLER] as
    | ((data: PropertyChangeData) => void)
    | undefined;
  if (prevParent && prevHandler) {
    prevParent.off('bindingContextChange', prevHandler);
    host[PARENT_BC_HOST] = undefined;
    host[PARENT_BC_HANDLER] = undefined;
  }

  const parent = target.parent;
  if (!parent) {
    host[PENDING_PARENT_BC] = true;
    return;
  }

  host[PENDING_PARENT_BC] = false;
  const handler = (data: PropertyChangeData): void => {
    // Ignore stale notifications if parent.bindingContext already moved on
    if (data.value !== parent.bindingContext) {
      return;
    }
    const map = getBindingsMap(target);
    const bcEntry = map.get('bindingContext');
    if (bcEntry && bcEntry.sourceIsBindingContext) {
      const nextCtx = parent.bindingContext;
      if (nextCtx === undefined || nextCtx === null) {
        clearEntryBinding(target, bcEntry);
      } else {
        bindEntryToSource(target, bcEntry, nextCtx);
      }
    }
  };

  host[PARENT_BC_HOST] = parent;
  host[PARENT_BC_HANDLER] = handler;
  parent.on('bindingContextChange', handler);
}

function detachParentBindingContextListener(target: ViewBase): void {
  const host = target as unknown as Record<symbol, unknown>;
  const prevParent = host[PARENT_BC_HOST] as ViewBase | undefined;
  const prevHandler = host[PARENT_BC_HANDLER] as
    | ((data: PropertyChangeData) => void)
    | undefined;
  if (prevParent && prevHandler) {
    prevParent.off('bindingContextChange', prevHandler);
  }
  host[PARENT_BC_HOST] = undefined;
  host[PARENT_BC_HANDLER] = undefined;
  host[PENDING_PARENT_BC] = false;
}

function updateBindingsForContext(target: ViewBase, newContext: unknown): void {
  const host = target as unknown as Record<symbol, unknown>;
  const map = host[BINDINGS_MAP] as Map<string, ActiveBinding> | undefined;
  if (!map || map.size === 0) {
    return;
  }

  // If this view has a deferred `bindingContext` binding waiting for a parent, wire it now!
  const bcEntry = map.get('bindingContext');
  if (bcEntry && bcEntry.sourceIsBindingContext && host[PENDING_PARENT_BC] && target.parent) {
    attachParentBindingContextListener(target);
    const parentCtx = target.parent.bindingContext;
    if (parentCtx !== undefined && parentCtx !== null) {
      bindEntryToSource(target, bcEntry, parentCtx);
      // Applying bcEntry updated `target.bindingContext` and already refreshed sibling bindings
      return;
    }
  }

  for (const entry of map.values()) {
    if (!entry.sourceIsBindingContext) {
      continue;
    }
    // `bindingContext` target bindings track parent's bindingContext, NOT target's own!
    if (entry.options.targetProperty === 'bindingContext') {
      continue;
    }
    // Guard against stale outer propagation if an earlier binding changed target.bindingContext
    if (target.bindingContext !== newContext) {
      return;
    }
    if (newContext === undefined || newContext === null) {
      clearEntryBinding(target, entry);
    } else {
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
 * `bind`/`unbind`, `getViewById`, `eachDescendant`, `eachChildView`, `page`, `_addView`,
 * `_removeView`, `typeName`, `cssType`, and `_emit` onto `ViewBase.prototype` without
 * modifying `packages/compat/src/view.ts`.
 */
export function ensureViewBaseBindingSupport(): void {
  if (viewBaseSupportInstalled) {
    return;
  }
  viewBaseSupportInstalled = true;

  ensureViewGestureSupport();

  const proto = ViewBase.prototype as unknown as Record<string, unknown>;

  if (!('bindingContext' in proto)) {
    bindingContextProperty.register(ViewBase);
  }

  if (!('typeName' in proto)) {
    Object.defineProperty(proto, 'typeName', {
      configurable: true,
      get(this: ViewBase): string {
        return this.constructor?.name ?? '';
      },
    });
  }

  if (!('cssType' in proto)) {
    Object.defineProperty(proto, 'cssType', {
      configurable: true,
      get(this: ViewBase): string {
        return (this.constructor?.name ?? '').toLowerCase();
      },
    });
  }

  if (typeof proto['eachChildView'] !== 'function') {
    proto['eachChildView'] = function eachChildView(
      this: ViewBase,
      callback: (child: View) => boolean,
    ): void {
      this.eachChild((child) => {
        if (child instanceof View) {
          return callback(child);
        }
        return true;
      });
    };
  }

  if (typeof proto['bind'] !== 'function') {
    proto['bind'] = function bind(
      this: ViewBase,
      options: BindingOptions,
      source?: unknown,
    ): void {
      const targetProperty = options.targetProperty;
      this.unbind(targetProperty);

      const map = getBindingsMap(this);
      const sourceIsBindingContext = arguments.length < 2 || source === undefined;
      const entry: ActiveBinding = {
        options,
        sourceProperties: parsePropertyPath(options.sourceProperty),
        sourceIsBindingContext,
        explicitSource: source,
        boundSource: undefined,
        hopListeners: [],
        parentContextListeners: [],
        targetListeners: [],
        updating: false,
      };
      map.set(targetProperty, entry);

      attachTargetTwoWayListeners(this, entry);

      let activeSource: unknown;
      if (sourceIsBindingContext) {
        if (targetProperty === 'bindingContext') {
          attachParentBindingContextListener(this);
          activeSource = this.parent ? this.parent.bindingContext : this.bindingContext;
        } else {
          activeSource = this.bindingContext;
        }
      } else {
        activeSource = source;
      }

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
      detachAllListeners(this, entry);
      if (entry.boundEventHandler && isEventOrGesture(property, this)) {
        this.off(getEventOrGestureName(property), entry.boundEventHandler);
      }
      if (entry.sourceIsBindingContext && property === 'bindingContext') {
        detachParentBindingContextListener(this);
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

      const viewHost = view as unknown as Record<symbol, unknown>;
      if (viewHost[PENDING_PARENT_BC]) {
        attachParentBindingContextListener(view);
      }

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
    readonly typeName: string;
    readonly cssType: string;
    bind(options: BindingOptions, source?: unknown): void;
    unbind(property: string): void;
    getViewById<T extends ViewBase = ViewBase>(id: string): T | undefined;
    eachDescendant(callback: (child: ViewBase) => boolean): void;
    _addView(view: ViewBase, atIndex?: number): void;
    _removeView(view: ViewBase): void;
    _emit(eventNames: string): void;
  }
}
