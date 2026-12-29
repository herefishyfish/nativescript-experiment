/**
 * NativeScript Next — Unified Cross-Platform Desktop Entrypoint (`apps/demo-desktop`).
 *
 * Dynamically selects `@ns-experiment/host-windows` on `win32` (real Win32 HWNDs)
 * and `@ns-experiment/host-linux` on `linux` (real GTK4 `GtkWidget*` views).
 *
 * Drives BOTH:
 *   1. `@ns-experiment/compat` 7-page desktop showcase (`--mode=compat`, default)
 *   2. `@ns-experiment/react` React 19 live app via `PlatformHostDriver` (`--mode=react`)
 *   3. Automated `--smoke` verification across BOTH Compat AND React 19 on real OS views!
 *
 * CLI flags:
 *   --mode=compat|react|both                 App mode (default: compat; --smoke verifies both)
 *   --page=overview|layouts|widgets|feed|motion|web-grid|web-css
 *   --theme=dark|light                       Initial theme (default: dark)
 *   --width=<px> --height=<px>               Window size (default: 1180x760)
 *   --screenshot=<path.png>                  Capture PNG screenshot of compat window
 *   --react-screenshot=<path.png>            Capture PNG screenshot of React 19 window
 *   --smoke                                  Run full compat + React native verification & exit 0
 *   --hidden                                 Create window hidden
 */

import * as fs from 'node:fs';
import * as os from 'node:os';
import * as path from 'node:path';
import { createElement } from 'react';
import { setPlatformInfo } from '@ns-experiment/core';
import {
  A11yProp,
  A11yRole,
  EdgeMask,
  FlexDirection,
  StyleProp,
  StyleUnit,
  WidgetOpcode,
  f32ToU32,
} from '@ns-experiment/kernel';
import {
  createDesktopPlatformDriver,
  createDesktopRuntime,
  createKernelHostRuntime,
  DesktopTextProp,
  mountDesktopCompatRoot,
  parseDesktopColorRgba,
  type DesktopCompatAppHandle,
  type DesktopHostDescriptor,
  type DesktopRuntimeStats,
} from '@ns-experiment/host';
import { runNativeScriptReactApp } from '@ns-experiment/react';
import {
  AnimCurveKind,
  AnimKind,
  AnimTrackProp,
  encodeAnimationProgram,
} from '@ns-experiment/widget-animations';
import { mountCollectionViewOnHost } from '@ns-experiment/widget-collection-view';
import { buildDemoDesktopApp, type PageId } from './app-shell.js';
import { resolveOsDesktopHost, type ResolvedOsHost } from './host-resolver.js';
import { DesktopReactShowcase, type DesktopReactShowcaseRefs } from './react-showcase.js';
import {
  ADWAITA_DARK,
  ADWAITA_LIGHT,
  FLUENT_DARK,
  FLUENT_LIGHT,
  type DesktopThemeVariant,
  type ThemeMode,
} from './theme.js';

type DemoMode = 'compat' | 'react' | 'collection' | 'both';

interface CliOptions {
  readonly mode: DemoMode;
  readonly page: PageId;
  readonly theme: ThemeMode;
  readonly width: number;
  readonly height: number;
  readonly screenshotPath: string | null;
  readonly reactScreenshotPath: string | null;
  readonly pluginScreenshotPath: string | null;
  readonly smoke: boolean;
  readonly hidden: boolean;
}

const VALID_PAGES = new Set<PageId>([
  'overview',
  'layouts',
  'widgets',
  'feed',
  'motion',
  'web-grid',
  'web-css',
]);

function parseCliArgs(argv: readonly string[]): CliOptions {
  let mode: DemoMode = 'compat';
  let page: PageId = 'overview';
  let theme: ThemeMode = 'dark';
  let width = 1180;
  let height = 760;
  let screenshotPath: string | null = null;
  let reactScreenshotPath: string | null = null;
  let pluginScreenshotPath: string | null = null;
  let smoke = false;
  let hidden = false;

  for (let i = 0; i < argv.length; i++) {
    const arg = argv[i]!;
    if (arg === '--smoke') {
      smoke = true;
    } else if (arg === '--hidden') {
      hidden = true;
    } else if (arg === '--screenshot' && i + 1 < argv.length) {
      screenshotPath = argv[++i]!.trim() || null;
    } else if (arg.startsWith('--screenshot=')) {
      screenshotPath = arg.slice('--screenshot='.length).trim() || null;
    } else if (arg === '--react-screenshot' && i + 1 < argv.length) {
      reactScreenshotPath = argv[++i]!.trim() || null;
    } else if (arg.startsWith('--react-screenshot=')) {
      reactScreenshotPath = arg.slice('--react-screenshot='.length).trim() || null;
    } else if (arg === '--plugin-screenshot' && i + 1 < argv.length) {
      pluginScreenshotPath = argv[++i]!.trim() || null;
    } else if (arg.startsWith('--plugin-screenshot=')) {
      pluginScreenshotPath = arg.slice('--plugin-screenshot='.length).trim() || null;
    } else if (arg.startsWith('--mode=')) {
      const m = arg.slice('--mode='.length).trim().toLowerCase();
      if (m === 'compat' || m === 'react' || m === 'collection' || m === 'both') mode = m;
    } else if (arg.startsWith('--page=')) {
      const rawCandidate = arg.slice('--page='.length).trim().toLowerCase();
      const candidate = (
        rawCandidate === 'web'
          ? 'web-grid'
          : rawCandidate === 'css'
            ? 'web-css'
            : rawCandidate
      ) as PageId;
      if (VALID_PAGES.has(candidate)) page = candidate;
    } else if (arg.startsWith('--theme=')) {
      const candidate = arg.slice('--theme='.length).trim().toLowerCase();
      if (candidate === 'light' || candidate === 'dark') theme = candidate;
    } else if (arg.startsWith('--width=')) {
      const n = Number.parseInt(arg.slice('--width='.length), 10);
      if (Number.isFinite(n) && n >= 480) width = n;
    } else if (arg.startsWith('--height=')) {
      const n = Number.parseInt(arg.slice('--height='.length), 10);
      if (Number.isFinite(n) && n >= 360) height = n;
    }
  }

  return {
    mode,
    page,
    theme,
    width,
    height,
    screenshotPath,
    reactScreenshotPath,
    pluginScreenshotPath,
    smoke,
    hidden,
  };
}

function toTelemetry(stats: DesktopRuntimeStats, host: ResolvedOsHost) {
  const backend = stats.displayBackend || host.descriptor.defaultDisplayBackend;
  return {
    ringCommands: stats.lastFlushCommands,
    totalFlushed: stats.totalCommandsFlushed,
    layoutMs: stats.lastLayoutMs,
    activeNodes: stats.nodeCount,
    width: stats.width,
    height: stats.height,
    backendLabel: `${host.nativeControlsLabel} (${backend}, ${stats.dpiScale.toFixed(2)}x DPI)`,
    layoutEngine: stats.layoutEngine,
    measureCalls: stats.measureCalls,
    measureCacheHits: stats.measureCacheHits,
    flattenedNodes: stats.flattenedNodes,
  };
}

async function runReactNativeShowcase(
  host: ResolvedOsHost,
  opts: CliOptions,
  screenshotOut: string | null,
): Promise<Record<string, unknown>> {
  const palette =
    host.themeVariant === 'adwaita'
      ? opts.theme === 'dark'
        ? ADWAITA_DARK
        : ADWAITA_LIGHT
      : opts.theme === 'dark'
        ? FLUENT_DARK
        : FLUENT_LIGHT;

  const runtime = createDesktopRuntime(host.descriptor, {
    title: `NativeScript Next — React 19 on ${host.osName} (${host.nativeControlsLabel})`,
    width: opts.width,
    height: opts.height,
    minWidth: 720,
    minHeight: 480,
    darkMode: opts.theme === 'dark',
    backgroundColor: palette.windowBg,
    hidden: opts.hidden,
  });

  const driver = createDesktopPlatformDriver(runtime, {
    ownsRuntime: false,
    autoRenderOnFlush: true,
  });

  const refs: DesktopReactShowcaseRefs = {
    incrementButtonNodeId: null,
    textFieldNodeId: null,
    switchNodeId: null,
    sliderNodeId: null,
    counterTextNodeId: null,
    getCount: () => 0,
    getInputText: () => '',
    getChecked: () => false,
    getSliderValue: () => 0,
  };

  const reactCtx = runNativeScriptReactApp(
    () =>
      createElement(DesktopReactShowcase, {
        palette,
        osLabel: host.osName,
        backendLabel: host.nativeControlsLabel,
        refs,
      }),
    {
      driver,
      viewport: { width: opts.width, height: opts.height },
    },
  );

  if (!reactCtx) {
    runtime.close();
    throw new Error('Failed to bootstrap React 19 app on desktop PlatformHostDriver');
  }

  reactCtx.flush();
  runtime.render();
  await runtime.waitFrames(4);

  if (!opts.smoke && screenshotOut) {
    const absShot = path.resolve(screenshotOut);
    fs.mkdirSync(path.dirname(absShot), { recursive: true });
    runtime.captureScreenshot(absShot);
    console.log(
      `[demo-desktop/react] Screenshot captured: ${absShot} (${fs.statSync(absShot).size} bytes)`,
    );
    reactCtx.destroy();
    driver.destroy?.();
    runtime.close();
    return { screenshot: absShot };
  }

  if (!opts.smoke) {
    console.log(
      `[demo-desktop/react] Interactive React 19 window open (${opts.width}x${opts.height}, platform=${reactCtx.platform}). Close window to exit.`,
    );
    await runtime.runUntilClosed();
    reactCtx.destroy();
    driver.destroy?.();
    runtime.close();
    return {};
  }

  // Smoke verification on real native OS views via PlatformHostDriver
  const btnId = refs.incrementButtonNodeId;
  const inputId = refs.textFieldNodeId;
  const switchId = refs.switchNodeId;
  const sliderId = refs.sliderNodeId;
  const textId = refs.counterTextNodeId;

  const nativeClasses = {
    button: btnId !== null ? reactCtx.getNativeViewClass(btnId) : null,
    textField: inputId !== null ? reactCtx.getNativeViewClass(inputId) : null,
    switch: switchId !== null ? reactCtx.getNativeViewClass(switchId) : null,
    slider: sliderId !== null ? reactCtx.getNativeViewClass(sliderId) : null,
    label: textId !== null ? reactCtx.getNativeViewClass(textId) : null,
  };

  // Click real native button via its computed OS rect
  const btnRect = btnId !== null ? runtime.getNodeRect(btnId) : null;
  if (!btnRect || btnRect.width <= 0 || btnRect.height <= 0) {
    throw new Error(`React smoke failed: increment button rect invalid (${JSON.stringify(btnRect)})`);
  }
  runtime.simulateClick(btnRect.x + btnRect.width / 2, btnRect.y + btnRect.height / 2);
  reactCtx.flush();
  runtime.render();
  await runtime.waitFrames(2);

  if (refs.getCount() < 1) {
    throw new Error(`React smoke failed: button tap did not increment React state (count=${refs.getCount()})`);
  }

  // Exercise value events through PlatformHostDriver
  if (inputId !== null) {
    reactCtx.dispatchNodeValueEvent(inputId, 'textChange', `React 19 Verified on ${host.osName}`);
  }
  if (switchId !== null) {
    reactCtx.dispatchNodeValueEvent(switchId, 'checkedChange', 'false');
  }
  if (sliderId !== null) {
    reactCtx.dispatchNodeValueEvent(sliderId, 'valueChange', '88');
  }
  reactCtx.flush();
  runtime.render();
  await runtime.waitFrames(4);

  let screenshotInfo: { path: string; bytes: number } | undefined;
  if (screenshotOut) {
    const absShot = path.resolve(screenshotOut);
    fs.mkdirSync(path.dirname(absShot), { recursive: true });
    runtime.captureScreenshot(absShot);
    screenshotInfo = { path: absShot, bytes: fs.statSync(absShot).size };
  }

  const stats = runtime.getStats();
  const result = {
    platform: reactCtx.platform,
    countAfterClick: refs.getCount(),
    inputText: refs.getInputText(),
    checked: refs.getChecked(),
    sliderValue: refs.getSliderValue(),
    nativeClasses,
    activeNodes: reactCtx.activeNodeCount,
    displayBackend: stats.displayBackend,
    screenshot: screenshotInfo,
  };

  reactCtx.destroy();
  driver.destroy?.();
  runtime.close();
  return result;
}

async function runCompatShowcase(
  host: ResolvedOsHost,
  opts: CliOptions,
): Promise<Record<string, unknown>> {
  let mountedHandle: DesktopCompatAppHandle | null = null;
  let lastTelemetryKey = '';
  let lastTelemetryAt = 0;
  let ignoreNextTelemetryFlush = false;

  const shell = buildDemoDesktopApp({
    initialPage: opts.page,
    initialTheme: opts.theme,
    themeVariant: host.themeVariant,
    osName: host.osName,
    nativeControlsLabel: host.nativeControlsLabel,
    onThemeChange(mode) {
      mountedHandle?.setDarkMode(mode === 'dark');
    },
    onStateMutated() {
      mountedHandle?.scheduleSync();
    },
  });

  const handle = mountDesktopCompatRoot(host.descriptor, shell.root, {
    title: `NativeScript Next — ${host.osName} Desktop (${host.nativeControlsLabel})`,
    width: opts.width,
    height: opts.height,
    minWidth: 820,
    minHeight: 540,
    darkMode: opts.theme === 'dark',
    backgroundColor: shell.theme.palette.windowBg,
    hidden: opts.hidden,
    onFrameStats(stats) {
      if (ignoreNextTelemetryFlush) {
        ignoreNextTelemetryFlush = false;
        return;
      }
      const key = `${stats.totalCommandsFlushed}:${stats.nodeCount}:${Math.round(stats.width)}x${Math.round(stats.height)}`;
      const now = performance.now();
      if (key === lastTelemetryKey || now - lastTelemetryAt < 180) {
        return;
      }
      lastTelemetryKey = key;
      lastTelemetryAt = now;
      ignoreNextTelemetryFlush = true;
      shell.updateTelemetry(toTelemetry(stats, host));
    },
    onClose() {
      shell.dispose();
    },
  });
  mountedHandle = handle;

  const initialStats = handle.syncNow();
  shell.updateTelemetry(toTelemetry(initialStats, host));
  handle.syncNow();
  await handle.waitFrames(2);

  if (opts.screenshotPath && !opts.smoke) {
    const absShot = path.resolve(opts.screenshotPath);
    fs.mkdirSync(path.dirname(absShot), { recursive: true });
    handle.syncNow();
    await handle.waitFrames(2);
    handle.captureScreenshot(absShot);
    const stat = fs.statSync(absShot);
    console.log(
      `[demo-desktop] Screenshot captured: ${absShot} (${stat.size} bytes, os=${host.osName}, page=${shell.getActivePage()}, theme=${shell.theme.mode})`,
    );
    shell.dispose();
    handle.close();
    return { screenshot: absShot };
  }

  if (!opts.smoke) {
    console.log(
      `[demo-desktop] Interactive ${host.osName} window open (${opts.width}x${opts.height}, theme=${opts.theme}, page=${opts.page}). Close the window to exit.`,
    );
    await handle.runUntilClosed();
    shell.dispose();
    return {};
  }

  const results: Record<string, unknown> = {};

  // 1. Overview counter click via real OS platform view
  shell.navigateTo('overview');
  handle.syncNow();
  await handle.waitFrames(2);
  const clickedInc = handle.clickView(shell.pages.overview.incrementBtn);
  handle.syncNow();
  await handle.waitFrames(1);
  const countAfterClick = shell.pages.overview.getCount();
  results.overviewCounter = { clickedInc, countAfterClick };
  if (countAfterClick < 1) {
    throw new Error(
      `Smoke check failed: counter did not increment (clickedInc=${clickedInc}, count=${countAfterClick})`,
    );
  }

  if (opts.screenshotPath) {
    shell.navigateTo(opts.page);
    shell.setTheme(opts.theme);
    handle.syncNow();
    await handle.waitFrames(2);
    const absShot = path.resolve(opts.screenshotPath);
    fs.mkdirSync(path.dirname(absShot), { recursive: true });
    handle.captureScreenshot(absShot);
    results.screenshot = { path: absShot, bytes: fs.statSync(absShot).size };
  }

  // 2. Layouts page
  shell.navigateTo('layouts');
  const layoutStats = handle.syncNow();
  await handle.waitFrames(2);
  results.layouts = {
    nodes: layoutStats.nodeCount,
    layoutMs: Number(layoutStats.lastLayoutMs.toFixed(3)),
    displayBackend: layoutStats.displayBackend,
  };

  // 3. Widgets page + Light theme toggle
  shell.navigateTo('widgets');
  shell.setTheme('light');
  shell.pages.widgets.setInputText(`Verified on ${host.osName}`);
  shell.pages.widgets.setSliderValue(82);
  handle.syncNow();
  await handle.waitFrames(2);
  results.widgets = {
    theme: shell.theme.mode,
    state: shell.pages.widgets.getState(),
  };

  // 4. Feed page + filter + like
  shell.navigateTo('feed');
  shell.setTheme('dark');
  shell.pages.feed.setFilter('Core');
  const likesBefore = shell.pages.feed.getTotalLikes();
  shell.pages.feed.toggleLikeByIndex(0);
  const likesAfter = shell.pages.feed.getTotalLikes();
  handle.syncNow();
  await handle.waitFrames(2);
  results.feed = {
    filter: shell.pages.feed.getFilter(),
    visibleCount: shell.pages.feed.getVisibleCount(),
    likesBefore,
    likesAfter,
  };
  if (likesAfter !== likesBefore + 1) {
    throw new Error(`Smoke check failed: feed like count expected ${likesBefore + 1}, got ${likesAfter}`);
  }

  // 5. Motion page
  shell.navigateTo('motion');
  shell.pages.motion.stepFrame(0.25);
  const motionStats = handle.syncNow();
  await handle.waitFrames(2);
  results.motion = {
    playing: shell.pages.motion.isPlaying(),
    speed: shell.pages.motion.getSpeed(),
    totalCommandsFlushed: motionStats.totalCommandsFlushed,
    nodeCount: motionStats.nodeCount,
  };

  // 6. Web Grid (Mason v2) page
  shell.navigateTo('web-grid');
  shell.pages.webGrid.setPreset('asymmetric');
  const webStats = handle.syncNow();
  shell.updateTelemetry(toTelemetry(webStats, host));
  handle.syncNow();
  await handle.waitFrames(2);
  const heroRect = handle.getViewRect(shell.pages.webGrid.heroSpanCard);
  const tallRect = handle.getViewRect(shell.pages.webGrid.tallSpanCard);
  const dockRect = handle.getViewRect(shell.pages.webGrid.nestedDock);
  const stackRect = handle.getViewRect(shell.pages.webGrid.nestedStack);
  if (!heroRect || !tallRect || !dockRect || !stackRect) {
    throw new Error('Smoke check failed: Web Grid (Mason v2) rects missing');
  }
  if (heroRect.width <= tallRect.width * 1.5) {
    throw new Error(
      `Smoke check failed: CSS Grid span 2 hero (${heroRect.width}) should exceed 1fr rail (${tallRect.width})`,
    );
  }
  if (webStats.layoutEngine !== 'mason-v2') {
    throw new Error(`Smoke check failed: expected layoutEngine=mason-v2, got ${webStats.layoutEngine}`);
  }
  shell.pages.webGrid.setPreset('2-col');
  shell.pages.webGrid.setGap(20);
  const web2ColStats = handle.syncNow();
  await handle.waitFrames(1);
  results.webGrid = {
    layoutEngine: web2ColStats.layoutEngine,
    heroWidth: Math.round(heroRect.width),
    railWidth: Math.round(tallRect.width),
    railHeight: Math.round(tallRect.height),
    dockWidth: Math.round(dockRect.width),
    stackWidth: Math.round(stackRect.width),
  };

  // 7. Web CSS (Mason v2.1) page
  shell.navigateTo('web-css');
  shell.pages.webCss.setDirection('ltr');
  handle.syncNow();
  await handle.waitFrames(2);
  const hdrRect = handle.getViewRect(shell.pages.webCss.areaHeader);
  const navRect = handle.getViewRect(shell.pages.webCss.areaNav);
  const mainRect = handle.getViewRect(shell.pages.webCss.areaMain);
  const calcRect = handle.getViewRect(shell.pages.webCss.calcBar);
  const ltrChildRect = handle.getViewRect(shell.pages.webCss.logicalChild);
  if (!hdrRect || !navRect || !mainRect || !calcRect || !ltrChildRect) {
    throw new Error('Smoke check failed: Web CSS (Mason v2.1) rects missing');
  }
  if (hdrRect.width <= mainRect.width + 20) {
    throw new Error(
      `Smoke check failed: grid-area header (${hdrRect.width}) should span across nav + main (${mainRect.width})`,
    );
  }
  if (calcRect.width < 150) {
    throw new Error(`Smoke check failed: calc/clamp bar width (${calcRect.width}) unexpectedly small`);
  }
  shell.pages.webCss.setDirection('rtl');
  handle.syncNow();
  await handle.waitFrames(1);
  const rtlChildRect = handle.getViewRect(shell.pages.webCss.logicalChild);
  if (!rtlChildRect || rtlChildRect.x <= ltrChildRect.x) {
    throw new Error(
      `Smoke check failed: RTL logical flip expected child x > ${ltrChildRect.x}, got ${rtlChildRect?.x}`,
    );
  }
  shell.pages.webCss.setDirection('ltr');
  handle.syncNow();
  results.webCss = {
    areaHeaderWidth: Math.round(hdrRect.width),
    areaNavWidth: Math.round(navRect.width),
    areaMainWidth: Math.round(mainRect.width),
    calcBarWidth: Math.round(calcRect.width),
    ltrChildX: Math.round(ltrChildRect.x),
    rtlChildX: Math.round(rtlChildRect.x),
  };

  shell.dispose();
  handle.close();
  return results;
}

interface CollectionDemoItem {
  readonly id: number;
  readonly title: string;
  readonly subtitle: string;
  readonly badge: string;
}

async function runCollectionViewPluginShowcase(
  host: ResolvedOsHost,
  opts: CliOptions,
  screenshotOut: string | null,
): Promise<Record<string, unknown>> {
  const palette =
    host.themeVariant === 'adwaita'
      ? opts.theme === 'dark'
        ? ADWAITA_DARK
        : ADWAITA_LIGHT
      : opts.theme === 'dark'
        ? FLUENT_DARK
        : FLUENT_LIGHT;

  const runtime = createDesktopRuntime(host.descriptor, {
    title: `NativeScript Next — Zero-Manifest CollectionView Plugin (${host.osName})`,
    width: opts.width,
    height: opts.height,
    minWidth: 720,
    minHeight: 480,
    darkMode: opts.theme === 'dark',
    backgroundColor: palette.windowBg,
    hidden: opts.hidden,
  });

  const driver = createDesktopPlatformDriver(runtime, {
    ownsRuntime: false,
    autoRenderOnFlush: true,
  });

  const kernelHost = createKernelHostRuntime({
    driver,
    viewport: { width: opts.width, height: opts.height },
  });

  // Verify zero-manifest compiled plugin auto-discovery via wire registry handshake
  const wireHandshake = driver.syncWireRegistry?.();
  const hasCollectionPlugin = Boolean(wireHandshake?.widgets?.['ns/CollectionView']);
  if (!hasCollectionPlugin) {
    kernelHost.destroy();
    driver.destroy?.();
    runtime.close();
    throw new Error(
      `CollectionView plugin smoke failed: "ns/CollectionView" not auto-registered in ${host.osName} host wire registry (${runtime.getWireRegistryJson?.() ?? 'null'})`,
    );
  }

  const k = kernelHost.kernel;
  const rootId = k.createNode(WidgetOpcode.VIEW, 0);
  k.setStyleI32(rootId, StyleProp.FLEX_DIRECTION, FlexDirection.COLUMN);
  k.setStyleF32(rootId, StyleProp.WIDTH, opts.width, StyleUnit.POINTS);
  k.setStyleF32(rootId, StyleProp.HEIGHT, opts.height, StyleUnit.POINTS);
  k.setStyleEdgesF32(rootId, StyleProp.PADDING, 24, EdgeMask.ALL);
  k.setStyleF32(rootId, StyleProp.GAP, 14, StyleUnit.POINTS);
  k.setHostBgColor(rootId, parseDesktopColorRgba(palette.windowBg, 0x1e1e1eff));

  const titleId = k.createNode(WidgetOpcode.TEXT, 0);
  k.setStyleF32(titleId, StyleProp.HEIGHT, 32, StyleUnit.POINTS);
  k.setWidgetStringProp(
    titleId,
    WidgetOpcode.TEXT,
    DesktopTextProp.TEXT,
    `Zero-Manifest Native CollectionView Plugin (${host.osName})`,
  );
  k.setWidgetProp(titleId, WidgetOpcode.TEXT, DesktopTextProp.FONT_SIZE, f32ToU32(20));
  k.setWidgetProp(titleId, WidgetOpcode.TEXT, DesktopTextProp.FONT_WEIGHT, 700);
  k.setWidgetProp(
    titleId,
    WidgetOpcode.TEXT,
    DesktopTextProp.COLOR,
    parseDesktopColorRgba(palette.textPrimary, 0xf3f4f6ff),
  );
  k.setHostA11yStr(titleId, A11yProp.LABEL, 'CollectionView Plugin Showcase Heading');
  k.setHostA11yI32(titleId, A11yProp.ROLE, A11yRole.HEADER);
  k.setHostA11yI32(titleId, A11yProp.HEADING, 1);

  const statusId = k.createNode(WidgetOpcode.TEXT, 0);
  k.setStyleF32(statusId, StyleProp.HEIGHT, 24, StyleUnit.POINTS);
  k.setWidgetStringProp(
    statusId,
    WidgetOpcode.TEXT,
    DesktopTextProp.TEXT,
    `Native control: ${host.osName === 'Linux' ? 'GtkScrolledWindow + GtkListView' : 'WinUI 3 ListView (Microsoft.UI.Xaml.Controls.ListView)'}  •  Tap any row`,
  );
  k.setWidgetProp(statusId, WidgetOpcode.TEXT, DesktopTextProp.FONT_SIZE, f32ToU32(13));
  k.setWidgetProp(
    statusId,
    WidgetOpcode.TEXT,
    DesktopTextProp.COLOR,
    parseDesktopColorRgba(palette.accent, 0x60cdffff),
  );

  const collectionHost = {
    kernel: k,
    flush: () => k.flush(),
    registerNodeValueListener: (
      nodeId: typeof rootId,
      listener: (eventName: string, rawValue: string) => void,
    ) => kernelHost.registerNodeValueListener(nodeId, listener),
  };

  k.appendChild(rootId, titleId);
  k.appendChild(rootId, statusId);
  k.setRoot(rootId);
  k.flush();

  const initialItems: CollectionDemoItem[] = [
    { id: 1, title: 'Zero-Manifest Auto-Discovery', subtitle: 'Compiled via vite-plugin -> ns_generated_plugins.h', badge: 'SPI' },
    { id: 2, title: 'Real Native Platform Controls', subtitle: host.osName === 'Linux' ? 'GTK4 GtkListView + GtkSignalListItemFactory' : 'WinUI 3 Microsoft.UI.Xaml.Controls.ListView', badge: 'OS' },
    { id: 3, title: 'Rust Mason v2 Layout Engine', subtitle: 'Headless Taffy Flexbox & CSS Grid with View Flattening', badge: 'RUST' },
    { id: 4, title: 'Lock-Free SAB Command Ring', subtitle: 'Zero-copy SharedArrayBuffer opcodes (0x09 / 0xFF)', badge: 'SAB' },
    { id: 5, title: 'Incremental Patch Diffing', subtitle: 'patchItemsJson append/insert/remove/update/move', badge: 'DIFF' },
    { id: 6, title: 'Dynamic Wire Registry', subtitle: 'Zero static opcodes — deterministic runtime prop IDs', badge: 'WIRE' },
    { id: 7, title: 'Dark & Light Theme Sync', subtitle: 'Native OS theme styling on Windows and Linux', badge: 'THEME' },
    { id: 8, title: 'Cross-Platform Companion Packages', subtitle: 'widget-collection-view-{windows,linux}', badge: 'MULTI' },
  ];

  const tappedEvents: Array<{ index: number; title: string }> = [];
  const cv = mountCollectionViewOnHost<CollectionDemoItem>({
    host: collectionHost,
    parent: rootId,
    layout: { width: '100%', flexGrow: 1, minHeight: 240 },
    items: initialItems,
    backgroundColor: palette.surface,
    onItemTap(ev) {
      const label = ev.item?.title ?? `#${ev.index}`;
      tappedEvents.push({ index: ev.index, title: label });
      k.setWidgetStringProp(
        statusId,
        WidgetOpcode.TEXT,
        DesktopTextProp.TEXT,
        `Tapped row #${ev.index}: ${label} (${cv.controller.itemCount} items)`,
      );
      k.flush();
      runtime.render();
    },
  });

  // Exercise incremental patchItemsJson append
  cv.appendItems([
    { id: 9, title: 'NSA1 Native Animations', subtitle: 'OS tick-driven binary animation programs (0x68/0x69)', badge: 'ANIM' },
    { id: 10, title: 'Lazy Native Accessibility', subtitle: 'Zero-overhead a11y props (0x64/0x65) on demand', badge: 'A11Y' },
  ]);

  runtime.render();
  await runtime.waitFrames(4);

  if (!opts.smoke && screenshotOut) {
    const absShot = path.resolve(screenshotOut);
    fs.mkdirSync(path.dirname(absShot), { recursive: true });
    runtime.captureScreenshot(absShot);
    console.log(
      `[demo-desktop/collection] Screenshot captured: ${absShot} (${fs.statSync(absShot).size} bytes)`,
    );
    cv.destroy();
    kernelHost.destroy();
    driver.destroy?.();
    runtime.close();
    return { screenshot: absShot };
  }

  if (!opts.smoke) {
    console.log(
      `[demo-desktop/collection] Interactive CollectionView window open (${host.osName}). Close window to exit.`,
    );
    await runtime.runUntilClosed();
    cv.destroy();
    kernelHost.destroy();
    driver.destroy?.();
    runtime.close();
    return {};
  }

  // Verify real OS native view class!
  const expectedClass =
    host.osName === 'Linux' ? 'GtkScrolledWindow' : 'Microsoft.UI.Xaml.Controls.ListView';
  const nativeClass = runtime.getNativeViewClass?.(Number(cv.nodeId)) ?? null;
  if (nativeClass !== expectedClass) {
    cv.destroy();
    kernelHost.destroy();
    driver.destroy?.();
    runtime.close();
    throw new Error(
      `CollectionView plugin smoke failed: expected native class "${expectedClass}", got "${nativeClass}"`,
    );
  }

  // Simulate real native row click -> verify itemTap event flows back through NsDesktopEngine -> JS!
  const cvRect = runtime.getNodeRect(Number(cv.nodeId));
  if (!cvRect || cvRect.width <= 0 || cvRect.height <= 0) {
    throw new Error(`CollectionView rect invalid: ${JSON.stringify(cvRect)}`);
  }
  runtime.simulateClick(cvRect.x + Math.min(80, cvRect.width / 2), cvRect.y + 40);
  runtime.render();
  await runtime.waitFrames(3);

  if (tappedEvents.length < 1) {
    cv.destroy();
    kernelHost.destroy();
    driver.destroy?.();
    runtime.close();
    throw new Error(
      `CollectionView plugin smoke failed: expected native itemTap event on ${nativeClass}, got 0 events`,
    );
  }

  // Exercise NSA1 native animation (0x68) and lazy a11y introspection when host supports it
  const animEvents: string[] = [];
  const unsubAnim = kernelHost.registerAnimationEventListener((_animId, evName, nodeId) => {
    if (nodeId === Number(titleId)) animEvents.push(evName);
  });
  const animProgram = encodeAnimationProgram({
    animId: 77,
    kind: AnimKind.TIMING,
    durationMs: 60,
    delayMs: 0,
    iterations: 1,
    curveKind: AnimCurveKind.EASE_OUT,
    tracks: [
      {
        propId: AnimTrackProp.OPACITY,
        stops: [
          { offset: 0, value: 0.45 },
          { offset: 1, value: 1.0 },
        ],
      },
      {
        propId: AnimTrackProp.TRANSLATE_X,
        stops: [
          { offset: 0, value: 12 },
          { offset: 1, value: 0 },
        ],
      },
    ],
  });
  k.submitHostAnimation(titleId, AnimKind.TIMING, animProgram);
  k.flush();
  runtime.render();
  await runtime.waitFrames(8);
  unsubAnim();

  const runtimeAny = runtime as unknown as {
    getNodeA11y?: (nodeId: number) => Record<string, unknown> | null;
  };
  const headingA11y = runtimeAny.getNodeA11y?.(Number(titleId)) ?? null;

  if (!animEvents.includes('start') || !animEvents.includes('finish')) {
    cv.destroy();
    kernelHost.destroy();
    driver.destroy?.();
    runtime.close();
    throw new Error(
      `CollectionView plugin smoke failed: expected NSA1 anim start+finish, got ${JSON.stringify(animEvents)}`,
    );
  }
  if (
    !headingA11y ||
    headingA11y.label !== 'CollectionView Plugin Showcase Heading' ||
    headingA11y.nativeApplied !== true
  ) {
    cv.destroy();
    kernelHost.destroy();
    driver.destroy?.();
    runtime.close();
    throw new Error(
      `CollectionView plugin smoke failed: expected lazy native a11y applied, got ${JSON.stringify(headingA11y)}`,
    );
  }

  let screenshotInfo: { path: string; bytes: number } | undefined;
  if (screenshotOut) {
    const absShot = path.resolve(screenshotOut);
    fs.mkdirSync(path.dirname(absShot), { recursive: true });
    runtime.captureScreenshot(absShot);
    screenshotInfo = { path: absShot, bytes: fs.statSync(absShot).size };
  }

  const result = {
    widgetName: 'ns/CollectionView',
    nativeClass,
    itemCount: cv.controller.itemCount,
    tappedEvents,
    animEvents,
    headingA11y,
    screenshot: screenshotInfo,
  };

  cv.destroy();
  kernelHost.destroy();
  driver.destroy?.();
  runtime.close();
  return result;
}

async function run(): Promise<void> {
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

  if (opts.smoke) {
    const compat =
      opts.mode === 'react' || opts.mode === 'collection'
        ? undefined
        : await runCompatShowcase(host, opts);
    if (compat) {
      await new Promise((resolve) => setTimeout(resolve, 100));
    }
    const react =
      opts.mode === 'collection'
        ? undefined
        : opts.mode === 'compat' && !opts.reactScreenshotPath
          ? await runReactNativeShowcase(host, opts, null)
          : await runReactNativeShowcase(
              host,
              opts,
              opts.reactScreenshotPath ?? (opts.mode === 'react' ? opts.screenshotPath : null),
            );
    if (react) {
      await new Promise((resolve) => setTimeout(resolve, 100));
    }
    const collectionPlugin = await runCollectionViewPluginShowcase(
      host,
      opts,
      opts.pluginScreenshotPath ?? (opts.mode === 'collection' ? opts.screenshotPath : null),
    );
    console.log(
      `[demo-desktop] SMOKE PASS (${host.osName}) ${JSON.stringify({ compat, react, collectionPlugin })}`,
    );
    return;
  }

  if (opts.mode === 'react') {
    await runReactNativeShowcase(host, opts, opts.reactScreenshotPath ?? opts.screenshotPath);
    return;
  }

  if (opts.mode === 'collection') {
    await runCollectionViewPluginShowcase(
      host,
      opts,
      opts.pluginScreenshotPath ?? opts.screenshotPath,
    );
    return;
  }

  await runCompatShowcase(host, opts);
}

run().catch((err) => {
  console.error('[demo-desktop] Fatal error:', err);
  process.exit(1);
});
