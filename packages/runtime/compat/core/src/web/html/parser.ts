/**
 * Dependency-free, safe HTML fragment parser & entity codec.
 *
 * ZERO `eval`, ZERO script execution, ZERO external parser dependencies.
 */

export interface SimpleHtmlElement {
  tag: string;
  attrs: Record<string, string>;
  children: SimpleHtmlNode[];
}

export type SimpleHtmlNode = SimpleHtmlElement | string;

/** @internal */
export const VOID_TAGS: ReadonlySet<string> = new Set([
  'area',
  'base',
  'br',
  'col',
  'embed',
  'hr',
  'img',
  'input',
  'link',
  'meta',
  'param',
  'source',
  'track',
  'wbr',
]);

const RAW_TEXT_TAGS = new Set(['style', 'script', 'textarea', 'title']);

/** Tags dropped outright for safety (zero script/style/embed execution). */
const UNSAFE_DROPPED_TAGS = new Set([
  'script',
  'style',
  'iframe',
  'object',
  'embed',
  'applet',
  'title',
  'head',
  'meta',
  'link',
  'base',
]);

const CLOSES_P_TAGS = new Set([
  'address',
  'article',
  'aside',
  'blockquote',
  'details',
  'div',
  'dl',
  'fieldset',
  'figcaption',
  'figure',
  'footer',
  'form',
  'h1',
  'h2',
  'h3',
  'h4',
  'h5',
  'h6',
  'header',
  'hgroup',
  'hr',
  'main',
  'nav',
  'ol',
  'p',
  'pre',
  'section',
  'table',
  'ul',
]);

const TABLE_GROUPS = ['thead', 'tbody', 'tfoot'];
const CLOSES_IN_TABLE: Readonly<Record<string, readonly string[]>> = {
  td: ['td', 'th', 'caption', 'colgroup'],
  th: ['td', 'th', 'caption', 'colgroup'],
  tr: ['tr', 'caption', 'colgroup'],
  thead: [...TABLE_GROUPS, 'tr', 'caption', 'colgroup'],
  tbody: [...TABLE_GROUPS, 'tr', 'caption', 'colgroup'],
  tfoot: [...TABLE_GROUPS, 'tr', 'caption', 'colgroup'],
  colgroup: [...TABLE_GROUPS, 'caption', 'colgroup'],
};

const NAMED_ENTITIES: Readonly<Record<string, string>> = {
  amp: '&',
  lt: '<',
  gt: '>',
  quot: '"',
  apos: "'",
  nbsp: '\u00a0',
  copy: '\u00a9',
  reg: '\u00ae',
  hellip: '\u2026',
  mdash: '\u2014',
  ndash: '\u2013',
  bull: '\u2022',
  middot: '\u00b7',
  laquo: '\u00ab',
  raquo: '\u00bb',
  times: '\u00d7',
  trade: '\u2122',
};

export function decodeHtmlEntities(text: string): string {
  return text.replace(/&(#x[0-9a-f]+|#\d+|[a-z]+);/gi, (match, body: string) => {
    if (body[0] === '#') {
      const code =
        body[1] === 'x' || body[1] === 'X'
          ? Number.parseInt(body.slice(2), 16)
          : Number.parseInt(body.slice(1), 10);
      return Number.isFinite(code) && code > 0 && code <= 0x10ffff
        ? String.fromCodePoint(code)
        : match;
    }
    return NAMED_ENTITIES[body.toLowerCase()] ?? match;
  });
}

/** @internal */
export function escapeHtmlText(text: string): string {
  return text.replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;');
}

/** @internal */
export function escapeHtmlAttr(text: string): string {
  return escapeHtmlText(text).replace(/"/g, '&quot;');
}

/** @internal */
export function flattenHtmlNodesText(nodes: SimpleHtmlNode[]): string {
  let out = '';
  for (let i = 0; i < nodes.length; i++) {
    const n = nodes[i]!;
    out += typeof n === 'string' ? n : flattenHtmlNodesText(n.children);
  }
  return out;
}

function isUnsafeUrl(value: string): boolean {
  const cleaned = value.replace(/[\u0000-\u0020]+/g, '').toLowerCase();
  return cleaned.startsWith('javascript:') || cleaned.startsWith('vbscript:') || cleaned.startsWith('data:text/html');
}

function parseTagAttributes(source: string): Record<string, string> {
  const attrs: Record<string, string> = {};
  const re = /([^\s=/>"']+)(?:\s*=\s*(?:"([^"]*)"|'([^']*)'|([^\s>]+)))?/g;
  let m: RegExpExecArray | null;
  while ((m = re.exec(source))) {
    const rawName = m[1]!;
    if (rawName === '/') continue;
    const name = rawName.toLowerCase();
    // Strip inline DOM event handlers (`onclick`, `onerror`, etc.) for safety
    if (name.startsWith('on') && name.length > 2) continue;
    const val = decodeHtmlEntities(m[2] ?? m[3] ?? m[4] ?? '');
    if ((name === 'href' || name === 'src') && isUnsafeUrl(val)) continue;
    attrs[name] = val;
  }
  return attrs;
}

function collapseHtmlWhitespace(text: string): string {
  return text.replace(/[ \t\n\r\f]+/g, ' ');
}

function findLastStackIndex(stack: SimpleHtmlElement[], predicate: (el: SimpleHtmlElement) => boolean): number {
  for (let i = stack.length - 1; i >= 0; i--) {
    if (predicate(stack[i]!)) return i;
  }
  return -1;
}

/**
 * Minimal, dependency-free, safe HTML fragment parser.
 * Supports nested elements, text nodes, entity decoding, boolean & quoted attributes,
 * and implicit closing rules while stripping `<script>`/`<style>`/`<iframe>`/`on*` handlers
 * and `javascript:` URLs.
 */
export function parseSimpleHtmlFragment(html: string): SimpleHtmlNode[] {
  const root: SimpleHtmlElement = { tag: '#root', attrs: {}, children: [] };
  const stack: SimpleHtmlElement[] = [root];
  const top = (): SimpleHtmlElement => stack[stack.length - 1]!;
  const inPre = (): boolean => stack.some((e) => e.tag === 'pre' || e.tag === 'textarea');

  const closeTag = (tag: string): void => {
    for (let i = stack.length - 1; i > 0; i--) {
      if (stack[i]!.tag === tag) {
        stack.length = i;
        return;
      }
    }
  };

  const pushText = (raw: string): void => {
    if (!raw) return;
    const text = inPre() ? decodeHtmlEntities(raw) : collapseHtmlWhitespace(decodeHtmlEntities(raw));
    if (!text) return;
    const children = top().children;
    const last = children[children.length - 1];
    if (typeof last === 'string') {
      children[children.length - 1] = last + text;
    } else {
      children.push(text);
    }
  };

  const src = html == null ? '' : String(html);
  let i = 0;

  while (i < src.length) {
    const lt = src.indexOf('<', i);
    if (lt === -1) {
      pushText(src.slice(i));
      break;
    }
    if (lt > i) pushText(src.slice(i, lt));

    if (src.startsWith('<!--', lt)) {
      const end = src.indexOf('-->', lt + 4);
      i = end === -1 ? src.length : end + 3;
      continue;
    }
    if (src[lt + 1] === '!' || src[lt + 1] === '?') {
      const end = src.indexOf('>', lt);
      i = end === -1 ? src.length : end + 1;
      continue;
    }

    const closing = src[lt + 1] === '/';
    const nameMatch = /^[a-zA-Z][a-zA-Z0-9-]*/.exec(src.slice(lt + (closing ? 2 : 1)));
    if (!nameMatch) {
      pushText('<');
      i = lt + 1;
      continue;
    }

    const tag = nameMatch[0].toLowerCase();
    let end = lt + (closing ? 2 : 1) + nameMatch[0].length;
    let quote = '';
    for (; end < src.length; end++) {
      const ch = src[end]!;
      if (quote) {
        if (ch === quote) quote = '';
      } else if (ch === '"' || ch === "'") {
        quote = ch;
      } else if (ch === '>') {
        break;
      }
    }

    const rawAttrs = src.slice(lt + (closing ? 2 : 1) + nameMatch[0].length, end);
    i = end < src.length ? end + 1 : src.length;

    if (closing) {
      if (tag === 'br') {
        top().children.push({ tag: 'br', attrs: {}, children: [] });
        continue;
      }
      closeTag(tag);
      continue;
    }

    if (CLOSES_P_TAGS.has(tag) && stack.some((e) => e.tag === 'p')) {
      closeTag('p');
    }
    if (tag === 'li') {
      const listIdx = findLastStackIndex(stack, (e) => e.tag === 'ul' || e.tag === 'ol');
      const liIdx = findLastStackIndex(stack, (e) => e.tag === 'li');
      if (liIdx > listIdx) stack.length = liIdx;
    }
    if (CLOSES_IN_TABLE[tag]) {
      const tableIdx = findLastStackIndex(stack, (e) => e.tag === 'table');
      if (tableIdx > 0) {
        const openIdx = stack.findIndex(
          (e, idx) => idx > tableIdx && CLOSES_IN_TABLE[tag]!.includes(e.tag),
        );
        if (openIdx > 0) stack.length = openIdx;
      }
    }
    if ((tag === 'dt' || tag === 'dd') && (top().tag === 'dt' || top().tag === 'dd')) {
      stack.pop();
    }
    if (tag === 'option' && top().tag === 'option') {
      stack.pop();
    }

    const element: SimpleHtmlElement = {
      tag,
      attrs: parseTagAttributes(rawAttrs),
      children: [],
    };

    if (RAW_TEXT_TAGS.has(tag)) {
      const closeAt = src.toLowerCase().indexOf(`</${tag}`, i);
      const body = src.slice(i, closeAt === -1 ? src.length : closeAt);
      if (closeAt === -1) {
        i = src.length;
      } else {
        const closeEnd = src.indexOf('>', closeAt);
        i = closeEnd === -1 ? src.length : closeEnd + 1;
      }
      if (UNSAFE_DROPPED_TAGS.has(tag)) continue;
      if (body) element.children.push(decodeHtmlEntities(body));
      top().children.push(element);
      continue;
    }

    if (UNSAFE_DROPPED_TAGS.has(tag)) {
      if (!VOID_TAGS.has(tag) && !/\/\s*$/.test(rawAttrs)) {
        const closeAt = src.toLowerCase().indexOf(`</${tag}`, i);
        if (closeAt !== -1) {
          const closeEnd = src.indexOf('>', closeAt);
          i = closeEnd === -1 ? src.length : closeEnd + 1;
        }
      }
      continue;
    }

    top().children.push(element);
    if (!VOID_TAGS.has(tag) && !/\/\s*$/.test(rawAttrs)) {
      stack.push(element);
    }
  }

  return root.children;
}
