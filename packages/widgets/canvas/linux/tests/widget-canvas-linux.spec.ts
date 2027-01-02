import { existsSync, readFileSync } from 'node:fs';
import { resolve } from 'node:path';
import { describe, expect, it } from 'vitest';
import {
  GTK4_CANVAS_NATIVE_CLASS,
  GTK4_CANVAS_PLUGIN_SYMBOL,
  GTK4_CANVAS_PROTOCOL,
  GTK4_CANVAS_WIDGET_NAME,
} from '../src/index.js';

describe('@ns-experiment/widget-canvas-linux companion', () => {
  const pkgRoot = resolve(import.meta.dirname, '..');

  it('ships GTK4 GtkDrawingArea + Cairo CNV1 C++17 plugin and offscreen Cairo test', () => {
    const pkgJson = JSON.parse(readFileSync(resolve(pkgRoot, 'package.json'), 'utf8')) as Record<
      string,
      unknown
    >;
    expect(pkgJson['name']).toBe('@ns-experiment/widget-canvas-linux');
    expect(pkgJson['sideEffects']).toBe(false);
    expect('ns' in pkgJson).toBe(false);

    const cppPath = resolve(pkgRoot, 'platforms/linux/src/NsGtk4CanvasPlugin.cpp');
    const cmakePath = resolve(pkgRoot, 'platforms/linux/CMakeLists.txt');
    const cairoTestPath = resolve(pkgRoot, 'platforms/linux/tests/ns_gtk4_canvas_cairo_test.cpp');
    expect(existsSync(cppPath)).toBe(true);
    expect(existsSync(cmakePath)).toBe(true);
    expect(existsSync(cairoTestPath)).toBe(true);

    const cpp = readFileSync(cppPath, 'utf8');
    expect(cpp).toContain('gtk_drawing_area_new');
    expect(cpp).toContain('gtk_drawing_area_set_draw_func');
    expect(cpp).toContain('cairo_t');
    expect(cpp).toContain('0x31564E43u');
    expect(cpp).toContain('NsDesktopWidgetPlugin');
    expect(cpp).toContain(
      `NS_REGISTER_WIDGET_PLUGIN("${GTK4_CANVAS_WIDGET_NAME}", ${GTK4_CANVAS_PLUGIN_SYMBOL})`,
    );
    expect(GTK4_CANVAS_NATIVE_CLASS).toBe('GtkDrawingArea');
    expect(GTK4_CANVAS_PROTOCOL).toBe('CNV1');
  });
});
