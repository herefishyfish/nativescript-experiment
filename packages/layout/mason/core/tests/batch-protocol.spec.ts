import { describe, expect, it } from 'vitest';
import {
  MASON_BATCH_HEADER_SIZE,
  MASON_BATCH_MAGIC,
  MASON_BATCH_VERSION,
  MasonBatchAriaProp,
  MasonBatchEncoder,
  MasonBatchEventBit,
  MasonBatchEventMask,
  MasonBatchInputProp,
  MasonBatchNodeFlag,
  MasonBatchNodeKind,
  MasonBatchOpcode,
  MasonBatchPseudoState,
  MasonBatchScrollExtra,
  MasonBatchScrollFlag,
  MasonNextBatchHostAdapter,
  computeMasonPseudoMask,
  configureNextMasonHost,
  decodeMasonBatch,
  getNextMasonHost,
  mapAriaAttrToBatchProp,
  mapMasonOpcodeToBatchKind,
  resetNextMasonHost,
  translateMasonEventMaskToBatch,
  type MasonBatchTransport,
} from '../src/index.js';

describe('MASON_BATCH_PROTOCOL v1 encoder & decoder (@ns-experiment/layout-mason)', () => {
  it('writes the locked 8-byte header ("MBAT" magic, version 1, reserved 0)', () => {
    const enc = new MasonBatchEncoder();
    const { commands, strings, commandCount } = enc.finish();
    expect(commandCount).toBe(0);
    expect(commands.byteLength).toBe(MASON_BATCH_HEADER_SIZE);
    expect(strings.byteLength).toBe(0);

    const view = new DataView(commands.buffer, commands.byteOffset, commands.byteLength);
    expect(view.getUint32(0, true)).toBe(MASON_BATCH_MAGIC);
    expect(view.getUint16(4, true)).toBe(MASON_BATCH_VERSION);
    expect(view.getUint16(6, true)).toBe(0);

    expect(decodeMasonBatch(commands, strings)).toEqual({
      magic: 0x4d424154,
      version: 1,
      reserved: 0,
      commands: [],
    });
  });

  it('encodes and round-trip decodes all 15 opcodes with exact wire byte sizes', () => {
    const enc = new MasonBatchEncoder();
    expect(enc.byteLength).toBe(8);

    // 0x01 OP_CREATE_NODE (12B)
    enc.createNode(1, MasonBatchNodeKind.View, 0, MasonBatchNodeFlag.None);
    expect(enc.byteLength).toBe(20);

    enc.createNode(2, MasonBatchNodeKind.Text, 3, MasonBatchNodeFlag.IsAnonymous);
    expect(enc.byteLength).toBe(32);

    // 0x02 OP_DESTROY_NODE (8B)
    enc.destroyNode(99);
    expect(enc.byteLength).toBe(40);

    // 0x03 OP_INSERT_CHILD (16B)
    enc.insertChild(1, 2, -1);
    expect(enc.byteLength).toBe(56);

    // 0x04 OP_REMOVE_CHILD (12B)
    enc.removeChild(1, 2);
    expect(enc.byteLength).toBe(68);

    // 0x05 OP_WRITE_STYLE_BYTES (12B + align4(5) = 20B)
    enc.writeStyleBytes(1, 13, new Uint8Array([0x01, 0x02, 0x03, 0x04, 0x05]));
    expect(enc.byteLength).toBe(88);

    // 0x06 OP_COMMIT_STYLE (24B)
    enc.commitStyle(1, 0x11223344, 0x55667788, 0x99aabbcc, 0xddeeff00);
    expect(enc.byteLength).toBe(112);

    // 0x07 OP_APPLY_CSS_DECLS (16B)
    enc.applyCssDecls(1, 'background: linear-gradient(red, blue);');
    expect(enc.byteLength).toBe(128);

    // 0x08 OP_SET_TEXT (16B)
    enc.setText(2, 'Hello 🌍 Mason!');
    expect(enc.byteLength).toBe(144);

    // 0x09 OP_SET_IMAGE_SRC (16B)
    enc.setImageSrc(3, 'https://example.com/logo.webp');
    expect(enc.byteLength).toBe(160);

    // 0x0A OP_SET_SCROLL_OPTIONS (20B)
    enc.setScrollOptions(
      4,
      MasonBatchScrollFlag.ScrollY | MasonBatchScrollFlag.ShowIndicator,
      12.5,
      240.25,
      true,
      true,
    );
    expect(enc.byteLength).toBe(180);

    // 0x0B OP_SET_INPUT_PROP (20B)
    enc.setInputProp(6, MasonBatchInputProp.Placeholder, 0, 'Enter name');
    expect(enc.byteLength).toBe(200);
    enc.setInputProp(6, MasonBatchInputProp.MaxLength, 128);
    expect(enc.byteLength).toBe(220);

    // 0x0C OP_SET_EVENT_MASK (12B)
    enc.setEventMask(
      1,
      MasonBatchEventBit.TapClick | MasonBatchEventBit.Pointer | MasonBatchEventBit.Key,
    );
    expect(enc.byteLength).toBe(232);

    // 0x0D OP_LAYOUT_ROOT (20B)
    enc.layoutRoot(1, 390, -1, 3);
    expect(enc.byteLength).toBe(252);

    // 0x0E OP_SET_PSEUDO_STATE (12B)
    enc.setPseudoState(1, 0x0007);
    expect(enc.byteLength).toBe(264);

    // 0x0F OP_SET_ARIA (20B)
    enc.setAria(1, MasonBatchAriaProp.Label, 'Submit button');
    expect(enc.byteLength).toBe(284);

    const { commands, strings, commandCount } = enc.finish();
    expect(commandCount).toBe(17);
    expect(commands.byteLength % 4).toBe(0);

    const decoded = decodeMasonBatch(commands, strings);
    expect(decoded.commands).toHaveLength(17);
    expect(decoded.commands[0]).toMatchObject({
      opcode: MasonBatchOpcode.OP_CREATE_NODE,
      nodeId: 1,
      kind: MasonBatchNodeKind.View,
    });
    expect(decoded.commands[5]).toMatchObject({
      opcode: MasonBatchOpcode.OP_WRITE_STYLE_BYTES,
      nodeId: 1,
      styleOffset: 13,
    });
    expect(
      decoded.commands[5]?.opcode === MasonBatchOpcode.OP_WRITE_STYLE_BYTES
        ? Array.from(decoded.commands[5].bytes)
        : [],
    ).toEqual([1, 2, 3, 4, 5]);
    expect(decoded.commands[8]).toMatchObject({
      opcode: MasonBatchOpcode.OP_SET_TEXT,
      nodeId: 2,
      value: 'Hello 🌍 Mason!',
    });
    expect(decoded.commands[10]).toMatchObject({
      opcode: MasonBatchOpcode.OP_SET_SCROLL_OPTIONS,
      nodeId: 4,
      scrollX: 12.5,
      scrollY: 240.25,
      applyScrollTo: true,
      animated: true,
      extra: MasonBatchScrollExtra.ApplyScrollTo | MasonBatchScrollExtra.Animated,
    });
    expect(decoded.commands[13]).toMatchObject({
      opcode: MasonBatchOpcode.OP_SET_EVENT_MASK,
      nodeId: 1,
      eventMask:
        MasonBatchEventMask.TapClick | MasonBatchEventMask.Pointer | MasonBatchEventMask.Key,
    });
    expect(decoded.commands[16]).toMatchObject({
      opcode: MasonBatchOpcode.OP_SET_ARIA,
      nodeId: 1,
      propId: MasonBatchAriaProp.Label,
      value: 'Submit button',
    });
  });

  it('pads OP_WRITE_STYLE_BYTES to 4-byte alignment for lengths 0..9, 320, and 596', () => {
    const enc = new MasonBatchEncoder(64, 64);
    const cases: Array<{ offset: number; len: number }> = [
      ...[0, 1, 2, 3, 4, 5, 6, 7, 8, 9].map((len, i) => ({ offset: i * 4, len })),
      { offset: 0, len: 320 },
      { offset: 324, len: 596 },
    ];
    for (let i = 0; i < cases.length; i++) {
      const { offset, len } = cases[i]!;
      const payload = new Uint8Array(len);
      for (let j = 0; j < len; j++) payload[j] = (j + 1) & 0xff;
      enc.writeStyleBytes(100 + i, offset, payload);
      expect(enc.byteLength % 4).toBe(0);
    }

    const { commands, strings } = enc.finish();
    const decoded = decodeMasonBatch(commands, strings);
    expect(decoded.commands).toHaveLength(cases.length);
    for (let i = 0; i < cases.length; i++) {
      const cmd = decoded.commands[i]!;
      expect(cmd.opcode).toBe(MasonBatchOpcode.OP_WRITE_STYLE_BYTES);
      if (cmd.opcode === MasonBatchOpcode.OP_WRITE_STYLE_BYTES) {
        expect(cmd.styleOffset).toBe(cases[i]!.offset);
        expect(cmd.bytes.byteLength).toBe(cases[i]!.len);
        for (let j = 0; j < cases[i]!.len; j++) {
          expect(cmd.bytes[j]).toBe((j + 1) & 0xff);
        }
      }
    }
  });

  it('rejects OOB style writes, REF_COUNT [320..324) overlap, invalid intVal, OOB zero-len strings, and bad UTF-8', () => {
    const enc = new MasonBatchEncoder();
    expect(() => enc.writeStyleBytes(1, -1, new Uint8Array(1))).toThrow(RangeError);
    expect(() => enc.writeStyleBytes(1, 918, new Uint8Array(4))).toThrow(RangeError);
    expect(() => enc.writeStyleBytes(1, 320, new Uint8Array(4))).toThrow(RangeError);
    expect(() => enc.writeStyleBytes(1, 318, new Uint8Array(4))).toThrow(RangeError);
    expect(() => enc.writeStyleBytes(1, 0, new Uint8Array(920))).toThrow(RangeError);
    expect(() => enc.setInputProp(1, MasonBatchInputProp.MaxLength, -1)).toThrow(RangeError);
    expect(() => enc.setInputProp(1, MasonBatchInputProp.MaxLength, 70000)).toThrow(RangeError);

    enc.writeStyleBytes(1, 316, new Uint8Array(4));
    enc.writeStyleBytes(1, 320, new Uint8Array(0));
    enc.writeStyleBytes(1, 324, new Uint8Array(4));
    expect(decodeMasonBatch(enc.finish().commands).commands).toHaveLength(3);

    // Zero-len string with OOB offset must fail
    const bufZeroStr = new Uint8Array(8 + 16);
    const dv = new DataView(bufZeroStr.buffer);
    dv.setUint32(0, MASON_BATCH_MAGIC, true);
    dv.setUint16(4, MASON_BATCH_VERSION, true);
    dv.setUint8(8, MasonBatchOpcode.OP_SET_TEXT);
    dv.setUint32(12, 1, true);
    dv.setUint32(16, 10, true);
    dv.setUint32(20, 0, true);
    expect(() => decodeMasonBatch(bufZeroStr, new Uint8Array([0x68, 0x69]))).toThrow(RangeError);

    // Invalid UTF-8 throws TypeError
    const encUtf8 = new MasonBatchEncoder();
    encUtf8.setText(1, 'ab');
    expect(() => decodeMasonBatch(encUtf8.finish().commands, new Uint8Array([0xff, 0xfe]))).toThrow(
      TypeError,
    );
  });

  it('deduplicates strings in the string slab and resets cleanly across frames', () => {
    const enc = new MasonBatchEncoder(64, 16);
    enc.setText(1, 'Repeated label');
    enc.setText(2, 'Repeated label');
    enc.setAria(3, MasonBatchAriaProp.Label, 'Repeated label');
    enc.setText(4, 'Unique 文字列');

    const first = enc.finish();
    const decoded = decodeMasonBatch(first.commands, first.strings);
    const c0 = decoded.commands[0];
    const c1 = decoded.commands[1];
    const c2 = decoded.commands[2];
    const c3 = decoded.commands[3];
    if (
      c0?.opcode === MasonBatchOpcode.OP_SET_TEXT &&
      c1?.opcode === MasonBatchOpcode.OP_SET_TEXT &&
      c2?.opcode === MasonBatchOpcode.OP_SET_ARIA &&
      c3?.opcode === MasonBatchOpcode.OP_SET_TEXT
    ) {
      expect(c0.strOffset).toBe(c1.strOffset);
      expect(c0.strOffset).toBe(c2.strOffset);
      expect(c0.strLen).toBe(c1.strLen);
      expect(c3.value).toBe('Unique 文字列');
      expect(first.strings.byteLength).toBe(c0.strLen + c3.strLen);
    } else {
      throw new Error('Unexpected decoded command kinds');
    }

    enc.reset();
    expect(enc.commandCount).toBe(0);
    expect(enc.byteLength).toBe(MASON_BATCH_HEADER_SIZE);
    expect(enc.stringByteLength).toBe(0);
    enc.createNode(10, MasonBatchNodeKind.Foreign);
    const second = enc.finish();
    expect(decodeMasonBatch(second.commands, second.strings).commands).toHaveLength(1);
  });

  it('pins shared MasonBatchAriaProp IDs 1..12', () => {
    expect(MasonBatchAriaProp.Label).toBe(1);
    expect(MasonBatchAriaProp.Role).toBe(2);
    expect(MasonBatchAriaProp.Checked).toBe(3);
    expect(MasonBatchAriaProp.Disabled).toBe(4);
    expect(MasonBatchAriaProp.Expanded).toBe(5);
    expect(MasonBatchAriaProp.Hidden).toBe(6);
    expect(MasonBatchAriaProp.Selected).toBe(7);
    expect(MasonBatchAriaProp.Live).toBe(8);
    expect(MasonBatchAriaProp.ValueMin).toBe(9);
    expect(MasonBatchAriaProp.ValueMax).toBe(10);
    expect(MasonBatchAriaProp.ValueNow).toBe(11);
    expect(MasonBatchAriaProp.ValueText).toBe(12);

    const enc = new MasonBatchEncoder();
    const props: readonly [MasonBatchAriaProp, string][] = [
      [MasonBatchAriaProp.Label, 'Save'],
      [MasonBatchAriaProp.Role, 'button'],
      [MasonBatchAriaProp.Checked, 'true'],
      [MasonBatchAriaProp.Disabled, 'false'],
      [MasonBatchAriaProp.Expanded, 'true'],
      [MasonBatchAriaProp.Hidden, 'false'],
      [MasonBatchAriaProp.Selected, 'true'],
      [MasonBatchAriaProp.Live, 'polite'],
      [MasonBatchAriaProp.ValueMin, '0'],
      [MasonBatchAriaProp.ValueMax, '100'],
      [MasonBatchAriaProp.ValueNow, '50'],
      [MasonBatchAriaProp.ValueText, '50%'],
    ];
    for (const [prop, val] of props) {
      enc.setAria(7, prop, val);
    }
    const { commands, strings } = enc.finish();
    const decoded = decodeMasonBatch(commands, strings);
    expect(decoded.commands).toHaveLength(12);
    expect(
      decoded.commands.map((c) => (c.opcode === MasonBatchOpcode.OP_SET_ARIA ? c.propId : -1)),
    ).toEqual([1, 2, 3, 4, 5, 6, 7, 8, 9, 10, 11, 12]);
  });

  it('rejects malformed headers, unaligned buffers, unknown opcodes, truncated records, and OOB strings', () => {
    expect(() => decodeMasonBatch(new Uint8Array(4))).toThrow(/too small/i);
    expect(() => decodeMasonBatch(new Uint8Array(10))).toThrow(/4-byte aligned/i);

    const badMagic = new Uint8Array(8);
    expect(() => decodeMasonBatch(badMagic)).toThrow(/magic/i);

    const badVersion = new Uint8Array(8);
    const bv = new DataView(badVersion.buffer);
    bv.setUint32(0, MASON_BATCH_MAGIC, true);
    bv.setUint16(4, 2, true);
    expect(() => decodeMasonBatch(badVersion)).toThrow(/version/i);

    const badOp = new Uint8Array(16);
    const bo = new DataView(badOp.buffer);
    bo.setUint32(0, MASON_BATCH_MAGIC, true);
    bo.setUint16(4, MASON_BATCH_VERSION, true);
    bo.setUint8(8, 0x7f);
    expect(() => decodeMasonBatch(badOp)).toThrow(/Unknown MasonBatch opcode/i);

    const enc = new MasonBatchEncoder();
    enc.setText(1, 'hello');
    const { commands } = enc.finish();
    expect(() => decodeMasonBatch(commands, new Uint8Array(2))).toThrow(/exceeds string blob/i);
    expect(() =>
      decodeMasonBatch(commands.subarray(0, commands.byteLength - 4), new Uint8Array(10)),
    ).toThrow(/Truncated/i);
  });

  it('batches commands via MasonNextBatchHostAdapter and configures MasonHost cleanly', () => {
    const received: { cmds: Uint8Array; strs: Uint8Array }[] = [];
    const transport: MasonBatchTransport = {
      platform: 'headless',
      execBatch(commands, strings) {
        received.push({ cmds: commands.slice(), strs: strings.slice() });
        return decodeMasonBatch(commands, strings).commands.length;
      },
    };

    configureNextMasonHost({
      getDisplayDensity: () => 2,
      getBatchTransport: () => transport,
    });
    expect(getNextMasonHost().getDisplayDensity()).toBe(2);
    expect(getNextMasonHost().getBatchTransport()).toBe(transport);
    expect(getNextMasonHost().parseColor('#ff0088')?.hex).toBe('#FF0088');
    expect(getNextMasonHost().parseColor('rebeccapurple')?.argb).toBe(0xff663399);
    expect(getNextMasonHost().parseColor('rgb(255 128 0 / 50%)')).toMatchObject({
      r: 255,
      g: 128,
      b: 0,
      a: 128,
    });
    expect(
      getNextMasonHost().parseColor('color-mix(in srgb, #ff0000 50%, #0000ff 50%)')?.hex,
    ).toBe('#800080');

    const adapter = new MasonNextBatchHostAdapter(transport);
    const root = adapter.createNode(MasonBatchNodeKind.View);
    const label = adapter.createNode(MasonBatchNodeKind.Text);
    adapter
      .insertChild(root, label)
      .applyCssDecls(root, 'display:flex;padding:12px')
      .setText(label, 'Hello Next')
      .setAria(label, MasonBatchAriaProp.Role, 'heading');

    expect(adapter.pendingCommandCount).toBe(6);
    expect(adapter.flush()).toBe(6);
    expect(adapter.pendingCommandCount).toBe(0);
    expect(received).toHaveLength(1);
    const decoded = decodeMasonBatch(received[0]!.cmds, received[0]!.strs);
    expect(decoded.commands).toHaveLength(6);

    resetNextMasonHost();
    expect(getNextMasonHost().getDisplayDensity()).toBe(1);
  });

  it('exposes unified MasonBatchPseudoState, scroll Animated extra, and compat mapping helpers', () => {
    expect(MasonBatchScrollExtra.ApplyScrollTo).toBe(1 << 0);
    expect(MasonBatchScrollExtra.Animated).toBe(1 << 1);

    const pseudoMask = computeMasonPseudoMask(new Set(['hover', 'focus-visible', 'disabled']));
    expect(pseudoMask).toBe(
      MasonBatchPseudoState.Hover |
        MasonBatchPseudoState.FocusVisible |
        MasonBatchPseudoState.Disabled,
    );

    expect(mapMasonOpcodeToBatchKind(0xa0)).toBe(MasonBatchNodeKind.View);
    expect(mapMasonOpcodeToBatchKind(0xa1)).toBe(MasonBatchNodeKind.Text);
    expect(mapMasonOpcodeToBatchKind(0xa5)).toBe(MasonBatchNodeKind.TextArea);
    expect(mapMasonOpcodeToBatchKind(0xfe)).toBe(MasonBatchNodeKind.Foreign);

    const batchEvents = translateMasonEventMaskToBatch((1 << 0) | (1 << 6) | (1 << 8));
    expect(batchEvents).toBe(
      MasonBatchEventMask.TapClick |
        MasonBatchEventMask.InputChange |
        MasonBatchEventMask.Key |
        MasonBatchEventMask.Layout,
    );

    expect(mapAriaAttrToBatchProp('aria-label')).toBe(MasonBatchAriaProp.Label);
    expect(mapAriaAttrToBatchProp('  ROLE ')).toBe(MasonBatchAriaProp.Role);
    expect(mapAriaAttrToBatchProp('aria-valuetext')).toBe(MasonBatchAriaProp.ValueText);
    expect(mapAriaAttrToBatchProp('aria-unknown')).toBe(0);
  });
});
