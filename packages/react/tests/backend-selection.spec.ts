import { createElement } from 'react';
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
  Text,
  View,
  createNsReactHostContext,
  createNsReactRoot,
  type AndroidRuntimeBridge,
} from '../src/index.js';

describe('@ns-experiment/react backend selection & mixed-tree plumbing', () => {
  afterEach(() => {
    setDefaultLayoutBackend(LayoutBackendId.DEFAULT);
  });

  it('applies runtime backend option and forwards setDefaultBackend to AndroidRuntimeBridge', () => {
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

    const ctx = createNsReactHostContext({
      androidRuntime: mockRuntime,
      backend: 'standard',
      viewport: { width: 390, height: 800 },
    });

    expect(getDefaultLayoutBackendId()).toBe(LayoutBackendId.STANDARD);
    expect(defaultCalls).toEqual([LayoutBackendId.STANDARD]);

    ctx.destroy();
  });

  it('mixes standard, mason, yoga, and default nodes inside a single React component tree', () => {
    const created = new Map<number, { opcode: number; flags: number }>();
    const host: HostAdapter = {
      createView(nodeId, widgetOpcode, flags) {
        created.set(nodeId, { opcode: widgetOpcode, flags });
      },
      destroyView(nodeId) {
        created.delete(nodeId);
      },
      attachChild() {},
      detachChild() {},
      applyFrame() {},
      dispatchOp() {},
    };

    const kernel = createKernel({ host });
    const root = createNsReactRoot(kernel, {
      backend: 'mason',
      viewport: { width: 360, height: 640 },
    });
    expect(getDefaultLayoutBackendId()).toBe(LayoutBackendId.MASON);

    root.render(
      createElement(
        View,
        { backend: 'standard' },
        createElement(
          View,
          { backend: 'mason' },
          createElement(Text, { backend: 'yoga', text: 'Yoga leaf' }),
        ),
        createElement(Text, { text: 'Default leaf' }),
        createElement(View, { backend: 19 }),
      ),
    );
    root.flush();

    const standardParent = root.container.root.children[0]!;
    expect(created.get(root.container.root.id)).toEqual({ opcode: WidgetOpcode.VIEW, flags: 0 });
    expect(created.get(standardParent.id)).toEqual({
      opcode: WidgetOpcode.VIEW,
      flags: LayoutBackendId.STANDARD,
    });

    const [masonBox, defaultLeaf, customBox] = standardParent.children;
    expect(created.get(masonBox!.id)).toEqual({
      opcode: WidgetOpcode.VIEW,
      flags: LayoutBackendId.MASON,
    });
    expect(created.get(masonBox!.children[0]!.id)).toEqual({
      opcode: WidgetOpcode.TEXT,
      flags: LayoutBackendId.YOGA,
    });
    expect(created.get(defaultLeaf!.id)).toEqual({
      opcode: WidgetOpcode.TEXT,
      flags: LayoutBackendId.DEFAULT,
    });
    expect(created.get(customBox!.id)).toEqual({
      opcode: WidgetOpcode.VIEW,
      flags: 19,
    });

    root.unmount();
    kernel.destroy();
  });
});
