import { existsSync, readFileSync } from 'node:fs';
import { resolve } from 'node:path';
import { describe, expect, it } from 'vitest';
import {
  IMAGE_AOT_METADATA,
  IMAGE_WIDGET_OPCODE,
  ImageProp,
  ImageStretch,
  createImage,
  setImageSrc,
  setImageStretch,
  setImageTintColor,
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

describe('@ns-experiment/widget-image', () => {
  it('exports canonical ABI constants', () => {
    expect(IMAGE_WIDGET_OPCODE).toBe(0xa2);
    expect(ImageProp).toEqual({
      SRC: 1,
      STRETCH: 2,
      TINT_COLOR: 3,
    });
    expect(ImageStretch).toEqual({
      NONE: 0,
      ASPECT_FIT: 1,
      ASPECT_FILL: 2,
      FILL: 3,
    });
  });

  it('allocates Image nodes with opcode 0xA2 and sends UTF-8 src via setWidgetStringProp', () => {
    const { sink, created, strings } = createMockSink();
    const id = createImage(sink);
    setImageSrc(sink, id, 'res://logo_mark');

    expect(created).toEqual([{ nodeId: 1, widgetOpcode: 0xa2, flags: 0 }]);
    expect(strings).toEqual([
      {
        nodeId: 1,
        widgetOpcode: 0xa2,
        propId: ImageProp.SRC,
        value: 'res://logo_mark',
      },
    ]);
  });

  it('encodes stretch (i32) and tintColor (rgba u32)', () => {
    const { sink, props } = createMockSink();
    const id = createImage(sink);

    setImageStretch(sink, id, ImageStretch.ASPECT_FILL);
    setImageTintColor(sink, id, 0x00cc88ff);

    expect(props).toEqual([
      {
        nodeId: id,
        widgetOpcode: 0xa2,
        propId: ImageProp.STRETCH,
        arg0: 2,
        arg1: undefined,
      },
      {
        nodeId: id,
        widgetOpcode: 0xa2,
        propId: ImageProp.TINT_COLOR,
        arg0: 0x00cc88ff,
        arg1: undefined,
      },
    ]);
  });

  it('accepts branded NodeId sinks and exposes AOT metadata + native host shells without ns manifest', () => {
    type BrandedNodeId = number & { readonly __brand: unique symbol };
    const sink: WidgetCommandSink<BrandedNodeId> = {
      createNode: () => 99 as BrandedNodeId,
      setWidgetProp: () => {},
      setWidgetStringProp: () => {},
    };
    const id: BrandedNodeId = createImage(sink);
    setImageSrc(sink, id, 'res://icon');
    expect(id).toBe(99);

    expect(IMAGE_AOT_METADATA.opcode).toBe(0xa2);
    expect(IMAGE_AOT_METADATA.nativeHosts.android).toBe(
      'org.nativescript.experiment.widget.NsImageHost',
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
          'platforms/android/java/org/nativescript/experiment/widget/NsImageHost.kt',
        ),
      ),
    ).toBe(true);
    expect(
      existsSync(resolve(pkgRoot, 'platforms/ios/src/NsImageHost.swift')),
    ).toBe(true);
    expect(
      existsSync(resolve(pkgRoot, 'platforms/macos/src/NsImageHost.swift')),
    ).toBe(true);
  });
});
