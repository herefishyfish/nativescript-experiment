import fs from 'node:fs';
import path from 'node:path';
import { describe, expect, it } from 'vitest';
import {
  MASON_IOS_BATCH_CLASS,
  MASON_IOS_BATCH_MAGIC,
  MASON_IOS_BATCH_PROTOCOL_VERSION,
  MASON_IOS_COCOAPODS_METADATA,
  MASON_IOS_METADATA,
  MASON_IOS_PACKAGE_NAME,
  MASON_IOS_SUPPORTED_PLATFORMS,
  MASON_IOS_SWIFTPM_METADATA,
  MASON_IOS_XCFRAMEWORK_NAME,
  getMasonIosPackageRoot,
  getMasonIosPlatformDir,
  getMasonIosSwiftSourcePath,
  getMasonIosXcframeworkPath,
} from '../src/index.js';

describe('@ns-experiment/layout-mason-ios companion package', () => {
  it('declares clean zero-manifest package metadata per ADR-008 and ignores native/prebuilt/', () => {
    const pkgRoot = getMasonIosPackageRoot();
    const pkg = JSON.parse(
      fs.readFileSync(path.join(pkgRoot, 'package.json'), 'utf8'),
    ) as Record<string, unknown>;

    expect(pkg['name']).toBe(MASON_IOS_PACKAGE_NAME);
    expect(pkg['name']).toBe('@ns-experiment/layout-mason-ios');
    expect(pkg['ns']).toBeUndefined();

    const exportsField = pkg['exports'] as Record<string, Record<string, unknown>>;
    expect(exportsField['.']).toBeDefined();
    expect(exportsField['.']!['ios']).toBeDefined();
    expect(exportsField['.']!['darwin']).toBeDefined();
    expect(exportsField['.']!['default']).toBeDefined();

    expect(fs.readFileSync(path.join(pkgRoot, '.gitignore'), 'utf8')).toContain('native/prebuilt/');
  });

  it('exports MASON_IOS_BATCH_CLASS, MASON_IOS_XCFRAMEWORK_NAME, protocol v1, and CocoaPods/SwiftPM metadata', () => {
    expect(MASON_IOS_BATCH_CLASS).toBe('NsMasonBatchIOS');
    expect(MASON_IOS_XCFRAMEWORK_NAME).toBe('Mason.xcframework');
    expect(MASON_IOS_BATCH_PROTOCOL_VERSION).toBe(1);
    expect(MASON_IOS_BATCH_MAGIC).toBe(0x4d424154);
    expect(MASON_IOS_SUPPORTED_PLATFORMS).toEqual(['ios', 'macos', 'maccatalyst', 'visionos']);

    expect(MASON_IOS_METADATA.batchClass).toBe('NsMasonBatchIOS');
    expect(MASON_IOS_METADATA.executorClass).toBe('MasonBatchExecutor');
    expect(MASON_IOS_METADATA.xcframeworkName).toBe('Mason.xcframework');
    expect(MASON_IOS_METADATA.protocolVersion).toBe(1);
    expect(MASON_IOS_METADATA.magic).toBe(0x4d424154);

    expect(MASON_IOS_COCOAPODS_METADATA.vendoredFrameworks).toEqual(['Mason.xcframework']);
    expect(MASON_IOS_COCOAPODS_METADATA.sourceFiles).toContain('platforms/ios/src/**/*.swift');
    expect(MASON_IOS_SWIFTPM_METADATA.xcframeworkName).toBe('Mason.xcframework');
    expect(MASON_IOS_SWIFTPM_METADATA.binaryTargetName).toBe('Mason');
    expect(MASON_IOS_SWIFTPM_METADATA.sourcesPath).toBe('platforms/ios/src');

    expect(getMasonIosPlatformDir()).toBe(path.join(getMasonIosPackageRoot(), 'platforms', 'ios'));
    expect(getMasonIosXcframeworkPath()).toBe(
      path.join(getMasonIosPlatformDir(), 'Mason.xcframework'),
    );
  });

  it('ships NsMasonBatchIOS.swift with @objc exports, MasonBatchExecutor wrapping, UIKit/AppKit support, and protocol v1', () => {
    const swiftPath = getMasonIosSwiftSourcePath();
    expect(swiftPath).toBe(
      path.join(getMasonIosPlatformDir(), 'src', 'NsMasonBatchIOS.swift'),
    );
    expect(fs.existsSync(swiftPath)).toBe(true);

    const swift = fs.readFileSync(swiftPath, 'utf8');

    // Objective-C bridging & class declaration
    expect(swift).toContain('@objc(NsMasonBatchIOS)');
    expect(swift).toContain('@objcMembers');
    expect(swift).toContain('public final class NsMasonBatchIOS: NSObject');

    // UIKit (iOS/visionOS) + AppKit (macOS) cross-platform support
    expect(swift).toContain('#if canImport(UIKit)');
    expect(swift).toContain('import UIKit');
    expect(swift).toContain('public typealias NsMasonPlatformView = UIView');
    expect(swift).toContain('import AppKit');
    expect(swift).toContain('public typealias NsMasonPlatformView = NSView');

    // MasonKit MasonBatchExecutor integration & protocol version 1
    expect(swift).toContain('import Mason');
    expect(swift).toContain('MasonBatchExecutor.protocolVersion');
    expect(swift).toContain('MasonBatchExecutor.magic');
    expect(swift).toContain('MASON_BATCH_PROTOCOL v1');
    expect(swift).toContain('MasonBatchExecutor(mason: mason)');
    expect(swift).toContain('NSCMason.shared');

    // Required thin adapter methods
    expect(swift).toContain('public func exec(_ commands: Data, strings: Data) -> Int32');
    expect(swift).toContain('executor.execute(commands: commands, strings: strings)');
    expect(swift).toContain('public func getView(_ nodeId: UInt32) -> NsMasonPlatformView?');
    expect(swift).toContain(
      'public func registerForeignView(_ nodeId: UInt32, _ view: NsMasonPlatformView)',
    );
    expect(swift).toContain('public func getRect(_ nodeId: UInt32) -> CGRect');
    expect(swift).toContain('public var onEvent:');
    expect(swift).toContain('executor.onEvent = onEvent');
    expect(swift).toContain('public func clear()');
  });
});
