import { clamp01, lerpNumber, lerpRgba, resolveCurve } from './math.js';
import type { ExtrapolateMode, InterpolatorOptions } from './types.js';

function validateInterpolationRange(
  inputRange: readonly number[],
  outputRange: readonly number[],
): void {
  if (inputRange.length < 2) {
    throw new RangeError('inputRange must contain at least 2 points');
  }
  if (inputRange.length !== outputRange.length) {
    throw new RangeError(
      `inputRange (${inputRange.length}) and outputRange (${outputRange.length}) must have equal length`,
    );
  }
  for (let i = 1; i < inputRange.length; i += 1) {
    if (inputRange[i]! < inputRange[i - 1]!) {
      throw new RangeError('inputRange must be monotonically non-decreasing');
    }
  }
}

function findSegmentIndex(sortedInputs: readonly number[], value: number): number {
  const lastIdx = sortedInputs.length - 1;
  for (let i = 0; i < lastIdx; i += 1) {
    if (value >= sortedInputs[i]! && value <= sortedInputs[i + 1]!) {
      return i;
    }
  }
  return 0;
}

/** Creates a scroll/gesture-linked scalar interpolator over piecewise ranges. */
export function createInterpolator(
  inputRange: readonly number[],
  outputRange: readonly number[],
  options: InterpolatorOptions = {},
): (value: number) => number {
  validateInterpolationRange(inputRange, outputRange);
  const inCopy = [...inputRange];
  const outCopy = [...outputRange];
  const lastIdx = inCopy.length - 1;
  const leftMode: ExtrapolateMode =
    options.extrapolateLeft ?? options.extrapolate ?? 'clamp';
  const rightMode: ExtrapolateMode =
    options.extrapolateRight ?? options.extrapolate ?? 'clamp';
  const easing = options.easing ? resolveCurve(options.easing) : null;

  return (value: number): number => {
    const firstIn = inCopy[0]!;
    const lastIn = inCopy[lastIdx]!;

    if (value < firstIn) {
      if (leftMode === 'identity') return value;
      if (leftMode === 'clamp') return outCopy[0]!;
      const span = inCopy[1]! - firstIn;
      if (span === 0) return outCopy[0]!;
      const t = (value - firstIn) / span;
      return lerpNumber(outCopy[0]!, outCopy[1]!, t);
    }

    if (value > lastIn) {
      if (rightMode === 'identity') return value;
      if (rightMode === 'clamp') return outCopy[lastIdx]!;
      const prevIn = inCopy[lastIdx - 1]!;
      const span = lastIn - prevIn;
      if (span === 0) return outCopy[lastIdx]!;
      const t = (value - prevIn) / span;
      return lerpNumber(outCopy[lastIdx - 1]!, outCopy[lastIdx]!, t);
    }

    const idx = findSegmentIndex(inCopy, value);
    const inA = inCopy[idx]!;
    const inB = inCopy[idx + 1]!;
    const span = inB - inA;
    const rawT = span === 0 ? 1 : (value - inA) / span;
    const t = easing ? easing(rawT) : rawT;
    return lerpNumber(outCopy[idx]!, outCopy[idx + 1]!, t);
  };
}

/** Creates a scroll/gesture-linked RGBA color (`0xRRGGBBAA`) interpolator. */
export function createColorInterpolator(
  inputRange: readonly number[],
  rgbaOutputRange: readonly number[],
  options: Omit<InterpolatorOptions, 'extrapolate' | 'extrapolateLeft' | 'extrapolateRight'> = {},
): (value: number) => number {
  validateInterpolationRange(inputRange, rgbaOutputRange);
  const inCopy = [...inputRange];
  const outCopy = rgbaOutputRange.map((c) => c >>> 0);
  const lastIdx = inCopy.length - 1;
  const easing = options.easing ? resolveCurve(options.easing) : null;

  return (value: number): number => {
    if (value <= inCopy[0]!) return outCopy[0]!;
    if (value >= inCopy[lastIdx]!) return outCopy[lastIdx]!;

    const idx = findSegmentIndex(inCopy, value);
    const inA = inCopy[idx]!;
    const inB = inCopy[idx + 1]!;
    const span = inB - inA;
    const rawT = span === 0 ? 1 : clamp01((value - inA) / span);
    const t = easing ? easing(rawT) : rawT;
    return lerpRgba(outCopy[idx]!, outCopy[idx + 1]!, t);
  };
}
