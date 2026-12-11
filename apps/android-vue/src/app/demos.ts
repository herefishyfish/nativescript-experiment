export type DemoPath =
  | 'home'
  | 'flexbox'
  | 'grid'
  | 'spacing'
  | 'display'
  | 'typography'
  | 'reactivity'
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
        path: 'reactivity',
        title: 'Vue Reactivity',
        desc: 'ref() + computed() + live N-API flush',
        icon: 'V',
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

/** Shared layout styles matching `apps/android-angular/src/app/shared/theme.css`. */
export const SHARED_STYLES = {
  screenHost: {
    display: 'flex',
    flexDirection: 'column',
    flexGrow: 1,
    flexShrink: 1,
    flexBasis: 0,
    minHeight: 0,
    overflow: 'hidden',
    backgroundColor: THEME.canvas,
  },
  pageScroll: {
    display: 'flex',
    flexDirection: 'column',
    flexGrow: 1,
    flexShrink: 1,
    flexBasis: 0,
    minHeight: 0,
    overflowX: 'hidden',
    overflowY: 'scroll',
    backgroundColor: THEME.canvas,
  },
  pageBody: {
    display: 'flex',
    flexDirection: 'column',
    flexShrink: 0,
    padding: 16,
    gap: 14,
    backgroundColor: THEME.canvas,
  },
  block: {
    display: 'flex',
    flexDirection: 'column',
    flexShrink: 0,
    gap: 8,
  },
  sectionLabel: {
    height: 18,
    fontSize: 11,
    fontWeight: 'bold',
    color: THEME.textMuted,
  },
  card: {
    display: 'flex',
    flexDirection: 'column',
    flexShrink: 0,
    padding: 14,
    gap: 8,
    backgroundColor: THEME.card,
    borderRadius: 14,
    borderWidth: 1,
    borderColor: THEME.border,
  },
  stage: {
    display: 'flex',
    flexShrink: 0,
    padding: 12,
    backgroundColor: THEME.stage,
    borderRadius: 16,
    borderWidth: 1.5,
    borderColor: THEME.border,
  },
  chipRow: {
    display: 'flex',
    flexDirection: 'row',
    flexShrink: 0,
    height: 38,
    gap: 8,
  },
  chip: {
    display: 'flex',
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    flexGrow: 1,
    height: 38,
    backgroundColor: THEME.card,
    borderRadius: 10,
    borderWidth: 1.5,
    borderColor: THEME.border,
  },
  chipLabel: {
    flexGrow: 1,
    height: 22,
    fontSize: 12,
    color: THEME.textSecondary,
    textAlign: 'center',
    fontWeight: 'bold',
  },
  summary: {
    height: 28,
    fontSize: 11,
    color: THEME.textMuted,
    textAlign: 'center',
  },
  cellLabel: {
    width: 44,
    height: 22,
    fontSize: 14,
    color: '#FFFFFF',
    textAlign: 'center',
    fontWeight: 'bold',
  },
} as const;
