/**
 * `@nativescript/core`-compatible `ProxyViewContainer`.
 *
 * Logical grouping container with NO native view of its own: children are attached
 * directly to the nearest non-proxy ancestor's native visual tree (Android `ViewGroup`
 * or kernel host) at the exact flattened native child index, and layout properties
 * set on the proxy are forwarded to children that have not overridden them.
 *
 * Zero MasonKit dependency; works identically headlessly in Node/Vitest and on Android.
 */

import { ensureViewBaseBindingSupport } from '../builder/binding-builder.js';
import { hasAnyCssScopesOrAppCss } from '../css/css-tree.js';
import { LayoutBase } from '../layouts/layout-base.js';
import { Property, getInheritedProperties } from '../properties.js';
import { BACKEND_MASON, MasonSabOpcode, StandardSabOpcode, isSabBuiltin } from '../sab-android.js';
import { queueMasonCssSync, syncMasonViewCssNow } from '../mason-v2-css.js';
import { View, type ViewBase } from '../view.js';
import { resetPendingForeignStyleSync } from '../view/view-base-lifecycle.js';
import { viewState } from '../view/view-types.js';
import {
  attachWinUIChild,
  detachWinUIChild,
  isWinUIPanel,
  isWindowsWinUIRuntime,
} from '../windows-winui.js';

ensureViewBaseBindingSupport();

const PROXIED_LAYOUT_PROPERTIES = [
  'left',
  'top',
  'dock',
  'flexDirection',
  'flexWrap',
  'justifyContent',
  'alignItems',
  'alignContent',
  'order',
  'flexGrow',
  'flexShrink',
  'flexWrapBefore',
  'alignSelf',
  'column',
  'columnSpan',
  'col',
  'colSpan',
  'row',
  'rowSpan',
] as const;

function makeProxyPropName(propName: string): string {
  return `_proxy:${propName}`;
}

const PROXY_INDEX_PATCHED = Symbol('ns:proxyIndexPatched');

function computeNativeIndexBefore(parent: ViewBase, logicalIndex: number): number {
  let nativeIndex = 0;
  const limit = Math.min(logicalIndex, parent._children.length);
  for (let i = 0; i < limit; i++) {
    nativeIndex += getNativeViewsCountFor(parent._children[i]!);
  }
  return nativeIndex;
}

function isAndroidAdapterView(nativeView: unknown): boolean {
  const g = globalThis as Record<string, any>;
  const AdapterView = g.android?.widget?.AdapterView;
  if (typeof AdapterView === 'function' && nativeView instanceof AdapterView) {
    return true;
  }
  return false;
}

function safeAndroidAddView(parentNative: any, childNative: unknown, atIndex?: number): void {
  if (
    !parentNative ||
    childNative == null ||
    typeof parentNative.addView !== 'function' ||
    isAndroidAdapterView(parentNative)
  ) {
    return;
  }
  if (atIndex !== undefined && atIndex >= 0) {
    const count =
      typeof parentNative.getChildCount === 'function' ? Number(parentNative.getChildCount()) : atIndex;
    const clamped = Math.max(0, Math.min(atIndex, count));
    parentNative.addView(childNative, clamped);
  } else {
    parentNative.addView(childNative);
  }
}

function ensureAncestorNativeIndexTranslation(ancestor: ViewBase): void {
  const host = ancestor as unknown as Record<symbol | string, unknown>;
  if (host[PROXY_INDEX_PATCHED]) {
    return;
  }
  host[PROXY_INDEX_PATCHED] = true;

  const origAttach = (
    ancestor as unknown as {
      _attachChildNativeView: (child: ViewBase, atIndex?: number) => void;
    }
  )._attachChildNativeView;

  host['_attachChildNativeView'] = function translatedAttach(
    this: ViewBase,
    child: ViewBase,
    atIndex?: number,
  ): void {
    if (child instanceof ProxyViewContainer) {
      return;
    }
    const parentNative = this.nativeViewProtected as
      | { addView?: (v: unknown, idx?: number) => void; getChildCount?: () => number }
      | undefined;
    const childNative = child.nativeViewProtected;
    if (
      parentNative &&
      isWinUIPanel(parentNative) &&
      childNative != null &&
      !(typeof childNative === 'object' && 'widgetOpcode' in childNative)
    ) {
      const nativeIndex =
        atIndex !== undefined && atIndex >= 0 ? computeNativeIndexBefore(this, atIndex) : undefined;
      attachWinUIChild(parentNative, childNative, nativeIndex);
      return;
    }
    if (
      parentNative &&
      typeof parentNative.addView === 'function' &&
      childNative != null &&
      !(typeof childNative === 'object' && 'widgetOpcode' in childNative)
    ) {
      if (isAndroidAdapterView(parentNative)) {
        return;
      }
      if (atIndex !== undefined && atIndex >= 0) {
        const nativeIndex = computeNativeIndexBefore(this, atIndex);
        safeAndroidAddView(parentNative, childNative, nativeIndex);
      } else {
        safeAndroidAddView(parentNative, childNative);
      }
      return;
    }
    origAttach.call(this, child, atIndex);
  };
}

function getNativeViewsCountFor(view: ViewBase | undefined): number {
  if (!view) {
    return 0;
  }
  if (view instanceof ProxyViewContainer) {
    return view._getNativeViewsCount();
  }
  return 1;
}

export class ProxyViewContainer extends LayoutBase {
  readonly isProxy = true;
  private readonly _proxiedLayoutProperties = new Set<string>();

  constructor() {
    super();
    this.nativeViewProtected = undefined;
  }

  override get ios(): null {
    return null;
  }

  override get android(): null {
    return null;
  }

  get isLayoutRequested(): boolean {
    return false;
  }

  override createNativeView(): undefined {
    return undefined;
  }

  override requestLayout(): void {
    this.parent?.requestLayout();
  }

  _getNativeViewsCount(): number {
    let result = 0;
    for (const child of this._children) {
      result += getNativeViewsCountFor(child);
    }
    return result;
  }

  override _childIndexToNativeChildIndex(index?: number): number {
    let result = 0;
    const limit = Math.min(index === undefined || index < 0 ? this._children.length : index, this._children.length);
    for (let i = 0; i < limit; i++) {
      result += getNativeViewsCountFor(this._children[i]!);
    }
    return result;
  }

  _eachLayoutView(callback: (view: View) => void): void {
    for (const child of this._children) {
      if (child instanceof ProxyViewContainer) {
        child._eachLayoutView(callback);
      } else if (child instanceof View) {
        const vis = (child.visibility ?? 'visible').trim().toLowerCase();
        if (vis !== 'collapse' && vis !== 'collapsed') {
          callback(child);
        }
      }
    }
  }

  private _findNonProxyAncestor(): { ancestor: ViewBase; baseNativeIndex: number } | null {
    let current: ViewBase = this;
    let offset = 0;
    while (current.parent) {
      const parent = current.parent;
      const idx = parent._children.indexOf(current);
      if (idx > 0) {
        for (let i = 0; i < idx; i++) {
          offset += getNativeViewsCountFor(parent._children[i]!);
        }
      }
      if (!(parent instanceof ProxyViewContainer)) {
        return { ancestor: parent, baseNativeIndex: offset };
      }
      current = parent;
    }
    return null;
  }

  private _attachChildNativeToAncestor(child: ViewBase, atNativeIndex: number): void {
    const target = this._findNonProxyAncestor();
    if (!target) {
      return;
    }
    const { ancestor } = target;
    const host = ancestor.kernelHost;
    const sabSession = host === null ? ancestor._sabSession : null;
    if (sabSession !== null && ancestor._sabNodeId !== 0 && !ancestor._sabHosted && child._sabNodeId !== 0) {
      const flatNativeNodes: ViewBase[] = [];
      const collect = (node: ViewBase): void => {
        for (const c of node._children) {
          if (c instanceof ProxyViewContainer) {
            collect(c);
          } else {
            flatNativeNodes.push(c);
          }
        }
      };
      collect(ancestor);
      const myFlatIdx = flatNativeNodes.indexOf(child);
      for (let i = myFlatIdx + 1; i < flatNativeNodes.length; i++) {
        const sib = flatNativeNodes[i]!;
        if (sib !== child && sib._sabNodeId !== 0 && sib._isAddedToNativeVisualTree) {
          sabSession.insertBefore(ancestor._sabNodeId, child._sabNodeId, sib._sabNodeId);
          return;
        }
      }
      sabSession.appendChild(ancestor._sabNodeId, child._sabNodeId);
      return;
    }
    if (host !== null && ancestor.nodeId !== 0 && child.nodeId !== 0) {
      // Collect all flattened siblings in ancestor to find insertion anchor
      const flatNativeNodes: ViewBase[] = [];
      const collect = (node: ViewBase): void => {
        for (const c of node._children) {
          if (c instanceof ProxyViewContainer) {
            collect(c);
          } else {
            flatNativeNodes.push(c);
          }
        }
      };
      collect(ancestor);
      const myFlatIdx = flatNativeNodes.indexOf(child);
      for (let i = myFlatIdx + 1; i < flatNativeNodes.length; i++) {
        const sib = flatNativeNodes[i]!;
        if (sib !== child && sib.nodeId !== 0 && sib._isAddedToNativeVisualTree) {
          host.insertBefore(ancestor.nodeId, child.nodeId, sib.nodeId);
          return;
        }
      }
      host.appendChild(ancestor.nodeId, child.nodeId);
      return;
    }

    // Allow custom container subclasses (e.g. MasonKit Div/Scroll/List) that override
    // `_addViewToNativeVisualTree` to attach proxied children natively at the flattened index.
    if (ancestor._addViewToNativeVisualTree !== View.prototype._addViewToNativeVisualTree) {
      ancestor._addViewToNativeVisualTree(child, atNativeIndex);
      return;
    }

    const parentNative = ancestor.nativeViewProtected as
      | { addView?: (v: unknown, idx?: number) => void; getChildCount?: () => number }
      | undefined;
    const childNative = child.nativeViewProtected;
    if (
      parentNative &&
      isWinUIPanel(parentNative) &&
      childNative != null &&
      !(typeof childNative === 'object' && 'widgetOpcode' in childNative)
    ) {
      attachWinUIChild(parentNative, childNative, atNativeIndex);
      return;
    }
    if (isWindowsWinUIRuntime()) {
      return;
    }
    if (
      parentNative &&
      typeof parentNative.addView === 'function' &&
      childNative != null &&
      !(typeof childNative === 'object' && 'widgetOpcode' in childNative)
    ) {
      safeAndroidAddView(parentNative, childNative, atNativeIndex);
    }
  }

  private _detachChildNativeFromAncestor(child: ViewBase): void {
    const target = this._findNonProxyAncestor();
    if (!target) {
      return;
    }
    const { ancestor } = target;
    const host = ancestor.kernelHost;
    const sabSession = host === null ? ancestor._sabSession : null;
    if (sabSession !== null && ancestor._sabNodeId !== 0 && !ancestor._sabHosted && child._sabNodeId !== 0) {
      sabSession.removeChild(ancestor._sabNodeId, child._sabNodeId);
      return;
    }
    if (host !== null && ancestor.nodeId !== 0 && child.nodeId !== 0) {
      host.removeChild(ancestor.nodeId, child.nodeId);
      return;
    }
    if (ancestor._removeViewFromNativeVisualTree !== View.prototype._removeViewFromNativeVisualTree) {
      resetPendingForeignStyleSync(child);
      ancestor._removeViewFromNativeVisualTree(child);
      return;
    }
    const parentNative = ancestor.nativeViewProtected as
      | { removeView?: (v: unknown) => void }
      | undefined;
    const childNative = child.nativeViewProtected as
      | { getParent?: () => { removeView?: (v: unknown) => void } | null }
      | undefined;
    if (parentNative && isWinUIPanel(parentNative) && childNative !== undefined) {
      detachWinUIChild(parentNative, childNative);
      return;
    }
    if (isWindowsWinUIRuntime()) {
      return;
    }
    const actualParent =
      childNative && typeof childNative.getParent === 'function'
        ? childNative.getParent()
        : null;
    if (
      actualParent &&
      !isAndroidAdapterView(actualParent) &&
      typeof actualParent.removeView === 'function'
    ) {
      actualParent.removeView(childNative);
      return;
    }
    if (
      parentNative &&
      !isAndroidAdapterView(parentNative) &&
      typeof parentNative.removeView === 'function' &&
      childNative !== undefined
    ) {
      parentNative.removeView(childNative);
    }
  }

  override _addViewToNativeVisualTree(child: ViewBase, atIndex?: number): boolean {
    if (child instanceof ProxyViewContainer) {
      let idx = atIndex;
      for (const grand of child._children) {
        if (grand) {
          child._addViewToNativeVisualTree(grand, idx);
          if (idx !== undefined && idx >= 0) {
            idx += getNativeViewsCountFor(grand);
          }
        }
      }
      return true;
    }
    const target = this._findNonProxyAncestor();
    if (!target) {
      return false;
    }
    const logicalIdx =
      atIndex !== undefined && atIndex >= 0 ? atIndex : this._children.indexOf(child);
    const insideIndex =
      logicalIdx >= 0
        ? this._childIndexToNativeChildIndex(logicalIdx)
        : this._getNativeViewsCount();
    this._attachChildNativeToAncestor(child, target.baseNativeIndex + insideIndex);
    return true;
  }

  override _removeViewFromNativeVisualTree(child: ViewBase): void {
    if (child instanceof ProxyViewContainer) {
      for (let i = child._children.length - 1; i >= 0; i--) {
        const grand = child._children[i];
        if (grand) {
          child._removeViewFromNativeVisualTree(grand);
        }
      }
      child._isAddedToNativeVisualTree = false;
      return;
    }
    if (!child._isAddedToNativeVisualTree) {
      return;
    }
    this._detachChildNativeFromAncestor(child);
    child._isAddedToNativeVisualTree = false;
  }

  override _removeViewCore(view: ViewBase): void {
    const idx = this._children.indexOf(view);
    if (idx !== -1) {
      this.removeChild(view);
      return;
    }
    super._removeViewCore(view);
  }

  override _setupUI(context?: any, _atIndex?: number): void {
    const host = context ?? this.parent?.kernelHost ?? this.kernelHost ?? null;
    if (this._isAddedToNativeVisualTree && this.kernelHost === host) {
      return;
    }

    this.kernelHost = host;
    this.nativeViewProtected = undefined;
    this.nodeId = 0;
    this._sabNodeId = 0;
    this._isAddedToNativeVisualTree = true;

    const target = this._findNonProxyAncestor();
    this._sabSession = host === null ? (target?.ancestor._sabSession ?? null) : null;
    if (target) {
      ensureAncestorNativeIndexTranslation(target.ancestor);
    }
    let nextNativeIndex = target ? target.baseNativeIndex : 0;

    for (let i = 0; i < this._children.length; i++) {
      const child = this._children[i]!;
      this._setupProxiedChild(child, host, nextNativeIndex);
      nextNativeIndex += getNativeViewsCountFor(child);
    }
  }

  private _setupProxiedChild(child: ViewBase, host: any, nativeIndex: number): void {
    if (child instanceof ProxyViewContainer) {
      child._setupUI(host, nativeIndex);
      return;
    }

    const target = this._findNonProxyAncestor();
    const sabSession = host === null ? (target?.ancestor._sabSession ?? this._sabSession) : null;

    // Cross-platform Mason v2 views (Android NsMasonBatchAndroid, WinUI 3, Linux GTK4, iOS,
    // custom MasonV2HostAdapter, or graceful fallback when SAB has no BACKEND_MASON) own
    // their native node creation, CSS sync, and flattened ancestor attachment inside `_setupUI`.
    if (
      host === null &&
      (child as unknown as { isMasonV2?: boolean }).isMasonV2 === true &&
      (sabSession === null || !sabSession.hasMasonBackend())
    ) {
      child._setupUI(null, nativeIndex);
      return;
    }

    const prevSetupDepth = viewState.activeSetupDepth;
    viewState.activeSetupDepth++;
    if (prevSetupDepth === 0) {
      viewState.activeSetupContext = viewState.nativeViewBridge?.context ?? undefined;
      if (sabSession !== null) {
        sabSession.beginBatch();
      }
    }

    try {
      child.kernelHost = host;
      child._suspendNativeUpdates();
      const prevAdded = child._isAddedToNativeVisualTree;
      try {
        if (sabSession !== null) {
          if (child._sabNodeId === 0) {
            const canUsePureSab =
              child._standardSabOpcode !== 0 && isSabBuiltin(child.createNativeView);
            if (canUsePureSab) {
              const nodeId = sabSession.allocateNodeId();
              const targetBackendId = child._sabBackendId || sabSession.backendId;
              child._sabSession = sabSession;
              child._sabNodeId = nodeId;
              child._sabHosted = false;
              child._hasNativeView = true;
              sabSession.createNode(
                nodeId,
                child._standardSabOpcode,
                (child as unknown as { _getStandardSabSubtype(): number })._getStandardSabSubtype(),
                targetBackendId,
              );
              if (!isSabBuiltin(child.initNativeView)) {
                child.initNativeView();
              }
            } else if (child._nativeView === undefined) {
              const created = child.createNativeView();
              if (created !== undefined || child._nativeView === undefined) {
                child._nativeView = created;
              }
              const ancestorNeedsSabHost =
                child._sabNodeId === 0 &&
                target != null &&
                target.ancestor._sabNodeId !== 0 &&
                !target.ancestor._sabHosted;
              if (
                ancestorNeedsSabHost &&
                child._nativeView !== undefined &&
                child._nativeView !== null &&
                !(typeof child._nativeView === 'object' && 'widgetOpcode' in child._nativeView)
              ) {
                const nodeId = sabSession.allocateNodeId();
                const ancestorIsMason = target!.ancestor._sabBackendId === BACKEND_MASON;
                child._sabSession = sabSession;
                child._sabNodeId = nodeId;
                child._sabHosted = true;
                child._hasNativeView = true;
                if (ancestorIsMason) {
                  child._sabBackendId = BACKEND_MASON;
                  child._onMasonStylePropChanged = (propName: string) =>
                    queueMasonCssSync(child as unknown as View, propName);
                  sabSession.createNode(nodeId, MasonSabOpcode.VIEW, 0, BACKEND_MASON);
                } else {
                  sabSession.createNode(nodeId, StandardSabOpcode.VIEW_HOST, 0);
                }
                sabSession.adoptNativeView(nodeId, child._nativeView);
                (child as unknown as { _hostedNativeView?: unknown })._hostedNativeView = child._nativeView;
              } else {
                child._hasNativeView = child._nativeView !== undefined;
              }
              child.initNativeView();
            }
          }
        } else {
          if (host !== null && child.nodeId === 0) {
            child.nodeId = host.createNode(child._widgetOpcode);
          }
          if (child.nativeViewProtected === undefined) {
            const created = child.createNativeView();
            if (created !== undefined || child.nativeViewProtected === undefined) {
              child.nativeViewProtected = created;
            }
            child.initNativeView();
          }
        }
        if (hasAnyCssScopesOrAppCss()) {
          const activeScope = (
            child as unknown as {
              _getActiveCssScope?: () => { applyToView(v: ViewBase, opts?: unknown): void } | undefined;
            }
          )._getActiveCssScope?.();
          if (activeScope !== undefined) {
            activeScope.applyToView(
              child,
              this.isLoaded ? { playAnimations: true, animationHooks: { immediate: true } } : undefined,
            );
          }
        }
        child._isAddedToNativeVisualTree = true;
        this._attachChildNativeToAncestor(child, nativeIndex);
      } catch (err) {
        child._isAddedToNativeVisualTree = prevAdded;
        throw err;
      } finally {
        child._resumeNativeUpdates(true);
      }

      if (child._sabSession !== null && child._sabNodeId !== 0) {
        if (child._sabHosted && child._sabBackendId === BACKEND_MASON) {
          syncMasonViewCssNow(child as unknown as View);
        }
        (child as unknown as { _syncSabOwnProps(s: unknown, id: number): void })._syncSabOwnProps(
          child._sabSession,
          child._sabNodeId,
        );
        child._syncSabGestures();
      }
      if (host === null && target) {
        (target.ancestor as unknown as { _syncChildNativeLayoutParams(c: ViewBase): void })._syncChildNativeLayoutParams(
          child,
        );
      }

      if (Array.isArray(child._children)) {
        for (let i = 0; i < child._children.length; i++) {
          const grandChild = child._children[i];
          if (grandChild && typeof grandChild._setupUI === 'function') {
            grandChild._setupUI(host, i);
          }
        }
      }
    } finally {
      viewState.activeSetupDepth--;
      if (viewState.activeSetupDepth === 0) {
        viewState.activeSetupContext = undefined;
        if (sabSession !== null) {
          sabSession.endBatch(false);
        }
      }
    }
  }

  override _tearDownUI(force?: boolean): void {
    if (this.isLoaded) {
      this.onUnloaded();
    }
    for (let i = this._children.length - 1; i >= 0; i--) {
      const child = this._children[i];
      if (!child) continue;
      if (child instanceof ProxyViewContainer) {
        child._tearDownUI(force);
      } else {
        this._removeViewFromNativeVisualTree(child);
        if (typeof child._tearDownUI === 'function') {
          child._tearDownUI(true);
        }
      }
    }
    this._isAddedToNativeVisualTree = false;
    this.kernelHost = null;
    this.nodeId = 0;
    this._sabNodeId = 0;
    this._sabSession = null;
  }

  override insertChild(child: ViewBase, atIndex: number): void {
    if (child === this) {
      throw new Error('Cannot add a view as a child of itself.');
    }
    if (child.parent) {
      child.parent.removeChild(child);
    }

    const clampedIndex = Math.max(0, Math.min(atIndex, this._children.length));
    this._children.splice(clampedIndex, 0, child);
    child.parent = this;
    child._parentChanged(undefined);

    for (const inheritedProp of getInheritedProperties(this)) {
      inheritedProp.propagateToChild(this, child);
    }

    // Record child's own initial values and apply proxied layout props
    const childRecord = child as unknown as Record<string, unknown>;
    for (const propName of PROXIED_LAYOUT_PROPERTIES) {
      const proxyPropName = makeProxyPropName(propName);
      childRecord[proxyPropName] = childRecord[propName];
      if (this._proxiedLayoutProperties.has(propName)) {
        this._applyLayoutPropertyToChild(
          child,
          propName,
          (this as unknown as Record<string, unknown>)[propName],
        );
      }
    }

    if (this._isAddedToNativeVisualTree) {
      const target = this._findNonProxyAncestor();
      const baseIndex = target ? target.baseNativeIndex : 0;
      const insideIndex = this._childIndexToNativeChildIndex(clampedIndex);
      this._setupProxiedChild(child, this.kernelHost, baseIndex + insideIndex);
      if (this.isLoaded) {
        child.onLoaded();
      }
    }
  }

  override removeChild(child: ViewBase): void {
    const idx = this._children.indexOf(child);
    if (idx === -1) {
      return;
    }
    if (child._isAddedToNativeVisualTree) {
      if (!(child instanceof ProxyViewContainer)) {
        this._removeViewFromNativeVisualTree(child);
      }
      if (typeof child._tearDownUI === 'function') {
        child._tearDownUI(true);
      }
    } else if (child.isLoaded) {
      child.onUnloaded();
    }
    this._children.splice(idx, 1);
    child.parent = null;
    child._parentChanged(this);
    this._resetInheritedPropertiesOnDetach(child);
    this._requestLayoutFromStructuralMutation();
  }

  _changedLayoutProperty(propName: string, value: unknown): void {
    this.eachLayoutChild((child) => {
      this._applyLayoutPropertyToChild(child, propName, value);
    });
    this._proxiedLayoutProperties.add(propName);
  }

  private _applyLayoutPropertyToChild(child: ViewBase, propName: string, value: unknown): void {
    const childRecord = child as unknown as Record<string, unknown>;
    const proxyPropName = makeProxyPropName(propName);
    if (proxyPropName in childRecord && childRecord[propName] !== childRecord[proxyPropName]) {
      // Child set its own explicit value; do not override it.
      return;
    }
    childRecord[propName] = value;
    childRecord[proxyPropName] = childRecord[propName];
  }
}

for (const name of PROXIED_LAYOUT_PROPERTIES) {
  const proxyProperty = new Property<ProxyViewContainer, unknown>({
    name,
    valueChanged(target, _oldValue, value) {
      target._changedLayoutProperty(name, value);
    },
  });
  proxyProperty.register(ProxyViewContainer);
}
