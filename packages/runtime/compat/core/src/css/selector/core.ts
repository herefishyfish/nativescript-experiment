/**
 * `SelectorCore`, CSS Cascade Level 5 comparators, and `@nativescript/core`
 * `CSSHelper` compatibility wrappers.
 */

import { matchesParsedSelector, matchesSelectorList } from './match.js';
import { parseSelectorList } from './parse.js';
import { compareSpecificity } from './specificity.js';
import {
  SelectorTier,
  type CompiledCssSelectorLike,
  type CssNode,
  type ParsedSelector,
  type RuleSet,
  type SpecificityTuple,
} from './types.js';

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
