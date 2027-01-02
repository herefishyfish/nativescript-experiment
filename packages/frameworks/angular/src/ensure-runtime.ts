/**
 * Ensures pure-V8 runtime primitives (`performance.now`, `queueMicrotask`,
 * `setTimeout`, `clearTimeout`) exist on hosts such as `@nativescript/android`
 * without `@nativescript/core` and with zero browser DOM globals.
 */
export function ensureNativeAngularGlobals(): void {
  const g = globalThis as Record<string, unknown>;

  if (typeof g['performance'] === 'undefined') {
    g['performance'] = { now: () => Date.now() };
  }

  if (typeof g['queueMicrotask'] !== 'function') {
    g['queueMicrotask'] = (cb: () => void): void => {
      Promise.resolve().then(cb);
    };
  }

  if (typeof g['AbortController'] !== 'function') {
    class NsAbortSignal {
      aborted = false;
      reason: unknown = undefined;
      onabort: ((ev: unknown) => void) | null = null;
      private readonly listeners = new Set<(ev: unknown) => void>();

      addEventListener(type: string, listener: (ev: unknown) => void): void {
        if (type === 'abort' && typeof listener === 'function') {
          this.listeners.add(listener);
        }
      }

      removeEventListener(type: string, listener: (ev: unknown) => void): void {
        if (type === 'abort') {
          this.listeners.delete(listener);
        }
      }

      throwIfAborted(): void {
        if (this.aborted) {
          throw this.reason ?? new Error('AbortError');
        }
      }

      _abort(reason?: unknown): void {
        if (this.aborted) return;
        this.aborted = true;
        this.reason = reason ?? new Error('AbortError');
        const ev = { type: 'abort', target: this };
        this.onabort?.(ev);
        for (const fn of [...this.listeners]) {
          fn(ev);
        }
      }
    }

    class NsAbortController {
      readonly signal = new NsAbortSignal();
      abort(reason?: unknown): void {
        this.signal._abort(reason);
      }
    }

    g['AbortSignal'] = NsAbortSignal;
    g['AbortController'] = NsAbortController;
  }

  if (typeof g['setTimeout'] !== 'function') {
    let nextId = 1;
    const cancelled = new Set<number>();

    const androidGlobal = g['android'] as
      | {
          os?: {
            Handler?: new (looper: unknown) => {
              postDelayed(runnable: unknown, delayMs: number): boolean;
            };
            Looper?: { getMainLooper(): unknown };
          };
        }
      | undefined;
    const javaGlobal = g['java'] as
      | { lang?: { Runnable?: new (impl: { run(): void }) => unknown } }
      | undefined;

    const mainHandler =
      androidGlobal?.os?.Handler && androidGlobal?.os?.Looper?.getMainLooper
        ? new androidGlobal.os.Handler(androidGlobal.os.Looper.getMainLooper())
        : null;
    const JavaRunnable = javaGlobal?.lang?.Runnable ?? null;

    g['setTimeout'] = (
      fn: (...args: unknown[]) => unknown,
      delay?: number,
      ...args: unknown[]
    ): number => {
      const id = nextId++;
      const ms = typeof delay === 'number' && delay > 0 ? Math.round(delay) : 0;
      const invoke = (): void => {
        if (cancelled.has(id)) {
          cancelled.delete(id);
          return;
        }
        fn(...args);
      };

      if (mainHandler && JavaRunnable && ms > 0) {
        mainHandler.postDelayed(new JavaRunnable({ run: invoke }), ms);
      } else {
        Promise.resolve().then(invoke);
      }
      return id;
    };

    g['clearTimeout'] = (id: number): void => {
      if (typeof id === 'number') {
        cancelled.add(id);
      }
    };
  }
}

ensureNativeAngularGlobals();
