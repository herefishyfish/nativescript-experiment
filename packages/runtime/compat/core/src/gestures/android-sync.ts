/**
 * Android native & SAB gesture listener synchronization and disposal for `View`.
 */

import { StandardSabOpcode, StandardWidgetProp } from '../sab-android.js';
import type { View } from '../view.js';
import { createAndroidTouchListener } from './android-touch.js';
import {
  GestureTypes,
  getAndroidGlobals,
  hasGestureObserver,
  type AndroidNativeViewLike,
  type GestureEventData,
  type GestureObserverReadMap,
} from './types.js';

interface AndroidGestureState {
  tapListener: unknown;
  tapActive: boolean;
  touchListener: unknown;
  touchActive: boolean;
  touchCleanup: (() => void) | undefined;
  sabTapEnabled: boolean;
}

interface MasonAwareView extends View {
  isMason?: boolean | undefined;
}

const androidGestureStates = new WeakMap<View, AndroidGestureState>();

function getOrCreateAndroidState(target: View): AndroidGestureState {
  let state = androidGestureStates.get(target);
  if (!state) {
    state = {
      tapListener: undefined,
      tapActive: false,
      touchListener: undefined,
      touchActive: false,
      touchCleanup: undefined,
      sabTapEnabled: false,
    };
    androidGestureStates.set(target, state);
  }
  return state;
}

export function resetSabTapFlag(target: View): void {
  const state = androidGestureStates.get(target);
  if (state && state.sabTapEnabled) {
    state.sabTapEnabled = false;
  }
}

export function disposeAndroidGestureListeners(target: View): void {
  const state = androidGestureStates.get(target);
  if (!state) {
    return;
  }
  if (state.touchActive || state.touchListener) {
    state.touchCleanup?.();
    state.touchCleanup = undefined;
    const native = target._nativeView as AndroidNativeViewLike | undefined;
    native?.setOnTouchListener?.(null);
    state.touchListener = undefined;
    state.touchActive = false;
  }
  if (state.tapActive || state.tapListener) {
    const native = target._nativeView as AndroidNativeViewLike | undefined;
    native?.setOnClickListener?.(null);
    state.tapListener = undefined;
    state.tapActive = false;
  }
  if (state.sabTapEnabled) {
    state.sabTapEnabled = false;
  }
}

export function syncAndroidGestureListeners(
  target: View,
  getObserverMap: (view: View) => GestureObserverReadMap | undefined,
): void {
  if (target.kernelHost !== null) {
    return;
  }
  const state = getOrCreateAndroidState(target);
  const map = getObserverMap(target);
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
    if (hasTap !== state.sabTapEnabled) {
      state.sabTapEnabled = hasTap;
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

  const masonView: MasonAwareView = target;
  const isMasonAdapterView = masonView.isMason === true && target._sabNodeId === 0;

  // Adapter-backed Mason views (e.g. Android NsMasonBatchAndroid) handle tap-only
  // views via MasonBatchExecutor EVENT_TAP with zero V8 proxy overhead. Avoid
  // materializing nativeViewProtected or installing a duplicate OnClickListener here.
  if (isMasonAdapterView && !hasTouchGestures) {
    if (state.touchActive) {
      state.touchCleanup?.();
      state.touchCleanup = undefined;
      const existingNative = target._nativeView as AndroidNativeViewLike | undefined;
      existingNative?.setOnTouchListener?.(null);
      state.touchListener = undefined;
      state.touchActive = false;
      if (typeof target._onCssStateChanged === 'function') {
        target._onCssStateChanged();
      } else {
        target._onMasonCssStateChanged?.();
      }
    }
    return;
  }

  // If upgrading from SAB tap-only to unified OnTouchListener (e.g. tap + pan on same view),
  // disable SAB click listener so tap does not double-fire alongside OnTouchListener.
  if (
    hasTouchGestures &&
    state.sabTapEnabled &&
    target._sabNodeId !== 0 &&
    target._sabSession !== null
  ) {
    state.sabTapEnabled = false;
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
    | AndroidNativeViewLike
    | undefined;
  if (!native) {
    return;
  }

  const AndroidView = getAndroidGlobals().android?.view?.View;
  const OnTouchListener = AndroidView?.OnTouchListener;
  const OnClickListener = AndroidView?.OnClickListener;

  // 1. Unified OnTouchListener path when pan/swipe/doubleTap/longPress/touch is observed
  if (
    hasTouchGestures &&
    typeof native.setOnTouchListener === 'function' &&
    typeof OnTouchListener === 'function'
  ) {
    // Detach OnClickListener so tap doesn't double-fire after a pan/drag
    if (state.tapActive && typeof native.setOnClickListener === 'function') {
      native.setOnClickListener(null);
      state.tapActive = false;
    }

    if (!state.touchActive) {
      const handle = createAndroidTouchListener(target, native, OnTouchListener, getObserverMap);
      state.touchCleanup = handle.cleanup;
      state.touchListener = handle.listener;
      state.touchActive = true;
      native.setOnTouchListener(handle.listener);
      if (isMasonAdapterView) {
        if (typeof target._onCssStateChanged === 'function') {
        target._onCssStateChanged();
      } else {
        target._onMasonCssStateChanged?.();
      }
      }
    }
    return;
  }

  // Clean up OnTouchListener when no touch gestures remain
  if (state.touchActive) {
    state.touchCleanup?.();
    state.touchCleanup = undefined;
    native.setOnTouchListener?.(null);
    state.touchListener = undefined;
    state.touchActive = false;
  }

  // 2. Lightweight OnClickListener path for tap-only views (excluding Button)
  if (target.typeName === 'Button' || typeof native.setOnClickListener !== 'function') {
    return;
  }
  if (typeof OnClickListener !== 'function') {
    return;
  }
  if (hasTap) {
    if (!state.tapActive) {
      if (!state.tapListener) {
        state.tapListener = new OnClickListener({
          onClick() {
            target.notify<GestureEventData>({
              eventName: 'tap',
              object: target,
              view: target,
              type: GestureTypes.tap,
              android: target._nativeView,
              ios: undefined,
            });
          },
        });
      }
      state.tapActive = true;
      // Note: Android View.setOnClickListener automatically marks the view clickable.
      native.setOnClickListener(state.tapListener);
    }
  } else if (state.tapActive) {
    native.setOnClickListener(null);
    native.setClickable?.(false);
    state.tapActive = false;
  }
}
