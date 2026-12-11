import { readFileSync } from 'node:fs';
import { resolve } from 'node:path';
import { describe, expect, it, vi } from 'vitest';
import {
  GESTURES_AOT_METADATA,
  GESTURES_WIDGET_OPCODE,
  GestureProp,
  GestureRegistry,
  GestureState,
  GestureType,
  SwipeDirection,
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

  it('has AOT metadata, sideEffects: false, and zero custom ns manifest', () => {
    expect(GESTURES_AOT_METADATA.opcode).toBe(0xa8);
    const pkg = JSON.parse(
      readFileSync(resolve(import.meta.dirname, '..', 'package.json'), 'utf8'),
    ) as Record<string, unknown>;
    expect('ns' in pkg).toBe(false);
    expect(pkg['sideEffects']).toBe(false);
  });
});
