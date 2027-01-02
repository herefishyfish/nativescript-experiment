/**
 * Zero-manifest WinUI 3 + Direct2D + WIC native companion package for `@ns-experiment/widget-canvas`.
 *
 * The native Direct2D implementation under `platforms/windows/src/NsWinUICanvasPlugin.cpp`
 * decodes the canonical `CNV1` (`0x31564E43`) binary command buffer in one crossing per frame.
 */

export const WINUI_CANVAS_WIDGET_NAME = 'ns/Canvas' as const;
export const WINUI_CANVAS_NATIVE_CLASS = 'Microsoft.UI.Xaml.Controls.Image' as const;
export const WINUI_CANVAS_PLUGIN_SYMBOL = 'NsWinUICanvasPlugin' as const;
export const WINUI_CANVAS_PROTOCOL = 'CNV1' as const;
