export type TimerHandle = number;
export type TimerCallback = (...args: unknown[]) => void;

export interface TimerHostScheduler {
  setTimeout(callback: () => void, delayMs: number): unknown;
  clearTimeout(id: unknown): void;
  setInterval(callback: () => void, delayMs: number): unknown;
  clearInterval(id: unknown): void;
  queueMicrotask?(callback: () => void): void;
}

const defaultHost: TimerHostScheduler = {
  setTimeout: (cb, ms) => globalThis.setTimeout(cb, ms),
  clearTimeout: (id) => globalThis.clearTimeout(id as ReturnType<typeof globalThis.setTimeout>),
  setInterval: (cb, ms) => globalThis.setInterval(cb, ms),
  clearInterval: (id) => globalThis.clearInterval(id as ReturnType<typeof globalThis.setInterval>),
  queueMicrotask: (cb) => {
    if (typeof globalThis.queueMicrotask === 'function') {
      globalThis.queueMicrotask(cb);
    } else {
      void Promise.resolve().then(cb);
    }
  },
};

let activeHost: TimerHostScheduler = defaultHost;
let nextHandleId = 1;
const activeTimeouts = new Map<TimerHandle, unknown>();
const activeIntervals = new Map<TimerHandle, unknown>();

export function setTimerHost(host: TimerHostScheduler | undefined): void {
  activeHost = host ?? defaultHost;
}

export function queueMicrotask(callback: () => void): void {
  if (typeof callback !== 'function') {
    throw new TypeError("Failed to execute 'queueMicrotask': parameter 1 is not of type 'Function'.");
  }
  if (typeof activeHost.queueMicrotask === 'function') {
    activeHost.queueMicrotask(callback);
  } else {
    void Promise.resolve().then(callback);
  }
}

export function setTimeout(
  callback: TimerCallback,
  delay = 0,
  ...args: unknown[]
): TimerHandle {
  if (typeof callback !== 'function') {
    throw new TypeError("Failed to execute 'setTimeout': parameter 1 is not a function.");
  }
  const ms = Math.max(0, Number.isFinite(Number(delay)) ? Math.trunc(Number(delay)) : 0);
  const handle = nextHandleId++;
  const nativeId = activeHost.setTimeout(() => {
    activeTimeouts.delete(handle);
    callback(...args);
  }, ms);
  activeTimeouts.set(handle, nativeId);
  return handle;
}

export function clearTimeout(handle?: TimerHandle): void {
  if (handle === undefined || handle === null) {
    return;
  }
  const nativeId = activeTimeouts.get(handle);
  if (nativeId !== undefined) {
    activeTimeouts.delete(handle);
    activeHost.clearTimeout(nativeId);
  }
}

export function setInterval(
  callback: TimerCallback,
  delay = 0,
  ...args: unknown[]
): TimerHandle {
  if (typeof callback !== 'function') {
    throw new TypeError("Failed to execute 'setInterval': parameter 1 is not a function.");
  }
  const ms = Math.max(0, Number.isFinite(Number(delay)) ? Math.trunc(Number(delay)) : 0);
  const handle = nextHandleId++;
  const nativeId = activeHost.setInterval(() => {
    callback(...args);
  }, ms);
  activeIntervals.set(handle, nativeId);
  return handle;
}

export function clearInterval(handle?: TimerHandle): void {
  if (handle === undefined || handle === null) {
    return;
  }
  const nativeId = activeIntervals.get(handle);
  if (nativeId !== undefined) {
    activeIntervals.delete(handle);
    activeHost.clearInterval(nativeId);
  }
}
