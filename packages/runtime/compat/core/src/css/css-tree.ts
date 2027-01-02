/**
 * Runtime CSS engine for `@ns-experiment/compat`:
 * - `CssScope` (and `@nativescript/core`-compatible `StyleScope` alias)
 * - `applyCss`, `applyInlineStyle`, `resetCssValues`
 * - `addTaggedAdditionalCSS`, `removeTaggedAdditionalCSS`, `clearTaggedAdditionalCSS`
 * - Visual state & pseudo-class transitions: `goToVisualState`, `addVisualState`,
 *   `removeVisualState`, `addPseudoClass`, `deletePseudoClass`, `getPseudoClasses`
 * - CSS custom properties (`--var`), `var()` & `calc()` evaluation against `ViewBase` trees
 * - CSS wide keywords (`initial`, `unset`, `revert`, `inherit`) with `ValueSource` precedence
 * - `resolveFileNameFromUrl`
 *
 * Thin barrel re-exporting focused modules under `./tree/` and `./css-assignable.ts`.
 * Zero MasonKit dependency and zero circular imports with `style.ts`.
 */

export { ValueSource } from './css-assignable.js';

export {
  addPseudoClass,
  addVisualState,
  clearViewActiveCssScopeEntry,
  deletePseudoClass,
  getCssVariablesVersion,
  getMasonRawCssMathMap,
  getMasonRawCssMathValue,
  getPseudoClasses,
  goToVisualState,
  hasPseudoClass,
  removeVisualState,
  setMasonRawCssMathValue,
} from './tree/state-store.js';

export {
  _evaluateCssExpressions,
  _evaluateCssVariableExpression,
  getCssVariable,
  resetInlineCssVariables,
  resetScopedCssVariables,
  setCssVariable,
} from './tree/variables.js';

export {
  applyCssPropertyValue,
  applyInlineStyle,
  resetCssValues,
} from './tree/property-resolver.js';

export {
  addTaggedAdditionalCSS,
  clearTaggedAdditionalCSS,
  getApplicationCssVersion,
  getCssFileLoader,
  loadCssFile,
  removeTaggedAdditionalCSS,
  replaceTaggedAdditionalCSS,
  resolveFileNameFromUrl,
  setCssFileLoader,
  type CssFileLoader,
} from './tree/additional-css.js';

export {
  type ApplyCssOptions,
  type SelectorMatchResult,
} from './tree/apply-view.js';

export {
  CssScope,
  CssState,
  StyleScope,
  applyCss,
  getActiveCssScope,
  getSharedApplicationCssScope,
  hasAnyCssScopesOrAppCss,
  setActiveCssScope,
} from './tree/scope.js';
