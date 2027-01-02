import type { DynamicCommandTarget, NodeId } from '@ns-experiment/kernel';
import {
  CollectionViewWidget,
  normalizeOrientation,
  parseItemActionPayload,
  parseItemTapPayload,
  parseLoadMorePayload,
  parseScrollPayload,
  scrollCollectionViewToIndex,
  type CollectionPatchOp,
  type CollectionScrollLinkBinding,
  type CollectionScrollMetrics,
  type CollectionViewOrientationInput,
} from './protocol.js';
import {
  normalizeCollectionTemplates,
  type CollectionTemplateDefinition,
  type CollectionTemplateMap,
} from './templates.js';

/** Structural interface matching `@ns-experiment/compat`'s `ObservableArray<T>` change event. */
export interface ObservableArrayChangeData<TItem> {
  readonly action: string;
  readonly index: number;
  readonly removed: readonly TItem[];
  readonly addedCount: number;
}

/**
 * Structural interface compatible with `@ns-experiment/compat`'s `ObservableArray<T>`
 * without requiring a hard runtime dependency on `@ns-experiment/compat`.
 */
export interface ObservableArrayLike<TItem> {
  readonly length: number;
  getItem(index: number): TItem;
  toArray?(): TItem[];
  on(eventName: string, callback: (data: ObservableArrayChangeData<TItem>) => void): void;
  off(eventName: string, callback?: (data: ObservableArrayChangeData<TItem>) => void): void;
}

export interface CollectionItemTapEvent<TItem = Record<string, unknown>> {
  readonly nodeId: NodeId;
  readonly index: number;
  readonly item: TItem | undefined;
}

export interface CollectionItemActionEvent<TItem = Record<string, unknown>> {
  readonly nodeId: NodeId;
  readonly index: number;
  readonly action: string;
  readonly item: TItem | undefined;
}

export interface CollectionLoadMoreEvent {
  readonly nodeId: NodeId;
  readonly itemCount: number;
}

export interface CollectionScrollEvent extends CollectionScrollMetrics {
  readonly nodeId: NodeId;
}

export type CollectionItemTapListener<TItem> = (event: CollectionItemTapEvent<TItem>) => void;
export type CollectionItemActionListener<TItem> = (event: CollectionItemActionEvent<TItem>) => void;
export type CollectionLoadMoreListener = (event: CollectionLoadMoreEvent) => void;
export type CollectionScrollListener = (event: CollectionScrollEvent) => void;

/**
 * Default per-chunk UTF-8 JSON byte budget (96 KB) keeping `itemsJson` / `patchItemsJson`
 * commands safely under the 256 KB SAB string slab even for 200+ item threads or feeds.
 */
export const DEFAULT_COLLECTION_CHUNK_MAX_BYTES = 96 * 1024;

/** Default maximum item count per chunked `itemsJson` / `patchItemsJson` batch. */
export const DEFAULT_COLLECTION_CHUNK_MAX_ITEMS = 32;

const chunkTextEncoder = typeof TextEncoder !== 'undefined' ? new TextEncoder() : null;

function utf8ByteLength(str: string): number {
  if (chunkTextEncoder) return chunkTextEncoder.encode(str).byteLength;
  let bytes = 0;
  for (let i = 0; i < str.length; i++) {
    const c = str.charCodeAt(i);
    if (c < 0x80) bytes += 1;
    else if (c < 0x800) bytes += 2;
    else if (c >= 0xd800 && c <= 0xdbff) {
      bytes += 4;
      i++;
    } else bytes += 3;
  }
  return bytes;
}

function partitionItemChunks<TItem>(
  items: readonly TItem[],
  maxBytes: number,
  maxItems: number,
): TItem[][] {
  if (items.length === 0) return [];
  const capBytes = Math.max(1024, Math.trunc(maxBytes));
  const capCount = Math.max(1, Math.trunc(maxItems));

  // Fast path: small lists that fit within both limits need only a single chunk.
  if (items.length <= capCount) {
    const serialized = JSON.stringify(items);
    if (utf8ByteLength(serialized) <= capBytes) {
      return [items.slice()];
    }
  }

  const chunks: TItem[][] = [];
  let current: TItem[] = [];
  // Account for surrounding JSON wrapper overhead (`[{"op":"append","items":[...]}]`).
  let currentBytes = 40;

  for (let i = 0; i < items.length; i++) {
    const item = items[i]!;
    const itemBytes = utf8ByteLength(JSON.stringify(item)) + 1;
    if (
      current.length > 0 &&
      (current.length >= capCount || currentBytes + itemBytes > capBytes)
    ) {
      chunks.push(current);
      current = [];
      currentBytes = 40;
    }
    current.push(item);
    currentBytes += itemBytes;
  }
  if (current.length > 0) {
    chunks.push(current);
  }
  return chunks;
}

export interface CollectionViewOptions<TItem = Record<string, unknown>> {
  /** Existing `NodeId` to adopt; when omitted a new dynamic `"ns/CollectionView"` node is created. */
  readonly nodeId?: NodeId | number | undefined;
  /** Skip emitting `CREATE_DYNAMIC` when attaching to a node already created by a framework renderer. */
  readonly adoptExistingNode?: boolean | undefined;
  /** Optional flush callback invoked between chunks when large item arrays are auto-chunked. */
  readonly flushChunk?: (() => void) | undefined;
  /** Maximum UTF-8 JSON bytes per SAB slab chunk (default `96 * 1024`). */
  readonly maxChunkBytes?: number | undefined;
  /** Maximum items per SAB slab chunk (default `32`). */
  readonly maxChunkItems?: number | undefined;
  readonly templates?: readonly CollectionTemplateDefinition[] | CollectionTemplateMap | undefined;
  readonly items?: readonly TItem[] | undefined;
  readonly observableItems?: ObservableArrayLike<TItem> | undefined;
  readonly templateKeyField?: string | undefined;
  readonly orientation?: CollectionViewOrientationInput | undefined;
  readonly spanCount?: number | undefined;
  readonly colWidth?: number | undefined;
  readonly rowHeight?: number | undefined;
  readonly itemSpacing?: number | undefined;
  readonly loadMoreThreshold?: number | undefined;
  readonly scrollEventsEnabled?: boolean | undefined;
  readonly scrollThrottleMs?: number | undefined;
  readonly backgroundColor?: number | string | undefined;
  readonly recyclePoolSize?: number | undefined;
  readonly contentInsetTop?: number | undefined;
  readonly contentInsetBottom?: number | undefined;
  readonly scrollLinks?: readonly CollectionScrollLinkBinding[] | undefined;
}

// Active controller registry for 1-line routing from any framework's `NsUiEventListener`
const activeControllers = new Map<number, CollectionViewController<any>>();

/**
 * Dispatches a native `NsUiEventListener.onNodeValueEvent(nodeId, eventName, rawValue)` callback
 * to the matching live `CollectionViewController`, if registered.
 *
 * Returns `true` if a `CollectionViewController` handled the event.
 */
export function dispatchCollectionViewEvent(
  nodeId: NodeId | number,
  eventName: string,
  rawValue = '',
): boolean {
  const ctrl = activeControllers.get(Number(nodeId));
  if (!ctrl) return false;
  return ctrl.handleNativeEvent(eventName, rawValue);
}

function readObservableSnapshot<TItem>(arr: ObservableArrayLike<TItem>): TItem[] {
  if (typeof arr.toArray === 'function') {
    return arr.toArray();
  }
  const len = arr.length;
  const out = new Array<TItem>(len);
  for (let i = 0; i < len; i++) {
    out[i] = arr.getItem(i);
  }
  return out;
}

/**
 * Framework-agnostic high-performance controller for `@ns-experiment/widget-collection-view`.
 *
 * Works identically across Angular, Vue, React, XML, Solid, and raw `@ns-experiment/kernel`
 * (`Kernel`, `CommandProducer`, `CommandSink`, or `CommandRingBuffer`).
 */
export class CollectionViewController<TItem = Record<string, unknown>> {
  readonly nodeId: NodeId;
  private readonly producer: DynamicCommandTarget;
  private readonly flushFn: (() => void) | null;
  private readonly maxChunkBytes: number;
  private readonly maxChunkItems: number;
  private items: TItem[] = [];
  private templates: readonly CollectionTemplateDefinition[] = [];
  private readonly tapListeners = new Set<CollectionItemTapListener<TItem>>();
  private readonly actionListeners = new Set<CollectionItemActionListener<TItem>>();
  private readonly loadMoreListeners = new Set<CollectionLoadMoreListener>();
  private readonly scrollListeners = new Set<CollectionScrollListener>();
  private explicitScrollEventsEnabled: boolean | undefined;
  private nativeScrollEventsActive = false;
  private disconnectObservable: (() => void) | null = null;
  private destroyed = false;

  constructor(producer: DynamicCommandTarget, options: CollectionViewOptions<TItem> = {}) {
    this.producer = producer;
    const producerWithFlush = producer as DynamicCommandTarget & { flush?: () => unknown };
    this.flushFn =
      options.flushChunk ??
      (typeof producerWithFlush.flush === 'function'
        ? () => {
            producerWithFlush.flush!();
          }
        : null);
    this.maxChunkBytes = options.maxChunkBytes ?? DEFAULT_COLLECTION_CHUNK_MAX_BYTES;
    this.maxChunkItems = options.maxChunkItems ?? DEFAULT_COLLECTION_CHUNK_MAX_ITEMS;
    if (options.adoptExistingNode && options.nodeId !== undefined) {
      this.nodeId = (Number(options.nodeId) >>> 0) as NodeId;
    } else {
      this.nodeId = CollectionViewWidget.create(producer, options.nodeId);
    }

    activeControllers.set(Number(this.nodeId), this);

    if (options.templateKeyField !== undefined) {
      this.setTemplateKeyField(options.templateKeyField);
    }
    if (options.orientation !== undefined) {
      this.setOrientation(options.orientation);
    }
    if (options.spanCount !== undefined) {
      this.setSpanCount(options.spanCount);
    }
    if (options.colWidth !== undefined) {
      this.setColWidth(options.colWidth);
    }
    if (options.rowHeight !== undefined) {
      this.setRowHeight(options.rowHeight);
    }
    if (options.itemSpacing !== undefined) {
      this.setItemSpacing(options.itemSpacing);
    }
    if (options.loadMoreThreshold !== undefined) {
      this.setLoadMoreThreshold(options.loadMoreThreshold);
    }
    if (options.scrollThrottleMs !== undefined) {
      this.setScrollThrottleMs(options.scrollThrottleMs);
    }
    if (options.scrollEventsEnabled !== undefined) {
      this.setScrollEventsEnabled(options.scrollEventsEnabled);
    }
    if (options.backgroundColor !== undefined) {
      this.setBackgroundColor(options.backgroundColor);
    }
    if (options.recyclePoolSize !== undefined) {
      this.setRecyclePoolSize(options.recyclePoolSize);
    }
    if (options.contentInsetTop !== undefined) {
      this.setContentInsetTop(options.contentInsetTop);
    }
    if (options.contentInsetBottom !== undefined) {
      this.setContentInsetBottom(options.contentInsetBottom);
    }
    if (options.scrollLinks !== undefined) {
      this.setScrollLinks(options.scrollLinks);
    }
    if (options.templates !== undefined) {
      this.setTemplates(options.templates);
    }
    if (options.observableItems !== undefined) {
      this.connectObservableArray(options.observableItems);
    } else if (options.items !== undefined) {
      this.setItems(options.items);
    }
  }

  get itemCount(): number {
    return this.items.length;
  }

  get isDestroyed(): boolean {
    return this.destroyed;
  }

  getItems(): readonly TItem[] {
    return this.items;
  }

  getItem(index: number): TItem | undefined {
    return this.items[index];
  }

  getTemplates(): readonly CollectionTemplateDefinition[] {
    return this.templates;
  }

  private assertAlive(): void {
    if (this.destroyed) {
      throw new Error(`CollectionViewController(nodeId=${this.nodeId}) has been destroyed`);
    }
  }

  /* ============================================================================
   * Templates & Data Mutations (Full + Incremental Zero-Rebind Patches)
   * ============================================================================ */

  setTemplates(templates: readonly CollectionTemplateDefinition[] | CollectionTemplateMap): this {
    this.assertAlive();
    const normalized = normalizeCollectionTemplates(templates);
    this.templates = normalized;
    CollectionViewWidget.set(this.producer, this.nodeId, 'templatesJson', normalized);
    return this;
  }

  setItems(items: readonly TItem[]): this {
    this.assertAlive();
    const copy = items.slice();
    this.items = copy;
    if (copy.length === 0) {
      CollectionViewWidget.set(this.producer, this.nodeId, 'itemsJson', copy);
      return this;
    }
    const chunks = partitionItemChunks(copy, this.maxChunkBytes, this.maxChunkItems);
    CollectionViewWidget.set(this.producer, this.nodeId, 'itemsJson', chunks[0]!);
    if (chunks.length > 1) {
      this.flushFn?.();
      for (let i = 1; i < chunks.length; i++) {
        const patch: readonly CollectionPatchOp<TItem>[] = [{ op: 'append', items: chunks[i]! }];
        CollectionViewWidget.set(this.producer, this.nodeId, 'patchItemsJson', patch);
        if (i < chunks.length - 1) {
          this.flushFn?.();
        }
      }
    }
    return this;
  }

  appendItems(items: readonly TItem[]): this {
    this.assertAlive();
    if (items.length === 0) return this;
    const copy = items.slice();
    this.items.push(...copy);
    const chunks = partitionItemChunks(copy, this.maxChunkBytes, this.maxChunkItems);
    for (let i = 0; i < chunks.length; i++) {
      const patch: readonly CollectionPatchOp<TItem>[] = [{ op: 'append', items: chunks[i]! }];
      CollectionViewWidget.set(this.producer, this.nodeId, 'patchItemsJson', patch);
      if (i < chunks.length - 1) {
        this.flushFn?.();
      }
    }
    return this;
  }

  insertItems(index: number, items: readonly TItem[]): this {
    this.assertAlive();
    if (items.length === 0) return this;
    const clamped = Math.max(0, Math.min(Math.trunc(index), this.items.length));
    const copy = items.slice();
    this.items.splice(clamped, 0, ...copy);
    const patch: readonly CollectionPatchOp<TItem>[] =
      clamped === this.items.length - copy.length
        ? [{ op: 'append', items: copy }]
        : [{ op: 'insert', index: clamped, items: copy }];
    CollectionViewWidget.set(this.producer, this.nodeId, 'patchItemsJson', patch);
    return this;
  }

  removeItems(index: number, count = 1): this {
    this.assertAlive();
    const start = Math.trunc(index);
    const requested = Math.trunc(count);
    if (start < 0 || start >= this.items.length || requested <= 0) return this;
    const actual = Math.min(requested, this.items.length - start);
    this.items.splice(start, actual);
    const patch: readonly CollectionPatchOp<TItem>[] = [
      { op: 'remove', index: start, count: actual },
    ];
    CollectionViewWidget.set(this.producer, this.nodeId, 'patchItemsJson', patch);
    return this;
  }

  updateItem(index: number, item: TItem): this {
    this.assertAlive();
    const idx = Math.trunc(index);
    if (idx < 0 || idx >= this.items.length) return this;
    this.items[idx] = item;
    const patch: readonly CollectionPatchOp<TItem>[] = [{ op: 'update', index: idx, item }];
    CollectionViewWidget.set(this.producer, this.nodeId, 'patchItemsJson', patch);
    return this;
  }

  moveItem(fromIndex: number, toIndex: number): this {
    this.assertAlive();
    const from = Math.trunc(fromIndex);
    const to = Math.trunc(toIndex);
    if (
      from < 0 ||
      from >= this.items.length ||
      to < 0 ||
      to >= this.items.length ||
      from === to
    ) {
      return this;
    }
    const [moved] = this.items.splice(from, 1);
    this.items.splice(to, 0, moved as TItem);
    const patch: readonly CollectionPatchOp<TItem>[] = [{ op: 'move', from, to }];
    CollectionViewWidget.set(this.producer, this.nodeId, 'patchItemsJson', patch);
    return this;
  }

  /**
   * Applies an atomic batch of patch operations both to the local JS mirror and
   * in a single SAB UTF-8 slab `patchItemsJson` command to native `RecyclerView`.
   */
  batchPatches(patches: readonly CollectionPatchOp<TItem>[]): this {
    this.assertAlive();
    if (patches.length === 0) return this;
    const normalizedOps: CollectionPatchOp<TItem>[] = [];

    for (const op of patches) {
      switch (op.op) {
        case 'append': {
          if (op.items.length > 0) {
            const copy = op.items.slice();
            this.items.push(...copy);
            normalizedOps.push({ op: 'append', items: copy });
          }
          break;
        }
        case 'insert': {
          if (op.items.length > 0) {
            const idx = Math.max(0, Math.min(Math.trunc(op.index), this.items.length));
            const copy = op.items.slice();
            this.items.splice(idx, 0, ...copy);
            normalizedOps.push({ op: 'insert', index: idx, items: copy });
          }
          break;
        }
        case 'remove': {
          const idx = Math.trunc(op.index);
          const count = Math.trunc(op.count);
          if (idx >= 0 && idx < this.items.length && count > 0) {
            const actual = Math.min(count, this.items.length - idx);
            this.items.splice(idx, actual);
            normalizedOps.push({ op: 'remove', index: idx, count: actual });
          }
          break;
        }
        case 'update': {
          const idx = Math.trunc(op.index);
          if (idx < 0 || idx >= this.items.length) break;
          if ('item' in op) {
            this.items[idx] = op.item;
            normalizedOps.push({ op: 'update', index: idx, item: op.item });
          } else if (op.items.length > 0) {
            const count = Math.min(op.items.length, this.items.length - idx);
            const slice = op.items.slice(0, count);
            for (let k = 0; k < count; k++) {
              this.items[idx + k] = slice[k]!;
            }
            normalizedOps.push({ op: 'update', index: idx, items: slice });
          }
          break;
        }
        case 'move': {
          const from = Math.trunc(op.from);
          const to = Math.trunc(op.to);
          if (
            from >= 0 &&
            from < this.items.length &&
            to >= 0 &&
            to < this.items.length &&
            from !== to
          ) {
            const [moved] = this.items.splice(from, 1);
            this.items.splice(to, 0, moved as TItem);
            normalizedOps.push({ op: 'move', from, to });
          }
          break;
        }
        case 'replace': {
          const copy = op.items.slice();
          this.items = copy;
          normalizedOps.push({ op: 'replace', items: copy });
          break;
        }
      }
    }

    if (normalizedOps.length > 0) {
      CollectionViewWidget.set(this.producer, this.nodeId, 'patchItemsJson', normalizedOps);
    }
    return this;
  }

  /**
   * Connects an `ObservableArray<T>` (from `@ns-experiment/compat` or compatible implementation),
   * syncing its initial snapshot and auto-translating every `add`, `delete`, `update`, and `splice`
   * event into minimal native `patchItemsJson` (`notifyItemRange*`) operations!
   */
  connectObservableArray(array: ObservableArrayLike<TItem>): () => void {
    this.assertAlive();
    this.disconnectObservable?.();
    this.disconnectObservable = null;

    this.setItems(readObservableSnapshot(array));

    const onChange = (change: ObservableArrayChangeData<TItem>): void => {
      if (this.destroyed) return;
      const action = String(change.action);
      const index = Math.max(0, Math.trunc(change.index));
      const removedCount = Array.isArray(change.removed) ? change.removed.length : 0;
      const addedCount = Math.max(0, Math.trunc(change.addedCount ?? 0));

      if (action === 'add' && addedCount > 0) {
        const added: TItem[] = [];
        for (let i = 0; i < addedCount; i++) {
          added.push(array.getItem(index + i));
        }
        if (index === this.items.length) {
          this.appendItems(added);
        } else {
          this.insertItems(index, added);
        }
        return;
      }

      if (action === 'delete' && removedCount > 0) {
        this.removeItems(index, removedCount);
        return;
      }

      if (action === 'update') {
        if (addedCount === 1 && removedCount <= 1 && index < array.length) {
          this.updateItem(index, array.getItem(index));
        } else if (addedCount > 0) {
          const updated: TItem[] = [];
          for (let i = 0; i < addedCount; i++) {
            updated.push(array.getItem(index + i));
          }
          this.batchPatches([{ op: 'update', index, items: updated }]);
        }
        return;
      }

      if (action === 'splice') {
        if (removedCount === 0 && addedCount === 0) return;

        // 1-to-1 same-length replacement -> fast in-place update!
        if (removedCount > 0 && removedCount === addedCount) {
          if (addedCount === 1) {
            this.updateItem(index, array.getItem(index));
          } else {
            const updated: TItem[] = [];
            for (let i = 0; i < addedCount; i++) {
              updated.push(array.getItem(index + i));
            }
            this.batchPatches([{ op: 'update', index, items: updated }]);
          }
          return;
        }

        const ops: CollectionPatchOp<TItem>[] = [];
        if (removedCount > 0) {
          ops.push({ op: 'remove', index, count: removedCount });
        }
        if (addedCount > 0) {
          const added: TItem[] = [];
          for (let i = 0; i < addedCount; i++) {
            added.push(array.getItem(index + i));
          }
          if (removedCount === 0 && index === this.items.length) {
            ops.push({ op: 'append', items: added });
          } else {
            ops.push({ op: 'insert', index, items: added });
          }
        }
        if (ops.length > 0) {
          this.batchPatches(ops);
        }
        return;
      }

      // Fallback for unknown custom change actions: safe full resync
      this.setItems(readObservableSnapshot(array));
    };

    array.on('change', onChange);
    let disconnected = false;
    const disconnect = (): void => {
      if (disconnected) return;
      disconnected = true;
      array.off('change', onChange);
      if (this.disconnectObservable === disconnect) {
        this.disconnectObservable = null;
      }
    };
    this.disconnectObservable = disconnect;
    return disconnect;
  }

  /* ============================================================================
   * Layout & Configuration Mutators
   * ============================================================================ */

  setTemplateKeyField(field: string): this {
    this.assertAlive();
    CollectionViewWidget.set(this.producer, this.nodeId, 'templateKeyField', field);
    return this;
  }

  setOrientation(orientation: CollectionViewOrientationInput): this {
    this.assertAlive();
    CollectionViewWidget.set(
      this.producer,
      this.nodeId,
      'orientation',
      normalizeOrientation(orientation),
    );
    return this;
  }

  setSpanCount(spanCount: number): this {
    this.assertAlive();
    CollectionViewWidget.set(
      this.producer,
      this.nodeId,
      'spanCount',
      Math.max(0, Math.trunc(spanCount)),
    );
    return this;
  }

  setColWidth(colWidthDp: number): this {
    this.assertAlive();
    CollectionViewWidget.set(this.producer, this.nodeId, 'colWidth', Math.max(0, colWidthDp));
    return this;
  }

  setRowHeight(rowHeightDp: number): this {
    this.assertAlive();
    CollectionViewWidget.set(this.producer, this.nodeId, 'rowHeight', Math.max(0, rowHeightDp));
    return this;
  }

  setItemSpacing(spacingDp: number): this {
    this.assertAlive();
    CollectionViewWidget.set(this.producer, this.nodeId, 'itemSpacing', Math.max(0, spacingDp));
    return this;
  }

  setLoadMoreThreshold(threshold: number): this {
    this.assertAlive();
    CollectionViewWidget.set(
      this.producer,
      this.nodeId,
      'loadMoreThreshold',
      Math.max(0, Math.trunc(threshold)),
    );
    return this;
  }

  setScrollEventsEnabled(enabled: boolean): this {
    this.assertAlive();
    this.explicitScrollEventsEnabled = enabled;
    this.syncScrollEventsProp(enabled);
    return this;
  }

  setScrollThrottleMs(ms: number): this {
    this.assertAlive();
    CollectionViewWidget.set(
      this.producer,
      this.nodeId,
      'scrollThrottleMs',
      Math.max(0, Math.trunc(ms)),
    );
    return this;
  }

  setBackgroundColor(color: number | string): this {
    this.assertAlive();
    CollectionViewWidget.set(this.producer, this.nodeId, 'backgroundColor', color);
    return this;
  }

  setRecyclePoolSize(size: number): this {
    this.assertAlive();
    CollectionViewWidget.set(
      this.producer,
      this.nodeId,
      'recyclePoolSize',
      Math.max(2, Math.trunc(size)),
    );
    return this;
  }

  setContentInsetTop(dp: number): this {
    this.assertAlive();
    CollectionViewWidget.set(
      this.producer,
      this.nodeId,
      'contentInsetTop',
      Number.isFinite(dp) ? Math.max(0, dp) : 0,
    );
    return this;
  }

  setContentInsetBottom(dp: number): this {
    this.assertAlive();
    CollectionViewWidget.set(
      this.producer,
      this.nodeId,
      'contentInsetBottom',
      Number.isFinite(dp) ? Math.max(0, dp) : 0,
    );
    return this;
  }

  setScrollLinks(links: readonly CollectionScrollLinkBinding[]): this {
    this.assertAlive();
    CollectionViewWidget.set(this.producer, this.nodeId, 'scrollLinkedJson', links);
    return this;
  }

  scrollToIndex(index: number, animated = false): this {
    this.assertAlive();
    scrollCollectionViewToIndex(this.producer, this.nodeId, index, animated);
    return this;
  }

  /* ============================================================================
   * Native Event Subscriptions & Dispatch
   * ============================================================================ */

  onItemTap(listener: CollectionItemTapListener<TItem>): () => void {
    this.tapListeners.add(listener);
    return () => {
      this.tapListeners.delete(listener);
    };
  }

  onItemAction(listener: CollectionItemActionListener<TItem>): () => void {
    this.actionListeners.add(listener);
    return () => {
      this.actionListeners.delete(listener);
    };
  }

  onLoadMore(listener: CollectionLoadMoreListener): () => void {
    this.loadMoreListeners.add(listener);
    return () => {
      this.loadMoreListeners.delete(listener);
    };
  }

  onScroll(listener: CollectionScrollListener): () => void {
    this.scrollListeners.add(listener);
    if (this.explicitScrollEventsEnabled === undefined && !this.nativeScrollEventsActive) {
      this.syncScrollEventsProp(true);
    }
    return () => {
      this.scrollListeners.delete(listener);
      if (
        this.explicitScrollEventsEnabled === undefined &&
        this.scrollListeners.size === 0 &&
        this.nativeScrollEventsActive &&
        !this.destroyed
      ) {
        this.syncScrollEventsProp(false);
      }
    };
  }

  private syncScrollEventsProp(enabled: boolean): void {
    if (this.nativeScrollEventsActive === enabled) return;
    this.nativeScrollEventsActive = enabled;
    CollectionViewWidget.set(this.producer, this.nodeId, 'scrollEventsEnabled', enabled);
  }

  /**
   * Handles an incoming native UI event emitted by `NsAndroidRuntime.emitNodeValueEvent`
   * (`"itemTap"`, `"loadMoreItems"`, `"scroll"`).
   */
  handleNativeEvent(eventName: string, rawValue = ''): boolean {
    if (this.destroyed) return false;
    switch (eventName) {
      case 'itemTap': {
        const index = parseItemTapPayload(rawValue);
        if (index < 0) return false;
        const payload: CollectionItemTapEvent<TItem> = {
          nodeId: this.nodeId,
          index,
          item: this.items[index],
        };
        for (const fn of this.tapListeners) {
          fn(payload);
        }
        return true;
      }

      case 'itemAction': {
        const parsed = parseItemActionPayload(rawValue);
        if (parsed.index < 0) return false;
        const payload: CollectionItemActionEvent<TItem> = {
          nodeId: this.nodeId,
          index: parsed.index,
          action: parsed.action,
          item: this.items[parsed.index],
        };
        for (const fn of this.actionListeners) {
          fn(payload);
        }
        return true;
      }

      case 'loadMoreItems': {
        const itemCount = parseLoadMorePayload(rawValue, this.items.length);
        const payload: CollectionLoadMoreEvent = {
          nodeId: this.nodeId,
          itemCount,
        };
        for (const fn of this.loadMoreListeners) {
          fn(payload);
        }
        return true;
      }

      case 'scroll': {
        const metrics = parseScrollPayload(rawValue);
        const payload: CollectionScrollEvent = {
          nodeId: this.nodeId,
          ...metrics,
        };
        for (const fn of this.scrollListeners) {
          fn(payload);
        }
        return true;
      }

      default:
        return false;
    }
  }

  /* ============================================================================
   * Cleanup
   * ============================================================================ */

  destroy(destroyNativeNode = false): void {
    if (this.destroyed) return;
    this.destroyed = true;
    this.disconnectObservable?.();
    this.disconnectObservable = null;
    this.tapListeners.clear();
    this.actionListeners.clear();
    this.loadMoreListeners.clear();
    this.scrollListeners.clear();
    activeControllers.delete(Number(this.nodeId));
    if (destroyNativeNode && 'destroyNode' in this.producer && typeof this.producer.destroyNode === 'function') {
      this.producer.destroyNode(this.nodeId);
    }
  }
}
