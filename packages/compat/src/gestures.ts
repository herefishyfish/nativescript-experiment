/**
 * `@nativescript/core/ui/gestures`-compatible gesture types, enums, event data
 * interfaces, `toString`/`fromString` converters, `GesturesObserver`, `observe`,
 * and `View` gesture observer wiring (`getGestureObservers`, `observe`, comma-
 * separated event/gesture registration on `View.prototype`).
 *
 * Zero MasonKit dependency; works identically headlessly in Node/Vitest and on Android.
 */

import { Observable, type EventData, type EventHandler } from './observable.js';
import {
  StandardSabOpcode,
  StandardWidgetProp,
  markSabBuiltin,
  type StandardSabSession,
} from './sab-android.js';
import { View } from './view.js';

export enum GestureEvents {
  gestureAttached = 'gestureAttached',
  touchDown = 'touchDown',
  touchUp = 'touchUp',
}

export enum GestureTypes {
  tap = 1 << 0,
  doubleTap = 1 << 1,
  pinch = 1 << 2,
  pan = 1 << 3,
  swipe = 1 << 4,
  rotation = 1 << 5,
  longPress = 1 << 6,
  touch = 1 << 7,
}

export enum GestureStateTypes {
  cancelled = 0,
  began = 1,
  changed = 2,
  ended = 3,
}

export enum SwipeDirection {
  right = 1 << 0,
  left = 1 << 1,
  up = 1 << 2,
  down = 1 << 3,
}

export enum TouchAction {
  down = 'down',
  up = 'up',
  move = 'move',
  cancel = 'cancel',
}

export interface GesturesObserverDefinition {
  observe(type: GestureTypes): void;
  disconnect(): void;
  type: GestureTypes;
  callback: (args: GestureEventData) => void;
  context: any;
  androidOnTouchEvent: (motionEvent: any) => void;
}

export interface GestureEventData extends EventData {
  type: GestureTypes;
  view: View;
  ios: any;
  android: any;
}

export interface TapGestureEventData extends GestureEventData {
  getPointerCount(): number;
  getX(): number;
  getY(): number;
}

export interface Pointer {
  android: any;
  ios: any;
  getX(): number;
  getY(): number;
  getXPixels(): number;
  getXDIP(): number;
  getYPixels(): number;
  getYDIP(): number;
}

export interface TouchGestureEventData extends TapGestureEventData {
  action: 'up' | 'move' | 'down' | 'cancel';
  getActivePointers(): Array<Pointer>;
  getAllPointers(): Array<Pointer>;
}

export interface GestureEventDataWithState extends GestureEventData {
  state: number;
}

export interface PinchGestureEventData extends GestureEventDataWithState {
  scale: number;
  getFocusX(): number;
  getFocusY(): number;
}

export interface SwipeGestureEventData extends GestureEventData {
  direction: SwipeDirection;
}

export interface PanGestureEventData extends GestureEventDataWithState {
  startX: number;
  startY: number;
  deltaX: number;
  deltaY: number;
}

export interface RotationGestureEventData extends GestureEventDataWithState {
  rotation: number;
}

const SINGLE_GESTURE_BITS: readonly GestureTypes[] = [
  GestureTypes.tap,
  GestureTypes.doubleTap,
  GestureTypes.pinch,
  GestureTypes.pan,
  GestureTypes.swipe,
  GestureTypes.rotation,
  GestureTypes.longPress,
  GestureTypes.touch,
];

/**
 * Returns a string representation of a single `GestureTypes` bitmask flag.
 * Returns `undefined` for combined masks or unknown values.
 */
export function toString(type: GestureTypes): string | undefined {
  switch (type) {
    case GestureTypes.tap:
      return 'tap';
    case GestureTypes.doubleTap:
      return 'doubleTap';
    case GestureTypes.pinch:
      return 'pinch';
    case GestureTypes.pan:
      return 'pan';
    case GestureTypes.swipe:
      return 'swipe';
    case GestureTypes.rotation:
      return 'rotation';
    case GestureTypes.longPress:
      return 'longPress';
    case GestureTypes.touch:
      return 'touch';
    default:
      return undefined;
  }
}

/**
 * Parses a case-insensitive gesture name (e.g. `'tap'`, `'doubleTap'`, `'longPress'`)
 * into its `GestureTypes` enum bit.
 */
export function fromString(type: string): GestureTypes | undefined {
  if (typeof type !== 'string') {
    return undefined;
  }
  const normalized = type.trim().toLowerCase();
  switch (normalized) {
    case 'tap':
      return GestureTypes.tap;
    case 'doubletap':
      return GestureTypes.doubleTap;
    case 'pinch':
      return GestureTypes.pinch;
    case 'pan':
      return GestureTypes.pan;
    case 'swipe':
      return GestureTypes.swipe;
    case 'rotation':
      return GestureTypes.rotation;
    case 'longpress':
      return GestureTypes.longPress;
    case 'touch':
      return GestureTypes.touch;
    default:
      return undefined;
  }
}

const GESTURE_OBSERVERS_SYMBOL = Symbol('ns:gestureObservers');
const ANDROID_TAP_LISTENER_SYMBOL = Symbol('ns:androidTapListener');
const ANDROID_TAP_ACTIVE_SYMBOL = Symbol('ns:androidTapActive');
const SAB_TAP_ENABLED_SYMBOL = Symbol('ns:sabTapEnabled');

function syncAndroidTapListener(target: View): void {
  if (target.kernelHost !== null || target.typeName === 'Button') {
    return;
  }
  const host = target as unknown as Record<symbol, unknown>;
  const map = getGestureObserverMap(target, false);
  const hasTap = Boolean(map && map[GestureTypes.tap] && map[GestureTypes.tap]!.length > 0);

  // Pure-SAB path: emit 1-op TAP_ENABLED = 12 without materializing a V8 Java proxy
  if (target._sabNodeId !== 0 && target._sabSession !== null && !target._sabHosted) {
    const wasEnabled = host[SAB_TAP_ENABLED_SYMBOL] === true;
    if (hasTap !== wasEnabled) {
      host[SAB_TAP_ENABLED_SYMBOL] = hasTap;
      if (hasTap) {
        target._sabSession.registerEventTarget(target._sabNodeId, target);
      }
      target._sabSession.setWidgetProp(
        target._sabNodeId,
        target._standardSabOpcode || StandardSabOpcode.CONTENT_VIEW,
        StandardWidgetProp.TAP_ENABLED,
        hasTap ? 1 : 0,
      );
    }
    return;
  }

  const native = target._nativeView as
    | { setOnClickListener?: (l: unknown) => void; setClickable?: (v: boolean) => void }
    | undefined;
  if (!native || typeof native.setOnClickListener !== 'function') {
    return;
  }
  const g = globalThis as Record<string, any>;
  const OnClickListener = g.android?.view?.View?.OnClickListener;
  if (typeof OnClickListener !== 'function') {
    return;
  }
  if (hasTap) {
    if (host[ANDROID_TAP_ACTIVE_SYMBOL] !== true) {
      let listener = host[ANDROID_TAP_LISTENER_SYMBOL];
      if (!listener) {
        listener = new OnClickListener({
          onClick() {
            target.notify({
              eventName: 'tap',
              object: target,
              view: target,
              type: GestureTypes.tap,
              android: target._nativeView,
              ios: undefined,
            } as GestureEventData);
          },
        });
        host[ANDROID_TAP_LISTENER_SYMBOL] = listener;
      }
      host[ANDROID_TAP_ACTIVE_SYMBOL] = true;
      // Note: Android View.setOnClickListener automatically marks the view clickable.
      native.setOnClickListener(listener);
    }
  } else if (host[ANDROID_TAP_ACTIVE_SYMBOL] === true) {
    native.setOnClickListener(null);
    native.setClickable?.(false);
    host[ANDROID_TAP_ACTIVE_SYMBOL] = false;
  }
}

function getGestureObserverMap(
  target: View,
  create: true,
): Record<number, GesturesObserver[]>;
function getGestureObserverMap(
  target: View,
  create?: false,
): Record<number, GesturesObserver[]> | undefined;
function getGestureObserverMap(
  target: View,
  create = false,
): Record<number, GesturesObserver[]> | undefined {
  const host = target as unknown as Record<symbol, Record<number, GesturesObserver[]> | undefined>;
  let map = host[GESTURE_OBSERVERS_SYMBOL];
  if (!map && create) {
    map = Object.create(null) as Record<number, GesturesObserver[]>;
    host[GESTURE_OBSERVERS_SYMBOL] = map;
  }
  return map;
}

export class GesturesObserver implements GesturesObserverDefinition {
  private _callback: ((args: GestureEventData) => void) | null;
  private _target: View | null;
  private _context: any;

  public type!: GestureTypes;

  constructor(target: View, callback: (args: GestureEventData) => void, context?: any) {
    this._target = target;
    this._callback = callback;
    this._context = context;
  }

  public get callback(): (args: GestureEventData) => void {
    return this._callback as (args: GestureEventData) => void;
  }

  public get target(): View {
    return this._target as View;
  }

  public get context(): any {
    return this._context;
  }

  public observe(type: GestureTypes): void {
    if (!this._target) {
      return;
    }
    this.type = type;
    const map = getGestureObserverMap(this._target, true);
    for (const bit of SINGLE_GESTURE_BITS) {
      if ((type & bit) !== 0) {
        let list = map[bit];
        if (!list) {
          list = [];
          map[bit] = list;
        }
        if (!list.includes(this)) {
          list.push(this);
        }
      }
    }
    if ((type & GestureTypes.tap) !== 0) {
      syncAndroidTapListener(this._target);
    }
  }

  public androidOnTouchEvent(_motionEvent: any): void {
    // Headless no-op; native Android touch dispatch bridges here when present.
  }

  public disconnect(): void {
    const target = this._target;
    if (target) {
      const map = getGestureObserverMap(target, false);
      if (map) {
        for (const key of Object.keys(map)) {
          const numKey = Number(key);
          const list = map[numKey];
          if (!list) {
            continue;
          }
          const idx = list.indexOf(this);
          if (idx !== -1) {
            list.splice(idx, 1);
          }
          if (list.length === 0) {
            delete map[numKey];
          }
        }
      }
      syncAndroidTapListener(target);
    }
    this._target = null;
    this._callback = null;
    this._context = null;
  }
}

export { GesturesObserver as GesturesObserverBase };

/**
 * Creates a `GesturesObserver` and begins observing `type` on `target`.
 */
export function observe(
  target: View,
  type: GestureTypes,
  callback: (args: GestureEventData) => void,
  context?: any,
): GesturesObserver {
  const observer = new GesturesObserver(target, callback, context);
  observer.observe(type);
  return observer;
}

let viewGestureSupportInstalled = false;

/**
 * Idempotently wires `getGestureObservers`, `observe`, and gesture-aware
 * `addEventListener` / `removeEventListener` (including comma-separated event
 * lists like `'tap, doubleTap, longPress'` and `'loaded, tap, longPress'`)
 * onto `View.prototype` without modifying `packages/compat/src/view.ts`.
 */
export function ensureViewGestureSupport(): void {
  if (viewGestureSupportInstalled) {
    return;
  }
  viewGestureSupportInstalled = true;

  const proto = View.prototype as unknown as Record<string, unknown>;

  if (typeof proto['getGestureObservers'] !== 'function') {
    proto['getGestureObservers'] = function getGestureObservers(
      this: View,
      type: GestureTypes,
    ): Array<GesturesObserver> | undefined {
      const map = getGestureObserverMap(this, false);
      return map ? map[type] : undefined;
    };
  }

  if (typeof proto['observe'] !== 'function') {
    proto['observe'] = function observeOnView(
      this: View,
      type: GestureTypes,
      callback: (args: GestureEventData) => void,
      thisArg?: any,
    ): void {
      for (const bit of SINGLE_GESTURE_BITS) {
        if ((type & bit) !== 0) {
          observe(this, bit, callback, thisArg);
          const eventName = toString(bit);
          if (eventName) {
            Observable.prototype.addEventListener.call(
              this,
              eventName,
              callback as unknown as EventHandler<EventData>,
              thisArg,
            );
          }
        }
      }
    };
  }

  const baseInitNativeView = proto['initNativeView'] as ((this: View) => void) | undefined;
  proto['initNativeView'] = markSabBuiltin(function viewGestureInitNativeView(this: View): void {
    if (typeof baseInitNativeView === 'function') {
      baseInitNativeView.call(this);
    }
    syncAndroidTapListener(this);
  });

  const baseSyncSabOwnProps = proto['_syncSabOwnProps'] as
    | ((this: View, session: StandardSabSession, nodeId: number) => void)
    | undefined;
  proto['_syncSabOwnProps'] = function viewGestureSyncSabOwnProps(
    this: View,
    session: StandardSabSession,
    nodeId: number,
  ): void {
    if (typeof baseSyncSabOwnProps === 'function') {
      baseSyncSabOwnProps.call(this, session, nodeId);
    }
    const host = this as unknown as Record<symbol, unknown>;
    host[SAB_TAP_ENABLED_SYMBOL] = false;
    syncAndroidTapListener(this);
  };

  const baseOnSabUiEvent = proto['_onSabUiEvent'] as
    | ((this: View, eventName: string, value?: string) => void)
    | undefined;
  proto['_onSabUiEvent'] = function viewGestureOnSabUiEvent(
    this: View,
    eventName: string,
    value?: string,
  ): void {
    if (eventName === 'tap' && this.typeName !== 'Button') {
      this.notify({
        eventName: 'tap',
        object: this,
        view: this,
        type: GestureTypes.tap,
        android: this._nativeView,
        ios: undefined,
      } as GestureEventData);
      return;
    }
    if (typeof baseOnSabUiEvent === 'function') {
      baseOnSabUiEvent.call(this, eventName, value);
    }
  };

  const baseDisposeNativeView = proto['disposeNativeView'] as ((this: View) => void) | undefined;
  proto['disposeNativeView'] = function viewGestureDisposeNativeView(this: View): void {
    const host = this as unknown as Record<symbol, unknown>;
    if (host[ANDROID_TAP_ACTIVE_SYMBOL] === true || host[ANDROID_TAP_LISTENER_SYMBOL]) {
      const native = this._nativeView as { setOnClickListener?: (l: unknown) => void } | undefined;
      native?.setOnClickListener?.(null);
      host[ANDROID_TAP_LISTENER_SYMBOL] = undefined;
      host[ANDROID_TAP_ACTIVE_SYMBOL] = false;
    }
    host[SAB_TAP_ENABLED_SYMBOL] = false;
    if (typeof baseDisposeNativeView === 'function') {
      baseDisposeNativeView.call(this);
    }
  };

  const baseAddEventListener = Observable.prototype.addEventListener;
  const baseRemoveEventListener = Observable.prototype.removeEventListener;

  proto['addEventListener'] = function viewAddEventListener(
    this: View,
    arg: string | GestureTypes,
    callback: EventHandler<any>,
    thisArg?: unknown,
    once?: boolean,
  ): void {
    if (typeof arg === 'number') {
      for (const bit of SINGLE_GESTURE_BITS) {
        if ((arg & bit) !== 0) {
          observe(this, bit, callback as (args: GestureEventData) => void, thisArg);
          const name = toString(bit);
          if (name) {
            baseAddEventListener.call(this, name, callback, thisArg, once);
          }
        }
      }
      return;
    }

    if (typeof arg !== 'string' || !arg) {
      baseAddEventListener.call(this, arg as string, callback, thisArg, once);
      return;
    }

    const parts = arg.includes(',') ? arg.split(',') : [arg];
    for (let i = 0; i < parts.length; i++) {
      const token = parts[i]!.trim();
      if (!token) {
        continue;
      }
      const gestureType = fromString(token);
      if (gestureType !== undefined) {
        observe(this, gestureType, callback as (args: GestureEventData) => void, thisArg);
      }
      baseAddEventListener.call(this, token, callback, thisArg, once);
    }
  };

  proto['removeEventListener'] = function viewRemoveEventListener(
    this: View,
    arg: string | GestureTypes,
    callback?: EventHandler<any>,
    thisArg?: unknown,
  ): void {
    const disconnectMatching = (gestureType: GestureTypes): void => {
      const map = getGestureObserverMap(this, false);
      const list = map?.[gestureType];
      if (!list || list.length === 0) {
        return;
      }
      const snapshot = list.slice();
      for (const obs of snapshot) {
        if (
          (!callback || obs.callback === callback) &&
          (thisArg === undefined || obs.context === thisArg)
        ) {
          obs.disconnect();
        }
      }
    };

    if (typeof arg === 'number') {
      for (const bit of SINGLE_GESTURE_BITS) {
        if ((arg & bit) !== 0) {
          disconnectMatching(bit);
          const name = toString(bit);
          if (name) {
            baseRemoveEventListener.call(this, name, callback, thisArg);
          }
        }
      }
      return;
    }

    if (typeof arg !== 'string') {
      baseRemoveEventListener.call(this, arg as string, callback, thisArg);
      return;
    }

    const parts = arg.includes(',') ? arg.split(',') : [arg];
    for (let i = 0; i < parts.length; i++) {
      const token = parts[i]!.trim();
      if (!token) {
        continue;
      }
      const gestureType = fromString(token);
      if (gestureType !== undefined) {
        disconnectMatching(gestureType);
      }
      baseRemoveEventListener.call(this, token, callback, thisArg);
    }
  };
}

ensureViewGestureSupport();

declare module './view.js' {
  interface View {
    getGestureObservers(type: GestureTypes): Array<GesturesObserver> | undefined;
    observe(
      type: GestureTypes,
      callback: (args: GestureEventData) => void,
      thisArg?: any,
    ): void;
  }
}
