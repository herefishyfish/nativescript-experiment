import type { KeyedTemplate } from '../../builder/builder.js';
import {
  Observable,
  ObservableArray,
  type EventData,
  type EventHandler,
} from '../../observable.js';
import { CssProperty, Property, booleanConverter } from '../../properties.js';
import { View, ViewBase, type LengthValue } from '../../view.js';
import { addWeakEventListener, removeWeakEventListener } from '../../weak-event-listener.js';
import { getAndroidGlobals } from '../shared.js';
import {
  asAndroidListViewNative,
  disposeAndroidListViewAdapter,
  getAndroidRowView,
  initAndroidListViewAdapter,
  notifyAndroidAdapter,
  syncAndroidViewTypeCount,
  syncRowChildToWrapper,
} from './android-row.js';
import {
  addListViewPadding,
  ensureAndroidStickyHeader,
  teardownAndroidStickyHeader,
  updateStickyHeader,
} from './android-sticky-header.js';
import {
  estimateItemHeight,
  getViewportHeight,
  layoutItemView,
  refreshHeadlessListView,
} from './headless-refresh.js';
import {
  getListViewParseMultipleTemplates,
  getListViewParseTemplate,
  type AndroidListViewAdapter,
  type AndroidNativeView,
  type AndroidViewGroup,
  type ItemEventData,
  type ItemsSource,
  type ListViewHost,
  type ListViewItemIdGenerator,
  type ListViewItemsSource,
  type ListViewTemplateSelectorFn,
} from './types.js';

export const listViewItemsProperty = new Property<ListView, ListViewItemsSource>({
  name: 'items',
  defaultValue: undefined,
  valueChanged(target, oldValue, newValue) {
    target._onItemsPropertyChanged(oldValue, newValue);
  },
});

export const itemTemplateProperty = new Property<ListView, string | (() => View) | undefined>({
  name: 'itemTemplate',
  defaultValue: undefined,
  valueChanged(target) {
    target._onTemplatePropertyChanged();
  },
});

export const itemTemplatesProperty = new Property<ListView, string | KeyedTemplate[] | undefined>({
  name: 'itemTemplates',
  defaultValue: undefined,
  valueConverter: function (this: ListView, value: string): KeyedTemplate[] {
    const parseMultiple = getListViewParseMultipleTemplates();
    if (typeof value === 'string' && parseMultiple) {
      return parseMultiple(value, this);
    }
    return [];
  },
  valueChanged(target, _oldVal, newVal) {
    target._updateItemTemplates(newVal);
  },
});

export const rowHeightProperty = new Property<ListView, LengthValue>({
  name: 'rowHeight',
  defaultValue: 'auto',
  affectsLayout: true,
});

export const separatorColorProperty = new CssProperty<ListView, string | number | undefined>({
  name: 'separatorColor',
  cssName: 'separator-color',
  defaultValue: undefined,
});

export const sectionedProperty = new Property<ListView, boolean>({
  name: 'sectioned',
  defaultValue: false,
  valueConverter: booleanConverter,
});

export const stickyHeaderProperty = new Property<ListView, boolean>({
  name: 'stickyHeader',
  defaultValue: false,
  valueConverter: booleanConverter,
});

export const stickyHeaderTemplateProperty = new Property<
  ListView,
  string | (() => View) | undefined
>({
  name: 'stickyHeaderTemplate',
  defaultValue: undefined,
});

export const stickyHeaderHeightProperty = new Property<ListView, LengthValue>({
  name: 'stickyHeaderHeight',
  defaultValue: 'auto',
});

export class ListView extends View implements ListViewHost {
  static readonly itemLoadingEvent = 'itemLoading';
  static readonly itemTapEvent = 'itemTap';
  static readonly loadMoreItemsEvent = 'loadMoreItems';
  static readonly knownFunctions = ['itemTemplateSelector', 'itemIdGenerator'];

  declare items: ListViewItemsSource;
  declare itemTemplate: string | (() => View) | undefined;
  declare itemTemplates: string | KeyedTemplate[] | undefined;
  declare rowHeight: LengthValue;
  declare separatorColor: string | number | undefined;
  declare sectioned: boolean;
  declare stickyHeader: boolean;
  declare stickyHeaderTemplate: string | (() => View) | undefined;
  declare stickyHeaderHeight: LengthValue;

  iosScrollEdgeEffect = 'automatic';

  _itemIdGenerator: ListViewItemIdGenerator = (_item, index) => index;
  _hasCustomItemId = false;
  private _itemTemplateSelector: ListViewTemplateSelectorFn | undefined = undefined;
  private _itemTemplateSelectorBindable: ViewBase | undefined = undefined;
  _realizedViews: View[] = [];
  _realizedTemplateKeys: string[] = [];
  _androidAdapter: AndroidListViewAdapter | undefined = undefined;
  _androidAdapterDelegate: unknown = undefined;
  _androidItemClickListener: unknown = undefined;
  _androidViewTypeCount = 1;
  readonly _realizedTemplateKeysByNative = new Map<unknown, string>();
  readonly _wrapperLpSig = new Map<unknown, string>();
  readonly _wrapperBoundNodeId = new Map<unknown, number>();
  _stickyHeaderView: View | undefined = undefined;
  _stickyHeaderGlobalLayoutListener: unknown = undefined;
  _stickyHeaderObserverView: AndroidNativeView | undefined = undefined;
  _stickyHeaderOverlayParent: AndroidViewGroup | undefined = undefined;

  private readonly _recycledPools = new Map<string, View[]>();
  private _scrollIndex = 0;
  private _dataDirty = false;
  private _microtaskScheduled = false;
  _reachedEnd = false;
  _loadMoreEmittedForDataset = false;
  private _isLayingOutDirtyChild = false;

  /** Compatibility maps for inspecting realized item/template reuse. */
  readonly _realizedItems = new Map<unknown, View>();
  readonly _realizedTemplates = new Map<string, Map<unknown, View>>();

  readonly _defaultTemplate: KeyedTemplate = {
    key: 'default',
    createView: (): View => {
      if (typeof this.itemTemplate === 'function') {
        return this.itemTemplate();
      }
      if (typeof this.itemTemplate === 'string' && this.itemTemplate.trim().length > 0) {
        const parseTemplate = getListViewParseTemplate();
        if (parseTemplate) {
          return parseTemplate(this.itemTemplate, this);
        }
      }
      return undefined as never;
    },
  };

  _itemTemplatesInternal: KeyedTemplate[] = [this._defaultTemplate];

  protected override _attachChildNativeView(_child: ViewBase, _atIndex?: number): void {
    // Android android.widget.ListView extends AdapterView and forbids direct addView() calls.
  }

  protected override _detachChildNativeView(_child: ViewBase): void {
    // Android android.widget.ListView extends AdapterView and forbids direct removeView() calls.
  }

  _isAndroidNativeListView(): boolean {
    return (
      this.kernelHost === null &&
      this.nativeViewProtected != null &&
      typeof (this.nativeViewProtected as { setAdapter?: unknown }).setAdapter === 'function'
    );
  }

  _getListAndroidDensity(): number {
    return this._getAndroidDensity();
  }

  get itemIdGenerator(): ListViewItemIdGenerator {
    return this._itemIdGenerator;
  }

  set itemIdGenerator(fn: ListViewItemIdGenerator) {
    this._itemIdGenerator = fn;
    this._hasCustomItemId = true;
    if (this._androidAdapter) {
      if (typeof this._androidAdapter.setHasCustomItemId === 'function') {
        this._androidAdapter.setHasCustomItemId(true);
      } else {
        this._androidAdapter.hasCustomItemId = true;
      }
    }
  }

  get itemTemplateSelector(): string | ListViewTemplateSelectorFn | undefined {
    return this._itemTemplateSelector;
  }

  set itemTemplateSelector(value: string | ListViewTemplateSelectorFn | undefined) {
    if (typeof value === 'string') {
      if (!this._itemTemplateSelectorBindable) {
        this._itemTemplateSelectorBindable = new ViewBase();
      }
      this._itemTemplateSelectorBindable.bind({
        sourceProperty: null as never,
        targetProperty: 'templateKey',
        expression: value,
      });
      this._itemTemplateSelector = (item: unknown, index: number, _items: ListViewItemsSource): string => {
        if (item !== null && item !== undefined && typeof item === 'object') {
          (item as Record<string, unknown>)['$index'] = index;
        }
        const bindable = this._itemTemplateSelectorBindable!;
        if (bindable.bindingContext === item) {
          bindable.bindingContext = null;
        }
        bindable.bindingContext = item;
        return String(bindable.get('templateKey') ?? '');
      };
    } else if (typeof value === 'function') {
      this._itemTemplateSelector = value;
    } else {
      this._itemTemplateSelector = undefined;
    }

    syncAndroidViewTypeCount(this);
    this._onTemplatePropertyChanged();
  }

  override createNativeView(): unknown {
    if (this.kernelHost === null && this._context != null) {
      const Ctor = getAndroidGlobals()?.widget?.ListView;
      if (typeof Ctor === 'function') {
        return new Ctor(this._context);
      }
    }
    return super.createNativeView();
  }

  override initNativeView(): void {
    super.initNativeView();
    if (!this._isAndroidNativeListView()) {
      return;
    }
    initAndroidListViewAdapter(this);
    if (this.sectioned && this.stickyHeader && this._getItemsCount() > 0) {
      ensureAndroidStickyHeader(this);
    }
  }

  override _tearDownUI(force?: boolean): void {
    teardownAndroidStickyHeader(this);
    super._tearDownUI(force);
  }

  override disposeNativeView(): void {
    teardownAndroidStickyHeader(this);
    disposeAndroidListViewAdapter(this);
    super.disposeNativeView();
  }

  _syncRowChildToWrapper(child: View, wrapper: AndroidViewGroup | null | undefined): void {
    syncRowChildToWrapper(this, child, wrapper);
  }

  _getAndroidRowView(
    position: number,
    convertView: AndroidViewGroup | null | undefined,
  ): AndroidViewGroup | undefined {
    return getAndroidRowView(this, position, convertView);
  }

  _addListViewPadding(): void {
    addListViewPadding(this);
  }

  _updateStickyHeader(sectionIndex: number): void {
    updateStickyHeader(this, sectionIndex);
  }

  private _hasTemplateOrLoadingHandler(): boolean {
    return (
      this.hasListeners(ListView.itemLoadingEvent) ||
      this.itemTemplate !== undefined ||
      (Array.isArray(this.itemTemplates) && this.itemTemplates.length > 0) ||
      this.stickyHeaderTemplate !== undefined
    );
  }

  _getItemsCount(): number {
    const source = this.items;
    return source && typeof source.length === 'number' ? source.length : 0;
  }

  private _scheduleDeferredRefresh(): void {
    this._dataDirty = true;
    if (!this._microtaskScheduled) {
      this._microtaskScheduled = true;
      queueMicrotask(() => {
        this._microtaskScheduled = false;
        if (this._dataDirty && this._getItemsCount() > 0) {
          this.refresh();
        }
      });
    }
  }

  /** @internal */
  _onTemplatePropertyChanged(): void {
    if (this._getItemsCount() > 0) {
      this.refresh();
    }
  }

  _updateItemTemplates(templates: string | KeyedTemplate[] | undefined): void {
    this._itemTemplatesInternal = [this._defaultTemplate];
    const parseMultiple = getListViewParseMultipleTemplates();
    const parsed =
      typeof templates === 'string' && parseMultiple
        ? parseMultiple(templates, this)
        : Array.isArray(templates)
          ? templates
          : [];
    for (const tpl of parsed) {
      if (tpl && typeof tpl.key === 'string' && typeof tpl.createView === 'function') {
        this._itemTemplatesInternal.push(tpl);
      }
    }
    syncAndroidViewTypeCount(this);
    this._onTemplatePropertyChanged();
  }

  private _resolveTemplateForItem(
    item: unknown,
    index: number,
    items: ListViewItemsSource,
  ): KeyedTemplate {
    let key = 'default';
    if (typeof this._itemTemplateSelector === 'function') {
      key = this._itemTemplateSelector(item, index, items);
    }
    for (const tpl of this._itemTemplatesInternal) {
      if (tpl.key === key) {
        return tpl;
      }
    }
    return this._defaultTemplate;
  }

  _getItemTemplate(index: number): KeyedTemplate {
    return this._resolveTemplateForItem(this._getDataItem(index), index, this.items);
  }

  _getItemTemplateInSection(section: number, index: number): KeyedTemplate {
    const sectionObj = this._getDataItem(section) as { items?: ListViewItemsSource } | undefined;
    const sectionItems = sectionObj?.items;
    const item = sectionItems
      ? typeof (sectionItems as ItemsSource).getItem === 'function'
        ? (sectionItems as ItemsSource).getItem(index)
        : (sectionItems as readonly unknown[])[index]
      : undefined;
    return this._resolveTemplateForItem(item, index, sectionItems);
  }

  _getDataItem(index: number): unknown {
    const source = this.items;
    if (!source) return undefined;
    if (typeof (source as ItemsSource).getItem === 'function') {
      return (source as ItemsSource).getItem(index);
    }
    return (source as readonly unknown[])[index];
  }

  _onItemsPropertyChanged(oldValue: ListViewItemsSource, newValue: ListViewItemsSource): void {
    if (oldValue instanceof Observable) {
      removeWeakEventListener(
        oldValue,
        ObservableArray.changeEvent,
        this._onItemsCollectionChanged,
        this,
      );
    }
    if (newValue instanceof Observable) {
      addWeakEventListener(
        newValue,
        ObservableArray.changeEvent,
        this._onItemsCollectionChanged,
        this,
      );
    }
    this._scrollIndex = 0;
    this._reachedEnd = false;
    this._loadMoreEmittedForDataset = false;

    const count = this._getItemsCount();
    if (count === 0) {
      this.refresh();
      return;
    }

    if (this._isAndroidNativeListView() || this._hasTemplateOrLoadingHandler()) {
      this.refresh();
    } else {
      this._scheduleDeferredRefresh();
    }
  }

  private _onItemsCollectionChanged(): void {
    this._loadMoreEmittedForDataset = false;
    const count = this._getItemsCount();
    if (count === 0 || this._hasTemplateOrLoadingHandler()) {
      this.refresh();
    } else {
      this._scheduleDeferredRefresh();
    }
  }

  override addEventListener<T extends EventData = EventData>(
    eventName: string,
    callback: EventHandler<T>,
    thisArg?: unknown,
    once?: boolean,
  ): void {
    super.addEventListener(eventName, callback, thisArg, once);

    const names = typeof eventName === 'string' ? eventName.split(',').map((s) => s.trim()) : [];
    if (names.includes(ListView.itemLoadingEvent) && this._dataDirty && this._getItemsCount() > 0) {
      this.refresh();
    }
    if (
      names.includes(ListView.loadMoreItemsEvent) &&
      this._reachedEnd &&
      !this._loadMoreEmittedForDataset &&
      this._getItemsCount() > 0
    ) {
      this._loadMoreEmittedForDataset = true;
      this._emitLoadMoreItems();
    }
  }

  _recycleView(key: string, view: View): void {
    if (view.parent === this) {
      this.removeChild(view);
    }
    let pool = this._recycledPools.get(key);
    if (!pool) {
      pool = [];
      this._recycledPools.set(key, pool);
    }
    if (!pool.includes(view)) {
      pool.push(view);
    }
  }

  _dequeueRecycledView(key: string): View | undefined {
    const pool = this._recycledPools.get(key);
    if (pool && pool.length > 0) {
      return pool.pop();
    }
    return undefined;
  }

  _setRealizedState(views: View[], keys: string[]): void {
    this._realizedViews = views;
    this._realizedTemplateKeys = keys;
  }

  override requestLayout(): void {
    if (this._isAndroidNativeListView()) {
      super.requestLayout();
      return;
    }
    if (this._isLayingOutDirtyChild) {
      return;
    }
    super.requestLayout();
    if (this._realizedViews.length > 0) {
      this._isLayingOutDirtyChild = true;
      try {
        for (let i = 0; i < this._realizedViews.length; i++) {
          const itemView = this._realizedViews[i];
          if (itemView && !itemView.isLayoutValid) {
            layoutItemView(this, itemView, i);
          }
        }
      } finally {
        this._isLayingOutDirtyChild = false;
      }
    }
  }

  /** Remove a realized child view safely without throwing during teardown. */
  override _removeView(view: ViewBase): void {
    if (!view) return;
    if (view.parent === this) {
      this.removeChild(view);
    }
    if (view instanceof View) {
      const idx = this._realizedViews.indexOf(view);
      if (idx !== -1) {
        this._realizedViews.splice(idx, 1);
        this._realizedTemplateKeys.splice(idx, 1);
      }
    }
  }

  /**
   * Re-materialize items for the current `items` source and emit `itemLoadingEvent`
   * for each row. Works identically in headless Node/Vitest and on Android.
   */
  refresh(): void {
    this._dataDirty = false;
    const count = this._getItemsCount();

    if (this._isAndroidNativeListView()) {
      if (count === 0) {
        for (const view of Array.from(this._realizedItems.values())) {
          if (view.parent === this) {
            this.removeChild(view);
          }
        }
        this._realizedViews = [];
        this._realizedTemplateKeys = [];
        this._realizedItems.clear();
        this._realizedTemplates.clear();
        this._realizedTemplateKeysByNative.clear();
        this._reachedEnd = false;
        this._loadMoreEmittedForDataset = false;
      } else {
        syncAndroidViewTypeCount(this);
        if (this.sectioned && this.stickyHeader) {
          ensureAndroidStickyHeader(this);
        }
      }
      notifyAndroidAdapter(this);
      return;
    }

    refreshHeadlessListView(this, count);
  }

  getItemView(index: number): View | undefined {
    if (this._dataDirty && this._getItemsCount() > 0) {
      this.refresh();
    }
    return this._realizedViews[index];
  }

  get realizedItemCount(): number {
    if (this._dataDirty && this._getItemsCount() > 0) {
      this.refresh();
    }
    return this._realizedViews.length;
  }

  isItemAtIndexVisible(index: number): boolean {
    const count = this._getItemsCount();
    if (count === 0 || index < 0 || index >= count) {
      return false;
    }
    if (this._isAndroidNativeListView()) {
      const native = asAndroidListViewNative(this.nativeViewProtected);
      const first = Number(native?.getFirstVisiblePosition?.() ?? -1);
      const last = Number(native?.getLastVisiblePosition?.() ?? -1);
      if (last >= first && last >= 0) {
        return index >= first && index <= last;
      }
    }
    if (this._dataDirty) {
      this.refresh();
    }
    const itemHeight = estimateItemHeight(this, this._realizedViews[0]);
    const viewportH = getViewportHeight(this);
    const visibleCount = Math.max(1, Math.ceil(viewportH / itemHeight));
    const start = Math.max(0, Math.min(this._scrollIndex, count - 1));
    const end = Math.min(count - 1, start + visibleCount - 1);
    return index >= start && index <= end;
  }

  scrollToIndex(index: number): void {
    const count = this._getItemsCount();
    if (count === 0) {
      return;
    }
    const clamped = Math.max(0, Math.min(index, count - 1));
    this._scrollIndex = clamped;
    asAndroidListViewNative(this.nativeViewProtected)?.setSelection?.(clamped);

    if (clamped >= count - 1) {
      this._reachedEnd = true;
      if (!this._loadMoreEmittedForDataset && this.hasListeners(ListView.loadMoreItemsEvent)) {
        this._loadMoreEmittedForDataset = true;
        this._emitLoadMoreItems();
      }
    }
  }

  scrollToIndexAnimated(index: number): void {
    const count = this._getItemsCount();
    if (count === 0) {
      return;
    }
    const clamped = Math.max(0, Math.min(index, count - 1));
    this._scrollIndex = clamped;
    asAndroidListViewNative(this.nativeViewProtected)?.smoothScrollToPosition?.(clamped);

    if (clamped >= count - 1) {
      this._reachedEnd = true;
      if (!this._loadMoreEmittedForDataset && this.hasListeners(ListView.loadMoreItemsEvent)) {
        this._loadMoreEmittedForDataset = true;
        this._emitLoadMoreItems();
      }
    }
  }

  get currentScrollIndex(): number {
    return this._scrollIndex;
  }

  _emitItemTap(index: number): void {
    if (this._dataDirty && this._getItemsCount() > 0) {
      this.refresh();
    }
    const view = this._realizedViews[index];
    this.notify<ItemEventData>({
      eventName: ListView.itemTapEvent,
      object: this,
      index,
      view,
      android: view?.nativeViewProtected,
      ios: undefined,
    });
  }

  _emitLoadMoreItems(): void {
    this.notify({
      eventName: ListView.loadMoreItemsEvent,
      object: this,
    });
  }
}

listViewItemsProperty.register(ListView);
itemTemplateProperty.register(ListView);
itemTemplatesProperty.register(ListView);
rowHeightProperty.register(ListView);
separatorColorProperty.register(ListView);
sectionedProperty.register(ListView);
stickyHeaderProperty.register(ListView);
stickyHeaderTemplateProperty.register(ListView);
stickyHeaderHeightProperty.register(ListView);
