export {
  TARGET_PLATFORMS,
  type AotCompatibilityReason,
  type AotCompatibilityResult,
  type AotIncompatibilityCode,
  type CompatRegistryState,
  type LayoutRegistryEntry,
  type LegacyCompatDetectionReason,
  type LegacyCompatDetectionResult,
  type NativePlatformPackageInfo,
  type NativePluginRegistryFormat,
  type NativePluginRegistryOutput,
  type NsExperimentPluginOptions,
  type PackageKind,
  type PlatformInferenceSignals,
  type RegistrySnapshot,
  type ResolvedPackageInfo,
  type RuntimeMode,
  type TargetPlatform,
  type WidgetRegistryEntry,
  type WireManifest,
  type WireManifestBackendEntry,
  type WireManifestPackageEntry,
  type WireManifestWidgetPluginEntry,
} from './types.js';

export {
  COMPAT_PACKAGE,
  LEGACY_CORE_PACKAGE,
  createLegacyCompatAliases,
  detectLegacyCompatUsage,
} from './compat-alias.js';

export {
  MAX_PLUGIN_WIDGET_COUNT,
  OpcodeOverflowError,
  RESERVED_WIDGET_OPCODES,
  WIDGET_OPCODE_IMAGE,
  WIDGET_OPCODE_PLUGIN_MAX,
  WIDGET_OPCODE_PLUGIN_MIN,
  WIDGET_OPCODE_TEXT,
  WIDGET_OPCODE_VIEW,
  assignDeterministicOpcodes,
} from './opcodes.js';

export {
  analyzeDirectoryCompatibility,
  analyzeSourceCompatibility,
  extractPackageNameFromSpecifier,
  extractStaticImports,
  mergeAotCompatibilityResults,
} from './aot-analyzer.js';

export {
  LAYOUT_BACKEND_SPI,
  PlatformMismatchError,
  RESOLVED_VIRTUAL_WIRE_MANIFEST_ID,
  VIRTUAL_WIRE_MANIFEST_ID,
  WIDGET_PLUGIN_SPI,
  buildWireManifest,
  buildWireManifestFromPackages,
  classifyPackageKind,
  discoverNativePlatformPackages,
  emitNativePluginRegistry,
  generateWireManifestModuleCode,
  inferPlatformsFromExports,
  inferPlatformsFromPlatformDirs,
  inferPlatformsFromSuffixedFiles,
  inspectPackage,
  resolvePackageDir,
  resolvePlatformSuffixedFile,
  resolveProjectDependencies,
  validatePlatformSupport,
} from './platform-inference.js';

export {
  RESOLVED_VIRTUAL_REGISTRY_ID,
  VIRTUAL_REGISTRY_ID,
  buildRegistrySnapshot,
  generateRegistryModuleCode,
  scanAppImports,
  type AppImportScanResult,
  type BuildRegistrySnapshotInput,
} from './registry.js';

export { nsExperimentPlugin, type NsExperimentPluginInstance } from './plugin.js';

export {
  nsAngularPlugin,
  type NsAngularPluginOptions,
} from './angular.js';

export {
  NATIVESCRIPT_VUE_CUSTOM_ELEMENTS,
  isNativeScriptVueCustomElement,
  nsVueClientPlugin,
  nsVueStylePlugin,
  type NsVueStylePluginOptions,
} from './vue.js';

export {
  RESOLVED_VIRTUAL_XML_MODULES_ID,
  VIRTUAL_XML_MODULES_ID,
  discoverXmlModules,
  generateXmlModulesCode,
  nsXmlPlugin,
  type DiscoveredXmlModule,
  type NsXmlPluginOptions,
} from './xml.js';

export {
  nsCssHmrPlugin,
  type NsCssHmrPluginOptions,
} from './css-hmr.js';

export {
  CssParityError,
  checkCssParity,
  type CssCapabilitySupport,
  type CssParityDiagnostic,
  type CssParityMode,
  type HostCssCapabilitiesLike,
} from './css-parity.js';
