import type { QueuingStrategy } from './queuing-strategies.js';
import {
  ReadableStream,
  type ReadableStreamDefaultController,
} from './readable-stream.js';
import { WritableStream } from './writable-stream.js';

export interface Transformer<I = unknown, O = unknown> {
  start?(controller: TransformStreamDefaultController<O>): void | PromiseLike<void>;
  transform?(chunk: I, controller: TransformStreamDefaultController<O>): void | PromiseLike<void>;
  flush?(controller: TransformStreamDefaultController<O>): void | PromiseLike<void>;
}

export class TransformStreamDefaultController<O = unknown> {
  private readonly _readableController: ReadableStreamDefaultController<O>;
  private readonly _onError: (reason?: unknown) => void;
  private readonly _onTerminate: () => void;

  /** @internal */
  constructor(
    readableController: ReadableStreamDefaultController<O>,
    onError: (reason?: unknown) => void,
    onTerminate: () => void,
  ) {
    this._readableController = readableController;
    this._onError = onError;
    this._onTerminate = onTerminate;
  }

  get desiredSize(): number | null {
    return this._readableController.desiredSize;
  }

  enqueue(chunk: O): void {
    this._readableController.enqueue(chunk);
  }

  error(reason?: unknown): void {
    this._onError(reason);
  }

  terminate(): void {
    this._onTerminate();
  }
}

export class TransformStream<I = unknown, O = unknown> {
  readonly readable: ReadableStream<O>;
  readonly writable: WritableStream<I>;

  constructor(
    transformer: Transformer<I, O> = {},
    writableStrategy?: QueuingStrategy<I>,
    readableStrategy?: QueuingStrategy<O>,
  ) {
    let readableController!: ReadableStreamDefaultController<O>;
    let writableError: ((reason?: unknown) => void) | undefined;

    this.readable = new ReadableStream<O>(
      {
        start(controller) {
          readableController = controller;
        },
        cancel(reason) {
          writableError?.(reason);
        },
      },
      readableStrategy,
    );

    const transformController = new TransformStreamDefaultController<O>(
      readableController,
      (reason) => {
        readableController.error(reason);
        writableError?.(reason);
      },
      () => {
        readableController.close();
        writableError?.(new TypeError('TransformStream has been terminated.'));
      },
    );

    const startPromise = Promise.resolve(transformer.start?.(transformController));

    this.writable = new WritableStream<I>(
      {
        start(wCtrl) {
          writableError = (reason) => wCtrl.error(reason);
          return startPromise;
        },
        async write(chunk) {
          if (transformer.transform) {
            await transformer.transform(chunk, transformController);
          } else {
            transformController.enqueue(chunk as unknown as O);
          }
        },
        async close() {
          if (transformer.flush) {
            await transformer.flush(transformController);
          }
          readableController.close();
        },
        abort(reason) {
          readableController.error(reason);
        },
      },
      writableStrategy,
    );
  }
}
