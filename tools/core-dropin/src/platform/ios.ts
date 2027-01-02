/**
 * iOS UIKit & macOS AppKit runtime detection, platform slot initialization,
 * root mounting, and `Application.run` / `Application.resetRootView` handlers
 * for `tools/core-dropin`.
 */

import { Application, type ApplicationRunEntry } from '@ns-experiment/core/application';
import { setPlatformInfo } from '@ns-experiment/core/platform';
import { flushPendingMasonCssSyncs } from '@ns-experiment/compat/mason-css';
import { ViewBase, installNativeViewBridge } from '@ns-experiment/compat/view';
import {
  loadAppCssFromBundle,
  normalizeRunEntry,
  resolveNativeContent,
  resolveRootFromEntry,
  teardownReplacedRootView,
} from './entry-resolver.js';
import { isIOSRuntimeHost, isMacOSRuntimeHost } from './runtime-detect.js';

export function isIOSRuntime(): boolean {
  return isIOSRuntimeHost();
}

export function isMacOSRuntime(): boolean {
  return isMacOSRuntimeHost();
}

export function isAppleRuntime(): boolean {
  return isIOSRuntimeHost() || isMacOSRuntimeHost();
}

export function syncApplePlatformMetrics(): void {
  try {
    const g = globalThis as Record<string, any>;
    if (isMacOSRuntimeHost()) {
      const screen = g['NSScreen']?.mainScreen;
      const frame = screen?.frame;
      const scale = Number(screen?.backingScaleFactor ?? 1);
      setPlatformInfo({
        device: { os: 'macOS', deviceType: 'Desktop' },
        ...(frame
          ? {
              screen: {
                scale: Number.isFinite(scale) && scale > 0 ? scale : 1,
                widthDIPs: Number(frame.size?.width ?? 0),
                heightDIPs: Number(frame.size?.height ?? 0),
              },
            }
          : {}),
      });
      return;
    }
    const uiScreen = g['UIScreen']?.mainScreen;
    const bounds = uiScreen?.bounds;
    const scale = Number(uiScreen?.scale ?? 1);
    setPlatformInfo({
      device: { os: 'iOS', deviceType: 'Phone' },
      ...(bounds
        ? {
            screen: {
              scale: Number.isFinite(scale) && scale > 0 ? scale : 1,
              widthDIPs: Number(bounds.size?.width ?? 0),
              heightDIPs: Number(bounds.size?.height ?? 0),
            },
          }
        : {}),
    });
  } catch {
    // Ignore on headless hosts.
  }
}

export function ensureAppleSlot(): Record<string, any> {
  const key = isMacOSRuntimeHost() ? 'macos' : 'ios';
  const g = globalThis as Record<string, any>;
  let slot = (Application as unknown as Record<string, any>)[key] as Record<string, any> | undefined;
  if (!slot) {
    slot = {
      platform: key,
      nativeApp:
        key === 'macos'
          ? g['NSApplication']?.sharedApplication
          : g['UIApplication']?.sharedApplication,
      getNativeApplication: () =>
        key === 'macos'
          ? g['NSApplication']?.sharedApplication
          : g['UIApplication']?.sharedApplication,
    };
    Application.setPlatformHost(key, slot as any);
    slot = (Application as unknown as Record<string, any>)[key] as Record<string, any>;
  }
  return slot;
}

export function initApplePlatform(): void {
  if (isAppleRuntime()) {
    ensureAppleSlot();
    syncApplePlatformMetrics();
  }
}

export function mountAppleRootView(rootView: unknown): void {
  if (rootView == null || !isAppleRuntime()) {
    return;
  }
  const platformKey = isMacOSRuntimeHost() ? 'macos' : 'ios';
  installNativeViewBridge({
    platform: platformKey,
    context: ensureAppleSlot().nativeApp,
    registerNativeView: () => 0,
  });

  teardownReplacedRootView(Application.getRootView(), rootView);
  Application.setRootView(rootView);
  loadAppCssFromBundle();
  Application.loadAppCss();

  if (rootView instanceof ViewBase) {
    if (!rootView._isAddedToNativeVisualTree) {
      rootView._setupAsRootView();
    }
    flushPendingMasonCssSyncs();
    const nativeView = resolveNativeContent(rootView);
    const g = globalThis as Record<string, any>;
    if (nativeView != null && typeof g['__nsIOSMountRoot'] === 'function') {
      g['__nsIOSMountRoot'](nativeView);
    } else if (nativeView != null && typeof g['__nsMacOSMountRoot'] === 'function') {
      g['__nsMacOSMountRoot'](nativeView);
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
      ...(platformKey === 'ios' ? { ios: Application.ios } : {}),
    });
  }
}

export function runAppleApplication(normalized: ApplicationRunEntry): void {
  ensureAppleSlot();
  syncApplePlatformMetrics();
  Application.setMainEntry(normalized);
  Application._markLaunched();

  const launchArgs: {
    eventName: string;
    object: unknown;
    ios?: unknown;
    root?: unknown;
  } = {
    eventName: Application.launchEvent,
    object: Application,
    ...(isIOSRuntimeHost() ? { ios: Application.ios } : {}),
    ...(normalized.root !== undefined ? { root: normalized.root } : {}),
  };
  Application.notify(launchArgs);

  const rootView = resolveRootFromEntry(normalized, launchArgs.root);
  if (rootView != null) {
    mountAppleRootView(rootView);
  }
}

export function resetAppleRootView(entry?: string | ApplicationRunEntry): unknown {
  const normalized = normalizeRunEntry(entry, Application.getMainEntry());
  if (entry !== undefined) {
    Application.setMainEntry(normalized);
  }
  const nextRoot = resolveRootFromEntry(normalized);
  if (nextRoot != null) {
    mountAppleRootView(nextRoot);
  }
  return Application.getRootView();
}
