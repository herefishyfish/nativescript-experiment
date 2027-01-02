import { resolve } from 'node:path';
import { describe, expect, it } from 'vitest';
import {
  PlatformMismatchError,
  assignDeterministicOpcodes,
  buildWireManifestFromPackages,
  discoverNativePlatformPackages,
  emitNativePluginRegistry,
  inspectPackage,
  nsExperimentPlugin,
  resolveProjectDependencies,
  validatePlatformSupport,
} from '../src/index.js';

describe('zero-manifest inspection of real workspace widget packages', () => {
  const packagesRoot = resolve(import.meta.dirname, '..', '..', '..');

  it('infers android/ios/macos platforms, AOT compatibility, and canonical opcodes for widget-view, widget-text, widget-image', () => {
    const viewPkg = inspectPackage(resolve(packagesRoot, 'widgets', 'view'));
    const textPkg = inspectPackage(resolve(packagesRoot, 'widgets', 'text'));
    const imagePkg = inspectPackage(resolve(packagesRoot, 'widgets', 'image'));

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

  it('honestly reports per-OS native support for split Wave A packages (collection-view, media, navigation, image-cache, canvas)', () => {
    const collectionAndroidPkg = inspectPackage(
      resolve(packagesRoot, 'widgets', 'collection-view', 'android'),
    );
    const collectionIosPkg = inspectPackage(
      resolve(packagesRoot, 'widgets', 'collection-view', 'ios'),
    );
    const mediaAndroidPkg = inspectPackage(resolve(packagesRoot, 'widgets', 'media', 'android'));
    const mediaIosPkg = inspectPackage(resolve(packagesRoot, 'widgets', 'media', 'ios'));
    const mediaWinPkg = inspectPackage(resolve(packagesRoot, 'widgets', 'media', 'windows'));
    const mediaLinuxPkg = inspectPackage(resolve(packagesRoot, 'widgets', 'media', 'linux'));
    const navAndroidPkg = inspectPackage(resolve(packagesRoot, 'widgets', 'navigation', 'android'));
    const navIosPkg = inspectPackage(resolve(packagesRoot, 'widgets', 'navigation', 'ios'));
    const navWinPkg = inspectPackage(resolve(packagesRoot, 'widgets', 'navigation', 'windows'));
    const navLinuxPkg = inspectPackage(resolve(packagesRoot, 'widgets', 'navigation', 'linux'));
    const imgWinPkg = inspectPackage(resolve(packagesRoot, 'runtime', 'image-cache', 'windows'));
    const imgLinuxPkg = inspectPackage(resolve(packagesRoot, 'runtime', 'image-cache', 'linux'));
    const canvasWinPkg = inspectPackage(resolve(packagesRoot, 'widgets', 'canvas', 'windows'));
    const canvasLinuxPkg = inspectPackage(resolve(packagesRoot, 'widgets', 'canvas', 'linux'));

    for (const pkg of [collectionAndroidPkg, mediaAndroidPkg, navAndroidPkg]) {
      expect(pkg.isUniversal).toBe(false);
      expect(pkg.signals.platformDirs).toEqual(['android']);
      expect(pkg.platforms).toEqual(['android']);
      expect(() => validatePlatformSupport([pkg], 'android')).not.toThrow();
      expect(() => validatePlatformSupport([pkg], 'windows')).toThrow(PlatformMismatchError);
    }
    for (const pkg of [collectionIosPkg, mediaIosPkg, navIosPkg]) {
      expect(pkg.isUniversal).toBe(false);
      expect(pkg.signals.platformDirs).toEqual(['ios']);
      expect(pkg.platforms).toEqual(['ios']);
      expect(() => validatePlatformSupport([pkg], 'ios')).not.toThrow();
      expect(() => validatePlatformSupport([pkg], 'linux')).toThrow(PlatformMismatchError);
    }
    for (const pkg of [mediaWinPkg, navWinPkg, imgWinPkg, canvasWinPkg]) {
      expect(pkg.isUniversal).toBe(false);
      expect(pkg.signals.platformDirs).toEqual(['windows']);
      expect(pkg.platforms).toEqual(['windows']);
      expect(() => validatePlatformSupport([pkg], 'windows')).not.toThrow();
      expect(() => validatePlatformSupport([pkg], 'linux')).toThrow(PlatformMismatchError);
    }
    for (const pkg of [mediaLinuxPkg, navLinuxPkg, imgLinuxPkg, canvasLinuxPkg]) {
      expect(pkg.isUniversal).toBe(false);
      expect(pkg.signals.platformDirs).toEqual(['linux']);
      expect(pkg.platforms).toEqual(['linux']);
      expect(() => validatePlatformSupport([pkg], 'linux')).not.toThrow();
      expect(() => validatePlatformSupport([pkg], 'windows')).toThrow(PlatformMismatchError);
    }

    expect(imgWinPkg.signals.nativePluginIds).toContain('ns/ImageCache');
    expect(imgLinuxPkg.signals.nativePluginIds).toContain('ns/ImageCache');
    expect(mediaWinPkg.signals.nativePluginIds).toContain('ns/VideoPlayer');
    expect(mediaWinPkg.signals.nativePluginIds).toContain('ns/ImageViewer');
    expect(mediaLinuxPkg.signals.nativePluginIds).toContain('ns/VideoPlayer');
    expect(mediaLinuxPkg.signals.nativePluginIds).toContain('ns/ImageViewer');
    expect(navWinPkg.signals.nativePluginIds).toContain('ns/ActionBar');
    expect(navWinPkg.signals.nativePluginIds).toContain('ns/FragmentHost');
    expect(navLinuxPkg.signals.nativePluginIds).toContain('ns/ActionBar');
    expect(navLinuxPkg.signals.nativePluginIds).toContain('ns/FragmentHost');
    expect(canvasWinPkg.signals.nativePluginIds).toContain('ns/Canvas');
    expect(canvasLinuxPkg.signals.nativePluginIds).toContain('ns/Canvas');
  });

  it('validates real workspace @ns-experiment/core and @ns-experiment/compat cleanly on android, ios, windows, and linux', () => {
    const corePkg = inspectPackage(resolve(packagesRoot, 'runtime', 'core'));
    const compatPkg = inspectPackage(resolve(packagesRoot, 'runtime', 'compat', 'core'));
    const compatAndroidPkg = inspectPackage(resolve(packagesRoot, 'runtime', 'compat', 'android'));
    const compatIosPkg = inspectPackage(resolve(packagesRoot, 'runtime', 'compat', 'ios'));
    const hostWinPkg = inspectPackage(resolve(packagesRoot, 'hosts', 'windows'));
    const hostLinuxPkg = inspectPackage(resolve(packagesRoot, 'hosts', 'linux'));
    const hostAndroidPkg = inspectPackage(resolve(packagesRoot, 'hosts', 'android'));
    const hostIosPkg = inspectPackage(resolve(packagesRoot, 'hosts', 'ios'));

    // @ns-experiment/core is pure cross-platform TS (Android widget plugins live in host-android)
    expect(corePkg.isUniversal).toBe(true);
    expect(corePkg.signals.platformDirs).toEqual([]);
    expect(corePkg.platforms).toEqual(['android', 'ios', 'linux', 'macos', 'windows']);

    // @ns-experiment/compat is pure TS with per-OS native companions (compat-android, compat-ios)
    expect(compatPkg.kind).toBe('compat');
    expect(compatPkg.platforms).toContain('android');
    expect(compatPkg.platforms).toContain('ios');
    expect(compatPkg.platforms).toContain('windows');
    expect(compatPkg.platforms).toContain('linux');
    expect(compatAndroidPkg.platforms).toEqual(['android']);
    expect(compatIosPkg.platforms).toEqual(['ios']);
    expect(hostIosPkg.platforms).toEqual(['ios']);

    // Standalone [core, compat] passes on android, ios, windows, and linux
    for (const plat of ['android', 'ios', 'windows', 'linux'] as const) {
      expect(() => validatePlatformSupport([corePkg, compatPkg], plat)).not.toThrow();
    }

    // With platform host + compat companion packages
    expect(() =>
      validatePlatformSupport([corePkg, compatPkg, compatAndroidPkg, hostAndroidPkg], 'android'),
    ).not.toThrow();
    expect(() =>
      validatePlatformSupport([corePkg, compatPkg, compatIosPkg, hostIosPkg], 'ios'),
    ).not.toThrow();
    expect(() =>
      validatePlatformSupport([corePkg, compatPkg, hostWinPkg], 'windows'),
    ).not.toThrow();
    expect(() =>
      validatePlatformSupport([corePkg, compatPkg, hostLinuxPkg], 'linux'),
    ).not.toThrow();
  });

  it('auto-discovers real Android/Windows/Linux CollectionView companion plugins and validates apps/demo-desktop on both desktop OSes', () => {
    const repoRoot = resolve(packagesRoot, '..');
    const demoDesktopRoot = resolve(repoRoot, 'apps', 'demo-desktop');

    const winCompanion = inspectPackage(
      resolve(packagesRoot, 'widgets', 'collection-view', 'windows'),
    );
    const linuxCompanion = inspectPackage(
      resolve(packagesRoot, 'widgets', 'collection-view', 'linux'),
    );
    const baseCollection = inspectPackage(
      resolve(packagesRoot, 'widgets', 'collection-view', 'core'),
    );

    expect(winCompanion.platforms).toEqual(['windows']);
    expect(winCompanion.signals.nativePluginIds).toContain('ns/CollectionView');
    expect(winCompanion.signals.nativePluginIds).toContain('NsWinUICollectionViewPlugin');

    expect(linuxCompanion.platforms).toEqual(['linux']);
    expect(linuxCompanion.signals.nativePluginIds).toContain('ns/CollectionView');
    expect(linuxCompanion.signals.nativePluginIds).toContain('NsGtk4CollectionViewPlugin');

    // Companion pool satisfies Windows & Linux for @ns-experiment/widget-collection-view
    expect(() =>
      validatePlatformSupport(
        [baseCollection],
        'windows',
        [baseCollection, winCompanion],
      ),
    ).not.toThrow();
    expect(() =>
      validatePlatformSupport(
        [baseCollection],
        'linux',
        [baseCollection, linuxCompanion],
      ),
    ).not.toThrow();

    // Real apps/demo-desktop dependency graph resolves companions and passes validation on BOTH windows and linux!
    const demoDeps = resolveProjectDependencies(demoDesktopRoot);
    const resolvedCollection = demoDeps.get('@ns-experiment/widget-collection-view');
    expect(resolvedCollection).toBeDefined();
    expect(resolvedCollection!.platforms).toEqual(['android', 'linux', 'windows']);
    expect(resolvedCollection!.signals.companionPackages).toEqual([
      '@ns-experiment/widget-collection-view-linux',
      '@ns-experiment/widget-collection-view-windows',
    ]);

    const winPlugin = nsExperimentPlugin({
      platform: 'windows',
      root: demoDesktopRoot,
    });
    expect(() => winPlugin.getRegistrySnapshot()).not.toThrow();

    const linuxPlugin = nsExperimentPlugin({
      platform: 'linux',
      root: demoDesktopRoot,
    });
    expect(() => linuxPlugin.getRegistrySnapshot()).not.toThrow();

    // Zero-manifest native discovery finds the Win32 & GTK4 plugins and emits C++ registries
    const winNativePkgs = discoverNativePlatformPackages(demoDesktopRoot, 'windows').filter(
      (p) => p.packageName !== '@ns-experiment/host-windows' && p.widgetPlugins.length > 0,
    );
    expect(winNativePkgs.map((p) => p.packageName)).toContain(
      '@ns-experiment/widget-collection-view-windows',
    );
    const winReg = emitNativePluginRegistry(
      buildWireManifestFromPackages('windows', winNativePkgs),
      'windows',
    );
    expect(winReg.code).toContain('ns_create_widget_plugin_NsWinUICollectionViewPlugin');

    const linuxNativePkgs = discoverNativePlatformPackages(demoDesktopRoot, 'linux').filter(
      (p) => p.packageName !== '@ns-experiment/host-linux' && p.widgetPlugins.length > 0,
    );
    expect(linuxNativePkgs.map((p) => p.packageName)).toContain(
      '@ns-experiment/widget-collection-view-linux',
    );
    const linuxReg = emitNativePluginRegistry(
      buildWireManifestFromPackages('linux', linuxNativePkgs),
      'linux',
    );
    expect(linuxReg.code).toContain('ns_create_widget_plugin_NsGtk4CollectionViewPlugin');

    // Workspace-root discovery also finds both plugins without hardcoding
    const wsWin = discoverNativePlatformPackages(repoRoot, 'windows', {
      includeWorkspacePackages: true,
    });
    expect(wsWin.map((p) => p.packageName)).toContain(
      '@ns-experiment/widget-collection-view-windows',
    );
    const wsLinux = discoverNativePlatformPackages(repoRoot, 'linux', {
      includeWorkspacePackages: true,
    });
    expect(wsLinux.map((p) => p.packageName)).toContain(
      '@ns-experiment/widget-collection-view-linux',
    );
  });
});
