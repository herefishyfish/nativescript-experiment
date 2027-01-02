export interface AbortSignalLike {
  readonly aborted: boolean;
  readonly reason?: unknown;
  addEventListener(type: string, listener: () => void, options?: { once?: boolean }): void;
  removeEventListener(type: string, listener: () => void): void;
}

export interface SubscriptionObserver<T> {
  next?: ((value: T) => void) | undefined;
  error?: ((err: unknown) => void) | undefined;
  complete?: (() => void) | undefined;
}

export type ObserverInput<T> = SubscriptionObserver<T> | ((value: T) => void);

export interface SubscribeOptions {
  signal?: AbortSignalLike | undefined;
}

export type SubscribeCallback<T> = (subscriber: Subscriber<T>) => void;

export type ObservableInput<T> =
  | Observable<T>
  | AsyncIterable<T>
  | Iterable<T>
  | PromiseLike<T>;

class InternalSignal implements AbortSignalLike {
  private _aborted = false;
  private _reason: unknown = undefined;
  private readonly _listeners = new Set<() => void>();

  get aborted(): boolean {
    return this._aborted;
  }

  get reason(): unknown {
    return this._reason;
  }

  addEventListener(type: string, listener: () => void): void {
    if (type !== 'abort' || this._aborted) {
      return;
    }
    this._listeners.add(listener);
  }

  removeEventListener(type: string, listener: () => void): void {
    if (type !== 'abort') {
      return;
    }
    this._listeners.delete(listener);
  }

  abort(reason?: unknown): void {
    if (this._aborted) {
      return;
    }
    this._aborted = true;
    if (reason !== undefined) {
      this._reason = reason;
    } else {
      const err = new Error('Subscription aborted.');
      err.name = 'AbortError';
      this._reason = err;
    }
    const snapshot = Array.from(this._listeners);
    this._listeners.clear();
    for (const listener of snapshot) {
      listener();
    }
  }
}

function createAbortError(reason?: unknown): unknown {
  if (reason !== undefined) {
    return reason;
  }
  const err = new Error('The operation was aborted.');
  err.name = 'AbortError';
  return err;
}

export class Subscriber<T> {
  private _active = true;
  private readonly _observer: SubscriptionObserver<T>;
  private readonly _signal: InternalSignal;
  private readonly _teardowns: Array<() => void> = [];
  private _externalCleanup: (() => void) | undefined;

  /** @internal */
  constructor(observer: SubscriptionObserver<T>, externalSignal?: AbortSignalLike) {
    this._observer = observer;
    this._signal = new InternalSignal();

    if (externalSignal) {
      if (externalSignal.aborted) {
        this._close(externalSignal.reason);
      } else {
        const onAbort = (): void => {
          this._close(externalSignal.reason);
        };
        externalSignal.addEventListener('abort', onAbort, { once: true });
        this._externalCleanup = () => {
          externalSignal.removeEventListener('abort', onAbort);
        };
      }
    }
  }

  get active(): boolean {
    return this._active;
  }

  get signal(): AbortSignalLike {
    return this._signal;
  }

  next(value: T): void {
    if (!this._active) {
      return;
    }
    this._observer.next?.(value);
  }

  error(err: unknown): void {
    if (!this._active) {
      return;
    }
    this._close(err);
    if (this._observer.error) {
      this._observer.error(err);
    } else {
      queueMicrotask(() => {
        throw err;
      });
    }
  }

  complete(): void {
    if (!this._active) {
      return;
    }
    this._close();
    this._observer.complete?.();
  }

  addTeardown(teardown: () => void): void {
    if (typeof teardown !== 'function') {
      throw new TypeError('Teardown must be a function.');
    }
    if (!this._active) {
      teardown();
      return;
    }
    this._teardowns.push(teardown);
  }

  /** @internal */
  _close(reason?: unknown): void {
    if (!this._active) {
      return;
    }
    this._active = false;
    this._externalCleanup?.();
    this._externalCleanup = undefined;
    this._signal.abort(reason);

    // LIFO teardown execution per WICG Observable spec
    while (this._teardowns.length > 0) {
      const fn = this._teardowns.pop()!;
      fn();
    }
  }
}

function normalizeObserver<T>(observer?: ObserverInput<T>): SubscriptionObserver<T> {
  if (typeof observer === 'function') {
    return { next: observer };
  }
  return observer ?? {};
}

export class Observable<T> {
  private readonly _subscribe: SubscribeCallback<T>;

  constructor(subscribe: SubscribeCallback<T>) {
    if (typeof subscribe !== 'function') {
      throw new TypeError("Failed to construct 'Observable': subscribe callback must be a function.");
    }
    this._subscribe = subscribe;
  }

  subscribe(observer?: ObserverInput<T>, options?: SubscribeOptions): void {
    const normalized = normalizeObserver(observer);
    const subscriber = new Subscriber<T>(normalized, options?.signal);
    if (!subscriber.active) {
      return;
    }
    try {
      this._subscribe(subscriber);
    } catch (err) {
      subscriber.error(err);
    }
  }

  map<U>(mapper: (value: T, index: number) => U): Observable<U> {
    return new Observable<U>((subscriber) => {
      let idx = 0;
      this.subscribe(
        {
          next(value) {
            let mapped: U;
            try {
              mapped = mapper(value, idx++);
            } catch (err) {
              subscriber.error(err);
              return;
            }
            subscriber.next(mapped);
          },
          error(err) {
            subscriber.error(err);
          },
          complete() {
            subscriber.complete();
          },
        },
        { signal: subscriber.signal },
      );
    });
  }

  filter<S extends T>(predicate: (value: T, index: number) => value is S): Observable<S>;
  filter(predicate: (value: T, index: number) => boolean): Observable<T>;
  filter(predicate: (value: T, index: number) => boolean): Observable<T> {
    return new Observable<T>((subscriber) => {
      let idx = 0;
      this.subscribe(
        {
          next(value) {
            let matches: boolean;
            try {
              matches = Boolean(predicate(value, idx++));
            } catch (err) {
              subscriber.error(err);
              return;
            }
            if (matches) {
              subscriber.next(value);
            }
          },
          error(err) {
            subscriber.error(err);
          },
          complete() {
            subscriber.complete();
          },
        },
        { signal: subscriber.signal },
      );
    });
  }

  take(amount: number): Observable<T> {
    const limit = Math.max(0, Math.trunc(Number(amount)));
    return new Observable<T>((subscriber) => {
      if (limit === 0) {
        subscriber.complete();
        return;
      }
      let remaining = limit;
      this.subscribe(
        {
          next(value) {
            subscriber.next(value);
            remaining--;
            if (remaining <= 0) {
              subscriber.complete();
            }
          },
          error(err) {
            subscriber.error(err);
          },
          complete() {
            subscriber.complete();
          },
        },
        { signal: subscriber.signal },
      );
    });
  }

  drop(amount: number): Observable<T> {
    const skip = Math.max(0, Math.trunc(Number(amount)));
    return new Observable<T>((subscriber) => {
      let remaining = skip;
      this.subscribe(
        {
          next(value) {
            if (remaining > 0) {
              remaining--;
              return;
            }
            subscriber.next(value);
          },
          error(err) {
            subscriber.error(err);
          },
          complete() {
            subscriber.complete();
          },
        },
        { signal: subscriber.signal },
      );
    });
  }

  flatMap<U>(mapper: (value: T, index: number) => ObservableInput<U>): Observable<U> {
    return new Observable<U>((subscriber) => {
      let idx = 0;
      let outerCompleted = false;
      let activeInner = 0;
      const queue: T[] = [];

      const checkComplete = (): void => {
        if (outerCompleted && activeInner === 0 && queue.length === 0) {
          subscriber.complete();
        }
      };

      const processNext = (value: T): void => {
        let inner: Observable<U>;
        try {
          inner = Observable.from(mapper(value, idx++));
        } catch (err) {
          subscriber.error(err);
          return;
        }
        activeInner++;
        inner.subscribe(
          {
            next(innerVal) {
              subscriber.next(innerVal);
            },
            error(err) {
              subscriber.error(err);
            },
            complete() {
              activeInner--;
              if (queue.length > 0 && subscriber.active) {
                processNext(queue.shift()!);
              } else {
                checkComplete();
              }
            },
          },
          { signal: subscriber.signal },
        );
      };

      this.subscribe(
        {
          next(value) {
            if (activeInner > 0) {
              queue.push(value);
            } else {
              processNext(value);
            }
          },
          error(err) {
            subscriber.error(err);
          },
          complete() {
            outerCompleted = true;
            checkComplete();
          },
        },
        { signal: subscriber.signal },
      );
    });
  }

  switchMap<U>(mapper: (value: T, index: number) => ObservableInput<U>): Observable<U> {
    return new Observable<U>((subscriber) => {
      let idx = 0;
      let outerCompleted = false;
      let activeInnerSignal: InternalSignal | undefined;

      subscriber.addTeardown(() => {
        activeInnerSignal?.abort();
        activeInnerSignal = undefined;
      });

      this.subscribe(
        {
          next(value) {
            if (activeInnerSignal) {
              activeInnerSignal.abort();
              activeInnerSignal = undefined;
            }

            let inner: Observable<U>;
            try {
              inner = Observable.from(mapper(value, idx++));
            } catch (err) {
              subscriber.error(err);
              return;
            }

            const innerSignal = new InternalSignal();
            activeInnerSignal = innerSignal;

            inner.subscribe(
              {
                next(innerVal) {
                  subscriber.next(innerVal);
                },
                error(err) {
                  if (activeInnerSignal === innerSignal) {
                    activeInnerSignal = undefined;
                  }
                  subscriber.error(err);
                },
                complete() {
                  if (activeInnerSignal === innerSignal) {
                    activeInnerSignal = undefined;
                    if (outerCompleted) {
                      subscriber.complete();
                    }
                  }
                },
              },
              { signal: innerSignal },
            );
          },
          error(err) {
            subscriber.error(err);
          },
          complete() {
            outerCompleted = true;
            if (!activeInnerSignal) {
              subscriber.complete();
            }
          },
        },
        { signal: subscriber.signal },
      );
    });
  }

  catch<U>(callback: (error: unknown) => ObservableInput<U>): Observable<T | U> {
    return new Observable<T | U>((subscriber) => {
      this.subscribe(
        {
          next(value) {
            subscriber.next(value);
          },
          error(err) {
            let fallback: Observable<U>;
            try {
              fallback = Observable.from(callback(err));
            } catch (callbackErr) {
              subscriber.error(callbackErr);
              return;
            }
            fallback.subscribe(
              {
                next(v) {
                  subscriber.next(v);
                },
                error(e) {
                  subscriber.error(e);
                },
                complete() {
                  subscriber.complete();
                },
              },
              { signal: subscriber.signal },
            );
          },
          complete() {
            subscriber.complete();
          },
        },
        { signal: subscriber.signal },
      );
    });
  }

  finally(callback: () => void): Observable<T> {
    return new Observable<T>((subscriber) => {
      let called = false;
      const runOnce = (): void => {
        if (called) return;
        called = true;
        callback();
      };

      subscriber.addTeardown(runOnce);

      this.subscribe(
        {
          next(value) {
            subscriber.next(value);
          },
          error(err) {
            try {
              runOnce();
            } catch (cbErr) {
              subscriber.error(cbErr);
              return;
            }
            subscriber.error(err);
          },
          complete() {
            try {
              runOnce();
            } catch (cbErr) {
              subscriber.error(cbErr);
              return;
            }
            subscriber.complete();
          },
        },
        { signal: subscriber.signal },
      );
    });
  }

  toArray(options?: SubscribeOptions): Promise<T[]> {
    return new Promise<T[]>((resolve, reject) => {
      if (options?.signal?.aborted) {
        reject(createAbortError(options.signal.reason));
        return;
      }

      const values: T[] = [];
      const onAbort = (): void => {
        reject(createAbortError(options?.signal?.reason));
      };
      options?.signal?.addEventListener('abort', onAbort, { once: true });

      this.subscribe(
        {
          next(value) {
            values.push(value);
          },
          error(err) {
            options?.signal?.removeEventListener('abort', onAbort);
            reject(err);
          },
          complete() {
            options?.signal?.removeEventListener('abort', onAbort);
            resolve(values);
          },
        },
        options,
      );
    });
  }

  first(options?: SubscribeOptions): Promise<T> {
    return new Promise<T>((resolve, reject) => {
      if (options?.signal?.aborted) {
        reject(createAbortError(options.signal.reason));
        return;
      }

      const internal = new InternalSignal();
      let settled = false;

      const onExternalAbort = (): void => {
        if (settled) return;
        settled = true;
        internal.abort(options?.signal?.reason);
        reject(createAbortError(options?.signal?.reason));
      };
      options?.signal?.addEventListener('abort', onExternalAbort, { once: true });

      this.subscribe(
        {
          next(value) {
            if (settled) return;
            settled = true;
            options?.signal?.removeEventListener('abort', onExternalAbort);
            internal.abort();
            resolve(value);
          },
          error(err) {
            if (settled) return;
            settled = true;
            options?.signal?.removeEventListener('abort', onExternalAbort);
            reject(err);
          },
          complete() {
            if (settled) return;
            settled = true;
            options?.signal?.removeEventListener('abort', onExternalAbort);
            reject(new RangeError('Observable completed without emitting any values.'));
          },
        },
        { signal: internal },
      );
    });
  }

  last(options?: SubscribeOptions): Promise<T> {
    return new Promise<T>((resolve, reject) => {
      if (options?.signal?.aborted) {
        reject(createAbortError(options.signal.reason));
        return;
      }

      let hasValue = false;
      let lastValue!: T;

      const onAbort = (): void => {
        reject(createAbortError(options?.signal?.reason));
      };
      options?.signal?.addEventListener('abort', onAbort, { once: true });

      this.subscribe(
        {
          next(value) {
            hasValue = true;
            lastValue = value;
          },
          error(err) {
            options?.signal?.removeEventListener('abort', onAbort);
            reject(err);
          },
          complete() {
            options?.signal?.removeEventListener('abort', onAbort);
            if (!hasValue) {
              reject(new RangeError('Observable completed without emitting any values.'));
            } else {
              resolve(lastValue);
            }
          },
        },
        options,
      );
    });
  }

  forEach(
    callback: (value: T, index: number) => void,
    options?: SubscribeOptions,
  ): Promise<void> {
    return new Promise<void>((resolve, reject) => {
      if (options?.signal?.aborted) {
        reject(createAbortError(options.signal.reason));
        return;
      }

      const internal = new InternalSignal();
      let idx = 0;

      const onAbort = (): void => {
        internal.abort(options?.signal?.reason);
        reject(createAbortError(options?.signal?.reason));
      };
      options?.signal?.addEventListener('abort', onAbort, { once: true });

      this.subscribe(
        {
          next(value) {
            try {
              callback(value, idx++);
            } catch (err) {
              options?.signal?.removeEventListener('abort', onAbort);
              internal.abort(err);
              reject(err);
            }
          },
          error(err) {
            options?.signal?.removeEventListener('abort', onAbort);
            reject(err);
          },
          complete() {
            options?.signal?.removeEventListener('abort', onAbort);
            resolve();
          },
        },
        { signal: internal },
      );
    });
  }

  static from<T>(value: ObservableInput<T>): Observable<T> {
    if (value instanceof Observable) {
      return value;
    }

    if (value !== null && (typeof value === 'object' || typeof value === 'function')) {
      const asyncIterFn = (value as { [Symbol.asyncIterator]?: () => AsyncIterator<T> })[
        Symbol.asyncIterator
      ];
      if (typeof asyncIterFn === 'function') {
        return new Observable<T>((subscriber) => {
          const iterator = asyncIterFn.call(value);
          (async () => {
            try {
              while (subscriber.active) {
                const { value: item, done } = await iterator.next();
                if (!subscriber.active) break;
                if (done) {
                  subscriber.complete();
                  return;
                }
                subscriber.next(item);
              }
            } catch (err) {
              subscriber.error(err);
            }
          })();
        });
      }

      const iterFn = (value as { [Symbol.iterator]?: () => Iterator<T> })[Symbol.iterator];
      if (typeof iterFn === 'function') {
        return new Observable<T>((subscriber) => {
          for (const item of value as Iterable<T>) {
            if (!subscriber.active) {
              return;
            }
            subscriber.next(item);
          }
          subscriber.complete();
        });
      }

      if (typeof (value as PromiseLike<T>).then === 'function') {
        return new Observable<T>((subscriber) => {
          (value as PromiseLike<T>).then(
            (resolved) => {
              subscriber.next(resolved);
              subscriber.complete();
            },
            (err) => {
              subscriber.error(err);
            },
          );
        });
      }
    }

    throw new TypeError("Failed to execute 'from' on 'Observable': Cannot convert value to Observable.");
  }
}
