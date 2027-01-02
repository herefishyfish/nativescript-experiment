/**
 * CSS `calc()` expression tokenizer and evaluator (`_evaluateCssCalcExpression`).
 */

import { findClosingParenthesis } from './scanner.js';

const DIP_RE = /([0-9]+(?:\.[0-9]+)?|\.[0-9]+)dip\b/g;
const UNSET_RE = /\bunset\b/g;
const INFINITY_RE = /\binfinity\b/g;

interface CalcValue {
  value: number;
  unit: string;
}

type CalcToken =
  | { type: 'number'; value: number; unit: string }
  | { type: 'op'; value: '+' | '-' | '*' | '/' }
  | { type: 'lparen' }
  | { type: 'rparen' };

export function isCssCalcExpression(value: string): boolean {
  return typeof value === 'string' && /\bcalc\(/i.test(value);
}

function formatCalcNumber(num: number): string {
  if (!Number.isFinite(num)) {
    return String(num);
  }
  if (num === 0) {
    return '0';
  }
  // Clean IEEE 754 drift (e.g. 100 * 0.1 = 10, 0.1 + 0.2 = 0.3)
  const cleaned = Number(num.toPrecision(12));
  if (cleaned === 0) {
    return '0';
  }
  const str = String(cleaned);
  if (!str.includes('e') && !str.includes('E')) {
    return str;
  }

  // Expand scientific notation (e.g. 5e-6 -> 0.000005)
  const sign = cleaned < 0 ? '-' : '';
  const absStr = String(Math.abs(cleaned));
  const [mantissaRaw, expRaw] = absStr.toLowerCase().split('e');
  const exp = Number.parseInt(expRaw ?? '0', 10);
  const dotIdx = (mantissaRaw ?? '').indexOf('.');
  const digits = (mantissaRaw ?? '').replace('.', '');
  const decimalPos = (dotIdx === -1 ? digits.length : dotIdx) + exp;

  if (decimalPos <= 0) {
    const zeros = '0'.repeat(-decimalPos);
    return `${sign}0.${zeros}${digits}`.replace(/\.?0+$/, '');
  }
  if (decimalPos >= digits.length) {
    return `${sign}${digits}${'0'.repeat(decimalPos - digits.length)}`;
  }
  return `${sign}${digits.slice(0, decimalPos)}.${digits.slice(decimalPos)}`.replace(/\.?0+$/, '');
}

function tokenizeCalc(expr: string): CalcToken[] | null {
  const tokens: CalcToken[] = [];
  let i = 0;
  const len = expr.length;

  while (i < len) {
    const ch = expr[i]!;
    if (/\s/.test(ch)) {
      i++;
      continue;
    }

    // Nested `calc(` behaves identically to `(`
    if (
      (ch === 'c' || ch === 'C') &&
      expr.slice(i, i + 5).toLowerCase() === 'calc('
    ) {
      tokens.push({ type: 'lparen' });
      i += 5;
      continue;
    }

    if (ch === '(') {
      tokens.push({ type: 'lparen' });
      i++;
      continue;
    }

    if (ch === ')') {
      tokens.push({ type: 'rparen' });
      i++;
      continue;
    }

    if (ch === '+' || ch === '-' || ch === '*' || ch === '/') {
      // Distinguish unary sign before a number vs binary operator
      const prev = tokens[tokens.length - 1];
      const isUnaryPosition = prev === undefined || prev.type === 'op' || prev.type === 'lparen';
      if (
        isUnaryPosition &&
        (ch === '+' || ch === '-') &&
        i + 1 < len &&
        (/\d/.test(expr[i + 1]!) || (expr[i + 1] === '.' && i + 2 < len && /\d/.test(expr[i + 2]!)))
      ) {
        // Fall through to number parsing with leading sign
      } else {
        tokens.push({ type: 'op', value: ch });
        i++;
        continue;
      }
    }

    // Strict CSS number + optional unit:
    // Valid numbers: [+-]?(\d+(\.\d+)?|\.\d+)  (note: trailing dot like `10.px` is invalid!)
    const start = i;
    if (ch === '+' || ch === '-') {
      i++;
    }
    let hasIntDigits = false;
    while (i < len && /\d/.test(expr[i]!)) {
      hasIntDigits = true;
      i++;
    }
    if (i < len && expr[i] === '.') {
      i++;
      let hasFracDigits = false;
      while (i < len && /\d/.test(expr[i]!)) {
        hasFracDigits = true;
        i++;
      }
      if (!hasFracDigits) {
        // e.g. `10.px` or `10.` -> invalid CSS number
        return null;
      }
    } else if (!hasIntDigits) {
      return null;
    }

    const numStr = expr.slice(start, i);
    const num = Number.parseFloat(numStr);
    if (!Number.isFinite(num)) {
      return null;
    }

    // Optional unit (`%` or identifier like `px`, `em`, `rem`, `vh`, etc.)
    let unit = '';
    if (i < len && expr[i] === '%') {
      unit = '%';
      i++;
    } else if (i < len && /[a-zA-Z_]/.test(expr[i]!)) {
      const unitStart = i;
      while (i < len && /[a-zA-Z0-9_-]/.test(expr[i]!)) {
        i++;
      }
      unit = expr.slice(unitStart, i).toLowerCase();
    }

    tokens.push({ type: 'number', value: num, unit });
  }

  return tokens;
}

function evaluateCalcBody(expr: string, percentBasis?: number): CalcValue | null {
  const tokens = tokenizeCalc(expr);
  if (!tokens || tokens.length === 0) {
    return null;
  }

  let pos = 0;

  function peek(): CalcToken | undefined {
    return tokens![pos];
  }

  function consume(): CalcToken {
    return tokens![pos++]!;
  }

  function parseAddSub(): CalcValue | null {
    let left = parseMulDiv();
    if (!left) {
      return null;
    }

    while (pos < tokens!.length) {
      const tok = peek();
      if (!tok || tok.type !== 'op' || (tok.value !== '+' && tok.value !== '-')) {
        break;
      }
      consume();
      const right = parseMulDiv();
      if (!right) {
        return null;
      }

      let leftVal: number = left.value;
      let leftUnit: string = left.unit;
      let rightVal: number = right.value;
      let rightUnit: string = right.unit;

      if (leftUnit !== rightUnit) {
        if (percentBasis !== undefined && (leftUnit === '%' || rightUnit === '%')) {
          if (leftUnit === '%' && (rightUnit === 'px' || rightUnit === '')) {
            leftVal = (leftVal / 100) * percentBasis;
            leftUnit = rightUnit;
          } else if (rightUnit === '%' && (leftUnit === 'px' || leftUnit === '')) {
            rightVal = (rightVal / 100) * percentBasis;
            rightUnit = leftUnit;
          } else {
            return null;
          }
        } else {
          return null;
        }
      }

      left = {
        value: tok.value === '+' ? leftVal + rightVal : leftVal - rightVal,
        unit: leftUnit,
      };
    }

    return left;
  }

  function parseMulDiv(): CalcValue | null {
    let left = parseUnary();
    if (!left) {
      return null;
    }

    while (pos < tokens!.length) {
      const tok = peek();
      if (!tok || tok.type !== 'op' || (tok.value !== '*' && tok.value !== '/')) {
        break;
      }
      consume();
      const right = parseUnary();
      if (!right) {
        return null;
      }

      if (tok.value === '*') {
        if (left.unit !== '' && right.unit !== '') {
          return null;
        }
        left = {
          value: left.value * right.value,
          unit: left.unit !== '' ? left.unit : right.unit,
        };
      } else {
        // Division
        if (right.value === 0) {
          return null;
        }
        if (right.unit !== '') {
          if (left.unit === right.unit) {
            left = { value: left.value / right.value, unit: '' };
          } else {
            return null;
          }
        } else {
          left = { value: left.value / right.value, unit: left.unit };
        }
      }
    }

    return left;
  }

  function parseUnary(): CalcValue | null {
    const tok = peek();
    if (!tok) {
      return null;
    }
    if (tok.type === 'op' && (tok.value === '+' || tok.value === '-')) {
      consume();
      const operand = parseUnary();
      if (!operand) {
        return null;
      }
      return {
        value: tok.value === '-' ? -operand.value : operand.value,
        unit: operand.unit,
      };
    }
    return parsePrimary();
  }

  function parsePrimary(): CalcValue | null {
    const tok = peek();
    if (!tok) {
      return null;
    }
    if (tok.type === 'number') {
      consume();
      return { value: tok.value, unit: tok.unit };
    }
    if (tok.type === 'lparen') {
      consume();
      const inner = parseAddSub();
      if (!inner) {
        return null;
      }
      const close = peek();
      if (!close || close.type !== 'rparen') {
        return null;
      }
      consume();
      return inner;
    }
    return null;
  }

  const result = parseAddSub();
  if (!result || pos !== tokens.length) {
    return null;
  }
  return result;
}

function replaceDipUnits(value: string): string {
  return value.replace(DIP_RE, '$1');
}

function replaceCalcKeywords(value: string): string {
  let out = value;
  if (out.includes('unset')) {
    out = out.replace(UNSET_RE, '0');
  }
  if (out.includes('infinity')) {
    out = out.replace(INFINITY_RE, '999999');
  }
  return out;
}

/**
 * Evaluate CSS `calc(...)` expressions within a declaration value string.
 *
 * Matches `@nativescript/core`'s `_evaluateCssCalcExpression`:
 * - Strips `dip` units (`calc(100dip * .1)` -> `'10'`).
 * - Evaluates nested `calc()` and parenthesized arithmetic with unit tracking.
 * - Preserves surrounding tokens (`'a calc(1px + 1px) b'` -> `'a 2px b'`).
 * - Leaves un-reducible mixed-unit or invalid `calc(...)` expressions intact
 *   unless `percentBasis` is provided to resolve `%` against `px`/unitless.
 */
export function _evaluateCssCalcExpression(value: string, percentBasis?: number): string {
  if (typeof value !== 'string' || !isCssCalcExpression(value)) {
    return value;
  }

  const prepared = replaceCalcKeywords(replaceDipUnits(value));
  let out = '';
  let i = 0;
  const len = prepared.length;

  while (i < len) {
    const idx = prepared.toLowerCase().indexOf('calc(', i);
    if (idx === -1) {
      out += prepared.slice(i);
      break;
    }

    // Ensure `calc(` isn't part of another identifier like `mycalc(`
    if (idx > 0 && /[a-zA-Z0-9_-]/.test(prepared[idx - 1]!)) {
      out += prepared.slice(i, idx + 5);
      i = idx + 5;
      continue;
    }

    out += prepared.slice(i, idx);
    const closeIdx = findClosingParenthesis(prepared, idx + 4);
    if (closeIdx === -1) {
      out += prepared.slice(idx);
      break;
    }

    const fullSpan = prepared.slice(idx, closeIdx + 1);
    const body = prepared.slice(idx + 5, closeIdx);
    const evaluated = evaluateCalcBody(body, percentBasis);

    if (evaluated !== null) {
      out += `${formatCalcNumber(evaluated.value)}${evaluated.unit}`;
      i = closeIdx + 1;
      // Match postcss-value-parser / reduce-css-calc tolerance for stray trailing `)` when
      // the outer expression has no unmatched `(` left open (e.g. `calc(calc(16 / 2) * 2))`).
      if (out.indexOf('(') === -1 && /^\)+$/.test(prepared.slice(i).trim())) {
        i = len;
      }
    } else {
      out += fullSpan;
      i = closeIdx + 1;
    }
  }

  return out;
}
