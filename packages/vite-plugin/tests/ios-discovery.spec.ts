import { execFileSync } from 'node:child_process';
import { mkdirSync, mkdtempSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join, resolve } from 'node:path';
import { pathToFileURL } from 'node:url';
import { afterEach, describe, expect, it } from 'vitest';
import {
  buildWireManifest,
  discoverNativePlatformPackages,
  nsExperimentPlugin,
} from '../src/index.js';

interface BuildIosScriptPackage {
  name: string;
  dir: string;
  swiftFiles: string[];
  objcFiles: string[];
  headerFiles: string[];
  podspecFiles: string[];
  hasPodfile: boolean;
  xcframeworks: string[];
  moduleMaps: string[];
}

interface BuildIosScriptModule {
  resolveBackendPreset(preset: string): string;
  discoverIosPlatformPackages(
    appDir: string,
    backendsOverride?: string | null,
  ): BuildIosScriptPackage[];
  formatDiscoverySummary(pkgs: BuildIosScriptPackage[]): string;
  generatePodfile(input: {
    targetName: string;
    discoveredPackages: BuildIosScriptPackage[];
  }): string;
  generateInfoPlist(input: { bundleId: string; appName: string }): string;
}

const repoRoot = resolve(import.meta.dirname, '..', '..', '..');
const buildIosScriptPath = join(repoRoot, 'scripts', 'build-ios-app.mjs');

async function loadBuildIosScript(): Promise<BuildIosScriptModule> {
  return (await import(
    pathToFileURL(buildIosScriptPath).href
  )) as unknown as BuildIosScriptModule;
}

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

interface FakeIosPkgOpts {
  dependencies?: Record<string, string>;
  swiftFiles?: string[];
  objcFiles?: string[];
  headerFiles?: string[];
  podspec?: string;
  podfile?: boolean;
  xcframework?: string;
  moduleMap?: boolean;
}

function createFakeIosPackage(
  appRoot: string,
  name: string,
  opts: FakeIosPkgOpts = {},
): string {
  const pkgDir = join(appRoot, 'node_modules', ...name.split('/'));
  writeJson(join(pkgDir, 'package.json'), {
    name,
    version: '0.1.0',
    type: 'module',
    exports: { '.': './src/index.js' },
    ...(opts.dependencies ? { dependencies: opts.dependencies } : {}),
  });
  writeText(join(pkgDir, 'src/index.js'), `export const name = ${JSON.stringify(name)};\n`);

  const iosDir = join(pkgDir, 'platforms/ios');
  for (const s of opts.swiftFiles ?? []) {
    writeText(join(iosDir, s), 'import Foundation\n');
  }
  for (const o of opts.objcFiles ?? []) {
    writeText(join(iosDir, o), '// objc\n');
  }
  for (const h of opts.headerFiles ?? []) {
    writeText(join(iosDir, h), '#pragma once\n');
  }
  if (opts.podspec) {
    writeText(join(iosDir, opts.podspec), 'Pod::Spec.new do |s| end\n');
  }
  if (opts.podfile) {
    writeText(join(iosDir, 'Podfile'), "platform :ios, '15.0'\n");
  }
  if (opts.xcframework) {
    writeText(join(iosDir, opts.xcframework, 'Info.plist'), '<plist/>\n');
    // Ensure scanner does not recurse inside .xcframework internals
    writeText(join(iosDir, opts.xcframework, 'ios-arm64/Internal.swift'), 'import Foundation\n');
  }
  if (opts.moduleMap) {
    writeText(join(iosDir, 'include/module.modulemap'), 'module Stub {}\n');
  }
  return pkgDir;
}

afterEach(() => {
  while (tempDirs.length > 0) {
    rmSync(tempDirs.pop()!, { recursive: true, force: true });
  }
});

describe('zero-manifest platforms/ios/ discovery (vite-plugin + build-ios-app.mjs)', () => {
  it('discovers Swift, ObjC, headers, podspec, Podfile, xcframework, and module.modulemap without recursing into xcframework', async () => {
    const script = await loadBuildIosScript();
    const appRoot = createTempDir('ns-ios-payload-');

    writeJson(join(appRoot, 'package.json'), {
      name: 'ios-payload-app',
      private: true,
      type: 'module',
      dependencies: {
        '@third-party/ios-map': '1.0.0',
        'pure-js': '1.0.0',
      },
    });

    createFakeIosPackage(appRoot, '@third-party/ios-map', {
      swiftFiles: ['src/MapView.swift', 'src/Nested/MapPin.swift'],
      objcFiles: ['objc/Bridge.mm', 'objc/Bridge.h'],
      headerFiles: ['include/MapAbi.h'],
      podspec: 'NsMap.podspec',
      podfile: true,
      xcframework: 'Frameworks/MapSDK.xcframework',
      moduleMap: true,
    });
    createFakeIosPackage(appRoot, 'pure-js');

    const discovered = discoverNativePlatformPackages(appRoot, 'ios');
    expect(discovered).toHaveLength(1);
    const pkg = discovered[0]!;
    expect(pkg.packageName).toBe('@third-party/ios-map');
    expect(pkg.hasIos).toBe(true);
    expect(pkg.hasSwiftSources).toBe(true);
    expect(pkg.swiftFiles).toEqual(['src/MapView.swift', 'src/Nested/MapPin.swift']);
    expect(pkg.objcFiles).toEqual(['objc/Bridge.h', 'objc/Bridge.mm']);
    expect(pkg.headerFiles).toEqual(['include/MapAbi.h']);
    expect(pkg.podspecFiles).toEqual(['NsMap.podspec']);
    expect(pkg.hasPodfile).toBe(true);
    expect(pkg.xcframeworks).toEqual(['Frameworks/MapSDK.xcframework']);
    expect(pkg.hasModuleMap).toBe(true);

    const manifest = buildWireManifest(appRoot, 'ios');
    expect(manifest.targetPlatform).toBe('ios');
    expect(manifest.packages[0]?.swiftFiles).toEqual(['src/MapView.swift', 'src/Nested/MapPin.swift']);
    expect(manifest.packages[0]?.xcframeworks).toEqual(['Frameworks/MapSDK.xcframework']);
    expect(JSON.stringify(manifest)).not.toContain(appRoot);

    const scriptPkgs = script.discoverIosPlatformPackages(appRoot);
    expect(scriptPkgs.map((p) => p.name)).toEqual(['@third-party/ios-map']);
    const podfile = script.generatePodfile({ targetName: 'MyApp', discoveredPackages: scriptPkgs });
    expect(podfile).toContain("pod 'NsMap', :path => 'Vendor/third-party_ios-map");
    const plist = script.generateInfoPlist({
      bundleId: 'org.nativescript.experiment.myapp',
      appName: 'My & App',
    });
    expect(plist).toContain('org.nativescript.experiment.myapp');
    expect(plist).toContain('My &amp; App');
  });

  it('keeps standard-only free of Mason, supports hybrid, and auto-discovers optional plugins only when installed', async () => {
    const script = await loadBuildIosScript();

    // 1. Standard-only + optional collection-view (no Mason, no image-cache)
    const standardApp = createTempDir('ns-ios-standard-');
    writeJson(join(standardApp, 'package.json'), {
      name: 'standard-ios-app',
      private: true,
      type: 'module',
      dependencies: {
        '@ns-experiment/compat': '0.1.0',
        '@ns-experiment/widget-collection-view': '0.1.0',
      },
    });
    createFakeIosPackage(standardApp, '@ns-experiment/compat', {
      swiftFiles: ['src/NsStandardIosBackend.swift'],
    });
    createFakeIosPackage(standardApp, '@ns-experiment/widget-collection-view', {
      swiftFiles: ['src/NsCollectionViewIos.swift'],
    });

    const stdPlugin = nsExperimentPlugin({ platform: 'ios', root: standardApp });
    expect(stdPlugin.getNativePlatformPackages().map((p) => p.packageName)).toEqual([
      '@ns-experiment/compat',
      '@ns-experiment/widget-collection-view',
    ]);
    expect(script.discoverIosPlatformPackages(standardApp, 'compat').map((p) => p.name)).toEqual([
      '@ns-experiment/compat',
      '@ns-experiment/widget-collection-view',
    ]);

    // 2. Hybrid + image-cache (compat + layout-mason + collection-view + image-cache)
    const hybridApp = createTempDir('ns-ios-hybrid-');
    writeJson(join(hybridApp, 'package.json'), {
      name: 'hybrid-ios-app',
      private: true,
      type: 'module',
      dependencies: {
        '@ns-experiment/compat': '0.1.0',
        '@ns-experiment/layout-mason': '0.1.0',
        '@ns-experiment/widget-collection-view': '0.1.0',
        '@ns-experiment/image-cache': '0.1.0',
      },
    });
    createFakeIosPackage(hybridApp, '@ns-experiment/compat', {
      swiftFiles: ['src/NsStandardIosBackend.swift'],
    });
    createFakeIosPackage(hybridApp, '@ns-experiment/layout-mason', {
      swiftFiles: ['src/NsMasonIosBackend.swift'],
      xcframework: 'MasonKit.xcframework',
    });
    createFakeIosPackage(hybridApp, '@ns-experiment/widget-collection-view', {
      swiftFiles: ['src/NsCollectionViewIos.swift'],
    });
    createFakeIosPackage(hybridApp, '@ns-experiment/image-cache', {
      swiftFiles: ['src/NsImageCacheIos.swift'],
    });

    // --backend=standard excludes layout-mason while keeping optional widget plugins
    const stdOverride = script.discoverIosPlatformPackages(
      hybridApp,
      script.resolveBackendPreset('standard'),
    );
    expect(stdOverride.map((p) => p.name)).toEqual([
      '@ns-experiment/compat',
      '@ns-experiment/image-cache',
      '@ns-experiment/widget-collection-view',
    ]);

    // --backend=hybrid includes both compat and layout-mason plus optional plugins
    const hybridOverride = script.discoverIosPlatformPackages(
      hybridApp,
      script.resolveBackendPreset('hybrid'),
    );
    expect(hybridOverride.map((p) => p.name)).toEqual([
      '@ns-experiment/compat',
      '@ns-experiment/image-cache',
      '@ns-experiment/layout-mason',
      '@ns-experiment/widget-collection-view',
    ]);

    // --backend=none excludes everything
    expect(
      script.discoverIosPlatformPackages(hybridApp, script.resolveBackendPreset('none')),
    ).toEqual([]);
  });

  it('CLI build-ios-app.mjs --dry-run-discovery runs cleanly on every OS and prints zero Mason for --backend=standard', () => {
    const appRoot = createTempDir('ns-ios-cli-');
    writeJson(join(appRoot, 'package.json'), {
      name: 'cli-ios-app',
      private: true,
      type: 'module',
      dependencies: {
        '@ns-experiment/compat': '0.1.0',
        '@ns-experiment/layout-mason': '0.1.0',
        '@ns-experiment/widget-collection-view': '0.1.0',
      },
    });
    createFakeIosPackage(appRoot, '@ns-experiment/compat', {
      swiftFiles: ['src/NsStandardIosBackend.swift'],
    });
    createFakeIosPackage(appRoot, '@ns-experiment/layout-mason', {
      swiftFiles: ['src/NsMasonIosBackend.swift'],
      xcframework: 'MasonKit.xcframework',
    });
    createFakeIosPackage(appRoot, '@ns-experiment/widget-collection-view', {
      swiftFiles: ['src/NsCollectionViewIos.swift'],
    });

    const stdout = execFileSync(
      process.execPath,
      [
        buildIosScriptPath,
        appRoot,
        '--bundle-id=org.nativescript.experiment.cli',
        '--app-name=CLI iOS',
        '--backend=standard',
        '--simulator',
        '--dry-run-discovery',
      ],
      { encoding: 'utf8' },
    );

    expect(stdout).toContain('Auto-discovered native iOS packages (2):');
    expect(stdout).toContain('Mason included: no');
    expect(stdout).toContain('@ns-experiment/compat');
    expect(stdout).toContain('@ns-experiment/widget-collection-view');
    expect(stdout).not.toContain('@ns-experiment/layout-mason');
  });
});
