import { getAndroidCompatHelpers } from '../../layouts/android-legacy.js';
import { parseAndroidLengthParam } from '../../layouts/index.js';
import type { View } from '../../view.js';
import { Label } from '../text-base.js';
import {
  getAndroidListGlobals,
  getListViewParseTemplate,
  type AndroidListViewNative,
  type AndroidNativeView,
  type AndroidViewGroup,
  type ListViewHost,
} from './types.js';

function asAndroidNativeView(value: unknown): AndroidNativeView | undefined {
  if (value !== null && typeof value === 'object') {
    return value as AndroidNativeView;
  }
  return undefined;
}

function asAndroidViewGroup(value: unknown): AndroidViewGroup | undefined {
  if (value !== null && typeof value === 'object') {
    return value as AndroidViewGroup;
  }
  return undefined;
}

export function removeStickyHeaderGlobalListener(host: ListViewHost): void {
  const listener = host._stickyHeaderGlobalLayoutListener;
  host._stickyHeaderGlobalLayoutListener = undefined;
  if (!listener) {
    host._stickyHeaderObserverView = undefined;
    return;
  }
  const candidates: Array<AndroidNativeView | undefined> = [
    host._stickyHeaderObserverView,
    asAndroidNativeView(host._stickyHeaderView?.nativeViewProtected),
    asAndroidNativeView(host.nativeViewProtected),
    host._stickyHeaderOverlayParent,
  ];
  host._stickyHeaderObserverView = undefined;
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

export function teardownAndroidStickyHeader(host: ListViewHost): void {
  removeStickyHeaderGlobalListener(host);
  const header = host._stickyHeaderView;
  host._stickyHeaderView = undefined;
  const overlayParent = host._stickyHeaderOverlayParent;
  host._stickyHeaderOverlayParent = undefined;
  if (header) {
    const headerNative = asAndroidNativeView(header.nativeViewProtected);
    if (headerNative && overlayParent) {
      try {
        overlayParent.removeView?.(headerNative);
      } catch {
        // ignore
      }
    }
    if (header.parent === host) {
      host.removeChild(header);
    } else if (header._isAddedToNativeVisualTree) {
      header._tearDownUI(true);
    }
  }
}

export function ensureAndroidStickyHeader(host: ListViewHost): void {
  if (!host._isAndroidNativeListView() || !host.sectioned || !host.stickyHeader) {
    return;
  }
  const count = host._getItemsCount();
  if (count === 0) {
    return;
  }
  if (!host._stickyHeaderView) {
    let headerView: View | undefined;
    const parseTemplate = getListViewParseTemplate();
    if (typeof host.stickyHeaderTemplate === 'function') {
      headerView = host.stickyHeaderTemplate();
    } else if (
      typeof host.stickyHeaderTemplate === 'string' &&
      host.stickyHeaderTemplate.trim().length > 0 &&
      parseTemplate
    ) {
      headerView = parseTemplate(host.stickyHeaderTemplate, host);
    }
    if (!headerView) {
      headerView = new Label();
    }
    headerView.bindingContext = host._getDataItem(0);
    host._stickyHeaderView = headerView;
    host.addChild(headerView);

    const headerNative = asAndroidNativeView(headerView.nativeViewProtected);
    const listNative = asAndroidNativeView(host.nativeViewProtected);
    const parentNative = asAndroidViewGroup(
      listNative?.getParent?.() ?? host.parent?.nativeViewProtected,
    );
    if (headerNative && parentNative && typeof parentNative.addView === 'function') {
      if (headerNative.getParent?.() !== parentNative) {
        headerNative.getParent?.()?.removeView?.(headerNative);
        parentNative.addView(headerNative);
      }
      host._stickyHeaderOverlayParent = parentNative;
      const density = host._getListAndroidDensity();
      const explicitH = parseAndroidLengthParam(host.stickyHeaderHeight, density);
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
    addListViewPadding(host);
  } else {
    updateStickyHeader(host, 0);
  }
}

export function addListViewPadding(host: ListViewHost): void {
  const header = host._stickyHeaderView;
  const headerNative = asAndroidNativeView(header?.nativeViewProtected);
  const listNative = host.nativeViewProtected as AndroidListViewNative | undefined;
  if (!headerNative || !listNative) {
    return;
  }
  const g = getAndroidListGlobals();
  let lastHeaderHeight = -1;
  const applyPadding = (): boolean => {
    try {
      if (
        host._stickyHeaderView !== header ||
        header?.nativeViewProtected !== headerNative ||
        host.nativeViewProtected !== listNative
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

  removeStickyHeaderGlobalListener(host);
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
          if (host._stickyHeaderGlobalLayoutListener === listener) {
            host._stickyHeaderGlobalLayoutListener = undefined;
            host._stickyHeaderObserverView = undefined;
          }
        }
      },
    });
    host._stickyHeaderGlobalLayoutListener = listener;
    host._stickyHeaderObserverView = headerNative;
    headerNative.getViewTreeObserver?.()?.addOnGlobalLayoutListener?.(listener);
  }
}

export function updateStickyHeader(host: ListViewHost, sectionIndex: number): void {
  if (!host._stickyHeaderView) {
    return;
  }
  const sectionItem = host._getDataItem(sectionIndex);
  if (host._stickyHeaderView.bindingContext === sectionItem) {
    host._stickyHeaderView.bindingContext = null;
  }
  host._stickyHeaderView.bindingContext = sectionItem;
}
