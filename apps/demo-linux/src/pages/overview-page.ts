/**
 * Page 1: Overview — Hero banner, interactive counter, live SAB kernel telemetry,
 * Adwaita theme toggle, feature badges, and live Linux / WSLg / Wayland runtime info.
 */

import * as os from 'node:os';
import {
  Button,
  GridLayout,
  Label,
  ScrollView,
  StackLayout,
  WrapLayout,
} from '@ns-experiment/compat';
import { Device, isLinux } from '@ns-experiment/core';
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

function detectLinuxSessionSummary(): string {
  const wayland = process.env.WAYLAND_DISPLAY;
  const x11 = process.env.DISPLAY;
  const release = os.release();
  const isWsl = /microsoft|wsl/i.test(release) || Boolean(process.env.WSL_DISTRO_NAME);
  const envTag = isWsl
    ? `WSLg (${process.env.WSL_DISTRO_NAME ?? 'Ubuntu'})`
    : 'Native Linux';
  const displayParts: string[] = [];
  if (wayland) displayParts.push(`Wayland:${wayland}`);
  if (x11) displayParts.push(`X11:${x11}`);
  const displayStr = displayParts.length > 0 ? displayParts.join(' / ') : 'Headless';
  return `${envTag}  •  ${displayStr}  •  Kernel ${release}`;
}

export function createOverviewPage(
  theme: ThemeController,
  onToggleTheme: () => void,
): OverviewPageHandle {
  let count = 0;
  let tapCount = 0;

  const scroll = new ScrollView();
  scroll.orientation = 'vertical';

  const body = new StackLayout();
  body.orientation = 'vertical';
  body.padding = 20;
  body.gap = 12;

  // --- Hero Banner ---
  const hero = makeCard(theme, { padding: 16, gap: 10, accentBorder: true });

  const heroTop = new GridLayout();
  heroTop.columns = '*, auto';
  heroTop.rows = 'auto';

  const heroTitles = new StackLayout();
  heroTitles.orientation = 'vertical';
  heroTitles.gap = 4;
  GridLayout.setColumn(heroTitles, 0);

  heroTitles.addChild(
    makeLabel(theme, 'NATIVESCRIPT NEXT  •  LINUX GNOME / ADWAITA', {
      fontSize: 11,
      bold: true,
      height: 18,
      color: (p) => p.accent,
    }),
  );
  heroTitles.addChild(
    makeLabel(theme, 'NativeScript Next — Linux GTK4 + Cairo Core', {
      fontSize: 23,
      bold: true,
      height: 34,
      color: (p) => p.textPrimary,
    }),
  );
  heroTitles.addChild(
    makeLabel(
      theme,
      'Real compiled C++17 GTK4 + Cairo + PangoCairo desktop host driven by @ns-experiment/kernel SharedArrayBuffer.',
      {
        fontSize: 13,
        height: 24,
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
    { label: 'GTK4 + Cairo', w: 112, tone: 'success' },
    { label: 'PangoCairo UI', w: 118, tone: 'purple' },
    { label: 'Compat Layouts', w: 122, tone: 'accent' },
    { label: 'GNOME Adwaita', w: 122, tone: 'success' },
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
  const statLayout = makeStatCard(1, 'LAYOUT PASS TIME', '0.00 ms', 'C++17 Native Engine', (p) => p.success);
  const statNodes = makeStatCard(2, 'ACTIVE VIEWS & WINDOW', '0 views', '1180 x 760 px', (p) => p.purple);
  body.addChild(telemetryGrid);

  // --- Interactive Counter Card ---
  const counterCard = makeCard(theme, { padding: 14, gap: 10 });
  const counterHeader = new GridLayout();
  counterHeader.columns = '*, auto';
  counterHeader.rows = 'auto';

  const counterTitleStack = new StackLayout();
  counterTitleStack.orientation = 'vertical';
  counterTitleStack.gap = 2;
  GridLayout.setColumn(counterTitleStack, 0);
  counterTitleStack.addChild(
    makeLabel(theme, 'Interactive Core Counter', {
      fontSize: 16,
      bold: true,
      height: 24,
    }),
  );
  counterTitleStack.addChild(
    makeLabel(theme, 'Click buttons to verify GTK4 hit-testing, JS state updates, and live SAB flushes.', {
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
    fontSize: 34,
    bold: true,
    height: 46,
    textAlignment: 'center',
    borderRadius: 10,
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

  // --- Runtime & Linux Session Summary Card ---
  const runtimeCard = makeCard(theme, { padding: 14, gap: 5 });
  runtimeCard.addChild(
    makeLabel(theme, 'Linux Runtime & Display Session', {
      fontSize: 15,
      bold: true,
      height: 22,
    }),
  );
  const osLabel = Device.os || (isLinux ? 'Linux' : process.platform);
  const platformSummary = makeLabel(
    theme,
    `Platform: ${osLabel} (${process.arch})  •  Node ${process.version}  •  @ns-experiment/compat + @ns-experiment/kernel`,
    {
      fontSize: 12,
      height: 20,
      color: (p) => p.textSecondary,
    },
  );
  const sessionSummary = makeLabel(
    theme,
    `Session: ${detectLinuxSessionSummary()}`,
    {
      fontSize: 12,
      height: 20,
      color: (p) => p.accent,
    },
  );
  const backendSummary = makeLabel(
    theme,
    'Renderer: GTK4 GtkDrawingArea + Cairo + PangoCairo (C++17 native addon)',
    {
      fontSize: 12,
      height: 20,
      color: (p) => p.textMuted,
    },
  );
  runtimeCard.addChild(platformSummary);
  runtimeCard.addChild(sessionSummary);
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
      backendSummary.text = `Renderer: ${snapshot.backendLabel}  •  Live SAB ring drain`;
    },
  };
}
