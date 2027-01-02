/**
 * Safe AST evaluator for NativeScript binding expressions.
 *
 * ZERO `eval`, ZERO `new Function`, ZERO `globalThis` escape.
 * Enforces strict prototype-pollution guards (`__proto__`, `constructor`,
 * `prototype`), blocks dangerous callables (`Function`, `eval`, etc.),
 * and exposes only an explicit allowlist of safe JS helpers.
 */

import { Observable } from '../../observable.js';
import type { ViewBase } from '../../view.js';
import {
  parseBindingExpression,
  type AstNode,
  type BinaryOperator,
  type MemberExpressionNode,
} from './parser.js';
import {
  collectParentsMap,
  isBlockedPropertyName,
  readPropertyValue,
} from './paths.js';
import {
  bindingConstants,
  emitBindingTraceError,
  getApplicationResources,
} from './types.js';

const MAX_EVAL_DEPTH = 64;

const ASYNC_FUNCTION_CTOR = (async function () {}).constructor;
const GENERATOR_FUNCTION_CTOR = (function* () {}).constructor;
const ASYNC_GENERATOR_FUNCTION_CTOR = (async function* () {}).constructor;

const DISALLOWED_FUNCTIONS = new Set<unknown>([
  Function,
  globalThis.eval,
  ASYNC_FUNCTION_CTOR,
  GENERATOR_FUNCTION_CTOR,
  ASYNC_GENERATOR_FUNCTION_CTOR,
]);

const SAFE_OBJECT_HELPERS = Object.freeze({
  keys: Object.keys,
  values: Object.values,
  entries: Object.entries,
  fromEntries: Object.fromEntries,
  is: Object.is,
  hasOwn: (obj: object, prop: PropertyKey): boolean =>
    Object.prototype.hasOwnProperty.call(obj, prop),
  assign: (target: unknown, ...sources: unknown[]): Record<string, unknown> => {
    const out: Record<string, unknown> = {};
    const mergeSource = (src: unknown): void => {
      if (src !== null && src !== undefined && typeof src === 'object') {
        for (const [k, v] of Object.entries(src as Record<string, unknown>)) {
          if (!isBlockedPropertyName(k)) {
            out[k] = v;
          }
        }
      }
    };
    mergeSource(target);
    for (const src of sources) {
      mergeSource(src);
    }
    return out;
  },
});

const SAFE_BUILTINS: Readonly<Record<string, unknown>> = Object.freeze(
  Object.assign(Object.create(null) as Record<string, unknown>, {
    Math,
    Number,
    String,
    Boolean,
    Array,
    Date,
    JSON,
    Object: SAFE_OBJECT_HELPERS,
    RegExp,
    ...(typeof Intl !== 'undefined' ? { Intl } : {}),
    parseInt,
    parseFloat,
    isNaN,
    isFinite,
    encodeURIComponent,
    decodeURIComponent,
    encodeURI,
    decodeURI,
  }),
);

const SAFE_CONSTRUCTORS = new Set<unknown>([Date, RegExp, Array, Map, Set]);

interface EvalEnv {
  readonly context: unknown;
  readonly target: ViewBase | undefined;
  readonly sourceValue: unknown;
  readonly isBackConvert: boolean;
  readonly changedModel: Record<string, unknown> | undefined;
  readonly resources: Record<string, unknown>;
  parentsCache?: Record<string, unknown> | undefined;
  depth: number;
}

function assertSafePropertyKey(key: unknown): string {
  const strKey = String(key);
  if (isBlockedPropertyName(strKey)) {
    throw new Error(`Blocked unsafe property access: "${strKey}"`);
  }
  return strKey;
}

function assertCallableAllowed(fn: unknown, label: string): (...args: unknown[]) => unknown {
  if (typeof fn !== 'function') {
    throw new TypeError(`${label} is not a function`);
  }
  if (DISALLOWED_FUNCTIONS.has(fn)) {
    throw new Error(`Blocked disallowed function invocation in binding expression`);
  }
  return fn as (...args: unknown[]) => unknown;
}

function applyPipeConverter(
  left: unknown,
  right: unknown,
  isBackConvert: boolean,
  args: readonly unknown[],
): unknown {
  if (right !== null && right !== undefined && typeof right === 'object') {
    const conv = right as {
      toView?: (...a: unknown[]) => unknown;
      toModel?: (...a: unknown[]) => unknown;
    };
    if (typeof conv.toView === 'function' || typeof conv.toModel === 'function') {
      const fn = isBackConvert ? conv.toModel : conv.toView;
      if (typeof fn !== 'function') {
        return undefined;
      }
      const safeFn = assertCallableAllowed(fn, 'Pipe converter');
      return safeFn.call(right, left, ...args);
    }
  }
  if (typeof right === 'function') {
    if (isBackConvert) {
      return undefined;
    }
    const safeFn = assertCallableAllowed(right, 'Pipe converter');
    return safeFn(left, ...args);
  }
  if (typeof left === 'number' && typeof right === 'number' && args.length === 0) {
    return left | right;
  }
  throw new Error('Invalid converter syntax');
}

function resolveIdentifier(id: string, env: EvalEnv): unknown {
  if (isBlockedPropertyName(id)) {
    throw new Error(`Blocked unsafe identifier access: "${id}"`);
  }

  if (env.changedModel && Object.prototype.hasOwnProperty.call(env.changedModel, id)) {
    return env.changedModel[id];
  }
  if (id === bindingConstants.bindingValueKey) {
    return env.sourceValue !== undefined ? env.sourceValue : env.context;
  }
  if (id === bindingConstants.parentValueKey) {
    return env.target?.parent?.bindingContext;
  }
  if (id === bindingConstants.parentsValueKey) {
    if (!env.parentsCache) {
      env.parentsCache = collectParentsMap(env.target);
    }
    return env.parentsCache;
  }

  if (env.context !== null && env.context !== undefined) {
    const read = readPropertyValue(env.context, id);
    if (read.found) {
      const val = read.value;
      if (typeof val === 'function') {
        const safeFn = assertCallableAllowed(val, id);
        return safeFn.bind(env.context);
      }
      if (val !== undefined) {
        return val;
      }
      if (
        typeof env.context === 'object' &&
        Object.prototype.hasOwnProperty.call(env.context, id)
      ) {
        return val;
      }
    }
  }

  if (Object.prototype.hasOwnProperty.call(env.resources, id)) {
    return env.resources[id];
  }

  if (Object.prototype.hasOwnProperty.call(SAFE_BUILTINS, id)) {
    return SAFE_BUILTINS[id];
  }

  return undefined;
}

function readMemberProperty(obj: unknown, rawKey: unknown): unknown {
  const key = assertSafePropertyKey(rawKey);
  if (obj === null || obj === undefined) {
    throw new TypeError(`Cannot read property "${key}" of ${String(obj)}`);
  }
  if (obj instanceof Observable) {
    const record = obj as unknown as Record<string, unknown>;
    if (typeof record[key] === 'function') {
      return record[key];
    }
    return obj.get(key);
  }
  const boxed =
    typeof obj === 'object'
      ? (obj as Record<string, unknown>)
      : (Object(obj) as Record<string, unknown>);
  return boxed[key];
}

function evaluateMember(
  node: MemberExpressionNode,
  env: EvalEnv,
): { receiver: unknown; value: unknown; shortCircuited: boolean } {
  const receiver = evaluateNode(node.object, env);
  if (receiver === null || receiver === undefined) {
    if (node.optional) {
      return { receiver: undefined, value: undefined, shortCircuited: true };
    }
    const keyDesc = node.computed
      ? String(evaluateNode(node.property, env))
      : node.property.type === 'Identifier'
        ? node.property.name
        : '?';
    throw new TypeError(`Cannot read property "${keyDesc}" of ${String(receiver)}`);
  }
  const key = node.computed
    ? evaluateNode(node.property, env)
    : node.property.type === 'Identifier'
      ? node.property.name
      : evaluateNode(node.property, env);
  const value = readMemberProperty(receiver, key);
  return { receiver, value, shortCircuited: false };
}

function evaluateArgs(argNodes: readonly AstNode[], env: EvalEnv): unknown[] {
  const result: unknown[] = [];
  for (const arg of argNodes) {
    if (arg.type === 'SpreadElement') {
      const iterable = evaluateNode(arg.argument, env);
      if (iterable === null || iterable === undefined) {
        throw new TypeError('Cannot spread null or undefined');
      }
      if (Array.isArray(iterable)) {
        result.push(...iterable);
      } else if (typeof (iterable as Iterable<unknown>)[Symbol.iterator] === 'function') {
        for (const item of iterable as Iterable<unknown>) {
          result.push(item);
        }
      } else {
        throw new TypeError('Spread value is not iterable');
      }
    } else {
      result.push(evaluateNode(arg, env));
    }
  }
  return result;
}

function evaluateBinary(op: BinaryOperator, left: unknown, right: unknown): unknown {
  switch (op) {
    case '+':
      // Preserve JS string concatenation + numeric addition semantics
      return (left as number) + (right as number);
    case '-':
      return Number(left) - Number(right);
    case '*':
      return Number(left) * Number(right);
    case '/':
      return Number(left) / Number(right);
    case '%':
      return Number(left) % Number(right);
    case '**':
      return Number(left) ** Number(right);
    case '<<':
      return Number(left) << Number(right);
    case '>>':
      return Number(left) >> Number(right);
    case '>>>':
      return Number(left) >>> Number(right);
    case '<':
      return (left as number | string) < (right as number | string);
    case '<=':
      return (left as number | string) <= (right as number | string);
    case '>':
      return (left as number | string) > (right as number | string);
    case '>=':
      return (left as number | string) >= (right as number | string);
    case '==':
      // eslint-disable-next-line eqeqeq
      return left == right;
    case '!=':
      // eslint-disable-next-line eqeqeq
      return left != right;
    case '===':
      return left === right;
    case '!==':
      return left !== right;
    case '&':
      return Number(left) & Number(right);
    case '^':
      return Number(left) ^ Number(right);
    case 'in': {
      const key = assertSafePropertyKey(left);
      if (right === null || (typeof right !== 'object' && typeof right !== 'function')) {
        throw new TypeError('Right-hand side of "in" is not an object');
      }
      return key in (right as Record<string, unknown>);
    }
    case 'instanceof': {
      if (typeof right !== 'function' || DISALLOWED_FUNCTIONS.has(right)) {
        throw new TypeError('Right-hand side of "instanceof" is not a safe constructor');
      }
      return left instanceof (right as new (...args: unknown[]) => unknown);
    }
  }
}

function evaluateNode(node: AstNode, env: EvalEnv): unknown {
  env.depth++;
  if (env.depth > MAX_EVAL_DEPTH) {
    throw new Error('Binding expression exceeded maximum evaluation depth');
  }
  try {
    switch (node.type) {
      case 'Literal':
        return node.value;

      case 'RegexLiteral':
        return new RegExp(node.pattern, node.flags);

      case 'TemplateLiteral': {
        let out = node.quasis[0] ?? '';
        for (let i = 0; i < node.expressions.length; i++) {
          out += String(evaluateNode(node.expressions[i]!, env));
          out += node.quasis[i + 1] ?? '';
        }
        return out;
      }

      case 'Identifier':
        return resolveIdentifier(node.name, env);

      case 'ArrayLiteral': {
        const arr: unknown[] = [];
        for (const el of node.elements) {
          if (el === null) {
            arr.length += 1;
          } else if (el.type === 'SpreadElement') {
            const iter = evaluateNode(el.argument, env);
            if (Array.isArray(iter)) {
              arr.push(...iter);
            } else if (
              iter !== null &&
              iter !== undefined &&
              typeof (iter as Iterable<unknown>)[Symbol.iterator] === 'function'
            ) {
              for (const item of iter as Iterable<unknown>) {
                arr.push(item);
              }
            } else {
              throw new TypeError('Spread value is not iterable');
            }
          } else {
            arr.push(evaluateNode(el, env));
          }
        }
        return arr;
      }

      case 'ObjectLiteral': {
        const obj: Record<string, unknown> = {};
        for (const prop of node.properties) {
          if (prop.type === 'SpreadElement') {
            const src = evaluateNode(prop.argument, env);
            if (src !== null && src !== undefined && typeof src === 'object') {
              for (const [k, v] of Object.entries(src as Record<string, unknown>)) {
                if (!isBlockedPropertyName(k)) {
                  obj[k] = v;
                }
              }
            }
          } else {
            const rawKey = prop.computed
              ? evaluateNode(prop.key, env)
              : prop.key.type === 'Identifier'
                ? prop.key.name
                : prop.key.type === 'Literal'
                  ? prop.key.value
                  : evaluateNode(prop.key, env);
            const safeKey = assertSafePropertyKey(rawKey);
            obj[safeKey] = evaluateNode(prop.value, env);
          }
        }
        return obj;
      }

      case 'SpreadElement':
        throw new SyntaxError('Unexpected spread element');

      case 'MemberExpression':
        return evaluateMember(node, env).value;

      case 'CallExpression': {
        let thisArg: unknown = undefined;
        let calleeVal: unknown;
        if (node.callee.type === 'MemberExpression') {
          const member = evaluateMember(node.callee, env);
          if (member.shortCircuited) {
            return undefined;
          }
          thisArg = member.receiver;
          calleeVal = member.value;
        } else {
          calleeVal = evaluateNode(node.callee, env);
        }
        if ((calleeVal === null || calleeVal === undefined) && node.optional) {
          return undefined;
        }
        const fn = assertCallableAllowed(calleeVal, 'Callee');
        const args = evaluateArgs(node.args, env);
        return fn.apply(thisArg, args);
      }

      case 'NewExpression': {
        const ctorVal = evaluateNode(node.callee, env);
        if (!SAFE_CONSTRUCTORS.has(ctorVal)) {
          throw new Error('Disallowed constructor in "new" binding expression');
        }
        const args = evaluateArgs(node.args, env);
        const SafeCtor = ctorVal as new (...a: unknown[]) => unknown;
        return new SafeCtor(...args);
      }

      case 'UnaryExpression': {
        if (node.operator === 'typeof') {
          if (node.argument.type === 'Identifier') {
            return typeof resolveIdentifier(node.argument.name, env);
          }
          return typeof evaluateNode(node.argument, env);
        }
        const argVal = evaluateNode(node.argument, env);
        switch (node.operator) {
          case '!':
            return !argVal;
          case '-':
            return -Number(argVal);
          case '+':
            return +Number(argVal);
          case '~':
            return ~Number(argVal);
          case 'void':
            return undefined;
        }
      }

      case 'BinaryExpression': {
        const left = evaluateNode(node.left, env);
        const right = evaluateNode(node.right, env);
        return evaluateBinary(node.operator, left, right);
      }

      case 'LogicalExpression': {
        const left = evaluateNode(node.left, env);
        if (node.operator === '||') {
          return left ? left : evaluateNode(node.right, env);
        }
        if (node.operator === '&&') {
          return left ? evaluateNode(node.right, env) : left;
        }
        return left !== null && left !== undefined ? left : evaluateNode(node.right, env);
      }

      case 'ConditionalExpression': {
        const test = evaluateNode(node.test, env);
        return test ? evaluateNode(node.consequent, env) : evaluateNode(node.alternate, env);
      }

      case 'PipeExpression': {
        const left = evaluateNode(node.left, env);
        const converter = evaluateNode(node.converter, env);
        const args = evaluateArgs(node.args, env);
        return applyPipeConverter(left, converter, env.isBackConvert, args);
      }
    }
  } finally {
    env.depth--;
  }
}

export function evaluateBindingExpression(
  expression: string,
  context: unknown,
  target?: ViewBase,
  sourceValue?: unknown,
  isBackConvert = false,
  changedModel?: Record<string, unknown>,
): unknown {
  try {
    const ast = parseBindingExpression(expression);
    const env: EvalEnv = {
      context,
      target,
      sourceValue,
      isBackConvert,
      changedModel,
      resources: getApplicationResources(),
      depth: 0,
    };
    return evaluateNode(ast, env);
  } catch (ex) {
    emitBindingTraceError(`Binding expression error for "${expression}": ${String(ex)}`);
    return undefined;
  }
}
