export interface QueuingStrategy<T = unknown> {
  readonly highWaterMark?: number | undefined;
  readonly size?: ((chunk: T) => number) | undefined;
}

export interface QueuingStrategyInit {
  readonly highWaterMark: number;
}

export class ByteLengthQueuingStrategy implements QueuingStrategy<ArrayBufferView> {
  readonly highWaterMark: number;

  constructor(init: QueuingStrategyInit) {
    if (!init || typeof init !== 'object' || !('highWaterMark' in init)) {
      throw new TypeError("Failed to construct 'ByteLengthQueuingStrategy': highWaterMark is required.");
    }
    this.highWaterMark = Number(init.highWaterMark);
  }

  size(chunk: ArrayBufferView | { readonly byteLength: number }): number {
    return chunk.byteLength;
  }
}

export class CountQueuingStrategy implements QueuingStrategy<unknown> {
  readonly highWaterMark: number;

  constructor(init: QueuingStrategyInit) {
    if (!init || typeof init !== 'object' || !('highWaterMark' in init)) {
      throw new TypeError("Failed to construct 'CountQueuingStrategy': highWaterMark is required.");
    }
    this.highWaterMark = Number(init.highWaterMark);
  }

  size(): number {
    return 1;
  }
}

export function extractHighWaterMark(
  strategy: { readonly highWaterMark?: number | undefined } | undefined,
  defaultHwm: number,
): number {
  if (strategy === undefined || strategy.highWaterMark === undefined) {
    return defaultHwm;
  }
  const hwm = Number(strategy.highWaterMark);
  if (Number.isNaN(hwm) || hwm < 0) {
    throw new RangeError(`Invalid highWaterMark: ${String(strategy.highWaterMark)}`);
  }
  return hwm;
}

export function extractSizeAlgorithm<T>(
  strategy: QueuingStrategy<T> | undefined,
): (chunk: T) => number {
  if (strategy?.size !== undefined) {
    if (typeof strategy.size !== 'function') {
      throw new TypeError('QueuingStrategy.size must be a function.');
    }
    const sizeFn = strategy.size;
    return (chunk: T) => {
      const value = Number(sizeFn.call(strategy, chunk));
      if (!Number.isFinite(value) || value < 0) {
        throw new RangeError(`Invalid chunk size: ${String(value)}`);
      }
      return value;
    };
  }
  return () => 1;
}
