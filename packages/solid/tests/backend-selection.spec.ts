import { afterEach, describe, expect, it } from 'vitest';
import {
  LayoutBackendId,
  WidgetOpcode,
  createKernel,
  getDefaultLayoutBackendId,
  setDefaultLayoutBackend,
  type HostAdapter,
} from '@ns-experiment/kernel';
import { createNsSolidRenderer } from '../src/index.js';

describe('@ns-experiment/solid backend selection & mixed-tree plumbing', () => {
  afterEach(() => {
    setDefaultLayoutBackend(LayoutBackendId.DEFAULT);
  });

  it('configures default backend via renderer options and supports mixed standard + mason subtrees', () => {
    const created = new Map<number, { opcode: number; flags: number }>();
    const destroyed = new Set<number>();
    const attachments: Array<{ parent: number; child: number }> = [];

    const host: HostAdapter = {
      createView(nodeId, widgetOpcode, flags) {
        created.set(nodeId, { opcode: widgetOpcode, flags });
      },
      destroyView(nodeId) {
        destroyed.add(nodeId);
        created.delete(nodeId);
      },
      attachChild(parentId, childId) {
        attachments.push({ parent: parentId, child: childId });
      },
      detachChild() {},
      applyFrame() {},
      dispatchOp() {},
    };

    const kernel = createKernel({ host });
    const renderer = createNsSolidRenderer(kernel, { backend: 'standard' });
    expect(getDefaultLayoutBackendId()).toBe(LayoutBackendId.STANDARD);

    const root = renderer.createElement('view');
    const standardBox = renderer.createElement('view', 'standard');
    const masonBox = renderer.createElement('view');
    renderer.setProperty(masonBox, 'backend', 'mason');
    const yogaText = renderer.createElement('text', 'yoga');
    const customBox = renderer.createElement('view', 21);

    renderer.insertNode(masonBox, yogaText);
    renderer.insertNode(standardBox, masonBox);
    renderer.insertNode(root, standardBox);
    renderer.insertNode(root, customBox);
    renderer.mount(root, { width: 360, height: 640 });

    expect(created.get(root.id)).toEqual({ opcode: WidgetOpcode.VIEW, flags: 0 });
    expect(created.get(standardBox.id)).toEqual({
      opcode: WidgetOpcode.VIEW,
      flags: LayoutBackendId.STANDARD,
    });
    expect(created.get(masonBox.id)).toEqual({
      opcode: WidgetOpcode.VIEW,
      flags: LayoutBackendId.MASON,
    });
    expect(created.get(yogaText.id)).toEqual({
      opcode: WidgetOpcode.TEXT,
      flags: LayoutBackendId.YOGA,
    });
    expect(created.get(customBox.id)).toEqual({
      opcode: WidgetOpcode.VIEW,
      flags: 21,
    });
    expect(destroyed.size).toBe(1);
    expect(attachments).toContainEqual({ parent: standardBox.id, child: masonBox.id });
    expect(attachments).toContainEqual({ parent: masonBox.id, child: yogaText.id });

    kernel.destroy();
  });
});
