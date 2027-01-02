import { afterEach, describe, expect, it } from 'vitest';
import { defineComponent, h } from '@vue/runtime-core';
import {
  LayoutBackendId,
  WidgetOpcode,
  createKernel,
  getDefaultLayoutBackendId,
  setDefaultLayoutBackend,
  type HostAdapter,
} from '@ns-experiment/kernel';
import {
  createNativeScriptApp,
  createNsVueHostContext,
  type AndroidRuntimeBridge,
} from '../src/index.js';

describe('@ns-experiment/vue backend selection & mixed-tree plumbing', () => {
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
      getRegisteredBackendNames: () => ['standard', 'mason'],
    };

    const ctx = createNsVueHostContext({
      androidRuntime: mockRuntime,
      backend: 'standard',
      viewport: { width: 390, height: 800 },
    });

    expect(getDefaultLayoutBackendId()).toBe(LayoutBackendId.STANDARD);
    expect(defaultCalls).toEqual([LayoutBackendId.STANDARD]);

    ctx.destroy();
  });

  it('mixes standard, mason, yoga, and default nodes inside a single Vue component tree', () => {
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

    const MixedTree = defineComponent({
      render() {
        return h('view', { backend: 'standard' }, [
          h('view', { backend: 'mason' }, [
            h('text', { backend: 'yoga', text: 'Nested Yoga' }),
          ]),
          h('text', { text: 'Default backend text' }),
          h('view', { backend: 32 }),
        ]);
      },
    });

    const kernel = createKernel({ host });
    const app = createNativeScriptApp(MixedTree, kernel, { backend: 'standard' });
    expect(getDefaultLayoutBackendId()).toBe(LayoutBackendId.STANDARD);

    app.mount({ width: 360, height: 640 });

    const standardRoot = app.root.children[0]!;
    expect(created.get(app.root.id)).toEqual({ opcode: WidgetOpcode.VIEW, flags: 0 });
    expect(created.get(standardRoot.id)).toEqual({
      opcode: WidgetOpcode.VIEW,
      flags: LayoutBackendId.STANDARD,
    });

    const [masonView, defaultText, customView] = (standardRoot as typeof app.root).children;
    expect(created.get(masonView!.id)).toEqual({
      opcode: WidgetOpcode.VIEW,
      flags: LayoutBackendId.MASON,
    });
    expect(created.get((masonView as typeof app.root).children[0]!.id)).toEqual({
      opcode: WidgetOpcode.TEXT,
      flags: LayoutBackendId.YOGA,
    });
    expect(created.get(defaultText!.id)).toEqual({
      opcode: WidgetOpcode.TEXT,
      flags: LayoutBackendId.DEFAULT,
    });
    expect(created.get(customView!.id)).toEqual({
      opcode: WidgetOpcode.VIEW,
      flags: 32,
    });

    app.unmount();
    kernel.destroy();
  });
});
