/**
 * Linux GTK4 root mounting, `__nsMasonLinuxBatch` bootstrap, and
 * `Application.run` / `Application.resetRootView` handlers for `tools/core-dropin`.
 */

import { createRequire } from 'node:module';
import { Application, type ApplicationRunEntry } from '@ns-experiment/core/application';
import { setPlatformInfo } from '@ns-experiment/core/platform';
import { flushPendingMasonCssSyncs } from '@ns-experiment/compat/mason-css';
import { ViewBase } from '@ns-experiment/compat/view';
import type { DropinPlatformDriver } from './driver.js';
import {
  loadAppCssFromBundle,
  normalizeRunEntry,
  resolveNativeContent,
  resolveRootFromEntry,
  teardownReplacedRootView,
} from './entry-resolver.js';
import { isLinuxGtkRuntime } from './runtime-detect.js';

type LinuxEventCallback = (nodeId: number, eventType: string, payloadJson: string) => void;

interface LinuxMasonBatchBridgeLike {
  exec(commands: Uint8Array, strings?: Uint8Array): number;
  getWidget?(nodeId: number): unknown;
  registerForeign?(nodeId: number, widget: unknown): boolean;
  getRect?(nodeId: number): { x: number; y: number; width: number; height: number } | null;
  getScrollOffset?(nodeId: number): { x: number; y: number } | null;
  setPointerCapture?(nodeId: number, pointerId: number): boolean;
  releasePointerCapture?(nodeId: number, pointerId: number): void;
  setEventCallback?(cb: LinuxEventCallback | null): void;
  destroy?(): void;
  isDestroyed?: boolean;
}

interface LinuxRawBatchBindings {
  mason_gtk_init?(): boolean;
  mason_linux_batch_version?(): number;
  mason_linux_batch_new?(): unknown;
  mason_linux_batch_destroy?(ctx: unknown): void;
  mason_linux_batch_exec?(
    ctx: unknown,
    cmds: Uint8Array,
    cmdLen: number,
    strs: Uint8Array,
    strLen: number,
  ): number;
  mason_linux_batch_widget?(ctx: unknown, nodeId: number): unknown;
  mason_linux_batch_register_foreign?(ctx: unknown, nodeId: number, widget: unknown): boolean;
  mason_linux_batch_get_rect?(ctx: unknown, nodeId: number, outXywh4: Float32Array): boolean;
  mason_linux_batch_set_event_callback?(ctx: unknown, cb: LinuxEventCallback | null): void;
  mason_linux_batch_set_pointer_capture?(ctx: unknown, nodeId: number, pointerId: number): boolean;
  mason_linux_batch_release_pointer_capture?(ctx: unknown, nodeId: number, pointerId: number): void;
  mason_linux_batch_get_scroll_offset?(ctx: unknown, nodeId: number, outXy2: Float32Array): boolean;
}

interface LinuxHostAddonLike extends LinuxRawBatchBindings {
  createMasonBatchBridge?(libPath?: string): LinuxMasonBatchBridgeLike | null | undefined;
  loadMasonBatch?(libPath?: string): LinuxMasonBatchBridgeLike | null | undefined;
  masonBatch?: LinuxMasonBatchBridgeLike;
  mountRoot?(widget: unknown): void;
}

interface NodeProcessLike {
  platform?: string;
  cwd?: () => string;
  env?: Record<string, string | undefined>;
  getBuiltinModule?: (id: string) => unknown;
}

interface LinuxHostGlobals extends LinuxRawBatchBindings {
  __nsLinuxMountRoot?: (widget: unknown) => void;
  __nsMasonLinuxBatch?: LinuxMasonBatchBridgeLike;
  MasonLinuxBatchBridge?: LinuxMasonBatchBridgeLike;
  __nsLinuxHostAddon?: LinuxHostAddonLike;
  require?: (id: string) => unknown;
  process?: NodeProcessLike;
}

const EMPTY_BYTES = new Uint8Array(0);
let linuxBatchInitAttempted = false;

function getLinuxGlobals(): LinuxHostGlobals {
  return globalThis as LinuxHostGlobals;
}

function wrapRawLinuxBatchBindings(raw: LinuxRawBatchBindings): LinuxMasonBatchBridgeLike | null {
  if (
    typeof raw.mason_linux_batch_new !== 'function' ||
    typeof raw.mason_linux_batch_exec !== 'function'
  ) {
    return null;
  }
  raw.mason_gtk_init?.();
  if (typeof raw.mason_linux_batch_version === 'function' && raw.mason_linux_batch_version() !== 1) {
    return null;
  }
  let ctx: unknown = raw.mason_linux_batch_new();
  if (ctx == null) {
    return null;
  }
  const rectScratch = new Float32Array(4);
  const scrollScratch = new Float32Array(2);
  const bridge: LinuxMasonBatchBridgeLike = {
    get isDestroyed(): boolean {
      return ctx == null;
    },
    exec(commands: Uint8Array, strings: Uint8Array = EMPTY_BYTES): number {
      if (ctx == null) return -1;
      return raw.mason_linux_batch_exec!(
        ctx,
        commands,
        commands.byteLength,
        strings,
        strings.byteLength,
      );
    },
    getWidget(nodeId: number): unknown {
      return ctx == null ? null : raw.mason_linux_batch_widget?.(ctx, nodeId >>> 0) ?? null;
    },
    registerForeign(nodeId: number, widget: unknown): boolean {
      if (ctx == null || typeof raw.mason_linux_batch_register_foreign !== 'function') {
        return false;
      }
      return Boolean(raw.mason_linux_batch_register_foreign(ctx, nodeId >>> 0, widget));
    },
    getRect(nodeId: number) {
      if (ctx == null || typeof raw.mason_linux_batch_get_rect !== 'function') {
        return null;
      }
      if (!raw.mason_linux_batch_get_rect(ctx, nodeId >>> 0, rectScratch)) {
        return null;
      }
      return {
        x: rectScratch[0]!,
        y: rectScratch[1]!,
        width: rectScratch[2]!,
        height: rectScratch[3]!,
      };
    },
    getScrollOffset(nodeId: number) {
      if (ctx == null || typeof raw.mason_linux_batch_get_scroll_offset !== 'function') {
        return null;
      }
      if (!raw.mason_linux_batch_get_scroll_offset(ctx, nodeId >>> 0, scrollScratch)) {
        return null;
      }
      return {
        x: scrollScratch[0]!,
        y: scrollScratch[1]!,
      };
    },
    setPointerCapture(nodeId: number, pointerId: number): boolean {
      if (ctx == null || typeof raw.mason_linux_batch_set_pointer_capture !== 'function') {
        return false;
      }
      return Boolean(raw.mason_linux_batch_set_pointer_capture(ctx, nodeId >>> 0, pointerId | 0));
    },
    releasePointerCapture(nodeId: number, pointerId: number): void {
      if (ctx == null) return;
      raw.mason_linux_batch_release_pointer_capture?.(ctx, nodeId >>> 0, pointerId | 0);
    },
    setEventCallback(cb: LinuxEventCallback | null): void {
      if (ctx == null) return;
      raw.mason_linux_batch_set_event_callback?.(ctx, cb);
    },
    destroy(): void {
      if (ctx != null) {
        const handle = ctx;
        ctx = null;
        raw.mason_linux_batch_set_event_callback?.(handle, null);
        raw.mason_linux_batch_destroy?.(handle);
      }
    },
  };
  return bridge;
}

function resolveNodeRequire(g: LinuxHostGlobals): ((id: string) => unknown) | null {
  try {
    const getBuiltin = g.process?.getBuiltinModule;
    if (typeof getBuiltin === 'function') {
      const mod = getBuiltin('node:module') as {
        createRequire?: (url: string) => (id: string) => unknown;
      } | undefined;
      if (typeof mod?.createRequire === 'function') {
        return mod.createRequire(import.meta.url);
      }
    }
  } catch {
    // Fall through to global require / ESM createRequire.
  }
  if (typeof g.require === 'function') {
    return g.require;
  }
  try {
    return createRequire(import.meta.url);
  } catch {
    return null;
  }
}

function tryLoadLinuxHostAddon(): {
  addon: LinuxHostAddonLike | null;
  libPath: string | undefined;
} {
  const g = getLinuxGlobals();
  if (g.process?.platform !== 'linux') {
    return { addon: null, libPath: undefined };
  }
  try {
    const req = resolveNodeRequire(g);
    if (!req) {
      return { addon: null, libPath: undefined };
    }
    const fs = req('node:fs') as { existsSync(p: string): boolean };
    const pathMod = req('node:path') as {
      dirname(p: string): string;
      resolve(...parts: string[]): string;
    };
    const urlMod = req('node:url') as { fileURLToPath(u: string): string };
    const baseDir = pathMod.dirname(urlMod.fileURLToPath(import.meta.url));
    const cwd = typeof g.process.cwd === 'function' ? g.process.cwd() : baseDir;
    const env = g.process.env ?? {};

    const libCandidates = [
      env['NS_MASON_LINUX_LIB'],
      pathMod.resolve(baseDir, 'platforms/linux/lib/x64/libmasonkit.so'),
      pathMod.resolve(baseDir, '../platforms/linux/lib/x64/libmasonkit.so'),
      pathMod.resolve(cwd, 'node_modules/@nativescript/core/platforms/linux/lib/x64/libmasonkit.so'),
      pathMod.resolve(cwd, 'packages/layout/mason/linux/platforms/linux/lib/x64/libmasonkit.so'),
    ].filter((p): p is string => typeof p === 'string' && p.length > 0);
    const libPath = libCandidates.find((p) => fs.existsSync(p));

    const addonCandidates = [
      env['NS_LINUX_HOST_ADDON'],
      pathMod.resolve(baseDir, 'platforms/linux/lib/x64/ns_linux_host.node'),
      pathMod.resolve(baseDir, '../platforms/linux/lib/x64/ns_linux_host.node'),
      pathMod.resolve(cwd, 'node_modules/@nativescript/core/platforms/linux/lib/x64/ns_linux_host.node'),
      pathMod.resolve(cwd, 'packages/hosts/linux/build/ns_linux_host.node'),
    ].filter((p): p is string => typeof p === 'string' && p.length > 0);
    const addonPath = addonCandidates.find((p) => fs.existsSync(p));
    const addon = addonPath ? (req(addonPath) as LinuxHostAddonLike) : null;
    return { addon, libPath };
  } catch {
    return { addon: null, libPath: undefined };
  }
}

/**
 * Ensures `globalThis.__nsMasonLinuxBatch` is initialized when raw `mason_linux_batch_*`
 * symbols or staged `ns_linux_host.node` + `libmasonkit.so` binaries are available.
 */
export function initLinuxMasonBatchBridge(): LinuxMasonBatchBridgeLike | null {
  const g = getLinuxGlobals();
  const existing = g.__nsMasonLinuxBatch ?? g.MasonLinuxBatchBridge;
  if (existing && typeof existing.exec === 'function' && existing.isDestroyed !== true) {
    if (!g.__nsMasonLinuxBatch) {
      g.__nsMasonLinuxBatch = existing;
    }
    return existing;
  }

  const fromGlobalSymbols = wrapRawLinuxBatchBindings(g);
  if (fromGlobalSymbols) {
    g.__nsMasonLinuxBatch = fromGlobalSymbols;
    return fromGlobalSymbols;
  }

  if (linuxBatchInitAttempted) {
    return null;
  }
  linuxBatchInitAttempted = true;

  const { addon, libPath } = tryLoadLinuxHostAddon();
  if (!addon) {
    return null;
  }
  g.__nsLinuxHostAddon = addon;
  if (!g.__nsLinuxMountRoot && typeof addon.mountRoot === 'function') {
    g.__nsLinuxMountRoot = (widget: unknown) => addon.mountRoot?.(widget);
  }

  const bridged =
    addon.createMasonBatchBridge?.(libPath) ??
    addon.loadMasonBatch?.(libPath) ??
    (addon.masonBatch && typeof addon.masonBatch.exec === 'function' ? addon.masonBatch : null) ??
    wrapRawLinuxBatchBindings(addon);

  if (bridged && typeof bridged.exec === 'function' && bridged.isDestroyed !== true) {
    g.__nsMasonLinuxBatch = bridged;
    return bridged;
  }
  return null;
}

export { isLinuxGtkRuntime };

export function mountLinuxGtkRootView(rootView: unknown): void {
  initLinuxMasonBatchBridge();
  if (rootView == null || !isLinuxGtkRuntime()) {
    return;
  }
  teardownReplacedRootView(Application.getRootView(), rootView);

  Application.setRootView(rootView);
  loadAppCssFromBundle();
  Application.loadAppCss();

  if (rootView instanceof ViewBase) {
    if (!rootView._isAddedToNativeVisualTree) {
      rootView._setupAsRootView();
    }
    flushPendingMasonCssSyncs();
    const nativeWidget = resolveNativeContent(rootView);
    const mountRoot = getLinuxGlobals().__nsLinuxMountRoot;
    if (nativeWidget != null && typeof mountRoot === 'function') {
      mountRoot(nativeWidget);
    }
  }

  Application.initRootView(rootView);
  if (rootView instanceof ViewBase && !rootView.isLoaded) {
    rootView.callLoaded();
  }
  if (!Application.hasDisplayed()) {
    Application.notify({
      eventName: Application.displayedEvent,
      object: Application,
    });
  }
}

export function runLinuxApplication(normalized: ApplicationRunEntry): void {
  initLinuxMasonBatchBridge();
  setPlatformInfo({
    device: {
      os: 'Linux',
      deviceType: 'Desktop',
    },
  });
  Application.setMainEntry(normalized);
  Application._markLaunched();
  const launchArgs: {
    eventName: string;
    object: unknown;
    root?: unknown;
  } = {
    eventName: Application.launchEvent,
    object: Application,
    ...(normalized.root !== undefined ? { root: normalized.root } : {}),
  };
  Application.notify(launchArgs);

  const rootView = resolveRootFromEntry(normalized, launchArgs.root);
  if (rootView != null) {
    mountLinuxGtkRootView(rootView);
  }
}

export function resetLinuxRootView(entry?: string | ApplicationRunEntry): unknown {
  const normalized = normalizeRunEntry(entry, Application.getMainEntry());
  if (entry !== undefined) {
    Application.setMainEntry(normalized);
  }
  const nextRoot = resolveRootFromEntry(normalized);
  if (nextRoot != null) {
    mountLinuxGtkRootView(nextRoot);
  }
  return Application.getRootView();
}

export const linuxPlatformDriver: DropinPlatformDriver = {
  id: 'linux',
  isActive: isLinuxGtkRuntime,
  init(): void {
    initLinuxMasonBatchBridge();
  },
  run: runLinuxApplication,
  resetRootView: resetLinuxRootView,
};
