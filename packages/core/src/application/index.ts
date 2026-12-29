import { isAndroid, isIOS } from '../platform/index.js';
import { Trace } from '../trace/index.js';
import {
  CacheMode,
  getAndroidAccessibilityManager as getAndroidAccessibilityManagerForHost,
  getImageFetcher,
  initImageCache,
  isAccessibilityServiceEnabled as isAccessibilityServiceEnabledForHost,
  setImageFetcher,
} from './helpers.js';

export { CacheMode, getImageFetcher, initImageCache, setImageFetcher };

export type SystemAppearance = 'light' | 'dark';
export type DeviceOrientation = 'portrait' | 'landscape' | 'unknown';
export type LayoutDirection = 'ltr' | 'rtl';
export type PlatformHostKey = 'android' | 'ios' | 'macos' | 'windows' | 'linux';

export interface ApplicationEventData {
  eventName: string;
  object: unknown;
  android?: unknown;
  ios?: unknown;
  macos?: unknown;
  windows?: unknown;
  linux?: unknown;
}

export interface LaunchEventData extends ApplicationEventData {
  root?: unknown;
  savedInstanceState?: unknown;
}

export interface UnhandledErrorEventData extends ApplicationEventData {
  error: Error;
}

export interface DiscardedErrorEventData extends ApplicationEventData {
  error: Error;
}

export interface OrientationChangedEventData extends ApplicationEventData {
  newValue: DeviceOrientation;
}

export interface SystemAppearanceChangedEventData extends ApplicationEventData {
  newValue: SystemAppearance;
}

export interface LayoutDirectionChangedEventData extends ApplicationEventData {
  newValue: LayoutDirection;
}

export interface FontScaleChangedEventData extends ApplicationEventData {
  newValue: number;
}

export interface CssChangedEventData extends ApplicationEventData {
  cssFile?: string | undefined;
  cssText?: string | undefined;
}

export interface LoadAppCSSEventData extends ApplicationEventData {
  cssFile: string;
}

export interface InitRootViewEventData extends ApplicationEventData {
  rootView: unknown;
}

export interface OpenURLEventData extends ApplicationEventData {
  url: unknown;
  sourceApplication?: string | undefined;
  annotation?: unknown;
}

export interface ApplicationRunEntry {
  moduleName?: string | undefined;
  create?: (() => unknown) | undefined;
  root?: unknown;
}

export type RootViewFactory = (entry: ApplicationRunEntry) => unknown;

export type ApplicationEventCallback<T extends ApplicationEventData = ApplicationEventData> = (
  args: T,
) => void;

interface ListenerEntry {
  callback: ApplicationEventCallback<ApplicationEventData>;
  thisArg: unknown;
  once: boolean;
}

export interface PlatformHostSlot {
  readonly platform: PlatformHostKey;
  nativeApp?: unknown;
  context?: unknown;
  startActivity?: unknown;
  foregroundActivity?: unknown;
  foregroundWindow?: unknown;
  paused?: boolean;
  init?: (nativeApp: unknown) => void;
  getNativeApplication?: () => unknown;
  orientation?: () => DeviceOrientation;
  systemAppearance?: () => SystemAppearance;
  layoutDirection?: () => LayoutDirection;
  on?: <T extends ApplicationEventData = ApplicationEventData>(
    eventNames: string,
    callback: ApplicationEventCallback<T>,
    thisArg?: unknown,
  ) => void;
  once?: <T extends ApplicationEventData = ApplicationEventData>(
    eventNames: string,
    callback: ApplicationEventCallback<T>,
    thisArg?: unknown,
  ) => void;
  off?: <T extends ApplicationEventData = ApplicationEventData>(
    eventNames: string,
    callback?: ApplicationEventCallback<T>,
    thisArg?: unknown,
  ) => void;
  addEventListener?: <T extends ApplicationEventData = ApplicationEventData>(
    eventNames: string,
    callback: ApplicationEventCallback<T>,
    thisArg?: unknown,
  ) => void;
  removeEventListener?: <T extends ApplicationEventData = ApplicationEventData>(
    eventNames: string,
    callback?: ApplicationEventCallback<T>,
    thisArg?: unknown,
  ) => void;
  notify?: <T extends ApplicationEventData>(data: T) => void;
  hasListeners?: (eventName: string) => boolean;
  readonly activityCreatedEvent?: 'activityCreated';
  readonly activityDestroyedEvent?: 'activityDestroyed';
  readonly activityStartedEvent?: 'activityStarted';
  readonly activityPausedEvent?: 'activityPaused';
  readonly activityResumedEvent?: 'activityResumed';
  readonly activityStoppedEvent?: 'activityStopped';
  readonly saveActivityStateEvent?: 'saveActivityState';
  readonly activityResultEvent?: 'activityResult';
  readonly activityBackPressedEvent?: 'activityBackPressed';
  readonly activityNewIntentEvent?: 'activityNewIntent';
  readonly activityRequestPermissionsEvent?: 'activityRequestPermissions';
  [key: string]: unknown;
}

interface RootViewLifecycleLike {
  isLoaded?: boolean;
  _isAddedToNativeVisualTree?: boolean;
  _setupUI?(context?: unknown): void;
  _tearDownUI?(force?: boolean): void;
  onLoaded?(): void;
  onUnloaded?(): void;
  callLoaded?(): void;
  callUnloaded?(): void;
  _removeFromFrameStack?(): void;
  _onCssStateChange?(): void;
  eachChild?(callback: (child: unknown) => boolean): void;
  _getRootModalViews?(): unknown[] | undefined;
}

const APPLICATION_RESOURCES_SYMBOL = Symbol.for('@ns-experiment/application-resources');
const TRACE_WRITE_SYMBOL = Symbol.for('@ns-experiment/trace-write');
const DESKTOP_HOST_BRIDGE_SYMBOL = Symbol.for('@ns-experiment/desktop-host-bridge');
const CORE_APPLICATION_HOOK_SYMBOL = Symbol.for('@ns-experiment/core-application-hook');

interface DesktopBridgeSlotLike {
  readonly platform: 'windows' | 'linux' | 'macos';
  readonly runtime?: unknown;
  getSystemAppearance?: () => SystemAppearance;
  getOrientation?: () => DeviceOrientation;
  mountRootView?: (rootView: unknown) => void;
}

type GlobalSymbolHost = Record<symbol, unknown> & Record<string, unknown>;

function getGlobalHost(): GlobalSymbolHost {
  return globalThis as unknown as GlobalSymbolHost;
}

// Register Trace.write cross-package hook without introducing compat -> core circular deps
getGlobalHost()[TRACE_WRITE_SYMBOL] = (
  message: unknown,
  category: string,
  type?: number,
): void => {
  Trace.write(message, category, type);
};

function getSharedResources(): Record<string, unknown> {
  const g = getGlobalHost();
  let resources = g[APPLICATION_RESOURCES_SYMBOL] as Record<string, unknown> | undefined;
  if (!resources || typeof resources !== 'object') {
    resources = {};
    g[APPLICATION_RESOURCES_SYMBOL] = resources;
  }
  return resources;
}

function setSharedResources(res: Record<string, unknown>): void {
  getGlobalHost()[APPLICATION_RESOURCES_SYMBOL] = res && typeof res === 'object' ? res : {};
}

function collectSubtree(root: unknown): RootViewLifecycleLike[] {
  const nodes: RootViewLifecycleLike[] = [];
  const visited = new Set<unknown>();
  const walk = (node: unknown): boolean => {
    if (!node || typeof node !== 'object' || visited.has(node)) {
      return true;
    }
    visited.add(node);
    const view = node as RootViewLifecycleLike;
    nodes.push(view);
    if (typeof view.eachChild === 'function') {
      view.eachChild((child) => {
        walk(child);
        return true;
      });
    }
    return true;
  };
  walk(root);
  return nodes;
}

function teardownRootViewTree(view: unknown): void {
  if (!view || typeof view !== 'object') {
    return;
  }
  const nodes = collectSubtree(view);
  for (const node of nodes) {
    if (typeof node._removeFromFrameStack === 'function') {
      node._removeFromFrameStack();
    }
  }
  const root = view as RootViewLifecycleLike;
  if (root.isLoaded) {
    if (typeof root.callUnloaded === 'function') {
      root.callUnloaded();
    } else if (typeof root.onUnloaded === 'function') {
      root.onUnloaded();
    }
  }
  if (root._isAddedToNativeVisualTree && typeof root._tearDownUI === 'function') {
    root._tearDownUI(true);
  }
}

function mountRootViewTree(view: unknown): void {
  if (!view || typeof view !== 'object') {
    return;
  }
  const root = view as RootViewLifecycleLike;
  if (typeof root._setupUI === 'function' && !root._isAddedToNativeVisualTree) {
    root._setupUI();
  }
  if (!root.isLoaded) {
    if (typeof root.callLoaded === 'function') {
      root.callLoaded();
    } else if (typeof root.onLoaded === 'function') {
      root.onLoaded();
    }
  }
}

export class ApplicationManager {
  readonly launchEvent = 'launch';
  readonly readyEvent = 'ready';
  readonly displayedEvent = 'displayed';
  readonly suspendEvent = 'suspend';
  readonly resumeEvent = 'resume';
  readonly backgroundEvent = 'background';
  readonly foregroundEvent = 'foreground';
  readonly exitEvent = 'exit';
  readonly lowMemoryEvent = 'lowMemory';
  readonly uncaughtErrorEvent = 'uncaughtError';
  readonly discardedErrorEvent = 'discardedError';
  readonly orientationChangedEvent = 'orientationChanged';
  readonly systemAppearanceChangedEvent = 'systemAppearanceChanged';
  readonly layoutDirectionChangedEvent = 'layoutDirectionChanged';
  readonly fontScaleChangedEvent = 'fontScaleChanged';
  readonly livesyncEvent = 'livesync';
  readonly loadAppCssEvent = 'loadAppCss';
  readonly cssChangedEvent = 'cssChanged';
  readonly initRootViewEvent = 'initRootView';
  readonly openURLEvent = 'openURL';

  private readonly _listeners = new Map<string, ListenerEntry[]>();
  private _rootView: unknown = undefined;
  private _mainEntry: ApplicationRunEntry | undefined = undefined;
  private _systemAppearance: SystemAppearance = 'light';
  private _orientation: DeviceOrientation = 'portrait';
  private _layoutDirection: LayoutDirection = 'ltr';
  private _autoSystemAppearanceChanged = true;
  private _isRunning = false;
  private _hasLaunched = false;
  private _displayedFired = false;
  private _inBackground = false;
  private _suspended = false;
  private _cssFile = './app.css';
  private _addedCss: string[] = [];
  private _nativeApp: unknown = undefined;
  private _rootViewFactory: RootViewFactory | null = null;

  private readonly _hosts: Partial<Record<PlatformHostKey, PlatformHostSlot>> = {};

  private _decorateHostSlot(host: PlatformHostSlot): PlatformHostSlot {
    const decorated: PlatformHostSlot = { ...host };
    if (typeof decorated.orientation !== 'function') {
      decorated.orientation = () => this.orientation();
    }
    if (typeof decorated.systemAppearance !== 'function') {
      decorated.systemAppearance = () => this.systemAppearance();
    }
    if (typeof decorated.layoutDirection !== 'function') {
      decorated.layoutDirection = () => this.layoutDirection();
    }
    if (typeof decorated.on !== 'function') {
      decorated.on = (eventNames, callback, thisArg) => this.on(eventNames, callback, thisArg);
    }
    if (typeof decorated.once !== 'function') {
      decorated.once = (eventNames, callback, thisArg) => this.once(eventNames, callback, thisArg);
    }
    if (typeof decorated.off !== 'function') {
      decorated.off = (eventNames, callback, thisArg) => this.off(eventNames, callback, thisArg);
    }
    if (typeof decorated.addEventListener !== 'function') {
      decorated.addEventListener = (eventNames, callback, thisArg) =>
        this.on(eventNames, callback, thisArg);
    }
    if (typeof decorated.removeEventListener !== 'function') {
      decorated.removeEventListener = (eventNames, callback, thisArg) =>
        this.off(eventNames, callback, thisArg);
    }
    if (typeof decorated.notify !== 'function') {
      decorated.notify = (data) => this.notify(data);
    }
    if (typeof decorated.hasListeners !== 'function') {
      decorated.hasListeners = (eventName) => this.hasListeners(eventName);
    }
    if (decorated.platform === 'android') {
      const slot = decorated as Record<string, unknown>;
      slot['activityCreatedEvent'] ??= 'activityCreated';
      slot['activityDestroyedEvent'] ??= 'activityDestroyed';
      slot['activityStartedEvent'] ??= 'activityStarted';
      slot['activityPausedEvent'] ??= 'activityPaused';
      slot['activityResumedEvent'] ??= 'activityResumed';
      slot['activityStoppedEvent'] ??= 'activityStopped';
      slot['saveActivityStateEvent'] ??= 'saveActivityState';
      slot['activityResultEvent'] ??= 'activityResult';
      slot['activityBackPressedEvent'] ??= 'activityBackPressed';
      slot['activityNewIntentEvent'] ??= 'activityNewIntent';
      slot['activityRequestPermissionsEvent'] ??= 'activityRequestPermissions';
    }
    return decorated;
  }

  get android(): PlatformHostSlot | undefined {
    if (!this._hosts.android && isAndroid) {
      this._hosts.android = this._decorateHostSlot({ platform: 'android' });
    }
    return this._hosts.android;
  }

  get ios(): PlatformHostSlot | undefined {
    if (!this._hosts.ios && isIOS) {
      this._hosts.ios = this._decorateHostSlot({ platform: 'ios' });
    }
    return this._hosts.ios;
  }

  private _syncDesktopBridge(target?: 'windows' | 'linux' | 'macos'): DesktopBridgeSlotLike | null {
    const bridge = getGlobalHost()[DESKTOP_HOST_BRIDGE_SYMBOL] as DesktopBridgeSlotLike | undefined;
    if (!bridge || (target && bridge.platform !== target)) return null;
    if (!this._hosts[bridge.platform]) {
      this._hosts[bridge.platform] = this._decorateHostSlot({
        platform: bridge.platform,
        nativeApp: bridge.runtime,
        foregroundWindow: bridge.runtime,
        orientation: () => bridge.getOrientation?.() ?? this._orientation,
        systemAppearance: () => bridge.getSystemAppearance?.() ?? this._systemAppearance,
      });
    }
    return bridge;
  }

  get macos(): PlatformHostSlot | undefined {
    this._syncDesktopBridge('macos');
    return this._hosts.macos;
  }

  get windows(): PlatformHostSlot | undefined {
    this._syncDesktopBridge('windows');
    return this._hosts.windows;
  }

  get linux(): PlatformHostSlot | undefined {
    this._syncDesktopBridge('linux');
    return this._hosts.linux;
  }

  get AndroidApplication(): PlatformHostSlot | undefined {
    return this.android;
  }

  get iOSApplication(): PlatformHostSlot | undefined {
    return this.ios;
  }

  get autoSystemAppearanceChanged(): boolean {
    return this._autoSystemAppearanceChanged;
  }

  set autoSystemAppearanceChanged(value: boolean) {
    this._autoSystemAppearanceChanged = Boolean(value);
  }

  get inBackground(): boolean {
    return this._inBackground;
  }

  get suspended(): boolean {
    return this._suspended;
  }

  setPlatformHost(platform: PlatformHostKey, host: PlatformHostSlot | undefined): void {
    if (host === undefined) {
      delete this._hosts[platform];
    } else {
      this._hosts[platform] = this._decorateHostSlot(host);
    }
  }

  getNativeApplication(): unknown {
    this._syncDesktopBridge();
    return (
      this._nativeApp ??
      this.android?.nativeApp ??
      this.ios?.nativeApp ??
      this.windows?.nativeApp ??
      this.linux?.nativeApp ??
      this.macos?.nativeApp
    );
  }

  setNativeApplication(app: unknown): void {
    this._nativeApp = app;
  }

  setRootViewFactory(factory: RootViewFactory | null): void {
    this._rootViewFactory = factory;
  }

  on<T extends ApplicationEventData = ApplicationEventData>(
    eventNames: string,
    callback: ApplicationEventCallback<T>,
    thisArg?: unknown,
  ): void {
    this._addListener(
      eventNames,
      callback as ApplicationEventCallback<ApplicationEventData>,
      thisArg,
      false,
    );
  }

  once<T extends ApplicationEventData = ApplicationEventData>(
    eventNames: string,
    callback: ApplicationEventCallback<T>,
    thisArg?: unknown,
  ): void {
    this._addListener(
      eventNames,
      callback as ApplicationEventCallback<ApplicationEventData>,
      thisArg,
      true,
    );
  }

  off<T extends ApplicationEventData = ApplicationEventData>(
    eventNames: string,
    callback?: ApplicationEventCallback<T>,
    thisArg?: unknown,
  ): void {
    const names = eventNames
      .split(',')
      .map((name) => name.trim())
      .filter(Boolean);

    for (const name of names) {
      if (!callback) {
        this._listeners.delete(name);
        continue;
      }
      const list = this._listeners.get(name);
      if (!list) continue;
      const filtered = list.filter(
        (entry) =>
          entry.callback !== (callback as ApplicationEventCallback<ApplicationEventData>) ||
          (thisArg !== undefined && entry.thisArg !== thisArg),
      );
      if (filtered.length === 0) {
        this._listeners.delete(name);
      } else {
        this._listeners.set(name, filtered);
      }
    }
  }

  hasListeners(eventName: string): boolean {
    const list = this._listeners.get(eventName);
    return Boolean(list && list.length > 0);
  }

  notify<T extends ApplicationEventData>(data: T): void {
    if (data.eventName === this.displayedEvent) {
      this._displayedFired = true;
      getGlobalHost()['isDisplayedEventFired'] = true;
    }

    const list = this._listeners.get(data.eventName);
    if (!list || list.length === 0) {
      return;
    }

    // Snapshot so mutations during dispatch (once / off / on) are safe
    const snapshot = list.slice();
    const remaining = list.filter((entry) => !entry.once);
    if (remaining.length === 0) {
      this._listeners.delete(data.eventName);
    } else {
      this._listeners.set(data.eventName, remaining);
    }

    for (const entry of snapshot) {
      entry.callback.call(entry.thisArg, data);
    }
  }

  run(entry?: string | ApplicationRunEntry): void {
    const normalized: ApplicationRunEntry =
      typeof entry === 'string' ? { moduleName: entry } : (entry ?? {});
    this._mainEntry = normalized;
    this._isRunning = true;
    this._hasLaunched = true;

    const launchArgs: LaunchEventData = {
      eventName: this.launchEvent,
      object: this,
      ...(normalized.root !== undefined ? { root: normalized.root } : {}),
    };
    this.notify(launchArgs);

    const prevRoot = this._rootView;
    let nextRoot: unknown = undefined;
    if (launchArgs.root !== undefined) {
      nextRoot = launchArgs.root;
    } else {
      nextRoot = this._resolveEntry(normalized);
    }

    if (prevRoot !== undefined && prevRoot !== nextRoot) {
      teardownRootViewTree(prevRoot);
    }
    this._rootView = nextRoot;
    if (nextRoot !== undefined) {
      mountRootViewTree(nextRoot);
      const desktopBridge = this._syncDesktopBridge();
      desktopBridge?.mountRootView?.(nextRoot);
      this.initRootView(nextRoot);
    }

    this.loadAppCss();

    this.notify({
      eventName: this.displayedEvent,
      object: this,
    });
  }

  isRunning(): boolean {
    return this._isRunning;
  }

  hasLaunched(): boolean {
    return this._hasLaunched;
  }

  /** @internal Mark the application as launched/running when driven by a platform host bridge. */
  _markLaunched(): void {
    this._isRunning = true;
    this._hasLaunched = true;
  }

  hasDisplayed(): boolean {
    return this._displayedFired;
  }

  getMainEntry(): ApplicationRunEntry | undefined {
    return this._mainEntry;
  }

  setMainEntry(entry: ApplicationRunEntry | undefined): void {
    this._mainEntry = entry;
  }

  getRootView<T = any>(): T | undefined {
    return this._rootView as T | undefined;
  }

  setRootView(view: unknown): void {
    this._rootView = view;
  }

  initRootView(rootView: unknown): void {
    this.notify<InitRootViewEventData>({
      eventName: this.initRootViewEvent,
      object: this,
      rootView,
    });
  }

  resetRootView(entry?: string | ApplicationRunEntry): unknown {
    const normalized: ApplicationRunEntry =
      typeof entry === 'string'
        ? { moduleName: entry }
        : (entry ?? this._mainEntry ?? {});

    if (entry !== undefined) {
      this._mainEntry = normalized;
    }

    const prevRoot = this._rootView;
    const nextRoot = this._resolveEntry(normalized);

    if (prevRoot !== undefined && prevRoot !== nextRoot) {
      teardownRootViewTree(prevRoot);
    }

    this._rootView = nextRoot;
    if (nextRoot !== undefined) {
      mountRootViewTree(nextRoot);
      const desktopBridge = this._syncDesktopBridge();
      desktopBridge?.mountRootView?.(nextRoot);
      this.initRootView(nextRoot);
    }

    return this._rootView;
  }

  /** @internal Legacy alias matching `@nativescript/core` `_resetRootView`. */
  _resetRootView(entry?: string | ApplicationRunEntry): unknown {
    return this.resetRootView(entry);
  }

  getResources(): Record<string, unknown> {
    return getSharedResources();
  }

  setResources(res: Record<string, unknown>): void {
    setSharedResources(res);
  }

  setCssFileName(cssFileName: string): void {
    this._cssFile = cssFileName;
    this.notify<CssChangedEventData>({
      eventName: this.cssChangedEvent,
      object: this,
      cssFile: cssFileName,
    });
  }

  getCssFileName(): string {
    return this._cssFile;
  }

  loadAppCss(): void {
    this.notify<LoadAppCSSEventData>({
      eventName: this.loadAppCssEvent,
      object: this,
      ios: this.ios,
      android: this.android,
      cssFile: this.getCssFileName(),
    });
  }

  addCss(cssText: string, attributeScoped?: boolean): void {
    if (typeof cssText === 'string' && cssText.length > 0) {
      this._addedCss.push(cssText);
    }
    this.notify<CssChangedEventData>({
      eventName: this.cssChangedEvent,
      object: this,
      cssText,
    });
    if (!attributeScoped) {
      const rootView = this._rootView as RootViewLifecycleLike | undefined;
      if (rootView && typeof rootView._onCssStateChange === 'function') {
        rootView._onCssStateChange();
      }
    }
  }

  getAppCss(): string {
    return this._addedCss.join('\n');
  }

  systemAppearance(): SystemAppearance {
    const bridge = this._syncDesktopBridge();
    if (bridge?.getSystemAppearance && this._autoSystemAppearanceChanged) {
      this._systemAppearance = bridge.getSystemAppearance();
    }
    return this._systemAppearance;
  }

  setAutoSystemAppearanceChanged(value: boolean): void {
    this._autoSystemAppearanceChanged = Boolean(value);
  }

  setSystemAppearance(appearance: SystemAppearance, notifyListeners = true): void {
    if (this._systemAppearance === appearance) {
      return;
    }
    this._systemAppearance = appearance;
    if (notifyListeners) {
      this.notify<SystemAppearanceChangedEventData>({
        eventName: this.systemAppearanceChangedEvent,
        object: this,
        newValue: appearance,
      });
    }
  }

  orientation(): DeviceOrientation {
    return this._orientation;
  }

  setOrientation(orientation: DeviceOrientation, notifyListeners = true): void {
    if (this._orientation === orientation) {
      return;
    }
    this._orientation = orientation;
    if (notifyListeners) {
      this.notify<OrientationChangedEventData>({
        eventName: this.orientationChangedEvent,
        object: this,
        newValue: orientation,
      });
    }
  }

  layoutDirection(): LayoutDirection {
    return this._layoutDirection;
  }

  setLayoutDirection(direction: LayoutDirection, notifyListeners = true): void {
    if (this._layoutDirection === direction) {
      return;
    }
    this._layoutDirection = direction;
    if (notifyListeners) {
      this.notify<LayoutDirectionChangedEventData>({
        eventName: this.layoutDirectionChangedEvent,
        object: this,
        newValue: direction,
      });
    }
  }

  setInBackground(value: boolean, additionalData?: Record<string, unknown>): void {
    this._inBackground = Boolean(value);
    this.notify({
      eventName: this._inBackground ? this.backgroundEvent : this.foregroundEvent,
      object: this,
      ios: this.ios,
      android: this.android,
      ...(additionalData ?? {}),
    });
  }

  setSuspended(value: boolean, additionalData?: Record<string, unknown>): void {
    this._suspended = Boolean(value);
    this.notify({
      eventName: this._suspended ? this.suspendEvent : this.resumeEvent,
      object: this,
      ios: this.ios,
      android: this.android,
      ...(additionalData ?? {}),
    });
  }

  notifyExit(data?: Partial<ApplicationEventData>): void {
    this._hasLaunched = false;
    this._isRunning = false;
    this.notify({
      ios: this.ios,
      android: this.android,
      windows: this.windows,
      linux: this.linux,
      macos: this.macos,
      ...(data ?? {}),
      eventName: this.exitEvent,
      object: this,
    });
  }

  reset(): void {
    this._listeners.clear();
    this._rootView = undefined;
    this._mainEntry = undefined;
    this._systemAppearance = 'light';
    this._orientation = 'portrait';
    this._layoutDirection = 'ltr';
    this._autoSystemAppearanceChanged = true;
    this._isRunning = false;
    this._hasLaunched = false;
    this._displayedFired = false;
    this._inBackground = false;
    this._suspended = false;
    this._cssFile = './app.css';
    this._addedCss = [];
    this._nativeApp = undefined;
    this._rootViewFactory = null;
    setSharedResources({});
    delete this._hosts.android;
    delete this._hosts.ios;
    delete this._hosts.macos;
    delete this._hosts.windows;
    delete this._hosts.linux;
  }

  private _resolveEntry(normalized: ApplicationRunEntry): unknown {
    if (normalized.root !== undefined) {
      return normalized.root;
    }
    if (typeof normalized.create === 'function') {
      return normalized.create();
    }
    if (typeof normalized.moduleName === 'string' && normalized.moduleName.length > 0) {
      if (this._rootViewFactory) {
        return this._rootViewFactory(normalized);
      }
      const globalFactory = getGlobalHost()['__nsCreateViewFromEntry'];
      if (typeof globalFactory === 'function') {
        return (globalFactory as RootViewFactory)(normalized);
      }
    }
    return undefined;
  }

  private _addListener(
    eventNames: string,
    callback: ApplicationEventCallback<ApplicationEventData>,
    thisArg: unknown,
    once: boolean,
  ): void {
    const names = eventNames
      .split(',')
      .map((name) => name.trim())
      .filter(Boolean);

    for (const name of names) {
      let list = this._listeners.get(name);
      if (!list) {
        list = [];
        this._listeners.set(name, list);
      }
      list.push({ callback, thisArg, once });
    }
  }
}

export const Application = new ApplicationManager();
getGlobalHost()[CORE_APPLICATION_HOOK_SYMBOL] = Application;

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
