/**
 * Pure browser & build-time Mason Web Compat module.
 *
 * Thin barrel re-exporting cohesive submodules under `./mason-web/`.
 * Zero Node-only imports (`fs`, `path`, `postcss`, etc.) — safe to bundle directly in
 * Angular/Vite/Webpack browser builds OR invoke in Node build plugins/loaders.
 */

export {
  MASON_WEB_BASE_CSS,
  MASON_WEB_BORDER_WIDTH_SIDE,
  MASON_WEB_LENGTH_PROPERTIES,
  MASON_WEB_STYLE_ID,
  MASON_WEB_UNITLESS_PROPERTIES,
} from './mason-web/constants.js';

export {
  normalizeMasonCssValue,
  transformMasonCssForWeb,
  transformMasonInlineStyleForWeb,
  type MasonWebCssTransformOptions,
} from './mason-web/css-transform.js';

export {
  createMasonWebPostcssPlugin,
  type MasonWebPostcssDeclLike,
  type MasonWebPostcssNodeLike,
  type MasonWebPostcssParentLike,
  type MasonWebPostcssPlugin,
  type MasonWebPostcssPluginOptions,
} from './mason-web/postcss-plugin.js';

export {
  masonWebVitePlugin,
  type MasonWebVitePlugin,
  type MasonWebVitePluginOptions,
  type MasonWebViteTransformResult,
} from './mason-web/vite-plugin.js';

export {
  createWebResizeObserver,
  getWebComputedStyle,
  getWebSystemAppearance,
  installMasonWeb,
  onWebSystemAppearanceChange,
  type InstallMasonWebOptions,
  type MasonWebComputedStyleLike,
  type MasonWebDocumentLike,
  type MasonWebDomEventLike,
  type MasonWebElementContainerLike,
  type MasonWebMediaQueryListLike,
  type MasonWebResizeObserverEntryLike,
  type MasonWebResizeObserverLike,
  type MasonWebStyleElementLike,
  type MasonWebWindowLike,
  type WebSystemAppearance,
} from './mason-web/dom-runtime.js';
