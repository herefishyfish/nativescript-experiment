/**
 * `@nativescript/core/ui/transition`-compatible navigation & shared-element transition
 * classes (`Transition`, `FadeTransition`, `FlipTransition`, `SlideTransition`,
 * `PageTransition`, `ModalTransition`, `SharedTransition`, `SharedTransitionAnimationType`,
 * `SharedTransitionHelper`).
 *
 * Thin barrel re-exporting focused submodules under `./transition/`.
 * Zero MasonKit dependency; works identically headlessly in Node/Vitest and on Android.
 */

export {
  FadeTransition,
  FlipTransition,
  ModalTransition,
  PageTransition,
  SlideTransition,
  Transition,
  resolveNavigationTransition,
  type SharedElementSettings,
  type SharedTransitionTagPropertiesToMatch,
  type TransitionInteractiveState,
  type TransitionNavigationType,
} from './transition/transitions.js';

export {
  SharedTransitionAnimationType,
  getPageStartDefaultsForType,
  getRectFromProps,
  getSpringFromProps,
  type CancelableTransitionPromise,
  type RunPageTransitionOptions,
  type SharedProperties,
  type SharedRect,
  type SharedSpringProperties,
  type SharedTransitionConfig,
  type SharedTransitionContext,
  type SharedTransitionEventAction,
  type SharedTransitionEventData,
  type SharedTransitionEventDataPayload,
  type SharedTransitionInteractiveController,
  type SharedTransitionInteractiveDismissShadow,
  type SharedTransitionInteractiveOptions,
  type SharedTransitionPageProperties,
  type SharedTransitionPageWithDurationProperties,
  type SharedTransitionState,
  type SharedTransitionTagProperties,
  type TransitionPlan,
  type TransitionPlanTrack,
} from './transition/types.js';

export {
  buildPageTransitionPlan,
  runPageTransition,
} from './transition/page-transition.js';

export { SharedTransition } from './transition/shared-transition.js';

export { SharedTransitionHelper } from './transition/shared-helper.js';
