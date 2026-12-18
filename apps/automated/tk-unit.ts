import * as base from '@ns-experiment/test-harness/tk-unit';

export * from '@ns-experiment/test-harness/tk-unit';

export function arrayAssert<T>(
  actual: readonly T[],
  expected: readonly T[],
  message?: string,
): void {
  base.assertArrayMatches(actual, expected, message);
}

export function areClose(actual: number, expected: number, delta: number): boolean {
  return !Number.isNaN(actual) && Math.abs(actual - expected) <= delta;
}

export function assertAreClose(
  actual: number,
  expected: number,
  delta: number,
  message?: string,
): void {
  if (!areClose(actual, expected, delta)) {
    throw new Error(
      `${message ?? 'Numbers are not close enough'}: actual=${actual}, expected=${expected}, delta=${delta}`,
    );
  }
}

export function assertThrowsRegExp(
  testFunc: () => unknown,
  assertMessage?: string,
  expectedMessage?: RegExp,
): void {
  base.assertThrows(testFunc, assertMessage, expectedMessage);
}

export function assertNull(actual: unknown, message?: string): void {
  if (actual !== null && actual !== undefined) {
    throw new Error(message ?? `Expected null/undefined, received ${String(actual)}`);
  }
}

export function assertEqual<T>(actual: T, expected: T, message?: string): void {
  if (
    actual !== null &&
    actual !== undefined &&
    expected !== null &&
    expected !== undefined &&
    typeof (actual as { equals?: unknown }).equals === 'function' &&
    Object.getPrototypeOf(actual) === Object.getPrototypeOf(expected)
  ) {
    if (!(actual as unknown as { equals: (other: T) => boolean }).equals(expected)) {
      throw new Error(
        message ?? `Expected ${String(actual)} to equal ${String(expected)}`,
      );
    }
    return;
  }
  base.assertEqual(actual, expected, message);
}
