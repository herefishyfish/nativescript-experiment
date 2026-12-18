/**
 * Shared pure-TS headless geometry helpers for `@ns-experiment/compat` layouts.
 * Zero MasonKit dependency.
 */

import {
  View,
  resolveDimensionPx,
  type HorizontalAlignmentValue,
  type LengthValue,
  type VerticalAlignmentValue,
} from '../view.js';

export function isViewCollapsed(view: View): boolean {
  const vis = (view.visibility ?? 'visible').trim().toLowerCase();
  return vis === 'collapse' || vis === 'collapsed';
}

export function clampMinMax(
  value: number,
  minLen: LengthValue,
  maxLen: LengthValue,
  basis: number,
): number {
  let result = value;
  const maxVal = resolveDimensionPx(maxLen, basis);
  if (maxVal !== null && result > maxVal) {
    result = maxVal;
  }
  const minVal = resolveDimensionPx(minLen, basis);
  if (minVal !== null && result < minVal) {
    result = minVal;
  }
  return result < 0 ? 0 : result;
}

/**
 * Compute child's X coordinate inside a slot `[slotX, slotX + slotW]`
 * (including `marginLeft` and alignment).
 */
export function alignChildX(
  slotX: number,
  slotW: number,
  itemW: number,
  marginLeft: number,
  marginRight: number,
  alignment: HorizontalAlignmentValue,
): number {
  const free = Math.max(0, slotW - marginLeft - marginRight - itemW);
  switch (alignment) {
    case 'center':
      return slotX + marginLeft + free / 2;
    case 'right':
      return slotX + marginLeft + free;
    case 'left':
    case 'stretch':
    default:
      return slotX + marginLeft;
  }
}

/**
 * Compute child's Y coordinate inside a slot `[slotY, slotY + slotH]`
 * (including `marginTop` and alignment).
 */
export function alignChildY(
  slotY: number,
  slotH: number,
  itemH: number,
  marginTop: number,
  marginBottom: number,
  alignment: VerticalAlignmentValue,
): number {
  const free = Math.max(0, slotH - marginTop - marginBottom - itemH);
  switch (alignment) {
    case 'middle':
    case 'center':
      return slotY + marginTop + free / 2;
    case 'bottom':
      return slotY + marginTop + free;
    case 'top':
    case 'stretch':
    default:
      return slotY + marginTop;
  }
}
