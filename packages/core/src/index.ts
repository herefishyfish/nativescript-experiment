export {
  Application,
  ApplicationManager,
  type ApplicationEventCallback,
  type ApplicationEventData,
  type ApplicationRunEntry,
  type DeviceOrientation,
  type LaunchEventData,
  type OrientationChangedEventData,
  type PlatformHostKey,
  type PlatformHostSlot,
  type SystemAppearance,
  type SystemAppearanceChangedEventData,
  type UnhandledErrorEventData,
} from './application/index.js';

export {
  Color,
  knownColors,
  type IColor,
} from './color/index.js';

export {
  Device,
  DeviceType,
  Screen,
  isAndroid,
  isApple,
  isDesktop,
  isIOS,
  isLinux,
  isMacOS,
  isMobile,
  isWindows,
  platformNames,
  resetPlatformInfo,
  setPlatformInfo,
  type DeviceInfo,
  type DeviceTypeName,
  type PlatformInfoInput,
  type PlatformName,
  type ScreenMetrics,
} from './platform/index.js';

export {
  ConsoleTraceWriter,
  DefaultTraceErrorHandler,
  Trace,
  TraceMessageType,
  type TraceErrorHandler,
  type TraceEventListener,
  type TraceWriter,
} from './trace/index.js';

export {
  FILE_PREFIX,
  FONT_PREFIX,
  GC,
  RESOURCE_PREFIX,
  SYSTEM_PREFIX,
  Utils,
  clearInterval,
  clearTimeout,
  convertString,
  debounce,
  dispatchToMainThread,
  dispatchToUIThread,
  escapeRegexSymbols,
  executeOnMainThread,
  executeOnUIThread,
  isBoolean,
  isDataURI,
  isDefined,
  isFileOrResourcePath,
  isFunction,
  isMainThread,
  isNullOrUndefined,
  isNumber,
  isObject,
  isString,
  isUndefined,
  layout,
  mainThreadify,
  openUrl,
  releaseNativeObject,
  setInterval,
  setMainThreadHooks,
  setOpenUrlHandler,
  setTimeout,
  throttle,
  type DebouncedFunction,
  type MainThreadChecker,
  type MainThreadDispatcher,
  type OpenUrlHandler,
  type ThrottledFunction,
} from './utils/index.js';

export {
  File,
  FileSystemEntity,
  Folder,
  createMemoryFileSystemBackend,
  getFileSystemBackend,
  knownFolders,
  path,
  resetFileSystem,
  setFileSystemBackend,
  type FileSystemBackend,
} from './file-system/index.js';

export {
  Connectivity,
  connectionType,
  getConnectionType,
  getConnectivityProvider,
  resetConnectivity,
  setConnectionType,
  setConnectivityProvider,
  startMonitoring,
  stopMonitoring,
  type ConnectionTypeChangedCallback,
  type ConnectionTypeValue,
  type ConnectivityProvider,
} from './connectivity/index.js';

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
} from './dialogs.js';

export {
  ApplicationSettings,
  clear,
  flush,
  getAllKeys,
  getBoolean,
  getNumber,
  getString,
  hasKey,
  remove,
  resetApplicationSettings,
  setBoolean,
  setNumber,
  setSharedPreferences,
  setString,
  type AndroidSharedPreferences,
  type AndroidSharedPreferencesEditor,
} from './application-settings.js';

export {
  ImageSource,
  decodeBase64,
  encodeBase64,
  fromAsset,
  fromBase64,
  fromData,
  fromFile,
  fromFileOrResource,
  fromFontIconCode,
  fromNativeSource,
  fromResource,
  fromUrl,
  getScaledDimensions,
  parseImageDimensions,
  resolveImageFilePath,
  type AndroidBitmapLike,
  type DetectedImageFormat,
  type ImageAssetLike,
  type ImageDimensions,
  type ImageFormat,
  type ResizeOptions,
  type iosSymbolScaleType,
} from './image-source.js';

export {
  ImageAsset,
  ImageAssetBase,
  getAspectSafeDimensions,
  getRequestedImageSize,
  type ImageAssetOptions,
} from './image-asset.js';

export {
  Cache,
  Cache as ImageCache,
  type CacheEventData,
  type DownloadError,
  type DownloadRequest,
  type DownloadedData,
} from './image-cache.js';

export {
  Http,
  HttpResponseEncoding,
  addHeader,
  getBinary,
  getFile,
  getFilenameFromUrl,
  getImage,
  getJSON,
  parseJSON,
  request,
  requestInternal,
  type BaseHttpContent,
  type Headers as HttpHeaders,
  type HttpContent,
  type HttpContentHandler,
  type HttpRequestOptions,
  type HttpResponse,
} from './http.js';

export * as FpsMeter from './fps-meter.js';
export type { FpsCallback } from './fps-meter.js';

export * as Profiling from './profiling.js';
export {
  Level as ProfilingLevel,
  type InstrumentationMode,
  type TimerInfo,
} from './profiling.js';

export { lazy } from './lazy.js';
