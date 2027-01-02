import { mkdirSync, mkdtempSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { afterEach, describe, expect, it } from 'vitest';
import {
  LAYOUT_BACKEND_SPI,
  PlatformMismatchError,
  WIDGET_PLUGIN_SPI,
  buildWireManifest,
  discoverNativePlatformPackages,
  emitNativePluginRegistry,
  inspectPackage,
  nsExperimentPlugin,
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
    rmSync(tempDirs.pop()!, { recursive: true, force: true });
  }
});

describe('multi-platform companion packages & symmetric native discovery', () => {
  it('throws PlatformMismatchError when an Android-only native widget is imported on Windows or Linux (even with generic exports)', () => {
    const appRoot = createTempDir('ns-android-only-mismatch-');
    writeJson(join(appRoot, 'package.json'), {
      name: 'desktop-mismatch-app',
      private: true,
      type: 'module',
      dependencies: {
        '@acme/widget-camera': '1.0.0',
      },
    });

    const camDir = join(appRoot, 'node_modules/@acme/widget-camera');
    writeJson(join(camDir, 'package.json'), {
      name: '@acme/widget-camera',
      version: '1.0.0',
      exports: {
        '.': {
          android: './src/index.js',
          windows: './src/index.js',
          linux: './src/index.js',
          default: './src/index.js',
        },
      },
    });
    writeText(join(camDir, 'src/index.js'), 'export const Camera = "camera";\n');
    writeText(
      join(camDir, 'platforms/android/src/main/java/com/acme/CameraPlugin.kt'),
      'package com.acme\nclass CameraPlugin\n',
    );
    writeText(
      join(camDir, 'platforms/android/src/main/resources/META-INF/services', WIDGET_PLUGIN_SPI),
      'com.acme.CameraPlugin\n',
    );
    writeText(
      join(appRoot, 'src/main.ts'),
      `import { Camera } from '@acme/widget-camera';\nexport { Camera };\n`,
    );

    const winPlugin = nsExperimentPlugin({
      platform: 'windows',
      root: appRoot,
      entries: ['src/main.ts'],
    });
    expect(() => winPlugin.getRegistrySnapshot()).toThrow(PlatformMismatchError);

    const linuxPlugin = nsExperimentPlugin({
      platform: 'linux',
      root: appRoot,
      entries: ['src/main.ts'],
    });
    expect(() => linuxPlugin.getRegistrySnapshot()).toThrow(PlatformMismatchError);

    const androidPlugin = nsExperimentPlugin({
      platform: 'android',
      root: appRoot,
      entries: ['src/main.ts'],
    });
    expect(() => androidPlugin.getRegistrySnapshot()).not.toThrow();
  });

  it('satisfies Windows and Linux platform support automatically when companion <pkg>-windows / <pkg>-linux packages are installed', () => {
    const appRoot = createTempDir('ns-companion-os-');
    writeJson(join(appRoot, 'package.json'), {
      name: 'companion-desktop-app',
      private: true,
      type: 'module',
      dependencies: {
        '@acme/widget-camera': '1.0.0',
        '@acme/widget-camera-windows': '1.0.0',
        '@acme/widget-camera-linux': '1.0.0',
      },
    });

    // Base Android-only native widget
    const baseDir = join(appRoot, 'node_modules/@acme/widget-camera');
    writeJson(join(baseDir, 'package.json'), {
      name: '@acme/widget-camera',
      version: '1.0.0',
      exports: { '.': './src/index.js' },
    });
    writeText(join(baseDir, 'src/index.js'), 'export const Camera = "camera";\n');
    writeText(
      join(baseDir, 'platforms/android/src/main/java/com/acme/CameraPlugin.kt'),
      'package com.acme\nclass CameraPlugin\n',
    );

    // Windows companion package
    const winDir = join(appRoot, 'node_modules/@acme/widget-camera-windows');
    writeJson(join(winDir, 'package.json'), {
      name: '@acme/widget-camera-windows',
      version: '1.0.0',
      exports: { '.': './src/index.js' },
    });
    writeText(join(winDir, 'src/index.js'), 'export const win = true;\n');
    writeText(
      join(winDir, 'platforms/windows/CMakeLists.txt'),
      'add_library(acme_camera STATIC src/CameraWin32Plugin.cpp)\n',
    );
    writeText(
      join(winDir, 'platforms/windows/src/CameraWin32Plugin.cpp'),
      'NS_REGISTER_WIDGET_PLUGIN("acme/Camera", CameraWin32Plugin)\n',
    );
    writeText(join(winDir, 'platforms/windows/acme_camera.lib'), 'fake-lib');

    // Linux companion package
    const linDir = join(appRoot, 'node_modules/@acme/widget-camera-linux');
    writeJson(join(linDir, 'package.json'), {
      name: '@acme/widget-camera-linux',
      version: '1.0.0',
      exports: { '.': './src/index.js' },
    });
    writeText(join(linDir, 'src/index.js'), 'export const linux = true;\n');
    writeText(
      join(linDir, 'platforms/linux/CMakeLists.txt'),
      'add_library(acme_camera STATIC src/CameraGtk4Plugin.cpp)\n',
    );
    writeText(
      join(linDir, 'platforms/linux/src/CameraGtk4Plugin.cpp'),
      'class CameraGtk4Plugin : public NsDesktopWidgetPlugin {};\n',
    );
    writeText(join(linDir, 'platforms/linux/libacme_camera.a'), 'fake-a');

    writeText(
      join(appRoot, 'src/main.ts'),
      `import { Camera } from '@acme/widget-camera';\nexport { Camera };\n`,
    );

    const deps = resolveProjectDependencies(appRoot);
    const camInfo = deps.get('@acme/widget-camera')!;
    expect(camInfo.platforms).toEqual(['android', 'linux', 'windows']);
    expect(camInfo.signals.companionPackages).toEqual([
      '@acme/widget-camera-linux',
      '@acme/widget-camera-windows',
    ]);

    // Windows & Linux builds pass cleanly with zero custom manifests!
    const winPlugin = nsExperimentPlugin({
      platform: 'windows',
      root: appRoot,
      entries: ['src/main.ts'],
    });
    expect(() => winPlugin.getRegistrySnapshot()).not.toThrow();

    const linuxPlugin = nsExperimentPlugin({
      platform: 'linux',
      root: appRoot,
      entries: ['src/main.ts'],
    });
    expect(() => linuxPlugin.getRegistrySnapshot()).not.toThrow();

    // macOS has no native dir and no companion -> still fails honestly!
    const macPlugin = nsExperimentPlugin({
      platform: 'macos',
      root: appRoot,
      entries: ['src/main.ts'],
    });
    expect(() => macPlugin.getRegistrySnapshot()).toThrow(PlatformMismatchError);

    // Direct validatePlatformSupport also respects companion packages passed in pool
    const rawBase = inspectPackage(baseDir);
    const rawWin = inspectPackage(winDir);
    expect(rawBase.platforms).toEqual(['android']);
    expect(() => validatePlatformSupport([rawBase], 'windows')).toThrow(
      PlatformMismatchError,
    );
    expect(() =>
      validatePlatformSupport([rawBase], 'windows', [rawBase, rawWin]),
    ).not.toThrow();
  });

  it('satisfies platform support when a differently-named companion declares the same widget plugin ID', () => {
    const appRoot = createTempDir('ns-companion-id-');
    writeJson(join(appRoot, 'package.json'), {
      name: 'shared-id-companion-app',
      private: true,
      type: 'module',
      dependencies: {
        '@acme/ns-chart': '1.0.0',
        '@community/win32-chart-provider': '1.0.0',
      },
    });

    const chartDir = join(appRoot, 'node_modules/@acme/ns-chart');
    writeJson(join(chartDir, 'package.json'), {
      name: '@acme/ns-chart',
      version: '1.0.0',
    });
    writeText(
      join(chartDir, 'platforms/android/src/main/java/com/acme/ChartPlugin.kt'),
      'class ChartPlugin { override val widgetTypeName = "acme/Chart" }\n',
    );
    writeText(
      join(chartDir, 'platforms/android/src/main/resources/META-INF/services', WIDGET_PLUGIN_SPI),
      'com.acme.ChartPlugin\n',
    );

    const winProviderDir = join(
      appRoot,
      'node_modules/@community/win32-chart-provider',
    );
    writeJson(join(winProviderDir, 'package.json'), {
      name: '@community/win32-chart-provider',
      version: '1.0.0',
    });
    writeText(
      join(winProviderDir, 'platforms/windows/src/WinChart.cpp'),
      'NS_REGISTER_WIDGET_PLUGIN("acme/Chart", Win32ChartPlugin)\n',
    );

    const deps = resolveProjectDependencies(appRoot);
    const chartInfo = deps.get('@acme/ns-chart')!;
    expect(chartInfo.platforms).toEqual(['android', 'windows']);
    expect(chartInfo.signals.companionPackages).toEqual([
      '@community/win32-chart-provider',
    ]);
  });

  it('discovers Windows, Linux, iOS, macOS, and Android native plugins symmetrically and emits deterministic build-time registries', () => {
    const appRoot = createTempDir('ns-symmetric-all-os-');
    writeJson(join(appRoot, 'package.json'), {
      name: 'symmetric-all-os-app',
      private: true,
      type: 'module',
      dependencies: {
        '@acme/multi-widget': '1.0.0',
        '@acme/multi-widget-windows': '1.0.0',
        '@acme/custom-layout': '1.0.0',
      },
    });

    // Multi-platform widget with Android, Linux, iOS, macOS
    const widgetDir = join(appRoot, 'node_modules/@acme/multi-widget');
    writeJson(join(widgetDir, 'package.json'), {
      name: '@acme/multi-widget',
      version: '1.0.0',
    });
    writeText(
      join(widgetDir, 'platforms/android/src/main/java/com/acme/MultiWidget.kt'),
      'package com.acme\nclass MultiWidget\n',
    );
    writeText(
      join(widgetDir, 'platforms/android/src/main/resources/META-INF/services', WIDGET_PLUGIN_SPI),
      'com.acme.MultiWidget\n',
    );
    writeText(
      join(widgetDir, 'platforms/linux/CMakeLists.txt'),
      'add_library(multi_widget STATIC src/MultiWidgetGtk.cpp)\n',
    );
    writeText(
      join(widgetDir, 'platforms/linux/src/MultiWidgetGtk.cpp'),
      'class MultiWidgetGtkPlugin : public NsDesktopWidgetPlugin {};\n',
    );
    writeText(
      join(widgetDir, 'platforms/linux/src/MultiWidgetGtk.h'),
      '#pragma once\n',
    );
    writeText(join(widgetDir, 'platforms/linux/libmulti_widget.a'), 'fake-a');
    writeText(
      join(widgetDir, 'platforms/ios/Package.swift'),
      '// swift-tools-version:5.9\n',
    );
    writeText(
      join(widgetDir, 'platforms/ios/Sources/MultiWidgetIOS.swift'),
      'public final class MultiWidgetIOSPlugin: NsWidgetPlugin {}\n',
    );
    writeText(
      join(widgetDir, 'platforms/ios/Frameworks/MultiCore.xcframework/Info.plist'),
      '<plist/>\n',
    );
    writeText(
      join(widgetDir, 'platforms/macos/Package.swift'),
      '// swift-tools-version:5.9\n',
    );
    writeText(
      join(widgetDir, 'platforms/macos/Sources/MultiWidgetMac.swift'),
      'public final class MultiWidgetMacPlugin: NsWidgetPlugin {}\n',
    );

    // Windows companion package for @acme/multi-widget
    const winCompanionDir = join(
      appRoot,
      'node_modules/@acme/multi-widget-windows',
    );
    writeJson(join(winCompanionDir, 'package.json'), {
      name: '@acme/multi-widget-windows',
      version: '1.0.0',
    });
    writeText(
      join(winCompanionDir, 'platforms/windows/CMakeLists.txt'),
      'add_library(multi_widget_win STATIC src/MultiWidgetWin32.cpp)\n',
    );
    writeText(
      join(winCompanionDir, 'platforms/windows/src/MultiWidgetWin32.cpp'),
      'NS_REGISTER_WIDGET_PLUGIN("acme/MultiWidget", MultiWidgetWin32Plugin)\n',
    );
    writeText(join(winCompanionDir, 'build/multi_widget_win.node'), 'fake-node');

    // Cross-platform layout backend
    const layoutDir = join(appRoot, 'node_modules/@acme/custom-layout');
    writeJson(join(layoutDir, 'package.json'), {
      name: '@acme/custom-layout',
      version: '1.0.0',
    });
    writeText(
      join(layoutDir, 'platforms/android/src/main/resources/META-INF/services', LAYOUT_BACKEND_SPI),
      'com.acme.CustomAndroidLayout\n',
    );
    writeText(
      join(layoutDir, 'platforms/windows/src/CustomWinLayout.cpp'),
      'NS_REGISTER_LAYOUT_BACKEND(CustomWinLayoutBackend)\n',
    );
    writeText(
      join(layoutDir, 'platforms/linux/src/CustomLinuxLayout.cpp'),
      'class CustomLinuxLayoutBackend : public NsLayoutBackend {};\n',
    );
    writeText(
      join(layoutDir, 'platforms/ios/Sources/CustomIOSLayout.swift'),
      'public class CustomIOSLayoutBackend: NsLayoutBackend {}\n',
    );

    // 1. Windows discovery + C++ registry emission
    const winPkgs = discoverNativePlatformPackages(appRoot, 'windows');
    expect(winPkgs.map((p) => p.packageName)).toEqual([
      '@acme/custom-layout',
      '@acme/multi-widget-windows',
    ]);
    const winWidgetPkg = winPkgs[1]!;
    expect(winWidgetPkg.hasWindows).toBe(true);
    expect(winWidgetPkg.hasCMakeLists).toBe(true);
    expect(winWidgetPkg.nativeSources).toEqual(['src/MultiWidgetWin32.cpp']);
    expect(winWidgetPkg.nativeLibraries).toEqual(['build/multi_widget_win.node']);
    expect(winWidgetPkg.companionOf).toBe('@acme/multi-widget');
    expect(winWidgetPkg.widgetPlugins).toEqual(['MultiWidgetWin32Plugin']);
    expect(winWidgetPkg.kind).toBe('widget');

    const winManifest = buildWireManifest(appRoot, 'windows');
    const winRegistry = emitNativePluginRegistry(winManifest, 'windows');
    expect(winRegistry.format).toBe('cpp');
    expect(Object.keys(winRegistry.files)).toEqual([
      'ns_native_plugin_registry.generated.h',
      'ns_native_plugins.generated.cmake',
    ]);
    expect(winRegistry.code).toContain('CustomWinLayoutBackend');
    expect(winRegistry.code).toContain('MultiWidgetWin32Plugin');
    expect(winRegistry.code).toContain('registerAllNativePlugins');
    expect(winRegistry.code).not.toContain(appRoot);
    // Deterministic check: calling twice produces identical output
    expect(emitNativePluginRegistry(winManifest, 'windows')).toEqual(winRegistry);

    // 2. Linux discovery + C++ registry emission
    const linuxPkgs = discoverNativePlatformPackages(appRoot, 'linux');
    expect(linuxPkgs.map((p) => p.packageName)).toEqual([
      '@acme/custom-layout',
      '@acme/multi-widget',
    ]);
    const linuxWidgetPkg = linuxPkgs[1]!;
    expect(linuxWidgetPkg.hasLinux).toBe(true);
    expect(linuxWidgetPkg.hasCMakeLists).toBe(true);
    expect(linuxWidgetPkg.nativeSources).toEqual([
      'src/MultiWidgetGtk.cpp',
      'src/MultiWidgetGtk.h',
    ]);
    expect(linuxWidgetPkg.nativeLibraries).toEqual(['libmulti_widget.a']);
    expect(linuxWidgetPkg.widgetPlugins).toEqual(['MultiWidgetGtkPlugin']);

    const linuxManifest = buildWireManifest(appRoot, 'linux');
    const linuxRegistry = emitNativePluginRegistry(linuxManifest, 'linux');
    expect(linuxRegistry.format).toBe('cpp');
    expect(linuxRegistry.code).toContain('CustomLinuxLayoutBackend');
    expect(linuxRegistry.code).toContain('MultiWidgetGtkPlugin');
    expect(linuxRegistry.files['ns_native_plugins.generated.cmake']).toContain(
      '@acme/multi-widget:libmulti_widget.a',
    );

    // 3. iOS discovery + Swift registry emission
    const iosPkgs = discoverNativePlatformPackages(appRoot, 'ios');
    expect(iosPkgs.map((p) => p.packageName)).toEqual([
      '@acme/custom-layout',
      '@acme/multi-widget',
    ]);
    const iosWidgetPkg = iosPkgs[1]!;
    expect(iosWidgetPkg.hasIos).toBe(true);
    expect(iosWidgetPkg.hasPackageSwift).toBe(true);
    expect(iosWidgetPkg.swiftSources).toEqual(['Sources/MultiWidgetIOS.swift']);
    expect(iosWidgetPkg.xcframeworks).toEqual(['MultiCore.xcframework']);
    expect(iosWidgetPkg.widgetPlugins).toEqual(['MultiWidgetIOSPlugin']);

    const iosManifest = buildWireManifest(appRoot, 'ios');
    const iosRegistry = emitNativePluginRegistry(iosManifest, 'ios');
    expect(iosRegistry.format).toBe('swift');
    expect(Object.keys(iosRegistry.files)).toEqual([
      'NsNativePluginRegistry.generated.swift',
    ]);
    expect(iosRegistry.code).toContain('public enum NsGeneratedPluginRegistry');
    expect(iosRegistry.code).toContain('CustomIOSLayoutBackend()');
    expect(iosRegistry.code).toContain('MultiWidgetIOSPlugin()');
    expect(iosRegistry.code).not.toContain(appRoot);

    // 4. macOS discovery + Swift registry emission
    const macManifest = buildWireManifest(appRoot, 'macos');
    const macRegistry = emitNativePluginRegistry(macManifest, 'macos');
    expect(macRegistry.format).toBe('swift');
    expect(macRegistry.code).toContain('MultiWidgetMacPlugin()');

    // 5. Android META-INF/services emission
    const androidManifest = buildWireManifest(appRoot, 'android');
    const androidRegistry = emitNativePluginRegistry(androidManifest, 'android');
    expect(androidRegistry.format).toBe('meta-inf-services');
    expect(
      androidRegistry.files[`META-INF/services/${LAYOUT_BACKEND_SPI}`],
    ).toBe('com.acme.CustomAndroidLayout\n');
    expect(
      androidRegistry.files[`META-INF/services/${WIDGET_PLUGIN_SPI}`],
    ).toBe('com.acme.MultiWidget\n');
  });
});
