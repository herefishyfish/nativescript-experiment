/**
 * Page 4: Feed / Scroll — Native ScrollView with category filter pills
 * (All / Core / Layouts / Native) and rich feed cards with interactive Like toggles.
 */

import {
  Button,
  DockLayout,
  GridLayout,
  ScrollView,
  StackLayout,
  type ScrollEventData,
} from '@ns-experiment/compat';
import type { ThemeController } from '../theme.js';
import {
  makeBadge,
  makeButton,
  makeCard,
  makeLabel,
  makePageHeader,
  type ShowcasePage,
} from '../ui-helpers.js';

export type FeedCategory = 'All' | 'Core' | 'Layouts' | 'Native';

interface FeedItem {
  readonly id: number;
  readonly category: Exclude<FeedCategory, 'All'>;
  readonly author: string;
  readonly time: string;
  readonly title: string;
  readonly summary: string;
  likes: number;
  liked: boolean;
}

const INITIAL_FEED: readonly Omit<FeedItem, 'liked'>[] = [
  {
    id: 1,
    category: 'Core',
    author: 'Kernel Team',
    time: '2m ago',
    title: 'Zero-Copy SharedArrayBuffer Command Ring Across Desktop & Mobile',
    summary:
      'Every view creation, style write, and layout update encodes into 16-byte binary slots drained directly by the C++17 Node-API host.',
    likes: 42,
  },
  {
    id: 2,
    category: 'Native',
    author: 'Platform Views',
    time: '9m ago',
    title: 'Real Win32 HWNDs on Windows & Real GTK4 Widgets on Linux',
    summary:
      'Zero GPU canvas emulation: Button, Edit/GtkEntry, Trackbar/GtkScale, Switch, ProgressBar, and ScrolledWindow are 100% authentic OS views.',
    likes: 37,
  },
  {
    id: 3,
    category: 'Layouts',
    author: 'Compat Layouts',
    time: '18m ago',
    title: 'Full GridLayout Star & Auto Track Parity in Rust Mason v2',
    summary:
      'Supports fixed pixel tracks, content-measured auto rows, proportional star sizing (1*, 2*), and rowSpan/colSpan across desktop.',
    likes: 29,
  },
  {
    id: 4,
    category: 'Native',
    author: 'Input Pipeline',
    time: '31m ago',
    title: 'Non-Blocking OS Event Pump on Node Main Thread',
    summary:
      'Native Win32 PeekMessageW and GTK4 GMainContext iterate cleanly alongside Node.js timers and microtasks so V8 stays responsive.',
    likes: 24,
  },
  {
    id: 5,
    category: 'Core',
    author: 'Frameworks',
    time: '44m ago',
    title: 'PlatformHostDriver Unifies React, Vue, Angular, Solid & XML',
    summary:
      'Every framework adapter mounts directly on Android, Windows, or Linux with zero framework-level OS branching.',
    likes: 31,
  },
  {
    id: 6,
    category: 'Layouts',
    author: 'Flex & Dock',
    time: '1h ago',
    title: 'DockLayout + ScrollView Desktop App Shell Architecture',
    summary:
      'Classic 220px navigation rail, bottom telemetry bar, and resizable scrollable content canvas powered purely by core layouts.',
    likes: 19,
  },
  {
    id: 7,
    category: 'Native',
    author: 'Verification',
    time: '2h ago',
    title: 'Native OS View Class Introspection & Live Screenshot Capture',
    summary:
      'Verify real OS widget classes (Button, Edit, GtkButton, GtkEntry) and capture live native window screenshots on Windows and Linux.',
    likes: 26,
  },
  {
    id: 8,
    category: 'Core',
    author: 'Unified App',
    time: '3h ago',
    title: 'One Cross-Platform Desktop Codebase for Windows & Linux',
    summary:
      'Shared pages, shell, theme, and React showcase run unchanged on both Windows and Linux by swapping only the OS host driver.',
    likes: 34,
  },
];

export interface FeedPageHandle extends ShowcasePage {
  readonly scrollView: ScrollView;
  readonly getFilter: () => FeedCategory;
  readonly setFilter: (cat: FeedCategory) => void;
  readonly getTotalLikes: () => number;
  readonly getVisibleCount: () => number;
  readonly toggleLikeByIndex: (index: number) => void;
}

export function createFeedPage(theme: ThemeController): FeedPageHandle {
  let activeFilter: FeedCategory = 'All';
  const items: FeedItem[] = INITIAL_FEED.map((item) => ({ ...item, liked: false }));

  const dock = new DockLayout();
  dock.stretchLastChild = true;
  dock.padding = 24;

  // Top header + filter pills
  const topBlock = new StackLayout();
  topBlock.orientation = 'vertical';
  topBlock.gap = 12;
  topBlock.marginBottom = 14;
  DockLayout.setDock(topBlock, 'top');

  topBlock.addChild(
    makePageHeader(
      theme,
      'Feed & Native ScrollView',
      'Filter cards by category, scroll with native OS scrollbars, and toggle live Like counts.',
    ),
  );

  const barGrid = new GridLayout();
  barGrid.columns = '*, auto';
  barGrid.rows = 'auto';

  const pillRow = new StackLayout();
  pillRow.orientation = 'horizontal';
  pillRow.gap = 8;
  pillRow.height = 34;
  GridLayout.setColumn(pillRow, 0);

  const summaryLbl = makeLabel(theme, '', {
    fontSize: 12,
    height: 20,
    verticalAlignment: 'center',
    color: (p) => p.textMuted,
  });
  GridLayout.setColumn(summaryLbl, 1);

  const categories: FeedCategory[] = ['All', 'Core', 'Layouts', 'Native'];
  const pillButtons = new Map<FeedCategory, Button>();

  const cardRows: Array<{ item: FeedItem; container: StackLayout; likeBtn: Button }> = [];
  let lastScrollY = 0;

  const totalLikes = (): number => items.reduce((acc, it) => acc + it.likes, 0);
  const visibleCount = (): number =>
    activeFilter === 'All'
      ? items.length
      : items.filter((it) => it.category === activeFilter).length;

  const updateSummary = (): void => {
    summaryLbl.text = `${visibleCount()} posts  •  ${totalLikes()} likes  •  scrollY ${Math.round(lastScrollY)}px`;
  };

  const stylePills = (): void => {
    const p = theme.palette;
    for (const cat of categories) {
      const btn = pillButtons.get(cat);
      if (!btn) continue;
      const isActive = cat === activeFilter;
      btn.backgroundColor = isActive ? p.accent : p.secondaryBtnBg;
      btn.color = isActive ? (p.mode === 'dark' && p.variant === 'fluent' ? '#0C1824' : p.textOnAccent) : p.secondaryBtnText;
      btn.borderColor = isActive ? p.accent : p.border;
    }
  };

  const applyFilter = (cat: FeedCategory): void => {
    activeFilter = cat;
    for (const row of cardRows) {
      const visible = cat === 'All' || row.item.category === cat;
      row.container.visibility = visible ? 'visible' : 'collapse';
    }
    stylePills();
    updateSummary();
  };

  for (const cat of categories) {
    const btn = makeButton(theme, cat, {
      variant: 'secondary',
      width: cat === 'Layouts' ? 88 : 74,
      height: 32,
      fontSize: 12,
      borderRadius: 16,
      onTap: () => applyFilter(cat),
    });
    pillButtons.set(cat, btn);
    pillRow.addChild(btn);
  }

  barGrid.addChild(pillRow);
  barGrid.addChild(summaryLbl);
  topBlock.addChild(barGrid);
  dock.addChild(topBlock);

  // Stretched ScrollView fills all remaining vertical space
  const scroll = new ScrollView();
  scroll.orientation = 'vertical';

  const listStack = new StackLayout();
  listStack.orientation = 'vertical';
  listStack.gap = 12;
  listStack.paddingRight = 10;
  listStack.paddingBottom = 20;

  const styleLikeButton = (btn: Button, item: FeedItem): void => {
    const p = theme.palette;
    btn.text = `${item.liked ? 'Liked' : 'Like'}  (${item.likes})`;
    btn.backgroundColor = item.liked ? p.dangerSoft : p.secondaryBtnBg;
    btn.color = item.liked ? p.danger : p.secondaryBtnText;
    btn.borderColor = item.liked ? p.danger : p.border;
  };

  for (const item of items) {
    const card = makeCard(theme, { padding: 14, gap: 8 });

    const topRow = new GridLayout();
    topRow.columns = 'auto, *, auto';
    topRow.rows = 'auto';
    topRow.columnGap = 10;

    const catBadge = makeBadge(
      theme,
      item.category,
      (p) => {
        if (item.category === 'Core') return { bg: p.accentSoft, fg: p.accent };
        if (item.category === 'Layouts') return { bg: p.successSoft, fg: p.success };
        return { bg: p.surfaceElevated, fg: p.purple };
      },
      74,
    );
    GridLayout.setColumn(catBadge, 0);

    const meta = makeLabel(theme, `${item.author}  •  ${item.time}`, {
      fontSize: 12,
      height: 20,
      verticalAlignment: 'center',
      color: (p) => p.textMuted,
    });
    GridLayout.setColumn(meta, 1);

    const likeBtn = makeButton(theme, `Like  (${item.likes})`, {
      variant: 'secondary',
      width: 112,
      height: 28,
      fontSize: 12,
      borderRadius: 14,
      onTap: () => {
        item.liked = !item.liked;
        item.likes += item.liked ? 1 : -1;
        styleLikeButton(likeBtn, item);
        updateSummary();
      },
    });
    GridLayout.setColumn(likeBtn, 2);

    topRow.addChild(catBadge);
    topRow.addChild(meta);
    topRow.addChild(likeBtn);

    card.addChild(topRow);
    card.addChild(
      makeLabel(theme, item.title, {
        fontSize: 15,
        bold: true,
        height: 22,
      }),
    );
    card.addChild(
      makeLabel(theme, item.summary, {
        fontSize: 12,
        height: 36,
        textWrap: true,
        color: (p) => p.textSecondary,
      }),
    );

    listStack.addChild(card);
    cardRows.push({ item, container: card, likeBtn });
  }

  scroll.content = listStack;
  scroll.on(ScrollView.scrollEvent, (args: ScrollEventData) => {
    lastScrollY = args.scrollY ?? scroll.verticalOffset ?? 0;
    updateSummary();
  });

  dock.addChild(scroll);

  theme.bind(() => {
    stylePills();
    for (const row of cardRows) {
      styleLikeButton(row.likeBtn, row.item);
    }
  });

  applyFilter('All');

  return {
    id: 'feed',
    title: 'Feed / Scroll',
    navLabel: 'Feed / Scroll',
    view: dock,
    scrollView: scroll,
    getFilter: () => activeFilter,
    setFilter: applyFilter,
    getTotalLikes: totalLikes,
    getVisibleCount: visibleCount,
    toggleLikeByIndex(index: number): void {
      const row = cardRows[index];
      if (!row) return;
      row.item.liked = !row.item.liked;
      row.item.likes += row.item.liked ? 1 : -1;
      styleLikeButton(row.likeBtn, row.item);
      updateSummary();
    },
  };
}
