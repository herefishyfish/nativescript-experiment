import { findMatchingParen } from './css-tokens.js';
import type { CascadeSortableRule, CssSpecificity, SelectorPart } from './css-types.js';

const ATTR_SELECTOR_RE = /\[([^\]]+)\]/g;
const DEEP_PSEUDO_RE = /:{1,2}(?:v-)?deep\(/g;

/** Canonical key for a hierarchical CSS `@layer` path. */
export function hostLayerPathKey(path: readonly string[]): string {
  return path.join('\u0000');
}

interface HostLayerTreeNode {
  pathKey: string;
  children: HostLayerTreeNode[];
  childMap: Map<string, HostLayerTreeNode>;
}

/**
 * Compute CSS Cascade Level 5 post-order layer ranks from ordered `@layer` declarations.
 * Lower rank = lower normal priority, higher `!important` priority.
 * Unlayered rules use `Number.POSITIVE_INFINITY`.
 */
export function computeHostLayerRanks(
  layerDeclarations: readonly (readonly string[])[],
): Map<string, number> {
  const root: HostLayerTreeNode = {
    pathKey: '',
    children: [],
    childMap: new Map<string, HostLayerTreeNode>(),
  };

  for (const path of layerDeclarations) {
    if (!path || path.length === 0) continue;
    let current = root;
    const prefix: string[] = [];
    for (const rawSeg of path) {
      const seg = rawSeg.trim();
      if (!seg) continue;
      prefix.push(seg);
      let child = current.childMap.get(seg);
      if (!child) {
        child = {
          pathKey: hostLayerPathKey(prefix),
          children: [],
          childMap: new Map<string, HostLayerTreeNode>(),
        };
        current.childMap.set(seg, child);
        current.children.push(child);
      }
      current = child;
    }
  }

  const ranks = new Map<string, number>();
  let nextRank = 0;
  const visit = (node: HostLayerTreeNode): void => {
    for (const child of node.children) {
      visit(child);
    }
    if (node !== root) {
      ranks.set(node.pathKey, nextRank++);
    }
  };
  visit(root);
  return ranks;
}

/** Compares two CSS specificity tuples `[ids, classes, tags]`. */
export function compareSpecificity(a: CssSpecificity, b: CssSpecificity): number {
  if (a[0] !== b[0]) return a[0] - b[0];
  if (a[1] !== b[1]) return a[1] - b[1];
  return a[2] - b[2];
}

/**
 * Compare two rules in CSS Cascade Level 5 order (ascending, last-write-wins).
 * When `important` is `true`, cascade layer order is reversed while specificity & source order remain ascending.
 */
export function compareHostCascadeOrder(
  a: CascadeSortableRule,
  b: CascadeSortableRule,
  important = false,
): number {
  if (a.layerRank !== b.layerRank) {
    if (important) {
      return a.layerRank > b.layerRank ? -1 : 1;
    }
    return a.layerRank < b.layerRank ? -1 : 1;
  }
  const specDiff = compareSpecificity(a.specificity, b.specificity);
  if (specDiff !== 0) return specDiff;
  if (a.sheetRank !== b.sheetRank) return a.sheetRank - b.sheetRank;
  return a.order - b.order;
}

function unwrapDeepPseudos(selector: string): string {
  if (!selector.includes('deep(')) return selector;
  let current = selector;
  let safety = 0;
  while (safety++ < 8) {
    DEEP_PSEUDO_RE.lastIndex = 0;
    const match = DEEP_PSEUDO_RE.exec(current);
    if (!match) break;
    const openIdx = match.index + match[0].length - 1;
    const closeIdx = findMatchingParen(current, openIdx);
    if (closeIdx === -1) break;
    const inner = current.slice(openIdx + 1, closeIdx).trim();
    current = `${current.slice(0, match.index)} ${inner} ${current.slice(closeIdx + 1)}`;
  }
  return current;
}

function extractScopeAttrs(
  raw: string,
  isScopeAttr: (attrName: string) => boolean,
  stripAngular: boolean,
): { rest: string; scopeAttrs: string[]; isNgHost: boolean; rejected: boolean } {
  const scopeAttrs: string[] = [];
  let isNgHost = false;
  let rejected = false;

  const rest = raw
    .replace(ATTR_SELECTOR_RE, (_full, innerRaw: string) => {
      const inner = innerRaw.trim();
      const eqIdx = inner.indexOf('=');
      const attrName = (eqIdx === -1 ? inner : inner.slice(0, eqIdx)).trim();
      if (!attrName) {
        rejected = true;
        return '';
      }
      if (isScopeAttr(attrName)) {
        if (!scopeAttrs.includes(attrName)) scopeAttrs.push(attrName);
        return '';
      }
      if (stripAngular && attrName.startsWith('_ngcontent-')) return '';
      if (stripAngular && attrName.startsWith('_nghost-')) {
        isNgHost = true;
        return '';
      }
      rejected = true;
      return '';
    })
    .trim();

  return { rest, scopeAttrs, isNgHost, rejected };
}

function parseSimpleSelector(
  raw: string,
  directChild: boolean,
  isScopeAttr: (attrName: string) => boolean,
  stripAngular: boolean,
): SelectorPart | null {
  let cleaned = raw.trim();
  if (!cleaned) return null;

  const attrInfo = extractScopeAttrs(cleaned, isScopeAttr, stripAngular);
  if (attrInfo.rejected) return null;
  cleaned = attrInfo.rest;
  const scopeAttrs = attrInfo.scopeAttrs;
  let isHost = attrInfo.isNgHost;
  let isRoot = false;

  if (cleaned.startsWith(':root')) {
    const afterRoot = cleaned.slice(5);
    if (
      afterRoot === '' ||
      afterRoot.startsWith('.') ||
      afterRoot.startsWith('#') ||
      afterRoot.startsWith('[')
    ) {
      isRoot = true;
      cleaned = afterRoot;
    } else {
      return null;
    }
  } else if (cleaned.startsWith(':host')) {
    if (cleaned === ':host') {
      isHost = true;
      cleaned = '';
    } else if (cleaned.startsWith(':host(')) {
      const closeIdx = findMatchingParen(cleaned, 5);
      if (closeIdx === -1) return null;
      const inner = cleaned.slice(6, closeIdx).trim();
      const trailing = cleaned.slice(closeIdx + 1).trim();
      if (trailing.includes(':') || inner.includes(':')) return null;
      const innerAttrs = extractScopeAttrs(inner, isScopeAttr, stripAngular);
      if (innerAttrs.rejected) return null;
      for (const s of innerAttrs.scopeAttrs) {
        if (!scopeAttrs.includes(s)) scopeAttrs.push(s);
      }
      isHost = true;
      cleaned = `${innerAttrs.rest}${trailing}`;
    } else {
      return null;
    }
  }

  // Drop unsupported pseudo-classes/elements (:hover, :active, :focus, :disabled, ::before, etc.)
  if (cleaned.includes(':')) return null;

  if (cleaned === '*') {
    return scopeAttrs.length > 0 || isHost || isRoot
      ? { tag: null, id: null, classes: [], scopeAttrs, isHost, ...(isRoot ? { isRoot: true } : {}), directChild }
      : null;
  }

  let tag: string | null = null;
  let id: string | null = null;
  const classes: string[] = [];

  if (cleaned.length > 0) {
    const firstMarker = cleaned.search(/[.#]/);
    if (firstMarker === -1) {
      if (!/^[a-zA-Z0-9_-]+$/.test(cleaned)) return null;
      tag = cleaned.toLowerCase();
    } else {
      if (firstMarker > 0) {
        const tagPart = cleaned.slice(0, firstMarker);
        if (!/^[a-zA-Z0-9_-]+$/.test(tagPart)) return null;
        tag = tagPart.toLowerCase();
      }
      const tail = cleaned.slice(firstMarker);
      let consumed = 0;
      for (const m of tail.matchAll(/([.#])([a-zA-Z0-9_-]+)/g)) {
        if (m.index !== consumed) return null;
        consumed += m[0].length;
        if (m[1] === '.' && m[2]) classes.push(m[2]);
        else if (m[1] === '#' && m[2]) id = m[2];
      }
      if (consumed !== tail.length) return null;
    }
  }

  if (!tag && !id && classes.length === 0 && scopeAttrs.length === 0 && !isHost && !isRoot) return null;
  return { tag, id, classes, scopeAttrs, isHost, ...(isRoot ? { isRoot: true } : {}), directChild };
}

export function parseSelectorChain(
  rawSelector: string,
  isScopeAttr: (attrName: string) => boolean,
  stripAngular: boolean,
): { chain: SelectorPart[]; specificity: CssSpecificity } | null {
  const normalized = unwrapDeepPseudos(rawSelector).replace(/\s*>\s*/g, ' > ').trim();
  if (!normalized || normalized.startsWith('@') || /[+~]/.test(normalized)) return null;

  const tokens: string[] = [];
  let tokStart = 0;
  let parenDepth = 0;
  let bracketDepth = 0;
  for (let i = 0; i < normalized.length; i++) {
    const ch = normalized.charCodeAt(i);
    if (ch === 40) parenDepth++;
    else if (ch === 41 && parenDepth > 0) parenDepth--;
    else if (ch === 91) bracketDepth++;
    else if (ch === 93 && bracketDepth > 0) bracketDepth--;
    else if (ch <= 32 && parenDepth === 0 && bracketDepth === 0) {
      if (i > tokStart) tokens.push(normalized.slice(tokStart, i));
      tokStart = i + 1;
    }
  }
  if (tokStart < normalized.length) tokens.push(normalized.slice(tokStart));

  const chain: SelectorPart[] = [];
  let nextDirectChild = false;
  for (const tok of tokens) {
    if (tok === '>') {
      if (chain.length === 0 || nextDirectChild) return null;
      nextDirectChild = true;
      continue;
    }
    const part = parseSimpleSelector(tok, nextDirectChild, isScopeAttr, stripAngular);
    nextDirectChild = false;
    if (!part) return null;
    chain.push(part);
  }
  if (chain.length === 0 || nextDirectChild) return null;

  let ids = 0;
  let classes = 0;
  let tags = 0;
  for (const part of chain) {
    if (part.id !== null) ids += 1;
    if (part.isHost) classes += 1;
    if (part.isRoot) classes += 1;
    classes += part.classes.length + part.scopeAttrs.length;
    if (part.tag !== null) tags += 1;
  }
  return { chain, specificity: [ids, classes, tags] };
}
