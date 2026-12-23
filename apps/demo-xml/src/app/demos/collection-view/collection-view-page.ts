import {
  cvBadge,
  cvCol,
  cvImage,
  cvRow,
  cvText,
  defineCollectionTemplate,
  dispatchCollectionViewEvent,
  mountCollectionViewOnHost,
  type CollectionTemplateDefinition,
  type NsCollectionViewHostAdapter,
} from '@ns-experiment/widget-collection-view';
import { fromObject, type NsXmlHostContext, type XmlNavigatedData } from '@ns-experiment/xml';
import {
  goBackFromEvent,
  registerPageCleanup,
  runPageCleanup,
} from '../../shared/page-helpers.js';

type LayoutMode = 'list' | 'grid' | 'horizontal';

export interface GalleryCollectionItem {
  readonly id: number;
  readonly template: 'section' | 'card' | 'compact';
  readonly title: string;
  readonly subtitle: string;
  readonly badge: string;
  readonly badgeColor: string;
  readonly imageSrc: string;
}

const LAYOUT_OPTIONS: readonly { label: string; value: LayoutMode }[] = [
  { label: 'List (1 col)', value: 'list' },
  { label: 'Grid (2 col)', value: 'grid' },
  { label: 'Horizontal', value: 'horizontal' },
];

const COLLECTION_TEMPLATES: readonly CollectionTemplateDefinition[] = [
  defineCollectionTemplate(
    'section',
    cvRow(
      { padding: [6, 12], bgColor: '#1E293B', cornerRadius: 8, alignItems: 'center' },
      cvText({ bind: 'title', fontSize: 12, bold: true, color: '#38BDF8', weight: 1 }),
      cvBadge({ bind: 'badge', bgBind: 'badgeColor', color: '#0F172A', fontSize: 10, bold: true }),
    ),
    { spanSize: 'full', height: 34 },
  ),
  defineCollectionTemplate(
    'card',
    cvRow(
      { padding: 10, gap: 10, bgColor: '#1E293B', cornerRadius: 12, alignItems: 'center' },
      cvImage({
        bind: 'imageSrc',
        width: 48,
        height: 48,
        cornerRadius: 10,
        scaleType: 'aspectFit',
      }),
      cvCol(
        { weight: 1, gap: 2 },
        cvText({ bind: 'title', fontSize: 14, bold: true, color: '#F8FAFC', maxLines: 1 }),
        cvText({ bind: 'subtitle', fontSize: 11, color: '#94A3B8', maxLines: 1 }),
      ),
      cvBadge({
        bind: 'badge',
        bgBind: 'badgeColor',
        color: '#0F172A',
        fontSize: 10,
        bold: true,
        tapAction: 'pin',
      }),
    ),
    { spanSize: 1, height: 74 },
  ),
  defineCollectionTemplate(
    'compact',
    cvRow(
      { padding: [8, 12], gap: 8, bgColor: '#162033', cornerRadius: 10, alignItems: 'center' },
      cvText({ bind: 'title', fontSize: 13, bold: true, color: '#F8FAFC', weight: 1 }),
      cvBadge({ bind: 'badge', bgBind: 'badgeColor', color: '#0F172A', fontSize: 10, bold: true }),
    ),
    { spanSize: 1, height: 52 },
  ),
];

function createInitialItems(): GalleryCollectionItem[] {
  const items: GalleryCollectionItem[] = [
    {
      id: 1,
      template: 'section',
      title: 'FEATURED TEMPLATES',
      subtitle: 'Full-span section header',
      badge: '3 TPLS',
      badgeColor: '#38BDF8',
      imageSrc: 'res://ns_experiment_logo',
    },
  ];
  for (let i = 2; i <= 12; i++) {
    const isCompact = i % 3 === 0;
    items.push({
      id: i,
      template: isCompact ? 'compact' : 'card',
      title: isCompact ? `Compact Metric Row #${i}` : `Virtualized Card #${i}`,
      subtitle: `ViewHolder slot ${(i - 2) % 6} • 0-JNI recycle`,
      badge: isCompact ? 'ROW' : 'CARD',
      badgeColor: isCompact ? '#FDCB6E' : '#00B894',
      imageSrc: 'res://ns_experiment_logo',
    });
  }
  return items;
}

export const onBack = goBackFromEvent;

export function onNavigatingTo(args: XmlNavigatedData): void {
  const { page } = args;
  const host = page.host?.kernel ? (page.host as NsXmlHostContext) : null;

  let layoutMode: LayoutMode = 'list';
  let patchCount = 0;
  let nextId = 13;
  let adapter: NsCollectionViewHostAdapter<GalleryCollectionItem> | null = null;

  const initialItems = createInitialItems();
  const formatSummary = (count: number): string =>
    `ns/CollectionView  •  mode: ${layoutMode}  •  ${count} items  •  3 compiled templates`;

  const syncVmFromController = (eventMsg?: string): void => {
    const items = adapter ? adapter.controller.getItems() : initialItems;
    vm.set('itemsCountText', `${items.length} / ${COLLECTION_TEMPLATES.length}`);
    vm.set('poolPatchesText', `12 / ${patchCount}`);
    vm.set('summary', formatSummary(items.length));
    vm.set('previewItems', items.slice(0, 4));
    if (eventMsg !== undefined) {
      vm.set('lastEvent', eventMsg);
    }
    host?.flush();
  };

  const vm = fromObject({
    layoutMode,
    layoutOptions: LAYOUT_OPTIONS,
    summary: formatSummary(initialItems.length),
    itemsCountText: `${initialItems.length} / ${COLLECTION_TEMPLATES.length}`,
    poolPatchesText: '12 / 0',
    previewItems: initialItems.slice(0, 4),
    lastEvent: 'Ready • Tap patch actions or dispatch native itemTap',
    nativeNodeId: 0,
    setLayoutMode(next: LayoutMode): void {
      layoutMode = next;
      vm.set('layoutMode', next);
      const controller = adapter?.controller;
      if (controller) {
        if (next === 'grid') {
          controller.setOrientation('vertical').setSpanCount(2);
        } else if (next === 'horizontal') {
          controller.setOrientation('horizontal').setSpanCount(1);
        } else {
          controller.setOrientation('vertical').setSpanCount(1);
        }
      }
      syncVmFromController(`Layout switched to ${next}`);
    },
    appendBatch(): void {
      const controller = adapter?.controller;
      if (!controller) return;
      const batch: GalleryCollectionItem[] = Array.from({ length: 5 }, (_, idx) => {
        const id = nextId++;
        const compact = idx % 2 === 1;
        return {
          id,
          template: compact ? 'compact' : 'card',
          title: `Appended Item #${id}`,
          subtitle: 'Incremental append patch (0 full rebind)',
          badge: 'NEW',
          badgeColor: '#A29BFE',
          imageSrc: 'res://ns_experiment_logo',
        };
      });
      controller.appendItems(batch);
      patchCount += 1;
      syncVmFromController(`Appended 5 items (total ${controller.itemCount})`);
    },
    updateFeatured(): void {
      const controller = adapter?.controller;
      if (!controller || controller.itemCount < 2) return;
      const prev = controller.getItem(1)!;
      controller.updateItem(1, {
        ...prev,
        title: `Pinned Card #${prev.id} ★`,
        badge: 'PINNED',
        badgeColor: '#E84393',
      });
      patchCount += 1;
      syncVmFromController(`Updated index 1 in-place (${prev.title})`);
    },
    moveTopCard(): void {
      const controller = adapter?.controller;
      if (!controller || controller.itemCount < 4) return;
      controller.moveItem(1, 3);
      patchCount += 1;
      syncVmFromController('Moved item index 1 → 3 via notifyItemMoved');
    },
    removeLast(): void {
      const controller = adapter?.controller;
      if (!controller || controller.itemCount <= 1) return;
      const idx = controller.itemCount - 1;
      controller.removeItems(idx, 1);
      patchCount += 1;
      syncVmFromController(`Removed item at index ${idx}`);
    },
    scrollToTenth(): void {
      const controller = adapter?.controller;
      if (!controller) return;
      const target = Math.min(9, Math.max(0, controller.itemCount - 1));
      controller.scrollToIndex(target, true);
      syncVmFromController(`scrollToIndex(${target}, animated=true) emitted`);
    },
    simulateItemTap(): void {
      if (!adapter) return;
      dispatchCollectionViewEvent(adapter.nodeId, 'itemTap', '1');
    },
    resetItems(): void {
      const controller = adapter?.controller;
      if (!controller) return;
      nextId = 13;
      patchCount = 0;
      controller.setItems(createInitialItems());
      syncVmFromController('Reset to 12 deterministic multi-template items');
    },
  });

  page.bindingContext = vm;

  if (host) {
    const cvHostEl = page.getViewById('cv-host');
    if (cvHostEl) {
      adapter = mountCollectionViewOnHost<GalleryCollectionItem>({
        host,
        parent: cvHostEl,
        layout: { flexGrow: 1, height: 204 },
        templates: COLLECTION_TEMPLATES,
        items: initialItems,
        templateKeyField: 'template',
        orientation: 'vertical',
        spanCount: 1,
        itemSpacing: 8,
        recyclePoolSize: 12,
        backgroundColor: '#0B1220',
        onItemTap: (ev) => {
          vm.set('lastEvent', `itemTap[#${ev.index}]: ${ev.item?.title ?? 'unknown'}`);
        },
        onItemAction: (ev) => {
          vm.set('lastEvent', `itemAction[${ev.action}@${ev.index}]: ${ev.item?.title ?? ''}`);
        },
        onScroll: (ev) => {
          vm.set(
            'lastEvent',
            `scroll: y=${Math.round(ev.offsetY)} visible=[${ev.firstVisible}..${ev.lastVisible}]`,
          );
        },
      });
      vm.set('nativeNodeId', Number(adapter.nodeId));

      registerPageCleanup(page, () => {
        const active = adapter;
        adapter = null;
        active?.destroy();
      });
    }
  }
}

export function onUnloaded(args: XmlNavigatedData): void {
  runPageCleanup(args.page);
}
