import { fromObject, type XmlNavigatedData } from '@ns-experiment/xml';
import {
  goBackFromEvent,
  registerPageCleanup,
  runPageCleanup,
} from '../../shared/page-helpers.js';

type ScrollOrientationMode = 'vertical' | 'horizontal' | 'both';

interface CarouselCard {
  readonly id: number;
  readonly title: string;
  readonly color: string;
  readonly darkText: boolean;
}

const CARD_PALETTE: readonly { title: string; color: string; darkText: boolean }[] = [
  { title: 'Hero', color: '#6C5CE7', darkText: false },
  { title: 'Media', color: '#0984E3', darkText: false },
  { title: 'Audio', color: '#00B894', darkText: true },
  { title: 'Chart', color: '#FDCB6E', darkText: true },
  { title: 'Feed', color: '#E84393', darkText: false },
  { title: 'Grid', color: '#38BDF8', darkText: true },
  { title: 'Badge', color: '#FF6600', darkText: false },
  { title: 'Sheet', color: '#A29BFE', darkText: true },
  { title: 'Toast', color: '#FF6B6B', darkText: false },
  { title: 'Modal', color: '#4ECDC4', darkText: true },
  { title: 'Tabs', color: '#FFD93D', darkText: true },
  { title: 'Nav', color: '#74B9FF', darkText: true },
];

function buildCarouselItems(count: number): CarouselCard[] {
  return Array.from({ length: count }, (_, idx) => {
    const p = CARD_PALETTE[idx % CARD_PALETTE.length]!;
    return {
      id: idx + 1,
      title: p.title,
      color: p.color,
      darkText: p.darkText,
    };
  });
}

const NESTED_ROWS = [
  { id: 1, title: 'Row 1 · Viewport Clip', meta: '44 dp', color: '#38BDF8' },
  { id: 2, title: 'Row 2 · Momentum Fling', meta: '44 dp', color: '#6C5CE7' },
  { id: 3, title: 'Row 3 · Nested Gesture', meta: '44 dp', color: '#00B894' },
  { id: 4, title: 'Row 4 · Overflow Scroll', meta: '44 dp', color: '#FDCB6E' },
  { id: 5, title: 'Row 5 · Zero-Copy SAB', meta: '44 dp', color: '#E84393' },
  { id: 6, title: 'Row 6 · Taffy Layout', meta: '44 dp', color: '#FF6600' },
] as const;

const COUNT_OPTIONS = [4, 8, 12] as const;

const ORIENTATION_OPTIONS: readonly { label: string; value: ScrollOrientationMode }[] = [
  { label: 'Vertical', value: 'vertical' },
  { label: 'Horizontal', value: 'horizontal' },
  { label: 'Both (2D)', value: 'both' },
];

export const onBack = goBackFromEvent;

export function onNavigatingTo(args: XmlNavigatedData): void {
  const { page } = args;
  const host = page.host;

  let cardCount = 8;
  let selectedCardId = 1;
  let orientation: ScrollOrientationMode = 'both';

  const vm = fromObject({
    cardCount,
    selectedCardId,
    selectedCardLabel: 'Selected carousel card: #1 Hero (8 cards total)',
    orientation,
    carouselItems: buildCarouselItems(cardCount),
    nestedRows: NESTED_ROWS,
    countOptions: COUNT_OPTIONS,
    orientationOptions: ORIENTATION_OPTIONS,
    carouselMetrics: 'Carousel: measuring...',
    nestedMetrics: 'Nested Scroll: measuring...',
    modeMetrics: 'Mode Surface: measuring...',
    selectCard(id: number, title: string): void {
      selectedCardId = id;
      vm.set('selectedCardId', id);
      vm.set('selectedCardLabel', `Selected carousel card: #${id} ${title} (${cardCount} cards total)`);
    },
    setCardCount(next: number): void {
      cardCount = next;
      if (selectedCardId > next) selectedCardId = 1;
      const items = buildCarouselItems(next);
      vm.set('cardCount', next);
      vm.set('selectedCardId', selectedCardId);
      vm.set('carouselItems', items);
      const selected = items[selectedCardId - 1]!;
      vm.set('selectedCardLabel', `Selected carousel card: #${selected.id} ${selected.title} (${next} cards total)`);
    },
    setOrientation(next: ScrollOrientationMode): void {
      orientation = next;
      vm.set('orientation', next);
    },
  });

  page.bindingContext = vm;

  if (host?.getRect && host.registerAfterFlush) {
    const getRect = host.getRect.bind(host);
    let syncing = false;
    const syncRects = (): void => {
      if (syncing) return;
      const hScroll = page.getViewById('h-carousel');
      const vNested = page.getViewById('v-nested');
      const modeScroll = page.getViewById('mode-scroll');
      const modeContent = page.getViewById('mode-content');
      if (!hScroll || !vNested || !modeScroll || !modeContent) return;

      const hr = getRect(hScroll.id);
      const vr = getRect(vNested.id);
      const mr = getRect(modeScroll.id);
      const mc = getRect(modeContent.id);

      const expectedCarouselW = cardCount * 112 + Math.max(0, cardCount - 1) * 10;
      const nextCarousel = `Carousel viewport: ${Math.round(hr.width)}×${Math.round(hr.height)} dp  •  track: ${expectedCarouselW} dp`;
      const nextNested = `Nested vertical: ${Math.round(vr.width)}×${Math.round(vr.height)} dp  •  6 rows (304 dp content)`;
      const nextMode = `Mode (${orientation}): viewport ${Math.round(mr.width)}×${Math.round(mr.height)} dp  •  inner ${Math.round(mc.width)}×${Math.round(mc.height)} dp`;

      if (
        vm.get('carouselMetrics') === nextCarousel &&
        vm.get('nestedMetrics') === nextNested &&
        vm.get('modeMetrics') === nextMode
      ) {
        return;
      }

      syncing = true;
      try {
        vm.set('carouselMetrics', nextCarousel);
        vm.set('nestedMetrics', nextNested);
        vm.set('modeMetrics', nextMode);
      } finally {
        syncing = false;
      }
    };

    registerPageCleanup(page, host.registerAfterFlush(syncRects));
  }
}

export function onUnloaded(args: XmlNavigatedData): void {
  runPageCleanup(args.page);
}
