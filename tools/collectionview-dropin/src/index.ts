import {
  NsCollectionView,
  ObservableArray,
  Property,
  View,
  booleanConverter,
  cvCol,
  cvRow,
  cvText,
  defineCollectionTemplate,
  registerElement,
  registerModule,
  type CollectionPatchOp,
  type CollectionSpanSize,
  type CollectionTemplateDefinition,
  type CollectionTemplateMap,
  type CollectionViewOrientationInput,
  type KeyedTemplate,
  type NsCollectionItemActionEventData,
  type NsCollectionItemTapEventData,
  type NsCollectionLoadMoreEventData,
  type NsCollectionScrollEventData,
} from '@nativescript/core';

export {
  NsCollectionView,
  type CollectionPatchOp,
  type CollectionSpanSize,
  type CollectionTemplateDefinition,
  type CollectionTemplateMap,
  type CollectionViewOrientationInput,
  type KeyedTemplate,
  type NsCollectionItemActionEventData,
  type NsCollectionItemTapEventData,
  type NsCollectionLoadMoreEventData,
  type NsCollectionScrollEventData,
};

export type Orientation = 'vertical' | 'horizontal';

export type SpanSizeCallback<TItem = Record<string, unknown>> = (
  item: TItem,
  index: number,
) => number;

export type SpanSizeValue<TItem = Record<string, unknown>> =
  | SpanSizeCallback<TItem>
  | CollectionSpanSize
  | undefined;

export type ItemTemplateSelectorFn<TItem = Record<string, unknown>> = (
  item: TItem,
  index: number,
  items: readonly TItem[] | ObservableArray<TItem>,
) => string;

export type ItemIdGeneratorFn<TItem = Record<string, unknown>> = (
  item: TItem,
  index: number,
  items: readonly TItem[] | ObservableArray<TItem>,
) => number;

export type LayoutStyleGenerator = (collectionView: CollectionViewBase<any>) => unknown;

export interface CollectionViewItemEventData<TItem = Record<string, unknown>> {
  eventName: string;
  object: CollectionViewBase<TItem>;
  index: number;
  item?: TItem | undefined;
  view?: View | undefined;
  android?: unknown;
  ios?: unknown;
}

export interface CollectionViewScrollEventData<TItem = Record<string, unknown>> {
  eventName: string;
  object: CollectionViewBase<TItem>;
  scrollOffset: number;
  scrollOffsetPercentage: number;
  dx: number;
  dy: number;
  offsetX: number;
  offsetY: number;
  firstVisible: number;
  lastVisible: number;
}

export interface CollectionViewReorderEventData<TItem = Record<string, unknown>> {
  eventName: string;
  object: CollectionViewBase<TItem>;
  index: number;
  targetIndex?: number | undefined;
  data?: TItem | undefined;
  view?: View | undefined;
  returnValue?: boolean | undefined;
}

export const itemLoadingEvent = 'itemLoading';
export const itemDisposingEvent = 'itemDisposing';
export const itemTapEvent = 'itemTap';
export const itemActionEvent = 'itemAction';
export const loadMoreItemsEvent = 'loadMoreItems';
export const scrollEvent = 'scroll';
export const scrollStartEvent = 'scrollStart';
export const scrollEndEvent = 'scrollEnd';
export const displayItemEvent = 'displayItem';
export const dataPopulatedEvent = 'dataPopulated';
export const itemReorderStartingEvent = 'itemReorderStarting';
export const itemReorderStartedEvent = 'itemReorderStarted';
export const itemReorderedEvent = 'itemReordered';

const layoutStyles = new Map<string, LayoutStyleGenerator>();

export function registerLayoutStyle(style: string, generator: LayoutStyleGenerator): void {
  const key = String(style ?? '').trim().toLowerCase();
  if (!key) return;
  layoutStyles.set(key, generator);
}

export function getLayoutStyle(style: string): LayoutStyleGenerator | undefined {
  return layoutStyles.get(String(style ?? '').trim().toLowerCase());
}

function isNativeTemplateDefinition(value: unknown): value is CollectionTemplateDefinition {
  return (
    typeof value === 'object' &&
    value !== null &&
    typeof (value as CollectionTemplateDefinition).name === 'string' &&
    typeof (value as CollectionTemplateDefinition).root === 'object' &&
    (value as CollectionTemplateDefinition).root !== null
  );
}

function isNativeTemplateMap(value: unknown): value is CollectionTemplateMap {
  if (typeof value !== 'object' || value === null || Array.isArray(value)) {
    return false;
  }
  const entries = Object.values(value as Record<string, unknown>);
  if (entries.length === 0) return false;
  return entries.every(
    (entry) =>
      isNativeTemplateDefinition(entry) ||
      (typeof entry === 'object' &&
        entry !== null &&
        typeof (entry as { type?: unknown }).type === 'string'),
  );
}

function parseDimensionSpec(
  value: number | string | { value: number; unit?: string } | undefined,
): { dp?: number; percent?: number } {
  if (value === undefined || value === null) return {};
  if (typeof value === 'number') {
    return Number.isFinite(value) && value > 0 ? { dp: value } : {};
  }
  if (typeof value === 'string') {
    const trimmed = value.trim();
    if (!trimmed || trimmed === 'auto') return {};
    if (trimmed.endsWith('%')) {
      const pct = Number.parseFloat(trimmed.slice(0, -1));
      return Number.isFinite(pct) && pct > 0 ? { percent: pct } : {};
    }
    const dp = Number.parseFloat(trimmed);
    return Number.isFinite(dp) && dp > 0 ? { dp } : {};
  }
  if (typeof value === 'object' && typeof value.value === 'number' && Number.isFinite(value.value)) {
    if (value.unit === '%') {
      const pct = value.value <= 1 ? value.value * 100 : value.value;
      return pct > 0 ? { percent: pct } : {};
    }
    return value.value > 0 ? { dp: value.value } : {};
  }
  return {};
}

function buildFallbackTemplate(name = 'default', span?: CollectionSpanSize): CollectionTemplateDefinition {
  return defineCollectionTemplate(
    name,
    cvRow(
      {
        width: '100%',
        padding: [10, 12],
        alignItems: 'center',
      },
      cvCol(
        { weight: 1 },
        cvText({ bind: 'title', fontSize: 15, bold: true }),
        cvText({ bind: 'subtitle', fontSize: 12 }),
      ),
    ),
    span !== undefined ? { spanSize: span } : {},
  );
}

function normalizeOrientationString(value: unknown): Orientation {
  if (value === 'horizontal' || value === 1 || value === '1') {
    return 'horizontal';
  }
  return 'vertical';
}

function readItemsArray<TItem>(
  items: readonly TItem[] | ObservableArray<TItem> | undefined,
): readonly TItem[] {
  if (!items) return [];
  if (Array.isArray(items)) return items;
  if (typeof (items as ObservableArray<TItem>).toArray === 'function') {
    return (items as ObservableArray<TItem>).toArray();
  }
  const len = items.length ?? 0;
  const out: TItem[] = new Array(len);
  for (let i = 0; i < len; i++) {
    out[i] = (items as ObservableArray<TItem>).getItem(i);
  }
  return out;
}

function getNsCollectionProp<K extends string>(instance: object, name: K): any {
  return Object.getOwnPropertyDescriptor(NsCollectionView.prototype, name)?.get?.call(instance);
}

function setNsCollectionProp<K extends string>(instance: object, name: K, value: unknown): void {
  Object.getOwnPropertyDescriptor(NsCollectionView.prototype, name)?.set?.call(instance, value);
}

/**
 * Drop-in `@nativescript-community/ui-collectionview` base class backed by
 * `@nativescript/core`'s zero-JNI SAB `NsCollectionView`.
 */
export class CollectionViewBase<TItem = Record<string, unknown>> extends NsCollectionView<TItem> {
  static override readonly itemTapEvent = itemTapEvent;
  static override readonly itemActionEvent = itemActionEvent;
  static override readonly loadMoreItemsEvent = loadMoreItemsEvent;
  static override readonly scrollEvent = scrollEvent;
  static readonly itemLoadingEvent = itemLoadingEvent;
  static readonly itemDisposingEvent = itemDisposingEvent;
  static readonly scrollStartEvent = scrollStartEvent;
  static readonly scrollEndEvent = scrollEndEvent;
  static readonly displayItemEvent = displayItemEvent;
  static readonly dataPopulatedEvent = dataPopulatedEvent;
  static readonly itemReorderStartingEvent = itemReorderStartingEvent;
  static readonly itemReorderStartedEvent = itemReorderStartedEvent;
  static readonly itemReorderedEvent = itemReorderedEvent;

  declare items: readonly TItem[] | ObservableArray<TItem> | undefined;
  declare itemTemplate: string | ((item?: TItem) => View) | CollectionTemplateDefinition | undefined;
  declare itemTemplates:
    | string
    | readonly KeyedTemplate[]
    | readonly CollectionTemplateDefinition[]
    | CollectionTemplateMap
    | undefined;
  declare itemTemplateSelector: string | ItemTemplateSelectorFn<TItem> | undefined;
  declare itemIdGenerator: ItemIdGeneratorFn<TItem> | undefined;
  declare colWidth: any;
  declare rowHeight: any;
  declare orientation: Orientation;
  declare spanSize: SpanSizeValue<TItem>;
  declare reorderEnabled: boolean;
  declare isBounceEnabled: boolean;
  declare isItemsSourceIn: boolean;
  declare autoReloadItemOnLayout: boolean;
  declare loadMoreThreshold: number;
  declare itemSpacing: number | undefined;
  declare layoutStyle: string | undefined;
  declare plugins: readonly string[] | undefined;

  private _lastOffsetX = 0;
  private _lastOffsetY = 0;
  private _firstVisible = -1;
  private _lastVisible = -1;
  private _keyedTemplates = new Map<string, KeyedTemplate>();

  constructor() {
    super();
    this.on(NsCollectionView.scrollEvent, (ev: any) => {
      const offsetX = Number(ev.offsetX ?? 0);
      const offsetY = Number(ev.offsetY ?? 0);
      const dx = offsetX - this._lastOffsetX;
      const dy = offsetY - this._lastOffsetY;
      this._lastOffsetX = offsetX;
      this._lastOffsetY = offsetY;
      if (typeof ev.firstVisible === 'number') this._firstVisible = ev.firstVisible;
      if (typeof ev.lastVisible === 'number') this._lastVisible = ev.lastVisible;
      ev.dx = dx;
      ev.dy = dy;
      ev.scrollOffset = this.orientation === 'horizontal' ? offsetX : offsetY;
      ev.scrollOffsetPercentage = 0;
    });
  }

  /** @internal */
  _applyItemsToNative(value: readonly TItem[] | ObservableArray<TItem> | undefined): void {
    const selector = this.itemTemplateSelector;
    if (typeof selector === 'function' && Array.isArray(value)) {
      const keyField = this.templateKeyField || '_template';
      const annotated = value.map((item, idx) => {
        if (item && typeof item === 'object' && !(keyField in (item as Record<string, unknown>))) {
          return { ...(item as Record<string, unknown>), [keyField]: selector(item, idx, value) } as TItem;
        }
        return item;
      });
      setNsCollectionProp(this, 'items', annotated);
    } else {
      setNsCollectionProp(this, 'items', value);
    }
    this.notify({
      eventName: dataPopulatedEvent,
      object: this,
    });
  }

  /** @internal */
  _applyItemTemplateToNative(
    value: string | ((item?: TItem) => View) | CollectionTemplateDefinition | undefined,
  ): void {
    if (isNativeTemplateDefinition(value)) {
      setNsCollectionProp(this, 'templates', [value]);
      return;
    }
    if (value !== undefined && !getNsCollectionProp(this, 'templates')) {
      const fixedSpan =
        typeof this.spanSize === 'number' || this.spanSize === 'full' ? this.spanSize : undefined;
      setNsCollectionProp(this, 'templates', [buildFallbackTemplate('default', fixedSpan)]);
    }
  }

  /** @internal */
  _applyItemTemplatesToNative(
    value:
      | string
      | readonly KeyedTemplate[]
      | readonly CollectionTemplateDefinition[]
      | CollectionTemplateMap
      | undefined,
  ): void {
    this._keyedTemplates.clear();
    if (!value) return;

    if (Array.isArray(value) && value.length > 0 && isNativeTemplateDefinition(value[0])) {
      setNsCollectionProp(this, 'templates', value as readonly CollectionTemplateDefinition[]);
      return;
    }
    if (isNativeTemplateMap(value)) {
      setNsCollectionProp(this, 'templates', value);
      return;
    }
    if (Array.isArray(value)) {
      const defs: CollectionTemplateDefinition[] = [];
      for (const entry of value as readonly KeyedTemplate[]) {
        if (entry && typeof entry.key === 'string') {
          this._keyedTemplates.set(entry.key, entry);
          defs.push(buildFallbackTemplate(entry.key));
        }
      }
      if (defs.length > 0) {
        setNsCollectionProp(this, 'templates', defs);
      }
    }
  }

  /** @internal */
  _applyColWidthToNative(value: number | string | { value: number; unit?: string } | undefined): void {
    const spec = parseDimensionSpec(value);
    if (spec.percent !== undefined) {
      const spans = Math.max(1, Math.round(100 / spec.percent));
      setNsCollectionProp(this, 'spanCount', spans);
      setNsCollectionProp(this, 'colWidth', undefined);
    } else if (spec.dp !== undefined) {
      setNsCollectionProp(this, 'colWidth', spec.dp);
    } else {
      setNsCollectionProp(this, 'colWidth', undefined);
    }
  }

  /** @internal */
  _applyRowHeightToNative(value: number | string | { value: number; unit?: string } | undefined): void {
    const spec = parseDimensionSpec(value);
    setNsCollectionProp(this, 'rowHeight', spec.dp);
  }

  /** @internal */
  _applyOrientationToNative(value: CollectionViewOrientationInput): void {
    setNsCollectionProp(this, 'orientation', normalizeOrientationString(value));
  }

  /** @internal */
  _applySpanSizeToNative(value: SpanSizeValue<TItem>): void {
    if (typeof value === 'number' && Number.isFinite(value) && value >= 1) {
      const templates = getNsCollectionProp(this, 'templates');
      if (Array.isArray(templates) && templates.length > 0) {
        setNsCollectionProp(
          this,
          'templates',
          templates.map((tpl: CollectionTemplateDefinition) => ({ ...tpl, spanSize: Math.trunc(value) })),
        );
      }
    } else if (value === 'full') {
      const templates = getNsCollectionProp(this, 'templates');
      if (Array.isArray(templates) && templates.length > 0) {
        setNsCollectionProp(
          this,
          'templates',
          templates.map((tpl: CollectionTemplateDefinition) => ({ ...tpl, spanSize: 'full' })),
        );
      }
    }
  }

  /** @internal */
  _applyLoadMoreThresholdToNative(value: number): void {
    setNsCollectionProp(this, 'loadMoreThreshold', value);
  }

  /** @internal */
  _applyItemSpacingToNative(value: number | undefined): void {
    setNsCollectionProp(this, 'itemSpacing', value);
  }

  /** Computes the grid span size for a given item/index using the configured `spanSize`. */
  computeSpanSize(item: TItem, index: number): number {
    const s = this.spanSize;
    if (typeof s === 'function') {
      const result = Number(s(item, index));
      return Number.isFinite(result) && result >= 1 ? Math.trunc(result) : 1;
    }
    if (s === 'full') {
      return this.spanCount ?? 1;
    }
    if (typeof s === 'number' && Number.isFinite(s) && s >= 1) {
      return Math.trunc(s);
    }
    return 1;
  }

  /** Returns the item at `index` from either an array or `ObservableArray`. */
  getItemAtIndex(index: number): TItem | undefined {
    const src = this.items;
    if (!src || index < 0) return undefined;
    if (Array.isArray(src)) return src[index];
    if (typeof (src as ObservableArray<TItem>).getItem === 'function') {
      return index < src.length ? (src as ObservableArray<TItem>).getItem(index) : undefined;
    }
    return undefined;
  }

  /** Re-syncs the current items snapshot to the underlying SAB `NsCollectionView`. */
  refresh(): void {
    const current = this.items;
    if (current !== undefined) {
      this._applyItemsToNative(current);
    }
  }

  /** Refreshes currently visible items (re-syncs the item snapshot when backed by SAB). */
  refreshVisibleItems(): void {
    this.refresh();
  }

  /** Re-syncs a single item at `index` via zero-rebind incremental SAB patch. */
  refreshItem(index: number): void {
    const item = this.getItemAtIndex(index);
    if (item !== undefined) {
      this.updateItem(index, item);
    }
  }

  /** Returns the key selected for `item` at `index` via `itemTemplateSelector` or `templateKeyField`. */
  getItemTemplateKey(item: TItem, index: number): string {
    const selector = this.itemTemplateSelector;
    if (typeof selector === 'function' && this.items) {
      return String(selector(item, index, this.items) || 'default');
    }
    if (typeof selector === 'string' && item && typeof item === 'object') {
      const val = (item as Record<string, unknown>)[selector];
      if (typeof val === 'string' && val.length > 0) return val;
    }
    const keyField = this.templateKeyField || '_template';
    if (item && typeof item === 'object') {
      const val = (item as Record<string, unknown>)[keyField];
      if (typeof val === 'string' && val.length > 0) return val;
    }
    return 'default';
  }

  /** Instantiates a JS compat `View` for an item when legacy `KeyedTemplate`s are provided. */
  getViewForItem(index: number): View | undefined {
    const item = this.getItemAtIndex(index);
    if (item === undefined) return undefined;
    const key = this.getItemTemplateKey(item, index);
    const keyed = this._keyedTemplates.get(key);
    let view: View | undefined;
    if (keyed && typeof keyed.createView === 'function') {
      view = keyed.createView();
    } else if (typeof this.itemTemplate === 'function') {
      view = this.itemTemplate(item);
    }
    if (view) {
      view.bindingContext = item;
    }
    this.notify({
      eventName: itemLoadingEvent,
      object: this,
      index,
      item,
      view,
    } as CollectionViewItemEventData<TItem>);
    return view;
  }

  findFirstVisibleItemIndex(): number {
    return this._firstVisible;
  }

  findLastVisibleItemIndex(): number {
    return this._lastVisible;
  }

  isItemAtIndexVisible(index: number): boolean {
    if (this._firstVisible < 0 || this._lastVisible < 0) return false;
    return index >= this._firstVisible && index <= this._lastVisible;
  }

  get horizontalOffset(): number {
    return this._lastOffsetX;
  }

  get verticalOffset(): number {
    return this._lastOffsetY;
  }

  /** Starts drag-reorder programmatically when `reorderEnabled` is true. */
  startDragging(index: number): void {
    if (!this.reorderEnabled) return;
    const item = this.getItemAtIndex(index);
    const startingArgs: CollectionViewReorderEventData<TItem> = {
      eventName: itemReorderStartingEvent,
      object: this,
      index,
      data: item,
      returnValue: true,
    };
    this.notify(startingArgs);
    if (startingArgs.returnValue === false) return;
    this.notify({
      eventName: itemReorderStartedEvent,
      object: this,
      index,
      data: item,
    } as CollectionViewReorderEventData<TItem>);
  }

  /** Reorders an item in-place and emits `itemReordered` + atomic SAB `move` patch. */
  reorderItem(fromIndex: number, toIndex: number): void {
    const list = readItemsArray(this.items);
    if (fromIndex < 0 || toIndex < 0 || fromIndex >= list.length || toIndex >= list.length || fromIndex === toIndex) {
      return;
    }
    const item = list[fromIndex];
    this.batchPatches([{ op: 'move', from: fromIndex, to: toIndex }]);
    this.notify({
      eventName: itemReorderedEvent,
      object: this,
      index: fromIndex,
      targetIndex: toIndex,
      data: item,
    } as CollectionViewReorderEventData<TItem>);
  }
}

export const itemsProperty = new Property<
  CollectionViewBase<any>,
  readonly any[] | ObservableArray<any> | undefined
>({
  name: 'items',
  valueChanged(target, _oldValue, newValue) {
    target._applyItemsToNative(newValue);
  },
});
itemsProperty.register(CollectionViewBase);

export const itemTemplateProperty = new Property<
  CollectionViewBase<any>,
  string | ((item?: any) => View) | CollectionTemplateDefinition | undefined
>({
  name: 'itemTemplate',
  affectsLayout: true,
  valueChanged(target, _oldValue, newValue) {
    target._applyItemTemplateToNative(newValue);
  },
});
itemTemplateProperty.register(CollectionViewBase);

export const itemTemplatesProperty = new Property<
  CollectionViewBase<any>,
  | string
  | readonly KeyedTemplate[]
  | readonly CollectionTemplateDefinition[]
  | CollectionTemplateMap
  | undefined
>({
  name: 'itemTemplates',
  affectsLayout: true,
  valueChanged(target, _oldValue, newValue) {
    target._applyItemTemplatesToNative(newValue);
  },
});
itemTemplatesProperty.register(CollectionViewBase);

export const itemTemplateSelectorProperty = new Property<
  CollectionViewBase<any>,
  string | ItemTemplateSelectorFn<any> | undefined
>({
  name: 'itemTemplateSelector',
});
itemTemplateSelectorProperty.register(CollectionViewBase);

export const itemIdGeneratorProperty = new Property<
  CollectionViewBase<any>,
  ItemIdGeneratorFn<any> | undefined
>({
  name: 'itemIdGenerator',
});
itemIdGeneratorProperty.register(CollectionViewBase);

export const colWidthProperty = new Property<
  CollectionViewBase<any>,
  number | string | { value: number; unit?: string } | undefined
>({
  name: 'colWidth',
  affectsLayout: true,
  valueChanged(target, _oldValue, newValue) {
    target._applyColWidthToNative(newValue);
  },
});
colWidthProperty.register(CollectionViewBase);

export const rowHeightProperty = new Property<
  CollectionViewBase<any>,
  number | string | { value: number; unit?: string } | undefined
>({
  name: 'rowHeight',
  affectsLayout: true,
  valueChanged(target, _oldValue, newValue) {
    target._applyRowHeightToNative(newValue);
  },
});
rowHeightProperty.register(CollectionViewBase);

export const orientationProperty = new Property<CollectionViewBase<any>, Orientation>({
  name: 'orientation',
  defaultValue: 'vertical',
  affectsLayout: true,
  valueConverter: normalizeOrientationString,
  valueChanged(target, _oldValue, newValue) {
    target._applyOrientationToNative(newValue);
  },
});
orientationProperty.register(CollectionViewBase);

export const spanSizeProperty = new Property<CollectionViewBase<any>, SpanSizeValue<any>>({
  name: 'spanSize',
  affectsLayout: true,
  valueChanged(target, _oldValue, newValue) {
    target._applySpanSizeToNative(newValue);
  },
});
spanSizeProperty.register(CollectionViewBase);

/** Alias of `spanSizeProperty` exported for direct community plugin imports. */
export const spanSize = spanSizeProperty;

export const reorderEnabledProperty = new Property<CollectionViewBase<any>, boolean>({
  name: 'reorderEnabled',
  defaultValue: false,
  valueConverter: booleanConverter,
});
reorderEnabledProperty.register(CollectionViewBase);

export const isBounceEnabledProperty = new Property<CollectionViewBase<any>, boolean>({
  name: 'isBounceEnabled',
  defaultValue: true,
  valueConverter: booleanConverter,
});
isBounceEnabledProperty.register(CollectionViewBase);

export const isItemsSourceInProperty = new Property<CollectionViewBase<any>, boolean>({
  name: 'isItemsSourceIn',
  defaultValue: false,
  valueConverter: booleanConverter,
});
isItemsSourceInProperty.register(CollectionViewBase);

export const autoReloadItemOnLayoutProperty = new Property<CollectionViewBase<any>, boolean>({
  name: 'autoReloadItemOnLayout',
  defaultValue: false,
  valueConverter: booleanConverter,
});
autoReloadItemOnLayoutProperty.register(CollectionViewBase);

export const loadMoreThresholdProperty = new Property<CollectionViewBase<any>, number>({
  name: 'loadMoreThreshold',
  defaultValue: 4,
  valueConverter: (v) => {
    const n = Number(v);
    return Number.isFinite(n) && n >= 0 ? Math.trunc(n) : 4;
  },
  valueChanged(target, _oldValue, newValue) {
    target._applyLoadMoreThresholdToNative(newValue);
  },
});
loadMoreThresholdProperty.register(CollectionViewBase);

export const itemSpacingProperty = new Property<CollectionViewBase<any>, number | undefined>({
  name: 'itemSpacing',
  affectsLayout: true,
  valueConverter: (v) => {
    const n = Number.parseFloat(v);
    return Number.isFinite(n) && n >= 0 ? n : undefined;
  },
  valueChanged(target, _oldValue, newValue) {
    target._applyItemSpacingToNative(newValue);
  },
});
itemSpacingProperty.register(CollectionViewBase);

export const layoutStyleProperty = new Property<CollectionViewBase<any>, string | undefined>({
  name: 'layoutStyle',
  affectsLayout: true,
});
layoutStyleProperty.register(CollectionViewBase);

export const pluginsProperty = new Property<CollectionViewBase<any>, readonly string[] | undefined>({
  name: 'plugins',
});
pluginsProperty.register(CollectionViewBase);

/**
 * Drop-in `@nativescript-community/ui-collectionview` `CollectionView` backed by
 * `@nativescript/core`'s zero-JNI SAB `NsCollectionView` (`RecyclerView` on Android).
 */
export class CollectionView<TItem = Record<string, unknown>> extends CollectionViewBase<TItem> {}

let installed = false;

/**
 * Registers `<CollectionView>` for NativeScript XML, Vue, Angular, React, and Solid
 * apps using the single shared `@nativescript/core` SAB `NsCollectionView` engine.
 */
export function install(): typeof CollectionView {
  if (!installed) {
    installed = true;
    registerElement('CollectionView', () => CollectionView);
    registerModule('@nativescript-community/ui-collectionview', () => ({
      CollectionView,
      CollectionViewBase,
      install,
      itemsProperty,
      itemTemplateProperty,
      itemTemplatesProperty,
      itemTemplateSelectorProperty,
      itemIdGeneratorProperty,
      colWidthProperty,
      rowHeightProperty,
      orientationProperty,
      spanSizeProperty,
      spanSize,
      loadMoreItemsEvent,
      itemTapEvent,
      scrollEvent,
    }));
  }
  return CollectionView;
}

export const CollectionViewPlugin = {
  install(app?: { registerElement?: (name: string, resolver: () => unknown) => void }): void {
    install();
    if (app && typeof app.registerElement === 'function') {
      app.registerElement('CollectionView', () => CollectionView);
    }
  },
};

export default CollectionView;
