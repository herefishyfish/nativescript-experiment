import {
  getActiveWireRegistry,
  syncWireRegistry,
  type CommandRingBuffer,
} from '@ns-experiment/kernel';
import {
  getActiveStandardSabSession,
  ObservableArray,
  View,
  type CompatKernelHost,
  type StandardSabSession,
} from '@ns-experiment/compat';
import {
  CollectionViewController,
  type CollectionItemActionEvent,
  type CollectionItemTapEvent,
  type CollectionLoadMoreEvent,
  type CollectionPatchOp,
  type CollectionScrollEvent,
  type CollectionTemplateDefinition,
  type CollectionTemplateMap,
  type CollectionViewOrientationInput,
} from '@ns-experiment/widget-collection-view';

const sabDynamicTargets = new WeakMap<StandardSabSession, CommandRingBuffer>();

function getSabDynamicTarget(session: StandardSabSession): CommandRingBuffer {
  let target = sabDynamicTargets.get(session);
  if (target !== undefined) {
    return target;
  }
  const adapter = {
    push(
      opcode: number,
      nodeId: number,
      arg0 = 0,
      arg1 = 0,
      propId = 0,
      flags = 0,
    ): boolean {
      let ok = session.ring.push(opcode, nodeId, arg0, arg1, propId, flags);
      if (!ok) {
        session.flush();
        ok = session.ring.push(opcode, nodeId, arg0, arg1, propId, flags);
      }
      session.scheduleFlush();
      return ok;
    },
    pushString(
      opcode: number,
      nodeId: number,
      propId: number,
      value: string,
      extraFlags = 0,
    ): boolean {
      let ok = session.ring.pushString(opcode, nodeId, propId, value, extraFlags);
      if (!ok) {
        session.flush();
        ok = session.ring.pushString(opcode, nodeId, propId, value, extraFlags);
      }
      session.scheduleFlush();
      return ok;
    },
  } as unknown as CommandRingBuffer;
  sabDynamicTargets.set(session, adapter);
  return adapter;
}

export interface NsCollectionItemTapEventData<TItem = Record<string, unknown>> {
  eventName: 'itemTap';
  object: NsCollectionView<TItem>;
  index: number;
  item: TItem | undefined;
}

export interface NsCollectionItemActionEventData<TItem = Record<string, unknown>> {
  eventName: 'itemAction';
  object: NsCollectionView<TItem>;
  index: number;
  action: string;
  item: TItem | undefined;
}

export interface NsCollectionLoadMoreEventData<TItem = Record<string, unknown>> {
  eventName: 'loadMoreItems';
  object: NsCollectionView<TItem>;
  itemCount: number;
}

export interface NsCollectionScrollEventData<TItem = Record<string, unknown>> {
  eventName: 'scroll';
  object: NsCollectionView<TItem>;
  offsetX: number;
  offsetY: number;
  firstVisible: number;
  lastVisible: number;
}

/**
 * First-class NativeScript compat `View` wrapper around `@ns-experiment/widget-collection-view`
 * (`"ns/CollectionView"`).
 *
 * Compiles declarative templates ONCE in Kotlin (`NsCollectionViewTemplates`) and binds recycled
 * `RecyclerView.ViewHolder`s directly from an in-memory native item store with **0 JS/JNI calls
 * per scroll frame**.
 */
export class NsCollectionView<TItem = Record<string, unknown>> extends View {
  static readonly itemTapEvent = 'itemTap';
  static readonly itemActionEvent = 'itemAction';
  static readonly loadMoreItemsEvent = 'loadMoreItems';
  static readonly scrollEvent = 'scroll';

  private _controller: CollectionViewController<TItem> | null = null;
  private _templates: readonly CollectionTemplateDefinition[] | CollectionTemplateMap | undefined;
  private _items: readonly TItem[] | ObservableArray<TItem> | undefined;
  private _templateKeyField = '_template';
  private _orientation: CollectionViewOrientationInput = 'vertical';
  private _spanCount: number | undefined;
  private _colWidth: number | undefined;
  private _rowHeight: number | undefined;
  private _itemSpacing: number | undefined;
  private _loadMoreThreshold = 4;
  private _recyclePoolSize: number | undefined;
  private _collectionBgColor: number | string | undefined;

  get controller(): CollectionViewController<TItem> | null {
    return this._controller;
  }

  get templates(): readonly CollectionTemplateDefinition[] | CollectionTemplateMap | undefined {
    return this._templates;
  }

  set templates(value: readonly CollectionTemplateDefinition[] | CollectionTemplateMap | undefined) {
    this._templates = value;
    if (this._controller && value !== undefined) {
      this._controller.setTemplates(value);
    }
  }

  get items(): readonly TItem[] | ObservableArray<TItem> | undefined {
    return this._items;
  }

  set items(value: readonly TItem[] | ObservableArray<TItem> | undefined) {
    this._items = value;
    if (!this._controller) return;
    if (value instanceof ObservableArray) {
      this._controller.connectObservableArray(value as any);
    } else if (Array.isArray(value)) {
      this._controller.setItems(value);
    } else {
      this._controller.setItems([]);
    }
  }

  get templateKeyField(): string {
    return this._templateKeyField;
  }

  set templateKeyField(value: string) {
    this._templateKeyField = String(value || '_template');
    if (this._controller) {
      this._controller.setTemplateKeyField(this._templateKeyField);
    }
  }

  get orientation(): CollectionViewOrientationInput {
    return this._orientation;
  }

  set orientation(value: CollectionViewOrientationInput) {
    this._orientation = value;
    if (this._controller) {
      this._controller.setOrientation(value);
    }
  }

  get spanCount(): number | undefined {
    return this._spanCount;
  }

  set spanCount(value: number | undefined) {
    const n = value !== undefined && value !== null ? Number(value) : undefined;
    this._spanCount = n !== undefined && Number.isFinite(n) && n > 0 ? Math.trunc(n) : undefined;
    if (this._controller && this._spanCount !== undefined) {
      this._controller.setSpanCount(this._spanCount);
    }
  }

  get colWidth(): number | undefined {
    return this._colWidth;
  }

  set colWidth(value: number | string | undefined) {
    const n = typeof value === 'number' ? value : typeof value === 'string' ? Number.parseFloat(value) : NaN;
    this._colWidth = Number.isFinite(n) && n > 0 ? n : undefined;
    if (this._controller && this._colWidth !== undefined) {
      this._controller.setColWidth(this._colWidth);
    }
  }

  get rowHeight(): number | undefined {
    return this._rowHeight;
  }

  set rowHeight(value: number | string | undefined) {
    const n = typeof value === 'number' ? value : typeof value === 'string' ? Number.parseFloat(value) : NaN;
    this._rowHeight = Number.isFinite(n) && n > 0 ? n : undefined;
    if (this._controller && this._rowHeight !== undefined) {
      this._controller.setRowHeight(this._rowHeight);
    }
  }

  get itemSpacing(): number | undefined {
    return this._itemSpacing;
  }

  set itemSpacing(value: number | string | undefined) {
    const n = typeof value === 'number' ? value : typeof value === 'string' ? Number.parseFloat(value) : NaN;
    this._itemSpacing = Number.isFinite(n) && n >= 0 ? n : undefined;
    if (this._controller && this._itemSpacing !== undefined) {
      this._controller.setItemSpacing(this._itemSpacing);
    }
  }

  get loadMoreThreshold(): number {
    return this._loadMoreThreshold;
  }

  set loadMoreThreshold(value: number | string) {
    const n = Number(value);
    this._loadMoreThreshold = Number.isFinite(n) && n >= 0 ? Math.trunc(n) : 4;
    if (this._controller) {
      this._controller.setLoadMoreThreshold(this._loadMoreThreshold);
    }
  }

  get recyclePoolSize(): number | undefined {
    return this._recyclePoolSize;
  }

  set recyclePoolSize(value: number | string | undefined) {
    const n = Number(value);
    this._recyclePoolSize = Number.isFinite(n) && n >= 2 ? Math.trunc(n) : undefined;
    if (this._controller && this._recyclePoolSize !== undefined) {
      this._controller.setRecyclePoolSize(this._recyclePoolSize);
    }
  }

  setCollectionBackgroundColor(color: number | string): void {
    this._collectionBgColor = color;
    if (this._controller) {
      this._controller.setBackgroundColor(color);
    }
  }

  setTemplates(templates: readonly CollectionTemplateDefinition[] | CollectionTemplateMap): void {
    this.templates = templates;
  }

  setItems(items: readonly TItem[]): void {
    this._items = items;
    if (this._controller) {
      this._controller.setItems(items);
    }
  }

  appendItems(items: readonly TItem[]): void {
    if (items.length === 0) return;
    if (this._controller) {
      this._controller.appendItems(items);
      this._items = this._controller.getItems();
    } else if (Array.isArray(this._items)) {
      this._items = [...this._items, ...items];
    } else {
      this._items = items.slice();
    }
  }

  updateItem(index: number, item: TItem): void {
    if (this._controller) {
      this._controller.updateItem(index, item);
      this._items = this._controller.getItems();
    } else if (Array.isArray(this._items) && index >= 0 && index < this._items.length) {
      const next = this._items.slice();
      next[index] = item;
      this._items = next;
    }
  }

  batchPatches(ops: readonly CollectionPatchOp<TItem>[]): void {
    if (this._controller) {
      this._controller.batchPatches(ops);
      this._items = this._controller.getItems();
    }
  }

  scrollToIndex(index: number, animated = true): void {
    this._controller?.scrollToIndex(index, animated);
  }

  override _setupUI(context?: CompatKernelHost<any> | null, atIndex?: number): void {
    const host = context ?? this.parent?.kernelHost ?? this.kernelHost ?? null;
    const sabSession =
      host === null ? (this.parent?._sabSession ?? getActiveStandardSabSession()) : null;

    let beganDynamicBatch = false;
    if (sabSession !== null && this._sabNodeId === 0) {
      if (getActiveWireRegistry() === null) {
        syncWireRegistry();
      }
      sabSession.beginBatch();
      beganDynamicBatch = true;
      const nodeId = sabSession.allocateNodeId();
      this._sabSession = sabSession;
      this._sabNodeId = nodeId;
      this._sabHosted = false;
      this._hasNativeView = true;

      const isObs = this._items instanceof ObservableArray;
      const ctrl = new CollectionViewController<TItem>(getSabDynamicTarget(sabSession), {
        nodeId,
        templateKeyField: this._templateKeyField,
        orientation: this._orientation,
        spanCount: this._spanCount,
        colWidth: this._colWidth,
        rowHeight: this._rowHeight,
        itemSpacing: this._itemSpacing,
        loadMoreThreshold: this._loadMoreThreshold,
        recyclePoolSize: this._recyclePoolSize,
        backgroundColor: this._collectionBgColor,
        templates: this._templates,
        ...(isObs
          ? { observableItems: this._items as any }
          : Array.isArray(this._items)
            ? { items: this._items }
            : {}),
      });

      ctrl.onItemTap((ev: CollectionItemTapEvent<TItem>) => {
        this.notify({
          eventName: NsCollectionView.itemTapEvent,
          object: this,
          index: ev.index,
          item: ev.item,
        } as NsCollectionItemTapEventData<TItem>);
      });

      ctrl.onItemAction((ev: CollectionItemActionEvent<TItem>) => {
        this.notify({
          eventName: NsCollectionView.itemActionEvent,
          object: this,
          index: ev.index,
          action: ev.action,
          item: ev.item,
        } as NsCollectionItemActionEventData<TItem>);
      });

      ctrl.onLoadMore((ev: CollectionLoadMoreEvent) => {
        this.notify({
          eventName: NsCollectionView.loadMoreItemsEvent,
          object: this,
          itemCount: ev.itemCount,
        } as NsCollectionLoadMoreEventData<TItem>);
      });

      if (this.hasListeners(NsCollectionView.scrollEvent)) {
        ctrl.onScroll((ev: CollectionScrollEvent) => {
          this.notify({
            eventName: NsCollectionView.scrollEvent,
            object: this,
            offsetX: ev.offsetX,
            offsetY: ev.offsetY,
            firstVisible: ev.firstVisible,
            lastVisible: ev.lastVisible,
          } as NsCollectionScrollEventData<TItem>);
        });
      }

      this._controller = ctrl;
    }

    try {
      super._setupUI(context, atIndex);
    } finally {
      if (beganDynamicBatch && sabSession !== null) {
        sabSession.endBatch(false);
      }
    }
  }

  protected override _syncSabOwnProps(session: StandardSabSession, nodeId: number): void {
    super._syncSabOwnProps(session, nodeId);
    if (!this._sabHosted) {
      session.registerEventTarget(nodeId, this);
    }
  }

  override _onSabUiEvent(eventName: string, value?: string): void {
    if (this._controller && this._controller.handleNativeEvent(eventName, value ?? '')) {
      return;
    }
    super._onSabUiEvent(eventName, value);
  }

  override _tearDownUI(force?: boolean): void {
    if (this._controller) {
      this._controller.destroy(false);
      this._controller = null;
    }
    super._tearDownUI(force);
  }
}
