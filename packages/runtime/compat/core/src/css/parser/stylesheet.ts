/**
 * CSS stylesheet, declaration, `@keyframes`, `@import`, and `@layer` AST parser.
 */

import {
  IMPORTANT_SUFFIX_RE,
  findClosingParenthesis,
  findMatchingBrace,
  splitTopLevel,
  stripCssComments,
} from './scanner.js';
import type {
  CssDeclaration,
  CssKeyframeStop,
  CssRule,
  CssStylesheet,
  ParsedLayerImport,
} from './types.js';

const LAYER_IDENT_SEGMENT_RE = /^(?:--|-?[a-zA-Z_\u00A0-\uFFFF])[a-zA-Z0-9_\-\u00A0-\uFFFF]*$/;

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
