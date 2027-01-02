/**
 * Recursive-descent parser for allowlisted NativeScript binding expressions.
 *
 * Parses an allowlisted expression grammar with ZERO statement constructs,
 * ZERO assignments, ZERO function/class/arrow definitions, and native support
 * for NativeScript pipe converters (`expr | converter(arg1, arg2)`).
 */

import {
  collectAstIdentifiers,
  rewriteAstTargetSpans,
  type AstNode,
  type BinaryOperator,
  type ObjectLiteralNode,
  type ObjectPropertyNode,
  type SpreadElementNode,
  type UnaryOperator,
} from './ast.js';
import { tokenizeExpression, type Token } from './tokenizer.js';
import { bindingConstants } from './types.js';

export type {
  AstNode,
  BinaryOperator,
  MemberExpressionNode,
  UnaryOperator,
} from './ast.js';

const MAX_PARSE_DEPTH = 64;

class ExpressionParser {
  private readonly tokens: readonly Token[];
  private pos = 0;
  private depth = 0;

  constructor(tokens: readonly Token[]) {
    this.tokens = tokens;
  }

  private peek(offset = 0): Token {
    return this.tokens[this.pos + offset] ?? this.tokens[this.tokens.length - 1]!;
  }

  private consume(): Token {
    const tok = this.peek();
    if (this.pos < this.tokens.length - 1) {
      this.pos++;
    }
    return tok;
  }

  private matchPunct(val: string): boolean {
    const tok = this.peek();
    if (tok.kind === 'punctuator' && tok.value === val) {
      this.consume();
      return true;
    }
    return false;
  }

  private expectPunct(val: string): Token {
    const tok = this.peek();
    if (tok.kind !== 'punctuator' || tok.value !== val) {
      throw new SyntaxError(
        `Expected "${val}" but found "${tok.value || tok.kind}" at ${tok.start}`,
      );
    }
    return this.consume();
  }

  private enterDepth(): void {
    this.depth++;
    if (this.depth > MAX_PARSE_DEPTH) {
      throw new SyntaxError('Binding expression exceeds maximum nesting depth');
    }
  }

  private leaveDepth(): void {
    this.depth--;
  }

  parse(): AstNode {
    const expr = this.parsePipe();
    const trailing = this.peek();
    if (trailing.kind !== 'eof') {
      throw new SyntaxError(
        `Unexpected token "${trailing.value}" at position ${trailing.start} in binding expression`,
      );
    }
    return expr;
  }

  private parsePipe(): AstNode {
    this.enterDepth();
    try {
      let left = this.parseConditional();
      while (this.matchPunct('|')) {
        const rhs = this.parseConditional();
        if (rhs.type === 'CallExpression' && !rhs.optional) {
          left = {
            type: 'PipeExpression',
            left,
            converter: rhs.callee,
            args: rhs.args,
            hasCallSyntax: true,
            start: left.start,
            end: rhs.end,
          };
        } else {
          left = {
            type: 'PipeExpression',
            left,
            converter: rhs,
            args: [],
            hasCallSyntax: false,
            start: left.start,
            end: rhs.end,
          };
        }
      }
      return left;
    } finally {
      this.leaveDepth();
    }
  }

  private parseConditional(): AstNode {
    const test = this.parseNullish();
    if (this.matchPunct('?')) {
      const consequent = this.parseConditional();
      this.expectPunct(':');
      const alternate = this.parseConditional();
      return {
        type: 'ConditionalExpression',
        test,
        consequent,
        alternate,
        start: test.start,
        end: alternate.end,
      };
    }
    return test;
  }

  private parseNullish(): AstNode {
    let left = this.parseLogicalOr();
    while (this.matchPunct('??')) {
      const right = this.parseLogicalOr();
      left = {
        type: 'LogicalExpression',
        operator: '??',
        left,
        right,
        start: left.start,
        end: right.end,
      };
    }
    return left;
  }

  private parseLogicalOr(): AstNode {
    let left = this.parseLogicalAnd();
    while (this.matchPunct('||')) {
      const right = this.parseLogicalAnd();
      left = {
        type: 'LogicalExpression',
        operator: '||',
        left,
        right,
        start: left.start,
        end: right.end,
      };
    }
    return left;
  }

  private parseLogicalAnd(): AstNode {
    let left = this.parseBitwiseXor();
    while (this.matchPunct('&&')) {
      const right = this.parseBitwiseXor();
      left = {
        type: 'LogicalExpression',
        operator: '&&',
        left,
        right,
        start: left.start,
        end: right.end,
      };
    }
    return left;
  }

  private parseBitwiseXor(): AstNode {
    let left = this.parseBitwiseAnd();
    while (this.matchPunct('^')) {
      const right = this.parseBitwiseAnd();
      left = {
        type: 'BinaryExpression',
        operator: '^',
        left,
        right,
        start: left.start,
        end: right.end,
      };
    }
    return left;
  }

  private parseBitwiseAnd(): AstNode {
    let left = this.parseEquality();
    while (this.matchPunct('&')) {
      const right = this.parseEquality();
      left = {
        type: 'BinaryExpression',
        operator: '&',
        left,
        right,
        start: left.start,
        end: right.end,
      };
    }
    return left;
  }

  private parseEquality(): AstNode {
    let left = this.parseRelational();
    while (true) {
      const tok = this.peek();
      if (
        tok.kind === 'punctuator' &&
        (tok.value === '===' || tok.value === '!==' || tok.value === '==' || tok.value === '!=')
      ) {
        this.consume();
        const right = this.parseRelational();
        left = {
          type: 'BinaryExpression',
          operator: tok.value as BinaryOperator,
          left,
          right,
          start: left.start,
          end: right.end,
        };
      } else {
        break;
      }
    }
    return left;
  }

  private parseRelational(): AstNode {
    let left = this.parseShift();
    while (true) {
      const tok = this.peek();
      if (
        (tok.kind === 'punctuator' &&
          (tok.value === '<' || tok.value === '<=' || tok.value === '>' || tok.value === '>=')) ||
        (tok.kind === 'keyword' && (tok.value === 'in' || tok.value === 'instanceof'))
      ) {
        this.consume();
        const right = this.parseShift();
        left = {
          type: 'BinaryExpression',
          operator: tok.value as BinaryOperator,
          left,
          right,
          start: left.start,
          end: right.end,
        };
      } else {
        break;
      }
    }
    return left;
  }

  private parseShift(): AstNode {
    let left = this.parseAdditive();
    while (true) {
      const tok = this.peek();
      if (
        tok.kind === 'punctuator' &&
        (tok.value === '<<' || tok.value === '>>' || tok.value === '>>>')
      ) {
        this.consume();
        const right = this.parseAdditive();
        left = {
          type: 'BinaryExpression',
          operator: tok.value as BinaryOperator,
          left,
          right,
          start: left.start,
          end: right.end,
        };
      } else {
        break;
      }
    }
    return left;
  }

  private parseAdditive(): AstNode {
    let left = this.parseMultiplicative();
    while (true) {
      const tok = this.peek();
      if (tok.kind === 'punctuator' && (tok.value === '+' || tok.value === '-')) {
        this.consume();
        const right = this.parseMultiplicative();
        left = {
          type: 'BinaryExpression',
          operator: tok.value as BinaryOperator,
          left,
          right,
          start: left.start,
          end: right.end,
        };
      } else {
        break;
      }
    }
    return left;
  }

  private parseMultiplicative(): AstNode {
    let left = this.parseExponentiation();
    while (true) {
      const tok = this.peek();
      if (
        tok.kind === 'punctuator' &&
        (tok.value === '*' || tok.value === '/' || tok.value === '%')
      ) {
        this.consume();
        const right = this.parseExponentiation();
        left = {
          type: 'BinaryExpression',
          operator: tok.value as BinaryOperator,
          left,
          right,
          start: left.start,
          end: right.end,
        };
      } else {
        break;
      }
    }
    return left;
  }

  private parseExponentiation(): AstNode {
    const left = this.parseUnary();
    if (this.matchPunct('**')) {
      const right = this.parseExponentiation();
      return {
        type: 'BinaryExpression',
        operator: '**',
        left,
        right,
        start: left.start,
        end: right.end,
      };
    }
    return left;
  }

  private parseUnary(): AstNode {
    const tok = this.peek();
    if (
      (tok.kind === 'punctuator' &&
        (tok.value === '!' || tok.value === '-' || tok.value === '+' || tok.value === '~')) ||
      (tok.kind === 'keyword' && (tok.value === 'typeof' || tok.value === 'void'))
    ) {
      this.consume();
      const argument = this.parseUnary();
      return {
        type: 'UnaryExpression',
        operator: tok.value as UnaryOperator,
        argument,
        start: tok.start,
        end: argument.end,
      };
    }
    return this.parsePostfix();
  }

  private parseNewExpression(): AstNode {
    const newTok = this.consume();
    const callee = this.parseMemberNoCall();
    let args: AstNode[] = [];
    let end = callee.end;
    if (this.matchPunct('(')) {
      const parsed = this.parseArgumentList();
      args = parsed.args;
      end = parsed.end;
    }
    return {
      type: 'NewExpression',
      callee,
      args,
      start: newTok.start,
      end,
    };
  }

  private parseMemberNoCall(): AstNode {
    let expr = this.parsePrimary();
    while (true) {
      if (this.matchPunct('.')) {
        const propTok = this.consume();
        if (propTok.kind !== 'identifier' && propTok.kind !== 'keyword') {
          throw new SyntaxError(`Expected property name after "." at ${propTok.start}`);
        }
        expr = {
          type: 'MemberExpression',
          object: expr,
          property: {
            type: 'Identifier',
            name: propTok.value,
            start: propTok.start,
            end: propTok.end,
          },
          computed: false,
          optional: false,
          start: expr.start,
          end: propTok.end,
        };
      } else if (this.matchPunct('[')) {
        const prop = this.parsePipe();
        const close = this.expectPunct(']');
        expr = {
          type: 'MemberExpression',
          object: expr,
          property: prop,
          computed: true,
          optional: false,
          start: expr.start,
          end: close.end,
        };
      } else {
        break;
      }
    }
    return expr;
  }

  private parsePostfix(): AstNode {
    const first = this.peek();
    let expr =
      first.kind === 'keyword' && first.value === 'new'
        ? this.parseNewExpression()
        : this.parsePrimary();
    while (true) {
      const tok = this.peek();
      if (tok.kind === 'punctuator' && (tok.value === '.' || tok.value === '?.')) {
        const optional = tok.value === '?.';
        this.consume();
        if (optional && this.matchPunct('[')) {
          const prop = this.parsePipe();
          const close = this.expectPunct(']');
          expr = {
            type: 'MemberExpression',
            object: expr,
            property: prop,
            computed: true,
            optional: true,
            start: expr.start,
            end: close.end,
          };
          continue;
        }
        if (optional && this.matchPunct('(')) {
          const { args, end } = this.parseArgumentList();
          expr = {
            type: 'CallExpression',
            callee: expr,
            args,
            optional: true,
            start: expr.start,
            end,
          };
          continue;
        }
        const propTok = this.consume();
        if (propTok.kind !== 'identifier' && propTok.kind !== 'keyword') {
          throw new SyntaxError(`Expected property name after "${tok.value}" at ${propTok.start}`);
        }
        expr = {
          type: 'MemberExpression',
          object: expr,
          property: {
            type: 'Identifier',
            name: propTok.value,
            start: propTok.start,
            end: propTok.end,
          },
          computed: false,
          optional,
          start: expr.start,
          end: propTok.end,
        };
      } else if (this.matchPunct('[')) {
        const prop = this.parsePipe();
        const close = this.expectPunct(']');
        expr = {
          type: 'MemberExpression',
          object: expr,
          property: prop,
          computed: true,
          optional: false,
          start: expr.start,
          end: close.end,
        };
      } else if (this.matchPunct('(')) {
        const { args, end } = this.parseArgumentList();
        expr = {
          type: 'CallExpression',
          callee: expr,
          args,
          optional: false,
          start: expr.start,
          end,
        };
      } else {
        break;
      }
    }
    return expr;
  }

  private parseArgumentList(): { args: AstNode[]; end: number } {
    const args: AstNode[] = [];
    if (this.peek().kind === 'punctuator' && this.peek().value === ')') {
      const close = this.consume();
      return { args, end: close.end };
    }
    while (true) {
      if (this.matchPunct('...')) {
        const spreadStart = this.tokens[this.pos - 1]!.start;
        const argument = this.parsePipe();
        args.push({
          type: 'SpreadElement',
          argument,
          start: spreadStart,
          end: argument.end,
        });
      } else {
        args.push(this.parsePipe());
      }
      if (this.matchPunct(',')) {
        if (this.peek().kind === 'punctuator' && this.peek().value === ')') {
          break;
        }
        continue;
      }
      break;
    }
    const close = this.expectPunct(')');
    return { args, end: close.end };
  }

  private parsePrimary(): AstNode {
    const tok = this.peek();

    if (tok.kind === 'number') {
      this.consume();
      return { type: 'Literal', value: Number(tok.value), start: tok.start, end: tok.end };
    }
    if (tok.kind === 'string') {
      this.consume();
      return { type: 'Literal', value: tok.value, start: tok.start, end: tok.end };
    }
    if (tok.kind === 'regex') {
      this.consume();
      return {
        type: 'RegexLiteral',
        pattern: tok.value,
        flags: tok.regexFlags ?? '',
        start: tok.start,
        end: tok.end,
      };
    }
    if (tok.kind === 'templateNoSub') {
      this.consume();
      return {
        type: 'TemplateLiteral',
        quasis: [tok.value],
        expressions: [],
        start: tok.start,
        end: tok.end,
      };
    }
    if (tok.kind === 'templateHead') {
      const head = this.consume();
      const quasis: string[] = [head.value];
      const expressions: AstNode[] = [];
      let end = head.end;
      while (true) {
        expressions.push(this.parsePipe());
        const next = this.consume();
        if (next.kind === 'templateMiddle') {
          quasis.push(next.value);
          continue;
        }
        if (next.kind === 'templateTail') {
          quasis.push(next.value);
          end = next.end;
          break;
        }
        throw new SyntaxError(`Unterminated template literal at ${next.start}`);
      }
      return { type: 'TemplateLiteral', quasis, expressions, start: head.start, end };
    }
    if (tok.kind === 'keyword') {
      switch (tok.value) {
        case 'true':
          this.consume();
          return { type: 'Literal', value: true, start: tok.start, end: tok.end };
        case 'false':
          this.consume();
          return { type: 'Literal', value: false, start: tok.start, end: tok.end };
        case 'null':
          this.consume();
          return { type: 'Literal', value: null, start: tok.start, end: tok.end };
        case 'undefined':
          this.consume();
          return { type: 'Literal', value: undefined, start: tok.start, end: tok.end };
        case 'NaN':
          this.consume();
          return { type: 'Literal', value: Number.NaN, start: tok.start, end: tok.end };
        case 'Infinity':
          this.consume();
          return {
            type: 'Literal',
            value: Number.POSITIVE_INFINITY,
            start: tok.start,
            end: tok.end,
          };
        default:
          throw new SyntaxError(`Disallowed keyword "${tok.value}" in binding expression`);
      }
    }
    if (tok.kind === 'identifier') {
      this.consume();
      return { type: 'Identifier', name: tok.value, start: tok.start, end: tok.end };
    }
    if (this.matchPunct('(')) {
      const inner = this.parsePipe();
      this.expectPunct(')');
      return inner;
    }
    if (this.matchPunct('[')) {
      const elements: (AstNode | null)[] = [];
      while (
        this.peek().kind !== 'eof' &&
        !(this.peek().kind === 'punctuator' && this.peek().value === ']')
      ) {
        if (this.matchPunct(',')) {
          elements.push(null);
          continue;
        }
        if (this.matchPunct('...')) {
          const spreadStart = this.tokens[this.pos - 1]!.start;
          const argument = this.parsePipe();
          elements.push({ type: 'SpreadElement', argument, start: spreadStart, end: argument.end });
        } else {
          elements.push(this.parsePipe());
        }
        if (!this.matchPunct(',')) break;
      }
      const close = this.expectPunct(']');
      return { type: 'ArrayLiteral', elements, start: tok.start, end: close.end };
    }
    if (this.matchPunct('{')) {
      return this.parseObjectLiteral(tok.start);
    }

    throw new SyntaxError(
      `Unexpected token "${tok.value || tok.kind}" at position ${tok.start} in binding expression`,
    );
  }

  private parseObjectLiteral(openStart: number): ObjectLiteralNode {
    const properties: (ObjectPropertyNode | SpreadElementNode)[] = [];
    while (
      this.peek().kind !== 'eof' &&
      !(this.peek().kind === 'punctuator' && this.peek().value === '}')
    ) {
      if (this.matchPunct('...')) {
        const spreadStart = this.tokens[this.pos - 1]!.start;
        const argument = this.parsePipe();
        properties.push({ type: 'SpreadElement', argument, start: spreadStart, end: argument.end });
      } else {
        let key: AstNode;
        let computed = false;
        let propStart: number;
        const next = this.peek();

        if (this.matchPunct('[')) {
          propStart = next.start;
          key = this.parsePipe();
          this.expectPunct(']');
          computed = true;
        } else if (next.kind === 'identifier' || next.kind === 'keyword') {
          this.consume();
          propStart = next.start;
          key = { type: 'Identifier', name: next.value, start: next.start, end: next.end };
        } else if (next.kind === 'string' || next.kind === 'number') {
          this.consume();
          propStart = next.start;
          key = {
            type: 'Literal',
            value: next.kind === 'number' ? Number(next.value) : next.value,
            start: next.start,
            end: next.end,
          };
        } else {
          throw new SyntaxError(`Expected property key at position ${next.start}`);
        }

        if (this.matchPunct(':')) {
          const value = this.parsePipe();
          properties.push({
            type: 'ObjectProperty',
            key,
            value,
            computed,
            shorthand: false,
            start: propStart,
            end: value.end,
          });
        } else if (!computed && key.type === 'Identifier' && next.kind === 'identifier') {
          properties.push({
            type: 'ObjectProperty',
            key,
            value: key,
            computed: false,
            shorthand: true,
            start: propStart,
            end: key.end,
          });
        } else {
          throw new SyntaxError(`Expected ":" after object property key at ${this.peek().start}`);
        }
      }

      if (!this.matchPunct(',')) break;
    }
    const close = this.expectPunct('}');
    return { type: 'ObjectLiteral', properties, start: openStart, end: close.end };
  }
}

const MAX_AST_CACHE_SIZE = 512;
const astCache = new Map<string, AstNode>();

export function parseBindingExpression(expression: string): AstNode {
  const cached = astCache.get(expression);
  if (cached) {
    return cached;
  }
  const tokens = tokenizeExpression(expression);
  const ast = new ExpressionParser(tokens).parse();
  if (astCache.size >= MAX_AST_CACHE_SIZE) {
    const firstKey = astCache.keys().next().value;
    if (firstKey !== undefined) {
      astCache.delete(firstKey);
    }
  }
  astCache.set(expression, ast);
  return ast;
}

export function extractExpressionIdentifiers(expression: string): string[] {
  return collectAstIdentifiers(parseBindingExpression(expression));
}

export function rewriteTwoWayExpression(
  expression: string,
  sourceProperty: string,
  replacement: string = bindingConstants.newPropertyValueKey,
): string {
  const trimmedSource = sourceProperty.trim();
  if (!trimmedSource) {
    return expression;
  }
  try {
    const exprAst = parseBindingExpression(expression);
    const targetAst = parseBindingExpression(trimmedSource);
    return rewriteAstTargetSpans(expression, exprAst, targetAst, replacement);
  } catch {
    return expression;
  }
}
