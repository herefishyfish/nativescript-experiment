/**
 * `@nativescript/core/ui/transition`-compatible navigation & shared-element transition
 * classes (`Transition`, `FadeTransition`, `FlipTransition`, `SlideTransition`,
 * `PageTransition`, `ModalTransition`, `SharedTransition`, `SharedTransitionAnimationType`,
 * `SharedTransitionHelper`).
 *
 * Zero MasonKit dependency; works identically headlessly in Node/Vitest and on Android.
 */

import {
  DEFAULT_ANIM_DURATION_MS,
  allocateAnimId,
  encodeAnimProgram,
  estimateSpringDurationMs,
  isSpringCurveConfig,
  resolveCurveSpec,
  sampleTrackStops,
  scheduleAnimationTask,
  type AnimTrack,
  type AnimationCurveInput,
  type ResolvedCurve,
} from '../animation-math.js';
import { Observable } from '../observable.js';
import {
  AnimControlOp,
  AnimCurveKind,
  AnimFlag,
  AnimKind,
  AnimTrackProp,
  type StandardSabSession,
} from '../sab-android.js';
import type { View, ViewBase } from '../view.js';
import type { BackstackEntry, NavigationTransition } from './frame.js';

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

interface ActiveInteractiveSession {
  readonly id: number;
  readonly type: TransitionNavigationType;
  readonly state: SharedTransitionState;
  readonly transitionContext: any;
  readonly tracks: TransitionPlanTrack[];
  readonly curve: ResolvedCurve;
  readonly durationMs: number;
  percent: number;
  completed: boolean;
  cancelInFlight?: (() => void) | undefined;
}

const DEFAULT_TRANSITION_VIEWPORT_W = 375;
const DEFAULT_TRANSITION_VIEWPORT_H = 812;

function isSabView(view: ViewBase): view is ViewBase & { _sabSession: StandardSabSession } {
  return view._sabNodeId !== 0 && view._sabSession !== null && !view._sabHosted;
}

function makeCancelable(
  executor: (resolve: () => void) => void,
  onCancel: () => void,
): CancelableTransitionPromise {
  const promise = new Promise<void>(executor) as CancelableTransitionPromise;
  promise.cancel = onCancel;
  return promise;
}

function getPageViewport(
  fromPage: ViewBase | null | undefined,
  toPage: ViewBase | null | undefined,
  options?: RunPageTransitionOptions,
): { width: number; height: number } {
  if (typeof options?.width === 'number' && options.width > 0 && typeof options.height === 'number' && options.height > 0) {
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
      tracks.push({ view: toPage, propName: 'opacity', trackProp: AnimTrackProp.OPACITY, from: 0, to: 1 });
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

function applyTransitionTracksAt(
  tracks: readonly TransitionPlanTrack[],
  progress: number,
  curve: ResolvedCurve,
  durationMs: number,
): void {
  const clamped = progress < 0 ? 0 : progress > 1 ? 1 : progress;
  for (let i = 0; i < tracks.length; i++) {
    const tr = tracks[i]!;
    const stops = [
      { offset: 0, value: tr.from, curve },
      { offset: 1, value: tr.to, curve },
    ];
    const val = sampleTrackStops(stops, clamped, false, curve, durationMs);
    (tr.view as unknown as Record<string, unknown>)[tr.propName] = val;
  }
}

function finalizeTransitionTracks(tracks: readonly TransitionPlanTrack[]): void {
  for (let i = 0; i < tracks.length; i++) {
    const tr = tracks[i]!;
    (tr.view as unknown as Record<string, unknown>)[tr.propName] =
      tr.resetAfter !== undefined ? tr.resetAfter : tr.to;
  }
}

function resetTransitionTracks(tracks: readonly TransitionPlanTrack[]): void {
  for (let i = 0; i < tracks.length; i++) {
    const tr = tracks[i]!;
    (tr.view as unknown as Record<string, unknown>)[tr.propName] =
      tr.resetAfter !== undefined ? tr.resetAfter : tr.from;
  }
}

function runTrackSet(
  tracks: readonly TransitionPlanTrack[],
  durationMs: number,
  delayMs: number,
  curve: ResolvedCurve,
  kind: number,
  auxNodeIdMap: ReadonlyMap<ViewBase, number> | null,
  onDone: (cancelled: boolean) => void,
): () => void {
  if (tracks.length === 0 || durationMs <= 0) {
    finalizeTransitionTracks(tracks);
    onDone(false);
    return () => {};
  }

  // Group SAB tracks per view so each SAB node gets a single atomic "NSA1" submission
  const sabByView = new Map<ViewBase & { _sabSession: StandardSabSession }, TransitionPlanTrack[]>();
  const headlessTracks: TransitionPlanTrack[] = [];
  for (let i = 0; i < tracks.length; i++) {
    const tr = tracks[i]!;
    if (isSabView(tr.view)) {
      let list = sabByView.get(tr.view);
      if (!list) {
        list = [];
        sabByView.set(tr.view, list);
      }
      list.push(tr);
    } else {
      headlessTracks.push(tr);
    }
  }

  let finished = false;
  let pendingGroups = sabByView.size + (headlessTracks.length > 0 ? 1 : 0);
  const cancels: Array<() => void> = [];

  const markGroupDone = (cancelled: boolean): void => {
    if (finished) return;
    if (cancelled) {
      finished = true;
      for (let i = 0; i < cancels.length; i++) {
        cancels[i]!();
      }
      onDone(true);
      return;
    }
    pendingGroups--;
    if (pendingGroups <= 0) {
      finished = true;
      finalizeTransitionTracks(tracks);
      onDone(false);
    }
  };

  for (const [view, viewTracks] of sabByView) {
    const session = view._sabSession;
    const nodeId = view._sabNodeId;
    const animId = allocateAnimId();
    const sabTracks: AnimTrack[] = viewTracks.map((tr) => ({
      propId: tr.trackProp,
      stops: [
        { offset: 0, value: tr.from, segCurve: curve.kind },
        { offset: 1, value: tr.to, segCurve: curve.kind },
      ],
    }));
    const bytes = encodeAnimProgram({
      animId,
      kind,
      flags: AnimFlag.FILL_FORWARDS | AnimFlag.INTERRUPT_EXISTING,
      durationMs,
      delayMs,
      iterations: 1,
      curve,
      tracks: sabTracks,
      auxNodeId: auxNodeIdMap?.get(view) ?? 0,
    });
    session.registerAnimationListener(animId, (eventName) => {
      if (eventName === 'anim:start') return;
      markGroupDone(eventName === 'anim:cancel');
    });
    session.submitHostAnimation(nodeId, kind, bytes);
    cancels.push(() => {
      session.unregisterAnimationListener(animId);
      session.controlHostAnimation(nodeId, AnimControlOp.CANCEL, animId, 0);
    });
  }

  if (headlessTracks.length > 0) {
    applyTransitionTracksAt(headlessTracks, 0, curve, durationMs);
    let elapsedMs = 0;
    const totalMs = delayMs + durationMs;
    const cancelTask = scheduleAnimationTask((deltaMs) => {
      if (finished) return false;
      elapsedMs += deltaMs;
      if (elapsedMs < delayMs) return true;
      if (elapsedMs >= totalMs) {
        markGroupDone(false);
        return false;
      }
      const p = (elapsedMs - delayMs) / durationMs;
      applyTransitionTracksAt(headlessTracks, p, curve, durationMs);
      return true;
    });
    cancels.push(cancelTask);
  }

  return () => {
    markGroupDone(true);
  };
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
): {
  tracks: TransitionPlanTrack[];
  auxNodeIds: Map<ViewBase, number>;
  curve: ResolvedCurve;
  durationMs: number;
  delayMs: number;
  isSpring: boolean;
} {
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
      const tag = (el as unknown as { sharedTransitionTag?: string }).sharedTransitionTag;
      if (tag) {
        presentedByTag.set(tag, el);
      }
    }

    const startTags = startProps?.sharedTransitionTags;
    const endTags = targetProps?.sharedTransitionTags;

    for (const fromEl of matched.sharedElements) {
      const tag = (fromEl as unknown as { sharedTransitionTag: string }).sharedTransitionTag;
      const toEl = presentedByTag.get(tag);
      if (!toEl) continue;

      const fromRect =
        measureViewRect(fromEl) ??
        (startTags?.[tag] ? getRectFromProps(startTags[tag]) : null) ??
        getRectFromProps(startProps, getPageStartDefaultsForType(type));
      const toRect =
        measureViewRect(toEl) ??
        (endTags?.[tag] ? getRectFromProps(endTags[tag]) : null) ??
        getRectFromProps(targetProps, { x: 0, y: 0, width: 375, height: 812 });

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
    const pageTo = getRectFromProps(targetProps, { x: 0, y: 0, width: defaults.width, height: defaults.height });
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
    transitionContext: any,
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
    transitionContext: any,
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
      if (session.transitionContext && typeof session.transitionContext.completeTransition === 'function') {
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
          applyTransitionTracksAt(session.tracks, session.percent, session.curve, session.durationMs);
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
    if (session.transitionContext && typeof session.transitionContext.completeTransition === 'function') {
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
