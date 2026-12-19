import { afterEach, describe, expect, it } from 'vitest';
import {
  LayoutBackendId,
  WidgetOpcode,
  createKernel,
  getDefaultLayoutBackendId,
  setDefaultLayoutBackend,
  type HostAdapter,
} from '@ns-experiment/kernel';
import {
  NsAngularRenderer,
  createNsHostContext,
  type AndroidRuntimeBridge,
} from '../src/index.js';

describe('@ns-experiment/angular backend selection & mixed-tree plumbing', () => {
  afterEach(() => {
    setDefaultLayoutBackend(LayoutBackendId.DEFAULT);
  });

  it('supports default backend option and forwards setDefaultBackend to AndroidRuntimeBridge', () => {
    const defaultCalls: number[] = [];
    const mockRuntime: AndroidRuntimeBridge = {
      installNapiBindings: () => true,
      attachRootContainer: () => ({}),
      setRootNodeId: () => {},
      createView: () => {},
      destroyView: () => {},
      attachChild: () => {},
      detachChild: () => {},
      applyFrame: () => {},
      dispatchHostOp: () => {},
      onWidgetProp: () => {},
      onWidgetStringPropStr: () => {},
      verifyRenderedTree: () => true,
      snapshotStateJson: () => '{}',
      emitVerificationLog: () => {},
      setDefaultBackend: (id) => defaultCalls.push(id),
      getDefaultBackendId: () => defaultCalls[defaultCalls.length - 1] ?? 0,
      getRegisteredBackendNames: () => ['standard'],
    };

    const ctx = createNsHostContext({
      androidRuntime: mockRuntime,
      backend: 'standard',
      viewport: { width: 390, height: 800 },
    });

    expect(getDefaultLayoutBackendId()).toBe(LayoutBackendId.STANDARD);
    expect(defaultCalls).toEqual([LayoutBackendId.STANDARD]);

    ctx.destroy();
  });

  it('supports mixed standard + mason subtrees in one Angular tree via backend attribute/property and createElement', () => {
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
    const renderer = new NsAngularRenderer(kernel);

    const root = renderer.createElement('view');
    const standardBox = renderer.createElement('div');
    renderer.setAttribute(standardBox, 'backend', 'standard');
    renderer.setStyle(standardBox, 'width', '200');

    const masonChild = renderer.createElement('div');
    renderer.setProperty(masonChild, 'backend', 'mason');

    const yogaLabel = renderer.createElement('span', null, null, 'yoga');
    const customNode = renderer.createElement('view', null, null, 24);

    renderer.appendChild(standardBox, masonChild);
    renderer.appendChild(masonChild, yogaLabel);
    renderer.appendChild(root, standardBox);
    renderer.appendChild(root, customNode);

    kernel.flush();

    expect(created.get(root.id)).toEqual({ opcode: WidgetOpcode.VIEW, flags: 0 });
    expect(created.get(standardBox.id)).toEqual({
      opcode: WidgetOpcode.VIEW,
      flags: LayoutBackendId.STANDARD,
    });
    expect(created.get(masonChild.id)).toEqual({
      opcode: WidgetOpcode.VIEW,
      flags: LayoutBackendId.MASON,
    });
    expect(created.get(yogaLabel.id)).toEqual({
      opcode: WidgetOpcode.TEXT,
      flags: LayoutBackendId.YOGA,
    });
    expect(created.get(customNode.id)).toEqual({
      opcode: WidgetOpcode.VIEW,
      flags: 24,
    });
    expect(destroyed.size).toBe(2); // old default nodes replaced by rebind
    expect(attachments).toContainEqual({ parent: standardBox.id, child: masonChild.id });
    expect(attachments).toContainEqual({ parent: masonChild.id, child: yogaLabel.id });
    expect(attachments).toContainEqual({ parent: root.id, child: standardBox.id });

    kernel.destroy();
  });
});
