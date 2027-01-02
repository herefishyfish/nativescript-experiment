/**
 * W3C CSS Math (`calc()`, `min()`, `max()`, `clamp()`) & recursive `var(--name, fallback)`
 * evaluator with cycle detection for `@ns-experiment/compat`.
 *
 * Ported & extended from `@triniwiz/nativescript-masonkit/css-math.ts`.
 * Supports `px`, `dp`, `dip`, `%`, `em`, `rem`, `vw`, `vh`, `vmin`, `vmax`, `cqw`, `cqh`,
 * `cqi`, `cqb`, `cqmin`, `cqmax`, `pt`, `in`, `cm`, `mm`, nested expressions, and cycle-safe
 * `var(--x, fallback)` resolution.
 *
 * Zero dependencies and zero import side effects.
 */

/** `n<unit>` in CSS px, a percentage, or `undefined` if unresolvable. */
export type CssUnitResolver = (
  n: number,
  unit: string,
) => number | { percent: number } | undefined;

export interface CssMathUnitContext {
  /** Current element `font-size` in px (used for `em`, default `16`). */
  fontSize?: number | undefined;
  /** Root element `font-size` in px (used for `rem`, default `16`). */
  rootFontSize?: number | undefined;
  /** Viewport width in px (used for `vw`/`vmin`/`vmax`, default `1920`). */
  viewportWidth?: number | undefined;
  /** Viewport height in px (used for `vh`/`vmin`/`vmax`, default `1080`). */
  viewportHeight?: number | undefined;
  /** Optional containing-block basis in px to resolve `%` directly to px. */
  percentBasis?: number | undefined;
  /** Optional container width in px (used for `cqw`/`cqi`). */
  containerWidth?: number | undefined;
  /** Optional container height in px (used for `cqh`/`cqb`). */
  containerHeight?: number | undefined;
}

export type CssMathResult =
  | { kind: 'length'; px: number }
  | { kind: 'percent'; percent: number }
  | { kind: 'number'; value: number };

/** A length plus a percentage, e.g. `calc(50% - 8px)`, resolved against the containing block during layout. */
export type CssMathMixed = { kind: 'mixed'; px: number; percent: number };

/** Well-formed comparison mixing `%` and a length, e.g. `min(100%, 600px)`, requiring layout-time resolution. */
export type CssMathDeferred = { kind: 'deferred' };

export type CssVarLookup = (name: string) => string | null | undefined;

export interface ResolveCssVarOptions {
  /** Maximum recursion depth for nested custom property chains (default `32`). */
  maxDepth?: number | undefined;
  /** Optional map recording every custom property queried during resolution. */
  reads?: Map<string, string | null> | undefined;
}

interface Value {
  number: boolean;
  px: number;
  pct: number;
}

const MATH_FUNCTION_RE = /^(calc|min|max|clamp)\(/i;
const MATH_FUNCTION_ANYWHERE_RE = /(?<![\w-])(calc|min|max|clamp)\(/i;
const URL_RE = /(?<![\w-])url\(/i;

/** Whether `value` is a single CSS math function (`calc()`, `min()`, `max()`, `clamp()`). */
export function isCssMathFunction(value: string): boolean {
  return typeof value === 'string' && MATH_FUNCTION_RE.test(value.trim());
}

/** Whether `value` contains a CSS math function anywhere. */
export function hasCssMathFunction(value: string): boolean {
  return typeof value === 'string' && MATH_FUNCTION_ANYWHERE_RE.test(value);
}

/** Build a `CssUnitResolver` from a `CssMathUnitContext` (defaults: 16px font, 1920x1080 viewport). */
export function createCssUnitResolver(ctx: CssMathUnitContext = {}): CssUnitResolver {
  const fontSize = ctx.fontSize ?? 16;
  const rootFontSize = ctx.rootFontSize ?? 16;
  const vw = ctx.viewportWidth ?? 1920;
  const vh = ctx.viewportHeight ?? 1080;
  const cw = ctx.containerWidth ?? vw;
  const ch = ctx.containerHeight ?? vh;
  const percentBasis = ctx.percentBasis;

  return (n: number, unit: string): number | { percent: number } | undefined => {
    switch (unit) {
      case 'px':
      case 'dp':
      case 'dip':
        return n;
      case '%':
        return percentBasis !== undefined ? (n / 100) * percentBasis : { percent: n };
      case 'em':
        return n * fontSize;
      case 'rem':
        return n * rootFontSize;
      case 'vw':
        return (n / 100) * vw;
      case 'vh':
        return (n / 100) * vh;
      case 'vmin':
        return (n / 100) * Math.min(vw, vh);
      case 'vmax':
        return (n / 100) * Math.max(vw, vh);
      case 'cqw':
      case 'cqi':
        return (n / 100) * cw;
      case 'cqh':
      case 'cqb':
        return (n / 100) * ch;
      case 'cqmin':
        return (n / 100) * Math.min(cw, ch);
      case 'cqmax':
        return (n / 100) * Math.max(cw, ch);
      case 'pt':
        return n * (96 / 72);
      case 'in':
        return n * 96;
      case 'cm':
        return n * (96 / 2.54);
      case 'mm':
        return n * (96 / 25.4);
      default:
        return undefined;
    }
  };
}

function normalizeResolver(
  resolveUnitOrCtx?: CssUnitResolver | CssMathUnitContext,
): CssUnitResolver {
  if (typeof resolveUnitOrCtx === 'function') {
    return resolveUnitOrCtx;
  }
  return createCssUnitResolver(resolveUnitOrCtx);
}

/* ============================================================================
 * Recursive Descent Parser for `calc()`, `min()`, `max()`, `clamp()`
 * ============================================================================ */

type Token =
  | { type: 'number'; value: number; unit: string }
  | { type: 'op'; op: string }
  | { type: 'open'; fn: string }
  | { type: 'close' }
  | { type: 'comma' };

const NUMBER_RE = /^[+-]?(\d+\.?\d*|\.\d+)(e[+-]?\d+)?/i;
const UNIT_RE = /^(%|[a-z]+)/i;
const IDENT_RE = /^[a-z-]+/i;

function tokenize(source: string): Token[] | undefined {
  const tokens: Token[] = [];
  let i = 0;
  while (i < source.length) {
    const ch = source[i]!;
    if (/\s/.test(ch)) {
      i++;
      continue;
    }
    const rest = source.slice(i);
    const previous = tokens[tokens.length - 1];
    const signAllowed =
      !previous || previous.type === 'op' || previous.type === 'open' || previous.type === 'comma';
    const number = (signAllowed || (ch !== '+' && ch !== '-')) ? NUMBER_RE.exec(rest) : null;
    if (number) {
      // Reject trailing dot without fractional digits before a unit (e.g. `10.px`)
      if (number[0].endsWith('.') && UNIT_RE.test(source.slice(i + number[0].length))) {
        return undefined;
      }
      i += number[0].length;
      const unit = UNIT_RE.exec(source.slice(i));
      if (unit) {
        i += unit[0].length;
      }
      tokens.push({
        type: 'number',
        value: Number.parseFloat(number[0]),
        unit: unit ? unit[0].toLowerCase() : '',
      });
      continue;
    }
    if (ch === '+' || ch === '-' || ch === '*' || ch === '/') {
      tokens.push({ type: 'op', op: ch });
      i++;
      continue;
    }
    if (ch === '(') {
      tokens.push({ type: 'open', fn: '' });
      i++;
      continue;
    }
    if (ch === ')') {
      tokens.push({ type: 'close' });
      i++;
      continue;
    }
    if (ch === ',') {
      tokens.push({ type: 'comma' });
      i++;
      continue;
    }
    const ident = IDENT_RE.exec(rest);
    if (ident && source[i + ident[0].length] === '(') {
      tokens.push({ type: 'open', fn: ident[0].toLowerCase() });
      i += ident[0].length + 1;
      continue;
    }
    return undefined;
  }
  return tokens;
}

class MathParser {
  private at = 0;
  deferred = false;

  constructor(
    private readonly tokens: Token[],
    private readonly resolveUnit: CssUnitResolver,
  ) {}

  done(): boolean {
    return this.at === this.tokens.length;
  }

  private peek(): Token | undefined {
    return this.tokens[this.at];
  }

  private next(): Token | undefined {
    return this.tokens[this.at++];
  }

  sum(): Value | undefined {
    let left = this.product();
    while (left) {
      const token = this.peek();
      if (token?.type !== 'op' || (token.op !== '+' && token.op !== '-')) {
        break;
      }
      this.next();
      const right = this.product();
      if (!right || right.number !== left.number) {
        return undefined;
      }
      const sign = token.op === '+' ? 1 : -1;
      left = {
        number: left.number,
        px: left.px + sign * right.px,
        pct: left.pct + sign * right.pct,
      };
    }
    return left;
  }

  private product(): Value | undefined {
    let left = this.operand();
    while (left) {
      const token = this.peek();
      if (token?.type !== 'op' || (token.op !== '*' && token.op !== '/')) {
        break;
      }
      this.next();
      const right = this.operand();
      if (!right) {
        return undefined;
      }
      if (token.op === '*') {
        if (left.number) {
          left = { number: right.number, px: right.px * left.px, pct: right.pct * left.px };
        } else if (right.number) {
          left = { number: false, px: left.px * right.px, pct: left.pct * right.px };
        } else {
          return undefined;
        }
      } else {
        if (!right.number || right.px === 0) {
          return undefined;
        }
        left = { number: left.number, px: left.px / right.px, pct: left.pct / right.px };
      }
    }
    return left;
  }

  private operand(): Value | undefined {
    const token = this.next();
    if (!token) return undefined;
    if (token.type === 'op' && (token.op === '+' || token.op === '-')) {
      const inner = this.operand();
      if (!inner) return undefined;
      const s = token.op === '-' ? -1 : 1;
      return { number: inner.number, px: inner.px * s, pct: inner.pct * s };
    }
    if (token.type === 'number') {
      if (token.unit === '') {
        return { number: true, px: token.value, pct: 0 };
      }
      const resolved = this.resolveUnit(token.value, token.unit);
      if (resolved === undefined) {
        return token.unit === '%' ? { number: false, px: 0, pct: token.value } : undefined;
      }
      return typeof resolved === 'number'
        ? { number: false, px: resolved, pct: 0 }
        : { number: false, px: 0, pct: resolved.percent };
    }
    if (token.type === 'open') {
      return this.call(token.fn);
    }
    return undefined;
  }

  private call(fn: string): Value | undefined {
    const args: Value[] = [];
    for (;;) {
      const arg = this.sum();
      if (!arg) return undefined;
      args.push(arg);
      const token = this.next();
      if (token?.type === 'close') break;
      if (token?.type !== 'comma') return undefined;
    }
    switch (fn) {
      case '':
      case 'calc':
        return args.length === 1 ? args[0] : undefined;
      case 'min':
        return this.compare(args, Math.min);
      case 'max':
        return this.compare(args, Math.max);
      case 'clamp': {
        if (args.length !== 3) return undefined;
        const [minVal, preferred, maxVal] = args as [Value, Value, Value];
        const upper = this.compare([preferred, maxVal], Math.min);
        return upper && this.compare([minVal, upper], Math.max);
      }
      default:
        return undefined;
    }
  }

  private compare(args: Value[], pick: (...values: number[]) => number): Value | undefined {
    const first = args[0]!;
    if (args.some((arg) => arg.number !== first.number)) {
      return undefined;
    }
    if (first.number) {
      return { number: true, px: pick(...args.map((arg) => arg.px)), pct: 0 };
    }
    if (args.every((arg) => arg.pct === 0)) {
      return { number: false, px: pick(...args.map((arg) => arg.px)), pct: 0 };
    }
    if (args.every((arg) => arg.px === 0)) {
      return { number: false, px: 0, pct: pick(...args.map((arg) => arg.pct)) };
    }
    this.deferred = true;
    return { number: false, px: 0, pct: 0 };
  }
}

function evaluateInternal(
  value: string,
  resolveUnit: CssUnitResolver,
): CssMathResult | CssMathMixed | CssMathDeferred | undefined {
  const source = value.trim();
  if (!MATH_FUNCTION_RE.test(source)) return undefined;
  const tokens = tokenize(source);
  if (!tokens) return undefined;
  const parser = new MathParser(tokens, resolveUnit);
  const result = parser.sum();
  if (!result || !parser.done()) return undefined;
  if (parser.deferred) return { kind: 'deferred' };
  if (result.number) {
    return Number.isFinite(result.px) ? { kind: 'number', value: result.px } : undefined;
  }
  if (result.pct !== 0 && result.px !== 0) {
    return Number.isFinite(result.pct) && Number.isFinite(result.px)
      ? { kind: 'mixed', px: result.px, percent: result.pct }
      : undefined;
  }
  if (result.pct !== 0) {
    return Number.isFinite(result.pct) ? { kind: 'percent', percent: result.pct } : undefined;
  }
  return Number.isFinite(result.px) ? { kind: 'length', px: result.px } : undefined;
}

/**
 * Evaluate a single CSS math function (`calc()`, `min()`, `max()`, `clamp()`).
 * Returns `undefined` when it fails to parse or mixes `%` with a length without a `percentBasis`.
 */
export function evaluateCssMath(
  value: string,
  resolveUnitOrCtx?: CssUnitResolver | CssMathUnitContext,
): CssMathResult | undefined {
  const result = evaluateInternal(value, normalizeResolver(resolveUnitOrCtx));
  return result?.kind === 'mixed' || result?.kind === 'deferred' ? undefined : result;
}

/** Evaluate a single CSS math function, preserving mixed `px + %` and deferred comparisons. */
export function evaluateCssMathMixed(
  value: string,
  resolveUnitOrCtx?: CssUnitResolver | CssMathUnitContext,
): CssMathResult | CssMathMixed | CssMathDeferred | undefined {
  return evaluateInternal(value, normalizeResolver(resolveUnitOrCtx));
}

function round4(n: number): number {
  const r = Math.round(n * 10000) / 10000;
  return r === 0 ? 0 : r;
}

/** Serialize a `CssMathResult` to CSS text (`12px`, `50%`, or `1.5`). */
export function cssMathText(result: CssMathResult): string {
  switch (result.kind) {
    case 'length':
      return `${round4(result.px)}px`;
    case 'percent':
      return `${round4(result.percent)}%`;
    case 'number':
      return `${round4(result.value)}`;
  }
}

function closingParen(value: string, open: number): number {
  let depth = 0;
  let quote: string | null = null;
  for (let i = open; i < value.length; i++) {
    const ch = value[i]!;
    if (quote !== null) {
      if (ch === '\\') {
        i++;
        continue;
      }
      if (ch === quote) quote = null;
      continue;
    }
    if (ch === '"' || ch === "'") {
      quote = ch;
      continue;
    }
    if (ch === '(') depth++;
    else if (ch === ')' && --depth === 0) return i;
  }
  return -1;
}

/**
 * Replace every resolvable `calc()`, `min()`, `max()`, and `clamp()` call inside `value`
 * with its evaluated CSS text, leaving `url(...)` and unresolvable mixed-unit calls intact.
 */
export function substituteCssMath(
  value: string,
  resolveUnitOrCtx?: CssUnitResolver | CssMathUnitContext,
): string {
  if (!hasCssMathFunction(value)) {
    return value;
  }
  const resolveUnit = normalizeResolver(resolveUnitOrCtx);
  const pattern = new RegExp(`${URL_RE.source}|${MATH_FUNCTION_ANYWHERE_RE.source}`, 'gi');
  let out = '';
  let last = 0;
  let match: RegExpExecArray | null;
  while ((match = pattern.exec(value)) !== null) {
    const open = match.index + match[0].length - 1;
    const close = closingParen(value, open);
    if (close === -1) break;
    pattern.lastIndex = close + 1;
    if (/^url\(/i.test(match[0]!)) {
      continue;
    }
    const result = evaluateCssMath(value.slice(match.index, close + 1), resolveUnit);
    if (result) {
      out += value.slice(last, match.index) + cssMathText(result);
      last = close + 1;
    }
  }
  return out + value.slice(last);
}

/* ============================================================================
 * Cycle-Safe Recursive `var(--name, fallback)` Resolution
 * ============================================================================ */

function findFirstTopLevelComma(input: string): number {
  let depth = 0;
  let quote: string | null = null;
  for (let i = 0; i < input.length; i++) {
    const ch = input[i]!;
    if (quote !== null) {
      if (ch === '\\') {
        i++;
        continue;
      }
      if (ch === quote) quote = null;
      continue;
    }
    if (ch === '"' || ch === "'") {
      quote = ch;
      continue;
    }
    if (ch === '(') depth++;
    else if (ch === ')' && depth > 0) depth--;
    else if (ch === ',' && depth === 0) return i;
  }
  return -1;
}

const VAR_CALL_RE = /(?<![\w-])var\(/gi;

function resolveVarsRecursive(
  value: string,
  lookup: CssVarLookup,
  visiting: ReadonlySet<string>,
  depth: number,
  maxDepth: number,
  reads?: Map<string, string | null>,
): string | null {
  if (!value.includes('var(') && !value.includes('VAR(')) {
    return value;
  }
  if (depth > maxDepth) {
    return null;
  }

  let out = '';
  let last = 0;
  let pos = 0;

  while (pos < value.length) {
    VAR_CALL_RE.lastIndex = pos;
    const match = VAR_CALL_RE.exec(value);
    if (!match) break;

    const start = match.index;
    const openIdx = start + match[0].length - 1;
    const closeIdx = closingParen(value, openIdx);
    if (closeIdx === -1) {
      return null;
    }

    const body = value.slice(openIdx + 1, closeIdx);
    const commaIdx = findFirstTopLevelComma(body);
    const varName = (commaIdx === -1 ? body : body.slice(0, commaIdx)).trim();
    const hasFallback = commaIdx !== -1;
    const fallbackRaw = hasFallback ? body.slice(commaIdx + 1).trim() : '';

    if (!varName.startsWith('--') || varName.length <= 2) {
      return null;
    }

    let resolved: string | null = null;

    if (!visiting.has(varName)) {
      const rawLookup = lookup(varName);
      const normalized = rawLookup === undefined ? null : rawLookup;
      if (reads) {
        reads.set(varName, normalized);
      }

      if (normalized !== null) {
        const trimmedLookup = normalized.trim();
        if (trimmedLookup !== '' && trimmedLookup !== 'initial' && trimmedLookup !== 'unset') {
          const nextVisiting = new Set(visiting);
          nextVisiting.add(varName);
          resolved = resolveVarsRecursive(
            trimmedLookup,
            lookup,
            nextVisiting,
            depth + 1,
            maxDepth,
            reads,
          );
        }
      }
    }

    if (resolved === null) {
      if (hasFallback) {
        if (fallbackRaw === '') {
          resolved = '';
        } else {
          resolved = resolveVarsRecursive(
            fallbackRaw,
            lookup,
            visiting,
            depth + 1,
            maxDepth,
            reads,
          );
        }
      }
    }

    if (resolved === null) {
      return null;
    }

    out += value.slice(last, start) + resolved;
    last = closeIdx + 1;
    pos = last;
  }

  return out + value.slice(last);
}

/**
 * Recursively resolve `var(--name, fallback)` expressions with cycle detection.
 *
 * - Direct & indirect cycles (`--a: var(--b); --b: var(--a)`) resolve to `null`
 *   (or trigger the caller's fallback if one is provided at the outer `var(--a, 12px)`).
 * - Preserves nested fallbacks (`var(--a, var(--b, 16px))`) and commas inside
 *   function fallbacks (`var(--c, rgb(10, 20, 30))`).
 * - Repeated non-cyclic references (`var(--gap) var(--gap)`) resolve normally.
 */
export function resolveCssVarExpression(
  value: string,
  lookup: CssVarLookup,
  options?: ResolveCssVarOptions,
): string | null {
  if (typeof value !== 'string') return value;
  const maxDepth = options?.maxDepth ?? 32;
  return resolveVarsRecursive(value, lookup, new Set<string>(), 0, maxDepth, options?.reads);
}

/**
 * Resolve `var(--x, fallback)` chains and evaluate `calc()`/`min()`/`max()`/`clamp()` in one pass.
 * Returns `null` when a required CSS custom property cannot be resolved.
 */
export function evaluateCssValue(
  value: string,
  lookup?: CssVarLookup,
  resolveUnitOrCtx?: CssUnitResolver | CssMathUnitContext,
  options?: ResolveCssVarOptions,
): string | null {
  if (typeof value !== 'string') return value;
  let current: string | null = value;
  if (lookup && /var\(/i.test(current)) {
    current = resolveCssVarExpression(current, lookup, options);
    if (current === null) return null;
  }
  if (hasCssMathFunction(current)) {
    current = substituteCssMath(current, resolveUnitOrCtx);
  }
  return current;
}
