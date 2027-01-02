import { existsSync } from 'node:fs';
import { createRequire } from 'node:module';
import path from 'node:path';
import { CommandProducer, CommandRingBuffer, type Rect } from '@ns-experiment/kernel';
import { parseDesktopColorRgba } from './protocol.js';
import type {
  DesktopDialogOptions,
  DesktopDialogResult,
  DesktopHostDescriptor,
  DesktopHostEvent,
  DesktopHostPlatform,
  DesktopNativeHostAddon,
  DesktopNativeHostStatsRaw,
  DesktopNodeA11y,
  DesktopNodeVisualState,
  DesktopPointerPhase,
  DesktopRuntime,
  DesktopRuntimeStats,
  DesktopWindowOptions,
} from './runtime-types.js';

export { registerDesktopApplicationHost } from './app-host-bridge.js';
export { createDesktopPlatformDriver } from './platform-driver.js';
export type {
  DesktopApplicationTarget,
  DesktopDialogOptions,
  DesktopDialogResult,
  DesktopHostBridge,
  DesktopHostDescriptor,
  DesktopHostEvent,
  DesktopHostPlatform,
  DesktopNativeHostAddon,
  DesktopNativeHostStatsRaw,
  DesktopNodeA11y,
  DesktopNodeVisualState,
  DesktopPlatformDriverOptions,
  DesktopPointerPhase,
  DesktopRuntime,
  DesktopRuntimeStats,
  DesktopTextMetrics,
  DesktopTreeNodeDump,
  DesktopWindowOptions,
  RegisterDesktopApplicationHostOptions,
} from './runtime-types.js';

const nodeRequire = createRequire(import.meta.url);
const cachedAddons = new Map<string, DesktopNativeHostAddon>();

function matchesNodePlatform(platform: DesktopHostPlatform): boolean {
  if (platform === 'windows') return process.platform === 'win32';
  if (platform === 'linux') return process.platform === 'linux';
  if (platform === 'macos') return process.platform === 'darwin';
  return false;
}

/** Resolve the native `.node` addon path from a descriptor or explicit override. */
export function resolveDesktopNativeAddonPath(
  descriptorOrPath: DesktopHostDescriptor | string,
  explicitPath?: string,
): string {
  if (explicitPath) return path.resolve(explicitPath);
  if (typeof descriptorOrPath === 'string') return path.resolve(descriptorOrPath);
  const candidates = [
    descriptorOrPath.defaultAddonPath,
    ...(descriptorOrPath.addonCandidates ?? []),
  ];
  for (const c of candidates) {
    const resolved = path.resolve(c);
    if (existsSync(resolved)) return resolved;
  }
  return path.resolve(descriptorOrPath.defaultAddonPath);
}

/** Check whether a native desktop `.node` addon exists (and matches OS when given a descriptor). */
export function isDesktopNativeAddonAvailable(
  addonPathOrDescriptor: string | DesktopHostDescriptor,
  explicitPath?: string,
): boolean {
  if (typeof addonPathOrDescriptor === 'string') {
    return existsSync(path.resolve(addonPathOrDescriptor));
  }
  if (!matchesNodePlatform(addonPathOrDescriptor.platform)) return false;
  return existsSync(resolveDesktopNativeAddonPath(addonPathOrDescriptor, explicitPath));
}

/** Load and cache a compiled desktop Node-API `.node` addon by path. */
export function loadDesktopNativeAddon(
  addonPath: string,
  buildHint?: string,
): DesktopNativeHostAddon {
  const resolved = path.resolve(addonPath);
  const existing = cachedAddons.get(resolved);
  if (existing) return existing;
  if (!existsSync(resolved)) {
    const hint = buildHint ? ` Build it with: ${buildHint}` : '';
    throw new Error(`Native desktop host addon not found at ${resolved}.${hint}`);
  }
  const addon = nodeRequire(resolved) as DesktopNativeHostAddon;
  cachedAddons.set(resolved, addon);
  return addon;
}

/**
 * Create a SAB-backed desktop runtime driving the shared compiled C++17 desktop engine
 * through a platform-specific `DesktopHostDescriptor`.
 */
export function createDesktopRuntime(
  descriptor: DesktopHostDescriptor,
  options: DesktopWindowOptions = {},
): DesktopRuntime {
  const addonPath = resolveDesktopNativeAddonPath(descriptor, options.addonPath);
  const addon = loadDesktopNativeAddon(addonPath, descriptor.buildHint);

  const ring = CommandRingBuffer.create({ capacity: 16384, slabCapacity: 256 * 1024 });
  let handle: unknown = null;
  let open = false;
  let totalCommandsFlushed = 0;
  let lastFlushCommands = 0;
  let lastNativeStats: DesktopNativeHostStatsRaw = {
    open: true,
    nodeCount: 0,
    frameCount: 0,
    width: options.width ?? 1200,
    height: options.height ?? 800,
    dpiScale: 1,
    lastLayoutMs: 0,
    displayBackend: descriptor.defaultDisplayBackend,
    measureCalls: 0,
    measureCacheHits: 0,
    flattenedNodes: 0,
    layoutEngine: 'mason',
  };

  const listeners = new Set<(event: DesktopHostEvent) => void>();
  const darkModeListeners = new Set<(dark: boolean) => void>();
  const closeResolvers: Array<() => void> = [];
  const frameWaiters: Array<{ remaining: number; resolve: () => void }> = [];
  let darkModeState = options.darkMode ?? true;

  const flushExternalRing = (ringBytes: Uint8Array | SharedArrayBuffer): number => {
    if (!handle || !open) return 0;
    const drained = addon.flushRing(handle, ringBytes);
    if (drained > 0) {
      totalCommandsFlushed += drained;
      lastFlushCommands = drained;
    }
    return drained;
  };

  const flushImpl = (): number => {
    if (!handle || !open) return 0;
    if (ring.available === 0) return 0;
    return flushExternalRing(ring.bytes);
  };

  const producer = new CommandProducer(ring, {
    onFull: () => {
      flushImpl();
      return true;
    },
  });

  const darkDefaultRgba = parseDesktopColorRgba(descriptor.defaultDarkBg, 0x1e1e1eff);
  const lightDefaultRgba = parseDesktopColorRgba(descriptor.defaultLightBg, 0xf3f3f3ff);
  const bgRgba =
    options.backgroundColor !== undefined
      ? parseDesktopColorRgba(options.backgroundColor, darkDefaultRgba)
      : options.darkMode === false
        ? lightDefaultRgba
        : darkDefaultRgba;

  handle = addon.createWindow({
    title: options.title ?? descriptor.defaultTitle,
    width: options.width ?? 1200,
    height: options.height ?? 800,
    minWidth: options.minWidth ?? 480,
    minHeight: options.minHeight ?? 360,
    darkMode: options.darkMode ?? true,
    backgroundColor: bgRgba,
    hidden: options.hidden ?? false,
  });
  open = true;
  lastNativeStats = addon.getStats(handle);

  const emitEvents = (events: DesktopHostEvent[]): void => {
    for (const ev of events) {
      if (ev.type === 'close') {
        open = false;
      }
      for (const fn of listeners) {
        fn(ev);
      }
    }
  };

  const resolveCloseWaiters = (): void => {
    while (closeResolvers.length > 0) {
      closeResolvers.shift()!();
    }
    while (frameWaiters.length > 0) {
      frameWaiters.shift()!.resolve();
    }
  };

  let pumpTimer: ReturnType<typeof setInterval> | null = null;

  const stopTimer = (): void => {
    if (pumpTimer !== null) {
      clearInterval(pumpTimer);
      pumpTimer = null;
    }
  };

  const pumpEvents = (): boolean => {
    if (!handle || !open) {
      stopTimer();
      resolveCloseWaiters();
      return false;
    }
    if (ring.available > 0) {
      flushImpl();
    }
    const res = addon.pumpEvents(handle);
    lastNativeStats = res.stats;
    if (res.events.length > 0) {
      emitEvents(res.events);
    }
    if (!res.open) {
      open = false;
      stopTimer();
      resolveCloseWaiters();
    }
    for (let i = frameWaiters.length - 1; i >= 0; i--) {
      const w = frameWaiters[i]!;
      w.remaining--;
      if (w.remaining <= 0) {
        frameWaiters.splice(i, 1);
        w.resolve();
      }
    }
    return open;
  };

  const intervalMs = Math.max(4, options.frameIntervalMs ?? 16);
  pumpTimer = setInterval(() => {
    pumpEvents();
  }, intervalMs);

  const close = (): void => {
    stopTimer();
    if (handle) {
      const h = handle;
      handle = null;
      open = false;
      addon.destroyWindow(h);
    }
    resolveCloseWaiters();
  };

  return {
    platform: descriptor.platform,
    ring,
    producer,
    addonPath,
    get width() {
      return lastNativeStats.width;
    },
    get height() {
      return lastNativeStats.height;
    },
    get isOpen() {
      return open;
    },
    get isDarkMode() {
      if (handle && open && addon.isDarkMode) {
        darkModeState = Boolean(addon.isDarkMode(handle));
      }
      return darkModeState;
    },
    flush: flushImpl,
    flushRing: flushExternalRing,
    pumpEvents,
    render() {
      if (!handle || !open) return;
      flushImpl();
      addon.render(handle);
      lastNativeStats = addon.getStats(handle);
    },
    setTitle(title: string) {
      if (handle && open) addon.setTitle(handle, title);
    },
    setDarkMode(dark: boolean) {
      const next = Boolean(dark);
      darkModeState = next;
      if (handle && open) addon.setDarkMode(handle, next);
      for (const fn of [...darkModeListeners]) fn(next);
    },
    resize(width: number, height: number) {
      if (!handle || !open) return;
      addon.resize(handle, Math.round(width), Math.round(height));
      lastNativeStats = addon.getStats(handle);
    },
    measureText(text, fontSize, opts) {
      if (!handle) return { width: 0, height: 0 };
      return addon.measureText(
        handle,
        text,
        fontSize,
        opts?.fontFamily ?? '',
        opts?.fontWeight ?? 400,
        opts?.italic ?? false,
        opts?.maxWidth ?? -1,
      );
    },
    getNodeRect(nodeId: number): Rect | null {
      if (!handle || !open) return null;
      flushImpl();
      return addon.getNodeRect(handle, nodeId) ?? null;
    },
    getNativeViewClass(nodeId: number): string | null {
      if (!handle || !open || !addon.getNativeViewClass) return null;
      flushImpl();
      return addon.getNativeViewClass(handle, nodeId) ?? null;
    },
    getNativeViewHandle(nodeId: number): unknown | null {
      if (!handle || !open || !addon.getNativeViewHandle) return null;
      flushImpl();
      return addon.getNativeViewHandle(handle, nodeId) ?? null;
    },
    getNodeA11y(nodeId: number): DesktopNodeA11y | null {
      if (!handle || !open || !addon.getNodeA11y) return null;
      flushImpl();
      return addon.getNodeA11y(handle, nodeId) ?? null;
    },
    getNodeVisualState(nodeId: number): DesktopNodeVisualState | null {
      if (!handle || !open || !addon.getNodeVisualState) return null;
      flushImpl();
      return addon.getNodeVisualState(handle, nodeId) ?? null;
    },
    getActiveAnimationCount(): number {
      if (!handle || !open || !addon.getActiveAnimationCount) return 0;
      return addon.getActiveAnimationCount(handle);
    },
    showDialog(dialogOpts: DesktopDialogOptions): DesktopDialogResult {
      if (!handle || !open || !addon.showDialog) {
        return { confirmed: true, nativeShown: false, backend: `${descriptor.platform}-fallback` };
      }
      return addon.showDialog(handle, dialogOpts);
    },
    getWireRegistryJson(): string | null {
      if (!handle || !open) return null;
      if (addon.getWireRegistryJson) return addon.getWireRegistryJson(handle) ?? null;
      if (addon.syncWireRegistry) return addon.syncWireRegistry(handle) ?? null;
      return null;
    },
    syncWireRegistry(json?: string): string | null {
      if (!handle || !open || !addon.syncWireRegistry) return null;
      return addon.syncWireRegistry(handle, json) ?? null;
    },
    registerDynamicWidget(name: string, spec?: unknown): number {
      if (!handle || !open || !addon.registerDynamicWidget) return 0;
      return addon.registerDynamicWidget(handle, name, spec);
    },
    onEvent(listener) {
      listeners.add(listener);
      return () => {
        listeners.delete(listener);
      };
    },
    onDarkModeChange(listener) {
      darkModeListeners.add(listener);
      return () => {
        darkModeListeners.delete(listener);
      };
    },
    getStats(): DesktopRuntimeStats {
      if (handle && open) {
        lastNativeStats = addon.getStats(handle);
      }
      return {
        totalCommandsFlushed,
        lastFlushCommands,
        lastFlushMs: lastNativeStats.lastFlushMs ?? 0,
        lastLayoutMs: lastNativeStats.lastLayoutMs,
        lastRenderMs: lastNativeStats.lastRenderMs ?? 0,
        p50FrameMs: lastNativeStats.p50FrameMs ?? 0,
        p95FrameMs: lastNativeStats.p95FrameMs ?? 0,
        p99FrameMs: lastNativeStats.p99FrameMs ?? 0,
        maxFrameMs: lastNativeStats.maxFrameMs ?? 0,
        droppedFrames: lastNativeStats.droppedFrames ?? 0,
        cssRebuildCount: lastNativeStats.cssRebuildCount ?? 0,
        cssRebuildMs: lastNativeStats.cssRebuildMs ?? 0,
        totalFlushes: lastNativeStats.totalFlushes ?? 0,
        frameCount: lastNativeStats.frameCount,
        nodeCount: lastNativeStats.nodeCount,
        width: lastNativeStats.width,
        height: lastNativeStats.height,
        dpiScale: lastNativeStats.dpiScale,
        displayBackend: lastNativeStats.displayBackend ?? descriptor.defaultDisplayBackend,
        measureCalls: lastNativeStats.measureCalls ?? 0,
        measureCacheHits: lastNativeStats.measureCacheHits ?? 0,
        flattenedNodes: lastNativeStats.flattenedNodes ?? 0,
        layoutEngine: lastNativeStats.layoutEngine ?? 'mason',
      };
    },
    captureScreenshot(pngPath: string) {
      if (!handle) {
        throw new Error(`Cannot capture screenshot: ${descriptor.platform} host window is closed`);
      }
      flushImpl();
      addon.captureScreenshot(handle, path.resolve(pngPath));
    },
    captureBurstFrames(count: number, intervalMs: number, outDir: string): string[] {
      if (!handle || !addon.captureBurstFrames) return [];
      flushImpl();
      return addon.captureBurstFrames(handle, Math.max(1, Math.round(count)), Math.max(0, Math.round(intervalMs)), path.resolve(outDir));
    },
    dumpTreeJson(): string {
      if (!handle || !open || !addon.dumpTreeJson) return '{}';
      flushImpl();
      return addon.dumpTreeJson(handle);
    },
    setAnimatorDurationScale(scale: number): void {
      if (handle && open && addon.setAnimatorDurationScale) {
        addon.setAnimatorDurationScale(handle, scale);
      }
    },
    getAnimatorDurationScale(): number {
      if (!handle || !open || !addon.getAnimatorDurationScale) return 1;
      return addon.getAnimatorDurationScale(handle);
    },
    simulateClick(x: number, y: number) {
      if (!handle || !open) return;
      flushImpl();
      addon.simulateClick(handle, x, y);
      pumpEvents();
    },
    simulateMove(x: number, y: number) {
      if (!handle || !open) return;
      flushImpl();
      addon.simulateMove(handle, x, y);
      pumpEvents();
    },
    simulateScroll(x: number, y: number, deltaY: number, deltaX = 0) {
      if (!handle || !open) return;
      flushImpl();
      addon.simulateScroll(handle, x, y, deltaY, deltaX);
      pumpEvents();
    },
    simulateText(text: string) {
      if (!handle || !open) return;
      flushImpl();
      addon.simulateText(handle, text);
      pumpEvents();
    },
    simulateKey(keyCode: number) {
      if (!handle || !open) return;
      flushImpl();
      addon.simulateKey(handle, keyCode);
      pumpEvents();
    },
    simulatePointer(phase: DesktopPointerPhase, x: number, y: number, pointerId = 0) {
      if (!handle || !open || !addon.simulatePointer) return;
      flushImpl();
      addon.simulatePointer(handle, phase, x, y, pointerId);
      pumpEvents();
    },
    simulateDrag(x1: number, y1: number, x2: number, y2: number, steps = 10, durationMs = 160) {
      if (!handle || !open || !addon.simulateDrag) return;
      flushImpl();
      addon.simulateDrag(handle, x1, y1, x2, y2, steps, durationMs);
      pumpEvents();
    },
    simulateSwipe(x1: number, y1: number, x2: number, y2: number, durationMs = 120) {
      if (!handle || !open || !addon.simulateSwipe) return;
      flushImpl();
      addon.simulateSwipe(handle, x1, y1, x2, y2, durationMs);
      pumpEvents();
    },
    simulateLongPress(x: number, y: number) {
      if (!handle || !open || !addon.simulateLongPress) return;
      flushImpl();
      addon.simulateLongPress(handle, x, y);
      pumpEvents();
    },
    waitFrames(frames = 2): Promise<void> {
      if (!open) return Promise.resolve();
      const count = Math.max(1, frames);
      return new Promise<void>((resolve) => {
        frameWaiters.push({ remaining: count, resolve });
      });
    },
    runUntilClosed(): Promise<void> {
      if (!open) return Promise.resolve();
      return new Promise<void>((resolve) => {
        closeResolvers.push(resolve);
      });
    },
    close,
  };
}
