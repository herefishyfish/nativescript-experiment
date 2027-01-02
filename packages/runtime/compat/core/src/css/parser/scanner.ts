/**
 * Comment stripping & low-level CSS scanning helpers.
 */

export const IMPORTANT_SUFFIX_RE = /\s*!important\s*$/i;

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
export function findMatchingBrace(input: string, openBraceIdx: number): number {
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
export function cleanupImportantFlags(value: string): string;
export function cleanupImportantFlags<T>(value: T): T;
export function cleanupImportantFlags(value: unknown): unknown {
  if (typeof value !== 'string') {
    return value;
  }
  return value.replace(IMPORTANT_SUFFIX_RE, '').trim();
}
