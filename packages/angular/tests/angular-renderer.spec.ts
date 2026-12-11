import { describe, expect, it } from 'vitest';
import {
  A11yLiveRegion,
  A11yProp,
  A11yRole,
  A11yState,
  JsKernelBackend,
  Opcode,
  WidgetOpcode,
  createKernel,
  decodeSlabUtf8,
  type NodeId,
} from '@ns-experiment/kernel';
import { createMasonLayoutEngine } from '@ns-experiment/layout-mason';
import {
  INPUT_WIDGET_PROPS,
  NsAngularRendererFactory,
  SLIDER_WIDGET_PROPS,
  SWITCH_WIDGET_PROPS,
} from '../src/index.js';

describe('@ns-experiment/angular Renderer2 & RendererFactory2', () => {
  it('supports createElement, appendChild, setAttribute, setStyle, listen, removeChild, and factory end() flush', () => {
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

    const factory = new NsAngularRendererFactory(kernel);
    const renderer = factory.createRenderer(null, null);

    factory.begin();
    const root = renderer.createElement('view');
    renderer.setStyle(root, 'flex-direction', 'row');
    renderer.setStyle(root, 'padding', 10);
    renderer.setStyle(root, 'gap', 10);
    kernel.setRoot(root.id);
    factory.setViewport(root.id, 320, 120);

    const left = renderer.createElement('view');
    renderer.setAttribute(left, 'width', '80');
    renderer.setStyle(left, 'height', 40);

    const text = renderer.createText('Hello Angular');
    renderer.setStyle(text, 'flex-grow', 1);
    renderer.setStyle(text, 'height', 40);

    renderer.appendChild(root, left);
    renderer.appendChild(root, text);

    let taps = 0;
    const unlisten = renderer.listen(left, 'tap', () => {
      taps++;
    });
    renderer.dispatchEvent(left, 'tap', { x: 10, y: 10 });
    expect(taps).toBe(1);
    unlisten();
    renderer.dispatchEvent(left, 'tap', { x: 10, y: 10 });
    expect(taps).toBe(1);

    // End of Angular change detection computes layout and flushes SAB ring
    factory.end();

    expect(texts.get(text.id)).toBe('Hello Angular');
    expect(kernel.getBoundingClientRect(left.id)).toEqual({ x: 10, y: 10, width: 80, height: 40 });
    expect(kernel.getBoundingClientRect(text.id)).toEqual({ x: 100, y: 10, width: 210, height: 40 });

    // Update text value & remove sibling
    factory.begin();
    renderer.setValue(text, 'Updated Angular');
    renderer.removeChild(root, left);
    renderer.destroyNode(left);
    factory.end();

    const backend = kernel.backend as JsKernelBackend;
    expect(backend.hasNode(left.id)).toBe(false);
    expect(texts.get(text.id)).toBe('Updated Angular');
    expect(kernel.getBoundingClientRect(text.id)).toEqual({ x: 10, y: 10, width: 300, height: 40 });
  });

  it('aggregates #text child nodes onto parent <text> elements without creating child NodeIds, and keeps <router-outlet> virtual', () => {
    const texts = new Map<NodeId, string>();
    const createdIds: NodeId[] = [];
    const attachedPairs: Array<[NodeId, NodeId]> = [];

    const kernel = createKernel({
      layout: createMasonLayoutEngine(),
      host: {
        createView(id) {
          createdIds.push(id);
        },
        destroyView() {},
        attachChild(parentId, childId) {
          attachedPairs.push([parentId, childId]);
        },
        detachChild() {},
        applyFrame() {},
        dispatchOp() {},
      },
      widgets: new Map([
        [
          WidgetOpcode.TEXT,
          (id, propId, _arg0, _arg1, slab) => {
            if (propId === 1 && slab) texts.set(id, decodeSlabUtf8(slab));
          },
        ],
      ]),
    });

    const factory = new NsAngularRendererFactory(kernel);
    const renderer = factory.createRenderer(null, null);

    factory.begin();
    const root = renderer.createElement('view');
    const outlet = renderer.createElement('router-outlet');
    const label = renderer.createElement('text');
    const part1 = renderer.createText('Count: ');
    const part2 = renderer.createText('1');

    renderer.appendChild(root, outlet);
    renderer.appendChild(root, label);
    renderer.appendChild(label, part1);
    renderer.appendChild(label, part2);
    factory.end();

    // Only root and label got real kernel NodeIds (outlet and #text children did NOT)
    expect(createdIds).toEqual([root.id, label.id]);
    expect(attachedPairs).toEqual([[root.id, label.id]]);
    expect(texts.get(label.id)).toBe('Count: 1');

    // Updating a #text child re-aggregates onto parent <text>
    factory.begin();
    renderer.setValue(part2, '42');
    factory.end();
    expect(texts.get(label.id)).toBe('Count: 42');
    expect(createdIds).toEqual([root.id, label.id]);
  });

  it('emits lazy native a11y host opcodes ONLY for annotated nodes and zero ops for plain nodes', () => {
    const a11yI32: Array<{ id: NodeId; prop: number; val: number }> = [];
    const a11yStr: Array<{ id: NodeId; prop: number; val: string }> = [];

    const kernel = createKernel({
      layout: createMasonLayoutEngine(),
      host: {
        createView() {},
        destroyView() {},
        attachChild() {},
        detachChild() {},
        applyFrame() {},
        dispatchOp(opcode, nodeId, propId, arg0, _arg1, slabBytes) {
          if (opcode === Opcode.HOST_SET_A11Y_I32) {
            a11yI32.push({ id: nodeId, prop: propId, val: arg0 });
          } else if (opcode === Opcode.HOST_SET_A11Y_STR && slabBytes) {
            a11yStr.push({ id: nodeId, prop: propId, val: decodeSlabUtf8(slabBytes) });
          }
        },
      },
    });

    const factory = new NsAngularRendererFactory(kernel);
    const renderer = factory.createRenderer(null, null);

    factory.begin();
    const plain = renderer.createElement('view');
    const annotated = renderer.createElement('div');
    renderer.setAttribute(annotated, 'role', 'button');
    renderer.setAttribute(annotated, 'accessibilityState', 'selected');
    renderer.setAttribute(annotated, 'aria-live', 'polite');
    renderer.setAttribute(annotated, 'aria-label', 'Open Flexbox Demo');
    renderer.setAttribute(annotated, 'accessibilityHint', 'Navigates to Flexbox');
    renderer.setAttribute(annotated, 'testId', 'nav-flexbox');
    factory.end();

    // Plain view emitted ZERO a11y ops
    expect(a11yI32.some((e) => e.id === plain.id)).toBe(false);
    expect(a11yStr.some((e) => e.id === plain.id)).toBe(false);

    // Annotated node emitted exact numeric + UTF-8 slab ops
    expect(a11yI32).toEqual([
      { id: annotated.id, prop: A11yProp.ROLE, val: A11yRole.BUTTON },
      { id: annotated.id, prop: A11yProp.STATE, val: A11yState.SELECTED },
      { id: annotated.id, prop: A11yProp.LIVE_REGION, val: A11yLiveRegion.POLITE },
    ]);
    expect(a11yStr).toEqual([
      { id: annotated.id, prop: A11yProp.LABEL, val: 'Open Flexbox Demo' },
      { id: annotated.id, prop: A11yProp.HINT, val: 'Navigates to Flexbox' },
      { id: annotated.id, prop: A11yProp.IDENTIFIER, val: 'nav-flexbox' },
    ]);
  });

  it('encodes native Input (0xA4), Switch (0xAB), and Slider (0xAC) props and dispatches value events', () => {
    const widgetProps: Array<{ op: number; id: NodeId; prop: number; val: number }> = [];
    const widgetStrs: Array<{ op: number; id: NodeId; prop: number; val: string }> = [];

    const recordWidget = (op: number) => (id: NodeId, prop: number, arg0: number, _arg1: number, slab?: Uint8Array) => {
      if (slab) {
        widgetStrs.push({ op, id, prop, val: decodeSlabUtf8(slab) });
      } else {
        widgetProps.push({ op, id, prop, val: arg0 });
      }
    };

    const kernel = createKernel({
      layout: createMasonLayoutEngine(),
      widgets: new Map([
        [WidgetOpcode.INPUT, recordWidget(WidgetOpcode.INPUT)],
        [WidgetOpcode.SWITCH, recordWidget(WidgetOpcode.SWITCH)],
        [WidgetOpcode.SLIDER, recordWidget(WidgetOpcode.SLIDER)],
      ]),
    });

    const factory = new NsAngularRendererFactory(kernel);
    const renderer = factory.createRenderer(null, null);

    factory.begin();
    const input = renderer.createElement('TextField');
    renderer.setAttribute(input, 'hint', 'Enter name');
    renderer.setProperty(input, 'text', 'Dylan');
    renderer.setProperty(input, 'secure', true);
    renderer.setAttribute(input, 'keyboardType', 'email');

    const sw = renderer.createElement('Switch');
    renderer.setProperty(sw, 'checked', true);
    renderer.setAttribute(sw, 'color', '#00B894');

    const slider = renderer.createElement('Slider');
    renderer.setProperty(slider, 'minValue', 0);
    renderer.setProperty(slider, 'maxValue', 100);
    renderer.setProperty(slider, 'step', 5);
    renderer.setProperty(slider, 'value', 65);

    const seen: string[] = [];
    renderer.listen(input, 'input', (e: unknown) => seen.push(`input:${(e as { value: string }).value}`));
    renderer.listen(sw, 'checkedChange', (e: unknown) =>
      seen.push(`switch:${String((e as { value: boolean }).value)}`),
    );
    renderer.listen(slider, 'valueChange', (e: unknown) =>
      seen.push(`slider:${String((e as { value: number }).value)}`),
    );
    factory.end();

    expect(input.opcode).toBe(WidgetOpcode.INPUT);
    expect(sw.opcode).toBe(WidgetOpcode.SWITCH);
    expect(slider.opcode).toBe(WidgetOpcode.SLIDER);

    expect(widgetStrs).toEqual([
      { op: WidgetOpcode.INPUT, id: input.id, prop: INPUT_WIDGET_PROPS.HINT, val: 'Enter name' },
      { op: WidgetOpcode.INPUT, id: input.id, prop: INPUT_WIDGET_PROPS.TEXT, val: 'Dylan' },
    ]);
    expect(
      widgetProps.some(
        (p) => p.op === WidgetOpcode.INPUT && p.prop === INPUT_WIDGET_PROPS.SECURE && p.val === 1,
      ),
    ).toBe(true);
    expect(
      widgetProps.some(
        (p) => p.op === WidgetOpcode.SWITCH && p.prop === SWITCH_WIDGET_PROPS.CHECKED && p.val === 1,
      ),
    ).toBe(true);
    expect(
      widgetProps.some((p) => p.op === WidgetOpcode.SLIDER && p.prop === SLIDER_WIDGET_PROPS.VALUE),
    ).toBe(true);

    renderer.dispatchNodeEvent(input.id, 'textChange', { value: 'NativeScript' });
    renderer.dispatchNodeEvent(sw.id, 'checkedChange', { value: false });
    renderer.dispatchNodeEvent(slider.id, 'valueChange', { value: 80 });
    expect(seen).toEqual(['input:NativeScript', 'switch:false', 'slider:80']);
  });
});
