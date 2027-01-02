import { describe, expect, it, vi } from 'vitest';
import { WidgetOpcode, toNodeId } from '@ns-experiment/kernel';
import {
  ANDROID_HOST_WIDGET_OPCODES,
  CANVAS_WIDGET_PROPS,
  DEFAULT_TAG_OPCODES,
  GESTURE_TYPE_IDS,
  GESTURE_WIDGET_PROPS,
  INPUT_WIDGET_PROPS,
  MASON_VIEW_STYLE_PROPS,
  OP_WIDGET_ANIMATIONS,
  OP_WIDGET_CANVAS,
  OP_WIDGET_DYNAMIC,
  OP_WIDGET_GESTURES,
  SLIDER_WIDGET_PROPS,
  SWITCH_WIDGET_PROPS,
  WIDGET_PROPS,
  createAndroidHostBindings,
  isTextAggregatingOpcode,
  type AndroidRuntimeBridge,
} from '../src/index.js';

function createMockAndroidRuntime(): AndroidRuntimeBridge {
  return {
    installNapiBindings: vi.fn(() => true),
    attachRootContainer: vi.fn(() => ({})),
    setRootNodeId: vi.fn(),
    createView: vi.fn(),
    destroyView: vi.fn(),
    attachChild: vi.fn(),
    detachChild: vi.fn(),
    applyFrame: vi.fn(),
    dispatchHostOp: vi.fn(),
    dispatchHostOpStr: vi.fn(),
    onWidgetProp: vi.fn(),
    onWidgetStringPropStr: vi.fn(),
    verifyRenderedTree: vi.fn(() => true),
    snapshotStateJson: vi.fn(() => '{}'),
    emitVerificationLog: vi.fn(),
  };
}

describe('@ns-experiment/host protocol', () => {
  it('exposes canonical WIDGET_PROPS tables and DEFAULT_TAG_OPCODES including DYNAMIC, CANVAS, GESTURES, ANIMATIONS', () => {
    expect(WIDGET_PROPS.INPUT).toBe(INPUT_WIDGET_PROPS);
    expect(WIDGET_PROPS.SWITCH).toBe(SWITCH_WIDGET_PROPS);
    expect(WIDGET_PROPS.SLIDER).toBe(SLIDER_WIDGET_PROPS);
    expect(WIDGET_PROPS.CANVAS).toBe(CANVAS_WIDGET_PROPS);
    expect(WIDGET_PROPS.GESTURE).toBe(GESTURE_WIDGET_PROPS);
    expect(WIDGET_PROPS.GESTURE_TYPE_IDS).toBe(GESTURE_TYPE_IDS);
    expect(WIDGET_PROPS.MASON_VIEW).toBe(MASON_VIEW_STYLE_PROPS);

    expect(DEFAULT_TAG_OPCODES['dynamic']).toBe(WidgetOpcode.DYNAMIC);
    expect(DEFAULT_TAG_OPCODES['ns-dynamic']).toBe(0xff);
    expect(DEFAULT_TAG_OPCODES['canvas']).toBe(OP_WIDGET_CANVAS);
    expect(DEFAULT_TAG_OPCODES['ns-canvas']).toBe(0xa6);
    expect(DEFAULT_TAG_OPCODES['gestures']).toBe(OP_WIDGET_GESTURES);
    expect(DEFAULT_TAG_OPCODES['animations']).toBe(OP_WIDGET_ANIMATIONS);
    expect(DEFAULT_TAG_OPCODES['StackLayout']).toBe(WidgetOpcode.VIEW);
    expect(DEFAULT_TAG_OPCODES['TextField']).toBe(WidgetOpcode.INPUT);
    expect(DEFAULT_TAG_OPCODES['Button']).toBe(WidgetOpcode.BUTTON);

    expect(isTextAggregatingOpcode(WidgetOpcode.TEXT)).toBe(true);
    expect(isTextAggregatingOpcode(WidgetOpcode.BUTTON)).toBe(true);
    expect(isTextAggregatingOpcode(WidgetOpcode.VIEW)).toBe(false);
  });

  it('wires DYNAMIC, CANVAS, GESTURES, ANIMATIONS and all standard opcodes in createAndroidHostBindings', () => {
    const runtime = createMockAndroidRuntime();
    const { host, widgets } = createAndroidHostBindings(runtime, [0xc0]);

    for (const op of ANDROID_HOST_WIDGET_OPCODES) {
      expect(typeof widgets[op]).toBe('function');
    }
    expect(typeof widgets[WidgetOpcode.DYNAMIC]).toBe('function');
    expect(typeof widgets[OP_WIDGET_CANVAS]).toBe('function');
    expect(typeof widgets[OP_WIDGET_GESTURES]).toBe('function');
    expect(typeof widgets[OP_WIDGET_ANIMATIONS]).toBe('function');
    expect(typeof widgets[0xc0]).toBe('function');

    const nodeId = toNodeId(7);
    const bytes = new TextEncoder().encode('hello');

    // Numeric & string widget dispatch for extended opcodes
    widgets[OP_WIDGET_DYNAMIC]!(nodeId, 42, 100, 200);
    expect(runtime.onWidgetProp).toHaveBeenCalledWith(0xff, nodeId, 42, 100, 200);

    widgets[OP_WIDGET_DYNAMIC]!(nodeId, 43, 0, 5, bytes);
    expect(runtime.onWidgetStringPropStr).toHaveBeenCalledWith(0xff, nodeId, 43, 'hello');

    widgets[OP_WIDGET_ANIMATIONS]!(nodeId, 1, 99, 0);
    expect(runtime.onWidgetProp).toHaveBeenCalledWith(0xa9, nodeId, 1, 99, 0);

    widgets[OP_WIDGET_CANVAS]!(nodeId, CANVAS_WIDGET_PROPS.PIXEL_RATIO, 0x40000000, 0);
    expect(runtime.onWidgetProp).toHaveBeenCalledWith(0xa6, nodeId, 3, 0x40000000, 0);

    widgets[OP_WIDGET_GESTURES]!(nodeId, GESTURE_WIDGET_PROPS.ENABLE_RECOGNIZER, 1, 0);
    expect(runtime.onWidgetProp).toHaveBeenCalledWith(0xa8, nodeId, 1, 1, 0);

    // HostAdapter forwarding
    host.createView(nodeId, WidgetOpcode.VIEW, 2);
    host.attachChild(toNodeId(1), nodeId, 0);
    host.applyFrame(nodeId, { x: 1, y: 2, width: 30, height: 40 });
    host.dispatchOp(0x60, nodeId, 0, 0xff0000ff, 0);
    host.dispatchOp(0x65, nodeId, 10, 0, 5, bytes);
    host.detachChild(toNodeId(1), nodeId);
    host.destroyView(nodeId);

    expect(runtime.createView).toHaveBeenCalledWith(nodeId, WidgetOpcode.VIEW, 2);
    expect(runtime.attachChild).toHaveBeenCalledWith(toNodeId(1), nodeId, 0);
    expect(runtime.applyFrame).toHaveBeenCalledWith(nodeId, 1, 2, 30, 40);
    expect(runtime.dispatchHostOp).toHaveBeenCalledWith(0x60, 0, nodeId, 0xff0000ff, 0);
    expect(runtime.dispatchHostOpStr).toHaveBeenCalledWith(0x65, 10, nodeId, 'hello');
    expect(runtime.detachChild).toHaveBeenCalledWith(toNodeId(1), nodeId);
    expect(runtime.destroyView).toHaveBeenCalledWith(nodeId);
  });
});
