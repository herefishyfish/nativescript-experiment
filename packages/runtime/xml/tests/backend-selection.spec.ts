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
  NsXmlRenderer,
  runXmlApp,
  type AndroidRuntimeBridge,
} from '../src/index.js';

describe('@ns-experiment/xml backend selection & mixed-tree plumbing', () => {
  afterEach(() => {
    setDefaultLayoutBackend(LayoutBackendId.DEFAULT);
  });

  it('applies runtime backend option via runXmlApp and forwards setDefaultBackend to AndroidRuntimeBridge', () => {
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
      getViewportWidthDp: () => 390,
      getViewportHeightDp: () => 800,
      setDefaultBackend: (id) => defaultCalls.push(id),
      getDefaultBackendId: () => defaultCalls[defaultCalls.length - 1] ?? 0,
      getRegisteredBackendNames: () => ['standard'],
    };

    const ctx = runXmlApp(
      { xml: '<StackLayout><Label text="Standard XML" /></StackLayout>' },
      { androidRuntime: mockRuntime, backend: 'standard' },
    )!;

    expect(getDefaultLayoutBackendId()).toBe(LayoutBackendId.STANDARD);
    expect(defaultCalls).toEqual([LayoutBackendId.STANDARD]);

    ctx.destroy();
  });

  it('mixes standard, mason, yoga, numeric, and default nodes in one XML document', () => {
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
    const renderer = new NsXmlRenderer(kernel, { backend: 'standard' });
    expect(getDefaultLayoutBackendId()).toBe(LayoutBackendId.STANDARD);

    const mounted = renderer.mountXml(`
      <StackLayout id="std" backend="standard">
        <FlexboxLayout id="msn" backend="mason">
          <Label id="yga" backend="yoga" text="Yoga" />
        </FlexboxLayout>
        <Label id="def" text="Default" />
        <View id="cst" backend="27" />
      </StackLayout>
    `);
    renderer.mount(mounted.root);

    const stdEl = mounted.root.getViewById('std')!;
    const msnEl = mounted.root.getViewById('msn')!;
    const ygaEl = mounted.root.getViewById('yga')!;
    const defEl = mounted.root.getViewById('def')!;
    const cstEl = mounted.root.getViewById('cst')!;

    expect(created.get(stdEl.id)).toEqual({
      opcode: WidgetOpcode.VIEW,
      flags: LayoutBackendId.STANDARD,
    });
    expect(created.get(msnEl.id)).toEqual({
      opcode: WidgetOpcode.VIEW,
      flags: LayoutBackendId.MASON,
    });
    expect(created.get(ygaEl.id)).toEqual({
      opcode: WidgetOpcode.TEXT,
      flags: LayoutBackendId.YOGA,
    });
    expect(created.get(defEl.id)).toEqual({
      opcode: WidgetOpcode.TEXT,
      flags: LayoutBackendId.DEFAULT,
    });
    expect(created.get(cstEl.id)).toEqual({
      opcode: WidgetOpcode.VIEW,
      flags: 27,
    });

    mounted.destroy();
    kernel.destroy();
  });
});
