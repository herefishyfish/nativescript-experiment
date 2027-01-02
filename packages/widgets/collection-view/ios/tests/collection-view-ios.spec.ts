import { existsSync, readFileSync } from 'node:fs';
import path from 'node:path';
import { describe, expect, it } from 'vitest';
import {
  COLLECTION_VIEW_IOS_METADATA,
  getCollectionViewIOSPlatformDir,
} from '../src/index.js';

describe('@ns-experiment/widget-collection-view-ios companion package', () => {
  it('ships UICollectionView Swift plugin and CocoaPods podspec under platforms/ios/', () => {
    const platDir = getCollectionViewIOSPlatformDir();
    const swiftPath = path.join(platDir, 'src', 'NsCollectionViewIOS.swift');
    const podspecPath = path.join(platDir, COLLECTION_VIEW_IOS_METADATA.podspecName);

    expect(existsSync(swiftPath)).toBe(true);
    expect(existsSync(podspecPath)).toBe(true);

    const swift = readFileSync(swiftPath, 'utf8');
    expect(swift).toContain('public final class NsCollectionViewPluginIOS');
    expect(swift).toContain('UICollectionViewFlowLayout');
    expect(swift).toContain('UIRefreshControl');
    expect(swift).toContain('itemTap');
    expect(swift).toContain('loadMore');
  });
});
