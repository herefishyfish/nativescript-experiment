/**
 * Pure value equality, length/percent parsing, 4-edge shorthand formatting,
 * and corner-shape converters shared across `css/style/*`.
 */

import {
  CoreTypes,
  Length,
  PercentLength,
  type LengthType,
  type PercentLengthType,
} from '../../core-types.js';
import type { CssColorLike } from './color.js';

const CSS_WIDE_KEYWORDS = new Set(['initial', 'unset', 'revert', 'inherit']);

export function isCssWideKeyword(value: unknown): value is CoreTypes.CSSWideKeywords {
  return typeof value === 'string' && CSS_WIDE_KEYWORDS.has(value.trim().toLowerCase());
}

export function valuesEqual(a: unknown, b: unknown): boolean {
  if (a === b) {
    return true;
  }
  if (a === null || a === undefined || b === null || b === undefined) {
    return false;
  }
  if (typeof a === 'object' && typeof b === 'object') {
    if (typeof (a as { equals?: unknown }).equals === 'function') {
      return Boolean((a as { equals: (x: unknown) => boolean }).equals(b));
    }
    if ('argb' in a && 'argb' in b) {
      return (a as CssColorLike).argb === (b as CssColorLike).argb;
    }
    if ('unit' in a && 'value' in a && 'unit' in b && 'value' in b) {
      return PercentLength.equals(a as PercentLengthType, b as PercentLengthType);
    }
  }
  if (
    (typeof a === 'number' && typeof b === 'object' && b !== null && 'unit' in b) ||
    (typeof b === 'number' && typeof a === 'object' && a !== null && 'unit' in a)
  ) {
    return PercentLength.equals(a as PercentLengthType, b as PercentLengthType);
  }
  return false;
}

export function toNumericDip(val: unknown): number {
  if (typeof val === 'number') {
    return Number.isFinite(val) ? val : 0;
  }
  if (typeof val === 'string') {
    const parsed = PercentLength.parse(val);
    return toNumericDip(parsed);
  }
  if (val && typeof val === 'object' && 'unit' in val && 'value' in val) {
    const u = val as { unit: string; value: number };
    if (u.unit === 'dip' || u.unit === 'px') {
      return u.value;
    }
    return 0;
  }
  return 0;
}

export function parsePercentLengthOrDefault(
  raw: unknown,
  fallback: PercentLengthType,
): PercentLengthType {
  if (raw === undefined || raw === null || raw === '') {
    return fallback;
  }
  if (typeof raw === 'string') {
    const trimmed = raw.trim();
    if (!trimmed) return fallback;
    try {
      return PercentLength.parse(trimmed);
    } catch {
      return raw as PercentLengthType;
    }
  }
  return raw as PercentLengthType;
}

export function parseLengthOrDefault(raw: unknown, fallback: LengthType): LengthType {
  if (raw === undefined || raw === null || raw === '') {
    return fallback;
  }
  if (typeof raw === 'string') {
    const trimmed = raw.trim();
    if (!trimmed) return fallback;
    try {
      return Length.parse(trimmed);
    } catch {
      return raw as LengthType;
    }
  }
  return raw as LengthType;
}

export function expandFourShorthand<T>(tokens: readonly T[]): [T, T, T, T] {
  if (tokens.length === 1) {
    return [tokens[0]!, tokens[0]!, tokens[0]!, tokens[0]!];
  }
  if (tokens.length === 2) {
    return [tokens[0]!, tokens[1]!, tokens[0]!, tokens[1]!];
  }
  if (tokens.length === 3) {
    return [tokens[0]!, tokens[1]!, tokens[2]!, tokens[1]!];
  }
  return [tokens[0]!, tokens[1]!, tokens[2]!, tokens[3]!];
}

export function formatFourLengths(
  t: PercentLengthType,
  r: PercentLengthType,
  b: PercentLengthType,
  l: PercentLengthType,
): string | PercentLengthType {
  if (
    PercentLength.equals(t, r) &&
    PercentLength.equals(t, b) &&
    PercentLength.equals(t, l)
  ) {
    return t;
  }
  return `${PercentLength.convertToString(t)} ${PercentLength.convertToString(r)} ${PercentLength.convertToString(b)} ${PercentLength.convertToString(l)}`;
}

export function formatFourFixedLengths(
  t: LengthType,
  r: LengthType,
  b: LengthType,
  l: LengthType,
): string | LengthType {
  if (Length.equals(t, r) && Length.equals(t, b) && Length.equals(t, l)) {
    return t;
  }
  return `${Length.convertToString(t)} ${Length.convertToString(r)} ${Length.convertToString(b)} ${Length.convertToString(l)}`;
}

export function normalizeCornerShape(value: unknown): CoreTypes.CornerShapeType | null {
  return CoreTypes.CornerShape.normalize(value);
}

export function isCornerShapeValid(value: unknown): value is CoreTypes.CornerShapeType {
  return CoreTypes.CornerShape.isValid(value);
}

export function parseCornerShape(value: string): CoreTypes.CornerShapeType {
  return CoreTypes.CornerShape.parse(value);
}

export function isIosCornerShapeValid(value: unknown): value is CoreTypes.IosCornerShapeType {
  return CoreTypes.IosCornerShape.isValid(value);
}

export function parseIosCornerShape(value: string): CoreTypes.IosCornerShapeType {
  return CoreTypes.IosCornerShape.parse(value);
}

const CAMEL_TO_KEBAB_RE = /([A-Z])/g;

export function camelToKebab(name: string): string {
  return name.replace(CAMEL_TO_KEBAB_RE, '-$1').toLowerCase();
}
