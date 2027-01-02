import { describe, expect, it } from 'vitest';
import {
  A11yLiveRegion,
  A11yProp,
  A11yRole,
  A11yState,
  JsKernelBackend,
  NODE_ID_NULL,
  Opcode,
  WidgetOpcode,
  createKernel,
  decodeSlabUtf8,
  u32ToF32,
  type HostAdapter,
  type NodeId,
} from '@ns-experiment/kernel';
import { createMasonLayoutEngine } from '@ns-experiment/layout-mason';
import {
  INPUT_WIDGET_PROPS,
  MASON_VIEW_STYLE_PROPS,
  SLIDER_WIDGET_PROPS,
  SWITCH_WIDGET_PROPS,
  createNsVueRendererOptions,
} from '../src/index.js';

describe('@ns-experiment/vue Custom Renderer Options', () => {
  it('mounts, patches props, inserts before comment anchors, unmounts, and computes layout', () => {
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

    const ops = createNsVueRendererOptions(kernel);
    const root = ops.createElement('view', undefined, undefined, {
      style: { flexDirection: 'column', padding: 8, gap: 4 },
    });
    const comment = ops.createComment('v-if');
    const first = ops.createElement('text', undefined, undefined, { height: 30, text: 'First' });
    const second = ops.createElement('text', undefined, undefined, { height: 30, text: 'Second' });

    ops.insert(second, root);
    ops.insert(comment, root, second);
    ops.insert(first, root, comment);

    expect(ops.parentNode(first)).toBe(root);
    expect(ops.nextSibling(first)).toBe(comment);
    expect(ops.nextSibling(comment)).toBe(second);

    ops.mount(root, { width: 200, height: 100 });
    expect(texts.get(first.id)).toBe('First');
    expect(texts.get(second.id)).toBe('Second');
    expect(kernel.getBoundingClientRect(first.id)).toEqual({ x: 8, y: 8, width: 184, height: 30 });
    expect(kernel.getBoundingClientRect(second.id)).toEqual({ x: 8, y: 42, width: 184, height: 30 });

    // Patch prop & setElementText
    ops.patchProp(first, 'height', 30, 50);
    ops.setElementText(first, 'Patched First');
    kernel.computeLayout(root.id, 200, 100);
    ops.flush();

    expect(texts.get(first.id)).toBe('Patched First');
    expect(kernel.getBoundingClientRect(first.id).height).toBe(50);
    expect(kernel.getBoundingClientRect(second.id).y).toBe(62);

    // Unmount
    ops.remove(first);
    ops.flush();
    const backend = kernel.backend as JsKernelBackend;
    expect(backend.hasNode(first.id)).toBe(false);
    expect(backend.getChildren(root.id)).toEqual([second.id]);
    kernel.destroy();
  });

  it('emits lazy native a11y host opcodes (0x64/0x65) only when a11y props are set', () => {
    const a11yOps: Array<{ opcode: number; nodeId: NodeId; propId: number; arg0: number; str?: string }> = [];
    const host: HostAdapter = {
      createView: () => {},
      destroyView: () => {},
      attachChild: () => {},
      detachChild: () => {},
      applyFrame: () => {},
      dispatchOp(opcode, nodeId, propId, arg0, _arg1, slabBytes) {
        if (opcode === Opcode.HOST_SET_A11Y_I32 || opcode === Opcode.HOST_SET_A11Y_STR) {
          a11yOps.push({
            opcode,
            nodeId,
            propId,
            arg0,
            ...(slabBytes ? { str: decodeSlabUtf8(slabBytes) } : {}),
          });
        }
      },
    };

    const kernel = createKernel({ layout: createMasonLayoutEngine(), host });
    const ops = createNsVueRendererOptions(kernel);

    const plain = ops.createElement('view', undefined, undefined, {
      width: 100,
      height: 50,
      backgroundColor: '#1e293b',
    });
    ops.mount(plain, { width: 100, height: 50 });
    expect(a11yOps).toHaveLength(0);

    const labeled = ops.createElement('button', undefined, undefined, {
      accessible: true,
      role: 'button',
      accessibilityState: 'selected',
      'aria-live': 'polite',
      'aria-hidden': false,
      accessibilityHeading: true,
      'aria-label': 'Submit order',
      accessibilityHint: 'Double tap to submit',
      accessibilityValue: 'ready',
      testId: 'submit-btn',
    });
    ops.insert(labeled, plain);
    ops.flush();

    expect(a11yOps).toContainEqual({
      opcode: Opcode.HOST_SET_A11Y_I32,
      nodeId: labeled.id,
      propId: A11yProp.ENABLED,
      arg0: 1,
    });
    expect(a11yOps).toContainEqual({
      opcode: Opcode.HOST_SET_A11Y_I32,
      nodeId: labeled.id,
      propId: A11yProp.ROLE,
      arg0: A11yRole.BUTTON,
    });
    expect(a11yOps).toContainEqual({
      opcode: Opcode.HOST_SET_A11Y_I32,
      nodeId: labeled.id,
      propId: A11yProp.STATE,
      arg0: A11yState.SELECTED,
    });
    expect(a11yOps).toContainEqual({
      opcode: Opcode.HOST_SET_A11Y_I32,
      nodeId: labeled.id,
      propId: A11yProp.LIVE_REGION,
      arg0: A11yLiveRegion.POLITE,
    });
    expect(a11yOps).toContainEqual({
      opcode: Opcode.HOST_SET_A11Y_I32,
      nodeId: labeled.id,
      propId: A11yProp.HIDDEN,
      arg0: 0,
    });
    expect(a11yOps).toContainEqual({
      opcode: Opcode.HOST_SET_A11Y_I32,
      nodeId: labeled.id,
      propId: A11yProp.HEADING,
      arg0: 1,
    });
    expect(a11yOps).toContainEqual({
      opcode: Opcode.HOST_SET_A11Y_STR,
      nodeId: labeled.id,
      propId: A11yProp.LABEL,
      arg0: expect.any(Number),
      str: 'Submit order',
    });
    expect(a11yOps).toContainEqual({
      opcode: Opcode.HOST_SET_A11Y_STR,
      nodeId: labeled.id,
      propId: A11yProp.HINT,
      arg0: expect.any(Number),
      str: 'Double tap to submit',
    });
    expect(a11yOps).toContainEqual({
      opcode: Opcode.HOST_SET_A11Y_STR,
      nodeId: labeled.id,
      propId: A11yProp.VALUE,
      arg0: expect.any(Number),
      str: 'ready',
    });
    expect(a11yOps).toContainEqual({
      opcode: Opcode.HOST_SET_A11Y_STR,
      nodeId: labeled.id,
      propId: A11yProp.IDENTIFIER,
      arg0: expect.any(Number),
      str: 'submit-btn',
    });

    kernel.destroy();
  });

  it('supports Input, Switch, Slider opcodes/props, CSS Grid string props, text aggregation, and dispatchNodeEvent', () => {
    const widgetProps = new Map<string, number>();
    const widgetStrings = new Map<string, string>();
    const clickChanges: Array<{ id: NodeId; clickable: boolean }> = [];

    const recordWidget = (opcode: number) => (
      id: NodeId,
      propId: number,
      arg0: number,
      _arg1: number,
      slab?: Uint8Array,
    ) => {
      if (slab) {
        widgetStrings.set(`${opcode}:${id}:${propId}`, decodeSlabUtf8(slab));
      } else {
        widgetProps.set(`${opcode}:${id}:${propId}`, arg0);
      }
    };

    const kernel = createKernel({
      layout: createMasonLayoutEngine(),
      widgets: {
        [WidgetOpcode.VIEW]: recordWidget(WidgetOpcode.VIEW),
        [WidgetOpcode.TEXT]: recordWidget(WidgetOpcode.TEXT),
        [WidgetOpcode.BUTTON]: recordWidget(WidgetOpcode.BUTTON),
        [WidgetOpcode.INPUT]: recordWidget(WidgetOpcode.INPUT),
        [WidgetOpcode.SWITCH]: recordWidget(WidgetOpcode.SWITCH),
        [WidgetOpcode.SLIDER]: recordWidget(WidgetOpcode.SLIDER),
      },
    });

    const ops = createNsVueRendererOptions(kernel, {
      onNodeClickableChange: (id, clickable) => clickChanges.push({ id, clickable }),
    });

    const grid = ops.createElement('section', undefined, undefined, {
      style: {
        display: 'grid',
        gridTemplateColumns: 'repeat(3, 1fr)',
        gridTemplateRows: '60px auto',
        gap: 8,
        padding: '12 16',
        boxShadow: '0 8px 20px rgba(0, 0, 0, 0.35)',
        overflowX: 'hidden',
        overflowY: 'scroll',
      },
    });
    const gridItem = ops.createElement('div', undefined, undefined, {
      style: { gridColumn: '1 / 3', gridRow: '1 / 2' },
    });
    ops.insert(gridItem, grid);

    let clickCount = 0;
    const btn = ops.createElement('Button', undefined, undefined, {
      bold: true,
      maxLines: 1,
      onClick: () => {
        clickCount++;
      },
    });
    const t1 = ops.createText('Hello ');
    const t2 = ops.createText('Vue');
    ops.insert(t1, btn);
    ops.insert(t2, btn);
    expect(t1.id).toBe(NODE_ID_NULL);
    expect(t2.id).toBe(NODE_ID_NULL);
    ops.insert(btn, grid);

    let lastInput = '';
    const input = ops.createElement('TextField', undefined, undefined, {
      text: 'Initial',
      hint: 'Enter name',
      keyboardType: 'email',
      secure: true,
      editable: true,
      maxLength: 32,
      focus: true,
      fontSize: 16,
      color: '#f8fafc',
      hintColor: '#94a3b8',
      onInput: (ev: unknown) => {
        lastInput = String((ev as { value?: string })?.value ?? '');
      },
    });
    ops.insert(input, grid);

    const sw = ops.createElement('Switch', undefined, undefined, {
      checked: true,
      enabled: true,
      color: '#00b894',
      offColor: '#334155',
    });
    ops.insert(sw, grid);

    const slider = ops.createElement('Slider', undefined, undefined, {
      value: 75,
      minValue: 0,
      maxValue: 100,
      step: 5,
      enabled: true,
      color: '#38bdf8',
    });
    ops.insert(slider, grid);

    ops.mount(grid, { width: 360, height: 640 });

    // Opcodes
    expect(btn.opcode).toBe(WidgetOpcode.BUTTON);
    expect(input.opcode).toBe(WidgetOpcode.INPUT);
    expect(sw.opcode).toBe(WidgetOpcode.SWITCH);
    expect(slider.opcode).toBe(WidgetOpcode.SLIDER);

    // CSS Grid & universal string props
    expect(widgetStrings.get(`${WidgetOpcode.VIEW}:${grid.id}:${MASON_VIEW_STYLE_PROPS.GRID_TEMPLATE_COLUMNS}`)).toBe(
      'repeat(3, 1fr)',
    );
    expect(widgetStrings.get(`${WidgetOpcode.VIEW}:${grid.id}:${MASON_VIEW_STYLE_PROPS.GRID_TEMPLATE_ROWS}`)).toBe(
      '60px auto',
    );
    expect(widgetStrings.get(`${WidgetOpcode.VIEW}:${grid.id}:${MASON_VIEW_STYLE_PROPS.BOX_SHADOW}`)).toBe(
      '0 8px 20px rgba(0, 0, 0, 0.35)',
    );
    expect(widgetStrings.get(`${WidgetOpcode.VIEW}:${grid.id}:${MASON_VIEW_STYLE_PROPS.OVERFLOW_Y}`)).toBe('scroll');
    expect(widgetStrings.get(`${WidgetOpcode.VIEW}:${gridItem.id}:${MASON_VIEW_STYLE_PROPS.GRID_COLUMN}`)).toBe(
      '1 / 3',
    );

    // Button #text aggregation without extra NodeIds
    expect(widgetStrings.get(`${WidgetOpcode.BUTTON}:${btn.id}:1`)).toBe('Hello Vue');
    expect(widgetProps.get(`${WidgetOpcode.BUTTON}:${btn.id}:5`)).toBe(1);
    expect(widgetProps.get(`${WidgetOpcode.BUTTON}:${btn.id}:6`)).toBe(1);

    // Input props
    expect(widgetStrings.get(`${WidgetOpcode.INPUT}:${input.id}:${INPUT_WIDGET_PROPS.TEXT}`)).toBe('Initial');
    expect(widgetStrings.get(`${WidgetOpcode.INPUT}:${input.id}:${INPUT_WIDGET_PROPS.HINT}`)).toBe('Enter name');
    expect(widgetProps.get(`${WidgetOpcode.INPUT}:${input.id}:${INPUT_WIDGET_PROPS.KEYBOARD_TYPE}`)).toBe(1);
    expect(widgetProps.get(`${WidgetOpcode.INPUT}:${input.id}:${INPUT_WIDGET_PROPS.SECURE}`)).toBe(1);
    expect(widgetProps.get(`${WidgetOpcode.INPUT}:${input.id}:${INPUT_WIDGET_PROPS.EDITABLE}`)).toBe(1);
    expect(widgetProps.get(`${WidgetOpcode.INPUT}:${input.id}:${INPUT_WIDGET_PROPS.MAX_LENGTH}`)).toBe(32);
    expect(widgetProps.get(`${WidgetOpcode.INPUT}:${input.id}:${INPUT_WIDGET_PROPS.FOCUS}`)).toBe(1);
    expect(u32ToF32(widgetProps.get(`${WidgetOpcode.INPUT}:${input.id}:${INPUT_WIDGET_PROPS.FONT_SIZE}`)!)).toBeCloseTo(
      16,
    );
    expect(widgetProps.get(`${WidgetOpcode.INPUT}:${input.id}:${INPUT_WIDGET_PROPS.COLOR}`)).toBe(0xf8fafcff);
    expect(widgetProps.get(`${WidgetOpcode.INPUT}:${input.id}:${INPUT_WIDGET_PROPS.HINT_COLOR}`)).toBe(0x94a3b8ff);

    // Switch props
    expect(widgetProps.get(`${WidgetOpcode.SWITCH}:${sw.id}:${SWITCH_WIDGET_PROPS.CHECKED}`)).toBe(1);
    expect(widgetProps.get(`${WidgetOpcode.SWITCH}:${sw.id}:${SWITCH_WIDGET_PROPS.ENABLED}`)).toBe(1);
    expect(widgetProps.get(`${WidgetOpcode.SWITCH}:${sw.id}:${SWITCH_WIDGET_PROPS.COLOR}`)).toBe(0x00b894ff);
    expect(widgetProps.get(`${WidgetOpcode.SWITCH}:${sw.id}:${SWITCH_WIDGET_PROPS.OFF_COLOR}`)).toBe(0x334155ff);

    // Slider props
    expect(u32ToF32(widgetProps.get(`${WidgetOpcode.SLIDER}:${slider.id}:${SLIDER_WIDGET_PROPS.VALUE}`)!)).toBeCloseTo(
      75,
    );
    expect(
      u32ToF32(widgetProps.get(`${WidgetOpcode.SLIDER}:${slider.id}:${SLIDER_WIDGET_PROPS.MIN_VALUE}`)!),
    ).toBeCloseTo(0);
    expect(
      u32ToF32(widgetProps.get(`${WidgetOpcode.SLIDER}:${slider.id}:${SLIDER_WIDGET_PROPS.MAX_VALUE}`)!),
    ).toBeCloseTo(100);
    expect(u32ToF32(widgetProps.get(`${WidgetOpcode.SLIDER}:${slider.id}:${SLIDER_WIDGET_PROPS.STEP}`)!)).toBeCloseTo(
      5,
    );
    expect(widgetProps.get(`${WidgetOpcode.SLIDER}:${slider.id}:${SLIDER_WIDGET_PROPS.ENABLED}`)).toBe(1);
    expect(widgetProps.get(`${WidgetOpcode.SLIDER}:${slider.id}:${SLIDER_WIDGET_PROPS.COLOR}`)).toBe(0x38bdf8ff);

    // Clickability tracking & dispatchNodeEvent forwarding (`tap` -> `click`, `textChange` -> `input`)
    expect(clickChanges).toContainEqual({ id: btn.id, clickable: true });
    expect(ops.dispatchNodeEvent(btn.id, 'tap')).toBe(true);
    expect(clickCount).toBe(1);
    expect(ops.dispatchNodeEvent(input.id, 'textChange', { value: 'Dylan' })).toBe(true);
    expect(lastInput).toBe('Dylan');

    kernel.destroy();
  });
});
