/**
 * Idempotent `View.prototype` gesture observer wiring (`getGestureObservers`, `observe`,
 * native/SAB lifecycle hooks, and gesture-aware `addEventListener`/`removeEventListener`).
 */

import { Observable, type EventData, type EventHandler } from '../observable.js';
import { markSabBuiltin } from '../sab-android.js';
import { View } from '../view.js';
import { disposeAndroidGestureListeners, resetSabTapFlag } from './android-sync.js';
import {
  getGestureObserverMap,
  observe,
  syncViewAndroidGestures,
  type GesturesObserver,
} from './observer.js';
import {
  GestureTypes,
  SINGLE_GESTURE_BITS,
  fromString,
  toString,
  type GestureEventData,
} from './types.js';

let viewGestureSupportInstalled = false;

/**
 * Idempotently wires `getGestureObservers`, `observe`, and gesture-aware
 * `addEventListener` / `removeEventListener` (including comma-separated event
 * lists like `'tap, doubleTap, longPress'` and `'loaded, tap, longPress'`)
 * onto `View.prototype` without modifying `packages/runtime/compat/core/src/view.ts`.
 */
export function ensureViewGestureSupport(): void {
  if (viewGestureSupportInstalled) {
    return;
  }
  viewGestureSupportInstalled = true;

  const proto = View.prototype;

  if (typeof proto.getGestureObservers !== 'function') {
    proto.getGestureObservers = function getGestureObservers(
      this: View,
      type: GestureTypes,
    ): Array<GesturesObserver> | undefined {
      const map = getGestureObserverMap(this, false);
      return map ? map[type] : undefined;
    };
  }

  if (typeof proto.observe !== 'function') {
    proto.observe = function observeOnView(
      this: View,
      type: GestureTypes,
      callback: (args: GestureEventData) => void,
      thisArg?: unknown,
    ): void {
      for (const bit of SINGLE_GESTURE_BITS) {
        if ((type & bit) !== 0) {
          observe(this, bit, callback, thisArg);
          const eventName = toString(bit);
          if (eventName) {
            Observable.prototype.addEventListener.call(
              this,
              eventName,
              callback as EventHandler<EventData>,
              thisArg,
            );
          }
        }
      }
    };
  }

  const baseInitNativeView = proto.initNativeView;
  proto.initNativeView = markSabBuiltin(function viewGestureInitNativeView(this: View): void {
    if (typeof baseInitNativeView === 'function') {
      baseInitNativeView.call(this);
    }
    syncViewAndroidGestures(this);
  });

  proto._syncSabGestures = function viewGestureSyncSab(this: View): void {
    resetSabTapFlag(this);
    if (getGestureObserverMap(this, false) === undefined) {
      return;
    }
    syncViewAndroidGestures(this);
  };

  const baseOnSabUiEvent = proto._onSabUiEvent;
  proto._onSabUiEvent = function viewGestureOnSabUiEvent(
    this: View,
    eventName: string,
    value?: string,
  ): void {
    if (eventName === 'tap' && this.typeName !== 'Button') {
      this.notify<GestureEventData>({
        eventName: 'tap',
        object: this,
        view: this,
        type: GestureTypes.tap,
        android: this._nativeView,
        ios: undefined,
      });
      return;
    }
    if (typeof baseOnSabUiEvent === 'function') {
      baseOnSabUiEvent.call(this, eventName, value);
    }
  };

  const baseDisposeNativeView = proto.disposeNativeView;
  proto.disposeNativeView = function viewGestureDisposeNativeView(this: View): void {
    disposeAndroidGestureListeners(this);
    if (typeof baseDisposeNativeView === 'function') {
      baseDisposeNativeView.call(this);
    }
  };

  const baseAddEventListener = Observable.prototype.addEventListener;
  const baseRemoveEventListener = Observable.prototype.removeEventListener;

  function viewAddEventListener(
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
  }

  function viewRemoveEventListener(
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
  }

  Reflect.set(proto, 'addEventListener', viewAddEventListener);
  Reflect.set(proto, 'removeEventListener', viewRemoveEventListener);
}
