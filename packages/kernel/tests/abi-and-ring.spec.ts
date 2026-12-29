import { describe, expect, it } from 'vitest';
import {
  CommandFlag,
  CommandRingBuffer,
  CommandRingReader,
  Opcode,
  OpcodeRange,
  RING_HEADER_BYTES,
  RING_MAGIC,
  RING_SLOT_BYTES,
  RING_VERSION,
  RingFlag,
  RingHeaderWord,
  StyleProp,
  SubsystemKind,
  WidgetOpcode,
  applyCssBlock,
  calculateRingBufferByteLength,
  createKernel,
  decodeSlabUtf8,
  f32ToU32,
  getOpcodeSubsystem,
  packCommandWord0,
  setStyleStr,
  toNodeId,
  u32ToF32,
  unpackFlags,
  unpackOpcode,
  unpackPropId,
  type DecodedCommand,
  type LayoutEngine,
} from '../src/index.js';

describe('@ns-experiment/kernel binary ABI & CommandRingBuffer', () => {
  it('matches canonical opcode partitions across 0x00..0xFF', () => {
    for (let op = 0x00; op <= 0xff; op++) {
      const sub = getOpcodeSubsystem(op);
      if (op <= OpcodeRange.KERNEL_MAX) {
        expect(sub).toBe(SubsystemKind.KERNEL);
      } else if (op <= OpcodeRange.LAYOUT_MAX) {
        expect(sub).toBe(SubsystemKind.LAYOUT);
      } else if (op <= OpcodeRange.HOST_MAX) {
        expect(sub).toBe(SubsystemKind.HOST);
      } else {
        expect(sub).toBe(SubsystemKind.WIDGET);
      }
    }

    expect(Opcode.NOOP).toBe(0x00);
    expect(Opcode.CREATE_NODE).toBe(0x01);
    expect(Opcode.DESTROY_NODE).toBe(0x02);
    expect(Opcode.APPEND_CHILD).toBe(0x03);
    expect(Opcode.INSERT_BEFORE).toBe(0x04);
    expect(Opcode.REMOVE_CHILD).toBe(0x05);
    expect(Opcode.SET_ROOT).toBe(0x06);
    expect(Opcode.MARK_DIRTY).toBe(0x07);
    expect(Opcode.COMPUTE_LAYOUT).toBe(0x08);
    expect(Opcode.CREATE_DYNAMIC).toBe(0x09);

    expect(Opcode.LAYOUT_SET_F32).toBe(0x20);
    expect(Opcode.LAYOUT_SET_I32).toBe(0x21);
    expect(Opcode.LAYOUT_SET_EDGES_F32).toBe(0x22);
    expect(Opcode.LAYOUT_RESET_STYLE).toBe(0x23);
    expect(Opcode.LAYOUT_SET_STR).toBe(0x24);
    expect(Opcode.APPLY_CSS_BLOCK).toBe(0x25);

    expect(Opcode.HOST_SET_BG_COLOR).toBe(0x60);
    expect(Opcode.HOST_SET_OPACITY).toBe(0x61);
    expect(Opcode.HOST_SET_VISIBILITY).toBe(0x62);
    expect(Opcode.HOST_SET_CLIP).toBe(0x63);
    expect(Opcode.HOST_SET_A11Y_I32).toBe(0x64);
    expect(Opcode.HOST_SET_A11Y_STR).toBe(0x65);
    expect(Opcode.HOST_ADOPT_VIEW).toBe(0x66);
    expect(Opcode.HOST_SET_TRANSFORM).toBe(0x67);
    expect(Opcode.HOST_ANIM_SUBMIT).toBe(0x68);
    expect(Opcode.HOST_ANIM_CONTROL).toBe(0x69);

    expect(WidgetOpcode.VIEW).toBe(0xa0);
    expect(WidgetOpcode.TEXT).toBe(0xa1);
    expect(WidgetOpcode.IMAGE).toBe(0xa2);
    expect(WidgetOpcode.PROGRESS).toBe(0xad);
    expect(WidgetOpcode.ACTIVITY_INDICATOR).toBe(0xae);
    expect(WidgetOpcode.DYNAMIC).toBe(0xff);

    expect(StyleProp.ABS_LEFT).toBe(40);
    expect(StyleProp.HORIZONTAL_ALIGNMENT).toBe(50);
    expect(StyleProp.FLEX_ORDER).toBe(59);
    expect(StyleProp.GRID_TEMPLATE_COLS).toBe(60);
    expect(StyleProp.GRID_TEMPLATE_AREAS).toBe(82);
    expect(StyleProp.CLEAR).toBe(88);
  });

  it('dispatches LAYOUT_SET_STR (0x24) and APPLY_CSS_BLOCK (0x25) to JsKernelBackend LayoutEngine', () => {
    const strCalls: Array<[number, number, string]> = [];
    const cssCalls: Array<[number, string]> = [];
    const mockLayout: LayoutEngine = {
      createNode() {},
      destroyNode() {},
      addChild() {},
      insertChild() {},
      removeChild() {},
      setStyleF32() {},
      setStyleI32() {},
      setStyleEdgesF32() {},
      resetStyle() {},
      setStyleStr(nodeId, propId, value) {
        strCalls.push([nodeId, propId, value]);
      },
      applyCssBlock(nodeId, css) {
        cssCalls.push([nodeId, css]);
      },
      computeLayout() {},
      getRect: () => ({ x: 0, y: 0, width: 0, height: 0 }),
    };

    const kernel = createKernel({ layout: mockLayout });
    const id = kernel.createNode(WidgetOpcode.VIEW);
    setStyleStr(kernel, id, StyleProp.GRID_TEMPLATE_COLS, 'repeat(3, 1fr)');
    applyCssBlock(kernel, id, 'z-index: 4; margin-inline: 8px');
    expect(kernel.flush()).toBe(3);
    expect(strCalls).toEqual([[id, StyleProp.GRID_TEMPLATE_COLS, 'repeat(3, 1fr)']]);
    expect(cssCalls).toEqual([[id, 'z-index: 4; margin-inline: 8px']]);
    kernel.destroy();
  });

  it('packs/unpacks slot word0 and bit-casts float32 accurately', () => {
    const word0 = packCommandWord0(WidgetOpcode.TEXT, CommandFlag.SLAB_PAYLOAD, 0x1234);
    expect(unpackOpcode(word0)).toBe(WidgetOpcode.TEXT);
    expect(unpackFlags(word0)).toBe(CommandFlag.SLAB_PAYLOAD);
    expect(unpackPropId(word0)).toBe(0x1234);

    for (const val of [0, 1, -1, 16.5, 375.25, -0.125, 1e6]) {
      const bits = f32ToU32(val);
      expect(u32ToF32(bits)).toBeCloseTo(val, 5);
    }
    expect(f32ToU32(1.0)).toBe(0x3f800000);
    expect(f32ToU32(-2.0)).toBe(0xc0000000);
  });

  it('initializes the 64-byte SAB header with canonical offsets', () => {
    const ring = CommandRingBuffer.create({ capacity: 16, slabCapacity: 256 });
    expect(ring.buffer.byteLength).toBe(calculateRingBufferByteLength(16, 256));
    expect(ring.buffer.byteLength).toBe(RING_HEADER_BYTES + 16 * RING_SLOT_BYTES + 256);

    const rawHeader = new Uint32Array(ring.buffer, 0, 16);
    expect(rawHeader[RingHeaderWord.MAGIC]).toBe(RING_MAGIC);
    expect(rawHeader[RingHeaderWord.VERSION]).toBe(RING_VERSION);
    expect(rawHeader[RingHeaderWord.CAPACITY]).toBe(16);
    expect(rawHeader[RingHeaderWord.SLOT_BYTES]).toBe(16);
    expect(rawHeader[RingHeaderWord.WRITE_IDX]).toBe(0);
    expect(rawHeader[RingHeaderWord.READ_IDX]).toBe(0);
    expect(rawHeader[RingHeaderWord.DROPPED_COUNT]).toBe(0);
    expect(rawHeader[RingHeaderWord.FLAGS]).toBe(RingFlag.NONE);
    expect(rawHeader[RingHeaderWord.SLAB_OFFSET]).toBe(64 + 16 * 16);
    expect(rawHeader[RingHeaderWord.SLAB_CAPACITY]).toBe(256);
    expect(rawHeader[RingHeaderWord.SLAB_WRITE_POS]).toBe(0);
    expect(rawHeader[RingHeaderWord.SLAB_RESET_EPOCH]).toBe(0);
  });

  it('handles FIFO encode/decode and wrap-around over multiple ring cycles', () => {
    const ring = CommandRingBuffer.create({ capacity: 8, slabCapacity: 128 });
    const reader = CommandRingReader.attach(ring.buffer);

    let seq = 1;
    for (let round = 0; round < 10; round++) {
      // Push 5 commands per round so indices wrap repeatedly past capacity=8
      for (let i = 0; i < 5; i++) {
        const ok = ring.push(Opcode.MARK_DIRTY, toNodeId(seq), seq * 10, seq * 100, i);
        expect(ok).toBe(true);
        seq++;
      }
      expect(ring.available).toBe(5);

      const drained: DecodedCommand[] = [];
      const count = reader.drain((cmd) => drained.push(cmd));
      expect(count).toBe(5);
      expect(ring.isEmpty).toBe(true);

      const startSeq = seq - 5;
      for (let i = 0; i < 5; i++) {
        const expected = startSeq + i;
        expect(drained[i]?.opcode).toBe(Opcode.MARK_DIRTY);
        expect(drained[i]?.nodeId).toBe(toNodeId(expected));
        expect(drained[i]?.arg0).toBe(expected * 10);
        expect(drained[i]?.arg1).toBe(expected * 100);
        expect(drained[i]?.propId).toBe(i);
      }
    }
  });

  it('detects full ring overflow and tracks dropped_count', () => {
    const ring = CommandRingBuffer.create({ capacity: 4, slabCapacity: 64 });
    for (let i = 1; i <= 4; i++) {
      expect(ring.push(Opcode.NOOP, toNodeId(i))).toBe(true);
    }
    expect(ring.isFull).toBe(true);
    expect(ring.push(Opcode.NOOP, toNodeId(5))).toBe(false);
    expect(ring.droppedCount).toBe(1);
    expect(ring.flags & RingFlag.OVERFLOW).toBe(RingFlag.OVERFLOW);
  });

  it('writes UTF-8 strings zero-copy into the SAB slab and resets epoch on drain', () => {
    const ring = CommandRingBuffer.create({ capacity: 8, slabCapacity: 64 });
    const reader = CommandRingReader.attach(ring);

    const s1 = 'Hello NativeScript!';
    const s2 = 'UTF-8: 日本語 🚀';
    const s3 = '';

    expect(ring.pushString(WidgetOpcode.TEXT, toNodeId(1), 1, s1)).toBe(true);
    expect(ring.pushString(WidgetOpcode.TEXT, toNodeId(2), 1, s2)).toBe(true);
    expect(ring.pushString(WidgetOpcode.TEXT, toNodeId(3), 1, s3)).toBe(true);

    const expectedBytes =
      new TextEncoder().encode(s1).byteLength + new TextEncoder().encode(s2).byteLength;
    expect(ring.slabUsed).toBe(expectedBytes);
    expect(ring.slabResetEpoch).toBe(0);

    // Overflowing the 64-byte slab must return false without corrupting prior slots
    const tooLarge = 'x'.repeat(100);
    expect(ring.pushString(WidgetOpcode.TEXT, toNodeId(4), 1, tooLarge)).toBe(false);
    expect(ring.droppedCount).toBe(1);
    expect(ring.flags & (RingFlag.OVERFLOW | RingFlag.SLAB_OVERFLOW)).toBe(
      RingFlag.OVERFLOW | RingFlag.SLAB_OVERFLOW,
    );
    expect(ring.available).toBe(3);

    const received: Array<{ id: number; text: string }> = [];
    const drained = reader.drain((cmd) => {
      expect(cmd.flags & CommandFlag.SLAB_PAYLOAD).toBe(CommandFlag.SLAB_PAYLOAD);
      expect(cmd.slabBytes).toBeDefined();
      received.push({
        id: cmd.nodeId,
        text: decodeSlabUtf8(cmd.slabBytes!),
      });
    });

    expect(drained).toBe(3);
    expect(received).toEqual([
      { id: 1, text: s1 },
      { id: 2, text: s2 },
      { id: 3, text: '' },
    ]);
    expect(ring.slabUsed).toBe(0);
    expect(ring.slabResetEpoch).toBe(1);
  });

  it('rejects malformed SharedArrayBuffer headers on attach', () => {
    const bad = new SharedArrayBuffer(128);
    expect(() => CommandRingBuffer.attach(bad)).toThrow(/Invalid ring magic/);

    const tiny = new SharedArrayBuffer(16);
    expect(() => CommandRingBuffer.attach(tiny)).toThrow(/too small/);
  });
});
