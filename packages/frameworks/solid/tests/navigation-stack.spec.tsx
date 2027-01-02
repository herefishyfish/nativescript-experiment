import { createSignal, onCleanup } from 'solid-js';
import { describe, expect, it } from 'vitest';
import {
  A11yProp,
  JsKernelBackend,
  Opcode,
  WidgetOpcode,
  createKernel,
  decodeSlabUtf8,
  getActiveWireRegistry,
  syncWireRegistry,
  type HostAdapter,
  type NodeId,
  type WidgetHandler,
} from '@ns-experiment/kernel';
import { createMasonLayoutEngine } from '@ns-experiment/layout-mason';
import {
  AnimationEngine,
  decodeAnimationProgram,
} from '@ns-experiment/widget-animations';
import {
  FRAGMENT_HOST_WIDGET_NAME,
  FragmentHostController,
  NavigationStack,
  Text,
  View,
  createNsSolidHostContext,
  useNavigation,
  type FragmentHostCommand,
  type NavStackEntry,
  type NavigationContextValue,
} from '../src/index.js';

interface NavTestHarness {
  readonly host: ReturnType<typeof createNsSolidHostContext>;
  readonly backend: JsKernelBackend;
  readonly texts: Map<NodeId, string>;
  readonly testIds: Map<string, NodeId>;
  readonly a11yHidden: Map<NodeId, number>;
  readonly animSubmits: Array<{ nodeId: NodeId; animId: number; byteLength: number }>;
  readonly dynamicProps: Array<{ nodeId: NodeId; propId: number; value: string }>;
  readonly createdIds: NodeId[];
  readonly destroyedIds: NodeId[];
  getNodeId(testId: string): NodeId;
}

function createNavTestHarness(): NavTestHarness {
  const texts = new Map<NodeId, string>();
  const testIds = new Map<string, NodeId>();
  const idToTestId = new Map<NodeId, string>();
  const a11yHidden = new Map<NodeId, number>();
  const animSubmits: Array<{ nodeId: NodeId; animId: number; byteLength: number }> = [];
  const dynamicProps: Array<{ nodeId: NodeId; propId: number; value: string }> = [];
  const createdIds: NodeId[] = [];
  const destroyedIds: NodeId[] = [];

  const hostAdapter: HostAdapter = {
    createView(id) {
      createdIds.push(id);
    },
    destroyView(id) {
      destroyedIds.push(id);
      const oldTid = idToTestId.get(id);
      if (oldTid && testIds.get(oldTid) === id) {
        testIds.delete(oldTid);
      }
      idToTestId.delete(id);
      texts.delete(id);
      a11yHidden.delete(id);
    },
    attachChild() {},
    detachChild() {},
    applyFrame() {},
    dispatchOp(opcode, nodeId, propId, arg0, _arg1, slab) {
      if (opcode === Opcode.HOST_SET_A11Y_STR && propId === A11yProp.IDENTIFIER && slab) {
        const tid = decodeSlabUtf8(slab);
        testIds.set(tid, nodeId);
        idToTestId.set(nodeId, tid);
      } else if (opcode === Opcode.HOST_SET_A11Y_I32 && propId === A11yProp.HIDDEN) {
        a11yHidden.set(nodeId, arg0);
      } else if (opcode === Opcode.HOST_ANIM_SUBMIT && slab) {
        const decoded = decodeAnimationProgram(slab);
        animSubmits.push({ nodeId, animId: decoded.animId, byteLength: slab.byteLength });
      }
    },
  };

  const kernel = createKernel({
    layout: createMasonLayoutEngine(),
    host: hostAdapter,
    widgets: new Map<number, WidgetHandler>([
      [
        WidgetOpcode.TEXT,
        (id, propId, _a0, _a1, slab) => {
          if (propId === 1 && slab) texts.set(id, decodeSlabUtf8(slab));
        },
      ],
      [
        WidgetOpcode.DYNAMIC,
        (id, propId, _a0, _a1, slab) => {
          if (slab) dynamicProps.push({ nodeId: id, propId, value: decodeSlabUtf8(slab) });
        },
      ],
    ]),
  });

  const host = createNsSolidHostContext({
    kernel,
    viewport: { width: 393, height: 852 },
    autoFlush: false,
  });

  return {
    host,
    backend: kernel.backend as JsKernelBackend,
    texts,
    testIds,
    a11yHidden,
    animSubmits,
    dynamicProps,
    createdIds,
    destroyedIds,
    getNodeId(testId: string): NodeId {
      const id = testIds.get(testId);
      if (id === undefined) throw new Error(`Missing testID="${testId}"`);
      return id;
    },
  };
}

describe('@ns-experiment/solid <NavigationStack> & useNavigation()', () => {
  it('keeps backgrounded screens mounted with preserved Solid signal state & kernel NodeIds across push/pop/popToRoot', () => {
    const harness = createNavTestHarness();
    let homeMounts = 0;
    let homeCleanups = 0;
    let detailCleanups = 0;
    let capturedNav!: NavigationContextValue<{ symbol?: string }>;
    let incrementHomeCounter!: () => void;

    function HomeScreen() {
      const nav = useNavigation<{ symbol?: string }>();
      capturedNav = nav;
      homeMounts += 1;
      const [count, setCount] = createSignal(0);
      incrementHomeCounter = () => setCount((n) => n + 1);
      onCleanup(() => {
        homeCleanups += 1;
      });
      return (
        <View testID="home-screen">
          <Text testID="home-counter">{`Count: ${count()}`}</Text>
          <View
            testID="push-btc-btn"
            onTap={() => nav.push('detail', { symbol: 'BTC' })}
          />
        </View>
      );
    }

    function DetailScreen(props: { symbol: string }) {
      const nav = useNavigation<{ symbol?: string }>();
      onCleanup(() => {
        detailCleanups += 1;
      });
      return (
        <View testID={`detail-screen-${props.symbol}`}>
          <Text testID={`detail-title-${props.symbol}`}>{props.symbol}</Text>
          <View
            testID={`detail-back-${props.symbol}`}
            onTap={() => nav.pop()}
          />
        </View>
      );
    }

    harness.host.mount(() => (
      <NavigationStack<{ symbol?: string }>
        initialRoute="home"
        renderScreen={(entry) =>
          entry.route === 'home' ? (
            <HomeScreen />
          ) : (
            <DetailScreen symbol={entry.params.symbol ?? 'UNKNOWN'} />
          )
        }
      />
    ));

    expect(homeMounts).toBe(1);
    expect(capturedNav.depth()).toBe(1);
    expect(capturedNav.canGoBack()).toBe(false);
    expect(harness.host.triggerBack()).toBe(false);

    // Mutate local state on root screen before pushing
    incrementHomeCounter();
    incrementHomeCounter();
    harness.host.flush();
    const homeNodeId = harness.getNodeId('home-screen');
    const homeCounterId = harness.getNodeId('home-counter');
    expect(harness.texts.get(homeCounterId)).toBe('Count: 2');

    // Push BTC detail screen
    harness.host.dispatchNodeEvent(harness.getNodeId('push-btc-btn'), 'tap');
    harness.host.flush();

    expect(capturedNav.depth()).toBe(2);
    expect(capturedNav.canGoBack()).toBe(true);
    expect(capturedNav.activeEntry()?.route).toBe('detail');
    expect(capturedNav.activeEntry()?.params.symbol).toBe('BTC');
    expect(harness.testIds.has('detail-screen-BTC')).toBe(true);
    // Root screen was NOT unmounted or recreated!
    expect(homeMounts).toBe(1);
    expect(homeCleanups).toBe(0);
    expect(harness.getNodeId('home-screen')).toBe(homeNodeId);
    expect(harness.texts.get(homeCounterId)).toBe('Count: 2');

    // Backgrounded layer marked accessibilityHidden=1
    const homeLayerKey = capturedNav.entries()[0]!.key;
    expect(harness.a11yHidden.get(harness.getNodeId(`nav-stack-layer-${homeLayerKey}`))).toBe(1);

    // Push second detail screen (ETH) -> depth 3
    capturedNav.push('detail', { symbol: 'ETH' });
    harness.host.flush();
    expect(capturedNav.depth()).toBe(3);
    expect(harness.testIds.has('detail-screen-BTC')).toBe(true);
    expect(harness.testIds.has('detail-screen-ETH')).toBe(true);

    // Pop via hardware Back -> pops ETH only
    expect(harness.host.triggerBack()).toBe(true);
    harness.host.flush();
    expect(capturedNav.depth()).toBe(2);
    expect(capturedNav.activeEntry()?.params.symbol).toBe('BTC');
    expect(harness.testIds.has('detail-screen-ETH')).toBe(false);
    expect(harness.testIds.has('detail-screen-BTC')).toBe(true);
    expect(detailCleanups).toBe(1);

    // Push SOL, then popToRoot -> returns straight to home with preserved counter!
    capturedNav.push('detail', { symbol: 'SOL' });
    harness.host.flush();
    expect(capturedNav.depth()).toBe(3);

    capturedNav.popToRoot();
    harness.host.flush();
    expect(capturedNav.depth()).toBe(1);
    expect(capturedNav.canGoBack()).toBe(false);
    expect(harness.testIds.has('detail-screen-SOL')).toBe(false);
    expect(harness.testIds.has('detail-screen-BTC')).toBe(false);
    expect(homeMounts).toBe(1);
    expect(homeCleanups).toBe(0);
    expect(harness.getNodeId('home-screen')).toBe(homeNodeId);
    expect(harness.texts.get(homeCounterId)).toBe('Count: 2');
    expect(harness.a11yHidden.get(harness.getNodeId(`nav-stack-layer-${homeLayerKey}`))).toBe(0);
    expect(harness.host.triggerBack()).toBe(false);

    harness.host.destroy();
  });

  it('emits 90Hz NSA1 slide + parallax animations on push/pop and defers exiting screen unmount until anim:finish', async () => {
    const harness = createNavTestHarness();
    const engine = new AnimationEngine<NodeId>(harness.host.kernel, { mode: 'native' });
    const unmountedRoutes: string[] = [];
    let capturedNav!: NavigationContextValue;

    harness.host.mount(() => (
      <NavigationStack
        initialRoute="root"
        animation={{
          engine,
          viewport: { width: 393, height: 852 },
          flush: () => {
            harness.host.flush(false);
          },
          immediate: false,
        }}
        onEntryUnmount={(entry: NavStackEntry) => unmountedRoutes.push(entry.route)}
        renderScreen={(entry, nav) => {
          if (entry.route === 'root') capturedNav = nav;
          return (
            <View testID={`screen-${entry.route}`}>
              <Text>{entry.route}</Text>
            </View>
          );
        }}
      />
    ));

    const rootEntry = capturedNav.entries()[0]!;
    const rootLayerId = harness.getNodeId(`nav-stack-layer-${rootEntry.key}`);
    expect(rootEntry.nodeId).toBe(rootLayerId);

    // Push detail with slide transition -> submits NSA1 animations for BOTH entering & backgrounded layers
    const pushed = capturedNav.push('detail', {}, { transition: 'slide' });
    const detailLayerId = harness.getNodeId(`nav-stack-layer-${pushed.key}`);

    expect(capturedNav.isTransitioning()).toBe(true);
    expect(capturedNav.entries()[1]?.state).toBe('entering');
    expect(harness.animSubmits.length).toBe(2);
    expect(harness.animSubmits.map((s) => s.nodeId)).toEqual([detailLayerId, rootLayerId]);

    // Settle push native animations
    for (const sub of harness.animSubmits) {
      engine.handleNativeEvent(sub.animId, 'finish');
    }
    await Promise.resolve();
    await Promise.resolve();

    expect(capturedNav.isTransitioning()).toBe(false);
    expect(capturedNav.entries()[1]?.state).toBe('active');

    // Pop detail -> screen stays mounted in 'exiting' state while slide-out + parallax-back run
    const submitsBeforePop = harness.animSubmits.length;
    capturedNav.pop();

    expect(capturedNav.isTransitioning()).toBe(true);
    expect(capturedNav.entries()).toHaveLength(2);
    expect(capturedNav.entries()[1]?.state).toBe('exiting');
    expect(harness.testIds.has('screen-detail')).toBe(true);
    expect(unmountedRoutes).toEqual([]);

    const popSubmits = harness.animSubmits.slice(submitsBeforePop);
    expect(popSubmits.length).toBe(2);
    expect(popSubmits.map((s) => s.nodeId)).toEqual([detailLayerId, rootLayerId]);

    // Finish native animations -> exiting screen unmounts cleanly!
    for (const sub of popSubmits) {
      engine.handleNativeEvent(sub.animId, 'finish');
    }
    await Promise.resolve();
    await Promise.resolve();
    harness.host.flush();

    expect(capturedNav.isTransitioning()).toBe(false);
    expect(capturedNav.entries()).toHaveLength(1);
    expect(harness.testIds.has('screen-detail')).toBe(false);
    expect(unmountedRoutes).toEqual(['detail']);

    harness.host.destroy();
  });

  it('executes LIFO registerBackInterceptor modals/sheets before stack.pop()', () => {
    const harness = createNavTestHarness();
    let capturedNav!: NavigationContextValue;
    const events: string[] = [];

    harness.host.mount(() => (
      <NavigationStack
        initialRoute="home"
        renderScreen={(entry, nav) => {
          if (entry.route === 'home') capturedNav = nav;
          return <View testID={`screen-${entry.route}`} />;
        }}
      />
    ));

    capturedNav.push('detail');
    harness.host.flush();
    expect(capturedNav.depth()).toBe(2);

    // Register a sheet interceptor (simulating OrderSheetOverlay)
    const unregisterSheet = capturedNav.registerBackInterceptor(
      () => {
        events.push('sheet-closed');
        unregisterSheet();
        return true;
      },
      { priority: 100 },
    );

    // 1st hardware Back closes sheet, does NOT pop detail!
    expect(harness.host.triggerBack()).toBe(true);
    harness.host.flush();
    expect(events).toEqual(['sheet-closed']);
    expect(capturedNav.depth()).toBe(2);
    expect(harness.testIds.has('screen-detail')).toBe(true);

    // 2nd hardware Back pops detail back to home
    expect(harness.host.triggerBack()).toBe(true);
    harness.host.flush();
    expect(capturedNav.depth()).toBe(1);
    expect(harness.testIds.has('screen-detail')).toBe(false);

    // 3rd hardware Back at root returns false (exits app)
    expect(harness.host.triggerBack()).toBe(false);

    harness.host.destroy();
  });

  it('drives real AndroidX FragmentHost transactions, yields Back to FragmentManager, and syncs OS fragmentPop/fragmentDestroyed', () => {
    const harness = createNavTestHarness();
    const reg = getActiveWireRegistry() ?? syncWireRegistry();
    const fragHost = new FragmentHostController(harness.host.kernel, {
      flush: () => {
        harness.host.flush(false);
      },
      registerNodeValueListener: (id, cb) => harness.host.registerNodeValueListener(id, cb),
    });
    const commandPropId =
      reg.widgets[FRAGMENT_HOST_WIDGET_NAME]?.props['commandJson']?.propId ?? 2;

    const readCommands = (): FragmentHostCommand[] =>
      harness.dynamicProps
        .filter((p) => p.nodeId === fragHost.nodeId && p.propId === commandPropId)
        .map((p) => JSON.parse(p.value) as FragmentHostCommand);

    let capturedNav!: NavigationContextValue<{ symbol?: string }>;
    let homeMounts = 0;
    let detailCleanups = 0;

    function HomeScreen() {
      const nav = useNavigation<{ symbol?: string }>();
      capturedNav = nav;
      homeMounts += 1;
      return <View testID="frag-home-screen" />;
    }

    function DetailScreen(props: { symbol: string }) {
      onCleanup(() => {
        detailCleanups += 1;
      });
      return <View testID={`frag-detail-${props.symbol}`} />;
    }

    harness.host.mount(() => (
      <NavigationStack<{ symbol?: string }>
        testID="frag-deck"
        initialRoute="home"
        fragmentHost={fragHost}
        screenBackgroundColor="#07090E"
        renderScreen={(entry) =>
          entry.route === 'home' ? (
            <HomeScreen />
          ) : (
            <DetailScreen symbol={entry.params.symbol ?? 'BTC'} />
          )
        }
      />
    ));

    expect(capturedNav.isFragmentBacked).toBe(true);
    expect(homeMounts).toBe(1);

    // FragmentContainerView is mounted strictly on top of the staging container
    const deckId = harness.getNodeId('frag-deck');
    const deckChildren = [...harness.backend.getChildren(deckId)];
    expect(deckChildren[deckChildren.length - 1]).toBe(fragHost.nodeId);

    const rootEntry = capturedNav.entries()[0]!;
    const rootLayerId = harness.getNodeId(`nav-stack-layer-${rootEntry.key}`);
    expect(readCommands()).toContainEqual({
      op: 'setRoot',
      key: rootEntry.key,
      nodeId: rootLayerId,
    });

    // Push detail with Material 3 shared-axis-x -> emits FragmentTransaction push command
    const detailEntry = capturedNav.push('detail', { symbol: 'BTC' }, { transition: 'shared-axis-x' });
    const detailLayerId = harness.getNodeId(`nav-stack-layer-${detailEntry.key}`);
    expect(readCommands()).toContainEqual({
      op: 'push',
      key: detailEntry.key,
      nodeId: detailLayerId,
      transition: 'shared-axis-x',
      addToBackStack: true,
    });

    // When fragment-backed and no higher-priority JS interceptor is open, Back yields to AndroidX FragmentManager!
    expect(harness.host.triggerBack()).toBe(false);

    // Higher-priority JS interceptor still intercepts Back before FragmentManager
    let modalIntercepted = false;
    const unregModal = capturedNav.registerBackInterceptor(
      () => {
        modalIntercepted = true;
        unregModal();
        return true;
      },
      { priority: 100 },
    );
    expect(harness.host.triggerBack()).toBe(true);
    expect(modalIntercepted).toBe(true);
    expect(capturedNav.depth()).toBe(2);

    // Simulate OS FragmentManager Predictive Back pop -> fragmentPop then fragmentDestroyed
    harness.host.dispatchNodeValueEvent(
      fragHost.nodeId,
      'fragmentPop',
      JSON.stringify({
        key: detailEntry.key,
        nodeId: detailLayerId,
        remainingKeys: [rootEntry.key],
        backStackCount: 0,
      }),
    );
    harness.host.flush();
    expect(capturedNav.activeEntry()?.key).toBe(rootEntry.key);

    harness.host.dispatchNodeValueEvent(
      fragHost.nodeId,
      'fragmentDestroyed',
      JSON.stringify({
        key: detailEntry.key,
        nodeId: detailLayerId,
      }),
    );
    harness.host.flush();

    expect(capturedNav.depth()).toBe(1);
    expect(detailCleanups).toBe(1);
    expect(harness.testIds.has('frag-detail-BTC')).toBe(false);
    expect(homeMounts).toBe(1);
    expect(harness.testIds.has('frag-home-screen')).toBe(true);

    fragHost.dispose();
    harness.host.destroy();
  });
});
