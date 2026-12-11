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
import { createLinuxHostAdapter, type Gtk4NativeBridge } from '../src/index.js';

const __dirname = path.dirname(fileURLToPath(import.meta.url));

describe('@ns-experiment/host-linux GTK4 HostAdapter', () => {
  it('maps kernel ops and MasonKit frames onto GtkFixed, GtkLabel, and GtkPicture', () => {
    const bridge: Gtk4NativeBridge = {
      createView: vi.fn(),
      destroyView: vi.fn(),
      attachChild: vi.fn(),
      detachChild: vi.fn(),
      applyFrame: vi.fn(),
      dispatchHostOp: vi.fn(),
      dispatchWidgetProp: vi.fn(),
      dispatchWidgetStringProp: vi.fn(),
    };

    const host = createLinuxHostAdapter(bridge);
    const mason = createMasonLayoutEngine();
    const kernel = createKernel({
      layout: mason,
      host,
      widgets: host.createWidgetHandlers(),
    });

    const root = kernel.createNode(WidgetOpcode.VIEW);
    const label = kernel.createNode(WidgetOpcode.TEXT);
    const pic = kernel.createNode(WidgetOpcode.IMAGE);

    kernel.setRoot(root);
    kernel.appendChild(root, label);
    kernel.appendChild(root, pic);

    kernel.setStyleI32(root, StyleProp.FLEX_DIRECTION, FlexDirection.COLUMN);
    kernel.setStyleEdgesF32(root, StyleProp.PADDING, 10, EdgeMask.ALL);
    kernel.setStyleF32(root, StyleProp.GAP, 6);
    kernel.setStyleF32(label, StyleProp.HEIGHT, 24);
    kernel.setStyleF32(pic, StyleProp.HEIGHT, 80);

    kernel.setHostBgColor(root, 0x303030ff);
    kernel.setHostOpacity(root, 0.95);
    kernel.setHostVisibility(pic, HostVisibility.COLLAPSED);
    kernel.setHostClip(root, true);

    kernel.setWidgetStringProp(label, WidgetOpcode.TEXT, 1, 'Hello GTK4');
    kernel.setWidgetProp(label, WidgetOpcode.TEXT, 2, f32ToU32(15));
    kernel.setWidgetStringProp(pic, WidgetOpcode.IMAGE, 1, '/usr/share/icons/ns.png');

    kernel.computeLayout(root, 500, 400);
    kernel.flush();

    expect(host.platform).toBe('linux');
    expect(host.getWidget(root)?.widget).toBe('GtkFixed');
    expect(host.getWidget(root)?.backgroundColor).toBe(0x303030ff);
    expect(host.getWidget(root)?.opacity).toBeCloseTo(0.95, 5);
    expect(host.getWidget(root)?.overflowHidden).toBe(true);

    expect(host.getWidget(label)?.widget).toBe('GtkLabel');
    expect(host.getWidget(label)?.label).toBe('Hello GTK4');
    expect(host.getWidget(label)?.fontSize).toBeCloseTo(15, 5);
    expect(host.getWidget(label)?.frame).toEqual({ x: 10, y: 10, width: 480, height: 24 });

    expect(host.getWidget(pic)?.widget).toBe('GtkPicture');
    expect(host.getWidget(pic)?.visibility).toBe(HostVisibility.COLLAPSED);
    expect(host.getWidget(pic)?.pictureFilename).toBe('/usr/share/icons/ns.png');
    expect(host.getWidget(pic)?.frame).toEqual({ x: 10, y: 40, width: 480, height: 80 });

    expect(bridge.applyFrame).toHaveBeenCalledWith(pic, 10, 40, 480, 80);

    // GTK4 C11 native source shell exists
    expect(
      existsSync(path.resolve(__dirname, '../platforms/linux/src/ns_gtk4_host.h')),
    ).toBe(true);
    expect(
      existsSync(path.resolve(__dirname, '../platforms/linux/src/ns_gtk4_host.c')),
    ).toBe(true);
  });
});
