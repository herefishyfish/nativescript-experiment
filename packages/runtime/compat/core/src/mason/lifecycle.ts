/**
 * Mason host adapter registry (lazy platform instantiation, DIP/ISP/LSP clean),
 * coalesced CSS/ARIA sink registration, read-barrier debug helpers, and
 * cross-platform view mount/child-attach/teardown lifecycle.
 *
 * Zero hardcoded `adapter.kind === '...'` switches, zero eager platform adapter
 * instantiation at module load time, and explicit `null` for headless mode.
 */

import type { CompatKernelHost } from '../kernel-host.js';
import {
  buildMasonCssBlock,
  clearMasonCssCache,
  flushPendingMasonCssSyncs,
  registerMasonCssSyncSink,
  syncMasonViewCssNow,
} from '../mason-css.js';
import { BACKEND_MASON } from '../sab/protocol.js';
import { View, type ViewBase } from '../view.js';
import { ViewPlatformRegistry } from '../view/platform-registry.js';
import { registerMasonAriaBatchSink } from '../web/aria.js';
import { syncMasonAdapterEventMask } from './events.js';
import {
  flushRegisteredMasonTransports,
  isMasonTransportAvailable,
  resetRegisteredMasonTransports,
  resolveMasonTransport,
} from './transport-registry.js';
import {
  activePointerCaptures,
  getCompatViewHooks,
  getMasonBinding,
  lastSyncedEventMask,
  lastSyncedPseudoMask,
  masonNodeBindings,
  type MasonHostAdapter,
  type MasonNodeBinding,
} from './types.js';

let customHostAdapter: MasonHostAdapter | null = null;

/* ---- Adapter Selection, Reset, Flush & Debug Read Barriers ---- */

/** Reset state on any lazily instantiated platform batch adapters without instantiating inactive ones. */
export function resetMasonAdapters(): void {
  resetRegisteredMasonTransports();
}

/** Explicitly override the active Mason host adapter (primarily for tests or custom hosts). */
export function setMasonHostAdapter(adapter: MasonHostAdapter | null): void {
  customHostAdapter = adapter;
  resetMasonAdapters();
}

/** Flush any queued JS `MASON_BATCH_PROTOCOL v1` mutations synchronously across active native batch bridges. */
export function flushMasonBatchQueue(): number {
  let executed = 0;
  if (customHostAdapter?.batch) {
    executed += customHostAdapter.batch.flushBatch() || 0;
  }
  executed += flushRegisteredMasonTransports();
  return executed;
}

/**
 * Auto-detect and lazily instantiate the active Mason host adapter via
 * `transport-registry.ts` (Custom -> registered transports in priority order),
 * or return `null` when running in headless mode with no native Mason host available.
 */
export function getMasonHostAdapter(): MasonHostAdapter | null {
  if (customHostAdapter !== null) {
    return customHostAdapter;
  }
  return resolveMasonTransport();
}

/** Synchronous read-barrier wrapper for `captureRootPng` — routes through the active adapter's `debug` capability. */
export function captureMasonRootPng(pngPath: string): string {
  flushPendingMasonCssSyncs();
  flushMasonBatchQueue();
  return getMasonHostAdapter()?.debug?.captureRootPng?.(pngPath) ?? '';
}

/** Synchronous read-barrier wrapper for `dumpTreeJson` — routes through the active adapter's `debug` capability. */
export function dumpMasonTreeJson(): string {
  flushPendingMasonCssSyncs();
  flushMasonBatchQueue();
  return getMasonHostAdapter()?.debug?.dumpTreeJson?.() ?? '[]';
}

/** Synchronous read-barrier wrapper for `simulateEvent` — routes through the active adapter's `debug` capability. */
export function simulateMasonEvent(
  nodeId: number,
  eventType: string,
  payloadJson = '{}',
): boolean {
  flushPendingMasonCssSyncs();
  flushMasonBatchQueue();
  return Boolean(getMasonHostAdapter()?.debug?.simulateEvent?.(nodeId, eventType, payloadJson));
}

/* ---- Register CSS & ARIA Sinks ---- */

registerMasonCssSyncSink({
  canSync(view) {
    const b = masonNodeBindings.get(view);
    return b !== undefined && b.nodeId !== 0;
  },
  applyCssBlock(view, css) {
    const b = masonNodeBindings.get(view);
    if (b && b.nodeId !== 0) b.adapter.applyCssBlock(view, b.nodeId, css);
  },
  setOpacity(view, opacity) {
    const b = masonNodeBindings.get(view);
    if (b && b.nodeId !== 0) b.adapter.setOpacity(view, b.nodeId, opacity);
  },
  setClip(view, clip) {
    const b = masonNodeBindings.get(view);
    if (b && b.nodeId !== 0) b.adapter.setClip(view, b.nodeId, clip);
  },
  setTransform(view, tx, ty, sx, sy, rot) {
    const b = masonNodeBindings.get(view);
    if (b && b.nodeId !== 0) b.adapter.visual?.setTransform(view, b.nodeId, tx, ty, sx, sy, rot);
  },
  setFontFamily(view, family) {
    const b = masonNodeBindings.get(view);
    if (b && b.nodeId !== 0) b.adapter.setFontFamily(view, b.nodeId, family);
  },
  handlesInlineClipAndFont(view) {
    return masonNodeBindings.get(view)?.adapter.capabilities?.handlesInlineClipAndFont === true;
  },
  syncEvents(view) {
    syncMasonAdapterEventMask(view);
  },
  flushBatches() {
    flushMasonBatchQueue();
  },
});

registerMasonAriaBatchSink((view, propId, value) => {
  const b = masonNodeBindings.get(view);
  if (!b || b.nodeId === 0 || !b.adapter.events) {
    return false;
  }
  b.adapter.events.setAria(view as View, b.nodeId, propId, value);
  return true;
});

/* ---- Shared Lifecycle, Proxy Traversal & Foreign-View Adoption ---- */

export function resolveLazyMasonNativeView(view: View): unknown {
  const b = masonNodeBindings.get(view);
  if (!b || b.nodeId === 0) return undefined;
  return b.adapter.getNativeView(view, b.nodeId);
}

export function getMasonActualSize(
  view: View,
  superGetActualSize: () => { width: number; height: number },
): { width: number; height: number } {
  const b = getMasonBinding(view);
  if (b && b.nodeId !== 0) {
    const rect = b.adapter.measurement?.getBoundingRect(view, b.nodeId);
    if (rect && (rect.width > 0 || rect.height > 0)) {
      return { width: rect.width, height: rect.height };
    }
    if (view._nativeView === undefined && b.adapter.capabilities?.lazyNativeView === true) {
      void view.nativeViewProtected;
    }
  }
  return superGetActualSize();
}

export function isProxyContainerView(node: ViewBase | null | undefined): boolean {
  if (!node) return false;
  return (
    getCompatViewHooks(node).isProxy === true ||
    node.constructor?.name === 'ProxyViewContainer'
  );
}

function findNearestNonProxyParent(start: ViewBase | null | undefined): ViewBase | null {
  let cur: ViewBase | null | undefined = start;
  while (cur) {
    if (!isProxyContainerView(cur)) {
      return cur;
    }
    cur = cur.parent;
  }
  return null;
}

export function computeFlattenedMasonIndex(ancestor: ViewBase, targetChild: ViewBase): number {
  let idx = 0;
  let found = false;
  const walk = (node: ViewBase): void => {
    for (let i = 0; i < node._children.length; i++) {
      if (found) return;
      const c = node._children[i];
      if (!c) continue;
      if (c === targetChild) {
        found = true;
        return;
      }
      if (isProxyContainerView(c)) {
        walk(c);
      } else {
        const b = masonNodeBindings.get(c);
        if (b && b.nodeId !== 0 && c._isAddedToNativeVisualTree) {
          idx++;
        }
      }
    }
  };
  walk(ancestor);
  return found ? idx : -1;
}

function findNearestMasonAncestorBinding(
  start: ViewBase | null | undefined,
): { view: View; binding: MasonNodeBinding } | null {
  let cur: ViewBase | null | undefined = start;
  while (cur) {
    const b = masonNodeBindings.get(cur);
    if (b && b.nodeId !== 0) {
      return { view: cur as View, binding: b };
    }
    if (isProxyContainerView(cur)) {
      cur = cur.parent;
      continue;
    }
    break;
  }
  return null;
}

export function attachForeignChildToAdapter(
  parent: View,
  parentBinding: MasonNodeBinding,
  child: View,
  atIndex?: number,
): void {
  if (parentBinding.nodeId === 0 || child.nativeViewProtected == null) return;
  const adapter = parentBinding.adapter;
  if (!adapter.foreignView) return;
  let childBinding = masonNodeBindings.get(child);
  if (!childBinding) {
    const adoptedId = adapter.foreignView.adoptForeignView(child, child.nativeViewProtected);
    if (adoptedId === 0) return;
    childBinding = { adapter, nodeId: adoptedId, foreign: true };
    masonNodeBindings.set(child, childBinding);
    const css = buildMasonCssBlock(child, 'foreign-layout');
    if (css) adapter.applyCssBlock(child, adoptedId, css);
  }
  if (atIndex !== undefined && atIndex >= 0) {
    adapter.tree?.insertChild(parent, parentBinding.nodeId, child, childBinding.nodeId, atIndex);
  } else {
    adapter.tree?.appendChild(parent, parentBinding.nodeId, child, childBinding.nodeId);
  }
}

export function attachMasonChildToNativeTree(
  parent: View,
  child: ViewBase,
  atIndex?: number,
): boolean {
  const parentB = getMasonBinding(parent);
  if (parentB && parentB.nodeId !== 0) {
    const childB = getMasonBinding(child);
    if (childB && childB.adapter === parentB.adapter && childB.nodeId !== 0) {
      const flatIdx = computeFlattenedMasonIndex(parent, child);
      if (flatIdx >= 0) {
        parentB.adapter.tree?.insertChild(parent, parentB.nodeId, child as View, childB.nodeId, flatIdx);
      } else if (atIndex !== undefined && atIndex >= 0) {
        parentB.adapter.tree?.insertChild(parent, parentB.nodeId, child as View, childB.nodeId, atIndex);
      } else {
        parentB.adapter.tree?.appendChild(parent, parentB.nodeId, child as View, childB.nodeId);
      }
      return true;
    }
    if (
      !getCompatViewHooks(child).isMason &&
      !isProxyContainerView(child) &&
      child instanceof View &&
      child.nativeViewProtected !== undefined
    ) {
      attachForeignChildToAdapter(parent, parentB, child, atIndex);
      return true;
    }
  }
  return false;
}

export function removeMasonChildFromNativeTree(parent: View, child: ViewBase): void {
  const parentB = getMasonBinding(parent);
  const childB = getMasonBinding(child);
  if (
    parentB &&
    childB &&
    parentB.adapter === childB.adapter &&
    parentB.nodeId !== 0 &&
    childB.nodeId !== 0
  ) {
    parentB.adapter.tree?.removeChild(parent, parentB.nodeId, child as View, childB.nodeId);
  }
}

function mountGracefulFallback(view: View): void {
  const scope = getCompatViewHooks(view)._getActiveCssScope?.();
  scope?.applyToView(view);
  view._isAddedToNativeVisualTree = true;
  for (let i = 0; i < view._children.length; i++) {
    const child = view._children[i];
    if (child && typeof child._setupUI === 'function') {
      child._setupUI(null, i);
    }
  }
}

function mountViaAdapter(
  view: View,
  adapter: MasonHostAdapter,
  opcode: number,
  atIndex?: number,
): void {
  if (!adapter.isAvailable()) {
    mountGracefulFallback(view);
    return;
  }
  let binding = masonNodeBindings.get(view);
  if (!binding) {
    const nodeId = adapter.createNode(view, opcode);
    binding = { adapter, nodeId };
    masonNodeBindings.set(view, binding);
    if (nodeId !== 0) {
      if (adapter.capabilities?.lazyNativeView === true) {
        view._hasNativeView = true;
      } else {
        const native = adapter.getNativeView(view, nodeId);
        if (native !== undefined) {
          view.nativeViewProtected = native;
          view._hasNativeView = true;
        }
      }
    }
  }

  const hooks = getCompatViewHooks(view);
  const scope = hooks._getActiveCssScope?.();
  scope?.applyToView(view);

  if (binding.nodeId !== 0) {
    syncMasonViewCssNow(view);
    hooks._syncMasonAdapterProps?.(adapter, binding.nodeId);
  }

  // Attach to parent (either another Mason adapter node OR a host WinUI/native container)
  if (view.parent != null && !view._isAddedToNativeVisualTree) {
    const parentBinding = findNearestMasonAncestorBinding(view.parent);
    if (
      parentBinding &&
      parentBinding.binding.adapter === adapter &&
      parentBinding.binding.nodeId !== 0 &&
      binding.nodeId !== 0
    ) {
      const flatIdx = computeFlattenedMasonIndex(parentBinding.view, view);
      if (flatIdx >= 0) {
        adapter.tree?.insertChild(parentBinding.view, parentBinding.binding.nodeId, view, binding.nodeId, flatIdx);
      } else if (atIndex !== undefined && atIndex >= 0) {
        adapter.tree?.insertChild(parentBinding.view, parentBinding.binding.nodeId, view, binding.nodeId, atIndex);
      } else {
        adapter.tree?.appendChild(parentBinding.view, parentBinding.binding.nodeId, view, binding.nodeId);
      }
    } else if (view.nativeViewProtected != null) {
      const nonProxyParent = findNearestNonProxyParent(view.parent);
      const parentNative = nonProxyParent?.nativeViewProtected;
      const winui = ViewPlatformRegistry.getWinUIHooks();
      if (winui?.isWinUIPanel(parentNative)) {
        winui.attachWinUIChild(parentNative, view.nativeViewProtected, atIndex);
      } else if (nonProxyParent) {
        nonProxyParent._addViewToNativeVisualTree(view, atIndex);
      }
    }
  } else if (view.parent == null && binding.nodeId !== 0) {
    adapter.tree?.setRoot?.(view, binding.nodeId);
  }

  view._isAddedToNativeVisualTree = true;

  for (let i = 0; i < view._children.length; i++) {
    const child = view._children[i];
    if (!child || typeof child._setupUI !== 'function') continue;
    child._setupUI(null, i);
    if (
      !getCompatViewHooks(child).isMason &&
      !isProxyContainerView(child) &&
      child instanceof View
    ) {
      attachForeignChildToAdapter(view, binding, child, i);
    }
  }

  if (binding.nodeId !== 0) {
    adapter.capabilities?.onMounted?.(view);
  }
}

/**
 * Cross-platform `_setupUI` helper shared by all Mason view classes.
 */
export function setupMasonViewUI(
  view: View,
  opcode: number,
  context: CompatKernelHost<number> | null | undefined,
  atIndex: number | undefined,
  superSetup: (ctx?: CompatKernelHost<number> | null, idx?: number) => void,
): void {
  const host = context ?? view.parent?.kernelHost ?? view.kernelHost ?? null;
  const sabHooks = ViewPlatformRegistry.getAndroidSabHooks();
  const sabSession =
    host === null
      ? (view.parent?._sabSession ?? sabHooks?.getActiveStandardSabSession() ?? null)
      : null;

  // 1. Custom injected adapter takes top priority
  if (customHostAdapter !== null) {
    mountViaAdapter(view, customHostAdapter, opcode, atIndex);
    return;
  }

  // 2. Modular Android MasonKit batch bridge takes priority over legacy SAB
  if (host === null && isMasonTransportAvailable('android-batch')) {
    const androidBatchAdapter = resolveMasonTransport('android-batch');
    if (androidBatchAdapter !== null) {
      mountViaAdapter(view, androidBatchAdapter, opcode, atIndex);
      return;
    }
  }

  // 3. Android SAB compatibility path — guarded by `hasMasonBackend()`
  if (sabSession !== null) {
    if (sabSession.hasMasonBackend()) {
      view._sabBackendId = sabHooks?.BACKEND_MASON ?? BACKEND_MASON;
      superSetup(context, atIndex);
      return;
    }
    view._sabBackendId = 0;
    mountGracefulFallback(view);
    return;
  }

  // 4. Desktop Node-API SAB (`CompatKernelHost`)
  if (host !== null) {
    view._widgetOpcode = opcode;
    superSetup(host, atIndex);
    if (view.nodeId !== 0) {
      const desktopAdapter = resolveMasonTransport('desktop-kernel');
      if (desktopAdapter !== null) {
        masonNodeBindings.set(view, { adapter: desktopAdapter, nodeId: view.nodeId });
        syncMasonViewCssNow(view);
        getCompatViewHooks(view)._syncMasonAdapterProps?.(desktopAdapter, view.nodeId);
      }
    }
    return;
  }

  // 5. Capability-driven auto-detection for any batch-protocol adapter (WinUI, Android, Linux, iOS)
  const adapter = getMasonHostAdapter();
  if (adapter?.capabilities?.isBatchProtocol === true) {
    mountViaAdapter(view, adapter, opcode, atIndex);
    return;
  }

  // 6. Headless / Vitest fallback
  superSetup(context, atIndex);
}

export function tearDownMasonAdapter(view: View): void {
  clearMasonCssCache(view);
  activePointerCaptures.delete(view);
  lastSyncedEventMask.delete(view);
  lastSyncedPseudoMask.delete(view);
  const b = masonNodeBindings.get(view);
  if (!b) return;
  masonNodeBindings.delete(view);
  if (view.parent != null && view._nativeView !== undefined && view.parent._nativeView !== undefined) {
    const parentNative = view.parent._nativeView;
    const winui = ViewPlatformRegistry.getWinUIHooks();
    if (winui?.isWinUIPanel(parentNative)) {
      winui.detachWinUIChild(parentNative, view._nativeView);
    }
  }
  if (b.nodeId !== 0) {
    b.adapter.tree?.destroyNode(view, b.nodeId);
  }
}
