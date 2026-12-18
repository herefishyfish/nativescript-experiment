/**
 * `@nativescript/core/ui/image-cache`-compatible LRU `Cache` with concurrent
 * download throttling, request deduplication, and lightweight event support
 * (zero UI dependencies).
 */

import { ImageSource } from './image-source.js';

export interface DownloadRequest {
  url: string;
  key: string;
  completed?: ((image: unknown, key: string) => void) | undefined;
  error?: ((key: string) => void) | undefined;
}

export interface CacheEventData {
  eventName: string;
  object: Cache;
}

export interface DownloadedData extends CacheEventData {
  key: string;
  image: unknown;
}

export interface DownloadError extends CacheEventData {
  key: string;
  error: Error;
}

type ListenerEntry = {
  callback: (args: any) => void;
  thisArg: unknown;
};

const DEFAULT_MAX_ENTRIES = 100;

export class Cache {
  public static readonly downloadedEvent = 'downloaded' as const;
  public static readonly downloadErrorEvent = 'downloadError' as const;

  public placeholder: ImageSource | undefined;
  public maxRequests = 5;

  private _maxEntries: number;
  private _enabled = true;
  private _entries = new Map<string, unknown>();
  private _pendingDownloads = new Map<string, DownloadRequest>();
  private _queue: DownloadRequest[] = [];
  private _currentDownloads = 0;
  private _listeners = new Map<string, ListenerEntry[]>();

  constructor(maxEntries = DEFAULT_MAX_ENTRIES) {
    this._maxEntries = Math.max(1, Math.floor(maxEntries));
  }

  public get maxEntries(): number {
    return this._maxEntries;
  }

  public set maxEntries(value: number) {
    this._maxEntries = Math.max(1, Math.floor(value));
    this._evictIfNeeded();
  }

  public get size(): number {
    return this._entries.size;
  }

  // ---- Lightweight event emitter (Observable-compatible subset) -----------

  public on(event: 'downloaded', callback: (args: DownloadedData) => void, thisArg?: unknown): void;
  public on(event: 'downloadError', callback: (args: DownloadError) => void, thisArg?: unknown): void;
  public on(eventNames: string, callback: (args: CacheEventData) => void, thisArg?: unknown): void;
  public on(eventNames: string, callback: (args: any) => void, thisArg?: unknown): void {
    this.addEventListener(eventNames, callback, thisArg);
  }

  public addEventListener(
    eventNames: string,
    callback: (args: any) => void,
    thisArg?: unknown,
  ): void {
    for (const rawName of eventNames.split(',')) {
      const name = rawName.trim();
      if (!name) continue;
      let list = this._listeners.get(name);
      if (!list) {
        list = [];
        this._listeners.set(name, list);
      }
      list.push({ callback, thisArg });
    }
  }

  public off(eventNames: string, callback?: (args: any) => void, thisArg?: unknown): void {
    this.removeEventListener(eventNames, callback, thisArg);
  }

  public removeEventListener(
    eventNames: string,
    callback?: (args: any) => void,
    thisArg?: unknown,
  ): void {
    for (const rawName of eventNames.split(',')) {
      const name = rawName.trim();
      if (!name) continue;
      if (!callback) {
        this._listeners.delete(name);
        continue;
      }
      const list = this._listeners.get(name);
      if (!list) continue;
      const filtered = list.filter(
        (entry) => entry.callback !== callback || (thisArg !== undefined && entry.thisArg !== thisArg),
      );
      if (filtered.length === 0) {
        this._listeners.delete(name);
      } else {
        this._listeners.set(name, filtered);
      }
    }
  }

  public hasListeners(eventName: string): boolean {
    const list = this._listeners.get(eventName);
    return Boolean(list && list.length > 0);
  }

  public notify(data: CacheEventData): void {
    const list = this._listeners.get(data.eventName);
    if (!list || list.length === 0) {
      return;
    }
    for (const entry of list.slice()) {
      if (entry.thisArg) {
        entry.callback.call(entry.thisArg, data);
      } else {
        entry.callback(data);
      }
    }
  }

  // ---- LRU cache operations -----------------------------------------------

  public get(key: string): unknown {
    if (!this._entries.has(key)) {
      return undefined;
    }
    const value = this._entries.get(key);
    // Refresh recency order for LRU eviction
    this._entries.delete(key);
    this._entries.set(key, value);
    return value;
  }

  public set(key: string, image: unknown): void {
    if (!key || image === null || image === undefined) {
      return;
    }
    if (this._entries.has(key)) {
      this._entries.delete(key);
    }
    this._entries.set(key, image);
    this._evictIfNeeded();
  }

  public remove(key: string): void {
    this._entries.delete(key);
  }

  public clear(): void {
    this._entries.clear();
  }

  private _evictIfNeeded(): void {
    while (this._entries.size > this._maxEntries) {
      const oldestKey = this._entries.keys().next().value;
      if (oldestKey === undefined) {
        break;
      }
      this._entries.delete(oldestKey);
    }
  }

  // ---- Download queue & deduplication -------------------------------------

  public enableDownload(): void {
    if (this._enabled) {
      return;
    }

    this._enabled = true;
    while (this._queue.length > 0 && this._currentDownloads < this.maxRequests) {
      const request = this._queue.pop();
      if (request && !this._pendingDownloads.has(request.key)) {
        this._download(request);
      }
    }
  }

  public disableDownload(): void {
    if (!this._enabled) {
      return;
    }
    this._enabled = false;
  }

  public push(request: DownloadRequest): void {
    this._addRequest(request, true);
  }

  public enqueue(request: DownloadRequest): void {
    this._addRequest(request, false);
  }

  private _addRequest(request: DownloadRequest, onTop: boolean): void {
    const pending = this._pendingDownloads.get(request.key);
    if (pending) {
      this._mergeRequests(pending, request);
      return;
    }

    const queued = this._queue.find((item) => item.key === request.key);
    if (queued) {
      this._mergeRequests(queued, request);
      return;
    }

    if (this._shouldDownload(request, onTop)) {
      this._download(request);
    }
  }

  private _mergeRequests(existingRequest: DownloadRequest, newRequest: DownloadRequest): void {
    if (existingRequest.completed) {
      if (newRequest.completed) {
        const existingCompleted = existingRequest.completed;
        const nextCompleted = newRequest.completed;
        existingRequest.completed = (result: unknown, key: string) => {
          existingCompleted(result, key);
          nextCompleted(result, key);
        };
      }
    } else if (newRequest.completed) {
      existingRequest.completed = newRequest.completed;
    }

    if (existingRequest.error) {
      if (newRequest.error) {
        const existingError = existingRequest.error;
        const nextError = newRequest.error;
        existingRequest.error = (key: string) => {
          existingError(key);
          nextError(key);
        };
      }
    } else if (newRequest.error) {
      existingRequest.error = newRequest.error;
    }
  }

  private _shouldDownload(request: DownloadRequest, onTop: boolean): boolean {
    if (this.get(request.key) !== undefined || this._pendingDownloads.has(request.key)) {
      return false;
    }

    if (this._currentDownloads >= this.maxRequests || !this._enabled) {
      const cloned: DownloadRequest = { ...request };
      if (onTop) {
        this._queue.push(cloned);
      } else {
        this._queue.unshift(cloned);
      }
      return false;
    }

    return true;
  }

  private _download(request: DownloadRequest): void {
    const cloned: DownloadRequest = { ...request };
    this._currentDownloads++;
    this._pendingDownloads.set(cloned.key, cloned);
    this._downloadCore(cloned);
  }

  public _downloadCore(request: DownloadRequest): void {
    ImageSource.fromUrl(request.url).then(
      (imageSource) => {
        this._onDownloadCompleted(request.key, imageSource.android ?? imageSource);
      },
      (err: unknown) => {
        this._onDownloadError(
          request.key,
          err instanceof Error ? err : new Error(String(err)),
        );
      },
    );
  }

  public _onDownloadCompleted(key: string, image: unknown): void {
    const request = this._pendingDownloads.get(key);
    if (!request) {
      return;
    }

    this.set(request.key, image);
    this._currentDownloads = Math.max(0, this._currentDownloads - 1);
    this._pendingDownloads.delete(request.key);

    try {
      if (request.completed) {
        request.completed(image, request.key);
      }

      if (this.hasListeners(Cache.downloadedEvent)) {
        const data: DownloadedData = {
          eventName: Cache.downloadedEvent,
          object: this,
          key,
          image,
        };
        this.notify(data);
      }
    } finally {
      this._updateQueue();
    }
  }

  public _onDownloadError(key: string, err: Error): void {
    const request = this._pendingDownloads.get(key);
    if (!request) {
      return;
    }

    this._currentDownloads = Math.max(0, this._currentDownloads - 1);
    this._pendingDownloads.delete(request.key);

    try {
      if (request.error) {
        request.error(request.key);
      }

      if (this.hasListeners(Cache.downloadErrorEvent)) {
        const data: DownloadError = {
          eventName: Cache.downloadErrorEvent,
          object: this,
          key,
          error: err,
        };
        this.notify(data);
      }
    } finally {
      this._updateQueue();
    }
  }

  private _updateQueue(): void {
    if (!this._enabled || this._queue.length === 0 || this._currentDownloads >= this.maxRequests) {
      return;
    }

    const request = this._queue.pop();
    if (request) {
      this._download(request);
    }
  }
}
