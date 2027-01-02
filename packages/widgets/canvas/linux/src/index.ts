/**
 * Zero-manifest GTK4 + Cairo native companion package for `@ns-experiment/widget-canvas`.
 *
 * The native GTK4 `GtkDrawingArea` + Cairo `cairo_t` implementation under
 * `platforms/linux/src/NsGtk4CanvasPlugin.cpp` decodes the canonical `CNV1` (`0x31564E43`)
 * binary command buffer in one crossing per frame.
 */

export const GTK4_CANVAS_WIDGET_NAME = 'ns/Canvas' as const;
export const GTK4_CANVAS_NATIVE_CLASS = 'GtkDrawingArea' as const;
export const GTK4_CANVAS_PLUGIN_SYMBOL = 'NsGtk4CanvasPlugin' as const;
export const GTK4_CANVAS_PROTOCOL = 'CNV1' as const;
