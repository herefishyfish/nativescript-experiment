/**
 * Desktop entrypoint for `@ns-experiment/demo-github-angular` (GitHub Mobile/Desktop).
 *
 * Boots the exact same standalone Angular 22 app (`AppComponent`, `routes`,
 * HTTP interceptors, signal services) onto real native desktop platform views:
 *   - Windows (`win32`) -> `@ns-experiment/host-windows`
 *   - Linux (`linux`)   -> `@ns-experiment/host-linux` (GTK4)
 */

import * as fs from 'node:fs';
import * as os from 'node:os';
import * as path from 'node:path';
import { withInterceptors } from '@angular/common/http';
import { ApplicationRef, provideZonelessChangeDetection } from '@angular/core';
import { Router } from '@angular/router';
import {
  bootstrapApplication,
  getActiveNsHostContext,
  provideNativeScriptHttpClient,
  provideNativeScriptRouter,
  runNativeScriptAngularApp,
  type NsAngularNode,
  type NsHostContext,
} from '@nativescript/angular';
import { installGlobals, setPlatformInfo } from '@ns-experiment/core';
import {
  createDesktopPlatformDriver,
  createDesktopRuntime,
  type DesktopRuntime,
} from '@ns-experiment/host';
import { AppComponent } from './app/app.component';
import { routes } from './app/app.routes';
import {
  githubAuthInterceptor,
  githubEtagCacheInterceptor,
  githubRateLimitInterceptor,
} from './app/interceptors/github.interceptors';
import { GITHUB_CLIENT_CONFIG } from './app/services/github-settings.service';
import { ThemeService, type GitHubThemeMode } from './app/services/theme.service';
import { resolveOsDesktopHost } from './host-resolver';

interface DesktopCliOptions {
  readonly width: number;
  readonly height: number;
  readonly theme: GitHubThemeMode;
  readonly smoke: boolean;
  readonly hidden: boolean;
  readonly offlineOnly: boolean;
  readonly e2eOutDir: string | null;
  readonly screenshotPath: string | null;
}

function parseCliArgs(argv: readonly string[]): DesktopCliOptions {
  let width = 480;
  let height = 900;
  let theme: GitHubThemeMode = 'dark';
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
  root: NsAngularNode,
  testId: string,
): NsAngularNode | null {
  const stack: NsAngularNode[] = [root];
  while (stack.length > 0) {
    const cur = stack.pop()!;
    if (cur.destroyed) continue;
    const attrTestId = cur.attributes.get('testId') ?? cur.attributes.get('testID');
    if (attrTestId === testId && Number(cur.id) > 0) {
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

function countNodes(root: NsAngularNode): number {
  let count = 0;
  const stack: NsAngularNode[] = [root];
  while (stack.length > 0) {
    const cur = stack.pop()!;
    if (cur.destroyed) continue;
    count++;
    for (let i = 0; i < cur.children.length; i++) {
      stack.push(cur.children[i]!);
    }
  }
  return count;
}

function serializeRuntimeTree(runtime: DesktopRuntime, root: NsAngularNode): string {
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
  const walk = (node: NsAngularNode, parentId: number) => {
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
        testID: node.attributes.get('testId') ?? a11y?.identifier ?? null,
        text: node.value || null,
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
  hostCtx: NsHostContext,
  runtime: DesktopRuntime,
  minFrames = 4,
): Promise<void> {
  hostCtx.appRef?.tick();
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

function clickTestId(
  runtime: DesktopRuntime,
  hostCtx: NsHostContext,
  testId: string,
): { nodeId: number; rect: { x: number; y: number; width: number; height: number } } {
  const node = findNodeByTestId(runtime, hostCtx.root, testId);
  if (!node) {
    throw new Error(`Smoke failed: node with testId="${testId}" not found in Angular tree`);
  }
  const nodeId = Number(node.id);
  const rect = runtime.getNodeRect(nodeId);
  if (!rect || rect.width <= 0 || rect.height <= 0) {
    throw new Error(
      `Smoke failed: node testId="${testId}" (id=${nodeId}) has invalid rect ${JSON.stringify(rect)}`,
    );
  }
  runtime.simulateClick(rect.x + rect.width / 2, rect.y + rect.height / 2);
  hostCtx.appRef?.tick();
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
    title: `GitHub — Angular 22 on ${host.osName} (${host.nativeControlsLabel})`,
    width: opts.width,
    height: opts.height,
    minWidth: 380,
    minHeight: 640,
    darkMode: opts.theme !== 'light',
    backgroundColor: opts.theme === 'light' ? '#F6F8FA' : '#0D1117',
    hidden: opts.hidden,
  });

  const driver = createDesktopPlatformDriver(runtime, {
    ownsRuntime: false,
    autoRenderOnFlush: true,
  });

  const appRefOrModule = await runNativeScriptAngularApp({
    driver,
    viewport: { width: opts.width, height: opts.height },
    appModuleBootstrap: () =>
      bootstrapApplication(AppComponent, {
        providers: [
          {
            provide: GITHUB_CLIENT_CONFIG,
            useValue: { offlineMode: opts.offlineOnly || opts.smoke },
          },
          provideNativeScriptHttpClient(
            withInterceptors([
              githubAuthInterceptor,
              githubRateLimitInterceptor,
              githubEtagCacheInterceptor,
            ]),
          ),
          provideNativeScriptRouter(routes),
          provideZonelessChangeDetection(),
        ],
      }),
  });

  const hostCtx = getActiveNsHostContext();
  if (!hostCtx || !(appRefOrModule instanceof ApplicationRef)) {
    driver.destroy?.();
    runtime.close();
    throw new Error('Failed to bootstrap GitHub Angular app on desktop PlatformHostDriver');
  }

  const themeService = appRefOrModule.injector.get(ThemeService);
  themeService.setTheme(opts.theme);
  const router = appRefOrModule.injector.get(Router);
  await router.navigateByUrl('/home');
  await settleFrames(hostCtx, runtime, 8);

  if (!opts.smoke) {
    if (opts.screenshotPath) {
      const shot = await capturePng(runtime, opts.screenshotPath);
      console.log(
        `[demo-github-angular/desktop] Screenshot captured: ${shot.path} (${shot.bytes} bytes)`,
      );
      hostCtx.destroy();
      driver.destroy?.();
      runtime.close();
      return;
    }

    console.log(
      `[demo-github-angular/desktop] GitHub Angular open on ${host.osName} (${opts.width}x${opts.height}, platform=${hostCtx.platform}). Close window to exit.`,
    );
    await runtime.runUntilClosed();
    hostCtx.destroy();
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
        serializeRuntimeTree(runtime, hostCtx.root),
        'utf8',
      );
    }

    const rootRect = runtime.getNodeRect(Number(hostCtx.root.id));
    const navHome = findNodeByTestId(runtime, hostCtx.root, 'nav-home');
    const navExplore = findNodeByTestId(runtime, hostCtx.root, 'nav-explore');
    const navInbox = findNodeByTestId(runtime, hostCtx.root, 'nav-inbox');
    const navSettings = findNodeByTestId(runtime, hostCtx.root, 'nav-settings');
    if (!navHome || !navExplore || !navInbox || !navSettings) {
      throw new Error(
        `Smoke failed: missing bottom tabs (home=${!!navHome}, explore=${!!navExplore}, inbox=${!!navInbox}, settings=${!!navSettings})`,
      );
    }

    const homeShot = opts.screenshotPath ?? (e2eOutDir ? path.join(e2eOutDir, '01-home.png') : null);
    if (homeShot) {
      screenshots.home = await capturePng(runtime, homeShot);
    }

    // 2. Tap Explore tab
    clickTestId(runtime, hostCtx, 'nav-explore');
    await settleFrames(hostCtx, runtime, 6);
    if (!router.url.startsWith('/explore')) {
      throw new Error(`Smoke failed: nav-explore click did not navigate to /explore (url=${router.url})`);
    }
    if (e2eOutDir) {
      screenshots.explore = await capturePng(runtime, path.join(e2eOutDir, '02-explore.png'));
    }

    // 3. Tap Inbox tab
    clickTestId(runtime, hostCtx, 'nav-inbox');
    await settleFrames(hostCtx, runtime, 6);
    if (!router.url.startsWith('/inbox')) {
      throw new Error(`Smoke failed: nav-inbox click did not navigate to /inbox (url=${router.url})`);
    }
    if (e2eOutDir) {
      screenshots.inbox = await capturePng(runtime, path.join(e2eOutDir, '03-inbox.png'));
    }

    // 4. Tap Settings tab
    clickTestId(runtime, hostCtx, 'nav-settings');
    await settleFrames(hostCtx, runtime, 6);
    if (!router.url.startsWith('/settings')) {
      throw new Error(`Smoke failed: nav-settings click did not navigate to /settings (url=${router.url})`);
    }
    if (e2eOutDir) {
      screenshots.settings = await capturePng(runtime, path.join(e2eOutDir, '04-settings.png'));
    }

    // 5. Return to Home and exercise scroll
    clickTestId(runtime, hostCtx, 'nav-home');
    await settleFrames(hostCtx, runtime, 6);
    runtime.simulateScroll(opts.width / 2, opts.height / 2, -180, 0);
    await settleFrames(hostCtx, runtime, 4);

    const stats = runtime.getStats();
    const summary = {
      status: 'PASS',
      platform: hostCtx.platform,
      osName: host.osName,
      displayBackend: stats.displayBackend,
      layoutEngine: stats.layoutEngine,
      stats,
      viewport: { width: opts.width, height: opts.height },
      rootRect,
      activeNodes: countNodes(hostCtx.root),
      navigation: {
        finalUrl: router.url,
        tabsVerified: ['/explore', '/inbox', '/settings', '/home'],
      },
      screenshots,
    };

    if (e2eOutDir) {
      fs.writeFileSync(path.join(e2eOutDir, 'summary.json'), JSON.stringify(summary, null, 2), 'utf8');
    }

    console.log(JSON.stringify(summary, null, 2));
  } finally {
    hostCtx.destroy();
    driver.destroy?.();
    runtime.close();
  }
}

main().catch((err) => {
  console.error('[demo-github-angular/desktop] Fatal error:', err);
  process.exit(1);
});
