import { existsSync } from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { describe, expect, it } from 'vitest';
import { StyleUnit } from '@ns-experiment/kernel';
import {
  LINUX_HOST_DESCRIPTOR,
  LinuxWidgetOpcode,
  createLinuxDesktopRuntime,
  createLinuxPlatformDriver,
  installMasonLinuxBatchGlobal,
  isLinuxNativeHostAvailable,
  isMasonLinuxBatchAvailable,
  loadLinuxNativeHostAddon,
  loadMasonLinuxBatch,
  mountLinuxCompatRoot,
  parseLinuxColorRgba,
  parseLinuxDim,
  parseLinuxEdgePx,
  resolveLinuxNativeHostAddonPath,
  resolveMasonLinuxBatchAddonPath,
  resolveMasonLinuxLibPath,
} from '../src/index.js';

const __dirname = path.dirname(fileURLToPath(import.meta.url));

describe('@ns-experiment/host-linux GTK4 Native Platform-View Host', () => {
  it('ships pure GTK4 platform-view source with all dead Phase-4 stubs and Cairo backend removed', () => {
    const srcDir = path.resolve(__dirname, '../platforms/linux/src');
    expect(existsSync(path.join(srcDir, 'NsGtk4Backend.cpp'))).toBe(true);

    // Dead Phase-4 stubs and custom Cairo drawing backend must stay deleted
    expect(existsSync(path.join(srcDir, 'ns_gtk4_host.h'))).toBe(false);
    expect(existsSync(path.join(srcDir, 'ns_gtk4_host.c'))).toBe(false);
    expect(existsSync(path.join(srcDir, 'NsGtkCairoBackend.cpp'))).toBe(false);
    expect(existsSync(path.join(srcDir, 'NsGtkCairoHost.h'))).toBe(false);
    expect(existsSync(path.join(srcDir, 'NsGtkCairoHost.cpp'))).toBe(false);
    expect(existsSync(path.join(srcDir, 'NsLinuxLayout.cpp'))).toBe(false);
    expect(existsSync(path.join(srcDir, 'NsLinuxNapi.cpp'))).toBe(false);
  });

  it('parses Linux protocol colors, dimensions, edges, and exposes native desktop API', () => {
    expect(LINUX_HOST_DESCRIPTOR.platform).toBe('linux');
    expect(parseLinuxColorRgba('#3584E4')).toBe(0x3584e4ff);
    expect(parseLinuxColorRgba('#abc')).toBe(0xaabbccff);
    expect(parseLinuxColorRgba('rgba(30, 30, 36, 0.5)')).toBe(0x1e1e2480);
    expect(parseLinuxColorRgba({ r: 28, g: 113, b: 216, a: 255 })).toBe(0x1c71d8ff);
    expect(parseLinuxColorRgba('transparent')).toBe(0x00000000);

    expect(parseLinuxDim('auto')).toEqual({ unit: StyleUnit.AUTO, value: 0 });
    expect(parseLinuxDim(240)).toEqual({ unit: StyleUnit.POINTS, value: 240 });
    expect(parseLinuxDim('50%')).toEqual({ unit: StyleUnit.PERCENT, value: 0.5 });
    expect(parseLinuxDim('128dp')).toEqual({ unit: StyleUnit.POINTS, value: 128 });
    expect(parseLinuxEdgePx('16px')).toBe(16);

    expect(LinuxWidgetOpcode.STACK_LAYOUT).toBe(0xb1);
    expect(LinuxWidgetOpcode.GRID_LAYOUT).toBe(0xb2);
    expect(LinuxWidgetOpcode.FLEXBOX_LAYOUT).toBe(0xb3);
    expect(LinuxWidgetOpcode.SCROLL_VIEW).toBe(0xb7);
    expect(LinuxWidgetOpcode.STD_SWITCH).toBe(0xbe);

    expect(typeof loadLinuxNativeHostAddon).toBe('function');
    expect(typeof loadMasonLinuxBatch).toBe('function');
    expect(typeof installMasonLinuxBatchGlobal).toBe('function');
    expect(typeof createLinuxDesktopRuntime).toBe('function');
    expect(typeof createLinuxPlatformDriver).toBe('function');
    expect(typeof mountLinuxCompatRoot).toBe('function');
    expect(resolveLinuxNativeHostAddonPath()).toContain('ns_linux_host.node');
    expect(resolveMasonLinuxBatchAddonPath()).toContain('ns_mason_linux_batch.node');
    expect(resolveMasonLinuxLibPath()).toContain('libmasonkit.so');
    if (process.platform !== 'linux') {
      expect(isLinuxNativeHostAvailable()).toBe(false);
      expect(isMasonLinuxBatchAvailable()).toBe(false);
    }
  });

  it.skipIf(!isLinuxNativeHostAvailable())(
    'creates real GTK4 platform widgets (GtkButton, GtkLabel, GtkEntry, GtkSwitch, GtkScale) and delivers real events',
    async () => {
      const runtime = createLinuxDesktopRuntime({
        title: 'GTK4 Vitest Platform Views',
        width: 640,
        height: 480,
        hidden: true,
        darkMode: true,
      });

      try {
        const driver = createLinuxPlatformDriver(runtime);
        expect(driver.platform).toBe('linux');

        const p = runtime.producer;
        const root = p.createNode(LinuxWidgetOpcode.STACK_LAYOUT, 0);
        p.setRoot(root);
        const flatBox = p.createNode(LinuxWidgetOpcode.STACK_LAYOUT, 0);
        const label = p.createNode(LinuxWidgetOpcode.LABEL, 0);
        const button = p.createNode(LinuxWidgetOpcode.STD_BUTTON, 0);
        const entry = p.createNode(LinuxWidgetOpcode.TEXT_FIELD, 0);
        const textView = p.createNode(LinuxWidgetOpcode.TEXT_VIEW, 0);
        const sw = p.createNode(LinuxWidgetOpcode.STD_SWITCH, 0);
        const slider = p.createNode(LinuxWidgetOpcode.STD_SLIDER, 0);
        const progress = p.createNode(LinuxWidgetOpcode.STD_PROGRESS, 0);
        const spinner = p.createNode(LinuxWidgetOpcode.STD_ACTIVITY_INDICATOR, 0);
        const scroll = p.createNode(LinuxWidgetOpcode.SCROLL_VIEW, 0);
        const pic = p.createNode(LinuxWidgetOpcode.STD_IMAGE, 0);

        p.appendChild(root, flatBox);
        for (const id of [label, button, entry, textView, sw, slider, progress, spinner, scroll, pic]) {
          p.appendChild(flatBox, id);
        }

        p.setWidgetStringProp(label, LinuxWidgetOpcode.LABEL, 1, 'Real GtkLabel');
        p.setWidgetStringProp(button, LinuxWidgetOpcode.STD_BUTTON, 1, 'Click Me');
        p.setWidgetStringProp(entry, LinuxWidgetOpcode.TEXT_FIELD, 20, 'Enter text...');

        runtime.flush();
        runtime.render();

        expect(runtime.getNativeViewClass(root)).toBe('GtkFixed');
        // Layout-only container with no background/border/clip/tap is flattened away!
        expect(runtime.getNativeViewClass(flatBox)).toBe('');
        expect(runtime.getNativeViewClass(label)).toBe('GtkLabel');
        expect(runtime.getNativeViewClass(button)).toBe('GtkButton');
        expect(runtime.getNativeViewClass(entry)).toBe('GtkEntry');
        expect(runtime.getNativeViewClass(textView)).toBe('GtkTextView');
        expect(runtime.getNativeViewClass(sw)).toBe('GtkSwitch');
        expect(runtime.getNativeViewClass(slider)).toBe('GtkScale');
        expect(runtime.getNativeViewClass(progress)).toBe('GtkProgressBar');
        expect(runtime.getNativeViewClass(spinner)).toBe('GtkSpinner');
        expect(runtime.getNativeViewClass(scroll)).toBe('GtkScrolledWindow');
        expect(runtime.getNativeViewClass(pic)).toBe('GtkPicture');

        // Verify PlatformHostDriver capability introspection matches
        expect(driver.capabilities?.getNativeViewClass?.(button)).toBe('GtkButton');
        expect(driver.capabilities?.getNativeViewClass?.(entry)).toBe('GtkEntry');

        // Verify dynamic widget registry handshake
        const regJson = runtime.syncWireRegistry();
        expect(regJson).toBeTruthy();
        expect(JSON.parse(regJson!).version).toBe(1);

        // Verify real GTK4 event delivery through PlatformHostDriver
        let tappedNode = 0;
        let lastText = '';
        let lastChecked = false;
        driver.onUiEvent?.((ev) => {
          if (ev.eventName === 'tap') tappedNode = ev.nodeId;
        });
        driver.onNodeValueEvent?.((nodeId, eventName, rawValue) => {
          if (nodeId === entry && eventName === 'textChange') lastText = rawValue;
          if (nodeId === sw && eventName === 'checkedChange') lastChecked = rawValue === 'true';
        });

        const btnRect = runtime.getNodeRect(button)!;
        runtime.simulateClick(btnRect.x + btnRect.width * 0.5, btnRect.y + btnRect.height * 0.5);
        expect(tappedNode).toBe(button);

        const entryRect = runtime.getNodeRect(entry)!;
        runtime.simulateClick(entryRect.x + entryRect.width * 0.5, entryRect.y + entryRect.height * 0.5);
        runtime.simulateText('GTK4');
        expect(lastText).toBe('GTK4');

        const swRect = runtime.getNodeRect(sw)!;
        runtime.simulateClick(swRect.x + swRect.width * 0.5, swRect.y + swRect.height * 0.5);
        expect(lastChecked).toBe(true);

        driver.destroy?.();
      } finally {
        runtime.close();
      }
    },
  );
});
