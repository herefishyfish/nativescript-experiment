import path from 'node:path';
import { fileURLToPath } from 'node:url';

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

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const PACKAGE_ROOT = path.resolve(__dirname, '..');

export function getNavigationAndroidPackageRoot(): string {
  return PACKAGE_ROOT;
}

export function getNavigationAndroidPlatformDir(): string {
  return path.join(PACKAGE_ROOT, 'platforms', 'android');
}
