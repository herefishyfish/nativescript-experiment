/**
 * Zero-dependency, tree-shakeable CSS stylesheet parser, custom property (`var()`)
 * resolver, `calc()` expression evaluator, and `@media` query matcher for
 * `@ns-experiment/compat`.
 *
 * No side effects on import.
 */

export interface CssDeclaration {
  property: string;
  value: string;
  important?: boolean | undefined;
}

export interface CssStyleRule {
  type: 'rule';
  selectors: string[];
  declarations: CssDeclaration[];
  media?: string[] | undefined;
}

export interface CssKeyframeStop {
  values: string[];
  declarations: CssDeclaration[];
}

export interface CssKeyframesRule {
  type: 'keyframes';
  name: string;
  keyframes: CssKeyframeStop[];
  media?: string[] | undefined;
}

export interface CssMediaRule {
  type: 'media';
  media: string;
  rules: CssRule[];
}

export interface CssImportRule {
  type: 'import';
  import: string;
  url: string;
  layer?: string[] | undefined;
  anonymousLayer?: boolean | undefined;
}

export interface CssLayerStatementRule {
  type: 'layer-statement';
  names: string[];
}

export interface CssLayerRule {
  type: 'layer';
  name?: string | undefined;
  rules: CssRule[];
}

export type CssRule =
  | CssStyleRule
  | CssKeyframesRule
  | CssMediaRule
  | CssImportRule
  | CssLayerStatementRule
  | CssLayerRule;

export interface CssStylesheet {
  type: 'stylesheet';
  stylesheet: {
    rules: CssRule[];
  };
}

export interface MediaQueryContext {
  /** Viewport / screen width in DIPs (default `400`). */
  width?: number | undefined;
  /** Viewport / screen height in DIPs (default `800`). */
  height?: number | undefined;
  /** Orientation (`'portrait'` or `'landscape'`). Derived from width/height if omitted. */
  orientation?: 'portrait' | 'landscape' | 'unknown' | undefined;
  /** System color scheme (`'light'` or `'dark'`). */
  prefersColorScheme?: 'light' | 'dark' | undefined;
  /** Media type (default `'screen'`). */
  mediaType?: string | undefined;
}

const CSS_VAR_NAME_RE = /^--[A-Za-z0-9_-]+$/;
const DIP_RE = /([0-9]+(?:\.[0-9]+)?|\.[0-9]+)dip\b/g;
const UNSET_RE = /\bunset\b/g;
const INFINITY_RE = /\binfinity\b/g;
const UNRESOLVED_VAR_SENTINEL = '\u0000';
const IMPORTANT_SUFFIX_RE = /\s*!important\s*$/i;

/* ============================================================================
 * Comment stripping & low-level scanning helpers
 * ============================================================================ */

/** Strip CSS comments (`/* ... *\/`) while preserving quoted string literals. */
export function stripCssComments(input: string): string {
  if (!input || input.indexOf('/*') === -1) {
    return input;
  }

  let out = '';
  let i = 0;
  const len = input.length;
  let quote: string | null = null;

  while (i < len) {
    const ch = input[i]!;
    if (quote !== null) {
      out += ch;
      if (ch === '\\' && i + 1 < len) {
        out += input[i + 1]!;
        i += 2;
        continue;
      }
      if (ch === quote) {
        quote = null;
      }
      i++;
      continue;
    }

    if (ch === '"' || ch === "'") {
      quote = ch;
      out += ch;
      i++;
      continue;
    }

    if (ch === '/' && i + 1 < len && input[i + 1] === '*') {
      const end = input.indexOf('*/', i + 2);
      if (end === -1) {
        break;
      }
      i = end + 2;
      continue;
    }

    out += ch;
    i++;
  }

  return out;
}

/** Find the index of the matching `}` for a `{` at `openBraceIdx`, respecting quotes and nesting. */
function findMatchingBrace(input: string, openBraceIdx: number): number {
  let depth = 0;
  let quote: string | null = null;
  for (let i = openBraceIdx; i < input.length; i++) {
    const ch = input[i]!;
    if (quote !== null) {
      if (ch === '\\') {
        i++;
        continue;
      }
      if (ch === quote) {
        quote = null;
      }
      continue;
    }
    if (ch === '"' || ch === "'") {
      quote = ch;
      continue;
    }
    if (ch === '\\') {
      i++;
      continue;
    }
    if (ch === '{') {
      depth++;
    } else if (ch === '}') {
      depth--;
      if (depth === 0) {
        return i;
      }
    }
  }
  return -1;
}

/** Find matching `)` for a `(` at `openParenIdx`, respecting quotes and nested parens. */
export function findClosingParenthesis(value: string, openParenIdx: number): number {
  let depth = 0;
  let quote: string | null = null;
  for (let i = openParenIdx; i < value.length; i++) {
    const ch = value[i]!;
    if (quote !== null) {
      if (ch === '\\') {
        i++;
        continue;
      }
      if (ch === quote) {
        quote = null;
      }
      continue;
    }
    if (ch === '"' || ch === "'") {
      quote = ch;
      continue;
    }
    if (ch === '(') {
      depth++;
    } else if (ch === ')') {
      depth--;
      if (depth === 0) {
        return i;
      }
    }
  }
  return -1;
}

/** Split `input` by `delimiter` only at top-level (outside quotes, parens, and brackets). */
export function splitTopLevel(input: string, delimiter: string): string[] {
  const parts: string[] = [];
  let start = 0;
  let parenDepth = 0;
  let bracketDepth = 0;
  let quote: string | null = null;

  for (let i = 0; i < input.length; i++) {
    const ch = input[i]!;
    if (quote !== null) {
      if (ch === '\\') {
        i++;
        continue;
      }
      if (ch === quote) {
        quote = null;
      }
      continue;
    }
    if (ch === '"' || ch === "'") {
      quote = ch;
      continue;
    }
    if (ch === '\\') {
      i++;
      continue;
    }
    if (ch === '(') {
      parenDepth++;
    } else if (ch === ')' && parenDepth > 0) {
      parenDepth--;
    } else if (ch === '[') {
      bracketDepth++;
    } else if (ch === ']' && bracketDepth > 0) {
      bracketDepth--;
    } else if (ch === delimiter && parenDepth === 0 && bracketDepth === 0) {
      parts.push(input.slice(start, i));
      start = i + 1;
    }
  }

  parts.push(input.slice(start));
  return parts;
}

/** Remove `!important` suffix from a CSS value string. */
export function cleanupImportantFlags(value: unknown): any {
  if (typeof value !== 'string') {
    return value;
  }
  return value.replace(IMPORTANT_SUFFIX_RE, '').trim();
}

/* ============================================================================
 * Stylesheet & declaration parsing
 * ============================================================================ */

/** Parse CSS declarations from inside a `{ ... }` block or inline `style` attribute. */
export function parseDeclarations(blockBody: string): CssDeclaration[] {
  const cleaned = stripCssComments(blockBody);
  const segments = splitTopLevel(cleaned, ';');
  const declarations: CssDeclaration[] = [];

  for (const segment of segments) {
    const trimmed = segment.trim();
    if (!trimmed) {
      continue;
    }

    // Find first top-level ':' (outside quotes/parens)
    let colonIdx = -1;
    let quote: string | null = null;
    let parenDepth = 0;
    for (let i = 0; i < trimmed.length; i++) {
      const ch = trimmed[i]!;
      if (quote !== null) {
        if (ch === '\\') {
          i++;
          continue;
        }
        if (ch === quote) {
          quote = null;
        }
        continue;
      }
      if (ch === '"' || ch === "'") {
        quote = ch;
        continue;
      }
      if (ch === '(') {
        parenDepth++;
      } else if (ch === ')' && parenDepth > 0) {
        parenDepth--;
      } else if (ch === ':' && parenDepth === 0) {
        colonIdx = i;
        break;
      }
    }

    if (colonIdx <= 0) {
      continue;
    }

    const rawProp = trimmed.slice(0, colonIdx).trim();
    const rawVal = trimmed.slice(colonIdx + 1).trim();
    if (!rawProp || rawVal === '') {
      continue;
    }

    // Custom properties (`--foo`) are case-sensitive; standard CSS properties are lowercased.
    const property = rawProp.startsWith('--') ? rawProp : rawProp.toLowerCase();
    const important = IMPORTANT_SUFFIX_RE.test(rawVal);
    const value = important ? rawVal.replace(IMPORTANT_SUFFIX_RE, '').trim() : rawVal;

    declarations.push(important ? { property, value, important: true } : { property, value });
  }

  return declarations;
}

/** Alias for `parseDeclarations` for inline style strings. */
export function parseInlineDeclarations(styleStr: string): CssDeclaration[] {
  return parseDeclarations(styleStr);
}

function parseKeyframesBlock(body: string): CssKeyframeStop[] {
  const stops: CssKeyframeStop[] = [];
  let i = 0;
  const len = body.length;

  while (i < len) {
    while (i < len && /\s/.test(body[i]!)) {
      i++;
    }
    if (i >= len) {
      break;
    }

    const braceIdx = body.indexOf('{', i);
    if (braceIdx === -1) {
      break;
    }
    const closeIdx = findMatchingBrace(body, braceIdx);
    if (closeIdx === -1) {
      break;
    }

    const header = body.slice(i, braceIdx).trim();
    const stopBody = body.slice(braceIdx + 1, closeIdx);
    const values = splitTopLevel(header, ',')
      .map((v) => v.trim())
      .filter(Boolean);
    const declarations = parseDeclarations(stopBody);

    if (values.length > 0) {
      stops.push({ values, declarations });
    }

    i = closeIdx + 1;
  }

  return stops;
}

export interface ParsedLayerImport {
  url: string;
  layer?: string[] | undefined;
  anonymousLayer?: boolean | undefined;
}

const LAYER_IDENT_SEGMENT_RE = /^(?:--|-?[a-zA-Z_\u00A0-\uFFFF])[a-zA-Z0-9_\-\u00A0-\uFFFF]*$/;

function parseQuotedStringToken(input: string): { value: string; endIndex: number } | undefined {
  const quote = input[0];
  if (quote !== '"' && quote !== "'") {
    return undefined;
  }
  let value = '';
  let i = 1;
  while (i < input.length) {
    const ch = input[i]!;
    if (ch === '\\') {
      if (i + 1 >= input.length) {
        return undefined;
      }
      value += input[i + 1]!;
      i += 2;
      continue;
    }
    if (ch === quote) {
      return { value: value.trim(), endIndex: i + 1 };
    }
    value += ch;
    i++;
  }
  return undefined;
}

function parseImportTarget(trimmed: string): { url: string; rest: string } | undefined {
  if (/^url\(/i.test(trimmed)) {
    const closeIdx = findClosingParenthesis(trimmed, 3);
    if (closeIdx === -1) {
      return undefined;
    }
    const inner = trimmed.slice(4, closeIdx).trim();
    if (!inner) {
      return undefined;
    }
    let url: string;
    if (inner[0] === '"' || inner[0] === "'") {
      const parsed = parseQuotedStringToken(inner);
      if (!parsed || inner.slice(parsed.endIndex).trim() !== '') {
        return undefined;
      }
      url = parsed.value;
    } else {
      if (/[\s'"]/.test(inner)) {
        return undefined;
      }
      url = inner;
    }
    return url ? { url, rest: trimmed.slice(closeIdx + 1).trim() } : undefined;
  }

  if (trimmed[0] === '"' || trimmed[0] === "'") {
    const parsed = parseQuotedStringToken(trimmed);
    if (!parsed || !parsed.value) {
      return undefined;
    }
    return { url: parsed.value, rest: trimmed.slice(parsed.endIndex).trim() };
  }

  return undefined;
}

function parseStrictLayerPath(raw: string): string[] | undefined {
  if (!raw || /\s/.test(raw)) {
    return undefined;
  }
  const segments = raw.split('.');
  if (segments.length === 0) {
    return undefined;
  }
  for (const seg of segments) {
    if (!seg || !LAYER_IDENT_SEGMENT_RE.test(seg)) {
      return undefined;
    }
  }
  return segments;
}

export function parseLayerImport(importText: string): ParsedLayerImport | undefined {
  const trimmed = importText.trim();
  if (!trimmed) {
    return undefined;
  }

  const target = parseImportTarget(trimmed);
  if (!target) {
    return undefined;
  }

  const { url, rest } = target;
  if (!rest) {
    return { url };
  }

  if (/^layer\(/i.test(rest)) {
    const closeIdx = findClosingParenthesis(rest, 5);
    if (closeIdx === -1) {
      return undefined;
    }
    const trailing = rest.slice(closeIdx + 1).trim();
    if (trailing !== '') {
      return undefined;
    }
    const inside = rest.slice(6, closeIdx).trim();
    const segments = parseStrictLayerPath(inside);
    if (!segments) {
      return undefined;
    }
    return { url, layer: segments };
  }

  if (/^layer$/i.test(rest)) {
    return { url, anonymousLayer: true };
  }

  // Reject malformed `layer ...` (e.g. `layer (foo)`, `layer foo`, trailing tokens after layer)
  if (/^layer(?:\s|\()/i.test(rest)) {
    return undefined;
  }

  // Non-layer @import qualifiers are not evaluated; reject unsupported trailing clauses
  return undefined;
}

function parseRulesFromCleanSource(source: string): CssRule[] {
  const rules: CssRule[] = [];
  let i = 0;
  const len = source.length;

  while (i < len) {
    // Skip leading whitespace and stray semicolons
    while (i < len && (/\s/.test(source[i]!) || source[i] === ';')) {
      i++;
    }
    if (i >= len) {
      break;
    }

    if (source[i] === '@') {
      // Scan until top-level '{' or ';'
      let cursor = i + 1;
      let quote: string | null = null;
      let parenDepth = 0;
      let foundChar: '{' | ';' | null = null;

      while (cursor < len) {
        const ch = source[cursor]!;
        if (quote !== null) {
          if (ch === '\\') {
            cursor += 2;
            continue;
          }
          if (ch === quote) {
            quote = null;
          }
          cursor++;
          continue;
        }
        if (ch === '"' || ch === "'") {
          quote = ch;
          cursor++;
          continue;
        }
        if (ch === '(') {
          parenDepth++;
        } else if (ch === ')' && parenDepth > 0) {
          parenDepth--;
        } else if (parenDepth === 0 && (ch === '{' || ch === ';')) {
          foundChar = ch;
          break;
        }
        cursor++;
      }

      const prelude = source.slice(i + 1, cursor).trim();
      const firstSpace = prelude.search(/\s/);
      const atName = (firstSpace === -1 ? prelude : prelude.slice(0, firstSpace)).toLowerCase();
      const atArg = (firstSpace === -1 ? '' : prelude.slice(firstSpace + 1)).trim();

      if (foundChar === ';') {
        if (atName === 'import' && atArg) {
          const parsedImport = parseLayerImport(atArg);
          if (parsedImport?.url) {
            rules.push({
              type: 'import',
              import: atArg,
              url: parsedImport.url,
              ...(parsedImport.layer ? { layer: parsedImport.layer } : {}),
              ...(parsedImport.anonymousLayer ? { anonymousLayer: true } : {}),
            });
          }
        } else if (atName === 'layer' && atArg) {
          const names = splitTopLevel(atArg, ',')
            .map((n) => n.trim())
            .filter(Boolean);
          if (names.length > 0) {
            rules.push({
              type: 'layer-statement',
              names,
            });
          }
        }
        i = cursor + 1;
        continue;
      }

      if (foundChar === '{') {
        const closeIdx = findMatchingBrace(source, cursor);
        if (closeIdx === -1) {
          break;
        }
        const blockBody = source.slice(cursor + 1, closeIdx);

        if (atName === 'media') {
          rules.push({
            type: 'media',
            media: atArg,
            rules: parseRulesFromCleanSource(blockBody),
          });
        } else if (atName === 'layer') {
          const layerName = atArg.trim() || undefined;
          rules.push({
            type: 'layer',
            ...(layerName ? { name: layerName } : {}),
            rules: parseRulesFromCleanSource(blockBody),
          });
        } else if (atName === 'keyframes' || atName === '-webkit-keyframes') {
          const name = atArg.replace(/^['"]|['"]$/g, '').trim();
          if (name) {
            rules.push({
              type: 'keyframes',
              name,
              keyframes: parseKeyframesBlock(blockBody),
            });
          }
        }
        // Other at-rules (@font-face, @supports, etc.) are safely skipped.
        i = closeIdx + 1;
        continue;
      }

      // Unterminated at-rule
      break;
    }

    // Standard style rule: scan selector list up to top-level '{'
    let cursor = i;
    let quote: string | null = null;
    let parenDepth = 0;
    let bracketDepth = 0;
    let openBrace = -1;

    while (cursor < len) {
      const ch = source[cursor]!;
      if (quote !== null) {
        if (ch === '\\') {
          cursor += 2;
          continue;
        }
        if (ch === quote) {
          quote = null;
        }
        cursor++;
        continue;
      }
      if (ch === '"' || ch === "'") {
        quote = ch;
        cursor++;
        continue;
      }
      if (ch === '\\') {
        cursor += 2;
        continue;
      }
      if (ch === '(') {
        parenDepth++;
      } else if (ch === ')' && parenDepth > 0) {
        parenDepth--;
      } else if (ch === '[') {
        bracketDepth++;
      } else if (ch === ']' && bracketDepth > 0) {
        bracketDepth--;
      } else if (ch === '{' && parenDepth === 0 && bracketDepth === 0) {
        openBrace = cursor;
        break;
      }
      cursor++;
    }

    if (openBrace === -1) {
      break;
    }

    const closeBrace = findMatchingBrace(source, openBrace);
    if (closeBrace === -1) {
      break;
    }

    const selectorText = source.slice(i, openBrace).trim();
    const blockBody = source.slice(openBrace + 1, closeBrace);

    const selectors = splitTopLevel(selectorText, ',')
      .map((s) => s.trim())
      .filter(Boolean);
    const declarations = parseDeclarations(blockBody);

    if (selectors.length > 0) {
      rules.push({
        type: 'rule',
        selectors,
        declarations,
      });
    }

    i = closeBrace + 1;
  }

  return rules;
}

/**
 * Parse a CSS stylesheet string into a structured AST containing style rules,
 * `@keyframes` rules, `@media` blocks, and `@import` rules.
 */
export function parseCss(cssText: string): CssStylesheet {
  if (!cssText || typeof cssText !== 'string') {
    return { type: 'stylesheet', stylesheet: { rules: [] } };
  }
  const clean = stripCssComments(cssText);
  const rules = parseRulesFromCleanSource(clean);
  return {
    type: 'stylesheet',
    stylesheet: { rules },
  };
}

/* ============================================================================
 * CSS Custom Properties (`--foo`) and `var()` Resolution
 * ============================================================================ */

export function isCssVariable(property: string): boolean {
  return CSS_VAR_NAME_RE.test(property);
}

export function isCssVariableExpression(value: string): boolean {
  return typeof value === 'string' && value.includes('var(--');
}

export function isCssCalcExpression(value: string): boolean {
  return typeof value === 'string' && /\bcalc\(/i.test(value);
}

/**
 * Resolve all `var(--name, fallback)` expressions in `value` using `lookup`.
 * Returns `null` when a required variable cannot be resolved (matching CSS invalid-at-computed-value-time).
 */
export function resolveCssVariables(
  value: string,
  lookup: (name: string) => string | null | undefined,
  reads?: Map<string, string | null>,
  maxIterations = 32,
): string | null {
  if (typeof value !== 'string') {
    return value;
  }
  if (!isCssVariableExpression(value)) {
    return value;
  }

  let output = value.trim();
  let iterations = 0;

  while (iterations < maxIterations) {
    const idx = output.lastIndexOf('var(');
    if (idx === -1) {
      break;
    }

    const endIdx = findClosingParenthesis(output, idx + 3);
    if (endIdx === -1) {
      break;
    }

    const body = output.slice(idx + 4, endIdx);
    const commaIdx = body.indexOf(',');
    const varName = (commaIdx === -1 ? body : body.slice(0, commaIdx)).trim();
    const fallback = commaIdx === -1 ? '' : body.slice(commaIdx + 1).trim();

    const rawLookup = lookup(varName);
    let resolved: string | null = rawLookup === undefined ? null : rawLookup;
    if (reads) {
      reads.set(varName, resolved);
    }

    if (typeof resolved === 'string' && resolved.trim() === 'initial') {
      resolved = null;
    }

    if (resolved === null && fallback !== '') {
      resolved = resolveCssVariables(fallback, lookup, reads, maxIterations - iterations - 1);
    }

    if (resolved === null || resolved === '' || resolved === 'unset') {
      resolved = UNRESOLVED_VAR_SENTINEL;
    }

    const nextOutput = `${output.slice(0, idx)}${resolved}${output.slice(endIdx + 1)}`;
    if (nextOutput === output) {
      break;
    }
    output = nextOutput;
    iterations++;
  }

  if (output.includes(UNRESOLVED_VAR_SENTINEL)) {
    return null;
  }
  return output;
}

/* ============================================================================
 * CSS `calc()` Expression Evaluator (`_evaluateCssCalcExpression`)
 * ============================================================================ */

interface CalcValue {
  value: number;
  unit: string;
}

type CalcToken =
  | { type: 'number'; value: number; unit: string }
  | { type: 'op'; value: '+' | '-' | '*' | '/' }
  | { type: 'lparen' }
  | { type: 'rparen' };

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

/* ============================================================================
 * `@media` Query Evaluator
 * ============================================================================ */

const SUPPORTED_MEDIA_FEATURES = new Set([
  'width',
  'min-width',
  'max-width',
  'height',
  'min-height',
  'max-height',
  'orientation',
  'prefers-color-scheme',
]);

function parseMediaLength(raw: string): number | null {
  const trimmed = raw.trim().toLowerCase().replace(/(dip|px|dp)$/, '');
  const n = Number.parseFloat(trimmed);
  return Number.isFinite(n) ? n : null;
}

/** Check whether a `@media` query string contains only runtime-evaluable features. */
export function isEvaluableMediaQuery(query: string): boolean {
  if (!query || typeof query !== 'string') {
    return false;
  }
  const features = query.match(/\(([^()]+)\)/g);
  if (!features) {
    return true;
  }
  for (const feat of features) {
    const inner = feat.slice(1, -1).trim();
    const colon = inner.indexOf(':');
    const name = (colon === -1 ? inner : inner.slice(0, colon)).trim().toLowerCase();
    if (!SUPPORTED_MEDIA_FEATURES.has(name)) {
      return false;
    }
  }
  return true;
}

let defaultMediaContextProvider: (() => MediaQueryContext) | null = null;

interface ResolvedMediaContext {
  width: number;
  height: number;
  orientation: string;
  colorScheme: string;
  mediaType: string;
  key: string;
}

const MEDIA_QUERY_CACHE_MAX = 1024;
const mediaQueryResultCache = new Map<string, boolean>();
let mediaQueryCacheHits = 0;
let mediaQueryCacheMisses = 0;

function resolveEffectiveMediaContext(ctx: MediaQueryContext = {}): ResolvedMediaContext {
  const defaults = defaultMediaContextProvider ? defaultMediaContextProvider() : undefined;
  const width = ctx.width ?? defaults?.width ?? 1920;
  const height = ctx.height ?? defaults?.height ?? 1080;
  const orientation =
    ctx.orientation ??
    defaults?.orientation ??
    (ctx.width !== undefined && ctx.height !== undefined
      ? width > height
        ? 'landscape'
        : 'portrait'
      : 'portrait');
  const colorScheme = ctx.prefersColorScheme ?? defaults?.prefersColorScheme ?? 'light';
  const mediaType = (ctx.mediaType ?? defaults?.mediaType ?? 'screen').toLowerCase();
  const key = `${width}x${height}|${orientation}|${colorScheme}|${mediaType}`;
  return { width, height, orientation, colorScheme, mediaType, key };
}

/** Return a canonical cache key for the effective `MediaQueryContext` (including default provider). */
export function resolveMediaContextKey(ctx: MediaQueryContext = {}): string {
  return resolveEffectiveMediaContext(ctx).key;
}

/** Return memoized media-query cache telemetry (`hits`, `misses`, `size`). */
export function getMediaQueryCacheStats(): { hits: number; misses: number; size: number } {
  return {
    hits: mediaQueryCacheHits,
    misses: mediaQueryCacheMisses,
    size: mediaQueryResultCache.size,
  };
}

/** Clear memoized media-query evaluation results and reset cache counters. */
export function clearMediaQueryCache(): void {
  mediaQueryResultCache.clear();
  mediaQueryCacheHits = 0;
  mediaQueryCacheMisses = 0;
}

/**
 * Register a dynamic default `MediaQueryContext` provider (e.g. reading `Screen` and `Application`).
 * When not registered, defaults align with headless `@ns-experiment/core` metrics (`1920x1080`, `'portrait'`, `'light'`).
 */
export function setDefaultMediaQueryContextProvider(
  provider: (() => MediaQueryContext) | null,
): void {
  defaultMediaContextProvider = provider;
  mediaQueryResultCache.clear();
}

function matchSingleMediaQuery(query: string, resolved: ResolvedMediaContext): boolean {
  let trimmed = query.trim().toLowerCase();
  if (!trimmed) {
    return true;
  }

  let negated = false;
  if (trimmed.startsWith('not ')) {
    negated = true;
    trimmed = trimmed.slice(4).trim();
  } else if (trimmed.startsWith('only ')) {
    trimmed = trimmed.slice(5).trim();
  }

  const { width, height, orientation, colorScheme, mediaType } = resolved;

  // Split by ` and `
  const clauses = trimmed.split(/\s+and\s+/i);
  let matched = true;

  for (const rawClause of clauses) {
    const clause = rawClause.trim();
    if (!clause) {
      continue;
    }
    if (clause.startsWith('(') && clause.endsWith(')')) {
      const inner = clause.slice(1, -1).trim();
      const colonIdx = inner.indexOf(':');
      if (colonIdx === -1) {
        // Boolean feature check
        if (!SUPPORTED_MEDIA_FEATURES.has(inner)) {
          matched = false;
          break;
        }
        continue;
      }
      const feature = inner.slice(0, colonIdx).trim();
      const val = inner.slice(colonIdx + 1).trim();

      switch (feature) {
        case 'width': {
          const target = parseMediaLength(val);
          if (target === null || width !== target) matched = false;
          break;
        }
        case 'min-width': {
          const target = parseMediaLength(val);
          if (target === null || width < target) matched = false;
          break;
        }
        case 'max-width': {
          const target = parseMediaLength(val);
          if (target === null || width > target) matched = false;
          break;
        }
        case 'height': {
          const target = parseMediaLength(val);
          if (target === null || height !== target) matched = false;
          break;
        }
        case 'min-height': {
          const target = parseMediaLength(val);
          if (target === null || height < target) matched = false;
          break;
        }
        case 'max-height': {
          const target = parseMediaLength(val);
          if (target === null || height > target) matched = false;
          break;
        }
        case 'orientation': {
          if (orientation !== val) matched = false;
          break;
        }
        case 'prefers-color-scheme': {
          if (colorScheme !== val) matched = false;
          break;
        }
        default:
          matched = false;
          break;
      }

      if (!matched) {
        break;
      }
    } else {
      // Media type token (`all`, `screen`, `print`, etc.)
      if (clause !== 'all' && clause !== mediaType) {
        matched = false;
        break;
      }
    }
  }

  return negated ? !matched : matched;
}

/** Evaluate a CSS media query string (or array of nested media queries) against `ctx` with memoization. */
export function matchMediaQuery(
  mediaQuery: string | readonly string[] | undefined,
  ctx: MediaQueryContext = {},
): boolean {
  if (!mediaQuery) {
    return true;
  }
  const resolved = resolveEffectiveMediaContext(ctx);
  const queryKey = Array.isArray(mediaQuery)
    ? (mediaQuery as readonly string[]).join('\u0001')
    : (mediaQuery as string);
  const cacheKey = `${resolved.key}\u0000${queryKey}`;
  const cached = mediaQueryResultCache.get(cacheKey);
  if (cached !== undefined) {
    mediaQueryCacheHits++;
    return cached;
  }

  mediaQueryCacheMisses++;
  let result: boolean;
  if (Array.isArray(mediaQuery)) {
    result = (mediaQuery as readonly string[]).every((q) => {
      const queryList = splitTopLevel(q, ',');
      return queryList.some((item) => matchSingleMediaQuery(item, resolved));
    });
  } else {
    const queryList = splitTopLevel(mediaQuery as string, ',');
    result = queryList.some((q) => matchSingleMediaQuery(q, resolved));
  }

  if (mediaQueryResultCache.size >= MEDIA_QUERY_CACHE_MAX) {
    mediaQueryResultCache.clear();
  }
  mediaQueryResultCache.set(cacheKey, result);
  return result;
}
