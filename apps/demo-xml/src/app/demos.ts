export type DemoPath =
  | 'home'
  | 'flexbox'
  | 'grid'
  | 'spacing'
  | 'display'
  | 'typography'
  | 'image'
  | 'scroll'
  | 'collection-view'
  | 'core-widgets'
  | 'rich-text'
  | 'navigation'
  | 'gestures'
  | 'animations'
  | 'accessibility'
  | 'bindings'
  | 'controls'
  | 'hn'
  | 'bench';

export interface DemoItem {
  readonly path: Exclude<DemoPath, 'home'>;
  readonly title: string;
  readonly desc: string;
  readonly icon: string;
  readonly color: string;
  readonly iconTextColor: string;
}

export interface DemoGroup {
  readonly title: string;
  readonly items: readonly DemoItem[];
}

export const THEME = {
  canvas: '#0F172A',
  stage: '#0B1220',
  card: '#1E293B',
  border: '#334155',
  textPrimary: '#F8FAFC',
  textSecondary: '#CBD5E1',
  textMuted: '#94A3B8',
  textSubtle: '#64748B',
  textDark: '#0F172A',
  purple: '#6C5CE7',
  blue: '#0984E3',
  emerald: '#00B894',
  pink: '#E84393',
  gold: '#FDCB6E',
  orange: '#FF6600',
  cyan: '#38BDF8',
  violet: '#A29BFE',
  coral: '#FF6B6B',
} as const;

export const demoGroups: readonly DemoGroup[] = [
  {
    title: 'LAYOUT',
    items: [
      {
        path: 'flexbox',
        title: 'Flexbox',
        desc: 'Direction, wrap, grow, justify & align',
        icon: 'F',
        color: THEME.purple,
        iconTextColor: THEME.textPrimary,
      },
      {
        path: 'grid',
        title: 'CSS Grid',
        desc: 'Real Rust Taffy tracks, spans & gap',
        icon: 'G',
        color: THEME.blue,
        iconTextColor: THEME.textPrimary,
      },
      {
        path: 'spacing',
        title: 'Spacing',
        desc: 'Interactive padding, margin, gap & rects',
        icon: 'S',
        color: THEME.gold,
        iconTextColor: THEME.textDark,
      },
      {
        path: 'display',
        title: 'Display & Opacity',
        desc: 'display:none collapse, visibility & alpha',
        icon: 'D',
        color: THEME.pink,
        iconTextColor: THEME.textPrimary,
      },
    ],
  },
  {
    title: 'VIEWS & MEDIA',
    items: [
      {
        path: 'image',
        title: 'Image & Stretch',
        desc: 'Stretch modes, tintColor, radius & aspect boxes',
        icon: 'I',
        color: THEME.cyan,
        iconTextColor: THEME.textDark,
      },
      {
        path: 'scroll',
        title: 'Scroll & Carousels',
        desc: 'Vertical, horizontal carousel & nested scroll',
        icon: 'V',
        color: THEME.blue,
        iconTextColor: THEME.textPrimary,
      },
      {
        path: 'collection-view',
        title: 'CollectionView',
        desc: 'Multi-template virtualized list & diff patches',
        icon: 'L',
        color: THEME.emerald,
        iconTextColor: THEME.textDark,
      },
      {
        path: 'core-widgets',
        title: 'Core Native Widgets',
        desc: 'TextView, ActivityIndicator, Progress, Sheet & WebView',
        icon: 'W',
        color: THEME.cyan,
        iconTextColor: THEME.textDark,
      },
      {
        path: 'rich-text',
        title: 'Rich Text & Spans',
        desc: 'FormattedString colors, bold, mono & clickable links',
        icon: 'R',
        color: THEME.gold,
        iconTextColor: THEME.textDark,
      },
    ],
  },
  {
    title: 'NAVIGATION & MOTION',
    items: [
      {
        path: 'navigation',
        title: 'Pages, ActionBars & Transitions',
        desc: 'Native ActionBar chrome, stack push/pop & 90Hz NSA1 transitions',
        icon: 'N',
        color: THEME.purple,
        iconTextColor: THEME.textPrimary,
      },
      {
        path: 'gestures',
        title: 'Native Gestures',
        desc: '0xA8 tap, double-tap, long-press, pan, swipe & pinch',
        icon: 'P',
        color: THEME.coral,
        iconTextColor: THEME.textPrimary,
      },
      {
        path: 'animations',
        title: 'Animations',
        desc: 'Spring, timing, scale, opacity & choreo batches',
        icon: 'M',
        color: THEME.pink,
        iconTextColor: THEME.textPrimary,
      },
      {
        path: 'accessibility',
        title: 'Accessibility',
        desc: 'Roles, labels, hints, states, live regions & testIDs',
        icon: 'A',
        color: THEME.gold,
        iconTextColor: THEME.textDark,
      },
    ],
  },
  {
    title: 'STYLING & REACTIVITY',
    items: [
      {
        path: 'typography',
        title: 'Typography & Borders',
        desc: 'Type scale, align, radius & box-shadow',
        icon: 'T',
        color: THEME.cyan,
        iconTextColor: THEME.textDark,
      },
      {
        path: 'bindings',
        title: 'XML Bindings',
        desc: 'Observable + {{ bindings }} + live N-API flush',
        icon: 'X',
        color: THEME.emerald,
        iconTextColor: THEME.textDark,
      },
      {
        path: 'controls',
        title: 'Controls & Dialogs',
        desc: 'Native Input, Switch, Slider & AlertDialog',
        icon: 'C',
        color: THEME.cyan,
        iconTextColor: THEME.textDark,
      },
    ],
  },
  {
    title: 'APPS & BENCHMARKS',
    items: [
      {
        path: 'hn',
        title: 'Hacker News',
        desc: 'Sortable feed, upvotes & comment threads',
        icon: 'Y',
        color: THEME.orange,
        iconTextColor: THEME.textPrimary,
      },
      {
        path: 'bench',
        title: 'Layout Benchmark',
        desc: 'Live 50 / 200 / 500 node Rust MasonKit + N-API',
        icon: 'B',
        color: THEME.emerald,
        iconTextColor: THEME.textDark,
      },
    ],
  },
];

export const demos: readonly DemoItem[] = demoGroups.flatMap((g) => g.items);
