import { existsSync } from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

export type MasonApplePlatform = 'ios' | 'macos' | 'maccatalyst' | 'visionos';

export interface MasonIosCocoaPodsMetadata {
  readonly podName: 'NsMasonBatchIOS';
  readonly vendoredFrameworks: readonly ['Mason.xcframework'];
  readonly sourceFiles: readonly ['platforms/ios/src/**/*.swift'];
  readonly swiftVersion: '5.9';
  readonly deploymentTargets: {
    readonly ios: '15.0';
    readonly osx: '12.0';
    readonly visionos: '1.0';
  };
}

export interface MasonIosSwiftPmMetadata {
  readonly packageName: 'NsMasonBatchIOS';
  readonly targetName: 'NsMasonBatchIOS';
  readonly binaryTargetName: 'Mason';
  readonly xcframeworkName: 'Mason.xcframework';
  readonly swiftToolsVersion: '5.9';
  readonly sourcesPath: 'platforms/ios/src';
  readonly platforms: readonly ['iOS(.v15)', 'macOS(.v12)', 'visionOS(.v1)'];
}

export interface MasonIosMetadata {
  readonly packageName: '@ns-experiment/layout-mason-ios';
  readonly batchClass: 'NsMasonBatchIOS';
  readonly executorClass: 'MasonBatchExecutor';
  readonly xcframeworkName: 'Mason.xcframework';
  readonly protocolVersion: 1;
  readonly magic: 0x4d424154;
  readonly swiftSourceFile: 'NsMasonBatchIOS.swift';
  readonly swiftSourceRelativePath: 'platforms/ios/src/NsMasonBatchIOS.swift';
  readonly supportedPlatforms: readonly MasonApplePlatform[];
  readonly cocoapods: MasonIosCocoaPodsMetadata;
  readonly swiftpm: MasonIosSwiftPmMetadata;
}

export const MASON_IOS_PACKAGE_NAME = '@ns-experiment/layout-mason-ios';
export const MASON_IOS_BATCH_CLASS = 'NsMasonBatchIOS';
export const MASON_IOS_XCFRAMEWORK_NAME = 'Mason.xcframework';
export const MASON_IOS_BATCH_PROTOCOL_VERSION = 1;
export const MASON_IOS_BATCH_MAGIC = 0x4d424154; // "MBAT"

export const MASON_IOS_SUPPORTED_PLATFORMS: readonly MasonApplePlatform[] = Object.freeze([
  'ios',
  'macos',
  'maccatalyst',
  'visionos',
]);

export const MASON_IOS_COCOAPODS_METADATA: MasonIosCocoaPodsMetadata = Object.freeze({
  podName: 'NsMasonBatchIOS',
  vendoredFrameworks: Object.freeze(['Mason.xcframework'] as const),
  sourceFiles: Object.freeze(['platforms/ios/src/**/*.swift'] as const),
  swiftVersion: '5.9',
  deploymentTargets: Object.freeze({
    ios: '15.0',
    osx: '12.0',
    visionos: '1.0',
  }),
});

export const MASON_IOS_SWIFTPM_METADATA: MasonIosSwiftPmMetadata = Object.freeze({
  packageName: 'NsMasonBatchIOS',
  targetName: 'NsMasonBatchIOS',
  binaryTargetName: 'Mason',
  xcframeworkName: 'Mason.xcframework',
  swiftToolsVersion: '5.9',
  sourcesPath: 'platforms/ios/src',
  platforms: Object.freeze(['iOS(.v15)', 'macOS(.v12)', 'visionOS(.v1)'] as const),
});

export const MASON_IOS_METADATA: MasonIosMetadata = Object.freeze({
  packageName: MASON_IOS_PACKAGE_NAME,
  batchClass: MASON_IOS_BATCH_CLASS,
  executorClass: 'MasonBatchExecutor',
  xcframeworkName: MASON_IOS_XCFRAMEWORK_NAME,
  protocolVersion: MASON_IOS_BATCH_PROTOCOL_VERSION,
  magic: MASON_IOS_BATCH_MAGIC,
  swiftSourceFile: 'NsMasonBatchIOS.swift',
  swiftSourceRelativePath: 'platforms/ios/src/NsMasonBatchIOS.swift',
  supportedPlatforms: MASON_IOS_SUPPORTED_PLATFORMS,
  cocoapods: MASON_IOS_COCOAPODS_METADATA,
  swiftpm: MASON_IOS_SWIFTPM_METADATA,
});

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);
const PACKAGE_ROOT = path.resolve(__dirname, '..');

export function getMasonIosPackageRoot(): string {
  return PACKAGE_ROOT;
}

export function getMasonIosPlatformDir(): string {
  return path.join(PACKAGE_ROOT, 'platforms', 'ios');
}

export function getMasonIosSwiftSourcePath(): string {
  return path.join(getMasonIosPlatformDir(), 'src', MASON_IOS_METADATA.swiftSourceFile);
}

export function getMasonIosXcframeworkPath(): string {
  return path.join(getMasonIosPlatformDir(), MASON_IOS_XCFRAMEWORK_NAME);
}

export function isMasonIosXcframeworkAvailable(): boolean {
  return existsSync(getMasonIosXcframeworkPath());
}
