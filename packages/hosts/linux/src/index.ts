import { existsSync } from 'node:fs';
import { createRequire } from 'node:module';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import {
  DesktopActivityProp,
  DesktopImageProp,
  DesktopInputProp,
  DesktopLayoutOpcode,
  DesktopProgressProp,
  DesktopScrollProp,
  DesktopSliderProp,
  DesktopStyleProp,
  DesktopSwitchProp,
  DesktopTextProp,
  DesktopViewProp,
  DesktopWidgetOpcode,
  createDesktopPlatformDriver,
  createDesktopRuntime,
  isDesktopNativeAddonAvailable,
  loadDesktopNativeAddon,
  mountDesktopCompatRoot,
  parseDesktopColorRgba,
  parseDesktopDim,
  parseDesktopEdgePx,
  resolveDesktopNativeAddonPath,
  type DesktopCompatAppHandle,
  type DesktopCompatMountOptions,
  type DesktopHostDescriptor,
  type DesktopHostEvent,
  type DesktopNativeHostAddon,
  type DesktopNativeHostStatsRaw,
  type DesktopPlatformDriverOptions,
  type DesktopRuntime,
  type DesktopRuntimeStats,
  type DesktopTextMetrics,
  type DesktopWindowOptions,
} from '@ns-experiment/host/desktop';
import type { PlatformHostDriver } from '@ns-experiment/host';

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const nodeRequire = createRequire(import.meta.url);

/** Linux GTK4 native platform-view desktop host descriptor for `@ns-experiment/host/desktop`. */
export const LINUX_HOST_DESCRIPTOR: DesktopHostDescriptor = {
  platform: 'linux',
  defaultAddonPath: path.resolve(__dirname, '../build/ns_linux_host.node'),
  addonCandidates: [
    path.resolve(__dirname, '../../build/ns_linux_host.node'),
    path.resolve(process.cwd(), 'packages/hosts/linux/build/ns_linux_host.node'),
  ],
  defaultTitle: 'NativeScript Linux',
  defaultDarkBg: '#1e1e24',
  defaultLightBg: '#fafafa',
  defaultDisplayBackend: 'offscreen',
  buildHint: 'node scripts/build-linux-host.mjs',
  defaultDarkTextColor: 0xf3f4f6ff,
  defaultLightTextColor: 0x1e1e24ff,
  defaultDarkAccentColor: 0x3584e4ff,
  defaultLightAccentColor: 0x1c71d8ff,
  defaultActivityAccentColor: 0x3584e4ff,
};

// Backwards-compatible protocol aliases over `@ns-experiment/host/desktop`
export {
  DesktopActivityProp as LinuxActivityProp,
  DesktopImageProp as LinuxImageProp,
  DesktopInputProp as LinuxInputProp,
  DesktopLayoutOpcode as LinuxLayoutOpcode,
  DesktopProgressProp as LinuxProgressProp,
  DesktopScrollProp as LinuxScrollProp,
  DesktopSliderProp as LinuxSliderProp,
  DesktopStyleProp as LinuxStyleProp,
  DesktopSwitchProp as LinuxSwitchProp,
  DesktopTextProp as LinuxTextProp,
  DesktopViewProp as LinuxViewProp,
  DesktopWidgetOpcode as LinuxWidgetOpcode,
  parseDesktopColorRgba as parseLinuxColorRgba,
  parseDesktopDim as parseLinuxDim,
  parseDesktopEdgePx as parseLinuxEdgePx,
};

// Backwards-compatible runtime & compat-mount type aliases
export type LinuxHostEvent = DesktopHostEvent;
export type LinuxWindowOptions = DesktopWindowOptions;
export type LinuxRuntimeStats = DesktopRuntimeStats;
export type LinuxTextMetrics = DesktopTextMetrics;
export type LinuxNativeHostStatsRaw = DesktopNativeHostStatsRaw;
export type LinuxNativeHostAddon = DesktopNativeHostAddon & {
  loadMasonLinuxBatch?: (
    libPathOrOptions?: string | LoadMasonLinuxBatchOptions,
  ) => MasonLinuxBatchNativeHandle;
  installMasonLinuxBatchGlobal?: (
    options?: InstallMasonLinuxBatchOptions,
  ) => MasonLinuxBatchNativeHandle;
};
export type LinuxDesktopRuntime = DesktopRuntime;
export type LinuxCompatMountOptions = DesktopCompatMountOptions;
export type LinuxCompatAppHandle = DesktopCompatAppHandle;

export interface MasonLinuxBatchNativeHandle {
  readonly protocolVersion: number;
  readonly libraryPath: string;
  readonly gtkInitialized: boolean;
  readonly hasEventCallback: boolean;
  readonly hasPointerCapture: boolean;
  readonly hasScrollOffset: boolean;
  readonly isDestroyed: boolean;
  exec(commands: Uint8Array, strings?: Uint8Array): number;
  getWidget(nodeId: number): unknown;
  registerForeign(nodeId: number, widget: unknown): boolean;
  getRect(nodeId: number): { x: number; y: number; width: number; height: number } | null;
  setEventCallback(
    cb: ((nodeId: number, eventType: string, payloadJson: string) => void) | null,
  ): void;
  setPointerCapture(nodeId: number, pointerId: number): boolean;
  releasePointerCapture(nodeId: number, pointerId: number): void;
  getScrollOffset(nodeId: number): { x: number; y: number } | null;
  destroy(): void;
  gtkInit(): boolean;
  getPreflight(): boolean;
  setPreflight(enabled: boolean): void;
  registerFonts(directory: string): boolean;
  fontsChanged(): void;
  setAppFolder(appFolder: string): void;
  setUrlLoader(cb: ((url: string) => void) | null): void;
  textureLoaded(url: string, bytes: Uint8Array): void;
}

export interface LoadMasonLinuxBatchOptions {
  libPath?: string;
  addonPath?: string;
  initGtk?: boolean;
}

export interface InstallMasonLinuxBatchOptions extends LoadMasonLinuxBatchOptions {
  appFolder?: string;
  fontsDir?: string;
  preflight?: boolean;
}

interface RawMasonBatchAddon {
  loadMasonLinuxBatch(libPath?: string, initGtk?: boolean): MasonLinuxBatchNativeHandle;
}

export function resolveLinuxNativeHostAddonPath(explicitPath?: string): string {
  return resolveDesktopNativeAddonPath(LINUX_HOST_DESCRIPTOR, explicitPath);
}

export function isLinuxNativeHostAvailable(addonPath?: string): boolean {
  return isDesktopNativeAddonAvailable(LINUX_HOST_DESCRIPTOR, addonPath);
}

export function loadLinuxNativeHostAddon(addonPath?: string): LinuxNativeHostAddon {
  const addon = loadDesktopNativeAddon(
    resolveLinuxNativeHostAddonPath(addonPath),
    LINUX_HOST_DESCRIPTOR.buildHint,
  ) as LinuxNativeHostAddon;
  if (typeof addon.loadMasonLinuxBatch !== 'function') {
    Object.defineProperty(addon, 'loadMasonLinuxBatch', {
      value: (libPathOrOptions?: string | LoadMasonLinuxBatchOptions) =>
        loadMasonLinuxBatch(libPathOrOptions),
      configurable: true,
      enumerable: false,
    });
  }
  if (typeof addon.installMasonLinuxBatchGlobal !== 'function') {
    Object.defineProperty(addon, 'installMasonLinuxBatchGlobal', {
      value: (options?: InstallMasonLinuxBatchOptions) => installMasonLinuxBatchGlobal(options),
      configurable: true,
      enumerable: false,
    });
  }
  return addon;
}

/** Resolves the companion `ns_mason_linux_batch.node` dlopen N-API addon path. */
export function resolveMasonLinuxBatchAddonPath(explicitPath?: string): string {
  if (explicitPath) return path.resolve(explicitPath);
  const candidates = [
    path.resolve(__dirname, '../build/ns_mason_linux_batch.node'),
    path.resolve(__dirname, '../../build/ns_mason_linux_batch.node'),
    path.resolve(process.cwd(), 'packages/hosts/linux/build/ns_mason_linux_batch.node'),
  ];
  for (const c of candidates) {
    if (existsSync(c)) return c;
  }
  return candidates[0]!;
}

/** Resolves modular `libmasonkit.so` via explicit path, `NS_MASON_LINUX_LIB`, or workspace path. */
export function resolveMasonLinuxLibPath(explicitPath?: string): string {
  if (explicitPath) return path.resolve(explicitPath);
  if (process.env.NS_MASON_LINUX_LIB) return path.resolve(process.env.NS_MASON_LINUX_LIB);
  const candidates = [
    path.resolve(__dirname, '../../../layout/mason/linux/platforms/linux/lib/x64/libmasonkit.so'),
    path.resolve(__dirname, '../../../../layout/mason/linux/platforms/linux/lib/x64/libmasonkit.so'),
    path.resolve(process.cwd(), 'packages/layout/mason/linux/platforms/linux/lib/x64/libmasonkit.so'),
  ];
  for (const c of candidates) {
    if (existsSync(c)) return c;
  }
  return candidates[0]!;
}

export function isMasonLinuxBatchAvailable(addonPath?: string, libPath?: string): boolean {
  if (process.platform !== 'linux') return false;
  return (
    existsSync(resolveMasonLinuxBatchAddonPath(addonPath)) &&
    existsSync(resolveMasonLinuxLibPath(libPath))
  );
}

/**
 * Opens modular `libmasonkit.so` via the native `ns_mason_linux_batch.node` `dlopen` N-API
 * bridge and returns a live `MASON_BATCH_PROTOCOL v1` handle.
 */
export function loadMasonLinuxBatch(
  libPathOrOptions: string | LoadMasonLinuxBatchOptions = {},
): MasonLinuxBatchNativeHandle {
  const options: LoadMasonLinuxBatchOptions =
    typeof libPathOrOptions === 'string' ? { libPath: libPathOrOptions } : libPathOrOptions;
  if (process.platform !== 'linux') {
    throw new Error(`loadMasonLinuxBatch requires Linux (current: ${process.platform})`);
  }
  const addonPath = resolveMasonLinuxBatchAddonPath(options.addonPath);
  if (!existsSync(addonPath)) {
    throw new Error(
      `Missing ${addonPath}. Build it via: ${LINUX_HOST_DESCRIPTOR.buildHint}`,
    );
  }
  const libPath = resolveMasonLinuxLibPath(options.libPath);
  const addon = nodeRequire(addonPath) as RawMasonBatchAddon;
  return addon.loadMasonLinuxBatch(libPath, options.initGtk ?? true);
}

/**
 * Loads `libmasonkit.so`, optionally applies preflight/appFolder/fonts config, and binds the
 * bridge onto `globalThis.__nsMasonLinuxBatch` so `@ns-experiment/compat-core` runs modular
 * MasonKit `MBAT` v1 natively on Linux.
 */
export function installMasonLinuxBatchGlobal(
  options: InstallMasonLinuxBatchOptions = {},
): MasonLinuxBatchNativeHandle {
  const handle = loadMasonLinuxBatch(options);
  if (typeof options.preflight === 'boolean') {
    handle.setPreflight(options.preflight);
  }
  if (options.appFolder) {
    handle.setAppFolder(options.appFolder);
  }
  if (options.fontsDir) {
    handle.registerFonts(options.fontsDir);
    handle.fontsChanged();
  }
  (globalThis as { __nsMasonLinuxBatch?: MasonLinuxBatchNativeHandle }).__nsMasonLinuxBatch =
    handle;
  return handle;
}

export function createLinuxDesktopRuntime(options?: LinuxWindowOptions): LinuxDesktopRuntime {
  return createDesktopRuntime(LINUX_HOST_DESCRIPTOR, options);
}

export function createLinuxPlatformDriver(
  runtimeOrOptions?: LinuxDesktopRuntime | LinuxWindowOptions,
  driverOptions?: DesktopPlatformDriverOptions,
): PlatformHostDriver {
  const isRuntime =
    runtimeOrOptions != null &&
    typeof runtimeOrOptions === 'object' &&
    'flushRing' in runtimeOrOptions &&
    typeof (runtimeOrOptions as LinuxDesktopRuntime).flushRing === 'function';
  const runtime = isRuntime
    ? (runtimeOrOptions as LinuxDesktopRuntime)
    : createLinuxDesktopRuntime(runtimeOrOptions as LinuxWindowOptions | undefined);
  return createDesktopPlatformDriver(runtime, {
    ownsRuntime: !isRuntime,
    ...driverOptions,
  });
}

export function mountLinuxCompatRoot(
  initialRootView: unknown,
  options?: LinuxCompatMountOptions,
): LinuxCompatAppHandle {
  return mountDesktopCompatRoot(LINUX_HOST_DESCRIPTOR, initialRootView, options);
}

export {
  HOST_CAPABILITIES,
  LINUX_DESKTOP_HOST_CAPABILITIES,
  LINUX_HOST_CAPABILITIES,
  LINUX_MASON_CAPABILITIES,
} from './capabilities.js';
