/**
 * AST node definitions, AST identifier extractor, and AST-based two-way
 * binding target rewriter.
 */

import { bindingConstants } from './types.js';

export type AstNode =
  | LiteralNode
  | RegexLiteralNode
  | TemplateLiteralNode
  | IdentifierNode
  | ArrayLiteralNode
  | ObjectLiteralNode
  | SpreadElementNode
  | MemberExpressionNode
  | CallExpressionNode
  | NewExpressionNode
  | UnaryExpressionNode
  | BinaryExpressionNode
  | LogicalExpressionNode
  | ConditionalExpressionNode
  | PipeExpressionNode;

export interface BaseNode {
  readonly start: number;
  readonly end: number;
}

export interface LiteralNode extends BaseNode {
  readonly type: 'Literal';
  readonly value: string | number | boolean | null | undefined;
}

export interface RegexLiteralNode extends BaseNode {
  readonly type: 'RegexLiteral';
  readonly pattern: string;
  readonly flags: string;
}

export interface TemplateLiteralNode extends BaseNode {
  readonly type: 'TemplateLiteral';
  readonly quasis: readonly string[];
  readonly expressions: readonly AstNode[];
}

export interface IdentifierNode extends BaseNode {
  readonly type: 'Identifier';
  readonly name: string;
}

export interface SpreadElementNode extends BaseNode {
  readonly type: 'SpreadElement';
  readonly argument: AstNode;
}

export interface ArrayLiteralNode extends BaseNode {
  readonly type: 'ArrayLiteral';
  readonly elements: readonly (AstNode | null)[];
}

export interface ObjectPropertyNode extends BaseNode {
  readonly type: 'ObjectProperty';
  readonly key: AstNode;
  readonly value: AstNode;
  readonly computed: boolean;
  readonly shorthand: boolean;
}

export interface ObjectLiteralNode extends BaseNode {
  readonly type: 'ObjectLiteral';
  readonly properties: readonly (ObjectPropertyNode | SpreadElementNode)[];
}

export interface MemberExpressionNode extends BaseNode {
  readonly type: 'MemberExpression';
  readonly object: AstNode;
  readonly property: AstNode;
  readonly computed: boolean;
  readonly optional: boolean;
}

export interface CallExpressionNode extends BaseNode {
  readonly type: 'CallExpression';
  readonly callee: AstNode;
  readonly args: readonly AstNode[];
  readonly optional: boolean;
}

export interface NewExpressionNode extends BaseNode {
  readonly type: 'NewExpression';
  readonly callee: AstNode;
  readonly args: readonly AstNode[];
}

export type UnaryOperator = '!' | '-' | '+' | '~' | 'typeof' | 'void';

export interface UnaryExpressionNode extends BaseNode {
  readonly type: 'UnaryExpression';
  readonly operator: UnaryOperator;
  readonly argument: AstNode;
}

export type BinaryOperator =
  | '+'
  | '-'
  | '*'
  | '/'
  | '%'
  | '**'
  | '<<'
  | '>>'
  | '>>>'
  | '<'
  | '<='
  | '>'
  | '>='
  | 'in'
  | 'instanceof'
  | '=='
  | '!='
  | '==='
  | '!=='
  | '&'
  | '^';

export interface BinaryExpressionNode extends BaseNode {
  readonly type: 'BinaryExpression';
  readonly operator: BinaryOperator;
  readonly left: AstNode;
  readonly right: AstNode;
}

export type LogicalOperator = '||' | '&&' | '??';

export interface LogicalExpressionNode extends BaseNode {
  readonly type: 'LogicalExpression';
  readonly operator: LogicalOperator;
  readonly left: AstNode;
  readonly right: AstNode;
}

export interface ConditionalExpressionNode extends BaseNode {
  readonly type: 'ConditionalExpression';
  readonly test: AstNode;
  readonly consequent: AstNode;
  readonly alternate: AstNode;
}

export interface PipeExpressionNode extends BaseNode {
  readonly type: 'PipeExpression';
  readonly left: AstNode;
  readonly converter: AstNode;
  readonly args: readonly AstNode[];
  readonly hasCallSyntax: boolean;
}

export function collectAstIdentifiers(ast: AstNode): string[] {
  const ids = new Set<string>();

  const visit = (node: AstNode | null): void => {
    if (!node) return;
    switch (node.type) {
      case 'Identifier':
        ids.add(node.name);
        return;
      case 'Literal':
      case 'RegexLiteral':
        return;
      case 'TemplateLiteral':
        for (const expr of node.expressions) visit(expr);
        return;
      case 'ArrayLiteral':
        for (const el of node.elements) visit(el);
        return;
      case 'ObjectLiteral':
        for (const prop of node.properties) {
          if (prop.type === 'SpreadElement') {
            visit(prop.argument);
          } else {
            if (prop.computed) {
              visit(prop.key);
            }
            visit(prop.value);
          }
        }
        return;
      case 'SpreadElement':
        visit(node.argument);
        return;
      case 'MemberExpression':
        visit(node.object);
        if (node.computed) {
          visit(node.property);
        }
        return;
      case 'CallExpression':
      case 'NewExpression':
        visit(node.callee);
        for (const arg of node.args) visit(arg);
        return;
      case 'UnaryExpression':
        visit(node.argument);
        return;
      case 'BinaryExpression':
      case 'LogicalExpression':
        visit(node.left);
        visit(node.right);
        return;
      case 'ConditionalExpression':
        visit(node.test);
        visit(node.consequent);
        visit(node.alternate);
        return;
      case 'PipeExpression':
        visit(node.left);
        visit(node.converter);
        for (const arg of node.args) visit(arg);
        return;
    }
  };

  visit(ast);
  return Array.from(ids);
}

function astNodesMatchTarget(node: AstNode, target: AstNode): boolean {
  if (node.type !== target.type) {
    return false;
  }
  switch (node.type) {
    case 'Identifier':
      return node.name === (target as IdentifierNode).name;
    case 'Literal':
      return Object.is(node.value, (target as LiteralNode).value);
    case 'MemberExpression': {
      const t = target as MemberExpressionNode;
      if (node.computed !== t.computed) {
        return false;
      }
      return (
        astNodesMatchTarget(node.object, t.object) &&
        astNodesMatchTarget(node.property, t.property)
      );
    }
    default:
      return false;
  }
}

export function rewriteAstTargetSpans(
  expression: string,
  exprAst: AstNode,
  targetAst: AstNode,
  replacement: string = bindingConstants.newPropertyValueKey,
): string {
  const edits: Array<{ start: number; end: number; text: string }> = [];

  const visit = (node: AstNode | null): void => {
    if (!node) return;
    if (astNodesMatchTarget(node, targetAst)) {
      edits.push({ start: node.start, end: node.end, text: replacement });
      return;
    }

    switch (node.type) {
      case 'Literal':
      case 'RegexLiteral':
      case 'Identifier':
        return;
      case 'TemplateLiteral':
        for (const expr of node.expressions) visit(expr);
        return;
      case 'ArrayLiteral':
        for (const el of node.elements) visit(el);
        return;
      case 'ObjectLiteral':
        for (const prop of node.properties) {
          if (prop.type === 'SpreadElement') {
            visit(prop.argument);
          } else if (prop.shorthand && prop.key.type === 'Identifier') {
            if (astNodesMatchTarget(prop.value, targetAst)) {
              edits.push({
                start: prop.start,
                end: prop.end,
                text: `${prop.key.name}: ${replacement}`,
              });
            }
          } else {
            if (prop.computed) {
              visit(prop.key);
            }
            visit(prop.value);
          }
        }
        return;
      case 'SpreadElement':
        visit(node.argument);
        return;
      case 'MemberExpression':
        visit(node.object);
        if (node.computed) {
          visit(node.property);
        }
        return;
      case 'CallExpression':
      case 'NewExpression':
        visit(node.callee);
        for (const arg of node.args) visit(arg);
        return;
      case 'UnaryExpression':
        visit(node.argument);
        return;
      case 'BinaryExpression':
      case 'LogicalExpression':
        visit(node.left);
        visit(node.right);
        return;
      case 'ConditionalExpression':
        visit(node.test);
        visit(node.consequent);
        visit(node.alternate);
        return;
      case 'PipeExpression':
        visit(node.left);
        visit(node.converter);
        for (const arg of node.args) visit(arg);
        return;
    }
  };

  visit(exprAst);

  if (edits.length === 0) {
    return expression;
  }

  edits.sort((a, b) => b.start - a.start);
  let rewritten = expression;
  for (const edit of edits) {
    rewritten = rewritten.slice(0, edit.start) + edit.text + rewritten.slice(edit.end);
  }
  return rewritten;
}
