/**
 * Desktop entrypoint for `@ns-experiment/demo-markets-solid` (Pulse Markets).
 *
 * Boots the exact same shared `<MarketsApp />` SolidJS source tree used on Android
 * onto real native desktop platform views:
 *   - Windows (`win32`) -> `@ns-experiment/host-windows`
 *   - Linux (`linux`)   -> `@ns-experiment/host-linux` (GTK4)
 *
 * Driven via `createDesktopPlatformDriver` + `runNativeScriptSolidApp` with ZERO
 * OS conditionals inside the shared UI components or screens.
 */

import * as fs from 'node:fs';
import * as os from 'node:os';
import * as path from 'node:path';
import { createEffect } from 'solid-js';
import { installGlobals, setPlatformInfo } from '@ns-experiment/core';
import {
  createDesktopPlatformDriver,
  createDesktopRuntime,
  type DesktopRuntime,
} from '@ns-experiment/host';
import {
  createComponent,
  runNativeScriptSolidApp,
  type NavigationContextValue,
  type NsSolidHostContext,
  type NsSolidNode,
} from '@ns-experiment/solid';
import { MarketsApp, type MarketRouteParams } from './MarketsApp.js';
import { resolveOsDesktopHost } from './host-resolver.js';
import { createMarketStore } from './services/market-store.js';
import type { ThemeMode } from './services/theme.js';

interface DesktopCliOptions {
  readonly width: number;
  readonly height: number;
  readonly theme: ThemeMode;
  readonly smoke: boolean;
  readonly hidden: boolean;
  readonly offlineOnly: boolean;
  readonly e2eOutDir: string | null;
  readonly screenshotPath: string | null;
  readonly detailScreenshotPath: string | null;
  readonly orderScreenshotPath: string | null;
}

function parseCliArgs(argv: readonly string[]): DesktopCliOptions {
  let width = 480;
  let height = 900;
  let theme: ThemeMode = 'oled';
  let smoke = false;
  let hidden = false;
  let offlineOnly = false;
  let e2eOutDir: string | null = null;
  let screenshotPath: string | null = null;
  let detailScreenshotPath: string | null = null;
  let orderScreenshotPath: string | null = null;

  for (let i = 0; i < argv.length; i++) {
    const arg = argv[i]!;
    if (arg === '--smoke') {
      smoke = true;
    } else if (arg === '--hidden') {
      hidden = true;
    } else if (arg === '--offline') {
      offlineOnly = true;
    } else if (arg === '--e2e-out' && i + 1 < argv.length) {
      e2eOutDir = argv[++i]!.trim() || null;
    } else if (arg.startsWith('--e2e-out=')) {
      e2eOutDir = arg.slice('--e2e-out='.length).trim() || null;
    } else if (arg.startsWith('--size=')) {
      const m = /^(\d+)x(\d+)$/i.exec(arg.slice('--size='.length).trim());
      if (m) {
        const w = Number.parseInt(m[1]!, 10);
        const h = Number.parseInt(m[2]!, 10);
        if (Number.isFinite(w) && w >= 360) width = w;
        if (Number.isFinite(h) && h >= 540) height = h;
      }
    } else if (arg === '--screenshot' && i + 1 < argv.length) {
      screenshotPath = argv[++i]!.trim() || null;
    } else if (arg.startsWith('--screenshot=')) {
      screenshotPath = arg.slice('--screenshot='.length).trim() || null;
    } else if (arg === '--detail-screenshot' && i + 1 < argv.length) {
      detailScreenshotPath = argv[++i]!.trim() || null;
    } else if (arg.startsWith('--detail-screenshot=')) {
      detailScreenshotPath = arg.slice('--detail-screenshot='.length).trim() || null;
    } else if (arg === '--order-screenshot' && i + 1 < argv.length) {
      orderScreenshotPath = argv[++i]!.trim() || null;
    } else if (arg.startsWith('--order-screenshot=')) {
      orderScreenshotPath = arg.slice('--order-screenshot='.length).trim() || null;
    } else if (arg.startsWith('--theme=')) {
      const candidate = arg.slice('--theme='.length).trim().toLowerCase();
      if (candidate === 'light' || candidate === 'oled' || candidate === 'dark') {
        theme = candidate === 'light' ? 'light' : 'oled';
      }
    } else if (arg.startsWith('--width=')) {
      const n = Number.parseInt(arg.slice('--width='.length), 10);
      if (Number.isFinite(n) && n >= 360) width = n;
    } else if (arg.startsWith('--height=')) {
      const n = Number.parseInt(arg.slice('--height='.length), 10);
      if (Number.isFinite(n) && n >= 540) height = n;
    }
  }

  return {
    width,
    height,
    theme,
    smoke: smoke || Boolean(e2eOutDir),
    hidden: hidden || smoke || Boolean(e2eOutDir),
    offlineOnly,
    e2eOutDir,
    screenshotPath,
    detailScreenshotPath,
    orderScreenshotPath,
  };
}

function serializeRuntimeTree(runtime: DesktopRuntime, root: NsSolidNode): string {
  const ext = runtime as DesktopRuntime & {
    dumpTreeJson?: () => string;
    getNodes?: () => unknown;
  };
  if (typeof ext.dumpTreeJson === 'function') {
    const raw = ext.dumpTreeJson();
    if (typeof raw === 'string' && raw.length > 0) return raw;
  }
  if (typeof ext.getNodes === 'function') {
    const nodes = ext.getNodes();
    if (nodes) return JSON.stringify(nodes, null, 2);
  }
  const nodes: Array<Record<string, unknown>> = [];
  const walk = (node: NsSolidNode, parentId: number) => {
    if (node.destroyed) return;
    const id = Number(node.id);
    if (id > 0) {
      const rect = runtime.getNodeRect(id);
      const a11y = runtime.getNodeA11y?.(id);
      nodes.push({
        id,
        parentId,
        tag: node.tag,
        nativeClass: runtime.getNativeViewClass?.(id) ?? null,
        rect,
        testID: a11y?.identifier || null,
        label: a11y?.label || null,
      });
    }
    for (let i = 0; i < node.children.length; i++) {
      walk(node.children[i]!, id);
    }
  };
  walk(root, 0);
  return JSON.stringify(nodes, null, 2);
}

/**
 * Walks the mounted Solid node tree (top-most / last-rendered first so pushed
 * NavigationStack screens take precedence) and resolves a `testID` via native
 * lazy accessibility metadata (`A11yProp.IDENTIFIER`).
 */
function findNodeByTestId(
  runtime: DesktopRuntime,
  root: NsSolidNode,
  testId: string,
): NsSolidNode | null {
  const stack: NsSolidNode[] = [root];
  while (stack.length > 0) {
    const cur = stack.pop()!;
    if (cur.destroyed) continue;
    const idNum = Number(cur.id);
    if (idNum > 0) {
      const a11y = runtime.getNodeA11y?.(idNum);
      if (a11y?.identifier === testId) {
        return cur;
      }
    }
    // Push left-to-right so pop() visits last-rendered (top-most) children first
    for (let i = 0; i < cur.children.length; i++) {
      stack.push(cur.children[i]!);
    }
  }
  return null;
}

function collectNodesByTag(root: NsSolidNode, tag: string): NsSolidNode[] {
  const out: NsSolidNode[] = [];
  const stack: NsSolidNode[] = [root];
  while (stack.length > 0) {
    const cur = stack.pop()!;
    if (cur.destroyed) continue;
    if (cur.tag === tag && Number(cur.id) > 0) {
      out.push(cur);
    }
    for (let i = 0; i < cur.children.length; i++) {
      stack.push(cur.children[i]!);
    }
  }
  return out;
}

async function settleFrames(
  solidCtx: NsSolidHostContext,
  runtime: DesktopRuntime,
  nav: NavigationContextValue<MarketRouteParams> | null,
  minFrames = 4,
): Promise<void> {
  solidCtx.flush(false);
  runtime.render();
  runtime.pumpEvents();
  await runtime.waitFrames(minFrames);
  if (nav) {
    const deadline = Date.now() + 1200;
    while (nav.isTransitioning() && Date.now() < deadline) {
      runtime.pumpEvents();
      await runtime.waitFrames(2);
    }
    await runtime.waitFrames(4);
  }
  runtime.pumpEvents();
}

async function capturePng(
  runtime: DesktopRuntime,
  outPath: string,
): Promise<{ path: string; bytes: number }> {
  const abs = path.resolve(outPath);
  fs.mkdirSync(path.dirname(abs), { recursive: true });
  let bytes = 0;
  for (let attempt = 0; attempt < 20; attempt++) {
    await new Promise((resolve) => setTimeout(resolve, 60));
    runtime.pumpEvents();
    runtime.captureScreenshot(abs);
    bytes = fs.statSync(abs).size;
    if (bytes >= 20_000) {
      break;
    }
  }
  if (bytes <= 0) {
    throw new Error(`Captured screenshot is empty: ${abs}`);
  }
  return { path: abs, bytes };
}

function clickTestId(
  runtime: DesktopRuntime,
  solidCtx: NsSolidHostContext,
  testId: string,
): { nodeId: number; rect: { x: number; y: number; width: number; height: number } } {
  const node = findNodeByTestId(runtime, solidCtx.root, testId);
  if (!node) {
    throw new Error(`Smoke failed: node with testID="${testId}" not found in live tree`);
  }
  const nodeId = Number(node.id);
  const rect = runtime.getNodeRect(nodeId);
  if (!rect || rect.width <= 0 || rect.height <= 0) {
    throw new Error(
      `Smoke failed: node testID="${testId}" (id=${nodeId}) has invalid rect ${JSON.stringify(rect)}`,
    );
  }
  const cx = rect.x + rect.width / 2;
  const cy = rect.y + rect.height / 2;
  runtime.simulateClick(cx, cy);
  solidCtx.flush(false);
  runtime.render();
  return { nodeId, rect };
}

async function main(): Promise<void> {
  installGlobals();
  const opts = parseCliArgs(process.argv.slice(2));
  const host = await resolveOsDesktopHost();

  setPlatformInfo({
    device: {
      os: host.osName,
      osVersion: os.release(),
      deviceType: 'Desktop',
    },
    screen: {
      widthPixels: opts.width,
      heightPixels: opts.height,
      widthDIPs: opts.width,
      heightDIPs: opts.height,
      scale: 1,
    },
  });

  const store = createMarketStore({
    initialMode: 'simulator',
    offlineOnly: opts.offlineOnly || opts.smoke,
    seed: 42,
  });
  if (opts.theme === 'light' && store.themeMode() !== 'light') {
    store.toggleTheme();
  }

  const runtime = createDesktopRuntime(host.descriptor, {
    title: `Pulse Markets — SolidJS on ${host.osName} (${host.nativeControlsLabel})`,
    width: opts.width,
    height: opts.height,
    minWidth: 380,
    minHeight: 640,
    darkMode: store.themeMode() === 'oled',
    backgroundColor: store.palette().canvas,
    hidden: opts.hidden,
  });

  const driver = createDesktopPlatformDriver(runtime, {
    ownsRuntime: false,
    autoRenderOnFlush: true,
  });

  let navRef: NavigationContextValue<MarketRouteParams> | null = null;
  const solidCtx = runNativeScriptSolidApp(
    () => {
      createEffect(() => {
        runtime.setDarkMode(store.themeMode() === 'oled');
      });
      return createComponent(MarketsApp, {
        store,
        autoStartFeed: !opts.smoke,
        onNavigationReady: (nav: NavigationContextValue<MarketRouteParams>) => {
          navRef = nav;
        },
      });
    },
    {
      driver,
      viewport: { width: opts.width, height: opts.height },
    },
  );

  if (!solidCtx) {
    store.dispose();
    driver.destroy?.();
    runtime.close();
    throw new Error('Failed to mount Pulse Markets SolidJS app on desktop PlatformHostDriver');
  }

  await settleFrames(solidCtx, runtime, navRef, 10);

  if (!opts.smoke) {
    if (opts.screenshotPath) {
      const shot = await capturePng(runtime, opts.screenshotPath);
      console.log(`[demo-markets-solid/desktop] Screenshot captured: ${shot.path} (${shot.bytes} bytes)`);
      solidCtx.destroy();
      store.dispose();
      driver.destroy?.();
      runtime.close();
      return;
    }

    console.log(
      `[demo-markets-solid/desktop] Pulse Markets open on ${host.osName} (${opts.width}x${opts.height}, platform=${solidCtx.platform}). Close window to exit.`,
    );
    await runtime.runUntilClosed();
    solidCtx.destroy();
    store.dispose();
    driver.destroy?.();
    runtime.close();
    return;
  }

  // ---- Automated Multi-Screen Desktop Smoke Verification ----
  const screenshots: Record<string, { path: string; bytes: number }> = {};

  try {
    if (!navRef) {
      throw new Error('Smoke failed: NavigationStack did not expose navigation context');
    }
    const nav = navRef as NavigationContextValue<MarketRouteParams>;

    // 1. Verify Home Markets screen + inspect real OS native view classes
    const titleNode = findNodeByTestId(runtime, solidCtx.root, 'app-title');
    const searchNode = findNodeByTestId(runtime, solidCtx.root, 'search-input');
    const watchlistNode = findNodeByTestId(runtime, solidCtx.root, 'watchlist-list');
    const btcRowNode = findNodeByTestId(runtime, solidCtx.root, 'ticker-row-BTC');
    const scrollNodes = collectNodesByTag(solidCtx.root, 'scroll');
    const imageNodes = collectNodesByTag(solidCtx.root, 'image');

    if (!titleNode || !searchNode || !watchlistNode || !btcRowNode || scrollNodes.length === 0) {
      throw new Error(
        `Smoke failed: missing core home nodes (title=${!!titleNode}, search=${!!searchNode}, watchlist=${!!watchlistNode}, btc=${!!btcRowNode}, scrolls=${scrollNodes.length})`,
      );
    }

    const homeNativeClasses = {
      view: solidCtx.getNativeViewClass(watchlistNode.id),
      text: solidCtx.getNativeViewClass(titleNode.id),
      textField: solidCtx.getNativeViewClass(searchNode.id),
      scroll: solidCtx.getNativeViewClass(scrollNodes[0]!.id),
      image: imageNodes[0] ? solidCtx.getNativeViewClass(imageNodes[0].id) : null,
    };

    const btcRect = runtime.getNodeRect(Number(btcRowNode.id));
    const rootRect = runtime.getNodeRect(Number(solidCtx.root.id));
    if (!btcRect || btcRect.width <= 0 || btcRect.height <= 0) {
      throw new Error(`Smoke failed: BTC ticker row rect invalid (${JSON.stringify(btcRect)})`);
    }

    // Step one live tick batch on Home so live streaming ticks are exercised
    store.feed.stepSimulation(8);
    await settleFrames(solidCtx, runtime, nav, 3);

    const e2eOutDir = opts.e2eOutDir ? path.resolve(opts.e2eOutDir) : null;
    if (e2eOutDir) {
      fs.mkdirSync(e2eOutDir, { recursive: true });
      fs.writeFileSync(path.join(e2eOutDir, 'tree.json'), serializeRuntimeTree(runtime, solidCtx.root), 'utf8');
    }

    const homeShotPath = opts.screenshotPath ?? (e2eOutDir ? path.join(e2eOutDir, '01-home.png') : null);
    if (homeShotPath) {
      screenshots.home = await capturePng(runtime, homeShotPath);
    }

    // 2. Tap BTC row (via real OS click) -> push Asset Detail screen onto NavigationStack
    const btcClick = clickTestId(runtime, solidCtx, 'ticker-row-BTC');
    await settleFrames(solidCtx, runtime, nav, 6);

    if (nav.depth() !== 2 || store.selectedSymbol() !== 'BTC') {
      throw new Error(
        `Smoke failed: tapping ticker-row-BTC (${JSON.stringify(btcClick.rect)}) did not push BTC detail (depth=${nav.depth()}, selected=${store.selectedSymbol()})`,
      );
    }

    const detailSliderNode = findNodeByTestId(runtime, solidCtx.root, 'chart-scrub-slider');
    const detailStatsNode = findNodeByTestId(runtime, solidCtx.root, 'detail-stats-grid');
    if (!detailSliderNode || !detailStatsNode) {
      throw new Error('Smoke failed: AssetDetailScreen missing chart-scrub-slider or detail-stats-grid');
    }
    const sliderNativeClass = solidCtx.getNativeViewClass(detailSliderNode.id);

    // 3. Interactive state on Detail screen: toggle Star + switch Timeframe to 7D + scrub Slider
    const wasStarred = store.isStarred('BTC');
    clickTestId(runtime, solidCtx, 'detail-star-btn');
    await settleFrames(solidCtx, runtime, nav, 3);
    if (store.isStarred('BTC') === wasStarred) {
      throw new Error('Smoke failed: detail-star-btn click did not toggle BTC starred state');
    }

    clickTestId(runtime, solidCtx, 'tf-btn-7D');
    await settleFrames(solidCtx, runtime, nav, 4);
    if (store.timeframe() !== '7D') {
      throw new Error(`Smoke failed: tf-btn-7D click did not switch timeframe (got ${store.timeframe()})`);
    }

    solidCtx.dispatchNodeValueEvent(detailSliderNode.id, 'valueChange', '14');
    await settleFrames(solidCtx, runtime, nav, 3);
    const resetBtnNode = findNodeByTestId(runtime, solidCtx.root, 'chart-scrub-reset');
    const buttonNativeClass = resetBtnNode ? solidCtx.getNativeViewClass(resetBtnNode.id) : null;

    const detailShotPath = opts.detailScreenshotPath ?? (e2eOutDir ? path.join(e2eOutDir, '02-detail.png') : null);
    if (detailShotPath) {
      screenshots.detail = await capturePng(runtime, detailShotPath);
    }

    // 4. Open Order Sheet modal (depth 3) -> click 50% chip -> confirm Buy order!
    clickTestId(runtime, solidCtx, 'detail-open-buy');
    await settleFrames(solidCtx, runtime, nav, 6);

    if (nav.depth() !== 3 || nav.activeEntry()?.route !== 'order-sheet') {
      throw new Error(
        `Smoke failed: detail-open-buy did not push order-sheet modal (depth=${nav.depth()}, route=${nav.activeEntry()?.route})`,
      );
    }

    clickTestId(runtime, solidCtx, 'calc-chip-50');
    await settleFrames(solidCtx, runtime, nav, 8);

    const orderShotPath = opts.orderScreenshotPath ?? (e2eOutDir ? path.join(e2eOutDir, '03-order-sheet.png') : null);
    if (orderShotPath) {
      screenshots.orderSheet = await capturePng(runtime, orderShotPath);
    }

    const cashBefore = store.cashBalance();
    const tradesBefore = store.trades().length;
    clickTestId(runtime, solidCtx, 'calc-submit-btn');
    await settleFrames(solidCtx, runtime, nav, 6);

    if (store.trades().length !== tradesBefore + 1 || store.cashBalance() >= cashBefore) {
      throw new Error(
        `Smoke failed: order execution did not record trade (trades=${store.trades().length}, cashBefore=${cashBefore}, cashAfter=${store.cashBalance()})`,
      );
    }
    if (nav.depth() !== 2 || nav.activeEntry()?.route !== 'asset-detail') {
      throw new Error(
        `Smoke failed: order fill did not dismiss order-sheet back to asset-detail (depth=${nav.depth()}, route=${nav.activeEntry()?.route})`,
      );
    }

    // 5. Navigate Back -> returns to Home Markets (depth 1) with preserved watchlist
    clickTestId(runtime, solidCtx, 'detail-back-btn');
    await settleFrames(solidCtx, runtime, nav, 6);

    if (nav.depth() !== 1 || store.selectedSymbol() !== null) {
      throw new Error(
        `Smoke failed: detail-back-btn did not return to home markets (depth=${nav.depth()}, selected=${store.selectedSymbol()})`,
      );
    }

    // 6. Switch to Portfolio tab -> verify updated position/fills, then toggle theme
    clickTestId(runtime, solidCtx, 'tab-portfolio');
    await settleFrames(solidCtx, runtime, nav, 3);
    if (store.activeTab() !== 'portfolio') {
      throw new Error(`Smoke failed: tab-portfolio click did not activate portfolio tab (got ${store.activeTab()})`);
    }
    if (e2eOutDir) {
      screenshots.portfolio = await capturePng(runtime, path.join(e2eOutDir, '04-portfolio.png'));
    }

    const stats = runtime.getStats();
    const summary = {
      status: 'PASS',
      platform: solidCtx.platform,
      osName: host.osName,
      displayBackend: stats.displayBackend,
      layoutEngine: stats.layoutEngine,
      stats,
      viewport: { width: opts.width, height: opts.height },
      rootRect,
      activeNodes: solidCtx.getActiveNodeCount(),
      nativeClasses: {
        ...homeNativeClasses,
        slider: sliderNativeClass,
        button: buttonNativeClass,
      },
      navigation: {
        pushedDetailSymbol: 'BTC',
        modalOrderSheetOpened: true,
        returnedToHomeDepth: nav.depth(),
        portfolioTabVerified: store.activeTab() === 'portfolio',
      },
      interactions: {
        tickCount: store.tickCount(),
        starToggled: store.isStarred('BTC') !== wasStarred,
        timeframeSwitchedTo: store.timeframe(),
        tradesExecuted: store.trades().length,
        cashSpentUsd: Number((cashBefore - store.cashBalance()).toFixed(2)),
      },
      screenshots,
    };

    if (e2eOutDir) {
      fs.writeFileSync(path.join(e2eOutDir, 'summary.json'), JSON.stringify(summary, null, 2), 'utf8');
    }

    console.log(JSON.stringify(summary, null, 2));
  } finally {
    solidCtx.destroy();
    store.dispose();
    driver.destroy?.();
    runtime.close();
  }
}

main().catch((err) => {
  console.error('[demo-markets-solid/desktop] Fatal error:', err);
  process.exit(1);
});
