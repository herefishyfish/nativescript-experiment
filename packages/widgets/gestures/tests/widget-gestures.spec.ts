import { readFileSync } from 'node:fs';
import { resolve } from 'node:path';
import { describe, expect, it, vi } from 'vitest';
import {
  ALL_SWIPE_DIRECTIONS,
  GESTURES_AOT_METADATA,
  GESTURES_WIDGET_OPCODE,
  GESTURE_VALUE_EVENT_NAME,
  GestureEventName,
  GestureProp,
  GestureRegistry,
  GestureState,
  GestureType,
  SwipeDirection,
  attachDoubleTap,
  attachLongPress,
  attachPan,
  attachPinch,
  attachRotation,
  attachSwipe,
  attachTap,
  createGestureController,
  isGestureValueEvent,
  parseNativeGestureEvent,
  type GestureHostTarget,
  type WidgetCommandSink,
} from '../src/index.js';

function createMockSink() {
  const props: Array<{
    nodeId: number;
    opcode: number;
    propId: number;
    arg0: number;
    arg1: number | undefined;
  }> = [];
  const sink: WidgetCommandSink<number> = {
    createNode: () => 1,
    setWidgetProp(nodeId, opcode, propId, arg0, arg1) {
      props.push({ nodeId, opcode, propId, arg0, arg1 });
    },
    setWidgetStringProp() {},
  };
  return { sink, props };
}

function createMockHost() {
  const { sink, props } = createMockSink();
  const listeners = new Map<number, Set<(eventName: string, rawValue: string) => void>>();
  const host: GestureHostTarget<number> = {
    kernel: sink,
    registerNodeValueListener(nodeId, listener) {
      const id = Number(nodeId);
      let set = listeners.get(id);
      if (!set) {
        set = new Set();
        listeners.set(id, set);
      }
      set.add(listener);
      return () => {
        set?.delete(listener);
        if (set && set.size === 0) listeners.delete(id);
      };
    },
  };
  const emit = (nodeId: number, eventName: string, rawValue: string) => {
    const set = listeners.get(nodeId);
    if (!set) return;
    for (const fn of [...set]) fn(eventName, rawValue);
  };
  return { host, props, listeners, emit };
}

describe('@ns-experiment/widget-gestures', () => {
  it('registers, enables, dispatches, and disables all 7 gesture types on NodeId', () => {
    const { sink, props } = createMockSink();
    const registry = new GestureRegistry<number>(sink);

    const onTap = vi.fn();
    const onDoubleTap = vi.fn();
    const onLongPress = vi.fn();
    const onPan = vi.fn();
    const onPinch = vi.fn();
    const onSwipe = vi.fn();
    const onRotation = vi.fn();

    const unsubTap = registry.onTap(7, onTap);
    registry.onDoubleTap(7, onDoubleTap);
    registry.onLongPress(7, onLongPress);
    registry.onPan(7, onPan);
    registry.onPinch(7, onPinch);
    registry.onSwipe(7, onSwipe, SwipeDirection.LEFT | SwipeDirection.RIGHT);
    registry.onRotation(7, onRotation);

    expect(GESTURES_WIDGET_OPCODE).toBe(0xa8);
    expect(props).toHaveLength(7);
    expect(props[0]).toEqual({
      nodeId: 7,
      opcode: 0xa8,
      propId: GestureProp.ENABLE_RECOGNIZER,
      arg0: GestureType.TAP,
      arg1: 0,
    });
    expect(props[5]!.arg1).toBe(SwipeDirection.LEFT | SwipeDirection.RIGHT);

    expect(
      registry.dispatch({
        nodeId: 7,
        type: GestureType.TAP,
        state: GestureState.ENDED,
        x: 120,
        y: 80,
      }),
    ).toBe(1);
    registry.dispatch({
      nodeId: 7,
      type: GestureType.DOUBLE_TAP,
      state: GestureState.ENDED,
      x: 120,
      y: 80,
    });
    registry.dispatch({
      nodeId: 7,
      type: GestureType.LONG_PRESS,
      state: GestureState.BEGAN,
      x: 120,
      y: 80,
    });
    registry.dispatch({
      nodeId: 7,
      type: GestureType.PAN,
      state: GestureState.CHANGED,
      x: 140,
      y: 95,
      deltaX: 20,
      deltaY: 15,
    });
    registry.dispatch({
      nodeId: 7,
      type: GestureType.PINCH,
      state: GestureState.CHANGED,
      x: 150,
      y: 100,
      scale: 1.75,
    });
    registry.dispatch({
      nodeId: 7,
      type: GestureType.SWIPE,
      state: GestureState.ENDED,
      x: 200,
      y: 100,
      direction: SwipeDirection.RIGHT,
    });
    registry.dispatch({
      nodeId: 7,
      type: GestureType.ROTATION,
      state: GestureState.CHANGED,
      x: 150,
      y: 100,
      rotation: 0.785,
    });

    expect(onTap).toHaveBeenCalledOnce();
    expect(onDoubleTap).toHaveBeenCalledOnce();
    expect(onLongPress).toHaveBeenCalledOnce();
    expect(onPan).toHaveBeenCalledWith(expect.objectContaining({ deltaX: 20, deltaY: 15 }));
    expect(onPinch).toHaveBeenCalledWith(expect.objectContaining({ scale: 1.75 }));
    expect(onSwipe).toHaveBeenCalledWith(
      expect.objectContaining({ direction: SwipeDirection.RIGHT }),
    );
    expect(onRotation).toHaveBeenCalledWith(
      expect.objectContaining({ rotation: 0.785 }),
    );

    unsubTap();
    expect(props[props.length - 1]).toEqual({
      nodeId: 7,
      opcode: 0xa8,
      propId: GestureProp.DISABLE_RECOGNIZER,
      arg0: GestureType.TAP,
      arg1: undefined,
    });
    expect(
      registry.dispatch({
        nodeId: 7,
        type: GestureType.TAP,
        state: GestureState.ENDED,
        x: 0,
        y: 0,
      }),
    ).toBe(0);
  });

  it('parses native Android gesture JSON for both "gesture" and "gesture:<kind>" event names', () => {
    expect(isGestureValueEvent(GESTURE_VALUE_EVENT_NAME)).toBe(true);
    expect(isGestureValueEvent(GestureEventName.DOUBLE_TAP)).toBe(true);
    expect(isGestureValueEvent('textChange')).toBe(false);

    // Format emitted by NsAndroidRuntime.kt: eventName="gesture"
    const pan = parseNativeGestureEvent(
      42,
      'gesture',
      JSON.stringify({
        type: GestureType.PAN,
        name: 'pan',
        state: GestureState.CHANGED,
        x: 182.5,
        y: 94.0,
        deltaX: 24.5,
        deltaY: -3.0,
        timestamp: 1700000000000,
      }),
    );
    expect(pan).toEqual({
      nodeId: 42,
      type: GestureType.PAN,
      name: 'pan',
      state: GestureState.CHANGED,
      x: 182.5,
      y: 94.0,
      deltaX: 24.5,
      deltaY: -3.0,
      timestamp: 1700000000000,
    });

    // Qualified event name format: "gesture:doubleTap" / "gesture:swipe"
    const dbl = parseNativeGestureEvent(
      9,
      'gesture:doubleTap',
      JSON.stringify({ x: 50, y: 60 }),
    );
    expect(dbl).toEqual({
      nodeId: 9,
      type: GestureType.DOUBLE_TAP,
      name: 'doubleTap',
      state: GestureState.ENDED,
      x: 50,
      y: 60,
    });

    const swipe = parseNativeGestureEvent(
      9,
      'gesture:swipe',
      JSON.stringify({ state: 'ended', x: 100, y: 100, direction: 'left' }),
    );
    expect(swipe).toEqual({
      nodeId: 9,
      type: GestureType.SWIPE,
      name: 'swipe',
      state: GestureState.ENDED,
      x: 100,
      y: 100,
      direction: SwipeDirection.LEFT,
    });

    // Invalid payloads return null safely
    expect(parseNativeGestureEvent(9, 'textChange', '{"type":2}')).toBeNull();
    expect(parseNativeGestureEvent(9, 'gesture', '{bad json')).toBeNull();
    expect(parseNativeGestureEvent(9, 'gesture', '{}')).toBeNull();
  });

  it('attaches typed 0xA8 recognizers directly on a host and cleans up on dispose', () => {
    const { host, props, listeners, emit } = createMockHost();
    const onTap = vi.fn();
    const onDbl = vi.fn();
    const onLong = vi.fn();
    const onPan = vi.fn();
    const onSwipe = vi.fn();
    const onPinch = vi.fn();
    const onRot = vi.fn();

    const disposers = [
      attachTap(host, 10, onTap),
      attachDoubleTap(host, 10, onDbl),
      attachLongPress(host, 10, onLong),
      attachPan(host, 10, onPan),
      attachSwipe(host, 10, onSwipe),
      attachPinch(host, 10, onPinch),
      attachRotation(host, 10, onRot),
    ];

    expect(props).toHaveLength(7);
    expect(props[4]).toEqual({
      nodeId: 10,
      opcode: 0xa8,
      propId: GestureProp.ENABLE_RECOGNIZER,
      arg0: GestureType.SWIPE,
      arg1: ALL_SWIPE_DIRECTIONS,
    });

    emit(10, 'gesture', JSON.stringify({ type: GestureType.DOUBLE_TAP, state: 2, x: 12, y: 34 }));
    emit(10, 'gesture:longPress', JSON.stringify({ state: 0, x: 15, y: 35 }));
    emit(10, 'gesture', JSON.stringify({ type: GestureType.PAN, state: 1, x: 20, y: 40, deltaX: 5, deltaY: -2 }));
    emit(10, 'gesture:pinch', JSON.stringify({ state: 1, x: 50, y: 50, scale: 1.4 }));
    emit(10, 'gesture:rotation', JSON.stringify({ state: 1, x: 50, y: 50, rotation: 30 }));
    emit(10, 'gesture:swipe', JSON.stringify({ state: 2, x: 80, y: 50, direction: SwipeDirection.UP }));
    emit(10, 'gesture:tap', JSON.stringify({ state: 2, x: 5, y: 5 }));

    expect(onTap).toHaveBeenCalledOnce();
    expect(onDbl).toHaveBeenCalledWith(expect.objectContaining({ type: GestureType.DOUBLE_TAP, x: 12, y: 34 }));
    expect(onLong).toHaveBeenCalledWith(expect.objectContaining({ type: GestureType.LONG_PRESS, state: 0 }));
    expect(onPan).toHaveBeenCalledWith(expect.objectContaining({ deltaX: 5, deltaY: -2 }));
    expect(onPinch).toHaveBeenCalledWith(expect.objectContaining({ scale: 1.4 }));
    expect(onRot).toHaveBeenCalledWith(expect.objectContaining({ rotation: 30 }));
    expect(onSwipe).toHaveBeenCalledWith(expect.objectContaining({ direction: SwipeDirection.UP }));

    for (const dispose of disposers) dispose();
    expect(listeners.size).toBe(0);
    expect(props.filter((p) => p.propId === GestureProp.DISABLE_RECOGNIZER)).toHaveLength(7);
  });

  it('shares one host value listener per node in createGestureController and cleans up on dispose', () => {
    const { host, props, listeners, emit } = createMockHost();
    const ctrl = createGestureController(host);

    const onPan = vi.fn();
    const onDbl = vi.fn();
    const unsubPan = ctrl.onPan(21, onPan);
    ctrl.onDoubleTap(21, onDbl);

    expect(listeners.get(21)?.size).toBe(1);

    emit(21, 'gesture', JSON.stringify({ type: GestureType.PAN, state: 1, x: 10, y: 20, deltaX: 8, deltaY: 0 }));
    emit(21, 'gesture:doubleTap', JSON.stringify({ state: 2, x: 10, y: 20 }));

    expect(onPan).toHaveBeenCalledOnce();
    expect(onDbl).toHaveBeenCalledOnce();

    unsubPan();
    expect(listeners.get(21)?.size).toBe(1);

    ctrl.dispose();
    expect(listeners.size).toBe(0);
    expect(props.filter((p) => p.propId === GestureProp.DISABLE_RECOGNIZER)).toHaveLength(2);
  });

  it('has AOT metadata, sideEffects: false, and zero custom ns manifest', () => {
    expect(GESTURES_AOT_METADATA.opcode).toBe(0xa8);
    const pkg = JSON.parse(
      readFileSync(resolve(import.meta.dirname, '..', 'package.json'), 'utf8'),
    ) as Record<string, unknown>;
    expect('ns' in pkg).toBe(false);
    expect(pkg['sideEffects']).toBe(false);
  });
});
