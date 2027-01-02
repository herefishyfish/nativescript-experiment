/**
 * Ensures `setTimeout` and `clearTimeout` exist in pure V8 hosts such as
 * `@nativescript/android` (without `@nativescript/core`) before `react-reconciler`'s
 * `scheduler` module captures local references at import time.
 *
 * Uses zero browser DOM globals (`window`/`document` are never referenced).
 */
export function ensureReactTimers(): void {
  const g = globalThis as Record<string, unknown>;

  if (typeof g['setTimeout'] !== 'function') {
    let nextId = 1;
    const cancelled = new Set<number>();

    g['setTimeout'] = (
      fn: (...args: unknown[]) => unknown,
      _delay?: number,
      ...args: unknown[]
    ): number => {
      const id = nextId++;
      Promise.resolve().then(() => {
        if (cancelled.has(id)) {
          cancelled.delete(id);
          return;
        }
        fn(...args);
      });
      return id;
    };

    g['clearTimeout'] = (id: number): void => {
      if (typeof id === 'number') {
        cancelled.add(id);
      }
    };
  }
}

// Run immediately on module evaluation before `react-reconciler` initializes `scheduler`.
ensureReactTimers();
