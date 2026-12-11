/**
 * Legacy `@nativescript/core` `Observable` and `ObservableArray` compatibility shims.
 */

export interface EventData {
  eventName: string;
  object: Observable;
}

export type PropertyChangeOrigin = 'script' | 'native' | 'css' | 'inherited' | 'animation';

export interface PropertyChangeData extends EventData {
  propertyName: string;
  value: unknown;
  oldValue?: unknown;
  origin?: PropertyChangeOrigin | undefined;
}

export type EventHandler<T extends EventData = EventData> = (data: T) => void;

interface ListenerEntry {
  callback: EventHandler<any>;
  thisArg?: unknown;
  once?: boolean;
  removed?: boolean;
}

/**
 * Wrapper that bypasses same-reference short-circuiting in `Observable.set` / `Property.set`.
 */
export class WrappedValue {
  constructor(public wrapped: unknown) {}

  static unwrap<T = unknown>(value: T | WrappedValue): T {
    return value instanceof WrappedValue ? (value.wrapped as T) : value;
  }

  static wrap(value: unknown): WrappedValue {
    return new WrappedValue(value);
  }
}

export class Observable {
  static readonly propertyChangeEvent = 'propertyChange';

  /** Legacy fast-path marker matching `@nativescript/core`. */
  _isViewBase = false;

  private readonly _observers = new Map<string, ListenerEntry[]>();

  get(name: string): unknown {
    return (this as Record<string, unknown>)[name];
  }

  set(name: string, value: unknown): void {
    const record = this as Record<string, unknown>;
    const oldValue = record[name];
    const isWrapped = value instanceof WrappedValue;
    if (!isWrapped && oldValue === value) {
      return;
    }

    const nextValue = WrappedValue.unwrap(value);
    record[name] = nextValue;
    this.notifyPropertyChange(name, nextValue, oldValue);
  }

  setProperty(name: string, value: unknown): void {
    this.set(name, value);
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

  on<T extends EventData = EventData>(
    eventNames: string,
    callback: EventHandler<T>,
    thisArg?: unknown,
  ): void {
    this.addEventListener(eventNames, callback, thisArg);
  }

  addEventListener<T extends EventData = EventData>(
    eventNames: string,
    callback: EventHandler<T>,
    thisArg?: unknown,
  ): void {
    if (typeof eventNames !== 'string') {
      throw new TypeError('Events name(s) must be string.');
    }
    if (typeof callback !== 'function') {
      throw new TypeError('callback must be function.');
    }

    const events = eventNames.split(',');
    for (const rawName of events) {
      const eventName = rawName.trim();
      if (!eventName) {
        continue;
      }
      let list = this._observers.get(eventName);
      if (!list) {
        list = [];
        this._observers.set(eventName, list);
      }
      list.push({ callback, thisArg });
    }
  }

  once<T extends EventData = EventData>(
    event: string,
    callback: EventHandler<T>,
    thisArg?: unknown,
  ): void {
    if (typeof event !== 'string') {
      throw new TypeError('Event name must be string.');
    }
    if (typeof callback !== 'function') {
      throw new TypeError('callback must be function.');
    }

    const eventName = event.trim();
    if (!eventName) {
      return;
    }
    let list = this._observers.get(eventName);
    if (!list) {
      list = [];
      this._observers.set(eventName, list);
    }
    list.push({ callback, thisArg, once: true });
  }

  off(eventNames: string, callback?: EventHandler<any>, thisArg?: unknown): void {
    this.removeEventListener(eventNames, callback, thisArg);
  }

  removeEventListener(
    eventNames: string,
    callback?: EventHandler<any>,
    thisArg?: unknown,
  ): void {
    if (typeof eventNames !== 'string') {
      throw new TypeError('Events name(s) must be string.');
    }

    const events = eventNames.split(',');
    for (const rawName of events) {
      const eventName = rawName.trim();
      if (!eventName) {
        continue;
      }
      const list = this._observers.get(eventName);
      if (!list) {
        continue;
      }

      if (!callback) {
        for (const entry of list) {
          entry.removed = true;
        }
        this._observers.delete(eventName);
        continue;
      }

      for (let i = list.length - 1; i >= 0; i--) {
        const entry = list[i]!;
        if (entry.callback === callback && (thisArg === undefined || entry.thisArg === thisArg)) {
          entry.removed = true;
          list.splice(i, 1);
        }
      }

      if (list.length === 0) {
        this._observers.delete(eventName);
      }
    }
  }

  hasListeners(eventName: string): boolean {
    const list = this._observers.get(eventName);
    return list !== undefined && list.length > 0;
  }

  notify<T extends EventData = EventData>(data: T): void {
    const list = this._observers.get(data.eventName);
    if (!list || list.length === 0) {
      return;
    }

    // Snapshot listeners so `once` / `off` mutations during dispatch are safe
    const snapshot = list.slice();
    for (const entry of snapshot) {
      if (entry.removed) {
        continue;
      }
      if (entry.once) {
        entry.removed = true;
        const idx = list.indexOf(entry);
        if (idx !== -1) {
          list.splice(idx, 1);
        }
        if (list.length === 0) {
          this._observers.delete(data.eventName);
        }
      }
      entry.callback.call(entry.thisArg, data);
    }
  }
}

function isPlainObject(value: unknown): value is Record<string, unknown> {
  if (value === null || typeof value !== 'object') {
    return false;
  }
  if (Array.isArray(value) || value instanceof Observable || value instanceof Date || value instanceof RegExp) {
    return false;
  }
  const proto = Object.getPrototypeOf(value);
  return proto === Object.prototype || proto === null;
}

function defineObservableProperty(target: Observable, key: string, initialValue: unknown): void {
  let backing = initialValue;
  Object.defineProperty(target, key, {
    configurable: true,
    enumerable: true,
    get(): unknown {
      return backing;
    },
    set(next: unknown): void {
      const isWrapped = next instanceof WrappedValue;
      if (!isWrapped && backing === next) {
        return;
      }
      const oldValue = backing;
      const unwrapped = WrappedValue.unwrap(next);
      backing = unwrapped;
      target.notifyPropertyChange(key, unwrapped, oldValue);
    },
  });
}

export function fromObject(source: Record<string, unknown>): Observable {
  const observable = new Observable();
  for (const key of Object.keys(source)) {
    defineObservableProperty(observable, key, source[key]);
  }
  return observable;
}

export function fromObjectRecursive(
  source: Record<string, unknown>,
  seen = new WeakMap<object, Observable>(),
): Observable {
  const existing = seen.get(source);
  if (existing) {
    return existing;
  }

  const observable = new Observable();
  seen.set(source, observable);

  for (const key of Object.keys(source)) {
    const raw = source[key];
    const value = isPlainObject(raw) ? fromObjectRecursive(raw, seen) : raw;
    defineObservableProperty(observable, key, value);
  }
  return observable;
}

export const ChangeType = {
  Add: 'add',
  Delete: 'delete',
  Update: 'update',
  Splice: 'splice',
  Change: 'change',
} as const;

export type ChangeTypeValue = (typeof ChangeType)[keyof typeof ChangeType];

export interface ChangedData<T> extends EventData {
  action: ChangeTypeValue | string;
  index: number;
  removed: T[];
  addedCount: number;
}

export class ObservableArray<T> extends Observable {
  static readonly changeEvent = ChangeType.Change;

  private _array: T[];

  constructor();
  constructor(arrayLength: number);
  constructor(items: readonly T[]);
  constructor(...items: T[]);
  constructor(...args: unknown[]) {
    super();
    if (args.length === 1 && Array.isArray(args[0])) {
      this._array = (args[0] as readonly T[]).slice();
    } else if (args.length === 1 && typeof args[0] === 'number') {
      this._array = new Array<T>(args[0]);
    } else {
      this._array = args as T[];
    }
  }

  get length(): number {
    return this._array.length;
  }

  set length(value: number) {
    const oldLength = this._array.length;
    if (oldLength === value) {
      return;
    }
    this._array.length = value;
    this.notifyPropertyChange('length', value, oldLength);
  }

  *[Symbol.iterator](): IterableIterator<T> {
    for (const item of this._array) {
      yield item;
    }
  }

  getItem(position: number): T | undefined {
    const index = position < 0 ? this._array.length + position : position;
    return this._array[index];
  }

  setItem(position: number, value: T): void {
    const index = position < 0 ? this._array.length + position : position;
    const oldLength = this._array.length;
    const oldValue = this._array[index];
    this._array[index] = value;

    this.notify<ChangedData<T>>({
      eventName: ObservableArray.changeEvent,
      object: this,
      action: ChangeType.Update,
      index,
      removed: oldValue !== undefined ? [oldValue] : [],
      addedCount: 1,
    });

    if (this._array.length !== oldLength) {
      this.notifyPropertyChange('length', this._array.length, oldLength);
    }
  }

  push(...items: T[]): number {
    const startIndex = this._array.length;
    const nextLength = this._array.push(...items);
    if (items.length > 0) {
      this.notify<ChangedData<T>>({
        eventName: ObservableArray.changeEvent,
        object: this,
        action: ChangeType.Add,
        index: startIndex,
        removed: [],
        addedCount: items.length,
      });
      this.notifyPropertyChange('length', nextLength, startIndex);
    }
    return nextLength;
  }

  pop(): T | undefined {
    if (this._array.length === 0) {
      return undefined;
    }
    const oldLength = this._array.length;
    const removed = this._array.pop() as T;
    const index = this._array.length;
    this.notify<ChangedData<T>>({
      eventName: ObservableArray.changeEvent,
      object: this,
      action: ChangeType.Delete,
      index,
      removed: [removed],
      addedCount: 0,
    });
    this.notifyPropertyChange('length', this._array.length, oldLength);
    return removed;
  }

  shift(): T | undefined {
    if (this._array.length === 0) {
      return undefined;
    }
    const oldLength = this._array.length;
    const removed = this._array.shift() as T;
    this.notify<ChangedData<T>>({
      eventName: ObservableArray.changeEvent,
      object: this,
      action: ChangeType.Delete,
      index: 0,
      removed: [removed],
      addedCount: 0,
    });
    this.notifyPropertyChange('length', this._array.length, oldLength);
    return removed;
  }

  unshift(...items: T[]): number {
    const oldLength = this._array.length;
    const nextLength = this._array.unshift(...items);
    if (items.length > 0) {
      this.notify<ChangedData<T>>({
        eventName: ObservableArray.changeEvent,
        object: this,
        action: ChangeType.Add,
        index: 0,
        removed: [],
        addedCount: items.length,
      });
      this.notifyPropertyChange('length', nextLength, oldLength);
    }
    return nextLength;
  }

  splice(start: number, deleteCount?: number, ...items: T[]): T[] {
    const oldLength = this._array.length;
    const actualStart =
      start < 0 ? Math.max(oldLength + start, 0) : Math.min(start, oldLength);
    const removed =
      deleteCount === undefined
        ? this._array.splice(actualStart)
        : this._array.splice(actualStart, deleteCount, ...items);

    if (removed.length > 0 || items.length > 0) {
      this.notify<ChangedData<T>>({
        eventName: ObservableArray.changeEvent,
        object: this,
        action: ChangeType.Splice,
        index: actualStart,
        removed,
        addedCount: items.length,
      });
    }
    if (this._array.length !== oldLength) {
      this.notifyPropertyChange('length', this._array.length, oldLength);
    }
    return removed;
  }

  indexOf(item: T, fromIndex?: number): number {
    return this._array.indexOf(item, fromIndex);
  }

  lastIndexOf(item: T, fromIndex?: number): number {
    return fromIndex === undefined
      ? this._array.lastIndexOf(item)
      : this._array.lastIndexOf(item, fromIndex);
  }

  forEach(callback: (value: T, index: number, array: T[]) => void, thisArg?: unknown): void {
    this._array.forEach(callback, thisArg);
  }

  map<U>(callback: (value: T, index: number, array: T[]) => U, thisArg?: unknown): U[] {
    return this._array.map(callback, thisArg);
  }

  filter(predicate: (value: T, index: number, array: T[]) => unknown, thisArg?: unknown): T[] {
    return this._array.filter(predicate, thisArg);
  }

  slice(start?: number, end?: number): T[] {
    return this._array.slice(start, end);
  }

  concat(...items: (T | ConcatArray<T>)[]): T[] {
    return this._array.concat(...items);
  }

  reverse(): T[] {
    return this._array.reverse();
  }

  sort(compareFn?: (a: T, b: T) => number): T[] {
    return this._array.sort(compareFn);
  }

  toArray(): T[] {
    return this._array.slice();
  }
}
