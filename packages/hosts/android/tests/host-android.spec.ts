import { existsSync, readFileSync } from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { describe, expect, it, vi } from 'vitest';
import {
  Opcode,
  StyleProp,
  StyleUnit,
  WidgetOpcode,
  createNode,
  setStyleF32,
  setWidgetStringProp,
} from '@ns-experiment/kernel';
import {
  ANDROID_LAYOUT_WIRE_OPCODES,
  createAndroidKernelHostRuntime,
  createAndroidPlatformDriver,
  type AndroidRuntimeBridge,
} from '../src/index.js';

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const pkgRoot = path.resolve(__dirname, '..');

function createMockAndroidRuntime() {
  let uiListener: {
    onNodeEvent(nodeId: number, eventName: string): void;
    onNodeValueEvent(nodeId: number, eventName: string, value: string): void;
  } | null = null;
  let vpListener: {
    onViewportChanged(widthDp: number, heightDp: number): void;
  } | null = null;
  let backListener: { run(): void } | null = null;

  const createdViews: Array<{ nodeId: number; opcode: number; flags: number }> = [];
  const widgetStrings: Array<{
    opcode: number;
    nodeId: number;
    propId: number;
    value: string;
  }> = [];

  const mockNativeView = {
    getClass: () => ({ getName: () => 'android.widget.Button', getSimpleName: () => 'Button' }),
  };

  const bridge: AndroidRuntimeBridge = {
    installNapiBindings: vi.fn(() => true),
    attachRootContainer: vi.fn(() => ({
      setFitsSystemWindows: vi.fn(),
      addOnLayoutChangeListener: vi.fn(),
      getWidth: () => 1080,
      getHeight: () => 2400,
      getPaddingLeft: () => 0,
      getPaddingRight: () => 0,
      getPaddingTop: () => 0,
      getPaddingBottom: () => 0,
    })),
    setRootNodeId: vi.fn(),
    createView: vi.fn((nodeId, widgetOpcode, flags) => {
      createdViews.push({ nodeId, opcode: widgetOpcode, flags });
    }),
    destroyView: vi.fn(),
    attachChild: vi.fn(),
    detachChild: vi.fn(),
    applyFrame: vi.fn(),
    dispatchHostOp: vi.fn(),
    dispatchHostOpStr: vi.fn(),
    onWidgetProp: vi.fn(),
    onWidgetStringPropStr: vi.fn((opcode, nodeId, propId, value) => {
      widgetStrings.push({ opcode, nodeId, propId, value });
    }),
    verifyRenderedTree: vi.fn(() => true),
    snapshotStateJson: vi.fn(() => '{}'),
    emitVerificationLog: vi.fn(),
    getDensity: vi.fn(() => 3),
    getViewportWidthDp: vi.fn(() => 412),
    getViewportHeightDp: vi.fn(() => 915),
    updateViewportSizeDp: vi.fn(),
    setViewportListener: vi.fn((listener) => {
      vpListener = listener as typeof vpListener;
    }),
    setUiEventListener: vi.fn((listener) => {
      uiListener = listener as typeof uiListener;
    }),
    setNodeClickable: vi.fn(),
    setBackPressListener: vi.fn((listener) => {
      backListener = listener as typeof backListener;
    }),
    getNativeView: vi.fn((nodeId) => (nodeId === 2 ? mockNativeView : null)),
    hasFragmentHostSupport: vi.fn(() => true),
    layoutSubtreeRoot: vi.fn(),
    getRegisteredBackendNames: vi.fn(() => ['mason', 'standard']),
    getDefaultBackendId: vi.fn(() => 2),
    setDefaultBackend: vi.fn(),
    getWireRegistryJson: vi.fn(() =>
      JSON.stringify({
        version: 1,
        widgets: {
          'ns/TestWidget': {
            id: 1,
            props: { title: 1 },
            events: { change: 1 },
          },
        },
      }),
    ),
  };

  return {
    bridge,
    createdViews,
    widgetStrings,
    fireUiEvent: (nodeId: number, eventName: string) =>
      uiListener?.onNodeEvent(nodeId, eventName),
    fireNodeValueEvent: (nodeId: number, eventName: string, value: string) =>
      uiListener?.onNodeValueEvent(nodeId, eventName, value),
    fireViewportChange: (w: number, h: number) => vpListener?.onViewportChanged(w, h),
    fireBackPress: () => backListener?.run(),
  };
}

describe('@ns-experiment/host-android', () => {
  it('exposes canonical Android layout wire opcodes 0x20..0x25 matching ns_kernel.h', () => {
    expect(ANDROID_LAYOUT_WIRE_OPCODES).toEqual({
      LAYOUT_SET_F32: Opcode.LAYOUT_SET_F32,
      LAYOUT_SET_I32: Opcode.LAYOUT_SET_I32,
      LAYOUT_SET_EDGES_F32: Opcode.LAYOUT_SET_EDGES_F32,
      LAYOUT_RESET_STYLE: Opcode.LAYOUT_RESET_STYLE,
      LAYOUT_SET_STR: 0x24,
      APPLY_CSS_BLOCK: 0x25,
    });
  });

  it('creates an Android PlatformHostDriver implementing viewport, events, back press, wire registry, and capabilities', () => {
    const mock = createMockAndroidRuntime();
    const driver = createAndroidPlatformDriver(mock.bridge);

    expect(driver.platform).toBe('android');
    expect(driver.getViewport()).toEqual({ width: 412, height: 915 });
    expect(driver.getRegisteredBackendNames?.()).toEqual(['mason', 'standard']);
    expect(driver.capabilities?.fragmentHost).toBe(true);
    expect(driver.capabilities?.getNativeViewClass?.(2)).toBe('android.widget.Button');
    expect(driver.capabilities?.getNativeViewClass?.(999)).toBeNull();

    const uiEvents: Array<{ nodeId: number; eventName: string }> = [];
    const valueEvents: Array<[number, string, string]> = [];
    const animEvents: Array<[string, number, unknown]> = [];
    const vpEvents: Array<[number, number]> = [];
    let backCount = 0;

    const unsubUi = driver.onUiEvent?.((ev) =>
      uiEvents.push({ nodeId: ev.nodeId, eventName: ev.eventName }),
    );
    const unsubVal = driver.onNodeValueEvent?.((id, name, val) =>
      valueEvents.push([id, name, val]),
    );
    const unsubAnim = driver.onAnimationEvent?.((ev, id, animId) =>
      animEvents.push([ev, id, animId]),
    );
    const unsubVp = driver.onViewportChange?.((w, h) => vpEvents.push([w, h]));
    driver.setBackPressHandler?.(() => {
      backCount++;
    });

    mock.fireUiEvent(2, 'tap');
    mock.fireNodeValueEvent(3, 'textChange', 'hello');
    mock.fireNodeValueEvent(2, 'anim:finish', '42');
    mock.fireViewportChange(800, 1280);
    mock.fireBackPress();

    expect(uiEvents).toEqual([{ nodeId: 2, eventName: 'tap' }]);
    expect(valueEvents).toEqual([[3, 'textChange', 'hello']]);
    expect(animEvents).toEqual([['anim:finish', 2, '42']]);
    expect(vpEvents).toEqual([[800, 1280]]);
    expect(backCount).toBe(1);

    const handshake = driver.syncWireRegistry?.();
    expect(handshake).not.toBeNull();

    unsubUi?.();
    unsubVal?.();
    unsubAnim?.();
    unsubVp?.();
    driver.destroy?.();
    expect(mock.bridge.setUiEventListener).toHaveBeenLastCalledWith(null);
    expect(mock.bridge.setViewportListener).toHaveBeenLastCalledWith(null);
    expect(mock.bridge.setBackPressListener).toHaveBeenLastCalledWith(null);
  });

  it('boots a unified KernelHostRuntime via createAndroidKernelHostRuntime and flushes SAB commands to Android views', () => {
    const mock = createMockAndroidRuntime();
    const tapped: number[] = [];
    const host = createAndroidKernelHostRuntime({
      androidRuntime: mock.bridge,
      nativeAddon: null,
      onNodeEvent: (nodeId, eventName) => {
        if (eventName === 'tap') tapped.push(Number(nodeId));
        return true;
      },
    });

    expect(host.platform).toBe('android');
    expect(host.viewport).toEqual({ width: 412, height: 915 });

    const root = createNode(host.kernel, WidgetOpcode.VIEW);
    const label = createNode(host.kernel, WidgetOpcode.TEXT);
    setStyleF32(host.kernel, root, StyleProp.WIDTH, 412, StyleUnit.POINTS);
    setWidgetStringProp(host.kernel, label, WidgetOpcode.TEXT, 1, 'Hello Android');
    host.attachRoot(root);
    const drained = host.kernel.flush();

    expect(drained).toBeGreaterThan(0);
    expect(mock.createdViews.some((v) => v.opcode === WidgetOpcode.VIEW)).toBe(true);
    expect(mock.createdViews.some((v) => v.opcode === WidgetOpcode.TEXT)).toBe(true);
    expect(mock.widgetStrings).toContainEqual({
      opcode: WidgetOpcode.TEXT,
      nodeId: Number(label),
      propId: 1,
      value: 'Hello Android',
    });

    mock.fireUiEvent(Number(label), 'tap');
    expect(tapped).toEqual([Number(label)]);

    host.destroy();
  });

  it('houses the native Android Kotlin runtime and C11 N-API/JNI bridge under platforms/android/ with 0x24/0x25 support', () => {
    const javaBase = path.join(
      pkgRoot,
      'platforms/android/src/main/java/org/nativescript/experiment',
    );
    const cppBase = path.join(pkgRoot, 'platforms/android/src/main/cpp');

    for (const file of [
      'NsAndroidRuntime.kt',
      'NsLayoutBackend.kt',
      'NsWireRegistry.kt',
      'NsAnimationEngine.kt',
      'NodeTable.kt',
      'NsExperimentMainActivity.kt',
      'core/NsTextViewWidgetPlugin.kt',
      'core/NsProgressWidgetPlugin.kt',
      'core/NsWebViewWidgetPlugin.kt',
      'core/NsBottomSheetWidgetPlugin.kt',
      'core/NsPickerUniversalPlugin.kt',
    ]) {
      expect(existsSync(path.join(javaBase, file))).toBe(true);
    }
    expect(
      existsSync(
        path.join(
          pkgRoot,
          'platforms/android/src/main/resources/META-INF/services/org.nativescript.experiment.NsWidgetPlugin',
        ),
      ),
    ).toBe(true);
    expect(existsSync(path.join(cppBase, 'CMakeLists.txt'))).toBe(true);
    expect(existsSync(path.join(cppBase, 'ns_android_napi_bridge.c'))).toBe(true);

    const bridgeC = readFileSync(
      path.join(cppBase, 'ns_android_napi_bridge.c'),
      'utf8',
    );
    expect(bridgeC).toContain('NS_BATCH_LAYOUT_STR');
    expect(bridgeC).toContain('NS_BATCH_APPLY_CSS_BLOCK');
    expect(bridgeC).toContain('.set_style_str');
    expect(bridgeC).toContain('.apply_css_block');

    const runtimeKt = readFileSync(
      path.join(javaBase, 'NsAndroidRuntime.kt'),
      'utf8',
    );
    expect(runtimeKt).toContain('OP_LAYOUT_SET_STR = 0x24');
    expect(runtimeKt).toContain('OP_APPLY_CSS_BLOCK = 0x25');
    expect(runtimeKt).toContain('Settings.Global.ANIMATOR_DURATION_SCALE');
    expect(runtimeKt).toContain('onAnimatorDurationScaleChanged');

    const animEngineKt = readFileSync(
      path.join(javaBase, 'NsAnimationEngine.kt'),
      'utf8',
    );
    expect(animEngineKt).toContain('getAnimatorDurationScale');
    expect(animEngineKt).toContain('onAnimatorDurationScaleChanged');
    expect(runtimeKt).toContain('BATCH_LAYOUT_STR');
    expect(runtimeKt).toContain('BATCH_APPLY_CSS_BLOCK');
  });

  it('infers strictly Android platform support under @ns-experiment/vite-plugin zero-manifest inspection', async () => {
    const { inspectPackage, validatePlatformSupport, PlatformMismatchError } =
      await import('@ns-experiment/vite-plugin');
    const info = inspectPackage(pkgRoot);
    expect(info.name).toBe('@ns-experiment/host-android');
    expect(info.platforms).toEqual(['android']);
    expect(() => validatePlatformSupport([info], 'android')).not.toThrow();
    expect(() => validatePlatformSupport([info], 'windows')).toThrow(
      PlatformMismatchError,
    );
    expect(() => validatePlatformSupport([info], 'linux')).toThrow(
      PlatformMismatchError,
    );
  });
});
