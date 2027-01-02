export {
  LayoutBackendId,
  getDefaultLayoutBackendId,
  resolveLayoutBackendId,
  setDefaultLayoutBackend,
  type LayoutBackendSpec,
} from '@ns-experiment/kernel';
export { ensureNativeAngularGlobals } from './ensure-runtime.js';
export {
  DEFAULT_TAG_OPCODES,
  getRegisteredElementOpcode,
  getRegisteredElements,
  registerElement,
} from './registry.js';
export {
  LEGACY_TAG_OPCODES,
  LegacyLayoutKind,
  applyLegacyContainerDefaults,
  applyLegacyOrientation,
  convertLegacyGridTracks,
  formatLegacyGridPlacement,
  getLegacyLayoutKind,
} from './legacy.js';
export {
  clearGlobalStyles,
  compileStylesheet,
  getGlobalStylesheets,
  matchElementStyles,
  registerGlobalStyles,
  type CompiledCssRule,
  type CompiledStylesheet,
  type SelectorPart,
  type StyledElementLike,
} from './styles.js';
export {
  INPUT_WIDGET_PROPS,
  MASON_VIEW_STYLE_PROPS,
  NS_HOST_CONTEXT,
  OP_WIDGET_BUTTON,
  OP_WIDGET_INPUT,
  OP_WIDGET_SCROLL,
  OP_WIDGET_SLIDER,
  OP_WIDGET_SWITCH,
  SLIDER_WIDGET_PROPS,
  SWITCH_WIDGET_PROPS,
  createAndroidHostBindings,
  type AndroidRuntimeBridge,
  type HostPlatform,
  type NsHostContext,
  type NsLayoutBenchmarkResult,
  type PlatformHostCapabilities,
  type PlatformHostDriver,
  type PlatformHostUiEvent,
  type PlatformHostViewport,
} from './context.js';
export {
  NsAngularRenderer,
  NsAngularRendererFactory,
  NsNativeSanitizer,
  isNsAngularNode,
  type NsAngularNode,
  type NsAngularRendererOptions,
} from './renderer.js';
export {
  NsPlatformLocation,
  NsRouterLink,
  PageRouterOutlet,
  RouterExtensions,
  provideNativeScriptRouter,
  type NsNavigationExtras,
} from './router.js';
export {
  NS_FORMS_DIRECTIVES,
  NsSliderValueAccessor,
  NsSwitchValueAccessor,
  NsTextFieldValueAccessor,
} from './forms.js';
export { NsHttpBackend, provideNativeScriptHttpClient } from './http.js';
export {
  Dialogs,
  action,
  alert,
  confirm,
  prompt,
  setDialogAdapter,
  type ActionOptions,
  type AlertOptions,
  type ConfirmOptions,
  type DialogAdapter,
  type PromptOptions,
  type PromptResult,
} from '@ns-experiment/core';
export {
  VERIFY_TAG,
  bootstrapApplication,
  bootstrapNsAngular,
  createNsHostContext,
  getActiveNsHostContext,
  runNativeScriptAngularApp,
  type BootstrapNsAngularOptions,
  type CreateNsHostContextOptions,
  type NativeScriptApplicationConfig,
  type NsAngularApplication,
  type RunNativeScriptAngularAppOptions,
} from './runtime.js';
