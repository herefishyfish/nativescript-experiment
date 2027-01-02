import { existsSync, readFileSync } from 'node:fs';
import { resolve } from 'node:path';
import { describe, expect, it } from 'vitest';
import {
  WINUI_COLLECTION_VIEW_NATIVE_CLASS,
  WINUI_COLLECTION_VIEW_PLUGIN_SYMBOL,
  WINUI_COLLECTION_VIEW_WIDGET_NAME,
} from '../src/index.js';

describe('@ns-experiment/widget-collection-view-windows companion', () => {
  const pkgRoot = resolve(import.meta.dirname, '..');

  it('ships real WinUI 3 ListView C++/WinRT plugin with zero custom manifest', () => {
    const pkgJson = JSON.parse(readFileSync(resolve(pkgRoot, 'package.json'), 'utf8')) as Record<
      string,
      unknown
    >;
    expect(pkgJson.name).toBe('@ns-experiment/widget-collection-view-windows');
    expect(pkgJson.ns).toBeUndefined();

    const cppPath = resolve(
      pkgRoot,
      'platforms/windows/src/NsWinUICollectionViewPlugin.cpp',
    );
    expect(existsSync(cppPath)).toBe(true);
    const cpp = readFileSync(cppPath, 'utf8');
    expect(cpp).toContain('Microsoft.UI.Xaml.Controls.h');
    expect(cpp).toContain('muxc::ListView');
    expect(cpp).toContain('NsDesktopWidgetPlugin');
    expect(cpp).toContain(
      `NS_REGISTER_WIDGET_PLUGIN("${WINUI_COLLECTION_VIEW_WIDGET_NAME}", ${WINUI_COLLECTION_VIEW_PLUGIN_SYMBOL})`,
    );
    expect(WINUI_COLLECTION_VIEW_NATIVE_CLASS).toBe('Microsoft.UI.Xaml.Controls.ListView');
  });
});
