/**
 * `@nativescript/core/ui/styling/style`-compatible `Style` class attached as `view.style`
 * on `ViewBase`.
 *
 * Thin barrel re-exporting focused modules under `./style/`.
 * Zero MasonKit dependency and zero circular imports with `css-tree.ts`.
 */

export {
  CSS_NAMED_COLORS,
  CompatColor,
  hasExternalColorConstructor,
  isCssColorValid,
  parseCssColorValue,
  setColorConstructor,
  splitColorShorthand,
  splitCssTokens,
  tryParseCssColorArgb,
  type CssColorLike,
  type ExternalColorConstructor,
} from './style/color.js';

export { type BackgroundInternal } from './style/types.js';

export {
  isCornerShapeValid,
  isIosCornerShapeValid,
  normalizeCornerShape,
  parseCornerShape,
  parseIosCornerShape,
} from './style/converters.js';

export { Style, flushPendingCssVarRefreshes } from './style/style-class.js';
