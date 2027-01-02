import path from 'node:path';
import { fileURLToPath } from 'node:url';

/**
 * Zero-manifest GTK4 native companion package for `@ns-experiment/widget-navigation`.
 *
 * Implements `ns/ActionBar` (`GtkHeaderBar`) and `ns/FragmentHost` (`GtkStack` with
 * native slide/crossfade/none transitions) under `platforms/linux/src/NsGtk4NavigationPlugin.cpp`.
 */

export const GTK4_ACTION_BAR_WIDGET_NAME = 'ns/ActionBar' as const;
export const GTK4_FRAGMENT_HOST_WIDGET_NAME = 'ns/FragmentHost' as const;
export const GTK4_ACTION_BAR_NATIVE_CLASS = 'GtkHeaderBar' as const;
export const GTK4_FRAGMENT_HOST_NATIVE_CLASS = 'GtkStack' as const;
export const GTK4_ACTION_BAR_PLUGIN_SYMBOL = 'NsGtk4ActionBarPlugin' as const;
export const GTK4_FRAGMENT_HOST_PLUGIN_SYMBOL = 'NsGtk4FragmentHostPlugin' as const;

export interface NavigationLinuxMetadata {
  readonly packageName: '@ns-experiment/widget-navigation-linux';
  readonly platform: 'linux';
  readonly widgets: readonly ['ns/ActionBar', 'ns/FragmentHost'];
  readonly pluginSymbols: readonly ['NsGtk4ActionBarPlugin', 'NsGtk4FragmentHostPlugin'];
}

export const NAVIGATION_LINUX_METADATA: NavigationLinuxMetadata = Object.freeze({
  packageName: '@ns-experiment/widget-navigation-linux',
  platform: 'linux',
  widgets: Object.freeze([GTK4_ACTION_BAR_WIDGET_NAME, GTK4_FRAGMENT_HOST_WIDGET_NAME] as const),
  pluginSymbols: Object.freeze([
    GTK4_ACTION_BAR_PLUGIN_SYMBOL,
    GTK4_FRAGMENT_HOST_PLUGIN_SYMBOL,
  ] as const),
});

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const PACKAGE_ROOT = path.resolve(__dirname, '..');

export function getNavigationLinuxPackageRoot(): string {
  return PACKAGE_ROOT;
}

export function getNavigationLinuxPlatformDir(): string {
  return path.join(PACKAGE_ROOT, 'platforms', 'linux');
}
