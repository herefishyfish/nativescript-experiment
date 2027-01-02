import {
  CanvasDrawOp,
  decodeCanvasCommands,
  rgbaToCssString,
  unpackRgba,
} from './protocol.js';

/**
 * Native platform canvas backend SPI (Android NDK, iOS CoreGraphics, Windows Direct2D, Linux Cairo).
 * Receives ONE packed `CNV1` binary `Uint8Array` per frame — zero per-draw-call JS bridge crossings!
 */
export interface PlatformCanvasBackend {
  readonly name: string;
  submitFrame(
    nodeId: number,
    commands: Uint8Array,
    width: number,
    height: number,
    pixelRatio: number,
  ): boolean | void;
  dispose?(nodeId: number): void;
}

/**
 * Minimal structural subset of HTML5 `CanvasRenderingContext2D` used as the JS fallback
 * when no native platform backend is registered (e.g. web/tests).
 */
export interface Canvas2DFallbackContext {
  fillStyle: string;
  strokeStyle: string;
  lineWidth: number;
  globalAlpha: number;
  save(): void;
  restore(): void;
  translate(x: number, y: number): void;
  scale(x: number, y: number): void;
  rotate(angle: number): void;
  beginPath(): void;
  moveTo(x: number, y: number): void;
  lineTo(x: number, y: number): void;
  quadraticCurveTo(cpx: number, cpy: number, x: number, y: number): void;
  bezierCurveTo(
    cp1x: number,
    cp1y: number,
    cp2x: number,
    cp2y: number,
    x: number,
    y: number,
  ): void;
  closePath(): void;
  rect(x: number, y: number, w: number, h: number): void;
  arc(
    x: number,
    y: number,
    radius: number,
    startAngle: number,
    endAngle: number,
    counterclockwise?: boolean,
  ): void;
  clip(): void;
  fill(): void;
  stroke(): void;
  fillRect(x: number, y: number, w: number, h: number): void;
  strokeRect(x: number, y: number, w: number, h: number): void;
  clearRect(x: number, y: number, w: number, h: number): void;
  setTransform?(a: number, b: number, c: number, d: number, e: number, f: number): void;
}

export interface CanvasFrameDispatchOptions {
  readonly width?: number;
  readonly height?: number;
  readonly pixelRatio?: number;
  readonly fallbackContext?: Canvas2DFallbackContext | null;
}

export interface CanvasFrameDispatchResult {
  readonly backend: 'platform' | 'canvas2d-fallback' | 'noop';
  readonly backendName: string;
  readonly byteLength: number;
  readonly commandCount?: number;
}

let activePlatformBackend: PlatformCanvasBackend | null = null;

/**
 * Registers (or clears with `null`) the process-wide native platform canvas backend.
 * When registered, `submitCanvasFrame` sends ONE packed `CNV1` `Uint8Array` directly to native.
 */
export function registerPlatformCanvasBackend(
  backend: PlatformCanvasBackend | null,
): void {
  activePlatformBackend = backend;
}

/** Returns the currently registered native platform canvas backend, or `null`. */
export function getPlatformCanvasBackend(): PlatformCanvasBackend | null {
  return activePlatformBackend;
}

/**
 * Replays a `CNV1` binary command buffer onto an HTML5 `CanvasRenderingContext2D`-compatible
 * fallback context. Returns the number of commands replayed.
 */
export function replayCommandsTo2DContext(
  buffer: Uint8Array,
  ctx: Canvas2DFallbackContext,
  width: number,
  height: number,
): number {
  const { commands } = decodeCanvasCommands(buffer);
  for (const cmd of commands) {
    switch (cmd.op) {
      case CanvasDrawOp.CLEAR: {
        ctx.save();
        if (ctx.setTransform) {
          ctx.setTransform(1, 0, 0, 1, 0, 0);
        }
        ctx.globalAlpha = 1;
        ctx.clearRect(0, 0, width, height);
        const { a } = unpackRgba(cmd.rgba);
        if (a > 0) {
          ctx.fillStyle = rgbaToCssString(cmd.rgba);
          ctx.fillRect(0, 0, width, height);
        }
        ctx.restore();
        break;
      }
      case CanvasDrawOp.SET_FILL_COLOR:
        ctx.fillStyle = rgbaToCssString(cmd.rgba);
        break;
      case CanvasDrawOp.SET_STROKE_COLOR:
        ctx.strokeStyle = rgbaToCssString(cmd.rgba);
        break;
      case CanvasDrawOp.SET_LINE_WIDTH:
        ctx.lineWidth = cmd.width;
        break;
      case CanvasDrawOp.SET_GLOBAL_ALPHA:
        ctx.globalAlpha = cmd.alpha;
        break;
      case CanvasDrawOp.SAVE:
        ctx.save();
        break;
      case CanvasDrawOp.RESTORE:
        ctx.restore();
        break;
      case CanvasDrawOp.TRANSLATE:
        ctx.translate(cmd.tx, cmd.ty);
        break;
      case CanvasDrawOp.SCALE:
        ctx.scale(cmd.sx, cmd.sy);
        break;
      case CanvasDrawOp.ROTATE:
        ctx.rotate(cmd.radians);
        break;
      case CanvasDrawOp.CLIP_RECT:
        ctx.beginPath();
        ctx.rect(cmd.x, cmd.y, cmd.width, cmd.height);
        ctx.clip();
        break;
      case CanvasDrawOp.FILL_RECT:
        ctx.fillRect(cmd.x, cmd.y, cmd.width, cmd.height);
        break;
      case CanvasDrawOp.STROKE_RECT:
        ctx.strokeRect(cmd.x, cmd.y, cmd.width, cmd.height);
        break;
      case CanvasDrawOp.FILL_ROUNDED_RECT: {
        const r = Math.max(0, Math.min(cmd.radius, cmd.width * 0.5, cmd.height * 0.5));
        const x = cmd.x;
        const y = cmd.y;
        const w = cmd.width;
        const h = cmd.height;
        ctx.beginPath();
        ctx.moveTo(x + r, y);
        ctx.lineTo(x + w - r, y);
        ctx.quadraticCurveTo(x + w, y, x + w, y + r);
        ctx.lineTo(x + w, y + h - r);
        ctx.quadraticCurveTo(x + w, y + h, x + w - r, y + h);
        ctx.lineTo(x + r, y + h);
        ctx.quadraticCurveTo(x, y + h, x, y + h - r);
        ctx.lineTo(x, y + r);
        ctx.quadraticCurveTo(x, y, x + r, y);
        ctx.closePath();
        ctx.fill();
        break;
      }
      case CanvasDrawOp.FILL_CIRCLE:
        ctx.beginPath();
        ctx.arc(cmd.cx, cmd.cy, cmd.radius, 0, Math.PI * 2);
        ctx.fill();
        break;
      case CanvasDrawOp.STROKE_CIRCLE:
        ctx.beginPath();
        ctx.arc(cmd.cx, cmd.cy, cmd.radius, 0, Math.PI * 2);
        ctx.stroke();
        break;
      case CanvasDrawOp.DRAW_LINE:
        ctx.beginPath();
        ctx.moveTo(cmd.x1, cmd.y1);
        ctx.lineTo(cmd.x2, cmd.y2);
        ctx.stroke();
        break;
      case CanvasDrawOp.BEGIN_PATH:
        ctx.beginPath();
        break;
      case CanvasDrawOp.MOVE_TO:
        ctx.moveTo(cmd.x, cmd.y);
        break;
      case CanvasDrawOp.LINE_TO:
        ctx.lineTo(cmd.x, cmd.y);
        break;
      case CanvasDrawOp.QUAD_TO:
        ctx.quadraticCurveTo(cmd.cx, cmd.cy, cmd.x, cmd.y);
        break;
      case CanvasDrawOp.CUBIC_TO:
        ctx.bezierCurveTo(cmd.c1x, cmd.c1y, cmd.c2x, cmd.c2y, cmd.x, cmd.y);
        break;
      case CanvasDrawOp.CLOSE_PATH:
        ctx.closePath();
        break;
      case CanvasDrawOp.FILL_PATH:
        ctx.fill();
        break;
      case CanvasDrawOp.STROKE_PATH:
        ctx.stroke();
        break;
    }
  }
  return commands.length;
}

/**
 * Platform-first frame dispatch:
 * 1. If a native `PlatformCanvasBackend` is registered, sends ONE packed `CNV1` `Uint8Array`
 *    directly to native (zero decoding in JS).
 * 2. Otherwise, falls back cleanly to `CanvasRenderingContext2D` replay when `fallbackContext` is provided.
 */
export function submitCanvasFrame(
  nodeId: number,
  commands: Uint8Array,
  options: CanvasFrameDispatchOptions = {},
): CanvasFrameDispatchResult {
  const width = options.width ?? 0;
  const height = options.height ?? 0;
  const pixelRatio = options.pixelRatio ?? 1;

  const platform = activePlatformBackend;
  if (platform) {
    const handled = platform.submitFrame(nodeId, commands, width, height, pixelRatio);
    if (handled !== false) {
      return {
        backend: 'platform',
        backendName: platform.name,
        byteLength: commands.byteLength,
      };
    }
  }

  const fallback = options.fallbackContext ?? null;
  if (fallback) {
    const commandCount = replayCommandsTo2DContext(commands, fallback, width, height);
    return {
      backend: 'canvas2d-fallback',
      backendName: 'CanvasRenderingContext2D',
      byteLength: commands.byteLength,
      commandCount,
    };
  }

  return {
    backend: 'noop',
    backendName: 'none',
    byteLength: commands.byteLength,
  };
}
