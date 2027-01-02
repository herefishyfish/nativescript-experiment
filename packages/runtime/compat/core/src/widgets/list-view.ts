import type { KeyedTemplate } from '../builder/builder.js';
import { getAndroidCompatHelpers } from '../layouts/android-legacy.js';
import { getAndroidExperimentNamespace, parseAndroidLengthParam } from '../layouts/index.js';
import {
  Observable,
  ObservableArray,
  type EventData,
  type EventHandler,
} from '../observable.js';
import { CssProperty, Property, booleanConverter } from '../properties.js';
import { StandardLayoutF32Prop } from '../sab-android.js';
import { View, ViewBase, resolveDimensionPx, type LengthValue } from '../view.js';
import { addWeakEventListener, removeWeakEventListener } from '../weak-event-listener.js';
import { getAndroidGlobals } from './shared.js';
import { Label } from './text-base.js';

/* ============================================================================
 * ListView
 * ============================================================================ */

export interface ItemsSource {
  readonly length: number;
  getItem(index: number): any;
}

export interface ItemEventData extends EventData {
  index: number;
  view: View | undefined;
  ios?: any;
  android?: any;
}

type ListViewTemplateParseFn = (value: string, context?: unknown) => View;
type ListViewMultiTemplateParseFn = (value: string, context?: unknown) => KeyedTemplate[];

let listViewParseTemplate: ListViewTemplateParseFn | null = null;
let listViewParseMultipleTemplates: ListViewMultiTemplateParseFn | null = null;

/**
 * Registers XML template parsers used by `ListView` (`itemTemplate` / `itemTemplates`).
 * Wired automatically by `./builder/builder.ts` to avoid circular module initialization.
 */
export function setListViewTemplateParsers(
  parseFn: ListViewTemplateParseFn,
  parseMultipleFn: ListViewMultiTemplateParseFn,
): void {
  listViewParseTemplate = parseFn;
  listViewParseMultipleTemplates = parseMultipleFn;
}

export const listViewItemsProperty = new Property<ListView, any[] | ItemsSource | null | undefined>({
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
    if (typeof value === 'string' && listViewParseMultipleTemplates) {
      return listViewParseMultipleTemplates(value, this);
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

export class ListView extends View {
  static readonly itemLoadingEvent = 'itemLoading';
  static readonly itemTapEvent = 'itemTap';
  static readonly loadMoreItemsEvent = 'loadMoreItems';
  static readonly knownFunctions = ['itemTemplateSelector', 'itemIdGenerator'];

  declare items: any[] | ItemsSource | null | undefined;
  declare itemTemplate: string | (() => View) | undefined;
  declare itemTemplates: string | KeyedTemplate[] | undefined;
  declare rowHeight: LengthValue;
  declare separatorColor: string | number | undefined;
  declare sectioned: boolean;
  declare stickyHeader: boolean;
  declare stickyHeaderTemplate: string | (() => View) | undefined;
  declare stickyHeaderHeight: LengthValue;

  iosScrollEdgeEffect = 'automatic';

  private _itemIdGenerator: (item: any, index: number, items: any) => number = (_item, index) =>
    index;
  private _hasCustomItemId = false;
  private _itemTemplateSelector:
    | ((item: any, index: number, items: any) => string)
    | undefined = undefined;
  private _itemTemplateSelectorBindable: ViewBase | undefined = undefined;
  private _realizedViews: View[] = [];
  private _realizedTemplateKeys: string[] = [];
  private _androidAdapter: any = undefined;
  private _androidAdapterDelegate: any = undefined;
  private _androidItemClickListener: any = undefined;
  private _androidViewTypeCount = 1;
  private _realizedTemplateKeysByNative = new Map<unknown, string>();
  private _wrapperLpSig = new Map<unknown, string>();
  private _wrapperBoundNodeId = new Map<unknown, number>();
  _stickyHeaderView: View | undefined = undefined;
  private _stickyHeaderGlobalLayoutListener: any = undefined;
  private _stickyHeaderObserverView: any = undefined;
  private _stickyHeaderOverlayParent: any = undefined;

  protected override _attachChildNativeView(_child: ViewBase, _atIndex?: number): void {
    // Android android.widget.ListView extends AdapterView and forbids direct addView() calls.
  }

  protected override _detachChildNativeView(_child: ViewBase): void {
    // Android android.widget.ListView extends AdapterView and forbids direct removeView() calls.
  }

  private _isAndroidNativeListView(): boolean {
    return (
      this.kernelHost === null &&
      this.nativeViewProtected != null &&
      typeof (this.nativeViewProtected as { setAdapter?: unknown }).setAdapter === 'function'
    );
  }
  private readonly _recycledPools = new Map<string, View[]>();
  private _scrollIndex = 0;
  private _dataDirty = false;
  private _microtaskScheduled = false;
  private _reachedEnd = false;
  private _loadMoreEmittedForDataset = false;
  private _isLayingOutDirtyChild = false;

  /** Compatibility maps for inspecting realized item/template reuse. */
  readonly _realizedItems = new Map<unknown, View>();
  readonly _realizedTemplates = new Map<string, Map<unknown, View>>();

  readonly _defaultTemplate: KeyedTemplate = {
    key: 'default',
    createView: () => {
      if (typeof this.itemTemplate === 'function') {
        return this.itemTemplate();
      }
      if (typeof this.itemTemplate === 'string' && this.itemTemplate.trim().length > 0) {
        if (listViewParseTemplate) {
          return listViewParseTemplate(this.itemTemplate, this);
        }
      }
      return undefined as unknown as View;
    },
  };

  _itemTemplatesInternal: KeyedTemplate[] = [this._defaultTemplate];

  get itemIdGenerator(): (item: any, index: number, items: any) => number {
    return this._itemIdGenerator;
  }

  set itemIdGenerator(fn: (item: any, index: number, items: any) => number) {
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

  get itemTemplateSelector():
    | string
    | ((item: any, index: number, items: any) => string)
    | undefined {
    return this._itemTemplateSelector;
  }

  set itemTemplateSelector(
    value: string | ((item: any, index: number, items: any) => string) | undefined,
  ) {
    if (typeof value === 'string') {
      if (!this._itemTemplateSelectorBindable) {
        this._itemTemplateSelectorBindable = new ViewBase();
      }
      this._itemTemplateSelectorBindable.bind({
        sourceProperty: null as unknown as string,
        targetProperty: 'templateKey',
        expression: value,
      });
      this._itemTemplateSelector = (item: any, index: number, _items: any): string => {
        if (item !== null && item !== undefined && typeof item === 'object') {
          item['$index'] = index;
        }
        const bindable = this._itemTemplateSelectorBindable!;
        if (bindable.bindingContext === item) {
          bindable.bindingContext = null;
        }
        bindable.bindingContext = item;
        return bindable.get('templateKey');
      };
    } else if (typeof value === 'function') {
      this._itemTemplateSelector = value;
    } else {
      this._itemTemplateSelector = undefined;
    }

    if (this._isAndroidNativeListView() && this._androidAdapter) {
      const newCount = Math.max(1, this._itemTemplatesInternal.length);
      if (newCount !== this._androidViewTypeCount) {
        this._androidViewTypeCount = newCount;
        this._realizedItems.clear();
        this._realizedTemplates.clear();
        this._realizedTemplateKeysByNative.clear();
        (this.nativeViewProtected as any).setAdapter(this._androidAdapter);
      }
    }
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
    const native = this.nativeViewProtected as any;
    const g = globalThis as Record<string, any>;
    const nsExp = getAndroidExperimentNamespace() as any;

    if (nsExp?.NsListViewAdapter && nsExp?.NsListViewAdapterDelegate) {
      const owner = this;
      this._androidAdapterDelegate = new nsExp.NsListViewAdapterDelegate({
        getCount(): number {
          return owner._getItemsCount();
        },
        getItemId(position: number): any {
          const item = owner._getDataItem(position);
          const rawId = Number(owner._itemIdGenerator(item, position, owner.items));
          const safeId = Number.isFinite(rawId) ? Math.trunc(rawId) : position;
          return typeof g.long === 'function' ? g.long(safeId) : safeId;
        },
        getViewTypeCount(): number {
          return Math.max(1, owner._itemTemplatesInternal.length);
        },
        getItemViewType(position: number): number {
          const tpl = owner._getItemTemplate(position);
          const idx = owner._itemTemplatesInternal.indexOf(tpl);
          return idx >= 0 ? idx : 0;
        },
        getView(position: number, convertView: any, _parent: any): any {
          return owner._getAndroidRowView(position, convertView);
        },
      });
      this._androidAdapter = new nsExp.NsListViewAdapter(this._androidAdapterDelegate);
      if (typeof this._androidAdapter.setHasCustomItemId === 'function') {
        this._androidAdapter.setHasCustomItemId(this._hasCustomItemId);
      } else {
        this._androidAdapter.hasCustomItemId = this._hasCustomItemId;
      }
      this._androidViewTypeCount = Math.max(1, this._itemTemplatesInternal.length);
      native.setAdapter(this._androidAdapter);
    }

    const OnItemClickListener = g.android?.widget?.AdapterView?.OnItemClickListener;
    if (OnItemClickListener && typeof native.setOnItemClickListener === 'function') {
      const owner = this;
      this._androidItemClickListener = new OnItemClickListener({
        onItemClick(_parent: any, view: any, position: number, _id: number) {
          const realized = owner._realizedItems.get(view) ?? owner._realizedViews[position];
          owner.notify<ItemEventData>({
            eventName: ListView.itemTapEvent,
            object: owner,
            index: position,
            view: realized,
            android: view,
            ios: undefined,
          });
        },
      });
      native.setOnItemClickListener(this._androidItemClickListener);
    }

    if (this.sectioned && this.stickyHeader && this._getItemsCount() > 0) {
      this._ensureAndroidStickyHeader();
    }
  }

  override _tearDownUI(force?: boolean): void {
    this._teardownAndroidStickyHeader();
    super._tearDownUI(force);
  }

  override disposeNativeView(): void {
    this._teardownAndroidStickyHeader();
    const native = this.nativeViewProtected as any;
    if (native && typeof native.setOnItemClickListener === 'function') {
      try {
        native.setOnItemClickListener(null);
      } catch {
        // ignore
      }
    }
    if (native && typeof native.setAdapter === 'function') {
      try {
        native.setAdapter(null);
      } catch {
        // ignore
      }
    }
    this._androidAdapter = undefined;
    this._androidAdapterDelegate = undefined;
    this._androidItemClickListener = undefined;
    this._realizedItems.clear();
    this._realizedTemplates.clear();
    this._realizedTemplateKeysByNative.clear();
    this._wrapperLpSig.clear();
    this._wrapperBoundNodeId.clear();
    super.disposeNativeView();
  }

  private _syncRowChildToWrapper(child: View, wrapper: any): void {
    const childNative = child.nativeViewProtected;
    if (!childNative || !wrapper) {
      return;
    }
    const density = this._getAndroidDensity();
    const w = parseAndroidLengthParam(child.width, density);
    const h = parseAndroidLengthParam(child.height, density);
    const rowH =
      this.rowHeight !== 'auto' && this.rowHeight !== undefined
        ? parseAndroidLengthParam(this.rowHeight, density)
        : null;
    const effHPx = rowH && rowH.px >= 0 ? rowH.px : h.px;

    const mL = typeof child.marginLeft === 'number' ? Math.round(child.marginLeft * density) : 0;
    const mT = typeof child.marginTop === 'number' ? Math.round(child.marginTop * density) : 0;
    const mR = typeof child.marginRight === 'number' ? Math.round(child.marginRight * density) : 0;
    const mB = typeof child.marginBottom === 'number' ? Math.round(child.marginBottom * density) : 0;
    const hAlign =
      child.horizontalAlignment === 'left'
        ? 1
        : child.horizontalAlignment === 'center'
          ? 2
          : child.horizontalAlignment === 'right'
            ? 3
            : 0;
    const vAlign =
      child.verticalAlignment === 'top'
        ? 1
        : child.verticalAlignment === 'middle' || child.verticalAlignment === 'center'
          ? 2
          : child.verticalAlignment === 'bottom'
            ? 3
            : 0;
    const minWDip = child.minWidth !== 'auto' ? resolveDimensionPx(child.minWidth, Number.NaN) : null;
    const minHDip = child.minHeight !== 'auto' ? resolveDimensionPx(child.minHeight, Number.NaN) : null;
    const minW = minWDip !== null ? Math.max(0, Math.round(minWDip * density)) : 0;
    const minH = minHDip !== null ? Math.max(0, Math.round(minHDip * density)) : 0;

    const parseMax = (raw: LengthValue | undefined): { px: number; pct: number } => {
      if (raw === undefined || raw === 'auto' || raw === 'none' || raw === '') {
        return { px: -1, pct: -1 };
      }
      const parsed = parseAndroidLengthParam(raw, density);
      return { px: parsed.px >= 0 ? parsed.px : -1, pct: parsed.percent };
    };
    const mxW = parseMax(child.maxWidth);
    const mxH = parseMax(child.maxHeight);

    const sig = `${child._sabNodeId}|${w.px}|${effHPx}|${w.percent}|${h.percent}|${mL}|${mT}|${mR}|${mB}|${hAlign}|${vAlign}|${minW}|${minH}|${mxW.px}|${mxH.px}|${mxW.pct}|${mxH.pct}`;
    if (this._wrapperLpSig.get(wrapper) === sig) {
      return;
    }
    this._wrapperLpSig.set(wrapper, sig);

    if (typeof wrapper.applyChildLayoutParams === 'function') {
      wrapper.applyChildLayoutParams(
        childNative,
        w.px,
        effHPx,
        w.percent,
        h.percent,
        mL,
        mT,
        mR,
        mB,
        hAlign,
        vAlign,
        minW,
        minH,
      );
    }
    if (typeof wrapper.setChildMaxSize === 'function') {
      if (mxW.px >= 0 || mxH.px >= 0 || mxW.pct >= 0 || mxH.pct >= 0) {
        wrapper.setChildMaxSize(childNative, mxW.px, mxH.px, mxW.pct, mxH.pct);
      }
    }
  }

  private _getAndroidRowView(position: number, convertView: any): any {
    const g = globalThis as Record<string, any>;
    const nsExp = getAndroidExperimentNamespace();
    const dataItem = this._getDataItem(position);
    const template = this._getItemTemplate(position);
    const templateKey = template.key;

    let wrapper = convertView;
    let view: View | undefined;
    let isReused = false;

    if (wrapper != null) {
      const existing = this._realizedItems.get(wrapper);
      if (existing) {
        view = existing;
        isReused = true;
      }
    } else {
      const NsStack = nsExp?.NsStackLayout;
      wrapper =
        typeof NsStack === 'function'
          ? new NsStack(this._context)
          : new g.android.widget.LinearLayout(this._context);
    }

    if (!view) {
      view = template.createView();
    }

    if (view) {
      if (isReused && view.bindingContext === dataItem) {
        view.bindingContext = null;
      }
      view.bindingContext = dataItem;
    }

    const args: ItemEventData = {
      eventName: ListView.itemLoadingEvent,
      object: this,
      index: position,
      view,
      android: wrapper,
      ios: undefined,
    };
    this.notify(args);

    let finalView = args.view;
    if (!finalView) {
      const fallback = new Label();
      fallback.text = dataItem === null || dataItem === undefined ? '' : String(dataItem);
      finalView = fallback;
    }

    if (finalView !== view) {
      if (view && view.parent === this) {
        this.removeChild(view);
      }
      if (finalView.bindingContext !== dataItem) {
        finalView.bindingContext = dataItem;
      }
    }

    if (finalView.parent !== this) {
      this.addChild(finalView);
    } else if (this._isAddedToNativeVisualTree && !finalView._isAddedToNativeVisualTree) {
      finalView._setupUI(this.kernelHost);
      if (this.isLoaded && !finalView.isLoaded) {
        finalView.onLoaded();
      }
    }

    const helpers = getAndroidCompatHelpers();
    const sabSession = finalView._sabSession;
    let boundViaNodeId = false;
    if (
      finalView._sabNodeId !== 0 &&
      !finalView._sabHosted &&
      finalView._nativeView === undefined &&
      sabSession !== null &&
      sabSession.provider != null &&
      helpers !== null &&
      typeof helpers.bindListRowByNodeId === 'function'
    ) {
      if (this.rowHeight !== 'auto' && this.rowHeight !== undefined) {
        sabSession.setLengthF32(finalView._sabNodeId, StandardLayoutF32Prop.HEIGHT, this.rowHeight);
      }
      sabSession.flushIfPending();
      if (this._wrapperBoundNodeId.get(wrapper) === finalView._sabNodeId) {
        boundViaNodeId = true;
      } else if (helpers.bindListRowByNodeId(sabSession.provider, wrapper, finalView._sabNodeId)) {
        this._wrapperBoundNodeId.set(wrapper, finalView._sabNodeId);
        this._wrapperLpSig.delete(wrapper);
        boundViaNodeId = true;
      }
    }

    if (!boundViaNodeId) {
      const childNative = finalView.nativeViewProtected as any;
      if (childNative) {
        const existingParent = childNative.getParent?.();
        if (existingParent !== wrapper) {
          if (existingParent && typeof existingParent.removeView === 'function') {
            existingParent.removeView(childNative);
          }
          wrapper.removeAllViews?.();
          wrapper.addView?.(childNative);
          this._wrapperLpSig.delete(wrapper);
          this._wrapperBoundNodeId.delete(wrapper);
        }
        this._syncRowChildToWrapper(finalView, wrapper);
      }
    }

    const prevKey = this._realizedTemplateKeysByNative.get(wrapper);
    if (prevKey !== undefined && prevKey !== templateKey) {
      this._realizedTemplates.get(prevKey)?.delete(wrapper);
    }
    this._realizedTemplateKeysByNative.set(wrapper, templateKey);
    this._realizedItems.set(wrapper, finalView);
    let tplMap = this._realizedTemplates.get(templateKey);
    if (!tplMap) {
      tplMap = new Map<unknown, View>();
      this._realizedTemplates.set(templateKey, tplMap);
    }
    tplMap.set(wrapper, finalView);
    this._realizedViews[position] = finalView;

    const count = this._getItemsCount();
    if (count > 0 && position === count - 1) {
      this._reachedEnd = true;
      if (!this._loadMoreEmittedForDataset && this.hasListeners(ListView.loadMoreItemsEvent)) {
        this._loadMoreEmittedForDataset = true;
        this._emitLoadMoreItems();
      }
    }

    return wrapper;
  }

  private _removeStickyHeaderGlobalListener(): void {
    const listener = this._stickyHeaderGlobalLayoutListener;
    this._stickyHeaderGlobalLayoutListener = undefined;
    if (!listener) {
      this._stickyHeaderObserverView = undefined;
      return;
    }
    const candidates = [
      this._stickyHeaderObserverView,
      this._stickyHeaderView?.nativeViewProtected,
      this.nativeViewProtected,
      this._stickyHeaderOverlayParent,
    ];
    this._stickyHeaderObserverView = undefined;
    for (const v of candidates) {
      if (!v) continue;
      try {
        const vto = v.getViewTreeObserver?.();
        if (vto && vto.isAlive?.()) {
          vto.removeOnGlobalLayoutListener?.(listener);
        }
      } catch {
        // ignore disposed view
      }
    }
  }

  private _teardownAndroidStickyHeader(): void {
    this._removeStickyHeaderGlobalListener();
    const header = this._stickyHeaderView;
    this._stickyHeaderView = undefined;
    const overlayParent = this._stickyHeaderOverlayParent;
    this._stickyHeaderOverlayParent = undefined;
    if (header) {
      const headerNative = header.nativeViewProtected as any;
      if (headerNative && overlayParent) {
        try {
          overlayParent.removeView?.(headerNative);
        } catch {
          // ignore
        }
      }
      if (header.parent === this) {
        this.removeChild(header);
      } else if (header._isAddedToNativeVisualTree) {
        header._tearDownUI(true);
      }
    }
  }

  private _ensureAndroidStickyHeader(): void {
    if (!this._isAndroidNativeListView() || !this.sectioned || !this.stickyHeader) {
      return;
    }
    const count = this._getItemsCount();
    if (count === 0) {
      return;
    }
    if (!this._stickyHeaderView) {
      let headerView: View | undefined;
      if (typeof this.stickyHeaderTemplate === 'function') {
        headerView = this.stickyHeaderTemplate();
      } else if (
        typeof this.stickyHeaderTemplate === 'string' &&
        this.stickyHeaderTemplate.trim().length > 0 &&
        listViewParseTemplate
      ) {
        headerView = listViewParseTemplate(this.stickyHeaderTemplate, this);
      }
      if (!headerView) {
        headerView = new Label();
      }
      headerView.bindingContext = this._getDataItem(0);
      this._stickyHeaderView = headerView;
      this.addChild(headerView);

      const headerNative = headerView.nativeViewProtected as any;
      const listNative = this.nativeViewProtected as any;
      const parentNative = (listNative?.getParent?.() ?? this.parent?.nativeViewProtected) as any;
      if (headerNative && parentNative && typeof parentNative.addView === 'function') {
        if (headerNative.getParent?.() !== parentNative) {
          headerNative.getParent?.()?.removeView?.(headerNative);
          parentNative.addView(headerNative);
        }
        this._stickyHeaderOverlayParent = parentNative;
        const density = this._getAndroidDensity();
        const explicitH = parseAndroidLengthParam(this.stickyHeaderHeight, density);
        if (typeof parentNative.applyChildLayoutParams === 'function') {
          parentNative.applyChildLayoutParams(
            headerNative,
            -1, // MATCH_PARENT width
            explicitH.px,
            -1,
            -1,
            0,
            0,
            0,
            0,
            0,
            1, // ALIGN_START (top)
            0,
            0,
          );
        }
      }
      this._addListViewPadding();
    } else {
      this._updateStickyHeader(0);
    }
  }

  _addListViewPadding(): void {
    const header = this._stickyHeaderView;
    const headerNative = header?.nativeViewProtected as any;
    const listNative = this.nativeViewProtected as any;
    if (!headerNative || !listNative) {
      return;
    }
    const g = globalThis as Record<string, any>;
    const owner = this;
    let lastHeaderHeight = -1;
    const applyPadding = (): boolean => {
      try {
        if (
          owner._stickyHeaderView !== header ||
          header!.nativeViewProtected !== headerNative ||
          owner.nativeViewProtected !== listNative
        ) {
          return false;
        }
        const h = Number(headerNative.getMeasuredHeight?.()) || 0;
        if (h <= 0 || h === lastHeaderHeight) {
          return true;
        }
        lastHeaderHeight = h;
        const helpers = getAndroidCompatHelpers();
        if (helpers && typeof helpers.setTopPadding === 'function') {
          helpers.setTopPadding(listNative, h + 4);
        } else if (typeof listNative.setPadding === 'function') {
          listNative.setPadding(
            Number(listNative.getPaddingLeft?.()) || 0,
            h + 4,
            Number(listNative.getPaddingRight?.()) || 0,
            Number(listNative.getPaddingBottom?.()) || 0,
          );
        }
        return true;
      } catch {
        return false;
      }
    };
    applyPadding();

    this._removeStickyHeaderGlobalListener();
    const OnGlobalLayoutListener = g.android?.view?.ViewTreeObserver?.OnGlobalLayoutListener;
    if (OnGlobalLayoutListener) {
      const listener = new OnGlobalLayoutListener({
        onGlobalLayout() {
          if (!applyPadding()) {
            try {
              const vto = headerNative.getViewTreeObserver?.();
              if (vto && vto.isAlive?.()) {
                vto.removeOnGlobalLayoutListener?.(listener);
              }
            } catch {
              // ignore disposed view
            }
            if (owner._stickyHeaderGlobalLayoutListener === listener) {
              owner._stickyHeaderGlobalLayoutListener = undefined;
              owner._stickyHeaderObserverView = undefined;
            }
          }
        },
      });
      this._stickyHeaderGlobalLayoutListener = listener;
      this._stickyHeaderObserverView = headerNative;
      headerNative.getViewTreeObserver?.()?.addOnGlobalLayoutListener?.(listener);
    }
  }

  _updateStickyHeader(sectionIndex: number): void {
    if (!this._stickyHeaderView) {
      return;
    }
    const sectionItem = this._getDataItem(sectionIndex);
    if (this._stickyHeaderView.bindingContext === sectionItem) {
      this._stickyHeaderView.bindingContext = null;
    }
    this._stickyHeaderView.bindingContext = sectionItem;
  }

  private _hasTemplateOrLoadingHandler(): boolean {
    return (
      this.hasListeners(ListView.itemLoadingEvent) ||
      this.itemTemplate !== undefined ||
      (Array.isArray(this.itemTemplates) && this.itemTemplates.length > 0) ||
      this.stickyHeaderTemplate !== undefined
    );
  }

  private _getItemsCount(): number {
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
    const parsed =
      typeof templates === 'string' && listViewParseMultipleTemplates
        ? listViewParseMultipleTemplates(templates, this)
        : Array.isArray(templates)
          ? templates
          : [];
    for (const tpl of parsed) {
      if (tpl && typeof tpl.key === 'string' && typeof tpl.createView === 'function') {
        this._itemTemplatesInternal.push(tpl);
      }
    }
    if (this._isAndroidNativeListView() && this._androidAdapter) {
      const newCount = Math.max(1, this._itemTemplatesInternal.length);
      if (newCount !== this._androidViewTypeCount) {
        this._androidViewTypeCount = newCount;
        this._realizedItems.clear();
        this._realizedTemplates.clear();
        this._realizedTemplateKeysByNative.clear();
        (this.nativeViewProtected as any).setAdapter(this._androidAdapter);
      }
    }
    this._onTemplatePropertyChanged();
  }

  private _resolveTemplateForItem(item: any, index: number, items: any): KeyedTemplate {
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
    const sectionObj = this._getDataItem(section) as { items?: any } | undefined;
    const sectionItems = sectionObj?.items;
    const item = sectionItems
      ? typeof sectionItems.getItem === 'function'
        ? sectionItems.getItem(index)
        : sectionItems[index]
      : undefined;
    return this._resolveTemplateForItem(item, index, sectionItems);
  }

  _getDataItem(index: number): any {
    const source = this.items;
    if (!source) return undefined;
    if (typeof (source as ItemsSource).getItem === 'function') {
      return (source as ItemsSource).getItem(index);
    }
    return (source as any[])[index];
  }

  _onItemsPropertyChanged(
    oldValue: any[] | ItemsSource | null | undefined,
    newValue: any[] | ItemsSource | null | undefined,
  ): void {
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

  private _recycleView(key: string, view: View): void {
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

  private _dequeueRecycledView(key: string): View | undefined {
    const pool = this._recycledPools.get(key);
    if (pool && pool.length > 0) {
      return pool.pop();
    }
    return undefined;
  }

  private _estimateItemHeight(sampleView?: View): number {
    const explicitRow = resolveDimensionPx(this.rowHeight, Number.NaN);
    if (explicitRow !== null && explicitRow > 0) {
      return explicitRow;
    }
    if (sampleView) {
      const measured = sampleView.getMeasuredHeight();
      if (measured > 0) return measured;
      const explicitH = resolveDimensionPx(sampleView.height, Number.NaN);
      if (explicitH !== null && explicitH > 0) return explicitH;
      const minH = resolveDimensionPx(sampleView.minHeight, Number.NaN);
      if (minH !== null && minH > 0) return minH;
    }
    return 44;
  }

  private _getViewportHeight(): number {
    const measured = this.getMeasuredHeight();
    if (measured > 0) return measured;
    const explicit = resolveDimensionPx(this.height, Number.NaN);
    if (explicit !== null && explicit > 0) return explicit;
    return 800;
  }

  private _layoutItemView(view: View, index: number): void {
    const availW = this.getMeasuredWidth() || resolveDimensionPx(this.width, Number.NaN) || 400;
    const explicitRowH = resolveDimensionPx(this.rowHeight, Number.NaN);
    const measured = view._measure(availW, explicitRowH ?? Number.NaN);
    const itemH = explicitRowH ?? (measured.height || this._estimateItemHeight(view));
    const itemW = Math.max(measured.width, availW);
    view._arrange(0, index * itemH, itemW, itemH);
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
            this._layoutItemView(itemView, i);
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
        const newTypeCount = Math.max(1, this._itemTemplatesInternal.length);
        if (this._androidAdapter && newTypeCount !== this._androidViewTypeCount) {
          this._androidViewTypeCount = newTypeCount;
          this._realizedItems.clear();
          this._realizedTemplates.clear();
          this._realizedTemplateKeysByNative.clear();
          (this.nativeViewProtected as any).setAdapter(this._androidAdapter);
        }
        if (this.sectioned && this.stickyHeader) {
          this._ensureAndroidStickyHeader();
        }
      }
      this._notifyAndroidAdapter();
      return;
    }

    if (count === 0) {
      for (let i = 0; i < this._realizedViews.length; i++) {
        const view = this._realizedViews[i]!;
        const key = this._realizedTemplateKeys[i] ?? 'default';
        this._recycleView(key, view);
      }
      this._realizedViews = [];
      this._realizedTemplateKeys = [];
      this._realizedItems.clear();
      this._realizedTemplates.clear();
      this._reachedEnd = false;
      this._notifyAndroidAdapter();
      return;
    }

    const prevViews = this._realizedViews;
    const prevKeys = this._realizedTemplateKeys;
    const nextRealized: View[] = [];
    const nextKeys: string[] = [];

    this._realizedItems.clear();
    this._realizedTemplates.clear();

    for (let i = 0; i < count; i++) {
      const dataItem = this._getDataItem(i);
      const template = this._getItemTemplate(i);
      const templateKey = template.key;

      let view: View | undefined;
      let isReused = false;
      if (i < prevViews.length && prevKeys[i] === templateKey) {
        view = prevViews[i];
        isReused = true;
      } else {
        if (i < prevViews.length && prevViews[i]) {
          this._recycleView(prevKeys[i] ?? 'default', prevViews[i]!);
        }
        const pooled = this._dequeueRecycledView(templateKey);
        if (pooled) {
          view = pooled;
          isReused = true;
        } else {
          view = template.createView();
        }
      }

      if (view) {
        if (isReused && view.bindingContext === dataItem) {
          view.bindingContext = null;
        }
        view.bindingContext = dataItem;
      }

      const args: ItemEventData = {
        eventName: ListView.itemLoadingEvent,
        object: this,
        index: i,
        view,
        android: view?.nativeViewProtected,
        ios: undefined,
      };
      this.notify(args);

      let finalView = args.view;
      if (!finalView) {
        const fallback = new Label();
        fallback.text = dataItem === null || dataItem === undefined ? '' : String(dataItem);
        finalView = fallback;
      }

      if (finalView !== view) {
        if (view && view.parent === this) {
          this._recycleView(templateKey, view);
        }
        finalView.bindingContext = dataItem;
      }

      if (finalView.parent !== this) {
        this.addChild(finalView);
      }

      this._layoutItemView(finalView, i);

      nextRealized.push(finalView);
      nextKeys.push(templateKey);

      const mapKey = finalView.nativeViewProtected ?? finalView;
      this._realizedItems.set(mapKey, finalView);
      let tplMap = this._realizedTemplates.get(templateKey);
      if (!tplMap) {
        tplMap = new Map<unknown, View>();
        this._realizedTemplates.set(templateKey, tplMap);
      }
      tplMap.set(mapKey, finalView);
    }

    // Recycle any surplus views from previous longer item lists
    for (let i = count; i < prevViews.length; i++) {
      const stale = prevViews[i];
      if (stale) {
        this._recycleView(prevKeys[i] ?? 'default', stale);
      }
    }

    this._realizedViews = nextRealized;
    this._realizedTemplateKeys = nextKeys;
    this._notifyAndroidAdapter();

    // Determine whether all items fit within the viewport (triggers loadMoreItems)
    const itemHeight = this._estimateItemHeight(nextRealized[0]);
    const viewportH = this._getViewportHeight();
    const visibleCapacity = Math.max(1, Math.ceil(viewportH / itemHeight));
    this._reachedEnd = count > 0 && count <= visibleCapacity;
    if (
      this._reachedEnd &&
      !this._loadMoreEmittedForDataset &&
      this.hasListeners(ListView.loadMoreItemsEvent)
    ) {
      this._loadMoreEmittedForDataset = true;
      this._emitLoadMoreItems();
    }
  }

  private _notifyAndroidAdapter(): void {
    const native = this.nativeViewProtected as
      | { getAdapter?: () => { notifyDataSetChanged?: () => void } | null }
      | undefined;
    native?.getAdapter?.()?.notifyDataSetChanged?.();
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
      const native = this.nativeViewProtected as {
        getFirstVisiblePosition?: () => number;
        getLastVisiblePosition?: () => number;
      };
      const first = Number(native.getFirstVisiblePosition?.() ?? -1);
      const last = Number(native.getLastVisiblePosition?.() ?? -1);
      if (last >= first && last >= 0) {
        return index >= first && index <= last;
      }
    }
    if (this._dataDirty) {
      this.refresh();
    }
    const itemHeight = this._estimateItemHeight(this._realizedViews[0]);
    const viewportH = this._getViewportHeight();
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
    const native = this.nativeViewProtected as { setSelection?: (i: number) => void } | undefined;
    native?.setSelection?.(clamped);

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
    const native = this.nativeViewProtected as
      | { smoothScrollToPosition?: (i: number) => void }
      | undefined;
    native?.smoothScrollToPosition?.(clamped);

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
