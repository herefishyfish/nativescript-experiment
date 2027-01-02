import { existsSync, readFileSync } from 'node:fs';
import { resolve } from 'node:path';
import { describe, expect, it } from 'vitest';
import {
  TEXT_AOT_METADATA,
  TEXT_WIDGET_OPCODE,
  TextAlign,
  TextProp,
  createText,
  f32ToU32,
  setTextAlign,
  setTextColor,
  setTextContent,
  setTextFontSize,
  setTextMaxLines,
  u32ToF32,
  type WidgetCommandSink,
} from '../src/index.js';

function createMockSink() {
  let nextId = 1;
  const created: Array<{ nodeId: number; widgetOpcode: number; flags: number | undefined }> = [];
  const props: Array<{
    nodeId: number;
    widgetOpcode: number;
    propId: number;
    arg0: number;
    arg1: number | undefined;
  }> = [];
  const strings: Array<{
    nodeId: number;
    widgetOpcode: number;
    propId: number;
    value: string;
  }> = [];

  const sink: WidgetCommandSink<number> = {
    createNode(widgetOpcode: number, flags?: number): number {
      const nodeId = nextId++;
      created.push({ nodeId, widgetOpcode, flags });
      return nodeId;
    },
    setWidgetProp(
      nodeId: number,
      widgetOpcode: number,
      propId: number,
      arg0: number,
      arg1?: number,
    ): void {
      props.push({ nodeId, widgetOpcode, propId, arg0, arg1 });
    },
    setWidgetStringProp(
      nodeId: number,
      widgetOpcode: number,
      propId: number,
      value: string,
    ): void {
      strings.push({ nodeId, widgetOpcode, propId, value });
    },
  };

  return { sink, created, props, strings };
}

describe('@ns-experiment/widget-text', () => {
  it('exports canonical ABI constants', () => {
    expect(TEXT_WIDGET_OPCODE).toBe(0xa1);
    expect(TextProp).toEqual({
      TEXT: 1,
      FONT_SIZE: 2,
      COLOR: 3,
      TEXT_ALIGN: 4,
      MAX_LINES: 5,
    });
    expect(TextAlign).toEqual({
      LEFT: 0,
      CENTER: 1,
      RIGHT: 2,
    });
  });

  it('allocates Text nodes with opcode 0xA1 and sends UTF-8 content via setWidgetStringProp', () => {
    const { sink, created, strings } = createMockSink();
    const id = createText(sink);
    setTextContent(sink, id, 'Hello NativeScript Experiment 🚀');

    expect(created).toEqual([{ nodeId: 1, widgetOpcode: 0xa1, flags: 0 }]);
    expect(strings).toEqual([
      {
        nodeId: 1,
        widgetOpcode: 0xa1,
        propId: TextProp.TEXT,
        value: 'Hello NativeScript Experiment 🚀',
      },
    ]);
  });

  it('encodes fontSize (f32), color (rgba u32), textAlign (i32), and maxLines (i32)', () => {
    const { sink, props } = createMockSink();
    const id = createText(sink);

    setTextFontSize(sink, id, 18.5);
    setTextColor(sink, id, 0x224466ff);
    setTextAlign(sink, id, TextAlign.CENTER);
    setTextMaxLines(sink, id, 3);

    expect(props).toHaveLength(4);
    expect(props[0]).toEqual({
      nodeId: id,
      widgetOpcode: 0xa1,
      propId: TextProp.FONT_SIZE,
      arg0: f32ToU32(18.5),
      arg1: undefined,
    });
    expect(u32ToF32(props[0]!.arg0)).toBeCloseTo(18.5, 5);

    expect(props[1]).toEqual({
      nodeId: id,
      widgetOpcode: 0xa1,
      propId: TextProp.COLOR,
      arg0: 0x224466ff,
      arg1: undefined,
    });

    expect(props[2]).toEqual({
      nodeId: id,
      widgetOpcode: 0xa1,
      propId: TextProp.TEXT_ALIGN,
      arg0: 1,
      arg1: undefined,
    });

    expect(props[3]).toEqual({
      nodeId: id,
      widgetOpcode: 0xa1,
      propId: TextProp.MAX_LINES,
      arg0: 3,
      arg1: undefined,
    });
  });

  it('accepts branded NodeId sinks and exposes AOT metadata + native host shells without ns manifest', () => {
    type BrandedNodeId = number & { readonly __brand: unique symbol };
    const sink: WidgetCommandSink<BrandedNodeId> = {
      createNode: () => 42 as BrandedNodeId,
      setWidgetProp: () => {},
      setWidgetStringProp: () => {},
    };
    const id: BrandedNodeId = createText(sink);
    setTextContent(sink, id, 'typed');
    expect(id).toBe(42);

    expect(TEXT_AOT_METADATA.opcode).toBe(0xa1);
    expect(TEXT_AOT_METADATA.nativeHosts.android).toBe(
      'org.nativescript.experiment.widget.NsTextHost',
    );

    const pkgRoot = resolve(import.meta.dirname, '..');
    const pkgJson = JSON.parse(
      readFileSync(resolve(pkgRoot, 'package.json'), 'utf8'),
    ) as Record<string, unknown>;
    expect('ns' in pkgJson).toBe(false);
    expect(pkgJson['sideEffects']).toBe(false);

    expect(
      existsSync(
        resolve(
          pkgRoot,
          'platforms/android/java/org/nativescript/experiment/widget/NsTextHost.kt',
        ),
      ),
    ).toBe(true);
    expect(
      existsSync(resolve(pkgRoot, 'platforms/ios/src/NsTextHost.swift')),
    ).toBe(true);
    expect(
      existsSync(resolve(pkgRoot, 'platforms/macos/src/NsTextHost.swift')),
    ).toBe(true);
  });
});
