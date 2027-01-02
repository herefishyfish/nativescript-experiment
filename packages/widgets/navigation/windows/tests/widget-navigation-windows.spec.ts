import { existsSync, readFileSync } from 'node:fs';
import path from 'node:path';
import { describe, expect, it } from 'vitest';
import {
  NAVIGATION_WINDOWS_METADATA,
  WINUI_ACTION_BAR_NATIVE_CLASS,
  WINUI_ACTION_BAR_PLUGIN_SYMBOL,
  WINUI_ACTION_BAR_WIDGET_NAME,
  WINUI_FRAGMENT_HOST_NATIVE_CLASS,
  WINUI_FRAGMENT_HOST_PLUGIN_SYMBOL,
  WINUI_FRAGMENT_HOST_WIDGET_NAME,
  getNavigationWindowsPackageRoot,
  getNavigationWindowsPlatformDir,
} from '../src/index.js';

describe('@ns-experiment/widget-navigation-windows companion package', () => {
  it('ships WinUI 3 ActionBar and FragmentHost C++20 plugins and CMakeLists with zero custom manifest', () => {
    const pkgRoot = getNavigationWindowsPackageRoot();
    const pkgJson = JSON.parse(
      readFileSync(path.join(pkgRoot, 'package.json'), 'utf8'),
    ) as Record<string, unknown>;
    expect(pkgJson['name']).toBe('@ns-experiment/widget-navigation-windows');
    expect(pkgJson['ns']).toBeUndefined();
    expect(pkgJson['sideEffects']).toBe(false);

    const platDir = getNavigationWindowsPlatformDir();
    const cmakePath = path.join(platDir, 'CMakeLists.txt');
    const cppPath = path.join(platDir, 'src', 'NsWinUINavigationPlugin.cpp');
    const actionBarHdrPath = path.join(platDir, 'src', 'NsWinUIActionBar.h');
    const jsonHdrPath = path.join(platDir, 'src', 'NsWinUINavigationJson.h');
    expect(existsSync(cmakePath)).toBe(true);
    expect(existsSync(cppPath)).toBe(true);
    expect(existsSync(actionBarHdrPath)).toBe(true);
    expect(existsSync(jsonHdrPath)).toBe(true);

    const cmake = readFileSync(cmakePath, 'utf8');
    expect(cmake).toContain('NsWinUINavigationPlugin.cpp');
    expect(cmake).toContain('cxx_std_20');

    const cpp = readFileSync(cppPath, 'utf8');
    const allSources = `${cpp}\n${readFileSync(actionBarHdrPath, 'utf8')}\n${readFileSync(jsonHdrPath, 'utf8')}`;
    expect(allSources).toContain('Microsoft.UI.Xaml.Controls.h');
    expect(allSources).toContain('muxc::CommandBar');
    expect(allSources).toContain('muxc::Grid');
    expect(allSources).toContain('transitionGeneration');
    expect(allSources).toContain('backTap');
    expect(allSources).toContain('actionTap');
    expect(allSources).toContain('activeChanged');
    expect(allSources).toContain('popped');
    expect(allSources).toContain('destroyed');
    expect(allSources).toContain('setStack');
    expect(cpp).toContain(
      `NS_REGISTER_WIDGET_PLUGIN("${WINUI_ACTION_BAR_WIDGET_NAME}", ${WINUI_ACTION_BAR_PLUGIN_SYMBOL})`,
    );
    expect(cpp).toContain(
      `NS_REGISTER_WIDGET_PLUGIN("${WINUI_FRAGMENT_HOST_WIDGET_NAME}", ${WINUI_FRAGMENT_HOST_PLUGIN_SYMBOL})`,
    );
    expect(WINUI_ACTION_BAR_NATIVE_CLASS).toBe('Microsoft.UI.Xaml.Controls.CommandBar');
    expect(WINUI_FRAGMENT_HOST_NATIVE_CLASS).toBe('Microsoft.UI.Xaml.Controls.Grid');
    expect(NAVIGATION_WINDOWS_METADATA.widgets).toEqual(['ns/ActionBar', 'ns/FragmentHost']);
  });
});
