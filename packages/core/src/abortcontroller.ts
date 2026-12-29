/**
 * `@nativescript/core/abortcontroller`-compatible `AbortController` and `AbortSignal`.
 *
 * Uses the host runtime's native `AbortController` / `AbortSignal` when present,
 * falling back to a lightweight WHATWG-compatible implementation when absent.
 */

type AbortListener = (event: { type: 'abort'; target: FallbackAbortSignal }) => void;

class FallbackAbortSignal {
  private _aborted = false;
  private _reason: unknown = undefined;
  private readonly _listeners = new Set<AbortListener>();
  onabort: AbortListener | null = null;

  get aborted(): boolean {
    return this._aborted;
  }

  get reason(): unknown {
    return this._reason;
  }

  throwIfAborted(): void {
    if (this._aborted) {
      throw this._reason ?? new Error('The operation was aborted.');
    }
  }

  addEventListener(type: string, listener: AbortListener): void {
    if (type === 'abort' && typeof listener === 'function') {
      this._listeners.add(listener);
    }
  }

  removeEventListener(type: string, listener: AbortListener): void {
    if (type === 'abort') {
      this._listeners.delete(listener);
    }
  }

  dispatchEvent(event: { type: string }): boolean {
    if (event.type !== 'abort') return true;
    const ev = { type: 'abort' as const, target: this };
    if (typeof this.onabort === 'function') {
      this.onabort(ev);
    }
    for (const listener of Array.from(this._listeners)) {
      listener(ev);
    }
    return true;
  }

  /** @internal */
  _triggerAbort(reason?: unknown): void {
    if (this._aborted) return;
    this._aborted = true;
    this._reason = reason !== undefined ? reason : new Error('The operation was aborted.');
    this.dispatchEvent({ type: 'abort' });
  }

  static abort(reason?: unknown): FallbackAbortSignal {
    const sig = new FallbackAbortSignal();
    sig._triggerAbort(reason);
    return sig;
  }
}

class FallbackAbortController {
  readonly signal: FallbackAbortSignal = new FallbackAbortSignal();

  abort(reason?: unknown): void {
    this.signal._triggerAbort(reason);
  }
}

const g = globalThis as unknown as {
  AbortController?: typeof globalThis.AbortController;
  AbortSignal?: typeof globalThis.AbortSignal;
};

export const AbortSignal: typeof globalThis.AbortSignal =
  typeof g.AbortSignal === 'function'
    ? g.AbortSignal
    : (FallbackAbortSignal as unknown as typeof globalThis.AbortSignal);

export const AbortController: typeof globalThis.AbortController =
  typeof g.AbortController === 'function'
    ? g.AbortController
    : (FallbackAbortController as unknown as typeof globalThis.AbortController);

export default AbortController;
