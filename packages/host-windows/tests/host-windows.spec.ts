import { existsSync } from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { describe, expect, it, vi } from 'vitest';
import {
  EdgeMask,
  FlexDirection,
  HostVisibility,
  StyleProp,
  WidgetOpcode,
  createKernel,
  f32ToU32,
} from '@ns-experiment/kernel';
import { createMasonLayoutEngine } from '@ns-experiment/layout-mason';
import { createWindowsHostAdapter, type WinUINativeBridge } from '../src/index.js';

const __dirname = path.dirname(fileURLToPath(import.meta.url));

describe('@ns-experiment/host-windows WinUI 3 HostAdapter', () => {
  it('maps kernel ops and MasonKit frames onto Canvas, TextBlock, and Image', () => {
    const bridge: WinUINativeBridge = {
      createView: vi.fn(),
      destroyView: vi.fn(),
      attachChild: vi.fn(),
      detachChild: vi.fn(),
      applyFrame: vi.fn(),
      dispatchHostOp: vi.fn(),
      dispatchWidgetProp: vi.fn(),
      dispatchWidgetStringProp: vi.fn(),
    };

    const host = createWindowsHostAdapter(bridge);
    const mason = createMasonLayoutEngine();
    const kernel = createKernel({
      layout: mason,
      host,
      widgets: host.createWidgetHandlers(),
    });

    const root = kernel.createNode(WidgetOpcode.VIEW);
    const text = kernel.createNode(WidgetOpcode.TEXT);
    const img = kernel.createNode(WidgetOpcode.IMAGE);

    kernel.setRoot(root);
    kernel.appendChild(root, text);
    kernel.appendChild(root, img);

    kernel.setStyleI32(root, StyleProp.FLEX_DIRECTION, FlexDirection.ROW);
    kernel.setStyleEdgesF32(root, StyleProp.PADDING, 20, EdgeMask.ALL);
    kernel.setStyleF32(root, StyleProp.GAP, 12);
    kernel.setStyleF32(text, StyleProp.WIDTH, 200);
    kernel.setStyleF32(text, StyleProp.HEIGHT, 32);
    kernel.setStyleF32(img, StyleProp.WIDTH, 48);
    kernel.setStyleF32(img, StyleProp.HEIGHT, 48);

    kernel.setHostBgColor(root, 0x202020ff);
    kernel.setHostOpacity(root, 0.85);
    kernel.setHostVisibility(img, HostVisibility.HIDDEN);
    kernel.setHostClip(root, true);

    kernel.setWidgetStringProp(text, WidgetOpcode.TEXT, 1, 'Hello WinUI 3');
    kernel.setWidgetProp(text, WidgetOpcode.TEXT, 2, f32ToU32(18));
    kernel.setWidgetStringProp(img, WidgetOpcode.IMAGE, 1, 'ms-appx:///Assets/Logo.png');

    kernel.computeLayout(root, 800, 600);
    kernel.flush();

    expect(host.platform).toBe('windows');
    expect(host.getElement(root)?.control).toBe('Canvas');
    expect(host.getElement(root)?.backgroundColor).toBe(0x202020ff);
    expect(host.getElement(root)?.opacity).toBeCloseTo(0.85, 5);
    expect(host.getElement(root)?.clipToBounds).toBe(true);

    expect(host.getElement(text)?.control).toBe('TextBlock');
    expect(host.getElement(text)?.text).toBe('Hello WinUI 3');
    expect(host.getElement(text)?.fontSize).toBeCloseTo(18, 5);
    expect(host.getElement(text)?.frame).toEqual({ x: 20, y: 20, width: 200, height: 32 });

    expect(host.getElement(img)?.control).toBe('Image');
    expect(host.getElement(img)?.visibility).toBe(HostVisibility.HIDDEN);
    expect(host.getElement(img)?.imageSource).toBe('ms-appx:///Assets/Logo.png');
    expect(host.getElement(img)?.frame).toEqual({ x: 232, y: 20, width: 48, height: 48 });

    expect(bridge.applyFrame).toHaveBeenCalledWith(img, 232, 20, 48, 48);

    // WinUI 3 C++/WinRT native source shell exists
    expect(
      existsSync(path.resolve(__dirname, '../platforms/windows/src/NsWinUIHost.h')),
    ).toBe(true);
    expect(
      existsSync(path.resolve(__dirname, '../platforms/windows/src/NsWinUIHost.cpp')),
    ).toBe(true);
  });
});
