/**
 * Strict, zero-dependency XML tokenizer & AST parser for `@ns-experiment/xml`.
 */

export interface XmlSourcePos {
  readonly line: number;
  readonly column: number;
}

export interface XmlElementNode {
  readonly kind: 'element';
  readonly tag: string;
  readonly prefix: string | null;
  readonly namespaceUri: string | null;
  readonly attributes: Readonly<Record<string, string>>;
  readonly namespaces: Readonly<Record<string, string>>;
  readonly children: readonly XmlAstNode[];
  readonly pos: XmlSourcePos;
}

export interface XmlTextNode {
  readonly kind: 'text';
  readonly value: string;
  readonly pos: XmlSourcePos;
}

export type XmlAstNode = XmlElementNode | XmlTextNode;

export class XmlParseError extends Error {
  readonly line: number;
  readonly column: number;
  readonly fileName: string;

  constructor(message: string, pos: XmlSourcePos, fileName = '<xml>') {
    super(`${fileName}:${pos.line}:${pos.column}: ${message}`);
    this.name = 'XmlParseError';
    this.line = pos.line;
    this.column = pos.column;
    this.fileName = fileName;
  }
}

const NAMED_ENTITIES: Readonly<Record<string, string>> = {
  lt: '<',
  gt: '>',
  amp: '&',
  quot: '"',
  apos: "'",
  nbsp: '\u00a0',
  ndash: '\u2013',
  mdash: '\u2014',
  lsquo: '\u2018',
  rsquo: '\u2019',
  ldquo: '\u201c',
  rdquo: '\u201d',
  bull: '\u2022',
  hellip: '\u2026',
  copy: '\u00a9',
  reg: '\u00ae',
  trade: '\u2122',
  times: '\u00d7',
  divide: '\u00f7',
  larr: '\u2190',
  rarr: '\u2192',
  check: '\u2713',
  checkmark: '\u2713',
  cross: '\u2717',
};

const ENTITY_RE = /&#(\d+);|&#x([0-9a-fA-F]+);|&([A-Za-z][A-Za-z0-9]*);/g;

export function decodeXmlEntities(input: string): string {
  if (input.indexOf('&') === -1) return input;
  return input.replace(
    ENTITY_RE,
    (match: string, dec?: string, hex?: string, named?: string): string => {
      if (named !== undefined) {
        return NAMED_ENTITIES[named] ?? match;
      }
      if (dec !== undefined) {
        const cp = Number.parseInt(dec, 10);
        return cp >= 0 && cp <= 0x10ffff ? String.fromCodePoint(cp) : match;
      }
      if (hex !== undefined) {
        const cp = Number.parseInt(hex, 16);
        return cp >= 0 && cp <= 0x10ffff ? String.fromCodePoint(cp) : match;
      }
      return match;
    },
  );
}

function isWhitespaceCode(code: number): boolean {
  return code === 32 || code === 9 || code === 10 || code === 13;
}

function isNameStartCode(code: number): boolean {
  return (
    (code >= 65 && code <= 90) ||
    (code >= 97 && code <= 122) ||
    code === 95 ||
    code >= 0xc0
  );
}

function isNameCharCode(code: number): boolean {
  return (
    isNameStartCode(code) ||
    (code >= 48 && code <= 57) ||
    code === 45 ||
    code === 46 ||
    code === 58
  );
}

interface MutableElementFrame {
  readonly rawName: string;
  readonly tag: string;
  readonly prefix: string | null;
  readonly namespaceUri: string | null;
  readonly attributes: Record<string, string>;
  readonly namespaces: Record<string, string>;
  readonly children: XmlAstNode[];
  readonly pos: XmlSourcePos;
}

class XmlReader {
  readonly source: string;
  readonly fileName: string;
  readonly len: number;
  index = 0;
  line = 1;
  column = 1;

  constructor(source: string, fileName: string) {
    this.source = source.charCodeAt(0) === 0xfeff ? source.slice(1) : source;
    this.fileName = fileName;
    this.len = this.source.length;
  }

  pos(): XmlSourcePos {
    return { line: this.line, column: this.column };
  }

  error(message: string, pos: XmlSourcePos = this.pos()): XmlParseError {
    return new XmlParseError(message, pos, this.fileName);
  }

  eof(): boolean {
    return this.index >= this.len;
  }

  peek(offset = 0): number {
    return this.index + offset < this.len ? this.source.charCodeAt(this.index + offset) : -1;
  }

  startsWith(literal: string): boolean {
    return this.source.startsWith(literal, this.index);
  }

  advanceTo(targetIndex: number): void {
    const end = Math.min(targetIndex, this.len);
    while (this.index < end) {
      const ch = this.source.charCodeAt(this.index);
      this.index++;
      if (ch === 13 /* \r */) {
        if (this.index < this.len && this.source.charCodeAt(this.index) === 10 /* \n */) {
          this.index++;
        }
        this.line++;
        this.column = 1;
      } else if (ch === 10 /* \n */) {
        this.line++;
        this.column = 1;
      } else {
        this.column++;
      }
    }
  }

  advance(count = 1): void {
    this.advanceTo(this.index + count);
  }

  skipWhitespace(): void {
    while (this.index < this.len && isWhitespaceCode(this.source.charCodeAt(this.index))) {
      this.advance(1);
    }
  }

  readName(): string {
    const startPos = this.pos();
    if (this.eof() || !isNameStartCode(this.peek())) {
      throw this.error('Expected XML name', startPos);
    }
    const start = this.index;
    this.advance(1);
    while (!this.eof() && isNameCharCode(this.peek())) {
      this.advance(1);
    }
    return this.source.slice(start, this.index);
  }

  readUntil(delimiter: string, startPos: XmlSourcePos, label: string): string {
    const found = this.source.indexOf(delimiter, this.index);
    if (found === -1) {
      throw this.error(`Unclosed ${label}`, startPos);
    }
    const slice = this.source.slice(this.index, found);
    this.advanceTo(found + delimiter.length);
    return slice;
  }

  readAttributeValue(): string {
    const quotePos = this.pos();
    const quote = this.peek();
    if (quote !== 34 /* " */ && quote !== 39 /* ' */) {
      throw this.error('Attribute value must be quoted with " or \'', quotePos);
    }
    this.advance(1);

    const start = this.index;
    let bindingDepth = 0;
    while (!this.eof()) {
      const ch = this.peek();
      if (ch === quote) {
        const raw = this.source.slice(start, this.index);
        this.advance(1);
        return decodeXmlEntities(raw);
      }
      if (ch === 123 /* { */ && this.peek(1) === 123) {
        bindingDepth++;
        this.advance(2);
        continue;
      }
      if (ch === 125 /* } */ && this.peek(1) === 125 && bindingDepth > 0) {
        bindingDepth--;
        this.advance(2);
        continue;
      }
      if (ch === 60 /* < */ && bindingDepth === 0) {
        throw this.error('Unexpected "<" inside attribute value', this.pos());
      }
      this.advance(1);
    }
    throw this.error('Unclosed attribute value', quotePos);
  }
}

function splitQualifiedName(
  rawName: string,
  pos: XmlSourcePos,
  reader: XmlReader,
): { prefix: string | null; tag: string } {
  const firstColon = rawName.indexOf(':');
  if (firstColon === -1) {
    return { prefix: null, tag: rawName };
  }
  const secondColon = rawName.indexOf(':', firstColon + 1);
  if (firstColon === 0 || firstColon === rawName.length - 1 || secondColon !== -1) {
    throw reader.error(`Invalid qualified XML name "${rawName}"`, pos);
  }
  return {
    prefix: rawName.slice(0, firstColon),
    tag: rawName.slice(firstColon + 1),
  };
}

function freezeElement(frame: MutableElementFrame): XmlElementNode {
  return {
    kind: 'element',
    tag: frame.tag,
    prefix: frame.prefix,
    namespaceUri: frame.namespaceUri,
    attributes: frame.attributes,
    namespaces: frame.namespaces,
    children: frame.children,
    pos: frame.pos,
  };
}

/**
 * Parses a NativeScript XML document into a strict `XmlElementNode` AST.
 * Throws `XmlParseError` with source `line`, `column`, and `fileName` on malformed XML.
 */
export function parseXml(source: string, fileName = '<xml>'): XmlElementNode {
  if (typeof source !== 'string') {
    throw new XmlParseError('XML source must be a string', { line: 1, column: 1 }, fileName);
  }

  const reader = new XmlReader(source, fileName);
  const stack: MutableElementFrame[] = [];
  let root: XmlElementNode | null = null;

  while (!reader.eof()) {
    if (reader.peek() !== 60 /* < */) {
      const textPos = reader.pos();
      const nextLt = reader.source.indexOf('<', reader.index);
      const rawText =
        nextLt === -1
          ? reader.source.slice(reader.index)
          : reader.source.slice(reader.index, nextLt);
      reader.advanceTo(nextLt === -1 ? reader.len : nextLt);
      const decoded = decodeXmlEntities(rawText);
      const current = stack[stack.length - 1];
      if (!current) {
        if (decoded.trim().length > 0) {
          throw reader.error('Unexpected text outside root element', textPos);
        }
        continue;
      }
      if (decoded.trim().length > 0) {
        current.children.push({
          kind: 'text',
          value: decoded,
          pos: textPos,
        });
      }
      continue;
    }

    const tokenPos = reader.pos();

    // Processing instruction <?...?>
    if (reader.startsWith('<?')) {
      reader.advance(2);
      reader.readUntil('?>', tokenPos, 'processing instruction');
      continue;
    }

    // Comment <!-- ... -->
    if (reader.startsWith('<!--')) {
      reader.advance(4);
      reader.readUntil('-->', tokenPos, 'comment');
      continue;
    }

    // CDATA <![CDATA[ ... ]]>
    if (reader.startsWith('<![CDATA[')) {
      const current = stack[stack.length - 1];
      if (!current) {
        throw reader.error('CDATA section outside root element', tokenPos);
      }
      reader.advance(9);
      const cdata = reader.readUntil(']]>', tokenPos, 'CDATA section');
      current.children.push({
        kind: 'text',
        value: cdata,
        pos: tokenPos,
      });
      continue;
    }

    // DOCTYPE <!DOCTYPE ...>
    if (reader.startsWith('<!DOCTYPE') || reader.startsWith('<!doctype')) {
      if (stack.length > 0 || root !== null) {
        throw reader.error('DOCTYPE declaration is only valid before root element', tokenPos);
      }
      reader.advance(9);
      reader.readUntil('>', tokenPos, 'DOCTYPE declaration');
      continue;
    }

    // Closing tag </name>
    if (reader.startsWith('</')) {
      reader.advance(2);
      const closeNamePos = reader.pos();
      const closeRawName = reader.readName();
      reader.skipWhitespace();
      if (reader.peek() !== 62 /* > */) {
        throw reader.error(`Expected ">" to close </${closeRawName}>`, reader.pos());
      }
      reader.advance(1);

      const openFrame = stack.pop();
      if (!openFrame) {
        throw reader.error(`Unexpected closing tag </${closeRawName}>`, closeNamePos);
      }
      if (openFrame.rawName !== closeRawName) {
        throw reader.error(
          `Mismatched closing tag </${closeRawName}>, expected </${openFrame.rawName}>`,
          closeNamePos,
        );
      }
      const element = freezeElement(openFrame);
      const parent = stack[stack.length - 1];
      if (parent) {
        parent.children.push(element);
      } else {
        root = element;
      }
      continue;
    }

    // Opening tag <name ...>
    if (root !== null && stack.length === 0) {
      throw reader.error('Multiple root elements are not allowed', tokenPos);
    }

    reader.advance(1); // consume '<'
    const namePos = reader.pos();
    const rawName = reader.readName();
    const { prefix, tag } = splitQualifiedName(rawName, namePos, reader);

    const parentFrame = stack[stack.length - 1];
    const parentNamespaces = parentFrame ? parentFrame.namespaces : {};
    const localNamespaces: Record<string, string> = {};
    let hasLocalNamespaces = false;
    const attributes: Record<string, string> = {};
    const seenAttrs = new Set<string>();

    let selfClosing = false;
    while (true) {
      reader.skipWhitespace();
      if (reader.eof()) {
        throw reader.error(`Unclosed opening tag <${rawName}>`, tokenPos);
      }
      if (reader.startsWith('/>')) {
        reader.advance(2);
        selfClosing = true;
        break;
      }
      if (reader.peek() === 62 /* > */) {
        reader.advance(1);
        break;
      }

      const attrPos = reader.pos();
      const attrName = reader.readName();
      if (seenAttrs.has(attrName)) {
        throw reader.error(`Duplicate attribute "${attrName}" on <${rawName}>`, attrPos);
      }
      seenAttrs.add(attrName);

      reader.skipWhitespace();
      if (reader.peek() !== 61 /* = */) {
        throw reader.error(`Expected "=" after attribute "${attrName}"`, reader.pos());
      }
      reader.advance(1);
      reader.skipWhitespace();

      const attrValue = reader.readAttributeValue();
      if (attrName === 'xmlns') {
        localNamespaces[''] = attrValue;
        hasLocalNamespaces = true;
      } else if (attrName.startsWith('xmlns:')) {
        const nsPrefix = attrName.slice(6);
        if (!nsPrefix || nsPrefix.includes(':')) {
          throw reader.error(`Invalid namespace declaration "${attrName}"`, attrPos);
        }
        localNamespaces[nsPrefix] = attrValue;
        hasLocalNamespaces = true;
      } else {
        attributes[attrName] = attrValue;
      }
    }

    const namespaces: Record<string, string> = hasLocalNamespaces
      ? { ...parentNamespaces, ...localNamespaces }
      : parentNamespaces;
    const namespaceUri =
      prefix !== null ? (namespaces[prefix] ?? null) : (namespaces[''] ?? null);

    const frame: MutableElementFrame = {
      rawName,
      tag,
      prefix,
      namespaceUri,
      attributes,
      namespaces,
      children: [],
      pos: tokenPos,
    };

    if (selfClosing) {
      const element = freezeElement(frame);
      if (parentFrame) {
        parentFrame.children.push(element);
      } else {
        root = element;
      }
    } else {
      stack.push(frame);
    }
  }

  if (stack.length > 0) {
    const unclosed = stack[stack.length - 1]!;
    throw reader.error(`Unclosed tag <${unclosed.rawName}>`, unclosed.pos);
  }

  if (!root) {
    throw reader.error('Missing root element', { line: 1, column: 1 });
  }

  return root;
}
