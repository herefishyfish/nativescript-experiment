import { existsSync, readFileSync } from 'node:fs';
import path from 'node:path';
import { describe, expect, it } from 'vitest';
import {
  CANVAS_IOS_METADATA,
  getCanvasIOSPackageRoot,
  getCanvasIOSPlatformDir,
} from '../src/index.js';

describe('@ns-experiment/widget-canvas-ios companion package', () => {
  it('ships CoreGraphics CNV1 UIView plugin with loadUnaligned decoding and podspec', () => {
    const pkgJson = JSON.parse(
      readFileSync(path.join(getCanvasIOSPackageRoot(), 'package.json'), 'utf8'),
    ) as Record<string, unknown>;
    expect(pkgJson['name']).toBe(CANVAS_IOS_METADATA.packageName);
    expect(pkgJson['sideEffects']).toBe(false);
    expect('ns' in pkgJson).toBe(false);

    const platDir = getCanvasIOSPlatformDir();
    const swiftPath = path.join(platDir, 'src', 'NsCanvasIOS.swift');
    const podspecPath = path.join(platDir, CANVAS_IOS_METADATA.podspecName);
    expect(existsSync(swiftPath)).toBe(true);
    expect(existsSync(podspecPath)).toBe(true);

    const swift = readFileSync(swiftPath, 'utf8');
    expect(swift).toContain('public final class NsCanvasPluginIOS: NSObject, NsIOSWidgetPlugin');
    expect(swift).toContain('0x3156_4E43');
    expect(swift).toContain('loadUnaligned');
    expect(swift).toContain('CGContext');
    expect(swift).toContain('NsCanvasViewIOS: UIView');
  });
});
