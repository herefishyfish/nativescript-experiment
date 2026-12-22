import { createElement, useState } from 'react';
import { afterEach, describe, expect, it } from 'vitest';
import {
  LayoutBackendId,
  WidgetOpcode,
  getActiveWireRegistry,
  resetWireRegistry,
  setDefaultLayoutBackend,
} from '@ns-experiment/kernel';
import { Button, Text, TextField, View } from '../src/index.js';
import {
  VERIFY_TAG_IOS,
  createIosHostBindings,
  runNativeScriptReactApp,
  type IosRuntimeBridge,
} from '../src/runtime.js';

interface RecordedOp {
  readonly kind: string;
  readonly args: readonly unknown[];
}

function createMockIosRuntimeBridge(opts?: { withManifest?: boolean }) {
  const ops: RecordedOp[] = [];
  let rootNodeId = 0;
  let attachedVc: unknown = null;
  let napiInstalled = false;
  let defaultBackend = LayoutBackendId.DEFAULT;
  let uiListener: {
    onNodeEvent(nodeId: number, eventName: string): void;
    onNodeValueEvent(nodeId: number, eventName: string, value: string): void;
  } | null = null;
  let viewportListener: {
    onViewportChanged(widthPt: number, heightPt: number): void;
  } | null = null;
  const verificationLogs: string[] = [];

  const runtime: IosRuntimeBridge = {
    installNapiBindings() {
      napiInstalled = true;
      return true;
    },
    attachRootContainer(vc: unknown) {
      attachedVc = vc;
      return { kind: 'MockUIViewController' };
    },
    setRootNodeId(nodeId: number) {
      rootNodeId = nodeId;
    },
    getNativeView: (nodeId: number) => ({ nodeId, kind: `UIView#${nodeId}` }),
    registerHostedView: () => 1,
    releaseHostedView: () => {},
    wireManifestJson() {
      if (opts?.withManifest === false) return '';
      return JSON.stringify({
        version: 1,
        backends: { standard: 1 },
        widgets: {
          'standard/Badge': { id: 1, backendId: 1, props: { text: 1 } },
        },
      });
    },
    getScale: () => 3,
    getViewportWidthPt: () => 393,
    getViewportHeightPt: () => 852,
    setUiEventListener(listener: unknown) {
      uiListener = listener as typeof uiListener;
    },
    setViewportListener(listener: unknown) {
      viewportListener = listener as typeof viewportListener;
    },
    setDefaultBackend(id: number) {
      defaultBackend = id;
    },
    getRegisteredBackendNames: () => ['standard'],
    verifyRenderedTree: () => rootNodeId !== 0,
    snapshotStateJson: () => JSON.stringify({ rootNodeId, defaultBackend }),
    emitVerificationLog(tag?: string) {
      verificationLogs.push(tag ?? '');
    },
    createView(nodeId, opcode, flags) {
      ops.push({ kind: 'createView', args: [nodeId, opcode, flags] });
    },
    destroyView(nodeId) {
      ops.push({ kind: 'destroyView', args: [nodeId] });
    },
    attachChild(parentId, childId, index) {
      ops.push({ kind: 'attachChild', args: [parentId, childId, index] });
    },
    detachChild(parentId, childId) {
      ops.push({ kind: 'detachChild', args: [parentId, childId] });
    },
    applyFrame(nodeId, x, y, width, height) {
      ops.push({ kind: 'applyFrame', args: [nodeId, x, y, width, height] });
    },
    dispatchHostOp(opcode, propId, nodeId, arg0, arg1) {
      ops.push({ kind: 'dispatchHostOp', args: [opcode, propId, nodeId, arg0, arg1] });
    },
    dispatchHostOpStr(opcode, propId, nodeId, value) {
      ops.push({ kind: 'dispatchHostOpStr', args: [opcode, propId, nodeId, value] });
    },
    onWidgetProp(opcode, nodeId, propId, arg0, arg1) {
      ops.push({ kind: 'onWidgetProp', args: [opcode, nodeId, propId, arg0, arg1] });
    },
    onWidgetStringPropStr(opcode, nodeId, propId, value) {
      ops.push({ kind: 'onWidgetStringPropStr', args: [opcode, nodeId, propId, value] });
    },
    getDefaultBackendId: () => defaultBackend,
    hasBackend: (id) => id === LayoutBackendId.STANDARD,
  };

  return {
    runtime,
    ops,
    verificationLogs,
    get rootNodeId() {
      return rootNodeId;
    },
    get attachedVc() {
      return attachedVc;
    },
    get napiInstalled() {
      return napiInstalled;
    },
    get defaultBackend() {
      return defaultBackend;
    },
    get uiListener() {
      return uiListener;
    },
    get viewportListener() {
      return viewportListener;
    },
  };
}

afterEach(() => {
  setDefaultLayoutBackend(LayoutBackendId.DEFAULT);
  resetWireRegistry();
  const g = globalThis as Record<string, unknown>;
  delete g['NsIosRuntime'];
  delete g['NsIosUiEventListener'];
  delete g['NsIosViewportListener'];
});

describe('@ns-experiment/react iOS runtime bindings', () => {
  it('createIosHostBindings adapts host lifecycle and UTF-8 widget props cleanly', () => {
    const h = createMockIosRuntimeBridge();
    const { host, widgets } = createIosHostBindings(h.runtime);

    host.createView(7, WidgetOpcode.TEXT, LayoutBackendId.STANDARD);
    host.attachChild(1, 7, 0);
    host.applyFrame(7, { x: 10, y: 20, width: 100, height: 32 });
    const textBytes = new TextEncoder().encode('Hello iOS');
    widgets[WidgetOpcode.TEXT]!(7, 1, 0, 0, textBytes);

    expect(h.ops).toEqual([
      { kind: 'createView', args: [7, WidgetOpcode.TEXT, LayoutBackendId.STANDARD] },
      { kind: 'attachChild', args: [1, 7, 0] },
      { kind: 'applyFrame', args: [7, 10, 20, 100, 32] },
      { kind: 'onWidgetStringPropStr', args: [WidgetOpcode.TEXT, 7, 1, 'Hello iOS'] },
    ]);
  });

  it('auto-detects NsIosRuntime.shared, syncs wire manifest, mounts React 19 tree, handles tap/text events, and resizes viewport', () => {
    const h = createMockIosRuntimeBridge();
    const g = globalThis as Record<string, unknown>;
    g['NsIosRuntime'] = { shared: () => h.runtime };

    const viewController = { kind: 'RootUIViewController' };
    let latestCount = 0;
    let latestText = '';
    const viewportUpdates: Array<[number, number]> = [];

    function CounterApp() {
      const [count, setCount] = useState(0);
      const [text, setText] = useState('init');
      latestCount = count;
      latestText = text;
      return createElement(
        View,
        { style: { flexDirection: 'column', width: '100%' } },
        createElement(Text, { text: `Count:${count}:${text}` }),
        createElement(Button, {
          text: 'Increment',
          onTap: () => setCount((c) => c + 1),
        }),
        createElement(TextField, {
          text,
          onTextChange: (ev) => setText(String(ev.value ?? ev.text ?? '')),
        }),
      );
    }

    const ctx = runNativeScriptReactApp(CounterApp, {
      backend: 'standard',
      viewController,
    });

    expect(ctx).not.toBeNull();
    expect(ctx!.iosRuntime).toBe(h.runtime);
    expect(ctx!.androidRuntime).toBeNull();
    expect(h.attachedVc).toBe(viewController);
    expect(h.napiInstalled).toBe(true);
    expect(h.defaultBackend).toBe(LayoutBackendId.STANDARD);
    expect(h.rootNodeId).toBe(ctx!.root.id);
    expect(ctx!.viewport).toEqual({ width: 393, height: 852 });
    expect(getActiveWireRegistry()?.widgets['standard/Badge']?.id).toBe(1);
    expect(h.verificationLogs).toEqual([VERIFY_TAG_IOS]);

    ctx!.registerViewportListener((w, height) => viewportUpdates.push([w, height]));

    // Find Button and TextField node IDs from mounted React tree
    const wrapper = ctx!.root.children[0]!;
    const buttonNode = wrapper.children[1]!;
    const inputNode = wrapper.children[2]!;

    // Dispatch tap event through NsIosUiEventListener
    h.uiListener!.onNodeEvent(buttonNode.id, 'tap');
    expect(latestCount).toBe(1);

    // Dispatch text value event through NsIosUiEventListener
    h.uiListener!.onNodeValueEvent(inputNode.id, 'textChange', 'updated');
    expect(latestText).toBe('updated');

    // Dispatch viewport rotation through NsIosViewportListener
    h.viewportListener!.onViewportChanged(852, 393);
    expect(ctx!.viewport).toEqual({ width: 852, height: 393 });
    expect(viewportUpdates).toEqual([[852, 393]]);

    ctx!.destroy();
    expect(h.uiListener).toBeNull();
    expect(h.viewportListener).toBeNull();
  });

  it('supports property-getter globalThis.NsIosRuntime.shared and constructor listener wrappers', () => {
    const h = createMockIosRuntimeBridge({ withManifest: false });
    let uiWrapped = 0;
    let vpWrapped = 0;
    const g = globalThis as Record<string, unknown>;
    g['NsIosRuntime'] = { shared: h.runtime };
    g['NsIosUiEventListener'] = class FakeUiListener {
      constructor(public readonly impl: unknown) {
        uiWrapped++;
      }
    };
    g['NsIosViewportListener'] = class FakeVpListener {
      constructor(public readonly impl: unknown) {
        vpWrapped++;
      }
    };

    function MinimalApp() {
      return createElement(View, null, createElement(Text, { text: 'ok' }));
    }

    const ctx = runNativeScriptReactApp(MinimalApp);
    expect(ctx).not.toBeNull();
    expect(uiWrapped).toBe(1);
    expect(vpWrapped).toBe(1);
    expect(getActiveWireRegistry()).toBeNull();
    ctx!.destroy();
  });
});
