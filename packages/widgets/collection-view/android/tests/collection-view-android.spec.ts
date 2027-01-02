import { existsSync, readFileSync } from 'node:fs';
import path from 'node:path';
import { describe, expect, it } from 'vitest';
import {
  COLLECTION_VIEW_ANDROID_METADATA,
  getCollectionViewAndroidPlatformDir,
} from '../src/index.js';

describe('@ns-experiment/widget-collection-view-android companion package', () => {
  it('ships RecyclerView Kotlin plugin, include.gradle, and ServiceLoader SPI', () => {
    const platDir = getCollectionViewAndroidPlatformDir();
    expect(existsSync(path.join(platDir, 'include.gradle'))).toBe(true);
    const javaBase = path.join(platDir, 'src/main/java/org/nativescript/experiment/collectionview');
    for (const f of [
      'NsCollectionViewAdapter.kt',
      'NsCollectionViewPlugin.kt',
      'NsCollectionViewTemplates.kt',
    ]) {
      expect(existsSync(path.join(javaBase, f)), `Missing ${f}`).toBe(true);
    }
    const spi = readFileSync(
      path.join(platDir, 'src/main/resources/META-INF/services/org.nativescript.experiment.NsWidgetPlugin'),
      'utf8',
    ).trim();
    expect(spi).toBe(COLLECTION_VIEW_ANDROID_METADATA.pluginClass);
  });
});
