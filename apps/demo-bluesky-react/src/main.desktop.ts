/**
 * Desktop entrypoint for `@ns-experiment/demo-bluesky-react` (Bluesky React 19).
 *
 * Boots the exact same shared `<App />` React 19 component tree used on Android
 * onto real native desktop platform views:
 *   - Windows (`win32`) -> `@ns-experiment/host-windows`
 *   - Linux (`linux`)   -> `@ns-experiment/host-linux` (GTK4)
 */

import * as fs from 'node:fs';
import * as os from 'node:os';
import * as path from 'node:path';
import { installGlobals, setPlatformInfo } from '@ns-experiment/core';
import {
  createDesktopPlatformDriver,
  createDesktopRuntime,
  type DesktopRuntime,
} from '@ns-experiment/host';
import {
  runNativeScriptReactApp,
  type NsReactHostContext,
  type NsReactInstance,
} from '@ns-experiment/react';
import { App } from './BlueskyApp.js';
import { resolveOsDesktopHost } from './host-resolver.js';
import { appStore } from './services/store.js';
import type { ThemeMode } from './models/bluesky.js';

interface DesktopCliOptions {
  readonly width: number;
  readonly height: number;
  readonly theme: ThemeMode;
  readonly smoke: boolean;
  readonly hidden: boolean;
  readonly offlineOnly: boolean;
  readonly e2eOutDir: string | null;
  readonly screenshotPath: string | null;
}

function parseCliArgs(argv: readonly string[]): DesktopCliOptions {
  let width = 480;
  let height = 900;
  let theme: ThemeMode = 'dim';
  let smoke = false;
  let hidden = false;
  let offlineOnly = false;
  let e2eOutDir: string | null = null;
  let screenshotPath: string | null = null;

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
    } else if (arg.startsWith('--theme=')) {
      const c = arg.slice('--theme='.length).trim().toLowerCase();
      if (c === 'light' || c === 'dim' || c === 'dark') {
        theme = c;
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
  };
}

function findNodeByTestId(
  runtime: DesktopRuntime,
  root: NsReactInstance,
  testId: string,
): NsReactInstance | null {
  const stack: NsReactInstance[] = [root];
  while (stack.length > 0) {
    const cur = stack.pop()!;
    if (cur.props?.['testID'] === testId && Number(cur.id) > 0) {
      return cur;
    }
    const idNum = Number(cur.id);
    if (idNum > 0) {
      const a11y = runtime.getNodeA11y?.(idNum);
      if (a11y?.identifier === testId) {
        return cur;
      }
    }
    for (let i = 0; i < cur.children.length; i++) {
      stack.push(cur.children[i]!);
    }
  }
  return null;
}

function serializeRuntimeTree(runtime: DesktopRuntime, root: NsReactInstance): string {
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
  const walk = (node: NsReactInstance, parentId: number) => {
    const id = Number(node.id);
    if (id > 0) {
      const rect = runtime.getNodeRect(id);
      const a11y = runtime.getNodeA11y?.(id);
      nodes.push({
        id,
        parentId,
        tag: node.type,
        nativeClass: runtime.getNativeViewClass?.(id) ?? null,
        rect,
        testID: (typeof node.props?.['testID'] === 'string' ? node.props['testID'] : null) ?? a11y?.identifier ?? null,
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

async function settleFrames(
  reactCtx: NsReactHostContext,
  runtime: DesktopRuntime,
  minFrames = 4,
): Promise<void> {
  reactCtx.flush();
  runtime.render();
  await runtime.waitFrames(minFrames);
}

async function capturePng(
  runtime: DesktopRuntime,
  outPath: string,
): Promise<{ path: string; bytes: number }> {
  const abs = path.resolve(outPath);
  fs.mkdirSync(path.dirname(abs), { recursive: true });
  let bytes = 0;
  for (let attempt = 0; attempt < 20; attempt++) {
    await new Promise((resolve) => setTimeout(resolve, 75));
    runtime.pumpEvents();
    runtime.render();
    runtime.captureScreenshot(abs);
    bytes = fs.statSync(abs).size;
    if (attempt >= 2 && bytes >= 8_000) break;
  }
  if (bytes <= 0) {
    throw new Error(`Captured screenshot is empty: ${abs}`);
  }
  return { path: abs, bytes };
}

function clickTestId(
  runtime: DesktopRuntime,
  reactCtx: NsReactHostContext,
  testId: string,
): { nodeId: number; rect: { x: number; y: number; width: number; height: number } } {
  const node = findNodeByTestId(runtime, reactCtx.root, testId);
  if (!node) {
    throw new Error(`Smoke failed: node with testID="${testId}" not found in React tree`);
  }
  const nodeId = Number(node.id);
  const rect = runtime.getNodeRect(nodeId);
  if (!rect || rect.width <= 0 || rect.height <= 0) {
    throw new Error(
      `Smoke failed: node testID="${testId}" (id=${nodeId}) has invalid rect ${JSON.stringify(rect)}`,
    );
  }
  runtime.simulateClick(rect.x + rect.width / 2, rect.y + rect.height / 2);
  reactCtx.flush();
  runtime.render();
  return { nodeId, rect };
}

async function main(): Promise<void> {
  installGlobals();
  const opts = parseCliArgs(process.argv.slice(2));
  const host = await resolveOsDesktopHost();

  appStore.setTheme(opts.theme);
  if (opts.offlineOnly || opts.smoke) {
    // Keep desktop smoke deterministic without blocking on external public API calls
    (globalThis as { __nsBlueskyOffline?: boolean }).__nsBlueskyOffline = true;
  }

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

  const runtime = createDesktopRuntime(host.descriptor, {
    title: `Bluesky — React 19 on ${host.osName} (${host.nativeControlsLabel})`,
    width: opts.width,
    height: opts.height,
    minWidth: 380,
    minHeight: 640,
    darkMode: opts.theme !== 'light',
    backgroundColor: opts.theme === 'light' ? '#FFFFFF' : opts.theme === 'dark' ? '#000000' : '#161E27',
    hidden: opts.hidden,
  });

  const driver = createDesktopPlatformDriver(runtime, {
    ownsRuntime: false,
    autoRenderOnFlush: true,
  });

  const reactCtx = runNativeScriptReactApp(App, {
    driver,
    viewport: { width: opts.width, height: opts.height },
  });

  if (!reactCtx) {
    driver.destroy?.();
    runtime.close();
    throw new Error('Failed to mount Bluesky React 19 app on desktop PlatformHostDriver');
  }

  await settleFrames(reactCtx, runtime, 10);

  if (!opts.smoke) {
    if (opts.screenshotPath) {
      const shot = await capturePng(runtime, opts.screenshotPath);
      console.log(
        `[demo-bluesky-react/desktop] Screenshot captured: ${shot.path} (${shot.bytes} bytes)`,
      );
      reactCtx.destroy();
      driver.destroy?.();
      runtime.close();
      return;
    }

    console.log(
      `[demo-bluesky-react/desktop] Bluesky React open on ${host.osName} (${opts.width}x${opts.height}, platform=${reactCtx.platform}). Close window to exit.`,
    );
    await runtime.runUntilClosed();
    reactCtx.destroy();
    driver.destroy?.();
    runtime.close();
    return;
  }

  const screenshots: Record<string, { path: string; bytes: number }> = {};

  try {
    const e2eOutDir = opts.e2eOutDir ? path.resolve(opts.e2eOutDir) : null;
    if (e2eOutDir) {
      fs.mkdirSync(e2eOutDir, { recursive: true });
      fs.writeFileSync(
        path.join(e2eOutDir, 'tree.json'),
        serializeRuntimeTree(runtime, reactCtx.root),
        'utf8',
      );
    }

    const rootRect = runtime.getNodeRect(Number(reactCtx.root.id));
    const tabsShell = findNodeByTestId(runtime, reactCtx.root, 'bluesky-tabs-shell');
    const navStack = findNodeByTestId(runtime, reactCtx.root, 'bluesky-nav-stack');
    if (!tabsShell || !navStack) {
      throw new Error(
        `Smoke failed: missing core shell nodes (tabsShell=${!!tabsShell}, navStack=${!!navStack})`,
      );
    }

    const homeShot = opts.screenshotPath ?? (e2eOutDir ? path.join(e2eOutDir, '01-home.png') : null);
    if (homeShot) {
      screenshots.home = await capturePng(runtime, homeShot);
    }

    // 2. Navigate across primary tabs: Search -> Alerts -> Profile -> Settings -> Home
    clickTestId(runtime, reactCtx, 'tab-search');
    await settleFrames(reactCtx, runtime, 6);
    if (e2eOutDir) {
      screenshots.search = await capturePng(runtime, path.join(e2eOutDir, '02-search.png'));
    }

    clickTestId(runtime, reactCtx, 'tab-alerts');
    await settleFrames(reactCtx, runtime, 6);
    if (e2eOutDir) {
      screenshots.alerts = await capturePng(runtime, path.join(e2eOutDir, '03-alerts.png'));
    }

    clickTestId(runtime, reactCtx, 'tab-settings');
    await settleFrames(reactCtx, runtime, 6);
    if (e2eOutDir) {
      screenshots.settings = await capturePng(runtime, path.join(e2eOutDir, '04-settings.png'));
    }

    clickTestId(runtime, reactCtx, 'tab-home');
    await settleFrames(reactCtx, runtime, 6);
    runtime.simulateScroll(opts.width / 2, opts.height / 2, -200, 0);
    await settleFrames(reactCtx, runtime, 4);

    const stats = runtime.getStats();
    const summary = {
      status: 'PASS',
      platform: reactCtx.platform,
      osName: host.osName,
      displayBackend: stats.displayBackend,
      layoutEngine: stats.layoutEngine,
      stats,
      viewport: { width: opts.width, height: opts.height },
      rootRect,
      activeNodes: reactCtx.activeNodeCount,
      tabsVerified: ['home', 'search', 'alerts', 'settings', 'home'],
      screenshots,
    };

    if (e2eOutDir) {
      fs.writeFileSync(path.join(e2eOutDir, 'summary.json'), JSON.stringify(summary, null, 2), 'utf8');
    }

    console.log(JSON.stringify(summary, null, 2));
  } finally {
    reactCtx.destroy();
    driver.destroy?.();
    runtime.close();
  }
}

main().catch((err) => {
  console.error('[demo-bluesky-react/desktop] Fatal error:', err);
  process.exit(1);
});
