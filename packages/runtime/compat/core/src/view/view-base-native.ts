/**
 * Platform-agnostic native-view hosting, parent/child native attachment, window
 * resolution, and `requestLayout` helpers for `ViewBase`.
 *
 * Delegates Windows WinUI 3 and Android SAB checks through `ViewPlatformRegistry`
 * so `ViewBase` carries zero hard imports of platform host modules.
 */

import type { WindowsNativeWindow } from '../windows-winui.js';
import { ViewPlatformRegistry } from './platform-registry.js';
import type { ViewBase } from './view-base.js';
import {
  isAdapterContainerNativeView,
  isHostableNativeView,
  placeholders,
  viewState,
  type NativeViewPlaceholder,
} from './view-types.js';

export function isViewBaseAndroidEnv(view: ViewBase): boolean {
  if (viewState.nativeViewBridge?.platform === 'android' || view._sabSession !== null) {
    return true;
  }
  const sabHooks = ViewPlatformRegistry.getAndroidSabHooks();
  if (sabHooks !== null && sabHooks.getActiveStandardSabSession() !== null) {
    return true;
  }
  return typeof (globalThis as Record<string, unknown>)['android'] !== 'undefined';
}

export function isViewBaseWindowsEnv(): boolean {
  return ViewPlatformRegistry.getWinUIHooks()?.isWindowsWinUIRuntime() ?? false;
}

export function getViewBaseNativeWindow(view: ViewBase): WindowsNativeWindow | undefined {
  let cursor: ViewBase | undefined = view;
  while (cursor) {
    if (cursor._nativeWindow) {
      return cursor._nativeWindow;
    }
    cursor = cursor._parent;
  }
  const winui = ViewPlatformRegistry.getWinUIHooks();
  if (winui !== null && winui.isWindowsWinUIRuntime()) {
    return winui.getActiveNativeWindow() ?? undefined;
  }
  return undefined;
}

export function syncHostedNativeViewOnViewBase(view: ViewBase): void {
  const value = view._nativeView;
  if (value === view._hostedNativeView) {
    return;
  }
  if (view._sabSession !== null && view._sabNodeId !== 0 && view._sabHosted) {
    if (isHostableNativeView(value)) {
      view._sabSession.adoptNativeView(view._sabNodeId, value);
      view._hostedNativeView = value;
    } else if (view._hostedNativeView !== undefined) {
      view._sabSession.adoptNativeView(view._sabNodeId, null);
      view._hostedNativeView = undefined;
    }
    return;
  }
  const host = view.kernelHost;
  if (host === null || view.nodeId === 0 || host.setHostAdoptView === undefined) {
    return;
  }
  const bridge = viewState.nativeViewBridge;
  if (bridge !== null && isHostableNativeView(value)) {
    host.setHostAdoptView(view.nodeId, bridge.registerNativeView(value));
    view._hostedNativeView = value;
  } else if (view._hostedNativeView !== undefined) {
    host.setHostAdoptView(view.nodeId, 0);
    view._hostedNativeView = undefined;
  }
}

export function createDefaultNativeViewOnViewBase(view: ViewBase): unknown {
  const winui = ViewPlatformRegistry.getWinUIHooks();
  if (view.kernelHost === null && winui !== null && winui.isWindowsWinUIRuntime()) {
    const grid = winui.createWinUIGrid();
    if (grid !== undefined) {
      return grid;
    }
  }
  const placeholder: NativeViewPlaceholder = {
    nodeId: view.nodeId,
    widgetOpcode: view._widgetOpcode,
    view,
  };
  placeholders.add(placeholder);
  return placeholder;
}

export function attachChildNativeViewOnViewBase(
  parent: ViewBase,
  child: ViewBase,
  atIndex?: number,
): void {
  if (child._sabNodeId === 0 && !isHostableNativeView(child._nativeView, parent._nativeView)) {
    return;
  }
  const parentNative = parent.nativeViewProtected as
    | { addView?: (v: unknown, idx?: number) => void }
    | undefined;
  const childNative = child.nativeViewProtected;
  const winui = ViewPlatformRegistry.getWinUIHooks();
  if (
    winui !== null &&
    parentNative &&
    winui.isWinUIPanel(parentNative) &&
    isHostableNativeView(childNative, parentNative)
  ) {
    winui.attachWinUIChild(parentNative, childNative, atIndex);
    return;
  }
  if (winui !== null && winui.isWindowsWinUIRuntime()) {
    return;
  }
  if (
    !parentNative ||
    typeof parentNative.addView !== 'function' ||
    isAdapterContainerNativeView(parentNative) ||
    !isHostableNativeView(childNative, parentNative)
  ) {
    return;
  }
  if (atIndex !== undefined && atIndex >= 0 && atIndex < parent._children.length) {
    parentNative.addView(childNative, atIndex);
  } else {
    parentNative.addView(childNative);
  }
}

export function detachChildNativeViewOnViewBase(parent: ViewBase, child: ViewBase): void {
  const parentNative = parent.nativeViewProtected as
    | { removeView?: (v: unknown) => void }
    | undefined;
  const childNative = child.nativeViewProtected as
    | { getParent?: () => { removeView?: (v: unknown) => void } | null }
    | undefined;
  const winui = ViewPlatformRegistry.getWinUIHooks();
  if (
    winui !== null &&
    parentNative &&
    winui.isWinUIPanel(parentNative) &&
    isHostableNativeView(childNative, parentNative)
  ) {
    winui.detachWinUIChild(parentNative, childNative);
    return;
  }
  if (winui !== null && winui.isWindowsWinUIRuntime()) {
    return;
  }
  const actualParent =
    childNative && typeof childNative.getParent === 'function'
      ? childNative.getParent()
      : null;
  if (
    actualParent &&
    typeof actualParent.removeView === 'function' &&
    !isAdapterContainerNativeView(actualParent) &&
    isHostableNativeView(childNative, actualParent)
  ) {
    actualParent.removeView(childNative);
    return;
  }
  if (child._sabNodeId === 0 && !isHostableNativeView(child._nativeView, parent._nativeView)) {
    return;
  }
  if (
    !parentNative ||
    typeof parentNative.removeView !== 'function' ||
    isAdapterContainerNativeView(parentNative) ||
    !isHostableNativeView(childNative, parentNative)
  ) {
    return;
  }
  parentNative.removeView(childNative);
}

export function requestLayoutOnViewBase(view: ViewBase): void {
  if (view.kernelHost !== null && view.nodeId !== 0) {
    view.kernelHost.markDirty(view.nodeId);
    return;
  }
  if (isViewBaseWindowsEnv()) {
    return;
  }
  const native = view._nativeView as { requestLayout?: () => void } | undefined;
  if (native && typeof native.requestLayout === 'function') {
    native.requestLayout();
  }
}

export function eachViewBaseDescendant(
  root: ViewBase,
  callback: (child: ViewBase) => boolean,
): void {
  let stopped = false;
  const visit = (node: ViewBase): void => {
    if (!node || typeof node.eachChild !== 'function') {
      return;
    }
    node.eachChild((child) => {
      if (stopped) {
        return false;
      }
      if (!child || typeof child !== 'object') {
        return true;
      }
      if (callback(child) === false) {
        stopped = true;
        return false;
      }
      visit(child);
      return !stopped;
    });
  };
  visit(root);
}

export function getViewBaseById<T extends ViewBase = ViewBase>(
  root: ViewBase,
  id: string,
): T | undefined {
  if (root.id === id) {
    return root as unknown as T;
  }
  let found: ViewBase | undefined;
  eachViewBaseDescendant(root, (child) => {
    if (child.id === id) {
      found = child;
      return false;
    }
    return true;
  });
  return found as T | undefined;
}

export function childIndexToNativeChildIndexOnViewBase(
  view: ViewBase,
  index?: number,
): number {
  const target =
    index === undefined || index < 0 ? view._children.length : Math.min(index, view._children.length);
  let nativeIdx = 0;
  for (let i = 0; i < target; i++) {
    const child = view._children[i] as (ViewBase & { _getNativeViewsCount?: () => number }) | undefined;
    if (!child) continue;
    nativeIdx += typeof child._getNativeViewsCount === 'function' ? child._getNativeViewsCount() : 1;
  }
  return nativeIdx;
}

export function installViewBasePrototypeDefaults(ViewBaseCtor: { prototype: ViewBase }): void {
  const proto = ViewBaseCtor.prototype as unknown as Record<string, unknown>;
  proto['defaultVisualState'] = 'normal';
  proto['_id'] = '';
  proto['_className'] = '';
  proto['_cssType'] = undefined;
  proto['_cssClasses'] = undefined;
  proto['_systemCssClasses'] = undefined;
  proto['_style'] = undefined;
  proto['_styleScope'] = undefined;
  proto['_activeCssScope'] = undefined;
  proto['_hasInheritedProps'] = false;
  proto['_hasInheritedFromParent'] = false;
  ViewBaseCtor.prototype.recycleNativeView = 'auto';
  proto['_modalParent'] = undefined;
  proto['_modal'] = undefined;
  proto['_isModalRootView'] = false;
  proto['_closeModalCallback'] = undefined;
  proto['_hostedNativeView'] = undefined;
  proto['_nativeWindow'] = undefined;
  proto['_onCssStateChanged'] = undefined;
  proto['_onMasonCssStateChanged'] = undefined;
  proto['_standardSabOpcode'] = 0;
  (ViewBaseCtor.prototype.eachChild as { _usesChildrenArray?: boolean })._usesChildrenArray = true;
}
