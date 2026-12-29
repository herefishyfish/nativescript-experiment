import { existsSync, readFileSync } from 'node:fs';
import { resolve } from 'node:path';
import { describe, expect, it } from 'vitest';
import {
  WIN32_COLLECTION_VIEW_NATIVE_CLASS,
  WIN32_COLLECTION_VIEW_PLUGIN_SYMBOL,
  WIN32_COLLECTION_VIEW_WIDGET_NAME,
} from '../src/index.js';

describe('@ns-experiment/widget-collection-view-windows companion', () => {
  const pkgRoot = resolve(import.meta.dirname, '..');

  it('ships real Win32 SysListView32 C++ plugin with zero custom manifest', () => {
    const pkgJson = JSON.parse(readFileSync(resolve(pkgRoot, 'package.json'), 'utf8')) as Record<
      string,
      unknown
    >;
    expect(pkgJson.name).toBe('@ns-experiment/widget-collection-view-windows');
    expect(pkgJson.ns).toBeUndefined();

    const cppPath = resolve(
      pkgRoot,
      'platforms/windows/src/NsWin32CollectionViewPlugin.cpp',
    );
    expect(existsSync(cppPath)).toBe(true);
    const cpp = readFileSync(cppPath, 'utf8');
    expect(cpp).toContain('WC_LISTVIEWW');
    expect(cpp).toContain('CreateWindowExW');
    expect(cpp).toContain('NsDesktopWidgetPlugin');
    expect(cpp).toContain(
      `NS_REGISTER_WIDGET_PLUGIN("${WIN32_COLLECTION_VIEW_WIDGET_NAME}", ${WIN32_COLLECTION_VIEW_PLUGIN_SYMBOL})`,
    );
    expect(WIN32_COLLECTION_VIEW_NATIVE_CLASS).toBe('SysListView32');
  });
});
