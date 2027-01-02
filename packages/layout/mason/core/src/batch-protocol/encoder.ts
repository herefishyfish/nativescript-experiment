/**
 * MASON_BATCH_PROTOCOL v1 — stateful binary command encoder.
 */

import {
  MASON_BATCH_HEADER_SIZE,
  MASON_BATCH_MAGIC,
  MASON_BATCH_RECORD_HEADER_SIZE,
  MASON_BATCH_VERSION,
  MasonBatchOpcode,
  MasonBatchScrollExtra,
  align4,
  encodeUtf8,
  validateStyleWriteRange,
  type MasonBatchAriaProp,
  type MasonBatchInputProp,
  type MasonBatchNodeKind,
  type MasonBatchResult,
} from './constants.js';

/**
 * Stateful, reusable binary encoder for `MASON_BATCH_PROTOCOL v1`.
 * Allocates growable ArrayBuffers and deduplicates UTF-8 strings per batch.
 */
export class MasonBatchEncoder {
  private cmdBuf: ArrayBuffer;
  private cmdBytes: Uint8Array;
  private cmdView: DataView;
  private cmdPos = 0;

  private strBuf: ArrayBuffer;
  private strBytes: Uint8Array;
  private strPos = 0;
  private strTable = new Map<string, { offset: number; length: number }>();

  private count = 0;

  constructor(initialCommandBytes = 4096, initialStringBytes = 1024) {
    this.cmdBuf = new ArrayBuffer(Math.max(64, align4(initialCommandBytes)));
    this.cmdBytes = new Uint8Array(this.cmdBuf);
    this.cmdView = new DataView(this.cmdBuf);

    this.strBuf = new ArrayBuffer(Math.max(64, initialStringBytes));
    this.strBytes = new Uint8Array(this.strBuf);

    this.writeHeader();
  }

  get commandCount(): number {
    return this.count;
  }

  get byteLength(): number {
    return this.cmdPos;
  }

  get stringByteLength(): number {
    return this.strPos;
  }

  /** Resets cursors and string deduplication table while retaining underlying slabs. */
  reset(): void {
    this.cmdPos = 0;
    this.strPos = 0;
    this.count = 0;
    this.strTable.clear();
    this.writeHeader();
  }

  /** Returns subarray views of the encoded command buffer and UTF-8 string blob. */
  finish(): MasonBatchResult {
    return {
      commands: this.cmdBytes.subarray(0, this.cmdPos),
      strings: this.strBytes.subarray(0, this.strPos),
      commandCount: this.count,
    };
  }

  private writeHeader(): void {
    this.ensureCmd(MASON_BATCH_HEADER_SIZE);
    this.cmdView.setUint32(0, MASON_BATCH_MAGIC, true);
    this.cmdView.setUint16(4, MASON_BATCH_VERSION, true);
    this.cmdView.setUint16(6, 0, true);
    this.cmdPos = MASON_BATCH_HEADER_SIZE;
  }

  private ensureCmd(extraBytes: number): void {
    const needed = this.cmdPos + extraBytes;
    if (needed <= this.cmdBuf.byteLength) return;
    let next = this.cmdBuf.byteLength * 2;
    while (next < needed) next *= 2;
    const buf = new ArrayBuffer(next);
    const bytes = new Uint8Array(buf);
    bytes.set(this.cmdBytes.subarray(0, this.cmdPos));
    this.cmdBuf = buf;
    this.cmdBytes = bytes;
    this.cmdView = new DataView(buf);
  }

  private ensureStr(extraBytes: number): void {
    const needed = this.strPos + extraBytes;
    if (needed <= this.strBuf.byteLength) return;
    let next = this.strBuf.byteLength * 2;
    while (next < needed) next *= 2;
    const buf = new ArrayBuffer(next);
    const bytes = new Uint8Array(buf);
    bytes.set(this.strBytes.subarray(0, this.strPos));
    this.strBuf = buf;
    this.strBytes = bytes;
  }

  /** Interns a UTF-8 string into the string slab, deduplicating identical entries. */
  internString(value: string): { offset: number; length: number } {
    if (value.length === 0) return { offset: 0, length: 0 };
    const existing = this.strTable.get(value);
    if (existing) return existing;
    const encoded = encodeUtf8(value);
    this.ensureStr(encoded.byteLength);
    const offset = this.strPos;
    this.strBytes.set(encoded, offset);
    this.strPos += encoded.byteLength;
    const entry = { offset, length: encoded.byteLength };
    this.strTable.set(value, entry);
    return entry;
  }

  private writeRecordHeader(opcode: MasonBatchOpcode, nodeId: number, flags = 0, extra = 0): void {
    this.cmdView.setUint8(this.cmdPos, opcode & 0xff);
    this.cmdView.setUint8(this.cmdPos + 1, flags & 0xff);
    this.cmdView.setUint16(this.cmdPos + 2, extra & 0xffff, true);
    this.cmdView.setUint32(this.cmdPos + 4, nodeId >>> 0, true);
    this.cmdPos += MASON_BATCH_RECORD_HEADER_SIZE;
    this.count++;
  }

  /** 0x01 OP_CREATE_NODE (12B) */
  createNode(
    nodeId: number,
    kind: MasonBatchNodeKind | number,
    subkind = 0,
    nodeFlags = 0,
    flags = 0,
    extra = 0,
  ): this {
    this.ensureCmd(12);
    this.writeRecordHeader(MasonBatchOpcode.OP_CREATE_NODE, nodeId, flags, extra);
    this.cmdView.setUint8(this.cmdPos, kind & 0xff);
    this.cmdView.setUint8(this.cmdPos + 1, subkind & 0xff);
    this.cmdView.setUint16(this.cmdPos + 2, nodeFlags & 0xffff, true);
    this.cmdPos += 4;
    return this;
  }

  /** 0x02 OP_DESTROY_NODE (8B) */
  destroyNode(nodeId: number, flags = 0, extra = 0): this {
    this.ensureCmd(8);
    this.writeRecordHeader(MasonBatchOpcode.OP_DESTROY_NODE, nodeId, flags, extra);
    return this;
  }

  /** 0x03 OP_INSERT_CHILD (16B): index = -1 appends */
  insertChild(nodeId: number, childId: number, index = -1, flags = 0, extra = 0): this {
    this.ensureCmd(16);
    this.writeRecordHeader(MasonBatchOpcode.OP_INSERT_CHILD, nodeId, flags, extra);
    this.cmdView.setUint32(this.cmdPos, childId >>> 0, true);
    this.cmdView.setInt32(this.cmdPos + 4, index | 0, true);
    this.cmdPos += 8;
    return this;
  }

  /** 0x04 OP_REMOVE_CHILD (12B) */
  removeChild(nodeId: number, childId: number, flags = 0, extra = 0): this {
    this.ensureCmd(12);
    this.writeRecordHeader(MasonBatchOpcode.OP_REMOVE_CHILD, nodeId, flags, extra);
    this.cmdView.setUint32(this.cmdPos, childId >>> 0, true);
    this.cmdPos += 4;
    return this;
  }

  /** 0x05 OP_WRITE_STYLE_BYTES (12B + align4(byte_len)) */
  writeStyleBytes(
    nodeId: number,
    styleOffset: number,
    data: Uint8Array,
    flags = 0,
    extra = 0,
  ): this {
    const byteLen = data.byteLength;
    validateStyleWriteRange(styleOffset, byteLen);
    const padded = align4(byteLen);
    this.ensureCmd(12 + padded);
    this.writeRecordHeader(MasonBatchOpcode.OP_WRITE_STYLE_BYTES, nodeId, flags, extra);
    this.cmdView.setUint16(this.cmdPos, styleOffset & 0xffff, true);
    this.cmdView.setUint16(this.cmdPos + 2, byteLen & 0xffff, true);
    this.cmdPos += 4;
    this.cmdBytes.set(data, this.cmdPos);
    if (padded > byteLen) {
      this.cmdBytes.fill(0, this.cmdPos + byteLen, this.cmdPos + padded);
    }
    this.cmdPos += padded;
    return this;
  }

  /** 0x06 OP_COMMIT_STYLE (24B) */
  commitStyle(
    nodeId: number,
    stateLowLo: number,
    stateLowHi: number,
    stateHighLo: number,
    stateHighHi: number,
    flags = 0,
    extra = 0,
  ): this {
    this.ensureCmd(24);
    this.writeRecordHeader(MasonBatchOpcode.OP_COMMIT_STYLE, nodeId, flags, extra);
    this.cmdView.setUint32(this.cmdPos, stateLowLo >>> 0, true);
    this.cmdView.setUint32(this.cmdPos + 4, stateLowHi >>> 0, true);
    this.cmdView.setUint32(this.cmdPos + 8, stateHighLo >>> 0, true);
    this.cmdView.setUint32(this.cmdPos + 12, stateHighHi >>> 0, true);
    this.cmdPos += 16;
    return this;
  }

  /** 0x07 OP_APPLY_CSS_DECLS (16B) */
  applyCssDecls(nodeId: number, cssDecls: string, flags = 0, extra = 0): this {
    const { offset, length } = this.internString(cssDecls);
    this.ensureCmd(16);
    this.writeRecordHeader(MasonBatchOpcode.OP_APPLY_CSS_DECLS, nodeId, flags, extra);
    this.cmdView.setUint32(this.cmdPos, offset >>> 0, true);
    this.cmdView.setUint32(this.cmdPos + 4, length >>> 0, true);
    this.cmdPos += 8;
    return this;
  }

  /** 0x08 OP_SET_TEXT (16B) */
  setText(nodeId: number, text: string, flags = 0, extra = 0): this {
    const { offset, length } = this.internString(text);
    this.ensureCmd(16);
    this.writeRecordHeader(MasonBatchOpcode.OP_SET_TEXT, nodeId, flags, extra);
    this.cmdView.setUint32(this.cmdPos, offset >>> 0, true);
    this.cmdView.setUint32(this.cmdPos + 4, length >>> 0, true);
    this.cmdPos += 8;
    return this;
  }

  /** 0x09 OP_SET_IMAGE_SRC (16B) */
  setImageSrc(nodeId: number, src: string, flags = 0, extra = 0): this {
    const { offset, length } = this.internString(src);
    this.ensureCmd(16);
    this.writeRecordHeader(MasonBatchOpcode.OP_SET_IMAGE_SRC, nodeId, flags, extra);
    this.cmdView.setUint32(this.cmdPos, offset >>> 0, true);
    this.cmdView.setUint32(this.cmdPos + 4, length >>> 0, true);
    this.cmdPos += 8;
    return this;
  }

  /** 0x0A OP_SET_SCROLL_OPTIONS (20B): extra bit0 = apply scrollTo, bit1 = animated */
  setScrollOptions(
    nodeId: number,
    scrollFlags: number,
    scrollX = 0,
    scrollY = 0,
    applyScrollTo = false,
    animated = false,
    flags = 0,
  ): this {
    this.ensureCmd(20);
    let extra = 0;
    if (applyScrollTo) extra |= MasonBatchScrollExtra.ApplyScrollTo;
    if (animated) extra |= MasonBatchScrollExtra.Animated;
    this.writeRecordHeader(MasonBatchOpcode.OP_SET_SCROLL_OPTIONS, nodeId, flags, extra);
    this.cmdView.setUint32(this.cmdPos, scrollFlags >>> 0, true);
    this.cmdView.setFloat32(this.cmdPos + 4, scrollX, true);
    this.cmdView.setFloat32(this.cmdPos + 8, scrollY, true);
    this.cmdPos += 12;
    return this;
  }

  /** 0x0B OP_SET_INPUT_PROP (20B) */
  setInputProp(
    nodeId: number,
    propId: MasonBatchInputProp | number,
    intVal = 0,
    strVal?: string,
    flags = 0,
    extra = 0,
  ): this {
    if (!Number.isInteger(intVal) || intVal < 0 || intVal > 0xffff) {
      throw new RangeError(
        `MasonBatch OP_SET_INPUT_PROP intVal ${intVal} out of uint16 range [0..65535]`,
      );
    }
    const str = strVal !== undefined ? this.internString(strVal) : { offset: 0, length: 0 };
    this.ensureCmd(20);
    this.writeRecordHeader(MasonBatchOpcode.OP_SET_INPUT_PROP, nodeId, flags, extra);
    this.cmdView.setUint16(this.cmdPos, propId & 0xffff, true);
    this.cmdView.setUint16(this.cmdPos + 2, intVal & 0xffff, true);
    this.cmdView.setUint32(this.cmdPos + 4, str.offset >>> 0, true);
    this.cmdView.setUint32(this.cmdPos + 8, str.length >>> 0, true);
    this.cmdPos += 12;
    return this;
  }

  /** 0x0C OP_SET_EVENT_MASK (12B) */
  setEventMask(nodeId: number, eventMask: number, flags = 0, extra = 0): this {
    this.ensureCmd(12);
    this.writeRecordHeader(MasonBatchOpcode.OP_SET_EVENT_MASK, nodeId, flags, extra);
    this.cmdView.setUint32(this.cmdPos, eventMask >>> 0, true);
    this.cmdPos += 4;
    return this;
  }

  /** 0x0D OP_LAYOUT_ROOT (20B): availWidth/availHeight = -1 means unconstrained */
  layoutRoot(
    nodeId: number,
    availWidth = -1,
    availHeight = -1,
    dpiScale = 1,
    flags = 0,
    extra = 0,
  ): this {
    this.ensureCmd(20);
    this.writeRecordHeader(MasonBatchOpcode.OP_LAYOUT_ROOT, nodeId, flags, extra);
    this.cmdView.setFloat32(this.cmdPos, availWidth, true);
    this.cmdView.setFloat32(this.cmdPos + 4, availHeight, true);
    this.cmdView.setFloat32(this.cmdPos + 8, dpiScale, true);
    this.cmdPos += 12;
    return this;
  }

  /** 0x0E OP_SET_PSEUDO_STATE (12B) */
  setPseudoState(nodeId: number, pseudoMask: number, flags = 0, extra = 0): this {
    this.ensureCmd(12);
    this.writeRecordHeader(MasonBatchOpcode.OP_SET_PSEUDO_STATE, nodeId, flags, extra);
    this.cmdView.setUint16(this.cmdPos, pseudoMask & 0xffff, true);
    this.cmdView.setUint16(this.cmdPos + 2, 0, true);
    this.cmdPos += 4;
    return this;
  }

  /** 0x0F OP_SET_ARIA (20B) */
  setAria(
    nodeId: number,
    propId: MasonBatchAriaProp | number,
    value: string,
    flags = 0,
    extra = 0,
  ): this {
    const { offset, length } = this.internString(value);
    this.ensureCmd(20);
    this.writeRecordHeader(MasonBatchOpcode.OP_SET_ARIA, nodeId, flags, extra);
    this.cmdView.setUint16(this.cmdPos, propId & 0xffff, true);
    this.cmdView.setUint16(this.cmdPos + 2, 0, true);
    this.cmdView.setUint32(this.cmdPos + 4, offset >>> 0, true);
    this.cmdView.setUint32(this.cmdPos + 8, length >>> 0, true);
    this.cmdPos += 12;
    return this;
  }
}
