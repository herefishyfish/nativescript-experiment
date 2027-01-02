/**
 * `@nativescript/core/utils/lazy`-compatible memoized lazy initializer.
 *
 * Evaluates `action` at most once (on first invocation) and caches the result
 * for all subsequent calls, including falsy values (`0`, `false`, `""`, `null`).
 */
export function lazy<T>(action: () => T): () => T {
  let initialized = false;
  let value!: T;
  let factory: (() => T) | undefined = action;

  return (): T => {
    if (!initialized) {
      const fn = factory!;
      value = fn();
      initialized = true;
      factory = undefined;
    }
    return value;
  };
}

export default lazy;
