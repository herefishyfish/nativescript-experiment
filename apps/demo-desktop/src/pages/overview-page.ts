/**
 * Page 1: Overview — Hero banner, interactive counter, live SAB kernel telemetry,
 * theme toggle, and quick feature badges (cross-platform Win32 HWND / Linux GTK4).
 */

import {
  Button,
  GridLayout,
  Label,
  ScrollView,
  StackLayout,
  WrapLayout,
} from '@ns-experiment/compat';
import { Device, isLinux, isWindows } from '@ns-experiment/core';
import type { ThemeController, ThemePalette } from '../theme.js';
import {
  makeBadge,
  makeButton,
  makeCard,
  makeLabel,
  type ShowcasePage,
} from '../ui-helpers.js';

export interface TelemetrySnapshot {
  readonly ringCommands: number;
  readonly totalFlushed: number;
  readonly layoutMs: number;
  readonly activeNodes: number;
  readonly width: number;
  readonly height: number;
  readonly backendLabel: string;
  readonly layoutEngine?: string;
  readonly measureCalls?: number;
  readonly measureCacheHits?: number;
  readonly flattenedNodes?: number;
}

export interface OverviewPageHandle extends ShowcasePage {
  readonly incrementBtn: Button;
  readonly decrementBtn: Button;
  readonly resetBtn: Button;
  readonly heroThemeBtn: Button;
  readonly getCount: () => number;
  readonly increment: () => void;
  readonly decrement: () => void;
  readonly reset: () => void;
  readonly updateTelemetry: (snapshot: TelemetrySnapshot) => void;
  readonly syncThemeButton: () => void;
}

export function createOverviewPage(
  theme: ThemeController,
  onToggleTheme: () => void,
  platformInfo?: { osName: string; nativeControlsLabel: string; themeLabel: string },
): OverviewPageHandle {
  const isLin = isLinux || process.platform === 'linux';
  const osName = platformInfo?.osName ?? (isLin ? 'Linux' : isWindows || process.platform === 'win32' ? 'Windows' : process.platform);
  const nativeControlsLabel =
    platformInfo?.nativeControlsLabel ?? (isLin ? 'GTK4 Native Widgets' : 'Win32 Native HWNDs');
  const themeLabel = platformInfo?.themeLabel ?? (isLin ? 'Adwaita' : 'Fluent');

  let count = 0;
  let tapCount = 0;

  const scroll = new ScrollView();
  scroll.orientation = 'vertical';

  const body = new StackLayout();
  body.orientation = 'vertical';
  body.padding = 24;
  body.gap = 16;

  // --- Hero Banner ---
  const hero = makeCard(theme, { padding: 20, gap: 12, accentBorder: true });

  const heroTop = new GridLayout();
  heroTop.columns = '*, auto';
  heroTop.rows = 'auto';

  const heroTitles = new StackLayout();
  heroTitles.orientation = 'vertical';
  heroTitles.gap = 4;
  GridLayout.setColumn(heroTitles, 0);

  heroTitles.addChild(
    makeLabel(theme, `NATIVESCRIPT NEXT  •  ${osName.toUpperCase()} DESKTOP`, {
      fontSize: 11,
      bold: true,
      height: 18,
      color: (p) => p.accent,
    }),
  );
  heroTitles.addChild(
    makeLabel(theme, `NativeScript Next — ${osName} Native Views`, {
      fontSize: 24,
      bold: true,
      height: 34,
      color: (p) => p.textPrimary,
    }),
  );
  heroTitles.addChild(
    makeLabel(
      theme,
      `Real ${nativeControlsLabel} driven by @ns-experiment/kernel SharedArrayBuffer and Rust ns-mason-core v2 layout.`,
      {
        fontSize: 13,
        height: 32,
        textWrap: true,
        color: (p) => p.textSecondary,
      },
    ),
  );

  const heroThemeBtn = makeButton(theme, 'Switch to Light', {
    variant: 'primary',
    width: 148,
    height: 36,
    verticalAlignment: 'center',
    onTap: onToggleTheme,
  });
  GridLayout.setColumn(heroThemeBtn, 1);

  heroTop.addChild(heroTitles);
  heroTop.addChild(heroThemeBtn);
  hero.addChild(heroTop);

  // Feature badges row
  const badgeWrap = new WrapLayout();
  badgeWrap.orientation = 'horizontal';
  badgeWrap.gap = 8;

  const badges: Array<{ label: string; w: number; tone: 'accent' | 'success' | 'purple' }> = [
    { label: 'SAB Command Ring', w: 136, tone: 'accent' },
    { label: nativeControlsLabel, w: 152, tone: 'success' },
    { label: 'Mason v2 (Rust)', w: 122, tone: 'purple' },
    { label: 'Compat + React', w: 122, tone: 'accent' },
    { label: `${themeLabel} Theme`, w: 118, tone: 'success' },
  ];
  for (const b of badges) {
    badgeWrap.addChild(
      makeBadge(
        theme,
        b.label,
        (p) => {
          if (b.tone === 'success') return { bg: p.successSoft, fg: p.success };
          if (b.tone === 'purple') return { bg: p.surfaceElevated, fg: p.purple };
          return { bg: p.accentSoft, fg: p.accent };
        },
        b.w,
      ),
    );
  }
  hero.addChild(badgeWrap);
  body.addChild(hero);

  // --- Live SAB Kernel Telemetry Cards (3-column GridLayout) ---
  const telemetryGrid = new GridLayout();
  telemetryGrid.columns = '*, *, *';
  telemetryGrid.rows = 'auto';
  telemetryGrid.columnGap = 14;

  function makeStatCard(
    col: number,
    eyebrow: string,
    initialValue: string,
    initialSub: string,
    valueColor: (p: ThemePalette) => string,
  ): { card: StackLayout; valueLbl: Label; subLbl: Label } {
    const card = makeCard(theme, { padding: 16, gap: 6 });
    GridLayout.setColumn(card, col);
    card.addChild(
      makeLabel(theme, eyebrow, {
        fontSize: 11,
        bold: true,
        height: 18,
        color: (p) => p.textMuted,
      }),
    );
    const valueLbl = makeLabel(theme, initialValue, {
      fontSize: 22,
      bold: true,
      height: 30,
      color: valueColor,
    });
    const subLbl = makeLabel(theme, initialSub, {
      fontSize: 12,
      height: 18,
      color: (p) => p.textSecondary,
    });
    card.addChild(valueLbl);
    card.addChild(subLbl);
    telemetryGrid.addChild(card);
    return { card, valueLbl, subLbl };
  }

  const statRing = makeStatCard(0, 'SAB RING COMMANDS', '0 cmds', 'Total flushed: 0', (p) => p.accent);
  const statLayout = makeStatCard(1, 'LAYOUT PASS TIME', '0.00 ms', 'Rust Mason v2 Engine', (p) => p.success);
  const statNodes = makeStatCard(2, 'ACTIVE VIEWS & WINDOW', '0 views', '1180 x 760 px', (p) => p.purple);
  body.addChild(telemetryGrid);

  // --- Interactive Counter Card ---
  const counterCard = makeCard(theme, { padding: 18, gap: 12 });
  const counterHeader = new GridLayout();
  counterHeader.columns = '*, auto';
  counterHeader.rows = 'auto';

  const counterTitleStack = new StackLayout();
  counterTitleStack.orientation = 'vertical';
  counterTitleStack.gap = 2;
  GridLayout.setColumn(counterTitleStack, 0);
  counterTitleStack.addChild(
    makeLabel(theme, 'Interactive Native Counter', {
      fontSize: 16,
      bold: true,
      height: 24,
    }),
  );
  counterTitleStack.addChild(
    makeLabel(theme, `Click real native ${osName} buttons to verify OS events, JS state updates, and live SAB flushes.`, {
      fontSize: 12,
      height: 18,
      color: (p) => p.textMuted,
    }),
  );

  const counterPill = makeBadge(
    theme,
    'Count: 0',
    (p) => ({ bg: p.accentSoft, fg: p.accent }),
    108,
  );
  GridLayout.setColumn(counterPill, 1);

  counterHeader.addChild(counterTitleStack);
  counterHeader.addChild(counterPill);
  counterCard.addChild(counterHeader);

  const counterValueLbl = makeLabel(theme, '0', {
    fontSize: 38,
    bold: true,
    height: 54,
    textAlignment: 'center',
    borderRadius: 8,
    color: (p) => p.textPrimary,
    backgroundColor: (p) => p.stageBg,
  });
  counterCard.addChild(counterValueLbl);

  const counterBtnRow = new StackLayout();
  counterBtnRow.orientation = 'horizontal';
  counterBtnRow.gap = 10;
  counterBtnRow.height = 38;

  const counterMetaLbl = makeLabel(theme, '0 interactions recorded  •  Ready', {
    fontSize: 12,
    height: 20,
    color: (p) => p.textMuted,
  });

  const syncCounter = (actionLabel?: string): void => {
    counterValueLbl.text = String(count);
    counterPill.text = `Count: ${count}`;
    if (actionLabel) {
      tapCount++;
      counterMetaLbl.text = `${tapCount} interaction${tapCount === 1 ? '' : 's'} recorded  •  Last action: ${actionLabel}`;
    }
  };

  const increment = (): void => {
    count += 1;
    syncCounter('+1');
  };
  const decrement = (): void => {
    count -= 1;
    syncCounter('-1');
  };
  const reset = (): void => {
    count = 0;
    syncCounter('Reset');
  };

  const incrementBtn = makeButton(theme, '+1 Increment', {
    variant: 'primary',
    width: 136,
    height: 36,
    onTap: increment,
  });
  const decrementBtn = makeButton(theme, '-1 Decrement', {
    variant: 'secondary',
    width: 136,
    height: 36,
    onTap: decrement,
  });
  const resetBtn = makeButton(theme, 'Reset', {
    variant: 'danger',
    width: 100,
    height: 36,
    onTap: reset,
  });

  counterBtnRow.addChild(incrementBtn);
  counterBtnRow.addChild(decrementBtn);
  counterBtnRow.addChild(resetBtn);

  counterCard.addChild(counterBtnRow);
  counterCard.addChild(counterMetaLbl);
  body.addChild(counterCard);

  // --- Runtime & Platform Summary Card ---
  const runtimeCard = makeCard(theme, { padding: 16, gap: 6 });
  runtimeCard.addChild(
    makeLabel(theme, 'Runtime Architecture', {
      fontSize: 15,
      bold: true,
      height: 22,
    }),
  );
  const osLabel = Device.os || osName;
  const platformSummary = makeLabel(
    theme,
    `Platform: ${osLabel} (${process.arch})  •  Node ${process.version}  •  @ns-experiment/compat + @ns-experiment/kernel`,
    {
      fontSize: 12,
      height: 20,
      color: (p) => p.textSecondary,
    },
  );
  const backendSummary = makeLabel(
    theme,
    `Native Host: ${nativeControlsLabel} (strictly real OS platform views)`,
    {
      fontSize: 12,
      height: 20,
      color: (p) => p.textMuted,
    },
  );
  runtimeCard.addChild(platformSummary);
  runtimeCard.addChild(backendSummary);
  body.addChild(runtimeCard);

  scroll.content = body;

  const syncThemeButton = (): void => {
    heroThemeBtn.text = theme.mode === 'dark' ? 'Switch to Light' : 'Switch to Dark';
  };
  syncThemeButton();

  return {
    id: 'overview',
    title: 'Overview',
    navLabel: 'Overview',
    view: scroll,
    incrementBtn,
    decrementBtn,
    resetBtn,
    heroThemeBtn,
    getCount: () => count,
    increment,
    decrement,
    reset,
    syncThemeButton,
    updateTelemetry(snapshot: TelemetrySnapshot): void {
      statRing.valueLbl.text = `${snapshot.ringCommands} cmds`;
      statRing.subLbl.text = `Total flushed: ${snapshot.totalFlushed}`;
      statLayout.valueLbl.text = `${snapshot.layoutMs.toFixed(2)} ms`;
      statLayout.subLbl.text = snapshot.backendLabel;
      statNodes.valueLbl.text = `${snapshot.activeNodes} views`;
      statNodes.subLbl.text = `Viewport ${Math.round(snapshot.width)} x ${Math.round(snapshot.height)} px`;
      backendSummary.text = `Native Host: ${snapshot.backendLabel}  •  Live SAB ring drain`;
    },
  };
}
