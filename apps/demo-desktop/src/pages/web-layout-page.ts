/**
 * Page 6: Web Grid (Mason v2) — Live Rust + Taffy CSS Grid dashboard
 * (`1fr 2fr 1fr`, `repeat(3, 1fr)`, `grid-column: span 2`, `grid-row: span 2`,
 * `position: absolute`, `aspectRatio`, live `gap`) coexisting seamlessly with
 * nested NativeScript mobile layouts (`DockLayout` + `StackLayout`) in one unified tree.
 */

import {
  Button,
  DockLayout,
  FlexboxLayout,
  Label,
  ScrollView,
  StackLayout,
  type View,
} from '@ns-experiment/compat';
import type { ThemeController, ThemePalette } from '../theme.js';
import {
  makeBadge,
  makeButton,
  makeCard,
  makeLabel,
  makePageHeader,
  makeTile,
  type ShowcasePage,
} from '../ui-helpers.js';
import type { TelemetrySnapshot } from './overview-page.js';

export type GridColumnPreset = 'asymmetric' | '3-col' | '2-col';

interface WebLayoutProps {
  display?: string;
  position?: string;
  right?: number;
  bottom?: number;
  aspectRatio?: number;
  gridTemplateColumns?: string;
  gridTemplateRows?: string;
  gridAutoRows?: string;
  gridAutoFlow?: string;
  gridColumn?: string;
  gridRow?: string;
}

const COLUMN_PRESETS: Record<GridColumnPreset, { label: string; template: string; spanFull: string }> = {
  asymmetric: { label: 'Asymmetric (1fr 2fr 1fr)', template: '1fr 2fr 1fr', spanFull: 'span 3' },
  '3-col': { label: '3-Col (repeat(3, 1fr))', template: 'repeat(3, 1fr)', spanFull: 'span 3' },
  '2-col': { label: '2-Col (repeat(2, 1fr))', template: 'repeat(2, 1fr)', spanFull: 'span 2' },
};

const GAP_PRESETS = [8, 12, 20] as const;

export interface WebLayoutPageHandle extends ShowcasePage {
  readonly dashboardGrid: FlexboxLayout;
  readonly heroSpanCard: FlexboxLayout;
  readonly tallSpanCard: StackLayout;
  readonly hybridDockCell: StackLayout;
  readonly nestedDock: DockLayout;
  readonly hybridStackCell: StackLayout;
  readonly nestedStack: StackLayout;
  readonly presetButtons: ReadonlyMap<GridColumnPreset, Button>;
  readonly gapButtons: ReadonlyMap<number, Button>;
  readonly getPreset: () => GridColumnPreset;
  readonly getGap: () => number;
  readonly setPreset: (preset: GridColumnPreset) => void;
  readonly setGap: (gap: number) => void;
  readonly updateTelemetry: (snapshot: TelemetrySnapshot) => void;
}

function asWeb<T extends View>(v: T): T & WebLayoutProps {
  return v as T & WebLayoutProps;
}

export function createWebLayoutPage(
  theme: ThemeController,
  onMutated?: () => void,
): WebLayoutPageHandle {
  let activePreset: GridColumnPreset = 'asymmetric';
  let activeGap = 12;

  const scroll = new ScrollView();
  scroll.orientation = 'vertical';

  const body = new StackLayout();
  body.orientation = 'vertical';
  body.padding = 18;
  body.gap = 11;

  body.addChild(
    makePageHeader(
      theme,
      'Web Grid — Rust + Taffy Mason v2',
      'True CSS Grid, Flexbox, Position Absolute & AspectRatio positioning real native OS views alongside StackLayout & DockLayout.',
    ),
  );

  // --- 1. Live Mason v2 Telemetry Strip (4-column CSS Grid!) ---
  const telemetryGrid = asWeb(new FlexboxLayout());
  telemetryGrid.display = 'grid';
  telemetryGrid.gridTemplateColumns = 'repeat(4, 1fr)';
  telemetryGrid.gap = 10;

  function makeMetricCard(
    eyebrow: string,
    initialVal: string,
    initialSub: string,
    valColor: (p: ThemePalette) => string,
  ): { card: StackLayout; valLbl: Label; subLbl: Label } {
    const card = makeCard(theme, { padding: 12, gap: 4, borderRadius: 8 });
    card.addChild(
      makeLabel(theme, eyebrow, {
        fontSize: 10,
        bold: true,
        height: 15,
        color: (p) => p.textMuted,
      }),
    );
    const valLbl = makeLabel(theme, initialVal, {
      fontSize: 18,
      bold: true,
      height: 24,
      color: valColor,
    });
    const subLbl = makeLabel(theme, initialSub, {
      fontSize: 11,
      height: 16,
      color: (p) => p.textSecondary,
    });
    card.addChild(valLbl);
    card.addChild(subLbl);
    telemetryGrid.addChild(card);
    return { card, valLbl, subLbl };
  }

  const mEngine = makeMetricCard('LAYOUT ENGINE', 'mason-v2', 'Rust + Taffy 0.7', (p) => p.accent);
  const mTime = makeMetricCard('LAYOUT PASS', '0.00 ms', '0 us incremental', (p) => p.success);
  const mCache = makeMetricCard('MEASURE CACHE', '0.0% hit', '0 hits / 0 calls', (p) => p.purple);
  const mTree = makeMetricCard('UNIFIED TREE', '0 nodes', '0 flattened views', (p) => p.cyan);
  body.addChild(telemetryGrid);

  // --- 2. Interactive Column & Gap Controls Card ---
  const controlsCard = makeCard(theme, { padding: 14, gap: 10, borderRadius: 10 });

  const colRow = new StackLayout();
  colRow.orientation = 'horizontal';
  colRow.gap = 8;
  colRow.height = 34;

  colRow.addChild(
    makeLabel(theme, 'Columns:', {
      fontSize: 12,
      bold: true,
      width: 68,
      height: 32,
      verticalAlignment: 'center',
      color: (p) => p.textSecondary,
    }),
  );

  const presetButtons = new Map<GridColumnPreset, Button>();
  for (const key of ['asymmetric', '3-col', '2-col'] as const) {
    const btn = makeButton(theme, COLUMN_PRESETS[key].label, {
      variant: 'secondary',
      height: 32,
      fontSize: 12,
      paddingLeft: 12,
      paddingRight: 12,
      onTap: () => setPreset(key),
    });
    presetButtons.set(key, btn);
    colRow.addChild(btn);
  }
  controlsCard.addChild(colRow);

  const gapRow = new StackLayout();
  gapRow.orientation = 'horizontal';
  gapRow.gap = 8;
  gapRow.height = 32;

  gapRow.addChild(
    makeLabel(theme, 'Grid Gap:', {
      fontSize: 12,
      bold: true,
      width: 68,
      height: 30,
      verticalAlignment: 'center',
      color: (p) => p.textSecondary,
    }),
  );

  const gapButtons = new Map<number, Button>();
  for (const g of GAP_PRESETS) {
    const btn = makeButton(theme, `${g}px`, {
      variant: 'secondary',
      width: 64,
      height: 30,
      fontSize: 12,
      onTap: () => setGap(g),
    });
    gapButtons.set(g, btn);
    gapRow.addChild(btn);
  }

  const cssSpecLbl = makeLabel(theme, '', {
    fontSize: 11,
    bold: true,
    height: 30,
    marginLeft: 8,
    padding: 6,
    borderRadius: 6,
    verticalAlignment: 'center',
    color: (p) => p.accent,
    backgroundColor: (p) => p.accentSoft,
  });
  gapRow.addChild(cssSpecLbl);
  controlsCard.addChild(gapRow);
  body.addChild(controlsCard);

  // --- 3. Live CSS Grid Dashboard ---
  const dashboardGrid = asWeb(new FlexboxLayout());
  dashboardGrid.display = 'grid';
  dashboardGrid.gridTemplateColumns = COLUMN_PRESETS[activePreset].template;
  dashboardGrid.gridAutoRows = 'minmax(118px, auto)';
  dashboardGrid.gap = activeGap;

  // Card A: Featured Hero Cell (grid-column: span 2) with position:absolute badge + aspectRatio tile
  const heroSpanCard = asWeb(new FlexboxLayout());
  heroSpanCard.display = 'flex';
  heroSpanCard.flexDirection = 'column';
  heroSpanCard.padding = 16;
  heroSpanCard.gap = 10;
  heroSpanCard.borderRadius = 10;
  heroSpanCard.borderWidth = 1;
  heroSpanCard.gridColumn = 'span 2';
  theme.bind((p) => {
    heroSpanCard.backgroundColor = p.surface;
    heroSpanCard.borderColor = p.accent;
  });

  const absBadge = asWeb(
    makeBadge(theme, 'position: absolute', (p) => ({ bg: p.successSoft, fg: p.success }), 126),
  );
  absBadge.position = 'absolute';
  absBadge.top = 12;
  absBadge.right = 12;

  heroSpanCard.addChild(
    makeLabel(theme, 'CSS GRID HERO  •  grid-column: span 2', {
      fontSize: 10,
      bold: true,
      height: 16,
      color: (p) => p.accent,
    }),
  );
  heroSpanCard.addChild(
    makeLabel(theme, 'Responsive Rust + Taffy CSS Grid Dashboard', {
      fontSize: 17,
      bold: true,
      height: 24,
    }),
  );
  heroSpanCard.addChild(
    makeLabel(
      theme,
      'Computed directly by ns-mason-core (Taffy 0.7) with native OS text measurement and view flattening.',
      {
        fontSize: 12,
        textWrap: true,
        color: (p) => p.textSecondary,
      },
    ),
  );

  const heroBottomRow = asWeb(new FlexboxLayout());
  heroBottomRow.display = 'flex';
  heroBottomRow.flexDirection = 'row';
  heroBottomRow.alignItems = 'center';
  heroBottomRow.gap = 10;

  const arBox = asWeb(makeTile('16:9 AR', '#2563EB', '#FFFFFF', { width: 88, borderRadius: 6 }));
  arBox.aspectRatio = 16 / 9;
  heroBottomRow.addChild(arBox);

  const tag1 = makeTile('fr + repeat()', '#0D9488', '#FFFFFF', { width: 96, height: 28, borderRadius: 14 });
  const tag2 = makeTile('minmax()', '#7C3AED', '#FFFFFF', { width: 84, height: 28, borderRadius: 14 });
  const tag3 = makeTile('View Flatten', '#0284C7', '#FFFFFF', { width: 96, height: 28, borderRadius: 14 });
  heroBottomRow.addChild(tag1);
  heroBottomRow.addChild(tag2);
  heroBottomRow.addChild(tag3);
  heroSpanCard.addChild(heroBottomRow);
  heroSpanCard.addChild(absBadge);
  dashboardGrid.addChild(heroSpanCard);

  // Card B: Tall Rail Cell (grid-row: span 2)
  const tallSpanCard = asWeb(makeCard(theme, { padding: 14, gap: 8, borderRadius: 10 }));
  tallSpanCard.gridRow = 'span 2';
  theme.bind((p) => {
    tallSpanCard.borderColor = p.purple;
  });

  tallSpanCard.addChild(
    makeLabel(theme, 'SPAN RAIL', {
      fontSize: 10,
      bold: true,
      height: 15,
      color: (p) => p.purple,
    }),
  );
  tallSpanCard.addChild(
    makeLabel(theme, 'grid-row: span 2', {
      fontSize: 15,
      bold: true,
      height: 22,
    }),
  );
  tallSpanCard.addChild(
    makeLabel(theme, 'Automatically spans two grid tracks + row gap.', {
      fontSize: 11,
      textWrap: true,
      color: (p) => p.textMuted,
    }),
  );

  const railSpecs: Array<[string, string, string]> = [
    ['CSS Grid', 'Taffy 0.7', '#7C3AED'],
    ['CSS Flex', 'gap + grow', '#2563EB'],
    ['AspectRatio', '16:9 native', '#0D9488'],
    ['Abs Inset', 'top / right', '#DB2777'],
    ['Hybrid Tree', '0 wrappers', '#D97706'],
  ];
  for (const [k, v, col] of railSpecs) {
    const row = new FlexboxLayout();
    row.flexDirection = 'row';
    row.justifyContent = 'space-between';
    row.alignItems = 'center';
    row.padding = 7;
    row.borderRadius = 6;
    theme.bind((p) => {
      row.backgroundColor = p.stageBg;
    });
    row.addChild(makeLabel(theme, k, { fontSize: 11, bold: true, height: 16 }));
    row.addChild(makeTile(v, col, '#FFFFFF', { width: 74, height: 20, fontSize: 10, borderRadius: 10 }));
    tallSpanCard.addChild(row);
  }
  dashboardGrid.addChild(tallSpanCard);

  // Card C: Hybrid Cell #1 — NativeScript DockLayout directly inside a CSS Grid cell
  const hybridDockCell = asWeb(makeCard(theme, { padding: 14, gap: 8, borderRadius: 10 }));
  hybridDockCell.addChild(
    makeLabel(theme, 'HYBRID CELL  •  NS DOCKLAYOUT', {
      fontSize: 10,
      bold: true,
      height: 15,
      color: (p) => p.teal,
    }),
  );
  hybridDockCell.addChild(
    makeLabel(theme, 'DockLayout inside CSS Grid', {
      fontSize: 14,
      bold: true,
      height: 20,
    }),
  );

  const nestedDock = new DockLayout();
  nestedDock.stretchLastChild = true;
  nestedDock.height = 102;
  nestedDock.padding = 4;
  nestedDock.borderRadius = 8;
  theme.bind((p) => {
    nestedDock.backgroundColor = p.stageBg;
  });

  const dTop = makeTile('dock="top" (24px)', '#0F766E', '#FFFFFF', { height: 24, fontSize: 10, borderRadius: 4 });
  DockLayout.setDock(dTop, 'top');
  const dBottom = makeTile('dock="bottom" (22px)', '#115E59', '#FFFFFF', { height: 22, fontSize: 10, borderRadius: 4 });
  DockLayout.setDock(dBottom, 'bottom');
  const dLeft = makeTile('left', '#0284C7', '#FFFFFF', { width: 52, fontSize: 10, borderRadius: 4 });
  DockLayout.setDock(dLeft, 'left');
  const dCenter = makeTile('stretchLastChild', '#059669', '#FFFFFF', { fontSize: 11, borderRadius: 4 });

  nestedDock.addChild(dTop);
  nestedDock.addChild(dBottom);
  nestedDock.addChild(dLeft);
  nestedDock.addChild(dCenter);
  hybridDockCell.addChild(nestedDock);
  dashboardGrid.addChild(hybridDockCell);

  // Card D: Hybrid Cell #2 — NativeScript StackLayout (V + H) directly inside a CSS Grid cell
  const hybridStackCell = asWeb(makeCard(theme, { padding: 14, gap: 8, borderRadius: 10 }));
  hybridStackCell.addChild(
    makeLabel(theme, 'HYBRID CELL  •  NS STACKLAYOUT', {
      fontSize: 10,
      bold: true,
      height: 15,
      color: (p) => p.warning,
    }),
  );
  hybridStackCell.addChild(
    makeLabel(theme, 'StackLayout inside CSS Grid', {
      fontSize: 14,
      bold: true,
      height: 20,
    }),
  );

  const nestedStack = new StackLayout();
  nestedStack.orientation = 'vertical';
  nestedStack.padding = 8;
  nestedStack.gap = 6;
  nestedStack.borderRadius = 8;
  theme.bind((p) => {
    nestedStack.backgroundColor = p.stageBg;
  });

  const nestedRowH = new StackLayout();
  nestedRowH.orientation = 'horizontal';
  nestedRowH.gap = 6;
  nestedRowH.height = 28;
  nestedRowH.addChild(makeTile('H-Stack A', '#2563EB', '#FFFFFF', { width: 84, height: 26, fontSize: 10 }));
  nestedRowH.addChild(makeTile('H-Stack B', '#7C3AED', '#FFFFFF', { width: 84, height: 26, fontSize: 10 }));
  nestedRowH.addChild(makeTile('H-Stack C', '#DB2777', '#FFFFFF', { width: 84, height: 26, fontSize: 10 }));

  nestedStack.addChild(nestedRowH);
  nestedStack.addChild(
    makeTile('V-Stack Row 1 — Zero Wrapper Hacks', '#1E3A5F', '#BAE6FD', { height: 28, fontSize: 11 }),
  );
  nestedStack.addChild(
    makeTile('V-Stack Row 2 — Unified Rust Arena', '#334155', '#F8FAFC', { height: 28, fontSize: 11 }),
  );
  hybridStackCell.addChild(nestedStack);
  dashboardGrid.addChild(hybridStackCell);

  // Card E: Full-Width Summary Footer Cell
  const footerCard = asWeb(makeCard(theme, { padding: 14, gap: 6, borderRadius: 10 }));
  footerCard.gridColumn = COLUMN_PRESETS[activePreset].spanFull;
  footerCard.addChild(
    makeLabel(theme, 'UNIFIED HYBRID LAYOUT ENGINE', {
      fontSize: 10,
      bold: true,
      height: 15,
      color: (p) => p.success,
    }),
  );
  footerCard.addChild(
    makeLabel(
      theme,
      'CSS Grid, CSS Flexbox, CSS Block, Position Absolute, AspectRatio, StackLayout, GridLayout, DockLayout, WrapLayout & AbsoluteLayout all solve in ONE Rust + Taffy Mason v2 pass.',
      {
        fontSize: 12,
        textWrap: true,
        color: (p) => p.textSecondary,
      },
    ),
  );
  dashboardGrid.addChild(footerCard);

  body.addChild(dashboardGrid);
  scroll.content = body;

  function syncControlStyles(): void {
    const p = theme.palette;
    for (const [key, btn] of presetButtons.entries()) {
      const active = key === activePreset;
      btn.backgroundColor = active ? p.accent : p.secondaryBtnBg;
      btn.color = active ? (p.mode === 'dark' && p.variant === 'fluent' ? '#0C1824' : p.textOnAccent) : p.secondaryBtnText;
      btn.borderColor = active ? p.accent : p.border;
    }
    for (const [g, btn] of gapButtons.entries()) {
      const active = g === activeGap;
      btn.backgroundColor = active ? p.accent : p.secondaryBtnBg;
      btn.color = active ? (p.mode === 'dark' && p.variant === 'fluent' ? '#0C1824' : p.textOnAccent) : p.secondaryBtnText;
      btn.borderColor = active ? p.accent : p.border;
    }
    cssSpecLbl.text = `grid-template-columns: ${COLUMN_PRESETS[activePreset].template}; gap: ${activeGap}px`;
  }

  function setPreset(preset: GridColumnPreset): void {
    activePreset = preset;
    dashboardGrid.gridTemplateColumns = COLUMN_PRESETS[preset].template;
    footerCard.gridColumn = COLUMN_PRESETS[preset].spanFull;
    syncControlStyles();
    onMutated?.();
  }

  function setGap(gap: number): void {
    activeGap = gap;
    dashboardGrid.gap = gap;
    syncControlStyles();
    onMutated?.();
  }

  theme.bind(() => {
    syncControlStyles();
  });

  return {
    id: 'web-grid',
    title: 'Web Grid (Mason v2)',
    navLabel: 'Web Grid',
    view: scroll,
    dashboardGrid,
    heroSpanCard,
    tallSpanCard,
    hybridDockCell,
    nestedDock,
    hybridStackCell,
    nestedStack,
    presetButtons,
    gapButtons,
    getPreset: () => activePreset,
    getGap: () => activeGap,
    setPreset,
    setGap,
    updateTelemetry(snapshot: TelemetrySnapshot): void {
      const engine = snapshot.layoutEngine ?? 'mason-v2';
      const calls = snapshot.measureCalls ?? 0;
      const hits = snapshot.measureCacheHits ?? 0;
      const totalMeasures = calls + hits;
      const hitPct = totalMeasures > 0 ? (hits / totalMeasures) * 100 : 0;
      const flattened = snapshot.flattenedNodes ?? 0;
      const layoutUs = Math.round(snapshot.layoutMs * 1000);

      mEngine.valLbl.text = engine;
      mEngine.subLbl.text = 'Rust + Taffy 0.7';
      mTime.valLbl.text = `${snapshot.layoutMs.toFixed(2)} ms`;
      mTime.subLbl.text = `${layoutUs} us pass`;
      mCache.valLbl.text = `${hitPct.toFixed(1)}% hit`;
      mCache.subLbl.text = `${hits} hits / ${calls} calls`;
      mTree.valLbl.text = `${snapshot.activeNodes} nodes`;
      mTree.subLbl.text = `${flattened} flattened`;
    },
  };
}
