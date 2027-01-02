export {
  LayoutBackendId,
  getDefaultLayoutBackendId,
  resolveLayoutBackendId,
  setDefaultLayoutBackend,
  type LayoutBackendSpec,
} from '@ns-experiment/kernel';
export {
  INPUT_WIDGET_PROPS,
  MASON_VIEW_STYLE_PROPS,
  OP_WIDGET_ANIMATIONS,
  OP_WIDGET_BUTTON,
  OP_WIDGET_CANVAS,
  OP_WIDGET_DYNAMIC,
  OP_WIDGET_GESTURES,
  OP_WIDGET_INPUT,
  OP_WIDGET_LIST,
  OP_WIDGET_NAVIGATION,
  OP_WIDGET_SCROLL,
  OP_WIDGET_SLIDER,
  OP_WIDGET_SWITCH,
  SLIDER_WIDGET_PROPS,
  SWITCH_WIDGET_PROPS,
  WIDGET_PROPS,
  createAndroidHostBindings,
  type AndroidRuntimeBridge,
} from './constants.js';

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
  Observable,
  ObservableArray,
  fromObject,
  isObservable,
  isObservableArray,
  type ArrayChangeAction,
  type ChangedData,
  type EventData,
  type EventListener,
  type PropertyChangeData,
} from './observable.js';

export {
  XmlParseError,
  decodeXmlEntities,
  parseXml,
  type XmlAstNode,
  type XmlElementNode,
  type XmlSourcePos,
  type XmlTextNode,
} from './parser.js';

export {
  assignBindingPath,
  evaluateBindingExpression,
  evaluateBindingSpec,
  isCallLikeExpression,
  parseBindingAttribute,
  type BindingEvalScope,
  type BindingSpec,
  type InterpolationPart,
  type XmlAncestorScope,
  type XmlConverter,
} from './bindings.js';

export {
  clearGlobalStyles,
  compileStylesheet,
  getGlobalStylesheets,
  matchElementStyles,
  parseInlineStyle,
  registerGlobalStyles,
  resolveCssVars,
  type CompiledCssRule,
  type CompiledStylesheet,
  type SelectorPart,
  type StyledElementLike,
} from './styles.js';

export {
  DEFAULT_TAG_OPCODES,
  clearXmlModules,
  getCompiledModuleAssets,
  getRegisteredElementOpcode,
  getRegisteredElements,
  hasXmlModule,
  normalizeXmlModuleName,
  registerElement,
  registerXmlModule,
  registerXmlModules,
  resolveCustomComponentModule,
  resolveRelativeXmlModuleName,
  resolveXmlModule,
  type XmlCodeBehindExports,
  type XmlModuleEntry,
} from './registry.js';

export {
  NsXmlElement,
  NsXmlRenderer,
  type MountXmlOptions,
  type MountedXmlTree,
  type NsXmlEventData,
  type NsXmlEventListener,
  type NsXmlFrameLike,
  type NsXmlPageLike,
  type NsXmlRendererConfig,
} from './renderer.js';

export {
  NsXmlFrame,
  NsXmlPage,
  type NsXmlFrameOptions,
  type XmlBackstackEntry,
  type XmlHostController,
  type XmlNavigatedData,
  type XmlNavigationEntry,
} from './navigation.js';

export {
  VERIFY_TAG,
  createNsXmlHostContext,
  getActiveNsXmlHostContext,
  runNativeScriptXmlApp,
  runXmlApp,
  type CreateNsXmlHostContextOptions,
  type HostPlatform,
  type NsLayoutBenchmarkResult,
  type NsXmlAppEntry,
  type NsXmlHostContext,
  type PlatformHostCapabilities,
  type PlatformHostDriver,
  type PlatformHostUiEvent,
  type PlatformHostViewport,
  type RunNativeScriptXmlAppOptions,
} from './runtime.js';

export {
  Dialogs,
  action,
  alert,
  confirm,
  login,
  prompt,
  setDialogAdapter,
  type ActionOptions,
  type AlertOptions,
  type CancelableOptions,
  type CapitalizationType,
  type ConfirmOptions,
  type DialogAdapter,
  type DialogOptions,
  type InputType,
  type LoginOptions,
  type LoginResult,
  type PromptOptions,
  type PromptResult,
} from '@ns-experiment/core';
