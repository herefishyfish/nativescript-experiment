/**
 * Zero-`eval` binding expression parser, safe recursive-descent evaluator,
 * converter pipe resolver, and two-way binding write-back for `@ns-experiment/xml`.
 */

import { getResources } from '@ns-experiment/core';
import { compileExpression, type ExprNode } from './binding-parser.js';
import { Observable, ObservableArray, isObservable, isObservableArray } from './observable.js';

export type InterpolationPart =
  | { readonly kind: 'text'; readonly value: string }
  | { readonly kind: 'expr'; readonly expression: string };

export type BindingSpec =
  | { readonly kind: 'literal'; readonly value: string }
  | { readonly kind: 'expression'; readonly expression: string; readonly twoWay: boolean }
  | { readonly kind: 'interpolation'; readonly parts: readonly InterpolationPart[] };

export interface XmlAncestorScope {
  readonly tag: string;
  readonly bindingContext: unknown;
}

export type XmlConverter =
  | ((value: unknown, ...args: unknown[]) => unknown)
  | {
      readonly toView: (value: unknown, ...args: unknown[]) => unknown;
      readonly toModel?: ((value: unknown, ...args: unknown[]) => unknown) | undefined;
    };

export interface BindingEvalScope {
  readonly bindingContext: unknown;
  readonly $value?: unknown;
  readonly $index?: number | undefined;
  readonly $parent?: unknown;
  readonly $parents?: readonly XmlAncestorScope[] | Readonly<Record<string, unknown>> | undefined;
  readonly $event?: unknown;
  readonly codeBehind?: Readonly<Record<string, unknown>> | undefined;
  readonly converters?: Readonly<Record<string, XmlConverter>> | undefined;
  readonly onReadObservable?: ((obs: Observable, propertyName?: string) => void) | undefined;
}

const BLOCKED_PROPS = new Set<string>(['__proto__', 'constructor', 'prototype']);
const READONLY_IDENTIFIERS = new Set<string>([
  'true',
  'false',
  'null',
  'undefined',
  'this',
  '$context',
  '$index',
  '$parent',
  '$parents',
  '$event',
]);

function isAssignableAst(node: ExprNode): boolean {
  if (node.kind === 'ident') {
    return !READONLY_IDENTIFIERS.has(node.name);
  }
  if (node.kind === 'member') {
    if (BLOCKED_PROPS.has(node.property)) return false;
    return isAssignableAst(node.object) || isParentRoot(node.object);
  }
  if (node.kind === 'index') {
    return isAssignableAst(node.object) || isParentRoot(node.object);
  }
  return false;
}

function isParentRoot(node: ExprNode): boolean {
  if (node.kind === 'ident') {
    return node.name === '$parent' || node.name === 'this' || node.name === '$context';
  }
  if (node.kind === 'index' && node.object.kind === 'ident' && node.object.name === '$parents') {
    return true;
  }
  return false;
}

/* ============================================================================
 * Attribute Binding Spec Parser
 * ============================================================================ */

function splitTopLevelBindingOptions(inner: string): { expression: string; twoWay?: boolean } {
  let parenDepth = 0;
  let bracketDepth = 0;
  let quote: number | null = null;
  let firstComma = -1;

  for (let i = 0; i < inner.length; i++) {
    const ch = inner.charCodeAt(i);
    if (quote !== null) {
      if (ch === 92 /* \ */) {
        i++;
        continue;
      }
      if (ch === quote) quote = null;
      continue;
    }
    if (ch === 34 || ch === 39) {
      quote = ch;
    } else if (ch === 40) {
      parenDepth++;
    } else if (ch === 41 && parenDepth > 0) {
      parenDepth--;
    } else if (ch === 91) {
      bracketDepth++;
    } else if (ch === 93 && bracketDepth > 0) {
      bracketDepth--;
    } else if (ch === 44 /* , */ && parenDepth === 0 && bracketDepth === 0) {
      firstComma = i;
      break;
    }
  }

  if (firstComma === -1) {
    return { expression: inner.trim() };
  }

  const expression = inner.slice(0, firstComma).trim();
  const rest = inner.slice(firstComma + 1);
  let twoWay: boolean | undefined;
  for (const part of rest.split(',')) {
    const trimmed = part.trim();
    const eq = trimmed.indexOf('=');
    if (eq !== -1) {
      const k = trimmed.slice(0, eq).trim();
      const v = trimmed.slice(eq + 1).trim().toLowerCase();
      if (k === 'twoWay') {
        twoWay = v === 'true' || v === '1';
      }
    } else if (trimmed === 'twoWay') {
      twoWay = true;
    }
  }
  return twoWay !== undefined ? { expression, twoWay } : { expression };
}

function findClosingMustache(raw: string, startAfterOpen: number): number {
  let quote: number | null = null;
  for (let i = startAfterOpen; i < raw.length - 1; i++) {
    const ch = raw.charCodeAt(i);
    if (quote !== null) {
      if (ch === 92 /* \ */) {
        i++;
        continue;
      }
      if (ch === quote) quote = null;
      continue;
    }
    if (ch === 34 || ch === 39) {
      quote = ch;
      continue;
    }
    if (ch === 125 /* } */ && raw.charCodeAt(i + 1) === 125) {
      return i;
    }
  }
  return -1;
}

/**
 * Parses an XML attribute value into `literal`, `expression`, or `interpolation`.
 */
export function parseBindingAttribute(raw: string): BindingSpec {
  const firstOpen = raw.indexOf('{{');
  if (firstOpen === -1) {
    return { kind: 'literal', value: raw };
  }

  const parts: InterpolationPart[] = [];
  let cursor = 0;
  let exprCount = 0;

  while (cursor < raw.length) {
    const open = raw.indexOf('{{', cursor);
    if (open === -1) {
      if (cursor < raw.length) {
        parts.push({ kind: 'text', value: raw.slice(cursor) });
      }
      break;
    }
    const close = findClosingMustache(raw, open + 2);
    if (close === -1) {
      // Unclosed {{ -> treat remainder as literal text
      if (parts.length === 0) {
        return { kind: 'literal', value: raw };
      }
      parts.push({ kind: 'text', value: raw.slice(cursor) });
      break;
    }
    if (open > cursor) {
      parts.push({ kind: 'text', value: raw.slice(cursor, open) });
    }
    const inner = raw.slice(open + 2, close);
    parts.push({ kind: 'expr', expression: inner.trim() });
    exprCount++;
    cursor = close + 2;
  }

  if (exprCount === 0) {
    return { kind: 'literal', value: raw };
  }

  if (parts.length === 1 && parts[0]?.kind === 'expr') {
    const parsed = splitTopLevelBindingOptions(parts[0].expression);
    let twoWay = parsed.twoWay;
    if (twoWay === undefined) {
      try {
        twoWay = isAssignableAst(compileExpression(parsed.expression));
      } catch {
        twoWay = false;
      }
    }
    return {
      kind: 'expression',
      expression: parsed.expression,
      twoWay,
    };
  }

  return { kind: 'interpolation', parts };
}

/* ============================================================================
 * Safe Evaluator & Two-Way Write-Back
 * ============================================================================ */

const PARENTS_SENTINEL = Symbol('NS_XML_PARENTS');

function hasOwnOrObservableProp(obj: unknown, key: string): boolean {
  if (obj === null || obj === undefined || BLOCKED_PROPS.has(key)) return false;
  if (typeof obj !== 'object' && typeof obj !== 'function') return false;
  if (isObservable(obj)) {
    return obj.get(key) !== undefined || key in obj;
  }
  return key in obj;
}

function readMember(
  target: unknown,
  key: string | number,
  scope: BindingEvalScope,
): unknown {
  if (target === null || target === undefined) return undefined;
  const keyStr = String(key);
  if (BLOCKED_PROPS.has(keyStr)) return undefined;

  if (typeof target === 'object' && target !== null && PARENTS_SENTINEL in target) {
    return resolveParentsLookup(scope.$parents, key);
  }

  if (isObservableArray(target)) {
    scope.onReadObservable?.(target);
    if (typeof key === 'number' || /^\d+$/.test(keyStr)) {
      const idx = typeof key === 'number' ? key : Number.parseInt(keyStr, 10);
      if (idx >= 0 && idx < target.length) return target.getItem(idx);
    }
    if (keyStr === 'length') return target.length;
    return Reflect.get(target, keyStr);
  }

  if (isObservable(target)) {
    scope.onReadObservable?.(target, keyStr);
    const val = target.get(keyStr);
    if (val !== undefined) return val;
    return Reflect.get(target, keyStr);
  }

  if (typeof target === 'object' || typeof target === 'function' || typeof target === 'string') {
    return Reflect.get(Object(target), key);
  }

  return undefined;
}

function resolveParentsLookup(
  parents: BindingEvalScope['$parents'],
  key: string | number,
): unknown {
  if (!parents) return undefined;
  if (Array.isArray(parents)) {
    if (typeof key === 'number' || /^\d+$/.test(String(key))) {
      const idx = typeof key === 'number' ? key : Number.parseInt(String(key), 10);
      const entry = parents[idx];
      if (!entry) return undefined;
      return typeof entry === 'object' && entry !== null && 'bindingContext' in entry
        ? (entry as XmlAncestorScope).bindingContext
        : entry;
    }
    const targetTag = String(key).toLowerCase();
    for (const entry of parents) {
      if (
        typeof entry === 'object' &&
        entry !== null &&
        'tag' in entry &&
        String((entry as XmlAncestorScope).tag).toLowerCase() === targetTag
      ) {
        return (entry as XmlAncestorScope).bindingContext;
      }
    }
    return undefined;
  }
  if (typeof parents === 'object' && !BLOCKED_PROPS.has(String(key))) {
    return Reflect.get(parents, String(key));
  }
  return undefined;
}

function resolveIdentWithOwner(
  name: string,
  scope: BindingEvalScope,
  forCall: boolean,
): { value: unknown; owner: unknown } {
  if (name === 'this' || name === '$context') {
    return { value: scope.bindingContext, owner: scope.bindingContext };
  }
  if (name === '$value') {
    const v = scope.$value !== undefined ? scope.$value : scope.bindingContext;
    return { value: v, owner: scope.bindingContext };
  }
  if (name === '$index') {
    return { value: scope.$index, owner: undefined };
  }
  if (name === '$event') {
    return { value: scope.$event, owner: undefined };
  }
  if (name === '$parent') {
    return { value: scope.$parent, owner: scope.$parent };
  }
  if (name === '$parents') {
    return { value: { [PARENTS_SENTINEL]: true }, owner: undefined };
  }
  if (BLOCKED_PROPS.has(name)) {
    return { value: undefined, owner: undefined };
  }

  const ctx = scope.bindingContext;
  if (isObservable(ctx)) {
    scope.onReadObservable?.(ctx, name);
  }
  if (hasOwnOrObservableProp(ctx, name)) {
    return { value: readMember(ctx, name, scope), owner: ctx };
  }

  if (forCall && Array.isArray(scope.$parents)) {
    for (const entry of scope.$parents) {
      const anc =
        typeof entry === 'object' && entry !== null && 'bindingContext' in entry
          ? (entry as XmlAncestorScope).bindingContext
          : entry;
      if (hasOwnOrObservableProp(anc, name)) {
        return { value: readMember(anc, name, scope), owner: anc };
      }
    }
  }

  if (scope.codeBehind && hasOwnOrObservableProp(scope.codeBehind, name)) {
    return { value: Reflect.get(scope.codeBehind, name), owner: scope.codeBehind };
  }

  return { value: undefined, owner: undefined };
}

function resolveConverter(name: string, scope: BindingEvalScope): XmlConverter | undefined {
  if (BLOCKED_PROPS.has(name)) return undefined;
  const fromScope = scope.converters?.[name];
  if (fromScope !== undefined) return fromScope;

  if (scope.bindingContext && typeof scope.bindingContext === 'object') {
    const direct = readMember(scope.bindingContext, name, scope);
    if (isConverterLike(direct)) return direct;
    const nested = readMember(scope.bindingContext, 'converters', scope);
    if (nested && typeof nested === 'object') {
      const found = Reflect.get(nested, name);
      if (isConverterLike(found)) return found;
    }
  }

  if (scope.codeBehind) {
    const cbVal = Reflect.get(scope.codeBehind, name);
    if (isConverterLike(cbVal)) return cbVal;
  }

  try {
    const resources = getResources() as Record<string, unknown>;
    const resVal = resources[name];
    if (isConverterLike(resVal)) return resVal;
  } catch {
    // Ignore when resources aren't initialized
  }
  return undefined;
}

function isConverterLike(value: unknown): value is XmlConverter {
  if (typeof value === 'function') return true;
  if (typeof value === 'object' && value !== null) {
    return typeof (value as { toView?: unknown }).toView === 'function';
  }
  return false;
}

function evalNode(node: ExprNode, scope: BindingEvalScope): unknown {
  switch (node.kind) {
    case 'literal':
      return node.value;

    case 'ident':
      return resolveIdentWithOwner(node.name, scope, false).value;

    case 'member': {
      const obj = evalNode(node.object, scope);
      return readMember(obj, node.property, scope);
    }

    case 'index': {
      const obj = evalNode(node.object, scope);
      const key = evalNode(node.index, scope);
      if (typeof key !== 'string' && typeof key !== 'number') {
        return readMember(obj, String(key), scope);
      }
      return readMember(obj, key, scope);
    }

    case 'call': {
      const args = node.args.map((a) => evalNode(a, scope));
      let fn: unknown;
      let thisArg: unknown;

      if (node.callee.kind === 'ident') {
        const resolved = resolveIdentWithOwner(node.callee.name, scope, true);
        fn = resolved.value;
        thisArg = resolved.owner;
      } else if (node.callee.kind === 'member') {
        thisArg = evalNode(node.callee.object, scope);
        fn = readMember(thisArg, node.callee.property, scope);
      } else if (node.callee.kind === 'index') {
        thisArg = evalNode(node.callee.object, scope);
        const key = evalNode(node.callee.index, scope);
        fn = readMember(thisArg, typeof key === 'number' ? key : String(key), scope);
      } else {
        fn = evalNode(node.callee, scope);
      }

      if (typeof fn !== 'function') {
        return undefined;
      }
      return (fn as (...callArgs: unknown[]) => unknown).apply(thisArg, args);
    }

    case 'unary': {
      const v = evalNode(node.operand, scope);
      if (node.op === '!') return !v;
      if (node.op === '-') return -Number(v);
      return +Number(v);
    }

    case 'binary': {
      if (node.op === '&&') {
        const l = evalNode(node.left, scope);
        return l ? evalNode(node.right, scope) : l;
      }
      if (node.op === '||') {
        const l = evalNode(node.left, scope);
        return l ? l : evalNode(node.right, scope);
      }
      if (node.op === '??') {
        const l = evalNode(node.left, scope);
        return l !== null && l !== undefined ? l : evalNode(node.right, scope);
      }

      const l = evalNode(node.left, scope);
      const r = evalNode(node.right, scope);
      switch (node.op) {
        case '+':
          return typeof l === 'string' || typeof r === 'string'
            ? `${l ?? ''}${r ?? ''}`
            : Number(l) + Number(r);
        case '-':
          return Number(l) - Number(r);
        case '*':
          return Number(l) * Number(r);
        case '/':
          return Number(l) / Number(r);
        case '%':
          return Number(l) % Number(r);
        case '===':
          return l === r;
        case '!==':
          return l !== r;
        case '==':
          // eslint-disable-next-line eqeqeq
          return l == r;
        case '!=':
          // eslint-disable-next-line eqeqeq
          return l != r;
        case '<':
          return (l as number | string) < (r as number | string);
        case '<=':
          return (l as number | string) <= (r as number | string);
        case '>':
          return (l as number | string) > (r as number | string);
        case '>=':
          return (l as number | string) >= (r as number | string);
        default:
          return undefined;
      }
    }

    case 'ternary':
      return evalNode(node.cond, scope)
        ? evalNode(node.consequent, scope)
        : evalNode(node.alternate, scope);

    case 'pipe': {
      const inputVal = evalNode(node.input, scope);
      const converter = resolveConverter(node.name, scope);
      if (!converter) return inputVal;
      const args = node.args.map((a) => evalNode(a, scope));
      if (typeof converter === 'function') {
        return converter(inputVal, ...args);
      }
      return converter.toView(inputVal, ...args);
    }
  }
}

function normalizeScope(targetOrScope: unknown): BindingEvalScope {
  if (
    typeof targetOrScope === 'object' &&
    targetOrScope !== null &&
    'bindingContext' in targetOrScope
  ) {
    return targetOrScope as BindingEvalScope;
  }
  return { bindingContext: targetOrScope };
}

/** Evaluates a binding expression safely with zero `eval` / `new Function`. */
export function evaluateBindingExpression(
  expression: string,
  targetOrScope: unknown,
): unknown {
  const trimmed = expression.trim();
  if (!trimmed) return undefined;
  const scope = normalizeScope(targetOrScope);
  try {
    const ast = compileExpression(trimmed);
    return evalNode(ast, scope);
  } catch {
    return undefined;
  }
}

/** Evaluates any `BindingSpec` (`literal`, `expression`, or `interpolation`). */
export function evaluateBindingSpec(spec: BindingSpec, targetOrScope: unknown): unknown {
  switch (spec.kind) {
    case 'literal':
      return spec.value;
    case 'expression':
      return evaluateBindingExpression(spec.expression, targetOrScope);
    case 'interpolation': {
      let out = '';
      for (const part of spec.parts) {
        if (part.kind === 'text') {
          out += part.value;
        } else {
          const val = evaluateBindingExpression(part.expression, targetOrScope);
          out += val === null || val === undefined ? '' : String(val);
        }
      }
      return out;
    }
  }
}

/**
 * Writes `value` back along a two-way binding path (e.g. `name`, `user.name`,
 * `$parent.query`, `items[0].label`). Uses `Observable.set` / `ObservableArray.setItem`
 * when targeting observables.
 */
export function assignBindingPath(
  targetOrScope: unknown,
  expression: string,
  value: unknown,
): boolean {
  const trimmed = expression.trim();
  if (!trimmed) return false;
  const scope = normalizeScope(targetOrScope);

  let ast: ExprNode;
  try {
    ast = compileExpression(trimmed);
  } catch {
    return false;
  }

  if (!isAssignableAst(ast)) {
    return false;
  }

  // Single identifier -> assign onto bindingContext (or $value if $value is a writable property? No, $value only makes sense if expression is $value.prop)
  if (ast.kind === 'ident') {
    if (ast.name === '$value' || READONLY_IDENTIFIERS.has(ast.name)) {
      return false;
    }
    return writeProperty(scope.bindingContext, ast.name, value);
  }

  if (ast.kind === 'member') {
    const container = evalNode(ast.object, scope);
    return writeProperty(container, ast.property, value);
  }

  if (ast.kind === 'index') {
    const container = evalNode(ast.object, scope);
    const key = evalNode(ast.index, scope);
    if (key === null || key === undefined) return false;
    return writeProperty(container, typeof key === 'number' ? key : String(key), value);
  }

  return false;
}

function writeProperty(container: unknown, key: string | number, value: unknown): boolean {
  if (container === null || container === undefined) return false;
  const keyStr = String(key);
  if (BLOCKED_PROPS.has(keyStr)) return false;

  if (isObservableArray(container)) {
    const idx = typeof key === 'number' ? key : Number.parseInt(keyStr, 10);
    if (Number.isInteger(idx) && idx >= 0) {
      container.setItem(idx, value);
      return true;
    }
    return false;
  }

  if (isObservable(container)) {
    container.set(keyStr, value);
    return true;
  }

  if (typeof container === 'object') {
    return Reflect.set(container, key, value);
  }

  return false;
}

export function isCallLikeExpression(raw: string): boolean {
  const trimmed = raw.trim();
  if (!trimmed.includes('(')) return false;
  try {
    const ast = compileExpression(trimmed);
    return ast.kind === 'call';
  } catch {
    return false;
  }
}
