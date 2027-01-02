import { execFileSync } from 'node:child_process';
import {
  mkdirSync,
  mkdtempSync,
  readFileSync,
  rmSync,
  symlinkSync,
  writeFileSync,
} from 'node:fs';
import { tmpdir } from 'node:os';
import { join, resolve } from 'node:path';
import { pathToFileURL } from 'node:url';
import { build } from 'vite';
import { afterEach, describe, expect, it } from 'vitest';
import {
  LAYOUT_BACKEND_SPI,
  RESOLVED_VIRTUAL_WIRE_MANIFEST_ID,
  VIRTUAL_WIRE_MANIFEST_ID,
  WIDGET_PLUGIN_SPI,
  buildWireManifest,
  discoverNativePlatformPackages,
  nsExperimentPlugin,
} from '../src/index.js';

interface BuildScriptPackage {
  name: string;
  dir: string;
  realDir: string;
  androidDir: string;
  hasJavaSources: boolean;
  hasResources: boolean;
  hasIncludeGradle: boolean;
  aarFiles: string[];
  serviceProviders: Record<string, string[]>;
  layoutBackends: string[];
  widgetPlugins: string[];
}

interface BuildScriptModule {
  LAYOUT_BACKEND_SPI: string;
  WIDGET_PLUGIN_SPI: string;
  resolveBackendPreset(preset: string): string;
  discoverAndroidPlatformPackages(
    appDir: string,
    backendsOverride?: string | null,
  ): BuildScriptPackage[];
  formatDiscoverySummary(pkgs: BuildScriptPackage[]): string;
  mergeResourcesDir(srcResourcesDir: string, dstResourcesDir: string): void;
  mergeServiceFileContent(existingContent: string, incomingContent: string): string;
}

const repoRoot = resolve(import.meta.dirname, '..', '..', '..', '..');
const buildScriptPath = join(repoRoot, 'scripts', 'build-android-app.mjs');

async function loadBuildScript(): Promise<BuildScriptModule> {
  return (await import(
    pathToFileURL(buildScriptPath).href
  )) as unknown as BuildScriptModule;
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

interface FakePackageOptions {
  dependencies?: Record<string, string>;
  optionalDependencies?: Record<string, string>;
  bogusNsManifest?: Record<string, unknown>;
  androidKotlinClass?: string;
  layoutBackends?: string[];
  widgetPlugins?: string[];
  extraServices?: Record<string, string[]>;
  aarFiles?: string[];
  includeGradle?: string;
  iosSwiftFile?: string;
  sourceCode?: string;
}

function createFakePackageAt(
  pkgDir: string,
  name: string,
  opts: FakePackageOptions = {},
): string {
  writeJson(join(pkgDir, 'package.json'), {
    name,
    version: '1.0.0',
    type: 'module',
    exports: { '.': './src/index.js' },
    ...(opts.dependencies ? { dependencies: opts.dependencies } : {}),
    ...(opts.optionalDependencies
      ? { optionalDependencies: opts.optionalDependencies }
      : {}),
    // Intentionally include bogus `ns` metadata if requested to prove ZERO `ns` manifest reading
    ...(opts.bogusNsManifest ? { ns: opts.bogusNsManifest } : {}),
  });

  writeText(
    join(pkgDir, 'src/index.js'),
    opts.sourceCode ?? `export const pkgName = ${JSON.stringify(name)};\n`,
  );

  if (opts.androidKotlinClass) {
    const rel = `${opts.androidKotlinClass.replace(/\./g, '/')}.kt`;
    const pkgDecl = opts.androidKotlinClass.slice(
      0,
      opts.androidKotlinClass.lastIndexOf('.'),
    );
    const clsName = opts.androidKotlinClass.slice(
      opts.androidKotlinClass.lastIndexOf('.') + 1,
    );
    writeText(
      join(pkgDir, 'platforms/android/src/main/java', rel),
      `package ${pkgDecl}\nclass ${clsName}\n`,
    );
  }

  const servicesDir = join(
    pkgDir,
    'platforms/android/src/main/resources/META-INF/services',
  );
  if (opts.layoutBackends && opts.layoutBackends.length > 0) {
    writeText(
      join(servicesDir, LAYOUT_BACKEND_SPI),
      `${opts.layoutBackends.join('\n')}\n`,
    );
  }
  if (opts.widgetPlugins && opts.widgetPlugins.length > 0) {
    writeText(
      join(servicesDir, WIDGET_PLUGIN_SPI),
      `${opts.widgetPlugins.join('\n')}\n`,
    );
  }
  if (opts.extraServices) {
    for (const [spi, impls] of Object.entries(opts.extraServices)) {
      writeText(join(servicesDir, spi), `${impls.join('\n')}\n`);
    }
  }

  for (const aar of opts.aarFiles ?? []) {
    writeText(join(pkgDir, 'platforms/android', aar), `fake-aar:${aar}`);
  }

  if (opts.includeGradle) {
    writeText(
      join(pkgDir, 'platforms/android/include.gradle'),
      opts.includeGradle,
    );
  }

  if (opts.iosSwiftFile) {
    writeText(
      join(pkgDir, 'platforms/ios', opts.iosSwiftFile),
      'import UIKit\n',
    );
  }

  return pkgDir;
}

function createNodeModulesPkg(
  baseDir: string,
  name: string,
  opts: FakePackageOptions = {},
): string {
  return createFakePackageAt(
    join(baseDir, 'node_modules', ...name.split('/')),
    name,
    opts,
  );
}

afterEach(() => {
  while (tempDirs.length > 0) {
    rmSync(tempDirs.pop()!, { recursive: true, force: true });
  }
});

describe('zero-config node_modules auto-discovery (vite-plugin + build-android-app.mjs)', () => {
  it('auto-discovers third-party NsWidgetPlugin and NsLayoutBackend packages from node_modules with ZERO config or ns manifest', async () => {
    const buildScript = await loadBuildScript();
    const appRoot = createTempDir('ns-nm-direct-');

    writeJson(join(appRoot, 'package.json'), {
      name: 'third-party-plugins-app',
      private: true,
      type: 'module',
      dependencies: {
        '@third-party/ns-lottie': '2.1.0',
        '@third-party/layout-yoga': '3.0.0',
        'pure-js-helper': '1.0.0',
      },
    });

    createNodeModulesPkg(appRoot, '@third-party/ns-lottie', {
      bogusNsManifest: { disabled: true, platforms: ['windows'] },
      androidKotlinClass: 'com.thirdparty.lottie.LottieWidgetPlugin',
      widgetPlugins: ['com.thirdparty.lottie.LottieWidgetPlugin'],
      aarFiles: ['lottie.aar'],
      includeGradle: 'dependencies { implementation "com.airbnb.android:lottie:6.4.0" }\n',
      iosSwiftFile: 'LottieWidgetHost.swift',
    });

    createNodeModulesPkg(appRoot, '@third-party/layout-yoga', {
      androidKotlinClass: 'com.thirdparty.yoga.YogaLayoutBackend',
      layoutBackends: ['com.thirdparty.yoga.YogaLayoutBackend'],
    });

    createNodeModulesPkg(appRoot, 'pure-js-helper', {
      sourceCode: 'export const helper = 1;\n',
    });

    // 1) @ns-experiment/vite-plugin discovery (Android)
    const androidPkgs = discoverNativePlatformPackages(appRoot, 'android');
    expect(androidPkgs.map((p) => p.packageName)).toEqual([
      '@third-party/layout-yoga',
      '@third-party/ns-lottie',
    ]);

    const yoga = androidPkgs[0]!;
    expect(yoga.kind).toBe('layout');
    expect(yoga.hasAndroid).toBe(true);
    expect(yoga.hasIos).toBe(false);
    expect(yoga.nativePlatforms).toEqual(['android']);
    expect(yoga.hasJavaSources).toBe(true);
    expect(yoga.hasResources).toBe(true);
    expect(yoga.hasIncludeGradle).toBe(false);
    expect(yoga.aarFiles).toEqual([]);
    expect(yoga.layoutBackends).toEqual([
      'com.thirdparty.yoga.YogaLayoutBackend',
    ]);
    expect(yoga.widgetPlugins).toEqual([]);

    const lottie = androidPkgs[1]!;
    expect(lottie.kind).toBe('widget');
    expect(lottie.hasAndroid).toBe(true);
    expect(lottie.hasIos).toBe(true);
    expect(lottie.nativePlatforms).toEqual(['android', 'ios']);
    expect(lottie.hasJavaSources).toBe(true);
    expect(lottie.hasResources).toBe(true);
    expect(lottie.hasIncludeGradle).toBe(true);
    expect(lottie.aarFiles).toEqual(['lottie.aar']);
    expect(lottie.layoutBackends).toEqual([]);
    expect(lottie.widgetPlugins).toEqual([
      'com.thirdparty.lottie.LottieWidgetPlugin',
    ]);

    // 2) @ns-experiment/vite-plugin discovery (iOS)
    const iosPkgs = discoverNativePlatformPackages(appRoot, 'ios');
    expect(iosPkgs.map((p) => p.packageName)).toEqual([
      '@third-party/ns-lottie',
    ]);
    expect(iosPkgs[0]!.hasIos).toBe(true);
    expect(iosPkgs[0]!.hasAndroid).toBe(true);

    // 3) scripts/build-android-app.mjs discovery
    const buildPkgs = buildScript.discoverAndroidPlatformPackages(appRoot);
    expect(buildPkgs.map((p) => p.name)).toEqual([
      '@third-party/layout-yoga',
      '@third-party/ns-lottie',
    ]);
    expect(buildPkgs[0]!.layoutBackends).toEqual([
      'com.thirdparty.yoga.YogaLayoutBackend',
    ]);
    expect(buildPkgs[1]!.widgetPlugins).toEqual([
      'com.thirdparty.lottie.LottieWidgetPlugin',
    ]);
    expect(buildPkgs[1]!.aarFiles).toEqual(['lottie.aar']);
    expect(buildPkgs[1]!.hasIncludeGradle).toBe(true);

    const summary = buildScript.formatDiscoverySummary(buildPkgs);
    expect(summary).toContain('[build-android-app] Auto-discovered native Android packages (2):');
    expect(summary).toContain('@third-party/layout-yoga');
    expect(summary).toContain('@third-party/ns-lottie');
  });

  it('walks transitive dependencies (app -> my-ui-kit -> @third-party/ns-lottie) across nested, hoisted node_modules, and workspace packages/*', async () => {
    const buildScript = await loadBuildScript();
    const monorepoRoot = createTempDir('ns-nm-monorepo-');
    const appRoot = join(monorepoRoot, 'apps', 'my-app');

    writeJson(join(appRoot, 'package.json'), {
      name: 'my-app',
      private: true,
      type: 'module',
      dependencies: {
        'my-ui-kit': '1.0.0',
        '@acme/workspace-camera': 'workspace:*',
      },
    });

    // Workspace package in monorepo/packages/custom-cam-dir (dir name != pkg name!)
    createFakePackageAt(
      join(monorepoRoot, 'packages', 'custom-cam-dir'),
      '@acme/workspace-camera',
      {
        androidKotlinClass: 'com.acme.camera.CameraWidgetPlugin',
        widgetPlugins: ['com.acme.camera.CameraWidgetPlugin'],
      },
    );

    // Pure JS wrapper installed in app's node_modules -> transitively depends on @third-party/ns-lottie
    const uiKitDir = createNodeModulesPkg(appRoot, 'my-ui-kit', {
      dependencies: {
        '@third-party/ns-lottie': '^2.0.0',
        '@third-party/layout-yoga': '^3.0.0',
      },
    });

    // Nested under my-ui-kit/node_modules
    createNodeModulesPkg(uiKitDir, '@third-party/ns-lottie', {
      androidKotlinClass: 'com.thirdparty.lottie.LottieWidgetPlugin',
      widgetPlugins: ['com.thirdparty.lottie.LottieWidgetPlugin'],
      aarFiles: ['lottie.aar'],
      includeGradle: 'dependencies {}\n',
    });

    // Hoisted at monorepoRoot/node_modules
    createNodeModulesPkg(monorepoRoot, '@third-party/layout-yoga', {
      androidKotlinClass: 'com.thirdparty.yoga.YogaLayoutBackend',
      layoutBackends: ['com.thirdparty.yoga.YogaLayoutBackend'],
    });

    const expectedNames = [
      '@acme/workspace-camera',
      '@third-party/layout-yoga',
      '@third-party/ns-lottie',
    ];

    const vitePkgs = discoverNativePlatformPackages(appRoot, 'android');
    expect(vitePkgs.map((p) => p.packageName)).toEqual(expectedNames);
    expect(vitePkgs.flatMap((p) => p.layoutBackends)).toEqual([
      'com.thirdparty.yoga.YogaLayoutBackend',
    ]);
    expect(vitePkgs.flatMap((p) => p.widgetPlugins)).toEqual([
      'com.acme.camera.CameraWidgetPlugin',
      'com.thirdparty.lottie.LottieWidgetPlugin',
    ]);

    const buildPkgs = buildScript.discoverAndroidPlatformPackages(appRoot);
    expect(buildPkgs.map((p) => p.name)).toEqual(expectedNames);
  });

  it('handles circular dependencies (pkg-a <-> pkg-b) and deduplicates symlinks via realpathSync without looping', async () => {
    const buildScript = await loadBuildScript();
    const appRoot = createTempDir('ns-nm-cycles-');

    writeJson(join(appRoot, 'package.json'), {
      name: 'cyclic-app',
      private: true,
      type: 'module',
      dependencies: {
        'pkg-a': '1.0.0',
        '@third-party/ns-lottie': '1.0.0',
        'lottie-symlink-alias': '1.0.0',
      },
    });

    // Circular dependency: pkg-a <-> pkg-b (and self-dep pkg-a -> pkg-a)
    createNodeModulesPkg(appRoot, 'pkg-a', {
      dependencies: {
        'pkg-b': '1.0.0',
        'pkg-a': '1.0.0',
      },
      androidKotlinClass: 'com.cycle.PkgAWidget',
      widgetPlugins: ['com.cycle.PkgAWidget'],
    });
    createNodeModulesPkg(appRoot, 'pkg-b', {
      dependencies: {
        'pkg-a': '1.0.0',
      },
      androidKotlinClass: 'com.cycle.PkgBBackend',
      layoutBackends: ['com.cycle.PkgBBackend'],
    });

    // Real lottie package + symlink pointing to the exact same physical directory
    const realLottieDir = createNodeModulesPkg(
      appRoot,
      '@third-party/ns-lottie',
      {
        androidKotlinClass: 'com.thirdparty.lottie.LottieWidgetPlugin',
        widgetPlugins: ['com.thirdparty.lottie.LottieWidgetPlugin'],
        aarFiles: ['lottie.aar'],
      },
    );
    const symlinkPath = join(appRoot, 'node_modules', 'lottie-symlink-alias');
    symlinkSync(
      realLottieDir,
      symlinkPath,
      process.platform === 'win32' ? 'junction' : 'dir',
    );

    const vitePkgs = discoverNativePlatformPackages(appRoot, 'android');
    expect(vitePkgs.map((p) => p.packageName)).toEqual([
      '@third-party/ns-lottie',
      'pkg-a',
      'pkg-b',
    ]);

    const buildPkgs = buildScript.discoverAndroidPlatformPackages(appRoot);
    expect(buildPkgs.map((p) => p.name)).toEqual([
      '@third-party/ns-lottie',
      'pkg-a',
      'pkg-b',
    ]);
  });

  it('exposes virtual:ns-experiment/wire-manifest with deterministic backends, widgetPlugins, and packages in real Vite build()', async () => {
    const appRoot = createTempDir('ns-wire-manifest-');

    writeJson(join(appRoot, 'package.json'), {
      name: 'wire-manifest-app',
      private: true,
      type: 'module',
      dependencies: {
        'my-ui-kit': '1.0.0',
        '@third-party/layout-yoga': '3.0.0',
      },
    });

    createNodeModulesPkg(appRoot, 'my-ui-kit', {
      dependencies: {
        '@third-party/ns-lottie': '2.1.0',
      },
    });

    createNodeModulesPkg(appRoot, '@third-party/ns-lottie', {
      androidKotlinClass: 'com.thirdparty.lottie.LottieWidgetPlugin',
      widgetPlugins: ['com.thirdparty.lottie.LottieWidgetPlugin'],
      aarFiles: ['lottie.aar'],
      includeGradle: 'dependencies { implementation "com.airbnb.android:lottie:6.4.0" }\n',
      iosSwiftFile: 'LottieWidgetHost.swift',
    });

    createNodeModulesPkg(appRoot, '@third-party/layout-yoga', {
      androidKotlinClass: 'com.thirdparty.yoga.YogaLayoutBackend',
      layoutBackends: ['com.thirdparty.yoga.YogaLayoutBackend'],
    });

    writeText(
      join(appRoot, 'src/main.ts'),
      `
        import wireManifest, { backends, widgetPlugins, packages } from 'virtual:ns-experiment/wire-manifest';
        export { wireManifest, backends, widgetPlugins, packages };
      `,
    );

    const plugin = nsExperimentPlugin({
      platform: 'android',
      root: appRoot,
      entries: ['src/main.ts'],
    });

    // Direct helper API check
    const manifest = plugin.getWireManifest();
    expect(manifest).toEqual(buildWireManifest(appRoot, 'android'));
    expect(manifest.targetPlatform).toBe('android');
    expect(manifest.backends).toEqual([
      {
        packageName: '@third-party/layout-yoga',
        className: 'com.thirdparty.yoga.YogaLayoutBackend',
        aarFiles: [],
        hasIncludeGradle: false,
      },
    ]);
    expect(manifest.widgetPlugins).toEqual([
      {
        packageName: '@third-party/ns-lottie',
        className: 'com.thirdparty.lottie.LottieWidgetPlugin',
        aarFiles: ['lottie.aar'],
        hasIncludeGradle: true,
      },
    ]);
    expect(manifest.packages.map((p) => p.packageName)).toEqual([
      '@third-party/layout-yoga',
      '@third-party/ns-lottie',
    ]);

    // Plugin resolveId & load hooks
    const resolveIdHook = plugin.resolveId as (
      source: string,
      importer: string | undefined,
    ) => string | null;
    const loadHook = plugin.load as (id: string) => string | null;
    expect(resolveIdHook(VIRTUAL_WIRE_MANIFEST_ID, undefined)).toBe(
      RESOLVED_VIRTUAL_WIRE_MANIFEST_ID,
    );
    const virtualCode = loadHook(RESOLVED_VIRTUAL_WIRE_MANIFEST_ID) ?? '';
    expect(virtualCode).toContain('com.thirdparty.yoga.YogaLayoutBackend');
    expect(virtualCode).toContain('com.thirdparty.lottie.LottieWidgetPlugin');
    expect(virtualCode).not.toContain(appRoot); // deterministic, no host absolute paths

    // Real Vite build() bundling virtual:ns-experiment/wire-manifest
    const output = await build({
      root: appRoot,
      logLevel: 'silent',
      plugins: [plugin],
      build: {
        write: false,
        lib: {
          entry: join(appRoot, 'src/main.ts'),
          formats: ['es'],
          fileName: 'bundle',
        },
      },
    });

    const bundle = Array.isArray(output) ? output[0]! : output;
    expect('output' in bundle).toBe(true);
    if ('output' in bundle) {
      const chunk = bundle.output.find((item) => item.type === 'chunk');
      expect(chunk).toBeDefined();
      const code = chunk!.type === 'chunk' ? chunk!.code : '';
      expect(code).toContain('com.thirdparty.yoga.YogaLayoutBackend');
      expect(code).toContain('com.thirdparty.lottie.LottieWidgetPlugin');
      expect(code).toContain('lottie.aar');
    }
  });

  it('preserves third-party NsWidgetPlugin packages under --backend=standard while excluding @ns-experiment/layout-mason', async () => {
    const buildScript = await loadBuildScript();
    const appRoot = createTempDir('ns-backend-override-');

    writeJson(join(appRoot, 'package.json'), {
      name: 'override-app',
      private: true,
      type: 'module',
      dependencies: {
        '@ns-experiment/compat': '0.1.0',
        '@ns-experiment/layout-mason': '0.1.0',
        '@third-party/layout-yoga': '3.0.0',
        '@third-party/ns-lottie': '2.1.0',
      },
    });

    createNodeModulesPkg(appRoot, '@ns-experiment/compat', {
      androidKotlinClass: 'org.nativescript.experiment.standard.NsStandardBackend',
      layoutBackends: ['org.nativescript.experiment.standard.NsStandardBackend'],
    });
    createNodeModulesPkg(appRoot, '@ns-experiment/layout-mason', {
      androidKotlinClass: 'org.nativescript.experiment.mason.NsMasonBackend',
      layoutBackends: ['org.nativescript.experiment.mason.NsMasonBackend'],
      aarFiles: ['masonkit-release.aar'],
      includeGradle: 'dependencies {}\n',
    });
    createNodeModulesPkg(appRoot, '@third-party/layout-yoga', {
      androidKotlinClass: 'com.thirdparty.yoga.YogaLayoutBackend',
      layoutBackends: ['com.thirdparty.yoga.YogaLayoutBackend'],
    });
    createNodeModulesPkg(appRoot, '@third-party/ns-lottie', {
      androidKotlinClass: 'com.thirdparty.lottie.LottieWidgetPlugin',
      widgetPlugins: ['com.thirdparty.lottie.LottieWidgetPlugin'],
      aarFiles: ['lottie.aar'],
      includeGradle: 'dependencies {}\n',
    });

    // Zero-config (no override): discovers ALL backends + widget plugins
    const autoPkgs = buildScript.discoverAndroidPlatformPackages(appRoot, null);
    expect(autoPkgs.map((p) => p.name)).toEqual([
      '@ns-experiment/compat',
      '@ns-experiment/layout-mason',
      '@third-party/layout-yoga',
      '@third-party/ns-lottie',
    ]);

    // --backend=standard: includes @ns-experiment/compat + @third-party/ns-lottie, excludes Mason & Yoga
    const standardPkgs = buildScript.discoverAndroidPlatformPackages(
      appRoot,
      buildScript.resolveBackendPreset('standard'),
    );
    expect(standardPkgs.map((p) => p.name)).toEqual([
      '@ns-experiment/compat',
      '@third-party/ns-lottie',
    ]);

    // --backend=mason: includes @ns-experiment/layout-mason + @third-party/ns-lottie
    const masonPkgs = buildScript.discoverAndroidPlatformPackages(
      appRoot,
      buildScript.resolveBackendPreset('mason'),
    );
    expect(masonPkgs.map((p) => p.name)).toEqual([
      '@ns-experiment/layout-mason',
      '@third-party/ns-lottie',
    ]);

    // --backend=hybrid: includes compat + layout-mason + @third-party/ns-lottie
    const hybridPkgs = buildScript.discoverAndroidPlatformPackages(
      appRoot,
      buildScript.resolveBackendPreset('hybrid'),
    );
    expect(hybridPkgs.map((p) => p.name)).toEqual([
      '@ns-experiment/compat',
      '@ns-experiment/layout-mason',
      '@third-party/ns-lottie',
    ]);

    // --backend=none: zero packages
    const nonePkgs = buildScript.discoverAndroidPlatformPackages(
      appRoot,
      buildScript.resolveBackendPreset('none'),
    );
    expect(nonePkgs).toEqual([]);

    // --backends=@third-party/layout-yoga: selects Yoga + preserves @third-party/ns-lottie
    const customPkgs = buildScript.discoverAndroidPlatformPackages(
      appRoot,
      '@third-party/layout-yoga',
    );
    expect(customPkgs.map((p) => p.name)).toEqual([
      '@third-party/layout-yoga',
      '@third-party/ns-lottie',
    ]);
  });

  it('merges ALL META-INF/services/* files (NsLayoutBackend, NsWidgetPlugin, and future SPIs) with deduping and deterministic sorting', async () => {
    const buildScript = await loadBuildScript();
    const workDir = createTempDir('ns-spi-merge-');
    const resA = join(workDir, 'pkg-a', 'resources');
    const resB = join(workDir, 'pkg-b', 'resources');
    const dst = join(workDir, 'merged-resources');

    writeText(
      join(resA, 'META-INF/services', LAYOUT_BACKEND_SPI),
      '# comment line\norg.nativescript.experiment.standard.NsStandardBackend\n\ncom.zebra.ZebraBackend\n',
    );
    writeText(
      join(resA, 'META-INF/services', WIDGET_PLUGIN_SPI),
      'com.thirdparty.lottie.LottieWidgetPlugin\n',
    );
    writeText(
      join(resA, 'META-INF/services/com.example.CustomSpi'),
      'com.example.ImplB\n',
    );

    writeText(
      join(resB, 'META-INF/services', LAYOUT_BACKEND_SPI),
      'com.thirdparty.yoga.YogaLayoutBackend\norg.nativescript.experiment.standard.NsStandardBackend\n',
    );
    writeText(
      join(resB, 'META-INF/services', WIDGET_PLUGIN_SPI),
      'com.acme.camera.CameraWidgetPlugin\ncom.thirdparty.lottie.LottieWidgetPlugin\n',
    );
    writeText(
      join(resB, 'META-INF/services/com.example.CustomSpi'),
      'com.example.ImplA\n',
    );

    buildScript.mergeResourcesDir(resA, dst);
    buildScript.mergeResourcesDir(resB, dst);

    expect(
      readFileSync(join(dst, 'META-INF/services', LAYOUT_BACKEND_SPI), 'utf8'),
    ).toBe(
      [
        'com.thirdparty.yoga.YogaLayoutBackend',
        'com.zebra.ZebraBackend',
        'org.nativescript.experiment.standard.NsStandardBackend',
        '',
      ].join('\n'),
    );

    expect(
      readFileSync(join(dst, 'META-INF/services', WIDGET_PLUGIN_SPI), 'utf8'),
    ).toBe(
      [
        'com.acme.camera.CameraWidgetPlugin',
        'com.thirdparty.lottie.LottieWidgetPlugin',
        '',
      ].join('\n'),
    );

    expect(
      readFileSync(join(dst, 'META-INF/services/com.example.CustomSpi'), 'utf8'),
    ).toBe(['com.example.ImplA', 'com.example.ImplB', ''].join('\n'));
  });

  it('CLI scripts/build-android-app.mjs --dry-run-discovery prints auto-discovered third-party packages from node_modules', () => {
    const appRoot = createTempDir('ns-cli-dryrun-');
    writeJson(join(appRoot, 'package.json'), {
      name: 'cli-dryrun-app',
      private: true,
      type: 'module',
      dependencies: {
        'my-ui-kit': '1.0.0',
        '@third-party/layout-yoga': '3.0.0',
      },
    });
    createNodeModulesPkg(appRoot, 'my-ui-kit', {
      dependencies: { '@third-party/ns-lottie': '2.1.0' },
    });
    createNodeModulesPkg(appRoot, '@third-party/ns-lottie', {
      androidKotlinClass: 'com.thirdparty.lottie.LottieWidgetPlugin',
      widgetPlugins: ['com.thirdparty.lottie.LottieWidgetPlugin'],
      aarFiles: ['lottie.aar'],
      includeGradle: 'dependencies {}\n',
    });
    createNodeModulesPkg(appRoot, '@third-party/layout-yoga', {
      androidKotlinClass: 'com.thirdparty.yoga.YogaLayoutBackend',
      layoutBackends: ['com.thirdparty.yoga.YogaLayoutBackend'],
    });

    const stdout = execFileSync(
      process.execPath,
      [buildScriptPath, appRoot, '--dry-run-discovery'],
      { encoding: 'utf8' },
    );

    expect(stdout).toContain(
      '[build-android-app] Auto-discovered native Android packages (2):',
    );
    expect(stdout).toContain('@third-party/layout-yoga');
    expect(stdout).toContain('com.thirdparty.yoga.YogaLayoutBackend');
    expect(stdout).toContain('@third-party/ns-lottie');
    expect(stdout).toContain('com.thirdparty.lottie.LottieWidgetPlugin');
    expect(stdout).toContain('lottie.aar');
  });
});
