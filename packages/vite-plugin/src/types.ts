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
  readonly hasJavaSources: boolean;
  readonly hasResources: boolean;
  readonly hasIncludeGradle: boolean;
  readonly aarFiles: readonly string[];
  /** Service providers discovered under `src/main/resources/META-INF/services/<service>`. */
  readonly serviceProviders: Readonly<Record<string, readonly string[]>>;
}
