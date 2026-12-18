/**
 * Legacy `@nativescript/core` `VirtualArray<T>` compatibility shim for on-demand paged loading.
 */

import { ChangeType, Observable, type ChangedData, type EventData } from './observable.js';

export interface ItemsLoading extends EventData {
  /** Start index of the requested unloaded range. */
  index: number;
  /** Number of consecutive unloaded items requested. */
  count: number;
}

export class VirtualArray<T> extends Observable {
  static readonly changeEvent = ChangeType.Change;
  static readonly itemsLoadingEvent = 'itemsLoading';

  private _requestedIndexes: number[] = [];
  private _loadedIndexes: number[] = [];
  private _length: number;
  private _cache: Record<number, T> = Object.create(null);
  private _loadSize = 0;

  constructor(length = 0) {
    super();
    this._length = length;
  }

  get length(): number {
    return this._length;
  }

  set length(value: number) {
    if (this._length !== value) {
      const index = this._length;
      const count = value - this._length;
      this._length = value;

      this.notify<ChangedData<T>>({
        eventName: VirtualArray.changeEvent,
        object: this,
        action: count > 0 ? ChangeType.Add : ChangeType.Delete,
        index,
        removed: new Array<T>(count < 0 ? Math.abs(count) : 0),
        addedCount: count > 0 ? count : 0,
      });
    }
  }

  get loadSize(): number {
    return this._loadSize;
  }

  set loadSize(value: number) {
    this._loadSize = value;
  }

  getItem(index: number): T {
    const item = this._cache[index];

    if (item === undefined) {
      if (
        index >= 0 &&
        index < this._length &&
        this._requestedIndexes.indexOf(index) < 0 &&
        this._loadedIndexes.indexOf(index) < 0
      ) {
        this.requestItems(index);
      }
    }

    return item as T;
  }

  setItem(index: number, value: T): void {
    if (this._cache[index] !== value) {
      this.load(index, [value]);
    }
  }

  load(index: number, items: readonly T[]): void {
    for (let i = 0; i < items.length; i++) {
      const itemIndex = index + i;
      this._cache[itemIndex] = items[i] as T;

      const reqIdx = this._requestedIndexes.indexOf(itemIndex);
      if (reqIdx !== -1) {
        this._requestedIndexes.splice(reqIdx, 1);
      }

      if (this._loadedIndexes.indexOf(itemIndex) < 0) {
        this._loadedIndexes.push(itemIndex);
      }
    }

    // Clear requested-but-unloaded indexes from the same page request.
    if (this._requestedIndexes.length > 0 && this._loadSize > items.length) {
      for (let i = 0; i < this._loadSize - items.length; i++) {
        const reqIdx = this._requestedIndexes.indexOf(index + i);
        if (reqIdx !== -1) {
          this._requestedIndexes.splice(reqIdx, 1);
        }
      }
    }

    this.notify<ChangedData<T>>({
      eventName: VirtualArray.changeEvent,
      object: this,
      action: ChangeType.Update,
      index,
      removed: new Array<T>(items.length),
      addedCount: items.length,
    });
  }

  private requestItems(index: number): void {
    const pageIndex =
      this._loadSize > 0 ? this._loadSize * Math.floor(index / this._loadSize) : index;
    const batchSize = this._loadSize > 0 ? this._loadSize : 1;

    let count = 0;
    let start = -1;

    for (let i = 0; i < batchSize; i++) {
      const itemIndex = pageIndex + i;
      if (itemIndex >= this._length) {
        break;
      }

      if (this._loadedIndexes.indexOf(itemIndex) < 0) {
        if (start < 0) {
          start = itemIndex;
        }
        if (this._requestedIndexes.indexOf(itemIndex) < 0) {
          this._requestedIndexes.push(itemIndex);
        }
        count++;
      } else {
        if (count > 0) {
          this.notify<ItemsLoading>({
            eventName: VirtualArray.itemsLoadingEvent,
            object: this,
            index: start,
            count,
          });
        }
        start = -1;
        count = 0;
      }
    }

    if (start >= 0 && count > 0) {
      this.notify<ItemsLoading>({
        eventName: VirtualArray.itemsLoadingEvent,
        object: this,
        index: start,
        count,
      });
    }
  }
}
