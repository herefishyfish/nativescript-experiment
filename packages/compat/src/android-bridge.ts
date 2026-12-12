import type { CompatNativeViewBridge } from './kernel-host.js';

/** Subset of `org.nativescript.experiment.NsAndroidRuntime` used to host plugin-created views. */
export interface AndroidHostedViewRuntime {
  registerHostedView(nativeView: unknown): number;
  getHostContext(): unknown;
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
