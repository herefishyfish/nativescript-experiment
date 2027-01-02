/**
 * Thin composition root for the drop-in `@nativescript/core` replacement bundle.
 *
 * Delegates all platform host lifecycles to modular files under
 * `./platform/{entry-resolver,android,windows,linux,ios,headless}.ts` and shared
 * shims to `./compat-shims.ts`.
 */

import {
  Application,
  Color,
  Screen,
  installGlobals,
  registerBundlerModules,
  type ApplicationRunEntry,
} from '@ns-experiment/core';
import {
  Builder,
  ViewBase,
  addTaggedAdditionalCSS,
  ensureViewGestureSupport,
  registerCoreElements,
  registerModule,
  setColorConstructor,
  setDefaultMediaQueryContextProvider,
  setDevToolsRootViewProvider,
  type ExternalColorConstructor,
} from '@ns-experiment/compat';
import { NsCollectionView } from './collection-view-view.js';
import {
  canResetAndroidRootView,
  initAndroidPlatform,
  isAndroidRuntime,
  resetAndroidRootView,
  runAndroidApplication,
  setActivityCallbacks,
  type AndroidActivityCallbacks,
} from './platform/android.js';
import { normalizeRunEntry } from './platform/entry-resolver.js';
import { resetHeadlessRootView, runHeadlessApplication } from './platform/headless.js';
import {
  initApplePlatform,
  isAppleRuntime,
  resetAppleRootView,
  runAppleApplication,
} from './platform/ios.js';
import {
  isLinuxGtkRuntime,
  resetLinuxRootView,
  runLinuxApplication,
} from './platform/linux.js';
import {
  initWindowsPlatform,
  isWindowsRuntime,
  resetWindowsRootView,
  runWindowsApplication,
} from './platform/windows.js';

export * from '@ns-experiment/core';
export * from '@ns-experiment/compat';
export * from '@ns-experiment/widget-collection-view';
export * from '@ns-experiment/image-cache';
export * from './compat-shims.js';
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
export { isLinuxGtkRuntime, setActivityCallbacks, type AndroidActivityCallbacks };

// Register built-in zero-opcode `NsCollectionView` so XML pages can declare
// `<nscv:NsCollectionView xmlns:nscv="ui/collection-view" ... />`.
registerModule('ui/collection-view', () => ({
  NsCollectionView,
  CollectionView: NsCollectionView,
}));

interface DropinGlobals {
  __extends?: (d: any, b: any) => void;
  __metadata?: (k: unknown, v: unknown) => unknown;
  __dirname?: string;
  registerWebpackModules?: typeof registerBundlerModules;
  registerBundlerModules?: typeof registerBundlerModules;
}

const g = globalThis as unknown as DropinGlobals;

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
    return typeof r?.metadata === 'function' ? r.metadata(metadataKey, metadataValue) : undefined;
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

// 3. Initialize detected host platform slot & wire `Application.run` / `Application.resetRootView`.
initAndroidPlatform();
initWindowsPlatform();
initApplePlatform();

const originalRun = Application.run.bind(Application);
const originalResetRootView = Application.resetRootView.bind(Application);

Application.run = function dropinApplicationRun(entry?: string | ApplicationRunEntry): void {
  const normalized = normalizeRunEntry(entry);
  if (isAndroidRuntime()) {
    runAndroidApplication(normalized);
    return;
  }
  if (isWindowsRuntime()) {
    runWindowsApplication(normalized);
    return;
  }
  if (isLinuxGtkRuntime()) {
    runLinuxApplication(normalized);
    return;
  }
  if (isAppleRuntime()) {
    runAppleApplication(normalized);
    return;
  }
  runHeadlessApplication(originalRun, normalized);
};

Application.resetRootView = function dropinResetRootView(
  entry?: string | ApplicationRunEntry,
): unknown {
  if (canResetAndroidRootView()) {
    return resetAndroidRootView(entry);
  }
  if (isWindowsRuntime()) {
    return resetWindowsRootView(entry);
  }
  if (isLinuxGtkRuntime()) {
    return resetLinuxRootView(entry);
  }
  if (isAppleRuntime()) {
    return resetAppleRootView(entry);
  }
  return resetHeadlessRootView(originalResetRootView, entry);
};

export function isEmbedded(): boolean {
  return false;
}
