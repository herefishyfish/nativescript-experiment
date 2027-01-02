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

function resolvePackageRoot(): string {
  try {
    if (typeof import.meta.url === 'string' && import.meta.url.startsWith('file://')) {
      let pathname = decodeURIComponent(import.meta.url.replace(/^file:\/\/(?:localhost)?/i, ''));
      const isWinDrive = /^\/[A-Za-z]:\//.test(pathname);
      if (isWinDrive) {
        pathname = pathname.slice(1);
      }
      const normalized = pathname.replace(/\\/g, '/').replace(/\/+$/, '');
      const srcIdx = normalized.lastIndexOf('/');
      const rootIdx = srcIdx > 0 ? normalized.lastIndexOf('/', srcIdx - 1) : -1;
      if (rootIdx > 0) {
        const root = normalized.slice(0, rootIdx);
        return isWinDrive ? root.replace(/\//g, '\\') : root;
      }
    }
  } catch {
    // Non-file bundle runtime (e.g. Android V8 bundle)
  }
  return '.';
}

function joinLocalPath(base: string, ...segments: string[]): string {
  const sep = /^[A-Za-z]:\\/.test(base) ? '\\' : '/';
  return [base.replace(/[\\/]+$/, ''), ...segments].join(sep);
}

const PACKAGE_ROOT = resolvePackageRoot();

export function getCollectionViewAndroidPackageRoot(): string {
  return PACKAGE_ROOT;
}

export function getCollectionViewAndroidPlatformDir(): string {
  return joinLocalPath(PACKAGE_ROOT, 'platforms', 'android');
}
