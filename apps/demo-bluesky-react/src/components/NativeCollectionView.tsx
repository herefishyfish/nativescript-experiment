import { useEffect, useImperativeHandle, useRef, type Ref } from 'react';
import {
  StyleProp,
  StyleUnit,
  getActiveWireRegistry,
  setStyleF32,
  syncWireRegistry,
} from '@ns-experiment/kernel';
import {
  ContentView,
  useNsReactHost,
  type NsReactInstance,
  type NsReactStyle,
} from '@ns-experiment/react';
import {
  CollectionViewController,
  type CollectionItemActionEvent,
  type CollectionItemTapEvent,
  type CollectionLoadMoreEvent,
  type CollectionScrollEvent,
  type CollectionScrollLinkBinding,
  type CollectionTemplateDefinition,
  type CollectionTemplateMap,
} from '@ns-experiment/widget-collection-view';

export interface NativeCollectionViewHandle<TItem = Record<string, unknown>> {
  setItems(items: readonly TItem[]): void;
  appendItems(items: readonly TItem[]): void;
  updateItem(index: number, item: TItem): void;
  scrollToIndex(index: number, animated?: boolean): void;
  setScrollLinks(links: readonly CollectionScrollLinkBinding[]): void;
}

export interface NativeCollectionViewProps<TItem = Record<string, unknown>> {
  readonly ref?: Ref<NativeCollectionViewHandle<TItem>> | undefined;
  readonly templates: readonly CollectionTemplateDefinition[] | CollectionTemplateMap;
  readonly items?: readonly TItem[] | undefined;
  readonly backgroundColor?: string | undefined;
  readonly loadMoreThreshold?: number | undefined;
  readonly recyclePoolSize?: number | undefined;
  readonly contentInsetTop?: number | undefined;
  readonly contentInsetBottom?: number | undefined;
  readonly scrollThrottleMs?: number | undefined;
  readonly style?: NsReactStyle | undefined;
  readonly onItemTap?: ((event: CollectionItemTapEvent<TItem>) => void) | undefined;
  readonly onItemAction?: ((event: CollectionItemActionEvent<TItem>) => void) | undefined;
  readonly onLoadMore?: ((event: CollectionLoadMoreEvent) => void) | undefined;
  readonly onScroll?: ((event: CollectionScrollEvent) => void) | undefined;
}

/**
 * Direct-to-SAB React 19 wrapper around `@ns-experiment/widget-collection-view` (`"ns/CollectionView"`).
 *
 * Mounts the native Kotlin `RecyclerView` straight inside a `ContentView` host node in the active
 * C11 SAB kernel — 0 compat layer, 0 JS/JNI calls per scroll frame.
 */
export function NativeCollectionView<TItem = Record<string, unknown>>({
  ref,
  templates,
  items,
  backgroundColor,
  loadMoreThreshold = 4,
  recyclePoolSize = 20,
  contentInsetTop,
  contentInsetBottom,
  scrollThrottleMs = 24,
  style,
  onItemTap,
  onItemAction,
  onLoadMore,
  onScroll,
}: NativeCollectionViewProps<TItem>) {
  const host = useNsReactHost();
  const containerRef = useRef<NsReactInstance | null>(null);
  const ctrlRef = useRef<CollectionViewController<TItem> | null>(null);

  const tapCbRef = useRef(onItemTap);
  const actionCbRef = useRef(onItemAction);
  const loadMoreCbRef = useRef(onLoadMore);
  const scrollCbRef = useRef(onScroll);
  tapCbRef.current = onItemTap;
  actionCbRef.current = onItemAction;
  loadMoreCbRef.current = onLoadMore;
  scrollCbRef.current = onScroll;

  const pendingItemsRef = useRef<readonly TItem[] | undefined>(items);
  if (items !== undefined) {
    pendingItemsRef.current = items;
  }
  const pendingScrollLinksRef = useRef<readonly CollectionScrollLinkBinding[] | undefined>(undefined);

  useImperativeHandle(
    ref,
    () => ({
      setItems(next: readonly TItem[]) {
        pendingItemsRef.current = next;
        const ctrl = ctrlRef.current;
        if (ctrl && host) {
          ctrl.setItems(next);
          host.flush();
        }
      },
      appendItems(more: readonly TItem[]) {
        if (more.length === 0) return;
        const ctrl = ctrlRef.current;
        if (ctrl && host) {
          ctrl.appendItems(more);
          pendingItemsRef.current = ctrl.getItems();
          host.flush();
        }
      },
      updateItem(index: number, item: TItem) {
        const ctrl = ctrlRef.current;
        if (ctrl && host) {
          ctrl.updateItem(index, item);
          pendingItemsRef.current = ctrl.getItems();
          host.flush();
        }
      },
      scrollToIndex(index: number, animated = true) {
        const ctrl = ctrlRef.current;
        if (ctrl && host) {
          ctrl.scrollToIndex(index, animated);
          host.flush();
        }
      },
      setScrollLinks(links: readonly CollectionScrollLinkBinding[]) {
        pendingScrollLinksRef.current = links;
        const ctrl = ctrlRef.current;
        if (ctrl && host) {
          ctrl.setScrollLinks(links);
          host.flush();
        }
      },
    }),
    [host],
  );

  // Mount native RecyclerView node once and attach directly to containerRef.current.id via SAB
  useEffect(() => {
    const parent = containerRef.current;
    if (!host || !parent) return;

    if (getActiveWireRegistry() === null) {
      syncWireRegistry();
    }

    const ctrl = new CollectionViewController<TItem>(host.kernel, {
      templateKeyField: '_template',
      orientation: 'vertical',
      loadMoreThreshold,
      recyclePoolSize,
      contentInsetTop,
      contentInsetBottom,
      scrollThrottleMs,
      backgroundColor,
      templates,
      items: [],
      flushChunk: () => {
        host.hostConfig.flush();
      },
    });

    // Ensure RecyclerView fills 100% of its host ContentView bounds
    setStyleF32(host.kernel, ctrl.nodeId, StyleProp.WIDTH, 100, StyleUnit.PERCENT);
    setStyleF32(host.kernel, ctrl.nodeId, StyleProp.HEIGHT, 100, StyleUnit.PERCENT);
    host.kernel.appendChild(parent.id, ctrl.nodeId);

    ctrl.onItemTap((ev) => tapCbRef.current?.(ev));
    ctrl.onItemAction((ev) => actionCbRef.current?.(ev));
    ctrl.onLoadMore((ev) => loadMoreCbRef.current?.(ev));
    if (scrollCbRef.current) {
      ctrl.onScroll((ev) => scrollCbRef.current?.(ev));
    }

    const unregisterEvents = host.registerNodeValueListener(ctrl.nodeId, (eventName, rawValue) => {
      ctrl.handleNativeEvent(eventName, rawValue);
    });

    ctrlRef.current = ctrl;
    host.flush();

    if (pendingItemsRef.current && pendingItemsRef.current.length > 0) {
      ctrl.setItems(pendingItemsRef.current);
      host.flush();
    }
    if (pendingScrollLinksRef.current && pendingScrollLinksRef.current.length > 0) {
      ctrl.setScrollLinks(pendingScrollLinksRef.current);
      host.flush();
    }

    return () => {
      unregisterEvents();
      ctrlRef.current = null;
      try {
        host.kernel.removeChild(parent.id, ctrl.nodeId);
        ctrl.destroy(true);
        host.flush();
      } catch {
        // Ignore teardown races if root already unmounted.
      }
    };
  }, [host]);

  // Sync updated templates (e.g. Light / Dim / Dark theme or compact toggle)
  const firstTemplateMount = useRef(true);
  useEffect(() => {
    if (firstTemplateMount.current) {
      firstTemplateMount.current = false;
      return;
    }
    const ctrl = ctrlRef.current;
    if (!ctrl || !host) return;
    ctrl.setTemplates(templates);
    host.flush();
  }, [host, templates]);

  // Sync updated backgroundColor
  const firstBgMount = useRef(true);
  useEffect(() => {
    if (firstBgMount.current) {
      firstBgMount.current = false;
      return;
    }
    const ctrl = ctrlRef.current;
    if (!ctrl || !host || !backgroundColor) return;
    ctrl.setBackgroundColor(backgroundColor);
    host.flush();
  }, [host, backgroundColor]);

  // Sync updated content insets (e.g. dynamic collapsible profile header height)
  const firstInsetMount = useRef(true);
  useEffect(() => {
    if (firstInsetMount.current) {
      firstInsetMount.current = false;
      return;
    }
    const ctrl = ctrlRef.current;
    if (!ctrl || !host) return;
    if (contentInsetTop !== undefined) ctrl.setContentInsetTop(contentInsetTop);
    if (contentInsetBottom !== undefined) ctrl.setContentInsetBottom(contentInsetBottom);
    host.flush();
  }, [host, contentInsetTop, contentInsetBottom]);

  // Sync controlled `items` prop when passed declaratively
  const prevItemsRef = useRef<readonly TItem[] | undefined>(items);
  useEffect(() => {
    if (items === undefined || items === prevItemsRef.current) return;
    prevItemsRef.current = items;
    const ctrl = ctrlRef.current;
    if (!ctrl || !host) return;
    ctrl.setItems(items);
    host.flush();
  }, [host, items]);

  return (
    <ContentView
      ref={containerRef}
      style={{
        flexGrow: 1,
        flexShrink: 1,
        flexBasis: 0,
        height: 0,
        width: '100%',
        backgroundColor,
        ...style,
      }}
    />
  );
}
