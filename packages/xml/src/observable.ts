/**
 * Lightweight, strictly typed `Observable` and `ObservableArray<T>` primitives
 * for `@ns-experiment/xml`, with zero dependency on `@ns-experiment/compat`.
 */

export interface EventData<TObject extends object = Observable> {
  eventName: string;
  object: TObject;
}

export interface PropertyChangeData extends EventData<Observable> {
  readonly propertyName: string;
  readonly value: unknown;
  readonly oldValue?: unknown;
}

export type EventListener<T extends EventData<object> = EventData> = (data: T) => void;

interface ListenerEntry {
  readonly callback: (data: never) => void;
  readonly thisArg: unknown;
  readonly once: boolean;
}

const RESERVED_PROP_NAMES = new Set<string>(['__proto__', 'constructor', 'prototype']);

function isOwnOrWritableProperty(target: object, name: string): boolean {
  if (RESERVED_PROP_NAMES.has(name)) return false;
  if (Object.prototype.hasOwnProperty.call(target, name)) return true;
  return !(name in target);
}

/**
 * Reactive model base class supporting `get`, `set`, `notifyPropertyChange`,
 * `on`, `off`, `once`, and `notify`.
 */
export class Observable {
  static readonly propertyChangeEvent = 'propertyChange';

  readonly #listeners = new Map<string, ListenerEntry[]>();
  readonly #bag = new Map<string, unknown>();

  get(name: string): unknown {
    if (RESERVED_PROP_NAMES.has(name)) return undefined;
    if (this.#bag.has(name)) {
      return this.#bag.get(name);
    }
    return Reflect.get(this, name);
  }

  set(name: string, value: unknown): void {
    if (RESERVED_PROP_NAMES.has(name)) return;
    const oldValue = this.get(name);
    if (Object.is(oldValue, value)) {
      return;
    }
    if (isOwnOrWritableProperty(this, name)) {
      Reflect.set(this, name, value);
    } else {
      this.#bag.set(name, value);
    }
    this.notifyPropertyChange(name, value, oldValue);
  }

  notifyPropertyChange(name: string, value: unknown, oldValue?: unknown): void {
    this.notify<PropertyChangeData>({
      eventName: Observable.propertyChangeEvent,
      object: this,
      propertyName: name,
      value,
      oldValue,
    });
  }

  on<T extends EventData<object> = EventData>(
    eventName: string,
    callback: EventListener<T>,
    thisArg?: unknown,
  ): void {
    this.#addListener(eventName, callback, thisArg, false);
  }

  once<T extends EventData<object> = EventData>(
    eventName: string,
    callback: EventListener<T>,
    thisArg?: unknown,
  ): void {
    this.#addListener(eventName, callback, thisArg, true);
  }

  off<T extends EventData<object> = EventData>(
    eventName: string,
    callback?: EventListener<T>,
    thisArg?: unknown,
  ): void {
    if (!eventName) return;
    const entries = this.#listeners.get(eventName);
    if (!entries) return;
    if (!callback) {
      this.#listeners.delete(eventName);
      return;
    }
    const normalizedThisArg = thisArg ?? undefined;
    const next = entries.filter(
      (entry) =>
        entry.callback !== (callback as unknown as ListenerEntry['callback']) ||
        (normalizedThisArg !== undefined && entry.thisArg !== normalizedThisArg),
    );
    if (next.length === 0) {
      this.#listeners.delete(eventName);
    } else {
      this.#listeners.set(eventName, next);
    }
  }

  hasListeners(eventName: string): boolean {
    const entries = this.#listeners.get(eventName);
    return entries !== undefined && entries.length > 0;
  }

  notify<T extends EventData<object>>(
    data: Omit<T, 'object'> & { object?: T['object'] },
  ): void {
    const entries = this.#listeners.get(data.eventName);
    if (!entries || entries.length === 0) return;

    const payload = (data.object ? data : { ...data, object: this }) as T;
    const snapshot = [...entries];
    for (const entry of snapshot) {
      if (entry.once) {
        this.off(data.eventName, entry.callback as EventListener<T>, entry.thisArg);
      }
      entry.callback.call(entry.thisArg, payload as never);
    }
  }

  #addListener<T extends EventData<object>>(
    eventName: string,
    callback: EventListener<T>,
    thisArg: unknown,
    once: boolean,
  ): void {
    if (typeof eventName !== 'string' || !eventName) {
      throw new TypeError('Event name must be a non-empty string.');
    }
    if (typeof callback !== 'function') {
      throw new TypeError('Event listener callback must be a function.');
    }
    let entries = this.#listeners.get(eventName);
    if (!entries) {
      entries = [];
      this.#listeners.set(eventName, entries);
    }
    const fn = callback as unknown as ListenerEntry['callback'];
    const normalizedThisArg = thisArg ?? undefined;
    if (entries.some((e) => e.callback === fn && e.thisArg === normalizedThisArg)) {
      return;
    }
    entries.push({ callback: fn, thisArg: normalizedThisArg, once });
  }
}

/** Creates an `Observable` populated with properties from `source` without emitting initial changes. */
export function fromObject<T extends Record<string, unknown>>(source: T): Observable & T {
  const observable = new Observable();
  for (const [key, val] of Object.entries(source)) {
    if (RESERVED_PROP_NAMES.has(key)) continue;
    if (isOwnOrWritableProperty(observable, key)) {
      Reflect.set(observable, key, val);
    }
  }
  return observable as Observable & T;
}

export type ArrayChangeAction = 'add' | 'delete' | 'update' | 'splice';

export interface ChangedData<T = unknown> extends EventData<ObservableArray<T>> {
  readonly action: ArrayChangeAction;
  readonly index: number;
  readonly removed: readonly T[];
  readonly addedCount: number;
}

/**
 * Reactive array emitting `ObservableArray.changeEvent` (`'change'`) and `'length'`
 * property changes for structural `<Repeater>` updates.
 */
export class ObservableArray<T = unknown> extends Observable {
  static readonly changeEvent = 'change';

  readonly #items: T[];

  constructor(items?: Iterable<T> | number) {
    super();
    if (typeof items === 'number') {
      this.#items = new Array<T>(Math.max(0, items));
    } else if (items) {
      this.#items = Array.from(items);
    } else {
      this.#items = [];
    }
  }

  get length(): number {
    return this.#items.length;
  }

  getItem(index: number): T | undefined {
    return this.#items[index];
  }

  setItem(index: number, value: T): void {
    if (!Number.isInteger(index) || index < 0) return;
    const prevLength = this.#items.length;
    if (index < prevLength) {
      const oldItem = this.#items[index] as T;
      if (Object.is(oldItem, value)) return;
      this.#items[index] = value;
      this.notify<ChangedData<T>>({
        eventName: ObservableArray.changeEvent,
        object: this,
        action: 'update',
        index,
        removed: [oldItem],
        addedCount: 1,
      });
      return;
    }

    this.#items[index] = value;
    this.notify<ChangedData<T>>({
      eventName: ObservableArray.changeEvent,
      object: this,
      action: 'add',
      index,
      removed: [],
      addedCount: 1,
    });
    this.notifyPropertyChange('length', this.#items.length, prevLength);
  }

  push(...items: T[]): number {
    if (items.length === 0) return this.#items.length;
    const startIndex = this.#items.length;
    const newLength = this.#items.push(...items);
    this.notify<ChangedData<T>>({
      eventName: ObservableArray.changeEvent,
      object: this,
      action: 'add',
      index: startIndex,
      removed: [],
      addedCount: items.length,
    });
    this.notifyPropertyChange('length', newLength, startIndex);
    return newLength;
  }

  pop(): T | undefined {
    if (this.#items.length === 0) return undefined;
    const prevLength = this.#items.length;
    const removed = this.#items.pop() as T;
    const index = this.#items.length;
    this.notify<ChangedData<T>>({
      eventName: ObservableArray.changeEvent,
      object: this,
      action: 'delete',
      index,
      removed: [removed],
      addedCount: 0,
    });
    this.notifyPropertyChange('length', this.#items.length, prevLength);
    return removed;
  }

  splice(start: number, deleteCount?: number, ...items: T[]): T[] {
    const prevLength = this.#items.length;
    const normalizedStart =
      start < 0 ? Math.max(prevLength + start, 0) : Math.min(start, prevLength);
    const removed =
      deleteCount === undefined
        ? this.#items.splice(normalizedStart)
        : this.#items.splice(normalizedStart, Math.max(0, deleteCount), ...items);

    if (removed.length > 0 || items.length > 0) {
      const action: ArrayChangeAction =
        removed.length > 0 && items.length === 0
          ? 'delete'
          : removed.length === 0 && items.length > 0
            ? 'add'
            : 'splice';
      this.notify<ChangedData<T>>({
        eventName: ObservableArray.changeEvent,
        object: this,
        action,
        index: normalizedStart,
        removed,
        addedCount: items.length,
      });
      if (this.#items.length !== prevLength) {
        this.notifyPropertyChange('length', this.#items.length, prevLength);
      }
    }
    return removed;
  }

  map<U>(callback: (value: T, index: number, array: readonly T[]) => U): U[] {
    return this.#items.map(callback);
  }

  forEach(callback: (value: T, index: number, array: readonly T[]) => void): void {
    this.#items.forEach(callback);
  }

  slice(start?: number, end?: number): T[] {
    return this.#items.slice(start, end);
  }

  [Symbol.iterator](): IterableIterator<T> {
    return this.#items[Symbol.iterator]();
  }
}

export function isObservable(value: unknown): value is Observable {
  return (
    value instanceof Observable ||
    (typeof value === 'object' &&
      value !== null &&
      typeof (value as { on?: unknown }).on === 'function' &&
      typeof (value as { off?: unknown }).off === 'function' &&
      typeof (value as { get?: unknown }).get === 'function')
  );
}

export function isObservableArray(value: unknown): value is ObservableArray<unknown> {
  return value instanceof ObservableArray;
}
