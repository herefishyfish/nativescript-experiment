import { readFileSync } from 'node:fs';
import { resolve } from 'node:path';
import { afterEach, describe, expect, it } from 'vitest';
import {
  CANVAS_AOT_METADATA,
  CANVAS_WIDGET_OPCODE,
  CNV1_HEADER_BYTES,
  CNV1_MAGIC,
  CNV1_VERSION,
  CanvasCommandEncoder,
  CanvasContextType,
  CanvasDrawOp,
  CanvasProp,
  createCanvas,
  decodeCanvasCommands,
  getPlatformCanvasBackend,
  getSurfaceHandle,
  packRgba,
  presentCanvasCommands,
  registerPlatformCanvasBackend,
  releaseSurfaceHandle,
  requestFrame,
  setCanvasSize,
  submitCanvasFrame,
  u32ToF32,
  unpackRgba,
  type Canvas2DFallbackContext,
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

function createRecording2DContext() {
  const calls: string[] = [];
  const ctx: Canvas2DFallbackContext = {
    fillStyle: '#000000',
    strokeStyle: '#000000',
    lineWidth: 1,
    globalAlpha: 1,
    save() {
      calls.push('save');
    },
    restore() {
      calls.push('restore');
    },
    translate(x, y) {
      calls.push(`translate:${x},${y}`);
    },
    scale(x, y) {
      calls.push(`scale:${x},${y}`);
    },
    rotate(angle) {
      calls.push(`rotate:${angle.toFixed(3)}`);
    },
    beginPath() {
      calls.push('beginPath');
    },
    moveTo(x, y) {
      calls.push(`moveTo:${x},${y}`);
    },
    lineTo(x, y) {
      calls.push(`lineTo:${x},${y}`);
    },
    quadraticCurveTo(cpx, cpy, x, y) {
      calls.push(`quadTo:${cpx},${cpy},${x},${y}`);
    },
    bezierCurveTo(c1x, c1y, c2x, c2y, x, y) {
      calls.push(`cubicTo:${c1x},${c1y},${c2x},${c2y},${x},${y}`);
    },
    closePath() {
      calls.push('closePath');
    },
    rect(x, y, w, h) {
      calls.push(`rect:${x},${y},${w},${h}`);
    },
    arc(x, y, r) {
      calls.push(`arc:${x},${y},${r}`);
    },
    clip() {
      calls.push('clip');
    },
    fill() {
      calls.push(`fill:${ctx.fillStyle}`);
    },
    stroke() {
      calls.push(`stroke:${ctx.strokeStyle}:w=${ctx.lineWidth}`);
    },
    fillRect(x, y, w, h) {
      calls.push(`fillRect:${x},${y},${w},${h}:${ctx.fillStyle}`);
    },
    strokeRect(x, y, w, h) {
      calls.push(`strokeRect:${x},${y},${w},${h}:${ctx.strokeStyle}`);
    },
    clearRect(x, y, w, h) {
      calls.push(`clearRect:${x},${y},${w},${h}`);
    },
    setTransform(a, b, c, d, e, f) {
      calls.push(`setTransform:${a},${b},${c},${d},${e},${f}`);
    },
  };
  return { ctx, calls };
}

afterEach(() => {
  registerPlatformCanvasBackend(null);
});

describe('@ns-experiment/widget-canvas', () => {
  it('runs a minimal GPU/physics canvas loop with zero layout engine and zero other widgets', () => {
    const { sink, created, props } = createZeroLayoutCanvasSink();
    const surfaceId = createCanvas(sink, CanvasContextType.WEBGPU);
    setCanvasSize(sink, surfaceId, 390, 844, 3);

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

  it('has sideEffects: false, zero custom ns manifest, and platform optionalDependencies', () => {
    const pkg = JSON.parse(
      readFileSync(resolve(import.meta.dirname, '..', 'package.json'), 'utf8'),
    ) as Record<string, unknown>;
    expect('ns' in pkg).toBe(false);
    expect(pkg['sideEffects']).toBe(false);
    const optDeps = pkg['optionalDependencies'] as Record<string, string>;
    expect(optDeps['@ns-experiment/widget-canvas-android']).toBe('workspace:*');
    expect(optDeps['@ns-experiment/widget-canvas-ios']).toBe('workspace:*');
    expect(optDeps['@ns-experiment/widget-canvas-windows']).toBe('workspace:*');
    expect(optDeps['@ns-experiment/widget-canvas-linux']).toBe('workspace:*');
  });

  it('encodes and decodes all 25 CNV1 draw commands losslessly with zero-allocation reset()', () => {
    const encoder = new CanvasCommandEncoder(256);
    const backingBefore = encoder.backingBuffer;

    const red = packRgba(255, 0, 0, 255);
    const green = packRgba(0, 200, 50, 128);
    expect(unpackRgba(green)).toEqual({ r: 0, g: 200, b: 50, a: 128 });

    encoder
      .clear(packRgba(16, 20, 28, 255))
      .setFillColor(red)
      .setStrokeColor(green)
      .setLineWidth(3.5)
      .setGlobalAlpha(0.75)
      .save()
      .translate(10, 20)
      .scale(2, 2)
      .rotate(0.5)
      .clipRect(0, 0, 100, 80)
      .fillRect(5, 6, 40, 30)
      .strokeRect(8, 9, 24, 18)
      .fillRoundedRect(12, 14, 30, 20, 6)
      .fillCircle(50, 50, 15)
      .strokeCircle(50, 50, 18)
      .drawLine(1, 2, 30, 40)
      .beginPath()
      .moveTo(0, 0)
      .lineTo(10, 0)
      .quadTo(20, 10, 10, 20)
      .cubicTo(5, 25, 2, 15, 0, 10)
      .closePath()
      .fillPath()
      .strokePath()
      .restore();

    const frame = encoder.finish();
    expect(frame.byteLength).toBeGreaterThan(CNV1_HEADER_BYTES);
    expect(encoder.backingBuffer).toBe(backingBefore);

    const decoded = decodeCanvasCommands(frame);
    expect(decoded.header.magic).toBe(CNV1_MAGIC);
    expect(decoded.header.version).toBe(CNV1_VERSION);
    expect(decoded.header.commandCount).toBe(25);
    expect(decoded.header.byteLength).toBe(frame.byteLength);
    expect(decoded.commands.map((c) => c.op)).toEqual([
      CanvasDrawOp.CLEAR,
      CanvasDrawOp.SET_FILL_COLOR,
      CanvasDrawOp.SET_STROKE_COLOR,
      CanvasDrawOp.SET_LINE_WIDTH,
      CanvasDrawOp.SET_GLOBAL_ALPHA,
      CanvasDrawOp.SAVE,
      CanvasDrawOp.TRANSLATE,
      CanvasDrawOp.SCALE,
      CanvasDrawOp.ROTATE,
      CanvasDrawOp.CLIP_RECT,
      CanvasDrawOp.FILL_RECT,
      CanvasDrawOp.STROKE_RECT,
      CanvasDrawOp.FILL_ROUNDED_RECT,
      CanvasDrawOp.FILL_CIRCLE,
      CanvasDrawOp.STROKE_CIRCLE,
      CanvasDrawOp.DRAW_LINE,
      CanvasDrawOp.BEGIN_PATH,
      CanvasDrawOp.MOVE_TO,
      CanvasDrawOp.LINE_TO,
      CanvasDrawOp.QUAD_TO,
      CanvasDrawOp.CUBIC_TO,
      CanvasDrawOp.CLOSE_PATH,
      CanvasDrawOp.FILL_PATH,
      CanvasDrawOp.STROKE_PATH,
      CanvasDrawOp.RESTORE,
    ]);

    // Reuse same backing ArrayBuffer across frames (zero allocation)
    encoder.reset().clear(red).fillRect(0, 0, 10, 10);
    const frame2 = encoder.finish();
    expect(encoder.backingBuffer).toBe(backingBefore);
    expect(decodeCanvasCommands(frame2).commands.length).toBe(2);
  });

  it('rejects malformed or truncated CNV1 buffers', () => {
    expect(() => decodeCanvasCommands(new Uint8Array(4))).toThrow(/truncated/i);
    const badMagic = new Uint8Array(16);
    expect(() => decodeCanvasCommands(badMagic)).toThrow(/magic/i);
  });

  it('dispatches ONE packed Uint8Array to platform backend first and falls back to CanvasRenderingContext2D', () => {
    const encoder = new CanvasCommandEncoder();
    encoder
      .clear(packRgba(0, 0, 0, 255))
      .setFillColor(packRgba(255, 128, 0, 255))
      .fillRect(10, 20, 30, 40)
      .fillCircle(50, 50, 12)
      .drawLine(0, 0, 10, 10);
    const buf = encoder.finishCopy();

    const crossings: Array<{ nodeId: number; bytes: number; w: number; h: number }> = [];
    registerPlatformCanvasBackend({
      name: 'android-ndk-c11',
      submitFrame(nodeId, commands, width, height) {
        crossings.push({ nodeId, bytes: commands.byteLength, w: width, h: height });
        return true;
      },
    });
    expect(getPlatformCanvasBackend()?.name).toBe('android-ndk-c11');

    const { ctx, calls } = createRecording2DContext();
    const { sink } = createZeroLayoutCanvasSink();
    const surfaceId = createCanvas(sink, CanvasContextType.CONTEXT_2D);
    setCanvasSize(sink, surfaceId, 320, 240, 2);

    const platformResult = presentCanvasCommands(surfaceId, buf, ctx);
    expect(platformResult.backend).toBe('platform');
    expect(platformResult.backendName).toBe('android-ndk-c11');
    expect(crossings).toEqual([{ nodeId: surfaceId, bytes: buf.byteLength, w: 320, h: 240 }]);
    expect(calls.length).toBe(0);

    // Clear platform backend -> falls back cleanly to CanvasRenderingContext2D
    registerPlatformCanvasBackend(null);
    const fallbackResult = submitCanvasFrame(surfaceId, buf, {
      width: 320,
      height: 240,
      fallbackContext: ctx,
    });
    expect(fallbackResult.backend).toBe('canvas2d-fallback');
    expect(fallbackResult.commandCount).toBe(5);
    expect(calls).toContain('fillRect:10,20,30,40:rgba(255, 128, 0, 1)');
    expect(calls).toContain('arc:50,50,12');

    releaseSurfaceHandle(surfaceId);
  });
});
