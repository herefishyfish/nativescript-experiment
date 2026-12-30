import type { CompatNativeViewBridge } from './kernel-host.js';
import {
  ensureAndroidStandardSabSession,
  type StandardSabNativeViewProvider,
} from './sab-android.js';
import type { ViewBase } from './view.js';

/** Subset of `org.nativescript.experiment.NsAndroidRuntime` used to host plugin-created or standard Android views. */
export interface AndroidHostedViewRuntime extends StandardSabNativeViewProvider {
  registerHostedView(nativeView: unknown): number;
  getHostContext(): unknown;
  /** Attach a zero-MasonKit root `android.view.View` directly to the Activity host container. */
  setLegacyRootView?(nativeView: unknown): void;
}

export function createAndroidNativeViewBridge(
  runtime: AndroidHostedViewRuntime,
): CompatNativeViewBridge {
  return {
    platform: 'android',
    get context() {
      return runtime.getHostContext();
    },
    registerNativeView: (nativeView) => runtime.registerHostedView(nativeView),
  };
}

/**
 * Boot a pure-compat view subtree onto Android's native host container with ZERO MasonKit:
 * - When the N-API kernel bridge and `BACKEND_STANDARD = 1` are available, encodes the entire
 *   tree into the SharedArrayBuffer ring and drains it in 1 N-API + 1 JNI `executeBatch` call
 *   with ZERO V8 Java proxy allocations for built-in views until `view.nativeView` / `view.android`
 *   is accessed.
 * - Otherwise falls back cleanly to direct `NsAndroidRuntime.setLegacyRootView` mounting.
 */
export function mountAndroidStandardRoot(
  root: ViewBase,
  runtime: AndroidHostedViewRuntime,
): unknown {
  const session = ensureAndroidStandardSabSession(runtime);
  if (session !== null) {
    session.beginBatch();
    try {
      root._setupUI(null);
      if (root._sabNodeId !== 0) {
        session.setRoot(root._sabNodeId);
      } else if (typeof runtime.setLegacyRootView === 'function' && root._nativeView !== undefined) {
        runtime.setLegacyRootView(root._nativeView);
      }
    } finally {
      session.endBatch(true);
    }
    root.onLoaded();
    return root._nativeView;
  }

  root._setupUI(null);
  if (typeof runtime.setLegacyRootView === 'function' && root._nativeView !== undefined) {
    runtime.setLegacyRootView(root._nativeView);
  }
  root.onLoaded();
  return root._nativeView;
}

/** Backward-compatible alias for `mountAndroidStandardRoot`. */
export const mountAndroidLegacyRoot = mountAndroidStandardRoot;
