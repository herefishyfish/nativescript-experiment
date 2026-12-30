import { afterEach, describe, expect, it, vi } from 'vitest';
import {
  CommandFlag,
  CommandProducer,
  CommandRingBuffer,
  CommandRingReader,
  JsKernelBackend,
  Opcode,
  SubsystemKind,
  WidgetOpcode,
  WireRegistryError,
  assignDeterministicWireIds,
  createDynamicNode,
  createKernel,
  decodeSlabUtf8,
  defineNativeWidget,
  getActiveWireRegistry,
  getOpcodeSubsystem,
  getResolvedBackendId,
  listRegisteredWidgetSchemas,
  parseWireColorToArgb,
  resetWireRegistry,
  setDynamicPropBool,
  setDynamicPropColor,
  setDynamicPropF32,
  setDynamicPropI32,
  setDynamicPropJson,
  setDynamicPropStr,
  syncWireRegistry,
  toNodeId,
  u32ToF32,
  type DecodedCommand,
  type HostAdapter,
  type NodeId,
  type WireRegistryHandshake,
} from '../src/index.js';

describe('@ns-experiment/kernel Dynamic Wire Registry SDK', () => {
  afterEach(() => {
    resetWireRegistry();
    // Clean up any mocked Android global
    const g = globalThis as Record<string, unknown>;
    delete g['org'];
  });

  it('exports locked ABI opcodes CREATE_DYNAMIC (0x09) and WidgetOpcode.DYNAMIC (0xFF)', () => {
    expect(Opcode.CREATE_DYNAMIC).toBe(0x09);
    expect(WidgetOpcode.DYNAMIC).toBe(0xff);
    expect(getOpcodeSubsystem(Opcode.CREATE_DYNAMIC)).toBe(SubsystemKind.KERNEL);
    expect(getOpcodeSubsystem(WidgetOpcode.DYNAMIC)).toBe(SubsystemKind.WIDGET);
  });

  it('encodes & decodes 16-bit 1..65535 widgetTypeId & propId round-trip over the 16-byte SAB ring', () => {
    const ring = CommandRingBuffer.create({ capacity: 32, slabCapacity: 1024 });
    const producer = new CommandProducer(ring);
    const reader = CommandRingReader.attach(ring);

    const n1 = createDynamicNode(producer, toNodeId(10), 1, 0, 0);
    const n2 = createDynamicNode(producer, toNodeId(11), 65535, 15, 0xabcdef01);
    expect(n1).toBe(10);
    expect(n2).toBe(11);

    setDynamicPropI32(producer, n2, 1, -42, 7);
    setDynamicPropF32(producer, n2, 32768, 12.5);
    setDynamicPropBool(producer, n2, 40000, true);
    setDynamicPropBool(producer, n2, 40001, false);
    setDynamicPropColor(producer, n2, 50000, 0xff112233);
    setDynamicPropColor(producer, n2, 50001, '#445566');
    setDynamicPropStr(producer, n2, 65534, 'Hello Dynamic Wire 🚀');
    setDynamicPropJson(producer, n2, 65535, { badge: 99, active: true });

    const cmds: DecodedCommand[] = [];
    expect(reader.drain((c) => cmds.push(c))).toBe(10);

    // CREATE_DYNAMIC #1
    expect(cmds[0]).toMatchObject({
      opcode: Opcode.CREATE_DYNAMIC,
      flags: CommandFlag.NONE,
      propId: 1,
      nodeId: 10,
      arg0: 0,
      arg1: 0,
    });
    // CREATE_DYNAMIC #2 (max 16-bit widgetTypeId = 65535)
    expect(cmds[1]).toMatchObject({
      opcode: Opcode.CREATE_DYNAMIC,
      flags: CommandFlag.NONE,
      propId: 65535,
      nodeId: 11,
      arg0: 15,
      arg1: 0xabcdef01,
    });
    // i32 (-42)
    expect(cmds[2]).toMatchObject({
      opcode: WidgetOpcode.DYNAMIC,
      propId: 1,
      nodeId: 11,
      arg0: (-42) >>> 0,
      arg1: 7,
    });
    expect((cmds[2]!.arg0 | 0)).toBe(-42);
    // f32 (12.5)
    expect(cmds[3]?.opcode).toBe(WidgetOpcode.DYNAMIC);
    expect(cmds[3]?.propId).toBe(32768);
    expect(u32ToF32(cmds[3]!.arg0)).toBeCloseTo(12.5, 5);
    // bool true / false
    expect(cmds[4]).toMatchObject({ opcode: WidgetOpcode.DYNAMIC, propId: 40000, arg0: 1 });
    expect(cmds[5]).toMatchObject({ opcode: WidgetOpcode.DYNAMIC, propId: 40001, arg0: 0 });
    // color numeric & hex
    expect(cmds[6]).toMatchObject({
      opcode: WidgetOpcode.DYNAMIC,
      propId: 50000,
      arg0: 0xff112233,
    });
    expect(cmds[7]).toMatchObject({
      opcode: WidgetOpcode.DYNAMIC,
      propId: 50001,
      arg0: 0xff445566,
    });
    // zero-copy UTF-8 slab string (propId 65534)
    expect(cmds[8]?.opcode).toBe(WidgetOpcode.DYNAMIC);
    expect(cmds[8]?.propId).toBe(65534);
    expect(cmds[8]!.flags & CommandFlag.SLAB_PAYLOAD).toBe(CommandFlag.SLAB_PAYLOAD);
    expect(decodeSlabUtf8(cmds[8]!.slabBytes!)).toBe('Hello Dynamic Wire 🚀');
    // JSON slab payload (propId 65535)
    expect(cmds[9]?.opcode).toBe(WidgetOpcode.DYNAMIC);
    expect(cmds[9]?.propId).toBe(65535);
    expect(JSON.parse(decodeSlabUtf8(cmds[9]!.slabBytes!))).toEqual({ badge: 99, active: true });
  });

  it('rejects out-of-range widgetTypeId and propId values (0 or > 65535)', () => {
    const ring = CommandRingBuffer.create({ capacity: 8, slabCapacity: 64 });
    expect(() => createDynamicNode(ring, 1, 0)).toThrow(RangeError);
    expect(() => createDynamicNode(ring, 1, 65536)).toThrow(RangeError);
    expect(() => createDynamicNode(ring, 1, -5)).toThrow(RangeError);
    expect(() => setDynamicPropI32(ring, 1, 0, 10)).toThrow(RangeError);
    expect(() => setDynamicPropF32(ring, 1, 65536, 1.5)).toThrow(RangeError);
    expect(() => setDynamicPropStr(ring, 1, 0, 'x')).toThrow(RangeError);
    expect(() => setDynamicPropColor(ring, 1, 1, 'not-a-color')).toThrow(RangeError);

    expect(parseWireColorToArgb('#f0a')).toBe(0xffff00aa);
    expect(parseWireColorToArgb('#8f0a')).toBe(0x88ff00aa);
    expect(parseWireColorToArgb('#112233')).toBe(0xff112233);
    expect(parseWireColorToArgb('#80112233')).toBe(0x80112233);
  });

  it('assigns deterministic order-independent IDs breaking the 96-widget ceiling', () => {
    const orderA = assignDeterministicWireIds(
      {
        'zeta/Chart': { props: { title: 'str', series: 'json', animated: 'bool' } },
        'alpha/Badge': { props: { text: 'str', count: 'i32', backgroundColor: 'color' }, backend: 'dynamic' },
      },
      { standard: 1, dynamic: 15 },
    );

    const orderB = assignDeterministicWireIds(
      {
        'alpha/Badge': { props: { backgroundColor: 'color', text: 'str', count: 'i32' }, backend: 'dynamic' },
        'zeta/Chart': { props: { animated: 'bool', title: 'str', series: 'json' } },
      },
      { dynamic: 15, standard: 1 },
    );

    expect(orderA).toEqual(orderB);
    expect(orderA.version).toBe(1);
    expect(orderA.widgets['alpha/Badge']).toEqual({
      id: 1,
      backendId: 15,
      props: { backgroundColor: 1, count: 2, text: 3 },
    });
    expect(orderA.widgets['zeta/Chart']).toEqual({
      id: 2,
      props: { animated: 1, series: 2, title: 3 },
    });

    // Break the 96-widget static ceiling cleanly (500 widgets x 260 props on widget 500)
    const manyWidgets: Record<string, { props: string[] }> = {};
    for (let i = 0; i < 500; i++) {
      const name = `plugin/Widget_${String(i).padStart(4, '0')}`;
      manyWidgets[name] = { props: i === 499 ? Array.from({ length: 260 }, (_, p) => `p${String(p).padStart(3, '0')}`) : ['value'] };
    }
    const bigTable = assignDeterministicWireIds(manyWidgets);
    expect(Object.keys(bigTable.widgets)).toHaveLength(500);
    expect(bigTable.widgets['plugin/Widget_0499']?.id).toBe(500);
    expect(bigTable.widgets['plugin/Widget_0499']?.props['p259']).toBe(260);
  });

  it('resolves exact Kotlin NsAndroidRuntime.getWireRegistryJson() boot handshake and caches hot-path IDs', () => {
    const kotlinHandshakeJson = JSON.stringify({
      version: 1,
      backends: { standard: 1, dynamic: 15 },
      widgets: {
        'standard/Badge': {
          id: 42000,
          backendId: 15,
          props: {
            text: 1001,
            backgroundColor: 1002,
            textColor: 1003,
            cornerRadius: 1004,
            count: 1005,
            tapEnabled: 1006,
          },
        },
      },
    });

    const getWireRegistryJson = vi.fn(() => kotlinHandshakeJson);
    // Simulate Android globalThis.org.nativescript.experiment.NsAndroidRuntime
    (globalThis as Record<string, unknown>)['org'] = {
      nativescript: {
        experiment: {
          NsAndroidRuntime: {
            getInstanceOrNull: () => ({ getWireRegistryJson }),
          },
        },
      },
    };

    const Badge = defineNativeWidget('standard/Badge', {
      props: {
        text: 'str',
        backgroundColor: 'color',
        textColor: 'color',
        cornerRadius: 'f32',
        count: 'i32',
        tapEnabled: 'bool',
      },
      events: ['tap'] as const,
    });

    expect(listRegisteredWidgetSchemas().map((s) => s.qualifiedName)).toEqual(['standard/Badge']);
    // Lazy binding: native handshake not queried until first use
    expect(getWireRegistryJson).toHaveBeenCalledTimes(0);

    const ring = CommandRingBuffer.create({ capacity: 64, slabCapacity: 2048 });
    const producer = new CommandProducer(ring);
    const reader = CommandRingReader.attach(ring);

    const nodeId = Badge.create(producer);
    expect(getWireRegistryJson).toHaveBeenCalledTimes(1);
    expect(Badge.widgetTypeId).toBe(42000);
    expect(Badge.backendId).toBe(15);
    expect(Badge.propIds).toEqual({
      text: 1001,
      backgroundColor: 1002,
      textColor: 1003,
      cornerRadius: 1004,
      count: 1005,
      tapEnabled: 1006,
    });
    expect(getResolvedBackendId('standard')).toBe(1);
    expect(getResolvedBackendId('dynamic')).toBe(15);
    expect(getResolvedBackendId('mason')).toBeUndefined();

    // Hot-path mutations must not re-invoke getWireRegistryJson()
    for (let i = 0; i < 10; i++) {
      Badge.set(producer, nodeId, 'count', i);
    }
    Badge.setProps(producer, nodeId, {
      text: '99+',
      backgroundColor: '#E53935',
      cornerRadius: 12.5,
      tapEnabled: true,
    });
    expect(getWireRegistryJson).toHaveBeenCalledTimes(1);

    const drained: DecodedCommand[] = [];
    expect(reader.drain((c) => drained.push(c))).toBe(15);

    expect(drained[0]).toMatchObject({
      opcode: Opcode.CREATE_DYNAMIC,
      propId: 42000,
      nodeId,
      arg0: 15,
      arg1: 0,
    });
    expect(drained[10]).toMatchObject({
      opcode: WidgetOpcode.DYNAMIC,
      propId: 1005,
      nodeId,
      arg0: 9,
    });
    expect(drained[11]?.propId).toBe(1001);
    expect(decodeSlabUtf8(drained[11]!.slabBytes!)).toBe('99+');
    expect(drained[12]).toMatchObject({
      opcode: WidgetOpcode.DYNAMIC,
      propId: 1002,
      arg0: 0xffe53935,
    });
    expect(drained[13]?.propId).toBe(1004);
    expect(u32ToF32(drained[13]!.arg0)).toBeCloseTo(12.5, 5);
    expect(drained[14]).toMatchObject({
      opcode: WidgetOpcode.DYNAMIC,
      propId: 1006,
      arg0: 1,
    });
  });

  it('throws clear, actionable OTA/AAR version-skew diagnostics on missing widgets or props', () => {
    const handshake: WireRegistryHandshake = {
      version: 1,
      backends: { standard: 1, dynamic: 15 },
      widgets: {
        'standard/Badge': {
          id: 1,
          backendId: 15,
          props: { text: 1, count: 2 },
        },
      },
    };
    syncWireRegistry(handshake);
    expect(getActiveWireRegistry()).toEqual(handshake);

    const MissingWidget = defineNativeWidget('lottie/AnimationView', {
      props: { src: 'str', loop: 'bool' },
    });

    const ring = CommandRingBuffer.create({ capacity: 16, slabCapacity: 256 });
    const producer = new CommandProducer(ring);

    expect(() => MissingWidget.create(producer, 1)).toThrowError(WireRegistryError);
    try {
      MissingWidget.create(producer, 1);
    } catch (err) {
      expect(err).toBeInstanceOf(WireRegistryError);
      const wre = err as WireRegistryError;
      expect(wre.widgetName).toBe('lottie/AnimationView');
      expect(wre.message).toContain('lottie/AnimationView');
      expect(wre.message).toContain('standard/Badge');
    }

    const SkewedBadge = defineNativeWidget('standard/Badge', {
      props: { text: 'str', glowRadius: 'f32' },
    });

    try {
      SkewedBadge.resolve();
      expect.unreachable('Expected SkewedBadge.resolve() to throw WireRegistryError');
    } catch (err) {
      expect(err).toBeInstanceOf(WireRegistryError);
      const wre = err as WireRegistryError;
      expect(wre.widgetName).toBe('standard/Badge');
      expect(wre.propName).toBe('glowRadius');
      expect(wre.message).toContain('standard/Badge');
      expect(wre.message).toContain('glowRadius');
      expect(wre.message).toContain('count, text');
    }

    // Runtime unknown prop guard on a valid widget
    const ValidBadge = defineNativeWidget('standard/Badge', {
      props: { text: 'str', count: 'i32' },
    });
    const id = ValidBadge.create(producer);
    expect(() =>
      // eslint-disable-next-line @typescript-eslint/no-explicit-any
      (ValidBadge.set as any)(producer, id, 'nonExistentProp', 123),
    ).toThrowError(/nonExistentProp.*standard\/Badge|standard\/Badge.*nonExistentProp/);
  });

  it('auto-binds deterministically in headless mode and re-binds after resetWireRegistry + syncWireRegistry', () => {
    const Pill = defineNativeWidget('ui/Pill', {
      props: { label: 'str', elevation: 'f32' },
    });

    const ring = CommandRingBuffer.create({ capacity: 16, slabCapacity: 256 });
    const producer = new CommandProducer(ring);

    // Headless deterministic bind
    expect(Pill.widgetTypeId).toBe(1);
    expect(Pill.propIds).toEqual({ elevation: 1, label: 2 });
    expect(getResolvedBackendId('standard')).toBe(1);

    // Reset and sync an explicit native handshake with high 16-bit IDs
    resetWireRegistry({ keepSchemas: true });
    syncWireRegistry({
      version: 1,
      backends: { dynamic: 15 },
      widgets: {
        'ui/Pill': {
          id: 54321,
          backendId: 15,
          props: { label: 60001, elevation: 60002 },
        },
      },
    });

    // Cached handle transparently rebinds on epoch bump
    expect(Pill.widgetTypeId).toBe(54321);
    expect(Pill.backendId).toBe(15);
    expect(Pill.propIds).toEqual({ label: 60001, elevation: 60002 });

    const id = Pill.create(producer, 77);
    expect(id).toBe(77);
  });

  it('executes CREATE_DYNAMIC and WIDGET_DYNAMIC end-to-end through Kernel / JsKernelBackend', () => {
    const dynamicCreated: Array<{
      nodeId: NodeId;
      widgetTypeId: number;
      backendId: number;
      createFlags: number;
    }> = [];
    const fallbackCreated: Array<{ nodeId: NodeId; widgetOpcode: number; flags: number }> = [];
    const dynamicProps: Array<{
      nodeId: NodeId;
      propId: number;
      arg0: number;
      text?: string;
    }> = [];

    const hostWithDynamic: HostAdapter = {
      createView: (nodeId, widgetOpcode, flags) =>
        fallbackCreated.push({ nodeId, widgetOpcode, flags }),
      createDynamicView: (nodeId, widgetTypeId, backendId, createFlags) =>
        dynamicCreated.push({ nodeId, widgetTypeId, backendId, createFlags }),
      destroyView: vi.fn(),
      attachChild: vi.fn(),
      detachChild: vi.fn(),
      applyFrame: vi.fn(),
      dispatchOp: vi.fn(),
    };

    syncWireRegistry({
      version: 1,
      backends: { standard: 1, dynamic: 15 },
      widgets: {
        'standard/Badge': {
          id: 50000,
          backendId: 15,
          props: { text: 61000, count: 61001 },
        },
      },
    });

    const Badge = defineNativeWidget('standard/Badge', {
      props: { text: 'str', count: 'i32' },
    });

    const kernel = createKernel({
      host: hostWithDynamic,
      widgets: new Map([
        [
          WidgetOpcode.DYNAMIC,
          (nodeId, propId, arg0, _arg1, slabBytes) => {
            dynamicProps.push({
              nodeId,
              propId,
              arg0,
              ...(slabBytes ? { text: decodeSlabUtf8(slabBytes) } : {}),
            });
          },
        ],
      ]),
    });

    const backend = kernel.backend as JsKernelBackend;
    const badgeId = Badge.create(kernel, undefined, undefined, 0x0042);
    Badge.set(kernel, badgeId, 'text', 'LIVE');
    Badge.set(kernel, badgeId, 'count', 7);

    expect(kernel.flush()).toBe(3);
    expect(backend.hasNode(badgeId)).toBe(true);
    expect(backend.getWidgetOpcode(badgeId)).toBe(WidgetOpcode.DYNAMIC);
    expect(backend.getWidgetTypeId(badgeId)).toBe(50000);
    expect(dynamicCreated).toEqual([
      { nodeId: badgeId, widgetTypeId: 50000, backendId: 15, createFlags: 0x0042 },
    ]);
    expect(fallbackCreated).toHaveLength(0);
    expect(dynamicProps).toEqual([
      { nodeId: badgeId, propId: 61000, arg0: 0, text: 'LIVE' },
      { nodeId: badgeId, propId: 61001, arg0: 7 },
    ]);

    // Verify fallback createView when HostAdapter omits createDynamicView
    const hostFallbackOnly: HostAdapter = {
      createView: (nodeId, widgetOpcode, flags) =>
        fallbackCreated.push({ nodeId, widgetOpcode, flags }),
      destroyView: vi.fn(),
      attachChild: vi.fn(),
      detachChild: vi.fn(),
      applyFrame: vi.fn(),
      dispatchOp: vi.fn(),
    };
    kernel.setHostAdapter(hostFallbackOnly);
    const badge2 = createDynamicNode(kernel, kernel.allocateNodeId(), 0xbeef, 0x000f, 0);
    expect(kernel.flush()).toBe(1);
    expect(fallbackCreated).toEqual([
      { nodeId: badge2, widgetOpcode: WidgetOpcode.DYNAMIC, flags: 0xbeef000f },
    ]);

    kernel.destroy();
  });

  it('rejects malformed WireRegistryHandshake payloads cleanly', () => {
    expect(() => syncWireRegistry('{bad json')).toThrowError(WireRegistryError);
    expect(() =>
      // eslint-disable-next-line @typescript-eslint/no-explicit-any
      syncWireRegistry({ version: 2, backends: {}, widgets: {} } as any),
    ).toThrowError(WireRegistryError);
    expect(() =>
      syncWireRegistry({
        version: 1,
        backends: {},
        widgets: { 'bad/Zero': { id: 0, props: {} } },
      }),
    ).toThrowError(WireRegistryError);
    expect(() =>
      syncWireRegistry({
        version: 1,
        backends: {},
        widgets: { 'bad/OverflowProp': { id: 1, props: { x: 70000 } } },
      }),
    ).toThrowError(WireRegistryError);
  });

  it('strictly rejects malformed hex color strings in parseWireColorToArgb()', () => {
    expect(parseWireColorToArgb('#f0a')).toBe(0xffff00aa);
    expect(parseWireColorToArgb('#8f0a')).toBe(0x88ff00aa);
    expect(parseWireColorToArgb('#10b981')).toBe(0xff10b981);
    expect(parseWireColorToArgb('#8010b981')).toBe(0x8010b981);
    expect(() => parseWireColorToArgb('#12zzzz')).toThrowError(RangeError);
    expect(() => parseWireColorToArgb('12zzzz')).toThrowError(RangeError);
    expect(() => parseWireColorToArgb('#12g')).toThrowError(RangeError);
    expect(() => parseWireColorToArgb('#123g')).toThrowError(RangeError);
    expect(() => parseWireColorToArgb('#123456zz')).toThrowError(RangeError);
    expect(() => parseWireColorToArgb('')).toThrowError(RangeError);
  });

  it('clamps CSS Color 4 alpha values > 1 and < 0 in parseWireColorToArgb()', () => {
    expect(parseWireColorToArgb('transparent')).toBe(0x00000000);
    expect(parseWireColorToArgb('rgb(255, 128, 0)')).toBe(0xffff8000);
    expect(parseWireColorToArgb('rgba(255, 0, 128, 0.5)')).toBe(0x80ff0080);
    expect(parseWireColorToArgb('rgba(255, 0, 0, 1)')).toBe(0xffff0000);
    expect(parseWireColorToArgb('rgba(255, 0, 0, 1.5)')).toBe(0xffff0000);
    expect(parseWireColorToArgb('rgba(255, 0, 0, 2)')).toBe(0xffff0000);
    expect(parseWireColorToArgb('rgba(255, 0, 0, 255)')).toBe(0xffff0000);
    expect(parseWireColorToArgb('rgba(255, 0, 0, -0.5)')).toBe(0x00ff0000);
    expect(parseWireColorToArgb('rgb(255 0 128 / 50%)')).toBe(0x80ff0080);
    expect(parseWireColorToArgb('rgb(255 0 0 / 150%)')).toBe(0xffff0000);
    expect(parseWireColorToArgb('rgb(255 0 0 / -10%)')).toBe(0x00ff0000);
  });
});
