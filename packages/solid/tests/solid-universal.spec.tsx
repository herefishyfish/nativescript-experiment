import { describe, expect, it, vi } from 'vitest';
import {
  For,
  Index,
  Match,
  Show,
  Switch as SolidSwitch,
  createSignal,
} from 'solid-js';
import {
  JsKernelBackend,
  Opcode,
  PositionType,
  StyleProp,
  WidgetOpcode,
  createKernel,
  decodeSlabUtf8,
  type HostAdapter,
  type NodeId,
} from '@ns-experiment/kernel';
import { createMasonLayoutEngine } from '@ns-experiment/layout-mason';
import {
  Button,
  DEFAULT_TAG_OPCODES,
  Dialogs,
  GESTURE_TYPE_IDS,
  GESTURE_WIDGET_PROPS,
  Image,
  MASON_VIEW_STYLE_PROPS,
  OP_WIDGET_DYNAMIC,
  OP_WIDGET_GESTURES,
  Scroll,
  Slider,
  Switch,
  Text,
  TextField,
  View,
  createAndroidHostBindings,
  createNsSolidHostContext,
  createNsSolidRenderer,
  getActiveNsSolidHostContext,
  getActiveNsSolidRenderer,
  render,
  resetSingleStyleProp,
  runNativeScriptSolidApp,
  setActiveNsSolidRenderer,
  setDialogAdapter,
  useNsSolidHost,
  withNsSolidRenderer,
  type AndroidRuntimeBridge,
  type NsSolidNode,
} from '@ns-experiment/solid';

describe('@ns-experiment/solid Universal Renderer + Host Runtime', () => {
  it('emits minimal fine-grained SAB commands on leaf signal updates without rebuilding parent nodes', () => {
    const texts = new Map<NodeId, string>();
    const createdNodes: NodeId[] = [];
    const destroyedNodes: NodeId[] = [];

    const hostAdapter: HostAdapter = {
      createView(id) {
        createdNodes.push(id);
      },
      destroyView(id) {
        destroyedNodes.push(id);
      },
      attachChild() {},
      detachChild() {},
      applyFrame() {},
      dispatchOp() {},
    };

    const kernel = createKernel({
      layout: createMasonLayoutEngine(),
      host: hostAdapter,
      widgets: new Map([
        [
          WidgetOpcode.TEXT,
          (id, propId, _arg0, _arg1, slab) => {
            if (propId === 1 && slab) texts.set(id, decodeSlabUtf8(slab));
          },
        ],
      ]),
    });

    const host = createNsSolidHostContext({ kernel, autoFlush: false });
    const [price, setPrice] = createSignal(100);
    let containerEl: NsSolidNode | undefined;
    let leafEl: NsSolidNode | undefined;

    host.mount(() => (
      <ns-view ref={(el: NsSolidNode) => (containerEl = el)} style={{ flexDirection: 'column' }}>
        <ns-text>Static Header</ns-text>
        <ns-text ref={(el: NsSolidNode) => (leafEl = el)}>{`$${price()}`}</ns-text>
      </ns-view>
    ));

    expect(containerEl).toBeDefined();
    expect(leafEl).toBeDefined();
    expect(texts.get(leafEl!.id)).toBe('$100');

    const createdBefore = createdNodes.length;
    const destroyedBefore = destroyedNodes.length;
    const containerIdBefore = containerEl!.id;
    const leafIdBefore = leafEl!.id;

    // Fine-grained leaf signal update: ONLY 1 text SAB command, zero node churn!
    setPrice(105);
    const drained = host.renderer.flush();

    expect(drained).toBe(1);
    expect(texts.get(leafEl!.id)).toBe('$105');
    expect(createdNodes.length).toBe(createdBefore);
    expect(destroyedNodes.length).toBe(destroyedBefore);
    expect(containerEl!.id).toBe(containerIdBefore);
    expect(leafEl!.id).toBe(leafIdBefore);

    host.destroy();
  });

  it('hardens <For>, <Index>, <Show>, and <Switch>/<Match> anchor ordering and cleanup', () => {
    const texts = new Map<NodeId, string>();
    const kernel = createKernel({
      layout: createMasonLayoutEngine(),
      widgets: new Map([
        [
          WidgetOpcode.TEXT,
          (id, propId, _arg0, _arg1, slab) => {
            if (propId === 1 && slab) texts.set(id, decodeSlabUtf8(slab));
          },
        ],
      ]),
    });

    const host = createNsSolidHostContext({ kernel, autoFlush: false });
    const backend = kernel.backend as JsKernelBackend;

    const [items, setItems] = createSignal(['BTC', 'ETH', 'SOL', 'LINK']);
    const [tags, setTags] = createSignal(['L1', 'DeFi']);
    const [showBanner, setShowBanner] = createSignal(true);
    const [tab, setTab] = createSignal<'a' | 'b'>('a');

    let listEl: NsSolidNode | undefined;
    let indexListEl: NsSolidNode | undefined;
    let showWrapEl: NsSolidNode | undefined;
    let switchWrapEl: NsSolidNode | undefined;
    const rowNodes = new Map<string, NsSolidNode>();

    host.mount(() => (
      <ns-view style={{ flexDirection: 'column' }}>
        <ns-view ref={(el: NsSolidNode) => (listEl = el)}>
          <For each={items()}>
            {(sym) => (
              <ns-view ref={(el: NsSolidNode) => rowNodes.set(sym, el)}>
                <ns-text>{sym}</ns-text>
              </ns-view>
            )}
          </For>
        </ns-view>

        <ns-view ref={(el: NsSolidNode) => (indexListEl = el)}>
          <Index each={tags()}>
            {(tag) => <ns-text>{tag()}</ns-text>}
          </Index>
        </ns-view>

        <ns-view ref={(el: NsSolidNode) => (showWrapEl = el)}>
          <Show when={showBanner()}>
            <ns-text>Banner Active</ns-text>
          </Show>
        </ns-view>

        <ns-view ref={(el: NsSolidNode) => (switchWrapEl = el)}>
          <SolidSwitch>
            <Match when={tab() === 'a'}>
              <ns-text>Tab A</ns-text>
            </Match>
            <Match when={tab() === 'b'}>
              <ns-text>Tab B</ns-text>
            </Match>
          </SolidSwitch>
        </ns-view>
      </ns-view>
    ));

    // Initial <For> kernel children match exact order with ZERO empty anchor nodes!
    const btcId = rowNodes.get('BTC')!.id;
    const ethId = rowNodes.get('ETH')!.id;
    const solId = rowNodes.get('SOL')!.id;
    const linkId = rowNodes.get('LINK')!.id;
    expect(backend.getChildren(listEl!.id)).toEqual([btcId, ethId, solId, linkId]);

    // Live <For> reorder (reverse + rotate) reuses exact same NodeIds in new order!
    setItems(['LINK', 'SOL', 'BTC', 'ETH']);
    host.flush();
    expect(backend.getChildren(listEl!.id)).toEqual([linkId, solId, btcId, ethId]);
    expect(rowNodes.get('BTC')!.id).toBe(btcId);
    expect(rowNodes.get('LINK')!.id).toBe(linkId);

    // Removing an item destroys its subtree cleanly from kernel
    setItems(['LINK', 'BTC']);
    host.flush();
    expect(backend.getChildren(listEl!.id)).toEqual([linkId, btcId]);
    expect(backend.hasNode(solId)).toBe(false);
    expect(backend.hasNode(ethId)).toBe(false);

    // <Index> updates text in place without replacing nodes
    const indexIdsBefore = [...backend.getChildren(indexListEl!.id)];
    expect(indexIdsBefore.length).toBe(2);
    expect(texts.get(indexIdsBefore[0]!)).toBe('L1');
    setTags(['Layer1', 'Oracle']);
    host.flush();
    expect(backend.getChildren(indexListEl!.id)).toEqual(indexIdsBefore);
    expect(texts.get(indexIdsBefore[0]!)).toBe('Layer1');
    expect(texts.get(indexIdsBefore[1]!)).toBe('Oracle');

    // <Show> unmount cleans up kernel node, remount creates fresh node
    const bannerIdsBefore = [...backend.getChildren(showWrapEl!.id)];
    expect(bannerIdsBefore.length).toBe(1);
    setShowBanner(false);
    host.flush();
    expect(backend.getChildren(showWrapEl!.id)).toEqual([]);
    expect(backend.hasNode(bannerIdsBefore[0]!)).toBe(false);
    setShowBanner(true);
    host.flush();
    expect(backend.getChildren(showWrapEl!.id).length).toBe(1);

    // <Switch>/<Match> swaps cleanly
    const tabAId = backend.getChildren(switchWrapEl!.id)[0]!;
    expect(texts.get(tabAId)).toBe('Tab A');
    setTab('b');
    host.flush();
    const tabBId = backend.getChildren(switchWrapEl!.id)[0]!;
    expect(backend.hasNode(tabAId)).toBe(false);
    expect(texts.get(tabBId)).toBe('Tab B');

    host.destroy();
  });

  it('wires native events (tap, textChange, return, valueChange, checkedChange, scroll, gestures) and cleans up on removal', () => {
    const gestureOps: Array<{ nodeId: NodeId; propId: number; arg0: number }> = [];
    const clickableCalls: Array<{ nodeId: NodeId; clickable: boolean }> = [];

    const kernel = createKernel({
      layout: createMasonLayoutEngine(),
      widgets: new Map([
        [
          OP_WIDGET_GESTURES,
          (nodeId, propId, arg0) => {
            gestureOps.push({ nodeId, propId, arg0 });
          },
        ],
      ]),
    });

    const host = createNsSolidHostContext({
      kernel,
      autoFlush: false,
      onNodeClickableChange: (nodeId, clickable) => {
        clickableCalls.push({ nodeId, clickable });
      },
    });

    const onTap = vi.fn();
    const onTextChange = vi.fn();
    const onReturn = vi.fn();
    const onValueChange = vi.fn();
    const onCheckedChange = vi.fn();
    const onScroll = vi.fn();
    const onPan = vi.fn();

    const [mounted, setMounted] = createSignal(true);
    const [enablePan, setEnablePan] = createSignal(true);
    let btnEl: NsSolidNode | undefined;
    let inputEl: NsSolidNode | undefined;
    let sliderEl: NsSolidNode | undefined;
    let switchEl: NsSolidNode | undefined;
    let scrollEl: NsSolidNode | undefined;
    let panEl: NsSolidNode | undefined;
    let unmountPanEl: NsSolidNode | undefined;

    host.mount(() => (
      <Show when={mounted()}>
        <View style={{ flexDirection: 'column' }}>
          <Button ref={(el: NsSolidNode) => (btnEl = el)} onTap={onTap}>
            Action
          </Button>
          <TextField
            ref={(el: NsSolidNode) => (inputEl = el)}
            keyboardType="decimal"
            onTextChange={onTextChange}
            onReturn={onReturn}
          />
          <Slider
            ref={(el: NsSolidNode) => (sliderEl = el)}
            value={50}
            onValueChange={onValueChange}
          />
          <Switch
            ref={(el: NsSolidNode) => (switchEl = el)}
            checked={true}
            onCheckedChange={onCheckedChange}
          />
          <Scroll ref={(el: NsSolidNode) => (scrollEl = el)} onScroll={onScroll} />
          <View ref={(el: NsSolidNode) => (panEl = el)} onPan={enablePan() ? onPan : undefined} />
          <View ref={(el: NsSolidNode) => (unmountPanEl = el)} onPan={onPan} />
        </View>
      </Show>
    ));

    expect(clickableCalls).toContainEqual({ nodeId: btnEl!.id, clickable: true });
    expect(gestureOps).toContainEqual({
      nodeId: panEl!.id,
      propId: GESTURE_WIDGET_PROPS.ENABLE_RECOGNIZER,
      arg0: GESTURE_TYPE_IDS.PAN,
    });

    expect(host.dispatchNodeEvent(btnEl!.id, 'tap')).toBe(true);
    expect(onTap).toHaveBeenCalledTimes(1);

    expect(
      host.dispatchNodeEvent(inputEl!.id, 'textChange', {
        nodeId: inputEl!.id,
        eventName: 'textChange',
        value: '250.5',
        text: '250.5',
        target: { value: '250.5' },
      }),
    ).toBe(true);
    expect(onTextChange).toHaveBeenCalledTimes(1);

    expect(host.dispatchNodeEvent(inputEl!.id, 'returnPress', { value: '250.5' })).toBe(true);
    expect(onReturn).toHaveBeenCalledTimes(1);

    expect(host.dispatchNodeEvent(sliderEl!.id, 'valueChange', { value: 75 })).toBe(true);
    expect(onValueChange).toHaveBeenCalledTimes(1);

    expect(host.dispatchNodeEvent(switchEl!.id, 'checkedChange', { value: false })).toBe(true);
    expect(onCheckedChange).toHaveBeenCalledTimes(1);

    expect(host.dispatchNodeEvent(scrollEl!.id, 'scroll', { scrollX: 0, scrollY: 120 })).toBe(true);
    expect(onScroll).toHaveBeenCalledTimes(1);

    expect(
      host.dispatchGestureEvent({
        nodeId: panEl!.id,
        type: GESTURE_TYPE_IDS.PAN,
        state: 1,
        x: 140,
        y: 80,
      }),
    ).toBe(true);
    expect(onPan).toHaveBeenCalledTimes(1);

    // Clearing a gesture handler on a live node emits DISABLE_RECOGNIZER
    const panNodeId = panEl!.id;
    const unmountPanNodeId = unmountPanEl!.id;
    const btnNodeId = btnEl!.id;
    setEnablePan(false);
    host.flush();
    expect(gestureOps).toContainEqual({
      nodeId: panNodeId,
      propId: GESTURE_WIDGET_PROPS.DISABLE_RECOGNIZER,
      arg0: GESTURE_TYPE_IDS.PAN,
    });

    // Unmounting destroys the node cleanly WITHOUT redundant DISABLE_RECOGNIZER SAB emissions
    gestureOps.length = 0;
    setMounted(false);
    host.flush();

    expect(
      gestureOps.filter(
        (op) =>
          op.nodeId === unmountPanNodeId &&
          op.propId === GESTURE_WIDGET_PROPS.DISABLE_RECOGNIZER,
      ),
    ).toEqual([]);
    expect(host.dispatchNodeEvent(btnNodeId, 'tap')).toBe(false);
    expect(host.dispatchGestureEvent({ nodeId: unmountPanNodeId, type: GESTURE_TYPE_IDS.PAN, state: 1, x: 10, y: 10 })).toBe(false);

    host.destroy();
  });

  it('boots cleanly via runNativeScriptSolidApp (headless + Android runtime bridge) and exports Dialogs', async () => {
    let seenHost: ReturnType<typeof useNsSolidHost> = null;
    const App = () => {
      seenHost = useNsSolidHost();
      return (
        <View style={{ flexDirection: 'column', padding: 10 }}>
          <Text>Booted Solid</Text>
        </View>
      );
    };

    // Headless boot
    const headlessHost = runNativeScriptSolidApp(App, {
      headless: true,
      viewport: { width: 400, height: 700 },
    });
    expect(headlessHost).not.toBeNull();
    expect(seenHost).toBe(headlessHost);
    expect(headlessHost!.getActiveNodeCount()).toBeGreaterThanOrEqual(3);
    expect(headlessHost!.getRect(headlessHost!.root.id)).toEqual({
      x: 0,
      y: 0,
      width: 400,
      height: 700,
    });
    headlessHost!.destroy();

    // Android runtime bridge boot
    const runtime: AndroidRuntimeBridge = {
      installNapiBindings: vi.fn(() => false),
      attachRootContainer: vi.fn(() => null),
      setRootNodeId: vi.fn(),
      createView: vi.fn(),
      destroyView: vi.fn(),
      attachChild: vi.fn(),
      detachChild: vi.fn(),
      applyFrame: vi.fn(),
      dispatchHostOp: vi.fn(),
      onWidgetProp: vi.fn(),
      onWidgetStringPropStr: vi.fn(),
      verifyRenderedTree: vi.fn(() => true),
      snapshotStateJson: vi.fn(() => '{}'),
      emitVerificationLog: vi.fn(),
      getViewportWidthDp: vi.fn(() => 390),
      getViewportHeightDp: vi.fn(() => 844),
      setUiEventListener: vi.fn(),
      setViewportListener: vi.fn(),
      setNodeClickable: vi.fn(),
      setBackPressListener: vi.fn(),
    };

    const androidHost = runNativeScriptSolidApp(App, { androidRuntime: runtime });
    expect(androidHost).not.toBeNull();
    expect(runtime.installNapiBindings).toHaveBeenCalledTimes(1);
    expect(runtime.setRootNodeId).toHaveBeenCalledWith(androidHost!.root.id);
    expect(runtime.verifyRenderedTree).toHaveBeenCalled();
    androidHost!.destroy();

    // Dialogs export from @ns-experiment/core works
    const alertSpy = vi.fn(async () => {});
    setDialogAdapter({
      alert: alertSpy,
      confirm: async () => true,
      prompt: async () => ({ result: true, text: 'ok' }),
      action: async () => 'Buy',
    });
    await Dialogs.alert({ title: 'Order', message: 'Filled' });
    expect(alertSpy).toHaveBeenCalledTimes(1);
  });

  it('forwards native animation lifecycle events (anim:start/finish/cancel) via registerAnimationEventListener and supports Image props', () => {
    const imgOps: Array<{ id: NodeId; propId: number; val: number | string }> = [];
    let uiListener: {
      onNodeEvent(nodeId: number, eventName: string): void;
      onNodeValueEvent(nodeId: number, eventName: string, rawValue: string): void;
    } | null = null;

    const runtime: AndroidRuntimeBridge = {
      installNapiBindings: vi.fn(() => false),
      attachRootContainer: vi.fn(() => null),
      setRootNodeId: vi.fn(),
      createView: vi.fn(),
      destroyView: vi.fn(),
      attachChild: vi.fn(),
      detachChild: vi.fn(),
      applyFrame: vi.fn(),
      dispatchHostOp: vi.fn(),
      onWidgetProp: vi.fn((op, id, propId, arg0) => {
        if (op === WidgetOpcode.IMAGE) imgOps.push({ id, propId, val: arg0 });
      }),
      onWidgetStringPropStr: vi.fn((op, id, propId, val) => {
        if (op === WidgetOpcode.IMAGE) imgOps.push({ id, propId, val });
      }),
      verifyRenderedTree: vi.fn(() => true),
      snapshotStateJson: vi.fn(() => '{}'),
      emitVerificationLog: vi.fn(),
      setUiEventListener: vi.fn((l) => {
        uiListener = l as typeof uiListener;
      }),
    };

    const host = createNsSolidHostContext({ androidRuntime: runtime, autoFlush: false });
    const animEvents: Array<{ animId: number; ev: string; nodeId: number }> = [];
    const unsub = host.registerAnimationEventListener((animId, ev, nodeId) => {
      animEvents.push({ animId, ev, nodeId });
    });

    let imgEl: NsSolidNode | undefined;
    host.mount(() => (
      <View style={{ boxShadow: '0 4px 12px rgba(0,0,0,0.4)' }}>
        <Image
          ref={(el: NsSolidNode) => (imgEl = el)}
          src="res://ic_bolt"
          stretch="aspectFit"
          tintColor="#38BDF8"
          clip={true}
          borderRadius={12}
          style={{ width: 24, height: 24 }}
        />
      </View>
    ));

    expect(imgEl).toBeDefined();
    expect(imgOps).toContainEqual({ id: imgEl!.id, propId: 1, val: 'res://ic_bolt' });
    expect(imgOps).toContainEqual({ id: imgEl!.id, propId: 2, val: 1 });
    expect(imgOps).toContainEqual({ id: imgEl!.id, propId: 3, val: 0x38bdf8ff });

    expect(uiListener).not.toBeNull();
    uiListener!.onNodeValueEvent(imgEl!.id, 'anim:start', '7');
    uiListener!.onNodeValueEvent(imgEl!.id, 'anim:finish', '7');
    uiListener!.onNodeValueEvent(imgEl!.id, 'anim:cancel', '8');
    expect(animEvents).toEqual([
      { animId: 7, ev: 'start', nodeId: imgEl!.id },
      { animId: 7, ev: 'finish', nodeId: imgEl!.id },
      { animId: 8, ev: 'cancel', nodeId: imgEl!.id },
    ]);

    unsub();
    uiListener!.onNodeValueEvent(imgEl!.id, 'anim:finish', '9');
    expect(animEvents.length).toBe(3);

    host.destroy();
  });

  it('emits overflowX/overflowY string props (108/109) when orientation is set on Scroll', () => {
    const viewStrOps: Array<{ id: NodeId; propId: number; val: string }> = [];
    const kernel = createKernel({
      layout: createMasonLayoutEngine(),
      widgets: new Map([
        [
          WidgetOpcode.VIEW,
          (id, propId, _a0, _a1, slab) => {
            if (slab) viewStrOps.push({ id, propId, val: decodeSlabUtf8(slab) });
          },
        ],
      ]),
    });

    const host = createNsSolidHostContext({ kernel, autoFlush: false });
    let hScrollEl: NsSolidNode | undefined;
    let vScrollEl: NsSolidNode | undefined;

    host.mount(() => (
      <View style={{ flexDirection: 'column', height: '100%' }}>
        <Scroll ref={(el: NsSolidNode) => (hScrollEl = el)} orientation="horizontal" />
        <Scroll ref={(el: NsSolidNode) => (vScrollEl = el)} orientation="vertical" />
      </View>
    ));

    expect(viewStrOps).toContainEqual({ id: hScrollEl!.id, propId: 108, val: 'scroll' });
    expect(viewStrOps).toContainEqual({ id: hScrollEl!.id, propId: 109, val: 'hidden' });
    expect(viewStrOps).toContainEqual({ id: vScrollEl!.id, propId: 108, val: 'hidden' });
    expect(viewStrOps).toContainEqual({ id: vScrollEl!.id, propId: 109, val: 'scroll' });

    host.destroy();
  });

  it('emits REMOVE_CHILD before attaching on reparenting and cleans up materialized #text moving into <text>', () => {
    const ops: Array<{ op: string; parentId?: NodeId; childId?: NodeId; nodeId?: NodeId }> = [];
    const texts = new Map<NodeId, string>();

    const kernel = createKernel({
      layout: createMasonLayoutEngine(),
      host: {
        createView() {},
        destroyView(nodeId) {
          ops.push({ op: 'destroy', nodeId });
        },
        attachChild(parentId, childId) {
          ops.push({ op: 'attach', parentId, childId });
        },
        detachChild(parentId, childId) {
          ops.push({ op: 'detach', parentId, childId });
        },
        applyFrame() {},
        dispatchOp() {},
      },
      widgets: new Map([
        [
          WidgetOpcode.TEXT,
          (id, propId, _a0, _a1, slab) => {
            if (propId === 1 && slab) texts.set(id, decodeSlabUtf8(slab));
          },
        ],
      ]),
    });

    const backend = kernel.backend as JsKernelBackend;
    const renderer = createNsSolidRenderer(kernel);
    const parentA = renderer.createElement('view');
    const parentB = renderer.createElement('view');
    const child = renderer.createElement('view');

    renderer.insertNode(parentA, child);
    renderer.flush();
    expect(backend.getChildren(parentA.id)).toEqual([child.id]);

    ops.length = 0;
    renderer.insertNode(parentB, child);
    renderer.flush();

    expect(backend.getChildren(parentA.id)).toEqual([]);
    expect(backend.getChildren(parentB.id)).toEqual([child.id]);
    const detachIdx = ops.findIndex((e) => e.op === 'detach' && e.parentId === parentA.id && e.childId === child.id);
    const attachIdx = ops.findIndex((e) => e.op === 'attach' && e.parentId === parentB.id && e.childId === child.id);
    expect(detachIdx).toBeGreaterThanOrEqual(0);
    expect(attachIdx).toBeGreaterThan(detachIdx);

    // Moving a materialized #text node from <view> into a text-aggregating <text> parent
    // detaches & destroys the materialized kernel text node without leaving an orphan.
    const textParent = renderer.createElement('text');
    const textNode = renderer.createTextNode('Hello Solid');
    renderer.insertNode(parentA, textNode);
    renderer.flush();
    const materializedId = textNode.id;
    expect(materializedId).not.toBe(0);
    expect(backend.hasNode(materializedId)).toBe(true);

    ops.length = 0;
    renderer.insertNode(textParent, textNode);
    renderer.flush();

    expect(textNode.id).toBe(0);
    expect(backend.hasNode(materializedId)).toBe(false);
    expect(backend.getChildren(parentA.id)).toEqual([]);
    expect(texts.get(textParent.id)).toBe('Hello Solid');
    expect(ops).toContainEqual({ op: 'detach', parentId: parentA.id, childId: materializedId });
    expect(ops).toContainEqual({ op: 'destroy', nodeId: materializedId });

    kernel.destroy();
  });

  it('restores activeRenderer to null in finally for withNsSolidRenderer and render, and destroys leaked hostContext if mount throws', () => {
    setActiveNsSolidRenderer(null);
    expect(getActiveNsSolidRenderer()).toBeNull();

    const kernel = createKernel({ layout: createMasonLayoutEngine() });
    const renderer = createNsSolidRenderer(kernel);

    // withNsSolidRenderer restores null on normal return
    const result = withNsSolidRenderer(renderer, () => {
      expect(getActiveNsSolidRenderer()).toBe(renderer);
      return 42;
    });
    expect(result).toBe(42);
    expect(getActiveNsSolidRenderer()).toBeNull();

    // withNsSolidRenderer restores null even when callback throws
    expect(() =>
      withNsSolidRenderer(renderer, () => {
        expect(getActiveNsSolidRenderer()).toBe(renderer);
        throw new Error('boom');
      }),
    ).toThrow('boom');
    expect(getActiveNsSolidRenderer()).toBeNull();

    // render() also restores activeRenderer to null in finally when prev === null
    const root = renderer.createElement('view');
    const dispose = render(() => <View style={{ flex: '1 0 auto' }} />, root);
    expect(getActiveNsSolidRenderer()).toBeNull();
    dispose();
    expect(getActiveNsSolidRenderer()).toBeNull();

    // render() restores null even if component throws during initial render
    expect(() =>
      render(() => {
        throw new Error('render-boom');
      }, root),
    ).toThrow('render-boom');
    expect(getActiveNsSolidRenderer()).toBeNull();

    kernel.destroy();

    // runNativeScriptSolidApp destroys its created hostContext if mount() throws
    expect(() =>
      runNativeScriptSolidApp(
        () => {
          throw new Error('mount-boom');
        },
        { headless: true },
      ),
    ).toThrow('mount-boom');
    expect(getActiveNsSolidHostContext()).toBeNull();
  });

  it('resets borderColor, padding, margin, gap, and position via resetSingleStyleProp and style diffing', () => {
    const viewProps: Array<{ id: NodeId; propId: number; arg0: number }> = [];
    const styleCalls: Array<{ prop: StyleProp; value: number; flags: number }> = [];

    const layout = createMasonLayoutEngine();
    const origSetStyleF32 = layout.setStyleF32.bind(layout);
    const origSetStyleI32 = layout.setStyleI32.bind(layout);
    const origSetStyleEdgesF32 = layout.setStyleEdgesF32.bind(layout);
    layout.setStyleF32 = (id, prop, val, flags) => {
      styleCalls.push({ prop, value: val, flags });
      origSetStyleF32(id, prop, val, flags);
    };
    layout.setStyleI32 = (id, prop, val) => {
      styleCalls.push({ prop, value: val, flags: 0 });
      origSetStyleI32(id, prop, val);
    };
    layout.setStyleEdgesF32 = (id, prop, val, edgeMask, unit) => {
      styleCalls.push({ prop, value: val, flags: edgeMask });
      origSetStyleEdgesF32(id, prop, val, edgeMask, unit);
    };

    const kernel = createKernel({
      layout,
      widgets: new Map([
        [
          WidgetOpcode.VIEW,
          (id, propId, arg0) => {
            viewProps.push({ id, propId, arg0 });
          },
        ],
      ]),
    });

    const renderer = createNsSolidRenderer(kernel);
    const box = renderer.createElement('view');

    renderer.setProperty(box, 'style', {
      borderColor: '#ff0000',
      padding: 12,
      margin: 8,
      gap: 6,
      position: 'absolute',
      flex: '1 0 auto',
    });
    renderer.flush();

    expect(viewProps).toContainEqual({
      id: box.id,
      propId: MASON_VIEW_STYLE_PROPS.BORDER_COLOR,
      arg0: 0xff0000ff,
    });
    expect(styleCalls).toContainEqual({ prop: StyleProp.POSITION_TYPE, value: PositionType.ABSOLUTE, flags: 0 });

    // Removing those style keys triggers full resetSingleStyleProp
    viewProps.length = 0;
    styleCalls.length = 0;
    renderer.setProperty(box, 'style', {});
    renderer.flush();

    expect(viewProps).toContainEqual({
      id: box.id,
      propId: MASON_VIEW_STYLE_PROPS.BORDER_COLOR,
      arg0: 0,
    });
    expect(styleCalls).toContainEqual({ prop: StyleProp.PADDING, value: 0, flags: expect.any(Number) });
    expect(styleCalls).toContainEqual({ prop: StyleProp.MARGIN, value: 0, flags: expect.any(Number) });
    expect(styleCalls).toContainEqual({ prop: StyleProp.GAP, value: 0, flags: expect.any(Number) });
    expect(styleCalls).toContainEqual({ prop: StyleProp.POSITION_TYPE, value: PositionType.RELATIVE, flags: 0 });

    // Direct resetSingleStyleProp call returns true for all 5 properties
    expect(resetSingleStyleProp(kernel, box.id, WidgetOpcode.VIEW, 'borderColor')).toBe(true);
    expect(resetSingleStyleProp(kernel, box.id, WidgetOpcode.VIEW, 'padding')).toBe(true);
    expect(resetSingleStyleProp(kernel, box.id, WidgetOpcode.VIEW, 'margin')).toBe(true);
    expect(resetSingleStyleProp(kernel, box.id, WidgetOpcode.VIEW, 'gap')).toBe(true);
    expect(resetSingleStyleProp(kernel, box.id, WidgetOpcode.VIEW, 'position')).toBe(true);

    kernel.destroy();
  });

  it('exposes WidgetOpcode.DYNAMIC (0xFF) in DEFAULT_TAG_OPCODES & host bindings and supports multi-listener registerNodeValueListener', () => {
    expect(OP_WIDGET_DYNAMIC).toBe(WidgetOpcode.DYNAMIC);
    expect(DEFAULT_TAG_OPCODES['ns-dynamic']).toBe(WidgetOpcode.DYNAMIC);
    expect(DEFAULT_TAG_OPCODES['dynamic']).toBe(WidgetOpcode.DYNAMIC);

    let uiListener: {
      onNodeEvent(nodeId: number, eventName: string): void;
      onNodeValueEvent(nodeId: number, eventName: string, rawValue: string): void;
    } | null = null;
    const widgetPropCalls: Array<{ op: number; nodeId: number; propId: number; arg0: number }> = [];

    const runtime: AndroidRuntimeBridge = {
      installNapiBindings: vi.fn(() => false),
      attachRootContainer: vi.fn(() => null),
      setRootNodeId: vi.fn(),
      createView: vi.fn(),
      destroyView: vi.fn(),
      attachChild: vi.fn(),
      detachChild: vi.fn(),
      applyFrame: vi.fn(),
      dispatchHostOp: vi.fn(),
      onWidgetProp: vi.fn((op, nodeId, propId, arg0) => {
        widgetPropCalls.push({ op, nodeId, propId, arg0 });
      }),
      onWidgetStringPropStr: vi.fn(),
      verifyRenderedTree: vi.fn(() => true),
      snapshotStateJson: vi.fn(() => '{}'),
      emitVerificationLog: vi.fn(),
      setUiEventListener: vi.fn((l) => {
        uiListener = l as typeof uiListener;
      }),
    };

    const bindings = createAndroidHostBindings(runtime);
    expect(typeof bindings.widgets[WidgetOpcode.DYNAMIC]).toBe('function');
    bindings.widgets[WidgetOpcode.DYNAMIC]!(42 as NodeId, 7, 123, 0);
    expect(widgetPropCalls).toContainEqual({
      op: WidgetOpcode.DYNAMIC,
      nodeId: 42,
      propId: 7,
      arg0: 123,
    });

    // Multi-listener registerNodeValueListener on NsSolidHostContext
    const host = createNsSolidHostContext({ androidRuntime: runtime, autoFlush: false });
    const receivedA: Array<[string, string]> = [];
    const receivedB: Array<[string, string]> = [];
    const unsubA = host.registerNodeValueListener(host.root.id, (ev, val) => receivedA.push([ev, val]));
    const unsubB = host.registerNodeValueListener(host.root.id, (ev, val) => receivedB.push([ev, val]));

    expect(uiListener).not.toBeNull();
    uiListener!.onNodeValueEvent(host.root.id, 'customEvent', 'payload-1');
    expect(receivedA).toEqual([['customEvent', 'payload-1']]);
    expect(receivedB).toEqual([['customEvent', 'payload-1']]);

    // Unsubscribing listener A leaves listener B intact
    unsubA();
    uiListener!.onNodeValueEvent(host.root.id, 'customEvent', 'payload-2');
    expect(receivedA).toEqual([['customEvent', 'payload-1']]);
    expect(receivedB).toEqual([
      ['customEvent', 'payload-1'],
      ['customEvent', 'payload-2'],
    ]);

    unsubB();
    host.destroy();
  });
});
