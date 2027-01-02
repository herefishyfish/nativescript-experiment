import { existsSync, readFileSync } from 'node:fs';
import { resolve } from 'node:path';
import { describe, expect, it } from 'vitest';
import {
  VIEW_AOT_METADATA,
  VIEW_WIDGET_OPCODE,
  ViewProp,
  createView,
  f32ToU32,
  setViewBorder,
  setViewBorderColor,
  setViewBorderWidth,
  setViewCornerRadius,
  u32ToF32,
  type WidgetCommandSink,
} from '../src/index.js';

interface RecordedProp {
  nodeId: number;
  widgetOpcode: number;
  propId: number;
  arg0: number;
  arg1: number | undefined;
}

function createMockSink() {
  let nextId = 1;
  const created: Array<{ nodeId: number; widgetOpcode: number; flags: number | undefined }> = [];
  const props: RecordedProp[] = [];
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

describe('@ns-experiment/widget-view', () => {
  it('exports canonical ABI constants', () => {
    expect(VIEW_WIDGET_OPCODE).toBe(0xa0);
    expect(ViewProp).toEqual({
      CORNER_RADIUS: 1,
      BORDER_WIDTH: 2,
      BORDER_COLOR: 3,
    });
  });

  it('allocates View nodes with opcode 0xA0 and forwards flags', () => {
    const { sink, created } = createMockSink();
    const n1 = createView(sink);
    const n2 = createView(sink, 0x04);

    expect(n1).toBe(1);
    expect(n2).toBe(2);
    expect(created).toEqual([
      { nodeId: 1, widgetOpcode: 0xa0, flags: 0 },
      { nodeId: 2, widgetOpcode: 0xa0, flags: 0x04 },
    ]);
  });

  it('encodes corner radius and border width as IEEE-754 f32 bits and border color as u32 RGBA', () => {
    const { sink, props } = createMockSink();
    const id = createView(sink);

    setViewCornerRadius(sink, id, 12.5);
    setViewBorder(sink, id, 2.5, 0xff3366ff);
    setViewBorderWidth(sink, id, 4);
    setViewBorderColor(sink, id, 0x11223344);

    expect(props).toHaveLength(5);
    expect(props[0]).toEqual({
      nodeId: id,
      widgetOpcode: 0xa0,
      propId: ViewProp.CORNER_RADIUS,
      arg0: f32ToU32(12.5),
      arg1: undefined,
    });
    expect(u32ToF32(props[0]!.arg0)).toBeCloseTo(12.5, 5);

    expect(props[1]).toEqual({
      nodeId: id,
      widgetOpcode: 0xa0,
      propId: ViewProp.BORDER_WIDTH,
      arg0: f32ToU32(2.5),
      arg1: undefined,
    });
    expect(u32ToF32(props[1]!.arg0)).toBeCloseTo(2.5, 5);

    expect(props[2]).toEqual({
      nodeId: id,
      widgetOpcode: 0xa0,
      propId: ViewProp.BORDER_COLOR,
      arg0: 0xff3366ff,
      arg1: undefined,
    });

    expect(u32ToF32(props[3]!.arg0)).toBe(4);
    expect(props[4]!.arg0).toBe(0x11223344);
  });

  it('accepts branded NodeId command sinks matching @ns-experiment/kernel under strictFunctionTypes', () => {
    type BrandedNodeId = number & { readonly __brand: unique symbol };
    const sink: WidgetCommandSink<BrandedNodeId> = {
      createNode: () => 7 as BrandedNodeId,
      setWidgetProp: () => {},
      setWidgetStringProp: () => {},
    };

    const id: BrandedNodeId = createView(sink);
    setViewCornerRadius(sink, id, 8);
    expect(id).toBe(7);
  });

  it('exposes AOT lowering metadata and zero custom ns manifest in package.json', () => {
    expect(VIEW_AOT_METADATA.opcode).toBe(0xa0);
    expect(VIEW_AOT_METADATA.nativeHosts.android).toBe(
      'org.nativescript.experiment.widget.NsViewHost',
    );
    expect(VIEW_AOT_METADATA.nativeHosts.ios).toBe('NsViewHost');
    expect(VIEW_AOT_METADATA.nativeHosts.macos).toBe('NsViewHost');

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
          'platforms/android/java/org/nativescript/experiment/widget/NsViewHost.kt',
        ),
      ),
    ).toBe(true);
    expect(
      existsSync(resolve(pkgRoot, 'platforms/ios/src/NsViewHost.swift')),
    ).toBe(true);
    expect(
      existsSync(resolve(pkgRoot, 'platforms/macos/src/NsViewHost.swift')),
    ).toBe(true);
  });
});
