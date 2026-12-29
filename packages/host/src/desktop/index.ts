export {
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
  parseDesktopColorRgba,
  parseDesktopDim,
  parseDesktopEdgePx,
} from './protocol.js';

export {
  createDesktopPlatformDriver,
  createDesktopRuntime,
  isDesktopNativeAddonAvailable,
  loadDesktopNativeAddon,
  resolveDesktopNativeAddonPath,
  type DesktopHostDescriptor,
  type DesktopHostEvent,
  type DesktopHostPlatform,
  type DesktopNativeHostAddon,
  type DesktopNativeHostStatsRaw,
  type DesktopPlatformDriverOptions,
  type DesktopRuntime,
  type DesktopRuntimeStats,
  type DesktopTextMetrics,
  type DesktopWindowOptions,
} from './runtime.js';

export {
  mountDesktopCompatRoot,
  type DesktopCompatAppHandle,
  type DesktopCompatMountOptions,
} from './compat-mount.js';
