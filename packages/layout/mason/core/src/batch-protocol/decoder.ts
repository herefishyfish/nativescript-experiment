/**
 * MASON_BATCH_PROTOCOL v1 — verifier & round-trip binary decoder.
 */

import {
  MASON_BATCH_HEADER_SIZE,
  MASON_BATCH_MAGIC,
  MASON_BATCH_RECORD_HEADER_SIZE,
  MASON_BATCH_VERSION,
  MasonBatchOpcode,
  MasonBatchScrollExtra,
  align4,
  decodeUtf8,
  validateStyleWriteRange,
  type MasonBatchInputProp,
  type MasonBatchNodeKind,
} from './constants.js';

export type DecodedBatchCommand =
  | {
      opcode: typeof MasonBatchOpcode.OP_CREATE_NODE;
      flags: number;
      extra: number;
      nodeId: number;
      kind: MasonBatchNodeKind;
      subkind: number;
      nodeFlags: number;
    }
  | { opcode: typeof MasonBatchOpcode.OP_DESTROY_NODE; flags: number; extra: number; nodeId: number }
  | {
      opcode: typeof MasonBatchOpcode.OP_INSERT_CHILD;
      flags: number;
      extra: number;
      nodeId: number;
      childId: number;
      index: number;
    }
  | {
      opcode: typeof MasonBatchOpcode.OP_REMOVE_CHILD;
      flags: number;
      extra: number;
      nodeId: number;
      childId: number;
    }
  | {
      opcode: typeof MasonBatchOpcode.OP_WRITE_STYLE_BYTES;
      flags: number;
      extra: number;
      nodeId: number;
      styleOffset: number;
      bytes: Uint8Array;
    }
  | {
      opcode: typeof MasonBatchOpcode.OP_COMMIT_STYLE;
      flags: number;
      extra: number;
      nodeId: number;
      stateLowLo: number;
      stateLowHi: number;
      stateHighLo: number;
      stateHighHi: number;
    }
  | {
      opcode: typeof MasonBatchOpcode.OP_APPLY_CSS_DECLS;
      flags: number;
      extra: number;
      nodeId: number;
      strOffset: number;
      strLen: number;
      value: string;
    }
  | {
      opcode: typeof MasonBatchOpcode.OP_SET_TEXT;
      flags: number;
      extra: number;
      nodeId: number;
      strOffset: number;
      strLen: number;
      value: string;
    }
  | {
      opcode: typeof MasonBatchOpcode.OP_SET_IMAGE_SRC;
      flags: number;
      extra: number;
      nodeId: number;
      strOffset: number;
      strLen: number;
      value: string;
    }
  | {
      opcode: typeof MasonBatchOpcode.OP_SET_SCROLL_OPTIONS;
      flags: number;
      extra: number;
      nodeId: number;
      scrollFlags: number;
      scrollX: number;
      scrollY: number;
      applyScrollTo: boolean;
      animated: boolean;
    }
  | {
      opcode: typeof MasonBatchOpcode.OP_SET_INPUT_PROP;
      flags: number;
      extra: number;
      nodeId: number;
      propId: MasonBatchInputProp;
      intVal: number;
      strOffset: number;
      strLen: number;
      value: string;
    }
  | {
      opcode: typeof MasonBatchOpcode.OP_SET_EVENT_MASK;
      flags: number;
      extra: number;
      nodeId: number;
      eventMask: number;
    }
  | {
      opcode: typeof MasonBatchOpcode.OP_LAYOUT_ROOT;
      flags: number;
      extra: number;
      nodeId: number;
      availWidth: number;
      availHeight: number;
      dpiScale: number;
    }
  | {
      opcode: typeof MasonBatchOpcode.OP_SET_PSEUDO_STATE;
      flags: number;
      extra: number;
      nodeId: number;
      pseudoMask: number;
      reserved: number;
    }
  | {
      opcode: typeof MasonBatchOpcode.OP_SET_ARIA;
      flags: number;
      extra: number;
      nodeId: number;
      propId: number;
      reserved: number;
      strOffset: number;
      strLen: number;
      value: string;
    };

export interface DecodedMasonBatch {
  readonly magic: number;
  readonly version: number;
  readonly reserved: number;
  readonly commands: DecodedBatchCommand[];
}

function readBlobString(strings: Uint8Array, offset: number, length: number): string {
  if (offset < 0 || length < 0 || offset + length > strings.byteLength) {
    throw new RangeError(
      `MasonBatch string slice [${offset}..${offset + length}] exceeds string blob length ${strings.byteLength}`,
    );
  }
  if (length === 0) return '';
  return decodeUtf8(strings.subarray(offset, offset + length));
}

/** Verifier / round-trip decoder for `MASON_BATCH_PROTOCOL v1`. */
export function decodeMasonBatch(
  commands: Uint8Array,
  strings: Uint8Array = new Uint8Array(0),
): DecodedMasonBatch {
  if (commands.byteLength < MASON_BATCH_HEADER_SIZE) {
    throw new Error(`MasonBatch buffer too small: ${commands.byteLength} bytes`);
  }
  if ((commands.byteLength & 3) !== 0) {
    throw new Error(`MasonBatch buffer length ${commands.byteLength} is not 4-byte aligned`);
  }
  const view = new DataView(commands.buffer, commands.byteOffset, commands.byteLength);
  const magic = view.getUint32(0, true);
  if (magic !== MASON_BATCH_MAGIC) {
    throw new Error(`Invalid MasonBatch magic: 0x${magic.toString(16)}`);
  }
  const version = view.getUint16(4, true);
  if (version !== MASON_BATCH_VERSION) {
    throw new Error(`Unsupported MasonBatch version: ${version}`);
  }
  const reserved = view.getUint16(6, true);

  const out: DecodedBatchCommand[] = [];
  let pos = MASON_BATCH_HEADER_SIZE;
  const need = (n: number, op: number) => {
    if (pos + n > commands.byteLength) {
      throw new RangeError(
        `Truncated MasonBatch record for opcode 0x${op.toString(16)} at offset ${pos}`,
      );
    }
  };

  while (pos < commands.byteLength) {
    if ((pos & 3) !== 0) {
      throw new Error(`Unaligned MasonBatch record at offset ${pos}`);
    }
    need(MASON_BATCH_RECORD_HEADER_SIZE, 0);
    const opcode = view.getUint8(pos) as MasonBatchOpcode;
    const flags = view.getUint8(pos + 1);
    const extra = view.getUint16(pos + 2, true);
    const nodeId = view.getUint32(pos + 4, true);
    pos += MASON_BATCH_RECORD_HEADER_SIZE;

    switch (opcode) {
      case MasonBatchOpcode.OP_CREATE_NODE: {
        need(4, opcode);
        const kind = view.getUint8(pos) as MasonBatchNodeKind;
        const subkind = view.getUint8(pos + 1);
        const nodeFlags = view.getUint16(pos + 2, true);
        pos += 4;
        out.push({ opcode, flags, extra, nodeId, kind, subkind, nodeFlags });
        break;
      }
      case MasonBatchOpcode.OP_DESTROY_NODE: {
        out.push({ opcode, flags, extra, nodeId });
        break;
      }
      case MasonBatchOpcode.OP_INSERT_CHILD: {
        need(8, opcode);
        const childId = view.getUint32(pos, true);
        const index = view.getInt32(pos + 4, true);
        pos += 8;
        out.push({ opcode, flags, extra, nodeId, childId, index });
        break;
      }
      case MasonBatchOpcode.OP_REMOVE_CHILD: {
        need(4, opcode);
        const childId = view.getUint32(pos, true);
        pos += 4;
        out.push({ opcode, flags, extra, nodeId, childId });
        break;
      }
      case MasonBatchOpcode.OP_WRITE_STYLE_BYTES: {
        need(4, opcode);
        const styleOffset = view.getUint16(pos, true);
        const byteLen = view.getUint16(pos + 2, true);
        pos += 4;
        validateStyleWriteRange(styleOffset, byteLen);
        const padded = align4(byteLen);
        need(padded, opcode);
        const bytes = commands.slice(pos, pos + byteLen);
        pos += padded;
        out.push({ opcode, flags, extra, nodeId, styleOffset, bytes });
        break;
      }
      case MasonBatchOpcode.OP_COMMIT_STYLE: {
        need(16, opcode);
        const stateLowLo = view.getUint32(pos, true);
        const stateLowHi = view.getUint32(pos + 4, true);
        const stateHighLo = view.getUint32(pos + 8, true);
        const stateHighHi = view.getUint32(pos + 12, true);
        pos += 16;
        out.push({
          opcode,
          flags,
          extra,
          nodeId,
          stateLowLo,
          stateLowHi,
          stateHighLo,
          stateHighHi,
        });
        break;
      }
      case MasonBatchOpcode.OP_APPLY_CSS_DECLS:
      case MasonBatchOpcode.OP_SET_TEXT:
      case MasonBatchOpcode.OP_SET_IMAGE_SRC: {
        need(8, opcode);
        const strOffset = view.getUint32(pos, true);
        const strLen = view.getUint32(pos + 4, true);
        pos += 8;
        const value = readBlobString(strings, strOffset, strLen);
        out.push({ opcode, flags, extra, nodeId, strOffset, strLen, value });
        break;
      }
      case MasonBatchOpcode.OP_SET_SCROLL_OPTIONS: {
        need(12, opcode);
        const scrollFlags = view.getUint32(pos, true);
        const scrollX = view.getFloat32(pos + 4, true);
        const scrollY = view.getFloat32(pos + 8, true);
        pos += 12;
        out.push({
          opcode,
          flags,
          extra,
          nodeId,
          scrollFlags,
          scrollX,
          scrollY,
          applyScrollTo: (extra & MasonBatchScrollExtra.ApplyScrollTo) !== 0,
          animated: (extra & MasonBatchScrollExtra.Animated) !== 0,
        });
        break;
      }
      case MasonBatchOpcode.OP_SET_INPUT_PROP: {
        need(12, opcode);
        const propId = view.getUint16(pos, true) as MasonBatchInputProp;
        const intVal = view.getUint16(pos + 2, true);
        const strOffset = view.getUint32(pos + 4, true);
        const strLen = view.getUint32(pos + 8, true);
        pos += 12;
        const value = readBlobString(strings, strOffset, strLen);
        out.push({ opcode, flags, extra, nodeId, propId, intVal, strOffset, strLen, value });
        break;
      }
      case MasonBatchOpcode.OP_SET_EVENT_MASK: {
        need(4, opcode);
        const eventMask = view.getUint32(pos, true);
        pos += 4;
        out.push({ opcode, flags, extra, nodeId, eventMask });
        break;
      }
      case MasonBatchOpcode.OP_LAYOUT_ROOT: {
        need(12, opcode);
        const availWidth = view.getFloat32(pos, true);
        const availHeight = view.getFloat32(pos + 4, true);
        const dpiScale = view.getFloat32(pos + 8, true);
        pos += 12;
        out.push({ opcode, flags, extra, nodeId, availWidth, availHeight, dpiScale });
        break;
      }
      case MasonBatchOpcode.OP_SET_PSEUDO_STATE: {
        need(4, opcode);
        const pseudoMask = view.getUint16(pos, true);
        const pseudoReserved = view.getUint16(pos + 2, true);
        pos += 4;
        out.push({ opcode, flags, extra, nodeId, pseudoMask, reserved: pseudoReserved });
        break;
      }
      case MasonBatchOpcode.OP_SET_ARIA: {
        need(12, opcode);
        const propId = view.getUint16(pos, true);
        const ariaReserved = view.getUint16(pos + 2, true);
        const strOffset = view.getUint32(pos + 4, true);
        const strLen = view.getUint32(pos + 8, true);
        pos += 12;
        const value = readBlobString(strings, strOffset, strLen);
        out.push({
          opcode,
          flags,
          extra,
          nodeId,
          propId,
          reserved: ariaReserved,
          strOffset,
          strLen,
          value,
        });
        break;
      }
      default:
        throw new Error(`Unknown MasonBatch opcode: 0x${(opcode as number).toString(16)}`);
    }
  }

  return { magic, version, reserved, commands: out };
}
