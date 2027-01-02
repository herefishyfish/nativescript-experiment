/**
 * W3C CSS Color Level 4 & Level 5 parser, evaluator, and interpolator for `@ns-experiment/compat`.
 *
 * Delegates directly to the canonical zero-dependency CSS color parser in
 * `@ns-experiment/layout-mason` so `style.ts`, `css-tree.ts`, `kernel-host.ts`,
 * `mason-host-next.ts`, and animation engines share ONE single source of truth.
 */

export {
  CSS_NAMED_COLORS,
  argbToRgbaU32,
  evaluateColorMix,
  formatCssHex,
  formatCssRgba,
  interpolateCssColor,
  labToSrgb,
  linearToSrgb,
  mixCssColors,
  oklabToSrgb,
  parseCssColor,
  parseCssColorRaw,
  parseCssColorToArgb,
  resolveCssColors,
  splitTopLevelSpaces,
  srgbToLab,
  srgbToLinear,
  srgbToOklab,
  type ColorMixSpace,
  type CssRgbaColor,
  type HueInterpolationMethod,
  type ParsedCssColor,
} from '@ns-experiment/layout-mason';
