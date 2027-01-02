/**
 * Shared-element & page transition types, defaults, and pure property extractors.
 */

import type { ResolvedCurve } from '../../animation-math.js';
import type { Observable } from '../../observable.js';
import type { AnimTrackProp } from '../../sab-android.js';
import type { View, ViewBase } from '../../view.js';
import type {
  SharedTransitionTagPropertiesToMatch,
  Transition,
  TransitionNavigationType,
} from './transitions.js';

export enum SharedTransitionAnimationType {
  present,
  dismiss,
}

export type SharedTransitionEventAction =
  | 'present'
  | 'dismiss'
  | 'interactiveStart'
  | 'interactiveFinish';

export type SharedTransitionEventDataPayload = {
  id: number;
  type: TransitionNavigationType;
  action?: SharedTransitionEventAction;
  percent?: number;
};

export type SharedTransitionEventData = {
  eventName: string;
  object: Observable;
  data: SharedTransitionEventDataPayload;
};

export type SharedRect = {
  x?: number | undefined;
  y?: number | undefined;
  width?: number | undefined;
  height?: number | undefined;
};

export type SharedProperties = SharedRect & {
  opacity?: number;
  scale?: { x?: number; y?: number };
  cornerRadius?: number;
};

export type SharedTransitionTagProperties = SharedProperties & {
  zIndex?: number;
  propertiesToMatch?: SharedTransitionTagPropertiesToMatch;
  callback?: (view: View, action: SharedTransitionEventAction) => Promise<void>;
};

export type SharedSpringProperties = {
  tension?: number;
  friction?: number;
  mass?: number;
  delay?: number;
  velocity?: number;
  animateOptions?: Record<string, unknown> | undefined;
};

export type SharedTransitionPageProperties = SharedProperties & {
  sharedTransitionTags?: Record<string, SharedTransitionTagProperties>;
  spring?: SharedSpringProperties;
};

export type SharedTransitionPageWithDurationProperties = SharedTransitionPageProperties & {
  duration?: number | undefined | null;
};

export interface SharedTransitionInteractiveDismissShadow {
  color?: string | { ios?: unknown };
  opacity?: number;
  radius?: number;
  offset?: { x?: number; y?: number };
}

export interface SharedTransitionInteractiveOptions {
  finishThreshold?: number;
  percentFormula?: (eventData: any) => number;
  morph?: boolean | { minScale?: number };
  shadow?: boolean | SharedTransitionInteractiveDismissShadow;
}

export interface SharedTransitionConfig {
  interactive?: {
    dismiss?: SharedTransitionInteractiveOptions;
  };
  pageStart?: SharedTransitionPageProperties;
  pageEnd?: SharedTransitionPageWithDurationProperties;
  pageOut?: SharedTransitionPageWithDurationProperties;
  pageReturn?: SharedTransitionPageWithDurationProperties & {
    useStartOpacity?: boolean;
  };
}

export interface SharedTransitionState extends SharedTransitionConfig {
  instance?: Transition | undefined;
  page?: ViewBase | undefined;
  activeType?: SharedTransitionAnimationType | undefined;
  toPage?: ViewBase | undefined;
  interactiveBegan?: boolean | undefined;
  interactiveCancelled?: boolean | undefined;
}

export interface SharedTransitionContext {
  immediate?: boolean | undefined;
  completeTransition?: ((didComplete: boolean) => void) | undefined;
  [key: string]: unknown;
}

export interface TransitionPlanTrack {
  readonly view: ViewBase;
  readonly propName: string;
  readonly trackProp: (typeof AnimTrackProp)[keyof typeof AnimTrackProp];
  readonly from: number;
  readonly to: number;
  readonly resetAfter?: number | undefined;
}

export interface TransitionPlan {
  readonly durationMs: number;
  readonly delayMs: number;
  readonly curve: ResolvedCurve;
  readonly tracks: TransitionPlanTrack[];
}

export interface RunPageTransitionOptions {
  readonly width?: number | undefined;
  readonly height?: number | undefined;
  readonly immediate?: boolean | undefined;
}

export interface CancelableTransitionPromise extends Promise<void> {
  cancel(): void;
}

export interface SharedTransitionInteractiveController {
  readonly id: number;
  readonly type: TransitionNavigationType;
  readonly percent: number;
  seek(percent: number): void;
  finish(): CancelableTransitionPromise;
  cancel(): void;
}

export const DEFAULT_TRANSITION_VIEWPORT_W = 375;
export const DEFAULT_TRANSITION_VIEWPORT_H = 812;

const DEFAULT_SPRING = {
  tension: 140,
  friction: 10,
  mass: 1,
  velocity: 0,
  delay: 0,
} as const;

export function getRectFromProps(
  props: SharedTransitionPageProperties | undefined,
  defaults?: SharedRect,
): SharedRect {
  const base: SharedRect = {
    x: 0,
    y: 0,
    width: 0,
    height: 0,
    ...(defaults || {}),
  };
  return {
    x: typeof props?.x === 'number' ? props.x : base.x,
    y: typeof props?.y === 'number' ? props.y : base.y,
    width: typeof props?.width === 'number' ? props.width : base.width,
    height: typeof props?.height === 'number' ? props.height : base.height,
  };
}

export function getSpringFromProps(props: SharedSpringProperties | undefined): {
  tension: number;
  friction: number;
  mass: number;
  velocity: number;
  delay: number;
} {
  return {
    tension: typeof props?.tension === 'number' ? props.tension : DEFAULT_SPRING.tension,
    friction: typeof props?.friction === 'number' ? props.friction : DEFAULT_SPRING.friction,
    mass: typeof props?.mass === 'number' ? props.mass : DEFAULT_SPRING.mass,
    velocity: typeof props?.velocity === 'number' ? props.velocity : DEFAULT_SPRING.velocity,
    delay: typeof props?.delay === 'number' ? props.delay : DEFAULT_SPRING.delay,
  };
}

export function getPageStartDefaultsForType(type: TransitionNavigationType): SharedRect {
  return {
    x: type === 'page' ? DEFAULT_TRANSITION_VIEWPORT_W : 0,
    y: type === 'page' ? 0 : DEFAULT_TRANSITION_VIEWPORT_H,
    width: DEFAULT_TRANSITION_VIEWPORT_W,
    height: DEFAULT_TRANSITION_VIEWPORT_H,
  };
}
