/**
 * Pure length, edge, color, snapshot equality, and enum parsing helpers for `View`
 * layout and style properties.
 */

import { CoreTypes, Length, PercentLength } from '../core-types.js';
import {
  hasExternalColorConstructor,
  isCssColorValid,
  parseCssColorValue,
  tryParseCssColorArgb,
  type CssColorLike,
} from '../css/style.js';
import {
  CompatAlignItems,
  CompatAlignSelf,
  CompatFlexDirection,
  CompatFlexWrap,
  CompatHostVisibility,
  CompatJustifyContent,
  CompatStyleUnit,
} from '../kernel-host.js';
import type {
  AlignItemsValue,
  AlignSelfValue,
  BackgroundInternalSnapshot,
  EdgeValue,
  FlexDirectionValue,
  FlexWrapValue,
  FontInternalSnapshot,
  JustifyContentValue,
  LengthValue,
  VisibilityValue,
} from './view-types.js';

export function parseDimension(raw: LengthValue | undefined): { value: number; unit: number } {
  if (raw === undefined || raw === 'auto' || raw === '') {
    return { value: 0, unit: CompatStyleUnit.AUTO };
  }
  if (typeof raw === 'number') {
    return Number.isFinite(raw)
      ? { value: raw, unit: CompatStyleUnit.POINTS }
      : { value: 0, unit: CompatStyleUnit.AUTO };
  }
  if (typeof raw === 'object' && raw !== null && 'unit' in raw && 'value' in raw) {
    const u = raw as { unit: string; value: number };
    if (!Number.isFinite(u.value)) {
      return { value: 0, unit: CompatStyleUnit.AUTO };
    }
    if (u.unit === '%') {
      return { value: u.value * 100, unit: CompatStyleUnit.PERCENT };
    }
    return { value: u.value, unit: CompatStyleUnit.POINTS };
  }

  const trimmed = String(raw).trim().toLowerCase();
  if (trimmed === 'auto' || trimmed === '') {
    return { value: 0, unit: CompatStyleUnit.AUTO };
  }
  if (trimmed.endsWith('%')) {
    const parsed = Number.parseFloat(trimmed.slice(0, -1));
    return Number.isFinite(parsed)
      ? { value: parsed, unit: CompatStyleUnit.PERCENT }
      : { value: 0, unit: CompatStyleUnit.AUTO };
  }

  const stripped = trimmed.replace(/(dip|px|dp)$/, '');
  const parsed = Number.parseFloat(stripped);
  return Number.isFinite(parsed)
    ? { value: parsed, unit: CompatStyleUnit.POINTS }
    : { value: 0, unit: CompatStyleUnit.AUTO };
}

export function resolveDimensionPx(raw: LengthValue | undefined, basis: number): number | null {
  const dim = parseDimension(raw);
  if (dim.unit === CompatStyleUnit.POINTS) {
    return dim.value;
  }
  if (dim.unit === CompatStyleUnit.PERCENT) {
    return Number.isFinite(basis) ? (dim.value / 100) * basis : null;
  }
  return null;
}

export function parseSingleEdgeNumber(token: string | number): number {
  if (typeof token === 'number') {
    return Number.isFinite(token) ? token : 0;
  }
  if (token && typeof token === 'object' && 'value' in (token as object)) {
    const v = (token as { value: number }).value;
    return Number.isFinite(v) ? v : 0;
  }
  const parsed = Number.parseFloat(String(token).trim().replace(/(dip|px|dp)$/, ''));
  return Number.isFinite(parsed) ? parsed : 0;
}

export function parseStrictEdgeNumber(token: string | number): number {
  if (typeof token === 'number') {
    if (!Number.isFinite(token)) {
      throw new Error(`Invalid length value: ${String(token)}`);
    }
    return token;
  }
  const parsed = Length.parse(token);
  if (typeof parsed === 'number') {
    return parsed;
  }
  if (parsed && typeof parsed === 'object' && 'value' in parsed) {
    return parsed.value;
  }
  throw new Error(`Invalid length value: ${String(token)}`);
}

export function parseStrictLengthString(raw: string): LengthValue {
  // Validate via PercentLength.parse while preserving raw string for compat `view.width` parity
  PercentLength.parse(raw);
  return raw;
}

export function parseStrictFixedLengthString(raw: string): LengthValue {
  Length.parse(raw);
  return raw;
}

const CSS_VAR_EXPR_RE = /\bvar\s*\(/i;

export function isCssVarExpression(raw: string): boolean {
  return CSS_VAR_EXPR_RE.test(raw);
}

export function validateColorOrThrow(raw: string): string | CssColorLike {
  if (isCssVarExpression(raw)) {
    return raw.trim();
  }
  if (tryParseCssColorArgb(raw) !== null || isCssColorValid(raw)) {
    return hasExternalColorConstructor() ? (parseCssColorValue(raw) ?? raw) : raw;
  }
  throw new Error(`Invalid color: ${raw}`);
}

export function colorToPrimitive(value: string | number | CssColorLike | undefined): string | number | undefined {
  if (value === undefined || value === null) {
    return undefined;
  }
  if (typeof value === 'object' && 'hex' in value) {
    return value.hex;
  }
  return value;
}

export function colorsEqual(
  x: string | number | CssColorLike | undefined,
  y: string | number | CssColorLike | undefined,
): boolean {
  if (x === y) {
    return true;
  }
  if (x === undefined || y === undefined || x === null || y === null) {
    return false;
  }
  if (
    (typeof x === 'string' && isCssVarExpression(x)) ||
    (typeof y === 'string' && isCssVarExpression(y))
  ) {
    return false;
  }
  const ax =
    typeof x === 'string'
      ? tryParseCssColorArgb(x)
      : typeof x === 'object' && 'argb' in x
        ? x.argb >>> 0
        : typeof x === 'number'
          ? x >>> 0
          : null;
  const ay =
    typeof y === 'string'
      ? tryParseCssColorArgb(y)
      : typeof y === 'object' && 'argb' in y
        ? y.argb >>> 0
        : typeof y === 'number'
          ? y >>> 0
          : null;
  if (ax !== null && ay !== null) {
    return ax === ay;
  }
  try {
    const px = parseCssColorValue(x);
    const py = parseCssColorValue(y);
    return Boolean(px && py && px.argb === py.argb);
  } catch {
    return false;
  }
}

export function backgroundInternalEquals(a: unknown, b: unknown): boolean {
  if (a === b) return true;
  if (!a || !b || typeof a !== 'object' || typeof b !== 'object') return false;
  const x = a as BackgroundInternalSnapshot;
  const y = b as BackgroundInternalSnapshot;
  return (
    colorsEqual(x.color, y.color) &&
    x.image === y.image &&
    x.repeat === y.repeat &&
    x.position === y.position &&
    x.size === y.size &&
    x.borderTopWidth === y.borderTopWidth &&
    x.borderRightWidth === y.borderRightWidth &&
    x.borderBottomWidth === y.borderBottomWidth &&
    x.borderLeftWidth === y.borderLeftWidth &&
    colorsEqual(x.borderTopColor, y.borderTopColor) &&
    colorsEqual(x.borderRightColor, y.borderRightColor) &&
    colorsEqual(x.borderBottomColor, y.borderBottomColor) &&
    colorsEqual(x.borderLeftColor, y.borderLeftColor) &&
    x.borderTopLeftRadius === y.borderTopLeftRadius &&
    x.borderTopRightRadius === y.borderTopRightRadius &&
    x.borderBottomRightRadius === y.borderBottomRightRadius &&
    x.borderBottomLeftRadius === y.borderBottomLeftRadius
  );
}

export function fontInternalEquals(a: unknown, b: unknown): boolean {
  if (a === b) return true;
  if (!a || !b || typeof a !== 'object' || typeof b !== 'object') return false;
  const x = a as FontInternalSnapshot;
  const y = b as FontInternalSnapshot;
  return (
    x.fontFamily === y.fontFamily &&
    x.fontSize === y.fontSize &&
    x.fontStyle === y.fontStyle &&
    x.fontWeight === y.fontWeight
  );
}

export function parseEdgeShorthand(raw: string | number | undefined): [number, number, number, number] {
  if (raw === undefined || raw === '') {
    return [0, 0, 0, 0];
  }
  if (typeof raw === 'number') {
    const n = Number.isFinite(raw) ? raw : 0;
    return [n, n, n, n];
  }

  const parts = raw.trim().split(/[\s,]+/).filter(Boolean).map(parseSingleEdgeNumber);
  if (parts.length === 0) {
    return [0, 0, 0, 0];
  }
  if (parts.length === 1) {
    return [parts[0]!, parts[0]!, parts[0]!, parts[0]!];
  }
  if (parts.length === 2) {
    return [parts[0]!, parts[1]!, parts[0]!, parts[1]!];
  }
  if (parts.length === 3) {
    return [parts[0]!, parts[1]!, parts[2]!, parts[1]!];
  }
  return [parts[0]!, parts[1]!, parts[2]!, parts[3]!];
}

export function mapVisibility(value: VisibilityValue | string | undefined): number {
  const normalized = (value ?? 'visible').trim().toLowerCase();
  if (normalized === 'hidden') {
    return CompatHostVisibility.HIDDEN;
  }
  if (normalized === 'collapse' || normalized === 'collapsed') {
    return CompatHostVisibility.COLLAPSED;
  }
  return CompatHostVisibility.VISIBLE;
}

export function mapFlexDirection(value: FlexDirectionValue | string | undefined): number {
  switch ((value ?? 'column').trim().toLowerCase()) {
    case 'row':
      return CompatFlexDirection.ROW;
    case 'column':
      return CompatFlexDirection.COLUMN;
    case 'row-reverse':
      return CompatFlexDirection.ROW_REVERSE;
    case 'column-reverse':
      return CompatFlexDirection.COLUMN_REVERSE;
    default:
      return CompatFlexDirection.COLUMN;
  }
}

export function mapFlexWrap(value: FlexWrapValue | string | undefined): number {
  switch ((value ?? 'nowrap').trim().toLowerCase()) {
    case 'wrap':
      return CompatFlexWrap.WRAP;
    case 'wrap-reverse':
      return CompatFlexWrap.WRAP_REVERSE;
    case 'nowrap':
    default:
      return CompatFlexWrap.NO_WRAP;
  }
}

export function mapJustifyContent(value: JustifyContentValue | string | undefined): number {
  switch ((value ?? 'flex-start').trim().toLowerCase()) {
    case 'flex-start':
    case 'start':
      return CompatJustifyContent.FLEX_START;
    case 'flex-end':
    case 'end':
      return CompatJustifyContent.FLEX_END;
    case 'center':
      return CompatJustifyContent.CENTER;
    case 'space-between':
      return CompatJustifyContent.SPACE_BETWEEN;
    case 'space-around':
      return CompatJustifyContent.SPACE_AROUND;
    case 'space-evenly':
      return CompatJustifyContent.SPACE_EVENLY;
    default:
      return CompatJustifyContent.FLEX_START;
  }
}

export function mapAlignItems(value: AlignItemsValue | string | undefined): number {
  switch ((value ?? 'stretch').trim().toLowerCase()) {
    case 'stretch':
      return CompatAlignItems.STRETCH;
    case 'flex-start':
    case 'start':
      return CompatAlignItems.FLEX_START;
    case 'flex-end':
    case 'end':
      return CompatAlignItems.FLEX_END;
    case 'center':
      return CompatAlignItems.CENTER;
    case 'baseline':
      return CompatAlignItems.BASELINE;
    default:
      return CompatAlignItems.STRETCH;
  }
}

export function mapAlignSelf(value: AlignSelfValue | string | undefined): number {
  switch ((value ?? 'auto').trim().toLowerCase()) {
    case 'auto':
      return CompatAlignSelf.AUTO;
    case 'stretch':
      return CompatAlignSelf.STRETCH;
    case 'flex-start':
    case 'start':
      return CompatAlignSelf.FLEX_START;
    case 'flex-end':
    case 'end':
      return CompatAlignSelf.FLEX_END;
    case 'center':
      return CompatAlignSelf.CENTER;
    case 'baseline':
      return CompatAlignSelf.BASELINE;
    default:
      return CompatAlignSelf.AUTO;
  }
}

export function onHeadlessLayoutPropChanged(target: { _flushHeadlessIfListening?: () => void }): void {
  target._flushHeadlessIfListening?.();
}

export function parseMarginEdgeValue(token: EdgeValue): any {
  if (typeof token === 'number') {
    return Number.isFinite(token) ? token : 0;
  }
  if (token && typeof token === 'object' && 'unit' in token && 'value' in token) {
    if (token.unit === '%') {
      return { unit: '%', value: Number.isFinite(token.value) ? token.value : 0 };
    }
    return Number.isFinite(token.value) ? token.value : 0;
  }
  const trimmed = String(token).trim().toLowerCase();
  if (trimmed.endsWith('%')) {
    const parsed = Number.parseFloat(trimmed.slice(0, -1));
    return { unit: '%', value: Number.isFinite(parsed) ? parsed / 100 : 0 };
  }
  const parsed = Number.parseFloat(trimmed.replace(/(dip|px|dp)$/, ''));
  return Number.isFinite(parsed) ? parsed : 0;
}

export function parseMarginEdgeShorthand(raw: EdgeValue | undefined): [any, any, any, any] {
  if (raw === undefined || raw === '') {
    return [0, 0, 0, 0];
  }
  if (typeof raw === 'number') {
    const n = Number.isFinite(raw) ? raw : 0;
    return [n, n, n, n];
  }
  if (typeof raw === 'object' && raw !== null && 'unit' in raw && 'value' in raw) {
    const v = parseMarginEdgeValue(raw);
    return [v, v, v, v];
  }

  const parts = String(raw).trim().split(/[\s,]+/).filter(Boolean).map(parseMarginEdgeValue);
  if (parts.length === 0) {
    return [0, 0, 0, 0];
  }
  if (parts.length === 1) {
    return [parts[0]!, parts[0]!, parts[0]!, parts[0]!];
  }
  if (parts.length === 2) {
    return [parts[0]!, parts[1]!, parts[0]!, parts[1]!];
  }
  if (parts.length === 3) {
    return [parts[0]!, parts[1]!, parts[2]!, parts[1]!];
  }
  return [parts[0]!, parts[1]!, parts[2]!, parts[3]!];
}

export function resolveEdgePx(raw: unknown, basis: number, density = 1): number {
  if (raw === undefined || raw === null) {
    return 0;
  }
  if (typeof raw === 'number') {
    return Number.isFinite(raw) ? raw * density : 0;
  }
  if (typeof raw === 'object' && 'unit' in (raw as object) && 'value' in (raw as object)) {
    const u = raw as { unit: string; value: number };
    if (!Number.isFinite(u.value)) return 0;
    if (u.unit === '%') {
      return Number.isFinite(basis) && basis >= 0 ? Math.round(u.value * basis) : 0;
    }
    if (u.unit === 'px') {
      return u.value;
    }
    return u.value * density;
  }
  const trimmed = String(raw).trim().toLowerCase();
  if (trimmed.endsWith('%')) {
    const parsed = Number.parseFloat(trimmed.slice(0, -1));
    return Number.isFinite(parsed) && Number.isFinite(basis) && basis >= 0
      ? Math.round((parsed / 100) * basis)
      : 0;
  }
  if (trimmed.endsWith('px')) {
    const parsed = Number.parseFloat(trimmed.slice(0, -2));
    return Number.isFinite(parsed) ? parsed : 0;
  }
  const parsed = Number.parseFloat(trimmed.replace(/(dip|dp)$/, ''));
  return Number.isFinite(parsed) ? parsed * density : 0;
}

export function parseNonNegativeInt(v: string | number): number {
  const parsed = typeof v === 'number' ? Math.floor(v) : Number.parseInt(v, 10);
  return Number.isFinite(parsed) && parsed >= 0 ? parsed : 0;
}

export function parsePositiveInt(v: string | number): number {
  const parsed = typeof v === 'number' ? Math.floor(v) : Number.parseInt(v, 10);
  return Number.isFinite(parsed) && parsed >= 1 ? parsed : 1;
}
