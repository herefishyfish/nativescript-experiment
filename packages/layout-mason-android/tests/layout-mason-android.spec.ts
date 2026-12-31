import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { inflateRawSync } from 'node:zlib';
import { describe, expect, it } from 'vitest';
import {
  MASON_ANDROID_ABIS,
  MASON_ANDROID_BATCH_CLASS,
  MASON_ANDROID_BATCH_MAGIC,
  MASON_ANDROID_BATCH_METADATA,
  MASON_ANDROID_BATCH_PROTOCOL_VERSION,
  MASON_ANDROID_JNI_LIB_NAME,
  MASON_ANDROID_LAYOUT_BACKEND_CLASS,
  MASON_ANDROID_MODULAR_AAR_NAME,
  MASON_ANDROID_MODULAR_NATIVE_LIB_NAME,
  MASON_ANDROID_PACKAGE_NAME,
  getMasonAndroidBatchAdapterPath,
  getMasonAndroidJniLibPath,
  getMasonAndroidPackageRoot,
  getMasonAndroidPlatformDir,
  getModularMasonAarPath,
  isModularMasonAarAvailable,
  resolveMasonAndroidStaticLib,
} from '../src/index.js';

interface ZipEntryRecord {
  name: string;
  compressionMethod: number;
  compressedSize: number;
  uncompressedSize: number;
  localHeaderOffset: number;
}

function readZipCentralDirectory(buf: Buffer): Map<string, ZipEntryRecord> {
  // Locate End of Central Directory record (signature 0x06054b50)
  const minPos = Math.max(0, buf.length - 65557);
  let eocdOffset = -1;
  for (let i = buf.length - 22; i >= minPos; i--) {
    if (buf.readUInt32LE(i) === 0x06054b50) {
      eocdOffset = i;
      break;
    }
  }
  if (eocdOffset < 0) {
    throw new Error('Invalid ZIP archive: EOCD signature not found');
  }
  const totalEntries = buf.readUInt16LE(eocdOffset + 10);
  let cdOffset = buf.readUInt32LE(eocdOffset + 16);
  const entries = new Map<string, ZipEntryRecord>();

  for (let i = 0; i < totalEntries; i++) {
    if (buf.readUInt32LE(cdOffset) !== 0x02014b50) {
      throw new Error(`Invalid ZIP central directory entry at offset ${cdOffset}`);
    }
    const compressionMethod = buf.readUInt16LE(cdOffset + 10);
    const compressedSize = buf.readUInt32LE(cdOffset + 20);
    const uncompressedSize = buf.readUInt32LE(cdOffset + 24);
    const nameLen = buf.readUInt16LE(cdOffset + 28);
    const extraLen = buf.readUInt16LE(cdOffset + 30);
    const commentLen = buf.readUInt16LE(cdOffset + 32);
    const localHeaderOffset = buf.readUInt32LE(cdOffset + 42);
    const name = buf.subarray(cdOffset + 46, cdOffset + 46 + nameLen).toString('utf8');
    entries.set(name, {
      name,
      compressionMethod,
      compressedSize,
      uncompressedSize,
      localHeaderOffset,
    });
    cdOffset += 46 + nameLen + extraLen + commentLen;
  }
  return entries;
}

function extractZipEntry(buf: Buffer, entry: ZipEntryRecord): Buffer {
  const lh = entry.localHeaderOffset;
  if (buf.readUInt32LE(lh) !== 0x04034b50) {
    throw new Error(`Invalid ZIP local file header for ${entry.name}`);
  }
  const nameLen = buf.readUInt16LE(lh + 26);
  const extraLen = buf.readUInt16LE(lh + 28);
  const dataStart = lh + 30 + nameLen + extraLen;
  const raw = buf.subarray(dataStart, dataStart + entry.compressedSize);
  if (entry.compressionMethod === 0) {
    return raw;
  }
  if (entry.compressionMethod === 8) {
    return inflateRawSync(raw);
  }
  throw new Error(`Unsupported ZIP compression method ${entry.compressionMethod} for ${entry.name}`);
}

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

  it('stages modular masonkit-release.aar containing MasonBatchExecutor, MasonImageLoader, and arm64-v8a/x86_64 libmasonnative.so', () => {
    const aarPath = getModularMasonAarPath();
    expect(aarPath).toBe(
      path.join(getMasonAndroidPlatformDir(), 'libs', MASON_ANDROID_MODULAR_AAR_NAME),
    );
    expect(isModularMasonAarAvailable()).toBe(true);
    expect(MASON_ANDROID_BATCH_CLASS).toBe('org.nativescript.mason.NsMasonBatchAndroid');
    expect(MASON_ANDROID_BATCH_PROTOCOL_VERSION).toBe(1);
    expect(MASON_ANDROID_BATCH_MAGIC).toBe(0x4d424154);
    expect(MASON_ANDROID_BATCH_METADATA.batchClass).toBe(MASON_ANDROID_BATCH_CLASS);
    expect(MASON_ANDROID_BATCH_METADATA.aarName).toBe('masonkit-release.aar');
    expect(MASON_ANDROID_BATCH_METADATA.nativeLibName).toBe(MASON_ANDROID_MODULAR_NATIVE_LIB_NAME);

    const aarBuf = fs.readFileSync(aarPath);
    expect(aarBuf.byteLength).toBeGreaterThan(500_000);
    const aarEntries = readZipCentralDirectory(aarBuf);

    // Verify classes.jar contains MasonBatchExecutor.class and MasonImageLoader.class
    const classesJarEntry = aarEntries.get('classes.jar');
    expect(classesJarEntry, 'masonkit-release.aar must contain classes.jar').toBeDefined();
    const classesJarBuf = extractZipEntry(aarBuf, classesJarEntry!);
    const jarEntries = readZipCentralDirectory(classesJarBuf);

    expect(
      jarEntries.has('org/nativescript/mason/masonkit/MasonBatchExecutor.class'),
      'classes.jar must contain MasonBatchExecutor.class',
    ).toBe(true);
    expect(
      jarEntries.has('org/nativescript/mason/masonkit/MasonImageLoader.class'),
      'classes.jar must contain MasonImageLoader.class',
    ).toBe(true);

    // Verify arm64-v8a and x86_64 libmasonnative.so binaries exist and are valid ELF shared objects
    for (const abi of MASON_ANDROID_ABIS) {
      const entryName = `jni/${abi}/${MASON_ANDROID_MODULAR_NATIVE_LIB_NAME}`;
      const soEntry = aarEntries.get(entryName);
      expect(soEntry, `masonkit-release.aar must contain ${entryName}`).toBeDefined();
      expect(soEntry!.uncompressedSize).toBeGreaterThan(500_000);
      const soBuf = extractZipEntry(aarBuf, soEntry!);
      expect(soBuf[0]).toBe(0x7f);
      expect(soBuf[1]).toBe(0x45); // 'E'
      expect(soBuf[2]).toBe(0x4c); // 'L'
      expect(soBuf[3]).toBe(0x46); // 'F'
    }
  });

  it('ships thin NsMasonBatchAndroid.kt adapter wrapping MasonBatchExecutor.shared and pluggable MasonImageLoader', () => {
    const adapterPath = getMasonAndroidBatchAdapterPath();
    expect(adapterPath).toBe(
      path.join(
        getMasonAndroidPlatformDir(),
        'java',
        'org',
        'nativescript',
        'mason',
        'NsMasonBatchAndroid.kt',
      ),
    );
    expect(fs.existsSync(adapterPath)).toBe(true);

    const kt = fs.readFileSync(adapterPath, 'utf8');
    expect(kt).toContain('package org.nativescript.mason');
    expect(kt).toContain('class NsMasonBatchAndroid');
    expect(kt).toContain('org.nativescript.mason.masonkit.MasonBatchExecutor');
    expect(kt).toContain('org.nativescript.mason.masonkit.MasonImageLoader');
    expect(kt).toContain('MasonBatchExecutor.shared');
    expect(kt).toContain('MasonBatchExecutor.exec(context, Mason.shared, cmdBuf, cmdLen, strBuf, strLen)');
    expect(kt).toContain('fun setImageLoader(loader: MasonImageLoader?)');
    expect(kt).toContain('Mason.imageLoader = loader ?: GlideMasonImageLoader');
    expect(kt).toContain('fun getView(nodeId: Int): View?');
    expect(kt).toContain('fun registerForeignView(nodeId: Int, view: View)');
    expect(kt).toContain('fun getRect(nodeId: Int, out: FloatArray): Boolean');
    expect(kt).toContain('fun setEventListener(listener: BatchEventListener?)');
    expect(kt).toContain('fun clear()');

    const lineCount = kt.trimEnd().split(/\r?\n/).length;
    expect(lineCount).toBeGreaterThanOrEqual(100);
    expect(lineCount).toBeLessThanOrEqual(200);
  });
});
