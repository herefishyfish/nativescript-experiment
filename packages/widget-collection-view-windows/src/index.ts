/**
 * Zero-manifest Win32 native companion package for `@ns-experiment/widget-collection-view`.
 *
 * The native Win32 `SysListView32` (`WC_LISTVIEWW`) implementation under
 * `platforms/windows/src/NsWin32CollectionViewPlugin.cpp` is auto-discovered and
 * compiled directly into `ns_windows_host.node` by `scripts/build-windows-host.mjs`.
 */

export const WIN32_COLLECTION_VIEW_WIDGET_NAME = 'ns/CollectionView' as const;
export const WIN32_COLLECTION_VIEW_NATIVE_CLASS = 'SysListView32' as const;
export const WIN32_COLLECTION_VIEW_PLUGIN_SYMBOL = 'NsWin32CollectionViewPlugin' as const;
