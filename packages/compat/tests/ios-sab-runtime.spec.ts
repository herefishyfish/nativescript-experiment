import { afterEach, describe, expect, it } from 'vitest';
import {
  CommandRingReader,
  Opcode,
  WidgetOpcode,
  createDynamicNode,
  decodeSlabUtf8,
  defineNativeWidget,
  getActiveWireRegistry,
  resetWireRegistry,
  u32ToF32,
  type CommandRingBuffer,
  type DecodedCommand,
} from '@ns-experiment/kernel';
import {
  BACKEND_STANDARD,
  Button,
  DatePicker,
  Image,
  Label,
  ListPicker,
  StackLayout,
  StandardKernelOpcode,
  StandardSabOpcode,
  StandardSabRing,
  StandardWidgetProp,
  TimePicker,
  View,
  createAndroidNativeViewBridge,
  createIosNativeViewBridge,
  createIosStandardSabSession,
  flushIosStandardSab,
  getActiveIosStandardSabSession,
  getIosStandardRuntime,
  installIosStandardSabSession,
  installNativeViewBridge,
  installStandardSabSession,
  isIosStandardSabActive,
  mountAndroidStandardRoot,
  mountIosStandardRoot,
  packStandardNodeFlags,
  StandardSabSession,
  type AndroidHostedViewRuntime,
  type CompatRect,
  type IosStandardRuntimeBridge,
} from '../src/index.js';

interface RecordedCmd extends DecodedCommand {
  readonly text?: string;
}

const IOS_WIRE_MANIFEST = {
  version: 1 as const,
  backends: { standard: 1 },
  widgets: {
    'standard/ListPicker': {
      id: 1,
      backendId: 1,
      props: {
        itemsJson: 1,
        selectedIndex: 2,
        color: 3,
        wrapSelectorWheel: 4,
        enabled: 5,
      },
    },
    'standard/DatePicker': {
      id: 2,
      backendId: 1,
      props: {
        year: 1,
        month: 2,
        day: 3,
        minDateMs: 4,
        maxDateMs: 5,
        enabled: 6,
      },
    },
    'standard/TimePicker': {
      id: 3,
      backendId: 1,
      props: {
        hour: 1,
        minute: 2,
        minHour: 3,
        minMinute: 4,
        maxHour: 5,
        maxMinute: 6,
        minuteInterval: 7,
        is24HourView: 8,
        enabled: 9,
      },
    },
    'ns/CollectionView': {
      id: 4,
      backendId: 1,
      props: {
        templatesJson: 1,
        itemsJson: 2,
      },
    },
    'ns/ImageCacheIt': {
      id: 5,
      backendId: 1,
      props: {
        src: 1,
        stretch: 2,
      },
    },
  },
};

function createMockIosHarness(opts?: { withManifest?: boolean }) {
  const ring = StandardSabRing.create({
    capacity: 1024,
    slabCapacity: 16 * 1024,
  });
  const reader = CommandRingReader.attach(ring.buffer as SharedArrayBuffer);

  const commands: RecordedCmd[] = [];
  let flushCount = 0;
  let rootNodeId = 0;
  let attachedVc: unknown = null;
  let nextHostedHandle = 1;
  const hostedViews = new Map<number, unknown>();
  const releasedHandles: number[] = [];
  const nativeViews = new Map<number, { nodeId: number; kind: string }>();
  const getNativeViewCalls: number[] = [];
  const rects = new Map<number, CompatRect>();
  let defaultBackend = BACKEND_STANDARD;
  let uiListener: {
    onNodeEvent?: (nodeId: number, eventName: string) => void;
    onNodeValueEvent?: (nodeId: number, eventName: string, value: string) => void;
  } | null = null;
  let viewportListener: unknown = null;
  const logTags: string[] = [];

  const runtime: IosStandardRuntimeBridge = {
    installNapiBindings: () => true,
    attachRootContainer(vc: unknown) {
      attachedVc = vc;
      return { kind: 'MockUIViewControllerContainer' };
    },
    setRootNodeId(nodeId: number) {
      rootNodeId = nodeId;
    },
    getNativeView(nodeId: number) {
      getNativeViewCalls.push(nodeId);
      let existing = nativeViews.get(nodeId);
      if (!existing) {
        existing = { nodeId, kind: `UIView#${nodeId}` };
        nativeViews.set(nodeId, existing);
      }
      return existing;
    },
    registerHostedView(view: unknown) {
      const h = nextHostedHandle++;
      hostedViews.set(h, view);
      return h;
    },
    releaseHostedView(handle: number) {
      releasedHandles.push(handle);
      hostedViews.delete(handle);
    },
    wireManifestJson() {
      return opts?.withManifest === false ? '' : JSON.stringify(IOS_WIRE_MANIFEST);
    },
    getScale: () => 3,
    getViewportWidthPt: () => 393,
    getViewportHeightPt: () => 852,
    setUiEventListener(listener: unknown) {
      uiListener = listener as typeof uiListener;
    },
    setViewportListener(listener: unknown) {
      viewportListener = listener;
    },
    setDefaultBackend(id: number) {
      defaultBackend = id;
    },
    getRegisteredBackendNames: () => ['standard'],
    verifyRenderedTree: () => rootNodeId !== 0,
    snapshotStateJson: () => JSON.stringify({ rootNodeId, defaultBackend }),
    emitVerificationLog(tag?: string) {
      logTags.push(tag ?? 'default');
    },
    hasBackend: (id: number) => id === BACKEND_STANDARD,
  };

  const session = createIosStandardSabSession(runtime, {
    ring,
    transport: {
      flush() {
        flushCount++;
        return reader.drain((cmd) => {
          const text = cmd.slabBytes ? decodeSlabUtf8(cmd.slabBytes) : undefined;
          commands.push(text !== undefined ? { ...cmd, text } : { ...cmd });
        });
      },
      getRect(nodeId: number) {
        return rects.get(nodeId) ?? null;
      },
    },
  });

  if (!session) {
    throw new Error('Expected mock iOS SAB session to be created');
  }

  return {
    ring,
    session,
    runtime,
    commands,
    hostedViews,
    releasedHandles,
    getNativeViewCalls,
    rects,
    logTags,
    get attachedVc() {
      return attachedVc;
    },
    get rootNodeId() {
      return rootNodeId;
    },
    get flushCount() {
      return flushCount;
    },
    get uiListener() {
      return uiListener;
    },
    get viewportListener() {
      return viewportListener;
    },
    clearCommands() {
      commands.length = 0;
    },
  };
}

afterEach(() => {
  installIosStandardSabSession(null);
  installStandardSabSession(null);
  installNativeViewBridge(null);
  resetWireRegistry();
  const g = globalThis as Record<string, unknown>;
  delete g['NsIosRuntime'];
  delete g['NsIosUiEventListener'];
  delete g['__nsExperimentNativeKernel'];
});

describe('iOS Standard SAB bridge (`sab-ios.ts`)', () => {
  it('resolves globalThis.NsIosRuntime.shared for both method and getter bridging', () => {
    const h = createMockIosHarness();
    const g = globalThis as Record<string, unknown>;

    g['NsIosRuntime'] = { shared: () => h.runtime };
    expect(getIosStandardRuntime()).toBe(h.runtime);

    g['NsIosRuntime'] = { shared: h.runtime };
    expect(getIosStandardRuntime()).toBe(h.runtime);
  });

  it('mounts a tree in 1 flush with exact wire opcodes and lazy view.ios materialization', () => {
    const h = createMockIosHarness();
    const mockVc = { kind: 'UIViewController' };

    const root = new StackLayout();
    const lbl = new Label();
    lbl.text = 'Hello iOS 🚀';
    lbl.fontSize = 18;
    const btn = new Button();
    btn.text = 'Tap Me';
    const img = new Image();
    img.src = 'res://logo';

    root.addChild(lbl);
    root.addChild(btn);
    root.addChild(img);

    expect(isIosStandardSabActive()).toBe(true);
    expect(getActiveIosStandardSabSession()).toBe(h.session);

    const ret = mountIosStandardRoot(root, h.runtime, { viewController: mockVc });
    expect(ret).toBeUndefined();
    expect(h.attachedVc).toBe(mockVc);
    expect(h.rootNodeId).toBe(root._sabNodeId);
    expect(h.flushCount).toBe(1);
    expect(h.getNativeViewCalls).toEqual([]);
    expect(root.isLoaded).toBe(true);
    expect(lbl.isLoaded).toBe(true);

    const creates = h.commands.filter((c) => c.opcode === StandardKernelOpcode.CREATE_NODE);
    const byNode = new Map(creates.map((c) => [c.nodeId, { op: c.arg0, flags: c.arg1 }]));
    expect(byNode.get(root._sabNodeId)).toEqual({
      op: StandardSabOpcode.STACK_LAYOUT,
      flags: packStandardNodeFlags(0, BACKEND_STANDARD),
    });
    expect(byNode.get(lbl._sabNodeId)).toEqual({
      op: StandardSabOpcode.LABEL,
      flags: packStandardNodeFlags(0, BACKEND_STANDARD),
    });
    expect(byNode.get(btn._sabNodeId)).toEqual({
      op: StandardSabOpcode.BUTTON,
      flags: packStandardNodeFlags(0, BACKEND_STANDARD),
    });
    expect(byNode.get(img._sabNodeId)).toEqual({
      op: StandardSabOpcode.IMAGE,
      flags: packStandardNodeFlags(0, BACKEND_STANDARD),
    });

    const lblFont = h.commands.find(
      (c) => c.nodeId === lbl._sabNodeId && c.propId === StandardWidgetProp.FONT_SIZE,
    );
    expect(u32ToF32(lblFont!.arg0)).toBeCloseTo(18, 4);
    expect(
      h.commands.find((c) => c.nodeId === lbl._sabNodeId && c.propId === StandardWidgetProp.TEXT)
        ?.text,
    ).toBe('Hello iOS 🚀');

    // On iOS, view.android MUST stay undefined while view.ios lazily materializes UIView!
    expect(lbl.android).toBeUndefined();
    expect(h.getNativeViewCalls).toEqual([]);

    lbl.text = 'Updated on iOS';
    expect(h.session.pendingCommands).toBe(1);

    const iosView = lbl.ios;
    expect(iosView).toEqual({ nodeId: lbl._sabNodeId, kind: `UIView#${lbl._sabNodeId}` });
    expect(h.flushCount).toBe(2);
    expect(h.session.pendingCommands).toBe(0);
    expect(h.getNativeViewCalls).toEqual([lbl._sabNodeId]);
    expect(lbl.nativeView).toBe(iosView);
    expect(lbl.android).toBeUndefined();
  });

  it('hosts custom createNativeView() UIViews via HOST_ADOPT_VIEW (0x66) and releases retired handles after flush', () => {
    const h = createMockIosHarness();

    class CustomMapKitView extends View {
      seenContext: unknown;
      override createNativeView(): unknown {
        this.seenContext = this._context;
        return { kind: 'MKMapView#1' };
      }
    }

    const bridge = createIosNativeViewBridge(h.runtime, { kind: 'MockVC' });
    expect(bridge.platform).toBe('ios');
    const directHandle = bridge.registerNativeView({ kind: 'TempUIView' });
    bridge.releaseNativeView(directHandle);
    expect(h.releasedHandles).toEqual([directHandle]);
    h.releasedHandles.length = 0;

    const root = new StackLayout();
    const map = new CustomMapKitView();
    root.addChild(map);
    mountIosStandardRoot(root, h.runtime, { viewController: { kind: 'MockVC' } });

    expect(map.seenContext).toEqual({ kind: 'MockVC' });
    expect(map._sabHosted).toBe(true);
    const adopt1 = h.commands.find(
      (c) => c.opcode === StandardKernelOpcode.HOST_ADOPT_VIEW && c.nodeId === map._sabNodeId,
    );
    expect(adopt1?.arg0).toBe(2);
    expect(h.hostedViews.get(2)).toEqual({ kind: 'MKMapView#1' });

    // Replacing hosted UIView queues release of old handle until flush completes
    h.clearCommands();
    map.setNativeView({ kind: 'MKMapView#2' });
    expect(h.releasedHandles).toEqual([]);
    flushIosStandardSab();
    const adopt2 = h.commands.find(
      (c) => c.opcode === StandardKernelOpcode.HOST_ADOPT_VIEW && c.nodeId === map._sabNodeId,
    );
    expect(adopt2?.arg0).toBe(3);
    expect(h.releasedHandles).toEqual([2]);
    expect(h.hostedViews.has(2)).toBe(false);
    expect(h.hostedViews.get(3)).toEqual({ kind: 'MKMapView#2' });
  });

  it('syncs dynamic wire registry and encodes pickers, ns/CollectionView, and ns/ImageCacheIt over iOS SAB', () => {
    const h = createMockIosHarness({ withManifest: true });

    const registry = getActiveWireRegistry();
    expect(registry).not.toBeNull();
    expect(Object.keys(registry!.widgets)).toEqual([
      'standard/ListPicker',
      'standard/DatePicker',
      'standard/TimePicker',
      'ns/CollectionView',
      'ns/ImageCacheIt',
    ]);

    const root = new StackLayout();
    const listPicker = new ListPicker();
    listPicker.items = ['Red', 'Green', 'Blue'];
    listPicker.selectedIndex = 1;
    const datePicker = new DatePicker();
    datePicker.year = 2026;
    datePicker.month = 12;
    datePicker.day = 22;
    const timePicker = new TimePicker();
    timePicker.hour = 9;
    timePicker.minute = 30;
    root.addChild(listPicker);
    root.addChild(datePicker);
    root.addChild(timePicker);

    mountIosStandardRoot(root, h.runtime);

    // Emit ns/CollectionView and ns/ImageCacheIt dynamic commands into the same ring
    const cvWidget = defineNativeWidget('ns/CollectionView', {
      props: { templatesJson: 'json', itemsJson: 'json' },
    });
    const imgCacheWidget = defineNativeWidget('ns/ImageCacheIt', {
      props: { src: 'str', stretch: 'str' },
    });
    const cvId = h.session.allocateNodeId();
    const imgId = h.session.allocateNodeId();
    const ringAdapter = h.session.ring as unknown as CommandRingBuffer;
    createDynamicNode(ringAdapter, cvId, cvWidget.widgetTypeId, BACKEND_STANDARD);
    cvWidget.set(ringAdapter, cvId, 'itemsJson', [{ id: 1 }]);
    createDynamicNode(ringAdapter, imgId, imgCacheWidget.widgetTypeId, BACKEND_STANDARD);
    imgCacheWidget.set(ringAdapter, imgId, 'src', 'https://example.com/a.png');
    flushIosStandardSab();

    const dynamicCreates = h.commands.filter((c) => c.opcode === Opcode.CREATE_DYNAMIC);
    expect(dynamicCreates.map((c) => [c.nodeId, c.propId])).toEqual([
      [listPicker._sabNodeId, 1],
      [datePicker._sabNodeId, 2],
      [timePicker._sabNodeId, 3],
      [cvId, 4],
      [imgId, 5],
    ]);

    const dynamicProps = h.commands.filter((c) => c.opcode === WidgetOpcode.DYNAMIC);
    expect(dynamicProps.some((c) => c.nodeId === listPicker._sabNodeId && c.propId === 1 && c.text === '["Red","Green","Blue"]')).toBe(true);
    expect(dynamicProps.some((c) => c.nodeId === cvId && c.propId === 2 && c.text === '[{"id":1}]')).toBe(true);
    expect(dynamicProps.some((c) => c.nodeId === imgId && c.propId === 1 && c.text === 'https://example.com/a.png')).toBe(true);

    // Picker value event callback flows back via shared NsIosUiEventListener
    let picked = -1;
    listPicker.on('selectedIndexChange', () => {
      picked = listPicker.selectedIndex;
    });
    h.uiListener!.onNodeValueEvent!(listPicker._sabNodeId, 'selectedIndexChange', '2');
    expect(picked).toBe(2);
  });

  it('wraps NsIosUiEventListener when global constructor is present', () => {
    let wrappedCount = 0;
    const g = globalThis as Record<string, unknown>;
    g['NsIosUiEventListener'] = class FakeIosListener {
      constructor(public readonly impl: { onNodeEvent(n: number, e: string): void; onNodeValueEvent(n: number, e: string, v: string): void }) {
        wrappedCount++;
      }
    };

    const h = createMockIosHarness();
    const root = new StackLayout();
    const btn = new Button();
    let taps = 0;
    btn.on(Button.tapEvent, () => {
      taps++;
    });
    root.addChild(btn);
    mountIosStandardRoot(root, h.runtime);

    expect(wrappedCount).toBe(1);
    const wrapped = h.uiListener as unknown as {
      impl: { onNodeEvent(n: number, e: string): void };
    };
    wrapped.impl.onNodeEvent(btn._sabNodeId, 'tap');
    expect(taps).toBe(1);
  });

  it('keeps Android Standard SAB mounting 100% intact with zero regressions', () => {
    const ring = StandardSabRing.create({ capacity: 128, slabCapacity: 4096 });
    const reader = CommandRingReader.attach(ring.buffer as SharedArrayBuffer);
    const androidViews = new Map<number, { kind: string }>();
    const androidRuntime: AndroidHostedViewRuntime = {
      getHostContext: () => ({ kind: 'MockAndroidActivity' }),
      registerHostedView: () => 1,
      getNativeView(nodeId: number) {
        let v = androidViews.get(nodeId);
        if (!v) {
          v = { kind: `AndroidView#${nodeId}` };
          androidViews.set(nodeId, v);
        }
        return v;
      },
      hasBackend: (id: number) => id === BACKEND_STANDARD,
    };

    const androidSession = new StandardSabSession({
      ring,
      provider: androidRuntime,
      transport: {
        flush() {
          return reader.drain(() => {});
        },
      },
    });
    installNativeViewBridge(createAndroidNativeViewBridge(androidRuntime));
    installStandardSabSession(androidSession);

    const root = new StackLayout();
    const lbl = new Label();
    lbl.text = 'Android ok';
    root.addChild(lbl);
    mountAndroidStandardRoot(root, androidRuntime);

    expect(isIosStandardSabActive()).toBe(false);
    expect(lbl.ios).toBeUndefined();
    expect(lbl.android).toEqual({ kind: `AndroidView#${lbl._sabNodeId}` });
  });
});
