import { mkdirSync, mkdtempSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { afterEach, describe, expect, it } from 'vitest';
import {
  PlatformMismatchError,
  TARGET_PLATFORMS,
  inferPlatformsFromExports,
  inspectPackage,
  resolveProjectDependencies,
  validatePlatformSupport,
} from '../src/index.js';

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
    const dir = tempDirs.pop()!;
    rmSync(dir, { recursive: true, force: true });
  }
});

describe('zero-manifest platform inference', () => {
  it('infers platforms from nested standard package.json exports conditions', () => {
    const res = inferPlatformsFromExports({
      '.': {
        types: './dist/index.d.ts',
        android: { import: './dist/android.js' },
        ios: './dist/ios.js',
        macos: './dist/macos.js',
        default: './dist/index.js',
      },
    });

    expect(res.platforms).toEqual(['android', 'ios', 'macos']);
    expect(res.hasDefaultExport).toBe(true);
  });

  it('infers platforms from platform-suffixed files (*.android.ts, *.windows.ts, *.linux.ts)', () => {
    const pkgDir = createTempDir('ns-suffix-');
    writeJson(join(pkgDir, 'package.json'), {
      name: '@ns-experiment/widget-desktop-panel',
      version: '0.1.0',
      exports: { '.': './dist/index.js' },
    });
    writeText(join(pkgDir, 'src/panel.windows.ts'), 'export const win = 1;');
    writeText(join(pkgDir, 'src/panel.linux.ts'), 'export const lin = 1;');

    const info = inspectPackage(pkgDir);
    expect(info.isUniversal).toBe(false);
    expect(info.signals.suffixedFiles).toEqual(['linux', 'windows']);
    expect(info.platforms).toEqual(['linux', 'windows']);
  });

  it('infers platforms from platforms/<os> directories', () => {
    const pkgDir = createTempDir('ns-pdirs-');
    writeJson(join(pkgDir, 'package.json'), {
      name: '@acme/ns-camera',
      version: '1.0.0',
    });
    writeText(
      join(pkgDir, 'platforms/ios/src/CameraHost.swift'),
      'import UIKit\n',
    );
    writeText(
      join(pkgDir, 'platforms/android/java/CameraHost.kt'),
      'package acme\n',
    );

    const info = inspectPackage(pkgDir);
    expect(info.isUniversal).toBe(false);
    expect(info.signals.platformDirs).toEqual(['android', 'ios']);
    expect(info.platforms).toEqual(['android', 'ios']);
  });

  it('infers native package platforms strictly from platforms/<os> dirs (ignoring lying generic exports and bogus ns manifest)', () => {
    const pkgDir = createTempDir('ns-honest-native-');
    writeJson(join(pkgDir, 'package.json'), {
      name: '@ns-experiment/widget-collection-view',
      version: '0.1.0',
      // Even if a bogus `ns` field or generic `exports` keys claim all 5 OSes,
      // having `platforms/` means supported platforms come strictly from `platforms/<os>/`.
      ns: { platforms: ['windows', 'linux'] },
      exports: {
        '.': {
          android: './dist/index.js',
          ios: './dist/index.js',
          macos: './dist/index.js',
          windows: './dist/index.js',
          linux: './dist/index.js',
          default: './dist/index.js',
        },
      },
    });
    writeText(
      join(pkgDir, 'platforms/android/src/main/java/CollectionViewPlugin.kt'),
      'class CollectionViewPlugin\n',
    );
    writeText(join(pkgDir, 'src/index.ts'), 'export const COLLECTION = 1;');

    const info = inspectPackage(pkgDir);
    expect(info.isUniversal).toBe(false);
    expect(info.platforms).toEqual(['android']);
    expect(info.signals.platformDirs).toEqual(['android']);
    expect(info.signals.exportsConditions).toEqual([
      'android',
      'ios',
      'linux',
      'macos',
      'windows',
    ]);
    expect(info.platforms).not.toContain('windows');
    expect(info.platforms).not.toContain('linux');
    expect(info.platforms).not.toContain('ios');
    expect(info.platforms).not.toContain('macos');

    expect(() => validatePlatformSupport([info], 'android')).not.toThrow();
    expect(() => validatePlatformSupport([info], 'windows')).toThrow(
      PlatformMismatchError,
    );
    expect(() => validatePlatformSupport([info], 'linux')).toThrow(
      PlatformMismatchError,
    );
  });

  it('combines exports conditions and suffixed files for pure JS packages without a platforms/ dir', () => {
    const pkgDir = createTempDir('ns-js-combined-');
    writeJson(join(pkgDir, 'package.json'), {
      name: '@acme/js-platform-utils',
      version: '0.1.0',
      ns: { platforms: ['ios'] },
      exports: {
        '.': {
          android: './dist/android.js',
          default: './dist/index.js',
        },
      },
    });
    writeText(join(pkgDir, 'src/util.macos.ts'), 'export const mac = 1;');

    const info = inspectPackage(pkgDir);
    expect(info.platforms).toEqual(['android', 'macos']);
    expect(info.signals.exportsConditions).toEqual(['android']);
    expect(info.signals.suffixedFiles).toEqual(['macos']);
    expect(info.signals.platformDirs).toEqual([]);
  });

  it('treats pure JS packages with no platform signals as universal across all 5 platforms', () => {
    const pkgDir = createTempDir('ns-universal-');
    writeJson(join(pkgDir, 'package.json'), {
      name: '@ns-experiment/kernel',
      version: '0.1.0',
      exports: {
        '.': {
          types: './dist/index.d.ts',
          default: './dist/index.js',
        },
      },
    });
    writeText(join(pkgDir, 'src/index.ts'), 'export const VERSION = 1;');

    const info = inspectPackage(pkgDir);
    expect(info.isUniversal).toBe(true);
    expect(info.platforms).toEqual([...TARGET_PLATFORMS]);
    expect(info.kind).toBe('kernel');
  });

  it('resolves project dependencies strictly from package.json and validates platform mismatches', () => {
    const appDir = createTempDir('ns-app-');
    writeJson(join(appDir, 'package.json'), {
      name: 'demo-app',
      private: true,
      dependencies: {
        '@ns-experiment/kernel': '0.0.0',
        '@acme/ios-only-haptics': '1.0.0',
      },
    });

    const kernelDir = join(appDir, 'node_modules/@ns-experiment/kernel');
    writeJson(join(kernelDir, 'package.json'), {
      name: '@ns-experiment/kernel',
      version: '0.0.0',
    });
    writeText(join(kernelDir, 'src/index.ts'), 'export const K = 1;');

    const iosOnlyDir = join(appDir, 'node_modules/@acme/ios-only-haptics');
    writeJson(join(iosOnlyDir, 'package.json'), {
      name: '@acme/ios-only-haptics',
      version: '1.0.0',
    });
    writeText(join(iosOnlyDir, 'platforms/ios/Haptics.swift'), 'import UIKit');

    const deps = resolveProjectDependencies(appDir);
    expect([...deps.keys()]).toEqual([
      '@acme/ios-only-haptics',
      '@ns-experiment/kernel',
    ]);

    // Succeeds for iOS
    expect(() => validatePlatformSupport(deps.values(), 'ios')).not.toThrow();

    // Fails cleanly for Android
    expect(() => validatePlatformSupport(deps.values(), 'android')).toThrow(
      PlatformMismatchError,
    );
    try {
      validatePlatformSupport(deps.values(), 'android');
    } catch (err) {
      const mismatch = err as PlatformMismatchError;
      expect(mismatch.packageName).toBe('@acme/ios-only-haptics');
      expect(mismatch.targetPlatform).toBe('android');
      expect(mismatch.supportedPlatforms).toEqual(['ios']);
    }
  });
});
