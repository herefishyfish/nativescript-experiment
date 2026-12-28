import { existsSync } from 'node:fs';
import { createRequire } from 'node:module';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { CommandProducer, CommandRingBuffer, type Rect } from '@ns-experiment/kernel';
import { parseWindowsColorRgba } from './protocol.js';

export interface WindowsHostEvent {
  type:
    | 'tap'
    | 'hover'
    | 'textChange'
    | 'checkedChange'
    | 'valueChange'
    | 'scroll'
    | 'resize'
    | 'focus'
    | 'blur'
    | 'close';
  nodeId: number;
  x?: number;
  y?: number;
  width?: number;
  height?: number;
  text?: string;
  checked?: boolean;
  value?: number;
  scrollX?: number;
  scrollY?: number;
}

export interface WindowsWindowOptions {
  title?: string;
  width?: number;
  height?: number;
  minWidth?: number;
  minHeight?: number;
  darkMode?: boolean;
  backgroundColor?: string | number;
  hidden?: boolean;
  frameIntervalMs?: number;
}

export interface WindowsRuntimeStats {
  totalCommandsFlushed: number;
  lastFlushCommands: number;
  lastLayoutMs: number;
  frameCount: number;
  nodeCount: number;
  width: number;
  height: number;
  dpiScale: number;
}

export interface WindowsTextMetrics {
  width: number;
  height: number;
}

export interface NativeHostStatsRaw {
  open: boolean;
  nodeCount: number;
  frameCount: number;
  width: number;
  height: number;
  dpiScale: number;
  lastLayoutMs: number;
}

export interface WindowsNativeHostAddon {
  createWindow(options?: {
    title?: string;
    width?: number;
    height?: number;
    minWidth?: number;
    minHeight?: number;
    darkMode?: boolean;
    backgroundColor?: number;
    hidden?: boolean;
  }): unknown;
  destroyWindow(handle: unknown): void;
  flushRing(handle: unknown, ringBytes: Uint8Array | SharedArrayBuffer): number;
  pumpEvents(handle: unknown): {
    open: boolean;
    events: WindowsHostEvent[];
    stats: NativeHostStatsRaw;
  };
  render(handle: unknown): void;
  setTitle(handle: unknown, title: string): void;
  setDarkMode(handle: unknown, dark: boolean): void;
  resize(handle: unknown, width: number, height: number): void;
  getStats(handle: unknown): NativeHostStatsRaw;
  getNodeRect(handle: unknown, nodeId: number): Rect | undefined;
  measureText(
    handle: unknown,
    text: string,
    fontSize: number,
    fontFamily?: string,
    fontWeight?: number,
    italic?: boolean,
    maxWidth?: number,
  ): WindowsTextMetrics;
  captureScreenshot(handle: unknown, pngPath: string): boolean;
  simulateClick(handle: unknown, x: number, y: number): void;
  simulateMove(handle: unknown, x: number, y: number): void;
  simulateScroll(handle: unknown, x: number, y: number, deltaY: number, deltaX?: number): void;
  simulateText(handle: unknown, text: string): void;
  simulateKey(handle: unknown, vkCode: number): void;
}

export interface WindowsDesktopRuntime {
  readonly ring: CommandRingBuffer;
  readonly producer: CommandProducer;
  readonly width: number;
  readonly height: number;
  readonly isOpen: boolean;
  readonly addonPath: string;
  flush(): number;
  pumpEvents(): boolean;
  render(): void;
  setTitle(title: string): void;
  setDarkMode(dark: boolean): void;
  resize(width: number, height: number): void;
  measureText(
    text: string,
    fontSize: number,
    options?: { fontFamily?: string; fontWeight?: number; italic?: boolean; maxWidth?: number },
  ): WindowsTextMetrics;
  getNodeRect(nodeId: number): Rect | null;
  onEvent(listener: (event: WindowsHostEvent) => void): () => void;
  getStats(): WindowsRuntimeStats;
  captureScreenshot(pngPath: string): void;
  simulateClick(x: number, y: number): void;
  simulateMove(x: number, y: number): void;
  simulateScroll(x: number, y: number, deltaY: number, deltaX?: number): void;
  simulateText(text: string): void;
  simulateKey(vkCode: number): void;
  waitFrames(frames?: number): Promise<void>;
  runUntilClosed(): Promise<void>;
  close(): void;
}

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const nodeRequire = createRequire(import.meta.url);

let cachedAddon: { path: string; addon: WindowsNativeHostAddon } | null = null;

export function resolveWindowsNativeHostAddonPath(explicitPath?: string): string {
  if (explicitPath) return path.resolve(explicitPath);
  const candidates = [
    path.resolve(__dirname, '../build/ns_windows_host.node'),
    path.resolve(__dirname, '../../build/ns_windows_host.node'),
    path.resolve(process.cwd(), 'packages/host-windows/build/ns_windows_host.node'),
  ];
  for (const c of candidates) {
    if (existsSync(c)) return c;
  }
  return candidates[0]!;
}

export function isWindowsNativeHostAvailable(addonPath?: string): boolean {
  if (process.platform !== 'win32') return false;
  return existsSync(resolveWindowsNativeHostAddonPath(addonPath));
}

export function loadWindowsNativeHostAddon(addonPath?: string): WindowsNativeHostAddon {
  const resolved = resolveWindowsNativeHostAddonPath(addonPath);
  if (cachedAddon && cachedAddon.path === resolved) {
    return cachedAddon.addon;
  }
  if (!existsSync(resolved)) {
    throw new Error(
      `Native Windows host addon not found at ${resolved}. Build it with: node scripts/build-windows-host.mjs`,
    );
  }
  const addon = nodeRequire(resolved) as WindowsNativeHostAddon;
  cachedAddon = { path: resolved, addon };
  return addon;
}

export function createWindowsDesktopRuntime(options: WindowsWindowOptions = {}): WindowsDesktopRuntime {
  const addonPath = resolveWindowsNativeHostAddonPath();
  const addon = loadWindowsNativeHostAddon(addonPath);

  const ring = CommandRingBuffer.create({ capacity: 16384, slabCapacity: 256 * 1024 });
  let handle: unknown = null;
  let open = false;
  let totalCommandsFlushed = 0;
  let lastFlushCommands = 0;
  let lastNativeStats: NativeHostStatsRaw = {
    open: true,
    nodeCount: 0,
    frameCount: 0,
    width: options.width ?? 1200,
    height: options.height ?? 800,
    dpiScale: 1,
    lastLayoutMs: 0,
  };

  const listeners = new Set<(event: WindowsHostEvent) => void>();
  const closeResolvers: Array<() => void> = [];
  const frameWaiters: Array<{ remaining: number; resolve: () => void }> = [];

  const flushImpl = (): number => {
    if (!handle || !open) return 0;
    if (ring.available === 0) return 0;
    const drained = addon.flushRing(handle, ring.bytes);
    if (drained > 0) {
      totalCommandsFlushed += drained;
      lastFlushCommands = drained;
    }
    return drained;
  };

  const producer = new CommandProducer(ring, {
    onFull: () => {
      flushImpl();
      return true;
    },
  });

  const bgRgba =
    options.backgroundColor !== undefined
      ? parseWindowsColorRgba(options.backgroundColor, 0x1e1e1eff)
      : options.darkMode === false
        ? 0xf3f3f3ff
        : 0x1e1e1eff;

  handle = addon.createWindow({
    title: options.title ?? 'NativeScript Windows',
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

  const emitEvents = (events: WindowsHostEvent[]): void => {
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
    flush: flushImpl,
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
      if (handle && open) addon.setDarkMode(handle, dark);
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
    onEvent(listener) {
      listeners.add(listener);
      return () => {
        listeners.delete(listener);
      };
    },
    getStats(): WindowsRuntimeStats {
      if (handle && open) {
        lastNativeStats = addon.getStats(handle);
      }
      return {
        totalCommandsFlushed,
        lastFlushCommands,
        lastLayoutMs: lastNativeStats.lastLayoutMs,
        frameCount: lastNativeStats.frameCount,
        nodeCount: lastNativeStats.nodeCount,
        width: lastNativeStats.width,
        height: lastNativeStats.height,
        dpiScale: lastNativeStats.dpiScale,
      };
    },
    captureScreenshot(pngPath: string) {
      if (!handle) throw new Error('Cannot capture screenshot: Windows host window is closed');
      flushImpl();
      addon.captureScreenshot(handle, path.resolve(pngPath));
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
    simulateKey(vkCode: number) {
      if (!handle || !open) return;
      flushImpl();
      addon.simulateKey(handle, vkCode);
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
