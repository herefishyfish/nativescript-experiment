/** Finds the matching `)` for the `(` at `openIndex`, respecting quotes and nested parens. */
export function findMatchingParen(input: string, openIndex: number): number {
  let depth = 1;
  let quote: number | null = null;
  for (let i = openIndex + 1; i < input.length; i++) {
    const ch = input.charCodeAt(i);
    if (quote !== null) {
      if (ch === 92) {
        i++;
        continue;
      }
      if (ch === quote) quote = null;
      continue;
    }
    if (ch === 34 || ch === 39) quote = ch;
    else if (ch === 40) depth++;
    else if (ch === 41) {
      depth--;
      if (depth === 0) return i;
    }
  }
  return -1;
}

/** Finds the matching `}` for the `{` at `openBraceIdx`, respecting quotes and nested braces. */
export function findMatchingBraceHost(input: string, openBraceIdx: number): number {
  let depth = 0;
  let quote: number | null = null;
  for (let i = openBraceIdx; i < input.length; i++) {
    const ch = input.charCodeAt(i);
    if (quote !== null) {
      if (ch === 92) {
        i++;
        continue;
      }
      if (ch === quote) quote = null;
      continue;
    }
    if (ch === 34 || ch === 39) quote = ch;
    else if (ch === 123) depth++;
    else if (ch === 125) {
      depth--;
      if (depth === 0) return i;
    }
  }
  return -1;
}

/** Splits `input` at the first top-level comma (depth 0, outside quotes). */
export function splitTopLevelComma(input: string): [string, string | null] {
  let parenDepth = 0;
  let quote: number | null = null;
  for (let i = 0; i < input.length; i++) {
    const ch = input.charCodeAt(i);
    if (quote !== null) {
      if (ch === 92) {
        i++;
        continue;
      }
      if (ch === quote) quote = null;
      continue;
    }
    if (ch === 34 || ch === 39) quote = ch;
    else if (ch === 40) parenDepth++;
    else if (ch === 41 && parenDepth > 0) parenDepth--;
    else if (ch === 44 && parenDepth === 0) {
      return [input.slice(0, i), input.slice(i + 1)];
    }
  }
  return [input, null];
}

/** Splits `input` at all top-level commas (depth 0, outside quotes/brackets). */
export function splitTopLevelCommas(input: string): string[] {
  const out: string[] = [];
  let start = 0;
  let parenDepth = 0;
  let bracketDepth = 0;
  let quote: number | null = null;

  for (let i = 0; i < input.length; i++) {
    const ch = input.charCodeAt(i);
    if (quote !== null) {
      if (ch === 92) {
        i++;
        continue;
      }
      if (ch === quote) quote = null;
      continue;
    }
    if (ch === 34 || ch === 39) quote = ch;
    else if (ch === 40) parenDepth++;
    else if (ch === 41 && parenDepth > 0) parenDepth--;
    else if (ch === 91) bracketDepth++;
    else if (ch === 93 && bracketDepth > 0) bracketDepth--;
    else if (ch === 44 && parenDepth === 0 && bracketDepth === 0) {
      out.push(input.slice(start, i));
      start = i + 1;
    }
  }
  out.push(input.slice(start));
  return out;
}

/** Splits a CSS declaration block into `[property, value]` pairs, respecting parens and quotes. */
export function splitDeclarations(bodyText: string): Array<[string, string]> {
  const result: Array<[string, string]> = [];
  let start = 0;
  let parenDepth = 0;
  let quote: number | null = null;

  const pushSlice = (end: number): void => {
    const decl = bodyText.slice(start, end);
    const colon = decl.indexOf(':');
    if (colon === -1) return;
    const prop = decl.slice(0, colon).trim();
    const val = decl.slice(colon + 1).trim();
    if (prop && val) result.push([prop, val]);
  };

  for (let i = 0; i < bodyText.length; i++) {
    const ch = bodyText.charCodeAt(i);
    if (quote !== null) {
      if (ch === 92) {
        i++;
        continue;
      }
      if (ch === quote) quote = null;
      continue;
    }
    if (ch === 34 || ch === 39) quote = ch;
    else if (ch === 40) parenDepth++;
    else if (ch === 41 && parenDepth > 0) parenDepth--;
    else if (ch === 59 && parenDepth === 0) {
      pushSlice(i);
      start = i + 1;
    }
  }
  if (start < bodyText.length) pushSlice(bodyText.length);
  return result;
}

export function resolveCssVarsWithGlobal(
  rawValue: string,
  globalVariables: ReadonlyMap<string, string>,
  localVars?: ReadonlyMap<string, string>,
  extraVars?: ReadonlyMap<string, string>,
): string {
  if (!rawValue.includes('var(')) return rawValue;
  let current = rawValue;

  for (let depth = 0; depth < 8 && current.includes('var('); depth++) {
    let out = '';
    let cursor = 0;
    let changed = false;

    while (cursor < current.length) {
      const idx = current.indexOf('var(', cursor);
      if (idx === -1) {
        out += current.slice(cursor);
        break;
      }
      const closeIdx = findMatchingParen(current, idx + 3);
      if (closeIdx === -1) {
        out += current.slice(cursor);
        break;
      }
      out += current.slice(cursor, idx);
      const inner = current.slice(idx + 4, closeIdx);
      const [varNameRaw, fallbackRaw] = splitTopLevelComma(inner);
      const varName = varNameRaw.trim();
      const resolved =
        extraVars?.get(varName) ?? localVars?.get(varName) ?? globalVariables.get(varName);
      if (resolved !== undefined) out += resolved;
      else if (fallbackRaw !== null) out += fallbackRaw.trim();
      changed = true;
      cursor = closeIdx + 1;
    }

    current = out;
    if (!changed) break;
  }

  return current.trim();
}
