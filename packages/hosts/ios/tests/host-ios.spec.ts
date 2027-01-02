import { existsSync, readFileSync } from 'node:fs';
import path from 'node:path';
import { describe, expect, it } from 'vitest';
import { IOS_MASON_CAPABILITIES } from '@ns-experiment/host';
import {
  IOS_HOST_CAPABILITIES,
  IOS_HOST_METADATA,
  getIOSHostPlatformDir,
  getIOSHostSwiftSourcePath,
} from '../src/index.js';

describe('@ns-experiment/host-ios companion package', () => {
  it('ships UIKit Swift host runtime and CocoaPods podspec under platforms/ios/', () => {
    const platDir = getIOSHostPlatformDir();
    const swiftPath = getIOSHostSwiftSourcePath();
    const podspecPath = path.join(platDir, IOS_HOST_METADATA.podspecName);

    expect(existsSync(swiftPath)).toBe(true);
    expect(existsSync(podspecPath)).toBe(true);

    const swift = readFileSync(swiftPath, 'utf8');
    expect(swift).toContain('public final class NsIOSRuntime');
    expect(swift).toContain('public protocol NsIOSLayoutBackend');
    expect(swift).toContain('public static let opLayoutSetStr: Int32 = 0x24');
    expect(swift).toContain('public static let opApplyCssBlock: Int32 = 0x25');
    expect(swift).toContain('UIAccessibility.isReduceMotionEnabled');
    expect(swift).toContain('func executeBatch(commands: Data, slab: Data)');

    const podspec = readFileSync(podspecPath, 'utf8');
    expect(podspec).toContain("s.name             = 'NsHostIOS'");
    expect(podspec).toContain("s.ios.deployment_target = '14.0'");
  });

  it('aligns IOS_HOST_CAPABILITIES honestly with IOS_MASON_CAPABILITIES (39/40 supported, cursor unsupported)', () => {
    expect(IOS_HOST_CAPABILITIES.platform).toBe('ios');
    expect(IOS_HOST_CAPABILITIES.css).toEqual(IOS_MASON_CAPABILITIES.css);
    expect(IOS_HOST_CAPABILITIES.extensions.uikitHost).toBe(true);
    expect(IOS_HOST_CAPABILITIES.extensions.uikitLegacyCompat).toBe(true);
    expect(IOS_HOST_CAPABILITIES.extensions.masonModular).toBe(true);
    expect(IOS_HOST_CAPABILITIES.css.cursor).toBe('unsupported');
  });
});
