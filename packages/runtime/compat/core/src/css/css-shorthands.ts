/**
 * W3C CSS shorthand tokenizers and expanders ported from `@triniwiz/nativescript-masonkit`
 * for `@ns-experiment/compat` Mason v2 cross-platform styling.
 *
 * Pure zero-dependency TypeScript with zero import side effects.
 */

import { unsetValue, type UnsetValue } from '../properties.js';

export type LonghandValue = string | UnsetValue;

export function tokenizeCss(value: string): string[] {
  const tokens: string[] = [];
  let current = '';
  let depth = 0;
  let quote = '';
  let escaped = false;
  const flush = (): void => {
    if (current) {
      tokens.push(current);
      current = '';
    }
  };
  for (let i = 0; i < value.length; i++) {
    const ch = value[i]!;
    if (quote) {
      current += ch;
      if (escaped) {
        escaped = false;
      } else if (ch === '\\') {
        escaped = true;
      } else if (ch === quote) {
        quote = '';
      }
      continue;
    }
    if (ch === '"' || ch === "'") {
      quote = ch;
    } else if (ch === '(') {
      depth++;
    } else if (ch === ')') {
      if (depth === 0) {
        throw new Error(`Unbalanced ")" in "${value}"`);
      }
      depth--;
    } else if (depth === 0 && /\s/.test(ch)) {
      flush();
      continue;
    } else if (depth === 0 && (ch === ',' || ch === '/')) {
      flush();
      tokens.push(ch);
      continue;
    }
    current += ch;
  }
  if (depth !== 0 || quote) {
    throw new Error(`Unterminated "${quote || '('}" in "${value}"`);
  }
  flush();
  return tokens;
}

const LENGTH_RE = /^[+-]?(\d+\.?\d*|\.\d+)(e[+-]?\d+)?([a-z]+|%)?$/i;
const FUNCTION_RE = /^[a-z-]+\(.*\)$/is;
const LENGTH_FUNCTION_RE = /^(calc|min|max|clamp|var)\(/i;

function isLengthToken(token: string): boolean {
  return LENGTH_RE.test(token) || FUNCTION_RE.test(token);
}

function readValues(value: string, accepts: (token: string) => boolean): string[] {
  const tokens = tokenizeCss(value).filter((token) => token !== ',');
  for (let i = 0; i < tokens.length; i++) {
    const token = tokens[i]!;
    if (!accepts(token)) {
      throw new Error(`Unexpected "${token}" in "${value}"`);
    }
  }
  return tokens;
}

function expandSides<T>(parts: T[], value: string): [T, T, T, T] {
  switch (parts.length) {
    case 1:
      return [parts[0]!, parts[0]!, parts[0]!, parts[0]!];
    case 2:
      return [parts[0]!, parts[1]!, parts[0]!, parts[1]!];
    case 3:
      return [parts[0]!, parts[1]!, parts[2]!, parts[1]!];
    case 4:
      return [parts[0]!, parts[1]!, parts[2]!, parts[3]!];
    default:
      throw new Error(`Expected 1 to 4 values in "${value}"`);
  }
}

function makeSidesSplitter(accepts: (token: string) => boolean) {
  return (value: string): [string, string, string, string] =>
    expandSides(readValues(value, accepts), value);
}

function makeStartEndSplitter(accepts: (token: string) => boolean) {
  return (value: string): [string, string] => {
    const parts = readValues(value, accepts);
    if (parts.length < 1 || parts.length > 2) {
      throw new Error(`Expected 1 or 2 values in "${value}"`);
    }
    return [parts[0]!, parts[1] ?? parts[0]!];
  };
}

export const BORDER_WIDTH_KEYWORDS: ReadonlyMap<string, string> = new Map([
  ['thin', '1'],
  ['medium', '3'],
  ['thick', '5'],
]);

export const BORDER_STYLES: ReadonlySet<string> = new Set([
  'none',
  'hidden',
  'dotted',
  'dashed',
  'solid',
  'double',
  'groove',
  'ridge',
  'inset',
  'outset',
]);

export const splitMargin = makeSidesSplitter((t) => t === 'auto' || isLengthToken(t));
export const splitPadding = makeSidesSplitter(isLengthToken);
export const splitInset = makeSidesSplitter((t) => t === 'auto' || isLengthToken(t));
export const splitMarginStartEnd = makeStartEndSplitter((t) => t === 'auto' || isLengthToken(t));
export const splitPaddingStartEnd = makeStartEndSplitter(isLengthToken);
export const splitInsetStartEnd = makeStartEndSplitter((t) => t === 'auto' || isLengthToken(t));

export const splitBorderWidth = makeSidesSplitter(
  (t) => BORDER_WIDTH_KEYWORDS.has(t.toLowerCase()) || isLengthToken(t),
);
export const splitBorderStyle = makeSidesSplitter((t) => BORDER_STYLES.has(t.toLowerCase()));
export const splitBorderColor = makeSidesSplitter((t) => t !== '/');

const BORDER_OMITTED = { width: '3', style: 'solid', color: 'black' };

interface BorderParts {
  widths: string[];
  style: string;
  color: string;
}

function parseBorderParts(value: string, maxWidths: number): BorderParts {
  const widths: string[] = [];
  let style: string | undefined;
  let color: string | undefined;

  for (const token of tokenizeCss(value)) {
    const lower = token.toLowerCase();
    if (BORDER_STYLES.has(lower)) {
      if (style !== undefined) {
        throw new Error(`Two border styles in "${value}"`);
      }
      style = lower;
    } else if (
      BORDER_WIDTH_KEYWORDS.has(lower) ||
      LENGTH_RE.test(token) ||
      LENGTH_FUNCTION_RE.test(token)
    ) {
      if (widths.length === maxWidths) {
        throw new Error(`Too many border widths in "${value}"`);
      }
      widths.push(BORDER_WIDTH_KEYWORDS.get(lower) ?? token);
    } else if (token === ',' || token === '/' || color !== undefined) {
      throw new Error(`Unexpected "${token}" in border "${value}"`);
    } else {
      color = token;
    }
  }

  if (widths.length === 0 && style === undefined && color === undefined) {
    throw new Error(`Empty border "${value}"`);
  }

  const hidden = style === 'none' || style === 'hidden';
  return {
    widths: hidden ? ['0'] : widths.length > 0 ? widths : [BORDER_OMITTED.width],
    style: style ?? BORDER_OMITTED.style,
    color: color === undefined || color.toLowerCase() === 'currentcolor' ? BORDER_OMITTED.color : color,
  };
}

/** Expand `border-<side>` into `[width, style, color]`. */
export function splitBorderSide(value: string): [width: string, style: string, color: string] {
  const { widths, style, color } = parseBorderParts(value, 1);
  return [widths[0]!, style, color];
}

/** Expand `border` into 4 widths, 4 styles, and 4 colors (top, right, bottom, left). */
export function splitBorder(value: string): string[] {
  const { widths, style, color } = parseBorderParts(value, 4);
  return [
    ...expandSides(widths, value),
    style,
    style,
    style,
    style,
    color,
    color,
    color,
    color,
  ];
}

export function splitBorderRadius(value: string): [string, string, string, string] {
  const tokens = readValues(value, (token) => token === '/' || isLengthToken(token));
  const slash = tokens.indexOf('/');
  const horizontal = slash === -1 ? tokens : tokens.slice(0, slash);
  const vertical = slash === -1 ? undefined : tokens.slice(slash + 1);
  if (vertical && (vertical.length === 0 || vertical.includes('/'))) {
    throw new Error(`Expected one "/" between radii in "${value}"`);
  }
  const h = expandSides(horizontal, value);
  const v = vertical ? expandSides(vertical, value) : undefined;
  return [
    v ? `${h[0]} ${v[0]}` : h[0],
    v ? `${h[1]} ${v[1]}` : h[1],
    v ? `${h[2]} ${v[2]}` : h[2],
    v ? `${h[3]} ${v[3]}` : h[3],
  ];
}

const OVERFLOW_KEYWORDS = new Set(['visible', 'hidden', 'clip', 'scroll', 'auto']);

export function splitOverflow(value: string): [x: string, y: string] {
  const tokens = tokenizeCss(value).map((t) => t.toLowerCase());
  if (tokens.length === 0 || tokens.length > 2 || !tokens.every((t) => OVERFLOW_KEYWORDS.has(t))) {
    throw new Error(`Expected 1 or 2 overflow keywords in "${value}"`);
  }
  return [tokens[0]!, tokens[1] ?? tokens[0]!];
}

const FLEX_DIRECTION_KEYWORDS = new Set(['row', 'row-reverse', 'column', 'column-reverse']);
const FLEX_WRAP_KEYWORDS = new Set(['nowrap', 'wrap', 'wrap-reverse']);

export function splitFlexFlow(value: string): [direction: LonghandValue, wrap: LonghandValue] {
  const tokens = tokenizeCss(value).map((t) => t.toLowerCase());
  if (tokens.length === 0 || tokens.length > 2) {
    throw new Error(`Expected 1 or 2 tokens in flex-flow "${value}"`);
  }
  let dir: string | undefined;
  let wrap: string | undefined;
  for (const tok of tokens) {
    if (FLEX_DIRECTION_KEYWORDS.has(tok)) {
      if (dir !== undefined) throw new Error(`Duplicate flex-direction in "${value}"`);
      dir = tok;
    } else if (FLEX_WRAP_KEYWORDS.has(tok)) {
      if (wrap !== undefined) throw new Error(`Duplicate flex-wrap in "${value}"`);
      wrap = tok;
    } else {
      throw new Error(`Unexpected "${tok}" in flex-flow "${value}"`);
    }
  }
  return [dir ?? unsetValue, wrap ?? unsetValue];
}

const FLEX_FACTOR_RE = /^\+?(\d+\.?\d*|\.\d+)(e[+-]?\d+)?$/i;
const FLEX_BASIS_KEYWORDS = new Set([
  'auto',
  'content',
  'min-content',
  'max-content',
  'fit-content',
]);

/** Expand W3C `flex` shorthand into `[flex-grow, flex-shrink, flex-basis]`. */
export function splitFlex(value: string): [grow: string, shrink: string, basis: string] {
  const tokens = tokenizeCss(value);
  if (tokens.length === 1) {
    const lower = tokens[0]!.toLowerCase();
    if (lower === 'none') return ['0', '0', 'auto'];
    if (lower === 'auto') return ['1', '1', 'auto'];
    if (lower === 'initial') return ['0', '1', 'auto'];
  }

  let grow: string | undefined;
  let shrink: string | undefined;
  let basis: string | undefined;
  let i = 0;

  const takeFactors = (): void => {
    if (grow === undefined && i < tokens.length && FLEX_FACTOR_RE.test(tokens[i]!)) {
      grow = tokens[i++]!;
      if (i < tokens.length && FLEX_FACTOR_RE.test(tokens[i]!)) {
        shrink = tokens[i++]!;
      }
    }
  };
  const takeBasis = (): void => {
    if (
      basis === undefined &&
      i < tokens.length &&
      (FLEX_BASIS_KEYWORDS.has(tokens[i]!.toLowerCase()) ||
        (isLengthToken(tokens[i]!) && !tokens[i]!.startsWith('-')))
    ) {
      basis = tokens[i++]!;
    }
  };

  takeFactors();
  takeBasis();
  takeFactors();

  if (i !== tokens.length || i === 0) {
    throw new Error(`Expected [<grow> <shrink>?] || <basis> in flex "${value}"`);
  }
  return [grow ?? '1', shrink ?? '1', basis ?? '0%'];
}

/** Expand `gap` into `[row-gap, column-gap]`. */
export function splitGap(value: string): [rowGap: string, columnGap: string] {
  const tokens = readValues(value, (token) => token === 'normal' || isLengthToken(token));
  if (tokens.length === 0 || tokens.length > 2) {
    throw new Error(`Expected 1 or 2 values in gap "${value}"`);
  }
  return [tokens[0]!, tokens[1] ?? tokens[0]!];
}

const ALIGNMENT_PREFIXES = new Set(['safe', 'unsafe', 'first', 'last']);

/** Expand `place-items` / `place-content` / `place-self` into `[align, justify]`. */
export function splitPlace(value: string): [align: string, justify: string] {
  const tokens = tokenizeCss(value);
  const parts: string[] = [];
  for (let i = 0; i < tokens.length; i++) {
    const tok = tokens[i]!;
    if (ALIGNMENT_PREFIXES.has(tok.toLowerCase()) && i + 1 < tokens.length) {
      parts.push(`${tok} ${tokens[++i]!}`);
    } else {
      parts.push(tok);
    }
  }
  if (parts.length === 0 || parts.length > 2) {
    throw new Error(`Expected 1 or 2 values in "${value}"`);
  }
  return [parts[0]!, parts[1] ?? parts[0]!];
}

const MASON_SHORTHAND_LONGHANDS: Readonly<Record<string, readonly string[]>> = Object.freeze({
  flex: ['flex-grow', 'flex-shrink', 'flex-basis'],
  'flex-flow': ['flex-direction', 'flex-wrap'],
  inset: ['top', 'right', 'bottom', 'left'],
  'inset-inline': ['left', 'right'],
  'inset-inline-start': ['left'],
  'inset-inline-end': ['right'],
  'inset-block': ['top', 'bottom'],
  'inset-block-start': ['top'],
  'inset-block-end': ['bottom'],
  'place-items': ['align-items', 'justify-items'],
  'place-content': ['align-content', 'justify-content'],
  'place-self': ['align-self', 'justify-self'],
  'margin-inline': ['margin-left', 'margin-right'],
  'margin-inline-start': ['margin-left'],
  'margin-inline-end': ['margin-right'],
  'margin-block': ['margin-top', 'margin-bottom'],
  'margin-block-start': ['margin-top'],
  'margin-block-end': ['margin-bottom'],
  'padding-inline': ['padding-left', 'padding-right'],
  'padding-inline-start': ['padding-left'],
  'padding-inline-end': ['padding-right'],
  'padding-block': ['padding-top', 'padding-bottom'],
  'padding-block-start': ['padding-top'],
  'padding-block-end': ['padding-bottom'],
  border: [
    'border-top-width',
    'border-right-width',
    'border-bottom-width',
    'border-left-width',
    'border-top-style',
    'border-right-style',
    'border-bottom-style',
    'border-left-style',
    'border-top-color',
    'border-right-color',
    'border-bottom-color',
    'border-left-color',
  ],
  'border-top': ['border-top-width', 'border-top-style', 'border-top-color'],
  'border-right': ['border-right-width', 'border-right-style', 'border-right-color'],
  'border-bottom': ['border-bottom-width', 'border-bottom-style', 'border-bottom-color'],
  'border-left': ['border-left-width', 'border-left-style', 'border-left-color'],
  'border-style': [
    'border-top-style',
    'border-right-style',
    'border-bottom-style',
    'border-left-style',
  ],
});

/** Return the list of canonical longhand CSS property names controlled by a Mason shorthand, or `null`. */
export function getMasonShorthandLonghands(cssName: string): readonly string[] | null {
  return MASON_SHORTHAND_LONGHANDS[cssName] ?? null;
}

/** Whether `cssName` is handled by `expandMasonShorthand`. */
export function isMasonShorthandProperty(cssName: string): boolean {
  return (
    cssName in MASON_SHORTHAND_LONGHANDS ||
    cssName === 'gap' ||
    cssName === 'overflow'
  );
}

/**
 * Expand a CSS shorthand declaration (such as `flex`, `inset`, `inset-inline`, `place-items`,
 * `margin-inline`, `padding-block`, `border`, `border-bottom`, 2-value `gap`, 2-value `overflow`)
 * into canonical `[cssProp, value]` longhand pairs.
 *
 * Returns `null` when `cssName` is not a Mason shorthand (or when a 1-value `gap`/`overflow`
 * should stay on its direct single property).
 */
export function expandMasonShorthand(
  cssName: string,
  rawValue: unknown,
): Array<[string, LonghandValue]> | null {
  const isReset =
    rawValue === unsetValue ||
    rawValue === undefined ||
    rawValue === null ||
    (typeof rawValue === 'string' &&
      /^(initial|unset|revert|inherit)$/i.test(rawValue.trim()));

  if (cssName === 'gap') {
    if (isReset) {
      return [
        ['gap', unsetValue],
        ['row-gap', unsetValue],
        ['column-gap', unsetValue],
      ];
    }
    const str = String(rawValue).trim();
    const tokens = tokenizeCss(str).filter((t) => t !== ',');
    if (tokens.length === 2) {
      return [
        ['row-gap', tokens[0]!],
        ['column-gap', tokens[1]!],
      ];
    }
    return null;
  }

  if (cssName === 'overflow') {
    if (isReset) {
      return [
        ['overflow', unsetValue],
        ['overflow-x', unsetValue],
        ['overflow-y', unsetValue],
      ];
    }
    const str = String(rawValue).trim();
    const tokens = tokenizeCss(str);
    if (tokens.length === 2) {
      const [ox, oy] = splitOverflow(str);
      return [
        ['overflow-x', ox],
        ['overflow-y', oy],
      ];
    }
    return null;
  }

  const longhands = MASON_SHORTHAND_LONGHANDS[cssName];
  if (!longhands) {
    return null;
  }

  if (isReset) {
    const resetVal: LonghandValue =
      typeof rawValue === 'string' ? rawValue.trim().toLowerCase() : unsetValue;
    return longhands.map((prop) => [prop, resetVal]);
  }

  const str = String(rawValue).trim();
  if (!str) {
    return longhands.map((prop) => [prop, unsetValue]);
  }

  switch (cssName) {
    case 'flex': {
      const [grow, shrink, basis] = splitFlex(str);
      return [
        ['flex-grow', grow],
        ['flex-shrink', shrink],
        ['flex-basis', basis],
      ];
    }
    case 'flex-flow': {
      const [dir, wrap] = splitFlexFlow(str);
      return [
        ['flex-direction', dir],
        ['flex-wrap', wrap],
      ];
    }
    case 'inset': {
      const [top, right, bottom, left] = splitInset(str);
      return [
        ['top', top],
        ['right', right],
        ['bottom', bottom],
        ['left', left],
      ];
    }
    case 'inset-inline': {
      const [start, end] = splitInsetStartEnd(str);
      return [
        ['left', start],
        ['right', end],
      ];
    }
    case 'inset-inline-start':
      return [['left', str]];
    case 'inset-inline-end':
      return [['right', str]];
    case 'inset-block': {
      const [start, end] = splitInsetStartEnd(str);
      return [
        ['top', start],
        ['bottom', end],
      ];
    }
    case 'inset-block-start':
      return [['top', str]];
    case 'inset-block-end':
      return [['bottom', str]];
    case 'place-items': {
      const [align, justify] = splitPlace(str);
      return [
        ['align-items', align],
        ['justify-items', justify],
      ];
    }
    case 'place-content': {
      const [align, justify] = splitPlace(str);
      return [
        ['align-content', align],
        ['justify-content', justify],
      ];
    }
    case 'place-self': {
      const [align, justify] = splitPlace(str);
      return [
        ['align-self', align],
        ['justify-self', justify],
      ];
    }
    case 'margin-inline': {
      const [start, end] = splitMarginStartEnd(str);
      return [
        ['margin-left', start],
        ['margin-right', end],
      ];
    }
    case 'margin-inline-start':
      return [['margin-left', str]];
    case 'margin-inline-end':
      return [['margin-right', str]];
    case 'margin-block': {
      const [start, end] = splitMarginStartEnd(str);
      return [
        ['margin-top', start],
        ['margin-bottom', end],
      ];
    }
    case 'margin-block-start':
      return [['margin-top', str]];
    case 'margin-block-end':
      return [['margin-bottom', str]];
    case 'padding-inline': {
      const [start, end] = splitPaddingStartEnd(str);
      return [
        ['padding-left', start],
        ['padding-right', end],
      ];
    }
    case 'padding-inline-start':
      return [['padding-left', str]];
    case 'padding-inline-end':
      return [['padding-right', str]];
    case 'padding-block': {
      const [start, end] = splitPaddingStartEnd(str);
      return [
        ['padding-top', start],
        ['padding-bottom', end],
      ];
    }
    case 'padding-block-start':
      return [['padding-top', str]];
    case 'padding-block-end':
      return [['padding-bottom', str]];
    case 'border': {
      const parts = splitBorder(str);
      return longhands.map((prop, idx) => [prop, parts[idx]!]);
    }
    case 'border-top':
    case 'border-right':
    case 'border-bottom':
    case 'border-left': {
      const [w, s, c] = splitBorderSide(str);
      return [
        [`${cssName}-width`, w],
        [`${cssName}-style`, s],
        [`${cssName}-color`, c],
      ];
    }
    case 'border-style': {
      const [t, r, b, l] = splitBorderStyle(str);
      return [
        ['border-top-style', t],
        ['border-right-style', r],
        ['border-bottom-style', b],
        ['border-left-style', l],
      ];
    }
    default:
      return null;
  }
}
