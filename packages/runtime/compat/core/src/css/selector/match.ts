/**
 * `CssNode` inspection and selector matching against `ParsedSelector` ASTs.
 */

import { normalizeCssType, parseSelectorList } from './parse.js';
import type {
  AttributeSelectorPart,
  CompoundSelector,
  CssNode,
  ParsedSelector,
} from './types.js';

export function getNodeType(node: CssNode): string {
  if (typeof node.cssType === 'string' && node.cssType) {
    return normalizeCssType(node.cssType);
  }
  if (typeof node.nodeName === 'string' && node.nodeName) {
    return normalizeCssType(node.nodeName);
  }
  const ctorName = node.constructor?.name;
  if (typeof ctorName === 'string' && ctorName && ctorName !== 'Object') {
    return normalizeCssType(ctorName);
  }
  return '';
}

function nodeHasClass(node: CssNode, targetClass: string): boolean {
  if (node.cssClasses !== undefined) {
    return node.cssClasses.has(targetClass);
  }
  if (typeof node.className === 'string' && node.className.length > 0) {
    const tokens = node.className.trim().split(/\s+/);
    for (const token of tokens) {
      if (token === targetClass) {
        return true;
      }
    }
  }
  return false;
}

function getSiblingIndexAndCount(
  node: CssNode,
): { index: number; count: number; siblings: readonly CssNode[] | null } | null {
  const parent = node.parent;
  if (!parent) {
    return null;
  }
  if (Array.isArray(parent._children)) {
    const index = parent._children.indexOf(node);
    return index === -1 ? null : { index, count: parent._children.length, siblings: parent._children };
  }
  if (parent.getChildIndex && parent.getChildrenCount) {
    const index = parent.getChildIndex(node);
    if (index === -1) {
      return null;
    }
    return { index, count: parent.getChildrenCount(), siblings: null };
  }
  return null;
}

function getPreviousSibling(node: CssNode): CssNode | null {
  const info = getSiblingIndexAndCount(node);
  if (!info || info.index <= 0) {
    return null;
  }
  if (info.siblings) {
    return info.siblings[info.index - 1] ?? null;
  }
  return node.parent?.getChildAt?.(info.index - 1) ?? null;
}

function getPrecedingSiblings(node: CssNode): CssNode[] {
  const info = getSiblingIndexAndCount(node);
  if (!info || info.index <= 0) {
    return [];
  }
  const result: CssNode[] = [];
  for (let i = info.index - 1; i >= 0; i--) {
    const sib = info.siblings ? info.siblings[i] : node.parent?.getChildAt?.(i);
    if (sib) {
      result.push(sib);
    }
  }
  return result;
}

function matchesAttribute(node: CssNode, attr: AttributeSelectorPart): boolean {
  const rawVal = (node as Readonly<Record<string, unknown>>)[attr.name];
  if (rawVal === undefined || rawVal === null) {
    return false;
  }
  if (attr.operator === '') {
    // `[attr]` existence check: in NativeScript, boolean `false` does not match `[attr]`
    return rawVal !== false;
  }

  let actual = String(rawVal);
  let expected = attr.value ?? '';
  if (attr.caseInsensitive) {
    actual = actual.toLowerCase();
    expected = expected.toLowerCase();
  }

  switch (attr.operator) {
    case '=':
      return actual === expected;
    case '~=':
      if (!expected || /\s/.test(expected)) {
        return false;
      }
      return actual.split(/\s+/).includes(expected);
    case '|=':
      return actual === expected || actual.startsWith(`${expected}-`);
    case '^=':
      return expected.length > 0 && actual.startsWith(expected);
    case '$=':
      return expected.length > 0 && actual.endsWith(expected);
    case '*=':
      return expected.length > 0 && actual.includes(expected);
    default:
      return false;
  }
}

function matchesNth(pos1Based: number, a: number, b: number): boolean {
  if (a === 0) return pos1Based === b;
  const diff = pos1Based - b;
  if (a > 0) return diff >= 0 && diff % a === 0;
  return diff <= 0 && diff % a === 0;
}

function matchesSimplePseudoClass(
  node: CssNode,
  name: string,
  getPseudoClasses?: (n: CssNode) => ReadonlySet<string> | undefined,
): boolean {
  const pseudoSet = getPseudoClasses?.(node) ?? node.cssPseudoClasses;
  if (pseudoSet && pseudoSet.has(name)) {
    return true;
  }

  // Structural & state fallbacks when not explicitly stored in `cssPseudoClasses`
  switch (name) {
    case 'hover':
      return Boolean(pseudoSet?.has('hovered'));
    case 'hovered':
      return Boolean(pseudoSet?.has('hover'));
    case 'active':
      return Boolean(pseudoSet?.has('pressed') || pseudoSet?.has('highlighted'));
    case 'focus':
      return Boolean(pseudoSet?.has('focused'));
    case 'focus-visible':
      return (
        node.focusVisible === true ||
        node.isFocusVisible === true ||
        Boolean(pseudoSet?.has('focus-visible'))
      );
    case 'focus-within': {
      const checkFocused = (target: CssNode): boolean => {
        const set = getPseudoClasses?.(target) ?? target.cssPseudoClasses;
        if (
          set?.has('focus') ||
          set?.has('focused') ||
          set?.has('focus-visible') ||
          target.focusVisible === true ||
          target.isFocusVisible === true
        ) {
          return true;
        }
        if (Array.isArray(target._children)) {
          for (let i = 0; i < target._children.length; i++) {
            if (checkFocused(target._children[i]!)) return true;
          }
        } else if (typeof target.getChildrenCount === 'function' && typeof target.getChildAt === 'function') {
          const count = target.getChildrenCount();
          for (let i = 0; i < count; i++) {
            const child = target.getChildAt(i);
            if (child && checkFocused(child)) return true;
          }
        }
        return false;
      };
      return checkFocused(node);
    }
    case 'root':
      return (
        node.parent == null ||
        node.isRoot === true ||
        nodeHasClass(node, 'ns-root')
      );
    case 'disabled':
      return node.isEnabled === false;
    case 'enabled':
      return node.isEnabled !== false;
    case 'checked':
      return node.checked === true;
    case 'first-child': {
      const info = getSiblingIndexAndCount(node);
      return info !== null && info.index === 0;
    }
    case 'last-child': {
      const info = getSiblingIndexAndCount(node);
      return info !== null && info.index === info.count - 1;
    }
    case 'only-child': {
      const info = getSiblingIndexAndCount(node);
      return info !== null && info.count === 1;
    }
    case 'empty': {
      if (Array.isArray(node._children)) {
        return node._children.length === 0;
      }
      if (typeof node.getChildrenCount === 'function') {
        return node.getChildrenCount() === 0;
      }
      return true;
    }
    default:
      return false;
  }
}

function matchesCompound(
  node: CssNode,
  compound: CompoundSelector,
  getPseudoClasses?: (n: CssNode) => ReadonlySet<string> | undefined,
): boolean {
  if (compound.type !== undefined && getNodeType(node) !== compound.type) {
    return false;
  }

  if (compound.id !== undefined && node.id !== compound.id) {
    return false;
  }

  for (const cls of compound.classes) {
    if (!nodeHasClass(node, cls)) {
      return false;
    }
  }

  for (const attr of compound.attributes) {
    if (!matchesAttribute(node, attr)) {
      return false;
    }
  }

  for (const pseudo of compound.pseudoClasses) {
    if (pseudo.kind === 'simple') {
      if (!matchesSimplePseudoClass(node, pseudo.name, getPseudoClasses)) {
        return false;
      }
    } else if (pseudo.kind === 'nth-child' || pseudo.kind === 'nth-last-child') {
      const info = getSiblingIndexAndCount(node);
      if (!info) {
        return false;
      }
      const pos = pseudo.kind === 'nth-child' ? info.index + 1 : info.count - info.index;
      if (!matchesNth(pos, pseudo.a, pseudo.b)) {
        return false;
      }
    } else if (pseudo.kind === 'not') {
      for (const inner of pseudo.selectors) {
        if (matchesParsedSelector(node, inner, getPseudoClasses)) {
          return false;
        }
      }
    } else {
      // `:is(...)` or `:where(...)`
      let anyMatched = false;
      for (const inner of pseudo.selectors) {
        if (matchesParsedSelector(node, inner, getPseudoClasses)) {
          anyMatched = true;
          break;
        }
      }
      if (!anyMatched) {
        return false;
      }
    }
  }

  return true;
}

function matchFromIndex(
  node: CssNode,
  selector: ParsedSelector,
  compoundIndex: number,
  getPseudoClasses?: (n: CssNode) => ReadonlySet<string> | undefined,
): boolean {
  const compound = selector.compounds[compoundIndex];
  if (!compound || !matchesCompound(node, compound, getPseudoClasses)) {
    return false;
  }

  if (compoundIndex === 0) {
    return true;
  }

  const combinator = selector.combinators[compoundIndex - 1];
  switch (combinator) {
    case '>': {
      const parent = node.parent;
      return parent != null && matchFromIndex(parent, selector, compoundIndex - 1, getPseudoClasses);
    }
    case ' ': {
      let ancestor = node.parent;
      while (ancestor != null) {
        if (matchFromIndex(ancestor, selector, compoundIndex - 1, getPseudoClasses)) {
          return true;
        }
        ancestor = ancestor.parent;
      }
      return false;
    }
    case '+': {
      const prev = getPreviousSibling(node);
      return prev != null && matchFromIndex(prev, selector, compoundIndex - 1, getPseudoClasses);
    }
    case '~': {
      const siblings = getPrecedingSiblings(node);
      for (const sib of siblings) {
        if (matchFromIndex(sib, selector, compoundIndex - 1, getPseudoClasses)) {
          return true;
        }
      }
      return false;
    }
    default:
      return false;
  }
}

/** Match a `CssNode` (e.g. `ViewBase`) against a `ParsedSelector`. */
export function matchesParsedSelector(
  node: CssNode,
  selector: ParsedSelector,
  getPseudoClasses?: (n: CssNode) => ReadonlySet<string> | undefined,
): boolean {
  if (selector.pseudoElement !== undefined) {
    return false;
  }
  return matchFromIndex(node, selector, selector.compounds.length - 1, getPseudoClasses);
}

/** Match a `CssNode` against a pseudo-element `ParsedSelector` (e.g. `::before` or `::after`). */
export function matchesPseudoElementSelector(
  node: CssNode,
  selector: ParsedSelector,
  pseudoElement: string,
  getPseudoClasses?: (n: CssNode) => ReadonlySet<string> | undefined,
): boolean {
  if (selector.pseudoElement !== pseudoElement.toLowerCase()) {
    return false;
  }
  return matchFromIndex(node, selector, selector.compounds.length - 1, getPseudoClasses);
}

/** Match a `CssNode` against a parsed selector list. */
export function matchesSelectorList(
  node: CssNode,
  selectors: readonly ParsedSelector[],
  getPseudoClasses?: (n: CssNode) => ReadonlySet<string> | undefined,
): boolean {
  for (const sel of selectors) {
    if (matchesParsedSelector(node, sel, getPseudoClasses)) {
      return true;
    }
  }
  return false;
}

/** Match a `CssNode` against a CSS selector string (supports comma-separated selector lists). */
export function matchesSelector(
  node: CssNode,
  selectorText: string,
  getPseudoClasses?: (n: CssNode) => ReadonlySet<string> | undefined,
): boolean {
  const list = parseSelectorList(selectorText);
  return matchesSelectorList(node, list, getPseudoClasses);
}
