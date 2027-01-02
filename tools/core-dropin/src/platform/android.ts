/**
 * Android `com.tns.NativeScriptActivity` lifecycle bridge, root mounting,
 * and `Application.run` / `Application.resetRootView` handlers for `tools/core-dropin`.
 */

import {
  Application,
  type ApplicationEventData,
  type ApplicationRunEntry,
} from '@ns-experiment/core/application';
import { setPlatformInfo } from '@ns-experiment/core/platform';
import {
  createAndroidNativeViewBridge,
  mountAndroidLegacyRoot,
  type AndroidHostedViewRuntime,
} from '@ns-experiment/compat/android-bridge';
import { Frame } from '@ns-experiment/compat/navigation';
import { ViewBase, installNativeViewBridge } from '@ns-experiment/compat/view';
import {
  registerActivityCallbacksInstaller,
  type AndroidActivityCallbacks,
  type AndroidSuperFn,
  type DropinPlatformDriver,
} from './driver.js';
import {
  loadAppCssFromBundle,
  normalizeRunEntry,
  resolveRootFromEntry,
  teardownReplacedRootView,
} from './entry-resolver.js';
import { isAndroidRuntimeHost } from './runtime-detect.js';

interface AndroidDisplayMetricsLike {
  density?: number;
  widthPixels?: number;
  heightPixels?: number;
}

interface AndroidRuntimeGlobals {
  android?: {
    os?: {
      Build?: {
        MANUFACTURER?: unknown;
        MODEL?: unknown;
        VERSION?: { RELEASE?: unknown; SDK_INT?: unknown };
      };
    };
    content?: {
      res?: { Resources?: { getSystem?(): { getDisplayMetrics?(): AndroidDisplayMetricsLike } } };
      pm?: { PackageManager?: { GET_META_DATA?: number } };
    };
  };
  androidx?: {
    core?: { view?: { ViewCompat?: unknown; WindowInsetsCompat?: unknown } };
  };
  org?: {
    nativescript?: {
      experiment?: {
        NsAndroidRuntime?: {
          getInstance(ctx: unknown): AndroidHostedViewRuntime & {
            attachRootContainer(act: unknown): { setFitsSystemWindows?(v: boolean): void } | null;
            registerBackPressedHandler?(act: unknown, handler: unknown): void;
          };
        };
        NsBackPressedHandler?: new (impl: { onBackPressed(): boolean }) => unknown;
      };
    };
  };
}

function getAndroidGlobals(): AndroidRuntimeGlobals {
  return globalThis as AndroidRuntimeGlobals;
}

export type { AndroidActivityCallbacks, AndroidSuperFn };

interface AndroidMetaDataLike {
  containsKey(key: string): boolean;
  getInt(key: string, defaultValue: number): number;
}

interface AndroidPackageManagerLike {
  getActivityInfo(componentName: unknown, flags: number): { metaData?: AndroidMetaDataLike } | null;
}

interface AndroidContextLike {
  getResources?(): { getDisplayMetrics?(): AndroidDisplayMetricsLike } | null;
  getApplicationContext?(): unknown;
}

interface AndroidActivityLike extends AndroidContextLike {
  getApplication?(): unknown;
  getPackageManager?(): AndroidPackageManagerLike | null;
  getComponentName?(): unknown;
  setTheme?(themeId: number): void;
  _nsBackPressedHandler?: unknown;
  _callbacks?: AndroidActivityCallbacks;
}

interface AndroidHostedRuntimeWithRoot extends AndroidHostedViewRuntime {
  attachRootContainer(act: unknown): { setFitsSystemWindows?(v: boolean): void } | null;
  registerBackPressedHandler?(act: unknown, handler: unknown): void;
}

interface AndroidActivityEventData extends ApplicationEventData {
  activity: unknown;
  bundle?: unknown;
  intent?: unknown;
  cancel?: boolean;
  requestCode?: number;
  resultCode?: number;
  permissions?: unknown;
  grantResults?: unknown;
}

function asAndroidActivity(value: unknown): AndroidActivityLike | null {
  return value !== null && (typeof value === 'object' || typeof value === 'function')
    ? (value as AndroidActivityLike)
    : null;
}

export interface AndroidAppSlot {
  platform: 'android';
  nativeApp?: unknown;
  context?: unknown;
  startActivity?: unknown;
  foregroundActivity?: unknown;
  paused?: boolean;
  init?: (nativeApp: unknown) => void;
  getNativeApplication?: () => unknown;
  [key: string]: unknown;
}

let androidActivityAttached = false;
let pendingAndroidEntry: ApplicationRunEntry | undefined;
let activeAndroidRuntime: AndroidHostedRuntimeWithRoot | null = null;

export function isAndroidRuntime(): boolean {
  return isAndroidRuntimeHost();
}

export function syncAndroidPlatformMetrics(context?: unknown): void {
  try {
    const g = getAndroidGlobals();
    const Build = g.android?.os?.Build;
    const deviceUpdate: {
      os?: string;
      manufacturer?: string;
      model?: string;
      osVersion?: string;
      sdkVersion?: string;
    } = {};
    if (Build) {
      deviceUpdate.os = 'Android';
      if (Build.MANUFACTURER) deviceUpdate.manufacturer = String(Build.MANUFACTURER);
      if (Build.MODEL) deviceUpdate.model = String(Build.MODEL);
      if (Build.VERSION?.RELEASE) deviceUpdate.osVersion = String(Build.VERSION.RELEASE);
      if (Build.VERSION?.SDK_INT != null) deviceUpdate.sdkVersion = String(Build.VERSION.SDK_INT);
    }
    const ctxObj = asAndroidActivity(context);
    const dm =
      ctxObj?.getResources?.()?.getDisplayMetrics?.() ??
      g.android?.content?.res?.Resources?.getSystem?.()?.getDisplayMetrics?.();
    const screenUpdate: { scale?: number; widthPixels?: number; heightPixels?: number } = {};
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

export function ensureAndroidSlot(): AndroidAppSlot {
  let slot = Application.android as AndroidAppSlot | undefined;
  if (!slot) {
    slot = { platform: 'android' };
    Application.setPlatformHost('android', slot);
    slot = Application.android as AndroidAppSlot;
  }
  if (typeof slot.init !== 'function') {
    slot.init = (nativeApp: unknown) => {
      if (!nativeApp) return;
      slot!.nativeApp = nativeApp;
      const appObj = asAndroidActivity(nativeApp);
      slot!.context =
        typeof appObj?.getApplicationContext === 'function'
          ? appObj.getApplicationContext()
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

export function initAndroidPlatform(): void {
  if (typeof getAndroidGlobals().android !== 'undefined') {
    syncAndroidPlatformMetrics();
    ensureAndroidSlot();
  }
}

function applyLaunchThemeMetadata(activity: unknown): void {
  try {
    const act = asAndroidActivity(activity);
    if (!act || typeof act.getPackageManager !== 'function') return;
    const g = getAndroidGlobals();
    const pm = act.getPackageManager();
    if (!pm) return;
    const pkgMgrClass = g.android?.content?.pm?.PackageManager;
    const flags = pkgMgrClass?.GET_META_DATA ?? 128;
    const ai = pm.getActivityInfo(act.getComponentName?.(), flags);
    const metaData = ai?.metaData;
    if (metaData && metaData.containsKey('SET_THEME_ON_LAUNCH')) {
      const themeId = metaData.getInt('SET_THEME_ON_LAUNCH', 0);
      if (themeId) {
        act.setTheme?.(themeId);
      }
    }
  } catch {
    // Ignore when metadata is absent or activity is mocked.
  }
}

export function mountAndroidEntry(
  activity: unknown,
  entry: ApplicationRunEntry | undefined,
  savedInstanceState?: unknown,
): void {
  const g = getAndroidGlobals();
  const runtimeCtor = g.org?.nativescript?.experiment?.NsAndroidRuntime;
  if (!runtimeCtor) {
    throw new Error('org.nativescript.experiment.NsAndroidRuntime is missing from the Android build.');
  }

  const act = asAndroidActivity(activity);
  const appCtx =
    typeof act?.getApplicationContext === 'function' ? act.getApplicationContext() : activity;
  syncAndroidPlatformMetrics(activity ?? appCtx);
  const runtime: AndroidHostedRuntimeWithRoot = runtimeCtor.getInstance(appCtx);
  activeAndroidRuntime = runtime;
  const container = runtime.attachRootContainer(activity);
  try {
    const ViewCompat = g.androidx?.core?.view?.ViewCompat;
    const WindowInsetsCompat = g.androidx?.core?.view?.WindowInsetsCompat;
    if (container && ViewCompat && WindowInsetsCompat) {
      container.setFitsSystemWindows?.(true);
    }
  } catch {
    // Ignore if unavailable.
  }
  installNativeViewBridge(createAndroidNativeViewBridge(runtime));

  const normalized = entry ?? Application.getMainEntry() ?? {};
  const launchArgs: {
    eventName: string;
    object: unknown;
    android: unknown;
    root?: unknown;
    savedInstanceState?: unknown;
  } = {
    eventName: Application.launchEvent,
    object: Application,
    android: activity,
    savedInstanceState,
    ...(normalized.root !== undefined ? { root: normalized.root } : {}),
  };
  Application.notify(launchArgs);

  const rootView = resolveRootFromEntry(normalized, launchArgs.root);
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

export function runAndroidApplication(normalized: ApplicationRunEntry): void {
  Application.setMainEntry(normalized);
  Application._markLaunched();
  pendingAndroidEntry = normalized;
  const slot = ensureAndroidSlot();
  if (androidActivityAttached && slot.startActivity) {
    mountAndroidEntry(slot.startActivity, normalized);
  }
}

export function canResetAndroidRootView(): boolean {
  return isAndroidRuntime() && activeAndroidRuntime !== null;
}

export function resetAndroidRootView(entry?: string | ApplicationRunEntry): unknown {
  const normalized = normalizeRunEntry(entry, Application.getMainEntry());
  if (entry !== undefined) {
    Application.setMainEntry(normalized);
  }
  const prevRoot = Application.getRootView();
  const nextRoot = resolveRootFromEntry(normalized);
  if (nextRoot != null && activeAndroidRuntime) {
    teardownReplacedRootView(prevRoot, nextRoot);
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

export function setActivityCallbacks(activity: unknown): void {
  const g = getAndroidGlobals();

  const dispatchBackPress = (act: unknown): boolean => {
    const args: AndroidActivityEventData = {
      eventName: 'activityBackPressed',
      object: Application,
      android: act,
      activity: act,
      cancel: false,
    };
    Application.notify<AndroidActivityEventData>(args);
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

  const registerAndroidXBackDispatcher = (act: unknown): void => {
    try {
      const runtimeCtor = g.org?.nativescript?.experiment?.NsAndroidRuntime;
      const HandlerCtor = g.org?.nativescript?.experiment?.NsBackPressedHandler;
      if (!runtimeCtor || typeof HandlerCtor !== 'function') {
        return;
      }
      const actObj = asAndroidActivity(act);
      const appCtx =
        typeof actObj?.getApplicationContext === 'function' ? actObj.getApplicationContext() : act;
      const runtime = runtimeCtor.getInstance(appCtx);
      if (!runtime || typeof runtime.registerBackPressedHandler !== 'function') {
        return;
      }
      const handler = new HandlerCtor({
        onBackPressed() {
          return dispatchBackPress(act);
        },
      });
      if (actObj) {
        actObj._nsBackPressedHandler = handler;
      }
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
      const actObj = asAndroidActivity(act);
      if (typeof actObj?.getApplication === 'function') {
        slot.init?.(actObj.getApplication());
      }
      slot.startActivity = act;
      slot.foregroundActivity = act;
      slot.paused = false;
      androidActivityAttached = true;
      registerAndroidXBackDispatcher(act);

      Application.notify<AndroidActivityEventData>({
        eventName: 'activityCreated',
        object: Application,
        android: act,
        activity: act,
        bundle: savedInstanceState,
        intent,
      });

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
      Application.notify<AndroidActivityEventData>({
        eventName: 'activityNewIntent',
        object: Application,
        android: act,
        activity: act,
        intent,
      });
    },

    onSaveInstanceState(act, outState, superFunc) {
      if (typeof superFunc === 'function') {
        superFunc.call(act, outState);
      }
      Application.notify<AndroidActivityEventData>({
        eventName: 'saveActivityState',
        object: Application,
        android: act,
        activity: act,
        bundle: outState,
      });
    },

    onStart(act, superFunc) {
      if (typeof superFunc === 'function') {
        superFunc.call(act);
      }
      const slot = ensureAndroidSlot();
      slot.foregroundActivity = act;
      slot.paused = false;
      Application.notify<AndroidActivityEventData>({
        eventName: 'activityStarted',
        object: Application,
        android: act,
        activity: act,
      });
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
      Application.notify<AndroidActivityEventData>({
        eventName: 'activityPaused',
        object: Application,
        android: act,
        activity: act,
      });
    },

    onPostResume(act, superFunc) {
      if (typeof superFunc === 'function') {
        superFunc.call(act);
      }
      const slot = ensureAndroidSlot();
      slot.foregroundActivity = act;
      slot.paused = false;
      Application.notify<AndroidActivityEventData>({
        eventName: 'activityResumed',
        object: Application,
        android: act,
        activity: act,
      });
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
      Application.notify<AndroidActivityEventData>({
        eventName: 'activityStopped',
        object: Application,
        android: act,
        activity: act,
      });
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
      Application.notify<AndroidActivityEventData>({
        eventName: 'activityDestroyed',
        object: Application,
        android: act,
        activity: act,
      });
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
      Application.notify<AndroidActivityEventData>({
        eventName: 'activityRequestPermissions',
        object: Application,
        android: act,
        activity: act,
        requestCode,
        permissions,
        grantResults,
      });
      if (typeof superFunc === 'function') {
        superFunc.call(act, requestCode, permissions, grantResults);
      }
    },

    onActivityResult(act, requestCode, resultCode, data, superFunc) {
      if (typeof superFunc === 'function') {
        superFunc.call(act, requestCode, resultCode, data);
      }
      Application.notify<AndroidActivityEventData>({
        eventName: 'activityResult',
        object: Application,
        android: act,
        activity: act,
        requestCode,
        resultCode,
        intent: data,
      });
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

  const target = asAndroidActivity(activity);
  if (target) {
    target._callbacks = callbacks;
  }
}

registerActivityCallbacksInstaller(setActivityCallbacks);

export const androidPlatformDriver: DropinPlatformDriver = {
  id: 'android',
  isActive: isAndroidRuntime,
  canResetRootView: canResetAndroidRootView,
  init: initAndroidPlatform,
  run: runAndroidApplication,
  resetRootView: resetAndroidRootView,
};
