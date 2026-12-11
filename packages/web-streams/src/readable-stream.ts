import {
  extractHighWaterMark,
  extractSizeAlgorithm,
  type QueuingStrategy,
} from './queuing-strategies.js';
import type { WritableStream } from './writable-stream.js';

export interface UnderlyingSource<R = unknown> {
  start?(controller: ReadableStreamDefaultController<R>): void | PromiseLike<void>;
  pull?(controller: ReadableStreamDefaultController<R>): void | PromiseLike<void>;
  cancel?(reason?: unknown): void | PromiseLike<void>;
}

export interface ReadableStreamReadResult<R> {
  value: R | undefined;
  done: boolean;
}

export interface StreamPipeOptions {
  preventClose?: boolean | undefined;
  preventAbort?: boolean | undefined;
  preventCancel?: boolean | undefined;
  signal?: {
    readonly aborted: boolean;
    readonly reason?: unknown;
    addEventListener(type: string, listener: () => void, options?: { once?: boolean }): void;
    removeEventListener(type: string, listener: () => void): void;
  } | undefined;
}

export interface ReadableWritablePair<R = unknown, W = unknown> {
  readonly readable: ReadableStream<R>;
  readonly writable: WritableStream<W>;
}

interface QueueEntry<R> {
  value: R;
  size: number;
}

interface PendingRead<R> {
  resolve: (result: ReadableStreamReadResult<R>) => void;
  reject: (reason?: unknown) => void;
}

export class ReadableStreamDefaultController<R = unknown> {
  private readonly _stream: ReadableStream<R>;

  /** @internal */
  constructor(stream: ReadableStream<R>) {
    this._stream = stream;
  }

  get desiredSize(): number | null {
    return this._stream._getDesiredSize();
  }

  enqueue(chunk: R): void {
    this._stream._enqueue(chunk);
  }

  close(): void {
    this._stream._close();
  }

  error(reason?: unknown): void {
    this._stream._error(reason);
  }
}

export class ReadableStreamDefaultReader<R = unknown> {
  private _stream: ReadableStream<R> | undefined;
  private _closedResolve!: () => void;
  private _closedReject!: (reason?: unknown) => void;
  readonly closed: Promise<void>;

  /** @internal */
  constructor(stream: ReadableStream<R>) {
    if (stream.locked) {
      throw new TypeError('ReadableStream is already locked to a reader.');
    }
    this._stream = stream;
    this.closed = new Promise<void>((resolve, reject) => {
      this._closedResolve = resolve;
      this._closedReject = reject;
    });
    // Prevent unhandled rejection when caller does not await reader.closed
    this.closed.catch(() => {});
    stream._attachReader(this);
  }

  /** @internal */
  _resolveClosed(): void {
    this._closedResolve();
  }

  /** @internal */
  _rejectClosed(reason: unknown): void {
    this._closedReject(reason);
  }

  read(): Promise<ReadableStreamReadResult<R>> {
    if (!this._stream) {
      return Promise.reject(new TypeError('Reader has been released.'));
    }
    return this._stream._read();
  }

  cancel(reason?: unknown): Promise<void> {
    if (!this._stream) {
      return Promise.reject(new TypeError('Reader has been released.'));
    }
    return this._stream._cancelInternal(reason);
  }

  releaseLock(): void {
    if (!this._stream) {
      return;
    }
    if (this._stream._hasPendingReads()) {
      throw new TypeError('Cannot release lock while there are pending read requests.');
    }
    this._stream._detachReader(this);
    this._stream = undefined;
  }
}

export class ReadableStream<R = unknown> implements AsyncIterable<R> {
  private _state: 'readable' | 'closed' | 'errored' = 'readable';
  private _storedError: unknown = undefined;
  private _closeRequested = false;
  private _started = false;
  private _pulling = false;
  private _pullAgain = false;

  private readonly _source: UnderlyingSource<R>;
  private readonly _hwm: number;
  private readonly _sizeFn: (chunk: R) => number;
  private readonly _queue: QueueEntry<R>[] = [];
  private _queueTotalSize = 0;
  private readonly _pendingReads: PendingRead<R>[] = [];
  private _reader: ReadableStreamDefaultReader<R> | undefined;
  private readonly _controller: ReadableStreamDefaultController<R>;

  constructor(
    underlyingSource: UnderlyingSource<R> = {},
    strategy?: QueuingStrategy<R>,
  ) {
    this._source = underlyingSource;
    this._hwm = extractHighWaterMark(strategy, 1);
    this._sizeFn = extractSizeAlgorithm(strategy);
    this._controller = new ReadableStreamDefaultController(this);

    const startResult = this._source.start?.(this._controller);
    Promise.resolve(startResult).then(
      () => {
        this._started = true;
        this._callPullIfNeeded();
      },
      (err) => {
        this._error(err);
      },
    );
  }

  get locked(): boolean {
    return this._reader !== undefined;
  }

  getReader(): ReadableStreamDefaultReader<R> {
    return new ReadableStreamDefaultReader<R>(this);
  }

  cancel(reason?: unknown): Promise<void> {
    if (this.locked) {
      return Promise.reject(new TypeError('Cannot cancel a locked ReadableStream.'));
    }
    return this._cancelInternal(reason);
  }

  tee(): [ReadableStream<R>, ReadableStream<R>] {
    const reader = this.getReader();
    let reading = false;
    let closedOrErrored = false;
    let canceled1 = false;
    let canceled2 = false;
    let reason1: unknown;
    let reason2: unknown;

    let ctrl1!: ReadableStreamDefaultController<R>;
    let ctrl2!: ReadableStreamDefaultController<R>;

    let cancelResolve!: () => void;
    const cancelPromise = new Promise<void>((resolve) => {
      cancelResolve = resolve;
    });

    const pull = (): void => {
      if (reading || closedOrErrored) return;
      reading = true;
      reader.read().then(
        ({ value, done }) => {
          reading = false;
          if (done) {
            closedOrErrored = true;
            if (!canceled1) ctrl1.close();
            if (!canceled2) ctrl2.close();
            cancelResolve();
            return;
          }
          if (!canceled1) ctrl1.enqueue(value as R);
          if (!canceled2) ctrl2.enqueue(value as R);
        },
        (err) => {
          reading = false;
          closedOrErrored = true;
          if (!canceled1) ctrl1.error(err);
          if (!canceled2) ctrl2.error(err);
          cancelResolve();
        },
      );
    };

    const branch1 = new ReadableStream<R>({
      start(c) {
        ctrl1 = c;
      },
      pull,
      cancel(reason) {
        canceled1 = true;
        reason1 = reason;
        if (canceled2) {
          return reader.cancel([reason1, reason2]).then(() => cancelResolve());
        }
        return cancelPromise;
      },
    });

    const branch2 = new ReadableStream<R>({
      start(c) {
        ctrl2 = c;
      },
      pull,
      cancel(reason) {
        canceled2 = true;
        reason2 = reason;
        if (canceled1) {
          return reader.cancel([reason1, reason2]).then(() => cancelResolve());
        }
        return cancelPromise;
      },
    });

    return [branch1, branch2];
  }

  async pipeTo(
    destination: WritableStream<R>,
    options: StreamPipeOptions = {},
  ): Promise<void> {
    if (this.locked) {
      throw new TypeError('Cannot pipeTo from a locked ReadableStream.');
    }
    if (destination.locked) {
      throw new TypeError('Cannot pipeTo into a locked WritableStream.');
    }

    const reader = this.getReader();
    const writer = destination.getWriter();
    const { preventClose = false, preventAbort = false, preventCancel = false, signal } = options;

    try {
      while (true) {
        if (signal?.aborted) {
          const reason = signal.reason ?? new Error('Stream pipe aborted.');
          if (!preventAbort) await writer.abort(reason);
          if (!preventCancel) await reader.cancel(reason);
          throw reason;
        }

        await writer.ready;
        const { value, done } = await reader.read();
        if (done) {
          if (!preventClose) {
            await writer.close();
          }
          break;
        }
        await writer.write(value as R);
      }
    } catch (err) {
      if (!preventAbort) {
        try {
          await writer.abort(err);
        } catch {
          // ignore secondary abort error
        }
      }
      if (!preventCancel) {
        try {
          await reader.cancel(err);
        } catch {
          // ignore secondary cancel error
        }
      }
      throw err;
    } finally {
      try {
        writer.releaseLock();
      } catch {
        // ignore if already released
      }
      try {
        reader.releaseLock();
      } catch {
        // ignore if already released
      }
    }
  }

  pipeThrough<T>(
    transform: ReadableWritablePair<T, R>,
    options?: StreamPipeOptions,
  ): ReadableStream<T> {
    const pipePromise = this.pipeTo(transform.writable, options);
    pipePromise.catch(() => {});
    return transform.readable;
  }

  async *values(options: { preventCancel?: boolean } = {}): AsyncIterableIterator<R> {
    const reader = this.getReader();
    try {
      while (true) {
        const { value, done } = await reader.read();
        if (done) {
          return;
        }
        yield value as R;
      }
    } finally {
      if (!options.preventCancel) {
        await reader.cancel().catch(() => {});
      }
      reader.releaseLock();
    }
  }

  [Symbol.asyncIterator](): AsyncIterableIterator<R> {
    return this.values();
  }

  /** @internal */
  _attachReader(reader: ReadableStreamDefaultReader<R>): void {
    this._reader = reader;
    if (this._state === 'closed') {
      reader._resolveClosed();
    } else if (this._state === 'errored') {
      reader._rejectClosed(this._storedError);
    }
  }

  /** @internal */
  _detachReader(reader: ReadableStreamDefaultReader<R>): void {
    if (this._reader === reader) {
      this._reader = undefined;
    }
  }

  /** @internal */
  _hasPendingReads(): boolean {
    return this._pendingReads.length > 0;
  }

  /** @internal */
  _getDesiredSize(): number | null {
    if (this._state === 'errored') return null;
    if (this._state === 'closed') return 0;
    return this._hwm - this._queueTotalSize;
  }

  /** @internal */
  _enqueue(chunk: R): void {
    if (this._closeRequested || this._state !== 'readable') {
      throw new TypeError('Cannot enqueue into a closed or errored ReadableStream.');
    }

    if (this._pendingReads.length > 0) {
      const req = this._pendingReads.shift()!;
      req.resolve({ value: chunk, done: false });
    } else {
      let chunkSize: number;
      try {
        chunkSize = this._sizeFn(chunk);
      } catch (err) {
        this._error(err);
        throw err;
      }
      this._queue.push({ value: chunk, size: chunkSize });
      this._queueTotalSize += chunkSize;
    }

    this._callPullIfNeeded();
  }

  /** @internal */
  _close(): void {
    if (this._closeRequested || this._state !== 'readable') {
      return;
    }
    this._closeRequested = true;
    if (this._queue.length === 0) {
      this._finishClose();
    }
  }

  /** @internal */
  _error(reason: unknown): void {
    if (this._state !== 'readable') {
      return;
    }
    this._state = 'errored';
    this._storedError = reason;
    this._queue.length = 0;
    this._queueTotalSize = 0;

    while (this._pendingReads.length > 0) {
      this._pendingReads.shift()!.reject(reason);
    }
    this._reader?._rejectClosed(reason);
  }

  /** @internal */
  _read(): Promise<ReadableStreamReadResult<R>> {
    if (this._state === 'closed') {
      return Promise.resolve({ value: undefined, done: true });
    }
    if (this._state === 'errored') {
      return Promise.reject(this._storedError);
    }

    if (this._queue.length > 0) {
      const entry = this._queue.shift()!;
      this._queueTotalSize = Math.max(0, this._queueTotalSize - entry.size);
      if (this._closeRequested && this._queue.length === 0) {
        this._finishClose();
      } else {
        this._callPullIfNeeded();
      }
      return Promise.resolve({ value: entry.value, done: false });
    }

    return new Promise<ReadableStreamReadResult<R>>((resolve, reject) => {
      this._pendingReads.push({ resolve, reject });
      this._callPullIfNeeded();
    });
  }

  /** @internal */
  _cancelInternal(reason?: unknown): Promise<void> {
    if (this._state === 'closed') {
      return Promise.resolve();
    }
    if (this._state === 'errored') {
      return Promise.reject(this._storedError);
    }
    this._queue.length = 0;
    this._queueTotalSize = 0;
    this._finishClose();
    return Promise.resolve(this._source.cancel?.(reason)).then(() => undefined);
  }

  private _finishClose(): void {
    this._state = 'closed';
    while (this._pendingReads.length > 0) {
      this._pendingReads.shift()!.resolve({ value: undefined, done: true });
    }
    this._reader?._resolveClosed();
  }

  private _shouldCallPull(): boolean {
    if (this._state !== 'readable' || this._closeRequested || !this._started) {
      return false;
    }
    if (this._pendingReads.length > 0) {
      return true;
    }
    const desired = this._getDesiredSize();
    return desired !== null && desired > 0;
  }

  private _callPullIfNeeded(): void {
    if (!this._source.pull || !this._shouldCallPull()) {
      return;
    }
    if (this._pulling) {
      this._pullAgain = true;
      return;
    }
    this._pulling = true;
    Promise.resolve(this._source.pull(this._controller)).then(
      () => {
        this._pulling = false;
        if (this._pullAgain) {
          this._pullAgain = false;
          this._callPullIfNeeded();
        }
      },
      (err) => {
        this._pulling = false;
        this._error(err);
      },
    );
  }
}
