import { readFileSync } from 'node:fs';
import { resolve } from 'node:path';
import { describe, expect, it } from 'vitest';
import {
  LIST_AOT_METADATA,
  LIST_WIDGET_OPCODE,
  ListProp,
  VirtualListController,
  createList,
  setEstimatedItemHeight,
  u32ToF32,
  type WidgetCommandSink,
} from '../src/index.js';

function createMockSink() {
  let nextId = 1;
  const props: Array<{
    nodeId: number;
    opcode: number;
    propId: number;
    arg0: number;
    arg1: number | undefined;
  }> = [];
  const sink: WidgetCommandSink<number> = {
    createNode: () => nextId++,
    setWidgetProp(nodeId, opcode, propId, arg0, arg1) {
      props.push({ nodeId, opcode, propId, arg0, arg1 });
    },
    setWidgetStringProp() {},
  };
  return { sink, props };
}

describe('@ns-experiment/widget-list', () => {
  it('virtualizes 100,000 items with bounded cell creation and high pool recycling', () => {
    const { sink, props } = createMockSink();
    const listId = createList(sink);
    setEstimatedItemHeight(sink, listId, 50);

    let cellNodeSeq = 100;
    const boundIndices: number[] = [];
    const controller = new VirtualListController<number>({
      estimatedItemHeight: 50,
      overscan: 1,
      createCell: () => cellNodeSeq++,
      bindCell: (cell) => boundIndices.push(cell.index),
    });

    controller.setItemCount(100_000, sink, listId);
    const r1 = controller.recycleRange(0, 300, sink, listId);
    expect(r1.startIndex).toBe(0);
    expect(r1.endIndex).toBe(6); // 6 visible (0..5) + 1 overscan
    expect(r1.totalHeight).toBe(5_000_000);

    const afterInitial = controller.getStats();
    expect(afterInitial.createdCellCount).toBe(7);
    expect(afterInitial.recycledHitCount).toBe(0);

    // Jump deep into the list via scrollToIndex
    const jump = controller.scrollToIndex(50_000, 300, sink, listId, true);
    expect(jump.offset).toBe(2_500_000);
    expect(jump.range.startIndex).toBe(49_999);
    expect(jump.range.endIndex).toBe(50_006);

    const afterJump = controller.getStats();
    // Reused all 7 existing cells, created at most 1 extra for top overscan
    expect(afterJump.createdCellCount).toBeLessThanOrEqual(8);
    expect(afterJump.recycledHitCount).toBe(7);

    expect(LIST_WIDGET_OPCODE).toBe(0xa5);
    expect(u32ToF32(props[0]!.arg0)).toBe(50);
    expect(props.some((p) => p.propId === ListProp.ITEM_COUNT && p.arg0 === 100_000)).toBe(true);
    expect(
      props.some(
        (p) => p.propId === ListProp.SCROLL_TO_INDEX && p.arg0 === 50_000 && p.arg1 === 1,
      ),
    ).toBe(true);
    expect(boundIndices).toContain(50_000);
  });

  it('supports variable measured item heights accurately', () => {
    let seq = 1;
    const controller = new VirtualListController<number>({
      estimatedItemHeight: 40,
      overscan: 0,
      createCell: () => seq++,
    });
    controller.setItemCount(10);
    controller.setMeasuredHeight(0, 100);
    controller.setMeasuredHeight(1, 20);

    expect(controller.getItemOffset(0)).toBe(0);
    expect(controller.getItemOffset(1)).toBe(100);
    expect(controller.getItemOffset(2)).toBe(120);
    expect(controller.getTotalHeight()).toBe(100 + 20 + 8 * 40);

    const range = controller.computeVisibleRange(105, 50);
    expect(range.startIndex).toBe(1);
    expect(range.endIndex).toBe(2);
  });

  it('has AOT metadata, sideEffects: false, and zero custom ns manifest', () => {
    expect(LIST_AOT_METADATA.opcode).toBe(0xa5);
    const pkg = JSON.parse(
      readFileSync(resolve(import.meta.dirname, '..', 'package.json'), 'utf8'),
    ) as Record<string, unknown>;
    expect('ns' in pkg).toBe(false);
    expect(pkg['sideEffects']).toBe(false);
  });
});
