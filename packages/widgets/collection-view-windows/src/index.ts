/**
 * Zero-manifest WinUI 3 native companion package for `@ns-experiment/widget-collection-view`.
 *
 * The native WinUI 3 `Microsoft.UI.Xaml.Controls.ListView` implementation under
 * `platforms/windows/src/NsWinUICollectionViewPlugin.cpp` is auto-discovered and
 * compiled directly into `ns_windows_host.node` by `scripts/build-windows-host.mjs`.
 */

export const WINUI_COLLECTION_VIEW_WIDGET_NAME = 'ns/CollectionView' as const;
export const WINUI_COLLECTION_VIEW_NATIVE_CLASS = 'Microsoft.UI.Xaml.Controls.ListView' as const;
export const WINUI_COLLECTION_VIEW_PLUGIN_SYMBOL = 'NsWinUICollectionViewPlugin' as const;

// Backwards-compatible aliases
export const WIN32_COLLECTION_VIEW_WIDGET_NAME = WINUI_COLLECTION_VIEW_WIDGET_NAME;
export const WIN32_COLLECTION_VIEW_NATIVE_CLASS = WINUI_COLLECTION_VIEW_NATIVE_CLASS;
export const WIN32_COLLECTION_VIEW_PLUGIN_SYMBOL = WINUI_COLLECTION_VIEW_PLUGIN_SYMBOL;
