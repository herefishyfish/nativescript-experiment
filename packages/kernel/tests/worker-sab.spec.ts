import { Worker } from 'node:worker_threads';
import { describe, expect, it } from 'vitest';
import {
  JsKernelBackend,
  StyleProp,
  WidgetOpcode,
  createKernel,
  decodeSlabUtf8,
  toNodeId,
  u32ToF32,
  type HostAdapter,
  type LayoutEngine,
  type NodeId,
  type Rect,
} from '../src/index.js';

/**
 * Worker script that attaches directly to the SharedArrayBuffer using the
 * canonical binary ABI layout (64-byte header, 16-byte slots, UTF-8 slab)
 * and writes UI mutations off-thread with zero postMessage payload copies.
 */
const WORKER_SCRIPT = `
const { parentPort, workerData } = require('node:worker_threads');

const { sab } = workerData;
const header = new Uint32Array(sab, 0, 16);
const capacity = header[2];
const mask = capacity - 1;
const slots = new Uint32Array(sab, 64, capacity * 4);
const slabOffset = header[12];
const slabCapacity = header[13];
const slab = new Uint8Array(sab, slabOffset, slabCapacity);

const encoder = new TextEncoder();
const f32Buf = new ArrayBuffer(4);
const f32View = new Float32Array(f32Buf);
const u32View = new Uint32Array(f32Buf);

function f32ToU32(v) {
  f32View[0] = v;
  return u32View[0];
}

function packWord0(opcode, flags, propId) {
  return ((opcode & 0xff) | ((flags & 0xff) << 8) | ((propId & 0xffff) << 16)) >>> 0;
}

function push(opcode, nodeId, arg0 = 0, arg1 = 0, propId = 0, flags = 0) {
  const writeIdx = Atomics.load(header, 4);
  const slotBase = (writeIdx & mask) * 4;
  slots[slotBase] = packWord0(opcode, flags, propId);
  slots[slotBase + 1] = nodeId >>> 0;
  slots[slotBase + 2] = arg0 >>> 0;
  slots[slotBase + 3] = arg1 >>> 0;
  Atomics.store(header, 4, (writeIdx + 1) >>> 0);
}

function pushString(opcode, nodeId, propId, str) {
  const slabPos = Atomics.load(header, 14);
  const bytes = encoder.encode(str);
  slab.set(bytes, slabPos);
  Atomics.store(header, 14, (slabPos + bytes.byteLength) >>> 0);
  push(opcode, nodeId, slabPos, bytes.byteLength, propId, 0x01);
}

parentPort.on('message', (msg) => {
  if (msg.batch === 1) {
    // Build a 3-node tree completely off-thread:
    // root (id=1, VIEW) -> [text (id=2, TEXT), image (id=3, IMAGE)]
    push(0x01, 1, 0xa0, 0); // CREATE_NODE VIEW
    push(0x01, 2, 0xa1, 0); // CREATE_NODE TEXT
    push(0x01, 3, 0xa2, 0); // CREATE_NODE IMAGE
    push(0x06, 1, 0, 0);    // SET_ROOT
    push(0x03, 1, 2, 0);    // APPEND_CHILD(1, 2)
    push(0x03, 1, 3, 0);    // APPEND_CHILD(1, 3)
    push(0x20, 1, f32ToU32(360), 1, 10); // LAYOUT_SET_F32 WIDTH=360pt
    push(0x60, 1, 0x224466ff, 0);        // HOST_SET_BG_COLOR
    push(0xa1, 2, f32ToU32(20), 0, 2);   // TEXT FONT_SIZE=20
    pushString(0xa1, 2, 1, 'Rendered from Worker SAB 🚀');
    pushString(0xa2, 3, 1, 'https://nativescript.org/logo.png');
    push(0x08, 1, f32ToU32(360), f32ToU32(640)); // COMPUTE_LAYOUT
    parentPort.postMessage({ done: 1, pushed: 12 });
  } else if (msg.batch === 2) {
    // Second frame after main-thread slab reset
    pushString(0xa1, 2, 1, 'Updated in Frame 2');
    parentPort.postMessage({ done: 2, pushed: 1 });
  }
});
`;

describe('@ns-experiment/kernel off-thread Worker SharedArrayBuffer mutations', () => {
  it('drains off-thread Worker UI mutations and UTF-8 slab strings in a single flush()', async () => {
    const rects = new Map<NodeId, Rect>();
    const styles = new Map<string, number>();
    const hostOps: Array<{ op: number; id: NodeId; arg0: number }> = [];
    const textProps = new Map<number, string | number>();
    const imageProps = new Map<number, string>();

    const mockLayout: LayoutEngine = {
      createNode: () => {},
      destroyNode: (id) => {
        rects.delete(id);
      },
      addChild: () => {},
      insertChild: () => {},
      removeChild: () => {},
      setStyleF32: (id, prop, val) => {
        styles.set(`${id}:${prop}`, val);
      },
      setStyleI32: () => {},
      setStyleEdgesF32: () => {},
      resetStyle: () => {},
      computeLayout: (rootId, w, h) => {
        rects.set(rootId, { x: 0, y: 0, width: w, height: h });
      },
      getRect: (id) => rects.get(id) ?? { x: 0, y: 0, width: 0, height: 0 },
    };

    const mockHost: HostAdapter = {
      createView: () => {},
      destroyView: () => {},
      attachChild: () => {},
      detachChild: () => {},
      applyFrame: () => {},
      dispatchOp: (op, id, _prop, arg0) => hostOps.push({ op, id, arg0 }),
    };

    const kernel = createKernel({
      capacity: 64,
      slabCapacity: 4096,
      layout: mockLayout,
      host: mockHost,
      widgets: new Map([
        [
          WidgetOpcode.TEXT,
          (_id, propId, arg0, _arg1, slabBytes) => {
            if (slabBytes) {
              textProps.set(propId, decodeSlabUtf8(slabBytes));
            } else {
              textProps.set(propId, u32ToF32(arg0));
            }
          },
        ],
        [
          WidgetOpcode.IMAGE,
          (_id, propId, _arg0, _arg1, slabBytes) => {
            if (slabBytes) {
              imageProps.set(propId, decodeSlabUtf8(slabBytes));
            }
          },
        ],
      ]),
    });

    const worker = new Worker(WORKER_SCRIPT, {
      eval: true,
      workerData: { sab: kernel.buffer },
    });

    const runBatch = (batch: number) =>
      new Promise<{ done: number; pushed: number }>((resolve, reject) => {
        const onMessage = (msg: { done: number; pushed: number }) => {
          worker.off('error', onError);
          resolve(msg);
        };
        const onError = (err: Error) => {
          worker.off('message', onMessage);
          reject(err);
        };
        worker.once('message', onMessage);
        worker.once('error', onError);
        worker.postMessage({ batch });
      });

    try {
      const b1 = await runBatch(1);
      expect(b1.pushed).toBe(12);
      expect(kernel.ring.available).toBe(12);

      // Drain every off-thread mutation in a single flush()
      const drained1 = kernel.flush();
      expect(drained1).toBe(12);
      expect(kernel.ring.isEmpty).toBe(true);
      expect(kernel.ring.slabUsed).toBe(0);
      expect(kernel.ring.slabResetEpoch).toBe(1);

      const backend = kernel.backend as JsKernelBackend;
      const rootId = toNodeId(1);
      const textId = toNodeId(2);
      const imageId = toNodeId(3);

      expect(backend.getRoot()).toBe(rootId);
      expect(backend.getChildren(rootId)).toEqual([textId, imageId]);
      expect(styles.get(`${rootId}:${StyleProp.WIDTH}`)).toBe(360);
      expect(hostOps).toEqual([{ op: 0x60, id: rootId, arg0: 0x224466ff }]);
      expect(textProps.get(1)).toBe('Rendered from Worker SAB 🚀');
      expect(textProps.get(2)).toBeCloseTo(20, 5);
      expect(imageProps.get(1)).toBe('https://nativescript.org/logo.png');
      expect(kernel.getBoundingClientRect(rootId)).toEqual({
        x: 0,
        y: 0,
        width: 360,
        height: 640,
      });

      // Frame 2 verifies slab reuse after reset epoch increment
      const b2 = await runBatch(2);
      expect(b2.pushed).toBe(1);
      expect(kernel.flush()).toBe(1);
      expect(kernel.ring.slabResetEpoch).toBe(2);
      expect(textProps.get(1)).toBe('Updated in Frame 2');
    } finally {
      await worker.terminate();
      kernel.destroy();
    }
  });
});
