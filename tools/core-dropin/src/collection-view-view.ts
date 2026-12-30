import {
  getActiveWireRegistry,
  syncWireRegistry,
  type CommandRingBuffer,
} from '@ns-experiment/kernel';
import {
  BACKEND_MASON,
  backgroundColorProperty,
  bottomProperty,
  flexGrowProperty,
  flexShrinkProperty,
  getActiveStandardSabSession,
  heightProperty,
  leftProperty,
  marginBottomProperty,
  marginLeftProperty,
  marginRightProperty,
  marginTopProperty,
  minHeightProperty,
  minWidthProperty,
  ObservableArray,
  positionProperty,
  rightProperty,
  topProperty,
  View,
  visibilityProperty,
  widthProperty,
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
  type CollectionScrollLinkBinding,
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
  private _contentInsetTop: number | undefined;
  private _contentInsetBottom: number | undefined;
  private _scrollEventsEnabled: boolean | undefined;
  private _scrollThrottleMs: number | undefined;
  private _scrollLinks: readonly CollectionScrollLinkBinding[] | undefined;
  private _collectionBgColor: number | string | undefined;
  private _scrollWired = false;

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

  get contentInsetTop(): number | undefined {
    return this._contentInsetTop;
  }

  set contentInsetTop(value: number | string | undefined) {
    const n = typeof value === 'number' ? value : typeof value === 'string' ? Number.parseFloat(value) : NaN;
    this._contentInsetTop = Number.isFinite(n) && n >= 0 ? n : undefined;
    if (this._controller && this._contentInsetTop !== undefined) {
      this._controller.setContentInsetTop(this._contentInsetTop);
    }
  }

  get contentInsetBottom(): number | undefined {
    return this._contentInsetBottom;
  }

  set contentInsetBottom(value: number | string | undefined) {
    const n = typeof value === 'number' ? value : typeof value === 'string' ? Number.parseFloat(value) : NaN;
    this._contentInsetBottom = Number.isFinite(n) && n >= 0 ? n : undefined;
    if (this._controller && this._contentInsetBottom !== undefined) {
      this._controller.setContentInsetBottom(this._contentInsetBottom);
    }
  }

  get scrollEventsEnabled(): boolean | undefined {
    return this._scrollEventsEnabled;
  }

  set scrollEventsEnabled(value: boolean | string | undefined) {
    const bool = value === undefined ? undefined : value === true || value === 'true';
    this._scrollEventsEnabled = bool;
    if (this._controller && bool !== undefined) {
      this._controller.setScrollEventsEnabled(bool);
    }
  }

  get scrollThrottleMs(): number | undefined {
    return this._scrollThrottleMs;
  }

  set scrollThrottleMs(value: number | string | undefined) {
    const n = Number(value);
    this._scrollThrottleMs = Number.isFinite(n) && n >= 0 ? Math.trunc(n) : undefined;
    if (this._controller && this._scrollThrottleMs !== undefined) {
      this._controller.setScrollThrottleMs(this._scrollThrottleMs);
    }
  }

  get scrollLinks(): readonly CollectionScrollLinkBinding[] | undefined {
    return this._scrollLinks;
  }

  set scrollLinks(value: readonly CollectionScrollLinkBinding[] | undefined) {
    this._scrollLinks = value;
    if (this._controller && value !== undefined) {
      this._controller.setScrollLinks(value);
    }
  }

  setCollectionBackgroundColor(color: number | string): void {
    this._collectionBgColor = color;
    if (this._controller) {
      this._controller.setBackgroundColor(color);
    }
  }

  [backgroundColorProperty.setNative](value: unknown): void {
    if (value === undefined || value === null) {
      return;
    }
    const colorVal =
      typeof value === 'object' && value !== null && 'argb' in value
        ? Number((value as { argb: number }).argb)
        : typeof value === 'object' && value !== null && 'hex' in value
          ? String((value as { hex: string }).hex)
          : typeof value === 'number' || typeof value === 'string'
            ? value
            : undefined;
    if (colorVal !== undefined) {
      this.setCollectionBackgroundColor(colorVal);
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

  private _wireScrollEventIfNeeded(): void {
    if (this._scrollWired || !this._controller) {
      return;
    }
    if (this.hasListeners(NsCollectionView.scrollEvent)) {
      this._scrollWired = true;
      this._controller.onScroll((ev: CollectionScrollEvent) => {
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
  }

  private _ensureSabController(sabSession: StandardSabSession): boolean {
    if (this._sabNodeId !== 0 && this._controller !== null) {
      return false;
    }
    if (getActiveWireRegistry() === null) {
      syncWireRegistry();
    }
    sabSession.beginBatch();
    const nodeId = sabSession.allocateNodeId();
    this._sabSession = sabSession;
    this._sabNodeId = nodeId;
    this._sabHosted = false;
    this._hasNativeView = true;
    this._scrollWired = false;
    sabSession.registerEventTarget(nodeId, this);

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
      contentInsetTop: this._contentInsetTop,
      contentInsetBottom: this._contentInsetBottom,
      scrollEventsEnabled: this._scrollEventsEnabled,
      scrollThrottleMs: this._scrollThrottleMs,
      scrollLinks: this._scrollLinks,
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

    this._controller = ctrl;
    this._wireScrollEventIfNeeded();
    return true;
  }

  override addEventListener(arg: any, callback: any, thisArg?: any, once?: boolean): void {
    super.addEventListener(arg, callback, thisArg, once);
    if (arg === NsCollectionView.scrollEvent || (typeof arg === 'string' && arg.includes('scroll'))) {
      this._wireScrollEventIfNeeded();
    }
  }

  override createNativeView(): unknown {
    if (this.kernelHost === null) {
      const sabSession = this.parent?._sabSession ?? getActiveStandardSabSession();
      if (sabSession !== null) {
        const began = this._ensureSabController(sabSession);
        try {
          if (this._sabNodeId !== 0) {
            const rv = sabSession.materializeNativeView(this._sabNodeId);
            if (rv !== undefined) {
              return rv;
            }
          }
        } finally {
          if (began) {
            sabSession.endBatch(false);
          }
        }
      }
    }
    return super.createNativeView();
  }

  override _setupUI(context?: CompatKernelHost<any> | null, atIndex?: number): void {
    const host = context ?? this.parent?.kernelHost ?? this.kernelHost ?? null;
    const sabSession =
      host === null ? (this.parent?._sabSession ?? getActiveStandardSabSession()) : null;

    let beganDynamicBatch = false;
    if (sabSession !== null && this._sabNodeId === 0) {
      beganDynamicBatch = this._ensureSabController(sabSession);
    }

    try {
      super._setupUI(context, atIndex);
    } finally {
      if (beganDynamicBatch && sabSession !== null) {
        sabSession.endBatch(false);
      }
    }
  }

  private _hasMasonAncestor(): boolean {
    let cur: any = this.parent;
    while (cur) {
      if (cur._sabBackendId === BACKEND_MASON) {
        return true;
      }
      if (cur.typeName !== 'ProxyViewContainer' && cur.nativeViewProtected !== undefined) {
        return false;
      }
      cur = cur.parent;
    }
    return false;
  }

  private _syncExternalMasonLayout(): void {
    if (this._sabNodeId === 0 || this._sabSession === null || !this._hasMasonAncestor()) {
      return;
    }
    const rv = this.nativeViewProtected as any;
    if (!rv) return;
    const g = globalThis as Record<string, any>;
    const density =
      Number(g.android?.content?.res?.Resources?.getSystem?.()?.getDisplayMetrics?.()?.density) || 1;

    const toLpDim = (raw: unknown): number => {
      if (raw === undefined || raw === null || raw === 'auto' || raw === '') return -2; // WRAP_CONTENT
      if (typeof raw === 'number' && Number.isFinite(raw)) return Math.max(0, Math.round(raw * density));
      if (typeof raw === 'object' && 'unit' in (raw as object) && 'value' in (raw as object)) {
        const u = raw as { unit: string; value: number };
        if (u.unit === '%') return u.value >= 0.99 ? -1 : -2;
        return Math.max(0, Math.round(u.value * density));
      }
      const s = String(raw).trim().toLowerCase();
      if (s === '100%') return -1; // MATCH_PARENT
      if (s === 'auto' || s === '') return -2;
      const n = Number.parseFloat(s);
      return Number.isFinite(n) ? Math.max(0, Math.round(n * density)) : -2;
    };

    const toPx = (raw: unknown): number => {
      if (typeof raw === 'number' && Number.isFinite(raw)) return Math.round(raw * density);
      if (raw && typeof raw === 'object' && 'value' in (raw as object)) {
        return Math.round(Number((raw as { value: number }).value) * density);
      }
      const n = Number.parseFloat(String(raw ?? ''));
      return Number.isFinite(n) ? Math.round(n * density) : 0;
    };

    const wLp = widthProperty.isSet(this) ? toLpDim(this.width) : -1;
    const hLp = heightProperty.isSet(this) ? toLpDim(this.height) : -2;

    const MarginLpCtor = g.android?.view?.ViewGroup?.MarginLayoutParams;
    let lp = rv.getLayoutParams?.();
    if (!lp || (MarginLpCtor && !(lp instanceof MarginLpCtor))) {
      if (typeof MarginLpCtor === 'function') {
        lp = new MarginLpCtor(wLp, hLp);
      }
    }
    if (lp) {
      lp.width = wLp;
      lp.height = hLp;
      if (marginLeftProperty.isSet(this) && 'leftMargin' in lp) lp.leftMargin = toPx(this.marginLeft);
      if (marginTopProperty.isSet(this) && 'topMargin' in lp) lp.topMargin = toPx(this.marginTop);
      if (marginRightProperty.isSet(this) && 'rightMargin' in lp) lp.rightMargin = toPx(this.marginRight);
      if (marginBottomProperty.isSet(this) && 'bottomMargin' in lp) lp.bottomMargin = toPx(this.marginBottom);
      rv.setLayoutParams?.(lp);
    }

    if (minWidthProperty.isSet(this)) {
      rv.setMinimumWidth?.(Math.max(0, toPx(this.minWidth)));
    }
    if (minHeightProperty.isSet(this)) {
      rv.setMinimumHeight?.(Math.max(0, toPx(this.minHeight)));
    }
    if (visibilityProperty.isSet(this)) {
      const vis = String(this.visibility ?? 'visible').trim().toLowerCase();
      rv.setVisibility?.(vis === 'hidden' ? 4 : vis === 'collapse' || vis === 'collapsed' ? 8 : 0);
    }

    const exp = g.org?.nativescript?.experiment;
    const MetaCtor = exp?.NsDynamicLayoutMeta;
    const DynBackend = exp?.NsDynamicWidgetBackend;
    const tagKey = DynBackend?.TAG_KEY_DYNAMIC_LAYOUT_META;
    if (typeof MetaCtor === 'function' && typeof tagKey === 'number' && typeof rv.getTag === 'function') {
      let meta = rv.getTag(tagKey);
      if (!meta) {
        meta = new MetaCtor();
        rv.setTag(tagKey, meta);
      }
      const vSelf = this as unknown as Record<string, unknown>;
      const isAbs = positionProperty.isSet(this) && (vSelf['position'] === 'absolute' || vSelf['position'] === 'fixed');
      meta.positionAbsolute = isAbs;
      meta.insetLeftPx = leftProperty.isSet(this) ? toPx(this.left) : -2147483648;
      meta.insetTopPx = topProperty.isSet(this) ? toPx(this.top) : -2147483648;
      meta.insetRightPx = rightProperty.isSet(this) ? toPx(vSelf['right']) : -2147483648;
      meta.insetBottomPx = bottomProperty.isSet(this) ? toPx(vSelf['bottom']) : -2147483648;
      const hasFlex = flexGrowProperty.isSet(this) || flexShrinkProperty.isSet(this);
      meta.hasFlexItem = hasFlex;
      if (hasFlex) {
        meta.flexGrow = flexGrowProperty.isSet(this) ? Number(this.flexGrow) || 0 : 0;
        meta.flexShrink = flexShrinkProperty.isSet(this) ? Number(this.flexShrink) : 1;
      }
      meta.version = ((Number(meta.version) || 0) + 1) | 0;
    }

    rv.requestLayout?.();
  }

  override _onMasonStylePropChanged = (): void => {
    this._syncExternalMasonLayout();
  };

  protected override _syncSabOwnProps(session: StandardSabSession, nodeId: number): void {
    super._syncSabOwnProps(session, nodeId);
    if (!this._sabHosted) {
      session.registerEventTarget(nodeId, this);
    }
    this._syncExternalMasonLayout();
  }

  override _onSabUiEvent(eventName: string, value?: string): void {
    if (this._controller && this._controller.handleNativeEvent(eventName, value ?? '')) {
      return;
    }
    super._onSabUiEvent(eventName, value);
  }

  override _tearDownUI(force?: boolean): void {
    this._scrollWired = false;
    if (this._controller) {
      this._controller.destroy(false);
      this._controller = null;
    }
    super._tearDownUI(force);
  }
}
