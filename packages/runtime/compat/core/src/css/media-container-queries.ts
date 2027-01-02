/**
 * W3C `@media` and `@container` query parser, evaluator, and reactive viewport/container-size
 * context engine for `@ns-experiment/compat`.
 *
 * Thin barrel re-exporting focused modules under `./queries/`.
 * Zero import side effects.
 */

export {
  evaluateMediaQuery,
  getCssMediaContext,
  getCssMediaContextVersion,
  getEffectiveMediaContextKey,
  onCssMediaContextChange,
  setCssMediaContext,
  type CssMediaContext,
  type CssMediaContextListener,
  type ResolvedCssMediaContext,
} from './queries/media.js';

export {
  parseContainerQuery,
  parseContainerShorthand,
  type ContainerConfig,
  type ContainerFeature,
  type ContainerMetrics,
  type ContainerType,
  type ParsedContainerQuery,
  type ResolvedContainerMetrics,
} from './queries/container-parser.js';

export {
  findQueryContainer,
  getContainerConfig,
  getContainerMetrics,
  getContainerMetricsVersion,
  matchesContainerQueries,
  matchesContainerQuery,
  onContainerMetricsChange,
  setContainerConfig,
  updateContainerMetrics,
} from './queries/container-registry.js';

export {
  CONTAINER_QUERY_MARKER,
  flattenContainerRules,
} from './queries/container-flatten.js';
