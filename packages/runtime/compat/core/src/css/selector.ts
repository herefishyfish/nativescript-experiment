/**
 * Zero-dependency, tree-shakeable CSS selector parser, specificity calculator,
 * and `ViewBase`-compatible selector matcher for `@ns-experiment/compat`.
 *
 * Thin barrel re-exporting focused modules under `./selector/`.
 * No side effects on import.
 */

export {
  SelectorTier,
  type AttributeOperator,
  type AttributeSelectorPart,
  type CombinatorType,
  type CompiledCssSelectorLike,
  type CompoundSelector,
  type CssNode,
  type ParsedSelector,
  type PseudoClassPart,
  type RuleSet,
  type SpecificityTuple,
} from './selector/types.js';

export {
  compareSpecificity,
  computeCascadeLayerRanks,
  layerPathToKey,
  specificityToNumber,
} from './selector/specificity.js';

export {
  calculateSpecificity,
  normalizeCssType,
  parseSelector,
  parseSelectorList,
  unescapeCssIdent,
} from './selector/parse.js';

export {
  getNodeType,
  matchesParsedSelector,
  matchesPseudoElementSelector,
  matchesSelector,
  matchesSelectorList,
} from './selector/match.js';

export {
  CSSHelper,
  SelectorCore,
  compareImportantSelectors,
  compareSelectors,
  createSelector,
  fromAstNode,
} from './selector/core.js';
