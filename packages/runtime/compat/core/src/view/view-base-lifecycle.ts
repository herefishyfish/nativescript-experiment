/**
 * Lifecycle, native-update resumption, SAB/kernel tree setup & teardown, child tree
 * mutation, and modal presentation helpers backing `ViewBase`.
 */

import { CssAnimationProperty } from '../css/css-animation-property.js';
import {
  CompatFlexDirection,
  CompatStyleProp,
  type CompatKernelHost,
} from '../kernel-host.js';
import { getInheritedProperties, getRegisteredProperties } from '../properties.js';
import type { StandardSabSession } from '../sab-android.js';
import { BACKEND_MASON, MasonSabOpcode, StandardSabOpcode } from '../sab/protocol.js';
import {
  ViewPlatformRegistry,
  isViewSabBuiltin,
  type ViewAndroidSabHooks,
} from './platform-registry.js';
import type { ViewBase } from './view-base.js';
import {
  EMPTY_INHERIT_SOURCE,
  VIEW_EVENT_SHOWING_MODALLY,
  VIEW_EVENT_SHOWN_MODALLY,
  _rootModalViews,
  isHostableNativeView,
  mirrorCustomStyleNativeHooks,
  viewState,
  type ShowModalOptions,
  type ShownModallyData,
} from './view-types.js';

function resolveHostOpcodes(sabHooks: ViewAndroidSabHooks | null): {
  readonly BACKEND_MASON: number;
  readonly MASON_SAB_OPCODE_VIEW: number;
  readonly STANDARD_SAB_OPCODE_VIEW_HOST: number;
} {
  if (sabHooks !== null) {
    return sabHooks;
  }
  return {
    BACKEND_MASON,
    MASON_SAB_OPCODE_VIEW: MasonSabOpcode.VIEW,
    STANDARD_SAB_OPCODE_VIEW_HOST: StandardSabOpcode.VIEW_HOST,
  };
}

export function resumeViewBaseNativeUpdates(this: ViewBase, syncAllSetProperties = false): void {
  if (this._suspendNativeUpdatesCount > 0) {
    this._suspendNativeUpdatesCount--;
  }
  if (this._suspendNativeUpdatesCount !== 0) {
    return;
  }

  const pending = this._suspendedUpdates;
  this._suspendedUpdates = null;

  if (this._hasNativeView || this.nativeViewProtected !== undefined) {
    this.onResumeNativeUpdates();
  }

  if (!syncAllSetProperties) {
    if (pending !== null) {
      const batched = this._beginAndroidResumeBatch();
      try {
        for (const propName in pending) {
          const prop = pending[propName]!;
          if (this._style !== undefined && prop.isSet(this._style)) {
            prop._syncToNative(this._style, true);
          } else {
            prop._syncToNative(this, true);
          }
        }
      } finally {
        if (batched) {
          this._endAndroidResumeBatch();
        }
      }
    }
    this._flushDeferredInternals(false);
    return;
  }

  const syncedKeys = pending !== null ? new Set<symbol>() : null;
  const setProps = this._setNativeProps;
  if (setProps !== undefined) {
    for (let i = 0; i < setProps.length; i++) {
      const prop = setProps[i]!;
      if (prop.isSet(this)) {
        prop._syncToNative(this);
        if (syncedKeys !== null) {
          syncedKeys.add(prop.key);
        }
      }
    }
  }

  let syncedStyleKeys: Set<symbol> | null = null;
  if (this._style !== undefined) {
    mirrorCustomStyleNativeHooks(this, this._style);
    const styleProps = getRegisteredProperties(this._style);
    for (let i = 0; i < styleProps.length; i++) {
      const prop = styleProps[i]!;
      if (prop.isSet(this._style)) {
        prop._syncToNative(this._style);
        if (syncedStyleKeys === null) {
          syncedStyleKeys = new Set<symbol>();
        }
        syncedStyleKeys.add(prop.key);
        if (syncedKeys !== null) {
          syncedKeys.add(prop.key);
        }
      }
    }
  }

  if (CssAnimationProperty._hasAnyPropertySet()) {
    const animNames = CssAnimationProperty._getPropertyNames();
    for (let i = 0; i < animNames.length; i++) {
      const animProp = CssAnimationProperty._getByCssName(animNames[i]!);
      if (!animProp || (syncedStyleKeys !== null && syncedStyleKeys.has(animProp.key))) continue;
      if (this._style !== undefined && animProp.isSet(this._style)) {
        animProp._syncToNative(this._style);
        if (syncedStyleKeys === null) {
          syncedStyleKeys = new Set<symbol>();
        }
        syncedStyleKeys.add(animProp.key);
        if (syncedKeys !== null) {
          syncedKeys.add(animProp.key);
        }
      } else if (animProp.isSet(this)) {
        animProp._syncToNative(this);
        if (syncedStyleKeys === null) {
          syncedStyleKeys = new Set<symbol>();
        }
        syncedStyleKeys.add(animProp.key);
        if (syncedKeys !== null) {
          syncedKeys.add(animProp.key);
        }
      }
    }
  }

  this._flushDeferredInternals(true);

  if (pending !== null) {
    for (const propName in pending) {
      const prop = pending[propName]!;
      if (syncedKeys === null || !syncedKeys.has(prop.key)) {
        if (this._style !== undefined && prop.isSet(this._style)) {
          prop._syncToNative(this._style, true);
        } else {
          prop._syncToNative(this, true);
        }
        syncedKeys?.add(prop.key);
      }
    }
  }
}

export function setupViewBaseUI(this: ViewBase, context?: CompatKernelHost<any> | null, atIndex?: number): void {
  const host = context ?? this.parent?.kernelHost ?? this.kernelHost ?? null;
  const hasExistingBacking = this._nativeView !== undefined || this._sabNodeId !== 0;
  if (this._isAddedToNativeVisualTree && this.kernelHost === host && hasExistingBacking) {
    return;
  }

  const sabHooks = ViewPlatformRegistry.getAndroidSabHooks();
  const sabSession =
    host === null
      ? (this.parent?._sabSession ?? sabHooks?.getActiveStandardSabSession() ?? null)
      : null;

  const isTopLevelSetup = viewState.activeSetupDepth === 0;
  viewState.activeSetupDepth++;
  if (isTopLevelSetup) {
    viewState.activeSetupContext = viewState.nativeViewBridge?.context ?? undefined;
    if (sabSession !== null) {
      sabSession.beginBatch();
    }
  }

  let pendingSabParentAttach = false;
  try {
    this.kernelHost = host;
    this._suspendNativeUpdates();

    try {
      if (sabSession !== null) {
        if (this._sabNodeId === 0) {
          const isBuiltinCheck = sabHooks ? sabHooks.isSabBuiltin : isViewSabBuiltin;
          const canUsePureSab =
            this._standardSabOpcode !== 0 && isBuiltinCheck(this.createNativeView);
          if (canUsePureSab) {
            const nodeId = sabSession.allocateNodeId();
            const targetBackendId = this._sabBackendId || sabSession.backendId;
            this._sabSession = sabSession;
            this._sabNodeId = nodeId;
            this._sabHosted = false;
            this._hasNativeView = true;
            sabSession.createNode(
              nodeId,
              this._standardSabOpcode,
              this._getStandardSabSubtype(),
              targetBackendId,
            );
            if (!isBuiltinCheck(this.initNativeView)) {
              this.initNativeView();
            }
          } else if (this._nativeView === undefined) {
            const created = this.createNativeView();
            if (created !== undefined || this._nativeView === undefined) {
              this._nativeView = created;
            }
            const parentNeedsSabHost =
              this.parent != null && this.parent._sabNodeId !== 0 && !this.parent._sabHosted;
            if (parentNeedsSabHost && isHostableNativeView(this._nativeView)) {
              const nodeId = sabSession.allocateNodeId();
              const opcodes = resolveHostOpcodes(sabHooks);
              const backendMasonId = opcodes.BACKEND_MASON;
              const parentIsMason = this.parent!._sabBackendId === backendMasonId;
              this._sabSession = sabSession;
              this._sabNodeId = nodeId;
              this._sabHosted = true;
              this._hasNativeView = true;
              if (parentIsMason) {
                this._sabBackendId = backendMasonId;
                this._onStylePropChanged = (propName: string) =>
                  ViewPlatformRegistry.getMasonCssHooks()?.queueMasonCssSync(this, propName);
                sabSession.createNode(
                  nodeId,
                  opcodes.MASON_SAB_OPCODE_VIEW,
                  0,
                  backendMasonId,
                );
              } else {
                sabSession.createNode(
                  nodeId,
                  opcodes.STANDARD_SAB_OPCODE_VIEW_HOST,
                  0,
                );
              }
              sabSession.adoptNativeView(nodeId, this._nativeView);
              this._hostedNativeView = this._nativeView;
            } else {
              this._hasNativeView = this._nativeView !== undefined;
            }
            this.initNativeView();
          }
        }
      } else {
        if (host !== null && this.nodeId === 0) {
          this.nodeId = host.createNode(this._widgetOpcode);
          if (typeof host.setStyleI32 === 'function') {
            host.setStyleI32(this.nodeId, CompatStyleProp.FLEX_DIRECTION, CompatFlexDirection.ROW);
          }
        }

        if (this._nativeView === undefined) {
          const created = this.createNativeView();
          // A plugin may already have assigned `this.nativeView` inside `createNativeView()`.
          if (created !== undefined || this._nativeView === undefined) {
            this.nativeViewProtected = created;
          }
          this._syncHostedNativeView();
          this.initNativeView();
        } else {
          this._syncHostedNativeView();
        }
      }

      if (this.parent == null && !this._isModalRootView) {
        this._applyRootOrModalSystemCssClasses(false);
      }

      if (ViewPlatformRegistry.getCssHooks()?.hasAnyCssScopesOrAppCss()) {
        const activeScope = this._getActiveCssScope();
        if (activeScope !== undefined) {
          activeScope.applyToView(
            this,
            this.parent?.isLoaded
              ? { playAnimations: true, animationHooks: { immediate: true } }
              : undefined,
          );
        }
      }

      if (sabSession !== null) {
        let deferSabParentAttach = false;
        if (this.parent != null) {
          if (
            this.parent._sabNodeId !== 0 &&
            !this.parent._sabHosted &&
            this._sabNodeId !== 0
          ) {
            deferSabParentAttach = true;
          } else {
            this.parent._addViewToNativeVisualTree(this, atIndex);
          }
        }
        // Record flag on local variable outside inner try via outer scope below
        if (deferSabParentAttach) {
          pendingSabParentAttach = true;
        }
      } else {
        if (host !== null && this.parent != null && this.parent.nodeId !== 0 && this.nodeId !== 0) {
          this._attachToParentInKernel(host, this.parent, atIndex);
        } else if (host === null && this.parent != null) {
          this.parent._addViewToNativeVisualTree(this, atIndex);
        }
      }

      this._isAddedToNativeVisualTree = true;
    } finally {
      if (host === null) {
        this._beginAndroidMountBatch();
        try {
          this._resumeNativeUpdates(true);
        } finally {
          this._endAndroidMountBatch();
        }
      } else {
        this._resumeNativeUpdates(true);
      }
    }

    if (this._sabSession !== null && this._sabNodeId !== 0) {
      const backendMasonId = resolveHostOpcodes(sabHooks).BACKEND_MASON;
      if (this._sabHosted && this._sabBackendId === backendMasonId) {
        ViewPlatformRegistry.getMasonCssHooks()?.syncMasonViewCssNow(this);
      }
      this._syncSabOwnProps(this._sabSession, this._sabNodeId);
      this._syncSabGestures();
    }

    if (host === null && this.parent != null) {
      this.parent._syncChildNativeLayoutParams(this);
    }

    for (let i = 0; i < this._children.length; i++) {
      const child = this._children[i];
      if (child && typeof child._setupUI === 'function') {
        child._setupUI(host, i);
      }
    }

    if (pendingSabParentAttach && sabSession !== null && this.parent != null) {
      this._attachToParentInSab(sabSession, this.parent, atIndex);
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

export function findFirstMountedSabAnchor(node: ViewBase, exclude: ViewBase): number {
  if (!node || typeof node !== 'object' || node === exclude) return 0;
  if (node._sabNodeId !== 0 && node._isAddedToNativeVisualTree) {
    return node._sabNodeId;
  }
  if (node._sabNodeId === 0 && Array.isArray(node._children) && node._children.length > 0) {
    for (let i = 0; i < node._children.length; i++) {
      const found = findFirstMountedSabAnchor(node._children[i]!, exclude);
      if (found !== 0) return found;
    }
  }
  return 0;
}

export function attachToParentInSab(this: ViewBase, 
  session: StandardSabSession,
  parent: ViewBase,
  atIndex?: number,
): void {
  if (atIndex !== undefined && atIndex >= 0 && atIndex < parent._children.length) {
    for (let i = atIndex + 1; i < parent._children.length; i++) {
      const anchorId = findFirstMountedSabAnchor(parent._children[i]!, this);
      if (anchorId !== 0) {
        session.insertBefore(parent._sabNodeId, this._sabNodeId, anchorId);
        return;
      }
    }
  }
  session.appendChild(parent._sabNodeId, this._sabNodeId);
}

export function attachToParentInKernel(this: ViewBase, 
  host: CompatKernelHost<any>,
  parent: ViewBase,
  atIndex?: number,
): void {
  if (atIndex !== undefined && atIndex >= 0 && atIndex < parent._children.length) {
    for (let i = atIndex + 1; i < parent._children.length; i++) {
      const sibling = parent._children[i]!;
      if (sibling !== this && sibling.nodeId !== 0 && sibling._isAddedToNativeVisualTree) {
        host.insertBefore(parent.nodeId, this.nodeId, sibling.nodeId);
        return;
      }
    }
  }
  host.appendChild(parent.nodeId, this.nodeId);
}

/**
 * Cancel any queued MasonKit foreign-layout style microtask sync before detaching/disposing a
 * foreign view's native handle (otherwise MasonKit's deferred `flushStyleSyncs` microtask can
 * call `Mason.syncStyleParts(view.android, ...)` after `_nativeView` has been cleared to `undefined`).
 */
export function resetPendingForeignStyleSync(view: ViewBase): void {
  const syms = Object.getOwnPropertySymbols(view);
  for (let i = 0; i < syms.length; i++) {
    const sym = syms[i]!;
    if (sym.description === 'mason:foreignStyle') {
      const helper = (view as unknown as Record<symbol, { resetState?: () => void } | undefined>)[
        sym
      ];
      if (helper && typeof helper.resetState === 'function') {
        helper.resetState();
      }
      break;
    }
  }
}

export function tearDownViewBaseUI(this: ViewBase, _force?: boolean): void {
  this._stopAnimationsForTearDown();
  resetPendingForeignStyleSync(this);
  // Unload the entire subtree first while nativeView handles are still live
  if (this.isLoaded) {
    this.onUnloaded();
  }

  for (let i = this._children.length - 1; i >= 0; i--) {
    const child = this._children[i];
    if (child && typeof child._tearDownUI === 'function') {
      child._tearDownUI(true);
    }
  }

  const host = this.kernelHost;
  const sabSession = this._sabSession;
  const sabNodeId = this._sabNodeId;

  if (
    host !== null &&
    this.parent != null &&
    this.parent.nodeId !== 0 &&
    this.nodeId !== 0 &&
    this._isAddedToNativeVisualTree
  ) {
    host.removeChild(this.parent.nodeId, this.nodeId);
  } else if (sabSession !== null && sabNodeId !== 0) {
    if (
      this.parent != null &&
      this.parent._sabNodeId !== 0 &&
      !this.parent._sabHosted &&
      this._isAddedToNativeVisualTree
    ) {
      sabSession.removeChild(this.parent._sabNodeId, sabNodeId);
    } else if (
      this.parent != null &&
      this._isAddedToNativeVisualTree &&
      this._nativeView !== undefined
    ) {
      this.parent._removeViewFromNativeVisualTree(this);
    }
  } else if (host === null && this.parent != null && this._isAddedToNativeVisualTree) {
    this.parent._removeViewFromNativeVisualTree(this);
  }

  if (this._nativeView !== undefined) {
    this.disposeNativeView();
    this._nativeView = undefined;
  }
  // destroyNode below releases the hosted view natively; no separate release command.
  this._hostedNativeView = undefined;

  if (host !== null && this.nodeId !== 0) {
    host.destroyNode(this.nodeId);
  }
  if (sabSession !== null && sabNodeId !== 0) {
    sabSession.destroyNode(sabNodeId);
  }

  this.nodeId = 0;
  this._sabNodeId = 0;
  this._sabSession = null;
  const backendMasonId = resolveHostOpcodes(ViewPlatformRegistry.getAndroidSabHooks()).BACKEND_MASON;
  if (this._sabHosted && this._sabBackendId === backendMasonId) {
    ViewPlatformRegistry.getMasonCssHooks()?.clearMasonCssCache(this);
    this._sabBackendId = 0;
    this._onStylePropChanged = undefined;
    this._onMasonStylePropChanged = undefined;
  }
  this._sabHosted = false;
  this._hasNativeView = false;
  this._isAddedToNativeVisualTree = false;
  this.kernelHost = null;
}

export function showViewBaseModal(this: ViewBase, 
  moduleNameOrView: string | ViewBase,
  options?: ShowModalOptions,
): ViewBase {
  let modalView: ViewBase;
  if (typeof moduleNameOrView === 'string') {
    const factory = (
      globalThis as unknown as {
        __nsCreateViewFromEntry?: (entry: { moduleName: string }) => ViewBase;
      }
    ).__nsCreateViewFromEntry;
    if (typeof factory !== 'function') {
      throw new Error(`Cannot resolve modal module "${moduleNameOrView}" without view factory.`);
    }
    modalView = factory({ moduleName: moduleNameOrView });
  } else {
    modalView = moduleNameOrView;
  }

  if (!modalView) {
    throw new Error('showModal requires a valid View instance or module name.');
  }

  modalView._isModalRootView = true;
  modalView._modalParent = this;
  this._modal = modalView;
  modalView._applyRootOrModalSystemCssClasses(true);

  if (_rootModalViews.indexOf(modalView) === -1) {
    _rootModalViews.push(modalView);
  }

  let closed = false;
  const closeCallback = (...args: any[]): void => {
    if (closed) {
      return;
    }
    closed = true;
    const idx = _rootModalViews.indexOf(modalView);
    if (idx !== -1) {
      _rootModalViews.splice(idx, 1);
    }
    const removeFramesInSubtree = (node: ViewBase): void => {
      node.eachChild((c) => {
        removeFramesInSubtree(c);
        return true;
      });
      const maybeFrame = node as unknown as { _removeFromFrameStack?: () => void };
      if (typeof maybeFrame._removeFromFrameStack === 'function') {
        maybeFrame._removeFromFrameStack();
      }
    };
    removeFramesInSubtree(modalView);
    if (modalView._isAddedToNativeVisualTree) {
      modalView._tearDownUI(true);
    } else if (modalView.isLoaded) {
      modalView.onUnloaded();
    }
    if (this._modal === modalView) {
      this._modal = undefined;
    }
    modalView._modalParent = undefined;
    modalView._closeModalCallback = undefined;
    modalView._isModalRootView = false;
    options?.closeCallback?.(...args);
  };

  modalView._closeModalCallback = closeCallback;

  if (!modalView._isAddedToNativeVisualTree) {
    modalView._setupUI(this.kernelHost);
  }
  if (!modalView.isLoaded) {
    modalView.onLoaded();
  }

  modalView.notify<ShownModallyData>({
    eventName: VIEW_EVENT_SHOWING_MODALLY,
    object: modalView,
    context: options?.context,
    closeCallback,
  });
  modalView.notify<ShownModallyData>({
    eventName: VIEW_EVENT_SHOWN_MODALLY,
    object: modalView,
    context: options?.context,
    closeCallback,
  });

  return modalView;
}

export function closeViewBaseModal(this: ViewBase, ...args: any[]): void {
  let cursor: ViewBase | null | undefined = this;
  while (cursor) {
    if (typeof cursor._closeModalCallback === 'function') {
      cursor._closeModalCallback(...args);
      return;
    }
    cursor = cursor.parent;
  }
  if (this._modal && typeof this._modal._closeModalCallback === 'function') {
    this._modal._closeModalCallback(...args);
  }
}

export function addViewToViewBase(this: ViewBase, view: ViewBase, atIndex?: number): void {
  if (!view) {
    throw new Error('Expecting a valid View instance.');
  }
  if (view.parent) {
    throw new Error(`View already has a parent. View: ${view} Parent: ${view.parent}`);
  }
  view.parent = this;
  view._parentChanged(undefined);

  if (this._hasInheritedProps || view._hasInheritedFromParent) {
    const inheritedProps = getInheritedProperties(this);
    for (let i = 0; i < inheritedProps.length; i++) {
      const inheritedProp = inheritedProps[i]!;
      if (inheritedProp.key in this || view._hasInheritedFromParent) {
        inheritedProp.propagateToChild(this, view);
      }
    }
  }

  if (this._isAddedToNativeVisualTree) {
    // Live mounted tree: `_setupUI` applies CSS once inside `_suspendNativeUpdates()` before initial native sync.
    view._setupUI(this.kernelHost, atIndex);
  } else if (
    ViewPlatformRegistry.getCssHooks()?.hasAnyCssScopesOrAppCss() &&
    (this.isLoaded || this._styleScope !== undefined || this._activeCssScope !== undefined)
  ) {
    const activeScope = this._getActiveCssScope();
    if (activeScope !== undefined) {
      activeScope.apply(
        view,
        this.isLoaded ? { playAnimations: true, animationHooks: { immediate: true } } : undefined,
      );
    }
  }
  if (this.isLoaded && !view.isLoaded) {
    view.onLoaded();
  }
  this._requestLayoutFromStructuralMutation();
}

export function removeViewFromViewBase(this: ViewBase, view: ViewBase): void {
  if (!view || view.parent !== this) {
    return;
  }
  if (view._isAddedToNativeVisualTree) {
    view._tearDownUI(true);
  } else if (view.isLoaded) {
    view.onUnloaded();
  }
  view.parent = undefined;
  view._parentChanged(this);
  if (
    ViewPlatformRegistry.getCssHooks()?.hasAnyCssScopesOrAppCss() &&
    view._activeCssScope !== undefined &&
    view._styleScope === undefined
  ) {
    view._setPropagatedCssScope(undefined);
  }
  this._resetInheritedPropertiesOnDetach(view);
  this._requestLayoutFromStructuralMutation();
}

export function requestLayoutFromStructuralMutation(this: ViewBase): void {
  viewState.activeStructuralMutationDepth++;
  try {
    this.requestLayout();
  } finally {
    viewState.activeStructuralMutationDepth--;
  }
}

export function resetInheritedPropertiesOnDetach(this: ViewBase, child: ViewBase): void {
  if (!child._hasInheritedFromParent) {
    return;
  }
  const inheritedProps = getInheritedProperties(child);
  for (let i = 0; i < inheritedProps.length; i++) {
    const inheritedProp = inheritedProps[i]!;
    if (inheritedProp.key in child) {
      inheritedProp.propagateToChild(EMPTY_INHERIT_SOURCE, child);
    }
  }
  child._hasInheritedFromParent = false;
}

export function insertChildInViewBase(this: ViewBase, child: ViewBase, atIndex: number): void {
  if (child === this) {
    throw new Error('Cannot add a view as a child of itself.');
  }
  if (child._parent !== undefined) {
    child._parent.removeChild(child);
  }

  const len = this._children.length;
  const clampedIndex = atIndex >= len ? len : atIndex <= 0 ? 0 : atIndex;
  if (clampedIndex === len) {
    this._children.push(child);
  } else {
    this._children.splice(clampedIndex, 0, child);
  }
  child._parent = this;
  child._parentChanged(undefined);

  // Propagate inherited properties from parent to newly attached child (zero work when
  // neither parent has inherited properties nor child carries a prior inherited value).
  if (this._hasInheritedProps || child._hasInheritedFromParent) {
    const inheritedProps = getInheritedProperties(this);
    for (let i = 0; i < inheritedProps.length; i++) {
      const inheritedProp = inheritedProps[i]!;
      if (inheritedProp.key in this || child._hasInheritedFromParent) {
        inheritedProp.propagateToChild(this, child);
      }
    }
  }

  if (this._isAddedToNativeVisualTree) {
    // Live mounted tree: `_setupUI` applies CSS once inside `_suspendNativeUpdates()` before initial native sync.
    child._setupUI(this.kernelHost, clampedIndex);
  } else if (
    ViewPlatformRegistry.getCssHooks()?.hasAnyCssScopesOrAppCss() &&
    (this.isLoaded || this._styleScope !== undefined || this._activeCssScope !== undefined)
  ) {
    const activeScope = this._getActiveCssScope();
    if (activeScope !== undefined) {
      activeScope.apply(
        child,
        this.isLoaded ? { playAnimations: true, animationHooks: { immediate: true } } : undefined,
      );
    }
  }
  if (this.isLoaded && !child.isLoaded) {
    child.onLoaded();
  }
  this._requestLayoutFromStructuralMutation();
}

export function removeChildFromViewBase(this: ViewBase, child: ViewBase): void {
  const idx = this._children.indexOf(child);
  if (idx === -1) {
    return;
  }

  if (child._isAddedToNativeVisualTree) {
    child._tearDownUI(true);
  } else if (child.isLoaded) {
    child.onUnloaded();
  }

  this._children.splice(idx, 1);
  child._parent = undefined;
  child._parentChanged(this);
  if (
    ViewPlatformRegistry.getCssHooks()?.hasAnyCssScopesOrAppCss() &&
    child._activeCssScope !== undefined &&
    child._styleScope === undefined
  ) {
    child._setPropagatedCssScope(undefined);
  }
  this._resetInheritedPropertiesOnDetach(child);
  this._requestLayoutFromStructuralMutation();
}
