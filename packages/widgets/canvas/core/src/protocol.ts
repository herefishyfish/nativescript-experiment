/**
 * Canonical `CNV1` (`0x31564E43`) binary 2D draw-command protocol shared 1-to-1 across:
 * - TypeScript (`@ns-experiment/widget-canvas`)
 * - Android NDK C11 zero-JNI rasterizer (`ns_canvas_ndk.c`)
 * - iOS CoreGraphics (`NsCanvasIOS.swift`)
 * - Windows Direct2D + WIC (`NsWinUICanvasPlugin.cpp`)
 * - Linux GTK4 + Cairo (`NsGtk4CanvasPlugin.cpp`)
 *
 * Wire layout (little-endian):
 * - Header (16 bytes):
 *   - u32 [0..3]:  magic = 0x31564E43 ("CNV1")
 *   - u16 [4..5]:  version = 1
 *   - u16 [6..7]:  flags = 0
 *   - u32 [8..11]: commandCount
 *   - u32 [12..15]: byteLength (total length including header)
 * - Commands: tightly packed stream of `u8 opcode` followed by fixed little-endian payload.
 * - Colors: packed RGBA8888 (`0xRRGGBBAA`, R in high byte, A in low byte).
 */

export const CNV1_MAGIC = 0x31564e43 as const;
export const CNV1_VERSION = 1 as const;
export const CNV1_HEADER_BYTES = 16 as const;

export const CanvasDrawOp = {
  CLEAR: 0x01,
  SET_FILL_COLOR: 0x02,
  SET_STROKE_COLOR: 0x03,
  SET_LINE_WIDTH: 0x04,
  SET_GLOBAL_ALPHA: 0x05,
  SAVE: 0x06,
  RESTORE: 0x07,
  TRANSLATE: 0x08,
  SCALE: 0x09,
  ROTATE: 0x0a,
  CLIP_RECT: 0x0b,
  FILL_RECT: 0x0c,
  STROKE_RECT: 0x0d,
  FILL_ROUNDED_RECT: 0x0e,
  FILL_CIRCLE: 0x0f,
  STROKE_CIRCLE: 0x10,
  DRAW_LINE: 0x11,
  BEGIN_PATH: 0x12,
  MOVE_TO: 0x13,
  LINE_TO: 0x14,
  QUAD_TO: 0x15,
  CUBIC_TO: 0x16,
  CLOSE_PATH: 0x17,
  FILL_PATH: 0x18,
  STROKE_PATH: 0x19,
} as const;

export type CanvasDrawOpValue = (typeof CanvasDrawOp)[keyof typeof CanvasDrawOp];

/** Payload byte size (excluding 1-byte opcode) for each `CNV1` draw opcode. */
export const CNV1_OP_PAYLOAD_BYTES: Readonly<Record<CanvasDrawOpValue, number>> = Object.freeze({
  [CanvasDrawOp.CLEAR]: 4,
  [CanvasDrawOp.SET_FILL_COLOR]: 4,
  [CanvasDrawOp.SET_STROKE_COLOR]: 4,
  [CanvasDrawOp.SET_LINE_WIDTH]: 4,
  [CanvasDrawOp.SET_GLOBAL_ALPHA]: 4,
  [CanvasDrawOp.SAVE]: 0,
  [CanvasDrawOp.RESTORE]: 0,
  [CanvasDrawOp.TRANSLATE]: 8,
  [CanvasDrawOp.SCALE]: 8,
  [CanvasDrawOp.ROTATE]: 4,
  [CanvasDrawOp.CLIP_RECT]: 16,
  [CanvasDrawOp.FILL_RECT]: 16,
  [CanvasDrawOp.STROKE_RECT]: 16,
  [CanvasDrawOp.FILL_ROUNDED_RECT]: 20,
  [CanvasDrawOp.FILL_CIRCLE]: 12,
  [CanvasDrawOp.STROKE_CIRCLE]: 12,
  [CanvasDrawOp.DRAW_LINE]: 16,
  [CanvasDrawOp.BEGIN_PATH]: 0,
  [CanvasDrawOp.MOVE_TO]: 8,
  [CanvasDrawOp.LINE_TO]: 8,
  [CanvasDrawOp.QUAD_TO]: 16,
  [CanvasDrawOp.CUBIC_TO]: 24,
  [CanvasDrawOp.CLOSE_PATH]: 0,
  [CanvasDrawOp.FILL_PATH]: 0,
  [CanvasDrawOp.STROKE_PATH]: 0,
});

export type CanvasDrawCommand =
  | { readonly op: typeof CanvasDrawOp.CLEAR; readonly rgba: number }
  | { readonly op: typeof CanvasDrawOp.SET_FILL_COLOR; readonly rgba: number }
  | { readonly op: typeof CanvasDrawOp.SET_STROKE_COLOR; readonly rgba: number }
  | { readonly op: typeof CanvasDrawOp.SET_LINE_WIDTH; readonly width: number }
  | { readonly op: typeof CanvasDrawOp.SET_GLOBAL_ALPHA; readonly alpha: number }
  | { readonly op: typeof CanvasDrawOp.SAVE }
  | { readonly op: typeof CanvasDrawOp.RESTORE }
  | { readonly op: typeof CanvasDrawOp.TRANSLATE; readonly tx: number; readonly ty: number }
  | { readonly op: typeof CanvasDrawOp.SCALE; readonly sx: number; readonly sy: number }
  | { readonly op: typeof CanvasDrawOp.ROTATE; readonly radians: number }
  | {
      readonly op: typeof CanvasDrawOp.CLIP_RECT;
      readonly x: number;
      readonly y: number;
      readonly width: number;
      readonly height: number;
    }
  | {
      readonly op: typeof CanvasDrawOp.FILL_RECT;
      readonly x: number;
      readonly y: number;
      readonly width: number;
      readonly height: number;
    }
  | {
      readonly op: typeof CanvasDrawOp.STROKE_RECT;
      readonly x: number;
      readonly y: number;
      readonly width: number;
      readonly height: number;
    }
  | {
      readonly op: typeof CanvasDrawOp.FILL_ROUNDED_RECT;
      readonly x: number;
      readonly y: number;
      readonly width: number;
      readonly height: number;
      readonly radius: number;
    }
  | {
      readonly op: typeof CanvasDrawOp.FILL_CIRCLE;
      readonly cx: number;
      readonly cy: number;
      readonly radius: number;
    }
  | {
      readonly op: typeof CanvasDrawOp.STROKE_CIRCLE;
      readonly cx: number;
      readonly cy: number;
      readonly radius: number;
    }
  | {
      readonly op: typeof CanvasDrawOp.DRAW_LINE;
      readonly x1: number;
      readonly y1: number;
      readonly x2: number;
      readonly y2: number;
    }
  | { readonly op: typeof CanvasDrawOp.BEGIN_PATH }
  | { readonly op: typeof CanvasDrawOp.MOVE_TO; readonly x: number; readonly y: number }
  | { readonly op: typeof CanvasDrawOp.LINE_TO; readonly x: number; readonly y: number }
  | {
      readonly op: typeof CanvasDrawOp.QUAD_TO;
      readonly cx: number;
      readonly cy: number;
      readonly x: number;
      readonly y: number;
    }
  | {
      readonly op: typeof CanvasDrawOp.CUBIC_TO;
      readonly c1x: number;
      readonly c1y: number;
      readonly c2x: number;
      readonly c2y: number;
      readonly x: number;
      readonly y: number;
    }
  | { readonly op: typeof CanvasDrawOp.CLOSE_PATH }
  | { readonly op: typeof CanvasDrawOp.FILL_PATH }
  | { readonly op: typeof CanvasDrawOp.STROKE_PATH };

export interface Cnv1Header {
  readonly magic: number;
  readonly version: number;
  readonly flags: number;
  readonly commandCount: number;
  readonly byteLength: number;
}

export interface DecodedCanvasFrame {
  readonly header: Cnv1Header;
  readonly commands: readonly CanvasDrawCommand[];
}

export interface RgbaChannels {
  readonly r: number;
  readonly g: number;
  readonly b: number;
  readonly a: number;
}

/** Packs 8-bit channels into canonical `0xRRGGBBAA` unsigned 32-bit integer. */
export function packRgba(r: number, g: number, b: number, a = 255): number {
  const cr = Math.max(0, Math.min(255, Math.round(r))) & 0xff;
  const cg = Math.max(0, Math.min(255, Math.round(g))) & 0xff;
  const cb = Math.max(0, Math.min(255, Math.round(b))) & 0xff;
  const ca = Math.max(0, Math.min(255, Math.round(a))) & 0xff;
  return (((cr << 24) | (cg << 16) | (cb << 8) | ca) >>> 0);
}

/** Unpacks a canonical `0xRRGGBBAA` unsigned 32-bit integer into 0..255 channels. */
export function unpackRgba(rgba: number): RgbaChannels {
  const u = rgba >>> 0;
  return {
    r: (u >>> 24) & 0xff,
    g: (u >>> 16) & 0xff,
    b: (u >>> 8) & 0xff,
    a: u & 0xff,
  };
}

/** Formats canonical `0xRRGGBBAA` into CSS `rgba(r, g, b, a)` string. */
export function rgbaToCssString(rgba: number): string {
  const { r, g, b, a } = unpackRgba(rgba);
  const alpha = a === 255 ? '1' : (a / 255).toFixed(4);
  return `rgba(${r}, ${g}, ${b}, ${alpha})`;
}

/** Reads and validates only the 16-byte `CNV1` header without decoding commands. */
export function decodeCnv1Header(buffer: Uint8Array): Cnv1Header {
  if (buffer.byteLength < CNV1_HEADER_BYTES) {
    throw new RangeError(
      `CNV1 buffer truncated: expected at least ${CNV1_HEADER_BYTES} bytes, got ${buffer.byteLength}`,
    );
  }
  const view = new DataView(buffer.buffer, buffer.byteOffset, buffer.byteLength);
  const magic = view.getUint32(0, true);
  if (magic !== CNV1_MAGIC) {
    throw new Error(`Invalid CNV1 magic: 0x${magic.toString(16)} (expected 0x31564e43)`);
  }
  const version = view.getUint16(4, true);
  if (version !== CNV1_VERSION) {
    throw new Error(`Unsupported CNV1 version: ${version}`);
  }
  const flags = view.getUint16(6, true);
  const commandCount = view.getUint32(8, true);
  const byteLength = view.getUint32(12, true);
  if (byteLength < CNV1_HEADER_BYTES || byteLength > buffer.byteLength) {
    throw new RangeError(
      `Invalid CNV1 byteLength ${byteLength} for buffer of ${buffer.byteLength} bytes`,
    );
  }
  return { magic, version, flags, commandCount, byteLength };
}

/** Decodes a complete `CNV1` binary command buffer into typed commands. */
export function decodeCanvasCommands(buffer: Uint8Array): DecodedCanvasFrame {
  const header = decodeCnv1Header(buffer);
  const view = new DataView(buffer.buffer, buffer.byteOffset, header.byteLength);
  const commands: CanvasDrawCommand[] = [];
  let offset = CNV1_HEADER_BYTES;

  while (offset < header.byteLength) {
    const op = view.getUint8(offset);
    offset += 1;

    switch (op) {
      case CanvasDrawOp.CLEAR:
        ensureAvailable(offset, 4, header.byteLength, op);
        commands.push({ op, rgba: view.getUint32(offset, true) });
        offset += 4;
        break;
      case CanvasDrawOp.SET_FILL_COLOR:
        ensureAvailable(offset, 4, header.byteLength, op);
        commands.push({ op, rgba: view.getUint32(offset, true) });
        offset += 4;
        break;
      case CanvasDrawOp.SET_STROKE_COLOR:
        ensureAvailable(offset, 4, header.byteLength, op);
        commands.push({ op, rgba: view.getUint32(offset, true) });
        offset += 4;
        break;
      case CanvasDrawOp.SET_LINE_WIDTH:
        ensureAvailable(offset, 4, header.byteLength, op);
        commands.push({ op, width: view.getFloat32(offset, true) });
        offset += 4;
        break;
      case CanvasDrawOp.SET_GLOBAL_ALPHA:
        ensureAvailable(offset, 4, header.byteLength, op);
        commands.push({ op, alpha: view.getFloat32(offset, true) });
        offset += 4;
        break;
      case CanvasDrawOp.SAVE:
        commands.push({ op });
        break;
      case CanvasDrawOp.RESTORE:
        commands.push({ op });
        break;
      case CanvasDrawOp.TRANSLATE:
        ensureAvailable(offset, 8, header.byteLength, op);
        commands.push({
          op,
          tx: view.getFloat32(offset, true),
          ty: view.getFloat32(offset + 4, true),
        });
        offset += 8;
        break;
      case CanvasDrawOp.SCALE:
        ensureAvailable(offset, 8, header.byteLength, op);
        commands.push({
          op,
          sx: view.getFloat32(offset, true),
          sy: view.getFloat32(offset + 4, true),
        });
        offset += 8;
        break;
      case CanvasDrawOp.ROTATE:
        ensureAvailable(offset, 4, header.byteLength, op);
        commands.push({ op, radians: view.getFloat32(offset, true) });
        offset += 4;
        break;
      case CanvasDrawOp.CLIP_RECT:
        ensureAvailable(offset, 16, header.byteLength, op);
        commands.push({
          op,
          x: view.getFloat32(offset, true),
          y: view.getFloat32(offset + 4, true),
          width: view.getFloat32(offset + 8, true),
          height: view.getFloat32(offset + 12, true),
        });
        offset += 16;
        break;
      case CanvasDrawOp.FILL_RECT:
        ensureAvailable(offset, 16, header.byteLength, op);
        commands.push({
          op,
          x: view.getFloat32(offset, true),
          y: view.getFloat32(offset + 4, true),
          width: view.getFloat32(offset + 8, true),
          height: view.getFloat32(offset + 12, true),
        });
        offset += 16;
        break;
      case CanvasDrawOp.STROKE_RECT:
        ensureAvailable(offset, 16, header.byteLength, op);
        commands.push({
          op,
          x: view.getFloat32(offset, true),
          y: view.getFloat32(offset + 4, true),
          width: view.getFloat32(offset + 8, true),
          height: view.getFloat32(offset + 12, true),
        });
        offset += 16;
        break;
      case CanvasDrawOp.FILL_ROUNDED_RECT:
        ensureAvailable(offset, 20, header.byteLength, op);
        commands.push({
          op,
          x: view.getFloat32(offset, true),
          y: view.getFloat32(offset + 4, true),
          width: view.getFloat32(offset + 8, true),
          height: view.getFloat32(offset + 12, true),
          radius: view.getFloat32(offset + 16, true),
        });
        offset += 20;
        break;
      case CanvasDrawOp.FILL_CIRCLE:
        ensureAvailable(offset, 12, header.byteLength, op);
        commands.push({
          op,
          cx: view.getFloat32(offset, true),
          cy: view.getFloat32(offset + 4, true),
          radius: view.getFloat32(offset + 8, true),
        });
        offset += 12;
        break;
      case CanvasDrawOp.STROKE_CIRCLE:
        ensureAvailable(offset, 12, header.byteLength, op);
        commands.push({
          op,
          cx: view.getFloat32(offset, true),
          cy: view.getFloat32(offset + 4, true),
          radius: view.getFloat32(offset + 8, true),
        });
        offset += 12;
        break;
      case CanvasDrawOp.DRAW_LINE:
        ensureAvailable(offset, 16, header.byteLength, op);
        commands.push({
          op,
          x1: view.getFloat32(offset, true),
          y1: view.getFloat32(offset + 4, true),
          x2: view.getFloat32(offset + 8, true),
          y2: view.getFloat32(offset + 12, true),
        });
        offset += 16;
        break;
      case CanvasDrawOp.BEGIN_PATH:
        commands.push({ op });
        break;
      case CanvasDrawOp.MOVE_TO:
        ensureAvailable(offset, 8, header.byteLength, op);
        commands.push({
          op,
          x: view.getFloat32(offset, true),
          y: view.getFloat32(offset + 4, true),
        });
        offset += 8;
        break;
      case CanvasDrawOp.LINE_TO:
        ensureAvailable(offset, 8, header.byteLength, op);
        commands.push({
          op,
          x: view.getFloat32(offset, true),
          y: view.getFloat32(offset + 4, true),
        });
        offset += 8;
        break;
      case CanvasDrawOp.QUAD_TO:
        ensureAvailable(offset, 16, header.byteLength, op);
        commands.push({
          op,
          cx: view.getFloat32(offset, true),
          cy: view.getFloat32(offset + 4, true),
          x: view.getFloat32(offset + 8, true),
          y: view.getFloat32(offset + 12, true),
        });
        offset += 16;
        break;
      case CanvasDrawOp.CUBIC_TO:
        ensureAvailable(offset, 24, header.byteLength, op);
        commands.push({
          op,
          c1x: view.getFloat32(offset, true),
          c1y: view.getFloat32(offset + 4, true),
          c2x: view.getFloat32(offset + 8, true),
          c2y: view.getFloat32(offset + 12, true),
          x: view.getFloat32(offset + 16, true),
          y: view.getFloat32(offset + 20, true),
        });
        offset += 24;
        break;
      case CanvasDrawOp.CLOSE_PATH:
        commands.push({ op });
        break;
      case CanvasDrawOp.FILL_PATH:
        commands.push({ op });
        break;
      case CanvasDrawOp.STROKE_PATH:
        commands.push({ op });
        break;
      default:
        throw new Error(`Unknown CNV1 opcode: 0x${op.toString(16)} at offset ${offset - 1}`);
    }
  }

  if (commands.length !== header.commandCount) {
    throw new Error(
      `CNV1 commandCount mismatch: header declared ${header.commandCount}, decoded ${commands.length}`,
    );
  }

  return { header, commands };
}

function ensureAvailable(offset: number, needed: number, limit: number, op: number): void {
  if (offset + needed > limit) {
    throw new RangeError(
      `CNV1 command 0x${op.toString(16)} truncated: need ${needed} bytes at offset ${offset}, limit ${limit}`,
    );
  }
}
