import path from 'node:path';
import { fileURLToPath } from 'node:url';

export interface CollectionViewAndroidMetadata {
  readonly packageName: '@ns-experiment/widget-collection-view-android';
  readonly platform: 'android';
  readonly pluginClass: 'org.nativescript.experiment.collectionview.NsCollectionViewPlugin';
}

export const COLLECTION_VIEW_ANDROID_METADATA: CollectionViewAndroidMetadata = Object.freeze({
  packageName: '@ns-experiment/widget-collection-view-android',
  platform: 'android',
  pluginClass: 'org.nativescript.experiment.collectionview.NsCollectionViewPlugin',
});

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const PACKAGE_ROOT = path.resolve(__dirname, '..');

export function getCollectionViewAndroidPackageRoot(): string {
  return PACKAGE_ROOT;
}

export function getCollectionViewAndroidPlatformDir(): string {
  return path.join(PACKAGE_ROOT, 'platforms', 'android');
}
