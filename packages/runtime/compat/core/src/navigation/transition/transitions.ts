/**
 * Base `Transition` classes (`Transition`, `FadeTransition`, `FlipTransition`,
 * `SlideTransition`, `PageTransition`, `ModalTransition`) and `resolveNavigationTransition`.
 */

import type { View } from '../../view.js';
import type { BackstackEntry, NavigationTransition } from '../frame.js';

let nextTransitionId = 0;

export type SharedTransitionTagPropertiesToMatch = {
  view?: Array<string>;
  layer?: Array<string>;
};

export type SharedElementSettings = {
  view: View;
  startFrame: unknown;
  endFrame?: unknown;
  startOpacity?: number;
  endOpacity?: number;
  scale?: { x?: number; y?: number };
  zIndex?: number;
  startTransform?: unknown;
  snapshot?: unknown;
  propertiesToMatch?: SharedTransitionTagPropertiesToMatch;
  imageSourceChangeListener?: (args: any) => void;
};

export type TransitionNavigationType = 'page' | 'modal';

export interface TransitionInteractiveState {
  started?: boolean;
  added?: boolean;
  transitionContext?: unknown;
  propertyAnimator?: unknown;
}

export class Transition {
  static readonly AndroidTransitionType = {
    enter: 'enter',
    exit: 'exit',
    popEnter: 'popEnter',
    popExit: 'popExit',
  } as const;

  readonly id: number;
  name?: string | undefined;
  transitionController?: unknown;
  interactiveController?: unknown;
  presented?: unknown;
  presenting?: unknown;
  sharedElements?: {
    presented?: Array<SharedElementSettings>;
    presenting?: Array<SharedElementSettings>;
    independent?: Array<SharedElementSettings & { isPresented?: boolean }>;
    _allPresentingViews?: Array<View>;
  };

  private _duration: number | undefined;
  private _curve: unknown;

  constructor(duration?: number, curve?: unknown) {
    this.id = ++nextTransitionId;
    this._duration = duration;
    this._curve = curve;
  }

  getDuration(): number | undefined {
    return this._duration;
  }

  setDuration(value: number): void {
    this._duration = value;
  }

  getCurve(): unknown {
    return this._curve;
  }

  createAndroidAnimator(_transitionType: string): unknown {
    return undefined;
  }

  animateIOSTransition(
    _transitionContext: unknown,
    _fromViewCtrl: unknown,
    _toViewCtrl: unknown,
    _operation: unknown,
  ): void {
    // Platform-specific override hook
  }

  setupInteractiveGesture?(_startCallback: () => void, _view: View): void;

  iosDismissedController?(_dismissed: unknown): unknown;

  iosPresentedController?(_presented: unknown, _presenting: unknown, _source: unknown): unknown;

  iosInteractionDismiss?(_animator: unknown): unknown;

  iosInteractionPresented?(_animator: unknown): unknown;

  iosNavigatedController?(
    _navigationController: unknown,
    _operation: number,
    _fromVC: unknown,
    _toVC: unknown,
  ): unknown;

  androidFragmentTransactionCallback?(
    _fragmentTransaction: unknown,
    _currentEntry: BackstackEntry,
    _newEntry: BackstackEntry,
  ): void;

  toString(): string {
    return `${this.constructor?.name || 'Transition'}@${this.id}`;
  }
}

export class FadeTransition extends Transition {}

export class FlipTransition extends Transition {
  private _direction: string;

  constructor(direction = 'right', duration?: number, curve?: unknown) {
    super(duration, curve);
    this._direction = direction;
  }

  get direction(): string {
    return this._direction;
  }
}

export class SlideTransition extends Transition {
  private _direction: string;

  constructor(direction = 'left', duration?: number, curve?: unknown) {
    super(duration, curve);
    this._direction = direction;
  }

  get direction(): string {
    return this._direction;
  }
}

export class PageTransition extends Transition {
  constructor(duration?: number, curve?: unknown) {
    super(duration, curve);
  }
}

export class ModalTransition extends Transition {
  constructor(duration?: number, curve?: unknown) {
    super(duration, curve);
  }
}

export function resolveNavigationTransition(
  navTransition: NavigationTransition | undefined,
): Transition | undefined {
  if (!navTransition) {
    return undefined;
  }
  if (navTransition.instance instanceof Transition) {
    return navTransition.instance;
  }
  const name = typeof navTransition.name === 'string' ? navTransition.name.trim().toLowerCase() : '';
  const duration = navTransition.duration;
  const curve = navTransition.curve;
  switch (name) {
    case 'fade':
      return new FadeTransition(duration, curve);
    case 'slide':
    case 'slideleft':
      return new SlideTransition('left', duration, curve);
    case 'slideright':
      return new SlideTransition('right', duration, curve);
    case 'slidetop':
      return new SlideTransition('top', duration, curve);
    case 'slidebottom':
      return new SlideTransition('bottom', duration, curve);
    case 'flip':
    case 'flipright':
      return new FlipTransition('right', duration, curve);
    case 'flipleft':
      return new FlipTransition('left', duration, curve);
    case 'fliptop':
      return new FlipTransition('top', duration, curve);
    case 'flipbottom':
      return new FlipTransition('bottom', duration, curve);
    case 'page':
      return new PageTransition(duration, curve);
    case 'modal':
      return new ModalTransition(duration, curve);
    default:
      return undefined;
  }
}
