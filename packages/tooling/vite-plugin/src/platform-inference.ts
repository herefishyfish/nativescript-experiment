export {
  LAYOUT_BACKEND_SPI,
  PlatformMismatchError,
  RESOLVED_VIRTUAL_WIRE_MANIFEST_ID,
  SWIFT_CAN_IMPORT_PREFIX,
  SWIFT_MODULES_METADATA_KEY,
  VIRTUAL_WIRE_MANIFEST_ID,
  WIDGET_PLUGIN_SPI,
} from './platform-inference/utils.js';

export {
  classifyPackageKind,
  inferPlatformsFromExports,
  inferPlatformsFromPlatformDirs,
  inferPlatformsFromSuffixedFiles,
  inspectPackage,
  resolvePackageDir,
  resolvePlatformSuffixedFile,
  resolveProjectDependencies,
  validatePlatformSupport,
} from './platform-inference/package-signals.js';

export {
  buildWireManifest,
  buildWireManifestFromPackages,
  discoverNativePlatformPackages,
  generateWireManifestModuleCode,
} from './platform-inference/native-discovery.js';

export { emitNativePluginRegistry } from './platform-inference/registry-emitter.js';
