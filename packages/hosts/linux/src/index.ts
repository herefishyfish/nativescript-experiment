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
export type LinuxNativeHostAddon = DesktopNativeHostAddon;
export type LinuxDesktopRuntime = DesktopRuntime;
export type LinuxCompatMountOptions = DesktopCompatMountOptions;
export type LinuxCompatAppHandle = DesktopCompatAppHandle;

export function resolveLinuxNativeHostAddonPath(explicitPath?: string): string {
  return resolveDesktopNativeAddonPath(LINUX_HOST_DESCRIPTOR, explicitPath);
}

export function isLinuxNativeHostAvailable(addonPath?: string): boolean {
  return isDesktopNativeAddonAvailable(LINUX_HOST_DESCRIPTOR, addonPath);
}

export function loadLinuxNativeHostAddon(addonPath?: string): LinuxNativeHostAddon {
  return loadDesktopNativeAddon(
    resolveLinuxNativeHostAddonPath(addonPath),
    LINUX_HOST_DESCRIPTOR.buildHint,
  );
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
