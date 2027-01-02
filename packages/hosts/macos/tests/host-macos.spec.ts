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
import { createMacOSHostAdapter, type AppKitNativeBridge } from '../src/index.js';

const __dirname = path.dirname(fileURLToPath(import.meta.url));

describe('@ns-experiment/host-macos AppKit HostAdapter', () => {
  it('maps kernel ops and MasonKit frames onto NSView, NSTextField, and NSImageView', () => {
    const bridge: AppKitNativeBridge = {
      createView: vi.fn(),
      destroyView: vi.fn(),
      attachChild: vi.fn(),
      detachChild: vi.fn(),
      applyFrame: vi.fn(),
      dispatchHostOp: vi.fn(),
      dispatchWidgetProp: vi.fn(),
      dispatchWidgetStringProp: vi.fn(),
    };

    const host = createMacOSHostAdapter(bridge);
    const mason = createMasonLayoutEngine();
    const kernel = createKernel({
      layout: mason,
      host,
      widgets: host.createWidgetHandlers(),
    });

    const root = kernel.createNode(WidgetOpcode.VIEW);
    const label = kernel.createNode(WidgetOpcode.TEXT);
    const image = kernel.createNode(WidgetOpcode.IMAGE);

    kernel.setRoot(root);
    kernel.appendChild(root, label);
    kernel.appendChild(root, image);

    kernel.setStyleI32(root, StyleProp.FLEX_DIRECTION, FlexDirection.COLUMN);
    kernel.setStyleEdgesF32(root, StyleProp.PADDING, 16, EdgeMask.ALL);
    kernel.setStyleF32(label, StyleProp.HEIGHT, 28);
    kernel.setStyleF32(image, StyleProp.HEIGHT, 64);

    kernel.setHostBgColor(root, 0x1e1e1eff);
    kernel.setHostOpacity(root, 0.9);
    kernel.setHostVisibility(image, HostVisibility.VISIBLE);
    kernel.setHostClip(root, true);

    kernel.setWidgetProp(root, WidgetOpcode.VIEW, 1, f32ToU32(12));
    kernel.setWidgetStringProp(label, WidgetOpcode.TEXT, 1, 'Hello AppKit');
    kernel.setWidgetProp(label, WidgetOpcode.TEXT, 2, f32ToU32(16));
    kernel.setWidgetStringProp(image, WidgetOpcode.IMAGE, 1, 'logo.png');

    kernel.computeLayout(root, 640, 480);
    kernel.flush();

    expect(host.platform).toBe('macos');
    expect(host.getView(root)?.control).toBe('NSView');
    expect(host.getView(root)?.isFlipped).toBe(true);
    expect(host.getView(root)?.backgroundColor).toBe(0x1e1e1eff);
    expect(host.getView(root)?.opacity).toBeCloseTo(0.9, 5);
    expect(host.getView(root)?.masksToBounds).toBe(true);
    expect(host.getView(root)?.cornerRadius).toBeCloseTo(12, 5);
    expect(host.getView(root)?.children).toEqual([label, image]);

    expect(host.getView(label)?.control).toBe('NSTextField');
    expect(host.getView(label)?.stringValue).toBe('Hello AppKit');
    expect(host.getView(label)?.fontSize).toBeCloseTo(16, 5);
    expect(host.getView(label)?.frame).toEqual({ x: 16, y: 16, width: 608, height: 28 });

    expect(host.getView(image)?.control).toBe('NSImageView');
    expect(host.getView(image)?.imageSrc).toBe('logo.png');
    expect(host.getView(image)?.frame).toEqual({ x: 16, y: 44, width: 608, height: 64 });

    expect(bridge.applyFrame).toHaveBeenCalledWith(label, 16, 16, 608, 28);
    expect(bridge.dispatchWidgetStringProp).toHaveBeenCalledWith(
      WidgetOpcode.TEXT,
      label,
      1,
      'Hello AppKit',
    );

    // Swift AppKit native source shell exists
    expect(
      existsSync(path.resolve(__dirname, '../platforms/macos/src/NsAppKitHost.swift')),
    ).toBe(true);
  });
});
