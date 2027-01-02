import {
  extractHighWaterMark,
  extractSizeAlgorithm,
  type QueuingStrategy,
} from './queuing-strategies.js';

export interface UnderlyingSink<W = unknown> {
  start?(controller: WritableStreamDefaultController): void | PromiseLike<void>;
  write?(chunk: W, controller: WritableStreamDefaultController): void | PromiseLike<void>;
  close?(): void | PromiseLike<void>;
  abort?(reason?: unknown): void | PromiseLike<void>;
}

export class WritableStreamDefaultController {
  private readonly _stream: WritableStream<unknown>;

  /** @internal */
  constructor(stream: WritableStream<unknown>) {
    this._stream = stream;
  }

  error(reason?: unknown): void {
    this._stream._errorInternal(reason);
  }
}

export class WritableStreamDefaultWriter<W = unknown> {
  private _stream: WritableStream<W> | undefined;
  private _closedResolve!: () => void;
  private _closedReject!: (reason?: unknown) => void;
  readonly closed: Promise<void>;

  /** @internal */
  constructor(stream: WritableStream<W>) {
    if (stream.locked) {
      throw new TypeError('WritableStream is already locked to a writer.');
    }
    this._stream = stream;
    this.closed = new Promise<void>((resolve, reject) => {
      this._closedResolve = resolve;
      this._closedReject = reject;
    });
    this.closed.catch(() => {});
    stream._attachWriter(this);
  }

  /** @internal */
  _resolveClosed(): void {
    this._closedResolve();
  }

  /** @internal */
  _rejectClosed(reason: unknown): void {
    this._closedReject(reason);
  }

  get desiredSize(): number | null {
    if (!this._stream) {
      throw new TypeError('Writer has been released.');
    }
    return this._stream._getDesiredSize();
  }

  get ready(): Promise<void> {
    if (!this._stream) {
      return Promise.reject(new TypeError('Writer has been released.'));
    }
    return this._stream._getReadyPromise();
  }

  write(chunk: W): Promise<void> {
    if (!this._stream) {
      return Promise.reject(new TypeError('Writer has been released.'));
    }
    return this._stream._writeInternal(chunk);
  }

  close(): Promise<void> {
    if (!this._stream) {
      return Promise.reject(new TypeError('Writer has been released.'));
    }
    return this._stream._closeInternal();
  }

  abort(reason?: unknown): Promise<void> {
    if (!this._stream) {
      return Promise.reject(new TypeError('Writer has been released.'));
    }
    return this._stream._abortInternal(reason);
  }

  releaseLock(): void {
    if (!this._stream) {
      return;
    }
    this._stream._detachWriter(this);
    this._stream = undefined;
  }
}

interface PendingWrite<W> {
  chunk: W;
  size: number;
  resolve: () => void;
  reject: (reason?: unknown) => void;
}

export class WritableStream<W = unknown> {
  private _state: 'writable' | 'closing' | 'closed' | 'errored' = 'writable';
  private _storedError: unknown = undefined;
  private _started = false;
  private _writing = false;
  private _queueTotalSize = 0;

  private readonly _sink: UnderlyingSink<W>;
  private readonly _hwm: number;
  private readonly _sizeFn: (chunk: W) => number;
  private readonly _queue: PendingWrite<W>[] = [];
  private readonly _controller: WritableStreamDefaultController;
  private _writer: WritableStreamDefaultWriter<W> | undefined;
  private _closePromise: Promise<void> | undefined;
  private _closeResolve: (() => void) | undefined;
  private _closeReject: ((reason?: unknown) => void) | undefined;
  private _readyPromise: Promise<void> = Promise.resolve();
  private _readyResolve: (() => void) | undefined;

  constructor(
    underlyingSink: UnderlyingSink<W> = {},
    strategy?: QueuingStrategy<W>,
  ) {
    this._sink = underlyingSink;
    this._hwm = extractHighWaterMark(strategy, 1);
    this._sizeFn = extractSizeAlgorithm(strategy);
    this._controller = new WritableStreamDefaultController(this as WritableStream<unknown>);

    const startResult = this._sink.start?.(this._controller);
    Promise.resolve(startResult).then(
      () => {
        this._started = true;
        this._drainQueue();
      },
      (err) => {
        this._errorInternal(err);
      },
    );
  }

  get locked(): boolean {
    return this._writer !== undefined;
  }

  getWriter(): WritableStreamDefaultWriter<W> {
    return new WritableStreamDefaultWriter<W>(this);
  }

  abort(reason?: unknown): Promise<void> {
    if (this.locked) {
      return Promise.reject(new TypeError('Cannot abort a locked WritableStream.'));
    }
    return this._abortInternal(reason);
  }

  close(): Promise<void> {
    if (this.locked) {
      return Promise.reject(new TypeError('Cannot close a locked WritableStream.'));
    }
    return this._closeInternal();
  }

  /** @internal */
  _attachWriter(writer: WritableStreamDefaultWriter<W>): void {
    this._writer = writer;
    if (this._state === 'closed') {
      writer._resolveClosed();
    } else if (this._state === 'errored') {
      writer._rejectClosed(this._storedError);
    }
  }

  /** @internal */
  _detachWriter(writer: WritableStreamDefaultWriter<W>): void {
    if (this._writer === writer) {
      this._writer = undefined;
    }
  }

  /** @internal */
  _getDesiredSize(): number | null {
    if (this._state === 'errored') return null;
    if (this._state === 'closed') return 0;
    return this._hwm - this._queueTotalSize;
  }

  /** @internal */
  _getReadyPromise(): Promise<void> {
    if (this._state === 'errored') {
      return Promise.reject(this._storedError);
    }
    return this._readyPromise;
  }

  /** @internal */
  _writeInternal(chunk: W): Promise<void> {
    if (this._state !== 'writable') {
      return Promise.reject(
        this._state === 'errored'
          ? this._storedError
          : new TypeError('Cannot write to a closing or closed WritableStream.'),
      );
    }

    let size: number;
    try {
      size = this._sizeFn(chunk);
    } catch (err) {
      this._errorInternal(err);
      return Promise.reject(err);
    }

    return new Promise<void>((resolve, reject) => {
      this._queue.push({ chunk, size, resolve, reject });
      this._queueTotalSize += size;
      this._updateBackpressure();
      this._drainQueue();
    });
  }

  /** @internal */
  _closeInternal(): Promise<void> {
    if (this._state === 'closed') {
      return Promise.resolve();
    }
    if (this._state === 'errored') {
      return Promise.reject(this._storedError);
    }
    if (this._closePromise) {
      return this._closePromise;
    }
    this._state = 'closing';
    this._closePromise = new Promise<void>((resolve, reject) => {
      this._closeResolve = resolve;
      this._closeReject = reject;
    });
    this._drainQueue();
    return this._closePromise;
  }

  /** @internal */
  _abortInternal(reason?: unknown): Promise<void> {
    if (this._state === 'closed') {
      return Promise.resolve();
    }
    if (this._state === 'errored') {
      return Promise.resolve();
    }
    const abortReason = reason ?? new Error('WritableStream aborted.');
    this._errorInternal(abortReason);
    return Promise.resolve(this._sink.abort?.(abortReason)).then(() => undefined);
  }

  /** @internal */
  _errorInternal(reason: unknown): void {
    if (this._state === 'errored' || this._state === 'closed') {
      return;
    }
    this._state = 'errored';
    this._storedError = reason;
    while (this._queue.length > 0) {
      this._queue.shift()!.reject(reason);
    }
    this._queueTotalSize = 0;
    this._readyResolve?.();
    this._readyResolve = undefined;
    this._closeReject?.(reason);
    this._writer?._rejectClosed(reason);
  }

  private _updateBackpressure(): void {
    const desired = this._getDesiredSize();
    const backpressured = desired !== null && desired <= 0;
    if (backpressured && !this._readyResolve) {
      this._readyPromise = new Promise<void>((resolve) => {
        this._readyResolve = resolve;
      });
    } else if (!backpressured && this._readyResolve) {
      const res = this._readyResolve;
      this._readyResolve = undefined;
      this._readyPromise = Promise.resolve();
      res();
    }
  }

  private _drainQueue(): void {
    if (!this._started || this._writing || this._state === 'errored' || this._state === 'closed') {
      return;
    }

    const next = this._queue.shift();
    if (next) {
      this._writing = true;
      Promise.resolve(this._sink.write?.(next.chunk, this._controller)).then(
        () => {
          this._writing = false;
          this._queueTotalSize = Math.max(0, this._queueTotalSize - next.size);
          this._updateBackpressure();
          next.resolve();
          this._drainQueue();
        },
        (err) => {
          this._writing = false;
          next.reject(err);
          this._errorInternal(err);
        },
      );
      return;
    }

    if (this._state === 'closing') {
      this._writing = true;
      Promise.resolve(this._sink.close?.()).then(
        () => {
          this._writing = false;
          this._state = 'closed';
          this._readyResolve?.();
          this._readyResolve = undefined;
          this._closeResolve?.();
          this._writer?._resolveClosed();
        },
        (err) => {
          this._writing = false;
          this._errorInternal(err);
        },
      );
    }
  }
}
