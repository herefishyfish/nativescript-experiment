import { getAndroidCompatHelpers } from '../../layouts/android-legacy.js';
import { getAndroidExperimentNamespace, parseAndroidLengthParam } from '../../layouts/index.js';
import { StandardLayoutF32Prop } from '../../sab-android.js';
import { resolveDimensionPx, type LengthValue, type View } from '../../view.js';
import { Label } from '../text-base.js';
import {
  getAndroidListGlobals,
  type AndroidExperimentListNamespace,
  type AndroidListViewNative,
  type AndroidNativeView,
  type AndroidViewGroup,
  type ItemEventData,
  type ListViewHost,
} from './types.js';

const ITEM_LOADING_EVENT = 'itemLoading';
const ITEM_TAP_EVENT = 'itemTap';
const LOAD_MORE_ITEMS_EVENT = 'loadMoreItems';

export function asAndroidListViewNative(value: unknown): AndroidListViewNative | undefined {
  if (value !== null && typeof value === 'object') {
    return value as AndroidListViewNative;
  }
  return undefined;
}

export function syncAndroidViewTypeCount(host: ListViewHost): void {
  if (!host._isAndroidNativeListView() || !host._androidAdapter) {
    return;
  }
  const newCount = Math.max(1, host._itemTemplatesInternal.length);
  if (newCount !== host._androidViewTypeCount) {
    host._androidViewTypeCount = newCount;
    host._realizedItems.clear();
    host._realizedTemplates.clear();
    host._realizedTemplateKeysByNative.clear();
    asAndroidListViewNative(host.nativeViewProtected)?.setAdapter?.(host._androidAdapter);
  }
}

export function initAndroidListViewAdapter(host: ListViewHost): void {
  const native = asAndroidListViewNative(host.nativeViewProtected);
  if (!native) {
    return;
  }
  const g = getAndroidListGlobals();
  const nsExp = getAndroidExperimentNamespace() as AndroidExperimentListNamespace | null;

  if (nsExp?.NsListViewAdapter && nsExp?.NsListViewAdapterDelegate) {
    host._androidAdapterDelegate = new nsExp.NsListViewAdapterDelegate({
      getCount(): number {
        return host._getItemsCount();
      },
      getItemId(position: number): unknown {
        const item = host._getDataItem(position);
        const rawId = Number(host._itemIdGenerator(item, position, host.items));
        const safeId = Number.isFinite(rawId) ? Math.trunc(rawId) : position;
        return typeof g.long === 'function' ? g.long(safeId) : safeId;
      },
      getViewTypeCount(): number {
        return Math.max(1, host._itemTemplatesInternal.length);
      },
      getItemViewType(position: number): number {
        const tpl = host._getItemTemplate(position);
        const idx = host._itemTemplatesInternal.indexOf(tpl);
        return idx >= 0 ? idx : 0;
      },
      getView(position: number, convertView: AndroidViewGroup | null | undefined, _parent: unknown): unknown {
        return getAndroidRowView(host, position, convertView);
      },
    });
    host._androidAdapter = new nsExp.NsListViewAdapter(host._androidAdapterDelegate);
    if (typeof host._androidAdapter.setHasCustomItemId === 'function') {
      host._androidAdapter.setHasCustomItemId(host._hasCustomItemId);
    } else {
      host._androidAdapter.hasCustomItemId = host._hasCustomItemId;
    }
    host._androidViewTypeCount = Math.max(1, host._itemTemplatesInternal.length);
    native.setAdapter?.(host._androidAdapter);
  }

  const OnItemClickListener = g.android?.widget?.AdapterView?.OnItemClickListener;
  if (OnItemClickListener && typeof native.setOnItemClickListener === 'function') {
    host._androidItemClickListener = new OnItemClickListener({
      onItemClick(_parent: unknown, view: unknown, position: number, _id: number) {
        const realized = host._realizedItems.get(view) ?? host._realizedViews[position];
        host.notify<ItemEventData>({
          eventName: ITEM_TAP_EVENT,
          object: host,
          index: position,
          view: realized,
          android: view,
          ios: undefined,
        });
      },
    });
    native.setOnItemClickListener(host._androidItemClickListener);
  }
}

export function disposeAndroidListViewAdapter(host: ListViewHost): void {
  const native = asAndroidListViewNative(host.nativeViewProtected);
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
  host._androidAdapter = undefined;
  host._androidAdapterDelegate = undefined;
  host._androidItemClickListener = undefined;
  host._realizedItems.clear();
  host._realizedTemplates.clear();
  host._realizedTemplateKeysByNative.clear();
  host._wrapperLpSig.clear();
  host._wrapperBoundNodeId.clear();
}

export function notifyAndroidAdapter(host: ListViewHost): void {
  const native = asAndroidListViewNative(host.nativeViewProtected);
  native?.getAdapter?.()?.notifyDataSetChanged?.();
}

export function syncRowChildToWrapper(
  host: ListViewHost,
  child: View,
  wrapper: AndroidViewGroup | null | undefined,
): void {
  const childNative = child.nativeViewProtected;
  if (!childNative || !wrapper) {
    return;
  }
  const density = host._getListAndroidDensity();
  const w = parseAndroidLengthParam(child.width, density);
  const h = parseAndroidLengthParam(child.height, density);
  const rowH =
    host.rowHeight !== 'auto' && host.rowHeight !== undefined
      ? parseAndroidLengthParam(host.rowHeight, density)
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
  if (host._wrapperLpSig.get(wrapper) === sig) {
    return;
  }
  host._wrapperLpSig.set(wrapper, sig);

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

export function getAndroidRowView(
  host: ListViewHost,
  position: number,
  convertView: AndroidViewGroup | null | undefined,
): AndroidViewGroup | undefined {
  const g = getAndroidListGlobals();
  const nsExp = getAndroidExperimentNamespace() as AndroidExperimentListNamespace | null;
  const dataItem = host._getDataItem(position);
  const template = host._getItemTemplate(position);
  const templateKey = template.key;

  let wrapper: AndroidViewGroup | undefined = convertView ?? undefined;
  let view: View | undefined;
  let isReused = false;

  if (wrapper !== undefined) {
    const existing = host._realizedItems.get(wrapper);
    if (existing) {
      view = existing;
      isReused = true;
    }
  } else {
    const NsStack = nsExp?.NsStackLayout;
    const LinearLayout = g.android?.widget?.LinearLayout;
    wrapper =
      typeof NsStack === 'function'
        ? new NsStack(host._context)
        : typeof LinearLayout === 'function'
          ? new LinearLayout(host._context)
          : undefined;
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
    eventName: ITEM_LOADING_EVENT,
    object: host,
    index: position,
    view,
    android: wrapper,
    ios: undefined,
  };
  host.notify(args);

  let finalView = args.view;
  if (!finalView) {
    const fallback = new Label();
    fallback.text = dataItem === null || dataItem === undefined ? '' : String(dataItem);
    finalView = fallback;
  }

  if (finalView !== view) {
    if (view && view.parent === host) {
      host.removeChild(view);
    }
    if (finalView.bindingContext !== dataItem) {
      finalView.bindingContext = dataItem;
    }
  }

  if (finalView.parent !== host) {
    host.addChild(finalView);
  } else if (host._isAddedToNativeVisualTree && !finalView._isAddedToNativeVisualTree) {
    finalView._setupUI(host.kernelHost);
    if (host.isLoaded && !finalView.isLoaded) {
      finalView.onLoaded();
    }
  }

  const helpers = getAndroidCompatHelpers();
  const sabSession = finalView._sabSession;
  let boundViaNodeId = false;
  if (
    wrapper !== undefined &&
    finalView._sabNodeId !== 0 &&
    !finalView._sabHosted &&
    finalView._nativeView === undefined &&
    sabSession !== null &&
    sabSession.provider != null &&
    helpers !== null &&
    typeof helpers.bindListRowByNodeId === 'function'
  ) {
    if (host.rowHeight !== 'auto' && host.rowHeight !== undefined) {
      sabSession.setLengthF32(finalView._sabNodeId, StandardLayoutF32Prop.HEIGHT, host.rowHeight);
    }
    sabSession.flushIfPending();
    if (host._wrapperBoundNodeId.get(wrapper) === finalView._sabNodeId) {
      boundViaNodeId = true;
    } else if (helpers.bindListRowByNodeId(sabSession.provider, wrapper, finalView._sabNodeId)) {
      host._wrapperBoundNodeId.set(wrapper, finalView._sabNodeId);
      host._wrapperLpSig.delete(wrapper);
      boundViaNodeId = true;
    }
  }

  if (!boundViaNodeId && wrapper !== undefined) {
    const childNative = finalView.nativeViewProtected as AndroidNativeView | undefined;
    if (childNative) {
      const existingParent = childNative.getParent?.();
      if (existingParent !== wrapper) {
        if (existingParent && typeof existingParent.removeView === 'function') {
          existingParent.removeView(childNative);
        }
        wrapper.removeAllViews?.();
        wrapper.addView?.(childNative);
        host._wrapperLpSig.delete(wrapper);
        host._wrapperBoundNodeId.delete(wrapper);
      }
      syncRowChildToWrapper(host, finalView, wrapper);
    }
  }

  if (wrapper !== undefined) {
    const prevKey = host._realizedTemplateKeysByNative.get(wrapper);
    if (prevKey !== undefined && prevKey !== templateKey) {
      host._realizedTemplates.get(prevKey)?.delete(wrapper);
    }
    host._realizedTemplateKeysByNative.set(wrapper, templateKey);
    host._realizedItems.set(wrapper, finalView);
    let tplMap = host._realizedTemplates.get(templateKey);
    if (!tplMap) {
      tplMap = new Map<unknown, View>();
      host._realizedTemplates.set(templateKey, tplMap);
    }
    tplMap.set(wrapper, finalView);
  }
  host._realizedViews[position] = finalView;

  const count = host._getItemsCount();
  if (count > 0 && position === count - 1) {
    host._reachedEnd = true;
    if (!host._loadMoreEmittedForDataset && host.hasListeners(LOAD_MORE_ITEMS_EVENT)) {
      host._loadMoreEmittedForDataset = true;
      host._emitLoadMoreItems();
    }
  }

  return wrapper;
}
