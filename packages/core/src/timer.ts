/**
 * `@nativescript/core/timer`-compatible timers that always return numeric IDs
 * (matching browser and NativeScript runtime semantics even on Node.js where
 * `globalThis.setTimeout` returns a `NodeJS.Timeout` object).
 */

type NativeTimeoutHandle = ReturnType<typeof globalThis.setTimeout>;
type NativeIntervalHandle = ReturnType<typeof globalThis.setInterval>;

interface GlobalWithZone {
  zonedCallback?: <T extends (...args: never[]) => unknown>(callback: T) => T;
}

let nextTimerId = 1;
const activeTimeouts = new Map<number, NativeTimeoutHandle>();
const activeIntervals = new Map<number, NativeIntervalHandle>();

function coerceDelayMs(milliseconds: unknown): number {
  if (milliseconds === undefined || milliseconds === null || typeof milliseconds === 'boolean') {
    return 0;
  }
  const num = Number(milliseconds);
  if (!Number.isFinite(num) || num < 0) {
    return 0;
  }
  return num;
}

function wrapZoned<T extends (...args: unknown[]) => void>(callback: T): T {
  const g = globalThis as unknown as GlobalWithZone;
  if (typeof g.zonedCallback === 'function') {
    return g.zonedCallback(callback as (...args: never[]) => unknown) as T;
  }
  return callback;
}

export function setTimeout(
  callback: (...args: unknown[]) => void,
  milliseconds = 0,
  ...args: unknown[]
): number {
  const id = nextTimerId++;
  const delay = coerceDelayMs(milliseconds);
  const fn = wrapZoned(callback);
  const handle = globalThis.setTimeout(() => {
    activeTimeouts.delete(id);
    fn(...args);
  }, delay);
  activeTimeouts.set(id, handle);
  return id;
}

export function clearTimeout(id: number | NativeTimeoutHandle | undefined | null): void {
  if (id === undefined || id === null) {
    return;
  }
  if (typeof id === 'number') {
    const handle = activeTimeouts.get(id);
    if (handle !== undefined) {
      activeTimeouts.delete(id);
      globalThis.clearTimeout(handle);
    }
    return;
  }
  globalThis.clearTimeout(id);
}

export function setInterval(
  callback: (...args: unknown[]) => void,
  milliseconds = 0,
  ...args: unknown[]
): number {
  const id = nextTimerId++;
  const delay = coerceDelayMs(milliseconds);
  const fn = wrapZoned(callback);
  const handle = globalThis.setInterval(() => {
    fn(...args);
  }, delay);
  activeIntervals.set(id, handle);
  return id;
}

export function clearInterval(id: number | NativeIntervalHandle | undefined | null): void {
  if (id === undefined || id === null) {
    return;
  }
  if (typeof id === 'number') {
    const handle = activeIntervals.get(id);
    if (handle !== undefined) {
      activeIntervals.delete(id);
      globalThis.clearInterval(handle);
    }
    return;
  }
  globalThis.clearInterval(id);
}
