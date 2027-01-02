import { afterEach, describe, expect, it } from 'vitest';
import {
  CommandRingReader,
  LayoutBackendId,
  Opcode,
  WidgetOpcode,
  createDefaultLayoutEngine,
  createKernel,
  decodeCreateNodeBackendId,
  decodeCreateNodeSubtype,
  encodeCreateNodeFlags,
  getDefaultLayoutBackendId,
  registerDefaultLayoutEngineFactory,
  resolveLayoutBackendId,
  setDefaultLayoutBackend,
  type DecodedCommand,
  type HostAdapter,
} from '../src/index.js';

describe('@ns-experiment/kernel backend selection & CREATE_NODE flags', () => {
  afterEach(() => {
    setDefaultLayoutBackend(LayoutBackendId.DEFAULT);
    registerDefaultLayoutEngineFactory(null);
    delete (globalThis as Record<string, unknown>)['org'];
    delete (globalThis as Record<string, unknown>)['com'];
  });

  it('resolves named and numeric LayoutBackendSpec values cleanly', () => {
    expect(LayoutBackendId.DEFAULT).toBe(0);
    expect(LayoutBackendId.STANDARD).toBe(1);
    expect(LayoutBackendId.MASON).toBe(2);
    expect(LayoutBackendId.YOGA).toBe(3);

    expect(resolveLayoutBackendId(undefined)).toBe(0);
    expect(resolveLayoutBackendId(null)).toBe(0);
    expect(resolveLayoutBackendId('')).toBe(0);
    expect(resolveLayoutBackendId('default')).toBe(0);
    expect(resolveLayoutBackendId('standard')).toBe(1);
    expect(resolveLayoutBackendId('STANDARD')).toBe(1);
    expect(resolveLayoutBackendId('legacy')).toBe(1);
    expect(resolveLayoutBackendId('compat')).toBe(1);
    expect(resolveLayoutBackendId('mason')).toBe(2);
    expect(resolveLayoutBackendId('MasonKit')).toBe(2);
    expect(resolveLayoutBackendId('yoga')).toBe(3);
    expect(resolveLayoutBackendId(16)).toBe(16);
    expect(resolveLayoutBackendId('24')).toBe(24);
    expect(resolveLayoutBackendId(255)).toBe(255);
    expect(resolveLayoutBackendId(-1)).toBe(0);
    expect(resolveLayoutBackendId(256)).toBe(0);
    expect(resolveLayoutBackendId('unknown-engine')).toBe(0);
  });

  it('packs and unpacks backendId + subtype in encodeCreateNodeFlags()', () => {
    const standardOnly = encodeCreateNodeFlags('standard');
    expect(standardOnly).toBe(1);
    expect(decodeCreateNodeBackendId(standardOnly)).toBe(LayoutBackendId.STANDARD);
    expect(decodeCreateNodeSubtype(standardOnly)).toBe(0);

    const masonWithSubtype = encodeCreateNodeFlags(LayoutBackendId.MASON, 0x05);
    expect(decodeCreateNodeBackendId(masonWithSubtype)).toBe(LayoutBackendId.MASON);
    expect(decodeCreateNodeSubtype(masonWithSubtype)).toBe(0x05);
    expect(masonWithSubtype).toBe((0x05 << 8) | 2);

    const custom = encodeCreateNodeFlags(42, 0x1234);
    expect(decodeCreateNodeBackendId(custom)).toBe(42);
    expect(decodeCreateNodeSubtype(custom)).toBe(0x1234);
  });

  it('stores JS default backend and invokes NsAndroidRuntime.setDefaultBackend when available', () => {
    expect(getDefaultLayoutBackendId()).toBe(LayoutBackendId.DEFAULT);

    // Headless (no Android runtime)
    expect(setDefaultLayoutBackend('standard')).toBe(LayoutBackendId.STANDARD);
    expect(getDefaultLayoutBackendId()).toBe(LayoutBackendId.STANDARD);

    // Explicit androidRuntime bridge
    const explicitCalls: number[] = [];
    expect(
      setDefaultLayoutBackend('mason', {
        setDefaultBackend(id: number) {
          explicitCalls.push(id);
        },
      }),
    ).toBe(LayoutBackendId.MASON);
    expect(getDefaultLayoutBackendId()).toBe(LayoutBackendId.MASON);
    expect(explicitCalls).toEqual([LayoutBackendId.MASON]);

    // Global NsAndroidRuntime.getInstance(ctx)
    const globalCalls: number[] = [];
    const fakeCtx = { app: true };
    (globalThis as Record<string, unknown>)['com'] = {
      tns: { NativeScriptApplication: { getInstance: () => fakeCtx } },
    };
    (globalThis as Record<string, unknown>)['org'] = {
      nativescript: {
        experiment: {
          NsAndroidRuntime: {
            getInstance: (ctx: unknown) => {
              expect(ctx).toBe(fakeCtx);
              return {
                setDefaultBackend(id: number) {
                  globalCalls.push(id);
                },
              };
            },
          },
        },
      },
    };

    expect(setDefaultLayoutBackend('yoga')).toBe(LayoutBackendId.YOGA);
    expect(globalCalls).toEqual([LayoutBackendId.YOGA]);
  });

  it('keeps createNode(opcode, flags = 0) backward compatible and forwards per-node backend flags through SAB ring', () => {
    const seenCreates: Array<{ nodeId: number; opcode: number; flags: number }> = [];
    const host: HostAdapter = {
      createView(nodeId, widgetOpcode, flags) {
        seenCreates.push({ nodeId, opcode: widgetOpcode, flags });
      },
      destroyView() {},
      attachChild() {},
      detachChild() {},
      applyFrame() {},
      dispatchOp() {},
    };

    const kernel = createKernel({ host });
    const nDefault = kernel.createNode(WidgetOpcode.VIEW);
    const nStandard = kernel.createNode(WidgetOpcode.VIEW, encodeCreateNodeFlags('standard'));
    const nMason = kernel.createNode(WidgetOpcode.TEXT, encodeCreateNodeFlags('mason'));

    // Peek raw SAB ring slots before flush via a second ring inspection on a fresh kernel
    const rawKernel = createKernel();
    rawKernel.createNode(WidgetOpcode.VIEW);
    rawKernel.createNode(WidgetOpcode.VIEW, encodeCreateNodeFlags('standard'));
    rawKernel.createNode(WidgetOpcode.TEXT, encodeCreateNodeFlags('mason'));
    const cmds: DecodedCommand[] = [];
    CommandRingReader.attach(rawKernel.ring).drain((c) => cmds.push(c));
    expect(cmds.map((c) => [c.opcode, c.arg0, c.arg1])).toEqual([
      [Opcode.CREATE_NODE, WidgetOpcode.VIEW, 0],
      [Opcode.CREATE_NODE, WidgetOpcode.VIEW, LayoutBackendId.STANDARD],
      [Opcode.CREATE_NODE, WidgetOpcode.TEXT, LayoutBackendId.MASON],
    ]);

    kernel.flush();
    expect(seenCreates).toEqual([
      { nodeId: nDefault, opcode: WidgetOpcode.VIEW, flags: 0 },
      { nodeId: nStandard, opcode: WidgetOpcode.VIEW, flags: LayoutBackendId.STANDARD },
      { nodeId: nMason, opcode: WidgetOpcode.TEXT, flags: LayoutBackendId.MASON },
    ]);

    rawKernel.destroy();
    kernel.destroy();
  });

  it('provides a zero-dependency default headless layout engine via DIP', () => {
    const layout = createDefaultLayoutEngine();
    const kernel = createKernel({ layout });
    const root = kernel.createNode(WidgetOpcode.VIEW);
    const child = kernel.createNode(WidgetOpcode.TEXT);
    kernel.setStyleF32(root, 10, 400);
    kernel.setStyleF32(root, 11, 800);
    kernel.setStyleEdgesF32(root, 31, 10, 15);
    kernel.setStyleF32(child, 11, 40);
    kernel.appendChild(root, child);
    kernel.setRoot(root);
    kernel.computeLayout(root, 400, 800);
    kernel.flush();

    expect(kernel.getBoundingClientRect(child)).toEqual({ x: 10, y: 10, width: 380, height: 40 });
    kernel.destroy();
  });
});
