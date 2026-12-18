/**
 * `@nativescript/core/ui/transition`-compatible navigation & shared-element transition
 * classes (`Transition`, `FadeTransition`, `FlipTransition`, `SlideTransition`,
 * `PageTransition`, `ModalTransition`, `SharedTransition`, `SharedTransitionAnimationType`,
 * `SharedTransitionHelper`).
 *
 * Zero MasonKit dependency; works identically headlessly in Node/Vitest and on Android.
 */

import { Observable } from '../observable.js';
import type { View, ViewBase } from '../view.js';
import type { BackstackEntry } from './frame.js';

let nextTransitionId = 0;

export type SharedTransitionTagPropertiesToMatch = {
  view?: Array<string>;
  layer?: Array<string>;
};

export type SharedElementSettings = {
  view: View;
  startFrame: any;
  endFrame?: any;
  startOpacity?: number;
  endOpacity?: number;
  scale?: { x?: number; y?: number };
  zIndex?: number;
  startTransform?: any;
  snapshot?: any;
  propertiesToMatch?: SharedTransitionTagPropertiesToMatch;
  imageSourceChangeListener?: (args: any) => void;
};

export type TransitionNavigationType = 'page' | 'modal';

export interface TransitionInteractiveState {
  started?: boolean;
  added?: boolean;
  transitionContext?: any;
  propertyAnimator?: any;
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
  transitionController?: any;
  interactiveController?: any;
  presented?: any;
  presenting?: any;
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

  createAndroidAnimator(_transitionType: string): any {
    return undefined;
  }

  animateIOSTransition(
    _transitionContext: any,
    _fromViewCtrl: any,
    _toViewCtrl: any,
    _operation: any,
  ): void {
    // Platform-specific override hook
  }

  setupInteractiveGesture?(_startCallback: () => void, _view: View): void;

  iosDismissedController?(_dismissed: any): any;

  iosPresentedController?(_presented: any, _presenting: any, _source: any): any;

  iosInteractionDismiss?(_animator: any): any;

  iosInteractionPresented?(_animator: any): any;

  iosNavigatedController?(
    _navigationController: any,
    _operation: number,
    _fromVC: any,
    _toVC: any,
  ): any;

  androidFragmentTransactionCallback?(
    _fragmentTransaction: any,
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
  animateOptions?: any;
};

export type SharedTransitionPageProperties = SharedProperties & {
  sharedTransitionTags?: Record<string, SharedTransitionTagProperties>;
  spring?: SharedSpringProperties;
};

export type SharedTransitionPageWithDurationProperties = SharedTransitionPageProperties & {
  duration?: number | undefined | null;
};

export interface SharedTransitionInteractiveDismissShadow {
  color?: string | { ios?: any };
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

const DEFAULT_SPRING = {
  tension: 140,
  friction: 10,
  mass: 1,
  velocity: 0,
  delay: 0,
} as const;

class SharedTransitionObservable extends Observable {
  // Accept both typed SharedTransitionEventData handlers and standard Observable EventData handlers
  override on<T extends { eventName: string; object: Observable } = SharedTransitionEventData>(
    eventNames: string,
    callback: (data: T) => void,
    thisArg?: unknown,
  ): void {
    super.on(eventNames, callback as any, thisArg);
  }
}

let sharedTransitionEvents: SharedTransitionObservable | undefined;
let currentStack: Array<SharedTransitionState> | undefined;
let externalRoots: Array<WeakRef<ViewBase>> | undefined;

function collectTaggedViews(root: ViewBase | undefined): Array<View> {
  const out: Array<View> = [];
  if (!root) {
    return out;
  }
  const visit = (node: ViewBase): void => {
    const rec = node as unknown as {
      sharedTransitionTag?: unknown;
      sharedTransitionIgnore?: unknown;
    };
    if (!rec.sharedTransitionIgnore && typeof rec.sharedTransitionTag === 'string' && rec.sharedTransitionTag.length > 0) {
      out.push(node as unknown as View);
    }
    node.eachChild((child) => {
      visit(child);
      return true;
    });
  };
  visit(root);
  return out;
}

export class SharedTransition {
  static inProgress = false;
  static DEBUG = false;

  static readonly startedEvent = 'SharedTransitionStartedEvent';
  static readonly finishedEvent = 'SharedTransitionFinishedEvent';
  static readonly interactiveCancelledEvent = 'SharedTransitionInteractiveCancelledEvent';
  static readonly interactiveUpdateEvent = 'SharedTransitionInteractiveUpdateEvent';

  static custom(
    transition: Transition,
    options?: SharedTransitionConfig,
  ): { instance: Transition } {
    SharedTransition.updateState(transition.id, {
      ...(options || {}),
      instance: transition,
      activeType: SharedTransitionAnimationType.present,
    });
    const pageEnd = options?.pageEnd;
    if (typeof pageEnd?.duration === 'number' && Number.isFinite(pageEnd.duration)) {
      const isApple = typeof (globalThis as { __APPLE__?: boolean }).__APPLE__ === 'boolean'
        ? (globalThis as { __APPLE__?: boolean }).__APPLE__
        : false;
      transition.setDuration(isApple ? pageEnd.duration / 1000 : pageEnd.duration);
    }
    return { instance: transition };
  }

  static events(): SharedTransitionObservable {
    if (!sharedTransitionEvents) {
      sharedTransitionEvents = new SharedTransitionObservable();
    }
    return sharedTransitionEvents;
  }

  static notifyEvent(eventName: string, data: SharedTransitionEventDataPayload): void {
    switch (eventName) {
      case SharedTransition.startedEvent:
      case SharedTransition.interactiveUpdateEvent:
        SharedTransition.inProgress = true;
        break;
      default:
        SharedTransition.inProgress = false;
        break;
    }
    SharedTransition.events().notify<SharedTransitionEventData>({
      eventName,
      object: SharedTransition.events(),
      data,
    });
  }

  static updateState(id: number, state: SharedTransitionState): void {
    if (!currentStack) {
      currentStack = [];
    }
    const existing = SharedTransition.getState(id);
    if (existing) {
      for (const key of Object.keys(state) as Array<keyof SharedTransitionState>) {
        (existing as Record<string, unknown>)[key] = state[key];
      }
    } else {
      currentStack.push(state);
    }
  }

  static getState(id: number): SharedTransitionState | undefined {
    return currentStack?.find((t) => t.instance?.id === id);
  }

  static finishState(id: number): void {
    if (!currentStack) {
      return;
    }
    const index = currentStack.findIndex((t) => t.instance?.id === id);
    if (index > -1) {
      currentStack.splice(index, 1);
    }
  }

  static registerExternalRoot(root: ViewBase): void {
    if (!root) return;
    if (!externalRoots) {
      externalRoots = [];
    }
    if (!externalRoots.some((ref) => ref.deref() === root)) {
      externalRoots.push(new WeakRef(root));
    }
  }

  static unregisterExternalRoot(root: ViewBase): void {
    if (!root || !externalRoots) return;
    externalRoots = externalRoots.filter((ref) => {
      const view = ref.deref();
      return Boolean(view && view !== root);
    });
  }

  static getSharedElements(
    fromPage: ViewBase,
    toPage: ViewBase,
  ): {
    sharedElements: Array<View>;
    presented: Array<View>;
    presenting: Array<View>;
  } {
    const presentedSharedElements = collectTaggedViews(toPage);
    const presentedTags = presentedSharedElements.map(
      (v) => (v as unknown as { sharedTransitionTag: string }).sharedTransitionTag,
    );

    const presentingSharedElements = collectTaggedViews(fromPage);
    if (externalRoots?.length) {
      externalRoots = externalRoots.filter((ref) => ref.deref());
      for (const ref of externalRoots) {
        const root = ref.deref();
        if (!root) continue;
        for (const v of collectTaggedViews(root)) {
          const tag = (v as unknown as { sharedTransitionTag: string }).sharedTransitionTag;
          if (!presentedTags.includes(tag)) continue;
          if (presentingSharedElements.includes(v)) continue;
          presentingSharedElements.push(v);
        }
      }
    }

    return {
      sharedElements: presentingSharedElements.filter((v) =>
        presentedTags.includes((v as unknown as { sharedTransitionTag: string }).sharedTransitionTag),
      ),
      presented: presentedSharedElements,
      presenting: presentingSharedElements,
    };
  }
}

export class SharedTransitionHelper {
  static animate(
    state: SharedTransitionState,
    transitionContext: any,
    type: TransitionNavigationType = 'page',
  ): void {
    const id = state.instance?.id ?? 0;
    const action: SharedTransitionEventAction =
      state.activeType === SharedTransitionAnimationType.dismiss ? 'dismiss' : 'present';
    SharedTransition.notifyEvent(SharedTransition.startedEvent, { id, type, action });
    if (transitionContext && typeof transitionContext.completeTransition === 'function') {
      transitionContext.completeTransition(true);
    }
    SharedTransition.notifyEvent(SharedTransition.finishedEvent, { id, type, action });
  }
}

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
    x: type === 'page' ? 375 : 0,
    y: type === 'page' ? 0 : 812,
    width: 375,
    height: 812,
  };
}
