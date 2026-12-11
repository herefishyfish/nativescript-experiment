import { readFileSync } from 'node:fs';
import { resolve } from 'node:path';
import { describe, expect, it } from 'vitest';
import {
  SCROLL_AOT_METADATA,
  SCROLL_WIDGET_OPCODE,
  ScrollOrientation,
  ScrollProp,
  createScroll,
  scrollTo,
  setScrollOffset,
  setScrollOrientation,
  setShowsScrollIndicator,
  u32ToF32,
  type WidgetCommandSink,
} from '../src/index.js';

function createMockSink() {
  let nextId = 1;
  const created: Array<{ nodeId: number; opcode: number }> = [];
  const props: Array<{ nodeId: number; opcode: number; propId: number; arg0: number }> = [];
  const sink: WidgetCommandSink<number> = {
    createNode(opcode: number) {
      const nodeId = nextId++;
      created.push({ nodeId, opcode });
      return nodeId;
    },
    setWidgetProp(nodeId: number, opcode: number, propId: number, arg0: number) {
      props.push({ nodeId, opcode, propId, arg0 });
    },
    setWidgetStringProp() {},
  };
  return { sink, created, props };
}

describe('@ns-experiment/widget-scroll', () => {
  it('allocates Scroll nodes with opcode 0xA3 and default vertical orientation', () => {
    const { sink, created, props } = createMockSink();
    const id = createScroll(sink);
    expect(SCROLL_WIDGET_OPCODE).toBe(0xa3);
    expect(created).toEqual([{ nodeId: 1, opcode: 0xa3 }]);
    expect(props).toEqual([
      {
        nodeId: id,
        opcode: 0xa3,
        propId: ScrollProp.ORIENTATION,
        arg0: ScrollOrientation.VERTICAL,
      },
    ]);
  });

  it('encodes orientation, offset, scrollTo(x, y, animated), and showsScrollIndicator', () => {
    const { sink, props } = createMockSink();
    const id = createScroll(sink, ScrollOrientation.HORIZONTAL);
    setScrollOrientation(sink, id, ScrollOrientation.BOTH);
    setScrollOffset(sink, id, 12.5, 48.25);
    scrollTo(sink, id, 0, 240, true);
    setShowsScrollIndicator(sink, id, false);

    expect(props[0]!.arg0).toBe(ScrollOrientation.HORIZONTAL);
    expect(props[1]!.arg0).toBe(ScrollOrientation.BOTH);
    expect(u32ToF32(props[2]!.arg0)).toBeCloseTo(12.5, 5);
    expect(u32ToF32(props[3]!.arg0)).toBeCloseTo(48.25, 5);
    expect(u32ToF32(props[4]!.arg0)).toBe(0);
    expect(u32ToF32(props[5]!.arg0)).toBe(240);
    expect(props[6]).toEqual({
      nodeId: id,
      opcode: 0xa3,
      propId: ScrollProp.SCROLL_TO,
      arg0: 1,
    });
    expect(props[7]).toEqual({
      nodeId: id,
      opcode: 0xa3,
      propId: ScrollProp.SHOWS_SCROLL_INDICATOR,
      arg0: 0,
    });
  });

  it('has AOT metadata, sideEffects: false, and zero custom ns manifest', () => {
    expect(SCROLL_AOT_METADATA.opcode).toBe(0xa3);
    const pkg = JSON.parse(
      readFileSync(resolve(import.meta.dirname, '..', 'package.json'), 'utf8'),
    ) as Record<string, unknown>;
    expect('ns' in pkg).toBe(false);
    expect(pkg['sideEffects']).toBe(false);
  });
});
