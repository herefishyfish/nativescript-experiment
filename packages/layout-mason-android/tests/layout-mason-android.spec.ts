import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { describe, expect, it } from 'vitest';
import {
  MASON_ANDROID_ABIS,
  MASON_ANDROID_JNI_LIB_NAME,
  MASON_ANDROID_LAYOUT_BACKEND_CLASS,
  MASON_ANDROID_PACKAGE_NAME,
  getMasonAndroidJniLibPath,
  getMasonAndroidPackageRoot,
  getMasonAndroidPlatformDir,
  resolveMasonAndroidStaticLib,
} from '../src/index.js';

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const REPO_ROOT = path.resolve(__dirname, '..', '..', '..');

describe('@ns-experiment/layout-mason-android companion package', () => {
  it('declares clean zero-manifest package metadata and ignores native/prebuilt/', () => {
    const pkgRoot = getMasonAndroidPackageRoot();
    const pkg = JSON.parse(
      fs.readFileSync(path.join(pkgRoot, 'package.json'), 'utf8'),
    ) as Record<string, unknown>;

    expect(pkg['name']).toBe(MASON_ANDROID_PACKAGE_NAME);
    expect(pkg['ns']).toBeUndefined();
    expect(fs.readFileSync(path.join(pkgRoot, '.gitignore'), 'utf8')).toContain('native/prebuilt/');
  });

  it('hosts all Android Kotlin, JNI C, Gradle, SPI, and stripped .so assets under platforms/android/', () => {
    const androidDir = getMasonAndroidPlatformDir();
    const masonJavaDir = path.join(
      androidDir,
      'src',
      'main',
      'java',
      'org',
      'nativescript',
      'experiment',
      'mason',
    );

    for (const ktFile of [
      'NsMasonBackend.kt',
      'NsMasonContainers.kt',
      'NsMasonViews.kt',
      'NsMasonV2Native.kt',
      'NsCssDrawable.kt',
    ]) {
      expect(fs.existsSync(path.join(masonJavaDir, ktFile)), `Missing ${ktFile}`).toBe(true);
    }

    expect(fs.existsSync(path.join(androidDir, 'native', 'ns_mason_v2_jni.c'))).toBe(true);
    expect(fs.existsSync(path.join(androidDir, 'native', 'build-jni.mjs'))).toBe(true);

    const includeGradle = fs.readFileSync(path.join(androidDir, 'include.gradle'), 'utf8');
    expect(includeGradle).toContain('packages/layout-mason-android/platforms/android/src/main/jniLibs');

    const spiFile = path.join(
      androidDir,
      'src',
      'main',
      'resources',
      'META-INF',
      'services',
      'org.nativescript.experiment.NsLayoutBackend',
    );
    expect(fs.readFileSync(spiFile, 'utf8').trim()).toBe(MASON_ANDROID_LAYOUT_BACKEND_CLASS);

    for (const abi of MASON_ANDROID_ABIS) {
      const soPath = getMasonAndroidJniLibPath(abi);
      expect(path.basename(soPath)).toBe(MASON_ANDROID_JNI_LIB_NAME);
      expect(fs.existsSync(soPath), `Missing ${abi} JNI library`).toBe(true);
      expect(fs.statSync(soPath).size).toBeGreaterThan(100_000);
    }
  });

  it('resolves Android static prebuilts cleanly and integrates with build-android-app.mjs presets', async () => {
    for (const abi of MASON_ANDROID_ABIS) {
      const res = resolveMasonAndroidStaticLib(abi);
      expect(res.abi).toBe(abi);
      expect(res.candidates).toHaveLength(2);
      expect(res.candidates[0]).toContain('layout-mason-android');
      expect(res.candidates[1]).toContain('layout-mason');
      expect(res.buildCommand).toBe('node scripts/build-mason-core.mjs --target=android');
    }

    const buildScript = await import('../../../scripts/build-android-app.mjs');
    const demoCompatDir = path.join(REPO_ROOT, 'apps', 'demo-compat');

    const standardPkgs = buildScript.discoverAndroidPlatformPackages(
      demoCompatDir,
      buildScript.resolveBackendPreset('standard'),
    );
    expect(standardPkgs.map((p: { name: string }) => p.name)).toContain('@ns-experiment/compat');
    expect(standardPkgs.map((p: { name: string }) => p.name)).not.toContain(
      '@ns-experiment/layout-mason-android',
    );
    expect(standardPkgs.map((p: { name: string }) => p.name)).not.toContain(
      '@ns-experiment/layout-mason',
    );

    const masonPkgs = buildScript.discoverAndroidPlatformPackages(
      demoCompatDir,
      buildScript.resolveBackendPreset('mason'),
    );
    expect(masonPkgs.map((p: { name: string }) => p.name)).toContain(
      '@ns-experiment/layout-mason-android',
    );
    expect(masonPkgs.map((p: { name: string }) => p.name)).not.toContain('@ns-experiment/compat');

    const hybridPkgs = buildScript.discoverAndroidPlatformPackages(
      demoCompatDir,
      buildScript.resolveBackendPreset('hybrid'),
    );
    expect(hybridPkgs.map((p: { name: string }) => p.name)).toContain('@ns-experiment/compat');
    expect(hybridPkgs.map((p: { name: string }) => p.name)).toContain(
      '@ns-experiment/layout-mason-android',
    );
  });
});
