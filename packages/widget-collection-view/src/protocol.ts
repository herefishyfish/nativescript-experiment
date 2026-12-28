import {
  defineNativeWidget,
  setDynamicPropI32,
  type DynamicCommandTarget,
  type NodeId,
} from '@ns-experiment/kernel';

/** Qualified native wire name registered by `NsCollectionViewPlugin`. */
export const COLLECTION_VIEW_WIDGET_NAME = 'ns/CollectionView' as const;

/** Canonical orientation wire values matching `NsCollectionViewController.setOrientation`. */
export const CollectionViewOrientation = {
  VERTICAL: 0,
  HORIZONTAL: 1,
} as const;

export type CollectionViewOrientationValue =
  (typeof CollectionViewOrientation)[keyof typeof CollectionViewOrientation];

export type CollectionViewOrientationInput =
  | 'vertical'
  | 'horizontal'
  | CollectionViewOrientationValue;

/** Native events emitted by `"ns/CollectionView"` via `NsAndroidRuntime.emitNodeValueEvent`. */
export const COLLECTION_VIEW_EVENTS = ['itemTap', 'itemAction', 'loadMoreItems', 'scroll'] as const;
export type CollectionViewEventName = (typeof COLLECTION_VIEW_EVENTS)[number];

/**
 * Dynamic wire widget definition for `"ns/CollectionView"`.
 *
 * Uses Wave 12's zero-opcode Dynamic Wire Registry (`defineNativeWidget`) — zero static
 * opcode numbers or hardcoded prop IDs!
 */
export const CollectionViewWidget = defineNativeWidget(COLLECTION_VIEW_WIDGET_NAME, {
  props: {
    templatesJson: 'json',
    itemsJson: 'json',
    patchItemsJson: 'json',
    templateKeyField: 'str',
    orientation: 'i32',
    spanCount: 'i32',
    colWidth: 'f32',
    rowHeight: 'f32',
    itemSpacing: 'f32',
    loadMoreThreshold: 'i32',
    scrollEventsEnabled: 'bool',
    scrollThrottleMs: 'i32',
    scrollToIndex: 'i32',
    backgroundColor: 'color',
    recyclePoolSize: 'i32',
    contentInsetTop: 'f32',
    contentInsetBottom: 'f32',
    scrollLinkedJson: 'json',
  },
  events: COLLECTION_VIEW_EVENTS,
});

/**
 * Native UI-thread scroll-driven transform binding evaluated synchronously inside
 * `RecyclerView.OnScrollListener.onScrolled` (zero JS round-trips, zero layout passes).
 */
export interface CollectionScrollLinkBinding {
  readonly targetNodeId: number;
  readonly inputStartDp: number;
  readonly inputEndDp: number;
  readonly translateX?: readonly [number, number] | undefined;
  readonly translateY?: readonly [number, number] | undefined;
  readonly scaleX?: readonly [number, number] | undefined;
  readonly scaleY?: readonly [number, number] | undefined;
  readonly opacity?: readonly [number, number] | undefined;
}

/** Atomic incremental diff operations accepted by `patchItemsJson`. */
export type CollectionPatchOp<TItem = Record<string, unknown>> =
  | { readonly op: 'append'; readonly items: readonly TItem[] }
  | { readonly op: 'insert'; readonly index: number; readonly items: readonly TItem[] }
  | { readonly op: 'remove'; readonly index: number; readonly count: number }
  | { readonly op: 'update'; readonly index: number; readonly item: TItem }
  | { readonly op: 'update'; readonly index: number; readonly items: readonly TItem[] }
  | { readonly op: 'move'; readonly from: number; readonly to: number }
  | { readonly op: 'replace'; readonly items: readonly TItem[] };

/** Parsed native `scroll` event payload (`"${offsetX},${offsetY},${firstVisible},${lastVisible}"`). */
export interface CollectionScrollMetrics {
  readonly offsetX: number;
  readonly offsetY: number;
  readonly firstVisible: number;
  readonly lastVisible: number;
}

/** Normalizes `'vertical' | 'horizontal' | 0 | 1` into the wire integer (`0` or `1`). */
export function normalizeOrientation(
  input: CollectionViewOrientationInput,
): CollectionViewOrientationValue {
  if (input === 'horizontal' || input === CollectionViewOrientation.HORIZONTAL) {
    return CollectionViewOrientation.HORIZONTAL;
  }
  return CollectionViewOrientation.VERTICAL;
}

/**
 * Emits a two-word dynamic `scrollToIndex` command (`arg0 = index`, `arg1 = animated ? 1 : 0`)
 * using the dynamically resolved `propId` from `CollectionViewWidget.propIds.scrollToIndex`.
 */
export function scrollCollectionViewToIndex(
  producer: DynamicCommandTarget,
  nodeId: NodeId | number,
  index: number,
  animated = false,
): void {
  const clamped = Math.max(0, Math.trunc(index));
  setDynamicPropI32(
    producer,
    nodeId,
    CollectionViewWidget.propIds.scrollToIndex,
    clamped,
    animated ? 1 : 0,
  );
}

/** Parses native `itemTap` value payload (`"${position}"`) into a non-negative integer index, or `-1`. */
export function parseItemTapPayload(raw: string): number {
  const parsed = Number.parseInt(raw.trim(), 10);
  return Number.isInteger(parsed) && parsed >= 0 ? parsed : -1;
}

/** Parses native `itemAction` value payload (`"${position}:${action}"`) into `{ index, action }`. */
export function parseItemActionPayload(raw: string): { index: number; action: string } {
  const colon = raw.indexOf(':');
  if (colon <= 0) {
    return { index: -1, action: '' };
  }
  const index = Number.parseInt(raw.slice(0, colon).trim(), 10);
  const action = raw.slice(colon + 1).trim();
  return Number.isInteger(index) && index >= 0 && action.length > 0
    ? { index, action }
    : { index: -1, action: '' };
}

/** Parses native `loadMoreItems` value payload (`"${itemCount}"`) into a non-negative integer count. */
export function parseLoadMorePayload(raw: string, fallbackCount = 0): number {
  const parsed = Number.parseInt(raw.trim(), 10);
  return Number.isInteger(parsed) && parsed >= 0 ? parsed : fallbackCount;
}

/** Parses native `scroll` value payload (`"${offsetX},${offsetY},${firstVisible},${lastVisible}"`). */
export function parseScrollPayload(raw: string): CollectionScrollMetrics {
  const parts = raw.split(',');
  const offsetX = Number.parseFloat(parts[0] ?? '0');
  const offsetY = Number.parseFloat(parts[1] ?? '0');
  const firstVisible = Number.parseInt(parts[2] ?? '-1', 10);
  const lastVisible = Number.parseInt(parts[3] ?? '-1', 10);
  return {
    offsetX: Number.isFinite(offsetX) ? offsetX : 0,
    offsetY: Number.isFinite(offsetY) ? offsetY : 0,
    firstVisible: Number.isInteger(firstVisible) ? firstVisible : -1,
    lastVisible: Number.isInteger(lastVisible) ? lastVisible : -1,
  };
}
