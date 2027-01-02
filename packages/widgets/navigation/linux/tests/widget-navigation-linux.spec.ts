import { existsSync, readFileSync } from 'node:fs';
import path from 'node:path';
import { describe, expect, it } from 'vitest';
import {
  GTK4_ACTION_BAR_NATIVE_CLASS,
  GTK4_ACTION_BAR_PLUGIN_SYMBOL,
  GTK4_ACTION_BAR_WIDGET_NAME,
  GTK4_FRAGMENT_HOST_NATIVE_CLASS,
  GTK4_FRAGMENT_HOST_PLUGIN_SYMBOL,
  GTK4_FRAGMENT_HOST_WIDGET_NAME,
  NAVIGATION_LINUX_METADATA,
  getNavigationLinuxPackageRoot,
  getNavigationLinuxPlatformDir,
} from '../src/index.js';

describe('@ns-experiment/widget-navigation-linux companion package', () => {
  it('ships GTK4 GtkHeaderBar + GtkStack C++17 plugins and CMakeLists with zero custom manifest', () => {
    const pkgRoot = getNavigationLinuxPackageRoot();
    const pkgJson = JSON.parse(
      readFileSync(path.join(pkgRoot, 'package.json'), 'utf8'),
    ) as Record<string, unknown>;
    expect(pkgJson['name']).toBe('@ns-experiment/widget-navigation-linux');
    expect(pkgJson['ns']).toBeUndefined();
    expect(pkgJson['sideEffects']).toBe(false);

    const platDir = getNavigationLinuxPlatformDir();
    const cmakePath = path.join(platDir, 'CMakeLists.txt');
    const cppPath = path.join(platDir, 'src', 'NsGtk4NavigationPlugin.cpp');
    const actionBarHdrPath = path.join(platDir, 'src', 'NsGtk4ActionBar.h');
    const jsonHdrPath = path.join(platDir, 'src', 'NsGtk4NavigationJson.h');
    expect(existsSync(cmakePath)).toBe(true);
    expect(existsSync(cppPath)).toBe(true);
    expect(existsSync(actionBarHdrPath)).toBe(true);
    expect(existsSync(jsonHdrPath)).toBe(true);

    const cmake = readFileSync(cmakePath, 'utf8');
    expect(cmake).toContain('NsGtk4NavigationPlugin.cpp');
    expect(cmake).toContain('cxx_std_17');

    const cpp = readFileSync(cppPath, 'utf8');
    const allSources = `${cpp}\n${readFileSync(actionBarHdrPath, 'utf8')}\n${readFileSync(jsonHdrPath, 'utf8')}`;
    expect(allSources).toContain('gtk_header_bar_new');
    expect(allSources).toContain('gtk_stack_new');
    expect(allSources).toContain('GTK_STACK_TRANSITION_TYPE_SLIDE_LEFT_RIGHT');
    expect(allSources).toContain('GTK_STACK_TRANSITION_TYPE_CROSSFADE');
    expect(allSources).toContain('GTK_STACK_TRANSITION_TYPE_NONE');
    expect(allSources).toContain('backTap');
    expect(allSources).toContain('actionTap');
    expect(allSources).toContain('activeChanged');
    expect(allSources).toContain('popped');
    expect(allSources).toContain('destroyed');
    expect(allSources).toContain('setStack');
    expect(cpp).toContain(
      `NS_REGISTER_WIDGET_PLUGIN("${GTK4_ACTION_BAR_WIDGET_NAME}", ${GTK4_ACTION_BAR_PLUGIN_SYMBOL})`,
    );
    expect(cpp).toContain(
      `NS_REGISTER_WIDGET_PLUGIN("${GTK4_FRAGMENT_HOST_WIDGET_NAME}", ${GTK4_FRAGMENT_HOST_PLUGIN_SYMBOL})`,
    );
    expect(GTK4_ACTION_BAR_NATIVE_CLASS).toBe('GtkHeaderBar');
    expect(GTK4_FRAGMENT_HOST_NATIVE_CLASS).toBe('GtkStack');
    expect(NAVIGATION_LINUX_METADATA.widgets).toEqual(['ns/ActionBar', 'ns/FragmentHost']);
  });
});
