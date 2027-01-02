import { mkdirSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join, resolve } from 'node:path';
import { afterEach, describe, expect, it } from 'vitest';
import {
  buildWireManifest,
  discoverNativePlatformPackages,
  emitNativePluginRegistry,
} from '../src/index.js';

const REPO_ROOT = resolve(__dirname, '../../../..');
const tempDirs: string[] = [];

function createTempDir(prefix: string): string {
  const dir = mkdtempSync(join(tmpdir(), prefix));
  tempDirs.push(dir);
  return dir;
}

function writeJson(filePath: string, data: unknown): void {
  mkdirSync(join(filePath, '..'), { recursive: true });
  writeFileSync(filePath, `${JSON.stringify(data, null, 2)}\n`, 'utf8');
}

function writeText(filePath: string, text: string): void {
  mkdirSync(join(filePath, '..'), { recursive: true });
  writeFileSync(filePath, text, 'utf8');
}

afterEach(() => {
  while (tempDirs.length > 0) {
    rmSync(tempDirs.pop()!, { recursive: true, force: true });
  }
});

describe('iOS Swift discovery & generated Swift registry', () => {
  it('discovers all real workspace NsIOSLayoutBackend and NsIOSWidgetPlugin classes with module imports and canImport guards', () => {
    const iosPkgs = discoverNativePlatformPackages(REPO_ROOT, 'ios', {
      includeWorkspacePackages: true,
    });

    const allBackends = iosPkgs.flatMap((p) => p.layoutBackends);
    const allWidgets = iosPkgs.flatMap((p) => p.widgetPlugins);

    expect(allBackends).toContain('NsStandardBackendIOS');
    expect(allWidgets).toContain('NsCollectionViewPluginIOS');
    expect(allWidgets).toContain('NsFragmentHostPluginIOS');
    expect(allWidgets).toContain('NsActionBarPluginIOS');
    expect(allWidgets).toContain('NsVideoPlayerPluginIOS');
    expect(allWidgets).toContain('NsImageViewerPluginIOS');

    const manifest = buildWireManifest(REPO_ROOT, 'ios', {
      includeWorkspacePackages: true,
    });
    const registry = emitNativePluginRegistry(manifest, 'ios');

    expect(registry.format).toBe('swift');
    expect(Object.keys(registry.files)).toEqual([
      'NsNativePluginRegistry.generated.swift',
    ]);

    // Emits guarded module imports discovered from real .podspec files
    expect(registry.code).toContain('#if canImport(NsCompatIOS)\nimport NsCompatIOS\n#endif');
    expect(registry.code).toContain(
      '#if canImport(NsCollectionViewIOS)\nimport NsCollectionViewIOS\n#endif',
    );
    expect(registry.code).toContain(
      '#if canImport(NsNavigationIOS)\nimport NsNavigationIOS\n#endif',
    );
    expect(registry.code).toContain('#if canImport(NsMediaIOS)\nimport NsMediaIOS\n#endif');

    // Emits guarded registrations combining module and UIKit canImport checks
    expect(registry.code).toContain('#if canImport(NsCompatIOS) && canImport(UIKit)');
    expect(registry.code).toContain('NsStandardBackendIOS()');
    expect(registry.code).toContain('#if canImport(NsCollectionViewIOS) && canImport(UIKit)');
    expect(registry.code).toContain('NsCollectionViewPluginIOS()');
    expect(registry.code).toContain('#if canImport(NsNavigationIOS) && canImport(UIKit)');
    expect(registry.code).toContain('NsFragmentHostPluginIOS()');
    expect(registry.code).toContain('NsActionBarPluginIOS()');
    expect(registry.code).toContain('#if canImport(NsMediaIOS) && canImport(UIKit)');
    expect(registry.code).toContain('NsVideoPlayerPluginIOS()');
    expect(registry.code).toContain('NsImageViewerPluginIOS()');

    // Deterministic output with zero absolute host paths
    expect(registry.code).not.toContain(REPO_ROOT);
    expect(emitNativePluginRegistry(manifest, 'ios')).toEqual(registry);
  });

  it('extracts Swift modules from Package.swift and podspec and tracks nested #if canImport guards', () => {
    const appRoot = createTempDir('ns-swift-modules-');
    writeJson(join(appRoot, 'package.json'), {
      name: 'swift-multi-module-app',
      private: true,
      type: 'module',
      dependencies: {
        '@acme/ios-layout': '1.0.0',
        '@acme/ios-widget': '1.0.0',
      },
    });

    const layoutDir = join(appRoot, 'node_modules/@acme/ios-layout');
    writeJson(join(layoutDir, 'package.json'), {
      name: '@acme/ios-layout',
      version: '1.0.0',
    });
    writeText(
      join(layoutDir, 'platforms/ios/Package.swift'),
      [
        '// swift-tools-version:5.9',
        'import PackageDescription',
        'let package = Package(',
        '  name: "AcmeLayoutPkg",',
        '  targets: [.target(name: "AcmeLayoutIOS")]',
        ')',
      ].join('\n'),
    );
    writeText(
      join(layoutDir, 'platforms/ios/Sources/AcmeLayout.swift'),
      [
        'import Foundation',
        '#if canImport(UIKit)',
        'import UIKit',
        'public final class AcmeIOSBackend: NSObject, NsIOSLayoutBackend {}',
        '#endif',
      ].join('\n'),
    );

    const widgetDir = join(appRoot, 'node_modules/@acme/ios-widget');
    writeJson(join(widgetDir, 'package.json'), {
      name: '@acme/ios-widget',
      version: '1.0.0',
    });
    writeText(
      join(widgetDir, 'platforms/ios/AcmeWidgetIOS.podspec'),
      `Pod::Spec.new do |s|\n  s.name = 'AcmeWidgetIOS'\nend\n`,
    );
    writeText(
      join(widgetDir, 'platforms/ios/src/AcmeWidget.swift'),
      [
        '#if canImport(UIKit) && canImport(AVFoundation)',
        'public final class AcmePlayerPlugin: NSObject, NsIOSWidgetPlugin {',
        '  public let widgetName = "acme/Player"',
        '}',
        '#endif',
      ].join('\n'),
    );

    const manifest = buildWireManifest(appRoot, 'ios');
    expect(manifest.backends.map((b) => b.className)).toEqual(['AcmeIOSBackend']);
    expect(manifest.widgetPlugins.map((w) => w.className)).toEqual(['AcmePlayerPlugin']);

    const registry = emitNativePluginRegistry(manifest, 'ios');
    expect(registry.code).toContain('#if canImport(AcmeLayoutIOS)\nimport AcmeLayoutIOS\n#endif');
    expect(registry.code).toContain('#if canImport(AcmeWidgetIOS)\nimport AcmeWidgetIOS\n#endif');
    expect(registry.code).toContain('#if canImport(AcmeLayoutIOS) && canImport(UIKit)');
    expect(registry.code).toContain(
      '#if canImport(AVFoundation) && canImport(AcmeWidgetIOS) && canImport(UIKit)',
    );
  });

  it('maintains 1-to-1 ABI wire parity and safety invariants in iOS Swift sources', () => {
    const hostSwift = readFileSync(
      join(REPO_ROOT, 'packages/hosts/ios/platforms/ios/src/NsIOSHost.swift'),
      'utf8',
    );
    const animSwift = readFileSync(
      join(REPO_ROOT, 'packages/hosts/ios/platforms/ios/src/NsIOSAnimationEngine.swift'),
      'utf8',
    );
    const gesturesSwift = readFileSync(
      join(REPO_ROOT, 'packages/hosts/ios/platforms/ios/src/NsIOSGestures.swift'),
      'utf8',
    );
    const backendSwift = readFileSync(
      join(REPO_ROOT, 'packages/runtime/compat/ios/platforms/ios/src/NsStandardBackendIOS.swift'),
      'utf8',
    );

    // Unaligned little-endian reads, no unsafe bindMemory(to: UInt32.self)
    expect(hostSwift).toContain('loadUnaligned(fromByteOffset:');
    expect(hostSwift).not.toContain('bindMemory(to: UInt32.self)');

    // Canonical opcodes in NsIOSHost.swift
    expect(hostSwift).toContain('opAppendChild: Int32 = 0x03');
    expect(hostSwift).toContain('opInsertBefore: Int32 = 0x04');
    expect(hostSwift).toContain('opRemoveChild: Int32 = 0x05');
    expect(hostSwift).toContain('opSetRoot: Int32 = 0x06');
    expect(hostSwift).toContain('opComputeLayout: Int32 = 0x08');
    expect(hostSwift).toContain('opCreateDynamic: Int32 = 0x09');
    expect(hostSwift).toContain('opLayoutResetStyle: Int32 = 0x23');
    expect(hostSwift).toContain('opHostSetBgColor: Int32 = 0x60');
    expect(hostSwift).toContain('opHostSetOpacity: Int32 = 0x61');
    expect(hostSwift).toContain('opHostSetVisibility: Int32 = 0x62');
    expect(hostSwift).toContain('opHostSetClip: Int32 = 0x63');
    expect(hostSwift).toContain('opHostAdoptView: Int32 = 0x66');
    expect(hostSwift).toContain('opHostSetTransform: Int32 = 0x67');
    expect(hostSwift).toContain('opHostAnimSubmit: Int32 = 0x68');
    expect(hostSwift).toContain('opHostAnimControl: Int32 = 0x69');

    // Canonical AnimControlOp in NsIOSAnimationEngine.swift
    expect(animSwift).toContain('ctrlCancelNode: Int32 = 6');
    expect(animSwift).toContain('ctrlSetPlaybackRate: Int32 = 7');
    expect(animSwift).toContain('stepSpringSubstepped');

    // Canonical gesture states in NsIOSGestures.swift
    expect(gesturesSwift).toContain('stateBegan: Int = 0');
    expect(gesturesSwift).toContain('stateChanged: Int = 1');
    expect(gesturesSwift).toContain('stateEnded: Int = 2');
    expect(gesturesSwift).toContain('stateCancelled: Int = 3');

    // Canonical TRBL EdgeMask & standard widget prop IDs in NsStandardBackendIOS.swift
    expect(backendSwift).toContain('edgeTop: Int32 = 1 << 0');
    expect(backendSwift).toContain('edgeRight: Int32 = 1 << 1');
    expect(backendSwift).toContain('edgeBottom: Int32 = 1 << 2');
    expect(backendSwift).toContain('edgeLeft: Int32 = 1 << 3');
    expect(backendSwift).toContain('wpropFontSize: Int32 = 3');
    expect(backendSwift).toContain('wpropImageSrc: Int32 = 19');
    expect(backendSwift).toContain('wpropHint: Int32 = 28');
    expect(backendSwift).toContain('wpropSliderValue: Int32 = 37');
  });
});
