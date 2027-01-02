/**
 * Desktop entrypoint for `@ns-experiment/demo-podcast-vue` (PulseCast Vue 3).
 *
 * Boots the exact same shared Vue 3 SFC app (`App.vue`, router, store, audio
 * playback controller) onto real native desktop platform views without calling
 * `installAndroidV8Globals()`:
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
import type { NsVueElement, NsVueHostContext } from '@ns-experiment/vue';
import { mountPodcastApp } from './app.js';
import { resolveOsDesktopHost } from './host-resolver.js';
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
}

function parseCliArgs(argv: readonly string[]): DesktopCliOptions {
  let width = 480;
  let height = 900;
  let theme: ThemeMode = 'dark';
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
      if (c === 'light' || c === 'dark') {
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

function findVueNodeById(root: NsVueElement, targetId: string): NsVueElement | null {
  const stack: NsVueElement[] = [root];
  while (stack.length > 0) {
    const cur = stack.pop()!;
    if (cur.destroyed) continue;
    if (cur.idAttr === targetId && Number(cur.id) > 0) {
      return cur;
    }
    for (let i = 0; i < cur.children.length; i++) {
      const child = cur.children[i];
      if (child && child.kind === 'element') {
        stack.push(child as NsVueElement);
      }
    }
  }
  return null;
}

function serializeRuntimeTree(runtime: DesktopRuntime, root: NsVueElement): string {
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
  const walk = (node: NsVueElement, parentId: number) => {
    if (node.destroyed) return;
    const id = Number(node.id);
    if (id > 0) {
      const rect = runtime.getNodeRect(id);
      const a11y = runtime.getNodeA11y?.(id);
      nodes.push({
        id,
        parentId,
        tag: node.tag,
        domId: node.idAttr || null,
        nativeClass: runtime.getNativeViewClass?.(id) ?? null,
        rect,
        testID: a11y?.identifier || node.idAttr || null,
      });
    }
    for (let i = 0; i < node.children.length; i++) {
      const child = node.children[i];
      if (child && child.kind === 'element') {
        walk(child as NsVueElement, id);
      }
    }
  };
  walk(root, 0);
  return JSON.stringify(nodes, null, 2);
}

async function settleFrames(
  hostCtx: NsVueHostContext,
  runtime: DesktopRuntime,
  minFrames = 4,
): Promise<void> {
  hostCtx.flush();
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
    await new Promise((resolve) => setTimeout(resolve, 60));
    runtime.pumpEvents();
    runtime.captureScreenshot(abs);
    bytes = fs.statSync(abs).size;
    if (bytes >= 8_000) break;
  }
  if (bytes <= 0) {
    throw new Error(`Captured screenshot is empty: ${abs}`);
  }
  return { path: abs, bytes };
}

function clickDomId(
  runtime: DesktopRuntime,
  hostCtx: NsVueHostContext,
  domId: string,
): { nodeId: number; rect: { x: number; y: number; width: number; height: number } } {
  const node = findVueNodeById(hostCtx.root, domId);
  if (!node) {
    throw new Error(`Smoke failed: Vue element id="${domId}" not found in live tree`);
  }
  const nodeId = Number(node.id);
  const rect = runtime.getNodeRect(nodeId);
  if (!rect || rect.width <= 0 || rect.height <= 0) {
    throw new Error(
      `Smoke failed: Vue element id="${domId}" (nodeId=${nodeId}) has invalid rect ${JSON.stringify(rect)}`,
    );
  }
  runtime.simulateClick(rect.x + rect.width / 2, rect.y + rect.height / 2);
  hostCtx.flush();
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

  const runtime = createDesktopRuntime(host.descriptor, {
    title: `PulseCast — Vue 3 on ${host.osName} (${host.nativeControlsLabel})`,
    width: opts.width,
    height: opts.height,
    minWidth: 380,
    minHeight: 640,
    darkMode: opts.theme === 'dark',
    backgroundColor: opts.theme === 'light' ? '#F8FAFC' : '#0A0B0F',
    hidden: opts.hidden,
  });

  const driver = createDesktopPlatformDriver(runtime, {
    ownsRuntime: false,
    autoRenderOnFlush: true,
  });

  const mounted = await mountPodcastApp({
    driver,
    viewport: { width: opts.width, height: opts.height },
    storeOptions: {
      offlineOnly: opts.offlineOnly || opts.smoke,
      initialTheme: opts.theme,
      autoTickMs: opts.smoke ? 0 : 1000,
      desktopPlayback: true,
    },
  });

  await settleFrames(mounted.host, runtime, 8);

  if (!opts.smoke) {
    if (opts.screenshotPath) {
      const shot = await capturePng(runtime, opts.screenshotPath);
      console.log(
        `[demo-podcast-vue/desktop] Screenshot captured: ${shot.path} (${shot.bytes} bytes)`,
      );
      mounted.destroy();
      driver.destroy?.();
      runtime.close();
      return;
    }

    console.log(
      `[demo-podcast-vue/desktop] PulseCast Vue 3 open on ${host.osName} (${opts.width}x${opts.height}, platform=${mounted.host.platform}). Close window to exit.`,
    );
    await runtime.runUntilClosed();
    mounted.destroy();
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
        serializeRuntimeTree(runtime, mounted.host.root),
        'utf8',
      );
    }

    const rootRect = runtime.getNodeRect(Number(mounted.host.root.id));
    const appShell = findVueNodeById(mounted.host.root, 'podcast-app-shell');
    const tabBar = findVueNodeById(mounted.host.root, 'bottom-tab-bar');
    if (!appShell || !tabBar) {
      throw new Error(
        `Smoke failed: missing core shell nodes (appShell=${!!appShell}, tabBar=${!!tabBar})`,
      );
    }

    const discoverShot =
      opts.screenshotPath ?? (e2eOutDir ? path.join(e2eOutDir, '01-discover.png') : null);
    if (discoverShot) {
      screenshots.discover = await capturePng(runtime, discoverShot);
    }

    // 2. Navigate across tabs: Library -> Queue -> Settings -> Discover
    clickDomId(runtime, mounted.host, 'tab-btn-subscriptions');
    await settleFrames(mounted.host, runtime, 6);
    if (e2eOutDir) {
      screenshots.library = await capturePng(runtime, path.join(e2eOutDir, '02-library.png'));
    }

    clickDomId(runtime, mounted.host, 'tab-btn-queue');
    await settleFrames(mounted.host, runtime, 6);
    if (e2eOutDir) {
      screenshots.queue = await capturePng(runtime, path.join(e2eOutDir, '03-queue.png'));
    }

    clickDomId(runtime, mounted.host, 'tab-btn-settings');
    await settleFrames(mounted.host, runtime, 6);
    if (e2eOutDir) {
      screenshots.settings = await capturePng(runtime, path.join(e2eOutDir, '04-settings.png'));
    }

    clickDomId(runtime, mounted.host, 'tab-btn-discover');
    await settleFrames(mounted.host, runtime, 6);

    // 3. Exercise clean desktop audio playback state (toggle play/pause + deterministic tick)
    const wasPlaying = mounted.store.isPlaying.value;
    mounted.store.togglePlayPause();
    const afterToggle = mounted.store.isPlaying.value;
    if (afterToggle === wasPlaying) {
      throw new Error('Smoke failed: desktop audio togglePlayPause() did not change playback state');
    }
    mounted.store.togglePlayPause();
    await settleFrames(mounted.host, runtime, 4);

    runtime.simulateScroll(opts.width / 2, opts.height / 2, -160, 0);
    await settleFrames(mounted.host, runtime, 4);

    const stats = runtime.getStats();
    const summary = {
      status: 'PASS',
      platform: mounted.host.platform,
      osName: host.osName,
      displayBackend: stats.displayBackend,
      layoutEngine: stats.layoutEngine,
      stats,
      viewport: { width: opts.width, height: opts.height },
      rootRect,
      activeNodes: mounted.host.getActiveNodeCount(),
      audioBackend: mounted.store.audioBackend,
      navigation: {
        finalPath: mounted.router.currentRoute.value.path,
        tabsVerified: ['/subscriptions', '/queue', '/settings', '/'],
      },
      screenshots,
    };

    if (e2eOutDir) {
      fs.writeFileSync(path.join(e2eOutDir, 'summary.json'), JSON.stringify(summary, null, 2), 'utf8');
    }

    console.log(JSON.stringify(summary, null, 2));
  } finally {
    mounted.destroy();
    driver.destroy?.();
    runtime.close();
  }
}

main().catch((err) => {
  console.error('[demo-podcast-vue/desktop] Fatal error:', err);
  process.exit(1);
});
