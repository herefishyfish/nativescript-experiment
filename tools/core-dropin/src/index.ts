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
  Style,
  View,
  ViewBase,
  addTaggedAdditionalCSS,
  createAndroidNativeViewBridge,
  ensureViewGestureSupport,
  installNativeViewBridge,
  mountAndroidLegacyRoot,
  registerCoreElements,
  registerModule,
  setColorConstructor,
  setDefaultMediaQueryContextProvider,
  setDevToolsRootViewProvider,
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

const systemCssClasses = new Set<string>(['ns-root', 'ns-android']);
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
  // Supports `@profile`, `@profile('name')`, and `profile(fn)` forms.
  if (args.length === 1 && typeof args[0] === 'function') {
    return args[0];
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
  if (rootView === undefined) {
    rootView = Builder.createViewFromEntry(normalized);
  }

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

// Wrap `Application.run` on Android so calling it during `NativeScriptApplication.onCreate()`
// defers root-view creation until `NativeScriptActivity.onCreate()` attaches the Activity.
const originalRun = Application.run.bind(Application);
Application.run = function dropinApplicationRun(entry?: string | ApplicationRunEntry): void {
  const normalized: ApplicationRunEntry =
    typeof entry === 'string' ? { moduleName: entry } : (entry ?? {});
  if (isAndroidRuntime()) {
    Application.setMainEntry(normalized);
    pendingAndroidEntry = normalized;
    const slot = ensureAndroidSlot();
    if (androidActivityAttached && slot.startActivity) {
      mountAndroidEntry(slot.startActivity, normalized);
    }
    return;
  }
  originalRun(normalized);
};

export interface AndroidActivityCallbacks {
  onCreate(activity: any, savedInstanceState: unknown, intent: unknown, superFunc: (...args: any[]) => any): void;
  onNewIntent(activity: any, intent: unknown, superSetIntentFunc: (...args: any[]) => any, superFunc: (...args: any[]) => any): void;
  onSaveInstanceState(activity: any, outState: unknown, superFunc: (...args: any[]) => any): void;
  onStart(activity: any, superFunc: (...args: any[]) => any): void;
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
        eventName: Application.foregroundEvent,
        object: Application,
        android: act,
      });
    },

    onPostResume(act, superFunc) {
      if (typeof superFunc === 'function') {
        superFunc.call(act);
      }
      const slot = ensureAndroidSlot();
      slot.foregroundActivity = act;
      slot.paused = false;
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
