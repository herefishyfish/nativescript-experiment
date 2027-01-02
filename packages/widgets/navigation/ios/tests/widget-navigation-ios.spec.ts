import { existsSync, readFileSync } from 'node:fs';
import path from 'node:path';
import { describe, expect, it } from 'vitest';
import {
  NAVIGATION_IOS_METADATA,
  getNavigationIOSPackageRoot,
  getNavigationIOSPlatformDir,
} from '../src/index.js';

describe('@ns-experiment/widget-navigation-ios companion package', () => {
  it('ships UIKit ActionBar + FragmentHost Swift plugins and CocoaPods podspec under platforms/ios/', () => {
    const pkgRoot = getNavigationIOSPackageRoot();
    const pkgJson = JSON.parse(
      readFileSync(path.join(pkgRoot, 'package.json'), 'utf8'),
    ) as Record<string, unknown>;
    expect(pkgJson['name']).toBe('@ns-experiment/widget-navigation-ios');
    expect(pkgJson['ns']).toBeUndefined();
    expect(pkgJson['sideEffects']).toBe(false);

    const platDir = getNavigationIOSPlatformDir();
    const swiftPath = path.join(platDir, 'src', 'NsNavigationIOS.swift');
    const podspecPath = path.join(platDir, NAVIGATION_IOS_METADATA.podspecName);

    expect(existsSync(swiftPath)).toBe(true);
    expect(existsSync(podspecPath)).toBe(true);

    const swift = readFileSync(swiftPath, 'utf8');
    expect(swift).toContain('public final class NsFragmentHostPluginIOS');
    expect(swift).toContain('public final class NsActionBarPluginIOS');
    expect(swift).toContain('UINavigationBar');
    expect(swift).toContain('UIScreenEdgePanGestureRecognizer');
  });
});
