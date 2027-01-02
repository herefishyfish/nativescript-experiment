import { existsSync, readFileSync } from 'node:fs';
import path from 'node:path';
import { describe, expect, it } from 'vitest';
import {
  COMPAT_ANDROID_METADATA,
  getCompatAndroidPackageRoot,
  getCompatAndroidPlatformDir,
} from '../src/index.js';

describe('@ns-experiment/compat-android companion package', () => {
  it('houses the Android legacy layout and standard widget Kotlin backend with SPI services', () => {
    const platDir = getCompatAndroidPlatformDir();
    const javaBase = path.join(platDir, 'src/main/java/org/nativescript/experiment');

    for (const rel of [
      'NsLegacyContainers.kt',
      'NsLegacyFlexboxLayout.kt',
      'NsLegacyGridLayout.kt',
      'NsLegacyHelpers.kt',
      'NsLegacyLayoutBase.kt',
      'standard/NsStandardBackend.kt',
      'standard/NsStandardUniversalAdapter.kt',
      'standard/NsStandardWidgetPlugin.kt',
      'standard/NsPickerWidgetPlugin.kt',
      'standard/NsCompatHelpers.kt',
    ]) {
      expect(existsSync(path.join(javaBase, rel)), `Missing ${rel}`).toBe(true);
    }

    const spiPath = path.join(
      platDir,
      'src/main/resources/META-INF/services/org.nativescript.experiment.NsLayoutBackend',
    );
    expect(readFileSync(spiPath, 'utf8').trim()).toBe(COMPAT_ANDROID_METADATA.backendClass);
    expect(COMPAT_ANDROID_METADATA.standardOpcodes).toHaveLength(19);
    expect(existsSync(path.join(getCompatAndroidPackageRoot(), 'package.json'))).toBe(true);
  });
});
