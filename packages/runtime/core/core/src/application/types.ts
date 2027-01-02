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

export interface ListenerEntry {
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

export interface RootViewLifecycleLike {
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

export interface DesktopBridgeSlotLike {
  readonly platform: 'windows' | 'linux' | 'macos';
  readonly runtime?: unknown;
  getSystemAppearance?: () => SystemAppearance;
  getOrientation?: () => DeviceOrientation;
  mountRootView?: (rootView: unknown) => void;
}

export const APPLICATION_RESOURCES_SYMBOL = Symbol.for('@ns-experiment/application-resources');
export const TRACE_WRITE_SYMBOL = Symbol.for('@ns-experiment/trace-write');
export const DESKTOP_HOST_BRIDGE_SYMBOL = Symbol.for('@ns-experiment/desktop-host-bridge');
export const CORE_APPLICATION_HOOK_SYMBOL = Symbol.for('@ns-experiment/core-application-hook');

export function getGlobalProp(key: PropertyKey): unknown {
  return Reflect.get(globalThis, key);
}

export function setGlobalProp(key: PropertyKey, value: unknown): void {
  Reflect.set(globalThis, key, value);
}

export function getSharedResources(): Record<string, unknown> {
  let resources = getGlobalProp(APPLICATION_RESOURCES_SYMBOL) as
    | Record<string, unknown>
    | undefined;
  if (!resources || typeof resources !== 'object') {
    resources = {};
    setGlobalProp(APPLICATION_RESOURCES_SYMBOL, resources);
  }
  return resources;
}

export function setSharedResources(res: Record<string, unknown>): void {
  setGlobalProp(
    APPLICATION_RESOURCES_SYMBOL,
    res && typeof res === 'object' ? res : {},
  );
}

export function collectSubtree(root: unknown): RootViewLifecycleLike[] {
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

export function teardownRootViewTree(view: unknown): void {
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

export function mountRootViewTree(view: unknown): void {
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
