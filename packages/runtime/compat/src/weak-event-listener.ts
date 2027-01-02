/**
 * Legacy `@nativescript/core` weak event listener helpers
 * (`addWeakEventListener` / `removeWeakEventListener`).
 */

import { type EventData, type EventHandler, type Observable } from './observable.js';

interface CompatWeakRef<T extends object> {
  deref?(): T | undefined;
  get?(): T | undefined;
}

function readWeakRef<T extends object>(ref: CompatWeakRef<T>): T | undefined {
  if (typeof ref.deref === 'function') {
    return ref.deref();
  }
  if (typeof ref.get === 'function') {
    return ref.get();
  }
  return undefined;
}

class TargetHandlerPair {
  readonly targetRef: CompatWeakRef<object>;
  readonly handler: EventHandler<any>;

  constructor(target: object, handler: EventHandler<any>) {
    this.targetRef = new WeakRef(target) as unknown as CompatWeakRef<object>;
    this.handler = handler;
  }
}

const handlersForEventName = new Map<string, EventHandler<EventData>>();
const sourcesMap = new WeakMap<Observable, Map<string, TargetHandlerPair[]>>();

function getHandlerForEventName(eventName: string): EventHandler<EventData> {
  let handler = handlersForEventName.get(eventName);
  if (!handler) {
    handler = function (eventData: EventData): void {
      const source = eventData.object;
      const sourceEventMap = sourcesMap.get(source);
      if (!sourceEventMap) {
        const shared = handlersForEventName.get(eventName);
        if (shared) {
          source.removeEventListener(eventName, shared);
        }
        return;
      }

      const targetHandlerPairList = sourceEventMap.get(eventName);
      if (!targetHandlerPairList) {
        return;
      }

      const deadIndexes: number[] = [];
      for (let i = 0; i < targetHandlerPairList.length; i++) {
        const pair = targetHandlerPairList[i]!;
        const target = readWeakRef(pair.targetRef);
        if (target) {
          pair.handler.call(target, eventData);
        } else {
          deadIndexes.push(i);
        }
      }

      if (deadIndexes.length === targetHandlerPairList.length) {
        const shared = handlersForEventName.get(eventName);
        if (shared) {
          source.removeEventListener(eventName, shared);
        }
        sourceEventMap.delete(eventName);
      } else {
        for (let j = deadIndexes.length - 1; j >= 0; j--) {
          targetHandlerPairList.splice(deadIndexes[j]!, 1);
        }
      }
    };
    handlersForEventName.set(eventName, handler);
  }
  return handler;
}

function validateArgs(
  source: Observable,
  eventName: string,
  handler: EventHandler<any>,
  target: unknown,
): void {
  if (!source) {
    throw new Error('source is null or undefined');
  }
  if (!target || (typeof target !== 'object' && typeof target !== 'function')) {
    throw new Error('target is null or undefined');
  }
  if (typeof eventName !== 'string') {
    throw new Error('eventName is not a string');
  }
  if (typeof handler !== 'function') {
    throw new Error('handler is not a function');
  }
}

export function addWeakEventListener<T extends EventData = EventData>(
  source: Observable,
  eventName: string,
  handler: EventHandler<T>,
  target: object,
): void {
  validateArgs(source, eventName, handler, target);

  let shouldAttach = false;

  let sourceEventMap = sourcesMap.get(source);
  if (!sourceEventMap) {
    sourceEventMap = new Map<string, TargetHandlerPair[]>();
    sourcesMap.set(source, sourceEventMap);
    shouldAttach = true;
  }

  let pairList = sourceEventMap.get(eventName);
  if (!pairList) {
    pairList = [];
    sourceEventMap.set(eventName, pairList);
    shouldAttach = true;
  }

  pairList.push(new TargetHandlerPair(target, handler));

  if (shouldAttach) {
    source.addEventListener(eventName, getHandlerForEventName(eventName));
  }
}

export function removeWeakEventListener<T extends EventData = EventData>(
  source: Observable,
  eventName: string,
  handler: EventHandler<T>,
  target: object,
): void {
  validateArgs(source, eventName, handler, target);

  const sharedHandler = handlersForEventName.get(eventName);
  if (!sharedHandler) {
    return;
  }

  const sourceEventMap = sourcesMap.get(source);
  if (!sourceEventMap) {
    return;
  }

  const pairList = sourceEventMap.get(eventName);
  if (!pairList) {
    return;
  }

  const indexesToRemove: number[] = [];
  for (let i = 0; i < pairList.length; i++) {
    const pair = pairList[i]!;
    const registeredTarget = readWeakRef(pair.targetRef);
    if (!registeredTarget || (registeredTarget === target && pair.handler === handler)) {
      indexesToRemove.push(i);
    }
  }

  if (indexesToRemove.length === pairList.length) {
    source.removeEventListener(eventName, sharedHandler);
    sourceEventMap.delete(eventName);
  } else {
    for (let j = indexesToRemove.length - 1; j >= 0; j--) {
      pairList.splice(indexesToRemove[j]!, 1);
    }
  }
}
