/**
 * CSS Custom Properties (`--foo`) and `var()` resolution.
 */

import { findClosingParenthesis } from './scanner.js';

const CSS_VAR_NAME_RE = /^--[A-Za-z0-9_-]+$/;
const UNRESOLVED_VAR_SENTINEL = '\u0000';

export function isCssVariable(property: string): boolean {
  return CSS_VAR_NAME_RE.test(property);
}

export function isCssVariableExpression(value: string): boolean {
  return typeof value === 'string' && value.includes('var(--');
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
