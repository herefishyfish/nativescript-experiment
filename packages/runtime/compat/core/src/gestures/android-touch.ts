/**
 * Unified Android `OnTouchListener` gesture recognizer (pan, swipe, tap, doubleTap,
 * longPress, touch) with pointer conversion and native touch forwarding.
 */

import type { View } from '../view.js';
import {
  GestureStateTypes,
  GestureTypes,
  SwipeDirection,
  getAndroidGlobals,
  hasGestureObserver,
  type AndroidMotionEventLike,
  type AndroidNativeViewLike,
  type AndroidOnTouchListenerCtor,
  type GestureEventDataWithState,
  type GestureObserverReadMap,
  type PanGestureEventData,
  type Pointer,
  type SwipeGestureEventData,
  type TapGestureEventData,
  type TouchGestureEventData,
} from './types.js';

const ANDROID_MOTION_ACTION_DOWN = 0;
const ANDROID_MOTION_ACTION_UP = 1;
const ANDROID_MOTION_ACTION_MOVE = 2;
const ANDROID_MOTION_ACTION_CANCEL = 3;

const TOUCH_SLOP_DIP = 8;
const SWIPE_MIN_DIP = 32;
const SWIPE_MAX_MS = 600;
const DOUBLE_TAP_MAX_MS = 300;
const LONG_PRESS_MS = 500;

function getAndroidDisplayDensity(nativeView: AndroidNativeViewLike | undefined): number {
  try {
    const d = nativeView?.getResources?.()?.getDisplayMetrics?.()?.density;
    if (typeof d === 'number' && Number.isFinite(d) && d > 0) {
      return d;
    }
  } catch {
    // fallback below
  }
  try {
    const d = getAndroidGlobals().android?.content?.res?.Resources
      ?.getSystem?.()
      ?.getDisplayMetrics?.()?.density;
    if (typeof d === 'number' && Number.isFinite(d) && d > 0) {
      return d;
    }
  } catch {
    // fallback below
  }
  return 1;
}

function createAndroidTouchPointer(
  motionEvent: AndroidMotionEventLike,
  pointerIndex: number,
  density: number,
): Pointer {
  const getXPx = (): number => {
    try {
      return typeof motionEvent.getX === 'function' ? Number(motionEvent.getX(pointerIndex)) : 0;
    } catch {
      return typeof motionEvent.getX === 'function' ? Number(motionEvent.getX()) : 0;
    }
  };
  const getYPx = (): number => {
    try {
      return typeof motionEvent.getY === 'function' ? Number(motionEvent.getY(pointerIndex)) : 0;
    } catch {
      return typeof motionEvent.getY === 'function' ? Number(motionEvent.getY()) : 0;
    }
  };
  return {
    android: motionEvent,
    ios: undefined,
    getX: () => getXPx() / density,
    getY: () => getYPx() / density,
    getXPixels: getXPx,
    getXDIP: () => getXPx() / density,
    getYPixels: getYPx,
    getYDIP: () => getYPx() / density,
  };
}

function buildTouchEventData(
  target: View,
  motionEvent: AndroidMotionEventLike,
  action: 'down' | 'move' | 'up' | 'cancel',
  density: number,
): TouchGestureEventData {
  const rawX = typeof motionEvent.getX === 'function' ? Number(motionEvent.getX()) : 0;
  const rawY = typeof motionEvent.getY === 'function' ? Number(motionEvent.getY()) : 0;
  const pointerCount =
    typeof motionEvent.getPointerCount === 'function'
      ? Math.max(1, Number(motionEvent.getPointerCount()))
      : 1;
  const actionIndex =
    typeof motionEvent.getActionIndex === 'function' ? Number(motionEvent.getActionIndex()) : 0;
  return {
    eventName: 'touch',
    object: target,
    view: target,
    type: GestureTypes.touch,
    action,
    android: motionEvent,
    ios: undefined,
    getPointerCount: () => pointerCount,
    getX: () => rawX / density,
    getY: () => rawY / density,
    getActivePointers: () => [
      createAndroidTouchPointer(motionEvent, Math.min(actionIndex, pointerCount - 1), density),
    ],
    getAllPointers: () => {
      const all: Pointer[] = [];
      for (let i = 0; i < pointerCount; i++) {
        all.push(createAndroidTouchPointer(motionEvent, i, density));
      }
      return all;
    },
  };
}

function canAncestorScrollVertically(
  viewObj: AndroidNativeViewLike | undefined,
  direction: number,
): boolean {
  try {
    let cursor = viewObj?.getParent?.();
    for (let depth = 0; depth < 4 && cursor; depth++) {
      if (
        typeof cursor.canScrollVertically === 'function' &&
        cursor.canScrollVertically(direction)
      ) {
        return true;
      }
      cursor = cursor.getParent?.();
    }
  } catch {
    // ignore
  }
  return false;
}

export interface AndroidTouchListenerHandle {
  readonly listener: unknown;
  readonly cleanup: () => void;
}

export function createAndroidTouchListener(
  target: View,
  native: AndroidNativeViewLike,
  OnTouchListener: AndroidOnTouchListenerCtor,
  getObserverMap: (view: View) => GestureObserverReadMap | undefined,
): AndroidTouchListenerHandle {
  let downRawX = 0;
  let downRawY = 0;
  let startX = 0;
  let startY = 0;
  let downTime = 0;
  let panning = false;
  let longPressFired = false;
  let longPressTimer: ReturnType<typeof setTimeout> | null = null;
  let lastTapTime = 0;
  let lastTapRawX = 0;
  let lastTapRawY = 0;
  let lastDeltaX = 0;
  let lastDeltaY = 0;
  let inNativeTouch = false;
  let nativeTouchActive = false;
  let disallowedIntercept = false;
  let cachedDensity = 0;

  const forwardNativeTouch = (
    viewObj: AndroidNativeViewLike | undefined,
    ev: AndroidMotionEventLike,
  ): void => {
    if (inNativeTouch || !viewObj || typeof viewObj.onTouchEvent !== 'function') {
      return;
    }
    inNativeTouch = true;
    try {
      viewObj.onTouchEvent(ev);
    } catch {
      // ignore
    } finally {
      inNativeTouch = false;
    }
  };

  const cancelNativeTouch = (
    viewObj: AndroidNativeViewLike | undefined,
    sourceEv: AndroidMotionEventLike,
  ): void => {
    if (!nativeTouchActive) {
      return;
    }
    nativeTouchActive = false;
    if (!viewObj || typeof viewObj.onTouchEvent !== 'function') {
      return;
    }
    const MotionEvent = getAndroidGlobals().android?.view?.MotionEvent;
    if (typeof MotionEvent?.obtain === 'function' && sourceEv) {
      let cancelEv: AndroidMotionEventLike | null = null;
      try {
        cancelEv = MotionEvent.obtain(sourceEv);
        cancelEv.setAction?.(ANDROID_MOTION_ACTION_CANCEL);
        forwardNativeTouch(viewObj, cancelEv);
      } catch {
        // ignore
      } finally {
        try {
          cancelEv?.recycle?.();
        } catch {
          // ignore
        }
      }
    }
  };

  const clearLongPress = (): void => {
    if (longPressTimer !== null) {
      clearTimeout(longPressTimer);
      longPressTimer = null;
    }
  };

  const listener = new OnTouchListener({
    onTouch(nativeV, motionEvent): boolean {
      if (inNativeTouch) {
        return false;
      }
      const curMap = getObserverMap(target);
      if (!curMap || !motionEvent) {
        return false;
      }
      const viewTarget = nativeV ?? native;
      const action =
        typeof motionEvent.getActionMasked === 'function'
          ? Number(motionEvent.getActionMasked())
          : Number(motionEvent.getAction?.() ?? -1) & 0xff;
      if (cachedDensity <= 0) {
        cachedDensity = getAndroidDisplayDensity(viewTarget);
      }
      const density = cachedDensity;
      const rawX =
        typeof motionEvent.getRawX === 'function'
          ? Number(motionEvent.getRawX())
          : typeof motionEvent.getX === 'function'
            ? Number(motionEvent.getX())
            : 0;
      const rawY =
        typeof motionEvent.getRawY === 'function'
          ? Number(motionEvent.getRawY())
          : typeof motionEvent.getY === 'function'
            ? Number(motionEvent.getY())
            : 0;
      const readLocalX = (): number =>
        (typeof motionEvent.getX === 'function' ? Number(motionEvent.getX()) : rawX) / density;
      const readLocalY = (): number =>
        (typeof motionEvent.getY === 'function' ? Number(motionEvent.getY()) : rawY) / density;
      const now = Date.now();

      const wantsPan = hasGestureObserver(curMap, GestureTypes.pan);
      const wantsSwipe = hasGestureObserver(curMap, GestureTypes.swipe);
      const wantsTap = hasGestureObserver(curMap, GestureTypes.tap);
      const wantsDoubleTap = hasGestureObserver(curMap, GestureTypes.doubleTap);
      const wantsLongPress = hasGestureObserver(curMap, GestureTypes.longPress);
      const wantsTouch = hasGestureObserver(curMap, GestureTypes.touch);

      if (action === ANDROID_MOTION_ACTION_DOWN) {
        downRawX = rawX;
        downRawY = rawY;
        startX = readLocalX();
        startY = readLocalY();
        downTime = now;
        panning = false;
        disallowedIntercept = false;
        longPressFired = false;
        lastDeltaX = 0;
        lastDeltaY = 0;
        nativeTouchActive = false;
        clearLongPress();

        // Forward DOWN to native onTouchEvent when core does not own `tap` so
        // native click listeners (e.g. MasonKit's `addEventListener('click')`) still work.
        if (!wantsTap && typeof viewTarget?.onTouchEvent === 'function') {
          nativeTouchActive = true;
          forwardNativeTouch(viewTarget, motionEvent);
        }

        if (wantsLongPress) {
          longPressTimer = setTimeout(() => {
            longPressTimer = null;
            if (!panning) {
              longPressFired = true;
              cancelNativeTouch(viewTarget, motionEvent);
              target.notify<GestureEventDataWithState>({
                eventName: 'longPress',
                object: target,
                view: target,
                type: GestureTypes.longPress,
                state: GestureStateTypes.began,
                android: motionEvent,
                ios: undefined,
              });
            }
          }, LONG_PRESS_MS);
        }

        if (wantsTouch) {
          target.notify(buildTouchEventData(target, motionEvent, 'down', density));
        }
        return true;
      }

      const deltaX = (rawX - downRawX) / density;
      const deltaY = (rawY - downRawY) / density;
      const dist = Math.hypot(deltaX, deltaY);

      if (action === ANDROID_MOTION_ACTION_MOVE) {
        if (dist > TOUCH_SLOP_DIP) {
          clearLongPress();
          cancelNativeTouch(viewTarget, motionEvent);
          if (wantsPan) {
            if (!panning) {
              panning = true;
              const isVerticalDrag = Math.abs(deltaY) > Math.abs(deltaX) * 1.15;
              const parentHandlesVerticalScroll =
                isVerticalDrag && canAncestorScrollVertically(viewTarget, deltaY > 0 ? -1 : 1);
              if (!parentHandlesVerticalScroll) {
                try {
                  viewTarget?.getParent?.()?.requestDisallowInterceptTouchEvent?.(true);
                  disallowedIntercept = true;
                } catch {
                  // ignore
                }
              }
              target.notify<PanGestureEventData>({
                eventName: 'pan',
                object: target,
                view: target,
                type: GestureTypes.pan,
                state: GestureStateTypes.began,
                startX,
                startY,
                deltaX: 0,
                deltaY: 0,
                android: motionEvent,
                ios: undefined,
              });
            }
            lastDeltaX = deltaX;
            lastDeltaY = deltaY;
            target.notify<PanGestureEventData>({
              eventName: 'pan',
              object: target,
              view: target,
              type: GestureTypes.pan,
              state: GestureStateTypes.changed,
              startX,
              startY,
              deltaX,
              deltaY,
              android: motionEvent,
              ios: undefined,
            });
          }
        }
        if (wantsTouch) {
          target.notify(buildTouchEventData(target, motionEvent, 'move', density));
        }
        return true;
      }

      if (action === ANDROID_MOTION_ACTION_UP) {
        clearLongPress();
        if (panning) {
          panning = false;
          cancelNativeTouch(viewTarget, motionEvent);
          if (disallowedIntercept) {
            disallowedIntercept = false;
            try {
              viewTarget?.getParent?.()?.requestDisallowInterceptTouchEvent?.(false);
            } catch {
              // ignore
            }
          }
          target.notify<PanGestureEventData>({
            eventName: 'pan',
            object: target,
            view: target,
            type: GestureTypes.pan,
            state: GestureStateTypes.ended,
            startX,
            startY,
            deltaX: Number.isFinite(deltaX) ? deltaX : lastDeltaX,
            deltaY: Number.isFinite(deltaY) ? deltaY : lastDeltaY,
            android: motionEvent,
            ios: undefined,
          });
        } else if (wantsSwipe && dist >= SWIPE_MIN_DIP && now - downTime <= SWIPE_MAX_MS) {
          cancelNativeTouch(viewTarget, motionEvent);
          const direction =
            Math.abs(deltaX) >= Math.abs(deltaY)
              ? deltaX >= 0
                ? SwipeDirection.right
                : SwipeDirection.left
              : deltaY >= 0
                ? SwipeDirection.down
                : SwipeDirection.up;
          target.notify<SwipeGestureEventData>({
            eventName: 'swipe',
            object: target,
            view: target,
            type: GestureTypes.swipe,
            direction,
            android: motionEvent,
            ios: undefined,
          });
        } else if (longPressFired) {
          cancelNativeTouch(viewTarget, motionEvent);
          target.notify<GestureEventDataWithState>({
            eventName: 'longPress',
            object: target,
            view: target,
            type: GestureTypes.longPress,
            state: GestureStateTypes.ended,
            android: motionEvent,
            ios: undefined,
          });
        } else if (dist <= TOUCH_SLOP_DIP) {
          const isDouble =
            wantsDoubleTap &&
            lastTapTime > 0 &&
            now - lastTapTime <= DOUBLE_TAP_MAX_MS &&
            Math.hypot(rawX - lastTapRawX, rawY - lastTapRawY) / density <= 24;
          if (isDouble) {
            cancelNativeTouch(viewTarget, motionEvent);
            lastTapTime = 0;
            const upX = readLocalX();
            const upY = readLocalY();
            target.notify<TapGestureEventData>({
              eventName: 'doubleTap',
              object: target,
              view: target,
              type: GestureTypes.doubleTap,
              android: motionEvent,
              ios: undefined,
              getPointerCount: () => 1,
              getX: () => upX,
              getY: () => upY,
            });
          } else {
            lastTapTime = now;
            lastTapRawX = rawX;
            lastTapRawY = rawY;
            if (wantsTap) {
              nativeTouchActive = false;
              const upX = readLocalX();
              const upY = readLocalY();
              target.notify<TapGestureEventData>({
                eventName: 'tap',
                object: target,
                view: target,
                type: GestureTypes.tap,
                android: motionEvent,
                ios: undefined,
                getPointerCount: () => 1,
                getX: () => upX,
                getY: () => upY,
              });
            } else if (nativeTouchActive) {
              nativeTouchActive = false;
              forwardNativeTouch(viewTarget, motionEvent);
            }
          }
        } else {
          cancelNativeTouch(viewTarget, motionEvent);
        }
        if (wantsTouch) {
          target.notify(buildTouchEventData(target, motionEvent, 'up', density));
        }
        return true;
      }

      if (action === ANDROID_MOTION_ACTION_CANCEL) {
        clearLongPress();
        if (panning) {
          panning = false;
          nativeTouchActive = false;
          if (disallowedIntercept) {
            disallowedIntercept = false;
            try {
              viewTarget?.getParent?.()?.requestDisallowInterceptTouchEvent?.(false);
            } catch {
              // ignore
            }
          }
          target.notify<PanGestureEventData>({
            eventName: 'pan',
            object: target,
            view: target,
            type: GestureTypes.pan,
            state: GestureStateTypes.cancelled,
            startX,
            startY,
            deltaX: Number.isFinite(deltaX) ? deltaX : lastDeltaX,
            deltaY: Number.isFinite(deltaY) ? deltaY : lastDeltaY,
            android: motionEvent,
            ios: undefined,
          });
        } else if (nativeTouchActive) {
          nativeTouchActive = false;
          forwardNativeTouch(viewTarget, motionEvent);
        }
        if (wantsTouch) {
          target.notify(buildTouchEventData(target, motionEvent, 'cancel', density));
        }
        return false;
      }

      return false;
    },
  });

  return { listener, cleanup: clearLongPress };
}
