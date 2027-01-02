import { existsSync, readFileSync } from 'node:fs';
import path from 'node:path';
import { describe, expect, it } from 'vitest';
import {
  COMPAT_IOS_METADATA,
  getCompatIOSPackageRoot,
  getCompatIOSPlatformDir,
} from '../src/index.js';

describe('@ns-experiment/compat-ios companion package', () => {
  it('ships pure-UIKit Swift legacy layout containers, standard backend (0xB0..0xC2), and CocoaPods podspec', () => {
    const platDir = getCompatIOSPlatformDir();
    const srcDir = path.join(platDir, 'src');

    for (const file of [
      'NsLegacyLayoutsIOS.swift',
      'NsLegacyGridLayoutIOS.swift',
      'NsLegacyFlexboxLayoutIOS.swift',
      'NsStandardBackendIOS.swift',
    ]) {
      expect(existsSync(path.join(srcDir, file)), `Missing ${file}`).toBe(true);
    }

    const podspecPath = path.join(platDir, COMPAT_IOS_METADATA.podspecName);
    expect(existsSync(podspecPath)).toBe(true);
    const podspec = readFileSync(podspecPath, 'utf8');
    expect(podspec).toContain("s.name             = 'NsCompatIOS'");
    expect(podspec).toContain("s.dependency            'NsHostIOS'");
    expect(podspec).not.toMatch(/s\.dependency[^\n]*Mason/i);

    const layoutsSwift = readFileSync(path.join(srcDir, 'NsLegacyLayoutsIOS.swift'), 'utf8');
    for (const cls of [
      'NsContentViewIOS',
      'NsStackLayoutIOS',
      'NsDockLayoutIOS',
      'NsWrapLayoutIOS',
      'NsAbsoluteLayoutIOS',
      'NsScrollViewIOS',
    ]) {
      expect(layoutsSwift).toContain(`class ${cls}`);
    }

    const gridSwift = readFileSync(path.join(srcDir, 'NsLegacyGridLayoutIOS.swift'), 'utf8');
    expect(gridSwift).toContain('class NsGridLayoutIOS');
    expect(gridSwift).toContain('func parseSpecs');

    const flexSwift = readFileSync(path.join(srcDir, 'NsLegacyFlexboxLayoutIOS.swift'), 'utf8');
    expect(flexSwift).toContain('class NsFlexboxLayoutIOS');

    const backendSwift = readFileSync(path.join(srcDir, 'NsStandardBackendIOS.swift'), 'utf8');
    expect(backendSwift).toContain('public final class NsStandardBackendIOS');
    expect(backendSwift).toContain('opContentView: Int32 = 0xB0');
    expect(backendSwift).toContain('opSearchBar: Int32 = 0xC2');
    expect(backendSwift).toContain('NsIOSBackendIds.backendLegacy');
    expect(COMPAT_IOS_METADATA.standardOpcodes).toHaveLength(19);
    expect(COMPAT_IOS_METADATA.supportedLayouts).toHaveLength(8);
    expect(existsSync(path.join(getCompatIOSPackageRoot(), 'package.json'))).toBe(true);
  });
});
