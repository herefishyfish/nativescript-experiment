import { afterAll, afterEach, beforeAll, beforeEach, describe, expect, it } from 'vitest';

export type DoneCallback = (err?: unknown) => void;
export type LegacyTestFn = (() => void | Promise<unknown>) | ((done: DoneCallback) => void);
export type LegacyLifecycleHook = () => void | Promise<unknown>;

export interface LegacyTestModule {
  readonly setUpModule?: LegacyLifecycleHook;
  readonly tearDownModule?: LegacyLifecycleHook;
  readonly setUp?: LegacyLifecycleHook;
  readonly tearDown?: LegacyLifecycleHook;
  readonly [key: string]: unknown;
}

export const messageType = {
  log: 0,
  info: 1,
  warn: 2,
  error: 3,
} as const;

function fail(message: string): never {
  throw new Error(message);
}

export function assert(test: unknown, message?: string): void {
  if (!test) {
    fail(message ?? `Expected truthy value, received ${String(test)}`);
  }
}

export function assertTrue(test: unknown, message?: string): void {
  if (test !== true) {
    fail(message ?? `Expected true, received ${String(test)}`);
  }
}

export function assertFalse(test: unknown, message?: string): void {
  if (test !== false) {
    fail(message ?? `Expected false, received ${String(test)}`);
  }
}

export function assertEqual<T>(actual: T, expected: T, message?: string): void {
  if (!Object.is(actual, expected) && actual !== expected) {
    fail(
      message ??
        `Expected ${String(actual)} to equal ${String(expected)}`,
    );
  }
}

export function assertNotEqual<T>(actual: T, expected: T, message?: string): void {
  if (Object.is(actual, expected) || actual === expected) {
    fail(
      message ??
        `Expected ${String(actual)} not to equal ${String(expected)}`,
    );
  }
}

export function assertNull(actual: unknown, message?: string): void {
  if (actual !== null) {
    fail(message ?? `Expected null, received ${String(actual)}`);
  }
}

export function assertNotNull(actual: unknown, message?: string): void {
  if (actual === null || actual === undefined) {
    fail(message ?? `Expected non-null value, received ${String(actual)}`);
  }
}

export function assertUndefined(actual: unknown, message?: string): void {
  if (actual !== undefined) {
    fail(message ?? `Expected undefined, received ${String(actual)}`);
  }
}

export function assertNotUndefined(actual: unknown, message?: string): void {
  if (actual === undefined) {
    fail(message ?? 'Expected defined value, received undefined');
  }
}

export function assertDeepEqual(
  actual: unknown,
  expected: unknown,
  message?: string,
): void {
  try {
    expect(actual).toEqual(expected);
  } catch (err) {
    if (message) {
      const detail = err instanceof Error ? err.message : String(err);
      fail(`${message}: ${detail}`);
    }
    throw err;
  }
}

export function assertArrayMatches<T>(
  actual: readonly T[],
  expected: readonly T[],
  message?: string,
): void {
  assertEqual(
    actual.length,
    expected.length,
    message ??
      `Array length mismatch: actual=${actual.length}, expected=${expected.length}`,
  );
  for (let i = 0; i < expected.length; i++) {
    assertEqual(
      actual[i],
      expected[i],
      message ??
        `Array element mismatch at index ${i}: actual=${String(actual[i])}, expected=${String(expected[i])}`,
    );
  }
}

export function assertMatches(
  actual: string,
  pattern: RegExp,
  message?: string,
): void {
  if (!pattern.test(actual)) {
    fail(message ?? `Expected "${actual}" to match ${String(pattern)}`);
  }
}

export function assertThrows(
  testFunc: () => unknown,
  assertMessage?: string,
  expectedErrorMessage?: string | RegExp,
): void {
  let caught: unknown;
  let threw = false;
  try {
    testFunc();
  } catch (err) {
    threw = true;
    caught = err;
  }

  if (!threw) {
    fail(assertMessage ?? 'Expected function to throw an error, but it did not');
  }

  if (expectedErrorMessage !== undefined) {
    const actualMessage =
      caught instanceof Error ? caught.message : String(caught);
    if (typeof expectedErrorMessage === 'string') {
      if (actualMessage !== expectedErrorMessage) {
        fail(
          assertMessage ??
            `Expected error message "${expectedErrorMessage}", received "${actualMessage}"`,
        );
      }
    } else if (!expectedErrorMessage.test(actualMessage)) {
      fail(
        assertMessage ??
          `Expected error message "${actualMessage}" to match ${String(expectedErrorMessage)}`,
      );
    }
  }
}

export function time(): number {
  return performance.now();
}

export function wait(seconds: number): Promise<void> {
  return new Promise((resolve) => {
    setTimeout(resolve, Math.max(0, seconds * 1000));
  });
}

export async function waitUntilReady(
  isReady: () => boolean,
  timeoutSec = 10,
  shouldThrow = true,
): Promise<void> {
  if (isReady()) {
    return;
  }

  const deadline = performance.now() + timeoutSec * 1000;
  while (performance.now() < deadline) {
    await new Promise((resolve) => setTimeout(resolve, 10));
    if (isReady()) {
      return;
    }
  }

  if (shouldThrow && !isReady()) {
    fail(`waitUntilReady timed out after ${timeoutSec}s`);
  }
}

export function write(_message: string, _type: number = messageType.info): void {
  // Intentionally silent in headless Vitest runs to keep test output clean.
}

function isLegacyTestFunction(value: unknown): value is LegacyTestFn {
  return typeof value === 'function';
}

function invokeLegacyTest(fn: LegacyTestFn): Promise<void> {
  if (fn.length >= 1) {
    return new Promise<void>((resolve, reject) => {
      let settled = false;
      const done: DoneCallback = (err?: unknown) => {
        if (settled) {
          return;
        }
        settled = true;
        if (err !== undefined && err !== null) {
          reject(err instanceof Error ? err : new Error(String(err)));
        } else {
          resolve();
        }
      };

      try {
        (fn as (done: DoneCallback) => void)(done);
      } catch (err) {
        done(err);
      }
    });
  }

  return Promise.resolve((fn as () => void | Promise<unknown>)()).then(
    () => undefined,
  );
}

export function registerLegacyTestSuite(
  suiteName: string,
  moduleExports: LegacyTestModule,
): void {
  describe(suiteName, () => {
    if (typeof moduleExports.setUpModule === 'function') {
      const hook = moduleExports.setUpModule;
      beforeAll(async () => {
        await hook();
      });
    }

    if (typeof moduleExports.tearDownModule === 'function') {
      const hook = moduleExports.tearDownModule;
      afterAll(async () => {
        await hook();
      });
    }

    if (typeof moduleExports.setUp === 'function') {
      const hook = moduleExports.setUp;
      beforeEach(async () => {
        await hook();
      });
    }

    if (typeof moduleExports.tearDown === 'function') {
      const hook = moduleExports.tearDown;
      afterEach(async () => {
        await hook();
      });
    }

    for (const [exportName, exportValue] of Object.entries(moduleExports)) {
      if (!exportName.startsWith('test')) {
        continue;
      }
      if (!isLegacyTestFunction(exportValue)) {
        continue;
      }
      it(exportName, () => invokeLegacyTest(exportValue));
    }
  });
}
