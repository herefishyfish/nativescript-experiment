/**
 * Page transition planning (`buildPageTransitionPlan`) and execution (`runPageTransition`).
 */

import {
  DEFAULT_ANIM_DURATION_MS,
  estimateSpringDurationMs,
  resolveCurveSpec,
  type AnimationCurveInput,
} from '../../animation-math.js';
import { AnimCurveKind, AnimKind, AnimTrackProp } from '../../sab-android.js';
import type { View, ViewBase } from '../../view.js';
import {
  FadeTransition,
  FlipTransition,
  ModalTransition,
  SlideTransition,
  type Transition,
} from './transitions.js';
import { finalizeTransitionTracks, makeCancelable, runTrackSet } from './track-runner.js';
import {
  DEFAULT_TRANSITION_VIEWPORT_H,
  DEFAULT_TRANSITION_VIEWPORT_W,
  type CancelableTransitionPromise,
  type RunPageTransitionOptions,
  type TransitionPlan,
  type TransitionPlanTrack,
} from './types.js';

function getPageViewport(
  fromPage: ViewBase | null | undefined,
  toPage: ViewBase | null | undefined,
  options?: RunPageTransitionOptions,
): { width: number; height: number } {
  if (
    typeof options?.width === 'number' &&
    options.width > 0 &&
    typeof options.height === 'number' &&
    options.height > 0
  ) {
    return { width: options.width, height: options.height };
  }
  for (const candidate of [toPage, fromPage]) {
    if (!candidate || !('getActualSize' in candidate)) continue;
    const size = (candidate as View).getActualSize();
    if (size.width > 0 && size.height > 0) {
      return size;
    }
  }
  return {
    width: options?.width ?? DEFAULT_TRANSITION_VIEWPORT_W,
    height: options?.height ?? DEFAULT_TRANSITION_VIEWPORT_H,
  };
}

export function buildPageTransitionPlan(
  fromPage: ViewBase | null | undefined,
  toPage: ViewBase | null | undefined,
  transition: Transition,
  isBack: boolean,
  options?: RunPageTransitionOptions,
): TransitionPlan {
  const { width, height } = getPageViewport(fromPage, toPage, options);
  const curve = resolveCurveSpec(transition.getCurve() as AnimationCurveInput | undefined);
  const rawDur = transition.getDuration();
  const durationMs =
    typeof rawDur === 'number' && Number.isFinite(rawDur)
      ? Math.max(0, rawDur)
      : curve.kind === AnimCurveKind.SPRING
        ? estimateSpringDurationMs(curve.p0, curve.p1, curve.p2, curve.p3)
        : DEFAULT_ANIM_DURATION_MS;

  const tracks: TransitionPlanTrack[] = [];
  const sign = isBack ? -1 : 1;

  if (transition instanceof FadeTransition) {
    if (toPage) {
      tracks.push({
        view: toPage,
        propName: 'opacity',
        trackProp: AnimTrackProp.OPACITY,
        from: 0,
        to: 1,
      });
    }
    if (fromPage) {
      tracks.push({
        view: fromPage,
        propName: 'opacity',
        trackProp: AnimTrackProp.OPACITY,
        from: 1,
        to: 0,
        resetAfter: 1,
      });
    }
  } else if (transition instanceof SlideTransition) {
    const dir = transition.direction.trim().toLowerCase();
    const isVert = dir === 'top' || dir === 'bottom';
    const propName = isVert ? 'translateY' : 'translateX';
    const trackProp = isVert ? AnimTrackProp.TRANSLATE_Y : AnimTrackProp.TRANSLATE_X;
    const dist = isVert ? height : width;
    const dirSign = dir === 'right' || dir === 'bottom' ? -1 : 1;
    const enterFrom = dist * dirSign * sign;
    const exitTo = -enterFrom;

    if (toPage) {
      tracks.push({ view: toPage, propName, trackProp, from: enterFrom, to: 0 });
    }
    if (fromPage) {
      tracks.push({ view: fromPage, propName, trackProp, from: 0, to: exitTo, resetAfter: 0 });
    }
  } else if (transition instanceof FlipTransition) {
    const dir = transition.direction.trim().toLowerCase();
    const isVert = dir === 'top' || dir === 'bottom';
    const propName = isVert ? 'rotateX' : 'rotateY';
    const trackProp = isVert ? AnimTrackProp.ROTATE_X : AnimTrackProp.ROTATE_Y;
    const dirSign = dir === 'left' || dir === 'top' ? -1 : 1;
    const startAngle = 90 * dirSign * sign;

    if (toPage) {
      tracks.push({ view: toPage, propName, trackProp, from: startAngle, to: 0 });
      tracks.push({
        view: toPage,
        propName: 'opacity',
        trackProp: AnimTrackProp.OPACITY,
        from: 0,
        to: 1,
      });
    }
    if (fromPage) {
      tracks.push({
        view: fromPage,
        propName,
        trackProp,
        from: 0,
        to: -startAngle,
        resetAfter: 0,
      });
      tracks.push({
        view: fromPage,
        propName: 'opacity',
        trackProp: AnimTrackProp.OPACITY,
        from: 1,
        to: 0,
        resetAfter: 1,
      });
    }
  } else if (transition instanceof ModalTransition) {
    if (toPage) {
      tracks.push({
        view: toPage,
        propName: 'translateY',
        trackProp: AnimTrackProp.TRANSLATE_Y,
        from: isBack ? 0 : height,
        to: isBack ? height : 0,
        resetAfter: 0,
      });
      tracks.push({
        view: toPage,
        propName: 'opacity',
        trackProp: AnimTrackProp.OPACITY,
        from: isBack ? 1 : 0,
        to: isBack ? 0 : 1,
        resetAfter: 1,
      });
    }
  } else {
    if (toPage) {
      tracks.push({
        view: toPage,
        propName: 'translateX',
        trackProp: AnimTrackProp.TRANSLATE_X,
        from: width * sign,
        to: 0,
      });
      tracks.push({
        view: toPage,
        propName: 'opacity',
        trackProp: AnimTrackProp.OPACITY,
        from: 0,
        to: 1,
      });
    }
    if (fromPage) {
      tracks.push({
        view: fromPage,
        propName: 'translateX',
        trackProp: AnimTrackProp.TRANSLATE_X,
        from: 0,
        to: -width * 0.3 * sign,
        resetAfter: 0,
      });
    }
  }

  return { durationMs, delayMs: 0, curve, tracks };
}

/** Execute a page transition over the unified `"NSA1"` SAB / deterministic TS animation engine. */
export function runPageTransition(
  fromPage: ViewBase | null | undefined,
  toPage: ViewBase | null | undefined,
  transition: Transition,
  isBack: boolean,
  options?: RunPageTransitionOptions,
): CancelableTransitionPromise {
  const plan = buildPageTransitionPlan(fromPage, toPage, transition, isBack, options);
  if (options?.immediate || plan.durationMs <= 0 || plan.tracks.length === 0) {
    finalizeTransitionTracks(plan.tracks);
    return makeCancelable(
      (resolve) => resolve(),
      () => {},
    );
  }

  let cancelFn: () => void = () => {};
  return makeCancelable(
    (resolve) => {
      cancelFn = runTrackSet(
        plan.tracks,
        plan.durationMs,
        plan.delayMs,
        plan.curve,
        plan.curve.kind === AnimCurveKind.SPRING ? AnimKind.SPRING : AnimKind.TIMING,
        null,
        () => resolve(),
      );
    },
    () => cancelFn(),
  );
}
