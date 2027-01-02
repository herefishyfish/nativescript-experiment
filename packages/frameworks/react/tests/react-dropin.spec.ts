import { createElement, useState } from 'react';
import { describe, expect, it } from 'vitest';
import {
  StyleProp,
  WidgetOpcode,
  createKernel,
  decodeSlabUtf8,
  getActiveWireRegistry,
  type NodeId,
} from '@ns-experiment/kernel';
import { createMasonLayoutEngine } from '@ns-experiment/layout-mason';
import {
  ListView,
  NativeCollectionView,
  StyleSheet,
  createPortal,
  getRegisteredElementResolver,
  registerElement,
  render,
  start,
  unmountComponentAtNode,
  unstable_batchedUpdates,
  type NsReactHostContext,
} from '../../../../tools/react-dropin/src/index.js';

describe('react-nativescript drop-in API', () => {
  it('mounts with start() in headless mode and tears down with unmountComponentAtNode()', () => {
    const kernel = createKernel({ layout: createMasonLayoutEngine() });
    let ctx: NsReactHostContext | null = null;

    function App() {
      return createElement(
        'stackLayout',
        { padding: 12 },
        createElement('label', { text: 'Hello Drop-In', height: 24 }),
      );
    }

    ctx = start(createElement(App), {
      headless: true,
      kernel,
      viewport: { width: 360, height: 640 },
    });

    expect(ctx).not.toBeNull();
    expect(ctx!.activeNodeCount).toBeGreaterThan(1);
    const stack = ctx!.root.children[0]!;
    const label = stack.children[0]!;
    expect(stack.opcode).toBe(WidgetOpcode.VIEW);
    expect(label.opcode).toBe(WidgetOpcode.TEXT);
    expect(ctx!.getRect(label.id).y).toBe(12);

    expect(unmountComponentAtNode('__ns_react_start__')).toBe(true);
    expect(unmountComponentAtNode('__ns_react_start__')).toBe(false);
    kernel.destroy();
  });

  it('supports render(), unmountComponentAtNode(), lowercase JSX tags, onTap, and onTextChange', () => {
    const texts = new Map<NodeId, string>();
    const inputTexts = new Map<NodeId, string>();
    const kernel = createKernel({
      layout: createMasonLayoutEngine(),
      widgets: new Map([
        [
          WidgetOpcode.TEXT,
          (id, propId, _a0, _a1, slab) => {
            if (propId === 1 && slab) texts.set(id, decodeSlabUtf8(slab));
          },
        ],
        [
          WidgetOpcode.INPUT,
          (id, propId, _a0, _a1, slab) => {
            if (propId === 1 && slab) inputTexts.set(id, decodeSlabUtf8(slab));
          },
        ],
      ]),
    });

    const styles = StyleSheet.create({
      container: { padding: 8, width: 320, height: 480 },
      row: { columns: '*, *', height: 40 },
    });

    function CounterForm() {
      const [count, setCount] = useState(0);
      const [name, setName] = useState('world');
      return createElement(
        'stackLayout',
        { style: styles.container },
        createElement('gridLayout', { style: styles.row },
          createElement('label', { text: `${name}:${count}`, height: 32 }),
          createElement('button', {
            text: 'Inc',
            height: 32,
            onTap: () => setCount((c) => c + 1),
          }),
        ),
        createElement('textField', {
          text: name,
          height: 36,
          onTextChange: (ev: { value: string }) => setName(ev.value),
        }),
        createElement('searchBar', { hint: 'Search', height: 36 }),
        createElement('progress', { value: 40, maxValue: 100 }),
        createElement('activityIndicator', { busy: true }),
      );
    }

    let callbackCount = 0;
    const ctx = render(
      createElement(CounterForm),
      { kernel, viewport: { width: 320, height: 480 } },
      () => {
        callbackCount++;
      },
      'test-root',
    );

    expect(callbackCount).toBe(1);
    const stack = ctx.root.children[0]!;
    const grid = stack.children[0]!;
    const label = grid.children[0]!;
    const button = grid.children[1]!;
    const textField = stack.children[1]!;
    const searchBar = stack.children[2]!;
    expect(searchBar.opcode).toBe(WidgetOpcode.INPUT);
    expect(texts.get(label.id)).toBe('world:0');
    expect(inputTexts.get(textField.id)).toBe('world');

    ctx.dispatchNodeEvent(button.id, 'tap');
    expect(texts.get(label.id)).toBe('world:1');

    ctx.dispatchNodeEvent(textField.id, 'textChange', {
      nodeId: textField.id,
      eventName: 'textChange',
      value: 'bluesky',
      text: 'bluesky',
      target: { value: 'bluesky' },
    });
    expect(texts.get(label.id)).toBe('bluesky:1');

    expect(unmountComponentAtNode('test-root')).toBe(true);
    kernel.destroy();
  });

  it('registers custom elements via registerElement(), creates portals, and batches updates', () => {
    registerElement('CustomBadge', () => ({ kind: 'badge' }));
    expect(getRegisteredElementResolver('CustomBadge')?.()).toEqual({ kind: 'badge' });
    expect(getRegisteredElementResolver('custombadge')?.()).toEqual({ kind: 'badge' });

    const portal = createPortal(createElement('label', { text: 'InPortal' }), { tag: 'host' }, 'p1');
    expect(portal.key).toBe('p1');
    expect(portal.containerInfo).toEqual({ tag: 'host' });

    const kernel = createKernel({ layout: createMasonLayoutEngine() });
    const ctx = render(
      createElement('stackLayout', {}, createElement('CustomBadge', { height: 24 })),
      { kernel, viewport: { width: 320, height: 480 } },
      undefined,
      'custom-root',
    );
    expect(ctx.root.children[0]!.children[0]!.opcode).toBe(WidgetOpcode.VIEW);

    const batched = unstable_batchedUpdates((n: number) => n * 2, 21);
    expect(batched).toBe(42);

    expect(unmountComponentAtNode('custom-root')).toBe(true);
    kernel.destroy();
  });

  it('renders ListView with cellFactory and NativeCollectionView via shared wire registry', () => {
    const kernel = createKernel({ layout: createMasonLayoutEngine() });
    const tapped: Array<{ index: number; item: string }> = [];

    const ctx = render(
      createElement(ListView<string>, {
        items: ['alpha', 'beta'],
        cellFactory: (item) => createElement('label', { text: item, height: 28 }),
        onItemTap: (ev) => tapped.push(ev as { index: number; item: string }),
      }),
      { kernel, viewport: { width: 360, height: 640 } },
      undefined,
      'listview-root',
    );

    const scroll = ctx.root.children[0]!;
    const stack = scroll.children[0]!;
    expect(stack.children).toHaveLength(2);
    ctx.dispatchNodeEvent(stack.children[1]!.id, 'tap');
    expect(tapped).toEqual([{ index: 1, item: 'beta' }]);
    expect(unmountComponentAtNode('listview-root')).toBe(true);

    const cvCtx = render(
      createElement(NativeCollectionView<{ _template: string; title: string }>, {
        templates: {
          row: { type: 'cvStack', children: [{ type: 'cvLabel', bindText: 'title' }] },
        },
        items: [{ _template: 'row', title: 'Item 1' }],
      }),
      { kernel, viewport: { width: 360, height: 640 } },
      undefined,
      'ncv-root',
    );
    expect(getActiveWireRegistry()).not.toBeNull();
    expect(cvCtx.activeNodeCount).toBeGreaterThan(0);
    expect(StyleProp.WIDTH).toBeGreaterThan(0);
    expect(unmountComponentAtNode('ncv-root')).toBe(true);
    kernel.destroy();
  });
});
