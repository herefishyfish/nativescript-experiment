import { createElement, createRef, useEffect, useState } from 'react';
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
  u32ToF32,
  type NodeId,
} from '@ns-experiment/kernel';
import { createMasonLayoutEngine } from '@ns-experiment/layout-mason';
import {
  INPUT_WIDGET_PROPS,
  MASON_VIEW_STYLE_PROPS,
  OP_WIDGET_BUTTON,
  OP_WIDGET_INPUT,
  OP_WIDGET_SLIDER,
  OP_WIDGET_SWITCH,
  SLIDER_WIDGET_PROPS,
  SWITCH_WIDGET_PROPS,
  View,
  createNsReactRoot,
  type NsReactInstance,
} from '../src/index.js';

describe('@ns-experiment/react live React 19 reconciler', () => {
  it('mounts functional component with useState + useEffect, updates via commitUpdate + resetAfterCommit, and unmounts cleanly with zero DOM globals', () => {
    expect((globalThis as Record<string, unknown>)['window']).toBeUndefined();
    expect((globalThis as Record<string, unknown>)['document']).toBeUndefined();

    const texts = new Map<NodeId, string>();
    const imageSrcs = new Map<NodeId, string>();
    const numericProps = new Map<string, number>();

    const mason = createMasonLayoutEngine();
    const kernel = createKernel({
      layout: mason,
      widgets: new Map([
        [
          WidgetOpcode.VIEW,
          (id, propId, arg0) => {
            numericProps.set(`view:${id}:${propId}`, arg0);
          },
        ],
        [
          WidgetOpcode.TEXT,
          (id, propId, arg0, _arg1, slab) => {
            if (propId === 1 && slab) {
              texts.set(id, decodeSlabUtf8(slab));
            } else {
              numericProps.set(`text:${id}:${propId}`, arg0);
            }
          },
        ],
        [
          WidgetOpcode.IMAGE,
          (id, propId, arg0, _arg1, slab) => {
            if (propId === 1 && slab) {
              imageSrcs.set(id, decodeSlabUtf8(slab));
            } else {
              numericProps.set(`image:${id}:${propId}`, arg0);
            }
          },
        ],
      ]),
    });

    let triggerSetCount: ((next: number) => void) | null = null;
    let effectMounts = 0;
    let effectCleanups = 0;

    function CounterCard() {
      const [count, setCount] = useState(1);
      triggerSetCount = setCount;

      useEffect(() => {
        effectMounts += 1;
        return () => {
          effectCleanups += 1;
        };
      }, []);

      return createElement(
        'view',
        {
          style: {
            width: 360,
            height: 240,
            flexDirection: 'column',
            padding: 16,
            gap: 12,
            backgroundColor: '#1e293b',
            borderRadius: 12,
            borderWidth: 2,
            borderColor: '#38bdf8',
          },
        },
        createElement(
          'text',
          {
            style: {
              height: 32,
              fontSize: 18,
              color: '#f8fafc',
              textAlign: 'center',
              maxLines: 2,
            },
          },
          `React 19 Count: ${count}`,
        ),
        createElement('image', {
          width: 64,
          height: 64,
          src: 'res://ns_experiment_logo',
          stretch: 'aspectFit',
          tintColor: '#38bdf8',
        }),
      );
    }

    const root = createNsReactRoot(kernel, {
      viewport: { width: 360, height: 640 },
    });

    root.render(createElement(CounterCard));
    root.flush();

    expect(effectMounts).toBe(1);
    expect(effectCleanups).toBe(0);

    const cardInst = root.container.root.children[0]!;
    const textInst = cardInst.children[0]!;
    const imgInst = cardInst.children[1]!;

    // Verify MasonKit rects computed by resetAfterCommit
    expect(kernel.getBoundingClientRect(root.container.root.id)).toEqual({
      x: 0,
      y: 0,
      width: 360,
      height: 640,
    });
    expect(kernel.getBoundingClientRect(cardInst.id)).toEqual({
      x: 0,
      y: 0,
      width: 360,
      height: 240,
    });
    expect(kernel.getBoundingClientRect(textInst.id)).toEqual({
      x: 16,
      y: 16,
      width: 328,
      height: 32,
    });
    expect(kernel.getBoundingClientRect(imgInst.id)).toEqual({
      x: 16,
      y: 60,
      width: 64,
      height: 64,
    });

    // Verify all expanded widget props
    expect(u32ToF32(numericProps.get(`view:${cardInst.id}:1`)!)).toBe(12); // borderRadius
    expect(u32ToF32(numericProps.get(`view:${cardInst.id}:2`)!)).toBe(2); // borderWidth
    expect(numericProps.get(`view:${cardInst.id}:3`)).toBe(0x38bdf8ff); // borderColor

    expect(texts.get(textInst.id)).toBe('React 19 Count: 1');
    expect(u32ToF32(numericProps.get(`text:${textInst.id}:2`)!)).toBe(18); // fontSize
    expect(numericProps.get(`text:${textInst.id}:3`)).toBe(0xf8fafcff); // color
    expect(numericProps.get(`text:${textInst.id}:4`)).toBe(1); // textAlign: center
    expect(numericProps.get(`text:${textInst.id}:5`)).toBe(2); // maxLines: 2

    expect(imageSrcs.get(imgInst.id)).toBe('res://ns_experiment_logo');
    expect(numericProps.get(`image:${imgInst.id}:2`)).toBe(1); // stretch: aspectFit
    expect(numericProps.get(`image:${imgInst.id}:3`)).toBe(0x38bdf8ff); // tintColor

    // Trigger real React useState update -> commitUpdate -> resetAfterCommit
    expect(triggerSetCount).not.toBeNull();
    root.flushSync(() => {
      triggerSetCount!(42);
    });

    expect(texts.get(textInst.id)).toBe('React 19 Count: 42');
    expect(textInst.text).toBe('React 19 Count: 42');

    // Unmount destroys mounted kernel subtree and invokes useEffect cleanup
    root.unmount();
    expect(effectCleanups).toBe(1);

    const backend = kernel.backend as JsKernelBackend;
    expect(backend.hasNode(cardInst.id)).toBe(false);
    expect(backend.hasNode(textInst.id)).toBe(false);
    expect(backend.hasNode(imgInst.id)).toBe(false);
    expect(backend.getChildren(root.container.root.id)).toEqual([]);

    kernel.destroy();
  });

  it('supports textAlign left/center/right and stretch none/aspectFit/aspectFill/fill', () => {
    const props = new Map<string, number>();
    const kernel = createKernel({
      widgets: new Map([
        [
          WidgetOpcode.TEXT,
          (id, propId, arg0) => {
            props.set(`text:${id}:${propId}`, arg0);
          },
        ],
        [
          WidgetOpcode.IMAGE,
          (id, propId, arg0) => {
            props.set(`image:${id}:${propId}`, arg0);
          },
        ],
      ]),
    });

    const root = createNsReactRoot(kernel);
    root.render(
      createElement(
        'view',
        {},
        createElement('text', { textAlign: 'left', text: 'L' }),
        createElement('text', { textAlign: 'center', text: 'C' }),
        createElement('text', { textAlign: 'right', text: 'R' }),
        createElement('image', { stretch: 'none', src: 'a' }),
        createElement('image', { stretch: 'aspectFit', src: 'b' }),
        createElement('image', { stretch: 'aspectFill', src: 'c' }),
        createElement('image', { stretch: 'fill', src: 'd' }),
      ),
    );

    const children = root.container.root.children[0]!.children;
    expect(props.get(`text:${children[0]!.id}:4`)).toBe(0);
    expect(props.get(`text:${children[1]!.id}:4`)).toBe(1);
    expect(props.get(`text:${children[2]!.id}:4`)).toBe(2);
    expect(props.get(`image:${children[3]!.id}:2`)).toBe(0);
    expect(props.get(`image:${children[4]!.id}:2`)).toBe(1);
    expect(props.get(`image:${children[5]!.id}:2`)).toBe(2);
    expect(props.get(`image:${children[6]!.id}:2`)).toBe(3);

    root.unmount();
    kernel.destroy();
  });

  it('emits lazy native a11y host opcodes (0x64/0x65) ONLY when a11y props are set', () => {
    const a11yI32 = new Map<string, number>();
    const a11yStr = new Map<string, string>();
    const a11yNodeIds = new Set<NodeId>();

    const kernel = createKernel({
      host: {
        createView() {},
        destroyView() {},
        attachChild() {},
        detachChild() {},
        applyFrame() {},
        dispatchOp(opcode, nodeId, propId, arg0, _arg1, slabBytes) {
          if (opcode === Opcode.HOST_SET_A11Y_I32) {
            a11yNodeIds.add(nodeId);
            a11yI32.set(`${nodeId}:${propId}`, arg0);
          } else if (opcode === Opcode.HOST_SET_A11Y_STR && slabBytes !== undefined) {
            a11yNodeIds.add(nodeId);
            a11yStr.set(`${nodeId}:${propId}`, decodeSlabUtf8(slabBytes));
          }
        },
      },
    });

    const root = createNsReactRoot(kernel);
    root.render(
      createElement(
        'view',
        {},
        createElement('view', { width: 100, height: 40 }),
        createElement('text', { text: 'Plain text' }),
        createElement('view', {
          accessible: true,
          'aria-hidden': false,
          role: 'button',
          accessibilityState: 'selected',
          'aria-live': 'polite',
          accessibilityHeading: true,
          'aria-label': 'Submit order',
          accessibilityHint: 'Double tap to submit',
          accessibilityValue: '3 items',
          testId: 'submit-btn',
        }),
      ),
    );
    root.flush();

    const wrapper = root.container.root.children[0]!;
    const plainView = wrapper.children[0]!;
    const plainText = wrapper.children[1]!;
    const a11yNode = wrapper.children[2]!;

    // Zero a11y ops on plain nodes
    expect(a11yNodeIds.has(root.container.root.id)).toBe(false);
    expect(a11yNodeIds.has(wrapper.id)).toBe(false);
    expect(a11yNodeIds.has(plainView.id)).toBe(false);
    expect(a11yNodeIds.has(plainText.id)).toBe(false);

    // Exact a11y ops on annotated node
    expect(a11yNodeIds.has(a11yNode.id)).toBe(true);
    expect(a11yI32.get(`${a11yNode.id}:${A11yProp.ENABLED}`)).toBe(1);
    expect(a11yI32.get(`${a11yNode.id}:${A11yProp.HIDDEN}`)).toBe(0);
    expect(a11yI32.get(`${a11yNode.id}:${A11yProp.ROLE}`)).toBe(A11yRole.BUTTON);
    expect(a11yI32.get(`${a11yNode.id}:${A11yProp.STATE}`)).toBe(A11yState.SELECTED);
    expect(a11yI32.get(`${a11yNode.id}:${A11yProp.LIVE_REGION}`)).toBe(A11yLiveRegion.POLITE);
    expect(a11yI32.get(`${a11yNode.id}:${A11yProp.HEADING}`)).toBe(1);
    expect(a11yStr.get(`${a11yNode.id}:${A11yProp.LABEL}`)).toBe('Submit order');
    expect(a11yStr.get(`${a11yNode.id}:${A11yProp.HINT}`)).toBe('Double tap to submit');
    expect(a11yStr.get(`${a11yNode.id}:${A11yProp.VALUE}`)).toBe('3 items');
    expect(a11yStr.get(`${a11yNode.id}:${A11yProp.IDENTIFIER}`)).toBe('submit-btn');

    root.unmount();
    kernel.destroy();
  });

  it('supports Input (0xA4), Button (0xAA), Switch (0xAB), and Slider (0xAC) opcodes & props', () => {
    const strProps = new Map<string, string>();
    const numProps = new Map<string, number>();

    const makeHandler = (prefix: string) => (id: NodeId, propId: number, arg0: number, _arg1: number, slab?: Uint8Array) => {
      if (slab !== undefined) {
        strProps.set(`${prefix}:${id}:${propId}`, decodeSlabUtf8(slab));
      } else {
        numProps.set(`${prefix}:${id}:${propId}`, arg0);
      }
    };

    const kernel = createKernel({
      widgets: new Map([
        [OP_WIDGET_INPUT, makeHandler('input')],
        [OP_WIDGET_BUTTON, makeHandler('button')],
        [OP_WIDGET_SWITCH, makeHandler('switch')],
        [OP_WIDGET_SLIDER, makeHandler('slider')],
      ]),
    });

    const root = createNsReactRoot(kernel);
    root.render(
      createElement(
        'view',
        {},
        createElement('TextField', {
          text: 'Dylan',
          hint: 'Enter name',
          keyboardType: 'email',
          secure: true,
          editable: true,
          maxLength: 32,
          focus: true,
          fontSize: 16,
          color: '#f8fafc',
          placeholderColor: '#94a3b8',
        }),
        createElement(
          'button',
          {
            style: { fontSize: 15, color: '#0f172a', textAlign: 'center', maxLines: 1, fontWeight: 'bold' },
          },
          'Save Now',
        ),
        createElement('Switch', {
          checked: true,
          enabled: true,
          color: '#00b894',
          offColor: '#334155',
        }),
        createElement('Slider', {
          value: 75,
          minValue: 0,
          maxValue: 100,
          step: 5,
          enabled: true,
          color: '#38bdf8',
        }),
      ),
    );
    root.flush();

    const [inputNode, buttonNode, switchNode, sliderNode] = root.container.root.children[0]!.children;
    expect(inputNode!.opcode).toBe(OP_WIDGET_INPUT);
    expect(buttonNode!.opcode).toBe(OP_WIDGET_BUTTON);
    expect(switchNode!.opcode).toBe(OP_WIDGET_SWITCH);
    expect(sliderNode!.opcode).toBe(OP_WIDGET_SLIDER);

    // Input props
    expect(strProps.get(`input:${inputNode!.id}:${INPUT_WIDGET_PROPS.TEXT}`)).toBe('Dylan');
    expect(strProps.get(`input:${inputNode!.id}:${INPUT_WIDGET_PROPS.HINT}`)).toBe('Enter name');
    expect(numProps.get(`input:${inputNode!.id}:${INPUT_WIDGET_PROPS.KEYBOARD_TYPE}`)).toBe(1);
    expect(numProps.get(`input:${inputNode!.id}:${INPUT_WIDGET_PROPS.SECURE}`)).toBe(1);
    expect(numProps.get(`input:${inputNode!.id}:${INPUT_WIDGET_PROPS.EDITABLE}`)).toBe(1);
    expect(numProps.get(`input:${inputNode!.id}:${INPUT_WIDGET_PROPS.MAX_LENGTH}`)).toBe(32);
    expect(numProps.get(`input:${inputNode!.id}:${INPUT_WIDGET_PROPS.FOCUS}`)).toBe(1);
    expect(u32ToF32(numProps.get(`input:${inputNode!.id}:${INPUT_WIDGET_PROPS.FONT_SIZE}`)!)).toBe(16);
    expect(numProps.get(`input:${inputNode!.id}:${INPUT_WIDGET_PROPS.COLOR}`)).toBe(0xf8fafcff);
    expect(numProps.get(`input:${inputNode!.id}:${INPUT_WIDGET_PROPS.HINT_COLOR}`)).toBe(0x94a3b8ff);

    // Button direct text children + typography props
    expect(buttonNode!.text).toBe('Save Now');
    expect(strProps.get(`button:${buttonNode!.id}:1`)).toBe('Save Now');
    expect(u32ToF32(numProps.get(`button:${buttonNode!.id}:2`)!)).toBe(15);
    expect(numProps.get(`button:${buttonNode!.id}:3`)).toBe(0x0f172aff);
    expect(numProps.get(`button:${buttonNode!.id}:4`)).toBe(1);
    expect(numProps.get(`button:${buttonNode!.id}:5`)).toBe(1);
    expect(numProps.get(`button:${buttonNode!.id}:6`)).toBe(1);

    // Switch props
    expect(numProps.get(`switch:${switchNode!.id}:${SWITCH_WIDGET_PROPS.CHECKED}`)).toBe(1);
    expect(numProps.get(`switch:${switchNode!.id}:${SWITCH_WIDGET_PROPS.ENABLED}`)).toBe(1);
    expect(numProps.get(`switch:${switchNode!.id}:${SWITCH_WIDGET_PROPS.COLOR}`)).toBe(0x00b894ff);
    expect(numProps.get(`switch:${switchNode!.id}:${SWITCH_WIDGET_PROPS.OFF_COLOR}`)).toBe(0x334155ff);

    // Slider props
    expect(u32ToF32(numProps.get(`slider:${sliderNode!.id}:${SLIDER_WIDGET_PROPS.VALUE}`)!)).toBe(75);
    expect(u32ToF32(numProps.get(`slider:${sliderNode!.id}:${SLIDER_WIDGET_PROPS.MIN_VALUE}`)!)).toBe(0);
    expect(u32ToF32(numProps.get(`slider:${sliderNode!.id}:${SLIDER_WIDGET_PROPS.MAX_VALUE}`)!)).toBe(100);
    expect(u32ToF32(numProps.get(`slider:${sliderNode!.id}:${SLIDER_WIDGET_PROPS.STEP}`)!)).toBe(5);
    expect(numProps.get(`slider:${sliderNode!.id}:${SLIDER_WIDGET_PROPS.ENABLED}`)).toBe(1);
    expect(numProps.get(`slider:${sliderNode!.id}:${SLIDER_WIDGET_PROPS.COLOR}`)).toBe(0x38bdf8ff);

    root.unmount();
    kernel.destroy();
  });

  it('forwards CSS Grid & universal MasonKit string props and dispatches node events + clickability', () => {
    const viewStrings = new Map<string, string>();
    const clickableUpdates: Array<[NodeId, boolean]> = [];
    const flushDrainCounts: number[] = [];

    const kernel = createKernel({
      layout: createMasonLayoutEngine(),
      widgets: new Map([
        [
          WidgetOpcode.VIEW,
          (id, propId, _arg0, _arg1, slab) => {
            if (slab !== undefined) {
              viewStrings.set(`${id}:${propId}`, decodeSlabUtf8(slab));
            }
          },
        ],
      ]),
    });

    const events: string[] = [];

    const root = createNsReactRoot(kernel, {
      viewport: { width: 360, height: 640 },
      onNodeClickableChange: (nodeId, clickable) => {
        clickableUpdates.push([nodeId, clickable]);
      },
      onAfterFlush: (drained) => {
        flushDrainCounts.push(drained);
      },
    });

    root.render(
      createElement(
        'view',
        {
          style: {
            display: 'grid',
            gridTemplateColumns: 'repeat(3, 1fr)',
            gridTemplateRows: '60px auto',
            gridAutoFlow: 'row',
            gridAutoRows: '48px',
            gridAutoColumns: '1fr',
            boxShadow: '0 8px 24px rgba(0, 0, 0, 0.35)',
            background: 'linear-gradient(90deg, #0984e3, #6c5ce7)',
            overflowX: 'hidden',
            overflowY: 'scroll',
            padding: '12 16',
          },
        },
        createElement('view', {
          style: { gridColumn: '1 / 3', gridRow: '1 / 2' },
          onTap: () => events.push('tap'),
        }),
        createElement('TextField', {
          onTextChange: (e: { value?: string }) => events.push(`text:${e.value}`),
          onReturnPress: (e: { value?: string }) => events.push(`return:${e.value}`),
        }),
        createElement('Switch', {
          onCheckedChange: (e: { value?: boolean }) => events.push(`checked:${e.value}`),
        }),
        createElement('Slider', {
          onValueChange: (e: { value?: number }) => events.push(`value:${e.value}`),
        }),
      ),
    );
    root.flush();

    const gridNode = root.container.root.children[0]!;
    const [cellNode, inputNode, switchNode, sliderNode] = gridNode.children;

    expect(viewStrings.get(`${gridNode.id}:${MASON_VIEW_STYLE_PROPS.GRID_TEMPLATE_COLUMNS}`)).toBe(
      'repeat(3, 1fr)',
    );
    expect(viewStrings.get(`${gridNode.id}:${MASON_VIEW_STYLE_PROPS.GRID_TEMPLATE_ROWS}`)).toBe(
      '60px auto',
    );
    expect(viewStrings.get(`${gridNode.id}:${MASON_VIEW_STYLE_PROPS.GRID_AUTO_FLOW}`)).toBe('row');
    expect(viewStrings.get(`${gridNode.id}:${MASON_VIEW_STYLE_PROPS.GRID_AUTO_ROWS}`)).toBe('48px');
    expect(viewStrings.get(`${gridNode.id}:${MASON_VIEW_STYLE_PROPS.GRID_AUTO_COLUMNS}`)).toBe('1fr');
    expect(viewStrings.get(`${gridNode.id}:${MASON_VIEW_STYLE_PROPS.BOX_SHADOW}`)).toBe(
      '0 8px 24px rgba(0, 0, 0, 0.35)',
    );
    expect(viewStrings.get(`${gridNode.id}:${MASON_VIEW_STYLE_PROPS.BACKGROUND}`)).toBe(
      'linear-gradient(90deg, #0984e3, #6c5ce7)',
    );
    expect(viewStrings.get(`${gridNode.id}:${MASON_VIEW_STYLE_PROPS.OVERFLOW_X}`)).toBe('hidden');
    expect(viewStrings.get(`${gridNode.id}:${MASON_VIEW_STYLE_PROPS.OVERFLOW_Y}`)).toBe('scroll');
    expect(viewStrings.get(`${cellNode!.id}:${MASON_VIEW_STYLE_PROPS.GRID_COLUMN}`)).toBe('1 / 3');
    expect(viewStrings.get(`${cellNode!.id}:${MASON_VIEW_STYLE_PROPS.GRID_ROW}`)).toBe('1 / 2');

    // Clickability & telemetry
    expect(clickableUpdates).toContainEqual([cellNode!.id, true]);
    expect(flushDrainCounts.length).toBeGreaterThanOrEqual(1);
    expect(root.hostConfig.totalFlushed).toBeGreaterThan(0);
    expect(root.hostConfig.activeNodeCount).toBe(6);

    // Event dispatch
    expect(root.hostConfig.dispatchNodeEvent(cellNode!.id, 'tap')).toBe(true);
    expect(
      root.hostConfig.dispatchNodeEvent(inputNode!.id, 'textChange', { value: 'hello' }),
    ).toBe(true);
    expect(
      root.hostConfig.dispatchNodeEvent(inputNode!.id, 'returnPress', { value: 'hello' }),
    ).toBe(true);
    expect(
      root.hostConfig.dispatchNodeEvent(switchNode!.id, 'checkedChange', { value: true }),
    ).toBe(true);
    expect(
      root.hostConfig.dispatchNodeEvent(sliderNode!.id, 'valueChange', { value: 42 }),
    ).toBe(true);
    expect(root.hostConfig.dispatchNodeEvent(gridNode.id, 'tap')).toBe(false);

    expect(events).toEqual(['tap', 'text:hello', 'return:hello', 'checked:true', 'value:42']);

    root.unmount();
    expect(root.hostConfig.activeNodeCount).toBe(1);
    kernel.destroy();
  });

  it('shallow-diffs inline style objects and skips redundant SAB commands & no-op flushes on re-render', () => {
    const kernel = createKernel({ layout: createMasonLayoutEngine() });
    const root = createNsReactRoot(kernel, { viewport: { width: 393, height: 800 } });

    let setCount!: (fn: (n: number) => number) => void;
    function CounterWithInlineStyles() {
      const [count, _setCount] = useState(1);
      setCount = _setCount;
      return createElement(
        'view',
        {
          style: {
            display: 'flex',
            flexDirection: 'column',
            padding: 16,
            gap: 12,
            backgroundColor: '#0f172a',
          },
        },
        createElement(
          'text',
          {
            style: {
              height: 40,
              fontSize: 24,
              color: '#f8fafc',
              textAlign: 'center',
              fontWeight: 'bold',
            },
          },
          `Count: ${count}`,
        ),
        createElement(
          'button',
          {
            style: {
              height: 46,
              borderRadius: 12,
              borderWidth: 1.5,
              borderColor: '#00b894',
              backgroundColor: '#00b894',
              color: '#0f172a',
              fontSize: 15,
              fontWeight: 'bold',
            },
            onTap: () => setCount((n) => n + 1),
          },
          '+1',
        ),
      );
    }

    root.render(createElement(CounterWithInlineStyles));
    root.flush();

    const flushesBefore = root.hostConfig.flushCount;
    const totalBefore = root.hostConfig.totalFlushed;

    // Triggering a state update must emit ONLY the changed text command + computeLayout (2 cmds),
    // NOT all 18 unchanged inline style props, and a follow-up root.flush() must be a zero-op!
    root.flushSync(() => {
      setCount((n) => n + 1);
    });
    const flushesAfterSync = root.hostConfig.flushCount;
    const drainedOnUpdate = root.hostConfig.totalFlushed - totalBefore;
    expect(flushesAfterSync).toBe(flushesBefore + 1);
    expect(drainedOnUpdate).toBeLessThanOrEqual(2);

    // Follow-up flush with no pending commands must NOT trigger another kernel flush
    expect(root.flush()).toBe(0);
    expect(root.hostConfig.flushCount).toBe(flushesAfterSync);

    root.unmount();
    kernel.destroy();
  });

  it('supports React 19 ref-as-prop directly on primitive components without forwardRef', () => {
    const kernel = createKernel({ layout: createMasonLayoutEngine() });
    const root = createNsReactRoot(kernel, { viewport: { width: 360, height: 640 } });
    const viewRef = createRef<NsReactInstance>();

    root.render(createElement(View, { ref: viewRef, width: 120, height: 48 }));
    root.flush();

    expect(viewRef.current).not.toBeNull();
    expect(viewRef.current!.id).toBe(root.container.root.children[0]!.id);
    expect(kernel.getBoundingClientRect(viewRef.current!.id)).toEqual({
      x: 0,
      y: 0,
      width: 120,
      height: 48,
    });

    root.unmount();
    expect(viewRef.current).toBeNull();
    kernel.destroy();
  });
});
