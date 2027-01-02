import { afterEach, describe, expect, it, vi } from 'vitest';
import {
  evaluateBindingExpression,
  extractExpressionIdentifiers,
  rewriteTwoWayExpression,
  setApplicationResources,
} from '../src/builder/binding-builder.js';
import { Observable, TextField, fromObject } from '../src/index.js';

const TRACE_WRITE_SYMBOL = Symbol.for('@ns-experiment/trace-write');

afterEach(() => {
  setApplicationResources({});
  delete (globalThis as Record<symbol, unknown>)[TRACE_WRITE_SYMBOL];
  vi.restoreAllMocks();
});

describe('binding-builder security, AST parser/evaluator, and two-way rewriter', () => {
  it('evaluates expressions without Function/eval (CSP-safe)', () => {
    const fnSpy = vi.spyOn(globalThis, 'Function' as never);
    const evalSpy = vi.spyOn(globalThis, 'eval' as never);

    const ctx = {
      a: 6,
      b: 7,
      first: 'Ada',
      last: 'Lovelace',
      items: [10, 20, 30],
      user: { profile: { name: 'Grace' } },
      nested: null as { value?: number } | null,
      flag: true,
    };

    expect(evaluateBindingExpression('a * b + 1', ctx)).toBe(43);
    expect(evaluateBindingExpression('2 ** 10', ctx)).toBe(1024);
    expect(evaluateBindingExpression('`${first} ${last} (${a + b})`', ctx)).toBe('Ada Lovelace (13)');
    expect(evaluateBindingExpression('user.profile.name.toUpperCase()', ctx)).toBe('GRACE');
    expect(evaluateBindingExpression('nested?.value ?? 99', ctx)).toBe(99);
    expect(evaluateBindingExpression('flag ? items[1] : items[0]', ctx)).toBe(20);
    expect(evaluateBindingExpression('Math.max(a, b, ...items)', ctx)).toBe(30);
    expect(evaluateBindingExpression('JSON.stringify({ x: a, y: b })', ctx)).toBe('{"x":6,"y":7}');
    expect(evaluateBindingExpression('Array.isArray(items) && items.includes(20)', ctx)).toBe(true);
    expect(evaluateBindingExpression('typeof missingVar === "undefined"', ctx)).toBe(true);
    expect(evaluateBindingExpression('1 | 2', ctx)).toBe(3);
    expect(evaluateBindingExpression('/^Ada/.test(first)', ctx)).toBe(true);
    expect(evaluateBindingExpression('new Date(0).getUTCFullYear()', ctx)).toBe(1970);

    expect(fnSpy).not.toHaveBeenCalled();
    expect(evalSpy).not.toHaveBeenCalled();
  });

  it('blocks arbitrary code execution, prototype pollution, and globalThis escapes', () => {
    const traceErrors: string[] = [];
    (globalThis as Record<symbol, unknown>)[TRACE_WRITE_SYMBOL] = (msg: unknown) => {
      traceErrors.push(String(msg));
    };

    const ctx = {
      name: 'safe',
      obj: { nested: 1 },
      evilFn: Function,
      evilEval: eval,
    };

    // Prototype / constructor chain RCE attempts
    expect(
      evaluateBindingExpression('constructor.constructor("return 42")()', ctx),
    ).toBeUndefined();
    expect(
      evaluateBindingExpression('"".constructor.constructor("return process")()', ctx),
    ).toBeUndefined();
    expect(
      evaluateBindingExpression('({}).constructor.constructor("return 1")()', ctx),
    ).toBeUndefined();
    expect(
      evaluateBindingExpression('obj["const" + "ructor"]["const" + "ructor"]("return 1")()', ctx),
    ).toBeUndefined();
    expect(evaluateBindingExpression('obj.__proto__', ctx)).toBeUndefined();
    expect(evaluateBindingExpression('obj["__proto__"]', ctx)).toBeUndefined();
    expect(evaluateBindingExpression('Array.prototype', ctx)).toBeUndefined();

    // Global escapes (zero globalThis lookup)
    expect(evaluateBindingExpression('globalThis', ctx)).toBeUndefined();
    expect(evaluateBindingExpression('globalThis.process', ctx)).toBeUndefined();
    expect(evaluateBindingExpression('process', ctx)).toBeUndefined();
    expect(evaluateBindingExpression('process.env', ctx)).toBeUndefined();
    expect(evaluateBindingExpression('Function("return 1")()', ctx)).toBeUndefined();
    expect(evaluateBindingExpression('new Function("return 1")()', ctx)).toBeUndefined();
    expect(evaluateBindingExpression('eval("1 + 1")', ctx)).toBeUndefined();

    // Even if Function/eval is placed on the view-model context, invoking it is blocked
    expect(evaluateBindingExpression('evilFn("return 1")()', ctx)).toBeUndefined();
    expect(evaluateBindingExpression('evilEval("1 + 1")', ctx)).toBeUndefined();

    // Disallowed JS statement/keyword syntax
    expect(evaluateBindingExpression('this.name', ctx)).toBeUndefined();
    expect(evaluateBindingExpression('let x = 1', ctx)).toBeUndefined();
    expect(evaluateBindingExpression('const x = 1', ctx)).toBeUndefined();
    expect(evaluateBindingExpression('function f() { return 1 }', ctx)).toBeUndefined();
    expect(evaluateBindingExpression('class A {}', ctx)).toBeUndefined();
    expect(evaluateBindingExpression('name = "pwned"', ctx)).toBeUndefined();
    expect(ctx.name).toBe('safe');
    expect(traceErrors.length).toBeGreaterThan(0);
  });

  it('supports object literals, computed keys, shorthand, spread, and blocks __proto__ keys', () => {
    const ctx = { bar: 42, dynKey: 'custom', short: 'ok', extra: { z: 9 } };
    expect(
      evaluateBindingExpression('{ foo: bar, [dynKey]: 100, short, ...extra }', ctx),
    ).toEqual({
      foo: 42,
      custom: 100,
      short: 'ok',
      z: 9,
    });

    // Attempting __proto__ key in object literal is blocked
    expect(evaluateBindingExpression('{ ["__proto__"]: { polluted: true } }', ctx)).toBeUndefined();
    expect(({} as Record<string, unknown>)['polluted']).toBeUndefined();
  });

  it('extracts identifiers accurately while ignoring keywords, object keys, member props, strings, and regexes', () => {
    expect(extractExpressionIdentifiers('{ foo: bar, baz: 1, [dynKey]: val, shorthand }')).toEqual([
      'bar',
      'dynKey',
      'val',
      'shorthand',
    ]);
    expect(extractExpressionIdentifiers('/foo/gi.test(user.name) ? count : "id"')).toEqual([
      'user',
      'count',
    ]);
    expect(
      extractExpressionIdentifiers(
        'typeof flag === "boolean" && !missing && a in obj && b instanceof Date ? true : null',
      ),
    ).toEqual(['flag', 'missing', 'a', 'obj', 'b', 'Date']);
    expect(extractExpressionIdentifiers('`width=${width}, id=${id}`')).toEqual(['width', 'id']);
  });

  it('rewrites two-way binding targets via AST without corrupting substrings, strings, object keys, or member properties', () => {
    // Substring `id` inside `width` MUST NOT be corrupted!
    expect(rewriteTwoWayExpression('width + id', 'id')).toBe('width + $newPropertyValue');
    expect(rewriteTwoWayExpression('id | format(width, "id")', 'id')).toBe(
      '$newPropertyValue | format(width, "id")',
    );
    expect(rewriteTwoWayExpression('{ id: id, width: width }', 'id')).toBe(
      '{ id: $newPropertyValue, width: width }',
    );
    expect(rewriteTwoWayExpression('{ id }', 'id')).toBe('{ id: $newPropertyValue }');
    expect(rewriteTwoWayExpression('item.id + id', 'id')).toBe('item.id + $newPropertyValue');
    expect(rewriteTwoWayExpression('`id=${id}, width=${width}`', 'id')).toBe(
      '`id=${$newPropertyValue}, width=${width}`',
    );
    expect(rewriteTwoWayExpression('/id/g.test(id) ? id : width', 'id')).toBe(
      '/id/g.test($newPropertyValue) ? $newPropertyValue : width',
    );
    expect(rewriteTwoWayExpression('user.id | conv(width)', 'user.id')).toBe(
      '$newPropertyValue | conv(width)',
    );
  });

  it('preserves unrelated identifiers (e.g. width) during live two-way converter write-back when sourceProperty is id', () => {
    setApplicationResources({
      padConv: {
        toView: (val: string, width: number) => `${val}:${width}`,
        toModel: (val: string, width: number) => {
          const suffix = `:${width}`;
          return val.endsWith(suffix) ? val.slice(0, -suffix.length) : val;
        },
      },
    });

    const vm = fromObject({ id: 'abc', width: 120 });
    const field = new TextField();
    field.bind(
      {
        sourceProperty: 'id',
        targetProperty: 'text',
        expression: 'id | padConv(width)',
        twoWay: true,
      },
      vm,
    );

    expect(field.text).toBe('abc:120');

    // Two-way write-back must rewrite `id` -> `$newPropertyValue` WITHOUT touching `width`!
    field.text = 'xyz:120';
    expect(vm.get('id')).toBe('xyz');
    expect(vm.get('width')).toBe(120);

    // Observable subclass property access works in expressions too
    const obs = new Observable();
    obs.set('alpha', 'hello');
    expect(evaluateBindingExpression('$value.alpha.toUpperCase()', obs, undefined, obs)).toBe('HELLO');
  });

  it('prevents Object.assign from mutating targets or built-ins and guards two-way changedModel keys', () => {
    const original = { a: 1 };
    const merged = evaluateBindingExpression('Object.assign(base, { b: 2 })', { base: original }) as Record<
      string,
      unknown
    >;
    expect(merged).toEqual({ a: 1, b: 2 });
    expect(original).toEqual({ a: 1 });
    expect('b' in original).toBe(false);

    // Attempting to mutate SAFE_BUILTINS (e.g. Math) via Object.assign returns a fresh object and leaves Math untouched
    const fakeMath = evaluateBindingExpression('Object.assign(Math, { hacked: 1 })', {}) as Record<
      string,
      unknown
    >;
    expect(fakeMath?.['hacked']).toBe(1);
    expect((Math as unknown as Record<string, unknown>)['hacked']).toBeUndefined();
  });
});
