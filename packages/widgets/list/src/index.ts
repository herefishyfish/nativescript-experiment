/** Canonical 8-bit widget opcode for virtualized List (0xA5). */
export const LIST_WIDGET_OPCODE = 0xa5 as const;

/** Canonical List widget property IDs. */
export const ListProp = {
  ITEM_COUNT: 1,
  ESTIMATED_ITEM_HEIGHT: 2,
  SCROLL_TO_INDEX: 3,
  RECYCLE_RANGE: 4,
} as const;

export type ListPropId = (typeof ListProp)[keyof typeof ListProp];

export interface WidgetCommandSink<TNode extends number = number> {
  createNode(widgetOpcode: number, flags?: number): TNode;
  setWidgetProp(
    nodeId: TNode,
    widgetOpcode: number,
    propId: number,
    arg0: number,
    arg1?: number,
  ): void;
  setWidgetStringProp(
    nodeId: TNode,
    widgetOpcode: number,
    propId: number,
    value: string,
  ): void;
}

const f32Scratch = new Float32Array(1);
const u32Scratch = new Uint32Array(f32Scratch.buffer);

export function f32ToU32(value: number): number {
  f32Scratch[0] = value;
  return u32Scratch[0]!;
}

export function u32ToF32(bits: number): number {
  u32Scratch[0] = bits >>> 0;
  return f32Scratch[0]!;
}

/** Allocates a virtualized List node (`opcode = 0xA5`). */
export function createList<TNode extends number>(
  sink: WidgetCommandSink<TNode>,
  flags = 0,
): TNode {
  return sink.createNode(LIST_WIDGET_OPCODE, flags);
}

/** Sets total virtual item count (`ListProp.ITEM_COUNT`). */
export function setItemCount<TNode extends number>(
  sink: WidgetCommandSink<TNode>,
  nodeId: TNode,
  count: number,
): void {
  sink.setWidgetProp(
    nodeId,
    LIST_WIDGET_OPCODE,
    ListProp.ITEM_COUNT,
    Math.max(0, count | 0) >>> 0,
  );
}

/** Sets estimated default item height in DIPs (`ListProp.ESTIMATED_ITEM_HEIGHT`, f32). */
export function setEstimatedItemHeight<TNode extends number>(
  sink: WidgetCommandSink<TNode>,
  nodeId: TNode,
  height: number,
): void {
  sink.setWidgetProp(
    nodeId,
    LIST_WIDGET_OPCODE,
    ListProp.ESTIMATED_ITEM_HEIGHT,
    f32ToU32(Math.max(1, height)),
  );
}

/** Scrolls the list to `index` (`arg0 = index`, `arg1 = animated ? 1 : 0`). */
export function scrollToIndex<TNode extends number>(
  sink: WidgetCommandSink<TNode>,
  nodeId: TNode,
  index: number,
  animated = false,
): void {
  sink.setWidgetProp(
    nodeId,
    LIST_WIDGET_OPCODE,
    ListProp.SCROLL_TO_INDEX,
    Math.max(0, index | 0) >>> 0,
    animated ? 1 : 0,
  );
}

/** Notifies the native host of the active materialized `[startIndex, endIndex]` window. */
export function emitRecycleRange<TNode extends number>(
  sink: WidgetCommandSink<TNode>,
  nodeId: TNode,
  startIndex: number,
  endIndex: number,
): void {
  sink.setWidgetProp(
    nodeId,
    LIST_WIDGET_OPCODE,
    ListProp.RECYCLE_RANGE,
    Math.max(0, startIndex | 0) >>> 0,
    Math.max(0, endIndex | 0) >>> 0,
  );
}

export interface VisibleRange {
  readonly startIndex: number;
  readonly endIndex: number;
  readonly totalHeight: number;
}

export interface VirtualCell<TNode extends number = number> {
  readonly nodeId: TNode;
  readonly viewType: string;
  index: number;
  offset: number;
  height: number;
}

export interface VirtualListOptions<TNode extends number = number> {
  readonly estimatedItemHeight: number;
  readonly overscan?: number;
  readonly getViewType?: (index: number) => string;
  readonly createCell: (viewType: string) => TNode;
  readonly bindCell?: (cell: VirtualCell<TNode>) => void;
  readonly unbindCell?: (cell: VirtualCell<TNode>) => void;
}

/**
 * Virtualized list viewport & cell recycling controller supporting fixed and
 * variable item height estimation with bounded cell pool allocation.
 */
export class VirtualListController<TNode extends number = number> {
  private itemCount = 0;
  private readonly estimatedItemHeight: number;
  private readonly overscan: number;
  private readonly measuredHeights = new Map<number, number>();
  private readonly activeCells = new Map<number, VirtualCell<TNode>>();
  private readonly recyclePools = new Map<string, VirtualCell<TNode>[]>();
  private readonly getViewType: (index: number) => string;
  private readonly createCell: (viewType: string) => TNode;
  private readonly bindCell: ((cell: VirtualCell<TNode>) => void) | undefined;
  private readonly unbindCell:
    | ((cell: VirtualCell<TNode>) => void)
    | undefined;

  private createdCellCount = 0;
  private recycledHitCount = 0;

  constructor(options: VirtualListOptions<TNode>) {
    this.estimatedItemHeight = Math.max(1, options.estimatedItemHeight);
    this.overscan = Math.max(0, options.overscan ?? 2);
    this.getViewType = options.getViewType ?? (() => 'default');
    this.createCell = options.createCell;
    this.bindCell = options.bindCell;
    this.unbindCell = options.unbindCell;
  }

  getItemCount(): number {
    return this.itemCount;
  }

  setItemCount(count: number, sink?: WidgetCommandSink<TNode>, listNodeId?: TNode): void {
    this.itemCount = Math.max(0, count | 0);
    // Recycle any active cells beyond new itemCount
    for (const [idx, cell] of [...this.activeCells.entries()]) {
      if (idx >= this.itemCount) {
        this.releaseCell(idx, cell);
      }
    }
    if (sink && listNodeId !== undefined) {
      setItemCount(sink, listNodeId, this.itemCount);
    }
  }

  setMeasuredHeight(index: number, height: number): void {
    if (index >= 0 && height > 0) {
      this.measuredHeights.set(index, height);
    }
  }

  getItemHeight(index: number): number {
    return this.measuredHeights.get(index) ?? this.estimatedItemHeight;
  }

  getItemOffset(index: number): number {
    const clamped = Math.max(0, Math.min(index, this.itemCount));
    if (this.measuredHeights.size === 0) {
      return clamped * this.estimatedItemHeight;
    }
    let offset = clamped * this.estimatedItemHeight;
    for (const [measuredIdx, measuredH] of this.measuredHeights) {
      if (measuredIdx < clamped) {
        offset += measuredH - this.estimatedItemHeight;
      }
    }
    return offset;
  }

  getTotalHeight(): number {
    return this.getItemOffset(this.itemCount);
  }

  computeVisibleRange(scrollOffset: number, viewportHeight: number): VisibleRange {
    const totalHeight = this.getTotalHeight();
    if (this.itemCount === 0 || viewportHeight <= 0) {
      return { startIndex: 0, endIndex: -1, totalHeight };
    }

    const clampedOffset = Math.max(0, scrollOffset);
    const viewportEnd = clampedOffset + viewportHeight;

    let startIndex: number;
    let endIndex: number;

    if (this.measuredHeights.size === 0) {
      startIndex = Math.floor(clampedOffset / this.estimatedItemHeight);
      endIndex = Math.ceil(viewportEnd / this.estimatedItemHeight) - 1;
    } else {
      // Binary search for first item whose bottom edge > clampedOffset
      let lo = 0;
      let hi = this.itemCount - 1;
      while (lo < hi) {
        const mid = (lo + hi) >>> 1;
        const bottom = this.getItemOffset(mid) + this.getItemHeight(mid);
        if (bottom <= clampedOffset) {
          lo = mid + 1;
        } else {
          hi = mid;
        }
      }
      startIndex = lo;

      let cur = startIndex;
      let y = this.getItemOffset(cur);
      while (cur < this.itemCount && y < viewportEnd) {
        y += this.getItemHeight(cur);
        cur += 1;
      }
      endIndex = Math.max(startIndex, cur - 1);
    }

    startIndex = Math.max(0, startIndex - this.overscan);
    endIndex = Math.min(this.itemCount - 1, endIndex + this.overscan);

    return { startIndex, endIndex, totalHeight };
  }

  /**
   * Updates the active cell window for `(scrollOffset, viewportHeight)`,
   * recycling cells leaving the viewport and reusing pooled nodes for newly
   * visible indices.
   */
  recycleRange(
    scrollOffset: number,
    viewportHeight: number,
    sink?: WidgetCommandSink<TNode>,
    listNodeId?: TNode,
  ): VisibleRange {
    const range = this.computeVisibleRange(scrollOffset, viewportHeight);

    // 1. Release cells outside [startIndex, endIndex]
    for (const [idx, cell] of [...this.activeCells.entries()]) {
      if (idx < range.startIndex || idx > range.endIndex) {
        this.releaseCell(idx, cell);
      }
    }

    // 2. Acquire/bind cells inside [startIndex, endIndex]
    if (range.endIndex >= range.startIndex) {
      let runningOffset = this.getItemOffset(range.startIndex);
      for (let idx = range.startIndex; idx <= range.endIndex; idx += 1) {
        const height = this.getItemHeight(idx);
        const existing = this.activeCells.get(idx);
        if (existing) {
          existing.offset = runningOffset;
          existing.height = height;
        } else {
          const viewType = this.getViewType(idx);
          const cell = this.acquireCell(viewType, idx, runningOffset, height);
          this.activeCells.set(idx, cell);
          this.bindCell?.(cell);
        }
        runningOffset += height;
      }
    }

    if (sink && listNodeId !== undefined && range.endIndex >= range.startIndex) {
      emitRecycleRange(sink, listNodeId, range.startIndex, range.endIndex);
    }

    return range;
  }

  scrollToIndex(
    index: number,
    viewportHeight: number,
    sink?: WidgetCommandSink<TNode>,
    listNodeId?: TNode,
    animated = false,
  ): { offset: number; range: VisibleRange } {
    const clamped = Math.max(0, Math.min(index | 0, Math.max(0, this.itemCount - 1)));
    const offset = this.getItemOffset(clamped);
    if (sink && listNodeId !== undefined) {
      scrollToIndex(sink, listNodeId, clamped, animated);
    }
    const range = this.recycleRange(offset, viewportHeight, sink, listNodeId);
    return { offset, range };
  }

  getActiveCells(): ReadonlyMap<number, VirtualCell<TNode>> {
    return this.activeCells;
  }

  getStats(): {
    activeCount: number;
    pooledCount: number;
    createdCellCount: number;
    recycledHitCount: number;
  } {
    let pooledCount = 0;
    for (const pool of this.recyclePools.values()) {
      pooledCount += pool.length;
    }
    return {
      activeCount: this.activeCells.size,
      pooledCount,
      createdCellCount: this.createdCellCount,
      recycledHitCount: this.recycledHitCount,
    };
  }

  private releaseCell(index: number, cell: VirtualCell<TNode>): void {
    this.activeCells.delete(index);
    this.unbindCell?.(cell);
    let pool = this.recyclePools.get(cell.viewType);
    if (!pool) {
      pool = [];
      this.recyclePools.set(cell.viewType, pool);
    }
    pool.push(cell);
  }

  private acquireCell(
    viewType: string,
    index: number,
    offset: number,
    height: number,
  ): VirtualCell<TNode> {
    const pool = this.recyclePools.get(viewType);
    if (pool && pool.length > 0) {
      const reused = pool.pop()!;
      reused.index = index;
      reused.offset = offset;
      reused.height = height;
      this.recycledHitCount += 1;
      return reused;
    }
    const nodeId = this.createCell(viewType);
    this.createdCellCount += 1;
    return { nodeId, viewType, index, offset, height };
  }
}

export const LIST_AOT_METADATA = Object.freeze({
  packageName: '@ns-experiment/widget-list',
  opcode: LIST_WIDGET_OPCODE,
  props: Object.freeze({
    itemCount: Object.freeze({ id: ListProp.ITEM_COUNT, type: 'u32' }),
    estimatedItemHeight: Object.freeze({
      id: ListProp.ESTIMATED_ITEM_HEIGHT,
      type: 'f32',
    }),
    scrollToIndex: Object.freeze({
      id: ListProp.SCROLL_TO_INDEX,
      type: 'u32_pair',
    }),
    recycleRange: Object.freeze({
      id: ListProp.RECYCLE_RANGE,
      type: 'u32_pair',
    }),
  }),
});
