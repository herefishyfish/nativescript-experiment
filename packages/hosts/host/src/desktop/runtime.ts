import { existsSync } from 'node:fs';
import { createRequire } from 'node:module';
import path from 'node:path';
import {
  CommandProducer,
  CommandRingBuffer,
  Opcode,
  RING_HEADER_BYTES,
  RING_HEADER_WORDS,
  RING_SLOT_WORDS,
  RingHeaderWord,
  syncWireRegistry as syncKernelWireRegistry,
  toNodeId,
  type Rect,
  type WireRegistryHandshake,
} from '@ns-experiment/kernel';
import type {
  PlatformHostDriver,
  PlatformHostUiEvent,
  PlatformHostViewport,
} from '../protocol.js';
import { DesktopViewProp, DesktopWidgetOpcode, parseDesktopColorRgba } from './protocol.js';

export type DesktopHostPlatform = 'windows' | 'linux' | 'macos';

export interface DesktopHostDescriptor {
  readonly platform: DesktopHostPlatform;
  readonly defaultAddonPath: string;
  readonly defaultTitle: string;
  readonly defaultDarkBg: string;
  readonly defaultLightBg: string;
  readonly defaultDisplayBackend: string;
  readonly addonCandidates?: readonly string[];
  readonly buildHint?: string;
  readonly defaultDarkTextColor?: string | number;
  readonly defaultLightTextColor?: string | number;
  readonly defaultDarkAccentColor?: string | number;
  readonly defaultLightAccentColor?: string | number;
  readonly defaultActivityAccentColor?: string | number;
}

export interface DesktopHostEvent {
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
    | 'close'
    | 'nodeValue'
    | 'anim:start'
    | 'anim:finish'
    | 'anim:cancel';
  nodeId: number;
  x?: number;
  y?: number;
  width?: number;
  height?: number;
  text?: string;
  eventName?: string;
  animId?: number;
  checked?: boolean;
  value?: number;
  scrollX?: number;
  scrollY?: number;
}

export interface DesktopWindowOptions {
  title?: string;
  width?: number;
  height?: number;
  minWidth?: number;
  minHeight?: number;
  darkMode?: boolean;
  backgroundColor?: string | number;
  hidden?: boolean;
  frameIntervalMs?: number;
  addonPath?: string;
}

export interface DesktopRuntimeStats {
  totalCommandsFlushed: number;
  lastFlushCommands: number;
  lastLayoutMs: number;
  frameCount: number;
  nodeCount: number;
  width: number;
  height: number;
  dpiScale: number;
  displayBackend: string;
  measureCalls: number;
  measureCacheHits: number;
  flattenedNodes: number;
  layoutEngine: 'mason-v2' | string;
}

export interface DesktopTextMetrics {
  width: number;
  height: number;
}

export interface DesktopNodeA11y {
  enabled: boolean;
  hidden: boolean;
  role: number;
  state: number;
  liveRegion: number;
  heading: boolean;
  label: string;
  hint: string;
  value: string;
  identifier: string;
  nativeApplied: boolean;
}

export interface DesktopNodeVisualState {
  opacity: number;
  translateX: number;
  translateY: number;
  scaleX: number;
  scaleY: number;
  rotate: number;
  backgroundColor: number;
}

export interface DesktopDialogOptions {
  kind?: 'alert' | 'confirm' | undefined;
  title?: string | undefined;
  message?: string | undefined;
  okButtonText?: string | undefined;
  cancelButtonText?: string | undefined;
}

export interface DesktopDialogResult {
  confirmed: boolean;
  nativeShown: boolean;
  backend: string;
}

export interface DesktopNativeHostStatsRaw {
  open: boolean;
  nodeCount: number;
  frameCount: number;
  width: number;
  height: number;
  dpiScale: number;
  lastLayoutMs: number;
  displayBackend?: string;
  measureCalls?: number;
  measureCacheHits?: number;
  flattenedNodes?: number;
  layoutEngine?: string;
}

export interface DesktopNativeHostAddon {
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
    events: DesktopHostEvent[];
    stats: DesktopNativeHostStatsRaw;
  };
  pollEvents?(handle: unknown): DesktopHostEvent[];
  render(handle: unknown): void;
  setTitle(handle: unknown, title: string): void;
  setDarkMode(handle: unknown, dark: boolean): void;
  resize(handle: unknown, width: number, height: number): void;
  getStats(handle: unknown): DesktopNativeHostStatsRaw;
  getNodeRect(handle: unknown, nodeId: number): Rect | undefined;
  measureText(
    handle: unknown,
    text: string,
    fontSize: number,
    fontFamily?: string,
    fontWeight?: number,
    italic?: boolean,
    maxWidth?: number,
  ): DesktopTextMetrics;
  captureScreenshot(handle: unknown, pngPath: string): boolean;
  simulateClick(handle: unknown, x: number, y: number): void;
  simulateMove(handle: unknown, x: number, y: number): void;
  simulateScroll(handle: unknown, x: number, y: number, deltaY: number, deltaX?: number): void;
  simulateText(handle: unknown, text: string): void;
  simulateKey(handle: unknown, keyCode: number): void;
  /** Optional real native OS view class introspection (e.g. `"Button"`, `"Edit"`, `"GtkButton"`). */
  getNativeViewClass?(handle: unknown, nodeId: number): string | undefined;
  /** Optional native platform view handle lookup (`HWND` / `GtkWidget*`). */
  getNativeViewHandle?(handle: unknown, nodeId: number): unknown;
  /** Optional dynamic widget plugin registration & wire-registry handshake. */
  registerDynamicWidget?(handle: unknown, name: string, spec?: unknown): number;
  syncWireRegistry?(handle: unknown, json?: string): string;
  getWireRegistryJson?(handle: unknown): string;
  /** Optional lazy native accessibility introspection (returns undefined for unannotated nodes). */
  getNodeA11y?(handle: unknown, nodeId: number): DesktopNodeA11y | undefined;
  /** Optional visual/transform state introspection for verifying native NSA1 animations. */
  getNodeVisualState?(handle: unknown, nodeId: number): DesktopNodeVisualState | undefined;
  /** Optional active native animation count. */
  getActiveAnimationCount?(handle: unknown): number;
  /** Optional native OS modal dialog (`MessageBoxW` / `GtkAlertDialog`). */
  showDialog?(handle: unknown, options: DesktopDialogOptions): DesktopDialogResult;
  /** Optional dark-mode query. */
  isDarkMode?(handle: unknown): boolean;
}

export interface DesktopRuntime {
  readonly platform: DesktopHostPlatform;
  readonly ring: CommandRingBuffer;
  readonly producer: CommandProducer;
  readonly width: number;
  readonly height: number;
  readonly isOpen: boolean;
  readonly addonPath: string;
  flush(): number;
  /** Flush an external SAB `CommandRingBuffer` directly into the native desktop engine. */
  flushRing(ringBytes: Uint8Array | SharedArrayBuffer): number;
  pumpEvents(): boolean;
  render(): void;
  setTitle(title: string): void;
  setDarkMode(dark: boolean): void;
  resize(width: number, height: number): void;
  measureText(
    text: string,
    fontSize: number,
    options?: { fontFamily?: string; fontWeight?: number; italic?: boolean; maxWidth?: number },
  ): DesktopTextMetrics;
  getNodeRect(nodeId: number): Rect | null;
  getNativeViewClass?(nodeId: number): string | null;
  getNativeViewHandle?(nodeId: number): unknown | null;
  getNodeA11y?(nodeId: number): DesktopNodeA11y | null;
  getNodeVisualState?(nodeId: number): DesktopNodeVisualState | null;
  getActiveAnimationCount?(): number;
  showDialog?(options: DesktopDialogOptions): DesktopDialogResult;
  readonly isDarkMode?: boolean;
  getWireRegistryJson?(): string | null;
  syncWireRegistry?(json?: string): string | null;
  registerDynamicWidget?(name: string, spec?: unknown): number;
  onEvent(listener: (event: DesktopHostEvent) => void): () => void;
  onDarkModeChange?(listener: (dark: boolean) => void): () => void;
  getStats(): DesktopRuntimeStats;
  captureScreenshot(pngPath: string): void;
  simulateClick(x: number, y: number): void;
  simulateMove(x: number, y: number): void;
  simulateScroll(x: number, y: number, deltaY: number, deltaX?: number): void;
  simulateText(text: string): void;
  simulateKey(keyCode: number): void;
  waitFrames(frames?: number): Promise<void>;
  runUntilClosed(): Promise<void>;
  close(): void;
}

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
    layoutEngine: 'mason-v2',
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
        lastLayoutMs: lastNativeStats.lastLayoutMs,
        frameCount: lastNativeStats.frameCount,
        nodeCount: lastNativeStats.nodeCount,
        width: lastNativeStats.width,
        height: lastNativeStats.height,
        dpiScale: lastNativeStats.dpiScale,
        displayBackend: lastNativeStats.displayBackend ?? descriptor.defaultDisplayBackend,
        measureCalls: lastNativeStats.measureCalls ?? 0,
        measureCacheHits: lastNativeStats.measureCacheHits ?? 0,
        flattenedNodes: lastNativeStats.flattenedNodes ?? 0,
        layoutEngine: lastNativeStats.layoutEngine ?? 'mason-v2',
      };
    },
    captureScreenshot(pngPath: string) {
      if (!handle) {
        throw new Error(`Cannot capture screenshot: ${descriptor.platform} host window is closed`);
      }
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
    simulateKey(keyCode: number) {
      if (!handle || !open) return;
      flushImpl();
      addon.simulateKey(handle, keyCode);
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

export interface DesktopPlatformDriverOptions {
  /** Close the underlying `DesktopRuntime` window when `driver.destroy()` is called. Default: `false`. */
  readonly ownsRuntime?: boolean | undefined;
  /** Automatically call `runtime.render()` after flushing non-empty SAB batches. Default: `true`. */
  readonly autoRenderOnFlush?: boolean | undefined;
}

/**
 * Adapts a `DesktopRuntime` (Windows Win32 HWND or Linux GTK4 native host) into the
 * platform-agnostic `PlatformHostDriver` interface with direct SAB ring flushing so
 * React, Vue, Angular, Solid, XML, and Compat all drive real native desktop views
 * directly through `createKernelHostRuntime({ driver })`.
 */
export function createDesktopPlatformDriver(
  runtime: DesktopRuntime,
  options: DesktopPlatformDriverOptions = {},
): PlatformHostDriver {
  const autoRenderOnFlush = options.autoRenderOnFlush ?? true;
  const ownsRuntime = options.ownsRuntime ?? false;

  const uiListeners = new Set<(event: PlatformHostUiEvent) => void>();
  const valueListeners = new Set<(nodeId: number, eventName: string, rawValue: string) => void>();
  const animListeners = new Set<(eventName: string, nodeId: number, rawAnimId: unknown) => void>();
  const vpListeners = new Set<(width: number, height: number) => void>();
  const flushedNodes = new Set<number>();
  const pendingClickable = new Map<number, boolean>();

  const scanRingLifecycleOps = (ringBytes: Uint8Array): void => {
    if (ringBytes.byteLength < RING_HEADER_BYTES) return;
    const header = new Uint32Array(ringBytes.buffer, ringBytes.byteOffset, RING_HEADER_WORDS);
    const capacity = header[RingHeaderWord.CAPACITY] ?? 0;
    if (capacity < 2 || (capacity & (capacity - 1)) !== 0) return;
    const slotsByteEnd = RING_HEADER_BYTES + capacity * RING_SLOT_WORDS * 4;
    if (slotsByteEnd > ringBytes.byteLength) return;

    const isShared =
      typeof SharedArrayBuffer !== 'undefined' && ringBytes.buffer instanceof SharedArrayBuffer;
    let readIdx = isShared
      ? Atomics.load(header, RingHeaderWord.READ_IDX)
      : (header[RingHeaderWord.READ_IDX] ?? 0);
    const writeIdx = isShared
      ? Atomics.load(header, RingHeaderWord.WRITE_IDX)
      : (header[RingHeaderWord.WRITE_IDX] ?? 0);
    if (readIdx === writeIdx) return;

    const mask = capacity - 1;
    const slots = new Uint32Array(
      ringBytes.buffer,
      ringBytes.byteOffset + RING_HEADER_BYTES,
      capacity * RING_SLOT_WORDS,
    );
    while (readIdx !== writeIdx) {
      const base = (readIdx & mask) * RING_SLOT_WORDS;
      const opcode = (slots[base] ?? 0) & 0xff;
      const nodeId = slots[base + 1] ?? 0;
      if (nodeId > 0) {
        if (opcode === Opcode.CREATE_NODE || opcode === Opcode.CREATE_DYNAMIC) {
          flushedNodes.add(nodeId);
        } else if (opcode === Opcode.DESTROY_NODE) {
          flushedNodes.delete(nodeId);
          pendingClickable.delete(nodeId);
        }
      }
      readIdx = (readIdx + 1) >>> 0;
    }
  };

  const flushPendingClickable = (): number => {
    if (!runtime.isOpen || pendingClickable.size === 0) return 0;
    let queued = 0;
    for (const [nodeId, clickable] of [...pendingClickable.entries()]) {
      if (!flushedNodes.has(nodeId)) continue;
      pendingClickable.delete(nodeId);
      runtime.producer.setWidgetProp(
        toNodeId(nodeId),
        DesktopWidgetOpcode.VIEW,
        DesktopViewProp.TAP_ENABLED,
        clickable ? 1 : 0,
      );
      queued++;
    }
    return queued > 0 ? runtime.flush() : 0;
  };

  const unsubDesktop = runtime.onEvent((ev: DesktopHostEvent) => {
    switch (ev.type) {
      case 'resize': {
        const w = ev.width ?? runtime.width;
        const h = ev.height ?? runtime.height;
        if (w > 0 && h > 0) {
          for (const fn of [...vpListeners]) fn(w, h);
        }
        return;
      }
      case 'tap':
      case 'hover':
      case 'focus':
      case 'blur': {
        const uiEv: PlatformHostUiEvent = {
          nodeId: ev.nodeId,
          eventName: ev.type,
          ...(ev.x !== undefined ? { x: ev.x } : {}),
          ...(ev.y !== undefined ? { y: ev.y } : {}),
        };
        for (const fn of [...uiListeners]) fn(uiEv);
        return;
      }
      case 'textChange': {
        const text = ev.text ?? '';
        for (const fn of [...valueListeners]) fn(ev.nodeId, 'textChange', text);
        return;
      }
      case 'checkedChange': {
        const val = ev.checked ? 'true' : 'false';
        for (const fn of [...valueListeners]) fn(ev.nodeId, 'checkedChange', val);
        return;
      }
      case 'valueChange': {
        const val = String(ev.value ?? 0);
        for (const fn of [...valueListeners]) fn(ev.nodeId, 'valueChange', val);
        return;
      }
      case 'scroll': {
        const val = `${ev.scrollX ?? 0},${ev.scrollY ?? 0}`;
        for (const fn of [...valueListeners]) fn(ev.nodeId, 'scroll', val);
        return;
      }
      case 'nodeValue': {
        if (ev.eventName) {
          for (const fn of [...valueListeners]) fn(ev.nodeId, ev.eventName, ev.text ?? '');
        }
        return;
      }
      case 'anim:start':
      case 'anim:finish':
      case 'anim:cancel': {
        const animId = ev.animId ?? 0;
        if (animListeners.size > 0) {
          for (const fn of [...animListeners]) fn(ev.type, ev.nodeId, animId);
          return;
        }
        const rawAnimId = String(animId);
        for (const fn of [...valueListeners]) fn(ev.nodeId, ev.type, rawAnimId);
        return;
      }
      default:
        return;
    }
  });

  return {
    platform: runtime.platform,

    flushRing(ringBytes: Uint8Array): number {
      if (!runtime.isOpen) return 0;
      scanRingLifecycleOps(ringBytes);
      const drained = runtime.flushRing(ringBytes);
      const clickableDrained = flushPendingClickable();
      if ((drained > 0 || clickableDrained > 0) && autoRenderOnFlush) {
        runtime.render();
      }
      return drained;
    },

    getBoundingClientRect(nodeId: number): Rect | null {
      return runtime.getNodeRect(nodeId);
    },

    getViewport(): PlatformHostViewport | null {
      if (runtime.width > 0 && runtime.height > 0) {
        return { width: runtime.width, height: runtime.height };
      }
      return null;
    },

    onViewportChange(listener: (width: number, height: number) => void): () => void {
      vpListeners.add(listener);
      return () => {
        vpListeners.delete(listener);
      };
    },

    setNodeClickable(nodeId: number, clickable: boolean): void {
      if (!runtime.isOpen) return;
      const id = nodeId >>> 0;
      if (!flushedNodes.has(id)) {
        pendingClickable.set(id, clickable);
        return;
      }
      pendingClickable.delete(id);
      runtime.producer.setWidgetProp(
        toNodeId(id),
        DesktopWidgetOpcode.VIEW,
        DesktopViewProp.TAP_ENABLED,
        clickable ? 1 : 0,
      );
      runtime.flush();
    },

    onUiEvent(listener: (event: PlatformHostUiEvent) => void): () => void {
      uiListeners.add(listener);
      return () => {
        uiListeners.delete(listener);
      };
    },

    onNodeValueEvent(
      listener: (nodeId: number, eventName: string, rawValue: string) => void,
    ): () => void {
      valueListeners.add(listener);
      return () => {
        valueListeners.delete(listener);
      };
    },

    onAnimationEvent(
      listener: (eventName: string, nodeId: number, rawAnimId: unknown) => void,
    ): () => void {
      animListeners.add(listener);
      return () => {
        animListeners.delete(listener);
      };
    },

    getWireRegistryJson(): string | null {
      return runtime.getWireRegistryJson?.() ?? null;
    },

    syncWireRegistry(): WireRegistryHandshake | null {
      const json = runtime.getWireRegistryJson?.();
      if (typeof json === 'string' && json.length > 0) {
        return syncKernelWireRegistry(json);
      }
      return syncKernelWireRegistry();
    },

    getRegisteredBackendNames(): readonly string[] {
      const engine = runtime.getStats().layoutEngine;
      return engine ? [engine] : ['mason-v2'];
    },

    verifyRenderedTree(): boolean {
      return runtime.isOpen && runtime.getStats().nodeCount > 0;
    },

    capabilities: {
      fragmentHost: false,
      getNativeViewClass(nodeId: number): string | null {
        return runtime.getNativeViewClass?.(nodeId) ?? null;
      },
      getNativeView(nodeId: number): unknown | null {
        return runtime.getNativeViewHandle?.(nodeId) ?? null;
      },
    },

    destroy(): void {
      unsubDesktop();
      uiListeners.clear();
      valueListeners.clear();
      animListeners.clear();
      vpListeners.clear();
      flushedNodes.clear();
      pendingClickable.clear();
      if (ownsRuntime) {
        runtime.close();
      }
    },
  };
}

const DESKTOP_HOST_BRIDGE_SYMBOL = Symbol.for('@ns-experiment/desktop-host-bridge');
const CORE_APPLICATION_HOOK_SYMBOL = Symbol.for('@ns-experiment/core-application-hook');

/** Cross-package desktop host bridge consumed by `@ns-experiment/core` (`Application` & `Dialogs`). */
export interface DesktopHostBridge {
  readonly platform: DesktopHostPlatform;
  readonly runtime: DesktopRuntime;
  getSystemAppearance(): 'light' | 'dark';
  getOrientation(): 'portrait' | 'landscape';
  showDialog(options: DesktopDialogOptions): DesktopDialogResult;
  mountRootView?(rootView: unknown): void;
}

export interface DesktopApplicationTarget {
  setPlatformHost(
    platform: DesktopHostPlatform,
    host:
      | {
          readonly platform: DesktopHostPlatform;
          nativeApp?: unknown;
          foregroundWindow?: unknown;
          orientation?: () => 'portrait' | 'landscape' | 'unknown';
          systemAppearance?: () => 'light' | 'dark';
        }
      | undefined,
  ): void;
  setSystemAppearance(appearance: 'light' | 'dark', notifyListeners?: boolean): void;
  setOrientation(orientation: 'portrait' | 'landscape' | 'unknown', notifyListeners?: boolean): void;
  notifyExit(data?: Record<string, unknown>): void;
  on?(eventName: string, callback: (args: { rootView?: unknown }) => void): void;
  off?(eventName: string, callback?: (args: { rootView?: unknown }) => void): void;
}

export interface RegisterDesktopApplicationHostOptions {
  /** Optional explicit `@ns-experiment/core` `Application` instance (auto-discovered if omitted). */
  readonly application?: DesktopApplicationTarget | undefined;
  /** Optional hook invoked when `Application.run(...)` initializes a root view on desktop. */
  readonly onRootView?: ((rootView: unknown) => void) | undefined;
}

/**
 * Registers a live `DesktopRuntime` (Windows Win32 or Linux GTK4) as the active
 * desktop `Application` + native `Dialogs` host for `@ns-experiment/core` without
 * introducing circular package dependencies.
 *
 * Wires:
 * - `Application.windows` / `Application.linux` / `Application.macos` platform host slot
 * - `Application.systemAppearance()` & `systemAppearanceChanged` on `runtime.setDarkMode(...)`
 * - `Application.orientation()` & `orientationChanged` on window resize
 * - `Application.notifyExit(...)` on window close
 * - `Dialogs.alert()` & `Dialogs.confirm()` -> real OS `MessageBoxW` / `GtkAlertDialog`
 *   (non-blocking when created with `hidden: true`).
 */
export function registerDesktopApplicationHost(
  runtime: DesktopRuntime,
  options: RegisterDesktopApplicationHostOptions = {},
): () => void {
  const g = globalThis as unknown as Record<symbol, unknown>;

  const getAppearance = (): 'light' | 'dark' => (runtime.isDarkMode ? 'dark' : 'light');
  const getOrientation = (): 'portrait' | 'landscape' =>
    runtime.width >= runtime.height ? 'landscape' : 'portrait';

  const bridge: DesktopHostBridge = {
    platform: runtime.platform,
    runtime,
    getSystemAppearance: getAppearance,
    getOrientation,
    showDialog(dialogOpts: DesktopDialogOptions): DesktopDialogResult {
      return runtime.showDialog
        ? runtime.showDialog(dialogOpts)
        : { confirmed: true, nativeShown: false, backend: `${runtime.platform}-fallback` };
    },
    ...(options.onRootView ? { mountRootView: options.onRootView } : {}),
  };

  g[DESKTOP_HOST_BRIDGE_SYMBOL] = bridge;

  const resolveApp = (): DesktopApplicationTarget | null =>
    options.application ??
    ((g[CORE_APPLICATION_HOOK_SYMBOL] as DesktopApplicationTarget | undefined) ?? null);

  let attachedApp: DesktopApplicationTarget | null = null;
  const initRootViewHandler = (args: { rootView?: unknown }): void => {
    if (args.rootView !== undefined) {
      options.onRootView?.(args.rootView);
    }
  };

  const syncIntoApp = (app: DesktopApplicationTarget): void => {
    attachedApp = app;
    app.setPlatformHost(runtime.platform, {
      platform: runtime.platform,
      nativeApp: runtime,
      foregroundWindow: runtime,
      orientation: getOrientation,
      systemAppearance: getAppearance,
    });
    app.setSystemAppearance(getAppearance(), false);
    app.setOrientation(getOrientation(), false);
    if (options.onRootView) {
      app.on?.('initRootView', initRootViewHandler);
    }
  };

  const initialApp = resolveApp();
  if (initialApp) {
    syncIntoApp(initialApp);
  }

  const unsubEvents = runtime.onEvent((ev) => {
    const app = attachedApp ?? resolveApp();
    if (!app) return;
    if (ev.type === 'resize') {
      const w = ev.width ?? runtime.width;
      const h = ev.height ?? runtime.height;
      app.setOrientation(w >= h ? 'landscape' : 'portrait', true);
    } else if (ev.type === 'close') {
      app.notifyExit({ [runtime.platform]: runtime });
    }
  });

  const unsubDark =
    runtime.onDarkModeChange?.((dark) => {
      const app = attachedApp ?? resolveApp();
      if (!app) return;
      app.setSystemAppearance(dark ? 'dark' : 'light', true);
    }) ?? (() => {});

  return () => {
    unsubEvents();
    unsubDark();
    if (attachedApp) {
      if (options.onRootView) {
        attachedApp.off?.('initRootView', initRootViewHandler);
      }
      attachedApp.setPlatformHost(runtime.platform, undefined);
      attachedApp = null;
    }
    if (g[DESKTOP_HOST_BRIDGE_SYMBOL] === bridge) {
      delete g[DESKTOP_HOST_BRIDGE_SYMBOL];
    }
  };
}
