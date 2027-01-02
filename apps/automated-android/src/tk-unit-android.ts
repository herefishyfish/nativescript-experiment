/**
 * Android on-device `TKUnit` implementation for running unmodified `@nativescript/core`
 * legacy automated test suites on real Pixel 7 hardware (Android API 37).
 *
 * Uses Android's main-thread `Handler` / `Looper` and `java.lang.System.nanoTime()` directly
 * (independent of `packages/runtime/core/src/timer.ts` so the harness itself can always schedule and
 * time tests even when testing or diagnosing `TIMER`).
 */
import { Trace, Utils } from '@nativescript/core';

declare const android: any;
declare const java: any;

let mainHandler: any = null;
function getMainHandler(): any {
  if (!mainHandler && typeof android !== 'undefined' && android?.os?.Handler && android?.os?.Looper) {
    mainHandler = new android.os.Handler(android.os.Looper.getMainLooper());
  }
  return mainHandler;
}

export function scheduleRunnerStep(callback: () => void, delayMs: number): void {
  const handler = getMainHandler();
  if (handler) {
    const runnable = new java.lang.Runnable({
      run() {
        callback();
      },
    });
    const delay = Math.max(0, Math.round(delayMs || 0));
    if (delay > 0) {
      handler.postDelayed(runnable, delay);
    } else {
      handler.post(runnable);
    }
    return;
  }
  setTimeout(callback, delayMs);
}

export interface TestInfoEntry {
  testFunc: () => void;
  instance: object | null;
  isTest: boolean;
  testName: string;
  isPassed: boolean;
  errorMessage: string;
  testTimeout: number;
  duration: number;
}

export function time(): number {
  if (typeof java !== 'undefined' && java?.lang?.System?.nanoTime) {
    return Number(java.lang.System.nanoTime()) / 1_000_000;
  }
  return Date.now();
}

export function write(message: string, type?: number): void {
  try {
    Trace.write(message, Trace.categories.Test, type);
  } catch {
    // ignore trace errors
  }
}

export function assert(test: unknown, message?: string): void {
  if (!test) {
    throw new Error(message || 'Assertion failed');
  }
}

export function assertTrue(test: unknown, message?: string): void {
  if (test !== true) {
    throw new Error(message || `Expected true, got ${String(test)}`);
  }
}

export function assertFalse(test: unknown, message?: string): void {
  if (test !== false) {
    throw new Error(message || `Expected false, got ${String(test)}`);
  }
}

export function assertNotEqual(actual: any, expected: any, message?: string): void {
  let equals = false;
  if (Utils.isUndefined(actual) && Utils.isUndefined(expected)) {
    equals = true;
  } else if (!Utils.isNullOrUndefined(actual) && !Utils.isNullOrUndefined(expected)) {
    if (Utils.isFunction(actual.equals)) {
      if (actual.equals(expected)) {
        equals = true;
      }
    } else {
      equals = actual === expected;
    }
  }
  if (equals) {
    throw new Error(`${message ?? ''} Actual: ${String(actual)} Not_Expected: ${String(expected)}`.trim());
  }
}

export function assertEqual<T>(actual: T, expected: T, message = ''): void {
  if (
    !Utils.isNullOrUndefined(actual) &&
    !Utils.isNullOrUndefined(expected) &&
    Utils.getClass(actual) === Utils.getClass(expected) &&
    Utils.isFunction((actual as any).equals)
  ) {
    if (!(actual as any).equals(expected)) {
      throw new Error(
        `${message} Actual: <${String(actual)}>(${typeof actual}). Expected: <${String(expected)}>(${typeof expected})`.trim(),
      );
    }
    return;
  }
  if (actual !== expected) {
    throw new Error(
      `${message} Actual: <${String(actual)}>(${typeof actual}). Expected: <${String(expected)}>(${typeof expected})`.trim(),
    );
  }
}

export function assertDeepEqual(actual: any, expected: any, message = '', path: any[] = []): void {
  const typeofActual = typeof actual;
  const typeofExpected = typeof expected;
  if (typeofActual !== typeofExpected) {
    throw new Error(
      `${message} At /${path.join('/')} types of actual ${typeofActual} and expected ${typeofExpected} differ.`.trim(),
    );
  }
  if (typeofActual === 'object' && actual !== null && expected !== null) {
    if (expected instanceof Map) {
      if (!(actual instanceof Map)) {
        throw new Error(`${message} At /${path.join('/')} expected is Map but actual is not.`.trim());
      }
      expected.forEach((value, key) => {
        if (!actual.has(key)) {
          throw new Error(`${message} At /${path.join('/')} expected Map has key '${String(key)}'.`.trim());
        }
        assertDeepEqual(actual.get(key), value, message, path.concat([key]));
      });
      actual.forEach((_value, key) => {
        if (!expected.has(key)) {
          throw new Error(`${message} At /${path.join('/')} actual Map has unexpected key '${String(key)}'.`.trim());
        }
      });
      return;
    }
    if (expected instanceof Set) {
      if (!(actual instanceof Set)) {
        throw new Error(`${message} At /${path.join('/')} expected is Set but actual is not.`.trim());
      }
      expected.forEach((i) => {
        if (!actual.has(i)) {
          throw new Error(`${message} At /${path.join('/')} expected Set has item '${String(i)}'.`.trim());
        }
      });
      actual.forEach((i) => {
        if (!expected.has(i)) {
          throw new Error(`${message} At /${path.join('/')} actual Set has unexpected item '${String(i)}'.`.trim());
        }
      });
      return;
    }
    for (const key in actual) {
      if (!(key in expected)) {
        throw new Error(`${message} At /${path.join('/')} found unexpected key ${key}.`.trim());
      }
      assertDeepEqual(actual[key], expected[key], message, path.concat([key]));
    }
    for (const key in expected) {
      if (!(key in actual)) {
        throw new Error(`${message} At /${path.join('/')} expected a key ${key}.`.trim());
      }
    }
  } else if (actual !== expected) {
    throw new Error(
      `${message} At /${path.join('/')} actual: '${String(actual)}' and expected: '${String(expected)}' differ.`.trim(),
    );
  }
}

export function assertDeepSuperset(actual: any, expected: any, path: any[] = []): void {
  const typeofActual = typeof actual;
  const typeofExpected = typeof expected;
  if (typeofActual !== typeofExpected) {
    throw new Error(
      `At /${path.join('/')} types of actual ${typeofActual} and expected ${typeofExpected} differ.`,
    );
  }
  if (typeofActual === 'object' && actual !== null && expected !== null) {
    for (const key in expected) {
      if (!(key in actual)) {
        throw new Error(`At /${path.join('/')} expected a key ${key}.`);
      }
      assertDeepSuperset(actual[key], expected[key], path.concat([key]));
    }
  } else if (actual !== expected) {
    throw new Error(`At /${path.join('/')} actual: '${String(actual)}' and expected: '${String(expected)}' differ.`);
  }
}

export function assertNull(actual: unknown, message?: string): void {
  if (actual !== null && actual !== undefined) {
    throw new Error(`${message ?? ''} Actual: ${String(actual)} is not null/undefined`.trim());
  }
}

export function assertNotNull(actual: unknown, message?: string): void {
  if (actual === null || actual === undefined) {
    throw new Error(`${message ?? ''} Actual: ${String(actual)} is null/undefined`.trim());
  }
}

export function areClose(actual: number, expected: number, delta: number): boolean {
  return !Number.isNaN(actual) && Math.abs(actual - expected) <= delta;
}

export function assertAreClose(actual: number, expected: number, delta: number, message?: string): void {
  if (!areClose(actual, expected, delta)) {
    throw new Error(
      `${message ?? ''} Numbers are not close enough. Actual: ${actual} Expected: ${expected} Delta: ${delta}`.trim(),
    );
  }
}

export function assertMatches(actual: string, expected: RegExp, message?: string): void {
  if (expected.test(actual) !== true) {
    throw new Error(`"${actual}" doesn't match "${String(expected)}". ${message ?? ''}`.trim());
  }
}

export function arrayAssert(actual: Array<unknown>, expected: Array<unknown>, message?: string): void {
  if (actual.length !== expected.length) {
    throw new Error(
      `${message ?? ''} Actual array length: ${actual.length} Expected array length: ${expected.length}`.trim(),
    );
  }
  for (let i = 0; i < actual.length; i++) {
    if (actual[i] !== expected[i]) {
      throw new Error(
        `${message ?? ''} Actual element at ${i} is: ${String(actual[i])} Expected element is: ${String(expected[i])}`.trim(),
      );
    }
  }
}

export function assertThrows(testFunc: () => void, assertMessage?: string, expectedMessage?: string): void {
  const re = expectedMessage ? new RegExp(`^${expectedMessage}$`) : null;
  assertThrowsRegExp(testFunc, assertMessage, re ?? undefined);
}

export function assertThrowsRegExp(
  testFunc: () => void,
  assertMessage?: string,
  expectedMessage?: RegExp,
): void {
  let actualError: any;
  try {
    testFunc();
  } catch (e) {
    actualError = e;
  }
  if (!actualError) {
    throw new Error(`Missing expected exception. ${assertMessage ?? ''}`.trim());
  }
  if (expectedMessage && !expectedMessage.test(String(actualError?.message ?? actualError))) {
    throw new Error(
      `Got unwanted exception. Actual error: ${String(actualError?.message ?? actualError)} Expected to match: ${String(expectedMessage)}`,
    );
  }
}

// Modal Android Looper pumping (matching upstream TKUnit.doModalAndroid with API 37 safety)
let nextMethod: any = null;
let targetField: any = null;
let modalPrepared = false;
let modalAvailable = false;

function prepareModal(): boolean {
  if (modalPrepared) {
    return modalAvailable;
  }
  modalPrepared = true;
  try {
    const clsMsgQueue = java.lang.Class.forName('android.os.MessageQueue');
    const clsMsg = java.lang.Class.forName('android.os.Message');
    const methods = clsMsgQueue.getDeclaredMethods();
    for (let i = 0; i < methods.length; i++) {
      if (String(methods[i].getName()) === 'next') {
        nextMethod = methods[i];
        nextMethod.setAccessible(true);
        break;
      }
    }
    const fields = clsMsg.getDeclaredFields();
    for (let i = 0; i < fields.length; i++) {
      if (String(fields[i].getName()) === 'target') {
        targetField = fields[i];
        targetField.setAccessible(true);
        break;
      }
    }
    modalAvailable = Boolean(nextMethod && targetField);
  } catch {
    modalAvailable = false;
  }
  return modalAvailable;
}

export function wait(seconds: number): void {
  waitUntilReady(() => false, seconds, false);
}

export function waitUntilReady(
  isReady: () => boolean,
  timeoutSec = 5,
  shouldThrow = true,
): void {
  if (!isReady) {
    return;
  }
  if (isReady()) {
    return;
  }

  const deadlineMs = time() + Math.max(0.01, timeoutSec) * 1000;

  if (prepareModal() && typeof android !== 'undefined' && android?.os?.Looper?.myQueue) {
    const queue = android.os.Looper.myQueue();
    const handler = getMainHandler();
    let quit = false;
    let timedOut = false;

    const timeoutRunnable = new java.lang.Runnable({
      run() {
        quit = true;
        timedOut = true;
      },
    });
    const delayMs = Math.max(1, Math.round(timeoutSec * 1000));
    handler.postDelayed(timeoutRunnable, delayMs);

    try {
      while (!quit) {
        if (isReady()) {
          quit = true;
          break;
        }
        if (time() >= deadlineMs) {
          timedOut = true;
          quit = true;
          break;
        }
        let msg: any = null;
        try {
          msg = nextMethod.invoke(queue, null);
        } catch {
          // Hidden API restriction or looper error — bail to fallback
          modalAvailable = false;
          break;
        }
        if (msg) {
          const target = targetField.get(msg);
          if (!target) {
            quit = true;
          } else {
            target.dispatchMessage(msg);
          }
        }
        if (isReady()) {
          quit = true;
          break;
        }
        if (timedOut) {
          break;
        }
      }
    } finally {
      try {
        handler.removeCallbacks(timeoutRunnable);
      } catch {
        // ignore
      }
    }

    if (isReady()) {
      return;
    }
    if (timedOut && shouldThrow) {
      throw new Error('waitUntilReady Timeout.');
    }
    return;
  }

  // Fallback if MessageQueue.next is restricted on this Android API level:
  // brief sleep loop checking isReady up to timeoutSec (capped at 500ms if non-pumping)
  const cappedDeadline = Math.min(deadlineMs, time() + 500);
  while (time() < cappedDeadline) {
    if (isReady()) {
      return;
    }
    try {
      java.lang.Thread.sleep(10);
    } catch {
      break;
    }
  }
  if (!isReady() && shouldThrow) {
    throw new Error('waitUntilReady Timeout.');
  }
}

export function runTests(): void {
  // Executed by apps/automated-android/src/app.ts structured runner
}
