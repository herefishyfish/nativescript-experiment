export {
  DesktopActivityProp,
  DesktopImageProp,
  DesktopInputProp,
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
  createDesktopRuntime,
  isDesktopNativeAddonAvailable,
  loadDesktopNativeAddon,
  resolveDesktopNativeAddonPath,
  type DesktopHostDescriptor,
  type DesktopHostEvent,
  type DesktopHostPlatform,
  type DesktopNativeHostAddon,
  type DesktopNativeHostStatsRaw,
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
