/**
 * Linux GTK4 root mounting and `Application.run` / `Application.resetRootView`
 * handlers for `tools/core-dropin`.
 */

import { Application, type ApplicationRunEntry } from '@ns-experiment/core/application';
import { setPlatformInfo } from '@ns-experiment/core/platform';
import { flushPendingMasonCssSyncs } from '@ns-experiment/compat/mason-css';
import { ViewBase } from '@ns-experiment/compat/view';
import type { DropinPlatformDriver } from './driver.js';
import {
  loadAppCssFromBundle,
  normalizeRunEntry,
  resolveNativeContent,
  resolveRootFromEntry,
  teardownReplacedRootView,
} from './entry-resolver.js';
import { isLinuxGtkRuntime } from './runtime-detect.js';

interface LinuxHostGlobals {
  __nsLinuxMountRoot?: (widget: unknown) => void;
}

export { isLinuxGtkRuntime };

export function mountLinuxGtkRootView(rootView: unknown): void {
  if (rootView == null || !isLinuxGtkRuntime()) {
    return;
  }
  teardownReplacedRootView(Application.getRootView(), rootView);

  Application.setRootView(rootView);
  loadAppCssFromBundle();
  Application.loadAppCss();

  if (rootView instanceof ViewBase) {
    if (!rootView._isAddedToNativeVisualTree) {
      rootView._setupAsRootView();
    }
    flushPendingMasonCssSyncs();
    const nativeWidget = resolveNativeContent(rootView);
    const mountRoot = (globalThis as LinuxHostGlobals).__nsLinuxMountRoot;
    if (nativeWidget != null && typeof mountRoot === 'function') {
      mountRoot(nativeWidget);
    }
  }

  Application.initRootView(rootView);
  if (rootView instanceof ViewBase && !rootView.isLoaded) {
    rootView.callLoaded();
  }
  if (!Application.hasDisplayed()) {
    Application.notify({
      eventName: Application.displayedEvent,
      object: Application,
    });
  }
}

export function runLinuxApplication(normalized: ApplicationRunEntry): void {
  setPlatformInfo({
    device: {
      os: 'Linux',
      deviceType: 'Desktop',
    },
  });
  Application.setMainEntry(normalized);
  Application._markLaunched();
  const launchArgs: {
    eventName: string;
    object: unknown;
    root?: unknown;
  } = {
    eventName: Application.launchEvent,
    object: Application,
    ...(normalized.root !== undefined ? { root: normalized.root } : {}),
  };
  Application.notify(launchArgs);

  const rootView = resolveRootFromEntry(normalized, launchArgs.root);
  if (rootView != null) {
    mountLinuxGtkRootView(rootView);
  }
}

export function resetLinuxRootView(entry?: string | ApplicationRunEntry): unknown {
  const normalized = normalizeRunEntry(entry, Application.getMainEntry());
  if (entry !== undefined) {
    Application.setMainEntry(normalized);
  }
  const nextRoot = resolveRootFromEntry(normalized);
  if (nextRoot != null) {
    mountLinuxGtkRootView(nextRoot);
  }
  return Application.getRootView();
}

export const linuxPlatformDriver: DropinPlatformDriver = {
  id: 'linux',
  isActive: isLinuxGtkRuntime,
  init(): void {
    // Linux platform metrics are configured on run.
  },
  run: runLinuxApplication,
  resetRootView: resetLinuxRootView,
};
