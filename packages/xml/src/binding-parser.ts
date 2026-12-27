/**
 * Zero-`eval` expression tokenizer and recursive-descent parser for `@ns-experiment/xml`.
 */

type TokenKind =
  | 'number'
  | 'string'
  | 'boolean'
  | 'null'
  | 'undefined'
  | 'ident'
  | 'dot'
  | 'lparen'
  | 'rparen'
  | 'lbracket'
  | 'rbracket'
  | 'comma'
  | 'question'
  | 'colon'
  | 'pipe'
  | 'op'
  | 'eof';

interface Token {
  readonly kind: TokenKind;
  readonly value: string;
  readonly numValue?: number;
  readonly boolValue?: boolean;
}

export type ExprNode =
  | { readonly kind: 'literal'; readonly value: string | number | boolean | null | undefined }
  | { readonly kind: 'ident'; readonly name: string }
  | { readonly kind: 'member'; readonly object: ExprNode; readonly property: string }
  | { readonly kind: 'index'; readonly object: ExprNode; readonly index: ExprNode }
  | { readonly kind: 'call'; readonly callee: ExprNode; readonly args: readonly ExprNode[] }
  | { readonly kind: 'unary'; readonly op: '!' | '-' | '+'; readonly operand: ExprNode }
  | { readonly kind: 'binary'; readonly op: string; readonly left: ExprNode; readonly right: ExprNode }
  | {
      readonly kind: 'ternary';
      readonly cond: ExprNode;
      readonly consequent: ExprNode;
      readonly alternate: ExprNode;
    }
  | {
      readonly kind: 'pipe';
      readonly input: ExprNode;
      readonly name: string;
      readonly args: readonly ExprNode[];
    };

const AST_CACHE_LIMIT = 4096;
const exprAstCache = new Map<string, ExprNode>();

function tokenizeExpression(input: string): Token[] {
  const tokens: Token[] = [];
  const len = input.length;
  let i = 0;

  while (i < len) {
    const ch = input.charCodeAt(i);
    if (ch === 32 || ch === 9 || ch === 10 || ch === 13) {
      i++;
      continue;
    }

    if (ch === 46 /* . */) {
      const next = input.charCodeAt(i + 1);
      if (next >= 48 && next <= 57) {
        let end = i + 1;
        while (end < len && /[0-9eE+\-.]/.test(input[end]!)) end++;
        const raw = input.slice(i, end);
        const num = Number(raw);
        if (!Number.isFinite(num)) throw new SyntaxError(`Invalid number "${raw}"`);
        tokens.push({ kind: 'number', value: raw, numValue: num });
        i = end;
        continue;
      }
      tokens.push({ kind: 'dot', value: '.' });
      i++;
      continue;
    }
    if (ch === 40) {
      tokens.push({ kind: 'lparen', value: '(' });
      i++;
      continue;
    }
    if (ch === 41) {
      tokens.push({ kind: 'rparen', value: ')' });
      i++;
      continue;
    }
    if (ch === 91) {
      tokens.push({ kind: 'lbracket', value: '[' });
      i++;
      continue;
    }
    if (ch === 93) {
      tokens.push({ kind: 'rbracket', value: ']' });
      i++;
      continue;
    }
    if (ch === 44) {
      tokens.push({ kind: 'comma', value: ',' });
      i++;
      continue;
    }
    if (ch === 58) {
      tokens.push({ kind: 'colon', value: ':' });
      i++;
      continue;
    }

    if (ch === 63) {
      if (input.charCodeAt(i + 1) === 63) {
        tokens.push({ kind: 'op', value: '??' });
        i += 2;
      } else {
        tokens.push({ kind: 'question', value: '?' });
        i++;
      }
      continue;
    }

    if (ch === 124) {
      if (input.charCodeAt(i + 1) === 124) {
        tokens.push({ kind: 'op', value: '||' });
        i += 2;
      } else {
        tokens.push({ kind: 'pipe', value: '|' });
        i++;
      }
      continue;
    }

    if (ch === 38 && input.charCodeAt(i + 1) === 38) {
      tokens.push({ kind: 'op', value: '&&' });
      i += 2;
      continue;
    }

    if (ch === 61 /* = */ || ch === 33 /* ! */) {
      if (input.charCodeAt(i + 1) === 61) {
        if (input.charCodeAt(i + 2) === 61) {
          tokens.push({ kind: 'op', value: input.slice(i, i + 3) });
          i += 3;
        } else {
          tokens.push({ kind: 'op', value: input.slice(i, i + 2) });
          i += 2;
        }
        continue;
      }
      if (ch === 33) {
        tokens.push({ kind: 'op', value: '!' });
        i++;
        continue;
      }
      throw new SyntaxError(`Unexpected "=" in expression "${input}"`);
    }

    if (ch === 60 /* < */ || ch === 62 /* > */) {
      if (input.charCodeAt(i + 1) === 61) {
        tokens.push({ kind: 'op', value: input.slice(i, i + 2) });
        i += 2;
      } else {
        tokens.push({ kind: 'op', value: input[i]! });
        i++;
      }
      continue;
    }

    if (ch === 43 || ch === 45 || ch === 42 || ch === 47 || ch === 37) {
      tokens.push({ kind: 'op', value: input[i]! });
      i++;
      continue;
    }

    if (ch === 34 /* " */ || ch === 39 /* ' */) {
      const quote = ch;
      i++;
      let str = '';
      let closed = false;
      while (i < len) {
        const c = input.charCodeAt(i);
        if (c === 92 /* \ */) {
          i++;
          if (i >= len) break;
          const esc = input[i]!;
          str += esc === 'n' ? '\n' : esc === 'r' ? '\r' : esc === 't' ? '\t' : esc;
          i++;
          continue;
        }
        if (c === quote) {
          closed = true;
          i++;
          break;
        }
        str += input[i]!;
        i++;
      }
      if (!closed) {
        throw new SyntaxError(`Unterminated string literal in expression "${input}"`);
      }
      tokens.push({ kind: 'string', value: str });
      continue;
    }

    if (ch >= 48 && ch <= 57) {
      let end = i + 1;
      while (end < len) {
        const c = input.charCodeAt(end);
        const isDigit = c >= 48 && c <= 57;
        const isExp = c === 101 || c === 69;
        const isExpSign =
          (c === 43 || c === 45) &&
          (input.charCodeAt(end - 1) === 101 || input.charCodeAt(end - 1) === 69);
        const isDot =
          c === 46 && input.charCodeAt(end + 1) >= 48 && input.charCodeAt(end + 1) <= 57;
        if (isDigit || isExp || isExpSign || isDot) {
          end++;
        } else {
          break;
        }
      }
      const raw = input.slice(i, end);
      const num = Number(raw);
      if (!Number.isFinite(num)) {
        throw new SyntaxError(`Invalid numeric literal "${raw}"`);
      }
      tokens.push({ kind: 'number', value: raw, numValue: num });
      i = end;
      continue;
    }

    if (
      (ch >= 65 && ch <= 90) ||
      (ch >= 97 && ch <= 122) ||
      ch === 95 ||
      ch === 36 /* $ */
    ) {
      let end = i + 1;
      while (end < len) {
        const c = input.charCodeAt(end);
        if (
          (c >= 65 && c <= 90) ||
          (c >= 97 && c <= 122) ||
          (c >= 48 && c <= 57) ||
          c === 95 ||
          c === 36
        ) {
          end++;
        } else {
          break;
        }
      }
      const word = input.slice(i, end);
      if (word === 'true') {
        tokens.push({ kind: 'boolean', value: word, boolValue: true });
      } else if (word === 'false') {
        tokens.push({ kind: 'boolean', value: word, boolValue: false });
      } else if (word === 'null') {
        tokens.push({ kind: 'null', value: word });
      } else if (word === 'undefined') {
        tokens.push({ kind: 'undefined', value: word });
      } else {
        tokens.push({ kind: 'ident', value: word });
      }
      i = end;
      continue;
    }

    throw new SyntaxError(`Unexpected character "${input[i]}" in expression "${input}"`);
  }

  tokens.push({ kind: 'eof', value: '' });
  return tokens;
}

class ExprParser {
  private readonly tokens: readonly Token[];
  private pos = 0;

  constructor(tokens: readonly Token[]) {
    this.tokens = tokens;
  }

  private peek(): Token {
    return this.tokens[this.pos] ?? { kind: 'eof', value: '' };
  }

  private consume(): Token {
    const tok = this.peek();
    this.pos++;
    return tok;
  }

  private matchOp(...ops: string[]): string | null {
    const tok = this.peek();
    if (tok.kind === 'op' && ops.includes(tok.value)) {
      this.pos++;
      return tok.value;
    }
    return null;
  }

  parse(): ExprNode {
    const node = this.parsePipe();
    if (this.peek().kind !== 'eof') {
      throw new SyntaxError(`Unexpected token "${this.peek().value}"`);
    }
    return node;
  }

  private parsePipe(): ExprNode {
    let expr = this.parseTernary();
    while (this.peek().kind === 'pipe') {
      this.consume();
      const nameTok = this.peek();
      if (nameTok.kind !== 'ident') {
        throw new SyntaxError(`Expected converter name after "|", got "${nameTok.value}"`);
      }
      this.consume();
      const args: ExprNode[] = [];
      if (this.peek().kind === 'lparen') {
        this.consume();
        if (this.peek().kind !== 'rparen') {
          args.push(this.parsePipe());
          while (this.peek().kind === 'comma') {
            this.consume();
            args.push(this.parsePipe());
          }
        }
        if (this.peek().kind !== 'rparen') {
          throw new SyntaxError('Expected ")" after converter arguments');
        }
        this.consume();
      }
      expr = { kind: 'pipe', input: expr, name: nameTok.value, args };
    }
    return expr;
  }

  private parseTernary(): ExprNode {
    const cond = this.parseNullish();
    if (this.peek().kind !== 'question') return cond;
    this.consume();
    const consequent = this.parseTernary();
    if (this.peek().kind !== 'colon') {
      throw new SyntaxError('Expected ":" in ternary expression');
    }
    this.consume();
    const alternate = this.parseTernary();
    return { kind: 'ternary', cond, consequent, alternate };
  }

  private parseNullish(): ExprNode {
    let left = this.parseOr();
    while (this.matchOp('??')) {
      left = { kind: 'binary', op: '??', left, right: this.parseOr() };
    }
    return left;
  }

  private parseOr(): ExprNode {
    let left = this.parseAnd();
    while (this.matchOp('||')) {
      left = { kind: 'binary', op: '||', left, right: this.parseAnd() };
    }
    return left;
  }

  private parseAnd(): ExprNode {
    let left = this.parseEquality();
    while (this.matchOp('&&')) {
      left = { kind: 'binary', op: '&&', left, right: this.parseEquality() };
    }
    return left;
  }

  private parseEquality(): ExprNode {
    let left = this.parseRelational();
    let op: string | null;
    while ((op = this.matchOp('===', '!==', '==', '!=')) !== null) {
      left = { kind: 'binary', op, left, right: this.parseRelational() };
    }
    return left;
  }

  private parseRelational(): ExprNode {
    let left = this.parseAdditive();
    let op: string | null;
    while ((op = this.matchOp('<', '<=', '>', '>=')) !== null) {
      left = { kind: 'binary', op, left, right: this.parseAdditive() };
    }
    return left;
  }

  private parseAdditive(): ExprNode {
    let left = this.parseMultiplicative();
    let op: string | null;
    while ((op = this.matchOp('+', '-')) !== null) {
      left = { kind: 'binary', op, left, right: this.parseMultiplicative() };
    }
    return left;
  }

  private parseMultiplicative(): ExprNode {
    let left = this.parseUnary();
    let op: string | null;
    while ((op = this.matchOp('*', '/', '%')) !== null) {
      left = { kind: 'binary', op, left, right: this.parseUnary() };
    }
    return left;
  }

  private parseUnary(): ExprNode {
    const op = this.matchOp('!', '-', '+');
    if (op === '!' || op === '-' || op === '+') {
      return { kind: 'unary', op, operand: this.parseUnary() };
    }
    return this.parsePostfix();
  }

  private parsePostfix(): ExprNode {
    let expr = this.parsePrimary();
    while (true) {
      const next = this.peek();
      if (next.kind === 'dot') {
        this.consume();
        const prop = this.peek();
        if (
          prop.kind !== 'ident' &&
          prop.kind !== 'boolean' &&
          prop.kind !== 'null' &&
          prop.kind !== 'undefined'
        ) {
          throw new SyntaxError(`Expected property name after ".", got "${prop.value}"`);
        }
        this.consume();
        expr = { kind: 'member', object: expr, property: prop.value };
      } else if (next.kind === 'lbracket') {
        this.consume();
        const idx = this.parsePipe();
        if (this.peek().kind !== 'rbracket') {
          throw new SyntaxError('Expected "]"');
        }
        this.consume();
        expr = { kind: 'index', object: expr, index: idx };
      } else if (next.kind === 'lparen') {
        this.consume();
        const args: ExprNode[] = [];
        if (this.peek().kind !== 'rparen') {
          args.push(this.parsePipe());
          while (this.peek().kind === 'comma') {
            this.consume();
            args.push(this.parsePipe());
          }
        }
        if (this.peek().kind !== 'rparen') {
          throw new SyntaxError('Expected ")" after arguments');
        }
        this.consume();
        expr = { kind: 'call', callee: expr, args };
      } else {
        break;
      }
    }
    return expr;
  }

  private parsePrimary(): ExprNode {
    const tok = this.consume();
    switch (tok.kind) {
      case 'number':
        return { kind: 'literal', value: tok.numValue ?? 0 };
      case 'string':
        return { kind: 'literal', value: tok.value };
      case 'boolean':
        return { kind: 'literal', value: tok.boolValue ?? false };
      case 'null':
        return { kind: 'literal', value: null };
      case 'undefined':
        return { kind: 'literal', value: undefined };
      case 'ident':
        return { kind: 'ident', name: tok.value };
      case 'lparen': {
        const inner = this.parsePipe();
        if (this.peek().kind !== 'rparen') {
          throw new SyntaxError('Expected ")"');
        }
        this.consume();
        return inner;
      }
      default:
        throw new SyntaxError(`Unexpected token "${tok.value || 'EOF'}"`);
    }
  }
}

export function compileExpression(source: string): ExprNode {
  const key = source.trim();
  const cached = exprAstCache.get(key);
  if (cached) return cached;
  const ast = new ExprParser(tokenizeExpression(key)).parse();
  if (exprAstCache.size >= AST_CACHE_LIMIT) {
    exprAstCache.clear();
  }
  exprAstCache.set(key, ast);
  return ast;
}
