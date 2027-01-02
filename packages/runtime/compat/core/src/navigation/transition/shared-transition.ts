/**
 * `SharedTransition` registry, event bus, external roots, and tagged-view discovery.
 */

import { Observable, type EventData, type EventHandler } from '../../observable.js';
import type { View, ViewBase } from '../../view.js';
import type { Transition } from './transitions.js';
import {
  SharedTransitionAnimationType,
  type SharedTransitionConfig,
  type SharedTransitionEventData,
  type SharedTransitionEventDataPayload,
  type SharedTransitionState,
} from './types.js';

interface SharedTransitionTaggedNode extends ViewBase {
  sharedTransitionTag?: unknown;
  sharedTransitionIgnore?: unknown;
}

class SharedTransitionObservable extends Observable {
  // Accept both typed SharedTransitionEventData handlers and standard Observable EventData handlers
  override on<T extends EventData = SharedTransitionEventData>(
    eventNames: string,
    callback: EventHandler<T>,
    thisArg?: unknown,
  ): void {
    super.on(eventNames, callback, thisArg);
  }
}

let sharedTransitionEvents: SharedTransitionObservable | undefined;
let currentStack: Array<SharedTransitionState> | undefined;
let externalRoots: Array<WeakRef<ViewBase>> | undefined;

export function getSharedTransitionTag(node: ViewBase): string | undefined {
  const rec: SharedTransitionTaggedNode = node;
  if (rec.sharedTransitionIgnore) {
    return undefined;
  }
  return typeof rec.sharedTransitionTag === 'string' && rec.sharedTransitionTag.length > 0
    ? rec.sharedTransitionTag
    : undefined;
}

function collectTaggedViews(root: ViewBase | undefined): Array<View> {
  const out: Array<View> = [];
  if (!root) {
    return out;
  }
  const visit = (node: ViewBase): void => {
    if (getSharedTransitionTag(node) !== undefined) {
      out.push(node as View);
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
      const appleFlag = (globalThis as { __APPLE__?: boolean }).__APPLE__;
      const isApple = typeof appleFlag === 'boolean' ? appleFlag : false;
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
      Object.assign(existing, state);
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
    const presentedTags: string[] = [];
    for (const v of presentedSharedElements) {
      const tag = getSharedTransitionTag(v);
      if (tag !== undefined) {
        presentedTags.push(tag);
      }
    }

    const presentingSharedElements = collectTaggedViews(fromPage);
    if (externalRoots?.length) {
      externalRoots = externalRoots.filter((ref) => ref.deref());
      for (const ref of externalRoots) {
        const root = ref.deref();
        if (!root) continue;
        for (const v of collectTaggedViews(root)) {
          const tag = getSharedTransitionTag(v);
          if (tag === undefined || !presentedTags.includes(tag)) continue;
          if (presentingSharedElements.includes(v)) continue;
          presentingSharedElements.push(v);
        }
      }
    }

    return {
      sharedElements: presentingSharedElements.filter((v) => {
        const tag = getSharedTransitionTag(v);
        return tag !== undefined && presentedTags.includes(tag);
      }),
      presented: presentedSharedElements,
      presenting: presentingSharedElements,
    };
  }
}
