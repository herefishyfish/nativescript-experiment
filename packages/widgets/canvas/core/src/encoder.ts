import {
  CNV1_HEADER_BYTES,
  CNV1_MAGIC,
  CNV1_VERSION,
  CanvasDrawOp,
} from './protocol.js';

const DEFAULT_INITIAL_CAPACITY = 4096;

/**
 * Zero-allocation-friendly binary `CNV1` (`0x31564E43`) 2D command buffer encoder.
 *
 * Reuses a single backing `ArrayBuffer` across frames when `reset()` is called,
 * emitting one packed `Uint8Array` per frame via `finish()` (zero-copy view).
 */
export class CanvasCommandEncoder {
  private buffer: ArrayBuffer;
  private bytes: Uint8Array;
  private view: DataView;
  private offset: number = CNV1_HEADER_BYTES;
  private count = 0;
  private flags = 0;

  constructor(initialCapacity = DEFAULT_INITIAL_CAPACITY) {
    const cap = Math.max(CNV1_HEADER_BYTES, initialCapacity | 0);
    this.buffer = new ArrayBuffer(cap);
    this.bytes = new Uint8Array(this.buffer);
    this.view = new DataView(this.buffer);
    this.writeHeader();
  }

  /** Number of commands currently encoded in the buffer. */
  get commandCount(): number {
    return this.count;
  }

  /** Current encoded byte length (including 16-byte `CNV1` header). */
  get byteLength(): number {
    return this.offset;
  }

  /** Current allocated backing capacity in bytes. */
  get capacity(): number {
    return this.buffer.byteLength;
  }

  /** Underlying `ArrayBuffer` (identity stays stable across `reset()` when capacity suffices). */
  get backingBuffer(): ArrayBuffer {
    return this.buffer;
  }

  /** Resets cursor & command count to start a new frame without reallocating. */
  reset(flags = 0): this {
    this.offset = CNV1_HEADER_BYTES;
    this.count = 0;
    this.flags = flags & 0xffff;
    return this;
  }

  /** Finalizes the `CNV1` header and returns a zero-copy `Uint8Array` view. */
  finish(): Uint8Array {
    this.writeHeader();
    return this.bytes.subarray(0, this.offset);
  }

  /** Finalizes the `CNV1` header and returns an owned copy `Uint8Array`. */
  finishCopy(): Uint8Array {
    this.writeHeader();
    return this.bytes.slice(0, this.offset);
  }

  clear(rgba: number): this {
    this.ensure(5);
    this.view.setUint8(this.offset, CanvasDrawOp.CLEAR);
    this.view.setUint32(this.offset + 1, rgba >>> 0, true);
    this.offset += 5;
    this.count += 1;
    return this;
  }

  setFillColor(rgba: number): this {
    this.ensure(5);
    this.view.setUint8(this.offset, CanvasDrawOp.SET_FILL_COLOR);
    this.view.setUint32(this.offset + 1, rgba >>> 0, true);
    this.offset += 5;
    this.count += 1;
    return this;
  }

  setStrokeColor(rgba: number): this {
    this.ensure(5);
    this.view.setUint8(this.offset, CanvasDrawOp.SET_STROKE_COLOR);
    this.view.setUint32(this.offset + 1, rgba >>> 0, true);
    this.offset += 5;
    this.count += 1;
    return this;
  }

  setLineWidth(width: number): this {
    this.ensure(5);
    this.view.setUint8(this.offset, CanvasDrawOp.SET_LINE_WIDTH);
    this.view.setFloat32(this.offset + 1, width, true);
    this.offset += 5;
    this.count += 1;
    return this;
  }

  setGlobalAlpha(alpha: number): this {
    const clamped = Math.max(0, Math.min(1, alpha));
    this.ensure(5);
    this.view.setUint8(this.offset, CanvasDrawOp.SET_GLOBAL_ALPHA);
    this.view.setFloat32(this.offset + 1, clamped, true);
    this.offset += 5;
    this.count += 1;
    return this;
  }

  save(): this {
    this.ensure(1);
    this.view.setUint8(this.offset, CanvasDrawOp.SAVE);
    this.offset += 1;
    this.count += 1;
    return this;
  }

  restore(): this {
    this.ensure(1);
    this.view.setUint8(this.offset, CanvasDrawOp.RESTORE);
    this.offset += 1;
    this.count += 1;
    return this;
  }

  translate(tx: number, ty: number): this {
    this.ensure(9);
    this.view.setUint8(this.offset, CanvasDrawOp.TRANSLATE);
    this.view.setFloat32(this.offset + 1, tx, true);
    this.view.setFloat32(this.offset + 5, ty, true);
    this.offset += 9;
    this.count += 1;
    return this;
  }

  scale(sx: number, sy: number): this {
    this.ensure(9);
    this.view.setUint8(this.offset, CanvasDrawOp.SCALE);
    this.view.setFloat32(this.offset + 1, sx, true);
    this.view.setFloat32(this.offset + 5, sy, true);
    this.offset += 9;
    this.count += 1;
    return this;
  }

  rotate(radians: number): this {
    this.ensure(5);
    this.view.setUint8(this.offset, CanvasDrawOp.ROTATE);
    this.view.setFloat32(this.offset + 1, radians, true);
    this.offset += 5;
    this.count += 1;
    return this;
  }

  clipRect(x: number, y: number, width: number, height: number): this {
    this.ensure(17);
    this.view.setUint8(this.offset, CanvasDrawOp.CLIP_RECT);
    this.view.setFloat32(this.offset + 1, x, true);
    this.view.setFloat32(this.offset + 5, y, true);
    this.view.setFloat32(this.offset + 9, width, true);
    this.view.setFloat32(this.offset + 13, height, true);
    this.offset += 17;
    this.count += 1;
    return this;
  }

  fillRect(x: number, y: number, width: number, height: number): this {
    this.ensure(17);
    this.view.setUint8(this.offset, CanvasDrawOp.FILL_RECT);
    this.view.setFloat32(this.offset + 1, x, true);
    this.view.setFloat32(this.offset + 5, y, true);
    this.view.setFloat32(this.offset + 9, width, true);
    this.view.setFloat32(this.offset + 13, height, true);
    this.offset += 17;
    this.count += 1;
    return this;
  }

  strokeRect(x: number, y: number, width: number, height: number): this {
    this.ensure(17);
    this.view.setUint8(this.offset, CanvasDrawOp.STROKE_RECT);
    this.view.setFloat32(this.offset + 1, x, true);
    this.view.setFloat32(this.offset + 5, y, true);
    this.view.setFloat32(this.offset + 9, width, true);
    this.view.setFloat32(this.offset + 13, height, true);
    this.offset += 17;
    this.count += 1;
    return this;
  }

  fillRoundedRect(
    x: number,
    y: number,
    width: number,
    height: number,
    radius: number,
  ): this {
    this.ensure(21);
    this.view.setUint8(this.offset, CanvasDrawOp.FILL_ROUNDED_RECT);
    this.view.setFloat32(this.offset + 1, x, true);
    this.view.setFloat32(this.offset + 5, y, true);
    this.view.setFloat32(this.offset + 9, width, true);
    this.view.setFloat32(this.offset + 13, height, true);
    this.view.setFloat32(this.offset + 17, Math.max(0, radius), true);
    this.offset += 21;
    this.count += 1;
    return this;
  }

  fillCircle(cx: number, cy: number, radius: number): this {
    this.ensure(13);
    this.view.setUint8(this.offset, CanvasDrawOp.FILL_CIRCLE);
    this.view.setFloat32(this.offset + 1, cx, true);
    this.view.setFloat32(this.offset + 5, cy, true);
    this.view.setFloat32(this.offset + 9, Math.max(0, radius), true);
    this.offset += 13;
    this.count += 1;
    return this;
  }

  strokeCircle(cx: number, cy: number, radius: number): this {
    this.ensure(13);
    this.view.setUint8(this.offset, CanvasDrawOp.STROKE_CIRCLE);
    this.view.setFloat32(this.offset + 1, cx, true);
    this.view.setFloat32(this.offset + 5, cy, true);
    this.view.setFloat32(this.offset + 9, Math.max(0, radius), true);
    this.offset += 13;
    this.count += 1;
    return this;
  }

  drawLine(x1: number, y1: number, x2: number, y2: number): this {
    this.ensure(17);
    this.view.setUint8(this.offset, CanvasDrawOp.DRAW_LINE);
    this.view.setFloat32(this.offset + 1, x1, true);
    this.view.setFloat32(this.offset + 5, y1, true);
    this.view.setFloat32(this.offset + 9, x2, true);
    this.view.setFloat32(this.offset + 13, y2, true);
    this.offset += 17;
    this.count += 1;
    return this;
  }

  beginPath(): this {
    this.ensure(1);
    this.view.setUint8(this.offset, CanvasDrawOp.BEGIN_PATH);
    this.offset += 1;
    this.count += 1;
    return this;
  }

  moveTo(x: number, y: number): this {
    this.ensure(9);
    this.view.setUint8(this.offset, CanvasDrawOp.MOVE_TO);
    this.view.setFloat32(this.offset + 1, x, true);
    this.view.setFloat32(this.offset + 5, y, true);
    this.offset += 9;
    this.count += 1;
    return this;
  }

  lineTo(x: number, y: number): this {
    this.ensure(9);
    this.view.setUint8(this.offset, CanvasDrawOp.LINE_TO);
    this.view.setFloat32(this.offset + 1, x, true);
    this.view.setFloat32(this.offset + 5, y, true);
    this.offset += 9;
    this.count += 1;
    return this;
  }

  quadTo(cx: number, cy: number, x: number, y: number): this {
    this.ensure(17);
    this.view.setUint8(this.offset, CanvasDrawOp.QUAD_TO);
    this.view.setFloat32(this.offset + 1, cx, true);
    this.view.setFloat32(this.offset + 5, cy, true);
    this.view.setFloat32(this.offset + 9, x, true);
    this.view.setFloat32(this.offset + 13, y, true);
    this.offset += 17;
    this.count += 1;
    return this;
  }

  cubicTo(
    c1x: number,
    c1y: number,
    c2x: number,
    c2y: number,
    x: number,
    y: number,
  ): this {
    this.ensure(25);
    this.view.setUint8(this.offset, CanvasDrawOp.CUBIC_TO);
    this.view.setFloat32(this.offset + 1, c1x, true);
    this.view.setFloat32(this.offset + 5, c1y, true);
    this.view.setFloat32(this.offset + 9, c2x, true);
    this.view.setFloat32(this.offset + 13, c2y, true);
    this.view.setFloat32(this.offset + 17, x, true);
    this.view.setFloat32(this.offset + 21, y, true);
    this.offset += 25;
    this.count += 1;
    return this;
  }

  closePath(): this {
    this.ensure(1);
    this.view.setUint8(this.offset, CanvasDrawOp.CLOSE_PATH);
    this.offset += 1;
    this.count += 1;
    return this;
  }

  fillPath(): this {
    this.ensure(1);
    this.view.setUint8(this.offset, CanvasDrawOp.FILL_PATH);
    this.offset += 1;
    this.count += 1;
    return this;
  }

  strokePath(): this {
    this.ensure(1);
    this.view.setUint8(this.offset, CanvasDrawOp.STROKE_PATH);
    this.offset += 1;
    this.count += 1;
    return this;
  }

  private ensure(extraBytes: number): void {
    const required = this.offset + extraBytes;
    if (required <= this.buffer.byteLength) {
      return;
    }
    let nextCap = this.buffer.byteLength * 2;
    while (nextCap < required) {
      nextCap *= 2;
    }
    const nextBuffer = new ArrayBuffer(nextCap);
    const nextBytes = new Uint8Array(nextBuffer);
    nextBytes.set(this.bytes.subarray(0, this.offset));
    this.buffer = nextBuffer;
    this.bytes = nextBytes;
    this.view = new DataView(nextBuffer);
  }

  private writeHeader(): void {
    this.view.setUint32(0, CNV1_MAGIC, true);
    this.view.setUint16(4, CNV1_VERSION, true);
    this.view.setUint16(6, this.flags, true);
    this.view.setUint32(8, this.count >>> 0, true);
    this.view.setUint32(12, this.offset >>> 0, true);
  }
}
