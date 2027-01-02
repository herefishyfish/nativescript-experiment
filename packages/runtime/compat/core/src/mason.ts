/**
 * Cross-platform modular MasonKit v2 compat barrel.
 *
 * Re-exports the decomposed Mason subsystem under `./mason/` (types, platform
 * globals, DOM geometry, events, double-buffered batch adapter & transports,
 * lifecycle, core & semantic HTML elements, and Angular registration) plus
 * canonical `MASON_BATCH_PROTOCOL v1` and `mason-css` APIs.
 *
 * ZERO `@triniwiz/nativescript-masonkit` dependency.
 */

export {
  MASON_BATCH_HEADER_SIZE,
  MASON_BATCH_MAGIC,
  MASON_BATCH_VERSION,
  MasonBatchAriaProp,
  MasonBatchEncoder,
  MasonBatchEventMask,
  MasonBatchInputProp,
  MasonBatchNodeFlag,
  MasonBatchNodeKind,
  MasonBatchOpcode,
  MasonBatchPseudoState,
  MasonBatchScrollExtra,
  MasonBatchScrollFlag,
  computeMasonPseudoMask,
  decodeMasonBatch,
  mapAriaAttrToBatchProp,
  mapMasonOpcodeToBatchKind,
  translateMasonEventMaskToBatch,
  type DecodedBatchCommand,
  type DecodedMasonBatch,
  type MasonBatchAriaPropValue,
  type MasonBatchInputPropValue,
  type MasonBatchNodeKindValue,
  type MasonBatchOpcodeValue,
  type MasonBatchResult,
} from '@ns-experiment/layout-mason/batch-protocol';

export {
  buildMasonCssBlock,
  clearMasonCssCache,
  flushPendingMasonCssSyncs,
  queueMasonCssSync,
  sanitizeCssDeclValue,
  syncMasonViewCssNow,
  type MasonCssSyncMode,
} from './mason-css.js';

export {
  MASON_OPCODE_TEXTAREA,
  MasonEventMask,
  getCompatViewHooks,
  isPlainObject,
  parseJsonRecord,
  parseJsonSafe,
  registerMasonHtmlHooks,
  type CompatViewHooks,
  type MasonBatchAndroidBridge,
  type MasonBatchFlushCapability,
  type MasonBatchIOSBridge,
  type MasonBatchLinuxBridge,
  type MasonBridgeEventCallback,
  type MasonDebugCapability,
  type MasonEventCapability,
  type MasonFocusCapability,
  type MasonForeignViewCapability,
  type MasonHostAdapter,
  type MasonHostAdapterCapabilities,
  type MasonHostKind,
  type MasonHtmlHooks,
  type MasonInputNativeProps,
  type MasonKeyboardEvent,
  type MasonKeyboardEventPayload,
  type MasonLayoutEvent,
  type MasonMeasurementCapability,
  type MasonPointerCaptureCapability,
  type MasonPointerEvent,
  type MasonPointerEventPayload,
  type MasonRectLike,
  type MasonScrollCapability,
  type MasonScrollEvent,
  type MasonTreeCapability,
  type MasonVisualCapability,
  type MasonWinUIBridge,
} from './mason/types.js';

export {
  MasonDOMRect,
  measureMasonBoundingRect,
  type MasonRectInit,
} from './mason/dom-geometry.js';

export {
  getResolvedWinUIMasonBackendName,
  type RawAndroidBatchBridge,
  type RawIOSBatchBridge,
} from './mason/platform-globals.js';

export {
  dispatchMasonKeyboardEvent,
  dispatchMasonPointerEvent,
} from './mason/events.js';

export {
  MasonBatchFrameQueue,
  createMasonBatchAdapter,
  type MasonExtendedBatchTransport,
  type ResettableMasonHostAdapter,
} from './mason/batch-adapter.js';

export {
  isMasonTransportAvailable,
  registerMasonTransport,
  resolveMasonTransport,
  type MasonTransportFactory,
} from './mason/transport-registry.js';

export {
  captureMasonRootPng,
  dumpMasonTreeJson,
  flushMasonBatchQueue,
  getMasonHostAdapter,
  resetMasonAdapters,
  setMasonHostAdapter,
  simulateMasonEvent,
} from './mason/lifecycle.js';

export {
  MasonContainerBase,
  MasonElementBase,
  MasonImage,
  MasonScroll,
  MasonText,
  MasonView,
  masonImageSrcProperty,
  masonImageStretchProperty,
  masonScrollBarIndicatorVisibleProperty,
  masonScrollOrientationProperty,
  masonTextProperty,
} from './mason/elements.js';

export {
  MasonA,
  MasonB,
  MasonBlockquote,
  MasonBr,
  MasonButton,
  MasonCite,
  MasonCode,
  MasonDd,
  MasonDel,
  MasonDl,
  MasonDt,
  MasonEm,
  MasonFigcaption,
  MasonFigure,
  MasonForm,
  MasonH1,
  MasonH2,
  MasonH3,
  MasonH4,
  MasonH5,
  MasonH6,
  MasonHr,
  MasonI,
  MasonInput,
  MasonIns,
  MasonKbd,
  MasonLabel,
  MasonLi,
  MasonList,
  MasonMark,
  MasonOl,
  MasonP,
  MasonPre,
  MasonS,
  MasonSamp,
  MasonSmall,
  MasonStrong,
  MasonTextArea,
  MasonU,
  MasonUl,
  masonInputEditableProperty,
  masonInputHintProperty,
  masonInputSecureProperty,
  masonInputTextProperty,
  masonTextAreaEditableProperty,
  masonTextAreaHintProperty,
  masonTextAreaRowsProperty,
  masonTextAreaTextProperty,
} from './mason/semantic-elements.js';

export {
  MASON_ELEMENTS,
  masonContainerAngularMeta,
  masonTextAngularMeta,
  registerMasonElements,
  registerMasonExtraElements,
  type AngularRegisterElementFn,
  type AngularTextNodeLike,
  type MasonElementDescriptor,
} from './mason/angular.js';
