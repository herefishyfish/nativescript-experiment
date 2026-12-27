/**
 * Zero-DOM CSS stylesheet compiler & selector matcher for `@ns-experiment/angular`,
 * delegating to the shared canonical engine in `@ns-experiment/host`.
 */
export {
  clearGlobalStyles,
  clearStylesheetCache,
  compileStylesheet,
  getGlobalCssVariables,
  getGlobalStylesheets,
  hasGlobalDescendantRules,
  matchElementStyles,
  onGlobalStylesChange,
  parseInlineStyle,
  registerGlobalStyles,
  resolveCssVars,
  type CompileStylesheetOptions,
  type CompiledCssRule,
  type CompiledStylesheet,
  type CssSpecificity,
  type SelectorPart,
  type StyledElementLike,
} from '@ns-experiment/host';
