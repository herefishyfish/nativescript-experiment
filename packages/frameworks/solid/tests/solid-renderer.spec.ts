import { describe, expect, it } from 'vitest';
import {
  A11yProp,
  A11yRole,
  JsKernelBackend,
  Opcode,
  WidgetOpcode,
  createKernel,
  decodeSlabUtf8,
  type NodeId,
} from '@ns-experiment/kernel';
import { createMasonLayoutEngine } from '@ns-experiment/layout-mason';
import { createNsSolidRenderer } from '../src/index.js';

/** Minimal reactive signal/effect helper matching Solid's fine-grained reactivity model. */
function createSignal<T>(initial: T): [() => T, (next: T) => void] {
  let value = initial;
  const subs = new Set<() => void>();
  let activeEffect: (() => void) | null = null;
  const read = () => {
    if (activeEffect) subs.add(activeEffect);
    return value;
  };
  const write = (next: T) => {
    value = next;
    for (const fn of subs) fn();
  };
  (read as unknown as { _bind: (fn: () => void) => void })._bind = (fn) => {
    activeEffect = fn;
    fn();
    activeEffect = null;
  };
  return [read, write];
}

function createEffect<T>(signalGetter: () => T, fn: () => void): void {
  (signalGetter as unknown as { _bind: (eff: () => void) => void })._bind(fn);
}

describe('@ns-experiment/solid Universal Renderer', () => {
  it('mounts, reacts to signal updates via effect, unmounts, and computes MasonKit layout', () => {
    const texts = new Map<NodeId, string>();
    const mason = createMasonLayoutEngine();
    const kernel = createKernel({
      layout: mason,
      widgets: new Map([
        [
          WidgetOpcode.TEXT,
          (id, propId, _arg0, _arg1, slab) => {
            if (propId === 1 && slab) texts.set(id, decodeSlabUtf8(slab));
          },
        ],
      ]),
    });

    const renderer = createNsSolidRenderer(kernel);
    const root = renderer.createElement('view');
    renderer.setProperty(root, 'style', { flexDirection: 'column', padding: 12, gap: 8 });

    const header = renderer.createElement('view');
    renderer.setProperty(header, 'height', 40);

    const [count, setCount] = createSignal(1);
    const label = renderer.createTextNode('');
    renderer.setProperty(label, 'height', 24);
    createEffect(count, () => {
      renderer.replaceText(label, `Count: ${count()}`);
    });

    renderer.insertNode(root, header);
    renderer.insertNode(root, label);

    expect(renderer.getParentNode(label)).toBe(root);
    expect(renderer.getFirstChild(root)).toBe(header);
    expect(renderer.getNextSibling(header)).toBe(label);
    expect(renderer.isTextNode(label)).toBe(true);

    renderer.mount(root, { width: 300, height: 200 });

    expect(texts.get(label.id)).toBe('Count: 1');
    expect(kernel.getBoundingClientRect(header.id)).toEqual({ x: 12, y: 12, width: 276, height: 40 });
    expect(kernel.getBoundingClientRect(label.id)).toEqual({ x: 12, y: 60, width: 276, height: 24 });

    // Reactive signal update emits only the text SAB command and flushes cleanly
    setCount(42);
    expect(renderer.flush()).toBe(1);
    expect(texts.get(label.id)).toBe('Count: 42');

    // Unmount child removes it from kernel tree
    renderer.removeNode(root, header);
    renderer.flush();
    const backend = kernel.backend as JsKernelBackend;
    expect(backend.hasNode(header.id)).toBe(false);
    expect(backend.getChildren(root.id)).toEqual([label.id]);
  });

  it('supports native Input (0xA4), Switch (0xAB), Slider (0xAC), CSS Grid, and lazy native a11y', () => {
    const a11yOps: Array<{ op: number; id: NodeId; prop: number; val: number | string }> = [];
    const widgetOps: Array<{ op: number; id: NodeId; prop: number; val: number | string }> = [];
    const recWidget = (op: number) => (id: NodeId, prop: number, arg0: number, _arg1: number, slab?: Uint8Array) => {
      widgetOps.push({ op, id, prop, val: slab ? decodeSlabUtf8(slab) : arg0 });
    };

    const kernel = createKernel({
      layout: createMasonLayoutEngine(),
      host: {
        createView() {},
        destroyView() {},
        attachChild() {},
        detachChild() {},
        applyFrame() {},
        dispatchOp(opcode, nodeId, propId, arg0, _arg1, slab) {
          if (opcode === Opcode.HOST_SET_A11Y_I32 || opcode === Opcode.HOST_SET_A11Y_STR) {
            a11yOps.push({ op: opcode, id: nodeId, prop: propId, val: slab ? decodeSlabUtf8(slab) : arg0 });
          }
        },
      },
      widgets: new Map([
        [WidgetOpcode.VIEW, recWidget(WidgetOpcode.VIEW)],
        [WidgetOpcode.INPUT, recWidget(WidgetOpcode.INPUT)],
        [WidgetOpcode.SWITCH, recWidget(WidgetOpcode.SWITCH)],
        [WidgetOpcode.SLIDER, recWidget(WidgetOpcode.SLIDER)],
      ]),
    });

    const renderer = createNsSolidRenderer(kernel);
    const grid = renderer.createElement('view');
    renderer.setProperty(grid, 'display', 'grid');
    renderer.setProperty(grid, 'gridTemplateColumns', 'repeat(2, 1fr)');

    const input = renderer.createElement('TextField');
    renderer.setProperty(input, 'hint', 'Name');
    renderer.setProperty(input, 'text', 'Solid');
    renderer.setProperty(input, 'aria-label', 'Name field');

    const sw = renderer.createElement('Switch');
    renderer.setProperty(sw, 'checked', true);
    renderer.setProperty(sw, 'role', 'switch');

    const slider = renderer.createElement('Slider');
    renderer.setProperty(slider, 'value', 75);
    renderer.flush();

    expect(input.opcode).toBe(WidgetOpcode.INPUT);
    expect(sw.opcode).toBe(WidgetOpcode.SWITCH);
    expect(slider.opcode).toBe(WidgetOpcode.SLIDER);
    expect(widgetOps).toContainEqual({ op: WidgetOpcode.VIEW, id: grid.id, prop: 100, val: 'repeat(2, 1fr)' });
    expect(widgetOps).toContainEqual({ op: WidgetOpcode.INPUT, id: input.id, prop: 1, val: 'Solid' });
    expect(widgetOps).toContainEqual({ op: WidgetOpcode.SWITCH, id: sw.id, prop: 1, val: 1 });
    expect(a11yOps).toEqual([
      { op: Opcode.HOST_SET_A11Y_STR, id: input.id, prop: A11yProp.LABEL, val: 'Name field' },
      { op: Opcode.HOST_SET_A11Y_I32, id: sw.id, prop: A11yProp.ROLE, val: A11yRole.SWITCH },
    ]);
  });
});
