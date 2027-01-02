/**
 * Barrel re-exporting the decomposed `ViewBase` / `View` modules with identical
 * public exports and initialization order to the legacy `view.ts` monolith.
 */

export {
  MEASURE_AT_MOST,
  MEASURE_EXACTLY,
  MEASURE_MODE_MASK,
  MEASURE_MODE_SHIFT,
  MEASURE_UNSPECIFIED,
  MEASURED_HEIGHT_STATE_SHIFT,
  MEASURED_SIZE_MASK,
  MEASURED_STATE_MASK,
  MEASURED_STATE_TOO_SMALL,
  _rootModalViews,
  getMeasureSpecMode,
  getMeasureSpecSize,
  installNativeViewBridge,
  makeMeasureSpec,
  type AlignContentValue,
  type AlignItemsValue,
  type AlignSelfValue,
  type DockValue,
  type EdgeValue,
  type FlexDirectionValue,
  type FlexWrapValue,
  type HorizontalAlignmentValue,
  type JustifyContentValue,
  type LayoutBounds,
  type LengthValue,
  type MountOptions,
  type NativeViewPlaceholder,
  type ShowModalOptions,
  type ShownModallyData,
  type TextAlignmentValue,
  type VerticalAlignmentValue,
  type VisibilityValue,
} from './view-types.js';

export {
  mapAlignItems,
  mapAlignSelf,
  mapFlexDirection,
  mapFlexWrap,
  mapJustifyContent,
  parseDimension,
  parseEdgeShorthand,
  parseMarginEdgeShorthand,
  parseMarginEdgeValue,
  parseSingleEdgeNumber,
  resolveDimensionPx,
  resolveEdgePx,
} from './view-parsers.js';

export {
  ViewPlatformRegistry,
  isViewSabBuiltin,
  markViewSabBuiltin,
  registerViewAndroidSabHooks,
  registerViewCssHooks,
  registerViewMasonCssHooks,
  registerViewStyleHooks,
  registerViewWinUIHooks,
  type ViewAndroidSabHooks,
  type ViewCssRuntimeHooks,
  type ViewMasonCssHooks,
  type ViewPlatformRegistryState,
  type ViewStyleRuntimeHooks,
  type ViewWinUIHooks,
} from './platform-registry.js';
export { ViewBase } from './view-base.js';
export * from './view-box-properties.js';
export * from './view-style-properties.js';
export { View } from './view.js';
export { AndroidHelper, PseudoClassHandler, eachDescendant, getViewById } from './view-helpers.js';
