export const TARGET_PLATFORMS = [
  'android',
  'ios',
  'linux',
  'macos',
  'windows',
] as const;

export type TargetPlatform = (typeof TARGET_PLATFORMS)[number];

export type RuntimeMode = 'aot' | 'napi';

export type PackageKind =
  | 'kernel'
  | 'widget'
  | 'layout'
  | 'compat'
  | 'legacy-core'
  | 'library';

export interface PlatformInferenceSignals {
  readonly exportsConditions: readonly TargetPlatform[];
  readonly suffixedFiles: readonly TargetPlatform[];
  readonly platformDirs: readonly TargetPlatform[];
  readonly hasDefaultExport: boolean;
  /** Companion packages (e.g. `<pkg>-windows`) that contribute additional platform support. */
  readonly companionPackages?: readonly string[];
  /** Native widget plugin / layout backend identifiers discovered inside `platforms/<os>/`. */
  readonly nativePluginIds?: readonly string[];
}

export interface ResolvedPackageInfo {
  readonly name: string;
  readonly version: string;
  readonly rootDir: string;
  readonly kind: PackageKind;
  readonly platforms: readonly TargetPlatform[];
  readonly isUniversal: boolean;
  readonly signals: PlatformInferenceSignals;
  readonly aotCompatibility: AotCompatibilityResult;
}

export type AotIncompatibilityCode =
  | 'eval'
  | 'new-function'
  | 'proxy'
  | 'legacy-nativescript-core'
  | 'legacy-register-element'
  | 'dynamic-require'
  | 'direct-native-global';

export interface AotCompatibilityReason {
  readonly code: AotIncompatibilityCode;
  readonly message: string;
  readonly file?: string;
  readonly line?: number;
}

export interface AotCompatibilityResult {
  readonly compatible: boolean;
  readonly recommendedMode: RuntimeMode;
  readonly usesLegacyCore: boolean;
  readonly importedNsExperimentPackages: readonly string[];
  readonly reasons: readonly AotCompatibilityReason[];
}

export interface WidgetRegistryEntry {
  readonly packageName: string;
  readonly opcode: number;
  readonly platforms: readonly TargetPlatform[];
  readonly aotCompatible: boolean;
}

export interface LayoutRegistryEntry {
  readonly packageName: string;
  readonly platforms: readonly TargetPlatform[];
  readonly aotCompatible: boolean;
}

export interface CompatRegistryState {
  readonly enabled: boolean;
  readonly packages: readonly string[];
}

export interface RegistrySnapshot {
  readonly targetPlatform: TargetPlatform;
  readonly runtimeMode: RuntimeMode;
  readonly widgets: readonly WidgetRegistryEntry[];
  readonly layouts: readonly LayoutRegistryEntry[];
  readonly compat: CompatRegistryState;
  readonly opcodes: Readonly<Record<string, number>>;
  readonly aotReasons: readonly AotCompatibilityReason[];
}

export interface NsExperimentPluginOptions {
  /** Target native platform to resolve exports, platform-suffixed files, and platform checks against. */
  readonly platform: TargetPlatform;
  /** Optional explicit project root (defaults to Vite config root). */
  readonly root?: string;
  /** Additional package names to treat as widget plugins (even if not named `@ns-experiment/widget-*`). */
  readonly widgetPackages?: readonly string[];
  /** Additional package names to treat as layout engines (even if not named `@ns-experiment/layout-*`). */
  readonly layoutPackages?: readonly string[];
  /** Throw an error if an imported/resolved package does not support `platform`. Defaults to `true`. */
  readonly strictPlatformCheck?: boolean;
  /** Optional explicit entry files to pre-scan for static imports before Vite finishes transforming. */
  readonly entries?: readonly string[];
  /** Override target package/path for `@nativescript/core` compat aliasing (defaults to `'@ns-experiment/compat'`). */
  readonly compatAliasTarget?: string;
  /** CSS capability parity mode against `hostCapabilities` (`'warn'` | `'strict'` | `'off'`). Defaults to `'warn'`. */
  readonly cssParity?: 'warn' | 'strict' | 'off';
  /** Target host capability map (e.g. `HOST_CAPABILITIES` from `@ns-experiment/host-windows`). */
  readonly hostCapabilities?: {
    readonly platform: string;
    readonly css: Readonly<Record<string, 'supported' | 'partial' | 'unsupported'>>;
    readonly notes?: Readonly<Partial<Record<string, string>>>;
  };
  /** Report `'partial'` CSS properties in addition to `'unsupported'` ones. Defaults to `false`. */
  readonly reportPartialCss?: boolean;
}

export type LegacyCompatDetectionReason =
  | 'none'
  | 'legacy-dependency'
  | 'legacy-import'
  | 'register-element';

export interface LegacyCompatDetectionResult {
  readonly needsCompatAlias: boolean;
  readonly reason: LegacyCompatDetectionReason;
  readonly detectedPackages: readonly string[];
  readonly detectedFiles: readonly string[];
}

export interface NativePlatformPackageInfo {
  readonly packageName: string;
  readonly rootDir: string;
  readonly platformDir: string;
  readonly kind: PackageKind;
  /** Whether `platforms/android/` exists in this package. */
  readonly hasAndroid: boolean;
  /** Whether `platforms/ios/` exists in this package. */
  readonly hasIos: boolean;
  /** Whether `platforms/macos/` exists in this package. */
  readonly hasMacos: boolean;
  /** Whether `platforms/windows/` exists in this package. */
  readonly hasWindows: boolean;
  /** Whether `platforms/linux/` exists in this package. */
  readonly hasLinux: boolean;
  /** All native `platforms/<os>/` directories present in this package (sorted). */
  readonly nativePlatforms: readonly TargetPlatform[];
  /** Android native assets. */
  readonly hasJavaSources: boolean;
  readonly hasResources: boolean;
  readonly hasIncludeGradle: boolean;
  readonly aarFiles: readonly string[];
  /** Windows / Linux native C/C++ assets under `platforms/<os>/`. */
  readonly hasCMakeLists: boolean;
  readonly nativeSources: readonly string[];
  readonly nativeLibraries: readonly string[];
  /** iOS / macOS native Swift / XCFramework assets under `platforms/<os>/`. */
  readonly hasPackageSwift: boolean;
  readonly swiftSources: readonly string[];
  readonly xcframeworks: readonly string[];
  /** Base package name if this package is a `<base>-<os>` companion package. */
  readonly companionOf?: string;
  /** Service providers discovered under `platforms/android/src/main/resources/META-INF/services/<service>`. */
  readonly serviceProviders: Readonly<Record<string, readonly string[]>>;
  /** Layout backend classes/symbols discovered for the target platform, sorted & deduplicated. */
  readonly layoutBackends: readonly string[];
  /** Widget plugin classes/symbols discovered for the target platform, sorted & deduplicated. */
  readonly widgetPlugins: readonly string[];
}

export interface WireManifestBackendEntry {
  readonly packageName: string;
  readonly className: string;
  readonly aarFiles: readonly string[];
  readonly hasIncludeGradle: boolean;
}

export interface WireManifestWidgetPluginEntry {
  readonly packageName: string;
  readonly className: string;
  readonly aarFiles: readonly string[];
  readonly hasIncludeGradle: boolean;
}

export interface WireManifestPackageEntry {
  readonly packageName: string;
  readonly kind: PackageKind;
  readonly hasAndroid: boolean;
  readonly hasIos: boolean;
  readonly hasMacos: boolean;
  readonly hasWindows: boolean;
  readonly hasLinux: boolean;
  readonly nativePlatforms: readonly TargetPlatform[];
  readonly hasJavaSources: boolean;
  readonly hasResources: boolean;
  readonly hasIncludeGradle: boolean;
  readonly aarFiles: readonly string[];
  readonly hasCMakeLists: boolean;
  readonly nativeSources: readonly string[];
  readonly nativeLibraries: readonly string[];
  readonly hasPackageSwift: boolean;
  readonly swiftSources: readonly string[];
  readonly xcframeworks: readonly string[];
  readonly companionOf?: string;
  readonly layoutBackends: readonly string[];
  readonly widgetPlugins: readonly string[];
  readonly serviceProviders: Readonly<Record<string, readonly string[]>>;
}

export interface WireManifest {
  readonly targetPlatform: TargetPlatform;
  readonly backends: readonly WireManifestBackendEntry[];
  readonly widgetPlugins: readonly WireManifestWidgetPluginEntry[];
  readonly packages: readonly WireManifestPackageEntry[];
}

export type NativePluginRegistryFormat = 'meta-inf-services' | 'cpp' | 'swift';

export interface NativePluginRegistryOutput {
  readonly targetPlatform: TargetPlatform;
  readonly format: NativePluginRegistryFormat;
  /** Deterministic generated files keyed by POSIX relative path (sorted). */
  readonly files: Readonly<Record<string, string>>;
  /** Primary generated registration source (SPI, C++ header, or Swift source). */
  readonly code: string;
}
