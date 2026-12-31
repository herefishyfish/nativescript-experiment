import {
  Application,
  Color,
  Screen,
  Utils,
  installGlobals,
  registerBundlerModules,
  setPlatformInfo,
  type ApplicationRunEntry,
} from '@ns-experiment/core';
import {
  Builder,
  CssProperty,
  Frame,
  Property,
  ProxyViewContainer,
  Style,
  View,
  ViewBase,
  WindowsNativeWindow,
  addTaggedAdditionalCSS,
  applyDefaultWindowTitle,
  createAndroidNativeViewBridge,
  ensureViewGestureSupport,
  findCurrentWindow,
  flushPendingMasonCssSyncs,
  getCurrentWindow,
  getCurrentWindowScale,
  getWindowBounds,
  getWindowLayoutDirection,
  getWindowOrientation,
  getWindowSystemAppearance,
  installNativeViewBridge,
  isWindowsWinUIRuntime,
  mountAndroidLegacyRoot,
  onPrimaryWindowContentChanged,
  registerCoreElements,
  registerModule,
  releaseWindow,
  setActiveNativeWindow,
  setColorConstructor,
  setDefaultMediaQueryContextProvider,
  setDevToolsRootViewProvider,
  setPrimaryWindow,
  setWindowTitleBarAppearance,
  type AndroidHostedViewRuntime,
  type ExternalColorConstructor,
} from '@ns-experiment/compat';
import { NsCollectionView } from './collection-view-view.js';

export * from '@ns-experiment/core';
export * from '@ns-experiment/compat';
export * from '@ns-experiment/widget-collection-view';
export * from '@ns-experiment/image-cache';
export {
  NsCollectionView,
  NsCollectionView as CollectionView,
  type NsCollectionItemActionEventData,
  type NsCollectionItemTapEventData,
  type NsCollectionLoadMoreEventData,
  type NsCollectionScrollEventData,
} from './collection-view-view.js';
export {
  SegmentedBar as SegmentedBarBase,
  SegmentedBarItem as SegmentedBarItemBase,
  getRegisteredModules,
  registerModule,
} from '@ns-experiment/compat';

// Register built-in zero-opcode `NsCollectionView` so XML pages can declare
// `<nscv:NsCollectionView xmlns:nscv="ui/collection-view" ... />`.
registerModule('ui/collection-view', () => ({
  NsCollectionView,
  CollectionView: NsCollectionView,
}));

export function isLinuxGtkRuntime(): boolean {
  const gAny = globalThis as Record<string, any>;
  if (isWindowsWinUIRuntime() || typeof gAny['android'] !== 'undefined') {
    return false;
  }
  return (
    typeof gAny['__nsMasonLinuxBatch']?.exec === 'function' ||
    typeof gAny['MasonLinuxBatchBridge']?.exec === 'function' ||
    typeof gAny['mason_linux_batch_exec'] === 'function'
  );
}

const systemCssClasses = new Set<string>([
  'ns-root',
  isWindowsWinUIRuntime() ? 'ns-windows' : isLinuxGtkRuntime() ? 'ns-linux' : 'ns-android',
]);
export const CSSUtils = {
  CLASS_PREFIX: 'ns-',
  ROOT_VIEW_CSS_CLASS: 'ns-root',
  MODAL_ROOT_VIEW_CSS_CLASS: 'ns-modal',
  SYSTEM_CLASSES: systemCssClasses,
  getSystemCssClasses(): string[] {
    return Array.from(systemCssClasses);
  },
  pushToSystemCssClasses(value: string): void {
    if (value) systemCssClasses.add(value);
  },
  removeSystemCssClass(value: string): void {
    systemCssClasses.delete(value);
  },
  whiteSpaceSplitter: /\s+/,
};

// Standard `@nativescript/core` exports expected by third-party UI plugins
// (e.g. `@nativescript-community/ui-native-components` & `@nativescript-community/text`).
export const SDK_VERSION: number = Utils.SDK_VERSION;

export function CSSType(type: string): ClassDecorator {
  const normalized = type.toLowerCase();
  return (cls: any) => {
    if (cls && cls.prototype) {
      Object.defineProperty(cls.prototype, 'cssType', {
        value: normalized,
        configurable: true,
        writable: true,
        enumerable: false,
      });
    }
    return cls;
  };
}

export function profile(...args: any[]): any {
  // Supports `profile(fn)`, `profile(name, fn)`, `@profile`, and `@profile('name')` forms.
  if (args.length >= 1 && typeof args[0] === 'function') {
    return args[0];
  }
  if (args.length >= 2 && typeof args[1] === 'function') {
    return args[1];
  }
  if (args.length === 3 && args[2] && typeof args[2] === 'object') {
    return args[2];
  }
  return (_target: any, _key?: string | symbol, descriptor?: PropertyDescriptor) => descriptor;
}

export function getTransformedText(text: string, textTransform?: string): string {
  const s = text == null ? '' : String(text);
  switch (textTransform) {
    case 'uppercase':
      return s.toUpperCase();
    case 'lowercase':
      return s.toLowerCase();
    case 'capitalize':
      return s.replace(/(^|\s)\S/g, (ch) => ch.toUpperCase());
    default:
      return s;
  }
}

export const androidElevationProperty = new CssProperty<Style, number | undefined>({
  name: 'androidElevation',
  cssName: 'android-elevation',
  valueConverter: (v) => parseFloat(v),
});
androidElevationProperty.register(Style);

export const androidDynamicElevationOffsetProperty = new CssProperty<Style, number | undefined>({
  name: 'androidDynamicElevationOffset',
  cssName: 'android-dynamic-elevation-offset',
  valueConverter: (v) => parseFloat(v),
});
androidDynamicElevationOffsetProperty.register(Style);

export const paddingInternalProperty = new CssProperty<Style, unknown>({
  name: 'paddingInternal',
  cssName: '_paddingInternal',
});
paddingInternalProperty.register(Style);

export const accessibilityIdentifierProperty = new Property<ViewBase, string | undefined>({
  name: 'accessibilityIdentifier',
  defaultValue: undefined,
});
accessibilityIdentifierProperty.register(ViewBase);

export const testIDProperty = new Property<ViewBase, string | undefined>({
  name: 'testID',
  defaultValue: undefined,
});
testIDProperty.register(ViewBase);

if (typeof (ViewBase.prototype as any).setAccessibilityIdentifier !== 'function') {
  (ViewBase.prototype as any).setAccessibilityIdentifier = function (
    nativeView: any,
    value: string | undefined,
  ): void {
    if (nativeView && typeof nativeView.setTag === 'function') {
      try {
        nativeView.setContentDescription?.(value ?? null);
      } catch {
        // Ignore if native view rejects contentDescription.
      }
    }
  };
}

// Ensure `View.prototype.androidElevation` / `androidDynamicElevationOffset` work via `style`.
if (!Object.getOwnPropertyDescriptor(View.prototype, 'androidElevation')) {
  Object.defineProperty(View.prototype, 'androidElevation', {
    get(this: View) {
      return (this.style as any).androidElevation;
    },
    set(this: View, value: number) {
      (this.style as any).androidElevation = value;
    },
    configurable: true,
  });
}
if (!Object.getOwnPropertyDescriptor(View.prototype, 'androidDynamicElevationOffset')) {
  Object.defineProperty(View.prototype, 'androidDynamicElevationOffset', {
    get(this: View) {
      return (this.style as any).androidDynamicElevationOffset;
    },
    set(this: View, value: number) {
      (this.style as any).androidDynamicElevationOffset = value;
    },
    configurable: true,
  });
}

interface AndroidGlobals {
  android?: any;
  androidx?: any;
  com?: any;
  org?: any;
  java?: any;
  __extends?: (d: any, b: any) => void;
  __metadata?: (k: unknown, v: unknown) => unknown;
  __dirname?: string;
  registerWebpackModules?: typeof registerBundlerModules;
  registerBundlerModules?: typeof registerBundlerModules;
  loadModule?: (name: string) => unknown;
  moduleExists?: (name: string) => boolean;
}

const g = globalThis as unknown as AndroidGlobals;

// 1. Install NativeScript global helpers (`registerModule`, `registerBundlerModules`, timers, XHR, etc.).
installGlobals();

if (typeof g.registerWebpackModules !== 'function' && typeof g.registerBundlerModules === 'function') {
  g.registerWebpackModules = g.registerBundlerModules;
}

if (typeof g.__extends !== 'function') {
  g.__extends = function (d: any, b: any) {
    for (const p in b) {
      if (Object.prototype.hasOwnProperty.call(b, p)) {
        d[p] = b[p];
      }
    }
    function __(this: any) {
      this.constructor = d;
    }
    d.prototype = b === null ? Object.create(b) : ((__.prototype = b.prototype), new (__ as any)());
  };
}

if (typeof g.__metadata !== 'function') {
  g.__metadata = (metadataKey: unknown, metadataValue: unknown) => {
    const r = Reflect as unknown as { metadata?: (k: unknown, v: unknown) => unknown };
    if (typeof r?.metadata === 'function') {
      return r.metadata(metadataKey, metadataValue);
    }
    return undefined;
  };
}

if (typeof g.__dirname === 'undefined') {
  g.__dirname = '';
}

// 2. Wire core <-> compat hooks once.
setColorConstructor(Color as unknown as ExternalColorConstructor);
ensureViewGestureSupport();
registerCoreElements();
Application.setRootViewFactory((entry) => Builder.createViewFromEntry(entry));
setDevToolsRootViewProvider(() => Application.getRootView() as ViewBase | undefined);
setDefaultMediaQueryContextProvider(() => ({
  width: Screen.mainScreen.widthDIPs,
  height: Screen.mainScreen.heightDIPs,
  orientation: Application.orientation() === 'landscape' ? 'landscape' : 'portrait',
  prefersColorScheme: Application.systemAppearance(),
}));
Application.on(Application.cssChangedEvent, (args) => {
  const cssText = (args as { cssText?: string }).cssText;
  if (typeof cssText === 'string' && cssText.length > 0) {
    addTaggedAdditionalCSS(cssText, '__app_css__');
  }
});

// 3. Android runtime host + `com.tns.NativeScriptActivity` lifecycle bridge.
function isAndroidRuntime(): boolean {
  return typeof g.android !== 'undefined' && typeof g.org?.nativescript?.experiment?.NsAndroidRuntime !== 'undefined';
}

interface AndroidAppSlot {
  platform: 'android';
  nativeApp?: any;
  context?: any;
  startActivity?: any;
  foregroundActivity?: any;
  paused?: boolean;
  init?: (nativeApp: any) => void;
  getNativeApplication?: () => any;
  [key: string]: unknown;
}

function ensureAndroidSlot(): AndroidAppSlot {
  let slot = Application.android as AndroidAppSlot | undefined;
  if (!slot) {
    slot = { platform: 'android' };
    Application.setPlatformHost('android', slot);
    slot = Application.android as AndroidAppSlot;
  }
  if (typeof slot.init !== 'function') {
    slot.init = (nativeApp: any) => {
      if (!nativeApp) return;
      slot!.nativeApp = nativeApp;
      slot!.context = typeof nativeApp.getApplicationContext === 'function'
        ? nativeApp.getApplicationContext()
        : nativeApp;
      syncAndroidPlatformMetrics(slot!.context);
      Application.setNativeApplication(nativeApp);
    };
  }
  if (typeof slot.getNativeApplication !== 'function') {
    slot.getNativeApplication = () => slot!.nativeApp;
  }
  return slot;
}

function syncAndroidPlatformMetrics(context?: any): void {
  try {
    const Build = g.android?.os?.Build;
    const deviceUpdate: Record<string, any> = {};
    if (Build) {
      deviceUpdate.os = 'Android';
      if (Build.MANUFACTURER) deviceUpdate.manufacturer = String(Build.MANUFACTURER);
      if (Build.MODEL) deviceUpdate.model = String(Build.MODEL);
      if (Build.VERSION?.RELEASE) deviceUpdate.osVersion = String(Build.VERSION.RELEASE);
      if (Build.VERSION?.SDK_INT != null) deviceUpdate.sdkVersion = String(Build.VERSION.SDK_INT);
    }
    const dm =
      context?.getResources?.()?.getDisplayMetrics?.() ??
      g.android?.content?.res?.Resources?.getSystem?.()?.getDisplayMetrics?.();
    const screenUpdate: Record<string, number> = {};
    if (dm) {
      const density = Number(dm.density);
      const widthPixels = Number(dm.widthPixels);
      const heightPixels = Number(dm.heightPixels);
      if (Number.isFinite(density) && density > 0) screenUpdate.scale = density;
      if (Number.isFinite(widthPixels) && widthPixels > 0) screenUpdate.widthPixels = widthPixels;
      if (Number.isFinite(heightPixels) && heightPixels > 0) screenUpdate.heightPixels = heightPixels;
    }
    if (Object.keys(deviceUpdate).length > 0 || Object.keys(screenUpdate).length > 0) {
      setPlatformInfo({
        ...(Object.keys(deviceUpdate).length > 0 ? { device: deviceUpdate } : {}),
        ...(Object.keys(screenUpdate).length > 0 ? { screen: screenUpdate } : {}),
      });
    }
  } catch {
    // Ignore on headless hosts.
  }
}

if (typeof g.android !== 'undefined') {
  syncAndroidPlatformMetrics();
  ensureAndroidSlot();
}

let androidActivityAttached = false;
let pendingAndroidEntry: ApplicationRunEntry | undefined;
let activeAndroidRuntime: (AndroidHostedViewRuntime & { attachRootContainer?: (activity: any) => any }) | null = null;

function applyLaunchThemeMetadata(activity: any): void {
  try {
    const pm = activity.getPackageManager();
    const pkgMgrClass = g.android?.content?.pm?.PackageManager;
    const flags = pkgMgrClass?.GET_META_DATA ?? 128;
    const ai = pm.getActivityInfo(activity.getComponentName(), flags);
    const metaData = ai?.metaData;
    if (metaData && metaData.containsKey('SET_THEME_ON_LAUNCH')) {
      const themeId = metaData.getInt('SET_THEME_ON_LAUNCH', 0);
      if (themeId) {
        activity.setTheme(themeId);
      }
    }
  } catch {
    // Ignore when metadata is absent or activity is mocked.
  }
}

function loadAppCssFromBundle(): void {
  const cssFile = Application.getCssFileName() || './app.css';
  const candidates = [cssFile, cssFile.replace(/^\.\//, ''), 'app.css', './app.css'];
  for (const name of candidates) {
    if (typeof g.moduleExists === 'function' && g.moduleExists(name) && typeof g.loadModule === 'function') {
      try {
        const mod = g.loadModule(name);
        const cssText =
          typeof mod === 'string'
            ? mod
            : mod && typeof mod === 'object' && typeof (mod as { default?: unknown }).default === 'string'
              ? (mod as { default: string }).default
              : undefined;
        if (cssText) {
          addTaggedAdditionalCSS(cssText, '__app_css__');
          return;
        }
      } catch {
        // Continue trying fallback candidates.
      }
    }
  }
}

function mountAndroidEntry(activity: any, entry: ApplicationRunEntry | undefined, savedInstanceState?: unknown): void {
  const runtimeCtor = g.org?.nativescript?.experiment?.NsAndroidRuntime;
  if (!runtimeCtor) {
    throw new Error('org.nativescript.experiment.NsAndroidRuntime is missing from the Android build.');
  }

  const appCtx =
    typeof activity.getApplicationContext === 'function'
      ? activity.getApplicationContext()
      : activity;
  syncAndroidPlatformMetrics(activity ?? appCtx);
  const runtime = runtimeCtor.getInstance(appCtx) as AndroidHostedViewRuntime & {
    attachRootContainer: (act: any) => any;
  };
  activeAndroidRuntime = runtime;
  const container = runtime.attachRootContainer(activity);
  try {
    const ViewCompat = g.androidx?.core?.view?.ViewCompat;
    const WindowInsetsCompat = g.androidx?.core?.view?.WindowInsetsCompat;
    if (container && ViewCompat && WindowInsetsCompat) {
      container.setFitsSystemWindows?.(true);
    }
  } catch {
    // ignore if unavailable
  }
  installNativeViewBridge(createAndroidNativeViewBridge(runtime));

  const normalized = entry ?? Application.getMainEntry() ?? {};
  const launchArgs: { eventName: string; object: unknown; android: unknown; root?: unknown; savedInstanceState?: unknown } = {
    eventName: Application.launchEvent,
    object: Application,
    android: activity,
    savedInstanceState,
    ...(normalized.root !== undefined ? { root: normalized.root } : {}),
  };
  Application.notify(launchArgs);

  let rootView: unknown = launchArgs.root;
  if (rootView === undefined && (normalized.create || normalized.moduleName)) {
    rootView = Builder.createViewFromEntry(normalized);
  }

  if (rootView != null) {
    Application.setRootView(rootView);
    loadAppCssFromBundle();
    Application.loadAppCss();

    if (rootView instanceof ViewBase) {
      mountAndroidLegacyRoot(rootView, runtime);
    }
    Application.initRootView(rootView);
    Application.notify({
      eventName: Application.displayedEvent,
      object: Application,
      android: activity,
    });
  }
}

// Wrap `Application.run` and `Application.resetRootView` for Android and Windows WinUI 3 runtimes.
let winUIPrimaryWindow: any = null;
let winUINativeWindow: WindowsNativeWindow | null = null;
let winUIWindowShown = false;
let winUIHostCanExit = false;
let winUILifecycleWired = false;
let winUIResizeTimer: ReturnType<typeof setTimeout> | null = null;
let winUILastWidth = Number.NaN;
let winUILastHeight = Number.NaN;
const winUIDelegates: unknown[] = [];

function ensureWindowsSlot(): Record<string, any> {
  let slot = Application.windows as Record<string, any> | undefined;
  const gWin = globalThis as Record<string, any>;
  if (!slot) {
    slot = {
      platform: 'windows',
      nativeApp: gWin['Microsoft']?.UI?.Xaml?.Application?.Current,
      getNativeApplication: () => gWin['Microsoft']?.UI?.Xaml?.Application?.Current,
      orientation: () => getWindowOrientation(findCurrentWindow()),
      systemAppearance: () => getWindowSystemAppearance(findCurrentWindow()) ?? 'light',
      layoutDirection: () => getWindowLayoutDirection(findCurrentWindow()) ?? 'ltr',
    };
    Application.setPlatformHost('windows', slot as any);
    slot = Application.windows as Record<string, any>;
  }
  return slot;
}

function syncWindowsPlatformMetrics(win?: any, preferredElement?: any): void {
  try {
    const targetWin = win ?? findCurrentWindow();
    const scale = getCurrentWindowScale(preferredElement ?? targetWin?.Content);
    const bounds = getWindowBounds(targetWin, preferredElement);
    const screenUpdate: Record<string, number> = { scale };
    if (bounds && bounds.Width > 0 && bounds.Height > 0) {
      screenUpdate['widthDIPs'] = bounds.Width;
      screenUpdate['heightDIPs'] = bounds.Height;
      screenUpdate['widthPixels'] = Math.round(bounds.Width * scale);
      screenUpdate['heightPixels'] = Math.round(bounds.Height * scale);
      try {
        const masonWinUI = (globalThis as Record<string, any>)['NativeScript']?.Experiment?.MasonV2
          ?.NsMasonBatchWinUIBackend;
        if (typeof masonWinUI?.SetViewportBasis === 'function') {
          masonWinUI.SetViewportBasis(bounds.Width, bounds.Height, 16, scale);
        }
      } catch {
        // Ignore if Mason v2 WinUI backend is not loaded.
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

function ensureWinUILifecycle(win: any, nativeWin: WindowsNativeWindow): void {
  if (winUILifecycleWired) return;
  winUILifecycleWired = true;
  const gWin = globalThis as Record<string, any>;

  gWin['__nsOnAppEvent'] = (kind: number, message?: string) => {
    switch (kind) {
      case 6: // Exit
        Application.notifyExit({ windows: Application.windows });
        break;
      case 7: // ExitSupported
        winUIHostCanExit = true;
        break;
      case 5: // UncaughtError
        Application.notify({
          eventName: Application.uncaughtErrorEvent,
          object: Application,
          windows: Application.windows,
          error: new Error(message ?? 'Unhandled exception'),
        } as any);
        break;
    }
  };

  const NSWinRT = gWin['NSWinRT'];
  const asDel = (fn: (...args: any[]) => void): any =>
    NSWinRT && typeof NSWinRT.asDelegate === 'function' ? NSWinRT.asDelegate(fn) : fn;

  try {
    const activatedDel = asDel((_sender: any, args: any) => {
      const deactivatedVal = gWin['Microsoft']?.UI?.Xaml?.WindowActivationState?.Deactivated;
      const active = args?.WindowActivationState !== deactivatedVal;
      Application.setInBackground(!active, { windows: Application.windows });
    });
    winUIDelegates.push(activatedDel);
    win.Activated = activatedDel;
  } catch {
    // ignore
  }

  try {
    const visDel = asDel((_sender: any, args: any) => {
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
        Application.notify({
          eventName: Application.orientationChangedEvent,
          object: Application,
          windows: Application.windows,
          newValue: newOrientation,
        } as any);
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
          gWin['Microsoft']?.UI?.Xaml?.Application?.Current?.Exit?.();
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
    const UISettings = gWin['Windows']?.UI?.ViewManagement?.UISettings;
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

function resolveWinUINativeContent(view: ViewBase): unknown {
  if (view.nativeViewProtected != null) {
    return view.nativeViewProtected;
  }
  if (view instanceof ProxyViewContainer) {
    const count = view.getChildrenCount();
    for (let i = 0; i < count; i++) {
      const child = view.getChildAt(i);
      if (child) {
        const resolved = resolveWinUINativeContent(child);
        if (resolved != null) return resolved;
      }
    }
  }
  return undefined;
}

function mountWinUIRootView(rootView: unknown): void {
  if (rootView == null) {
    return;
  }
  const win = winUIPrimaryWindow ?? getCurrentWindow();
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

  const prevRoot = Application.getRootView();
  if (prevRoot && prevRoot !== rootView && prevRoot instanceof ViewBase) {
    try {
      if (prevRoot.isLoaded) prevRoot.callUnloaded();
      if (prevRoot._isAddedToNativeVisualTree) prevRoot._tearDownUI(true);
    } catch {
      // ignore teardown errors on replaced root
    }
  }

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
    const nativeContent = resolveWinUINativeContent(rootView);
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
    try {
      win.Activate();
    } catch {
      // ignore if already active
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

function mountLinuxGtkRootView(rootView: unknown): void {
  if (rootView == null || !isLinuxGtkRuntime()) {
    return;
  }
  const prevRoot = Application.getRootView();
  if (prevRoot && prevRoot !== rootView && prevRoot instanceof ViewBase) {
    try {
      if (prevRoot.isLoaded) prevRoot.callUnloaded();
      if (prevRoot._isAddedToNativeVisualTree) prevRoot._tearDownUI(true);
    } catch {
      // ignore teardown errors on replaced root
    }
  }

  Application.setRootView(rootView);
  loadAppCssFromBundle();
  Application.loadAppCss();

  if (rootView instanceof ViewBase) {
    if (!rootView._isAddedToNativeVisualTree) {
      rootView._setupAsRootView();
    }
    flushPendingMasonCssSyncs();
    const nativeWidget = resolveWinUINativeContent(rootView);
    const gLinux = globalThis as Record<string, any>;
    if (nativeWidget != null && typeof gLinux['__nsLinuxMountRoot'] === 'function') {
      gLinux['__nsLinuxMountRoot'](nativeWidget);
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

const originalRun = Application.run.bind(Application);
const originalResetRootView = Application.resetRootView.bind(Application);

Application.run = function dropinApplicationRun(entry?: string | ApplicationRunEntry): void {
  const normalized: ApplicationRunEntry =
    typeof entry === 'string' ? { moduleName: entry } : (entry ?? {});
  if (isAndroidRuntime()) {
    Application.setMainEntry(normalized);
    Application._markLaunched();
    pendingAndroidEntry = normalized;
    const slot = ensureAndroidSlot();
    if (androidActivityAttached && slot.startActivity) {
      mountAndroidEntry(slot.startActivity, normalized);
    }
    return;
  }
  if (isWindowsWinUIRuntime()) {
    ensureWindowsSlot();
    Application.setMainEntry(normalized);
    Application._markLaunched();
    Application.notify({
      eventName: Application.readyEvent,
      object: Application,
      windows: Application.windows,
    });

    const win = getCurrentWindow();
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

    let rootView: unknown = launchArgs.root;
    if (rootView === undefined) {
      if (typeof normalized.create === 'function') {
        rootView = normalized.create();
      } else if (typeof normalized.moduleName === 'string' && normalized.moduleName.length > 0) {
        rootView = Builder.createViewFromEntry(normalized);
      }
    }

    if (rootView != null) {
      mountWinUIRootView(rootView);
    }
    return;
  }
  if (isLinuxGtkRuntime()) {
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

    let rootView: unknown = launchArgs.root;
    if (rootView === undefined) {
      if (typeof normalized.create === 'function') {
        rootView = normalized.create();
      } else if (typeof normalized.moduleName === 'string' && normalized.moduleName.length > 0) {
        rootView = Builder.createViewFromEntry(normalized);
      }
    }

    if (rootView != null) {
      mountLinuxGtkRootView(rootView);
    }
    return;
  }
  originalRun(normalized);
};

Application.resetRootView = function dropinResetRootView(
  entry?: string | ApplicationRunEntry,
): unknown {
  if (isAndroidRuntime() && activeAndroidRuntime) {
    const normalized: ApplicationRunEntry =
      typeof entry === 'string'
        ? { moduleName: entry }
        : (entry ?? Application.getMainEntry() ?? {});
    if (entry !== undefined) {
      Application.setMainEntry(normalized);
    }
    const prevRoot = Application.getRootView();
    let nextRoot: unknown = normalized.root;
    if (nextRoot === undefined) {
      if (typeof normalized.create === 'function') {
        nextRoot = normalized.create();
      } else if (typeof normalized.moduleName === 'string' && normalized.moduleName.length > 0) {
        nextRoot = Builder.createViewFromEntry(normalized);
      }
    }
    if (nextRoot != null) {
      if (prevRoot && prevRoot !== nextRoot && prevRoot instanceof ViewBase) {
        try {
          if (prevRoot.isLoaded) prevRoot.callUnloaded();
          if (prevRoot._isAddedToNativeVisualTree) prevRoot._tearDownUI(true);
        } catch {
          // ignore teardown errors on replaced root
        }
      }
      Application.setRootView(nextRoot);
      loadAppCssFromBundle();
      Application.loadAppCss();
      if (nextRoot instanceof ViewBase) {
        mountAndroidLegacyRoot(nextRoot, activeAndroidRuntime);
      }
      Application.initRootView(nextRoot);
      if (!Application.hasDisplayed()) {
        Application.notify({
          eventName: Application.displayedEvent,
          object: Application,
          android: ensureAndroidSlot().startActivity,
        });
      }
    }
    return Application.getRootView();
  }
  if (isWindowsWinUIRuntime()) {
    const normalized: ApplicationRunEntry =
      typeof entry === 'string'
        ? { moduleName: entry }
        : (entry ?? Application.getMainEntry() ?? {});
    if (entry !== undefined) {
      Application.setMainEntry(normalized);
    }
    let nextRoot: unknown = normalized.root;
    if (nextRoot === undefined) {
      if (typeof normalized.create === 'function') {
        nextRoot = normalized.create();
      } else if (typeof normalized.moduleName === 'string' && normalized.moduleName.length > 0) {
        nextRoot = Builder.createViewFromEntry(normalized);
      }
    }
    if (nextRoot != null) {
      mountWinUIRootView(nextRoot);
    }
    return Application.getRootView();
  }
  if (isLinuxGtkRuntime()) {
    const normalized: ApplicationRunEntry =
      typeof entry === 'string'
        ? { moduleName: entry }
        : (entry ?? Application.getMainEntry() ?? {});
    if (entry !== undefined) {
      Application.setMainEntry(normalized);
    }
    let nextRoot: unknown = normalized.root;
    if (nextRoot === undefined) {
      if (typeof normalized.create === 'function') {
        nextRoot = normalized.create();
      } else if (typeof normalized.moduleName === 'string' && normalized.moduleName.length > 0) {
        nextRoot = Builder.createViewFromEntry(normalized);
      }
    }
    if (nextRoot != null) {
      mountLinuxGtkRootView(nextRoot);
    }
    return Application.getRootView();
  }
  return originalResetRootView(entry);
};

if (isWindowsWinUIRuntime()) {
  ensureWindowsSlot();
  syncWindowsPlatformMetrics();
}

export interface AndroidActivityCallbacks {
  onCreate(activity: any, savedInstanceState: unknown, intent: unknown, superFunc: (...args: any[]) => any): void;
  onNewIntent(activity: any, intent: unknown, superSetIntentFunc: (...args: any[]) => any, superFunc: (...args: any[]) => any): void;
  onSaveInstanceState(activity: any, outState: unknown, superFunc: (...args: any[]) => any): void;
  onStart(activity: any, superFunc: (...args: any[]) => any): void;
  onPause?(activity: any, superFunc: (...args: any[]) => any): void;
  onStop(activity: any, superFunc: (...args: any[]) => any): void;
  onPostResume(activity: any, superFunc: (...args: any[]) => any): void;
  onDestroy(activity: any, superFunc: (...args: any[]) => any): void;
  onBackPressed(activity: any, superFunc: (...args: any[]) => any): void;
  onRequestPermissionsResult(
    activity: any,
    requestCode: number,
    permissions: unknown,
    grantResults: unknown,
    superFunc?: (...args: any[]) => any,
  ): void;
  onActivityResult(
    activity: any,
    requestCode: number,
    resultCode: number,
    data: unknown,
    superFunc: (...args: any[]) => any,
  ): void;
  resetActivityContent(activity: any): void;
  getRootView(): unknown;
}

export function setActivityCallbacks(activity: any): void {
  const dispatchBackPress = (act: any): boolean => {
    const args = {
      eventName: 'activityBackPressed',
      object: Application,
      android: act,
      activity: act,
      cancel: false,
    };
    Application.notify(args as any);
    if (args.cancel) {
      return true;
    }
    const top = Frame.topmost();
    if (top && top.canGoBack()) {
      top.goBack();
      return true;
    }
    return false;
  };

  const registerAndroidXBackDispatcher = (act: any): void => {
    try {
      const runtimeCtor = g.org?.nativescript?.experiment?.NsAndroidRuntime;
      const HandlerCtor = g.org?.nativescript?.experiment?.NsBackPressedHandler;
      if (!runtimeCtor || typeof HandlerCtor !== 'function') {
        return;
      }
      const appCtx =
        typeof act.getApplicationContext === 'function' ? act.getApplicationContext() : act;
      const runtime = runtimeCtor.getInstance(appCtx);
      if (!runtime || typeof runtime.registerBackPressedHandler !== 'function') {
        return;
      }
      const handler = new HandlerCtor({
        onBackPressed() {
          return dispatchBackPress(act);
        },
      });
      // Retain strong ref on the Activity so GC cannot reclaim the JS callback proxy.
      act._nsBackPressedHandler = handler;
      runtime.registerBackPressedHandler(act, handler);
    } catch {
      // Fall back to legacy onBackPressed when ComponentActivity is unavailable.
    }
  };

  const callbacks: AndroidActivityCallbacks = {
    onCreate(act, savedInstanceState, intent, superFunc) {
      applyLaunchThemeMetadata(act);
      if (typeof superFunc === 'function') {
        superFunc.call(act, savedInstanceState);
      }

      const slot = ensureAndroidSlot();
      if (typeof act.getApplication === 'function') {
        slot.init?.(act.getApplication());
      }
      slot.startActivity = act;
      slot.foregroundActivity = act;
      slot.paused = false;
      androidActivityAttached = true;
      registerAndroidXBackDispatcher(act);

      Application.notify({
        eventName: 'activityCreated',
        object: Application,
        android: act,
        activity: act,
        bundle: savedInstanceState,
        intent,
      } as any);

      const entry = pendingAndroidEntry ?? Application.getMainEntry();
      if (entry) {
        mountAndroidEntry(act, entry, savedInstanceState);
      }
    },

    onNewIntent(act, intent, superSetIntentFunc, superFunc) {
      if (typeof superSetIntentFunc === 'function') {
        superSetIntentFunc.call(act, intent);
      }
      if (typeof superFunc === 'function') {
        superFunc.call(act, intent);
      }
      Application.notify({
        eventName: 'activityNewIntent',
        object: Application,
        android: act,
        activity: act,
        intent,
      } as any);
    },

    onSaveInstanceState(act, outState, superFunc) {
      if (typeof superFunc === 'function') {
        superFunc.call(act, outState);
      }
      Application.notify({
        eventName: 'saveActivityState',
        object: Application,
        android: act,
        activity: act,
        bundle: outState,
      } as any);
    },

    onStart(act, superFunc) {
      if (typeof superFunc === 'function') {
        superFunc.call(act);
      }
      const slot = ensureAndroidSlot();
      slot.foregroundActivity = act;
      slot.paused = false;
      Application.notify({
        eventName: 'activityStarted',
        object: Application,
        android: act,
        activity: act,
      } as any);
      Application.notify({
        eventName: Application.foregroundEvent,
        object: Application,
        android: act,
      });
    },

    onPause(act, superFunc) {
      if (typeof superFunc === 'function') {
        superFunc.call(act);
      }
      const slot = ensureAndroidSlot();
      slot.paused = true;
      Application.notify({
        eventName: 'activityPaused',
        object: Application,
        android: act,
        activity: act,
      } as any);
    },

    onPostResume(act, superFunc) {
      if (typeof superFunc === 'function') {
        superFunc.call(act);
      }
      const slot = ensureAndroidSlot();
      slot.foregroundActivity = act;
      slot.paused = false;
      Application.notify({
        eventName: 'activityResumed',
        object: Application,
        android: act,
        activity: act,
      } as any);
      Application.notify({
        eventName: Application.resumeEvent,
        object: Application,
        android: act,
      });
    },

    onStop(act, superFunc) {
      if (typeof superFunc === 'function') {
        superFunc.call(act);
      }
      const slot = ensureAndroidSlot();
      slot.paused = true;
      Application.notify({
        eventName: 'activityStopped',
        object: Application,
        android: act,
        activity: act,
      } as any);
      Application.notify({
        eventName: Application.suspendEvent,
        object: Application,
        android: act,
      });
    },

    onDestroy(act, superFunc) {
      const slot = ensureAndroidSlot();
      if (slot.foregroundActivity === act) {
        slot.foregroundActivity = undefined;
      }
      if (slot.startActivity === act) {
        slot.startActivity = undefined;
        androidActivityAttached = false;
      }
      Application.notify({
        eventName: 'activityDestroyed',
        object: Application,
        android: act,
        activity: act,
      } as any);
      if (typeof superFunc === 'function') {
        superFunc.call(act);
      }
    },

    onBackPressed(act, superFunc) {
      if (dispatchBackPress(act)) {
        return;
      }
      if (typeof superFunc === 'function') {
        superFunc.call(act);
      }
    },

    onRequestPermissionsResult(act, requestCode, permissions, grantResults, superFunc) {
      Application.notify({
        eventName: 'activityRequestPermissions',
        object: Application,
        android: act,
        activity: act,
        requestCode,
        permissions,
        grantResults,
      } as any);
      if (typeof superFunc === 'function') {
        superFunc.call(act, requestCode, permissions, grantResults);
      }
    },

    onActivityResult(act, requestCode, resultCode, data, superFunc) {
      if (typeof superFunc === 'function') {
        superFunc.call(act, requestCode, resultCode, data);
      }
      Application.notify({
        eventName: 'activityResult',
        object: Application,
        android: act,
        activity: act,
        requestCode,
        resultCode,
        intent: data,
      } as any);
    },

    resetActivityContent(act) {
      const entry = pendingAndroidEntry ?? Application.getMainEntry();
      if (entry && activeAndroidRuntime) {
        mountAndroidEntry(act, entry);
      }
    },

    getRootView() {
      return Application.getRootView();
    },
  };

  activity._callbacks = callbacks;
}

export function isEmbedded(): boolean {
  return false;
}
