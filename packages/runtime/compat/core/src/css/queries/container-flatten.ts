/**
 * `@container` block flattening (bridges `@container` cleanly into `parseCss`).
 */

export const CONTAINER_QUERY_MARKER = '--__ns-container-query__';

function skipCssToken(css: string, i: number): number {
  const ch = css[i];
  if (ch === '\\') return i + 2;
  if (ch === '/' && css[i + 1] === '*') {
    const end = css.indexOf('*/', i + 2);
    return end < 0 ? css.length : end + 2;
  }
  if (ch !== '"' && ch !== "'") return i;
  for (let j = i + 1; j < css.length; j++) {
    if (css[j] === '\\') j++;
    else if (css[j] === ch) return j + 1;
  }
  return css.length;
}

interface CssStatement {
  text?: string;
  head?: string;
  body?: string;
}

function splitCssStatements(css: string): CssStatement[] {
  const out: CssStatement[] = [];
  let start = 0;
  let round = 0;
  for (let i = 0; i < css.length; ) {
    const next = skipCssToken(css, i);
    if (next !== i) {
      i = next;
      continue;
    }
    const ch = css[i];
    if (ch === '(' || ch === '[') round++;
    else if (ch === ')' || ch === ']') round = Math.max(0, round - 1);
    else if (ch === ';' && round <= 0) {
      out.push({ text: css.slice(start, i + 1) });
      start = i + 1;
    } else if (ch === '{') {
      let depth = 1;
      let end = i + 1;
      while (end < css.length && depth > 0) {
        const after = skipCssToken(css, end);
        if (after !== end) {
          end = after;
          continue;
        }
        if (css[end] === '{') depth++;
        else if (css[end] === '}') depth--;
        end++;
      }
      out.push({
        head: css.slice(start, i),
        body: css.slice(i + 1, depth ? end : end - 1),
      });
      start = i = end;
      round = 0;
      continue;
    }
    i++;
  }
  if (start < css.length) out.push({ text: css.slice(start) });
  return out;
}

const stripInlineComments = (text: string) => text.replace(/\/\*[^]*?\*\//g, ' ');
const atRuleName = (head: string) =>
  (/^\s*@([\w-]+)/.exec(stripInlineComments(head)) ?? [])[1]?.toLowerCase();
const containerQueryArg = (head: string) =>
  stripInlineComments(head)
    .replace(/^\s*@container\b/i, '')
    .replace(/\s+/g, ' ')
    .trim();

function formatMarkers(queries: readonly string[]): string {
  if (queries.length === 0) return '';
  return `${CONTAINER_QUERY_MARKER}: ${queries.join(' \u001f ')}; `;
}

function flattenStyleRule(head: string, body: string, queries: readonly string[]): string {
  let own = '';
  let nested = '';
  for (const stmt of splitCssStatements(body)) {
    if (stmt.text !== undefined) {
      own += stmt.text;
    } else if (stmt.head !== undefined && stmt.body !== undefined) {
      if (atRuleName(stmt.head) === 'container') {
        nested += flattenStyleRule(head.trim(), stmt.body, [
          ...queries,
          containerQueryArg(stmt.head),
        ]);
      } else {
        own += `${stmt.head}{${flattenBlock(stmt.body, [])}}`;
      }
    }
  }
  return `${head}{ ${formatMarkers(queries)}${own.trim()} }${nested ? `\n${nested}` : ''}`;
}

function flattenBlock(css: string, queries: readonly string[]): string {
  let out = '';
  for (const stmt of splitCssStatements(css)) {
    if (stmt.text !== undefined) {
      out += stmt.text;
      continue;
    }
    if (stmt.head === undefined || stmt.body === undefined) continue;
    const at = atRuleName(stmt.head);
    if (at === 'container') {
      out += flattenBlock(stmt.body, [...queries, containerQueryArg(stmt.head)]);
    } else if (at === 'media' || at === 'supports' || at === 'layer' || at === 'document') {
      out += `${stmt.head}{${flattenBlock(stmt.body, queries)}}`;
    } else if (at) {
      out += `${stmt.head}{${stmt.body}}`;
    } else {
      out += flattenStyleRule(stmt.head, stmt.body, queries);
    }
  }
  return out;
}

/**
 * Flatten `@container` blocks in a CSS stylesheet into standard rules annotated with
 * `CONTAINER_QUERY_MARKER` so `parseCss` preserves every rule inside `@container`
 * (including nested `@container` and `@container` inside `@media`/`@layer`).
 */
export function flattenContainerRules(css: string): string {
  if (!css || !/@container\b/i.test(css)) {
    return css;
  }
  return flattenBlock(css, []);
}
