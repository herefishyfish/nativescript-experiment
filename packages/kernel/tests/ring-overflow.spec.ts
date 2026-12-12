import { describe, expect, it } from 'vitest';
import {
  CommandProducer,
  CommandRingBuffer,
  RingOverflowError,
  WidgetOpcode,
  appendChild,
  createKernel,
  createNode,
  flush,
  setRoot,
  setWidgetStringProp,
  type NodeId,
} from '../src/index.js';

describe('ring overflow never drops commands', () => {
  it('Kernel drains synchronously when the ring fills and every node reaches the backend', () => {
    const created: NodeId[] = [];
    const kernel = createKernel({
      capacity: 16,
      host: {
        createView(id) {
          created.push(id);
        },
        destroyView() {},
        attachChild() {},
        detachChild() {},
        applyFrame() {},
      },
    });

    const root = createNode(kernel, WidgetOpcode.VIEW);
    setRoot(kernel, root);
    const ids: NodeId[] = [];
    for (let i = 0; i < 200; i++) {
      const id = createNode(kernel, WidgetOpcode.VIEW);
      appendChild(kernel, root, id);
      ids.push(id);
    }
    flush(kernel);

    expect(created).toHaveLength(201);
    expect(new Set(created)).toEqual(new Set([root, ...ids]));
    kernel.destroy();
  });

  it('Kernel drains when the string slab fills and every string is delivered intact', () => {
    const texts = new Map<NodeId, string>();
    const kernel = createKernel({
      capacity: 1024,
      slabCapacity: 256,
      widgets: new Map([
        [
          WidgetOpcode.TEXT,
          (id, propId, _a0, _a1, slab) => {
            if (propId === 1 && slab) texts.set(id, new TextDecoder().decode(slab.slice()));
          },
        ],
      ]),
    });

    const ids: NodeId[] = [];
    for (let i = 0; i < 100; i++) {
      const id = createNode(kernel, WidgetOpcode.TEXT);
      setWidgetStringProp(kernel, id, WidgetOpcode.TEXT, 1, `row-${i}-payload`);
      ids.push(id);
    }
    flush(kernel);

    expect(texts.size).toBe(100);
    ids.forEach((id, i) => expect(texts.get(id)).toBe(`row-${i}-payload`));
    kernel.destroy();
  });

  it('throws instead of dropping when a single payload can never fit in the slab', () => {
    const kernel = createKernel({ capacity: 16, slabCapacity: 8 });
    const id = createNode(kernel, WidgetOpcode.TEXT);
    expect(() => setWidgetStringProp(kernel, id, WidgetOpcode.TEXT, 1, 'longer than eight bytes')).toThrow(
      RingOverflowError,
    );
    kernel.destroy();
  });

  it('a standalone producer with no consumer throws after the backpressure timeout', () => {
    const ring = CommandRingBuffer.create({ capacity: 4 });
    const producer = new CommandProducer(ring, { backpressureTimeoutMs: 20 });
    for (let i = 0; i < 4; i++) producer.createNode(WidgetOpcode.VIEW);
    expect(() => producer.createNode(WidgetOpcode.VIEW)).toThrow(RingOverflowError);
  });
});
