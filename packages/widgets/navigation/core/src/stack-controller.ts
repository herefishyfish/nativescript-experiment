/**
 * Navigation stack controller, transition runner, and hardware-back coordinator barrel.
 * Implementation decomposed under `./stack/`.
 */

export type {
  NavBackAttachStackOptions,
  NavBackHost,
  NavBackInterceptor,
  NavBackRegistrationOptions,
  NavClearHistoryOptions,
  NavEntryState,
  NavHostAdapter,
  NavInitialEntry,
  NavPopOptions,
  NavPushOptions,
  NavReplaceOptions,
  NavStackAnimationOptions,
  NavStackEntry,
  NavStackListener,
  NavTransitionContext,
  NavTransitionDirection,
  NavTransitionType,
  NavigationStackControllerOptions,
  StackTransitionHandle,
  StackTransitionOptions,
} from './stack/types.js';

export {
  DEFAULT_FADE_DURATION_MS,
  DEFAULT_SLIDE_BG_OPACITY,
  DEFAULT_SLIDE_PARALLAX,
  DEFAULT_STACK_VIEWPORT,
  M3_EMPHASIZED_ACCELERATE,
  M3_EMPHASIZED_DECELERATE,
  SPRING_SCREEN,
  SPRING_SHEET,
  animateStackTransition,
  getStackAnimationEngine,
  transitionToWireCode,
} from './stack/transitions.js';

export { NavigationStackController } from './stack/controller.js';
export { NavBackCoordinator } from './stack/back-coordinator.js';
