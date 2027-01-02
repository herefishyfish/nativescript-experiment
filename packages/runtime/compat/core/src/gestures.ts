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
const ANDROID_TOUCH_LISTENER_SYMBOL = Symbol('ns:androidTouchListener');
const ANDROID_TOUCH_ACTIVE_SYMBOL = Symbol('ns:androidTouchActive');
const ANDROID_TOUCH_CLEANUP_SYMBOL = Symbol('ns:androidTouchCleanup');
const SAB_TAP_ENABLED_SYMBOL = Symbol('ns:sabTapEnabled');

const ANDROID_MOTION_ACTION_DOWN = 0;
const ANDROID_MOTION_ACTION_UP = 1;
const ANDROID_MOTION_ACTION_MOVE = 2;
const ANDROID_MOTION_ACTION_CANCEL = 3;

const TOUCH_GESTURE_BITS =
  GestureTypes.pan |
  GestureTypes.swipe |
  GestureTypes.doubleTap |
  GestureTypes.longPress |
  GestureTypes.touch;

function hasGestureObserver(map: Record<number, GesturesObserver[]> | undefined, bit: GestureTypes): boolean {
  return Boolean(map && map[bit] && map[bit]!.length > 0);
}

function getAndroidDisplayDensity(nativeView: any): number {
  try {
    const d = nativeView?.getResources?.()?.getDisplayMetrics?.()?.density;
    if (typeof d === 'number' && Number.isFinite(d) && d > 0) {
      return d;
    }
  } catch {
    // fallback below
  }
  try {
    const d = (globalThis as Record<string, any>).android?.content?.res?.Resources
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

function createAndroidTouchPointer(motionEvent: any, pointerIndex: number, density: number): Pointer {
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
  motionEvent: any,
  action: 'down' | 'move' | 'up' | 'cancel',
  density: number,
): TouchGestureEventData {
  const rawX = typeof motionEvent.getX === 'function' ? Number(motionEvent.getX()) : 0;
  const rawY = typeof motionEvent.getY === 'function' ? Number(motionEvent.getY()) : 0;
  const pointerCount =
    typeof motionEvent.getPointerCount === 'function' ? Math.max(1, Number(motionEvent.getPointerCount())) : 1;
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
    getActivePointers: () => [createAndroidTouchPointer(motionEvent, Math.min(actionIndex, pointerCount - 1), density)],
    getAllPointers: () => {
      const all: Pointer[] = [];
      for (let i = 0; i < pointerCount; i++) {
        all.push(createAndroidTouchPointer(motionEvent, i, density));
      }
      return all;
    },
  };
}

function syncAndroidGestureListeners(target: View): void {
  if (target.kernelHost !== null) {
    return;
  }
  const host = target as unknown as Record<symbol, unknown>;
  const map = getGestureObserverMap(target, false);
  const hasTap = hasGestureObserver(map, GestureTypes.tap);
  const hasTouchGestures =
    hasGestureObserver(map, GestureTypes.pan) ||
    hasGestureObserver(map, GestureTypes.swipe) ||
    hasGestureObserver(map, GestureTypes.doubleTap) ||
    hasGestureObserver(map, GestureTypes.longPress) ||
    hasGestureObserver(map, GestureTypes.touch);

  // Pure-SAB fast path when only tap is observed on non-Button views
  if (
    !hasTouchGestures &&
    target.typeName !== 'Button' &&
    target._sabNodeId !== 0 &&
    target._sabSession !== null &&
    !target._sabHosted
  ) {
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

  const isMasonAdapterView =
    (target as unknown as { isMasonV2?: boolean }).isMasonV2 === true &&
    target._sabNodeId === 0;

  // Adapter-backed Mason v2 views (e.g. Android NsMasonBatchAndroid) handle tap-only
  // views via MasonBatchExecutor EVENT_TAP with zero V8 proxy overhead. Avoid
  // materializing nativeViewProtected or installing a duplicate OnClickListener here.
  if (isMasonAdapterView && !hasTouchGestures) {
    if (host[ANDROID_TOUCH_ACTIVE_SYMBOL] === true) {
      (host[ANDROID_TOUCH_CLEANUP_SYMBOL] as (() => void) | undefined)?.();
      host[ANDROID_TOUCH_CLEANUP_SYMBOL] = undefined;
      const existingNative = target._nativeView as
        | { setOnTouchListener?: (l: unknown) => void }
        | undefined;
      existingNative?.setOnTouchListener?.(null);
      host[ANDROID_TOUCH_LISTENER_SYMBOL] = undefined;
      host[ANDROID_TOUCH_ACTIVE_SYMBOL] = false;
      (target as unknown as { _onMasonCssStateChanged?: () => void })._onMasonCssStateChanged?.();
    }
    return;
  }

  // If upgrading from SAB tap-only to unified OnTouchListener (e.g. tap + pan on same view),
  // disable SAB click listener so tap does not double-fire alongside OnTouchListener.
  if (
    hasTouchGestures &&
    host[SAB_TAP_ENABLED_SYMBOL] === true &&
    target._sabNodeId !== 0 &&
    target._sabSession !== null
  ) {
    host[SAB_TAP_ENABLED_SYMBOL] = false;
    target._sabSession.setWidgetProp(
      target._sabNodeId,
      target._standardSabOpcode || StandardSabOpcode.CONTENT_VIEW,
      StandardWidgetProp.TAP_ENABLED,
      0,
    );
  }

  const canMaterializeLazy =
    (target._sabNodeId !== 0 && target._sabSession !== null) ||
    (isMasonAdapterView && target._hasNativeView === true);

  const native = (target._nativeView ??
    (hasTouchGestures && canMaterializeLazy ? target.nativeViewProtected : undefined)) as
    | {
        setOnClickListener?: (l: unknown) => void;
        setOnTouchListener?: (l: unknown) => void;
        setClickable?: (v: boolean) => void;
        getParent?: () => { requestDisallowInterceptTouchEvent?: (b: boolean) => void } | null;
      }
    | undefined;
  if (!native) {
    return;
  }
  const g = globalThis as Record<string, any>;
  const AndroidView = g.android?.view?.View;
  const OnTouchListener = AndroidView?.OnTouchListener;
  const OnClickListener = AndroidView?.OnClickListener;

  // 1. Unified OnTouchListener path when pan/swipe/doubleTap/longPress/touch is observed
  if (hasTouchGestures && typeof native.setOnTouchListener === 'function' && typeof OnTouchListener === 'function') {
    // Detach OnClickListener so tap doesn't double-fire after a pan/drag
    if (host[ANDROID_TAP_ACTIVE_SYMBOL] === true && typeof native.setOnClickListener === 'function') {
      native.setOnClickListener(null);
      host[ANDROID_TAP_ACTIVE_SYMBOL] = false;
    }

    if (host[ANDROID_TOUCH_ACTIVE_SYMBOL] !== true) {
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

      const canAncestorScrollVertically = (viewObj: any, direction: number): boolean => {
        try {
          let cursor = viewObj?.getParent?.();
          for (let depth = 0; depth < 4 && cursor; depth++) {
            if (typeof cursor.canScrollVertically === 'function' && cursor.canScrollVertically(direction)) {
              return true;
            }
            cursor = cursor.getParent?.();
          }
        } catch {
          // ignore
        }
        return false;
      };

      const forwardNativeTouch = (viewObj: any, ev: any): void => {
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

      const cancelNativeTouch = (viewObj: any, sourceEv: any): void => {
        if (!nativeTouchActive) {
          return;
        }
        nativeTouchActive = false;
        if (!viewObj || typeof viewObj.onTouchEvent !== 'function') {
          return;
        }
        const MotionEvent = g.android?.view?.MotionEvent;
        if (typeof MotionEvent?.obtain === 'function' && sourceEv) {
          let cancelEv: any = null;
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
      host[ANDROID_TOUCH_CLEANUP_SYMBOL] = clearLongPress;

      const touchSlopDip = 8;
      const swipeMinDip = 32;
      const swipeMaxMs = 600;
      const doubleTapMaxMs = 300;
      const longPressMs = 500;
      let cachedDensity = 0;

      const listener = new OnTouchListener({
        onTouch(nativeV: any, motionEvent: any): boolean {
          if (inNativeTouch) {
            return false;
          }
          const curMap = getGestureObserverMap(target, false);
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
                  target.notify({
                    eventName: 'longPress',
                    object: target,
                    view: target,
                    type: GestureTypes.longPress,
                    state: GestureStateTypes.began,
                    android: motionEvent,
                    ios: undefined,
                  } as GestureEventDataWithState);
                }
              }, longPressMs);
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
            if (dist > touchSlopDip) {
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
                  target.notify({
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
                  } as PanGestureEventData);
                }
                lastDeltaX = deltaX;
                lastDeltaY = deltaY;
                target.notify({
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
                } as PanGestureEventData);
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
              target.notify({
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
              } as PanGestureEventData);
            } else if (wantsSwipe && dist >= swipeMinDip && now - downTime <= swipeMaxMs) {
              cancelNativeTouch(viewTarget, motionEvent);
              const direction =
                Math.abs(deltaX) >= Math.abs(deltaY)
                  ? deltaX >= 0
                    ? SwipeDirection.right
                    : SwipeDirection.left
                  : deltaY >= 0
                    ? SwipeDirection.down
                    : SwipeDirection.up;
              target.notify({
                eventName: 'swipe',
                object: target,
                view: target,
                type: GestureTypes.swipe,
                direction,
                android: motionEvent,
                ios: undefined,
              } as SwipeGestureEventData);
            } else if (longPressFired) {
              cancelNativeTouch(viewTarget, motionEvent);
              target.notify({
                eventName: 'longPress',
                object: target,
                view: target,
                type: GestureTypes.longPress,
                state: GestureStateTypes.ended,
                android: motionEvent,
                ios: undefined,
              } as GestureEventDataWithState);
            } else if (dist <= touchSlopDip) {
              const isDouble =
                wantsDoubleTap &&
                lastTapTime > 0 &&
                now - lastTapTime <= doubleTapMaxMs &&
                Math.hypot(rawX - lastTapRawX, rawY - lastTapRawY) / density <= 24;
              if (isDouble) {
                cancelNativeTouch(viewTarget, motionEvent);
                lastTapTime = 0;
                const upX = readLocalX();
                const upY = readLocalY();
                target.notify({
                  eventName: 'doubleTap',
                  object: target,
                  view: target,
                  type: GestureTypes.doubleTap,
                  android: motionEvent,
                  ios: undefined,
                  getPointerCount: () => 1,
                  getX: () => upX,
                  getY: () => upY,
                } as TapGestureEventData);
              } else {
                lastTapTime = now;
                lastTapRawX = rawX;
                lastTapRawY = rawY;
                if (wantsTap) {
                  nativeTouchActive = false;
                  const upX = readLocalX();
                  const upY = readLocalY();
                  target.notify({
                    eventName: 'tap',
                    object: target,
                    view: target,
                    type: GestureTypes.tap,
                    android: motionEvent,
                    ios: undefined,
                    getPointerCount: () => 1,
                    getX: () => upX,
                    getY: () => upY,
                  } as TapGestureEventData);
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
              target.notify({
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
              } as PanGestureEventData);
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
      host[ANDROID_TOUCH_LISTENER_SYMBOL] = listener;
      host[ANDROID_TOUCH_ACTIVE_SYMBOL] = true;
      native.setOnTouchListener(listener);
      if (isMasonAdapterView) {
        (target as unknown as { _onMasonCssStateChanged?: () => void })._onMasonCssStateChanged?.();
      }
    }
    return;
  }

  // Clean up OnTouchListener when no touch gestures remain
  if (host[ANDROID_TOUCH_ACTIVE_SYMBOL] === true) {
    (host[ANDROID_TOUCH_CLEANUP_SYMBOL] as (() => void) | undefined)?.();
    host[ANDROID_TOUCH_CLEANUP_SYMBOL] = undefined;
    native.setOnTouchListener?.(null);
    host[ANDROID_TOUCH_LISTENER_SYMBOL] = undefined;
    host[ANDROID_TOUCH_ACTIVE_SYMBOL] = false;
  }

  // 2. Lightweight OnClickListener path for tap-only views (excluding Button)
  if (target.typeName === 'Button' || typeof native.setOnClickListener !== 'function') {
    return;
  }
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
    if ((type & (GestureTypes.tap | TOUCH_GESTURE_BITS)) !== 0) {
      syncAndroidGestureListeners(this._target);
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
      syncAndroidGestureListeners(target);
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
 * onto `View.prototype` without modifying `packages/runtime/compat/core/src/view.ts`.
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
    syncAndroidGestureListeners(this);
  });

  proto['_syncSabGestures'] = function viewGestureSyncSab(this: View): void {
    const host = this as unknown as Record<symbol, unknown>;
    if (host[SAB_TAP_ENABLED_SYMBOL] === true) {
      host[SAB_TAP_ENABLED_SYMBOL] = false;
    }
    if (host[GESTURE_OBSERVERS_SYMBOL] === undefined) {
      return;
    }
    syncAndroidGestureListeners(this);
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
    if (host[ANDROID_TOUCH_ACTIVE_SYMBOL] === true || host[ANDROID_TOUCH_LISTENER_SYMBOL]) {
      (host[ANDROID_TOUCH_CLEANUP_SYMBOL] as (() => void) | undefined)?.();
      host[ANDROID_TOUCH_CLEANUP_SYMBOL] = undefined;
      const native = this._nativeView as { setOnTouchListener?: (l: unknown) => void } | undefined;
      native?.setOnTouchListener?.(null);
      host[ANDROID_TOUCH_LISTENER_SYMBOL] = undefined;
      host[ANDROID_TOUCH_ACTIVE_SYMBOL] = false;
    }
    if (host[ANDROID_TAP_ACTIVE_SYMBOL] === true || host[ANDROID_TAP_LISTENER_SYMBOL]) {
      const native = this._nativeView as { setOnClickListener?: (l: unknown) => void } | undefined;
      native?.setOnClickListener?.(null);
      host[ANDROID_TAP_LISTENER_SYMBOL] = undefined;
      host[ANDROID_TAP_ACTIVE_SYMBOL] = false;
    }
    if (host[SAB_TAP_ENABLED_SYMBOL] === true) {
      host[SAB_TAP_ENABLED_SYMBOL] = false;
    }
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
