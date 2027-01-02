import path from 'node:path';
import { fileURLToPath } from 'node:url';

/**
 * Zero-manifest WinUI 3 native companion package for `@ns-experiment/widget-navigation`.
 *
 * Implements `ns/ActionBar` (`Grid` / `CommandBar`) and `ns/FragmentHost` (native
 * WinUI `UIElement` page stack with generation-guarded transitions) under
 * `platforms/windows/src/NsWinUINavigationPlugin.cpp`.
 */

export const WINUI_ACTION_BAR_WIDGET_NAME = 'ns/ActionBar' as const;
export const WINUI_FRAGMENT_HOST_WIDGET_NAME = 'ns/FragmentHost' as const;
export const WINUI_ACTION_BAR_NATIVE_CLASS = 'Microsoft.UI.Xaml.Controls.CommandBar' as const;
export const WINUI_FRAGMENT_HOST_NATIVE_CLASS = 'Microsoft.UI.Xaml.Controls.Grid' as const;
export const WINUI_ACTION_BAR_PLUGIN_SYMBOL = 'NsWinUIActionBarPlugin' as const;
export const WINUI_FRAGMENT_HOST_PLUGIN_SYMBOL = 'NsWinUIFragmentHostPlugin' as const;

export interface NavigationWindowsMetadata {
  readonly packageName: '@ns-experiment/widget-navigation-windows';
  readonly platform: 'windows';
  readonly widgets: readonly ['ns/ActionBar', 'ns/FragmentHost'];
  readonly pluginSymbols: readonly ['NsWinUIActionBarPlugin', 'NsWinUIFragmentHostPlugin'];
}

export const NAVIGATION_WINDOWS_METADATA: NavigationWindowsMetadata = Object.freeze({
  packageName: '@ns-experiment/widget-navigation-windows',
  platform: 'windows',
  widgets: Object.freeze([WINUI_ACTION_BAR_WIDGET_NAME, WINUI_FRAGMENT_HOST_WIDGET_NAME] as const),
  pluginSymbols: Object.freeze([
    WINUI_ACTION_BAR_PLUGIN_SYMBOL,
    WINUI_FRAGMENT_HOST_PLUGIN_SYMBOL,
  ] as const),
});

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const PACKAGE_ROOT = path.resolve(__dirname, '..');

export function getNavigationWindowsPackageRoot(): string {
  return PACKAGE_ROOT;
}

export function getNavigationWindowsPlatformDir(): string {
  return path.join(PACKAGE_ROOT, 'platforms', 'windows');
}
