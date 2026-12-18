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
  value: any;
  oldValue?: any;
  origin?: PropertyChangeOrigin | undefined;
}

export type EventHandler<T extends EventData = EventData> = (data: T) => void;

interface ListenerEntry {
  callback: EventHandler<any>;
  thisArg?: unknown;
  once?: true | undefined;
  _isRemoved?: true | undefined;
}

/**
 * Wrapper that bypasses same-reference short-circuiting in `Observable.set` / `Property.set`.
 */
export class WrappedValue {
  constructor(public wrapped: any) {}

  static unwrap<T = any>(value: T | WrappedValue): T {
    return value instanceof WrappedValue ? (value.wrapped as T) : value;
  }

  static wrap(value: any): WrappedValue {
    return new WrappedValue(value);
  }
}

const _globalEventHandlers: Record<string, Record<string, ListenerEntry[]>> = Object.create(null);
let _globalEventHandlersCount = 0;

export class Observable {
  static readonly propertyChangeEvent = 'propertyChange';

  /** Legacy fast-path marker matching `@nativescript/core`. */
  _isViewBase = false;

  /**
   * Plain map of eventName -> ListenerEntry[] (legacy tests inspect `(<any>obs)._observers[eventName]`).
   * @internal
   */
  readonly _observers: Record<string, ListenerEntry[]> = Object.create(null);

  get(name: string): any {
    return (this as Record<string, any>)[name];
  }

  set(name: string, value: any): void {
    const record = this as Record<string, any>;
    const oldValue = record[name];
    if (oldValue === value) {
      return;
    }

    const nextValue = WrappedValue.unwrap(value);
    record[name] = nextValue;
    this.notifyPropertyChange(name, nextValue, oldValue);
  }

  setProperty(name: string, value: any): void {
    const record = this as Record<string, any>;
    const oldValue = record[name];
    if (oldValue === value) {
      return;
    }
    const nextValue = WrappedValue.unwrap(value);
    record[name] = nextValue;
    this.notifyPropertyChange(name, nextValue, oldValue);

    const specificEventName = `${name}Change`;
    if (this.hasListeners(specificEventName)) {
      const eventData = this._createPropertyChangeData(name, nextValue, oldValue);
      eventData.eventName = specificEventName;
      this.notify(eventData);
    }
  }

  _createPropertyChangeData(propertyName: string, value: any, oldValue?: any): PropertyChangeData {
    return {
      eventName: Observable.propertyChangeEvent,
      object: this,
      propertyName,
      value,
      oldValue,
    };
  }

  _emit(eventName: string): void {
    this.notify({ eventName, object: this });
  }

  notifyPropertyChange(name: string, value: any, oldValue?: any): void {
    this.notify(this._createPropertyChangeData(name, value, oldValue));
  }

  on<T extends EventData = EventData>(
    eventName: string,
    callback: EventHandler<T>,
    thisArg?: unknown,
  ): void {
    this.addEventListener(eventName, callback, thisArg);
  }

  once<T extends EventData = EventData>(
    eventName: string,
    callback: EventHandler<T>,
    thisArg?: unknown,
  ): void {
    this.addEventListener(eventName, callback, thisArg, true);
  }

  off(eventName: string, callback?: EventHandler<any>, thisArg?: unknown): void {
    this.removeEventListener(eventName, callback, thisArg);
  }

  addEventListener<T extends EventData = EventData>(
    eventName: string,
    callback: EventHandler<T>,
    thisArg?: unknown,
    once?: boolean,
  ): void {
    const normalizedOnce: true | undefined = once ? true : undefined;
    const normalizedThisArg = thisArg || undefined;

    if (typeof eventName !== 'string' || !eventName) {
      throw new TypeError('Event name must be a valid string.');
    }
    if (typeof callback !== 'function') {
      throw new TypeError('callback must be function.');
    }

    let list = this._observers[eventName];
    if (!list) {
      list = [];
      this._observers[eventName] = list;
    }

    if (Observable._indexOfListener(list, callback, normalizedThisArg) !== -1) {
      return;
    }

    list.push({
      callback,
      thisArg: normalizedThisArg,
      once: normalizedOnce,
    });
  }

  removeEventListener(
    eventName: string,
    callback?: EventHandler<any>,
    thisArg?: unknown,
  ): void {
    const normalizedThisArg = thisArg || undefined;

    if (typeof eventName !== 'string') {
      throw new TypeError('Events name(s) must be string.');
    }
    if (callback && typeof callback !== 'function') {
      throw new TypeError('callback must be function.');
    }

    const entries = this._observers[eventName];
    if (!entries) {
      return;
    }

    Observable._innerRemoveEventListener(entries, callback, normalizedThisArg);

    if (entries.length === 0) {
      delete this._observers[eventName];
    }
  }

  _clearEventListeners(): void {
    for (const eventName of Object.keys(this._observers)) {
      delete this._observers[eventName];
    }
  }

  hasListeners(eventName: string): boolean {
    const list = this._observers[eventName];
    return list !== undefined && list.length > 0;
  }

  notify<T extends Omit<EventData, 'object'> & { object?: Observable }>(data: T): void {
    if (!data.object) {
      data.object = this;
    }
    const eventData = data as EventData;

    if (_globalEventHandlersCount === 0) {
      const observers = this._observers[eventData.eventName];
      if (observers) {
        Observable._fireEvent(observers, eventData, this._observers);
      }
      return;
    }

    const eventClass = this.constructor.name;
    this._globalNotify(eventClass, 'First', eventData);

    const observers = this._observers[eventData.eventName];
    if (observers) {
      Observable._fireEvent(observers, eventData, this._observers);
    }

    this._globalNotify(eventClass, '', eventData);
  }

  static on(
    eventName: string,
    callback: EventHandler<any>,
    thisArg?: unknown,
    once?: boolean,
  ): void {
    this.addEventListener(eventName, callback, thisArg, once);
  }

  static once(eventName: string, callback: EventHandler<any>, thisArg?: unknown): void {
    this.addEventListener(eventName, callback, thisArg, true);
  }

  static off(eventName: string, callback?: EventHandler<any>, thisArg?: unknown): void {
    this.removeEventListener(eventName, callback, thisArg);
  }

  static addEventListener(
    eventName: string,
    callback: EventHandler<any>,
    thisArg?: unknown,
    once?: boolean,
  ): void {
    const normalizedOnce: true | undefined = once ? true : undefined;
    const normalizedThisArg = thisArg || undefined;

    if (typeof eventName !== 'string' || !eventName) {
      throw new TypeError('Event name must be a string.');
    }
    if (typeof callback !== 'function') {
      throw new TypeError('Callback must be a function.');
    }

    const eventClass = this.name === 'Observable' ? '*' : this.name;
    let classHandlers = _globalEventHandlers[eventClass];
    if (!classHandlers) {
      classHandlers = Object.create(null) as Record<string, ListenerEntry[]>;
      _globalEventHandlers[eventClass] = classHandlers;
    }
    let list = classHandlers[eventName];
    if (!list) {
      list = [];
      classHandlers[eventName] = list;
    }
    if (Observable._indexOfListener(list, callback, normalizedThisArg) !== -1) {
      return;
    }

    list.push({ callback, thisArg: normalizedThisArg, once: normalizedOnce });
    _globalEventHandlersCount++;
  }

  static removeEventListener(
    eventName: string,
    callback?: EventHandler<any>,
    thisArg?: unknown,
  ): void {
    const normalizedThisArg = thisArg || undefined;

    if (typeof eventName !== 'string') {
      throw new TypeError('Event name must be a string.');
    }
    if (callback && typeof callback !== 'function') {
      throw new TypeError('Callback, if provided, must be function.');
    }

    const eventClass = this.name === 'Observable' ? '*' : this.name;
    const classHandlers = _globalEventHandlers[eventClass];
    const entries = classHandlers?.[eventName];
    if (!entries || !classHandlers) {
      return;
    }

    const countBefore = entries.length;
    Observable._innerRemoveEventListener(entries, callback, normalizedThisArg);
    _globalEventHandlersCount -= countBefore - entries.length;

    if (entries.length === 0) {
      delete classHandlers[eventName];
    }
    if (Object.keys(classHandlers).length === 0) {
      delete _globalEventHandlers[eventClass];
    }
  }

  private _globalNotify(eventClass: string, eventType: string, data: EventData): void {
    const classHandlers = _globalEventHandlers[eventClass];
    if (classHandlers) {
      const eventName = data.eventName + eventType;
      const entries = classHandlers[eventName];
      if (entries) {
        Observable._fireEvent(entries, data, classHandlers);
      }
    }

    const wildcardHandlers = _globalEventHandlers['*'];
    if (wildcardHandlers) {
      const eventName = data.eventName + eventType;
      const entries = wildcardHandlers[eventName];
      if (entries) {
        Observable._fireEvent(entries, data, wildcardHandlers);
      }
    }
  }

  private static _innerRemoveEventListener(
    entries: ListenerEntry[],
    callback?: EventHandler<any>,
    thisArg?: unknown,
  ): void {
    for (let i = 0; i < entries.length; i++) {
      const entry = entries[i]!;
      if (thisArg && (entry.callback !== callback || entry.thisArg !== thisArg)) {
        continue;
      }
      if (callback && entry.callback !== callback) {
        continue;
      }
      entry._isRemoved = true;
      entries.splice(i, 1);
      i--;
    }
  }

  private static _fireEvent(
    observers: ListenerEntry[],
    data: EventData,
    ownerMap: Record<string, ListenerEntry[]>,
  ): void {
    const length = observers.length;
    if (length === 0) {
      return;
    }

    if (length === 1) {
      Observable._handleListenerEntry(observers[0]!, observers, data, ownerMap);
      return;
    }

    const snapshot = observers.slice();
    for (let i = 0; i < snapshot.length; i++) {
      Observable._handleListenerEntry(snapshot[i]!, observers, data, ownerMap);
    }
  }

  private static _handleListenerEntry(
    entry: ListenerEntry,
    observers: ListenerEntry[],
    data: EventData,
    ownerMap: Record<string, ListenerEntry[]>,
  ): void {
    if (!entry || entry._isRemoved) {
      return;
    }

    if (entry.once) {
      entry._isRemoved = true;
      const idx = observers.indexOf(entry);
      if (idx !== -1) {
        observers.splice(idx, 1);
      }
      if (observers.length === 0 && ownerMap[data.eventName] === observers) {
        delete ownerMap[data.eventName];
      }
    }

    const result: unknown = entry.thisArg
      ? entry.callback.call(entry.thisArg, data)
      : entry.callback(data);
    if (result instanceof Promise) {
      result.catch((err) => {
        console.error(err);
      });
    }
  }

  private static _indexOfListener(
    list: ListenerEntry[],
    callback: EventHandler<any>,
    thisArg?: unknown,
  ): number {
    const normalized = thisArg || undefined;
    for (let i = 0; i < list.length; i++) {
      const entry = list[i]!;
      if (entry.callback === callback && entry.thisArg === normalized) {
        return i;
      }
    }
    return -1;
  }
}

class ObservableFromObject extends Observable {
  readonly _map: Record<string, any> = Object.create(null);

  override get(name: string): any {
    return this._map[name];
  }

  override set(name: string, value: any): void {
    const currentValue = this._map[name];
    if (currentValue === value) {
      return;
    }
    const newValue = WrappedValue.unwrap(value);
    this._map[name] = newValue;
    this.notifyPropertyChange(name, newValue, currentValue);
  }
}

function isPlainObject(value: unknown): value is Record<string, unknown> {
  if (value === null || typeof value !== 'object') {
    return false;
  }
  if (
    Array.isArray(value) ||
    value instanceof Observable ||
    value instanceof Date ||
    value instanceof RegExp
  ) {
    return false;
  }
  const proto = Object.getPrototypeOf(value);
  return proto === Object.prototype || proto === null;
}

function defineMappedProperty(target: ObservableFromObject, propertyName: string): void {
  Object.defineProperty(target, propertyName, {
    configurable: true,
    enumerable: true,
    get(): any {
      return target._map[propertyName];
    },
    set(value: any): void {
      target.set(propertyName, value);
    },
  });
}

export function fromObject(source: Record<string, unknown>): Observable {
  const observable = new ObservableFromObject();
  if (source && typeof source === 'object') {
    for (const key of Object.keys(source)) {
      defineMappedProperty(observable, key);
      observable.set(key, source[key]);
    }
  }
  return observable;
}

export function fromObjectRecursive(
  source: Record<string, unknown>,
  seen = new WeakMap<object, Observable>(),
): Observable {
  if (source && typeof source === 'object') {
    const existing = seen.get(source);
    if (existing) {
      return existing;
    }
  }

  const observable = new ObservableFromObject();
  if (source && typeof source === 'object') {
    seen.set(source, observable);
    for (const key of Object.keys(source)) {
      const raw = source[key];
      const value = isPlainObject(raw) ? fromObjectRecursive(raw, seen) : raw;
      defineMappedProperty(observable, key);
      observable.set(key, value);
    }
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
    if (typeof value === 'number' && this._array && this._array.length !== value) {
      const added = new Array<T>(value > this._array.length ? value - this._array.length : 0);
      this.splice(value, this._array.length - value, ...added);
    }
  }

  *[Symbol.iterator](): IterableIterator<T> {
    for (const item of this._array) {
      yield item;
    }
  }

  getItem(position: number): T {
    const index = position < 0 ? this._array.length + position : position;
    return this._array[index] as T;
  }

  setItem(position: number, value: T): void {
    const index = position < 0 ? this._array.length + position : position;
    const oldLength = this._array.length;
    const oldValue = this._array[index] as T;
    this._array[index] = value;

    this.notify<ChangedData<T>>({
      eventName: ObservableArray.changeEvent,
      object: this,
      action: ChangeType.Update,
      index,
      removed: [oldValue],
      addedCount: 1,
    });

    if (this._array.length !== oldLength) {
      this._notifyLengthChange();
    }
  }

  toJSON(): T[] {
    return this._array;
  }

  override toString(): string {
    return this._array.toString();
  }

  override toLocaleString(): string {
    return this._array.toLocaleString();
  }

  join(separator?: string): string {
    return this._array.join(separator);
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
        addedCount: nextLength - startIndex,
      });
      this._notifyLengthChange();
    }
    return nextLength;
  }

  pop(): T | undefined {
    if (this._array.length === 0) {
      return undefined;
    }
    const index = this._array.length - 1;
    const removed = this._array.pop() as T;
    this.notify<ChangedData<T>>({
      eventName: ObservableArray.changeEvent,
      object: this,
      action: ChangeType.Delete,
      index,
      removed: [removed],
      addedCount: 0,
    });
    this._notifyLengthChange();
    return removed;
  }

  shift(): T | undefined {
    if (this._array.length === 0) {
      return undefined;
    }
    const removed = this._array.shift() as T;
    this.notify<ChangedData<T>>({
      eventName: ObservableArray.changeEvent,
      object: this,
      action: ChangeType.Delete,
      index: 0,
      removed: [removed],
      addedCount: 0,
    });
    this._notifyLengthChange();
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
        addedCount: nextLength - oldLength,
      });
      this._notifyLengthChange();
    }
    return nextLength;
  }

  splice(start: number, deleteCount?: number, ...items: T[]): ObservableArray<T> {
    const oldLength = this._array.length;
    const removed =
      arguments.length === 1
        ? this._array.splice(start)
        : this._array.splice(start, deleteCount as number, ...items);

    const normalizedIndex =
      start < 0
        ? Math.max(oldLength + start, 0)
        : Math.max(Math.min(start, oldLength - (removed.length > 0 ? 1 : 0)), 0);

    this.notify<ChangedData<T>>({
      eventName: ObservableArray.changeEvent,
      object: this,
      action: ChangeType.Splice,
      index: normalizedIndex,
      removed,
      addedCount: this._array.length + removed.length - oldLength,
    });

    if (this._array.length !== oldLength) {
      this._notifyLengthChange();
    }
    return new ObservableArray<T>(removed);
  }

  _notifyLengthChange(): void {
    const lengthChangedData = this._createPropertyChangeData('length', this._array.length);
    this.notify(lengthChangedData);
  }

  concat(...items: (T | ConcatArray<T> | ObservableArray<T>)[]): ObservableArray<T> {
    const unwrapped = items.map((item) =>
      item instanceof ObservableArray ? item._array : item,
    ) as (T | ConcatArray<T>)[];
    return new ObservableArray<T>(this._array.concat(...unwrapped));
  }

  slice(start?: number, end?: number): ObservableArray<T> {
    return new ObservableArray<T>(this._array.slice(start, end));
  }

  reverse(): ObservableArray<T> {
    this._array.reverse();
    return this;
  }

  sort(compareFn?: (a: T, b: T) => number): ObservableArray<T> {
    this._array.sort(compareFn);
    return this;
  }

  includes(searchElement: T, fromIndex?: number): boolean {
    return this._array.includes(searchElement, fromIndex);
  }

  find(
    predicate: (value: T, index: number, array: ObservableArray<T>) => unknown,
    thisArg?: unknown,
  ): T | undefined {
    return this._array.find((value, index) => predicate.call(thisArg, value, index, this));
  }

  findIndex(
    predicate: (value: T, index: number, array: ObservableArray<T>) => unknown,
    thisArg?: unknown,
  ): number {
    return this._array.findIndex((value, index) => predicate.call(thisArg, value, index, this));
  }

  indexOf(item: T, fromIndex?: number): number {
    return this._array.indexOf(item, fromIndex);
  }

  lastIndexOf(item: T, fromIndex?: number): number {
    return fromIndex === undefined
      ? this._array.lastIndexOf(item)
      : this._array.lastIndexOf(item, fromIndex);
  }

  every(
    predicate: (value: T, index: number, array: ObservableArray<T>) => unknown,
    thisArg?: unknown,
  ): boolean {
    return this._array.every((value, index) => predicate.call(thisArg, value, index, this));
  }

  some(
    predicate: (value: T, index: number, array: ObservableArray<T>) => unknown,
    thisArg?: unknown,
  ): boolean {
    return this._array.some((value, index) => predicate.call(thisArg, value, index, this));
  }

  forEach(
    callback: (value: T, index: number, array: ObservableArray<T>) => void,
    thisArg?: unknown,
  ): void {
    this._array.forEach((value, index) => callback.call(thisArg, value, index, this));
  }

  map<U>(
    callback: (value: T, index: number, array: ObservableArray<T>) => U,
    thisArg?: unknown,
  ): ObservableArray<U> {
    const result = this._array.map((value, index) => callback.call(thisArg, value, index, this));
    return new ObservableArray<U>(result);
  }

  filter(
    predicate: (value: T, index: number, array: ObservableArray<T>) => unknown,
    thisArg?: unknown,
  ): ObservableArray<T> {
    const result = this._array.filter((value, index) =>
      predicate.call(thisArg, value, index, this),
    );
    return new ObservableArray<T>(result);
  }

  reduce(
    callbackfn: (
      previousValue: T,
      currentValue: T,
      currentIndex: number,
      array: ObservableArray<T>,
    ) => T,
  ): T;
  reduce<U>(
    callbackfn: (
      previousValue: U,
      currentValue: T,
      currentIndex: number,
      array: ObservableArray<T>,
    ) => U,
    initialValue: U,
  ): U;
  reduce<U = T>(
    callbackfn: (
      previousValue: U,
      currentValue: T,
      currentIndex: number,
      array: ObservableArray<T>,
    ) => U,
    initialValue?: U,
  ): U {
    const wrapper = (prev: U, cur: T, idx: number) => callbackfn(prev, cur, idx, this);
    return arguments.length >= 2
      ? this._array.reduce(wrapper, initialValue as U)
      : (this._array.reduce(wrapper as unknown as (prev: T, cur: T, idx: number) => T) as unknown as U);
  }

  reduceRight(
    callbackfn: (
      previousValue: T,
      currentValue: T,
      currentIndex: number,
      array: ObservableArray<T>,
    ) => T,
  ): T;
  reduceRight<U>(
    callbackfn: (
      previousValue: U,
      currentValue: T,
      currentIndex: number,
      array: ObservableArray<T>,
    ) => U,
    initialValue: U,
  ): U;
  reduceRight<U = T>(
    callbackfn: (
      previousValue: U,
      currentValue: T,
      currentIndex: number,
      array: ObservableArray<T>,
    ) => U,
    initialValue?: U,
  ): U {
    const wrapper = (prev: U, cur: T, idx: number) => callbackfn(prev, cur, idx, this);
    return arguments.length >= 2
      ? this._array.reduceRight(wrapper, initialValue as U)
      : (this._array.reduceRight(
          wrapper as unknown as (prev: T, cur: T, idx: number) => T,
        ) as unknown as U);
  }

  toArray(): T[] {
    return this._array.slice();
  }
}
