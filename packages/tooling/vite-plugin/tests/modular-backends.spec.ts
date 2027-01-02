import { mkdirSync, mkdtempSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { afterEach, describe, expect, it } from 'vitest';
import {
  discoverNativePlatformPackages,
  nsExperimentPlugin,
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

const BACKEND_SPI = 'org.nativescript.experiment.NsLayoutBackend';

interface FakeBackendPkgOptions {
  dependencies?: Record<string, string>;
  androidBackendClass?: string;
  aarName?: string;
  includeGradle?: string;
  sourceCode?: string;
}

function createFakeBackendPackage(
  appRoot: string,
  name: string,
  opts: FakeBackendPkgOptions = {},
): void {
  const pkgDir = join(appRoot, 'node_modules', ...name.split('/'));
  writeJson(join(pkgDir, 'package.json'), {
    name,
    version: '0.1.0',
    type: 'module',
    exports: { '.': './src/index.js' },
    ...(opts.dependencies ? { dependencies: opts.dependencies } : {}),
  });
  writeText(
    join(pkgDir, 'src/index.js'),
    opts.sourceCode ?? `export const backend = ${JSON.stringify(name)};\n`,
  );
  if (opts.androidBackendClass) {
    const javaRel = `${opts.androidBackendClass.replace(/\./g, '/')}.kt`;
    writeText(
      join(pkgDir, 'platforms/android/src/main/java', javaRel),
      `package ${opts.androidBackendClass.slice(0, opts.androidBackendClass.lastIndexOf('.'))}\nclass Stub\n`,
    );
    writeText(
      join(pkgDir, 'platforms/android/src/main/resources/META-INF/services', BACKEND_SPI),
      `${opts.androidBackendClass}\n`,
    );
  }
  if (opts.aarName) {
    writeText(join(pkgDir, 'platforms/android', opts.aarName), 'fake-aar-bytes');
  }
  if (opts.includeGradle) {
    writeText(join(pkgDir, 'platforms/android/include.gradle'), opts.includeGradle);
  }
}

afterEach(() => {
  while (tempDirs.length > 0) {
    rmSync(tempDirs.pop()!, { recursive: true, force: true });
  }
});

describe('modular zero-manifest layout backend combinations', () => {
  it('1. zero-layout app discovers 0 layout engines and 0 Android native backends', () => {
    const appRoot = createTempDir('ns-zero-layout-');
    writeJson(join(appRoot, 'package.json'), {
      name: 'zero-layout-app',
      private: true,
      type: 'module',
      dependencies: {
        '@ns-experiment/kernel': '0.1.0',
      },
    });
    createFakeBackendPackage(appRoot, '@ns-experiment/kernel');
    writeText(
      join(appRoot, 'src/main.ts'),
      `import '@ns-experiment/kernel';\nexport const ok = true;\n`,
    );

    const plugin = nsExperimentPlugin({
      platform: 'android',
      root: appRoot,
      entries: ['src/main.ts'],
    });
    const snapshot = plugin.getRegistrySnapshot();
    const nativePkgs = plugin.getNativePlatformPackages();

    expect(snapshot.layouts).toEqual([]);
    expect(snapshot.compat).toEqual({ enabled: false, packages: [] });
    expect(nativePkgs).toEqual([]);
  });

  it('2. standard/compat-only app includes @ns-experiment/compat with ZERO Mason', () => {
    const appRoot = createTempDir('ns-standard-only-');
    writeJson(join(appRoot, 'package.json'), {
      name: 'standard-only-app',
      private: true,
      type: 'module',
      dependencies: {
        '@ns-experiment/compat': '0.1.0',
        '@ns-experiment/kernel': '0.1.0',
      },
    });
    createFakeBackendPackage(appRoot, '@ns-experiment/kernel');
    createFakeBackendPackage(appRoot, '@ns-experiment/compat', {
      androidBackendClass: 'org.nativescript.experiment.standard.NsStandardBackend',
    });
    writeText(
      join(appRoot, 'src/main.ts'),
      `import '@ns-experiment/compat';\nexport const mode = 'standard';\n`,
    );

    const plugin = nsExperimentPlugin({
      platform: 'android',
      root: appRoot,
      entries: ['src/main.ts'],
    });
    const snapshot = plugin.getRegistrySnapshot();
    const nativePkgs = plugin.getNativePlatformPackages();

    expect(snapshot.compat).toEqual({
      enabled: true,
      packages: ['@ns-experiment/compat'],
    });
    expect(snapshot.layouts).toEqual([]);
    expect(nativePkgs.map((p) => p.packageName)).toEqual(['@ns-experiment/compat']);
    expect(nativePkgs[0]!.aarFiles).toEqual([]);
    expect(nativePkgs[0]!.hasIncludeGradle).toBe(false);
    expect(nativePkgs[0]!.serviceProviders[BACKEND_SPI]).toEqual([
      'org.nativescript.experiment.standard.NsStandardBackend',
    ]);
  });

  it('3. mason-only app includes @ns-experiment/layout-mason (AAR + include.gradle + SPI) with ZERO compat', () => {
    const appRoot = createTempDir('ns-mason-only-');
    writeJson(join(appRoot, 'package.json'), {
      name: 'mason-only-app',
      private: true,
      type: 'module',
      dependencies: {
        '@ns-experiment/kernel': '0.1.0',
        '@ns-experiment/layout-mason': '0.1.0',
      },
    });
    createFakeBackendPackage(appRoot, '@ns-experiment/kernel');
    createFakeBackendPackage(appRoot, '@ns-experiment/layout-mason', {
      androidBackendClass: 'org.nativescript.experiment.mason.NsMasonBackend',
      aarName: 'masonkit-release.aar',
      includeGradle: 'dependencies { implementation "com.google.code.gson:gson:2.10" }\n',
    });
    writeText(
      join(appRoot, 'src/main.ts'),
      `import '@ns-experiment/layout-mason';\nexport const mode = 'mason';\n`,
    );

    const plugin = nsExperimentPlugin({
      platform: 'android',
      root: appRoot,
      entries: ['src/main.ts'],
    });
    const snapshot = plugin.getRegistrySnapshot();
    const nativePkgs = plugin.getNativePlatformPackages();

    expect(snapshot.compat).toEqual({ enabled: false, packages: [] });
    expect(snapshot.layouts.map((l) => l.packageName)).toEqual([
      '@ns-experiment/layout-mason',
    ]);
    expect(nativePkgs.map((p) => p.packageName)).toEqual([
      '@ns-experiment/layout-mason',
    ]);
    expect(nativePkgs[0]!.aarFiles).toEqual(['masonkit-release.aar']);
    expect(nativePkgs[0]!.hasIncludeGradle).toBe(true);
    expect(nativePkgs[0]!.serviceProviders[BACKEND_SPI]).toEqual([
      'org.nativescript.experiment.mason.NsMasonBackend',
    ]);
  });

  it('4. combined standard + mason app coexists cleanly and discovers both SPI providers', () => {
    const appRoot = createTempDir('ns-hybrid-backends-');
    writeJson(join(appRoot, 'package.json'), {
      name: 'hybrid-app',
      private: true,
      type: 'module',
      dependencies: {
        '@ns-experiment/compat': '0.1.0',
        '@ns-experiment/layout-mason': '0.1.0',
      },
    });
    createFakeBackendPackage(appRoot, '@ns-experiment/compat', {
      androidBackendClass: 'org.nativescript.experiment.standard.NsStandardBackend',
    });
    createFakeBackendPackage(appRoot, '@ns-experiment/layout-mason', {
      androidBackendClass: 'org.nativescript.experiment.mason.NsMasonBackend',
      aarName: 'masonkit-release.aar',
      includeGradle: 'dependencies {}\n',
    });
    writeText(
      join(appRoot, 'src/main.ts'),
      `import '@ns-experiment/compat';\nimport '@ns-experiment/layout-mason';\nexport const hybrid = true;\n`,
    );

    const plugin = nsExperimentPlugin({
      platform: 'android',
      root: appRoot,
      entries: ['src/main.ts'],
    });
    const snapshot = plugin.getRegistrySnapshot();
    const nativePkgs = plugin.getNativePlatformPackages();

    expect(snapshot.compat).toEqual({
      enabled: true,
      packages: ['@ns-experiment/compat'],
    });
    expect(snapshot.layouts.map((l) => l.packageName)).toEqual([
      '@ns-experiment/layout-mason',
    ]);
    expect(nativePkgs.map((p) => p.packageName)).toEqual([
      '@ns-experiment/compat',
      '@ns-experiment/layout-mason',
    ]);
    const allProviders = nativePkgs.flatMap(
      (p) => p.serviceProviders[BACKEND_SPI] ?? [],
    );
    expect(allProviders).toEqual([
      'org.nativescript.experiment.standard.NsStandardBackend',
      'org.nativescript.experiment.mason.NsMasonBackend',
    ]);
  });

  it('5. future/third-party layout engines (@ns-experiment/layout-yoga & custom layoutPackages) work with zero hardcoding', () => {
    const appRoot = createTempDir('ns-yoga-third-party-');
    writeJson(join(appRoot, 'package.json'), {
      name: 'yoga-app',
      private: true,
      type: 'module',
      dependencies: {
        '@ns-experiment/compat': '0.1.0',
        '@ns-experiment/layout-yoga': '0.1.0',
        'acme-skia-layout': '1.0.0',
      },
    });
    createFakeBackendPackage(appRoot, '@ns-experiment/compat', {
      androidBackendClass: 'org.nativescript.experiment.standard.NsStandardBackend',
    });
    createFakeBackendPackage(appRoot, '@ns-experiment/layout-yoga', {
      androidBackendClass: 'org.nativescript.experiment.yoga.NsYogaBackend',
      aarName: 'yoga-android-3.1.aar',
      includeGradle: 'dependencies { implementation "com.facebook.yoga:yoga:3.1.0" }\n',
    });
    createFakeBackendPackage(appRoot, 'acme-skia-layout', {
      androidBackendClass: 'com.acme.skia.AcmeSkiaBackend',
    });
    writeText(
      join(appRoot, 'src/main.ts'),
      `
        import '@ns-experiment/compat';
        import '@ns-experiment/layout-yoga';
        import 'acme-skia-layout';
        export const engines = 3;
      `,
    );

    const plugin = nsExperimentPlugin({
      platform: 'android',
      root: appRoot,
      entries: ['src/main.ts'],
      layoutPackages: ['acme-skia-layout'],
    });
    const snapshot = plugin.getRegistrySnapshot();
    const nativePkgs = discoverNativePlatformPackages(appRoot, 'android', {
      layoutPackages: ['acme-skia-layout'],
    });

    expect(snapshot.compat).toEqual({
      enabled: true,
      packages: ['@ns-experiment/compat'],
    });
    expect(snapshot.layouts.map((l) => l.packageName)).toEqual([
      '@ns-experiment/layout-yoga',
      'acme-skia-layout',
    ]);
    expect(nativePkgs.map((p) => [p.packageName, p.kind])).toEqual([
      ['@ns-experiment/compat', 'compat'],
      ['@ns-experiment/layout-yoga', 'layout'],
      ['acme-skia-layout', 'layout'],
    ]);
    expect(nativePkgs[1]!.aarFiles).toEqual(['yoga-android-3.1.aar']);
    expect(nativePkgs[1]!.serviceProviders[BACKEND_SPI]).toEqual([
      'org.nativescript.experiment.yoga.NsYogaBackend',
    ]);
    expect(nativePkgs[2]!.serviceProviders[BACKEND_SPI]).toEqual([
      'com.acme.skia.AcmeSkiaBackend',
    ]);
  });
});
