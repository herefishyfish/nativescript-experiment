import { readFileSync } from 'node:fs';
import { resolve } from 'node:path';
import { describe, expect, it } from 'vitest';
import {
  CANVAS_AOT_METADATA,
  CANVAS_WIDGET_OPCODE,
  CanvasContextType,
  CanvasProp,
  createCanvas,
  getSurfaceHandle,
  releaseSurfaceHandle,
  requestFrame,
  setCanvasSize,
  u32ToF32,
  type WidgetCommandSink,
} from '../src/index.js';

function createZeroLayoutCanvasSink() {
  let nextId = 1;
  const created: Array<{ nodeId: number; opcode: number }> = [];
  const props: Array<{
    nodeId: number;
    opcode: number;
    propId: number;
    arg0: number;
    arg1: number | undefined;
  }> = [];

  // Intentionally has NO layout methods at all — proves zero-layout compatibility!
  const sink: WidgetCommandSink<number> = {
    createNode(opcode: number) {
      const nodeId = nextId++;
      created.push({ nodeId, opcode });
      return nodeId;
    },
    setWidgetProp(nodeId, opcode, propId, arg0, arg1) {
      props.push({ nodeId, opcode, propId, arg0, arg1 });
    },
    setWidgetStringProp() {},
  };
  return { sink, created, props };
}

describe('@ns-experiment/widget-canvas', () => {
  it('runs a minimal GPU/physics canvas loop with zero layout engine and zero other widgets', () => {
    const { sink, created, props } = createZeroLayoutCanvasSink();
    const surfaceId = createCanvas(sink, CanvasContextType.WEBGPU);
    setCanvasSize(sink, surfaceId, 390, 844, 3);

    // Simulate 3 physics ticks
    let ballY = 0;
    let velocityY = 10;
    for (let i = 0; i < 3; i += 1) {
      ballY += velocityY;
      velocityY += 9.8;
      const frame = requestFrame(sink, surfaceId, i * 16.67);
      expect(frame).toBe(i + 1);
    }
    expect(ballY).toBeGreaterThan(0);

    const handle = getSurfaceHandle(surfaceId);
    expect(handle).toEqual({
      nodeId: surfaceId,
      opcode: 0xa6,
      contextType: CanvasContextType.WEBGPU,
      width: 390,
      height: 844,
      pixelRatio: 3,
      backingWidthPx: 1170,
      backingHeightPx: 2532,
      frameCount: 3,
    });

    expect(CANVAS_WIDGET_OPCODE).toBe(0xa6);
    expect(CANVAS_AOT_METADATA.requiresLayoutEngine).toBe(false);
    expect(created).toEqual([{ nodeId: 1, opcode: 0xa6 }]);
    expect(u32ToF32(props[1]!.arg0)).toBe(390);
    expect(u32ToF32(props[2]!.arg0)).toBe(844);
    expect(u32ToF32(props[3]!.arg0)).toBe(3);
    expect(props[4]!.propId).toBe(CanvasProp.REQUEST_FRAME);

    releaseSurfaceHandle(surfaceId);
    expect(getSurfaceHandle(surfaceId)).toBeNull();
  });

  it('has sideEffects: false and zero custom ns manifest', () => {
    const pkg = JSON.parse(
      readFileSync(resolve(import.meta.dirname, '..', 'package.json'), 'utf8'),
    ) as Record<string, unknown>;
    expect('ns' in pkg).toBe(false);
    expect(pkg['sideEffects']).toBe(false);
  });
});
