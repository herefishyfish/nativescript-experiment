/**
 * NativeScript Next — Linux GTK4 + Cairo Core Desktop Showcase Entrypoint.
 *
 * Mounts the `@ns-experiment/compat` UI tree onto `@ns-experiment/host-linux`
 * (GTK4 + Cairo + PangoCairo driven by `@ns-experiment/kernel` SAB).
 *
 * CLI flags:
 *   --page=overview|layouts|widgets|feed|motion   Initial showcase page (default: overview)
 *   --theme=dark|light                            Initial Adwaita theme (default: dark)
 *   --width=<px> --height=<px>                    Window size (default: 1180x760)
 *   --screenshot=<path.png>                       Capture PNG screenshot of the live window
 *   --smoke                                       Run automated interactive verification & exit 0
 *   --hidden                                      Create window hidden (for headless smoke runs)
 */

import * as fs from 'node:fs';
import * as os from 'node:os';
import * as path from 'node:path';
import { setPlatformInfo } from '@ns-experiment/core';
import {
  mountLinuxCompatRoot,
  type LinuxRuntimeStats,
} from '@ns-experiment/host-linux';
import { buildDemoLinuxApp, type PageId } from './app-shell.js';
import type { ThemeMode } from './theme.js';

interface CliOptions {
  readonly page: PageId;
  readonly theme: ThemeMode;
  readonly width: number;
  readonly height: number;
  readonly screenshotPath: string | null;
  readonly smoke: boolean;
  readonly hidden: boolean;
}

const VALID_PAGES = new Set<PageId>(['overview', 'layouts', 'widgets', 'feed', 'motion']);

function parseCliArgs(argv: readonly string[]): CliOptions {
  let page: PageId = 'overview';
  let theme: ThemeMode = 'dark';
  let width = 1180;
  let height = 760;
  let screenshotPath: string | null = null;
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
    } else if (arg.startsWith('--page=')) {
      const candidate = arg.slice('--page='.length).trim().toLowerCase() as PageId;
      if (VALID_PAGES.has(candidate)) {
        page = candidate;
      }
    } else if (arg.startsWith('--theme=')) {
      const candidate = arg.slice('--theme='.length).trim().toLowerCase();
      if (candidate === 'light' || candidate === 'dark') {
        theme = candidate;
      }
    } else if (arg.startsWith('--width=')) {
      const n = Number.parseInt(arg.slice('--width='.length), 10);
      if (Number.isFinite(n) && n >= 480) width = n;
    } else if (arg.startsWith('--height=')) {
      const n = Number.parseInt(arg.slice('--height='.length), 10);
      if (Number.isFinite(n) && n >= 360) height = n;
    }
  }

  return { page, theme, width, height, screenshotPath, smoke, hidden };
}

function toTelemetry(stats: LinuxRuntimeStats) {
  const backend = stats.displayBackend ? `${stats.displayBackend}` : 'gtk4';
  return {
    ringCommands: stats.lastFlushCommands,
    totalFlushed: stats.totalCommandsFlushed,
    layoutMs: stats.lastLayoutMs,
    activeNodes: stats.nodeCount,
    width: stats.width,
    height: stats.height,
    backendLabel: `GTK4 + Cairo (${backend}, ${stats.dpiScale.toFixed(2)}x DPI)`,
  };
}

async function run(): Promise<void> {
  const opts = parseCliArgs(process.argv.slice(2));

  setPlatformInfo({
    device: {
      os: 'Linux',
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

  let mountedHandle: ReturnType<typeof mountLinuxCompatRoot> | null = null;
  let lastTelemetryKey = '';
  let lastTelemetryAt = 0;
  let ignoreNextTelemetryFlush = false;

  const shell = buildDemoLinuxApp({
    initialPage: opts.page,
    initialTheme: opts.theme,
    onThemeChange(mode) {
      mountedHandle?.setDarkMode(mode === 'dark');
    },
    onStateMutated() {
      mountedHandle?.scheduleSync();
    },
  });

  const handle = mountLinuxCompatRoot(shell.root, {
    title: 'NativeScript Next — Linux GTK4 + Cairo Core',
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
      shell.updateTelemetry(toTelemetry(stats));
    },
    onClose() {
      shell.dispose();
    },
  });
  mountedHandle = handle;

  // Initial sync & telemetry update
  const initialStats = handle.syncNow();
  shell.updateTelemetry(toTelemetry(initialStats));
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
      `[demo-linux] Screenshot captured: ${absShot} (${stat.size} bytes, page=${shell.getActivePage()}, theme=${shell.theme.mode}, backend=${handle.getStats().displayBackend})`,
    );
    shell.dispose();
    handle.close();
    return;
  }

  if (opts.smoke) {
    // Automated end-to-end verification across pages, interactive click, theme switch, and telemetry
    const results: Record<string, unknown> = {};

    // 1. Overview counter click via real GTK4 hit-testing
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

    // Optional screenshot on requested page/theme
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

    // 3. Widgets page + Adwaita Light theme toggle
    shell.navigateTo('widgets');
    shell.setTheme('light');
    shell.pages.widgets.setInputText('Verified on Linux GTK4');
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
      throw new Error(
        `Smoke check failed: feed like count expected ${likesBefore + 1}, got ${likesAfter}`,
      );
    }

    // 5. Motion page + deterministic frame step
    shell.navigateTo('motion');
    shell.pages.motion.stepFrame(0.25);
    const finalStats = handle.syncNow();
    await handle.waitFrames(2);
    results.motion = {
      playing: shell.pages.motion.isPlaying(),
      speed: shell.pages.motion.getSpeed(),
      totalCommandsFlushed: finalStats.totalCommandsFlushed,
      nodeCount: finalStats.nodeCount,
      displayBackend: finalStats.displayBackend,
    };

    console.log(`[demo-linux] SMOKE PASS ${JSON.stringify(results)}`);
    shell.dispose();
    handle.close();
    return;
  }

  console.log(
    `[demo-linux] Interactive GTK4 window open (${opts.width}x${opts.height}, theme=${opts.theme}, page=${opts.page}, backend=${handle.getStats().displayBackend}). Close the window to exit.`,
  );
  await handle.runUntilClosed();
  shell.dispose();
}

run().catch((err) => {
  console.error('[demo-linux] Fatal error:', err);
  process.exit(1);
});
