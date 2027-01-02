import {
  CacheMode,
  getAndroidAccessibilityManager as getAndroidAccessibilityManagerForHost,
  getImageFetcher,
  initImageCache,
  isAccessibilityServiceEnabled as isAccessibilityServiceEnabledForHost,
  setImageFetcher,
} from './helpers.js';
import { Application, ApplicationManager } from './manager.js';
import type {
  ApplicationEventCallback,
  ApplicationEventData,
  ApplicationRunEntry,
  CssChangedEventData,
  DeviceOrientation,
  DiscardedErrorEventData,
  FontScaleChangedEventData,
  InitRootViewEventData,
  LaunchEventData,
  LayoutDirection,
  LayoutDirectionChangedEventData,
  LoadAppCSSEventData,
  OpenURLEventData,
  OrientationChangedEventData,
  PlatformHostKey,
  PlatformHostSlot,
  RootViewFactory,
  RootViewLifecycleLike,
  SystemAppearance,
  SystemAppearanceChangedEventData,
  UnhandledErrorEventData,
} from './types.js';

export {
  Application,
  ApplicationManager,
  CacheMode,
  getImageFetcher,
  initImageCache,
  setImageFetcher,
  type ApplicationEventCallback,
  type ApplicationEventData,
  type ApplicationRunEntry,
  type CssChangedEventData,
  type DeviceOrientation,
  type DiscardedErrorEventData,
  type FontScaleChangedEventData,
  type InitRootViewEventData,
  type LaunchEventData,
  type LayoutDirection,
  type LayoutDirectionChangedEventData,
  type LoadAppCSSEventData,
  type OpenURLEventData,
  type OrientationChangedEventData,
  type PlatformHostKey,
  type PlatformHostSlot,
  type RootViewFactory,
  type SystemAppearance,
  type SystemAppearanceChangedEventData,
  type UnhandledErrorEventData,
};

// ---------------------------------------------------------------------------
// Top-level `@nativescript/core/application` & `application/helpers-common`
// compatible function and constant exports
// ---------------------------------------------------------------------------

export const launchEvent = Application.launchEvent;
export const readyEvent = Application.readyEvent;
export const displayedEvent = Application.displayedEvent;
export const suspendEvent = Application.suspendEvent;
export const resumeEvent = Application.resumeEvent;
export const backgroundEvent = Application.backgroundEvent;
export const foregroundEvent = Application.foregroundEvent;
export const exitEvent = Application.exitEvent;
export const lowMemoryEvent = Application.lowMemoryEvent;
export const uncaughtErrorEvent = Application.uncaughtErrorEvent;
export const discardedErrorEvent = Application.discardedErrorEvent;
export const orientationChangedEvent = Application.orientationChangedEvent;
export const systemAppearanceChangedEvent = Application.systemAppearanceChangedEvent;
export const layoutDirectionChangedEvent = Application.layoutDirectionChangedEvent;
export const fontScaleChangedEvent = Application.fontScaleChangedEvent;
export const livesyncEvent = Application.livesyncEvent;
export const loadAppCssEvent = Application.loadAppCssEvent;
export const cssChangedEvent = Application.cssChangedEvent;
export const initRootViewEvent = Application.initRootViewEvent;
export const openURLEvent = Application.openURLEvent;

export function notifyExit(data?: Partial<ApplicationEventData>): void {
  Application.notifyExit(data);
}

export function getNativeApp<T = unknown>(): T {
  return Application.getNativeApplication() as T;
}

export function setNativeApp(app: unknown): void {
  Application.setNativeApplication(app);
}

export function getRootView<T = any>(): T | undefined {
  return Application.getRootView<T>();
}

export function setRootView(view: unknown): void {
  Application.setRootView(view);
}

export function resetRootView(entry?: string | ApplicationRunEntry): unknown {
  return Application.resetRootView(entry);
}

export function _resetRootView(entry?: string | ApplicationRunEntry): unknown {
  return Application._resetRootView(entry);
}

export function run(entry?: string | ApplicationRunEntry): void {
  Application.run(entry);
}

export function on<T extends ApplicationEventData = ApplicationEventData>(
  eventNames: string,
  callback: ApplicationEventCallback<T>,
  thisArg?: unknown,
): void {
  Application.on(eventNames, callback, thisArg);
}

export function once<T extends ApplicationEventData = ApplicationEventData>(
  eventNames: string,
  callback: ApplicationEventCallback<T>,
  thisArg?: unknown,
): void {
  Application.once(eventNames, callback, thisArg);
}

export function off<T extends ApplicationEventData = ApplicationEventData>(
  eventNames: string,
  callback?: ApplicationEventCallback<T>,
  thisArg?: unknown,
): void {
  Application.off(eventNames, callback, thisArg);
}

export function notify<T extends ApplicationEventData>(data: T): void {
  Application.notify(data);
}

export function hasListeners(eventName: string): boolean {
  return Application.hasListeners(eventName);
}

export function addCss(cssText: string, attributeScoped?: boolean): void {
  Application.addCss(cssText, attributeScoped);
}

export function setCssFileName(cssFileName: string): void {
  Application.setCssFileName(cssFileName);
}

export function getCssFileName(): string {
  return Application.getCssFileName();
}

export function loadAppCss(): void {
  Application.loadAppCss();
}

export function getResources(): Record<string, unknown> {
  return Application.getResources();
}

export function setResources(res: Record<string, unknown>): void {
  Application.setResources(res);
}

export function getMainEntry(): ApplicationRunEntry | undefined {
  return Application.getMainEntry();
}

export function getAppMainEntry(): ApplicationRunEntry | undefined {
  return Application.getMainEntry();
}

export function setAppMainEntry(entry: ApplicationRunEntry | undefined): void {
  Application.setMainEntry(entry);
}

export function isAppInBackground(): boolean {
  return Application.inBackground;
}

export function setAppInBackground(value: boolean): void {
  Application.setInBackground(value);
}

export function getAutoSystemAppearanceChanged(): boolean {
  return Application.autoSystemAppearanceChanged;
}

export function setAutoSystemAppearanceChanged(value: boolean): void {
  Application.setAutoSystemAppearanceChanged(value);
}

export function systemAppearance(): SystemAppearance {
  return Application.systemAppearance();
}

export function orientation(): DeviceOrientation {
  return Application.orientation();
}

export function layoutDirection(): LayoutDirection {
  return Application.layoutDirection();
}

export function getApplicationProperties(): {
  orientation: DeviceOrientation;
  systemAppearance: SystemAppearance | null;
} {
  return {
    orientation: Application.orientation(),
    systemAppearance: Application.systemAppearance(),
  };
}

export function forEachLoadedView(
  app: { getRootView(): unknown; _getWindows?: () => Array<{ rootView?: unknown }> },
  visit: (view: unknown) => boolean | void,
): void {
  const roots = new Set<unknown>();
  const primary = app.getRootView();
  if (primary) {
    roots.add(primary);
  }
  const windows = app._getWindows?.() ?? [];
  for (const win of windows) {
    if (win.rootView) {
      roots.add(win.rootView);
    }
  }
  for (const root of [...roots]) {
    const modals = (root as RootViewLifecycleLike)?._getRootModalViews?.();
    if (modals) {
      for (const modal of modals) {
        if (modal) {
          roots.add(modal);
        }
      }
    }
  }

  let stopped = false;
  const walk = (view: unknown): boolean => {
    if (stopped) {
      return false;
    }
    if (visit(view) === false) {
      stopped = true;
      return false;
    }
    (view as RootViewLifecycleLike)?.eachChild?.(walk);
    return !stopped;
  };

  for (const root of roots) {
    if (stopped) {
      break;
    }
    walk(root);
  }
}

export function getAndroidAccessibilityManager(): unknown {
  return getAndroidAccessibilityManagerForHost(Application.android);
}

export function isAccessibilityServiceEnabled(): boolean {
  return isAccessibilityServiceEnabledForHost(Application.android);
}
