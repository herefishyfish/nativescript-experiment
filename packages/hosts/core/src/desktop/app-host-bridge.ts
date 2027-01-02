import type {
  DesktopApplicationTarget,
  DesktopDialogOptions,
  DesktopDialogResult,
  DesktopHostBridge,
  DesktopRuntime,
  RegisterDesktopApplicationHostOptions,
} from './runtime-types.js';

const DESKTOP_HOST_BRIDGE_SYMBOL = Symbol.for('@ns-experiment/desktop-host-bridge');
const CORE_APPLICATION_HOOK_SYMBOL = Symbol.for('@ns-experiment/core-application-hook');

function isDesktopApplicationTarget(value: unknown): value is DesktopApplicationTarget {
  if (typeof value !== 'object' || value === null) return false;
  return (
    typeof Reflect.get(value, 'setPlatformHost') === 'function' &&
    typeof Reflect.get(value, 'setSystemAppearance') === 'function' &&
    typeof Reflect.get(value, 'setOrientation') === 'function' &&
    typeof Reflect.get(value, 'notifyExit') === 'function'
  );
}

/**
 * Registers a live `DesktopRuntime` (Windows Win32 or Linux GTK4) as the active
 * desktop `Application` + native `Dialogs` host for `@ns-experiment/core` without
 * introducing circular package dependencies.
 *
 * Wires:
 * - `Application.windows` / `Application.linux` / `Application.macos` platform host slot
 * - `Application.systemAppearance()` & `systemAppearanceChanged` on `runtime.setDarkMode(...)`
 * - `Application.orientation()` & `orientationChanged` on window resize
 * - `Application.notifyExit(...)` on window close
 * - `Dialogs.alert()` & `Dialogs.confirm()` -> real OS `MessageBoxW` / `GtkAlertDialog`
 *   (non-blocking when created with `hidden: true`).
 */
export function registerDesktopApplicationHost(
  runtime: DesktopRuntime,
  options: RegisterDesktopApplicationHostOptions = {},
): () => void {
  const getAppearance = (): 'light' | 'dark' => (runtime.isDarkMode ? 'dark' : 'light');
  const getOrientation = (): 'portrait' | 'landscape' =>
    runtime.width >= runtime.height ? 'landscape' : 'portrait';

  const bridge: DesktopHostBridge = {
    platform: runtime.platform,
    runtime,
    getSystemAppearance: getAppearance,
    getOrientation,
    showDialog(dialogOpts: DesktopDialogOptions): DesktopDialogResult {
      return runtime.showDialog
        ? runtime.showDialog(dialogOpts)
        : { confirmed: true, nativeShown: false, backend: `${runtime.platform}-fallback` };
    },
    ...(options.onRootView ? { mountRootView: options.onRootView } : {}),
  };

  Reflect.set(globalThis, DESKTOP_HOST_BRIDGE_SYMBOL, bridge);

  const resolveApp = (): DesktopApplicationTarget | null => {
    if (options.application) return options.application;
    const hook: unknown = Reflect.get(globalThis, CORE_APPLICATION_HOOK_SYMBOL);
    return isDesktopApplicationTarget(hook) ? hook : null;
  };

  let attachedApp: DesktopApplicationTarget | null = null;
  const initRootViewHandler = (args: { rootView?: unknown }): void => {
    if (args.rootView !== undefined) {
      options.onRootView?.(args.rootView);
    }
  };

  const syncIntoApp = (app: DesktopApplicationTarget): void => {
    attachedApp = app;
    app.setPlatformHost(runtime.platform, {
      platform: runtime.platform,
      nativeApp: runtime,
      foregroundWindow: runtime,
      orientation: getOrientation,
      systemAppearance: getAppearance,
    });
    app.setSystemAppearance(getAppearance(), false);
    app.setOrientation(getOrientation(), false);
    if (options.onRootView) {
      app.on?.('initRootView', initRootViewHandler);
    }
  };

  const initialApp = resolveApp();
  if (initialApp) {
    syncIntoApp(initialApp);
  }

  const unsubEvents = runtime.onEvent((ev) => {
    const app = attachedApp ?? resolveApp();
    if (!app) return;
    if (ev.type === 'resize') {
      const w = ev.width ?? runtime.width;
      const h = ev.height ?? runtime.height;
      app.setOrientation(w >= h ? 'landscape' : 'portrait', true);
    } else if (ev.type === 'close') {
      app.notifyExit({ [runtime.platform]: runtime });
    }
  });

  const unsubDark =
    runtime.onDarkModeChange?.((dark) => {
      const app = attachedApp ?? resolveApp();
      if (!app) return;
      app.setSystemAppearance(dark ? 'dark' : 'light', true);
    }) ?? (() => {});

  return () => {
    unsubEvents();
    unsubDark();
    if (attachedApp) {
      if (options.onRootView) {
        attachedApp.off?.('initRootView', initRootViewHandler);
      }
      attachedApp.setPlatformHost(runtime.platform, undefined);
      attachedApp = null;
    }
    if (Reflect.get(globalThis, DESKTOP_HOST_BRIDGE_SYMBOL) === bridge) {
      Reflect.deleteProperty(globalThis, DESKTOP_HOST_BRIDGE_SYMBOL);
    }
  };
}
