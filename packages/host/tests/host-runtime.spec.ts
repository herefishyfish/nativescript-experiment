import { afterEach, describe, expect, it, vi } from 'vitest';
import {
  WidgetOpcode,
  createKernel,
  toNodeId,
  type NativeKernelAddon,
} from '@ns-experiment/kernel';
import {
  OP_WIDGET_GESTURES,
  createIosHostBindings,
  createKernelHostRuntime,
  getFragmentHostSupport,
  logVerify,
  resolveIosRuntime,
  syncIosWireManifest,
  verifyNativeNapiFlush,
  type AndroidRuntimeBridge,
  type IosRuntimeBridge,
} from '../src/index.js';
import { resetWireRegistry, getActiveWireRegistry } from '@ns-experiment/kernel';

function createMockAndroidBridge(): AndroidRuntimeBridge & {
  uiListener: { onNodeEvent(id: number, name: string): void; onNodeValueEvent(id: number, name: string, value: string): void } | null;
  vpListener: { onViewportChanged(w: number, h: number): void } | null;
  backListener: { run(): void } | null;
} {
  const bridge = {
    uiListener: null as { onNodeEvent(id: number, name: string): void; onNodeValueEvent(id: number, name: string, value: string): void } | null,
    vpListener: null as { onViewportChanged(w: number, h: number): void } | null,
    backListener: null as { run(): void } | null,
    installNapiBindings: vi.fn(() => true),
    attachRootContainer: vi.fn(() => ({})),
    setRootNodeId: vi.fn(),
    createView: vi.fn(),
    destroyView: vi.fn(),
    attachChild: vi.fn(),
    detachChild: vi.fn(),
    applyFrame: vi.fn(),
    dispatchHostOp: vi.fn(),
    dispatchHostOpStr: vi.fn(),
    onWidgetProp: vi.fn(),
    onWidgetStringPropStr: vi.fn(),
    verifyRenderedTree: vi.fn(() => true),
    snapshotStateJson: vi.fn(() => '{}'),
    emitVerificationLog: vi.fn(),
    getViewportWidthDp: vi.fn(() => 412),
    getViewportHeightDp: vi.fn(() => 915),
    setUiEventListener: vi.fn((l: unknown) => {
      bridge.uiListener = l as typeof bridge.uiListener;
    }),
    setViewportListener: vi.fn((l: unknown) => {
      bridge.vpListener = l as typeof bridge.vpListener;
    }),
    setBackPressListener: vi.fn((l: unknown) => {
      bridge.backListener = l as typeof bridge.backListener;
    }),
    hasFragmentHostSupport: vi.fn(() => true),
    layoutSubtreeRoot: vi.fn(),
  };
  return bridge;
}

describe('@ns-experiment/host host-runtime', () => {
  afterEach(() => {
    resetWireRegistry();
    delete (globalThis as Record<string, unknown>)['java'];
    delete (globalThis as Record<string, unknown>)['android'];
    delete (globalThis as Record<string, unknown>)['NsIosRuntime'];
    delete (globalThis as Record<string, unknown>)['NsIosUiEventListener'];
    delete (globalThis as Record<string, unknown>)['NsIosViewportListener'];
  });

  it('supports multi-listener nodeValueListeners without overwriting and cleans up on unsubscribe', () => {
    const onNodeEvent = vi.fn(() => true);
    const rt = createKernelHostRuntime({ onNodeEvent });
    const nodeId = toNodeId(77);

    const a = vi.fn();
    const b = vi.fn();
    const unsubA = rt.registerNodeValueListener(nodeId, a);
    const unsubB = rt.registerNodeValueListener(nodeId, b);

    expect(rt.nodeValueListeners.get(nodeId)?.size).toBe(2);
    expect(rt.dispatchNodeValueEvent(nodeId, 'itemTap', '{"index":3}')).toBe(true);
    expect(a).toHaveBeenCalledWith('itemTap', '{"index":3}');
    expect(b).toHaveBeenCalledWith('itemTap', '{"index":3}');
    expect(onNodeEvent).not.toHaveBeenCalled();

    unsubA();
    expect(rt.nodeValueListeners.get(nodeId)?.size).toBe(1);
    rt.dispatchNodeValueEvent(nodeId, 'loadMoreItems', '20');
    expect(a).toHaveBeenCalledTimes(1);
    expect(b).toHaveBeenCalledTimes(2);

    unsubB();
    expect(rt.nodeValueListeners.has(nodeId)).toBe(false);
    expect(rt.dispatchNodeValueEvent(nodeId, 'checkedChange', 'true')).toBe(true);
    expect(onNodeEvent).toHaveBeenCalledWith(
      nodeId,
      'checkedChange',
      expect.objectContaining({ value: true, text: 'true' }),
    );

    rt.destroy();
  });

  it('wires Android root, viewport, animation lifecycle events, and JavaRunnable back handler', () => {
    const runnableSpy = vi.fn();
    class FakeJavaRunnable {
      private readonly impl: { run(): void };
      constructor(impl: { run(): void }) {
        this.impl = impl;
        runnableSpy();
      }
      run(): void {
        this.impl.run();
      }
    }
    (globalThis as Record<string, unknown>)['java'] = { lang: { Runnable: FakeJavaRunnable } };

    const bridge = createMockAndroidBridge();
    const onViewportResize = vi.fn(() => 4);
    const onAfterBack = vi.fn();
    const rt = createKernelHostRuntime({
      androidRuntime: bridge,
      onViewportResize,
      onAfterBack,
    });

    expect(rt.viewport).toEqual({ width: 412, height: 915 });
    expect(rt.isNativeNapiBackend).toBe(false);

    const rootId = rt.kernel.createNode(WidgetOpcode.VIEW);
    rt.attachRoot(rootId);
    expect(bridge.setRootNodeId).toHaveBeenCalledWith(rootId);

    // Viewport resize via Android listener
    const vpHook = vi.fn();
    const unsubVp = rt.registerViewportListener(vpHook);
    bridge.vpListener?.onViewportChanged(800, 400);
    expect(rt.viewport).toEqual({ width: 800, height: 400 });
    expect(vpHook).toHaveBeenCalledWith(800, 400);
    expect(onViewportResize).toHaveBeenCalledWith(800, 400);
    unsubVp();

    // Animation events
    const animSpy = vi.fn();
    const unsubAnim = rt.registerAnimationEventListener(animSpy);
    bridge.uiListener?.onNodeValueEvent(rootId, 'anim:start', '11');
    bridge.uiListener?.onNodeValueEvent(rootId, 'anim:finish', '11');
    bridge.uiListener?.onNodeValueEvent(rootId, 'anim:cancel', '12');
    expect(animSpy.mock.calls).toEqual([
      [11, 'start', rootId],
      [11, 'finish', rootId],
      [12, 'cancel', rootId],
    ]);
    unsubAnim();

    // Back handler wrapped in JavaRunnable
    const backSpy = vi.fn();
    rt.setBackHandler(backSpy);
    expect(runnableSpy).toHaveBeenCalledTimes(1);
    bridge.backListener?.run();
    expect(backSpy).toHaveBeenCalledTimes(1);
    expect(onAfterBack).toHaveBeenCalledTimes(1);
    expect(rt.triggerBack()).toBe(true);
    expect(backSpy).toHaveBeenCalledTimes(2);

    rt.setBackHandler(null);
    expect(bridge.backListener).toBeNull();
    expect(rt.triggerBack()).toBe(false);

    rt.destroy();
    expect(rt.destroyed).toBe(true);
  });

  it('runs layout benchmark, verifies native N-API flush, logs via Android Log, and preserves external kernel', () => {
    const extKernel = createKernel();
    const rt = createKernelHostRuntime({ kernel: extKernel, viewport: { width: 360, height: 640 } });
    expect(rt.ownsKernel).toBe(false);

    const bench = rt.runLayoutBenchmark(25);
    expect(bench.nodeCount).toBe(25);
    expect(bench.sabCommands).toBeGreaterThan(0);
    expect(bench.jsElapsedMs).toBeGreaterThan(0);
    expect(bench.napiElapsedMs).toBeNull();

    // verifyNativeNapiFlush with null & mocked N-API addon
    expect(verifyNativeNapiFlush(null)).toBe(true);
    const mockAddon: NativeKernelAddon = {
      ns_kernel_create: () => 1,
      ns_kernel_destroy: () => {},
      ns_kernel_flush: () => 5,
      ns_kernel_get_rect: () => ({ x: 0, y: 0, width: 360, height: 640 }),
    };
    expect(verifyNativeNapiFlush(mockAddon)).toBe(true);

    // logVerify forwards to Android Log when installed
    const logI = vi.fn(() => 0);
    const logE = vi.fn(() => 0);
    (globalThis as Record<string, unknown>)['android'] = { util: { Log: { i: logI, e: logE } } };
    const consoleLog = vi.spyOn(console, 'log').mockImplementation(() => {});
    const consoleErr = vi.spyOn(console, 'error').mockImplementation(() => {});
    logVerify('TEST_TAG', 'ok');
    logVerify('TEST_TAG', 'bad', true);
    expect(logI).toHaveBeenCalledWith('TEST_TAG', '[TEST_TAG] ok');
    expect(logE).toHaveBeenCalledWith('TEST_TAG', '[TEST_TAG] bad');
    consoleLog.mockRestore();
    consoleErr.mockRestore();

    rt.destroy();
    // External kernel must still be usable after runtime.destroy()
    const node = extKernel.createNode(WidgetOpcode.VIEW);
    expect(node).toBeGreaterThan(0);
    extKernel.destroy();
  });

  it('exposes Fragment host support, layoutSubtreeRoot, and Fragment node value events', () => {
    const headless = createKernelHostRuntime();
    expect(headless.getFragmentHostSupport()).toBe(false);
    expect(getFragmentHostSupport(headless)).toBe(false);
    expect(getFragmentHostSupport(null)).toBe(false);
    headless.layoutSubtreeRoot(toNodeId(10), 412, 915);
    headless.destroy();

    const bridge = createMockAndroidBridge();
    const rt = createKernelHostRuntime({ androidRuntime: bridge });
    expect(rt.getFragmentHostSupport()).toBe(true);
    expect(getFragmentHostSupport(rt)).toBe(true);
    expect(getFragmentHostSupport(bridge)).toBe(true);

    const hostNodeId = toNodeId(42);
    const pageNodeId = toNodeId(43);
    rt.layoutSubtreeRoot(pageNodeId, 412, 820);
    expect(bridge.layoutSubtreeRoot).toHaveBeenCalledWith(43, 412, 820);

    const fragEvents: Array<[string, string]> = [];
    const unsub = rt.registerNodeValueListener(hostNodeId, (eventName, value) => {
      fragEvents.push([eventName, value]);
    });
    bridge.uiListener?.onNodeValueEvent(hostNodeId, 'fragmentPop', '{"key":"nav-entry-2"}');
    bridge.uiListener?.onNodeValueEvent(hostNodeId, 'fragmentActive', '{"key":"nav-entry-1"}');
    expect(fragEvents).toEqual([
      ['fragmentPop', '{"key":"nav-entry-2"}'],
      ['fragmentActive', '{"key":"nav-entry-1"}'],
    ]);
    unsub();

    rt.destroy();
    expect(rt.getFragmentHostSupport()).toBe(false);
    rt.layoutSubtreeRoot(pageNodeId, 412, 820);
    expect(bridge.layoutSubtreeRoot).toHaveBeenCalledTimes(1);
  });

  it('auto-detects NsIosRuntime.shared, wires 0xA8 gestures, NSA1 animations, navigation host, and viewport resize', () => {
    let uiListener: {
      onNodeEvent(id: number, name: string): void;
      onNodeValueEvent(id: number, name: string, value: string): void;
    } | null = null;
    let vpListener: { onViewportChanged(w: number, h: number): void } | null = null;
    let defaultBackend = 0;
    const iosBridge: IosRuntimeBridge = {
      installNapiBindings: vi.fn(() => true),
      attachRootContainer: vi.fn(() => ({})),
      setRootNodeId: vi.fn(),
      getNativeView: vi.fn(() => ({})),
      registerHostedView: vi.fn(() => 1),
      releaseHostedView: vi.fn(),
      wireManifestJson: vi.fn(() =>
        JSON.stringify({
          version: 1,
          backends: { standard: 1 },
          widgets: { 'ns/FragmentHost': { id: 10, backendId: 15, props: { commandJson: 1 } } },
        }),
      ),
      getScale: vi.fn(() => 3),
      getViewportWidthPt: vi.fn(() => 393),
      getViewportHeightPt: vi.fn(() => 852),
      setUiEventListener: vi.fn((l: unknown) => {
        uiListener = l as typeof uiListener;
      }),
      setViewportListener: vi.fn((l: unknown) => {
        vpListener = l as typeof vpListener;
      }),
      setDefaultBackend: vi.fn((id: number) => {
        defaultBackend = id;
      }),
      getRegisteredBackendNames: vi.fn(() => ['standard']),
      verifyRenderedTree: vi.fn(() => true),
      snapshotStateJson: vi.fn(() => '{}'),
      emitVerificationLog: vi.fn(),
      createView: vi.fn(),
      destroyView: vi.fn(),
      attachChild: vi.fn(),
      detachChild: vi.fn(),
      applyFrame: vi.fn(),
      dispatchHostOp: vi.fn(),
      dispatchHostOpStr: vi.fn(),
      dispatchHostOpBytes: vi.fn(),
      onWidgetProp: vi.fn(),
      onWidgetStringPropStr: vi.fn(),
      hasFragmentHostSupport: vi.fn(() => true),
      layoutSubtreeRoot: vi.fn(),
    };

    const g = globalThis as Record<string, unknown>;
    g['NsIosRuntime'] = { shared: () => iosBridge };
    expect(resolveIosRuntime()).toBe(iosBridge);

    syncIosWireManifest(iosBridge);
    expect(getActiveWireRegistry()?.widgets['ns/FragmentHost']?.id).toBe(10);

    const onViewportResize = vi.fn(() => 1);
    const rt = createKernelHostRuntime({ backend: 'standard', onViewportResize });
    expect(rt.iosRuntime).toBe(iosBridge);
    expect(rt.androidRuntime).toBeNull();
    expect(defaultBackend).toBe(1);
    expect(rt.viewport).toEqual({ width: 393, height: 852 });
    expect(rt.getFragmentHostSupport()).toBe(true);
    expect(getFragmentHostSupport(rt)).toBe(true);
    expect(getFragmentHostSupport(iosBridge)).toBe(true);

    const rootId = rt.kernel.createNode(WidgetOpcode.VIEW);
    rt.attachRoot(rootId);
    expect(iosBridge.setRootNodeId).toHaveBeenCalledWith(rootId);

    // 0xA8 gesture widget prop + raw binary NSA1 anim submit (0x68)
    const { host, widgets } = createIosHostBindings(iosBridge);
    widgets[OP_WIDGET_GESTURES]!(rootId, 1, 2, 0);
    expect(iosBridge.onWidgetProp).toHaveBeenCalledWith(OP_WIDGET_GESTURES, rootId, 1, 2, 0);
    const animBytes = new Uint8Array([0x31, 0x41, 0x53, 0x4e, 1, 0, 0, 0]);
    host.dispatchOp(0x68, rootId, 1, 0, 0, animBytes);
    expect(iosBridge.dispatchHostOpBytes).toHaveBeenCalledWith(0x68, 1, rootId, animBytes);

    // Native gesture + animation + fragment events through NsIosUiEventListener
    const gestureEvents: Array<[string, string]> = [];
    const unsubGesture = rt.registerNodeValueListener(rootId, (name, raw) => {
      gestureEvents.push([name, raw]);
    });
    uiListener?.onNodeValueEvent(rootId, 'gesture', '{"type":2,"name":"doubleTap","state":2,"x":12,"y":34}');
    uiListener?.onNodeValueEvent(rootId, 'fragmentPop', '{"key":"detail"}');
    expect(gestureEvents).toEqual([
      ['gesture', '{"type":2,"name":"doubleTap","state":2,"x":12,"y":34}'],
      ['fragmentPop', '{"key":"detail"}'],
    ]);
    unsubGesture();

    const animSpy = vi.fn();
    const unsubAnim = rt.registerAnimationEventListener(animSpy);
    uiListener?.onNodeValueEvent(rootId, 'anim:start', '42');
    uiListener?.onNodeValueEvent(rootId, 'anim:finish', '42');
    expect(animSpy.mock.calls).toEqual([
      [42, 'start', rootId],
      [42, 'finish', rootId],
    ]);
    unsubAnim();

    rt.layoutSubtreeRoot(toNodeId(55), 393, 780);
    expect(iosBridge.layoutSubtreeRoot).toHaveBeenCalledWith(55, 393, 780);

    vpListener?.onViewportChanged(852, 393);
    expect(rt.viewport).toEqual({ width: 852, height: 393 });
    expect(onViewportResize).toHaveBeenCalledWith(852, 393);

    rt.destroy();
    expect(iosBridge.setUiEventListener).toHaveBeenLastCalledWith(null);
    expect(iosBridge.setViewportListener).toHaveBeenLastCalledWith(null);
  });
});
