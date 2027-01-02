import { resolveDimensionPx, type View } from '../../view.js';
import { Label } from '../text-base.js';
import { notifyAndroidAdapter } from './android-row.js';
import type { ItemEventData, ListViewHost } from './types.js';

const ITEM_LOADING_EVENT = 'itemLoading';
const LOAD_MORE_ITEMS_EVENT = 'loadMoreItems';

export function estimateItemHeight(host: ListViewHost, sampleView?: View): number {
  const explicitRow = resolveDimensionPx(host.rowHeight, Number.NaN);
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

export function getViewportHeight(host: ListViewHost): number {
  const measured = host.getMeasuredHeight();
  if (measured > 0) return measured;
  const explicit = resolveDimensionPx(host.height, Number.NaN);
  if (explicit !== null && explicit > 0) return explicit;
  return 800;
}

export function layoutItemView(host: ListViewHost, view: View, index: number): void {
  const availW = host.getMeasuredWidth() || resolveDimensionPx(host.width, Number.NaN) || 400;
  const explicitRowH = resolveDimensionPx(host.rowHeight, Number.NaN);
  const measured = view._measure(availW, explicitRowH ?? Number.NaN);
  const itemH = explicitRowH ?? (measured.height || estimateItemHeight(host, view));
  const itemW = Math.max(measured.width, availW);
  view._arrange(0, index * itemH, itemW, itemH);
}

export function refreshHeadlessListView(host: ListViewHost, count: number): void {
  if (count === 0) {
    for (let i = 0; i < host._realizedViews.length; i++) {
      const view = host._realizedViews[i]!;
      const key = host._realizedTemplateKeys[i] ?? 'default';
      host._recycleView(key, view);
    }
    host._setRealizedState([], []);
    host._realizedItems.clear();
    host._realizedTemplates.clear();
    host._reachedEnd = false;
    notifyAndroidAdapter(host);
    return;
  }

  const prevViews = host._realizedViews;
  const prevKeys = host._realizedTemplateKeys;
  const nextRealized: View[] = [];
  const nextKeys: string[] = [];

  host._realizedItems.clear();
  host._realizedTemplates.clear();

  for (let i = 0; i < count; i++) {
    const dataItem = host._getDataItem(i);
    const template = host._getItemTemplate(i);
    const templateKey = template.key;

    let view: View | undefined;
    let isReused = false;
    if (i < prevViews.length && prevKeys[i] === templateKey) {
      view = prevViews[i];
      isReused = true;
    } else {
      if (i < prevViews.length && prevViews[i]) {
        host._recycleView(prevKeys[i] ?? 'default', prevViews[i]!);
      }
      const pooled = host._dequeueRecycledView(templateKey);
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
      eventName: ITEM_LOADING_EVENT,
      object: host,
      index: i,
      view,
      android: view?.nativeViewProtected,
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
        host._recycleView(templateKey, view);
      }
      finalView.bindingContext = dataItem;
    }

    if (finalView.parent !== host) {
      host.addChild(finalView);
    }

    layoutItemView(host, finalView, i);

    nextRealized.push(finalView);
    nextKeys.push(templateKey);

    const mapKey = finalView.nativeViewProtected ?? finalView;
    host._realizedItems.set(mapKey, finalView);
    let tplMap = host._realizedTemplates.get(templateKey);
    if (!tplMap) {
      tplMap = new Map<unknown, View>();
      host._realizedTemplates.set(templateKey, tplMap);
    }
    tplMap.set(mapKey, finalView);
  }

  for (let i = count; i < prevViews.length; i++) {
    const stale = prevViews[i];
    if (stale) {
      host._recycleView(prevKeys[i] ?? 'default', stale);
    }
  }

  host._setRealizedState(nextRealized, nextKeys);
  notifyAndroidAdapter(host);

  const itemHeight = estimateItemHeight(host, nextRealized[0]);
  const viewportH = getViewportHeight(host);
  const visibleCapacity = Math.max(1, Math.ceil(viewportH / itemHeight));
  host._reachedEnd = count > 0 && count <= visibleCapacity;
  if (
    host._reachedEnd &&
    !host._loadMoreEmittedForDataset &&
    host.hasListeners(LOAD_MORE_ITEMS_EVENT)
  ) {
    host._loadMoreEmittedForDataset = true;
    host._emitLoadMoreItems();
  }
}
