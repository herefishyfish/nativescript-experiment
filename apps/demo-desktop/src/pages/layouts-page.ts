/**
 * Page 2: Layouts — Live visual demos of StackLayout (H + V), GridLayout (fixed/auto/* + spans),
 * FlexboxLayout (space-between + flexGrow 1:2), DockLayout, and WrapLayout.
 */

import {
  DockLayout,
  FlexboxLayout,
  GridLayout,
  ScrollView,
  StackLayout,
  WrapLayout,
} from '@ns-experiment/compat';
import type { ThemeController } from '../theme.js';
import {
  makeCard,
  makeLabel,
  makePageHeader,
  makeTile,
  type ShowcasePage,
} from '../ui-helpers.js';

export function createLayoutsPage(theme: ThemeController): ShowcasePage {
  const scroll = new ScrollView();
  scroll.orientation = 'vertical';

  const body = new StackLayout();
  body.orientation = 'vertical';
  body.padding = 24;
  body.gap = 16;

  body.addChild(
    makePageHeader(
      theme,
      'Core Layout Engines',
      'Every @ns-experiment/compat layout container measured by Rust ns-mason-core v2 on real native OS views.',
    ),
  );

  // --- 1. StackLayout (Horizontal + Vertical) ---
  const stackCard = makeCard(theme, { padding: 16, gap: 10 });
  stackCard.addChild(
    makeLabel(theme, '1. StackLayout (Horizontal + Nested Vertical)', {
      fontSize: 15,
      bold: true,
      height: 22,
    }),
  );

  const stackStage = new StackLayout();
  stackStage.orientation = 'vertical';
  stackStage.padding = 10;
  stackStage.gap = 8;
  stackStage.borderRadius = 8;
  theme.bind((p) => {
    stackStage.backgroundColor = p.stageBg;
  });

  const stackH = new StackLayout();
  stackH.orientation = 'horizontal';
  stackH.gap = 8;
  stackH.height = 40;
  stackH.addChild(makeTile('H1 (110px)', '#2563EB', '#FFFFFF', { width: 110, height: 34 }));
  stackH.addChild(makeTile('H2 (140px)', '#0284C7', '#FFFFFF', { width: 140, height: 34 }));
  stackH.addChild(makeTile('H3 (120px)', '#0D9488', '#FFFFFF', { width: 120, height: 34 }));
  stackH.addChild(makeTile('H4 (96px)', '#7C3AED', '#FFFFFF', { width: 96, height: 34 }));

  const stackV = new StackLayout();
  stackV.orientation = 'vertical';
  stackV.gap = 6;
  stackV.addChild(makeTile('Vertical Row A — full width stretch', '#334155', '#F8FAFC', { height: 28 }));
  stackV.addChild(makeTile('Vertical Row B — stacked beneath A', '#1E3A5F', '#BAE6FD', { height: 28 }));

  stackStage.addChild(stackH);
  stackStage.addChild(stackV);
  stackCard.addChild(stackStage);
  body.addChild(stackCard);

  // --- 2. GridLayout (fixed / auto / * + colSpan & rowSpan) ---
  const gridCard = makeCard(theme, { padding: 16, gap: 10 });
  gridCard.addChild(
    makeLabel(theme, '2. GridLayout (rows="36, auto, *"  columns="110, *, 2*" + spans)', {
      fontSize: 15,
      bold: true,
      height: 22,
    }),
  );

  const gridStage = new StackLayout();
  gridStage.orientation = 'vertical';
  gridStage.padding = 10;
  gridStage.borderRadius = 8;
  theme.bind((p) => {
    gridStage.backgroundColor = p.stageBg;
  });

  const grid = new GridLayout();
  grid.rows = '36, auto, *';
  grid.columns = '110, *, 2*';
  grid.rowGap = 6;
  grid.columnGap = 6;
  grid.height = 132;

  const gFixed = makeTile('110x36', '#7C3AED');
  GridLayout.setRow(gFixed, 0);
  GridLayout.setColumn(gFixed, 0);

  const gColSpan = makeTile('colSpan=2 (* + 2*)', '#6D28D9');
  GridLayout.setRow(gColSpan, 0);
  GridLayout.setColumn(gColSpan, 1);
  GridLayout.setColumnSpan(gColSpan, 2);

  const gRowSpan = makeTile('rowSpan=2', '#9333EA');
  GridLayout.setRow(gRowSpan, 1);
  GridLayout.setColumn(gRowSpan, 0);
  GridLayout.setRowSpan(gRowSpan, 2);

  const gAuto1 = makeTile('auto (30px)', '#DB2777', '#FFFFFF', { height: 30 });
  GridLayout.setRow(gAuto1, 1);
  GridLayout.setColumn(gAuto1, 1);

  const gAuto2 = makeTile('r1 c2 (2*)', '#BE185D', '#FFFFFF', { height: 30 });
  GridLayout.setRow(gAuto2, 1);
  GridLayout.setColumn(gAuto2, 2);

  const gStar1 = makeTile('1* track', '#0284C7');
  GridLayout.setRow(gStar1, 2);
  GridLayout.setColumn(gStar1, 1);

  const gStar2 = makeTile('2* track (2x width)', '#0D9488');
  GridLayout.setRow(gStar2, 2);
  GridLayout.setColumn(gStar2, 2);

  grid.addChild(gFixed);
  grid.addChild(gColSpan);
  grid.addChild(gRowSpan);
  grid.addChild(gAuto1);
  grid.addChild(gAuto2);
  grid.addChild(gStar1);
  grid.addChild(gStar2);

  gridStage.addChild(grid);
  gridCard.addChild(gridStage);
  body.addChild(gridCard);

  // --- 3. FlexboxLayout (space-between + flexGrow 1:2) ---
  const flexCard = makeCard(theme, { padding: 16, gap: 10 });
  flexCard.addChild(
    makeLabel(theme, '3. FlexboxLayout (space-between + flexGrow 1:2)', {
      fontSize: 15,
      bold: true,
      height: 22,
    }),
  );

  const flexStage = new StackLayout();
  flexStage.orientation = 'vertical';
  flexStage.padding = 10;
  flexStage.gap = 8;
  flexStage.borderRadius = 8;
  theme.bind((p) => {
    flexStage.backgroundColor = p.stageBg;
  });

  const flexBetween = new FlexboxLayout();
  flexBetween.flexDirection = 'row';
  flexBetween.justifyContent = 'space-between';
  flexBetween.alignItems = 'center';
  flexBetween.height = 40;
  flexBetween.addChild(makeTile('Start', '#0891B2', '#FFFFFF', { width: 104, height: 30 }));
  flexBetween.addChild(makeTile('Space-Between', '#0284C7', '#FFFFFF', { width: 130, height: 30 }));
  flexBetween.addChild(makeTile('End', '#2563EB', '#FFFFFF', { width: 104, height: 30 }));

  const flexGrow = new FlexboxLayout();
  flexGrow.flexDirection = 'row';
  flexGrow.alignItems = 'stretch';
  flexGrow.gap = 6;
  flexGrow.height = 38;

  const fgFixed = makeTile('Fixed 90', '#4F46E5', '#FFFFFF', { width: 90 });
  FlexboxLayout.setFlexGrow(fgFixed, 0);

  const fg1 = makeTile('flexGrow: 1', '#0891B2');
  FlexboxLayout.setFlexBasis(fg1, 0);
  FlexboxLayout.setFlexGrow(fg1, 1);

  const fg2 = makeTile('flexGrow: 2', '#059669');
  FlexboxLayout.setFlexBasis(fg2, 0);
  FlexboxLayout.setFlexGrow(fg2, 2);

  flexGrow.addChild(fgFixed);
  flexGrow.addChild(fg1);
  flexGrow.addChild(fg2);

  flexStage.addChild(flexBetween);
  flexStage.addChild(flexGrow);
  flexCard.addChild(flexStage);
  body.addChild(flexCard);

  // --- 4. DockLayout (top / bottom / left / right + stretchLastChild) ---
  const dockCard = makeCard(theme, { padding: 16, gap: 10 });
  dockCard.addChild(
    makeLabel(theme, '4. DockLayout (top / bottom / left / right + stretchLastChild)', {
      fontSize: 15,
      bold: true,
      height: 22,
    }),
  );

  const dockStage = new StackLayout();
  dockStage.orientation = 'vertical';
  dockStage.padding = 10;
  dockStage.borderRadius = 8;
  theme.bind((p) => {
    dockStage.backgroundColor = p.stageBg;
  });

  const dock = new DockLayout();
  dock.stretchLastChild = true;
  dock.height = 128;

  const dockTop = makeTile('TOP BAR (26px)', '#B45309', '#FFFFFF', { height: 26, borderRadius: 4 });
  DockLayout.setDock(dockTop, 'top');

  const dockBottom = makeTile('BOTTOM STATUS (24px)', '#92400E', '#FFFFFF', { height: 24, borderRadius: 4 });
  DockLayout.setDock(dockBottom, 'bottom');

  const dockLeft = makeTile('LEFT (96)', '#047857', '#FFFFFF', { width: 96, borderRadius: 4 });
  DockLayout.setDock(dockLeft, 'left');

  const dockRight = makeTile('RIGHT (104)', '#065F46', '#FFFFFF', { width: 104, borderRadius: 4 });
  DockLayout.setDock(dockRight, 'right');

  const dockCenter = makeTile('CENTER (stretchLastChild)', '#059669', '#FFFFFF', { borderRadius: 4 });

  dock.addChild(dockTop);
  dock.addChild(dockBottom);
  dock.addChild(dockLeft);
  dock.addChild(dockRight);
  dock.addChild(dockCenter);

  dockStage.addChild(dock);
  dockCard.addChild(dockStage);
  body.addChild(dockCard);

  // --- 5. WrapLayout ---
  const wrapCard = makeCard(theme, { padding: 16, gap: 10 });
  wrapCard.addChild(
    makeLabel(theme, '5. WrapLayout (Responsive Multi-Row Flow)', {
      fontSize: 15,
      bold: true,
      height: 22,
    }),
  );

  const wrapStage = new StackLayout();
  wrapStage.orientation = 'vertical';
  wrapStage.padding = 10;
  wrapStage.borderRadius = 8;
  theme.bind((p) => {
    wrapStage.backgroundColor = p.stageBg;
  });

  const wrap = new WrapLayout();
  wrap.orientation = 'horizontal';
  wrap.gap = 8;

  const wrapChips: Array<[string, string, number]> = [
    ['StackLayout', '#2563EB', 112],
    ['GridLayout', '#7C3AED', 104],
    ['FlexboxLayout', '#0891B2', 124],
    ['DockLayout', '#059669', 108],
    ['WrapLayout', '#D97706', 110],
    ['ScrollView', '#DB2777', 102],
    ['ContentView', '#4F46E5', 118],
    ['Native Views', '#0D9488', 112],
    ['Mason v2', '#E11D48', 104],
    ['SAB Ring', '#0284C7', 98],
  ];
  for (const [text, bg, width] of wrapChips) {
    wrap.addChild(makeTile(text, bg, '#FFFFFF', { width, height: 30, borderRadius: 15 }));
  }

  wrapStage.addChild(wrap);
  wrapCard.addChild(wrapStage);
  body.addChild(wrapCard);

  scroll.content = body;

  return {
    id: 'layouts',
    title: 'Layouts',
    navLabel: 'Layouts',
    view: scroll,
  };
}
