export interface NavigationAndroidMetadata {
  readonly packageName: '@ns-experiment/widget-navigation-android';
  readonly platform: 'android';
  readonly widgets: readonly ['ns/ActionBar', 'ns/FragmentHost'];
  readonly pluginClasses: readonly [
    'org.nativescript.experiment.navigation.NsActionBarWidgetPlugin',
    'org.nativescript.experiment.navigation.NsFragmentHostPlugin',
  ];
}

export const NAVIGATION_ANDROID_METADATA: NavigationAndroidMetadata = Object.freeze({
  packageName: '@ns-experiment/widget-navigation-android',
  platform: 'android',
  widgets: Object.freeze(['ns/ActionBar', 'ns/FragmentHost'] as const),
  pluginClasses: Object.freeze([
    'org.nativescript.experiment.navigation.NsActionBarWidgetPlugin',
    'org.nativescript.experiment.navigation.NsFragmentHostPlugin',
  ] as const),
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

export function getNavigationAndroidPackageRoot(): string {
  return PACKAGE_ROOT;
}

export function getNavigationAndroidPlatformDir(): string {
  return joinLocalPath(PACKAGE_ROOT, 'platforms', 'android');
}
