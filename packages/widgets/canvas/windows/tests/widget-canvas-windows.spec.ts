import { existsSync, readFileSync } from 'node:fs';
import { resolve } from 'node:path';
import { describe, expect, it } from 'vitest';
import {
  WINUI_CANVAS_NATIVE_CLASS,
  WINUI_CANVAS_PLUGIN_SYMBOL,
  WINUI_CANVAS_PROTOCOL,
  WINUI_CANVAS_WIDGET_NAME,
} from '../src/index.js';

describe('@ns-experiment/widget-canvas-windows companion', () => {
  const pkgRoot = resolve(import.meta.dirname, '..');

  it('ships Direct2D + WIC CNV1 C++20 plugin and CMakeLists with zero custom manifest', () => {
    const pkgJson = JSON.parse(readFileSync(resolve(pkgRoot, 'package.json'), 'utf8')) as Record<
      string,
      unknown
    >;
    expect(pkgJson['name']).toBe('@ns-experiment/widget-canvas-windows');
    expect(pkgJson['sideEffects']).toBe(false);
    expect('ns' in pkgJson).toBe(false);

    const cppPath = resolve(pkgRoot, 'platforms/windows/src/NsWinUICanvasPlugin.cpp');
    const cmakePath = resolve(pkgRoot, 'platforms/windows/CMakeLists.txt');
    expect(existsSync(cppPath)).toBe(true);
    expect(existsSync(cmakePath)).toBe(true);

    const cpp = readFileSync(cppPath, 'utf8');
    expect(cpp).toContain('ID2D1RenderTarget');
    expect(cpp).toContain('ID2D1PathGeometry');
    expect(cpp).toContain('ID2D1SolidColorBrush');
    expect(cpp).toContain('IWICBitmap');
    expect(cpp).toContain('0x31564E43u');
    expect(cpp).toContain('NsDesktopWidgetPlugin');
    expect(cpp).toContain(
      `NS_REGISTER_WIDGET_PLUGIN("${WINUI_CANVAS_WIDGET_NAME}", ${WINUI_CANVAS_PLUGIN_SYMBOL})`,
    );
    expect(WINUI_CANVAS_NATIVE_CLASS).toBe('Microsoft.UI.Xaml.Controls.Image');
    expect(WINUI_CANVAS_PROTOCOL).toBe('CNV1');
  });
});
