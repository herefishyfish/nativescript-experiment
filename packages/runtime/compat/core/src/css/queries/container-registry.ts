/**
 * Per-view `@container` config & metrics registry, reactive listeners, and
 * ancestor query container resolution/evaluation.
 */

import type { ViewBase } from '../../view.js';
import {
  CONTAINER_BLOCK_FEATURES,
  parseContainerQuery,
  type ContainerConfig,
  type ContainerFeature,
  type ContainerMetrics,
  type ContainerType,
  type ParsedContainerQuery,
  type ResolvedContainerMetrics,
} from './container-parser.js';

interface ViewWithLayoutMetrics extends ViewBase {
  readonly getActualSize?: () => { width: number; height: number };
  readonly fontSize?: number;
}

const viewContainerConfigs = new WeakMap<ViewBase, ContainerConfig>();
const viewContainerMetrics = new WeakMap<ViewBase, ResolvedContainerMetrics>();
const containerMetricsListeners = new Set<(view: ViewBase) => void>();
let containerMetricsVersion = 0;

/** Monotonic version incremented whenever any container metrics or container config change. */
export function getContainerMetricsVersion(): number {
  return containerMetricsVersion;
}

/** Configure `container-type` and/or `container-name` on `view`. */
export function setContainerConfig(
  view: ViewBase,
  config: { type?: ContainerType | undefined; name?: string | readonly string[] | undefined },
): void {
  const prev = viewContainerConfigs.get(view) ?? { type: 'normal' as ContainerType, names: [] };
  const nextType = config.type ?? prev.type;
  let nextNames: readonly string[] = prev.names;
  if (config.name !== undefined) {
    if (Array.isArray(config.name)) {
      nextNames = config.name.map((n) => n.trim()).filter((n) => n && n.toLowerCase() !== 'none');
    } else {
      const str = String(config.name).trim();
      nextNames =
        !str || str.toLowerCase() === 'none'
          ? []
          : str.split(/\s+/).filter((n) => n && n.toLowerCase() !== 'none');
    }
  }

  const sameNames =
    prev.names.length === nextNames.length && prev.names.every((n, idx) => n === nextNames[idx]);
  if (prev.type === nextType && sameNames) {
    return;
  }

  viewContainerConfigs.set(view, { type: nextType, names: nextNames });
  containerMetricsVersion++;
}

/** Read effective container configuration (`container-type`, `container-name`) on `view`. */
export function getContainerConfig(view: ViewBase): ContainerConfig {
  const explicit = viewContainerConfigs.get(view);
  const style = view.style;

  const styleType = style?.containerType;
  const rawType =
    styleType && styleType !== 'normal' ? styleType : (explicit?.type ?? 'normal');
  const type: ContainerType =
    rawType === 'size' || rawType === 'inline-size' ? rawType : 'normal';

  let names: readonly string[];
  if (
    style?.containerName !== undefined &&
    style.containerName !== 'none' &&
    style.containerName !== ''
  ) {
    names = String(style.containerName)
      .trim()
      .split(/\s+/)
      .filter((n) => n && n.toLowerCase() !== 'none');
  } else {
    names = explicit?.names ?? [];
  }

  return { type, names };
}

/** Read container metrics for `view` (explicitly updated via `updateContainerMetrics`, or layout bounds). */
export function getContainerMetrics(view: ViewBase): ResolvedContainerMetrics | undefined {
  const stored = viewContainerMetrics.get(view);
  if (stored) return stored;

  // Fallback to View's layout bounds if laid out (`getActualSize` / `fontSize`)
  const v: ViewWithLayoutMetrics = view;
  let w = 0;
  let h = 0;
  if (typeof v.getActualSize === 'function') {
    const size = v.getActualSize();
    if (size && Number.isFinite(size.width) && Number.isFinite(size.height)) {
      w = size.width;
      h = size.height;
    }
  }
  if (w === 0 && h === 0) {
    return undefined;
  }
  const fontSize = typeof v.fontSize === 'number' && Number.isFinite(v.fontSize) ? v.fontSize : 16;
  return { width: w, height: h, inlineSize: w, blockSize: h, fontSize };
}

/**
 * Update measured container dimensions on `view`, bump container metrics version,
 * notify listeners, and reactively re-apply the active `CssScope` on `view`'s subtree.
 */
export function updateContainerMetrics(
  view: ViewBase,
  metrics: ContainerMetrics | null,
  reapply = true,
): void {
  if (metrics === null) {
    if (!viewContainerMetrics.has(view)) return;
    viewContainerMetrics.delete(view);
  } else {
    const resolved: ResolvedContainerMetrics = {
      width: metrics.width,
      height: metrics.height,
      inlineSize: metrics.inlineSize ?? metrics.width,
      blockSize: metrics.blockSize ?? metrics.height,
      fontSize: metrics.fontSize ?? 16,
    };
    const prev = viewContainerMetrics.get(view);
    if (
      prev &&
      prev.width === resolved.width &&
      prev.height === resolved.height &&
      prev.inlineSize === resolved.inlineSize &&
      prev.blockSize === resolved.blockSize &&
      prev.fontSize === resolved.fontSize
    ) {
      return;
    }
    viewContainerMetrics.set(view, resolved);
  }

  containerMetricsVersion++;

  for (const listener of Array.from(containerMetricsListeners)) {
    try {
      listener(view);
    } catch {
      // Isolate listener errors
    }
  }

  if (reapply) {
    const activeScope = view._activeCssScope ?? view.styleScope;
    if (activeScope && typeof activeScope.apply === 'function') {
      activeScope.apply(view);
    }
  }
}

/** Subscribe to reactive container metrics updates; returns an unsubscribe function. */
export function onContainerMetricsChange(listener: (view: ViewBase) => void): () => void {
  containerMetricsListeners.add(listener);
  return () => {
    containerMetricsListeners.delete(listener);
  };
}

function ancestorAnswersTo(
  ancestor: ViewBase,
  name: string | null,
  features: ReadonlySet<ContainerFeature>,
): boolean {
  const { type, names } = getContainerConfig(ancestor);
  if (name !== null && !names.includes(name)) {
    return false;
  }
  if (features.size === 0) {
    return name !== null ? true : type !== 'normal';
  }
  if (type === 'size') {
    return true;
  }
  if (type === 'inline-size') {
    for (const f of features) {
      if (CONTAINER_BLOCK_FEATURES.has(f)) {
        return false;
      }
    }
    return true;
  }
  return false;
}

/** Find the nearest qualifying ancestor query container for `view` (strictly an ancestor per CSS Containment 3). */
export function findQueryContainer(
  view: ViewBase,
  name: string | null,
  features: ReadonlySet<ContainerFeature>,
): ViewBase | null {
  let cursor = view.parent;
  while (cursor) {
    if (ancestorAnswersTo(cursor, name, features)) {
      return cursor;
    }
    cursor = cursor.parent;
  }
  return null;
}

/** Evaluate a single `@container` query for `view` against its nearest qualifying ancestor container. */
export function matchesContainerQuery(
  view: ViewBase,
  query: string | ParsedContainerQuery,
): boolean {
  const parsed = typeof query === 'string' ? parseContainerQuery(query) : query;
  if (!parsed) return false;
  const container = findQueryContainer(view, parsed.name, parsed.features);
  if (!container) return false;
  if (parsed.features.size === 0) {
    return parsed.evaluate({ width: 0, height: 0, inlineSize: 0, blockSize: 0, fontSize: 16 }) === true;
  }
  const metrics = getContainerMetrics(container);
  if (!metrics) return false;
  return parsed.evaluate(metrics) === true;
}

/** Evaluate an array of nested `@container` queries (all must hold). */
export function matchesContainerQueries(
  view: ViewBase,
  queries: readonly (string | ParsedContainerQuery)[],
): boolean {
  for (let i = 0; i < queries.length; i++) {
    if (!matchesContainerQuery(view, queries[i]!)) {
      return false;
    }
  }
  return true;
}
