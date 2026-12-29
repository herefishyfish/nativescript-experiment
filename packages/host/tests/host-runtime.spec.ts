import { afterEach, describe, expect, it, vi } from 'vitest';
import {
  WidgetOpcode,
  createKernel,
  toNodeId,
  type NativeKernelAddon,
} from '@ns-experiment/kernel';
import {
  createAndroidPlatformDriver,
  createKernelHostRuntime,
  getFragmentHostSupport,
  logVerify,
  verifyNativeNapiFlush,
  type AndroidRuntimeBridge,
} from '../src/index.js';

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
    delete (globalThis as Record<string, unknown>)['java'];
    delete (globalThis as Record<string, unknown>)['android'];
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

  it('supports explicit createAndroidPlatformDriver({ driver }) with capabilities and view class introspection', () => {
    const bridge = createMockAndroidBridge();
    bridge.getNativeView = vi.fn(() => ({
      getClass: () => ({ getName: () => 'android.widget.Button' }),
    }));
    bridge.setNodeClickable = vi.fn();
    bridge.setDefaultBackend = vi.fn();

    const driver = createAndroidPlatformDriver(bridge);
    expect(driver.platform).toBe('android');
    expect(getFragmentHostSupport(driver)).toBe(true);

    const onNodeEvent = vi.fn(() => true);
    const rt = createKernelHostRuntime({ driver, backend: 'standard', onNodeEvent });
    expect(bridge.setDefaultBackend).toHaveBeenCalledTimes(1);
    expect(bridge.setDefaultBackend).toHaveBeenCalledWith(1);
    expect(rt.platform).toBe('android');
    expect(rt.driver).toBe(driver);
    expect(rt.androidRuntime).toBe(bridge);
    expect(rt.getNativeViewClass(10)).toBe('android.widget.Button');

    rt.setNodeClickable(10, true);
    expect(bridge.setNodeClickable).toHaveBeenCalledWith(10, true);

    bridge.uiListener?.onNodeEvent(10, 'tap');
    expect(onNodeEvent).toHaveBeenCalledWith(
      toNodeId(10),
      'tap',
      expect.objectContaining({ nodeId: 10, eventName: 'tap' }),
    );

    rt.destroy();
    driver.destroy?.();

    // Legacy { androidRuntime, backend } path must also call setDefaultBackend exactly once
    const legacyBridge = createMockAndroidBridge();
    legacyBridge.setDefaultBackend = vi.fn();
    const legacyRt = createKernelHostRuntime({ androidRuntime: legacyBridge, backend: 'mason' });
    expect(legacyBridge.setDefaultBackend).toHaveBeenCalledTimes(1);
    expect(legacyBridge.setDefaultBackend).toHaveBeenCalledWith(2);
    legacyRt.destroy();
  });
});
