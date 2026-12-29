import { describe, expect, it, vi } from 'vitest';
import {
  CommandProducer,
  CommandRingBuffer,
  CommandRingReader,
  Opcode,
  StyleProp,
  StyleUnit,
  WidgetOpcode,
  resetWireRegistry,
  type DecodedCommand,
} from '@ns-experiment/kernel';
import { createKernelHostRuntime } from '../src/host-runtime.js';
import {
  DesktopViewProp,
  DesktopWidgetOpcode,
  createDesktopPlatformDriver,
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
  const capturedCommands: DecodedCommand[] = [];
  const viewClasses = new Map<number, string>();
  let open = true;
  let flushedCount = 0;

  const runtime: DesktopRuntime & {
    emit(ev: DesktopHostEvent): void;
    capturedCommands: DecodedCommand[];
    viewClasses: Map<number, string>;
  } = {
    platform,
    ring,
    producer,
    capturedCommands,
    viewClasses,
    width: 800,
    height: 600,
    addonPath: '/mock/desktop.node',
    get isOpen() {
      return open;
    },
    flush() {
      const drained = reader.drain((cmd) => capturedCommands.push(cmd));
      flushedCount += drained;
      return drained;
    },
    flushRing(ringBytes: Uint8Array | SharedArrayBuffer) {
      const buf = ringBytes instanceof Uint8Array ? ringBytes.buffer : ringBytes;
      const extReader = CommandRingReader.attach(buf as SharedArrayBuffer);
      const drained = extReader.drain((cmd) => capturedCommands.push(cmd));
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
    getNativeViewClass: vi.fn((nodeId: number) => viewClasses.get(nodeId) ?? null),
    getWireRegistryJson: vi.fn(() =>
      JSON.stringify({
        version: 1,
        backends: { mason: 2 },
        widgets: { 'ns/CustomWidget': { id: 1, backendId: 2, props: { title: 1 } } },
      }),
    ),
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
        measureCalls: 0,
        measureCacheHits: 0,
        flattenedNodes: 0,
        layoutEngine: 'mason-v2',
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

  it('drives desktop natively via createDesktopPlatformDriver + createKernelHostRuntime with direct SAB flushing', () => {
    resetWireRegistry();
    const mockRuntime = createMockDesktopRuntime('windows');
    mockRuntime.viewClasses.set(2, 'Button');
    const driver = createDesktopPlatformDriver(mockRuntime);

    const events: Array<{ nodeId: number; eventName: string; event: unknown }> = [];
    const onViewportResize = vi.fn(() => 2);
    const host = createKernelHostRuntime({
      driver,
      onNodeEvent: (nodeId, eventName, event) => {
        events.push({ nodeId: Number(nodeId), eventName, event });
        return true;
      },
      onViewportResize,
    });

    try {
      expect(host.platform).toBe('windows');
      expect(host.isNativeNapiBackend).toBe(true);
      expect(host.viewport).toEqual({ width: 800, height: 600 });
      expect(host.getFragmentHostSupport()).toBe(false);

      const rootId = host.kernel.createNode(WidgetOpcode.VIEW);
      const btnId = host.kernel.createNode(WidgetOpcode.BUTTON);
      const clickableViewId = host.kernel.createNode(WidgetOpcode.VIEW);
      host.kernel.appendChild(rootId, btnId);
      host.kernel.appendChild(rootId, clickableViewId);
      host.attachRoot(rootId);
      host.kernel.setStyleF32(btnId, StyleProp.WIDTH, 160, StyleUnit.POINTS);
      host.kernel.computeLayout(rootId, 800, 600);

      // Call setNodeClickable BEFORE kernel.flush(): must NOT flush ahead of CREATE_NODE!
      host.setNodeClickable(clickableViewId, true);
      expect(mockRuntime.capturedCommands.length).toBe(0);

      const drained = host.kernel.flush();
      expect(drained).toBeGreaterThan(5);
      expect(mockRuntime.render).toHaveBeenCalledTimes(1);

      const createIdx = mockRuntime.capturedCommands.findIndex(
        (c) => c.opcode === Opcode.CREATE_NODE && c.nodeId === clickableViewId,
      );
      const preFlushTapIdx = mockRuntime.capturedCommands.findIndex(
        (c) =>
          c.opcode === DesktopWidgetOpcode.VIEW &&
          c.nodeId === clickableViewId &&
          c.propId === DesktopViewProp.TAP_ENABLED &&
          c.arg0 === 1,
      );
      expect(createIdx).toBeGreaterThanOrEqual(0);
      expect(preFlushTapIdx).toBeGreaterThan(createIdx);
      expect(mockRuntime.capturedCommands.some((c) => c.opcode === Opcode.COMPUTE_LAYOUT)).toBe(true);

      // Direct geometry & real native OS view class introspection
      expect(host.getRect(btnId)).toEqual({ x: 10, y: 20, width: 100, height: 40 });
      expect(host.getNativeViewClass(btnId)).toBe('Button');

      // Post-flush clickability toggle flushes immediately for already-created nodes
      host.setNodeClickable(btnId, true);
      expect(
        mockRuntime.capturedCommands.some(
          (c) =>
            c.opcode === DesktopWidgetOpcode.VIEW &&
            c.nodeId === btnId &&
            c.propId === DesktopViewProp.TAP_ENABLED &&
            c.arg0 === 1,
        ),
      ).toBe(true);

      // Event routing: tap, textChange, checkedChange, valueChange, resize
      mockRuntime.emit({ type: 'tap', nodeId: Number(btnId), x: 15, y: 25 });
      mockRuntime.emit({ type: 'textChange', nodeId: Number(btnId), text: 'Hello Win32' });
      mockRuntime.emit({ type: 'checkedChange', nodeId: Number(btnId), checked: true });
      mockRuntime.emit({ type: 'valueChange', nodeId: Number(btnId), value: 42 });
      mockRuntime.emit({ type: 'resize', nodeId: 0, width: 1024, height: 768 });

      expect(events.map((e) => e.eventName)).toEqual(['tap', 'textChange', 'checkedChange', 'valueChange']);
      expect(host.viewport).toEqual({ width: 1024, height: 768 });
      expect(onViewportResize).toHaveBeenCalledWith(1024, 768);

      // Wire registry handshake sync
      const handshake = host.syncWireRegistry();
      expect(handshake?.widgets['ns/CustomWidget']?.id).toBe(1);
    } finally {
      host.destroy();
      // Non-owned desktop runtime stays open until caller closes it
      expect(mockRuntime.isOpen).toBe(true);
      driver.destroy?.();
      mockRuntime.close();
      resetWireRegistry();
    }
  });
});
