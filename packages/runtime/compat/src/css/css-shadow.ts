/**
 * `@nativescript/core/ui/styling/css-shadow`-compatible CSS box-shadow / text-shadow parser.
 */

import { Length, type LengthType } from '../core-types.js';
import { isCssColorValid, parseCssColorValue, splitCssTokens, type CssColorLike } from './style.js';

export interface ShadowCSSValues {
  inset: boolean;
  offsetX: LengthType;
  offsetY: LengthType;
  blurRadius?: LengthType | undefined;
  spreadRadius?: LengthType | undefined;
  color?: CssColorLike | undefined;
}

const LENGTH_TOKEN_RE = /^[+-]?(?:\d+\.?\d*|\.\d+)(?:px|dip|dp|%|em|rem|vw|vh)?$/i;

function parseShadowLength(token: string): LengthType {
  const lower = token.trim().toLowerCase();
  if (lower === '0') {
    return { value: 0, unit: 'dip' };
  }
  if (lower.endsWith('px')) {
    return { value: Number.parseFloat(lower.slice(0, -2)) || 0, unit: 'px' };
  }
  if (lower.endsWith('dip')) {
    return { value: Number.parseFloat(lower.slice(0, -3)) || 0, unit: 'dip' };
  }
  if (lower.endsWith('dp')) {
    return { value: Number.parseFloat(lower.slice(0, -2)) || 0, unit: 'dip' };
  }
  try {
    return Length.parse(lower);
  } catch {
    return { value: Number.parseFloat(lower) || 0, unit: 'dip' };
  }
}

/**
 * Parse a CSS `box-shadow` or `text-shadow` declaration value into structured `ShadowCSSValues`.
 */
export function parseCSSShadow(value: string | null | undefined): ShadowCSSValues | null {
  if (typeof value !== 'string') {
    return null;
  }
  const trimmed = value.trim();
  if (!trimmed || trimmed.toLowerCase() === 'none') {
    return null;
  }

  const tokens = splitCssTokens(trimmed);
  if (tokens.length === 0) {
    return null;
  }

  let inset = false;
  let color: CssColorLike | undefined;
  const lengths: LengthType[] = [];

  for (const token of tokens) {
    const lower = token.toLowerCase();
    if (lower === 'inset') {
      inset = true;
      continue;
    }
    if (LENGTH_TOKEN_RE.test(token)) {
      lengths.push(parseShadowLength(token));
      continue;
    }
    if (color === undefined && isCssColorValid(token)) {
      color = parseCssColorValue(token);
      continue;
    }
  }

  if (lengths.length < 2) {
    return null;
  }

  return {
    inset,
    offsetX: lengths[0]!,
    offsetY: lengths[1]!,
    blurRadius: lengths[2],
    spreadRadius: lengths[3],
    color,
  };
}
