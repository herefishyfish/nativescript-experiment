import path from 'node:path';
import { fileURLToPath } from 'node:url';

export interface NavigationIOSMetadata {
  readonly packageName: '@ns-experiment/widget-navigation-ios';
  readonly platform: 'ios';
  readonly widgets: readonly ['ns/ActionBar', 'ns/FragmentHost'];
  readonly pluginClasses: readonly ['NsActionBarPluginIOS', 'NsFragmentHostPluginIOS'];
  readonly podspecName: 'NsNavigationIOS.podspec';
}

export const NAVIGATION_IOS_METADATA: NavigationIOSMetadata = Object.freeze({
  packageName: '@ns-experiment/widget-navigation-ios',
  platform: 'ios',
  widgets: Object.freeze(['ns/ActionBar', 'ns/FragmentHost'] as const),
  pluginClasses: Object.freeze(['NsActionBarPluginIOS', 'NsFragmentHostPluginIOS'] as const),
  podspecName: 'NsNavigationIOS.podspec',
});

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const PACKAGE_ROOT = path.resolve(__dirname, '..');

export function getNavigationIOSPackageRoot(): string {
  return PACKAGE_ROOT;
}

export function getNavigationIOSPlatformDir(): string {
  return path.join(PACKAGE_ROOT, 'platforms', 'ios');
}
