/**
 * Windows WinUI 3 (`@nativescript/windows`) window lifecycle, theme/resize wiring,
 * and `Application.run` / `Application.resetRootView` handlers for `tools/core-dropin`.
 */

import {
  Application,
  type ApplicationRunEntry,
  type DeviceOrientation,
  type LayoutDirection,
  type OrientationChangedEventData,
  type SystemAppearance,
  type UnhandledErrorEventData,
} from '@ns-experiment/core/application';
import { setPlatformInfo } from '@ns-experiment/core/platform';
import { flushPendingMasonCssSyncs } from '@ns-experiment/compat/mason-css';
import { ViewBase, installNativeViewBridge } from '@ns-experiment/compat/view';
import {
  WindowsNativeWindow,
  applyDefaultWindowTitle,
  findCurrentWindow,
  getCurrentWindow,
  getCurrentWindowScale,
  getWindowBounds,
  getWindowLayoutDirection,
  getWindowOrientation,
  getWindowSystemAppearance,
  isWindowsWinUIRuntime,
  onPrimaryWindowContentChanged,
  releaseWindow,
  setActiveNativeWindow,
  setPrimaryWindow,
  setWindowTitleBarAppearance,
} from '@ns-experiment/compat/windows-winui';
import type { DropinPlatformDriver } from './driver.js';
import {
  loadAppCssFromBundle,
  normalizeRunEntry,
  resolveNativeContent,
  resolveRootFromEntry,
  teardownReplacedRootView,
} from './entry-resolver.js';

interface WinUIAppSlot {
  platform: 'windows';
  nativeApp?: unknown;
  getNativeApplication?: () => unknown;
  orientation?: () => DeviceOrientation;
  systemAppearance?: () => SystemAppearance;
  layoutDirection?: () => LayoutDirection;
}

interface WinUIWindowLike {
  Content?: unknown;
  Activated?: unknown;
  VisibilityChanged?: unknown;
  SizeChanged?: unknown;
  Closed?: unknown;
  Activate?(): void;
}

interface WinUIActivatedEventArgsLike {
  WindowActivationState?: unknown;
}

interface WinUIVisibilityEventArgsLike {
  Visible?: unknown;
}

interface WindowsHostGlobals {
  Microsoft?: {
    UI?: {
      Xaml?: {
        Application?: { Current?: { Exit?(): void } };
        WindowActivationState?: { Deactivated?: unknown };
      };
    };
  };
  NativeScript?: {
    Experiment?: {
      Mason?: {
        NsMasonBatchWinUIBackend?: {
          SetViewportBasis?(width: number, height: number, fontSize: number, scale: number): void;
        };
      };
    };
  };
  NSWinRT?: {
    asDelegate?<T extends (...args: never[]) => void>(fn: T): T;
  };
  Windows?: {
    UI?: {
      ViewManagement?: {
        UISettings?: new () => { ColorValuesChanged?: unknown };
      };
    };
  };
  __nsOnAppEvent?: (kind: number, message?: string) => void;
  __nsNoActivate?: boolean;
  process?: { env?: Record<string, string | undefined> };
  System?: {
    Environment?: {
      GetEnvironmentVariable?(name: string): string | null | undefined;
    };
  };
}

function getWindowsGlobals(): WindowsHostGlobals {
  return globalThis as WindowsHostGlobals;
}

function readWindowsEnvVar(name: string): string {
  const gWin = getWindowsGlobals();
  const procVal = gWin.process?.env?.[name];
  if (typeof procVal === 'string' && procVal.trim().length > 0) {
    return procVal.trim();
  }
  try {
    const sysVal = gWin.System?.Environment?.GetEnvironmentVariable?.(name);
    if (typeof sysVal === 'string' && sysVal.trim().length > 0) {
      return sysVal.trim();
    }
  } catch {
    // Ignore when .NET System.Environment is unavailable.
  }
  return '';
}

function isTruthyEnvFlag(value: string): boolean {
  if (!value) return false;
  const lower = value.toLowerCase();
  return lower !== '0' && lower !== 'false' && lower !== 'off' && lower !== 'no';
}

export function shouldSuppressWinUIActivate(): boolean {
  const gWin = getWindowsGlobals();
  if (gWin.__nsNoActivate === true) {
    return true;
  }
  if (readWindowsEnvVar('DYAD_SELFTEST_OUT').length > 0) {
    return true;
  }
  return isTruthyEnvFlag(readWindowsEnvVar('NS_NO_ACTIVATE'));
}

let winUIPrimaryWindow: WinUIWindowLike | null = null;
let winUINativeWindow: WindowsNativeWindow | null = null;
let winUIWindowShown = false;
let winUIHostCanExit = false;
let winUILifecycleWired = false;
let winUIResizeTimer: ReturnType<typeof setTimeout> | null = null;
let winUILastWidth = Number.NaN;
let winUILastHeight = Number.NaN;
const winUIDelegates: unknown[] = [];

export function isWindowsRuntime(): boolean {
  return isWindowsWinUIRuntime();
}

export function ensureWindowsSlot(): WinUIAppSlot {
  let slot = Application.windows as WinUIAppSlot | undefined;
  const gWin = getWindowsGlobals();
  if (!slot) {
    slot = {
      platform: 'windows',
      nativeApp: gWin.Microsoft?.UI?.Xaml?.Application?.Current,
      getNativeApplication: () => gWin.Microsoft?.UI?.Xaml?.Application?.Current,
      orientation: () => getWindowOrientation(findCurrentWindow()),
      systemAppearance: () => getWindowSystemAppearance(findCurrentWindow()) ?? 'light',
      layoutDirection: () => getWindowLayoutDirection(findCurrentWindow()) ?? 'ltr',
    };
    Application.setPlatformHost('windows', slot);
    slot = Application.windows as WinUIAppSlot;
  }
  return slot;
}

export function syncWindowsPlatformMetrics(
  win?: WinUIWindowLike | null,
  preferredElement?: unknown,
): void {
  try {
    const targetWin = win ?? (findCurrentWindow() as WinUIWindowLike | null);
    const scale = getCurrentWindowScale(preferredElement ?? targetWin?.Content);
    const bounds = getWindowBounds(targetWin, preferredElement);
    const screenUpdate: Record<string, number> = { scale };
    if (bounds && bounds.Width > 0 && bounds.Height > 0) {
      screenUpdate['widthDIPs'] = bounds.Width;
      screenUpdate['heightDIPs'] = bounds.Height;
      screenUpdate['widthPixels'] = Math.round(bounds.Width * scale);
      screenUpdate['heightPixels'] = Math.round(bounds.Height * scale);
      try {
        const masonWinUI = getWindowsGlobals().NativeScript?.Experiment?.Mason
          ?.NsMasonBatchWinUIBackend;
        if (typeof masonWinUI?.SetViewportBasis === 'function') {
          masonWinUI.SetViewportBasis(bounds.Width, bounds.Height, 16, scale);
        }
      } catch {
        // Ignore if Mason WinUI backend is not loaded.
      }
    }
    setPlatformInfo({
      device: {
        os: 'Windows',
        deviceType: 'Desktop',
      },
      screen: screenUpdate,
    });
  } catch {
    // Ignore on headless hosts.
  }
}

export function ensureWinUILifecycle(win: WinUIWindowLike, nativeWin: WindowsNativeWindow): void {
  if (winUILifecycleWired) return;
  winUILifecycleWired = true;
  const gWin = getWindowsGlobals();

  gWin.__nsOnAppEvent = (kind: number, message?: string) => {
    switch (kind) {
      case 6: // Exit
        Application.notifyExit({ windows: Application.windows });
        break;
      case 7: // ExitSupported
        winUIHostCanExit = true;
        break;
      case 5: // UncaughtError
        Application.notify<UnhandledErrorEventData>({
          eventName: Application.uncaughtErrorEvent,
          object: Application,
          windows: Application.windows,
          error: new Error(message ?? 'Unhandled exception'),
        });
        break;
    }
  };

  const NSWinRT = gWin.NSWinRT;
  const asDel = <T extends (...args: never[]) => void>(fn: T): T =>
    NSWinRT && typeof NSWinRT.asDelegate === 'function' ? NSWinRT.asDelegate(fn) : fn;

  try {
    const activatedDel = asDel((_sender: unknown, args: WinUIActivatedEventArgsLike | undefined) => {
      const deactivatedVal = gWin.Microsoft?.UI?.Xaml?.WindowActivationState?.Deactivated;
      const active = args?.WindowActivationState !== deactivatedVal;
      Application.setInBackground(!active, { windows: Application.windows });
    });
    winUIDelegates.push(activatedDel);
    win.Activated = activatedDel;
  } catch {
    // ignore
  }

  try {
    const visDel = asDel((_sender: unknown, args: WinUIVisibilityEventArgsLike | undefined) => {
      const visible = Boolean(args?.Visible);
      Application.setSuspended(!visible, { windows: Application.windows });
    });
    winUIDelegates.push(visDel);
    win.VisibilityChanged = visDel;
  } catch {
    // ignore
  }

  try {
    const sizeDel = asDel(() => {
      if (winUIResizeTimer !== null) {
        clearTimeout(winUIResizeTimer);
      }
      winUIResizeTimer = setTimeout(() => {
        winUIResizeTimer = null;
        const bounds = getWindowBounds(win);
        const w = bounds?.Width ?? Number.NaN;
        const h = bounds?.Height ?? Number.NaN;
        if (!(w > 0) || !(h > 0)) return;
        if (Math.abs(w - winUILastWidth) < 1 && Math.abs(h - winUILastHeight) < 1) return;
        winUILastWidth = w;
        winUILastHeight = h;
        syncWindowsPlatformMetrics(win);
        const newOrientation = getWindowOrientation(win);
        Application.setOrientation(newOrientation, false);
        Application.notify<OrientationChangedEventData>({
          eventName: Application.orientationChangedEvent,
          object: Application,
          windows: Application.windows,
          newValue: newOrientation,
        });
      }, 80);
    });
    winUIDelegates.push(sizeDel);
    win.SizeChanged = sizeDel;
  } catch {
    // ignore
  }

  try {
    const closedDel = asDel(() => {
      if (winUIResizeTimer !== null) {
        clearTimeout(winUIResizeTimer);
        winUIResizeTimer = null;
      }
      releaseWindow(win);
      setActiveNativeWindow(null);
      Application.setInBackground(true, { windows: Application.windows });
      Application.notifyExit({ windows: Application.windows });
      if (winUIHostCanExit) {
        try {
          gWin.Microsoft?.UI?.Xaml?.Application?.Current?.Exit?.();
        } catch {
          // ignore
        }
      }
    });
    winUIDelegates.push(closedDel);
    win.Closed = closedDel;
  } catch {
    // ignore
  }

  try {
    const UISettings = gWin.Windows?.UI?.ViewManagement?.UISettings;
    if (typeof UISettings === 'function') {
      const ui = new UISettings();
      if (ui && ui.ColorValuesChanged !== undefined) {
        const themeDel = asDel(() => {
          const nextAppearance = getWindowSystemAppearance(win);
          if (nextAppearance) {
            Application.setSystemAppearance(nextAppearance, true);
            if (Application.autoSystemAppearanceChanged) {
              setWindowTitleBarAppearance(win, nextAppearance);
            }
          }
        });
        winUIDelegates.push(themeDel);
        ui.ColorValuesChanged = themeDel;
      }
    }
  } catch {
    // ignore
  }

  void nativeWin;
}

export function mountWinUIRootView(rootView: unknown): void {
  if (rootView == null) {
    return;
  }
  const win = winUIPrimaryWindow ?? (getCurrentWindow() as WinUIWindowLike | null);
  if (!win) {
    throw new Error('Unable to resolve the current WinUI 3 Window.');
  }
  winUIPrimaryWindow = win;
  installNativeViewBridge({
    platform: 'windows',
    context: win,
    registerNativeView: () => 0,
  });
  if (!winUINativeWindow) {
    winUINativeWindow = new WindowsNativeWindow(win, 'primary', true);
    setPrimaryWindow(win);
    setActiveNativeWindow(winUINativeWindow);
    ensureWinUILifecycle(win, winUINativeWindow);
  }

  teardownReplacedRootView(Application.getRootView(), rootView);

  winUINativeWindow.rootView = rootView;
  if (rootView instanceof ViewBase) {
    rootView._nativeWindow = winUINativeWindow;
  }

  Application.setRootView(rootView);
  loadAppCssFromBundle();
  Application.loadAppCss();

  if (rootView instanceof ViewBase) {
    if (!rootView._isAddedToNativeVisualTree) {
      rootView._setupAsRootView();
    }
    flushPendingMasonCssSyncs();
    const nativeContent = resolveNativeContent(rootView);
    if (nativeContent != null) {
      win.Content = nativeContent;
      onPrimaryWindowContentChanged();
    }
  }

  const appearance = getWindowSystemAppearance(win);
  if (appearance) {
    Application.setSystemAppearance(appearance, false);
    setWindowTitleBarAppearance(win, appearance);
  }
  syncWindowsPlatformMetrics(win, (rootView as ViewBase | undefined)?.nativeViewProtected);

  Application.initRootView(rootView);
  if (rootView instanceof ViewBase && !rootView.isLoaded) {
    rootView.callLoaded();
  }

  if (!winUIWindowShown && win.Content != null) {
    winUIWindowShown = true;
    if (!shouldSuppressWinUIActivate()) {
      try {
        win.Activate?.();
      } catch {
        // Ignore if already active.
      }
    }
    syncWindowsPlatformMetrics(win, (rootView as ViewBase | undefined)?.nativeViewProtected);
  }

  if (!Application.hasDisplayed() && win.Content != null) {
    Application.notify({
      eventName: Application.displayedEvent,
      object: Application,
      windows: Application.windows,
    });
  }
}

export function runWindowsApplication(normalized: ApplicationRunEntry): void {
  ensureWindowsSlot();
  Application.setMainEntry(normalized);
  Application._markLaunched();
  Application.notify({
    eventName: Application.readyEvent,
    object: Application,
    windows: Application.windows,
  });

  const win = getCurrentWindow() as WinUIWindowLike | null;
  if (!win) {
    throw new Error('Unable to resolve the current Windows window.');
  }
  winUIPrimaryWindow = win;
  applyDefaultWindowTitle(win);
  setPrimaryWindow(win);
  if (!winUINativeWindow) {
    winUINativeWindow = new WindowsNativeWindow(win, 'primary', true);
  }
  setActiveNativeWindow(winUINativeWindow);
  ensureWinUILifecycle(win, winUINativeWindow);
  syncWindowsPlatformMetrics(win);

  const launchArgs: {
    eventName: string;
    object: unknown;
    windows: unknown;
    root?: unknown;
  } = {
    eventName: Application.launchEvent,
    object: Application,
    windows: Application.windows,
    ...(normalized.root !== undefined ? { root: normalized.root } : {}),
  };
  Application.notify(launchArgs);

  const rootView = resolveRootFromEntry(normalized, launchArgs.root);
  if (rootView != null) {
    mountWinUIRootView(rootView);
  }
}

export function resetWindowsRootView(entry?: string | ApplicationRunEntry): unknown {
  const normalized = normalizeRunEntry(entry, Application.getMainEntry());
  if (entry !== undefined) {
    Application.setMainEntry(normalized);
  }
  const nextRoot = resolveRootFromEntry(normalized);
  if (nextRoot != null) {
    mountWinUIRootView(nextRoot);
  }
  return Application.getRootView();
}

export function initWindowsPlatform(): void {
  if (isWindowsWinUIRuntime()) {
    ensureWindowsSlot();
    syncWindowsPlatformMetrics();
  }
}

export const windowsPlatformDriver: DropinPlatformDriver = {
  id: 'windows',
  isActive: isWindowsRuntime,
  init: initWindowsPlatform,
  run: runWindowsApplication,
  resetRootView: resetWindowsRootView,
};
