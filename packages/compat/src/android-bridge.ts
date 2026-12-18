import type { CompatNativeViewBridge } from './kernel-host.js';
import type { ViewBase } from './view.js';

/** Subset of `org.nativescript.experiment.NsAndroidRuntime` used to host plugin-created or pure-legacy views. */
export interface AndroidHostedViewRuntime {
  registerHostedView(nativeView: unknown): number;
  getHostContext(): unknown;
  /** Attach a zero-MasonKit legacy root `android.view.View` directly to the Activity host container. */
  setLegacyRootView?(nativeView: unknown): void;
}

export function createAndroidNativeViewBridge(runtime: AndroidHostedViewRuntime): CompatNativeViewBridge {
  return {
    platform: 'android',
    get context() {
      return runtime.getHostContext();
    },
    registerNativeView: (nativeView) => runtime.registerHostedView(nativeView),
  };
}

/**
 * Boot a pure-compat view subtree directly onto Android's native `ViewGroup` host
 * (`NsAndroidRuntime.setLegacyRootView`) with ZERO MasonKit and ZERO SAB kernel nodes.
 */
export function mountAndroidLegacyRoot(root: ViewBase, runtime: AndroidHostedViewRuntime): unknown {
  root._setupUI(null);
  if (typeof runtime.setLegacyRootView === 'function' && root.nativeViewProtected !== undefined) {
    runtime.setLegacyRootView(root.nativeViewProtected);
  }
  root.onLoaded();
  return root.nativeViewProtected;
}
