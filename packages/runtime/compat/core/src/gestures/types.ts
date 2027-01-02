/**
 * `@nativescript/core/ui/gestures`-compatible enums, event data interfaces,
 * `toString`/`fromString` converters, and internal Android native bridge types.
 */

import type { EventData } from '../observable.js';
import type { View } from '../view.js';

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
  context: unknown;
  androidOnTouchEvent: (motionEvent: unknown) => void;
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

export const SINGLE_GESTURE_BITS: readonly GestureTypes[] = [
  GestureTypes.tap,
  GestureTypes.doubleTap,
  GestureTypes.pinch,
  GestureTypes.pan,
  GestureTypes.swipe,
  GestureTypes.rotation,
  GestureTypes.longPress,
  GestureTypes.touch,
];

export const TOUCH_GESTURE_BITS =
  GestureTypes.pan |
  GestureTypes.swipe |
  GestureTypes.doubleTap |
  GestureTypes.longPress |
  GestureTypes.touch;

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

export type GestureObserverReadMap = Record<number, readonly unknown[]>;

export function hasGestureObserver(
  map: GestureObserverReadMap | undefined,
  bit: GestureTypes,
): boolean {
  return Boolean(map && map[bit] && map[bit]!.length > 0);
}

/** @internal Structural shape of an Android `MotionEvent`. */
export interface AndroidMotionEventLike {
  getActionMasked?: () => number;
  getAction?: () => number;
  getRawX?: () => number;
  getRawY?: () => number;
  getX?: (pointerIndex?: number) => number;
  getY?: (pointerIndex?: number) => number;
  getPointerCount?: () => number;
  getActionIndex?: () => number;
  setAction?: (action: number) => void;
  recycle?: () => void;
}

/** @internal Structural shape of an Android `ViewParent` / scrollable ancestor. */
export interface AndroidViewParentLike {
  requestDisallowInterceptTouchEvent?: (disallow: boolean) => void;
  canScrollVertically?: (direction: number) => boolean;
  getParent?: () => AndroidViewParentLike | null | undefined;
}

/** @internal Structural shape of Android `Resources` / `DisplayMetrics`. */
export interface AndroidResourcesLike {
  getDisplayMetrics?: () => { density?: number } | null | undefined;
}

/** @internal Structural shape of an Android `android.view.View`. */
export interface AndroidNativeViewLike {
  setOnClickListener?: (listener: unknown) => void;
  setOnTouchListener?: (listener: unknown) => void;
  setClickable?: (clickable: boolean) => void;
  onTouchEvent?: (motionEvent: AndroidMotionEventLike) => boolean;
  getParent?: () => AndroidViewParentLike | null | undefined;
  getResources?: () => AndroidResourcesLike | null | undefined;
}

/** @internal Structural shape of an Android `OnTouchListener` / `OnClickListener` constructor. */
export interface AndroidOnTouchListenerCtor {
  new (impl: {
    onTouch(
      nativeV: AndroidNativeViewLike | null | undefined,
      motionEvent: AndroidMotionEventLike | null | undefined,
    ): boolean;
  }): unknown;
}

export interface AndroidOnClickListenerCtor {
  new (impl: { onClick(): void }): unknown;
}

/** @internal Structural shape of global Android runtime bindings (`globalThis.android`). */
export interface AndroidGlobalsLike {
  android?: {
    view?: {
      View?: {
        OnTouchListener?: AndroidOnTouchListenerCtor;
        OnClickListener?: AndroidOnClickListenerCtor;
      };
      MotionEvent?: {
        obtain?: (other: AndroidMotionEventLike) => AndroidMotionEventLike;
      };
    };
    content?: {
      res?: {
        Resources?: {
          getSystem?: () => AndroidResourcesLike | null | undefined;
        };
      };
    };
  };
}

export function getAndroidGlobals(): AndroidGlobalsLike {
  return globalThis as AndroidGlobalsLike;
}
