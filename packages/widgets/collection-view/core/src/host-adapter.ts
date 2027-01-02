import {
  NODE_ID_NULL,
  StyleProp,
  StyleUnit,
  getActiveWireRegistry,
  syncWireRegistry,
  type CommandSink,
  type DynamicCommandTarget,
  type NodeId,
} from '@ns-experiment/kernel';
import {
  CollectionViewController,
  type CollectionItemActionListener,
  type CollectionItemTapListener,
  type CollectionLoadMoreListener,
  type CollectionScrollListener,
  type CollectionViewOptions,
} from './collection-view.js';
import type { CollectionTemplateDefinition, CollectionTemplateMap } from './templates.js';

export { NODE_ID_NULL, type NodeId };

/**
 * Minimal kernel command surface required to mount, size, and cleanly detach
 * a `CollectionViewController` inside a host container node.
 */
export type CollectionViewHostKernel = DynamicCommandTarget &
  Pick<CommandSink<NodeId>, 'appendChild' | 'removeChild' | 'setStyleF32'>;

/**
 * Structural host runtime contract shared by `@ns-experiment/angular`,
 * `@ns-experiment/vue`, `@ns-experiment/xml`, and `@ns-experiment/solid` hosts.
 */
export interface CollectionViewHostLike {
  readonly kernel: CollectionViewHostKernel;
  flush(): number | void;
  registerNodeValueListener?(
    nodeId: NodeId,
    listener: (eventName: string, rawValue: string) => void,
  ): () => void;
}

/** Structural host container node accepted as the mount parent. */
export interface CollectionViewHostContainer {
  readonly id: NodeId;
  readonly destroyed?: boolean | undefined;
}

export type CollectionViewHostParent = CollectionViewHostContainer | NodeId;

/** Dimension value applied to `StyleProp.WIDTH`, `HEIGHT`, `MIN_*`, or `FLEX_BASIS`. */
export type CollectionViewDimension =
  | number
  | `${number}%`
  | 'auto'
  | { readonly value: number; readonly unit: 'points' | 'percent' | 'auto' };

/** Layout styles applied to the mounted `CollectionView` kernel node. */
export interface CollectionViewHostLayout {
  readonly width?: CollectionViewDimension | undefined;
  readonly height?: CollectionViewDimension | undefined;
  readonly minWidth?: CollectionViewDimension | undefined;
  readonly minHeight?: CollectionViewDimension | undefined;
  readonly flexGrow?: number | undefined;
  readonly flexShrink?: number | undefined;
  readonly flexBasis?: CollectionViewDimension | undefined;
}

/** Options for `mountCollectionViewOnHost` / `NsCollectionViewHostAdapter`. */
export interface MountCollectionViewOptions<TItem = Record<string, unknown>>
  extends CollectionViewOptions<TItem> {
  readonly host: CollectionViewHostLike;
  readonly parent: CollectionViewHostParent;
  /**
   * Layout styles applied to the mounted `CollectionView` node.
   * Defaults to `{ width: '100%', height: '100%' }` when omitted.
   */
  readonly layout?: CollectionViewHostLayout | undefined;
  /** Ensure the dynamic wire registry is synchronized before creating the node. Default: `true`. */
  readonly ensureWireRegistry?: boolean | undefined;
  /** Flush the host automatically after mounting. Default: `true`. */
  readonly flush?: boolean | undefined;
  readonly onItemTap?: CollectionItemTapListener<TItem> | undefined;
  readonly onItemAction?: CollectionItemActionListener<TItem> | undefined;
  readonly onLoadMore?: CollectionLoadMoreListener | undefined;
  readonly onScroll?: CollectionScrollListener | undefined;
}

const DEFAULT_HOST_LAYOUT: CollectionViewHostLayout = {
  width: '100%',
  height: '100%',
};

function getParentNodeId(parent: CollectionViewHostParent): NodeId {
  return typeof parent === 'number' ? parent : parent.id;
}

function isParentDestroyed(parent: CollectionViewHostParent): boolean {
  return typeof parent !== 'number' && parent.destroyed === true;
}

function resolveDimension(dim: CollectionViewDimension): { value: number; unit: StyleUnit } {
  if (dim === 'auto') {
    return { value: 0, unit: StyleUnit.AUTO };
  }
  if (typeof dim === 'number') {
    return { value: dim, unit: StyleUnit.POINTS };
  }
  if (typeof dim === 'string') {
    const trimmed = dim.trim();
    if (trimmed === 'auto') {
      return { value: 0, unit: StyleUnit.AUTO };
    }
    if (trimmed.endsWith('%')) {
      const parsed = Number.parseFloat(trimmed.slice(0, -1));
      if (!Number.isFinite(parsed)) {
        throw new RangeError(`Invalid percentage dimension: "${dim}"`);
      }
      return { value: parsed, unit: StyleUnit.PERCENT };
    }
    const parsed = Number.parseFloat(trimmed);
    if (!Number.isFinite(parsed)) {
      throw new RangeError(`Invalid dimension: "${dim}"`);
    }
    return { value: parsed, unit: StyleUnit.POINTS };
  }
  const unit =
    dim.unit === 'percent'
      ? StyleUnit.PERCENT
      : dim.unit === 'auto'
        ? StyleUnit.AUTO
        : StyleUnit.POINTS;
  return { value: unit === StyleUnit.AUTO ? 0 : dim.value, unit };
}

/**
 * Applies `CollectionViewHostLayout` sizing/flex styles onto a kernel node.
 */
export function applyCollectionViewHostLayout(
  kernel: Pick<CommandSink<NodeId>, 'setStyleF32'>,
  nodeId: NodeId,
  layout: CollectionViewHostLayout,
): void {
  if (layout.flexGrow !== undefined) {
    kernel.setStyleF32(nodeId, StyleProp.FLEX_GROW, layout.flexGrow, StyleUnit.POINTS);
  }
  if (layout.flexShrink !== undefined) {
    kernel.setStyleF32(nodeId, StyleProp.FLEX_SHRINK, layout.flexShrink, StyleUnit.POINTS);
  }
  if (layout.flexBasis !== undefined) {
    const dim = resolveDimension(layout.flexBasis);
    kernel.setStyleF32(nodeId, StyleProp.FLEX_BASIS, dim.value, dim.unit);
  }
  if (layout.width !== undefined) {
    const dim = resolveDimension(layout.width);
    kernel.setStyleF32(nodeId, StyleProp.WIDTH, dim.value, dim.unit);
  }
  if (layout.height !== undefined) {
    const dim = resolveDimension(layout.height);
    kernel.setStyleF32(nodeId, StyleProp.HEIGHT, dim.value, dim.unit);
  }
  if (layout.minWidth !== undefined) {
    const dim = resolveDimension(layout.minWidth);
    kernel.setStyleF32(nodeId, StyleProp.MIN_WIDTH, dim.value, dim.unit);
  }
  if (layout.minHeight !== undefined) {
    const dim = resolveDimension(layout.minHeight);
    kernel.setStyleF32(nodeId, StyleProp.MIN_HEIGHT, dim.value, dim.unit);
  }
}

/**
 * Canonical host-kernel lifecycle adapter for `@ns-experiment/widget-collection-view`.
 *
 * Encapsulates dynamic wire registry initialization, `CollectionViewController` creation,
 * layout sizing, container attachment, host node-value event routing, reactive updates,
 * and detach-before-destroy teardown so framework wrappers and apps never import
 * `@ns-experiment/kernel` directly.
 */
export class NsCollectionViewHostAdapter<TItem = Record<string, unknown>> {
  readonly controller: CollectionViewController<TItem>;
  readonly nodeId: NodeId;
  private readonly host: CollectionViewHostLike;
  private readonly parent: CollectionViewHostParent;
  private readonly unsubscribers: Array<() => void> = [];
  private destroyed = false;

  constructor(options: MountCollectionViewOptions<TItem>) {
    const {
      host,
      parent,
      layout,
      ensureWireRegistry = true,
      flush = true,
      onItemTap,
      onItemAction,
      onLoadMore,
      onScroll,
      ...controllerOptions
    } = options;

    this.host = host;
    this.parent = parent;

    if (ensureWireRegistry && getActiveWireRegistry() === null) {
      syncWireRegistry();
    }

    const controller = new CollectionViewController<TItem>(host.kernel, controllerOptions);
    this.controller = controller;
    this.nodeId = controller.nodeId;

    applyCollectionViewHostLayout(host.kernel, this.nodeId, layout ?? DEFAULT_HOST_LAYOUT);

    const parentId = getParentNodeId(parent);
    if (parentId !== NODE_ID_NULL) {
      host.kernel.appendChild(parentId, this.nodeId);
    }

    if (onItemTap) {
      this.unsubscribers.push(controller.onItemTap(onItemTap));
    }
    if (onItemAction) {
      this.unsubscribers.push(controller.onItemAction(onItemAction));
    }
    if (onLoadMore) {
      this.unsubscribers.push(controller.onLoadMore(onLoadMore));
    }
    if (onScroll) {
      this.unsubscribers.push(controller.onScroll(onScroll));
    }

    if (typeof host.registerNodeValueListener === 'function') {
      const unregister = host.registerNodeValueListener(this.nodeId, (eventName, rawValue) => {
        controller.handleNativeEvent(eventName, rawValue);
      });
      this.unsubscribers.push(unregister);
    }

    if (flush) {
      host.flush();
    }
  }

  get isDestroyed(): boolean {
    return this.destroyed;
  }

  private assertAlive(): void {
    if (this.destroyed) {
      throw new Error(`NsCollectionViewHostAdapter(nodeId=${this.nodeId}) has been destroyed`);
    }
  }

  /** Updates layout sizing/flex styles on the mounted `CollectionView` node and flushes. */
  setLayout(layout: CollectionViewHostLayout, flush = true): this {
    this.assertAlive();
    applyCollectionViewHostLayout(this.host.kernel, this.nodeId, layout);
    if (flush) {
      this.host.flush();
    }
    return this;
  }

  /** Replaces items on the underlying controller and flushes the host. */
  setItems(items: readonly TItem[], flush = true): this {
    this.assertAlive();
    this.controller.setItems(items);
    if (flush) {
      this.host.flush();
    }
    return this;
  }

  /** Replaces templates on the underlying controller and flushes the host. */
  setTemplates(
    templates: readonly CollectionTemplateDefinition[] | CollectionTemplateMap,
    flush = true,
  ): this {
    this.assertAlive();
    this.controller.setTemplates(templates);
    if (flush) {
      this.host.flush();
    }
    return this;
  }

  /** Updates background color on the underlying controller and flushes the host. */
  setBackgroundColor(color: number | string, flush = true): this {
    this.assertAlive();
    this.controller.setBackgroundColor(color);
    if (flush) {
      this.host.flush();
    }
    return this;
  }

  /** Appends items incrementally and flushes the host. */
  appendItems(items: readonly TItem[], flush = true): this {
    this.assertAlive();
    this.controller.appendItems(items);
    if (flush) {
      this.host.flush();
    }
    return this;
  }

  /** Updates a single item in-place and flushes the host. */
  updateItem(index: number, item: TItem, flush = true): this {
    this.assertAlive();
    this.controller.updateItem(index, item);
    if (flush) {
      this.host.flush();
    }
    return this;
  }

  /** Scrolls to an item index and flushes the host. */
  scrollToIndex(index: number, animated = false, flush = true): this {
    this.assertAlive();
    this.controller.scrollToIndex(index, animated);
    if (flush) {
      this.host.flush();
    }
    return this;
  }

  /** Flushes queued kernel commands through the host. */
  flush(): void {
    if (this.destroyed) return;
    this.host.flush();
  }

  /**
   * Cleanly unsubscribes host/controller listeners, detaches the `CollectionView` node
   * from its parent container before destroying the native node, and flushes the host.
   */
  destroy(destroyNativeNode = true): void {
    if (this.destroyed) return;
    this.destroyed = true;

    for (const unsub of this.unsubscribers) {
      try {
        unsub();
      } catch {
        // Ignore teardown races in listener cleanup.
      }
    }
    this.unsubscribers.length = 0;

    try {
      const parentId = getParentNodeId(this.parent);
      if (
        !isParentDestroyed(this.parent) &&
        parentId !== NODE_ID_NULL &&
        this.nodeId !== NODE_ID_NULL
      ) {
        this.host.kernel.removeChild(parentId, this.nodeId);
      }
      this.controller.destroy(destroyNativeNode);
      this.host.flush();
    } catch {
      // Ignore teardown races if the kernel or host was already destroyed.
    }
  }
}

/**
 * Mounts a `CollectionViewController` onto a host container node with canonical
 * wire-registry initialization, layout sizing, event wiring, and detach-before-destroy cleanup.
 */
export function mountCollectionViewOnHost<TItem = Record<string, unknown>>(
  options: MountCollectionViewOptions<TItem>,
): NsCollectionViewHostAdapter<TItem> {
  return new NsCollectionViewHostAdapter<TItem>(options);
}
