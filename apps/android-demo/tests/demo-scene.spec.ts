import { describe, expect, it } from 'vitest';
import { WidgetOpcode } from '@ns-experiment/kernel';
import { mountDemoScene, type AndroidRuntimeBridge } from '../src/app.js';

function createMockAndroidRuntime(): {
  bridge: AndroidRuntimeBridge;
  created: Map<number, number>;
  frames: Map<number, { x: number; y: number; w: number; h: number }>;
  strings: Map<string, string>;
  logs: string[];
} {
  const created = new Map<number, number>();
  const frames = new Map<number, { x: number; y: number; w: number; h: number }>();
  const strings = new Map<string, string>();
  const logs: string[] = [];

  const bridge: AndroidRuntimeBridge = {
    installNapiBindings: () => true,
    attachRootContainer: () => ({}),
    setRootNodeId: () => {},
    createView(nodeId, widgetOpcode) {
      created.set(nodeId, widgetOpcode);
    },
    destroyView(nodeId) {
      created.delete(nodeId);
    },
    attachChild: () => {},
    detachChild: () => {},
    applyFrame(nodeId, x, y, width, height) {
      frames.set(nodeId, { x, y, w: width, h: height });
    },
    dispatchHostOp: () => {},
    onWidgetProp: () => {},
    onWidgetStringPropStr(opcode, nodeId, propId, value) {
      strings.set(`${opcode}:${nodeId}:${propId}`, value);
    },
    verifyRenderedTree() {
      return created.size === 6 && frames.size === 6;
    },
    snapshotStateJson: () => JSON.stringify({ nodeCount: created.size }),
    emitVerificationLog(tag = 'NS_EXPERIMENT_ANDROID_VERIFY') {
      logs.push(`[${tag}] PASS native_render_tree nodes=${created.size}`);
    },
  };

  return { bridge, created, frames, strings, logs };
}

describe('@ns-experiment/android-demo scene & verification suite', () => {
  it('mounts View + Text + Image laid out by MasonKit over SAB ring and passes all checks', () => {
    const mock = createMockAndroidRuntime();
    const res = mountDemoScene({ androidRuntime: mock.bridge });

    expect(res.passed).toBe(true);
    expect(res.nativeRenderVerified).toBe(true);
    expect(res.coreSuite.failed).toBe(0);
    expect(res.coreSuite.passed).toBeGreaterThanOrEqual(3);

    expect(res.rects.root).toEqual({ x: 0, y: 0, width: 360, height: 640 });
    expect(res.rects.headerCard).toEqual({ x: 16, y: 16, width: 328, height: 96 });
    expect(res.rects.titleText).toEqual({ x: 12, y: 12, width: 304, height: 32 });
    expect(res.rects.subtitleText).toEqual({ x: 12, y: 50, width: 304, height: 24 });
    expect(res.rects.heroImage).toEqual({ x: 16, y: 124, width: 128, height: 128 });
    expect(res.rects.statusText).toEqual({ x: 16, y: 264, width: 328, height: 28 });

    expect(mock.created.get(res.nodes.root)).toBe(WidgetOpcode.VIEW);
    expect(mock.created.get(res.nodes.titleText)).toBe(WidgetOpcode.TEXT);
    expect(mock.created.get(res.nodes.heroImage)).toBe(WidgetOpcode.IMAGE);
    expect(mock.strings.get(`${WidgetOpcode.TEXT}:${res.nodes.titleText}:1`)).toBe(
      'NativeScript Experiment — Android',
    );
    expect(mock.strings.get(`${WidgetOpcode.IMAGE}:${res.nodes.heroImage}:1`)).toBe(
      'res://ns_experiment_logo',
    );
    expect(mock.logs.length).toBe(1);

    res.kernel.destroy();
  });
});
