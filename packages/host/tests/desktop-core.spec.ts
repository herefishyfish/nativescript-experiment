import { describe, expect, it, vi } from 'vitest';
import { CommandProducer, CommandRingBuffer, CommandRingReader, StyleUnit } from '@ns-experiment/kernel';
import {
  DesktopWidgetOpcode,
  mountDesktopCompatRoot,
  parseDesktopColorRgba,
  parseDesktopDim,
  parseDesktopEdgePx,
  resolveDesktopNativeAddonPath,
  type DesktopHostDescriptor,
  type DesktopHostEvent,
  type DesktopRuntime,
} from '../src/desktop/index.js';

function createMockDesktopRuntime(platform: 'windows' | 'linux' = 'linux') {
  const ring = CommandRingBuffer.create({ capacity: 1024, slabCapacity: 16 * 1024 });
  const reader = CommandRingReader.attach(ring);
  const producer = new CommandProducer(ring);
  const listeners = new Set<(ev: DesktopHostEvent) => void>();
  let open = true;
  let flushedCount = 0;

  const runtime: DesktopRuntime & { emit(ev: DesktopHostEvent): void } = {
    platform,
    ring,
    producer,
    width: 800,
    height: 600,
    addonPath: '/mock/desktop.node',
    get isOpen() {
      return open;
    },
    flush() {
      const drained = reader.drain(() => {});
      flushedCount += drained;
      return drained;
    },
    pumpEvents() {
      return open;
    },
    render: vi.fn(),
    setTitle: vi.fn(),
    setDarkMode: vi.fn(),
    resize: vi.fn(),
    measureText: vi.fn(() => ({ width: 50, height: 18 })),
    getNodeRect: vi.fn(() => ({ x: 10, y: 20, width: 100, height: 40 })),
    onEvent(fn) {
      listeners.add(fn);
      return () => listeners.delete(fn);
    },
    getStats() {
      return {
        totalCommandsFlushed: flushedCount,
        lastFlushCommands: flushedCount,
        lastLayoutMs: 0.5,
        frameCount: 1,
        nodeCount: 3,
        width: 800,
        height: 600,
        dpiScale: 1,
        displayBackend: 'mock',
      };
    },
    captureScreenshot: vi.fn(),
    simulateClick: vi.fn(),
    simulateMove: vi.fn(),
    simulateScroll: vi.fn(),
    simulateText: vi.fn(),
    simulateKey: vi.fn(),
    waitFrames: async () => {},
    runUntilClosed: async () => {},
    close() {
      open = false;
    },
    emit(ev: DesktopHostEvent) {
      for (const fn of listeners) fn(ev);
    },
  };
  return runtime;
}

describe('@ns-experiment/host/desktop shared core', () => {
  it('parses colors, dimensions, and edge values consistently across desktop platforms', () => {
    expect(parseDesktopColorRgba('#3584E4')).toBe(0x3584e4ff);
    expect(parseDesktopColorRgba('#0f8')).toBe(0x00ff88ff);
    expect(parseDesktopColorRgba('rgba(10, 20, 30, 0.5)')).toBe(0x0a141e80);
    expect(parseDesktopColorRgba({ r: 255, g: 0, b: 128, a: 200 })).toBe(0xff0080c8);
    expect(parseDesktopColorRgba(undefined, 0x112233ff)).toBe(0x112233ff);

    expect(parseDesktopDim(120)).toEqual({ unit: StyleUnit.POINTS, value: 120 });
    expect(parseDesktopDim('50%')).toEqual({ unit: StyleUnit.PERCENT, value: 0.5 });
    expect(parseDesktopDim('auto')).toEqual({ unit: StyleUnit.AUTO, value: 0 });
    expect(parseDesktopEdgePx('16dip')).toBe(16);
    expect(parseDesktopEdgePx({ value: 24 })).toBe(24);
  });

  it('resolves descriptor addon paths and mounts compat views with reactive SAB sync + event dispatch', () => {
    const descriptor: DesktopHostDescriptor = {
      platform: 'linux',
      defaultAddonPath: '/nonexistent/ns_linux_host.node',
      defaultTitle: 'Test Linux',
      defaultDarkBg: '#1e1e24',
      defaultLightBg: '#fafafa',
      defaultDisplayBackend: 'offscreen',
    };
    expect(resolveDesktopNativeAddonPath(descriptor)).toContain('ns_linux_host.node');

    const mockRuntime = createMockDesktopRuntime('linux');
    let tapCount = 0;
    let lastText = '';
    const button = {
      typeName: 'Button',
      _standardSabOpcode: DesktopWidgetOpcode.STD_BUTTON,
      text: 'Click Me',
      hasListeners: (ev: string) => ev === 'tap',
      notify(data: Record<string, unknown>) {
        if (data.eventName === 'tap') tapCount++;
      },
    };
    const input = {
      typeName: 'TextField',
      _standardSabOpcode: DesktopWidgetOpcode.TEXT_FIELD,
      text: '',
      hint: 'Enter text',
      notify(data: Record<string, unknown>) {
        if (data.eventName === 'textChange') lastText = String(data.value ?? '');
      },
    };
    const root = {
      typeName: 'StackLayout',
      _standardSabOpcode: DesktopWidgetOpcode.STACK_LAYOUT,
      _children: [button, input],
    };

    const app = mountDesktopCompatRoot(descriptor, root, {
      runtime: mockRuntime,
      darkMode: true,
    });

    try {
      const stats = app.getStats();
      expect(stats.totalCommandsFlushed).toBeGreaterThan(5);
      expect(mockRuntime.render).toHaveBeenCalled();

      // Node IDs are allocated sequentially starting at 1: root=1, button=2, input=3
      mockRuntime.emit({ type: 'tap', nodeId: 2, x: 20, y: 30 });
      expect(tapCount).toBe(1);

      mockRuntime.emit({ type: 'textChange', nodeId: 3, text: 'Hello SOLID' });
      expect(lastText).toBe('Hello SOLID');
      expect(input.text).toBe('Hello SOLID');

      app.setDarkMode(false);
      expect(mockRuntime.setDarkMode).toHaveBeenCalledWith(false);
    } finally {
      app.close();
    }
  });
});
