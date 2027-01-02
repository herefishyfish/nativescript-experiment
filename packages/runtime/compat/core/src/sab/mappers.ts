/**
 * Zero-allocation value & string-to-enum mappers for `BACKEND_STANDARD = 1` SAB encoding.
 */

import { StandardLayoutUnit } from './protocol.js';

/** @internal Reusable scratch output for `parseStandardSabLength` to avoid per-call allocations. */
export const parsedStandardSabLength: { value: number; unit: number } = {
  value: 0,
  unit: StandardLayoutUnit.AUTO,
};

/**
 * Parse a compat `LengthValue` into `parsedStandardSabLength.{value, unit}` without allocating.
 * Percent values are normalized to `0..1` (`'80%'` -> `0.8`, `StandardLayoutUnit.PERCENT`).
 */
export function parseStandardSabLength(raw: unknown): void {
  if (raw === undefined || raw === null || raw === 'auto' || raw === '' || raw === 'none') {
    parsedStandardSabLength.value = 0;
    parsedStandardSabLength.unit = StandardLayoutUnit.AUTO;
    return;
  }
  if (typeof raw === 'number') {
    if (Number.isFinite(raw)) {
      parsedStandardSabLength.value = raw;
      parsedStandardSabLength.unit = StandardLayoutUnit.DIP;
    } else {
      parsedStandardSabLength.value = 0;
      parsedStandardSabLength.unit = StandardLayoutUnit.AUTO;
    }
    return;
  }
  if (typeof raw === 'object' && 'unit' in raw && 'value' in raw) {
    const u = raw as { unit: string; value: number };
    const v = Number(u.value);
    if (!Number.isFinite(v)) {
      parsedStandardSabLength.value = 0;
      parsedStandardSabLength.unit = StandardLayoutUnit.AUTO;
      return;
    }
    if (u.unit === '%') {
      parsedStandardSabLength.value = v;
      parsedStandardSabLength.unit = StandardLayoutUnit.PERCENT;
      return;
    }
    if (u.unit === 'px') {
      parsedStandardSabLength.value = v;
      parsedStandardSabLength.unit = StandardLayoutUnit.PX;
      return;
    }
    parsedStandardSabLength.value = v;
    parsedStandardSabLength.unit = StandardLayoutUnit.DIP;
    return;
  }

  const trimmed = String(raw).trim().toLowerCase();
  if (trimmed === '' || trimmed === 'auto' || trimmed === 'none') {
    parsedStandardSabLength.value = 0;
    parsedStandardSabLength.unit = StandardLayoutUnit.AUTO;
    return;
  }
  if (trimmed.endsWith('%')) {
    const pct = Number.parseFloat(trimmed.slice(0, -1));
    if (Number.isFinite(pct)) {
      parsedStandardSabLength.value = pct / 100;
      parsedStandardSabLength.unit = StandardLayoutUnit.PERCENT;
    } else {
      parsedStandardSabLength.value = 0;
      parsedStandardSabLength.unit = StandardLayoutUnit.AUTO;
    }
    return;
  }
  if (trimmed.endsWith('px')) {
    const px = Number.parseFloat(trimmed.slice(0, -2));
    if (Number.isFinite(px)) {
      parsedStandardSabLength.value = px;
      parsedStandardSabLength.unit = StandardLayoutUnit.PX;
    } else {
      parsedStandardSabLength.value = 0;
      parsedStandardSabLength.unit = StandardLayoutUnit.AUTO;
    }
    return;
  }
  const dip = Number.parseFloat(trimmed.replace(/(dip|dp)$/, ''));
  if (Number.isFinite(dip)) {
    parsedStandardSabLength.value = dip;
    parsedStandardSabLength.unit = StandardLayoutUnit.DIP;
  } else {
    parsedStandardSabLength.value = 0;
    parsedStandardSabLength.unit = StandardLayoutUnit.AUTO;
  }
}

/** Map compat `flexDirection` to `BACKEND_STANDARD` wire enum (`0=row, 1=row-reverse, 2=column, 3=column-reverse`). */
export function mapStandardSabFlexDirection(value: string | undefined): number {
  switch ((value ?? 'row').trim().toLowerCase()) {
    case 'row-reverse':
      return 1;
    case 'column':
      return 2;
    case 'column-reverse':
      return 3;
    case 'row':
    default:
      return 0;
  }
}

export function mapStandardSabFlexWrap(value: string | undefined): number {
  switch ((value ?? 'nowrap').trim().toLowerCase()) {
    case 'wrap':
      return 1;
    case 'wrap-reverse':
      return 2;
    case 'nowrap':
    default:
      return 0;
  }
}

export function mapStandardSabJustifyContent(value: string | undefined): number {
  switch ((value ?? 'flex-start').trim().toLowerCase()) {
    case 'flex-end':
    case 'end':
      return 1;
    case 'center':
      return 2;
    case 'space-between':
      return 3;
    case 'space-around':
      return 4;
    case 'space-evenly':
      return 5;
    case 'flex-start':
    case 'start':
    default:
      return 0;
  }
}

export function mapStandardSabAlignItems(value: string | undefined): number {
  switch ((value ?? 'stretch').trim().toLowerCase()) {
    case 'flex-start':
    case 'start':
      return 1;
    case 'flex-end':
    case 'end':
      return 2;
    case 'center':
      return 3;
    case 'baseline':
      return 4;
    case 'stretch':
    default:
      return 0;
  }
}

export function mapStandardSabAlignContent(value: string | undefined): number {
  switch ((value ?? 'stretch').trim().toLowerCase()) {
    case 'flex-start':
    case 'start':
      return 1;
    case 'flex-end':
    case 'end':
      return 2;
    case 'center':
      return 3;
    case 'space-between':
      return 4;
    case 'space-around':
      return 5;
    case 'stretch':
    default:
      return 0;
  }
}

export function mapStandardSabAlignSelf(value: string | undefined): number {
  switch ((value ?? 'auto').trim().toLowerCase()) {
    case 'stretch':
      return 1;
    case 'flex-start':
    case 'start':
      return 2;
    case 'flex-end':
    case 'end':
      return 3;
    case 'center':
      return 4;
    case 'baseline':
      return 5;
    case 'auto':
    default:
      return 0;
  }
}

export function mapStandardSabTextAlignment(value: string | undefined): number {
  switch ((value ?? 'initial').trim().toLowerCase()) {
    case 'left':
      return 1;
    case 'center':
      return 2;
    case 'right':
      return 3;
    case 'initial':
    default:
      return 0;
  }
}

export function mapStandardSabFontWeight(weight: string | number | undefined): number {
  if (weight === undefined || weight === null) {
    return 400;
  }
  if (typeof weight === 'number') {
    return Number.isFinite(weight) ? Math.round(weight) : 400;
  }
  const n = weight.trim().toLowerCase();
  switch (n) {
    case 'thin':
      return 100;
    case 'extralight':
    case 'extra-light':
      return 200;
    case 'light':
      return 300;
    case 'normal':
      return 400;
    case 'medium':
      return 500;
    case 'semibold':
    case 'semi-bold':
      return 600;
    case 'bold':
      return 700;
    case 'extrabold':
    case 'extra-bold':
      return 800;
    case 'black':
      return 900;
    default: {
      const parsed = Number.parseInt(n, 10);
      return Number.isFinite(parsed) ? parsed : 400;
    }
  }
}

export function mapStandardSabFontStyle(style: string | undefined): number {
  return (style ?? 'normal').trim().toLowerCase() === 'italic' ? 1 : 0;
}

export function mapStandardSabTextDecoration(value: string | undefined): number {
  const n = (value ?? 'none').trim().toLowerCase();
  if (n === '' || n === 'none') {
    return 0;
  }
  let mask = 0;
  if (n.indexOf('underline') !== -1) mask |= 1;
  if (n.indexOf('line-through') !== -1) mask |= 2;
  return mask;
}

export function mapStandardSabTextTransform(value: string | undefined): number {
  switch ((value ?? 'none').trim().toLowerCase()) {
    case 'capitalize':
      return 1;
    case 'uppercase':
      return 2;
    case 'lowercase':
      return 3;
    case 'none':
    case 'initial':
    default:
      return 0;
  }
}

export function mapStandardSabKeyboardType(value: string | undefined): number {
  switch ((value ?? 'text').trim().toLowerCase()) {
    case 'datetime':
      return 1;
    case 'phone':
      return 2;
    case 'number':
      return 3;
    case 'url':
      return 4;
    case 'email':
      return 5;
    case 'integer':
      return 6;
    case 'decimal':
      return 7;
    case 'text':
    default:
      return 0;
  }
}

export function mapStandardSabReturnKeyType(value: string | undefined): number {
  switch ((value ?? 'done').trim().toLowerCase()) {
    case 'next':
      return 1;
    case 'go':
      return 2;
    case 'search':
      return 3;
    case 'send':
      return 4;
    case 'done':
    default:
      return 0;
  }
}

export function mapStandardSabA11yRole(value: string | undefined): number {
  switch ((value ?? '').trim().toLowerCase()) {
    case 'button':
      return 1;
    case 'link':
      return 2;
    case 'header':
      return 3;
    case 'image':
      return 4;
    case 'imagebutton':
      return 5;
    case 'search':
      return 6;
    case 'summary':
      return 7;
    case 'statictext':
    case 'text':
      return 8;
    case 'adjustable':
      return 9;
    case 'checkbox':
      return 10;
    case 'switch':
      return 11;
    case 'radiobutton':
      return 12;
    case 'tab':
      return 13;
    case 'progressbar':
      return 14;
    case 'spinbutton':
      return 15;
    case 'playssound':
      return 16;
    case 'keyboardkey':
      return 17;
    default:
      return 0;
  }
}
