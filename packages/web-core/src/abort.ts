import { DOMException } from './dom-exception.js';
import { Event, EventTarget, type AbortSignalLike } from './events.js';

const ABORT_SIGNAL_CONSTRUCT = Symbol('ns.web.abortSignalConstruct');
const ABORT_SIGNAL_TRIGGER = Symbol('ns.web.abortSignalTrigger');

function defaultAbortReason(): DOMException {
  return new DOMException('This operation was aborted', 'AbortError');
}

export class AbortSignal extends EventTarget implements AbortSignalLike {
  private _aborted = false;
  private _reason: unknown = undefined;
  private _onabort: ((this: AbortSignal, ev: Event) => unknown) | null = null;

  constructor(token?: symbol) {
    if (token !== ABORT_SIGNAL_CONSTRUCT) {
      throw new TypeError('Illegal constructor');
    }
    super();
  }

  get aborted(): boolean {
    return this._aborted;
  }

  get reason(): unknown {
    return this._reason;
  }

  get onabort(): ((this: AbortSignal, ev: Event) => unknown) | null {
    return this._onabort;
  }

  set onabort(handler: ((this: AbortSignal, ev: Event) => unknown) | null) {
    this._onabort = typeof handler === 'function' ? handler : null;
  }

  throwIfAborted(): void {
    if (this._aborted) {
      throw this._reason;
    }
  }

  [ABORT_SIGNAL_TRIGGER](reason?: unknown): void {
    if (this._aborted) {
      return;
    }
    this._aborted = true;
    this._reason = reason !== undefined ? reason : defaultAbortReason();

    const ev = new Event('abort');
    if (this._onabort) {
      try {
        this._onabort.call(this, ev);
      } catch {
        // Dispatching event listeners still proceeds per DOM spec
      }
    }
    this.dispatchEvent(ev);
  }

  static abort(reason?: unknown): AbortSignal {
    const signal = new AbortSignal(ABORT_SIGNAL_CONSTRUCT);
    signal._aborted = true;
    signal._reason = reason !== undefined ? reason : defaultAbortReason();
    return signal;
  }

  static timeout(milliseconds: number): AbortSignal {
    const ms = Number(milliseconds);
    if (!Number.isFinite(ms) || ms < 0) {
      throw new TypeError(
        "Failed to execute 'timeout' on 'AbortSignal': Value is outside the 'unsigned long long' value range.",
      );
    }

    const signal = new AbortSignal(ABORT_SIGNAL_CONSTRUCT);
    globalThis.setTimeout(() => {
      signal[ABORT_SIGNAL_TRIGGER](
        new DOMException('The operation timed out.', 'TimeoutError'),
      );
    }, ms);
    return signal;
  }

  static any(signals: Iterable<AbortSignalLike>): AbortSignal {
    const list = Array.from(signals);
    const composite = new AbortSignal(ABORT_SIGNAL_CONSTRUCT);

    for (const s of list) {
      if (s.aborted) {
        composite._aborted = true;
        composite._reason = s.reason !== undefined ? s.reason : defaultAbortReason();
        return composite;
      }
    }

    const cleanups: Array<() => void> = [];
    const cleanupAll = (): void => {
      for (const fn of cleanups) {
        fn();
      }
      cleanups.length = 0;
    };

    for (const source of list) {
      const onSourceAbort = (): void => {
        cleanupAll();
        composite[ABORT_SIGNAL_TRIGGER](source.reason);
      };
      source.addEventListener('abort', onSourceAbort, { once: true });
      cleanups.push(() => {
        source.removeEventListener('abort', onSourceAbort);
      });
    }

    return composite;
  }
}

export class AbortController {
  readonly signal: AbortSignal;

  constructor() {
    this.signal = new AbortSignal(ABORT_SIGNAL_CONSTRUCT);
  }

  abort(reason?: unknown): void {
    this.signal[ABORT_SIGNAL_TRIGGER](reason);
  }
}
