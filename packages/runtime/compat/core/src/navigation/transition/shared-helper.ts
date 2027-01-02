/**
 * `SharedTransitionHelper`: FLIP track computation, non-interactive animation,
 * and interactive scrubbable shared-element transitions.
 */

import {
  DEFAULT_ANIM_DURATION_MS,
  estimateSpringDurationMs,
  isSpringCurveConfig,
  resolveCurveSpec,
  scheduleAnimationTask,
  type AnimationCurveInput,
  type ResolvedCurve,
} from '../../animation-math.js';
import { AnimCurveKind, AnimKind, AnimTrackProp } from '../../sab-android.js';
import type { View, ViewBase } from '../../view.js';
import { SharedTransition, getSharedTransitionTag } from './shared-transition.js';
import {
  applyTransitionTracksAt,
  finalizeTransitionTracks,
  makeCancelable,
  resetTransitionTracks,
  runTrackSet,
} from './track-runner.js';
import type { TransitionNavigationType } from './transitions.js';
import {
  DEFAULT_TRANSITION_VIEWPORT_H,
  DEFAULT_TRANSITION_VIEWPORT_W,
  SharedTransitionAnimationType,
  getPageStartDefaultsForType,
  getRectFromProps,
  type CancelableTransitionPromise,
  type SharedRect,
  type SharedTransitionContext,
  type SharedTransitionEventAction,
  type SharedTransitionInteractiveController,
  type SharedTransitionState,
  type TransitionPlanTrack,
} from './types.js';

interface ActiveInteractiveSession {
  readonly id: number;
  readonly type: TransitionNavigationType;
  readonly state: SharedTransitionState;
  readonly transitionContext: SharedTransitionContext | null | undefined;
  readonly tracks: TransitionPlanTrack[];
  readonly curve: ResolvedCurve;
  readonly durationMs: number;
  percent: number;
  completed: boolean;
  cancelInFlight?: (() => void) | undefined;
}

interface FlipTrackPlan {
  tracks: TransitionPlanTrack[];
  auxNodeIds: Map<ViewBase, number>;
  curve: ResolvedCurve;
  durationMs: number;
  delayMs: number;
  isSpring: boolean;
}

function measureViewRect(view: ViewBase): SharedRect | null {
  if (!('getLocationInWindow' in view) || !('getActualSize' in view)) {
    return null;
  }
  const v = view as View;
  const loc = v.getLocationInWindow();
  const size = v.getActualSize();
  if (!loc) {
    return null;
  }
  return { x: loc.x, y: loc.y, width: size.width, height: size.height };
}

function computeFlipTracks(
  state: SharedTransitionState,
  type: TransitionNavigationType,
): FlipTrackPlan {
  const isDismiss = state.activeType === SharedTransitionAnimationType.dismiss;
  const targetProps = isDismiss ? state.pageReturn : state.pageEnd;
  const startProps = isDismiss ? state.pageOut : state.pageStart;
  const springProps = targetProps?.spring ?? startProps?.spring;
  const hasSpring = springProps !== undefined;
  const springInput: AnimationCurveInput | undefined = hasSpring
    ? {
        kind: 'spring',
        tension: springProps.tension,
        friction: springProps.friction,
        mass: springProps.mass,
        velocity: springProps.velocity,
      }
    : (state.instance?.getCurve() as AnimationCurveInput | undefined);
  const curve = resolveCurveSpec(springInput);
  const isSpring = curve.kind === AnimCurveKind.SPRING || isSpringCurveConfig(springInput);
  const rawDuration = targetProps?.duration ?? state.instance?.getDuration();
  const durationMs =
    typeof rawDuration === 'number' && Number.isFinite(rawDuration)
      ? Math.max(0, rawDuration)
      : isSpring
        ? estimateSpringDurationMs(curve.p0, curve.p1, curve.p2, curve.p3)
        : 0;
  const delayMs = typeof springProps?.delay === 'number' ? Math.max(0, springProps.delay) : 0;

  const tracks: TransitionPlanTrack[] = [];
  const auxNodeIds = new Map<ViewBase, number>();
  const fromPage = state.page;
  const toPage = state.toPage;

  if (fromPage && toPage) {
    const matched = SharedTransition.getSharedElements(fromPage, toPage);
    const presentedByTag = new Map<string, View>();
    for (const el of matched.presented) {
      const tag = getSharedTransitionTag(el);
      if (tag) {
        presentedByTag.set(tag, el);
      }
    }

    const startTags = startProps?.sharedTransitionTags;
    const endTags = targetProps?.sharedTransitionTags;

    for (const fromEl of matched.sharedElements) {
      const tag = getSharedTransitionTag(fromEl);
      if (!tag) continue;
      const toEl = presentedByTag.get(tag);
      if (!toEl) continue;

      const fromRect =
        measureViewRect(fromEl) ??
        (startTags?.[tag] ? getRectFromProps(startTags[tag]) : null) ??
        getRectFromProps(startProps, getPageStartDefaultsForType(type));
      const toRect =
        measureViewRect(toEl) ??
        (endTags?.[tag] ? getRectFromProps(endTags[tag]) : null) ??
        getRectFromProps(targetProps, {
          x: 0,
          y: 0,
          width: DEFAULT_TRANSITION_VIEWPORT_W,
          height: DEFAULT_TRANSITION_VIEWPORT_H,
        });

      const fromX = fromRect.x ?? 0;
      const fromY = fromRect.y ?? 0;
      const toX = toRect.x ?? 0;
      const toY = toRect.y ?? 0;
      const fromW = fromRect.width ?? 0;
      const fromH = fromRect.height ?? 0;
      const toW = toRect.width ?? 0;
      const toH = toRect.height ?? 0;

      const dx = fromX - toX;
      const dy = fromY - toY;
      // Guard against zero-size bounds so FLIP scale never becomes Infinity/NaN
      const sx = fromW > 0 && toW > 0 ? fromW / toW : 1;
      const sy = fromH > 0 && toH > 0 ? fromH / toH : 1;

      const heroView = isDismiss ? fromEl : toEl;
      const auxView = isDismiss ? toEl : fromEl;
      if (auxView._sabNodeId !== 0) {
        auxNodeIds.set(heroView, auxView._sabNodeId);
      }

      if (isDismiss) {
        tracks.push({
          view: heroView,
          propName: 'translateX',
          trackProp: AnimTrackProp.TRANSLATE_X,
          from: 0,
          to: -dx,
          resetAfter: 0,
        });
        tracks.push({
          view: heroView,
          propName: 'translateY',
          trackProp: AnimTrackProp.TRANSLATE_Y,
          from: 0,
          to: -dy,
          resetAfter: 0,
        });
        tracks.push({
          view: heroView,
          propName: 'scaleX',
          trackProp: AnimTrackProp.SCALE_X,
          from: 1,
          to: sx > 0 ? 1 / sx : 1,
          resetAfter: 1,
        });
        tracks.push({
          view: heroView,
          propName: 'scaleY',
          trackProp: AnimTrackProp.SCALE_Y,
          from: 1,
          to: sy > 0 ? 1 / sy : 1,
          resetAfter: 1,
        });
      } else {
        tracks.push({
          view: heroView,
          propName: 'translateX',
          trackProp: AnimTrackProp.TRANSLATE_X,
          from: dx,
          to: 0,
        });
        tracks.push({
          view: heroView,
          propName: 'translateY',
          trackProp: AnimTrackProp.TRANSLATE_Y,
          from: dy,
          to: 0,
        });
        tracks.push({
          view: heroView,
          propName: 'scaleX',
          trackProp: AnimTrackProp.SCALE_X,
          from: sx,
          to: 1,
        });
        tracks.push({
          view: heroView,
          propName: 'scaleY',
          trackProp: AnimTrackProp.SCALE_Y,
          from: sy,
          to: 1,
        });
      }

      const startOpacity = startTags?.[tag]?.opacity;
      const endOpacity = endTags?.[tag]?.opacity;
      if (typeof startOpacity === 'number' || typeof endOpacity === 'number') {
        tracks.push({
          view: heroView,
          propName: 'opacity',
          trackProp: AnimTrackProp.OPACITY,
          from: startOpacity ?? 1,
          to: endOpacity ?? 1,
        });
      }
    }

    // Coordinated page slide/fade using pageStart/pageEnd/pageOut/pageReturn
    const defaults = getPageStartDefaultsForType(type);
    const pageFrom = getRectFromProps(startProps, defaults);
    const pageTo = getRectFromProps(targetProps, {
      x: 0,
      y: 0,
      width: defaults.width,
      height: defaults.height,
    });
    const animatedPage = isDismiss ? fromPage : toPage;
    if ((pageFrom.x ?? 0) !== (pageTo.x ?? 0)) {
      tracks.push({
        view: animatedPage,
        propName: 'translateX',
        trackProp: AnimTrackProp.TRANSLATE_X,
        from: pageFrom.x ?? 0,
        to: pageTo.x ?? 0,
        resetAfter: isDismiss ? 0 : undefined,
      });
    }
    if ((pageFrom.y ?? 0) !== (pageTo.y ?? 0)) {
      tracks.push({
        view: animatedPage,
        propName: 'translateY',
        trackProp: AnimTrackProp.TRANSLATE_Y,
        from: pageFrom.y ?? 0,
        to: pageTo.y ?? 0,
        resetAfter: isDismiss ? 0 : undefined,
      });
    }
    if (typeof startProps?.opacity === 'number' || typeof targetProps?.opacity === 'number') {
      tracks.push({
        view: animatedPage,
        propName: 'opacity',
        trackProp: AnimTrackProp.OPACITY,
        from: startProps?.opacity ?? (isDismiss ? 1 : 0),
        to: targetProps?.opacity ?? (isDismiss ? 0 : 1),
        resetAfter: isDismiss ? 1 : undefined,
      });
    }
  }

  return { tracks, auxNodeIds, curve, durationMs, delayMs, isSpring };
}

const activeInteractiveSessions = new Map<number, ActiveInteractiveSession>();

export class SharedTransitionHelper {
  static animate(
    state: SharedTransitionState,
    transitionContext?: SharedTransitionContext | null,
    type: TransitionNavigationType = 'page',
  ): CancelableTransitionPromise {
    const id = state.instance?.id ?? 0;
    const action: SharedTransitionEventAction =
      state.activeType === SharedTransitionAnimationType.dismiss ? 'dismiss' : 'present';
    SharedTransition.notifyEvent(SharedTransition.startedEvent, { id, type, action });

    const hasPages = Boolean(state.page && state.toPage);
    const immediate = transitionContext?.immediate === true;
    const plan = hasPages ? computeFlipTracks(state, type) : null;

    // Preserve synchronous completion for legacy stubs without pages or zero duration
    if (
      !plan ||
      immediate ||
      (plan.durationMs <= 0 && !plan.isSpring) ||
      plan.tracks.length === 0
    ) {
      if (plan && plan.tracks.length > 0) {
        finalizeTransitionTracks(plan.tracks);
      }
      if (transitionContext && typeof transitionContext.completeTransition === 'function') {
        transitionContext.completeTransition(true);
      }
      SharedTransition.notifyEvent(SharedTransition.finishedEvent, { id, type, action });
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
          AnimKind.SHARED_ELEMENT,
          plan.auxNodeIds,
          (cancelled) => {
            if (cancelled) {
              resetTransitionTracks(plan.tracks);
              if (transitionContext && typeof transitionContext.completeTransition === 'function') {
                transitionContext.completeTransition(false);
              }
              SharedTransition.notifyEvent(SharedTransition.interactiveCancelledEvent, {
                id,
                type,
                action,
              });
            } else {
              if (transitionContext && typeof transitionContext.completeTransition === 'function') {
                transitionContext.completeTransition(true);
              }
              SharedTransition.notifyEvent(SharedTransition.finishedEvent, {
                id,
                type,
                action,
              });
            }
            resolve();
          },
        );
      },
      () => cancelFn(),
    );
  }

  /** Begin an interactive scrubbable shared-element transition starting at `percent = 0`. */
  static beginInteractive(
    state: SharedTransitionState,
    transitionContext?: SharedTransitionContext | null,
    type: TransitionNavigationType = 'page',
  ): SharedTransitionInteractiveController {
    const id = state.instance?.id ?? 0;
    const plan = computeFlipTracks(state, type);
    const session: ActiveInteractiveSession = {
      id,
      type,
      state,
      transitionContext,
      tracks: plan.tracks,
      curve: plan.curve,
      durationMs: plan.durationMs > 0 ? plan.durationMs : DEFAULT_ANIM_DURATION_MS,
      percent: 0,
      completed: false,
    };
    activeInteractiveSessions.set(id, session);
    state.interactiveBegan = true;
    state.interactiveCancelled = false;

    SharedTransition.notifyEvent(SharedTransition.startedEvent, {
      id,
      type,
      action: 'interactiveStart',
      percent: 0,
    });
    applyTransitionTracksAt(session.tracks, 0, session.curve, session.durationMs);

    return {
      id,
      type,
      get percent(): number {
        return session.percent;
      },
      seek(percent: number): void {
        SharedTransitionHelper.updateInteractive(id, percent);
      },
      finish(): CancelableTransitionPromise {
        return SharedTransitionHelper.finishInteractive(id);
      },
      cancel(): void {
        SharedTransitionHelper.cancelInteractive(id);
      },
    };
  }

  /** Scrub an active interactive transition to `percent` (`0..1`). */
  static updateInteractive(idOrState: number | SharedTransitionState, percent: number): void {
    const id = typeof idOrState === 'number' ? idOrState : (idOrState.instance?.id ?? 0);
    const session = activeInteractiveSessions.get(id);
    if (!session || session.completed) {
      return;
    }
    const clamped = Number.isFinite(percent) ? Math.max(0, Math.min(1, percent)) : session.percent;
    session.percent = clamped;
    applyTransitionTracksAt(session.tracks, clamped, session.curve, session.durationMs);
    SharedTransition.notifyEvent(SharedTransition.interactiveUpdateEvent, {
      id,
      type: session.type,
      action: 'interactiveStart',
      percent: clamped,
    });
  }

  /** Complete an active interactive transition from its current progress to `1`. */
  static finishInteractive(
    idOrState: number | SharedTransitionState,
    options?: { immediate?: boolean | undefined },
  ): CancelableTransitionPromise {
    const id = typeof idOrState === 'number' ? idOrState : (idOrState.instance?.id ?? 0);
    const session = activeInteractiveSessions.get(id);
    if (!session || session.completed) {
      return makeCancelable(
        (resolve) => resolve(),
        () => {},
      );
    }

    const completeNow = (): void => {
      if (session.completed) return;
      session.completed = true;
      activeInteractiveSessions.delete(id);
      finalizeTransitionTracks(session.tracks);
      if (
        session.transitionContext &&
        typeof session.transitionContext.completeTransition === 'function'
      ) {
        session.transitionContext.completeTransition(true);
      }
      SharedTransition.notifyEvent(SharedTransition.finishedEvent, {
        id,
        type: session.type,
        action: 'interactiveFinish',
        percent: 1,
      });
    };

    const remainingFraction = Math.max(0, 1 - session.percent);
    if (options?.immediate || remainingFraction <= 0 || session.tracks.length === 0) {
      session.percent = 1;
      completeNow();
      return makeCancelable(
        (resolve) => resolve(),
        () => {},
      );
    }

    const startPct = session.percent;
    const remMs = Math.max(16, Math.round(session.durationMs * remainingFraction));
    let elapsedMs = 0;
    let cancelTask: () => void = () => {};

    return makeCancelable(
      (resolve) => {
        cancelTask = scheduleAnimationTask((deltaMs) => {
          if (session.completed) return false;
          elapsedMs += deltaMs;
          const t = Math.min(1, elapsedMs / remMs);
          session.percent = startPct + (1 - startPct) * t;
          if (t >= 1) {
            completeNow();
            resolve();
            return false;
          }
          applyTransitionTracksAt(
            session.tracks,
            session.percent,
            session.curve,
            session.durationMs,
          );
          return true;
        });
        session.cancelInFlight = cancelTask;
      },
      () => {
        cancelTask();
        SharedTransitionHelper.cancelInteractive(id);
      },
    );
  }

  /** Cancel an active interactive transition, resetting hero/page transforms cleanly. */
  static cancelInteractive(idOrState: number | SharedTransitionState): void {
    const id = typeof idOrState === 'number' ? idOrState : (idOrState.instance?.id ?? 0);
    const session = activeInteractiveSessions.get(id);
    if (!session || session.completed) {
      return;
    }
    session.completed = true;
    session.cancelInFlight?.();
    activeInteractiveSessions.delete(id);
    session.state.interactiveCancelled = true;
    resetTransitionTracks(session.tracks);
    if (
      session.transitionContext &&
      typeof session.transitionContext.completeTransition === 'function'
    ) {
      session.transitionContext.completeTransition(false);
    }
    SharedTransition.notifyEvent(SharedTransition.interactiveCancelledEvent, {
      id,
      type: session.type,
      action: 'dismiss',
      percent: 0,
    });
  }
}
