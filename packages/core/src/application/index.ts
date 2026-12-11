export type SystemAppearance = 'light' | 'dark';
export type DeviceOrientation = 'portrait' | 'landscape' | 'unknown';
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

export interface OrientationChangedEventData extends ApplicationEventData {
  newValue: DeviceOrientation;
}

export interface SystemAppearanceChangedEventData extends ApplicationEventData {
  newValue: SystemAppearance;
}

export interface ApplicationRunEntry {
  moduleName?: string;
  create?: () => unknown;
  root?: unknown;
}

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
  foregroundWindow?: unknown;
  [key: string]: unknown;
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

  private readonly _listeners = new Map<string, ListenerEntry[]>();
  private _rootView: unknown = undefined;
  private _mainEntry: ApplicationRunEntry | undefined = undefined;
  private _systemAppearance: SystemAppearance = 'light';
  private _orientation: DeviceOrientation = 'portrait';
  private _isRunning = false;

  private readonly _hosts: Partial<Record<PlatformHostKey, PlatformHostSlot>> = {};

  get android(): PlatformHostSlot | undefined {
    return this._hosts.android;
  }

  get ios(): PlatformHostSlot | undefined {
    return this._hosts.ios;
  }

  get macos(): PlatformHostSlot | undefined {
    return this._hosts.macos;
  }

  get windows(): PlatformHostSlot | undefined {
    return this._hosts.windows;
  }

  get linux(): PlatformHostSlot | undefined {
    return this._hosts.linux;
  }

  setPlatformHost(platform: PlatformHostKey, host: PlatformHostSlot | undefined): void {
    if (host === undefined) {
      delete this._hosts[platform];
    } else {
      this._hosts[platform] = host;
    }
  }

  on<T extends ApplicationEventData = ApplicationEventData>(
    eventNames: string,
    callback: ApplicationEventCallback<T>,
    thisArg?: unknown,
  ): void {
    this._addListener(eventNames, callback as ApplicationEventCallback<ApplicationEventData>, thisArg, false);
  }

  once<T extends ApplicationEventData = ApplicationEventData>(
    eventNames: string,
    callback: ApplicationEventCallback<T>,
    thisArg?: unknown,
  ): void {
    this._addListener(eventNames, callback as ApplicationEventCallback<ApplicationEventData>, thisArg, true);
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

    const launchArgs: LaunchEventData = {
      eventName: this.launchEvent,
      object: this,
      ...(normalized.root !== undefined ? { root: normalized.root } : {}),
    };
    this.notify(launchArgs);

    if (launchArgs.root !== undefined) {
      this._rootView = launchArgs.root;
    } else if (typeof normalized.create === 'function') {
      this._rootView = normalized.create();
    }

    this.notify({
      eventName: this.displayedEvent,
      object: this,
    });
  }

  isRunning(): boolean {
    return this._isRunning;
  }

  getRootView<T = unknown>(): T | undefined {
    return this._rootView as T | undefined;
  }

  setRootView(view: unknown): void {
    this._rootView = view;
  }

  resetRootView(entry?: string | ApplicationRunEntry): unknown {
    const normalized: ApplicationRunEntry =
      typeof entry === 'string'
        ? { moduleName: entry }
        : (entry ?? this._mainEntry ?? {});

    if (normalized.root !== undefined) {
      this._rootView = normalized.root;
    } else if (typeof normalized.create === 'function') {
      this._rootView = normalized.create();
    } else {
      this._rootView = undefined;
    }
    return this._rootView;
  }

  systemAppearance(): SystemAppearance {
    return this._systemAppearance;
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

  reset(): void {
    this._listeners.clear();
    this._rootView = undefined;
    this._mainEntry = undefined;
    this._systemAppearance = 'light';
    this._orientation = 'portrait';
    this._isRunning = false;
    delete this._hosts.android;
    delete this._hosts.ios;
    delete this._hosts.macos;
    delete this._hosts.windows;
    delete this._hosts.linux;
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
