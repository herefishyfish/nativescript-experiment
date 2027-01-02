import { EdgeMask, StyleUnit } from '@ns-experiment/kernel';
import { splitDeclarations } from './css-tokens.js';

/** Converts camelCase style property name to kebab-case CSS property name. */
export function camelToKebab(key: string): string {
  if (key.startsWith('webkit') && key.length > 6 && key[6]! >= 'A' && key[6]! <= 'Z') {
    return '-' + key.replace(/[A-Z]/g, (m) => '-' + m.toLowerCase());
  }
  return key.replace(/[A-Z]/g, (m) => '-' + m.toLowerCase());
}

/** Normalizes kebab-case CSS/attribute keys (e.g. `background-color`) to camelCase. */
export function normalizeStyleKey(key: string): string {
  return key.includes('-')
    ? key.replace(/-([a-z])/g, (_m, c: string) => c.toUpperCase())
    : key;
}

/** Parses HTML/XML/JS boolean attributes (`true`, `1`, `""`, `"true"`, `"1"`, `"yes"`). */
export function parseBool(value: unknown): boolean {
  if (typeof value === 'boolean') return value;
  if (typeof value === 'number') return value !== 0 && !Number.isNaN(value);
  const s = String(value ?? '').trim().toLowerCase();
  return s === '' || s === 'true' || s === '1' || s === 'yes';
}

export interface CssUnitBasis {
  readonly viewportWidth?: number | undefined;
  readonly viewportHeight?: number | undefined;
  readonly rootFontSize?: number | undefined;
  readonly fontSize?: number | undefined;
  readonly containerSize?: number | undefined;
}

export interface ParsedDim {
  readonly value: number;
  readonly unit: StyleUnit;
  readonly keyword?: 'min-content' | 'max-content' | 'fit-content' | undefined;
  readonly cssExpr?: string | undefined;
}

interface CalcValue {
  readonly px: number;
  readonly pct: number;
  readonly kind: 'px' | 'pct' | 'num' | 'mixed';
}

const DEFAULT_VIEWPORT_WIDTH = 390;
const DEFAULT_VIEWPORT_HEIGHT = 844;
const DEFAULT_ROOT_FONT_PX = 16;

function resolveSingleLengthToken(token: string, basis: CssUnitBasis): CalcValue | null {
  const m = /^([+-]?(?:\d+\.?\d*|\.\d+)(?:e[+-]?\d+)?)(px|dp|dip|rem|em|vw|vh|vmin|vmax|pt|pc|in|cm|mm|%)?$/i.exec(
    token.trim(),
  );
  if (!m) return null;
  const n = Number.parseFloat(m[1]!);
  if (!Number.isFinite(n)) return null;
  const unit = (m[2] ?? '').toLowerCase();
  const vw = basis.viewportWidth ?? DEFAULT_VIEWPORT_WIDTH;
  const vh = basis.viewportHeight ?? DEFAULT_VIEWPORT_HEIGHT;
  const rootFs = basis.rootFontSize ?? DEFAULT_ROOT_FONT_PX;
  const fs = basis.fontSize ?? rootFs;

  switch (unit) {
    case '':
      return { px: n, pct: 0, kind: 'num' };
    case '%':
      return { px: 0, pct: n, kind: 'pct' };
    case 'px':
    case 'dp':
    case 'dip':
      return { px: n, pct: 0, kind: 'px' };
    case 'rem':
      return { px: n * rootFs, pct: 0, kind: 'px' };
    case 'em':
      return { px: n * fs, pct: 0, kind: 'px' };
    case 'vw':
      return { px: (n * vw) / 100, pct: 0, kind: 'px' };
    case 'vh':
      return { px: (n * vh) / 100, pct: 0, kind: 'px' };
    case 'vmin':
      return { px: (n * Math.min(vw, vh)) / 100, pct: 0, kind: 'px' };
    case 'vmax':
      return { px: (n * Math.max(vw, vh)) / 100, pct: 0, kind: 'px' };
    case 'pt':
      return { px: (n * 96) / 72, pct: 0, kind: 'px' };
    case 'pc':
      return { px: n * 16, pct: 0, kind: 'px' };
    case 'in':
      return { px: n * 96, pct: 0, kind: 'px' };
    case 'cm':
      return { px: (n * 96) / 2.54, pct: 0, kind: 'px' };
    case 'mm':
      return { px: (n * 96) / 25.4, pct: 0, kind: 'px' };
    default:
      return null;
  }
}

function combineCalcKind(a: CalcValue['kind'], b: CalcValue['kind']): CalcValue['kind'] {
  if (a === 'num') return b;
  if (b === 'num') return a;
  return a === b ? a : 'mixed';
}

function splitTopLevelCommasSimple(input: string): string[] {
  const out: string[] = [];
  let depth = 0;
  let start = 0;
  for (let i = 0; i < input.length; i++) {
    const c = input.charCodeAt(i);
    if (c === 40) depth++;
    else if (c === 41 && depth > 0) depth--;
    else if (c === 44 && depth === 0) {
      out.push(input.slice(start, i).trim());
      start = i + 1;
    }
  }
  out.push(input.slice(start).trim());
  return out;
}

function evalCssMathExpr(expr: string, basis: CssUnitBasis): CalcValue | null {
  let pos = 0;
  const len = expr.length;
  const skipWs = (): void => {
    while (pos < len && expr.charCodeAt(pos) <= 32) pos++;
  };

  const parseAddSub = (): CalcValue | null => {
    let left = parseMulDiv();
    if (!left) return null;
    while (true) {
      skipWs();
      if (pos >= len) break;
      const ch = expr[pos];
      if (ch !== '+' && ch !== '-') break;
      // CSS spec requires whitespace around + / - inside calc, or allow unambiguous operator
      pos++;
      const right = parseMulDiv();
      if (!right) return null;
      const sign = ch === '+' ? 1 : -1;
      left = {
        px: left.px + sign * right.px,
        pct: left.pct + sign * right.pct,
        kind: combineCalcKind(left.kind, right.kind),
      };
    }
    return left;
  };

  const parseMulDiv = (): CalcValue | null => {
    let left = parseUnary();
    if (!left) return null;
    while (true) {
      skipWs();
      if (pos >= len) break;
      const ch = expr[pos];
      if (ch !== '*' && ch !== '/') break;
      pos++;
      const right = parseUnary();
      if (!right) return null;
      if (ch === '*') {
        if (left.kind === 'num') {
          left = { px: left.px * right.px, pct: left.px * right.pct, kind: right.kind };
        } else if (right.kind === 'num') {
          left = { px: left.px * right.px, pct: left.pct * right.px, kind: left.kind };
        } else {
          return null;
        }
      } else {
        if (right.kind !== 'num' || right.px === 0) return null;
        left = { px: left.px / right.px, pct: left.pct / right.px, kind: left.kind };
      }
    }
    return left;
  };

  const parseUnary = (): CalcValue | null => {
    skipWs();
    if (pos < len && (expr[pos] === '+' || expr[pos] === '-')) {
      const neg = expr[pos] === '-';
      pos++;
      const inner = parseUnary();
      if (!inner) return null;
      return neg ? { px: -inner.px, pct: -inner.pct, kind: inner.kind } : inner;
    }
    return parsePrimary();
  };

  const parsePrimary = (): CalcValue | null => {
    skipWs();
    if (pos >= len) return null;
    if (expr[pos] === '(') {
      pos++;
      const inner = parseAddSub();
      skipWs();
      if (!inner || expr[pos] !== ')') return null;
      pos++;
      return inner;
    }
    // Check nested math functions: calc(), min(), max(), clamp()
    const fnMatch = /^(calc|min|max|clamp)\(/i.exec(expr.slice(pos));
    if (fnMatch) {
      const fnName = fnMatch[1]!.toLowerCase();
      pos += fnMatch[0].length;
      const startInner = pos;
      let depth = 1;
      while (pos < len && depth > 0) {
        const ch = expr.charCodeAt(pos);
        if (ch === 40) depth++;
        else if (ch === 41) depth--;
        pos++;
      }
      if (depth !== 0) return null;
      const innerText = expr.slice(startInner, pos - 1);
      if (fnName === 'calc') {
        return evalCssMathExpr(innerText, basis);
      }
      const argStrs = splitTopLevelCommasSimple(innerText);
      const args: CalcValue[] = [];
      for (const a of argStrs) {
        const ev = evalCssMathExpr(a, basis);
        if (!ev) return null;
        args.push(ev);
      }
      if (args.length === 0) return null;
      const allPx = args.every((a) => a.kind === 'px' || a.kind === 'num');
      const allPct = args.every((a) => a.kind === 'pct');
      const canResolveMixed = basis.containerSize !== undefined;
      if (!allPx && !allPct && !canResolveMixed) {
        return { px: 0, pct: 0, kind: 'mixed' };
      }
      const toScalar = (v: CalcValue): number => {
        if (allPct) return v.pct;
        if (allPx) return v.px;
        return v.px + (v.pct / 100) * (basis.containerSize ?? 0);
      };
      let chosen: number;
      if (fnName === 'min') {
        chosen = Math.min(...args.map(toScalar));
      } else if (fnName === 'max') {
        chosen = Math.max(...args.map(toScalar));
      } else {
        if (args.length !== 3) return null;
        const lo = toScalar(args[0]!);
        const mid = toScalar(args[1]!);
        const hi = toScalar(args[2]!);
        chosen = Math.max(lo, Math.min(mid, hi));
      }
      return allPct ? { px: 0, pct: chosen, kind: 'pct' } : { px: chosen, pct: 0, kind: 'px' };
    }

    // Numeric token with optional CSS unit
    const tokMatch = /^(?:\d+\.?\d*|\.\d+)(?:e[+-]?\d+)?(?:%|px|dp|dip|rem|em|vw|vh|vmin|vmax|pt|pc|in|cm|mm)?/i.exec(
      expr.slice(pos),
    );
    if (!tokMatch || tokMatch[0].length === 0) return null;
    pos += tokMatch[0].length;
    return resolveSingleLengthToken(tokMatch[0], basis);
  };

  const result = parseAddSub();
  skipWs();
  return result && pos === len ? result : null;
}

/** Returns `true` when a CSS dimension string relies on viewport/font basis, math functions, or intrinsic keywords. */
export function isNativeCssExpr(value: unknown): boolean {
  if (typeof value !== 'string') return false;
  const s = value.trim().toLowerCase();
  return (
    s.startsWith('calc(') ||
    s.startsWith('min(') ||
    s.startsWith('max(') ||
    s.startsWith('clamp(') ||
    s === 'min-content' ||
    s === 'max-content' ||
    s === 'fit-content' ||
    s.startsWith('fit-content(') ||
    /(rem|em|vw|vh|vmin|vmax|pt|pc|in|cm|mm)$/.test(s)
  );
}

/**
 * Parses CSS/NativeScript dimension values into `{ value, unit }` (with optional `keyword`/`cssExpr`
 * for intrinsic sizing and mixed `calc()` expressions).
 * Supports `px`, `dp`, `dip`, `%`, `auto`, `rem`, `em`, `vw`, `vh`, `vmin`, `vmax`,
 * `pt`, `pc`, `in`, `cm`, `mm`, `calc()`, `min()`, `max()`, `clamp()`, `min-content`,
 * `max-content`, and `fit-content`.
 */
export function parseDim(value: unknown, basis: CssUnitBasis = {}): ParsedDim | null {
  if (typeof value === 'number' && Number.isFinite(value)) {
    return { value, unit: StyleUnit.POINTS };
  }
  if (typeof value === 'string') {
    const s = value.trim();
    if (!s) return null;
    const lower = s.toLowerCase();
    if (lower === 'auto') return { value: 0, unit: StyleUnit.AUTO };
    if (lower === 'min-content' || lower === 'max-content' || lower === 'fit-content') {
      return { value: 0, unit: StyleUnit.AUTO, keyword: lower, cssExpr: s };
    }
    if (lower.startsWith('fit-content(') && lower.endsWith(')')) {
      return { value: 0, unit: StyleUnit.AUTO, keyword: 'fit-content', cssExpr: s };
    }
    if (/^(calc|min|max|clamp)\(/i.test(lower)) {
      const evaluated = evalCssMathExpr(s, basis);
      if (!evaluated) return { value: 0, unit: StyleUnit.AUTO, cssExpr: s };
      if (evaluated.kind === 'mixed') {
        if (basis.containerSize !== undefined) {
          return {
            value: evaluated.px + (evaluated.pct / 100) * basis.containerSize,
            unit: StyleUnit.POINTS,
          };
        }
        return { value: 0, unit: StyleUnit.AUTO, cssExpr: s };
      }
      if (evaluated.kind === 'pct') {
        return { value: evaluated.pct, unit: StyleUnit.PERCENT };
      }
      return { value: evaluated.px, unit: StyleUnit.POINTS };
    }
    const single = resolveSingleLengthToken(lower, basis);
    if (single) {
      if (single.kind === 'pct') return { value: single.pct, unit: StyleUnit.PERCENT };
      return { value: single.px, unit: StyleUnit.POINTS };
    }
    const n = Number.parseFloat(s);
    if (Number.isFinite(n)) return { value: n, unit: StyleUnit.POINTS };
  }
  return null;
}

/** Parses 1-, 2-, 3-, or 4-value CSS/NativeScript edge shorthands (`padding`, `margin`). */
export function parseEdgeShorthand(
  value: unknown,
): Array<{ edge: EdgeMask; amount: number }> | null {
  if (typeof value === 'number' && Number.isFinite(value)) {
    return [{ edge: EdgeMask.ALL, amount: value }];
  }
  if (typeof value !== 'string') return null;
  const parts = value
    .trim()
    .split(/[\s,]+/)
    .map((p) => Number.parseFloat(p))
    .filter((n) => Number.isFinite(n));
  if (parts.length === 1) return [{ edge: EdgeMask.ALL, amount: parts[0]! }];
  if (parts.length === 2) {
    return [
      { edge: EdgeMask.VERTICAL, amount: parts[0]! },
      { edge: EdgeMask.HORIZONTAL, amount: parts[1]! },
    ];
  }
  if (parts.length === 3) {
    return [
      { edge: EdgeMask.TOP, amount: parts[0]! },
      { edge: EdgeMask.HORIZONTAL, amount: parts[1]! },
      { edge: EdgeMask.BOTTOM, amount: parts[2]! },
    ];
  }
  if (parts.length >= 4) {
    return [
      { edge: EdgeMask.TOP, amount: parts[0]! },
      { edge: EdgeMask.RIGHT, amount: parts[1]! },
      { edge: EdgeMask.BOTTOM, amount: parts[2]! },
      { edge: EdgeMask.LEFT, amount: parts[3]! },
    ];
  }
  return null;
}

/** Collects normalized style entries from a CSS string, object, or nested array of style values. */
export function collectStyleEntries(
  value: unknown,
  out: Map<string, unknown> = new Map<string, unknown>(),
): Map<string, unknown> {
  if (!value) return out;
  if (typeof value === 'string') {
    for (const [prop, propVal] of splitDeclarations(value)) {
      if (!prop.startsWith('--')) out.set(normalizeStyleKey(prop), propVal);
    }
    return out;
  }
  if (Array.isArray(value)) {
    for (const item of value) collectStyleEntries(item, out);
    return out;
  }
  if (typeof value === 'object') {
    const entries: Array<[string, unknown]> = Object.entries(value);
    for (const [sk, sv] of entries) {
      if (sv !== undefined && sv !== null) out.set(normalizeStyleKey(sk), sv);
    }
  }
  return out;
}

export function splitWhitespaceRespectingParens(input: string): string[] {
  const tokens: string[] = [];
  let start = 0;
  let depth = 0;
  for (let i = 0; i < input.length; i++) {
    const ch = input.charCodeAt(i);
    if (ch === 40) depth++;
    else if (ch === 41 && depth > 0) depth--;
    else if (ch <= 32 && depth === 0) {
      if (i > start) tokens.push(input.slice(start, i));
      start = i + 1;
    }
  }
  if (start < input.length) tokens.push(input.slice(start));
  return tokens;
}

export function parseFiniteFloat(value: unknown): number | null {
  const n = typeof value === 'number' ? value : Number.parseFloat(String(value));
  return Number.isFinite(n) ? n : null;
}

export function parseFiniteInt(value: unknown): number | null {
  const n = typeof value === 'number' ? Math.trunc(value) : Number.parseInt(String(value), 10);
  return Number.isFinite(n) ? n : null;
}
