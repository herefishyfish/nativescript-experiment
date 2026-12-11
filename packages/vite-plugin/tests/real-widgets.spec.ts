import { resolve } from 'node:path';
import { describe, expect, it } from 'vitest';
import {
  PlatformMismatchError,
  assignDeterministicOpcodes,
  inspectPackage,
  validatePlatformSupport,
} from '../src/index.js';

describe('zero-manifest inspection of real workspace widget packages', () => {
  const packagesRoot = resolve(import.meta.dirname, '..', '..');

  it('infers android/ios/macos platforms, AOT compatibility, and canonical opcodes for widget-view, widget-text, widget-image', () => {
    const viewPkg = inspectPackage(resolve(packagesRoot, 'widget-view'));
    const textPkg = inspectPackage(resolve(packagesRoot, 'widget-text'));
    const imagePkg = inspectPackage(resolve(packagesRoot, 'widget-image'));

    for (const pkg of [viewPkg, textPkg, imagePkg]) {
      expect(pkg.kind).toBe('widget');
      expect(pkg.isUniversal).toBe(false);
      expect(pkg.platforms).toEqual(['android', 'ios', 'macos']);
      expect(pkg.signals.exportsConditions).toEqual(['android', 'ios', 'macos']);
      expect(pkg.signals.platformDirs).toEqual(['android', 'ios', 'macos']);
      expect(pkg.aotCompatibility.compatible).toBe(true);
      expect(pkg.aotCompatibility.recommendedMode).toBe('aot');
    }

    const opcodes = assignDeterministicOpcodes([
      imagePkg.name,
      viewPkg.name,
      textPkg.name,
    ]);
    expect(opcodes).toEqual({
      '@ns-experiment/widget-view': 0xa0,
      '@ns-experiment/widget-text': 0xa1,
      '@ns-experiment/widget-image': 0xa2,
    });

    // Valid on android, ios, macos; fails cleanly on windows (no Phase 1 WinUI host yet)
    expect(() =>
      validatePlatformSupport([viewPkg, textPkg, imagePkg], 'android'),
    ).not.toThrow();
    expect(() =>
      validatePlatformSupport([viewPkg, textPkg, imagePkg], 'ios'),
    ).not.toThrow();
    expect(() =>
      validatePlatformSupport([viewPkg, textPkg, imagePkg], 'macos'),
    ).not.toThrow();
    expect(() =>
      validatePlatformSupport([viewPkg, textPkg, imagePkg], 'windows'),
    ).toThrow(PlatformMismatchError);
  });
});
