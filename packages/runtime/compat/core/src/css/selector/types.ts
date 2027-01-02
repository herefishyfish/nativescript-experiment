/**
 * Core types, interfaces, and enums for CSS selector parsing, specificity,
 * cascade ordering, and `ViewBase`-compatible selector matching.
 */

import type { CssDeclaration } from '../parser.js';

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
  isRoot?: boolean | undefined;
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
