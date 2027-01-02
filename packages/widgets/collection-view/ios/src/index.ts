import path from 'node:path';
import { fileURLToPath } from 'node:url';

export interface CollectionViewIOSMetadata {
  readonly packageName: '@ns-experiment/widget-collection-view-ios';
  readonly platform: 'ios';
  readonly pluginClass: 'NsCollectionViewPluginIOS';
  readonly podspecName: 'NsCollectionViewIOS.podspec';
}

export const COLLECTION_VIEW_IOS_METADATA: CollectionViewIOSMetadata = Object.freeze({
  packageName: '@ns-experiment/widget-collection-view-ios',
  platform: 'ios',
  pluginClass: 'NsCollectionViewPluginIOS',
  podspecName: 'NsCollectionViewIOS.podspec',
});

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const PACKAGE_ROOT = path.resolve(__dirname, '..');

export function getCollectionViewIOSPackageRoot(): string {
  return PACKAGE_ROOT;
}

export function getCollectionViewIOSPlatformDir(): string {
  return path.join(PACKAGE_ROOT, 'platforms', 'ios');
}
