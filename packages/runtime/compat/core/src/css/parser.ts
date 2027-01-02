/**
 * Zero-dependency, tree-shakeable CSS stylesheet parser, custom property (`var()`)
 * resolver, `calc()` expression evaluator, and `@media` query matcher for
 * `@ns-experiment/compat`.
 *
 * Thin barrel re-exporting focused modules under `./parser/`.
 * No side effects on import.
 */

export type {
  CssDeclaration,
  CssImportRule,
  CssKeyframesRule,
  CssKeyframeStop,
  CssLayerRule,
  CssLayerStatementRule,
  CssMediaRule,
  CssRule,
  CssStyleRule,
  CssStylesheet,
  MediaQueryContext,
  ParsedLayerImport,
} from './parser/types.js';

export {
  cleanupImportantFlags,
  findClosingParenthesis,
  splitTopLevel,
  stripCssComments,
} from './parser/scanner.js';

export {
  parseCss,
  parseDeclarations,
  parseInlineDeclarations,
  parseLayerImport,
} from './parser/stylesheet.js';

export {
  isCssVariable,
  isCssVariableExpression,
  resolveCssVariables,
} from './parser/variables.js';

export {
  _evaluateCssCalcExpression,
  isCssCalcExpression,
} from './parser/calc.js';

export {
  clearMediaQueryCache,
  getMediaQueryCacheStats,
  isEvaluableMediaQuery,
  matchMediaQuery,
  resolveMediaContextKey,
  setDefaultMediaQueryContextProvider,
} from './parser/media.js';
