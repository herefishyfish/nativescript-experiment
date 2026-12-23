import { beforeEach, describe, expect, it, vi } from 'vitest';
import {
  CommandProducer,
  CommandRingBuffer,
  CommandRingReader,
  Opcode,
  StyleProp,
  StyleUnit,
  WidgetOpcode,
  decodeSlabUtf8,
  getActiveWireRegistry,
  resetWireRegistry,
  u32ToF32,
  type DecodedCommand,
  type NodeId,
} from '@ns-experiment/kernel';
import {
  CollectionViewWidget,
  cvRow,
  cvText,
  mountCollectionViewOnHost,
  type CollectionViewHostContainer,
  type CollectionViewHostLike,
} from '../src/index.js';

interface CapturedCommand extends DecodedCommand {
  readonly payloadText?: string | undefined;
}

function drainAll(ring: CommandRingBuffer): CapturedCommand[] {
  const out: CapturedCommand[] = [];
  CommandRingReader.attach(ring).drain((cmd) => {
    out.push({
      opcode: cmd.opcode,
      flags: cmd.flags,
      propId: cmd.propId,
      nodeId: cmd.nodeId,
      arg0: cmd.arg0,
      arg1: cmd.arg1,
      ...(cmd.slabBytes !== undefined
        ? { slabBytes: cmd.slabBytes, payloadText: decodeSlabUtf8(cmd.slabBytes) }
        : {}),
    });
  });
  return out;
}

interface TestHostHarness {
  readonly ring: CommandRingBuffer;
  readonly producer: CommandProducer;
  readonly parentId: NodeId;
  readonly parent: { readonly id: NodeId; destroyed: boolean };
  readonly host: CollectionViewHostLike;
  readonly flushSpy: ReturnType<typeof vi.fn>;
  readonly unregisterSpy: ReturnType<typeof vi.fn>;
  emitNodeValue(nodeId: NodeId, eventName: string, rawValue: string): boolean;
}

function createTestHost(options: { withValueListener?: boolean } = {}): TestHostHarness {
  const ring = CommandRingBuffer.create({ capacity: 1024, slabCapacity: 128 * 1024 });
  const producer = new CommandProducer(ring);
  const parentId = producer.createNode(WidgetOpcode.VIEW);
  drainAll(ring);

  const parent = { id: parentId, destroyed: false };
  const flushSpy = vi.fn(() => 0);
  const unregisterSpy = vi.fn();
  const listeners = new Map<NodeId, (eventName: string, rawValue: string) => void>();

  const host: CollectionViewHostLike = {
    kernel: producer,
    flush: flushSpy,
    ...(options.withValueListener !== false
      ? {
          registerNodeValueListener(nodeId, listener) {
            listeners.set(nodeId, listener);
            return () => {
              unregisterSpy(nodeId);
              listeners.delete(nodeId);
            };
          },
        }
      : {}),
  };

  return {
    ring,
    producer,
    parentId,
    parent,
    host,
    flushSpy,
    unregisterSpy,
    emitNodeValue(nodeId, eventName, rawValue) {
      const fn = listeners.get(nodeId);
      if (!fn) return false;
      fn(eventName, rawValue);
      return true;
    },
  };
}

describe('NsCollectionViewHostAdapter / mountCollectionViewOnHost', () => {
  beforeEach(() => {
    resetWireRegistry({ keepSchemas: true });
  });

  it('syncs wire registry, mounts with default 100% sizing, appends to parent, wires events, and flushes', () => {
    expect(getActiveWireRegistry()).toBeNull();
    const harness = createTestHost();
    const taps: Array<{ index: number; title: string | undefined }> = [];
    const actions: Array<{ index: number; action: string }> = [];

    const adapter = mountCollectionViewOnHost<{ id: number; title: string }>({
      host: harness.host,
      parent: harness.parent,
      templates: { default: cvRow(cvText({ bind: 'title' })) },
      items: [
        { id: 1, title: 'Alpha' },
        { id: 2, title: 'Beta' },
      ],
      onItemTap: (ev) => taps.push({ index: ev.index, title: ev.item?.title }),
      onItemAction: (ev) => actions.push({ index: ev.index, action: ev.action }),
    });

    expect(getActiveWireRegistry()).not.toBeNull();
    expect(harness.flushSpy).toHaveBeenCalledTimes(1);

    const cmds = drainAll(harness.ring);
    const createIdx = cmds.findIndex(
      (c) => c.opcode === Opcode.CREATE_DYNAMIC && c.nodeId === adapter.nodeId,
    );
    const widthIdx = cmds.findIndex(
      (c) =>
        c.opcode === Opcode.LAYOUT_SET_F32 &&
        c.nodeId === adapter.nodeId &&
        c.propId === StyleProp.WIDTH,
    );
    const heightIdx = cmds.findIndex(
      (c) =>
        c.opcode === Opcode.LAYOUT_SET_F32 &&
        c.nodeId === adapter.nodeId &&
        c.propId === StyleProp.HEIGHT,
    );
    const appendIdx = cmds.findIndex(
      (c) =>
        c.opcode === Opcode.APPEND_CHILD &&
        c.nodeId === harness.parentId &&
        c.arg0 === adapter.nodeId,
    );

    expect(createIdx).toBe(0);
    expect(widthIdx).toBeGreaterThan(createIdx);
    expect(heightIdx).toBeGreaterThan(createIdx);
    expect(appendIdx).toBeGreaterThan(heightIdx);

    expect(u32ToF32(cmds[widthIdx]!.arg0)).toBeCloseTo(100);
    expect(cmds[widthIdx]!.arg1).toBe(StyleUnit.PERCENT);
    expect(u32ToF32(cmds[heightIdx]!.arg0)).toBeCloseTo(100);
    expect(cmds[heightIdx]!.arg1).toBe(StyleUnit.PERCENT);

    // Host node value listener forwards native events to controller subscribers
    expect(harness.emitNodeValue(adapter.nodeId, 'itemTap', '1')).toBe(true);
    expect(harness.emitNodeValue(adapter.nodeId, 'itemAction', '0:pin')).toBe(true);
    expect(taps).toEqual([{ index: 1, title: 'Beta' }]);
    expect(actions).toEqual([{ index: 0, action: 'pin' }]);

    adapter.destroy();
  });

  it('applies custom flex/points layout on mount and supports resize/update mutations', () => {
    const harness = createTestHost({ withValueListener: false });

    const adapter = mountCollectionViewOnHost<{ id: number; title: string }>({
      host: harness.host,
      parent: harness.parent,
      layout: { flexGrow: 1, height: 204 },
      items: [{ id: 1, title: 'Initial' }],
    });

    const mountCmds = drainAll(harness.ring);
    const layoutCmds = mountCmds.filter(
      (c) => c.opcode === Opcode.LAYOUT_SET_F32 && c.nodeId === adapter.nodeId,
    );
    expect(layoutCmds.map((c) => c.propId)).toEqual([StyleProp.FLEX_GROW, StyleProp.HEIGHT]);
    expect(u32ToF32(layoutCmds[0]!.arg0)).toBeCloseTo(1);
    expect(u32ToF32(layoutCmds[1]!.arg0)).toBeCloseTo(204);
    expect(layoutCmds[1]!.arg1).toBe(StyleUnit.POINTS);

    // Resize / layout update
    harness.flushSpy.mockClear();
    adapter.setLayout({
      width: '50%',
      height: 360,
      minHeight: 120,
      flexGrow: 2,
      flexShrink: 0,
      flexBasis: 'auto',
    });
    expect(harness.flushSpy).toHaveBeenCalledTimes(1);

    const resizeCmds = drainAll(harness.ring);
    const byProp = new Map(resizeCmds.map((c) => [c.propId, c]));
    expect(u32ToF32(byProp.get(StyleProp.WIDTH)!.arg0)).toBeCloseTo(50);
    expect(byProp.get(StyleProp.WIDTH)!.arg1).toBe(StyleUnit.PERCENT);
    expect(u32ToF32(byProp.get(StyleProp.HEIGHT)!.arg0)).toBeCloseTo(360);
    expect(byProp.get(StyleProp.HEIGHT)!.arg1).toBe(StyleUnit.POINTS);
    expect(u32ToF32(byProp.get(StyleProp.MIN_HEIGHT)!.arg0)).toBeCloseTo(120);
    expect(u32ToF32(byProp.get(StyleProp.FLEX_GROW)!.arg0)).toBeCloseTo(2);
    expect(u32ToF32(byProp.get(StyleProp.FLEX_SHRINK)!.arg0)).toBeCloseTo(0);
    expect(byProp.get(StyleProp.FLEX_BASIS)!.arg1).toBe(StyleUnit.AUTO);

    // Data/template/background/scroll updates flush automatically
    harness.flushSpy.mockClear();
    adapter.setItems([
      { id: 1, title: 'One' },
      { id: 2, title: 'Two' },
    ]);
    adapter.appendItems([{ id: 3, title: 'Three' }]);
    adapter.updateItem(0, { id: 1, title: 'One*' });
    adapter.setTemplates({ default: cvRow(cvText({ bind: 'title' })) });
    adapter.setBackgroundColor('#112233');
    adapter.scrollToIndex(2, true);
    expect(harness.flushSpy).toHaveBeenCalledTimes(6);

    const updateCmds = drainAll(harness.ring);
    expect(updateCmds.map((c) => c.propId)).toEqual([
      CollectionViewWidget.propIds.itemsJson,
      CollectionViewWidget.propIds.patchItemsJson,
      CollectionViewWidget.propIds.patchItemsJson,
      CollectionViewWidget.propIds.templatesJson,
      CollectionViewWidget.propIds.backgroundColor,
      CollectionViewWidget.propIds.scrollToIndex,
    ]);
    expect(adapter.controller.getItems()).toEqual([
      { id: 1, title: 'One*' },
      { id: 2, title: 'Two' },
      { id: 3, title: 'Three' },
    ]);

    adapter.destroy();
  });

  it('detaches child from parent strictly before destroying native node and flushing', () => {
    const harness = createTestHost();
    const adapter = mountCollectionViewOnHost({
      host: harness.host,
      parent: harness.parent,
    });
    drainAll(harness.ring);
    harness.flushSpy.mockClear();

    adapter.destroy();

    expect(adapter.isDestroyed).toBe(true);
    expect(adapter.controller.isDestroyed).toBe(true);
    expect(harness.unregisterSpy).toHaveBeenCalledWith(adapter.nodeId);
    expect(harness.flushSpy).toHaveBeenCalledTimes(1);

    const teardownCmds = drainAll(harness.ring);
    expect(teardownCmds).toHaveLength(2);
    expect(teardownCmds[0]!.opcode).toBe(Opcode.REMOVE_CHILD);
    expect(teardownCmds[0]!.nodeId).toBe(harness.parentId);
    expect(teardownCmds[0]!.arg0).toBe(adapter.nodeId);

    expect(teardownCmds[1]!.opcode).toBe(Opcode.DESTROY_NODE);
    expect(teardownCmds[1]!.nodeId).toBe(adapter.nodeId);

    // Calling destroy() a second time is a safe no-op
    adapter.destroy();
    expect(harness.flushSpy).toHaveBeenCalledTimes(1);
    expect(drainAll(harness.ring)).toHaveLength(0);

    // Mutators throw after destroy
    expect(() => adapter.setLayout({ height: 100 })).toThrow(/destroyed/);
    expect(() => adapter.setItems([])).toThrow(/destroyed/);
  });

  it('skips removeChild when parent container is already destroyed and tolerates teardown errors', () => {
    const harness = createTestHost();
    const parent: CollectionViewHostContainer & { destroyed: boolean } = {
      id: harness.parentId,
      destroyed: false,
    };

    const adapter = mountCollectionViewOnHost({
      host: harness.host,
      parent,
    });
    drainAll(harness.ring);
    harness.flushSpy.mockClear();

    parent.destroyed = true;
    adapter.destroy();

    const teardownCmds = drainAll(harness.ring);
    expect(teardownCmds).toHaveLength(1);
    expect(teardownCmds[0]!.opcode).toBe(Opcode.DESTROY_NODE);
    expect(teardownCmds[0]!.nodeId).toBe(adapter.nodeId);
    expect(harness.flushSpy).toHaveBeenCalledTimes(1);

    // Tolerates throwing host.flush() during teardown
    const throwingHost: CollectionViewHostLike = {
      kernel: harness.producer,
      flush: vi.fn(() => {
        throw new Error('kernel already destroyed');
      }),
    };
    const adapter2 = mountCollectionViewOnHost({
      host: throwingHost,
      parent: harness.parentId,
      flush: false,
    });
    expect(() => adapter2.destroy()).not.toThrow();
    expect(adapter2.isDestroyed).toBe(true);
  });
});
