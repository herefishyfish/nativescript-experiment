/**
 * Zero-dependency, tree-shakeable CSS selector parser, specificity calculator,
 * and `ViewBase`-compatible selector matcher for `@ns-experiment/compat`.
 *
 * Supports:
 * - Universal (`*`), type (`Label`, case-insensitive), `.class` (with CSS escapes), `#id`
 * - Attribute selectors: `[attr]`, `[attr=val]`, `[attr~=val]`, `[attr|=val]`,
 *   `[attr^=val]`, `[attr$=val]`, `[attr*=val]` (with optional `i`/`s` flags)
 * - Pseudo-classes: `:highlighted`, `:pressed`, `:active`, `:hovered`, `:disabled`,
 *   `:enabled`, `:checked`, `:focus`, `:first-child`, `:last-child`, arbitrary `:state`,
 *   and functional `:not(...)`, `:is(...)`, `:where(...)`
 * - Combinators: descendant (` `), direct child (`>`), adjacent sibling (`+`),
 *   general sibling (`~`)
 * - Comma-separated selector lists and exact CSS specificity ordering
 *
 * No side effects on import.
 */

import { findClosingParenthesis, splitTopLevel, type CssDeclaration } from './parser.js';

export type SpecificityTuple = readonly [ids: number, classes: number, types: number];

export type CombinatorType = ' ' | '>' | '+' | '~';

export type AttributeOperator = '' | '=' | '~=' | '|=' | '^=' | '$=' | '*=';

export interface AttributeSelectorPart {
  name: string;
  operator: AttributeOperator;
  value?: string | undefined;
  caseInsensitive?: boolean | undefined;
}

export type PseudoClassPart =
  | { kind: 'simple'; name: string }
  | { kind: 'nth-child'; a: number; b: number }
  | { kind: 'nth-last-child'; a: number; b: number }
  | { kind: 'not' | 'is' | 'where'; selectors: ParsedSelector[] };

export interface CompoundSelector {
  universal: boolean;
  type?: string | undefined;
  id?: string | undefined;
  classes: string[];
  attributes: AttributeSelectorPart[];
  pseudoClasses: PseudoClassPart[];
  /** Optional pseudo-element (e.g. `'before'`, `'after'`). */
  pseudoElement?: string | undefined;
}

export interface ParsedSelector {
  /** Raw trimmed selector string. */
  raw: string;
  /** Compound selectors from left (outermost ancestor/sibling) to right (subject). */
  compounds: CompoundSelector[];
  /** Combinators between compounds: `combinators[i]` connects `compounds[i]` to `compounds[i + 1]`. */
  combinators: CombinatorType[];
  /** CSS specificity tuple `[ids, classes/attrs/pseudos, types]`. */
  specificityTuple: SpecificityTuple;
  /** Numeric specificity suitable for ascending cascade sorting. */
  specificity: number;
  /** True if matching depends on attributes or pseudo-classes. */
  dynamic: boolean;
  /** Subject pseudo-element (`'before'`, `'after'`, etc.) if present. */
  pseudoElement?: string | undefined;
}

/** Minimal node contract implemented by `ViewBase` and lightweight query objects. */
export interface CssNode {
  parent?: CssNode | null | undefined;
  id?: string | undefined;
  className?: string | undefined;
  cssType?: string | undefined;
  nodeName?: string | undefined;
  cssClasses?: Set<string> | undefined;
  cssPseudoClasses?: Set<string> | undefined;
  isEnabled?: boolean | undefined;
  checked?: boolean | undefined;
  focusVisible?: boolean | undefined;
  isFocusVisible?: boolean | undefined;
  _children?: readonly CssNode[] | undefined;
  getChildIndex?(node: CssNode): number;
  getChildAt?(index: number): CssNode | undefined;
  getChildrenCount?(): number;
}

export enum SelectorTier {
  Application = 0,
  Local = 1,
}

export interface RuleSet {
  selectors: string[];
  declarations: CssDeclaration[];
  tag?: string | number | undefined;
  scopedTag?: string | null | undefined;
  mediaQueryString?: string | string[] | undefined;
  /** Enclosing `@container` query preludes (all must hold for this ruleset to match). */
  containerQueries?: string[] | undefined;
  animations?: unknown[] | undefined;
  /** Hierarchical CSS `@layer` path segments (e.g. `['framework', 'base']`), or `undefined` when unlayered. */
  layer?: readonly string[] | undefined;
}

/** Canonical lookup key for a hierarchical `@layer` path. */
export function layerPathToKey(path: readonly string[]): string {
  return path.join('\u0000');
}

interface LayerTreeNode {
  name: string;
  pathKey: string;
  children: LayerTreeNode[];
  childMap: Map<string, LayerTreeNode>;
}

/**
 * Compute CSS Cascade Level 5 post-order layer ranks from ordered `@layer` declarations.
 *
 * Lower rank = lower priority for normal declarations, higher priority for `!important`.
 * Sub-layers always receive lower ranks than direct rules in their parent layer.
 * Unlayered rules use `Number.POSITIVE_INFINITY` (highest normal priority, lowest `!important` priority).
 */
export function computeCascadeLayerRanks(
  layerDeclarations: readonly (readonly string[])[],
): Map<string, number> {
  const root: LayerTreeNode = {
    name: '',
    pathKey: '',
    children: [],
    childMap: new Map<string, LayerTreeNode>(),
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
          name: seg,
          pathKey: layerPathToKey(prefix),
          children: [],
          childMap: new Map<string, LayerTreeNode>(),
        };
        current.childMap.set(seg, child);
        current.children.push(child);
      }
      current = child;
    }
  }

  const ranks = new Map<string, number>();
  let nextRank = 0;
  const visit = (node: LayerTreeNode): void => {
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

export class SelectorCore {
  readonly selector: ParsedSelector;
  readonly ruleset: RuleSet;
  readonly pos: number;
  readonly tier: SelectorTier;
  /** CSS Cascade Level 5 layer rank (`Number.POSITIVE_INFINITY` when unlayered). */
  readonly layerRank: number;

  constructor(
    selector: ParsedSelector,
    ruleset: RuleSet,
    pos: number,
    tier: SelectorTier = SelectorTier.Local,
    layerRank: number = Number.POSITIVE_INFINITY,
  ) {
    this.selector = selector;
    this.ruleset = ruleset;
    this.pos = pos;
    this.tier = tier;
    this.layerRank = layerRank;
  }

  get specificity(): number {
    return this.selector.specificity;
  }

  get specificityTuple(): SpecificityTuple {
    return this.selector.specificityTuple;
  }

  get dynamic(): boolean {
    return this.selector.dynamic;
  }

  match(node: CssNode, getPseudoClasses?: (n: CssNode) => ReadonlySet<string> | undefined): boolean {
    return matchesParsedSelector(node, this.selector, getPseudoClasses);
  }
}

/* ============================================================================
 * CSS identifier escape unescaping
 * ============================================================================ */

/**
 * Unescape CSS escape sequences inside an identifier (e.g. `test-1\/2` -> `test-1/2`,
 * `\61 f` -> `af`, `\1F642` -> `🙂`).
 */
export function unescapeCssIdent(raw: string): string {
  if (!raw.includes('\\')) {
    return raw;
  }

  let out = '';
  let i = 0;
  const len = raw.length;

  while (i < len) {
    const ch = raw[i]!;
    if (ch !== '\\' || i + 1 >= len) {
      out += ch;
      i++;
      continue;
    }

    i++; // skip '\'
    let hex = '';
    while (i < len && hex.length < 6 && /[0-9a-fA-F]/.test(raw[i]!)) {
      hex += raw[i]!;
      i++;
    }

    if (hex.length > 0) {
      // CSS spec: a single whitespace character after a hex escape is consumed as a delimiter
      if (i < len && /[ \t\r\n\f]/.test(raw[i]!)) {
        if (raw[i] === '\r' && raw[i + 1] === '\n') {
          i += 2;
        } else {
          i++;
        }
      }
      const codePoint = Number.parseInt(hex, 16);
      if (codePoint > 0 && codePoint <= 0x10ffff) {
        out += String.fromCodePoint(codePoint);
      } else {
        out += '\uFFFD';
      }
    } else {
      out += raw[i]!;
      i++;
    }
  }

  return out;
}

/* ============================================================================
 * Specificity computation & comparison
 * ============================================================================ */

export function specificityToNumber(tuple: SpecificityTuple): number {
  const a = Math.min(0xff, Math.max(0, tuple[0]));
  const b = Math.min(0xff, Math.max(0, tuple[1]));
  const c = Math.min(0xff, Math.max(0, tuple[2]));
  return a * 0x10000 + b * 0x100 + c;
}

export function compareSpecificity(a: SpecificityTuple, b: SpecificityTuple): number {
  if (a[0] !== b[0]) return a[0] - b[0];
  if (a[1] !== b[1]) return a[1] - b[1];
  return a[2] - b[2];
}

function addSpecificity(a: SpecificityTuple, b: SpecificityTuple): SpecificityTuple {
  return [a[0] + b[0], a[1] + b[1], a[2] + b[2]];
}

function maxSpecificity(list: readonly ParsedSelector[]): SpecificityTuple {
  let best: SpecificityTuple = [0, 0, 0];
  for (const sel of list) {
    if (compareSpecificity(sel.specificityTuple, best) > 0) {
      best = sel.specificityTuple;
    }
  }
  return best;
}

function computeCompoundSpecificity(compound: CompoundSelector): SpecificityTuple {
  let ids = compound.id !== undefined ? 1 : 0;
  let classes = compound.classes.length + compound.attributes.length;
  let types = (compound.type !== undefined ? 1 : 0) + (compound.pseudoElement !== undefined ? 1 : 0);

  for (const pseudo of compound.pseudoClasses) {
    if (pseudo.kind === 'simple' || pseudo.kind === 'nth-child' || pseudo.kind === 'nth-last-child') {
      classes += 1;
    } else if (pseudo.kind === 'where') {
      // `:where(...)` always has zero specificity (CSS Selectors Level 4).
    } else {
      // `:not(...)` and `:is(...)` take the highest specificity among their selector arguments.
      const inner = maxSpecificity(pseudo.selectors);
      ids += inner[0];
      classes += inner[1];
      types += inner[2];
    }
  }

  return [ids, classes, types];
}

/** Calculate CSS specificity `[ids, classes/attrs/pseudos, types]` for a selector string or parsed selector. */
export function calculateSpecificity(selector: string | ParsedSelector): SpecificityTuple {
  if (typeof selector !== 'string') {
    return selector.specificityTuple;
  }
  const parsed = parseSelector(selector);
  return parsed ? parsed.specificityTuple : [0, 0, 0];
}

/**
 * Normal CSS Cascade Level 5 comparator for `SelectorCore`:
 * layer rank ascending (earlier layers < later layers < unlayered `Infinity`),
 * then specificity ascending, then tier, then source position.
 */
export function compareSelectors(a: SelectorCore, b: SelectorCore): number {
  if (a.layerRank !== b.layerRank) {
    return a.layerRank < b.layerRank ? -1 : 1;
  }
  const specDiff = compareSpecificity(a.specificityTuple, b.specificityTuple);
  if (specDiff !== 0) {
    return specDiff;
  }
  if (a.tier !== b.tier) {
    return a.tier - b.tier;
  }
  return a.pos - b.pos;
}

/**
 * `!important` CSS Cascade Level 5 comparator for `SelectorCore`:
 * layer rank REVERSED (unlayered `Infinity` < later layers < earlier layers),
 * then specificity ascending, then tier, then source position.
 */
export function compareImportantSelectors(a: SelectorCore, b: SelectorCore): number {
  if (a.layerRank !== b.layerRank) {
    return a.layerRank > b.layerRank ? -1 : 1;
  }
  const specDiff = compareSpecificity(a.specificityTuple, b.specificityTuple);
  if (specDiff !== 0) {
    return specDiff;
  }
  if (a.tier !== b.tier) {
    return a.tier - b.tier;
  }
  return a.pos - b.pos;
}

/* ============================================================================
 * Selector Parser
 * ============================================================================ */

function readIdent(input: string, start: number): { value: string; next: number } {
  let i = start;
  const len = input.length;

  while (i < len) {
    const ch = input[i]!;
    if (ch === '\\' && i + 1 < len) {
      i++;
      let hexCount = 0;
      while (i < len && hexCount < 6 && /[0-9a-fA-F]/.test(input[i]!)) {
        i++;
        hexCount++;
      }
      if (hexCount > 0) {
        if (i < len && /[ \t\r\n\f]/.test(input[i]!)) {
          if (input[i] === '\r' && input[i + 1] === '\n') {
            i += 2;
          } else {
            i++;
          }
        }
      } else {
        i++;
      }
      continue;
    }

    // Stop at selector delimiters
    if (/[\s.#:\[\]>+~,*()]/.test(ch)) {
      break;
    }
    i++;
  }

  return { value: unescapeCssIdent(input.slice(start, i)), next: i };
}

function parseAttributePart(
  input: string,
  openBracketIdx: number,
): { part: AttributeSelectorPart; next: number } | null {
  let i = openBracketIdx + 1;
  const len = input.length;

  while (i < len && /\s/.test(input[i]!)) i++;
  const nameStart = i;
  while (i < len && !/[\s\]=~|^$*]/.test(input[i]!)) {
    if (input[i] === '\\' && i + 1 < len) {
      i += 2;
      continue;
    }
    i++;
  }
  const name = unescapeCssIdent(input.slice(nameStart, i));
  if (!name) {
    return null;
  }

  while (i < len && /\s/.test(input[i]!)) i++;
  if (i >= len) {
    return null;
  }

  if (input[i] === ']') {
    return {
      part: { name, operator: '' },
      next: i + 1,
    };
  }

  let operator: AttributeOperator = '';
  const ch = input[i]!;
  if (ch === '=') {
    operator = '=';
    i++;
  } else if ((ch === '~' || ch === '|' || ch === '^' || ch === '$' || ch === '*') && input[i + 1] === '=') {
    operator = `${ch}=` as AttributeOperator;
    i += 2;
  } else {
    return null;
  }

  while (i < len && /\s/.test(input[i]!)) i++;
  if (i >= len) {
    return null;
  }

  let value = '';
  if (input[i] === '"' || input[i] === "'") {
    const quote = input[i]!;
    i++;
    const valStart = i;
    while (i < len && input[i] !== quote) {
      if (input[i] === '\\' && i + 1 < len) {
        i += 2;
        continue;
      }
      i++;
    }
    value = unescapeCssIdent(input.slice(valStart, i));
    if (i < len && input[i] === quote) {
      i++;
    }
  } else {
    const valStart = i;
    while (i < len && !/[\s\]]/.test(input[i]!)) {
      if (input[i] === '\\' && i + 1 < len) {
        i += 2;
        continue;
      }
      i++;
    }
    value = unescapeCssIdent(input.slice(valStart, i));
  }

  while (i < len && /\s/.test(input[i]!)) i++;

  let caseInsensitive = false;
  if (i < len && (input[i] === 'i' || input[i] === 'I')) {
    caseInsensitive = true;
    i++;
    while (i < len && /\s/.test(input[i]!)) i++;
  } else if (i < len && (input[i] === 's' || input[i] === 'S')) {
    i++;
    while (i < len && /\s/.test(input[i]!)) i++;
  }

  if (i >= len || input[i] !== ']') {
    return null;
  }

  return {
    part: { name, operator, value, caseInsensitive },
    next: i + 1,
  };
}

function isCompoundDynamic(compound: CompoundSelector): boolean {
  if (compound.attributes.length > 0) {
    return true;
  }
  for (const pseudo of compound.pseudoClasses) {
    if (pseudo.kind === 'simple' || pseudo.kind === 'nth-child' || pseudo.kind === 'nth-last-child') {
      return true;
    }
    if (pseudo.selectors.some((s) => s.dynamic)) {
      return true;
    }
  }
  return false;
}

/** Parse a single complex CSS selector (no top-level commas). Returns `null` if invalid. */
export function parseSelector(rawSelector: string): ParsedSelector | null {
  const raw = rawSelector.trim();
  if (!raw) {
    return null;
  }

  const compounds: CompoundSelector[] = [];
  const combinators: CombinatorType[] = [];
  let i = 0;
  const len = raw.length;

  while (i < len) {
    const compound: CompoundSelector = {
      universal: false,
      classes: [],
      attributes: [],
      pseudoClasses: [],
    };

    let matchedPart = false;

    while (i < len) {
      const ch = raw[i]!;

      // Combinator or whitespace terminates current compound selector
      if (/\s/.test(ch) || ch === '>' || ch === '+' || ch === '~') {
        break;
      }

      if (ch === '*') {
        compound.universal = true;
        matchedPart = true;
        i++;
        continue;
      }

      if (ch === '.') {
        i++;
        const ident = readIdent(raw, i);
        if (!ident.value) {
          return null;
        }
        compound.classes.push(ident.value);
        matchedPart = true;
        i = ident.next;
        continue;
      }

      if (ch === '#') {
        i++;
        const ident = readIdent(raw, i);
        if (!ident.value) {
          return null;
        }
        compound.id = ident.value;
        matchedPart = true;
        i = ident.next;
        continue;
      }

      if (ch === '[') {
        const attrRes = parseAttributePart(raw, i);
        if (!attrRes) {
          return null;
        }
        compound.attributes.push(attrRes.part);
        matchedPart = true;
        i = attrRes.next;
        continue;
      }

      if (ch === ':') {
        i++;
        let isDoubleColon = false;
        if (i < len && raw[i] === ':') {
          isDoubleColon = true;
          i++;
        }
        const ident = readIdent(raw, i);
        if (!ident.value) {
          return null;
        }
        const pseudoName = ident.value.toLowerCase();
        i = ident.next;

        if (i < len && raw[i] === '(') {
          const closeParen = findClosingParenthesis(raw, i);
          if (closeParen === -1) {
            return null;
          }
          const innerStr = raw.slice(i + 1, closeParen).trim();
          i = closeParen + 1;

          if (pseudoName === 'not') {
            // W3C Selectors Level 4: `:not()` takes an unforgiving selector list
            const rawItems = splitTopLevel(innerStr, ',');
            const innerList: ParsedSelector[] = [];
            for (const item of rawItems) {
              const parsed = parseSelector(item);
              if (!parsed) {
                return null;
              }
              innerList.push(parsed);
            }
            if (innerList.length === 0) {
              return null;
            }
            compound.pseudoClasses.push({
              kind: 'not',
              selectors: innerList,
            });
          } else if (pseudoName === 'is' || pseudoName === 'where') {
            // W3C Selectors Level 4: `:is()` and `:where()` take a forgiving selector list
            const innerList = parseSelectorList(innerStr);
            compound.pseudoClasses.push({
              kind: pseudoName,
              selectors: innerList,
            });
          } else if (pseudoName === 'nth-child' || pseudoName === 'nth-last-child') {
            const nth = parseNthExpression(innerStr);
            if (!nth) {
              return null;
            }
            compound.pseudoClasses.push({
              kind: pseudoName,
              a: nth.a,
              b: nth.b,
            });
          } else {
            // Preserve unknown functional pseudo-class as simple name
            compound.pseudoClasses.push({ kind: 'simple', name: `${pseudoName}(${innerStr})` });
          }
        } else if (
          isDoubleColon ||
          pseudoName === 'before' ||
          pseudoName === 'after'
        ) {
          compound.pseudoElement = pseudoName;
        } else {
          compound.pseudoClasses.push({ kind: 'simple', name: pseudoName });
        }
        matchedPart = true;
        continue;
      }

      // Type selector (e.g. `Label`, `Button`, `StackLayout`)
      const ident = readIdent(raw, i);
      if (!ident.value) {
        return null;
      }
      compound.type = normalizeCssType(ident.value);
      matchedPart = true;
      i = ident.next;
    }

    if (!matchedPart) {
      return null;
    }

    compounds.push(compound);

    // Check for combinator before next compound
    let sawWhitespace = false;
    while (i < len && /\s/.test(raw[i]!)) {
      sawWhitespace = true;
      i++;
    }
    if (i >= len) {
      break;
    }

    const nextCh = raw[i]!;
    if (nextCh === '>' || nextCh === '+' || nextCh === '~') {
      combinators.push(nextCh);
      i++;
      while (i < len && /\s/.test(raw[i]!)) {
        i++;
      }
      if (i >= len) {
        // Trailing combinator is invalid
        return null;
      }
    } else if (sawWhitespace) {
      combinators.push(' ');
    } else {
      return null;
    }
  }

  if (compounds.length === 0) {
    return null;
  }

  let totalSpec: SpecificityTuple = [0, 0, 0];
  let dynamic = false;
  for (const compound of compounds) {
    totalSpec = addSpecificity(totalSpec, computeCompoundSpecificity(compound));
    if (isCompoundDynamic(compound)) {
      dynamic = true;
    }
  }

  const subjectPseudoElement = compounds[compounds.length - 1]?.pseudoElement;

  return {
    raw,
    compounds,
    combinators,
    specificityTuple: totalSpec,
    specificity: specificityToNumber(totalSpec),
    dynamic,
    ...(subjectPseudoElement !== undefined ? { pseudoElement: subjectPseudoElement } : {}),
  };
}

/** Parse a comma-separated CSS selector list (e.g. `Button, Label.primary`). */
export function parseSelectorList(selectorList: string): ParsedSelector[] {
  const parts = splitTopLevel(selectorList, ',');
  const results: ParsedSelector[] = [];
  for (const part of parts) {
    const parsed = parseSelector(part);
    if (parsed) {
      results.push(parsed);
    }
  }
  return results;
}

/* ============================================================================
 * Node Inspection & Selector Matching
 * ============================================================================ */

/**
 * Normalize CSS type selector / node `cssType` names matching `@nativescript/core`
 * hyphen-stripping semantics (e.g. `dp-virtual-list`, `dpvirtual-list`, `DpVirtualList`,
 * and `stack-layout` / `StackLayout` all normalize to the same canonical key).
 */
export function normalizeCssType(raw: string): string {
  const lower = raw.toLowerCase();
  return lower.indexOf('-') === -1 ? lower : lower.replace(/-/g, '');
}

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

function getSiblingIndexAndCount(node: CssNode): { index: number; count: number; siblings: readonly CssNode[] | null } | null {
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
  const rawVal = (node as Record<string, unknown>)[attr.name];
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

function parseNthExpression(raw: string): { a: number; b: number } | null {
  const s = raw.replace(/\s+/g, '').toLowerCase();
  if (!s) return null;
  if (s === 'odd') return { a: 2, b: 1 };
  if (s === 'even') return { a: 2, b: 0 };
  if (/^[+-]?\d+$/.test(s)) {
    return { a: 0, b: Number.parseInt(s, 10) };
  }
  const m = /^([+-]?\d*)n([+-]\d+)?$/.exec(s);
  if (!m) return null;
  const aStr = m[1]!;
  const a = aStr === '' || aStr === '+' ? 1 : aStr === '-' ? -1 : Number.parseInt(aStr, 10);
  const b = m[2] ? Number.parseInt(m[2], 10) : 0;
  if (!Number.isFinite(a) || !Number.isFinite(b)) return null;
  return { a, b };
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
        (node as { isRoot?: boolean }).isRoot === true ||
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

/** Match a `CssNode` against a CSS selector string (supports comma-separated selector lists). */
export function matchesSelector(
  node: CssNode,
  selectorText: string,
  getPseudoClasses?: (n: CssNode) => ReadonlySet<string> | undefined,
): boolean {
  const list = parseSelectorList(selectorText);
  return matchesSelectorList(node, list, getPseudoClasses);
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

/**
 * Compatibility wrapper matching `@nativescript/core/ui/styling/css-selector`'s
 * `CSSHelper.createSelector(rawSelector)` used by `@nativescript/angular` animation driver.
 */
export interface CompiledCssSelectorLike {
  readonly selector: string;
  readonly parsed: ParsedSelector[];
  readonly dynamic: boolean;
  match(node: CssNode): boolean;
}

export function createSelector(rawSelector: string): CompiledCssSelectorLike {
  const text = String(rawSelector ?? '').trim();
  const parsed = parseSelectorList(text);
  const dynamic = parsed.some((s) => s.dynamic);
  return {
    selector: text,
    parsed,
    dynamic,
    match(node: CssNode): boolean {
      if (!node) return false;
      return matchesSelectorList(node, parsed);
    },
  };
}

/**
 * Compatibility helper matching `@nativescript/core/ui/styling/css-selector`'s `fromAstNode()`
 * used by `@triniwiz/nativescript-masonkit` container queries.
 */
export function fromAstNode(node: {
  type?: string;
  selectors?: string[];
  declarations?: Array<{ type?: string; property?: string; value?: string }>;
}): { selectors: string[]; declarations: Array<{ property: string; value: string }> } {
  const selectors = Array.isArray(node?.selectors) ? node.selectors.slice() : [];
  const rawDecls = Array.isArray(node?.declarations) ? node.declarations : [];
  const declarations: Array<{ property: string; value: string }> = [];
  for (let i = 0; i < rawDecls.length; i++) {
    const d = rawDecls[i];
    if (d && typeof d.property === 'string' && typeof d.value === 'string') {
      declarations.push({ property: d.property, value: d.value });
    }
  }
  return { selectors, declarations };
}

export const CSSHelper = {
  createSelector,
  SelectorCore,
  fromAstNode,
} as const;
