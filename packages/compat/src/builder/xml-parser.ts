/**
 * `@nativescript/core/xml`-compatible non-validating SAX `XmlParser`,
 * `ParserEvent`, `ParserEventType`, and `Position`.
 *
 * Self-contained with zero external dependencies and zero MasonKit coupling.
 */

export interface Position {
  /** 1-based line number. */
  line: number;
  /** 1-based column number. */
  column: number;
}

export class ParserEventType {
  static readonly StartElement = 'StartElement';
  static readonly EndElement = 'EndElement';
  static readonly Text = 'Text';
  static readonly CDATA = 'CDATA';
  static readonly Comment = 'Comment';
}

export class ParserEvent {
  private readonly _eventType: string;
  private readonly _position: Position;
  private readonly _prefix: string | undefined;
  private readonly _namespace: string | undefined;
  private readonly _elementName: string | undefined;
  private readonly _attributes: Record<string, string> | undefined;
  private readonly _data: string | undefined;

  constructor(
    eventType: string,
    position: Position,
    prefix?: string,
    namespace?: string,
    elementName?: string,
    attributes?: Record<string, string>,
    data?: string,
  ) {
    this._eventType = eventType;
    this._position = position;
    this._prefix = prefix;
    this._namespace = namespace;
    this._elementName = elementName;
    this._attributes = attributes;
    this._data = data;
  }

  public toString(): string {
    return JSON.stringify({
      eventType: this.eventType,
      position: this.position,
      prefix: this.prefix,
      namespace: this.namespace,
      elementName: this.elementName,
      attributes: this.attributes,
      data: this.data,
    });
  }

  public get eventType(): string {
    return this._eventType;
  }

  public get position(): Position {
    return this._position;
  }

  public get prefix(): string | undefined {
    return this._prefix;
  }

  public get namespace(): string | undefined {
    return this._namespace;
  }

  public get elementName(): string | undefined {
    return this._elementName;
  }

  public get attributes(): Record<string, string> | undefined {
    return this._attributes;
  }

  public get data(): string | undefined {
    return this._data;
  }
}

const ENTITY_RE = /&#(\d+);|&#x([0-9a-fA-F]+);|&([A-Za-z][A-Za-z0-9]*);/g;

const NAMED_ENTITIES: Readonly<Record<string, number>> = {
  Tab: 9,
  NewLine: 10,
  excl: 33,
  quot: 34,
  QUOT: 34,
  num: 35,
  dollar: 36,
  percent: 37,
  amp: 38,
  AMP: 38,
  apos: 39,
  lpar: 40,
  rpar: 41,
  ast: 42,
  plus: 43,
  comma: 44,
  period: 46,
  sol: 47,
  colon: 58,
  semi: 59,
  lt: 60,
  LT: 60,
  equals: 61,
  gt: 62,
  GT: 62,
  quest: 63,
  commat: 64,
  lsqb: 91,
  bsol: 92,
  rsqb: 93,
  Hat: 94,
  lowbar: 95,
  grave: 96,
  lcub: 123,
  verbar: 124,
  rcub: 125,
  nbsp: 160,
  iexcl: 161,
  cent: 162,
  pound: 163,
  curren: 164,
  yen: 165,
  sect: 167,
  copy: 169,
  laquo: 171,
  not: 172,
  reg: 174,
  deg: 176,
  plusmn: 177,
  middot: 183,
  raquo: 187,
  times: 215,
  divide: 247,
  ndash: 8211,
  mdash: 8212,
  lsquo: 8216,
  rsquo: 8217,
  ldquo: 8220,
  rdquo: 8221,
  bull: 8226,
  hellip: 8230,
  euro: 8364,
  trade: 8482,
  larr: 8592,
  rarr: 8594,
  check: 10003,
  checkmark: 10003,
  cross: 10007,
};

export function decodeXmlEntities(input: string): string {
  const s = String(input);
  if (s.length <= 3 || s.indexOf('&') === -1) {
    return s;
  }
  return s.replace(
    ENTITY_RE,
    (match: string, dec?: string, hex?: string, word?: string): string => {
      if (word !== undefined) {
        const code = NAMED_ENTITIES[word];
        return code !== undefined ? String.fromCodePoint(code) : match;
      }
      if (dec !== undefined) {
        const code = Number.parseInt(dec, 10);
        return Number.isFinite(code) && code >= 0 && code <= 0x10ffff
          ? String.fromCodePoint(code)
          : match;
      }
      if (hex !== undefined) {
        const code = Number.parseInt(hex, 16);
        return Number.isFinite(code) && code >= 0 && code <= 0x10ffff
          ? String.fromCodePoint(code)
          : match;
      }
      return match;
    },
  );
}

function isWhitespace(code: number): boolean {
  return code === 32 || code === 9 || code === 10 || code === 13;
}

function positionAt(source: string, index: number): Position {
  let line = 1;
  let lastNewline = -1;
  for (let i = 0; i < index; i++) {
    const c = source.charCodeAt(i);
    if (c === 10) {
      line++;
      lastNewline = i;
    } else if (c === 13) {
      if (source.charCodeAt(i + 1) === 10) {
        i++;
      }
      line++;
      lastNewline = i;
    }
  }
  return { line, column: index - lastNewline };
}

export class XmlParser {
  private readonly _onEvent: (event: ParserEvent) => void;
  private readonly _onError?: ((error: Error, position: Position) => void) | undefined;
  private readonly _processNamespaces: boolean;
  private _namespaceStack: Array<Record<string, string>> = [];
  private _angularSyntax = false;

  constructor(
    onEvent: (event: ParserEvent) => void,
    onError?: (error: Error, position: Position) => void,
    processNamespaces = false,
  ) {
    this._onEvent = onEvent;
    this._onError = onError;
    this._processNamespaces = Boolean(processNamespaces);
  }

  public get angularSyntax(): boolean {
    return this._angularSyntax;
  }

  public set angularSyntax(value: boolean) {
    this._angularSyntax = Boolean(value);
  }

  public parse(xmlString: string): void {
    if (typeof xmlString !== 'string') {
      this._reportError('XML input must be a string.', { line: 1, column: 1 });
      return;
    }

    if (this._processNamespaces) {
      this._namespaceStack = [];
    }

    const len = xmlString.length;
    const tagStack: string[] = [];
    let pos = 0;

    while (pos < len) {
      const lt = xmlString.indexOf('<', pos);

      if (lt === -1) {
        if (pos < len) {
          const text = xmlString.slice(pos);
          this._emitText(text, positionAt(xmlString, pos));
        }
        break;
      }

      if (lt > pos) {
        const text = xmlString.slice(pos, lt);
        this._emitText(text, positionAt(xmlString, pos));
      }

      const tagStartPos = positionAt(xmlString, lt);

      // Comment: <!-- ... -->
      if (xmlString.startsWith('<!--', lt)) {
        const end = xmlString.indexOf('-->', lt + 4);
        if (end === -1) {
          this._reportError('Unclosed XML comment.', tagStartPos);
          return;
        }
        const commentData = xmlString.slice(lt + 4, end);
        this._onEvent(
          new ParserEvent(
            ParserEventType.Comment,
            tagStartPos,
            undefined,
            undefined,
            undefined,
            undefined,
            commentData,
          ),
        );
        pos = end + 3;
        continue;
      }

      // CDATA: <![CDATA[ ... ]]>
      if (xmlString.startsWith('<![CDATA[', lt)) {
        const end = xmlString.indexOf(']]>', lt + 9);
        if (end === -1) {
          this._reportError('Unclosed CDATA section.', tagStartPos);
          return;
        }
        const cdata = xmlString.slice(lt + 9, end);
        this._onEvent(
          new ParserEvent(
            ParserEventType.CDATA,
            tagStartPos,
            undefined,
            undefined,
            undefined,
            undefined,
            cdata,
          ),
        );
        pos = end + 3;
        continue;
      }

      // Processing instruction / XML declaration: <? ... ?>
      if (xmlString.startsWith('<?', lt)) {
        const end = xmlString.indexOf('?>', lt + 2);
        if (end === -1) {
          this._reportError('Unclosed processing instruction.', tagStartPos);
          return;
        }
        pos = end + 2;
        continue;
      }

      // DOCTYPE / declaration: <! ... >
      if (xmlString.startsWith('<!', lt)) {
        let end = lt + 2;
        let depth = 1;
        while (end < len && depth > 0) {
          const ch = xmlString.charCodeAt(end);
          if (ch === 60) depth++;
          else if (ch === 62) depth--;
          end++;
        }
        if (depth !== 0) {
          this._reportError('Unclosed XML declaration.', tagStartPos);
          return;
        }
        pos = end;
        continue;
      }

      // End tag: </TagName>
      if (xmlString.startsWith('</', lt)) {
        const gt = xmlString.indexOf('>', lt + 2);
        if (gt === -1) {
          this._reportError('Unclosed end tag.', tagStartPos);
          return;
        }
        const rawEndName = xmlString.slice(lt + 2, gt).trim();
        if (!rawEndName) {
          this._reportError('Empty end tag name.', tagStartPos);
          return;
        }
        const expected = tagStack.pop();
        if (expected !== rawEndName) {
          this._reportError(
            `Mismatched closing tag </${rawEndName}> (expected </${expected ?? ''}>).`,
            tagStartPos,
          );
          return;
        }

        let prefix: string | undefined;
        let namespace: string | undefined;
        let name = rawEndName;
        if (this._processNamespaces) {
          const resolved = this._resolveNamespace(rawEndName);
          prefix = resolved.prefix;
          namespace = resolved.namespace;
          name = resolved.name;
        }

        this._onEvent(
          new ParserEvent(
            ParserEventType.EndElement,
            tagStartPos,
            prefix,
            namespace,
            name,
            undefined,
            undefined,
          ),
        );

        if (this._processNamespaces) {
          this._namespaceStack.pop();
        }
        pos = gt + 1;
        continue;
      }

      // Start tag: <TagName attr="val" ... [/]>
      const parsed = this._parseStartTag(xmlString, lt, tagStartPos);
      if (!parsed) {
        return;
      }

      const { rawName, attributes, selfClosing, nextPos } = parsed;

      let prefix: string | undefined;
      let namespace: string | undefined;
      let name = rawName;
      if (this._processNamespaces) {
        const nsEntry = XmlParser._extractNamespaces(attributes);
        this._namespaceStack.push(nsEntry);
        const resolved = this._resolveNamespace(rawName);
        prefix = resolved.prefix;
        namespace = resolved.namespace;
        name = resolved.name;
      }

      this._onEvent(
        new ParserEvent(
          ParserEventType.StartElement,
          tagStartPos,
          prefix,
          namespace,
          name,
          attributes,
          undefined,
        ),
      );

      if (selfClosing) {
        this._onEvent(
          new ParserEvent(
            ParserEventType.EndElement,
            tagStartPos,
            prefix,
            namespace,
            name,
            undefined,
            undefined,
          ),
        );
        if (this._processNamespaces) {
          this._namespaceStack.pop();
        }
      } else {
        tagStack.push(rawName);
      }

      pos = nextPos;
    }

    if (tagStack.length > 0) {
      const unclosed = tagStack[tagStack.length - 1]!;
      this._reportError(`Unclosed tag <${unclosed}>.`, positionAt(xmlString, len));
    }
  }

  private _parseStartTag(
    src: string,
    lt: number,
    tagStartPos: Position,
  ): {
    rawName: string;
    attributes: Record<string, string> | undefined;
    selfClosing: boolean;
    nextPos: number;
  } | null {
    const len = src.length;
    let i = lt + 1;

    // Read element name
    const nameStart = i;
    while (i < len) {
      const ch = src.charCodeAt(i);
      if (isWhitespace(ch) || ch === 47 /* / */ || ch === 62 /* > */) {
        break;
      }
      if (ch === 60 /* < */) {
        this._reportError('Unexpected "<" inside tag.', positionAt(src, i));
        return null;
      }
      i++;
    }

    const rawName = src.slice(nameStart, i);
    if (!rawName) {
      this._reportError('Missing tag name.', tagStartPos);
      return null;
    }

    let attributes: Record<string, string> | undefined;
    let selfClosing = false;

    while (i < len) {
      while (i < len && isWhitespace(src.charCodeAt(i))) {
        i++;
      }
      if (i >= len) {
        this._reportError(`Unclosed start tag <${rawName}>.`, tagStartPos);
        return null;
      }

      const ch = src.charCodeAt(i);
      if (ch === 62 /* > */) {
        return { rawName, attributes, selfClosing, nextPos: i + 1 };
      }
      if (ch === 47 /* / */) {
        if (src.charCodeAt(i + 1) === 62 /* > */) {
          selfClosing = true;
          return { rawName, attributes, selfClosing, nextPos: i + 2 };
        }
        this._reportError(`Unexpected "/" in start tag <${rawName}>.`, positionAt(src, i));
        return null;
      }

      // Attribute name
      const attrStart = i;
      while (i < len) {
        const c = src.charCodeAt(i);
        if (isWhitespace(c) || c === 61 /* = */ || c === 47 /* / */ || c === 62 /* > */) {
          break;
        }
        i++;
      }
      const attrName = src.slice(attrStart, i);
      if (!attrName) {
        this._reportError(`Malformed attribute in <${rawName}>.`, positionAt(src, i));
        return null;
      }

      while (i < len && isWhitespace(src.charCodeAt(i))) {
        i++;
      }

      let attrValue = '';
      if (i < len && src.charCodeAt(i) === 61 /* = */) {
        i++;
        while (i < len && isWhitespace(src.charCodeAt(i))) {
          i++;
        }
        if (i >= len) {
          this._reportError(`Missing attribute value for "${attrName}".`, positionAt(src, i));
          return null;
        }
        const quote = src.charCodeAt(i);
        if (quote === 34 /* " */ || quote === 39 /* ' */) {
          i++;
          const valStart = i;
          const closeIdx = src.indexOf(String.fromCharCode(quote), i);
          if (closeIdx === -1) {
            this._reportError(
              `Unclosed attribute value for "${attrName}".`,
              positionAt(src, valStart),
            );
            return null;
          }
          attrValue = decodeXmlEntities(src.slice(valStart, closeIdx));
          i = closeIdx + 1;
        } else {
          // Unquoted attribute value (lenient fallback)
          const valStart = i;
          while (i < len) {
            const c = src.charCodeAt(i);
            if (isWhitespace(c) || c === 62 /* > */ || c === 47 /* / */) {
              break;
            }
            i++;
          }
          attrValue = decodeXmlEntities(src.slice(valStart, i));
        }
      } else {
        // Boolean attribute without value (e.g. Angular syntax)
        attrValue = '';
      }

      if (!attributes) {
        attributes = {};
      }
      attributes[attrName] = attrValue;
    }

    this._reportError(`Unclosed start tag <${rawName}>.`, tagStartPos);
    return null;
  }

  private _emitText(rawText: string, pos: Position): void {
    const decoded = decodeXmlEntities(rawText);
    this._onEvent(
      new ParserEvent(
        ParserEventType.Text,
        pos,
        undefined,
        undefined,
        undefined,
        undefined,
        decoded,
      ),
    );
  }

  private _reportError(message: string, pos: Position): void {
    const error = new Error(message);
    if (this._onError) {
      this._onError(error, pos);
    }
  }

  private static _extractNamespaces(
    attributes: Record<string, string> | undefined,
  ): Record<string, string> {
    const entry: Record<string, string> = {};
    if (!attributes) {
      return entry;
    }
    for (const key of Object.keys(attributes)) {
      if (key === 'xmlns') {
        entry[''] = attributes[key]!;
      } else if (key.startsWith('xmlns:')) {
        const nsPrefix = key.slice(6);
        entry[nsPrefix] = attributes[key]!;
      }
    }
    return entry;
  }

  private _resolveNamespace(fullName: string): {
    prefix: string;
    namespace: string | undefined;
    name: string;
  } {
    let prefix = '';
    let name = fullName;
    const colonIdx = fullName.indexOf(':');
    if (colonIdx !== -1) {
      prefix = fullName.slice(0, colonIdx);
      name = fullName.slice(colonIdx + 1);
    }

    let namespace: string | undefined;
    for (let i = this._namespaceStack.length - 1; i >= 0; i--) {
      const entry = this._namespaceStack[i]!;
      if (Object.prototype.hasOwnProperty.call(entry, prefix)) {
        namespace = entry[prefix];
        break;
      }
    }

    return { prefix, namespace, name };
  }
}
