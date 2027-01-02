import { describe, expect, it, vi } from 'vitest';
import {
  EdgeMask,
  HostVisibility,
  JsKernelBackend,
  NODE_ID_NULL,
  NapiKernelBackend,
  Opcode,
  StyleProp,
  StyleUnit,
  WidgetOpcode,
  appendChild,
  computeLayout,
  createKernel,
  createNode,
  decodeSlabUtf8,
  destroyNode,
  f32ToU32,
  flush,
  getBoundingClientRect,
  insertBefore,
  removeChild,
  resetStyle,
  setHostBgColor,
  setHostClip,
  setHostOpacity,
  setHostVisibility,
  setRoot,
  setStyleEdgesF32,
  setStyleF32,
  setStyleI32,
  setWidgetProp,
  setWidgetStringProp,
  tryLoadNativeKernelAddon,
  u32ToF32,
  type HostAdapter,
  type LayoutEngine,
  type NativeKernelAddon,
  type NodeId,
  type Rect,
} from '../src/index.js';

describe('@ns-experiment/kernel runtime, intrinsics, and N-API bridge', () => {
  it('boots and flushes cleanly with zero layout engine, zero host, and zero widgets', () => {
    const kernel = createKernel();
    expect(kernel.backend.kind).toBe('js');

    const root = createNode(kernel, WidgetOpcode.VIEW);
    const child = createNode(kernel, WidgetOpcode.TEXT);
    setRoot(kernel, root);
    appendChild(kernel, root, child);
    setStyleF32(kernel, root, StyleProp.WIDTH, 320, StyleUnit.POINTS);
    setStyleI32(kernel, root, StyleProp.FLEX_DIRECTION, 1);
    setStyleEdgesF32(kernel, root, StyleProp.PADDING, 12, EdgeMask.ALL);
    setHostBgColor(kernel, root, 0xffffffff);
    setHostOpacity(kernel, root, 0.75);
    setHostVisibility(kernel, root, HostVisibility.VISIBLE);
    setHostClip(kernel, root, true);
    setWidgetStringProp(kernel, child, WidgetOpcode.TEXT, 1, 'Hello zero-deps');
    computeLayout(kernel, root, 320, 640);

    const drained = flush(kernel);
    expect(drained).toBe(13);

    const backend = kernel.backend as JsKernelBackend;
    expect(backend.getRoot()).toBe(root);
    expect(backend.getNodeCount()).toBe(2);
    expect(backend.getChildren(root)).toEqual([child]);
    expect(backend.isDirty(root)).toBe(false);
    expect(getBoundingClientRect(kernel, root)).toEqual({ x: 0, y: 0, width: 0, height: 0 });

    destroyNode(kernel, root);
    expect(flush(kernel)).toBe(1);
    expect(backend.getNodeCount()).toBe(0);
    expect(backend.getRoot()).toBe(NODE_ID_NULL);

    kernel.destroy();
  });

  it('maintains tree topology for appendChild, insertBefore, reparenting, removeChild, and recursive destroy', () => {
    const kernel = createKernel();
    const backend = kernel.backend as JsKernelBackend;

    const root = kernel.createNode(WidgetOpcode.VIEW);
    const a = kernel.createNode(WidgetOpcode.VIEW);
    const b = kernel.createNode(WidgetOpcode.VIEW);
    const c = kernel.createNode(WidgetOpcode.VIEW);
    const leaf = kernel.createNode(WidgetOpcode.TEXT);

    kernel.setRoot(root);
    kernel.appendChild(root, a);
    kernel.appendChild(root, c);
    kernel.insertBefore(root, b, c);
    kernel.appendChild(b, leaf);
    kernel.flush();

    expect(backend.getChildren(root)).toEqual([a, b, c]);
    expect(backend.getParent(leaf)).toBe(b);

    // Reparent leaf from b to a
    kernel.appendChild(a, leaf);
    kernel.flush();
    expect(backend.getChildren(b)).toEqual([]);
    expect(backend.getChildren(a)).toEqual([leaf]);
    expect(backend.getParent(leaf)).toBe(a);

    // Remove c and recursively destroy a (which owns leaf)
    kernel.removeChild(root, c);
    kernel.destroyNode(a);
    kernel.flush();

    expect(backend.getChildren(root)).toEqual([b]);
    expect(backend.hasNode(a)).toBe(false);
    expect(backend.hasNode(leaf)).toBe(false);
    expect(backend.hasNode(c)).toBe(true);
    expect(backend.getParent(c)).toBe(NODE_ID_NULL);
  });

  it('dispatches layout, host, and widget vtables accurately on flush', () => {
    const rects = new Map<NodeId, Rect>();
    const layoutCalls: string[] = [];

    const mockLayout: LayoutEngine = {
      createNode: (id, op) => layoutCalls.push(`create:${id}:${op}`),
      destroyNode: (id) => {
        layoutCalls.push(`destroy:${id}`);
        rects.delete(id);
      },
      addChild: (p, c) => layoutCalls.push(`add:${p}:${c}`),
      insertChild: (p, c, a) => layoutCalls.push(`insert:${p}:${c}:${a}`),
      removeChild: (p, c) => layoutCalls.push(`remove:${p}:${c}`),
      setStyleF32: (id, prop, val, unit) => layoutCalls.push(`f32:${id}:${prop}:${val}:${unit}`),
      setStyleI32: (id, prop, val) => layoutCalls.push(`i32:${id}:${prop}:${val}`),
      setStyleEdgesF32: (id, prop, val, mask) =>
        layoutCalls.push(`edges:${id}:${prop}:${val}:${mask}`),
      resetStyle: (id) => layoutCalls.push(`reset:${id}`),
      computeLayout: (rootId, w, h) => {
        layoutCalls.push(`compute:${rootId}:${w}:${h}`);
        rects.set(rootId, { x: 0, y: 0, width: w, height: h });
      },
      getRect: (id) => rects.get(id) ?? { x: 0, y: 0, width: 0, height: 0 },
    };

    const hostFrames: Array<{ id: NodeId; rect: Rect }> = [];
    const hostOps: Array<{ op: number; id: NodeId; arg0: number }> = [];
    const mockHost: HostAdapter = {
      createView: vi.fn(),
      destroyView: vi.fn(),
      attachChild: vi.fn(),
      detachChild: vi.fn(),
      applyFrame: (id, rect) => hostFrames.push({ id, rect }),
      dispatchOp: (op, id, _prop, arg0) => hostOps.push({ op, id, arg0 }),
    };

    const widgetEvents: Array<{ id: NodeId; propId: number; arg0: number; text?: string }> = [];

    const kernel = createKernel({
      layout: mockLayout,
      host: mockHost,
      widgets: new Map([
        [
          WidgetOpcode.TEXT,
          (id, propId, arg0, _arg1, slabBytes) => {
            widgetEvents.push({
              id,
              propId,
              arg0,
              ...(slabBytes ? { text: decodeSlabUtf8(slabBytes) } : {}),
            });
          },
        ],
      ]),
    });

    const root = kernel.createNode(WidgetOpcode.VIEW);
    const label = kernel.createNode(WidgetOpcode.TEXT);
    kernel.setRoot(root);
    kernel.appendChild(root, label);
    kernel.setStyleF32(root, StyleProp.WIDTH, 400, StyleUnit.POINTS);
    kernel.setStyleI32(root, StyleProp.ALIGN_ITEMS, -1); // negative signed int32 check
    kernel.setStyleEdgesF32(root, StyleProp.PADDING, 16, EdgeMask.HORIZONTAL);
    resetStyle(kernel, label);
    kernel.setHostBgColor(root, 0x112233ff);
    kernel.setHostOpacity(root, 0.5);
    setWidgetProp(kernel, label, WidgetOpcode.TEXT, 2, f32ToU32(18));
    setWidgetStringProp(kernel, label, WidgetOpcode.TEXT, 1, 'Hello Mason!');
    kernel.computeLayout(root, 400, 800);

    kernel.flush();

    expect(layoutCalls).toContain(`f32:${root}:${StyleProp.WIDTH}:400:${StyleUnit.POINTS}`);
    expect(layoutCalls).toContain(`i32:${root}:${StyleProp.ALIGN_ITEMS}:-1`);
    expect(layoutCalls).toContain(`edges:${root}:${StyleProp.PADDING}:16:${EdgeMask.HORIZONTAL}`);
    expect(layoutCalls).toContain(`reset:${label}`);
    expect(layoutCalls).toContain(`compute:${root}:400:800`);

    expect(kernel.getBoundingClientRect(root)).toEqual({ x: 0, y: 0, width: 400, height: 800 });
    expect(hostFrames[0]).toEqual({ id: root, rect: { x: 0, y: 0, width: 400, height: 800 } });
    expect(hostOps[0]).toEqual({ op: Opcode.HOST_SET_BG_COLOR, id: root, arg0: 0x112233ff });
    expect(u32ToF32(hostOps[1]?.arg0 ?? 0)).toBeCloseTo(0.5, 5);

    expect(widgetEvents).toHaveLength(2);
    expect(widgetEvents[0]?.propId).toBe(2);
    expect(u32ToF32(widgetEvents[0]?.arg0 ?? 0)).toBeCloseTo(18, 5);
    expect(widgetEvents[1]?.propId).toBe(1);
    expect(widgetEvents[1]?.text).toBe('Hello Mason!');
  });

  it('wires NapiKernelBackend cleanly to a native addon and falls back when .node is absent', () => {
    expect(tryLoadNativeKernelAddon(['./nonexistent-addon.node'])).toBeNull();

    const handleToken = { native: true };
    const flushedBuffers: Array<SharedArrayBuffer | Uint8Array> = [];
    let destroyed = false;

    const mockAddon: NativeKernelAddon = {
      ns_kernel_create: () => handleToken,
      ns_kernel_destroy: (h) => {
        expect(h).toBe(handleToken);
        destroyed = true;
      },
      ns_kernel_flush: (h, buf) => {
        expect(h).toBe(handleToken);
        flushedBuffers.push(buf);
        return 7;
      },
      ns_kernel_get_rect: (h, nodeId, out) => {
        expect(h).toBe(handleToken);
        expect(nodeId).toBe(1);
        if (out) {
          out[0] = 10;
          out[1] = 20;
          out[2] = 300;
          out[3] = 150;
          return out;
        }
        return { x: 10, y: 20, width: 300, height: 150 };
      },
    };

    const kernel = createKernel({ nativeAddon: mockAddon });
    expect(kernel.backend).toBeInstanceOf(NapiKernelBackend);
    expect(kernel.backend.kind).toBe('napi');

    const root = kernel.createNode(WidgetOpcode.VIEW);
    expect(kernel.flush()).toBe(7);
    expect(flushedBuffers).toHaveLength(1);
    expect(flushedBuffers[0]).toBeInstanceOf(Uint8Array);
    expect((flushedBuffers[0] as Uint8Array).buffer).toBe(kernel.buffer);

    expect(kernel.getBoundingClientRect(root)).toEqual({
      x: 10,
      y: 20,
      width: 300,
      height: 150,
    });

    kernel.destroy();
    expect(destroyed).toBe(true);
    expect(kernel.flush()).toBe(0);
  });
});
