import type { KeyedTemplate } from '../../builder/builder.js';
import type { EventData } from '../../observable.js';
import type { LengthValue, View } from '../../view.js';

export interface ItemsSource {
  readonly length: number;
  // eslint-disable-next-line @typescript-eslint/no-explicit-any
  getItem(index: number): any;
}

export interface ItemEventData extends EventData {
  index: number;
  view: View | undefined;
  // eslint-disable-next-line @typescript-eslint/no-explicit-any
  ios?: any;
  // eslint-disable-next-line @typescript-eslint/no-explicit-any
  android?: any;
}

// eslint-disable-next-line @typescript-eslint/no-explicit-any
export type ListViewItemsSource = any[] | ItemsSource | null | undefined;
// eslint-disable-next-line @typescript-eslint/no-explicit-any
export type ListViewItemIdGenerator = (item: any, index: number, items: any) => number;
// eslint-disable-next-line @typescript-eslint/no-explicit-any
export type ListViewTemplateSelectorFn = (item: any, index: number, items: any) => string;

export type ListViewTemplateParseFn = (value: string, context?: unknown) => View;
export type ListViewMultiTemplateParseFn = (value: string, context?: unknown) => KeyedTemplate[];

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

export function getListViewParseTemplate(): ListViewTemplateParseFn | null {
  return listViewParseTemplate;
}

export function getListViewParseMultipleTemplates(): ListViewMultiTemplateParseFn | null {
  return listViewParseMultipleTemplates;
}

export interface AndroidViewTreeObserver {
  isAlive?: () => boolean;
  addOnGlobalLayoutListener?: (listener: unknown) => void;
  removeOnGlobalLayoutListener?: (listener: unknown) => void;
}

export interface AndroidNativeView {
  getParent?: () => AndroidViewGroup | null | undefined;
  getViewTreeObserver?: () => AndroidViewTreeObserver | null | undefined;
  getMeasuredHeight?: () => number;
}

export interface AndroidViewGroup extends AndroidNativeView {
  addView?: (child: unknown) => void;
  removeView?: (child: unknown) => void;
  removeAllViews?: () => void;
  applyChildLayoutParams?: (
    child: unknown,
    wPx: number,
    hPx: number,
    wPct: number,
    hPct: number,
    mL: number,
    mT: number,
    mR: number,
    mB: number,
    hAlign: number,
    vAlign: number,
    minW: number,
    minH: number,
  ) => void;
  setChildMaxSize?: (
    child: unknown,
    maxWPx: number,
    maxHPx: number,
    maxWPct: number,
    maxHPct: number,
  ) => void;
}

export interface AndroidListViewAdapter {
  setHasCustomItemId?: (hasCustom: boolean) => void;
  hasCustomItemId?: boolean;
  notifyDataSetChanged?: () => void;
}

export interface AndroidListViewNative extends AndroidViewGroup {
  setAdapter?: (adapter: AndroidListViewAdapter | null) => void;
  getAdapter?: () => AndroidListViewAdapter | null | undefined;
  setOnItemClickListener?: (listener: unknown) => void;
  setPadding?: (left: number, top: number, right: number, bottom: number) => void;
  getPaddingLeft?: () => number;
  getPaddingRight?: () => number;
  getPaddingBottom?: () => number;
  getFirstVisiblePosition?: () => number;
  getLastVisiblePosition?: () => number;
  setSelection?: (index: number) => void;
  smoothScrollToPosition?: (index: number) => void;
}

export interface AndroidAdapterDelegateConfig {
  getCount(): number;
  getItemId(position: number): unknown;
  getViewTypeCount(): number;
  getItemViewType(position: number): number;
  getView(position: number, convertView: AndroidViewGroup | null | undefined, parent: unknown): unknown;
}

export interface AndroidExperimentListNamespace {
  NsListViewAdapter?: new (delegate: unknown) => AndroidListViewAdapter;
  NsListViewAdapterDelegate?: new (config: AndroidAdapterDelegateConfig) => unknown;
  NsStackLayout?: new (context: unknown) => AndroidViewGroup;
}

export interface AndroidListGlobals {
  long?: (value: number) => unknown;
  android?: {
    widget?: {
      AdapterView?: {
        OnItemClickListener?: new (impl: {
          onItemClick(parent: unknown, view: unknown, position: number, id: number): void;
        }) => unknown;
      };
      LinearLayout?: new (context: unknown) => AndroidViewGroup;
    };
    view?: {
      ViewTreeObserver?: {
        OnGlobalLayoutListener?: new (impl: { onGlobalLayout(): void }) => unknown;
      };
    };
  };
}

export function getAndroidListGlobals(): AndroidListGlobals {
  return globalThis as AndroidListGlobals;
}

export interface ListViewHost extends View {
  readonly items: ListViewItemsSource;
  readonly rowHeight: LengthValue;
  readonly sectioned: boolean;
  readonly stickyHeader: boolean;
  readonly stickyHeaderTemplate: string | (() => View) | undefined;
  readonly stickyHeaderHeight: LengthValue;
  readonly _itemTemplatesInternal: KeyedTemplate[];
  readonly _realizedItems: Map<unknown, View>;
  readonly _realizedTemplates: Map<string, Map<unknown, View>>;
  readonly _realizedTemplateKeysByNative: Map<unknown, string>;
  readonly _wrapperLpSig: Map<unknown, string>;
  readonly _wrapperBoundNodeId: Map<unknown, number>;
  readonly _realizedViews: View[];
  readonly _itemIdGenerator: ListViewItemIdGenerator;
  readonly _hasCustomItemId: boolean;

  _realizedTemplateKeys: string[];
  _androidAdapter: AndroidListViewAdapter | undefined;
  _androidAdapterDelegate: unknown;
  _androidItemClickListener: unknown;
  _androidViewTypeCount: number;
  _stickyHeaderView: View | undefined;
  _stickyHeaderGlobalLayoutListener: unknown;
  _stickyHeaderObserverView: AndroidNativeView | undefined;
  _stickyHeaderOverlayParent: AndroidViewGroup | undefined;
  _reachedEnd: boolean;
  _loadMoreEmittedForDataset: boolean;

  _isAndroidNativeListView(): boolean;
  _getListAndroidDensity(): number;
  _getItemsCount(): number;
  _getDataItem(index: number): unknown;
  _getItemTemplate(index: number): KeyedTemplate;
  _emitLoadMoreItems(): void;
  _recycleView(key: string, view: View): void;
  _dequeueRecycledView(key: string): View | undefined;
  _setRealizedState(views: View[], keys: string[]): void;
}
