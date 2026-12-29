/**
 * Page 7: Web CSS (Mason v2.1) — Live W3C CSS layout & native styling showcase:
 * - grid-template-areas ("header header" "nav main")
 * - calc()/clamp() sizing & live LTR/RTL logical props
 * - CSS visual styling applied to real native OS views (GtkCssProvider on Linux, Win32 theming on Windows)
 */

import {
  Button,
  FlexboxLayout,
  Label,
  ScrollView,
  StackLayout,
  type View,
} from '@ns-experiment/compat';
import type { ThemeController } from '../theme.js';
import {
  makeButton,
  makeCard,
  makeLabel,
  makePageHeader,
  type ShowcasePage,
} from '../ui-helpers.js';

export type CssDirectionMode = 'ltr' | 'rtl';

interface WebCssProps {
  display?: string;
  position?: string;
  cssText?: string;
  gridTemplateColumns?: string;
  gridTemplateRows?: string;
  gridTemplateAreas?: string;
  gridArea?: string;
  direction?: CssDirectionMode;
  zIndex?: number;
}

export interface WebCssPageHandle extends ShowcasePage {
  readonly areasGrid: FlexboxLayout;
  readonly areaHeader: Label;
  readonly areaNav: Label;
  readonly areaMain: Label;
  readonly calcBar: Label;
  readonly logicalBox: FlexboxLayout;
  readonly logicalChild: Label;
  readonly directionToggleBtn: Button;
  readonly getDirection: () => CssDirectionMode;
  readonly setDirection: (dir: CssDirectionMode) => void;
}

function asCss<T extends View>(v: T): T & WebCssProps {
  return v as T & WebCssProps;
}

function makeCssLabel(
  text: string,
  cssText: string,
  opts?: {
    width?: number;
    height?: number;
    fontSize?: number;
    bold?: boolean;
    color?: string;
    textAlign?: 'left' | 'center' | 'right';
    textWrap?: boolean;
  },
): Label & WebCssProps {
  const lbl = asCss(new Label());
  lbl.text = text;
  lbl.fontSize = opts?.fontSize ?? 11;
  if (opts?.bold) lbl.fontWeight = 'bold';
  lbl.color = opts?.color ?? '#FFFFFF';
  lbl.textAlignment = opts?.textAlign ?? 'center';
  if (opts?.textWrap !== undefined) lbl.textWrap = opts.textWrap;
  if (opts?.width !== undefined) lbl.width = opts.width;
  if (opts?.height !== undefined) lbl.height = opts.height;
  lbl.cssText = cssText;
  return lbl;
}

export function createWebCssPage(
  theme: ThemeController,
  onMutated?: () => void,
): WebCssPageHandle {
  let dirMode: CssDirectionMode = 'ltr';

  const scroll = new ScrollView();
  scroll.orientation = 'vertical';

  const body = new StackLayout();
  body.orientation = 'vertical';
  body.padding = 14;
  body.gap = 8;

  // Compact Header + LTR/RTL Direction Toggle Bar
  const topRow = asCss(new FlexboxLayout());
  topRow.display = 'flex';
  topRow.flexDirection = 'row';
  topRow.justifyContent = 'space-between';
  topRow.alignItems = 'center';

  const header = makePageHeader(
    theme,
    'Web CSS — Mason v2.1 Native Engine',
    'Grid Areas, calc()/clamp(), RTL Logical Props, CSS Borders, Colors & Typography on real native OS views.',
  );
  header.marginBottom = 0;

  const directionToggleBtn = makeButton(theme, 'Direction: LTR  (Toggle RTL)', {
    variant: 'primary',
    height: 32,
    fontSize: 12,
    paddingLeft: 12,
    paddingRight: 12,
    onTap: () => setDirection(dirMode === 'ltr' ? 'rtl' : 'ltr'),
  });

  topRow.addChild(header);
  topRow.addChild(directionToggleBtn);
  body.addChild(topRow);

  // Row 1: Styled Surfaces & Accents
  const gradGrid = asCss(new FlexboxLayout());
  gradGrid.display = 'grid';
  gradGrid.gridTemplateColumns = 'repeat(3, 1fr)';
  gradGrid.gap = 10;

  const tile1 = makeCssLabel(
    'Indigo Surface\nborder-radius: 10px',
    'background-color: #4f46e5; border-radius: 10px;',
    { height: 64, fontSize: 11, bold: true, textWrap: true },
  );
  const tile2 = makeCssLabel(
    'Sky Accent\nborder-radius: 10px',
    'background-color: #0284c7; border-radius: 10px;',
    { height: 64, fontSize: 11, bold: true, textWrap: true },
  );
  const tile3 = makeCssLabel(
    'Emerald Accent\nborder-radius: 10px',
    'background-color: #059669; border-radius: 10px;',
    { height: 64, fontSize: 11, bold: true, textWrap: true },
  );
  gradGrid.addChild(tile1);
  gradGrid.addChild(tile2);
  gradGrid.addChild(tile3);
  body.addChild(gradGrid);

  // Row 2: grid-template-areas + calc()/clamp() & RTL Logical Props
  const row4 = asCss(new FlexboxLayout());
  row4.display = 'grid';
  row4.gridTemplateColumns = '1fr 1fr';
  row4.gap = 10;

  // Card A: grid-template-areas ("header header" "nav main")
  const areasCard = makeCard(theme, { padding: 10, gap: 8, borderRadius: 10 });
  areasCard.addChild(
    makeLabel(theme, 'GRID-TEMPLATE-AREAS  •  "header header" / "nav main"', {
      fontSize: 10,
      bold: true,
      height: 14,
      color: (p) => p.cyan,
    }),
  );

  const areasGrid = asCss(new FlexboxLayout());
  areasGrid.display = 'grid';
  areasGrid.cssText =
    'display: grid; grid-template-columns: 92px 1fr; grid-template-rows: 28px 54px; grid-template-areas: "header header" "nav main"; gap: 6px;';

  const areaHeader = makeCssLabel(
    'grid-area: header',
    'grid-area: header; background-color: #0284c7; border-radius: 6px;',
    { fontSize: 11, bold: true },
  );
  const areaNav = makeCssLabel(
    'grid-area:\nnav',
    'grid-area: nav; background-color: #0f766e; border-radius: 6px;',
    { fontSize: 10, bold: true, textWrap: true },
  );
  const areaMain = makeCssLabel(
    'grid-area: main  (1fr named track)',
    'grid-area: main; background-color: #1e293b; border: 1px solid #38bdf8; border-radius: 6px;',
    { fontSize: 11, bold: true },
  );
  areasGrid.addChild(areaHeader);
  areasGrid.addChild(areaNav);
  areasGrid.addChild(areaMain);
  areasCard.addChild(areasGrid);
  row4.addChild(areasCard);

  // Card B: calc() / clamp() + RTL Logical Props
  const logicalCard = makeCard(theme, { padding: 10, gap: 8, borderRadius: 10 });
  const logicalTitle = makeLabel(theme, 'CALC() / CLAMP() & LOGICAL PROPS (LTR)', {
    fontSize: 10,
    bold: true,
    height: 14,
    color: (p) => p.success,
  });
  logicalCard.addChild(logicalTitle);

  const calcBar = makeCssLabel(
    'width: clamp(160px, calc(100% - 16px), 380px); height: calc(1.75rem + 2px)',
    'width: clamp(160px, calc(100% - 16px), 380px); height: calc(1.75rem + 2px); background-color: #059669; border-radius: 6px;',
    { fontSize: 10, bold: true },
  );
  logicalCard.addChild(calcBar);

  const logicalBox = asCss(new FlexboxLayout());
  logicalBox.display = 'flex';
  logicalBox.flexDirection = 'row';
  logicalBox.alignItems = 'center';
  logicalBox.height = 48;

  const logicalChild = makeCssLabel(
    'padding-inline-start: 36px  |  border-inline-start: 5px',
    'background-color: #6366f1; border-radius: 6px; height: 30px; padding: 0 10px;',
    { fontSize: 10, bold: true },
  );
  logicalBox.addChild(logicalChild);
  logicalCard.addChild(logicalBox);

  function syncLogicalStyles(): void {
    const p = theme.palette;
    const bgHex = p.stageBg;
    logicalTitle.text = `CALC() / CLAMP() & LOGICAL PROPS (${dirMode.toUpperCase()})`;
    directionToggleBtn.text =
      dirMode === 'ltr' ? 'Direction: LTR  (Toggle RTL)' : 'Direction: RTL  (Toggle LTR)';
    logicalBox.cssText =
      `display: flex; flex-direction: row; align-items: center; direction: ${dirMode}; ` +
      `padding-inline-start: 36px; padding-inline-end: 8px; margin-inline-end: 12px; ` +
      `border-inline-start: 5px solid #38bdf8; border-inline-end: 1px dashed #64748b; ` +
      `background-color: ${bgHex}; border-radius: 6px;`;
  }

  theme.bind(() => {
    syncLogicalStyles();
  });

  row4.addChild(logicalCard);
  body.addChild(row4);

  // Row 3: Web Typography Showcase
  const typoCard = makeCard(theme, { padding: 10, gap: 6, borderRadius: 10 });
  typoCard.addChild(
    makeLabel(theme, 'NATIVE TYPOGRAPHY  •  DECORATION / TRANSFORM / ELLIPSIS', {
      fontSize: 10,
      bold: true,
      height: 14,
      color: (p) => p.accent,
    }),
  );

  const typoGrid = asCss(new FlexboxLayout());
  typoGrid.display = 'grid';
  typoGrid.gridTemplateColumns = 'minmax(0, 1fr) minmax(0, 1fr)';
  typoGrid.gap = 8;

  const decoWavyLbl = makeCssLabel(
    'Underline Accent Decoration',
    'text-decoration: underline; line-height: 1.5;',
    { height: 26, fontSize: 13, bold: true, textAlign: 'left' },
  );
  const strikeLbl = makeCssLabel(
    'Line-Through Native Text Styling',
    'text-decoration: line-through;',
    { height: 26, fontSize: 13, bold: true, textAlign: 'left' },
  );
  const upperSpacingLbl = makeCssLabel(
    'uppercase + letter-spacing 3px',
    'text-transform: uppercase; letter-spacing: 3px; line-height: 1.5;',
    { height: 24, fontSize: 11, bold: true, textAlign: 'left' },
  );
  const ellipsisLbl = makeCssLabel(
    'text-overflow: ellipsis truncates very long single-line content cleanly inside its bounded container without wrapping',
    'min-width: 0; overflow: hidden; text-overflow: ellipsis; white-space: nowrap;',
    { height: 24, fontSize: 12, textAlign: 'left', textWrap: false },
  );

  theme.bind((p) => {
    decoWavyLbl.color = p.textPrimary;
    strikeLbl.color = p.textPrimary;
    upperSpacingLbl.color = p.accent;
    ellipsisLbl.color = p.textSecondary;
  });

  typoGrid.addChild(decoWavyLbl);
  typoGrid.addChild(strikeLbl);
  typoGrid.addChild(upperSpacingLbl);
  typoGrid.addChild(ellipsisLbl);
  typoCard.addChild(typoGrid);
  body.addChild(typoCard);

  scroll.content = body;

  function setDirection(dir: CssDirectionMode): void {
    dirMode = dir;
    syncLogicalStyles();
    onMutated?.();
  }

  return {
    id: 'web-css',
    title: 'Web CSS (Mason v2.1)',
    navLabel: 'Web CSS',
    view: scroll,
    areasGrid,
    areaHeader,
    areaNav,
    areaMain,
    calcBar,
    logicalBox,
    logicalChild,
    directionToggleBtn,
    getDirection: () => dirMode,
    setDirection,
  };
}
