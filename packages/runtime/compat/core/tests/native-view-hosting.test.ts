import { afterEach, describe, expect, it } from 'vitest';
import { createKernel, Opcode, type HostAdapter } from '@ns-experiment/kernel';
import { View, installNativeViewBridge, type CompatNativeViewBridge } from '../src/index.js';

interface FakeNativeView {
  readonly kind: string;
}

function setup() {
  const log: string[] = [];
  const parked = new Map<number, unknown>();
  let nextHandle = 1;
  const context = { kind: 'android.content.Context' };
  const bridge: CompatNativeViewBridge = {
    platform: 'android',
    context,
    registerNativeView(nativeView) {
      const handle = nextHandle++;
      parked.set(handle, nativeView);
      return handle;
    },
  };
  const host: HostAdapter = {
    createView(nodeId) {
      log.push(`create:${nodeId}`);
    },
    destroyView(nodeId) {
      log.push(`destroy:${nodeId}`);
    },
    attachChild() {},
    detachChild() {},
    dispatchOp(opcode, nodeId, _propId, arg0) {
      if (opcode === Opcode.HOST_ADOPT_VIEW) {
        const view = parked.get(arg0) as FakeNativeView | undefined;
        log.push(`adopt:${nodeId}:${view?.kind ?? 'release'}`);
      }
    },
  };
  const kernel = createKernel({ host });
  installNativeViewBridge(bridge);
  return { kernel, log, context };
}

afterEach(() => {
  installNativeViewBridge(null);
});

describe('legacy createNativeView() hosting', () => {
  it('hosts a view the plugin keeps in a private #field, ordered after its create command', () => {
    const { kernel, log, context } = setup();

    class PrivateFieldPlugin extends View {
      #native: FakeNativeView | undefined;
      seenContext: unknown;

      override createNativeView(): unknown {
        this.seenContext = this._context;
        this.#native = { kind: 'MapView' };
        return this.#native;
      }

      get map(): FakeNativeView | undefined {
        return this.#native;
      }
    }

    const view = new PrivateFieldPlugin();
    view.mount(kernel);

    // Nothing reaches the platform before the batch is flushed.
    expect(log).toEqual([]);
    kernel.flush();

    expect(log).toEqual([`create:${view.nodeId}`, `adopt:${view.nodeId}:MapView`]);
    expect(view.seenContext).toBe(context);
    expect(view.nativeViewProtected).toBe(view.map);
    expect(view.android).toBe(view.map);
    expect(view.ios).toBeUndefined();
  });

  it('hosts once when the plugin assigns this.nativeView inside createNativeView and returns it', () => {
    const { kernel, log } = setup();

    class AssigningPlugin extends View {
      override createNativeView(): unknown {
        const native = { kind: 'Chart' };
        this.nativeView = native;
        return native;
      }
    }

    const view = new AssigningPlugin();
    view.mount(kernel);
    kernel.flush();

    expect(log.filter((entry) => entry.startsWith('adopt:'))).toEqual([`adopt:${view.nodeId}:Chart`]);
  });

  it('keeps a view assigned in createNativeView even when the plugin returns nothing', () => {
    const { kernel, log } = setup();

    class NoReturnPlugin extends View {
      override createNativeView(): unknown {
        this.nativeView = { kind: 'Camera' };
        return undefined;
      }
    }

    const view = new NoReturnPlugin();
    view.mount(kernel);
    kernel.flush();

    expect((view.nativeView as FakeNativeView).kind).toBe('Camera');
    expect(log).toContain(`adopt:${view.nodeId}:Camera`);
  });

  it('re-hosts when the plugin swaps its native view after mount', () => {
    const { kernel, log } = setup();

    class SwappingPlugin extends View {
      override createNativeView(): unknown {
        return { kind: 'First' };
      }
    }

    const view = new SwappingPlugin();
    view.mount(kernel);
    view.setNativeView({ kind: 'Second' });
    kernel.flush();

    expect(log.filter((entry) => entry.startsWith('adopt:'))).toEqual([
      `adopt:${view.nodeId}:First`,
      `adopt:${view.nodeId}:Second`,
    ]);
  });

  it('keeps the ring order when a destroyed node id is reused before the flush', () => {
    const { kernel, log } = setup();

    class Plugin extends View {
      constructor(private readonly kind: string) {
        super();
      }
      override createNativeView(): unknown {
        return { kind: this.kind };
      }
    }

    const first = new Plugin('A');
    first.mount(kernel);
    kernel.flush();
    const firstId = first.nodeId;
    first.unmount();

    const second = new Plugin('B');
    second.mount(kernel);
    kernel.flush();

    const tail = log.slice(log.indexOf(`destroy:${firstId}`));
    expect(tail).toEqual([`destroy:${firstId}`, `create:${second.nodeId}`, `adopt:${second.nodeId}:B`]);
  });

  it('sends no adopt commands without a bridge (headless) and keeps the placeholder', () => {
    const { kernel, log } = setup();
    installNativeViewBridge(null);

    const view = new View();
    view.mount(kernel);
    kernel.flush();

    expect(log.some((entry) => entry.startsWith('adopt:'))).toBe(false);
    expect((view.nativeView as { nodeId: number }).nodeId).toBe(view.nodeId);
    expect(view._context).toBeUndefined();
  });

  it('never hosts the base placeholder even with a bridge installed', () => {
    const { kernel, log } = setup();

    const view = new View();
    view.mount(kernel);
    kernel.flush();

    expect(log.some((entry) => entry.startsWith('adopt:'))).toBe(false);
  });
});
