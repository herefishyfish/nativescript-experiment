/**
 * Unified cross-platform desktop shell (Windows WinUI 3 controls + Linux GTK4 native widgets):
 * - Left navigation rail (220px) with brand header, 7 showcase page tabs, and live Theme toggle
 * - Bottom telemetry status bar (SAB ring commands, layout pass ms, window dimensions)
 * - Main content canvas switching cleanly between all showcase pages
 */

import {
  Button,
  ContentView,
  DockLayout,
  GridLayout,
  Label,
  StackLayout,
} from '@ns-experiment/compat';
import { createFeedPage, type FeedPageHandle } from './pages/feed-page.js';
import { createLayoutsPage } from './pages/layouts-page.js';
import { createMotionPage, type MotionPageHandle } from './pages/motion-page.js';
import {
  createOverviewPage,
  type OverviewPageHandle,
  type TelemetrySnapshot,
} from './pages/overview-page.js';
import { createWidgetsPage, type WidgetsPageHandle } from './pages/widgets-page.js';
import { createWebLayoutPage, type WebLayoutPageHandle } from './pages/web-layout-page.js';
import { createWebCssPage, type WebCssPageHandle } from './pages/web-css-page.js';
import {
  ThemeController,
  defaultThemeVariantForPlatform,
  type DesktopThemeVariant,
  type ThemeMode,
} from './theme.js';
import { makeBadge, makeButton, makeLabel, type ShowcasePage } from './ui-helpers.js';

export type PageId = ShowcasePage['id'];

export interface DemoShellOptions {
  readonly initialPage?: PageId;
  readonly initialTheme?: ThemeMode;
  readonly themeVariant?: DesktopThemeVariant;
  readonly osName?: string;
  readonly nativeControlsLabel?: string;
  readonly onThemeChange?: (mode: ThemeMode) => void;
  readonly onStateMutated?: () => void;
}

export interface DemoShellHandle {
  readonly root: DockLayout;
  readonly theme: ThemeController;
  readonly pages: {
    readonly overview: OverviewPageHandle;
    readonly layouts: ShowcasePage;
    readonly widgets: WidgetsPageHandle;
    readonly feed: FeedPageHandle;
    readonly motion: MotionPageHandle;
    readonly webGrid: WebLayoutPageHandle;
    readonly webCss: WebCssPageHandle;
  };
  readonly navButtons: ReadonlyMap<PageId, Button>;
  readonly railThemeBtn: Button;
  readonly getActivePage: () => PageId;
  readonly navigateTo: (pageId: PageId) => void;
  readonly setTheme: (mode: ThemeMode) => void;
  readonly toggleTheme: () => ThemeMode;
  readonly updateTelemetry: (snapshot: TelemetrySnapshot) => void;
  readonly dispose: () => void;
}

export function buildDemoDesktopApp(options?: DemoShellOptions): DemoShellHandle {
  const variant = options?.themeVariant ?? defaultThemeVariantForPlatform();
  const osName = options?.osName ?? (variant === 'adwaita' ? 'Linux' : 'Windows');
  const nativeControlsLabel =
    options?.nativeControlsLabel ?? (variant === 'adwaita' ? 'GTK4 Native Widgets' : 'WinUI 3 Native Controls');
  const themeLabel = variant === 'adwaita' ? 'Adwaita' : 'Fluent';

  const theme = new ThemeController(options?.initialTheme ?? 'dark', variant);
  let activePageId: PageId = options?.initialPage ?? 'overview';

  let lastTelemetry: TelemetrySnapshot = {
    ringCommands: 0,
    totalFlushed: 0,
    layoutMs: 0,
    activeNodes: 0,
    width: 1180,
    height: 760,
    backendLabel: nativeControlsLabel,
  };

  const notifyMutated = (): void => {
    options?.onStateMutated?.();
  };

  const applyTheme = (mode: ThemeMode): void => {
    theme.setMode(mode);
    syncNavStyles();
    syncThemeControls();
    refreshStatusBar();
    options?.onThemeChange?.(mode);
    notifyMutated();
  };

  const toggleTheme = (): ThemeMode => {
    const next: ThemeMode = theme.mode === 'dark' ? 'light' : 'dark';
    applyTheme(next);
    return next;
  };

  // Build all 7 showcase pages
  const overview = createOverviewPage(theme, toggleTheme, {
    osName,
    nativeControlsLabel,
    themeLabel,
  });
  const layouts = createLayoutsPage(theme);
  const widgets = createWidgetsPage(theme);
  const feed = createFeedPage(theme);
  const motion = createMotionPage(theme, notifyMutated);
  const webGrid = createWebLayoutPage(theme, notifyMutated);
  const webCss = createWebCssPage(theme, notifyMutated);

  const pageMap: Record<PageId, ShowcasePage> = {
    overview,
    layouts,
    widgets,
    feed,
    motion,
    'web-grid': webGrid,
    'web-css': webCss,
  };
  const pageOrder: readonly PageId[] = [
    'overview',
    'layouts',
    'widgets',
    'feed',
    'motion',
    'web-grid',
    'web-css',
  ];

  // Outer Window DockLayout
  const root = new DockLayout();
  root.stretchLastChild = true;
  theme.bind((p) => {
    root.backgroundColor = p.windowBg;
  });

  // --- Bottom Status Bar (32px) ---
  const statusWrap = new StackLayout();
  statusWrap.orientation = 'vertical';
  statusWrap.height = 33;
  DockLayout.setDock(statusWrap, 'bottom');

  const statusDivider = new StackLayout();
  statusDivider.height = 1;
  theme.bind((p) => {
    statusDivider.backgroundColor = p.border;
  });

  const statusBar = new GridLayout();
  statusBar.columns = '*, auto';
  statusBar.rows = 'auto';
  statusBar.height = 32;
  statusBar.paddingLeft = 16;
  statusBar.paddingRight = 16;

  theme.bind((p) => {
    statusBar.backgroundColor = p.statusBarBg;
  });

  const statusLeft = makeLabel(theme, '', {
    fontSize: 11,
    height: 22,
    verticalAlignment: 'center',
    color: (p) => p.textSecondary,
  });
  GridLayout.setColumn(statusLeft, 0);

  const statusRight = makeLabel(theme, '', {
    fontSize: 11,
    bold: true,
    height: 22,
    verticalAlignment: 'center',
    color: (p) => p.accent,
  });
  GridLayout.setColumn(statusRight, 1);

  statusBar.addChild(statusLeft);
  statusBar.addChild(statusRight);
  statusWrap.addChild(statusDivider);
  statusWrap.addChild(statusBar);
  root.addChild(statusWrap);

  // --- Left Navigation Rail (220px) ---
  const railOuter = new DockLayout();
  railOuter.stretchLastChild = true;
  railOuter.width = 220;
  DockLayout.setDock(railOuter, 'left');

  const railDivider = new StackLayout();
  railDivider.width = 1;
  DockLayout.setDock(railDivider, 'right');
  theme.bind((p) => {
    railDivider.backgroundColor = p.border;
  });
  railOuter.addChild(railDivider);

  const rail = new DockLayout();
  rail.stretchLastChild = true;
  rail.padding = 14;

  theme.bind((p) => {
    rail.backgroundColor = p.railBg;
  });

  // Rail Header
  const brandBlock = new StackLayout();
  brandBlock.orientation = 'vertical';
  brandBlock.gap = 5;
  brandBlock.paddingBottom = 12;
  brandBlock.marginBottom = 8;
  DockLayout.setDock(brandBlock, 'top');

  brandBlock.addChild(
    makeLabel(theme, 'NativeScript Next', {
      fontSize: 17,
      bold: true,
      height: 24,
    }),
  );
  brandBlock.addChild(
    makeLabel(theme, `${osName} Desktop Showcase`, {
      fontSize: 11,
      height: 16,
      color: (p) => p.textMuted,
    }),
  );
  const brandBadge = makeBadge(
    theme,
    variant === 'adwaita' ? 'SAB + GTK4 Views' : 'SAB + WinUI 3',
    (p) => ({ bg: p.accentSoft, fg: p.accent }),
    136,
  );
  brandBadge.horizontalAlignment = 'left';
  brandBadge.marginTop = 2;
  brandBlock.addChild(brandBadge);

  const brandDivider = new StackLayout();
  brandDivider.height = 1;
  brandDivider.marginTop = 8;
  theme.bind((p) => {
    brandDivider.backgroundColor = p.border;
  });
  brandBlock.addChild(brandDivider);
  rail.addChild(brandBlock);

  // Rail Footer (Theme toggle + Runtime label)
  const railFooter = new StackLayout();
  railFooter.orientation = 'vertical';
  railFooter.gap = 8;
  DockLayout.setDock(railFooter, 'bottom');

  const footerDivider = new StackLayout();
  footerDivider.height = 1;
  footerDivider.marginBottom = 4;
  theme.bind((p) => {
    footerDivider.backgroundColor = p.border;
  });

  const railThemeBtn = makeButton(theme, 'Theme: Dark', {
    variant: 'secondary',
    height: 36,
    onTap: toggleTheme,
  });
  const railSubLbl = makeLabel(
    theme,
    variant === 'adwaita' ? 'GTK4 • Mason v2 • Native' : 'WinUI 3 • Mason v2 • Native',
    {
      fontSize: 10,
      height: 16,
      textAlignment: 'center',
      color: (p) => p.textMuted,
    },
  );
  railFooter.addChild(footerDivider);
  railFooter.addChild(railThemeBtn);
  railFooter.addChild(railSubLbl);
  rail.addChild(railFooter);

  // Rail Nav Buttons
  const navList = new StackLayout();
  navList.orientation = 'vertical';
  navList.gap = 6;
  navList.paddingTop = 4;

  const navButtons = new Map<PageId, Button>();
  const navDescriptors: Record<PageId, { label: string; glyph: string }> = {
    overview: { label: 'Overview', glyph: '01' },
    layouts: { label: 'Layouts', glyph: '02' },
    widgets: { label: 'Widgets', glyph: '03' },
    feed: { label: 'Feed / Scroll', glyph: '04' },
    motion: { label: 'Motion', glyph: '05' },
    'web-grid': { label: 'Web Grid', glyph: '06' },
    'web-css': { label: 'Web CSS', glyph: '07' },
  };

  for (const id of pageOrder) {
    const desc = navDescriptors[id];
    const btn = makeButton(theme, `${desc.glyph}   ${desc.label}`, {
      variant: 'ghost',
      height: 38,
      fontSize: 13,
      borderRadius: 8,
      paddingLeft: 12,
      onTap: () => navigateTo(id),
    });
    btn.textAlignment = 'left';
    navButtons.set(id, btn);
    navList.addChild(btn);
  }
  rail.addChild(navList);
  railOuter.addChild(rail);
  root.addChild(railOuter);

  // --- Main Content Canvas ---
  const canvasHost = new ContentView();
  theme.bind((p) => {
    canvasHost.backgroundColor = p.canvasBg;
  });
  root.addChild(canvasHost);

  function syncNavStyles(): void {
    const p = theme.palette;
    for (const id of pageOrder) {
      const btn = navButtons.get(id);
      if (!btn) continue;
      const isActive = id === activePageId;
      btn.backgroundColor = isActive ? p.navActiveBg : p.navIdleBg;
      btn.color = isActive ? p.navActiveText : p.navIdleText;
      btn.borderColor = isActive ? p.accent : 'transparent';
      btn.borderWidth = isActive ? 1 : 0;
    }
  }

  function syncThemeControls(): void {
    railThemeBtn.text = theme.mode === 'dark' ? 'Theme: Dark  (Toggle)' : 'Theme: Light  (Toggle)';
    overview.syncThemeButton();
  }

  function refreshStatusBar(): void {
    const pageTitle = pageMap[activePageId].title;
    const engine = lastTelemetry.layoutEngine ?? 'mason-v2';
    statusLeft.text = `SAB Ring: ${lastTelemetry.ringCommands} cmds (total ${lastTelemetry.totalFlushed})   |   ${engine}: ${lastTelemetry.layoutMs.toFixed(2)} ms   |   Window: ${Math.round(lastTelemetry.width)} x ${Math.round(lastTelemetry.height)}`;
    statusRight.text = `${pageTitle}  •  ${theme.mode === 'dark' ? 'Dark' : 'Light'}`;
  }

  function navigateTo(nextId: PageId): void {
    const prev = pageMap[activePageId];
    const next = pageMap[nextId];
    if (!next) return;
    if (prev !== next) {
      prev.onDeactivate?.();
    }
    activePageId = nextId;
    canvasHost.content = next.view;
    syncNavStyles();
    refreshStatusBar();
    next.onActivate?.();
    notifyMutated();
  }

  function updateTelemetry(snapshot: TelemetrySnapshot): void {
    lastTelemetry = snapshot;
    overview.updateTelemetry(snapshot);
    webGrid.updateTelemetry(snapshot);
    refreshStatusBar();
  }

  // Mount initial page
  canvasHost.content = pageMap[activePageId].view;
  syncNavStyles();
  syncThemeControls();
  refreshStatusBar();
  pageMap[activePageId].onActivate?.();

  void Label;

  return {
    root,
    theme,
    pages: {
      overview,
      layouts,
      widgets,
      feed,
      motion,
      webGrid,
      webCss,
    },
    navButtons,
    railThemeBtn,
    getActivePage: () => activePageId,
    navigateTo,
    setTheme: applyTheme,
    toggleTheme,
    updateTelemetry,
    dispose(): void {
      for (const id of pageOrder) {
        pageMap[id].dispose?.();
      }
    },
  };
}
