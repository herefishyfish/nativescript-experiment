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
  createDesktopPlatformDriver,
  createDesktopRuntime,
  mountDesktopCompatRoot,
  type DesktopCompatAppHandle,
  type DesktopHostDescriptor,
  type DesktopRuntimeStats,
} from '@ns-experiment/host/desktop';
import { runNativeScriptReactApp } from '@ns-experiment/react';
import { buildDemoDesktopApp, type PageId } from './app-shell.js';
import { DesktopReactShowcase, type DesktopReactShowcaseRefs } from './react-showcase.js';
import {
  ADWAITA_DARK,
  ADWAITA_LIGHT,
  FLUENT_DARK,
  FLUENT_LIGHT,
  type DesktopThemeVariant,
  type ThemeMode,
} from './theme.js';

type DemoMode = 'compat' | 'react' | 'both';

interface CliOptions {
  readonly mode: DemoMode;
  readonly page: PageId;
  readonly theme: ThemeMode;
  readonly width: number;
  readonly height: number;
  readonly screenshotPath: string | null;
  readonly reactScreenshotPath: string | null;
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
    } else if (arg.startsWith('--mode=')) {
      const m = arg.slice('--mode='.length).trim().toLowerCase();
      if (m === 'compat' || m === 'react' || m === 'both') mode = m;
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

  return { mode, page, theme, width, height, screenshotPath, reactScreenshotPath, smoke, hidden };
}

interface ResolvedOsHost {
  readonly descriptor: DesktopHostDescriptor;
  readonly osName: string;
  readonly themeVariant: DesktopThemeVariant;
  readonly nativeControlsLabel: string;
}

async function resolveOsDesktopHost(): Promise<ResolvedOsHost> {
  if (process.platform === 'win32') {
    const winMod = await import('@ns-experiment/host-windows');
    return {
      descriptor: winMod.WINDOWS_DESKTOP_HOST_DESCRIPTOR,
      osName: 'Windows',
      themeVariant: 'fluent',
      nativeControlsLabel: 'Win32 Native HWNDs',
    };
  }
  if (process.platform === 'linux') {
    const linMod = await import('@ns-experiment/host-linux');
    return {
      descriptor: linMod.LINUX_HOST_DESCRIPTOR,
      osName: 'Linux',
      themeVariant: 'adwaita',
      nativeControlsLabel: 'GTK4 Native Widgets',
    };
  }
  throw new Error(`Unsupported desktop OS platform: ${process.platform}`);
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
    const compat = opts.mode === 'react' ? undefined : await runCompatShowcase(host, opts);
    if (compat) {
      await new Promise((resolve) => setTimeout(resolve, 100));
    }
    const react =
      opts.mode === 'compat' && !opts.reactScreenshotPath
        ? await runReactNativeShowcase(host, opts, null)
        : await runReactNativeShowcase(
            host,
            opts,
            opts.reactScreenshotPath ?? (opts.mode === 'react' ? opts.screenshotPath : null),
          );
    console.log(
      `[demo-desktop] SMOKE PASS (${host.osName}) ${JSON.stringify({ compat, react })}`,
    );
    return;
  }

  if (opts.mode === 'react') {
    await runReactNativeShowcase(host, opts, opts.reactScreenshotPath ?? opts.screenshotPath);
    return;
  }

  await runCompatShowcase(host, opts);
}

run().catch((err) => {
  console.error('[demo-desktop] Fatal error:', err);
  process.exit(1);
});
