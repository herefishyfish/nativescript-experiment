import path from 'node:path';
import { fileURLToPath } from 'node:url';
import {
  createDesktopRuntime,
  isDesktopNativeAddonAvailable,
  loadDesktopNativeAddon,
  mountDesktopCompatRoot,
  resolveDesktopNativeAddonPath,
  type DesktopCompatAppHandle,
  type DesktopCompatMountOptions,
  type DesktopHostDescriptor,
  type DesktopHostEvent,
  type DesktopNativeHostAddon,
  type DesktopNativeHostStatsRaw,
  type DesktopRuntime,
  type DesktopRuntimeStats,
  type DesktopTextMetrics,
  type DesktopWindowOptions,
} from '@ns-experiment/host/desktop';

const __dirname = path.dirname(fileURLToPath(import.meta.url));

/** Platform descriptor configuring the shared `@ns-experiment/host/desktop` layer for Windows. */
export const WINDOWS_DESKTOP_HOST_DESCRIPTOR: DesktopHostDescriptor = {
  platform: 'windows',
  defaultAddonPath: path.resolve(__dirname, '../build/ns_windows_host.node'),
  addonCandidates: [
    path.resolve(__dirname, '../build/ns_windows_host.node'),
    path.resolve(__dirname, '../../build/ns_windows_host.node'),
    path.resolve(process.cwd(), 'packages/hosts/windows/build/ns_windows_host.node'),
  ],
  defaultTitle: 'NativeScript Windows',
  defaultDarkBg: '#1e1e1e',
  defaultLightBg: '#f3f3f3',
  defaultDisplayBackend: 'winui3-xaml',
  buildHint: 'node scripts/build-windows-host.mjs',
  defaultDarkTextColor: 0xf3f4f6ff,
  defaultLightTextColor: 0x111827ff,
  defaultDarkAccentColor: 0x0078d4ff,
  defaultLightAccentColor: 0x0078d4ff,
  defaultActivityAccentColor: 0x60cdffff,
};

// Canonical protocol aliases over shared `@ns-experiment/host/desktop`
export {
  DesktopActivityProp as WindowsActivityProp,
  DesktopGestureMask as WindowsGestureMask,
  DesktopGestureProp as WindowsGestureProp,
  DesktopGestureType as WindowsGestureType,
  DesktopImageProp as WindowsImageProp,
  DesktopInputProp as WindowsInputProp,
  DesktopLayoutOpcode as WindowsLayoutOpcode,
  DesktopProgressProp as WindowsProgressProp,
  DesktopScrollProp as WindowsScrollProp,
  DesktopSliderProp as WindowsSliderProp,
  DesktopStyleProp as WindowsStyleProp,
  DesktopSwipeDirection as WindowsSwipeDirection,
  DesktopSwitchProp as WindowsSwitchProp,
  DesktopTextProp as WindowsTextProp,
  DesktopViewProp as WindowsViewProp,
  DesktopWidgetOpcode as WindowsWidgetOpcode,
  parseDesktopColorRgba as parseWindowsColorRgba,
  parseDesktopDim as parseWindowsDim,
  parseDesktopEdgePx as parseWindowsEdgePx,
} from '@ns-experiment/host/desktop';

// Runtime & compat-mount type aliases
export type NativeHostStatsRaw = DesktopNativeHostStatsRaw;
export type WindowsDesktopRuntime = DesktopRuntime;
export type WindowsHostEvent = DesktopHostEvent;
export type WindowsNativeHostAddon = DesktopNativeHostAddon;
export type WindowsRuntimeStats = DesktopRuntimeStats;
export type WindowsTextMetrics = DesktopTextMetrics;
export type WindowsWindowOptions = DesktopWindowOptions;
export type WindowsCompatAppHandle = DesktopCompatAppHandle;
export type WindowsCompatMountOptions = DesktopCompatMountOptions;

export function resolveWindowsNativeHostAddonPath(explicitPath?: string): string {
  return resolveDesktopNativeAddonPath(WINDOWS_DESKTOP_HOST_DESCRIPTOR, explicitPath);
}

export function isWindowsNativeHostAvailable(addonPath?: string): boolean {
  return isDesktopNativeAddonAvailable(WINDOWS_DESKTOP_HOST_DESCRIPTOR, addonPath);
}

export function loadWindowsNativeHostAddon(addonPath?: string): WindowsNativeHostAddon {
  return loadDesktopNativeAddon(
    resolveWindowsNativeHostAddonPath(addonPath),
    WINDOWS_DESKTOP_HOST_DESCRIPTOR.buildHint,
  );
}

export function createWindowsDesktopRuntime(
  options: WindowsWindowOptions = {},
): WindowsDesktopRuntime {
  return createDesktopRuntime(WINDOWS_DESKTOP_HOST_DESCRIPTOR, options);
}

export function mountWindowsCompatRoot(
  initialRootView: unknown,
  options: WindowsCompatMountOptions = {},
): WindowsCompatAppHandle {
  return mountDesktopCompatRoot(WINDOWS_DESKTOP_HOST_DESCRIPTOR, initialRootView, options);
}

export {
  HOST_CAPABILITIES,
  WINDOWS_DESKTOP_HOST_CAPABILITIES,
  WINDOWS_HOST_CAPABILITIES,
  WINDOWS_MASON_CAPABILITIES,
} from './capabilities.js';
