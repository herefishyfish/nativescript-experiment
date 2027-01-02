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
  MASON_ANDROID_MODULAR_AAR_NAME,
  MASON_ANDROID_MODULAR_NATIVE_LIB_NAME,
  MASON_ANDROID_PACKAGE_NAME,
  getMasonAndroidBatchAdapterPath,
  getMasonAndroidIncludeGradlePath,
  getMasonAndroidPackageRoot,
  getMasonAndroidPlatformDir,
  getModularMasonAarPath,
  isModularMasonAarAvailable,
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
const REPO_ROOT = path.resolve(__dirname, '..', '..', '..', '..', '..');

describe('@ns-experiment/layout-mason-android modular companion package', () => {
  it('declares clean zero-manifest package metadata and retires legacy custom Android paint engine files', () => {
    const pkgRoot = getMasonAndroidPackageRoot();
    const pkg = JSON.parse(
      fs.readFileSync(path.join(pkgRoot, 'package.json'), 'utf8'),
    ) as Record<string, unknown>;

    expect(pkg['name']).toBe(MASON_ANDROID_PACKAGE_NAME);
    expect(pkg['ns']).toBeUndefined();
    expect(fs.readFileSync(path.join(pkgRoot, '.gitignore'), 'utf8')).toContain('native/prebuilt/');

    const androidDir = getMasonAndroidPlatformDir();
    // Retired legacy custom Android v2 paint stack must be absent
    for (const retiredRel of [
      'src/main/java/org/nativescript/experiment/mason/NsCssDrawable.kt',
      'src/main/java/org/nativescript/experiment/mason/NsMasonViews.kt',
      'src/main/java/org/nativescript/experiment/mason/NsMasonBackend.kt',
      'src/main/java/org/nativescript/experiment/mason/NsMasonContainers.kt',
      'src/main/java/org/nativescript/experiment/mason/NsMasonNative.kt',
      'src/main/jniLibs',
      'native/ns_mason_v2_jni.c',
      'native/build-jni.mjs',
    ]) {
      expect(fs.existsSync(path.join(androidDir, retiredRel)), `Retired asset still exists: ${retiredRel}`).toBe(
        false,
      );
    }

    // Modular MasonKit SPI backend adapter must be present and registered
    const spiPath = path.join(
      androidDir,
      'src/main/resources/META-INF/services/org.nativescript.experiment.NsLayoutBackend',
    );
    expect(fs.existsSync(spiPath)).toBe(true);
    expect(fs.readFileSync(spiPath, 'utf8').trim()).toBe(
      'org.nativescript.experiment.mason.NsMasonKitBackend',
    );
    expect(
      fs.existsSync(
        path.join(androidDir, 'java/org/nativescript/experiment/mason/NsMasonKitBackend.kt'),
      ),
    ).toBe(true);

    const includeGradlePath = getMasonAndroidIncludeGradlePath();
    expect(fs.existsSync(includeGradlePath)).toBe(true);
    const includeGradle = fs.readFileSync(includeGradlePath, 'utf8');
    expect(includeGradle).toContain('masonkit-release.aar');
    expect(includeGradle).toContain('com.github.bumptech.glide:glide:4.16.0');
    expect(includeGradle).toContain('org.nativescript:fontmanager:1.0.20');
    expect(includeGradle).toContain('com.google.code.gson:gson:2.10');
    expect(includeGradle).not.toContain('src/main/jniLibs');
    expect(includeGradle).not.toContain('libns_mason_v2.so');
  });

  it('integrates cleanly with build-android-app.mjs presets (standard, mason, hybrid)', async () => {
    const buildScript = await import('../../../../../scripts/build-android-app.mjs');
    const demoCompatDir = path.join(REPO_ROOT, 'apps', 'demo-compat');

    const standardPkgs = buildScript.discoverAndroidPlatformPackages(
      demoCompatDir,
      buildScript.resolveBackendPreset('standard'),
    );
    expect(standardPkgs.map((p: { name: string }) => p.name)).toContain(
      '@ns-experiment/compat-android',
    );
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
    expect(masonPkgs.map((p: { name: string }) => p.name)).not.toContain(
      '@ns-experiment/compat-android',
    );

    const hybridPkgs = buildScript.discoverAndroidPlatformPackages(
      demoCompatDir,
      buildScript.resolveBackendPreset('hybrid'),
    );
    expect(hybridPkgs.map((p: { name: string }) => p.name)).toContain(
      '@ns-experiment/compat-android',
    );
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
    // Guard against Kotlin 2.x JVM signature clashes between instance methods and @JvmStatic companion methods
    const [instanceSection, companionSection] = kt.split('companion object');
    expect(companionSection).toBeDefined();
    for (const jvmName of [
      'execInstance',
      'execBytesInstance',
      'getViewInstance',
      'getNodeInstance',
      'registerForeignViewInstance',
      'getRectInstance',
      'getRectArrayInstance',
      'setEventListenerInstance',
      'setImageLoaderInstance',
      'getImageLoaderInstance',
      'setAppFolderInstance',
      'setDeviceScaleInstance',
      'clearInstance',
    ]) {
      expect(instanceSection).toContain(`@JvmName("${jvmName}")`);
    }
    expect(companionSection).not.toContain('@JvmName(');
    expect(kt).not.toContain('NsMasonBackend');
    expect(kt).not.toContain('NsMasonViews');

    const lineCount = kt.trimEnd().split(/\r?\n/).length;
    expect(lineCount).toBeGreaterThanOrEqual(100);
    expect(lineCount).toBeLessThanOrEqual(200);
  });

  it('enforces NsMasonKitBackend and NsAndroidRuntime Android UI/UX invariants', () => {
    const readKotlinDir = (dir: string): string =>
      fs
        .readdirSync(dir)
        .filter((file) => file.endsWith('.kt'))
        .sort()
        .map((file) => fs.readFileSync(path.join(dir, file), 'utf8'))
        .join('\n');

    const backendDir = path.join(
      getMasonAndroidPlatformDir(),
      'java',
      'org',
      'nativescript',
      'experiment',
      'mason',
    );
    const backendKt = readKotlinDir(backendDir);

    // Mason preflight drops UA button chrome; all Mason elements default to Position.Relative for correct stacking.
    expect(backendKt).toContain('mason.preflight = true');
    expect(backendKt).toContain('s.position = Position.Relative');
    // CSS TRBL Rect(top, right, bottom, left) for margins, padding, borders, inset.
    expect(backendKt).toMatch(/Rect\(\s*top\s*=.*right\s*=.*bottom\s*=.*left\s*=/s);
    // SwitchCompat uses AppCompat ContextThemeWrapper so ?attr/switchStyle resolves even from Application context.
    expect(backendKt).toContain('ContextThemeWrapper(ctx, androidx.appcompat.R.style.Theme_AppCompat_NoActionBar)');
    // Horizontal Scroll children opt into MaxContent width and flexShrink=0f to avoid mid-word wrapping.
    expect(backendKt).toContain('applyHorizontalScrollChildSizing');
    expect(backendKt).toContain('Dimension.MaxContent');
    // Solid backgroundColor goes through style.setBackgroundColor(hex) so MasonKit sets BACKGROUND_COLOR_TYPE=1.
    expect(backendKt).toContain('style.setBackgroundColor(hex)');
    // Reactive TextView/Button color and weight updates resync MasonKit child TextNode attributes.
    expect(backendKt).toContain('refreshTextContainerVisuals');
    // Programmatic EditText inputType/transformationMethod changes suppress TextWatcher echoes.
    expect(backendKt).toContain('val prevSuppress = rec.suppressEvents');
    // Canonical OVERFLOW_MAP wire enum: 1=Clip, 2=Hidden, 3=Scroll, 4=Auto (never invert Scroll to Clip).
    expect(backendKt).toMatch(/1\s*->\s*Overflow\.Clip[\s\S]*2\s*->\s*Overflow\.Hidden[\s\S]*3\s*->\s*Overflow\.Scroll/);
    expect(backendKt).toContain('syncScrollAxesFromOverflow');
    // OP_WIDGET_TEXT defaults to flex-row + align-items:center so explicit-height text boxes vertically
    // center like NsTextHost without overriding horizontal textAlign.
    expect(backendKt).toMatch(/OP_WIDGET_TEXT\s*->[\s\S]*?s\.display\s*=\s*Display\.Flex[\s\S]*?s\.flexDirection\s*=\s*FlexDirection\.Row[\s\S]*?s\.alignItems\s*=\s*AlignItems\.Center/);
    // SwitchCompat and SeekBar must emit canonical checkedChange / valueChange events expected by
    // packages/hosts/core and all 5 framework adapters (Angular, Vue, React, Solid, XML).
    expect(backendKt).toContain('emitNodeValueEvent(rec.nodeId, "checkedChange"');
    expect(backendKt).toContain('emitNodeValueEvent(rec.nodeId, "valueChange"');
    expect(backendKt).not.toContain('"switchChange"');
    expect(backendKt).not.toContain('"sliderChange"');

    // Compat Standard backend OP_LABEL defaults to Gravity.START or Gravity.CENTER_VERTICAL.
    const standardBackendDir = path.join(
      REPO_ROOT,
      'packages', 'runtime', 'compat', 'android',
      'platforms',
      'android',
      'src',
      'main',
      'java',
      'org',
      'nativescript',
      'experiment',
      'standard',
    );
    const standardBackendKt = readKotlinDir(standardBackendDir);
    expect(standardBackendKt).toMatch(/OP_LABEL\s*->[\s\S]*?gravity\s*=\s*Gravity\.START or Gravity\.CENTER_VERTICAL/);

    // NsAndroidRuntime defers widget event emission while inFlushBatch is true so callbacks cannot
    // re-entrantly reset the shared DirectByteBuffer mid-executeBatch.
    const runtimeDir = path.join(
      REPO_ROOT,
      'packages',
      'hosts', 'android',
      'platforms',
      'android',
      'src',
      'main',
      'java',
      'org',
      'nativescript',
      'experiment',
    );
    const runtimeKt = readKotlinDir(runtimeDir);
    expect(runtimeKt).toContain('if (inFlushBatch)');
    expect(runtimeKt).toContain('mainHandler.post { uiEventListener?.onNodeValueEvent(nodeId, eventName, value) }');
  });
});
