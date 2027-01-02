/**
 * Tokenizer for NativeScript XML binding expressions.
 *
 * Handles numbers (decimal, hex, binary, octal, scientific), single/double
 * quoted strings, nested template literals, regex literals (context-sensitive
 * vs division `/`), all JS keywords, identifiers, and operators.
 */

export type TokenKind =
  | 'number'
  | 'string'
  | 'regex'
  | 'templateNoSub'
  | 'templateHead'
  | 'templateMiddle'
  | 'templateTail'
  | 'identifier'
  | 'keyword'
  | 'punctuator'
  | 'eof';

export interface Token {
  readonly kind: TokenKind;
  readonly value: string;
  readonly start: number;
  readonly end: number;
  /** Parsed flags when kind === 'regex'. */
  readonly regexFlags?: string | undefined;
}

/** Complete set of JS reserved words & disallowed binding keywords. */
export const JS_KEYWORDS: ReadonlySet<string> = new Set<string>([
  'true',
  'false',
  'null',
  'undefined',
  'NaN',
  'Infinity',
  'this',
  'super',
  'let',
  'const',
  'var',
  'function',
  'class',
  'switch',
  'case',
  'default',
  'if',
  'else',
  'for',
  'while',
  'do',
  'break',
  'continue',
  'return',
  'throw',
  'try',
  'catch',
  'finally',
  'typeof',
  'void',
  'in',
  'instanceof',
  'new',
  'delete',
  'await',
  'yield',
  'async',
  'arguments',
  'eval',
  'with',
  'debugger',
  'import',
  'export',
  'extends',
  'static',
  'enum',
  'implements',
  'interface',
  'package',
  'private',
  'protected',
  'public',
]);

const REGEX_PRECEDING_KEYWORDS = new Set<string>([
  'typeof',
  'void',
  'in',
  'instanceof',
  'new',
  'return',
  'case',
  'throw',
  'delete',
  'await',
  'yield',
]);

const REGEX_PRECEDING_PUNCTUATORS = new Set<string>([
  '(',
  '[',
  '{',
  ',',
  ':',
  ';',
  '?',
  '!',
  '~',
  '+',
  '-',
  '*',
  '/',
  '%',
  '**',
  '<<',
  '>>',
  '>>>',
  '<',
  '<=',
  '>',
  '>=',
  '==',
  '!=',
  '===',
  '!==',
  '&',
  '^',
  '|',
  '&&',
  '||',
  '??',
  '...',
]);

const THREE_CHAR_OPS = new Set<string>(['===', '!==', '>>>', '...']);
const TWO_CHAR_OPS = new Set<string>([
  '?.',
  '??',
  '||',
  '&&',
  '==',
  '!=',
  '<=',
  '>=',
  '**',
  '<<',
  '>>',
  '=>',
  '++',
  '--',
  '+=',
  '-=',
  '*=',
  '/=',
  '%=',
  '&=',
  '|=',
  '^=',
]);
const SINGLE_CHAR_OPS = new Set<string>([
  '(',
  ')',
  '[',
  ']',
  '{',
  '}',
  '.',
  ',',
  ':',
  ';',
  '?',
  '!',
  '~',
  '+',
  '-',
  '*',
  '/',
  '%',
  '<',
  '>',
  '&',
  '|',
  '^',
  '=',
]);

function isIdentStart(code: number): boolean {
  return (
    (code >= 65 && code <= 90) || // A-Z
    (code >= 97 && code <= 122) || // a-z
    code === 95 || // _
    code === 36 // $
  );
}

function isIdentPart(code: number): boolean {
  return isIdentStart(code) || (code >= 48 && code <= 57);
}

function isDigit(code: number): boolean {
  return code >= 48 && code <= 57;
}

function isHexDigit(code: number): boolean {
  return (
    (code >= 48 && code <= 57) ||
    (code >= 65 && code <= 70) ||
    (code >= 97 && code <= 102)
  );
}

function isWhitespace(code: number): boolean {
  return code === 32 || code === 9 || code === 10 || code === 13 || code === 12 || code === 160;
}

function readEscapeSequence(src: string, start: number): { value: string; next: number } {
  if (start >= src.length) {
    throw new SyntaxError('Unterminated escape sequence in binding expression');
  }
  const ch = src[start]!;
  switch (ch) {
    case 'n':
      return { value: '\n', next: start + 1 };
    case 'r':
      return { value: '\r', next: start + 1 };
    case 't':
      return { value: '\t', next: start + 1 };
    case 'b':
      return { value: '\b', next: start + 1 };
    case 'f':
      return { value: '\f', next: start + 1 };
    case 'v':
      return { value: '\v', next: start + 1 };
    case '0':
      return { value: '\0', next: start + 1 };
    case '\\':
    case "'":
    case '"':
    case '`':
    case '$':
      return { value: ch, next: start + 1 };
    case 'x': {
      const hex = src.slice(start + 1, start + 3);
      if (!/^[0-9a-fA-F]{2}$/.test(hex)) {
        throw new SyntaxError(`Invalid hex escape \\x${hex}`);
      }
      return { value: String.fromCharCode(Number.parseInt(hex, 16)), next: start + 3 };
    }
    case 'u': {
      if (src[start + 1] === '{') {
        const close = src.indexOf('}', start + 2);
        if (close === -1) {
          throw new SyntaxError('Unterminated unicode code point escape');
        }
        const hex = src.slice(start + 2, close);
        if (!/^[0-9a-fA-F]+$/.test(hex)) {
          throw new SyntaxError(`Invalid unicode escape \\u{${hex}}`);
        }
        return { value: String.fromCodePoint(Number.parseInt(hex, 16)), next: close + 1 };
      }
      const hex = src.slice(start + 1, start + 5);
      if (!/^[0-9a-fA-F]{4}$/.test(hex)) {
        throw new SyntaxError(`Invalid unicode escape \\u${hex}`);
      }
      return { value: String.fromCharCode(Number.parseInt(hex, 16)), next: start + 5 };
    }
    default:
      return { value: ch, next: start + 1 };
  }
}

function canStartRegex(prev: Token | null): boolean {
  if (!prev) {
    return true;
  }
  if (prev.kind === 'templateHead' || prev.kind === 'templateMiddle') {
    return true;
  }
  if (prev.kind === 'keyword') {
    return REGEX_PRECEDING_KEYWORDS.has(prev.value);
  }
  if (prev.kind === 'punctuator') {
    return REGEX_PRECEDING_PUNCTUATORS.has(prev.value);
  }
  return false;
}

export function tokenizeExpression(source: string): Token[] {
  const tokens: Token[] = [];
  const len = source.length;
  let pos = 0;

  // Stack of brace depths for active template literal `${ ... }` interpolations.
  const templateBraceStack: number[] = [];

  const readTemplateChunk = (isHead: boolean, tokenStart: number): Token => {
    let value = '';
    while (pos < len) {
      const ch = source[pos]!;
      if (ch === '`') {
        pos++;
        return {
          kind: isHead ? 'templateNoSub' : 'templateTail',
          value,
          start: tokenStart,
          end: pos,
        };
      }
      if (ch === '$' && source[pos + 1] === '{') {
        pos += 2;
        templateBraceStack.push(0);
        return {
          kind: isHead ? 'templateHead' : 'templateMiddle',
          value,
          start: tokenStart,
          end: pos,
        };
      }
      if (ch === '\\') {
        const esc = readEscapeSequence(source, pos + 1);
        value += esc.value;
        pos = esc.next;
        continue;
      }
      value += ch;
      pos++;
    }
    throw new SyntaxError('Unterminated template literal in binding expression');
  };

  while (pos < len) {
    const code = source.charCodeAt(pos);

    if (isWhitespace(code)) {
      pos++;
      continue;
    }

    // Comments
    if (code === 47 /* / */ && source.charCodeAt(pos + 1) === 47 /* / */) {
      pos += 2;
      while (pos < len && source.charCodeAt(pos) !== 10 && source.charCodeAt(pos) !== 13) {
        pos++;
      }
      continue;
    }
    if (code === 47 /* / */ && source.charCodeAt(pos + 1) === 42 /* * */) {
      pos += 2;
      const close = source.indexOf('*/', pos);
      if (close === -1) {
        throw new SyntaxError('Unterminated block comment in binding expression');
      }
      pos = close + 2;
      continue;
    }

    // Closing brace may resume a template literal chunk
    if (code === 125 /* } */ && templateBraceStack.length > 0) {
      const top = templateBraceStack[templateBraceStack.length - 1]!;
      if (top === 0) {
        templateBraceStack.pop();
        const start = pos;
        pos++;
        tokens.push(readTemplateChunk(false, start));
        continue;
      }
      templateBraceStack[templateBraceStack.length - 1] = top - 1;
      tokens.push({ kind: 'punctuator', value: '}', start: pos, end: pos + 1 });
      pos++;
      continue;
    }

    if (code === 123 /* { */ && templateBraceStack.length > 0) {
      templateBraceStack[templateBraceStack.length - 1] =
        templateBraceStack[templateBraceStack.length - 1]! + 1;
      tokens.push({ kind: 'punctuator', value: '{', start: pos, end: pos + 1 });
      pos++;
      continue;
    }

    // Template literal start
    if (code === 96 /* ` */) {
      const start = pos;
      pos++;
      tokens.push(readTemplateChunk(true, start));
      continue;
    }

    // String literal
    if (code === 39 /* ' */ || code === 34 /* " */) {
      const quote = source[pos]!;
      const start = pos;
      pos++;
      let value = '';
      let closed = false;
      while (pos < len) {
        const ch = source[pos]!;
        if (ch === quote) {
          pos++;
          closed = true;
          break;
        }
        if (ch === '\\') {
          const esc = readEscapeSequence(source, pos + 1);
          value += esc.value;
          pos = esc.next;
          continue;
        }
        value += ch;
        pos++;
      }
      if (!closed) {
        throw new SyntaxError('Unterminated string literal in binding expression');
      }
      tokens.push({ kind: 'string', value, start, end: pos });
      continue;
    }

    // Regex literal vs division operator
    if (code === 47 /* / */ && canStartRegex(tokens.length > 0 ? tokens[tokens.length - 1]! : null)) {
      const start = pos;
      pos++;
      let pattern = '';
      let inCharClass = false;
      let closed = false;
      while (pos < len) {
        const ch = source[pos]!;
        if (ch === '\\') {
          if (pos + 1 >= len) {
            throw new SyntaxError('Unterminated regex escape in binding expression');
          }
          pattern += ch + source[pos + 1]!;
          pos += 2;
          continue;
        }
        if (ch === '[' && !inCharClass) {
          inCharClass = true;
          pattern += ch;
          pos++;
          continue;
        }
        if (ch === ']' && inCharClass) {
          inCharClass = false;
          pattern += ch;
          pos++;
          continue;
        }
        if (ch === '/' && !inCharClass) {
          pos++;
          closed = true;
          break;
        }
        if (ch === '\n' || ch === '\r') {
          break;
        }
        pattern += ch;
        pos++;
      }
      if (!closed) {
        throw new SyntaxError('Unterminated regex literal in binding expression');
      }
      let flags = '';
      while (pos < len && isIdentStart(source.charCodeAt(pos))) {
        flags += source[pos]!;
        pos++;
      }
      tokens.push({ kind: 'regex', value: pattern, regexFlags: flags, start, end: pos });
      continue;
    }

    // Number literal
    if (isDigit(code) || (code === 46 /* . */ && pos + 1 < len && isDigit(source.charCodeAt(pos + 1)))) {
      const start = pos;
      if (code === 48 /* 0 */ && pos + 1 < len) {
        const nextCh = source[pos + 1]!;
        if (nextCh === 'x' || nextCh === 'X') {
          pos += 2;
          while (pos < len && isHexDigit(source.charCodeAt(pos))) pos++;
          tokens.push({ kind: 'number', value: source.slice(start, pos), start, end: pos });
          continue;
        }
        if (nextCh === 'b' || nextCh === 'B') {
          pos += 2;
          while (pos < len && (source[pos] === '0' || source[pos] === '1')) pos++;
          tokens.push({ kind: 'number', value: source.slice(start, pos), start, end: pos });
          continue;
        }
        if (nextCh === 'o' || nextCh === 'O') {
          pos += 2;
          while (pos < len && source.charCodeAt(pos) >= 48 && source.charCodeAt(pos) <= 55) pos++;
          tokens.push({ kind: 'number', value: source.slice(start, pos), start, end: pos });
          continue;
        }
      }
      while (pos < len && isDigit(source.charCodeAt(pos))) pos++;
      if (pos < len && source.charCodeAt(pos) === 46 /* . */) {
        pos++;
        while (pos < len && isDigit(source.charCodeAt(pos))) pos++;
      }
      if (pos < len && (source[pos] === 'e' || source[pos] === 'E')) {
        const expPos = pos;
        pos++;
        if (pos < len && (source[pos] === '+' || source[pos] === '-')) pos++;
        if (pos < len && isDigit(source.charCodeAt(pos))) {
          while (pos < len && isDigit(source.charCodeAt(pos))) pos++;
        } else {
          pos = expPos;
        }
      }
      tokens.push({ kind: 'number', value: source.slice(start, pos), start, end: pos });
      continue;
    }

    // Identifier or Keyword
    if (isIdentStart(code)) {
      const start = pos;
      pos++;
      while (pos < len && isIdentPart(source.charCodeAt(pos))) pos++;
      const word = source.slice(start, pos);
      const kind: TokenKind = JS_KEYWORDS.has(word) ? 'keyword' : 'identifier';
      tokens.push({ kind, value: word, start, end: pos });
      continue;
    }

    // Punctuators / Operators (longest match first)
    const three = source.slice(pos, pos + 3);
    if (THREE_CHAR_OPS.has(three)) {
      tokens.push({ kind: 'punctuator', value: three, start: pos, end: pos + 3 });
      pos += 3;
      continue;
    }
    const two = source.slice(pos, pos + 2);
    if (TWO_CHAR_OPS.has(two)) {
      // Avoid mis-lexing `?.5` (ternary `?` followed by `.5`) as optional chaining `?.`
      if (two === '?.' && pos + 2 < len && isDigit(source.charCodeAt(pos + 2))) {
        tokens.push({ kind: 'punctuator', value: '?', start: pos, end: pos + 1 });
        pos += 1;
        continue;
      }
      tokens.push({ kind: 'punctuator', value: two, start: pos, end: pos + 2 });
      pos += 2;
      continue;
    }
    const one = source[pos]!;
    if (SINGLE_CHAR_OPS.has(one)) {
      tokens.push({ kind: 'punctuator', value: one, start: pos, end: pos + 1 });
      pos += 1;
      continue;
    }

    throw new SyntaxError(`Unexpected character "${one}" at position ${pos} in binding expression`);
  }

  tokens.push({ kind: 'eof', value: '', start: len, end: len });
  return tokens;
}
