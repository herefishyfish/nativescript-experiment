import { existsSync, readFileSync } from 'node:fs';
import { resolve } from 'node:path';
import { describe, expect, it } from 'vitest';
import {
  GTK4_COLLECTION_VIEW_INNER_CLASS,
  GTK4_COLLECTION_VIEW_NATIVE_CLASS,
  GTK4_COLLECTION_VIEW_PLUGIN_SYMBOL,
  GTK4_COLLECTION_VIEW_WIDGET_NAME,
} from '../src/index.js';

describe('@ns-experiment/widget-collection-view-linux companion', () => {
  const pkgRoot = resolve(import.meta.dirname, '..');

  it('ships real GTK4 GtkScrolledWindow + GtkListView C++ plugin with zero custom manifest', () => {
    const pkgJson = JSON.parse(readFileSync(resolve(pkgRoot, 'package.json'), 'utf8')) as Record<
      string,
      unknown
    >;
    expect(pkgJson.name).toBe('@ns-experiment/widget-collection-view-linux');
    expect(pkgJson.ns).toBeUndefined();

    const cppPath = resolve(
      pkgRoot,
      'platforms/linux/src/NsGtk4CollectionViewPlugin.cpp',
    );
    expect(existsSync(cppPath)).toBe(true);
    const cpp = readFileSync(cppPath, 'utf8');
    expect(cpp).toContain('gtk_list_view_new');
    expect(cpp).toContain('gtk_scrolled_window_new');
    expect(cpp).toContain('gtk_string_list_new');
    expect(cpp).toContain('gtk_signal_list_item_factory_new');
    expect(cpp).toContain('NsDesktopWidgetPlugin');
    expect(cpp).toContain(
      `NS_REGISTER_WIDGET_PLUGIN("${GTK4_COLLECTION_VIEW_WIDGET_NAME}", ${GTK4_COLLECTION_VIEW_PLUGIN_SYMBOL})`,
    );
    expect(GTK4_COLLECTION_VIEW_NATIVE_CLASS).toBe('GtkScrolledWindow');
    expect(GTK4_COLLECTION_VIEW_INNER_CLASS).toBe('GtkListView');
  });
});
