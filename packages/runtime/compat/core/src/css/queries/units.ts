/**
 * Shared unit/ratio parsers, range comparison operators, and parenthesis scanning
 * used by `@media` and `@container` query evaluators.
 */

export const COMPARE_OPS: Readonly<Record<string, (a: number, b: number) => boolean>> = Object.freeze({
  '<': (a, b) => a < b,
  '>': (a, b) => a > b,
  '<=': (a, b) => a <= b,
  '>=': (a, b) => a >= b,
  '=': (a, b) => a === b,
});

export const FLIPPED_OPS: Readonly<Record<string, string>> = Object.freeze({
  '<': '>',
  '>': '<',
  '<=': '>=',
  '>=': '<=',
  '=': '=',
});

export const RANGE_SPLIT_RE = /(<=|>=|<|>|=)/;

export function parseLengthPx(raw: string, fontSize = 16): number | null {
  const trimmed = raw.trim().toLowerCase();
  const match = /^([+-]?(?:\d+\.?\d*|\.\d+))(px|dp|dip|em|rem|pt)?$/.exec(trimmed);
  if (!match) return null;
  const num = Number.parseFloat(match[1]!);
  if (!Number.isFinite(num)) return null;
  const unit = match[2] ?? 'px';
  switch (unit) {
    case 'em':
    case 'rem':
      return num * fontSize;
    case 'pt':
      return num * (96 / 72);
    default:
      return num;
  }
}

export function parseAspectRatio(raw: string): number | null {
  const match = /^([+-]?(?:\d+\.?\d*|\.\d+))(?:\s*\/\s*([+-]?(?:\d+\.?\d*|\.\d+)))?$/.exec(
    raw.trim(),
  );
  if (!match) return null;
  const num = Number.parseFloat(match[1]!);
  const den = match[2] ? Number.parseFloat(match[2]) : 1;
  if (!Number.isFinite(num) || !Number.isFinite(den) || den === 0) return null;
  return num / den;
}

export function closingParen(text: string, open: number): number {
  let depth = 0;
  for (let i = open; i < text.length; i++) {
    if (text[i] === '(') depth++;
    else if (text[i] === ')' && --depth === 0) return i;
  }
  return -1;
}
