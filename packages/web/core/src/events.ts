import { DOMException } from './dom-exception.js';

export const EVENT_PARENT_TARGET = Symbol('ns.web.eventParentTarget');

export interface EventInit {
  bubbles?: boolean | undefined;
  cancelable?: boolean | undefined;
  composed?: boolean | undefined;
}

export interface CustomEventInit<T = unknown> extends EventInit {
  detail?: T | undefined;
}

export interface EventListenerOptions {
  capture?: boolean | undefined;
}

export interface AbortSignalLike {
  readonly aborted: boolean;
  readonly reason?: unknown;
  addEventListener(
    type: string,
    listener: EventListenerOrEventListenerObject | null,
    options?: boolean | AddEventListenerOptions,
  ): void;
  removeEventListener(
    type: string,
    listener: EventListenerOrEventListenerObject | null,
    options?: boolean | EventListenerOptions,
  ): void;
}

export interface AddEventListenerOptions extends EventListenerOptions {
  once?: boolean | undefined;
  passive?: boolean | undefined;
  signal?: AbortSignalLike | undefined;
}

export type EventListener = (event: Event) => void;

export interface EventListenerObject {
  handleEvent(object: Event): void;
}

export type EventListenerOrEventListenerObject =
  | EventListener
  | EventListenerObject;

const INTERNAL_DISPATCH = Symbol('ns.web.internalDispatch');

interface InternalEventState {
  target: EventTarget | null;
  currentTarget: EventTarget | null;
  eventPhase: number;
  stopPropagationFlag: boolean;
  stopImmediatePropagationFlag: boolean;
  canceledFlag: boolean;
  inPassiveListenerFlag: boolean;
  dispatchFlag: boolean;
  path: EventTarget[];
}

export class Event {
  static readonly NONE = 0;
  static readonly CAPTURING_PHASE = 1;
  static readonly AT_TARGET = 2;
  static readonly BUBBLING_PHASE = 3;

  readonly NONE = Event.NONE;
  readonly CAPTURING_PHASE = Event.CAPTURING_PHASE;
  readonly AT_TARGET = Event.AT_TARGET;
  readonly BUBBLING_PHASE = Event.BUBBLING_PHASE;

  readonly type: string;
  readonly bubbles: boolean;
  readonly cancelable: boolean;
  readonly composed: boolean;
  readonly isTrusted: boolean;
  readonly timeStamp: number;

  readonly [INTERNAL_DISPATCH]: InternalEventState;

  constructor(type: string, eventInitDict: EventInit = {}) {
    if (arguments.length < 1) {
      throw new TypeError("Failed to construct 'Event': 1 argument required, but only 0 present.");
    }
    this.type = String(type);
    this.bubbles = Boolean(eventInitDict.bubbles);
    this.cancelable = Boolean(eventInitDict.cancelable);
    this.composed = Boolean(eventInitDict.composed);
    this.isTrusted = false;
    this.timeStamp = typeof performance !== 'undefined' ? performance.now() : Date.now();
    this[INTERNAL_DISPATCH] = {
      target: null,
      currentTarget: null,
      eventPhase: Event.NONE,
      stopPropagationFlag: false,
      stopImmediatePropagationFlag: false,
      canceledFlag: false,
      inPassiveListenerFlag: false,
      dispatchFlag: false,
      path: [],
    };
  }

  get target(): EventTarget | null {
    return this[INTERNAL_DISPATCH].target;
  }

  get srcElement(): EventTarget | null {
    return this[INTERNAL_DISPATCH].target;
  }

  get currentTarget(): EventTarget | null {
    return this[INTERNAL_DISPATCH].currentTarget;
  }

  get eventPhase(): number {
    return this[INTERNAL_DISPATCH].eventPhase;
  }

  get defaultPrevented(): boolean {
    return this[INTERNAL_DISPATCH].canceledFlag;
  }

  get cancelBubble(): boolean {
    return this[INTERNAL_DISPATCH].stopPropagationFlag;
  }

  set cancelBubble(value: boolean) {
    if (value) {
      this[INTERNAL_DISPATCH].stopPropagationFlag = true;
    }
  }

  get returnValue(): boolean {
    return !this[INTERNAL_DISPATCH].canceledFlag;
  }

  set returnValue(value: boolean) {
    if (!value) {
      this.preventDefault();
    }
  }

  composedPath(): EventTarget[] {
    const state = this[INTERNAL_DISPATCH];
    if (!state.dispatchFlag) {
      return [];
    }
    return state.path.slice();
  }

  preventDefault(): void {
    const state = this[INTERNAL_DISPATCH];
    if (this.cancelable && !state.inPassiveListenerFlag) {
      state.canceledFlag = true;
    }
  }

  stopPropagation(): void {
    this[INTERNAL_DISPATCH].stopPropagationFlag = true;
  }

  stopImmediatePropagation(): void {
    const state = this[INTERNAL_DISPATCH];
    state.stopPropagationFlag = true;
    state.stopImmediatePropagationFlag = true;
  }
}

export class CustomEvent<T = unknown> extends Event {
  readonly detail: T;

  constructor(type: string, eventInitDict: CustomEventInit<T> = {}) {
    super(type, eventInitDict);
    this.detail = (eventInitDict.detail !== undefined ? eventInitDict.detail : null) as T;
  }
}

interface RegisteredListener {
  readonly callback: EventListenerOrEventListenerObject;
  readonly capture: boolean;
  readonly once: boolean;
  readonly passive: boolean;
  removed: boolean;
  abortCleanup: (() => void) | undefined;
}

function normalizeCapture(options?: boolean | EventListenerOptions): boolean {
  if (typeof options === 'boolean') {
    return options;
  }
  return Boolean(options?.capture);
}

function invokeListener(
  target: EventTarget,
  listener: EventListenerOrEventListenerObject,
  event: Event,
): void {
  if (typeof listener === 'function') {
    listener.call(target, event);
  } else if (typeof listener.handleEvent === 'function') {
    listener.handleEvent(event);
  }
}

export class EventTarget {
  private readonly _listeners = new Map<string, RegisteredListener[]>();

  [EVENT_PARENT_TARGET]?: () => EventTarget | null;

  addEventListener(
    type: string,
    callback: EventListenerOrEventListenerObject | null,
    options?: boolean | AddEventListenerOptions,
  ): void {
    if (callback === null || callback === undefined) {
      return;
    }
    if (typeof callback !== 'function' && typeof callback !== 'object') {
      throw new TypeError(
        "Failed to execute 'addEventListener' on 'EventTarget': parameter 2 is not of type 'Object'.",
      );
    }

    const eventType = String(type);
    const capture = normalizeCapture(options);
    const once = typeof options === 'object' && options !== null ? Boolean(options.once) : false;
    const passive =
      typeof options === 'object' && options !== null ? Boolean(options.passive) : false;
    const signal =
      typeof options === 'object' && options !== null ? options.signal : undefined;

    if (signal?.aborted) {
      return;
    }

    let list = this._listeners.get(eventType);
    if (!list) {
      list = [];
      this._listeners.set(eventType, list);
    }

    for (const existing of list) {
      if (!existing.removed && existing.callback === callback && existing.capture === capture) {
        return;
      }
    }

    const entry: RegisteredListener = {
      callback,
      capture,
      once,
      passive,
      removed: false,
      abortCleanup: undefined,
    };

    if (signal) {
      const onAbort = (): void => {
        this.removeEventListener(eventType, callback, capture);
      };
      signal.addEventListener('abort', onAbort, { once: true });
      entry.abortCleanup = () => {
        signal.removeEventListener('abort', onAbort);
      };
    }

    list.push(entry);
  }

  removeEventListener(
    type: string,
    callback: EventListenerOrEventListenerObject | null,
    options?: boolean | EventListenerOptions,
  ): void {
    if (callback === null || callback === undefined) {
      return;
    }
    const eventType = String(type);
    const capture = normalizeCapture(options);
    const list = this._listeners.get(eventType);
    if (!list) {
      return;
    }

    for (let i = 0; i < list.length; i++) {
      const entry = list[i]!;
      if (entry.callback === callback && entry.capture === capture) {
        entry.removed = true;
        entry.abortCleanup?.();
        entry.abortCleanup = undefined;
        list.splice(i, 1);
        break;
      }
    }

    if (list.length === 0) {
      this._listeners.delete(eventType);
    }
  }

  dispatchEvent(event: Event): boolean {
    if (!(event instanceof Event)) {
      throw new TypeError(
        "Failed to execute 'dispatchEvent' on 'EventTarget': parameter 1 is not of type 'Event'.",
      );
    }

    const state = event[INTERNAL_DISPATCH];
    if (state.dispatchFlag) {
      throw new DOMException(
        "Failed to execute 'dispatchEvent' on 'EventTarget': The event is already being dispatched.",
        'InvalidStateError',
      );
    }

    // Build propagation path from target up to root (DOM spec: path[0] = target, path[n-1] = root)
    const path: EventTarget[] = [this];
    const visited = new Set<EventTarget>([this]);
    let parent = this[EVENT_PARENT_TARGET]?.() ?? null;
    while (parent && !visited.has(parent)) {
      visited.add(parent);
      path.push(parent);
      parent = parent[EVENT_PARENT_TARGET]?.() ?? null;
    }

    state.dispatchFlag = true;
    state.target = this;
    state.stopPropagationFlag = false;
    state.stopImmediatePropagationFlag = false;
    state.path = path;

    try {
      // 1. Capturing phase (root -> target's parent)
      for (let i = path.length - 1; i >= 1; i--) {
        if (state.stopPropagationFlag) break;
        const current = path[i]!;
        state.eventPhase = Event.CAPTURING_PHASE;
        state.currentTarget = current;
        current._invokeListeners(event, true, false);
      }

      // 2. Target phase (both capture and bubble listeners in registration order)
      if (!state.stopPropagationFlag) {
        state.eventPhase = Event.AT_TARGET;
        state.currentTarget = this;
        this._invokeListeners(event, true, true);
      }

      // 3. Bubbling phase (target's parent -> root)
      if (event.bubbles && !state.stopPropagationFlag) {
        for (let i = 1; i < path.length; i++) {
          if (state.stopPropagationFlag) break;
          const current = path[i]!;
          state.eventPhase = Event.BUBBLING_PHASE;
          state.currentTarget = current;
          current._invokeListeners(event, false, true);
        }
      }
    } finally {
      state.eventPhase = Event.NONE;
      state.currentTarget = null;
      state.dispatchFlag = false;
      state.inPassiveListenerFlag = false;
      state.path = [];
    }

    return !state.canceledFlag;
  }

  private _invokeListeners(event: Event, allowCapture: boolean, allowBubble: boolean): void {
    const list = this._listeners.get(event.type);
    if (!list || list.length === 0) {
      return;
    }

    const state = event[INTERNAL_DISPATCH];
    const snapshot = list.slice();

    for (const entry of snapshot) {
      if (entry.removed) {
        continue;
      }
      if (entry.capture && !allowCapture) {
        continue;
      }
      if (!entry.capture && !allowBubble) {
        continue;
      }

      if (entry.once) {
        this.removeEventListener(event.type, entry.callback, entry.capture);
      }

      const prevPassive = state.inPassiveListenerFlag;
      state.inPassiveListenerFlag = entry.passive;
      try {
        invokeListener(this, entry.callback, event);
      } finally {
        state.inPassiveListenerFlag = prevPassive;
      }

      if (state.stopImmediatePropagationFlag) {
        break;
      }
    }
  }
}
