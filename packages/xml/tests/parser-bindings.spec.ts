import { describe, expect, it } from 'vitest';
import {
  Observable,
  ObservableArray,
  XmlParseError,
  assignBindingPath,
  evaluateBindingExpression,
  evaluateBindingSpec,
  fromObject,
  parseBindingAttribute,
  parseXml,
} from '../src/index.js';

describe('@ns-experiment/xml parser, observables & bindings', () => {
  it('parses XML declarations, comments, CDATA, entities, xmlns inheritance, and dotted property elements', () => {
    const source = `<?xml version="1.0" encoding="UTF-8"?>
      <!-- Root page template -->
      <Page xmlns="http://schemas.nativescript.org/tns.xsd"
            xmlns:shared="../shared"
            title="Tom &amp; Jerry &lt;Demo&gt; &#65; &#x2713;">
        <Page.actionBar>
          <ActionBar title="Home &quot;1&quot; &apos;ok&apos;" />
        </Page.actionBar>
        <StackLayout>
          <shared:demo-topbar title="Header" />
          <Label><![CDATA[Raw <tag> & {{ untouched }}]]></Label>
        </StackLayout>
      </Page>
    `;

    const ast = parseXml(source, 'home/home-page.xml');
    expect(ast.kind).toBe('element');
    expect(ast.tag).toBe('Page');
    expect(ast.prefix).toBeNull();
    expect(ast.namespaceUri).toBe('http://schemas.nativescript.org/tns.xsd');
    expect(ast.namespaces).toEqual({
      '': 'http://schemas.nativescript.org/tns.xsd',
      shared: '../shared',
    });
    expect(ast.attributes['title']).toBe('Tom & Jerry <Demo> A ✓');

    const actionBarProp = ast.children[0];
    expect(actionBarProp?.kind).toBe('element');
    if (actionBarProp?.kind === 'element') {
      expect(actionBarProp.tag).toBe('Page.actionBar');
      const ab = actionBarProp.children[0];
      expect(ab?.kind === 'element' && ab.attributes['title']).toBe('Home "1" \'ok\'');
    }

    const stack = ast.children[1];
    expect(stack?.kind).toBe('element');
    if (stack?.kind === 'element') {
      const topbar = stack.children[0];
      expect(topbar?.kind).toBe('element');
      if (topbar?.kind === 'element') {
        expect(topbar.prefix).toBe('shared');
        expect(topbar.tag).toBe('demo-topbar');
        expect(topbar.namespaceUri).toBe('../shared');
        expect(topbar.namespaces['shared']).toBe('../shared');
      }

      const label = stack.children[1];
      expect(label?.kind).toBe('element');
      if (label?.kind === 'element') {
        expect(label.children[0]).toMatchObject({
          kind: 'text',
          value: 'Raw <tag> & {{ untouched }}',
        });
      }
    }
  });

  it('throws XmlParseError with line, column, and fileName on malformed XML', () => {
    const mismatched = `<Page>\n  <StackLayout>\n    <Label />\n  </GridLayout>\n</Page>`;
    let err1: unknown;
    try {
      parseXml(mismatched, 'broken.xml');
    } catch (e) {
      err1 = e;
    }
    expect(err1).toBeInstanceOf(XmlParseError);
    expect((err1 as XmlParseError).fileName).toBe('broken.xml');
    expect((err1 as XmlParseError).line).toBe(4);
    expect((err1 as XmlParseError).column).toBe(5);

    const unclosed = `<Page>\n  <StackLayout>\n    <Label />\n</Page>`;
    expect(() => parseXml(unclosed, 'unclosed.xml')).toThrow(XmlParseError);

    expect(() => parseXml('<!-- only comment -->', 'empty.xml')).toThrow(XmlParseError);

    try {
      parseXml('<A /><B />', 'multi-root.xml');
    } catch (e) {
      expect(e).toBeInstanceOf(XmlParseError);
      expect((e as XmlParseError).line).toBe(1);
      expect((e as XmlParseError).column).toBe(6);
    }

    expect(() => parseXml('<Page a="1" a="2" />', 'dup.xml')).toThrow(XmlParseError);
  });

  it('implements Observable and ObservableArray change notifications cleanly', () => {
    const vm = fromObject({ count: 1, title: 'Init' });
    const changes: Array<{ prop: string; val: unknown; old: unknown }> = [];
    const onPropChange = (d: { propertyName: string; value: unknown; oldValue?: unknown }) => {
      changes.push({ prop: d.propertyName, val: d.value, old: d.oldValue });
    };

    vm.on(Observable.propertyChangeEvent, onPropChange);
    vm.set('count', 1); // no-op
    expect(changes).toHaveLength(0);

    vm.set('count', 2);
    expect(vm.get('count')).toBe(2);
    expect(vm.count).toBe(2);
    expect(changes).toEqual([{ prop: 'count', val: 2, old: 1 }]);

    vm.off(Observable.propertyChangeEvent, onPropChange);
    vm.set('title', 'Next');
    expect(changes).toHaveLength(1);

    // Prototype pollution guard
    vm.set('__proto__', { polluted: true });
    expect(vm.get('__proto__')).toBeUndefined();

    // ObservableArray
    const arr = new ObservableArray<string>(['a', 'b']);
    const arrEvents: Array<{ action: string; index: number; removed: readonly string[]; addedCount: number }> = [];
    arr.on(ObservableArray.changeEvent, (ev) => {
      arrEvents.push({
        action: ev.action,
        index: ev.index,
        removed: ev.removed,
        addedCount: ev.addedCount,
      });
    });

    arr.push('c');
    expect(arr.length).toBe(3);
    expect(arr.getItem(2)).toBe('c');

    arr.setItem(1, 'B');
    expect(arr.getItem(1)).toBe('B');

    const popped = arr.pop();
    expect(popped).toBe('c');

    const spliced = arr.splice(0, 1, 'X', 'Y');
    expect(spliced).toEqual(['a']);
    expect(arr.slice()).toEqual(['X', 'Y', 'B']);
    expect(arr.map((x, idx) => `${idx}:${x}`)).toEqual(['0:X', '1:Y', '2:B']);

    expect(arrEvents).toEqual([
      { action: 'add', index: 2, removed: [], addedCount: 1 },
      { action: 'update', index: 1, removed: ['b'], addedCount: 1 },
      { action: 'delete', index: 2, removed: ['c'], addedCount: 0 },
      { action: 'splice', index: 0, removed: ['a'], addedCount: 2 },
    ]);
  });

  it('parses binding specs and evaluates safe expressions, pipes, $parents, and two-way assignment', () => {
    expect(parseBindingAttribute('Static')).toEqual({ kind: 'literal', value: 'Static' });
    expect(parseBindingAttribute('{{ user.name }}')).toEqual({
      kind: 'expression',
      expression: 'user.name',
      twoWay: true,
    });
    expect(parseBindingAttribute('{{ user.name, twoWay=false }}')).toEqual({
      kind: 'expression',
      expression: 'user.name',
      twoWay: false,
    });
    expect(parseBindingAttribute('{{ count + 1 }}')).toEqual({
      kind: 'expression',
      expression: 'count + 1',
      twoWay: false,
    });
    expect(parseBindingAttribute('Hello {{ name }} (#{{ index + 1 }})')).toEqual({
      kind: 'interpolation',
      parts: [
        { kind: 'text', value: 'Hello ' },
        { kind: 'expr', expression: 'name' },
        { kind: 'text', value: ' (#' },
        { kind: 'expr', expression: 'index + 1' },
        { kind: 'text', value: ')' },
      ],
    });

    const user = fromObject({ name: 'Ada', score: 12 });
    const vm = fromObject({
      user,
      items: ['alpha', 'beta'],
      active: true,
      price: 19.5,
      greet(prefix: string) {
        return `${prefix} ${this.user.get('name')}`;
      },
    });
    const pageVm = fromObject({ appTitle: 'NS XML' });

    const scope = {
      bindingContext: vm,
      $value: 'item-val',
      $index: 3,
      $parent: pageVm,
      $parents: [{ tag: 'Page', bindingContext: pageVm }],
      codeBehind: {
        formatCount: (n: number) => `#${n}`,
      },
      converters: {
        upper: (v: unknown) => String(v).toUpperCase(),
        currency: {
          toView: (v: unknown, sym = '$') => `${sym}${Number(v).toFixed(2)}`,
        },
      },
    };

    expect(evaluateBindingExpression('user.name', scope)).toBe('Ada');
    expect(evaluateBindingExpression('items[1]', scope)).toBe('beta');
    expect(evaluateBindingExpression('$value', scope)).toBe('item-val');
    expect(evaluateBindingExpression('$index + 1', scope)).toBe(4);
    expect(evaluateBindingExpression("$parents['Page'].appTitle", scope)).toBe('NS XML');
    expect(evaluateBindingExpression('$parent.appTitle', scope)).toBe('NS XML');
    expect(evaluateBindingExpression('2 + 3 * 4 === 14 && active', scope)).toBe(true);
    expect(evaluateBindingExpression("!active ? 'off' : 'on'", scope)).toBe('on');
    expect(evaluateBindingExpression("greet('Hello')", scope)).toBe('Hello Ada');
    expect(evaluateBindingExpression('formatCount(user.score)', scope)).toBe('#12');
    expect(evaluateBindingExpression("price | currency('€')", scope)).toBe('€19.50');
    expect(evaluateBindingExpression('user.name | upper', scope)).toBe('ADA');

    // Interpolation spec evaluation
    const interp = parseBindingAttribute('{{ user.name }}: {{ price | currency }}');
    expect(evaluateBindingSpec(interp, scope)).toBe('Ada: $19.50');

    // Prototype escape blocked
    expect(evaluateBindingExpression("user.constructor.constructor('return 42')()", scope)).toBeUndefined();

    // Two-way write-back
    expect(assignBindingPath(scope, 'user.name', 'Grace')).toBe(true);
    expect(user.get('name')).toBe('Grace');
    expect(assignBindingPath(scope, '$parent.appTitle', 'Updated Title')).toBe(true);
    expect(pageVm.get('appTitle')).toBe('Updated Title');
    expect(assignBindingPath(scope, 'count + 1', 10)).toBe(false);
  });

  it('parses Windows CRLF line endings across tags, comments, CDATA, and multi-line whitespace without index overshoot', () => {
    const crlfXml = [
      '<Page>',
      '  <!-- multi-line',
      '       comment -->',
      '  <StackLayout>',
      '    <Label text="One" />',
      '    <Label><![CDATA[line1',
      'line2]]></Label>',
      '  </StackLayout>',
      '</Page>',
    ].join('\r\n');

    const root = parseXml(crlfXml, 'crlf-page.xml');
    expect(root.tag).toBe('Page');
    expect(root.pos).toEqual({ line: 1, column: 1 });
    expect(root.children).toHaveLength(1);
    const stack = root.children[0]!;
    expect(stack.kind).toBe('element');
    if (stack.kind === 'element') {
      expect(stack.tag).toBe('StackLayout');
      expect(stack.pos).toEqual({ line: 4, column: 3 });
      expect(stack.children).toHaveLength(2);
      const second = stack.children[1]!;
      expect(second.kind).toBe('element');
      if (second.kind === 'element') {
        expect(second.children[0]?.kind).toBe('text');
        if (second.children[0]?.kind === 'text') {
          expect(second.children[0].value).toBe('line1\r\nline2');
        }
      }
    }
  });
});
