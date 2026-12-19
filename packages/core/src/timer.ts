/**
 * `@nativescript/core/timer`-compatible timers that always return numeric IDs
 * (matching browser and NativeScript runtime semantics even on Node.js where
 * `globalThis.setTimeout` returns a `NodeJS.Timeout` object).
 */

type NativeTimeoutHandle = ReturnType<typeof globalThis.setTimeout>;
type NativeIntervalHandle = ReturnType<typeof globalThis.setInterval>;

interface NsTimerHelperLike {
  schedule(id: IntLike, delayMs: IntLike, repeatMs: IntLike, callback: unknown): void;
  cancel(id: IntLike): void;
  clearAll?(): void;
}

type IntLike = number;

interface GlobalWithZone {
  zonedCallback?: <T extends (...args: never[]) => unknown>(callback: T) => T;
  long?: (value: number) => unknown;
  org?: {
    nativescript?: {
      experiment?: {
        NsTimerHelper?: NsTimerHelperLike;
        NsTimerCallback?: new (impl: { onTick(id: number): void }) => unknown;
      };
    };
  };
  android?: {
    os?: {
      Handler?: new (looper: unknown) => {
        postDelayed(runnable: unknown, delayMs: unknown): boolean;
        removeCallbacks(runnable: unknown): void;
      };
      Looper?: {
        myLooper?(): unknown;
        getMainLooper?(): unknown;
      };
      SystemClock?: {
        uptimeMillis?(): number;
      };
    };
  };
  java?: {
    lang?: {
      Runnable?: new (impl: { run(): void }) => unknown;
    };
  };
}

interface NativeHelperTimerEntry {
  helper: NsTimerHelperLike;
  repeating: boolean;
  fn: (...args: unknown[]) => void;
  args: unknown[];
}

interface AndroidTimerEntry {
  handler: {
    postDelayed(runnable: unknown, delayMs: unknown): boolean;
    removeCallbacks(runnable: unknown): void;
  };
  runnable: unknown;
  // Strong reference prevents V8/Java GC from collecting callback closures mid-interval
  callback: (...args: unknown[]) => void;
}

let nextTimerId = 1;
const activeTimeouts = new Map<number, NativeTimeoutHandle>();
const activeIntervals = new Map<number, NativeTimeoutHandle>();
const activeNativeHelperTimers = new Map<number, NativeHelperTimerEntry>();
const activeAndroidTimers = new Map<number, AndroidTimerEntry>();
let cachedAndroidHandler: AndroidTimerEntry['handler'] | null = null;
let cachedTimerCallbackCtor: unknown = null;
let cachedTimerCallbackInstance: unknown = null;

function getNsTimerHelper(): {
  helper: NsTimerHelperLike;
  callback: unknown;
} | null {
  const g = globalThis as unknown as GlobalWithZone;
  const helper = g.org?.nativescript?.experiment?.NsTimerHelper;
  const CallbackCtor = g.org?.nativescript?.experiment?.NsTimerCallback;
  if (!helper || typeof helper.schedule !== 'function' || typeof helper.cancel !== 'function') {
    return null;
  }
  if (!CallbackCtor) {
    return null;
  }
  if (cachedTimerCallbackCtor !== CallbackCtor || !cachedTimerCallbackInstance) {
    cachedTimerCallbackCtor = CallbackCtor;
    cachedTimerCallbackInstance = new CallbackCtor({
      onTick(id: number) {
        const entry = activeNativeHelperTimers.get(id);
        if (!entry) {
          return;
        }
        if (!entry.repeating) {
          activeNativeHelperTimers.delete(id);
        }
        entry.fn(...entry.args);
      },
    });
  }
  return { helper, callback: cachedTimerCallbackInstance };
}

function toClampedIntMs(ms: number): number {
  const rounded = Math.max(0, Math.round(ms));
  return rounded > 0x7fffffff ? 0x7fffffff : rounded;
}

function getAndroidHandler(): AndroidTimerEntry['handler'] | null {
  const g = globalThis as unknown as GlobalWithZone;
  const Handler = g.android?.os?.Handler;
  const Looper = g.android?.os?.Looper;
  const Runnable = g.java?.lang?.Runnable;
  if (!Handler || !Looper || !Runnable) {
    return null;
  }
  if (!cachedAndroidHandler) {
    const looper = Looper.myLooper?.() ?? Looper.getMainLooper?.();
    if (!looper) {
      return null;
    }
    cachedAndroidHandler = new Handler(looper);
  }
  return cachedAndroidHandler;
}

function toJavaLong(ms: number): unknown {
  const rounded = Math.max(0, Math.round(ms));
  const g = globalThis as unknown as GlobalWithZone;
  return typeof g.long === 'function' ? g.long(rounded) : rounded;
}

function nowMs(): number {
  const g = globalThis as unknown as GlobalWithZone;
  const uptime = g.android?.os?.SystemClock?.uptimeMillis;
  if (typeof uptime === 'function') {
    return Number(uptime());
  }
  return Date.now();
}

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

  const nativeTimer = getNsTimerHelper();
  if (nativeTimer) {
    activeNativeHelperTimers.set(id, {
      helper: nativeTimer.helper,
      repeating: false,
      fn,
      args,
    });
    nativeTimer.helper.schedule(id, toClampedIntMs(delay), -1, nativeTimer.callback);
    return id;
  }

  const handler = getAndroidHandler();
  const Runnable = (globalThis as unknown as GlobalWithZone).java?.lang?.Runnable;
  if (handler && Runnable) {
    const runnable = new Runnable({
      run() {
        if (!activeAndroidTimers.has(id)) {
          return;
        }
        activeAndroidTimers.delete(id);
        fn(...args);
      },
    });
    activeAndroidTimers.set(id, { handler, runnable, callback: fn });
    handler.postDelayed(runnable, toJavaLong(delay));
    return id;
  }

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
    const nativeEntry = activeNativeHelperTimers.get(id);
    if (nativeEntry !== undefined) {
      activeNativeHelperTimers.delete(id);
      nativeEntry.helper.cancel(id);
      return;
    }
    const androidEntry = activeAndroidTimers.get(id);
    if (androidEntry !== undefined) {
      activeAndroidTimers.delete(id);
      androidEntry.handler.removeCallbacks(androidEntry.runnable);
      return;
    }
    const handle = activeTimeouts.get(id);
    if (handle !== undefined) {
      activeTimeouts.delete(id);
      globalThis.clearTimeout(handle);
      return;
    }
    const intervalHandle = activeIntervals.get(id);
    if (intervalHandle !== undefined) {
      activeIntervals.delete(id);
      globalThis.clearTimeout(intervalHandle);
    }
    return;
  }
  globalThis.clearTimeout(id);
}

function computeNextIntervalDelay(nextDueTime: number, delay: number, now: number): {
  nextDueTime: number;
  nextDelay: number;
} {
  let due = nextDueTime + delay;
  if (delay > 0 && due <= now) {
    // Skip overdue intervals when callback busy work exceeded the period
    const missedIntervals = Math.floor((now - due) / delay);
    due += (missedIntervals + 1) * delay;
  }
  return { nextDueTime: due, nextDelay: Math.max(0, due - now) };
}

export function setInterval(
  callback: (...args: unknown[]) => void,
  milliseconds = 0,
  ...args: unknown[]
): number {
  const id = nextTimerId++;
  const delay = coerceDelayMs(milliseconds);
  const fn = wrapZoned(callback);

  const nativeTimer = getNsTimerHelper();
  if (nativeTimer) {
    const delayInt = toClampedIntMs(delay);
    activeNativeHelperTimers.set(id, {
      helper: nativeTimer.helper,
      repeating: true,
      fn,
      args,
    });
    nativeTimer.helper.schedule(id, delayInt, delayInt, nativeTimer.callback);
    return id;
  }

  let nextDueTime = nowMs() + delay;

  const handler = getAndroidHandler();
  const Runnable = (globalThis as unknown as GlobalWithZone).java?.lang?.Runnable;
  if (handler && Runnable) {
    const runnable = new Runnable({
      run() {
        if (!activeAndroidTimers.has(id)) {
          return;
        }
        fn(...args);
        const entry = activeAndroidTimers.get(id);
        if (entry) {
          const next = computeNextIntervalDelay(nextDueTime, delay, nowMs());
          nextDueTime = next.nextDueTime;
          handler.postDelayed(entry.runnable, toJavaLong(next.nextDelay));
        }
      },
    });
    activeAndroidTimers.set(id, { handler, runnable, callback: fn });
    handler.postDelayed(runnable, toJavaLong(delay));
    return id;
  }

  const scheduleNext = (waitMs: number): void => {
    const handle = globalThis.setTimeout(() => {
      if (!activeIntervals.has(id)) {
        return;
      }
      fn(...args);
      if (activeIntervals.has(id)) {
        const next = computeNextIntervalDelay(nextDueTime, delay, nowMs());
        nextDueTime = next.nextDueTime;
        scheduleNext(next.nextDelay);
      }
    }, waitMs);
    activeIntervals.set(id, handle);
  };
  scheduleNext(delay);
  return id;
}

export function clearInterval(id: number | NativeIntervalHandle | undefined | null): void {
  if (id === undefined || id === null) {
    return;
  }
  if (typeof id === 'number') {
    clearTimeout(id);
    return;
  }
  globalThis.clearInterval(id);
}
