/**
 * CSS selector parser, identifier unescaping, type normalization, and `An+B` parser.
 */

import { findClosingParenthesis, splitTopLevel } from '../parser.js';
import {
  addSpecificity,
  computeCompoundSpecificity,
  specificityToNumber,
} from './specificity.js';
import type {
  AttributeOperator,
  AttributeSelectorPart,
  CombinatorType,
  CompoundSelector,
  ParsedSelector,
  SpecificityTuple,
} from './types.js';

/**
 * Unescape CSS escape sequences inside an identifier (e.g. `test-1\/2` -> `test-1/2`,
 * `\61 f` -> `af`, `\1F642` -> `🙂`).
 */
export function unescapeCssIdent(raw: string): string {
  if (!raw.includes('\\')) {
    return raw;
  }

  let out = '';
  let i = 0;
  const len = raw.length;

  while (i < len) {
    const ch = raw[i]!;
    if (ch !== '\\' || i + 1 >= len) {
      out += ch;
      i++;
      continue;
    }

    i++; // skip '\'
    let hex = '';
    while (i < len && hex.length < 6 && /[0-9a-fA-F]/.test(raw[i]!)) {
      hex += raw[i]!;
      i++;
    }

    if (hex.length > 0) {
      // CSS spec: a single whitespace character after a hex escape is consumed as a delimiter
      if (i < len && /[ \t\r\n\f]/.test(raw[i]!)) {
        if (raw[i] === '\r' && raw[i + 1] === '\n') {
          i += 2;
        } else {
          i++;
        }
      }
      const codePoint = Number.parseInt(hex, 16);
      if (codePoint > 0 && codePoint <= 0x10ffff) {
        out += String.fromCodePoint(codePoint);
      } else {
        out += '\uFFFD';
      }
    } else {
      out += raw[i]!;
      i++;
    }
  }

  return out;
}

/**
 * Normalize CSS type selector / node `cssType` names matching `@nativescript/core`
 * hyphen-stripping semantics (e.g. `dp-virtual-list`, `dpvirtual-list`, `DpVirtualList`,
 * and `stack-layout` / `StackLayout` all normalize to the same canonical key).
 */
export function normalizeCssType(raw: string): string {
  const lower = raw.toLowerCase();
  return lower.indexOf('-') === -1 ? lower : lower.replace(/-/g, '');
}

export function parseNthExpression(raw: string): { a: number; b: number } | null {
  const s = raw.replace(/\s+/g, '').toLowerCase();
  if (!s) return null;
  if (s === 'odd') return { a: 2, b: 1 };
  if (s === 'even') return { a: 2, b: 0 };
  if (/^[+-]?\d+$/.test(s)) {
    return { a: 0, b: Number.parseInt(s, 10) };
  }
  const m = /^([+-]?\d*)n([+-]\d+)?$/.exec(s);
  if (!m) return null;
  const aStr = m[1]!;
  const a = aStr === '' || aStr === '+' ? 1 : aStr === '-' ? -1 : Number.parseInt(aStr, 10);
  const b = m[2] ? Number.parseInt(m[2], 10) : 0;
  if (!Number.isFinite(a) || !Number.isFinite(b)) return null;
  return { a, b };
}

function readIdent(input: string, start: number): { value: string; next: number } {
  let i = start;
  const len = input.length;

  while (i < len) {
    const ch = input[i]!;
    if (ch === '\\' && i + 1 < len) {
      i++;
      let hexCount = 0;
      while (i < len && hexCount < 6 && /[0-9a-fA-F]/.test(input[i]!)) {
        i++;
        hexCount++;
      }
      if (hexCount > 0) {
        if (i < len && /[ \t\r\n\f]/.test(input[i]!)) {
          if (input[i] === '\r' && input[i + 1] === '\n') {
            i += 2;
          } else {
            i++;
          }
        }
      } else {
        i++;
      }
      continue;
    }

    // Stop at selector delimiters
    if (/[\s.#:\[\]>+~,*()]/.test(ch)) {
      break;
    }
    i++;
  }

  return { value: unescapeCssIdent(input.slice(start, i)), next: i };
}

function parseAttributePart(
  input: string,
  openBracketIdx: number,
): { part: AttributeSelectorPart; next: number } | null {
  let i = openBracketIdx + 1;
  const len = input.length;

  while (i < len && /\s/.test(input[i]!)) i++;
  const nameStart = i;
  while (i < len && !/[\s\]=~|^$*]/.test(input[i]!)) {
    if (input[i] === '\\' && i + 1 < len) {
      i += 2;
      continue;
    }
    i++;
  }
  const name = unescapeCssIdent(input.slice(nameStart, i));
  if (!name) {
    return null;
  }

  while (i < len && /\s/.test(input[i]!)) i++;
  if (i >= len) {
    return null;
  }

  if (input[i] === ']') {
    return {
      part: { name, operator: '' },
      next: i + 1,
    };
  }

  let operator: AttributeOperator = '';
  const ch = input[i]!;
  if (ch === '=') {
    operator = '=';
    i++;
  } else if ((ch === '~' || ch === '|' || ch === '^' || ch === '$' || ch === '*') && input[i + 1] === '=') {
    operator = `${ch}=` as AttributeOperator;
    i += 2;
  } else {
    return null;
  }

  while (i < len && /\s/.test(input[i]!)) i++;
  if (i >= len) {
    return null;
  }

  let value = '';
  if (input[i] === '"' || input[i] === "'") {
    const quote = input[i]!;
    i++;
    const valStart = i;
    while (i < len && input[i] !== quote) {
      if (input[i] === '\\' && i + 1 < len) {
        i += 2;
        continue;
      }
      i++;
    }
    value = unescapeCssIdent(input.slice(valStart, i));
    if (i < len && input[i] === quote) {
      i++;
    }
  } else {
    const valStart = i;
    while (i < len && !/[\s\]]/.test(input[i]!)) {
      if (input[i] === '\\' && i + 1 < len) {
        i += 2;
        continue;
      }
      i++;
    }
    value = unescapeCssIdent(input.slice(valStart, i));
  }

  while (i < len && /\s/.test(input[i]!)) i++;

  let caseInsensitive = false;
  if (i < len && (input[i] === 'i' || input[i] === 'I')) {
    caseInsensitive = true;
    i++;
    while (i < len && /\s/.test(input[i]!)) i++;
  } else if (i < len && (input[i] === 's' || input[i] === 'S')) {
    i++;
    while (i < len && /\s/.test(input[i]!)) i++;
  }

  if (i >= len || input[i] !== ']') {
    return null;
  }

  return {
    part: { name, operator, value, caseInsensitive },
    next: i + 1,
  };
}

function isCompoundDynamic(compound: CompoundSelector): boolean {
  if (compound.attributes.length > 0) {
    return true;
  }
  for (const pseudo of compound.pseudoClasses) {
    if (pseudo.kind === 'simple' || pseudo.kind === 'nth-child' || pseudo.kind === 'nth-last-child') {
      return true;
    }
    if (pseudo.selectors.some((s) => s.dynamic)) {
      return true;
    }
  }
  return false;
}

/** Parse a single complex CSS selector (no top-level commas). Returns `null` if invalid. */
export function parseSelector(rawSelector: string): ParsedSelector | null {
  const raw = rawSelector.trim();
  if (!raw) {
    return null;
  }

  const compounds: CompoundSelector[] = [];
  const combinators: CombinatorType[] = [];
  let i = 0;
  const len = raw.length;

  while (i < len) {
    const compound: CompoundSelector = {
      universal: false,
      classes: [],
      attributes: [],
      pseudoClasses: [],
    };

    let matchedPart = false;

    while (i < len) {
      const ch = raw[i]!;

      // Combinator or whitespace terminates current compound selector
      if (/\s/.test(ch) || ch === '>' || ch === '+' || ch === '~') {
        break;
      }

      if (ch === '*') {
        compound.universal = true;
        matchedPart = true;
        i++;
        continue;
      }

      if (ch === '.') {
        i++;
        const ident = readIdent(raw, i);
        if (!ident.value) {
          return null;
        }
        compound.classes.push(ident.value);
        matchedPart = true;
        i = ident.next;
        continue;
      }

      if (ch === '#') {
        i++;
        const ident = readIdent(raw, i);
        if (!ident.value) {
          return null;
        }
        compound.id = ident.value;
        matchedPart = true;
        i = ident.next;
        continue;
      }

      if (ch === '[') {
        const attrRes = parseAttributePart(raw, i);
        if (!attrRes) {
          return null;
        }
        compound.attributes.push(attrRes.part);
        matchedPart = true;
        i = attrRes.next;
        continue;
      }

      if (ch === ':') {
        i++;
        let isDoubleColon = false;
        if (i < len && raw[i] === ':') {
          isDoubleColon = true;
          i++;
        }
        const ident = readIdent(raw, i);
        if (!ident.value) {
          return null;
        }
        const pseudoName = ident.value.toLowerCase();
        i = ident.next;

        if (i < len && raw[i] === '(') {
          const closeParen = findClosingParenthesis(raw, i);
          if (closeParen === -1) {
            return null;
          }
          const innerStr = raw.slice(i + 1, closeParen).trim();
          i = closeParen + 1;

          if (pseudoName === 'not') {
            // W3C Selectors Level 4: `:not()` takes an unforgiving selector list
            const rawItems = splitTopLevel(innerStr, ',');
            const innerList: ParsedSelector[] = [];
            for (const item of rawItems) {
              const parsed = parseSelector(item);
              if (!parsed) {
                return null;
              }
              innerList.push(parsed);
            }
            if (innerList.length === 0) {
              return null;
            }
            compound.pseudoClasses.push({
              kind: 'not',
              selectors: innerList,
            });
          } else if (pseudoName === 'is' || pseudoName === 'where') {
            // W3C Selectors Level 4: `:is()` and `:where()` take a forgiving selector list
            const innerList = parseSelectorList(innerStr);
            compound.pseudoClasses.push({
              kind: pseudoName,
              selectors: innerList,
            });
          } else if (pseudoName === 'nth-child' || pseudoName === 'nth-last-child') {
            const nth = parseNthExpression(innerStr);
            if (!nth) {
              return null;
            }
            compound.pseudoClasses.push({
              kind: pseudoName,
              a: nth.a,
              b: nth.b,
            });
          } else {
            // Preserve unknown functional pseudo-class as simple name
            compound.pseudoClasses.push({ kind: 'simple', name: `${pseudoName}(${innerStr})` });
          }
        } else if (
          isDoubleColon ||
          pseudoName === 'before' ||
          pseudoName === 'after'
        ) {
          compound.pseudoElement = pseudoName;
        } else {
          compound.pseudoClasses.push({ kind: 'simple', name: pseudoName });
        }
        matchedPart = true;
        continue;
      }

      // Type selector (e.g. `Label`, `Button`, `StackLayout`)
      const ident = readIdent(raw, i);
      if (!ident.value) {
        return null;
      }
      compound.type = normalizeCssType(ident.value);
      matchedPart = true;
      i = ident.next;
    }

    if (!matchedPart) {
      return null;
    }

    compounds.push(compound);

    // Check for combinator before next compound
    let sawWhitespace = false;
    while (i < len && /\s/.test(raw[i]!)) {
      sawWhitespace = true;
      i++;
    }
    if (i >= len) {
      break;
    }

    const nextCh = raw[i]!;
    if (nextCh === '>' || nextCh === '+' || nextCh === '~') {
      combinators.push(nextCh);
      i++;
      while (i < len && /\s/.test(raw[i]!)) {
        i++;
      }
      if (i >= len) {
        // Trailing combinator is invalid
        return null;
      }
    } else if (sawWhitespace) {
      combinators.push(' ');
    } else {
      return null;
    }
  }

  if (compounds.length === 0) {
    return null;
  }

  let totalSpec: SpecificityTuple = [0, 0, 0];
  let dynamic = false;
  for (const compound of compounds) {
    totalSpec = addSpecificity(totalSpec, computeCompoundSpecificity(compound));
    if (isCompoundDynamic(compound)) {
      dynamic = true;
    }
  }

  const subjectPseudoElement = compounds[compounds.length - 1]?.pseudoElement;

  return {
    raw,
    compounds,
    combinators,
    specificityTuple: totalSpec,
    specificity: specificityToNumber(totalSpec),
    dynamic,
    ...(subjectPseudoElement !== undefined ? { pseudoElement: subjectPseudoElement } : {}),
  };
}

/** Parse a comma-separated CSS selector list (e.g. `Button, Label.primary`). */
export function parseSelectorList(selectorList: string): ParsedSelector[] {
  const parts = splitTopLevel(selectorList, ',');
  const results: ParsedSelector[] = [];
  for (const part of parts) {
    const parsed = parseSelector(part);
    if (parsed) {
      results.push(parsed);
    }
  }
  return results;
}

/** Calculate CSS specificity `[ids, classes/attrs/pseudos, types]` for a selector string or parsed selector. */
export function calculateSpecificity(selector: string | ParsedSelector): SpecificityTuple {
  if (typeof selector !== 'string') {
    return selector.specificityTuple;
  }
  const parsed = parseSelector(selector);
  return parsed ? parsed.specificityTuple : [0, 0, 0];
}
