/**
 * `GesturesObserver`, `observe`, and per-`View` observer map storage.
 */

import type { View } from '../view.js';
import { syncAndroidGestureListeners } from './android-sync.js';
import {
  GestureTypes,
  SINGLE_GESTURE_BITS,
  TOUCH_GESTURE_BITS,
  type GestureEventData,
  type GesturesObserverDefinition,
} from './types.js';

const viewObserverMaps = new WeakMap<View, Record<number, GesturesObserver[]>>();

export function getGestureObserverMap(
  target: View,
  create: true,
): Record<number, GesturesObserver[]>;
export function getGestureObserverMap(
  target: View,
  create?: false,
): Record<number, GesturesObserver[]> | undefined;
export function getGestureObserverMap(
  target: View,
  create = false,
): Record<number, GesturesObserver[]> | undefined {
  let map = viewObserverMaps.get(target);
  if (!map && create) {
    map = Object.create(null) as Record<number, GesturesObserver[]>;
    viewObserverMaps.set(target, map);
  }
  return map;
}

const readViewObserverMap = (view: View): Record<number, GesturesObserver[]> | undefined =>
  getGestureObserverMap(view, false);

export function syncViewAndroidGestures(target: View): void {
  syncAndroidGestureListeners(target, readViewObserverMap);
}

export class GesturesObserver implements GesturesObserverDefinition {
  private _callback: ((args: GestureEventData) => void) | null;
  private _target: View | null;
  private _context: unknown;

  public type!: GestureTypes;

  constructor(target: View, callback: (args: GestureEventData) => void, context?: unknown) {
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

  public get context(): unknown {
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
    if ((type & (GestureTypes.tap | TOUCH_GESTURE_BITS)) !== 0) {
      syncViewAndroidGestures(this._target);
    }
  }

  public androidOnTouchEvent(_motionEvent: unknown): void {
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
      syncViewAndroidGestures(target);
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
  context?: unknown,
): GesturesObserver {
  const observer = new GesturesObserver(target, callback, context);
  observer.observe(type);
  return observer;
}
