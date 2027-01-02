export * from './protocol.js';
export * from './encoder.js';
export * from './backend.js';

import {
  getPlatformCanvasBackend,
  submitCanvasFrame,
  type Canvas2DFallbackContext,
  type CanvasFrameDispatchResult,
} from './backend.js';

/** Canonical 8-bit widget opcode for Canvas GPU/2D surface (0xA6). */
export const CANVAS_WIDGET_OPCODE = 0xa6 as const;

/** Canonical Canvas widget property IDs. */
export const CanvasProp = {
  WIDTH: 1,
  HEIGHT: 2,
  PIXEL_RATIO: 3,
  CONTEXT_TYPE: 4,
  REQUEST_FRAME: 5,
  COMMANDS: 6,
} as const;

export type CanvasPropId = (typeof CanvasProp)[keyof typeof CanvasProp];

export const CanvasContextType = {
  CONTEXT_2D: 0,
  WEBGL2: 1,
  WEBGPU: 2,
} as const;

export type CanvasContextTypeValue =
  (typeof CanvasContextType)[keyof typeof CanvasContextType];

export interface WidgetCommandSink<TNode extends number = number> {
  createNode(widgetOpcode: number, flags?: number): TNode;
  setWidgetProp(
    nodeId: TNode,
    widgetOpcode: number,
    propId: number,
    arg0: number,
    arg1?: number,
  ): void;
  setWidgetStringProp(
    nodeId: TNode,
    widgetOpcode: number,
    propId: number,
    value: string,
  ): void;
}

export interface CanvasSurfaceHandle<TNode extends number = number> {
  readonly nodeId: TNode;
  readonly opcode: typeof CANVAS_WIDGET_OPCODE;
  readonly contextType: CanvasContextTypeValue;
  readonly width: number;
  readonly height: number;
  readonly pixelRatio: number;
  readonly backingWidthPx: number;
  readonly backingHeightPx: number;
  readonly frameCount: number;
}

const f32Scratch = new Float32Array(1);
const u32Scratch = new Uint32Array(f32Scratch.buffer);

export function f32ToU32(value: number): number {
  f32Scratch[0] = value;
  return u32Scratch[0]!;
}

export function u32ToF32(bits: number): number {
  u32Scratch[0] = bits >>> 0;
  return f32Scratch[0]!;
}

interface InternalSurfaceState {
  contextType: CanvasContextTypeValue;
  width: number;
  height: number;
  pixelRatio: number;
  frameCount: number;
}

const surfaceStates = new Map<number, InternalSurfaceState>();

/**
 * Allocates a standalone GPU/2D Canvas surface (`opcode = 0xA6`).
 * Requires ZERO layout engine and ZERO standard View/Text/Image widgets.
 */
export function createCanvas<TNode extends number>(
  sink: WidgetCommandSink<TNode>,
  contextType: CanvasContextTypeValue = CanvasContextType.CONTEXT_2D,
  flags = 0,
): TNode {
  const nodeId = sink.createNode(CANVAS_WIDGET_OPCODE, flags);
  sink.setWidgetProp(
    nodeId,
    CANVAS_WIDGET_OPCODE,
    CanvasProp.CONTEXT_TYPE,
    (contextType | 0) >>> 0,
  );
  surfaceStates.set(nodeId, {
    contextType,
    width: 0,
    height: 0,
    pixelRatio: 1,
    frameCount: 0,
  });
  return nodeId;
}

/** Updates logical canvas dimensions and optional device pixel ratio. */
export function setCanvasSize<TNode extends number>(
  sink: WidgetCommandSink<TNode>,
  nodeId: TNode,
  width: number,
  height: number,
  pixelRatio = 1,
): void {
  const w = Math.max(0, width);
  const h = Math.max(0, height);
  const dpr = Math.max(0.5, pixelRatio);

  sink.setWidgetProp(
    nodeId,
    CANVAS_WIDGET_OPCODE,
    CanvasProp.WIDTH,
    f32ToU32(w),
  );
  sink.setWidgetProp(
    nodeId,
    CANVAS_WIDGET_OPCODE,
    CanvasProp.HEIGHT,
    f32ToU32(h),
  );
  sink.setWidgetProp(
    nodeId,
    CANVAS_WIDGET_OPCODE,
    CanvasProp.PIXEL_RATIO,
    f32ToU32(dpr),
  );

  const state = surfaceStates.get(nodeId);
  if (state) {
    state.width = w;
    state.height = h;
    state.pixelRatio = dpr;
  } else {
    surfaceStates.set(nodeId, {
      contextType: CanvasContextType.CONTEXT_2D,
      width: w,
      height: h,
      pixelRatio: dpr,
      frameCount: 0,
    });
  }
}

/** Requests a native VSync / GPU present frame on the Canvas surface. */
export function requestFrame<TNode extends number>(
  sink: WidgetCommandSink<TNode>,
  nodeId: TNode,
  timestampMs = 0,
): number {
  const state = surfaceStates.get(nodeId);
  const nextFrame = (state?.frameCount ?? 0) + 1;
  if (state) {
    state.frameCount = nextFrame;
  }
  sink.setWidgetProp(
    nodeId,
    CANVAS_WIDGET_OPCODE,
    CanvasProp.REQUEST_FRAME,
    nextFrame >>> 0,
    f32ToU32(timestampMs),
  );
  return nextFrame;
}

/**
 * Submits one packed `CNV1` binary command buffer for a Canvas surface, using
 * the registered native platform backend first and falling back cleanly to 2D JS context.
 */
export function presentCanvasCommands<TNode extends number>(
  nodeId: TNode,
  commands: Uint8Array,
  fallbackContext?: Canvas2DFallbackContext | null,
): CanvasFrameDispatchResult {
  const state = surfaceStates.get(nodeId);
  if (state) {
    state.frameCount += 1;
  }
  return submitCanvasFrame(nodeId, commands, {
    width: state?.width ?? 0,
    height: state?.height ?? 0,
    pixelRatio: state?.pixelRatio ?? 1,
    fallbackContext: fallbackContext ?? null,
  });
}

/** Returns the synchronous surface handle metadata for a Canvas node. */
export function getSurfaceHandle<TNode extends number>(
  nodeId: TNode,
): CanvasSurfaceHandle<TNode> | null {
  const state = surfaceStates.get(nodeId);
  if (!state) return null;
  return {
    nodeId,
    opcode: CANVAS_WIDGET_OPCODE,
    contextType: state.contextType,
    width: state.width,
    height: state.height,
    pixelRatio: state.pixelRatio,
    backingWidthPx: Math.round(state.width * state.pixelRatio),
    backingHeightPx: Math.round(state.height * state.pixelRatio),
    frameCount: state.frameCount,
  };
}

/** Releases local surface metadata when a Canvas node is destroyed. */
export function releaseSurfaceHandle<TNode extends number>(nodeId: TNode): void {
  surfaceStates.delete(nodeId);
  const backend = getPlatformCanvasBackend();
  backend?.dispose?.(nodeId);
}

export const CANVAS_AOT_METADATA = Object.freeze({
  packageName: '@ns-experiment/widget-canvas',
  qualifiedName: 'ns/Canvas',
  opcode: CANVAS_WIDGET_OPCODE,
  requiresLayoutEngine: false,
  props: Object.freeze({
    width: Object.freeze({ id: CanvasProp.WIDTH, type: 'f32' }),
    height: Object.freeze({ id: CanvasProp.HEIGHT, type: 'f32' }),
    pixelRatio: Object.freeze({ id: CanvasProp.PIXEL_RATIO, type: 'f32' }),
    contextType: Object.freeze({ id: CanvasProp.CONTEXT_TYPE, type: 'i32' }),
    requestFrame: Object.freeze({
      id: CanvasProp.REQUEST_FRAME,
      type: 'u32_f32_pair',
    }),
    commands: Object.freeze({ id: CanvasProp.COMMANDS, type: 'cnv1_bytes' }),
  }),
});
