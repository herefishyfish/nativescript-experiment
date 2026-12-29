/**
 * Zero-manifest GTK4 native companion package for `@ns-experiment/widget-collection-view`.
 *
 * The native GTK4 `GtkScrolledWindow` + `GtkListView` implementation under
 * `platforms/linux/src/NsGtk4CollectionViewPlugin.cpp` is auto-discovered and
 * compiled directly into `ns_linux_host.node` by `scripts/build-linux-host.mjs`.
 */

export const GTK4_COLLECTION_VIEW_WIDGET_NAME = 'ns/CollectionView' as const;
export const GTK4_COLLECTION_VIEW_NATIVE_CLASS = 'GtkScrolledWindow' as const;
export const GTK4_COLLECTION_VIEW_INNER_CLASS = 'GtkListView' as const;
export const GTK4_COLLECTION_VIEW_PLUGIN_SYMBOL = 'NsGtk4CollectionViewPlugin' as const;
