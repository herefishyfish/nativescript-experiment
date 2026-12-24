import { Component, useEffect, useState, type ReactNode } from 'react';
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
  createNsReactHostContext,
  useNavigation,
  useOptionalNavigation,
  type AndroidRuntimeBridge,
  type FragmentHostCommand,
  type NavStackEntry,
  type NavigationContextValue,
} from '../src/index.js';

interface NavTestHarness {
  readonly host: ReturnType<typeof createNsReactHostContext>;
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

function createMockAndroidRuntime(hasFragmentHostSupport: boolean): AndroidRuntimeBridge {
  return {
    setRootNodeId() {},
    setUiEventListener() {},
    setBackPressListener() {},
    setNodeClickable() {},
    hasFragmentHostSupport: () => hasFragmentHostSupport,
    getViewportWidthDp: () => 393,
    getViewportHeightDp: () => 852,
  } as unknown as AndroidRuntimeBridge;
}

function createNavTestHarness(options?: {
  readonly androidRuntime?: AndroidRuntimeBridge | null;
}): NavTestHarness {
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

  const host = createNsReactHostContext({
    kernel,
    viewport: { width: 393, height: 852 },
    androidRuntime: options?.androidRuntime ?? null,
    useNativeUiBackend: false,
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

class TestErrorBoundary extends Component<
  { readonly onError: (err: Error) => void; readonly children?: ReactNode },
  { readonly hasError: boolean }
> {
  override state = { hasError: false };

  static getDerivedStateFromError(): { hasError: boolean } {
    return { hasError: true };
  }

  override componentDidCatch(error: Error): void {
    this.props.onError(error);
  }

  override render(): ReactNode {
    if (this.state.hasError) return null;
    return this.props.children ?? null;
  }
}

async function flushReactTimers(ms = 10): Promise<void> {
  await new Promise((resolve) => setTimeout(resolve, ms));
}

describe('@ns-experiment/react <NavigationStack> & useNavigation()', () => {
  it('returns null from useOptionalNavigation() and throws from useNavigation() outside <NavigationStack>', () => {
    const harness = createNavTestHarness();
    let optionalVal: NavigationContextValue | null | undefined = undefined;

    function Probe() {
      optionalVal = useOptionalNavigation();
      return <View testID="outside-probe" />;
    }

    harness.host.render(<Probe />);
    expect(optionalVal).toBeNull();

    function ThrowingProbe() {
      useNavigation();
      return <View />;
    }

    let caught: Error | null = null;
    harness.host.render(
      <TestErrorBoundary
        onError={(err) => {
          caught = err;
        }}
      >
        <ThrowingProbe />
      </TestErrorBoundary>,
    );
    expect(caught).toBeInstanceOf(Error);
    expect((caught as unknown as Error).message).toContain('useNavigation()');

    harness.host.destroy();
  });

  it('keeps backgrounded screens mounted with preserved React state & kernel NodeIds across push/pop/replace/popToRoot/clearHistory', () => {
    const harness = createNavTestHarness();
    let homeMounts = 0;
    let homeCleanups = 0;
    let detailCleanups = 0;
    let capturedNav!: NavigationContextValue<{ symbol?: string }>;
    let incrementHomeCounter!: () => void;

    function HomeScreen() {
      const nav = useNavigation<{ symbol?: string }>();
      capturedNav = nav;
      const [count, setCount] = useState(0);
      incrementHomeCounter = () => setCount((n) => n + 1);

      useEffect(() => {
        homeMounts += 1;
        return () => {
          homeCleanups += 1;
        };
      }, []);

      return (
        <View testID="home-screen">
          <Text testID="home-counter" text={`Count: ${count}`} />
          <View
            testID="push-btc-btn"
            onTap={() => nav.push('detail', { symbol: 'BTC' })}
          />
        </View>
      );
    }

    function DetailScreen({ symbol }: { readonly symbol: string }) {
      const nav = useNavigation<{ symbol?: string }>();
      capturedNav = nav;
      useEffect(() => {
        return () => {
          detailCleanups += 1;
        };
      }, []);

      return (
        <View testID={`detail-screen-${symbol}`}>
          <Text testID={`detail-title-${symbol}`} text={symbol} />
          <View
            testID={`detail-back-${symbol}`}
            onTap={() => nav.pop()}
          />
        </View>
      );
    }

    harness.host.render(
      <NavigationStack<{ symbol?: string }>
        initialRoute="home"
        renderScreen={(entry, nav) => {
          capturedNav = nav;
          return entry.route === 'home' ? (
            <HomeScreen />
          ) : (
            <DetailScreen symbol={entry.params.symbol ?? 'UNKNOWN'} />
          );
        }}
      />,
    );

    expect(homeMounts).toBe(1);
    expect(capturedNav.depth).toBe(1);
    expect(capturedNav.canGoBack).toBe(false);
    expect(harness.host.triggerBack()).toBe(false);

    // Mutate local React state on root screen before pushing
    harness.host.flushSync(() => {
      incrementHomeCounter();
      incrementHomeCounter();
    });
    harness.host.flush();
    const homeNodeId = harness.getNodeId('home-screen');
    const homeCounterId = harness.getNodeId('home-counter');
    expect(harness.texts.get(homeCounterId)).toBe('Count: 2');

    // Push BTC detail screen via native tap
    harness.host.dispatchNodeEvent(harness.getNodeId('push-btc-btn'), 'tap');
    harness.host.flush();

    expect(capturedNav.depth).toBe(2);
    expect(capturedNav.canGoBack).toBe(true);
    expect(capturedNav.activeEntry?.route).toBe('detail');
    expect(capturedNav.activeEntry?.params.symbol).toBe('BTC');
    expect(harness.testIds.has('detail-screen-BTC')).toBe(true);

    // Root screen was NOT unmounted or recreated!
    expect(homeMounts).toBe(1);
    expect(homeCleanups).toBe(0);
    expect(harness.getNodeId('home-screen')).toBe(homeNodeId);
    expect(harness.texts.get(homeCounterId)).toBe('Count: 2');

    // Backgrounded layer marked accessibilityHidden=1
    const homeLayerKey = capturedNav.entries[0]!.key;
    expect(harness.a11yHidden.get(harness.getNodeId(`nav-stack-layer-${homeLayerKey}`))).toBe(1);

    // Push second detail screen (ETH) -> depth 3
    harness.host.flushSync(() => {
      capturedNav.push('detail', { symbol: 'ETH' });
    });
    harness.host.flush();
    expect(capturedNav.depth).toBe(3);
    expect(harness.testIds.has('detail-screen-BTC')).toBe(true);
    expect(harness.testIds.has('detail-screen-ETH')).toBe(true);

    // Replace ETH with DOGE -> depth stays 3, ETH unmounts
    harness.host.flushSync(() => {
      capturedNav.replace('detail', { symbol: 'DOGE' });
    });
    harness.host.flush();
    expect(capturedNav.depth).toBe(3);
    expect(capturedNav.activeEntry?.params.symbol).toBe('DOGE');
    expect(harness.testIds.has('detail-screen-ETH')).toBe(false);
    expect(harness.testIds.has('detail-screen-DOGE')).toBe(true);
    expect(detailCleanups).toBe(1);

    // Pop via hardware Back -> pops DOGE only
    expect(harness.host.triggerBack()).toBe(true);
    harness.host.flush();
    expect(capturedNav.depth).toBe(2);
    expect(capturedNav.activeEntry?.params.symbol).toBe('BTC');
    expect(harness.testIds.has('detail-screen-DOGE')).toBe(false);
    expect(harness.testIds.has('detail-screen-BTC')).toBe(true);
    expect(detailCleanups).toBe(2);

    // Push SOL, then popToRoot -> returns straight to home with preserved counter!
    harness.host.flushSync(() => {
      capturedNav.push('detail', { symbol: 'SOL' });
    });
    harness.host.flush();
    expect(capturedNav.depth).toBe(3);

    harness.host.flushSync(() => {
      capturedNav.popToRoot();
    });
    harness.host.flush();
    expect(capturedNav.depth).toBe(1);
    expect(capturedNav.canGoBack).toBe(false);
    expect(harness.testIds.has('detail-screen-SOL')).toBe(false);
    expect(harness.testIds.has('detail-screen-BTC')).toBe(false);
    expect(homeMounts).toBe(1);
    expect(homeCleanups).toBe(0);
    expect(harness.getNodeId('home-screen')).toBe(homeNodeId);
    expect(harness.texts.get(homeCounterId)).toBe('Count: 2');
    expect(harness.a11yHidden.get(harness.getNodeId(`nav-stack-layer-${homeLayerKey}`))).toBe(0);
    expect(harness.host.triggerBack()).toBe(false);

    // Push ADA then clearHistory -> ADA becomes sole root, home unmounts
    harness.host.flushSync(() => {
      capturedNav.push('detail', { symbol: 'ADA' });
    });
    harness.host.flush();
    expect(capturedNav.depth).toBe(2);

    harness.host.flushSync(() => {
      capturedNav.clearHistory();
    });
    harness.host.flush();
    expect(capturedNav.depth).toBe(1);
    expect(capturedNav.activeEntry?.params.symbol).toBe('ADA');
    expect(homeCleanups).toBe(1);

    harness.host.destroy();
  });

  it('emits 90Hz NSA1 slide + parallax animations on push/pop and defers exiting screen unmount until anim:finish', async () => {
    const harness = createNavTestHarness();
    const engine = new AnimationEngine<NodeId>(harness.host.kernel, { mode: 'native' });
    const unmountedRoutes: string[] = [];
    let capturedNav!: NavigationContextValue;

    harness.host.render(
      <NavigationStack
        initialRoute="root"
        animation={{
          engine,
          viewport: { width: 393, height: 852 },
          flush: () => {
            harness.host.hostConfig.flush();
          },
          immediate: false,
        }}
        onEntryUnmount={(entry: NavStackEntry) => unmountedRoutes.push(entry.route)}
        renderScreen={(entry, nav) => {
          if (entry.route === 'root') capturedNav = nav;
          return (
            <View testID={`screen-${entry.route}`}>
              <Text text={entry.route} />
            </View>
          );
        }}
      />,
    );

    const rootEntry = capturedNav.entries[0]!;
    const rootLayerId = harness.getNodeId(`nav-stack-layer-${rootEntry.key}`);
    expect(rootEntry.nodeId).toBe(rootLayerId);

    // Push detail with slide transition -> submits NSA1 animations for BOTH entering & backgrounded layers
    let pushed!: NavStackEntry;
    harness.host.flushSync(() => {
      pushed = capturedNav.push('detail', {}, { transition: 'slide' });
    });
    harness.host.flush();
    const detailLayerId = harness.getNodeId(`nav-stack-layer-${pushed.key}`);

    expect(capturedNav.isTransitioning).toBe(true);
    expect(capturedNav.entries[1]?.state).toBe('entering');
    expect(harness.animSubmits.length).toBe(2);
    expect(harness.animSubmits.map((s) => s.nodeId)).toEqual([detailLayerId, rootLayerId]);

    // Settle push native animations
    for (const sub of harness.animSubmits) {
      engine.handleNativeEvent(sub.animId, 'finish');
    }
    await flushReactTimers();
    harness.host.flush();

    expect(capturedNav.isTransitioning).toBe(false);
    expect(capturedNav.entries[1]?.state).toBe('active');

    // Pop detail -> screen stays mounted in 'exiting' state while slide-out + parallax-back run
    const submitsBeforePop = harness.animSubmits.length;
    harness.host.flushSync(() => {
      capturedNav.pop();
    });
    harness.host.flush();

    expect(capturedNav.isTransitioning).toBe(true);
    expect(capturedNav.entries).toHaveLength(2);
    expect(capturedNav.entries[1]?.state).toBe('exiting');
    expect(harness.testIds.has('screen-detail')).toBe(true);
    expect(unmountedRoutes).toEqual([]);

    const popSubmits = harness.animSubmits.slice(submitsBeforePop);
    expect(popSubmits.length).toBe(2);
    expect(popSubmits.map((s) => s.nodeId)).toEqual([detailLayerId, rootLayerId]);

    // Finish native animations -> exiting screen unmounts cleanly!
    for (const sub of popSubmits) {
      engine.handleNativeEvent(sub.animId, 'finish');
    }
    await flushReactTimers();
    harness.host.flush();

    expect(capturedNav.isTransitioning).toBe(false);
    expect(capturedNav.entries).toHaveLength(1);
    expect(harness.testIds.has('screen-detail')).toBe(false);
    expect(unmountedRoutes).toEqual(['detail']);

    harness.host.destroy();
  });

  it('executes priority + LIFO registerBackInterceptor overlays before stack.pop()', () => {
    const harness = createNavTestHarness();
    let capturedNav!: NavigationContextValue;
    const events: string[] = [];

    harness.host.render(
      <NavigationStack
        initialRoute="home"
        renderScreen={(entry, nav) => {
          if (entry.route === 'home') capturedNav = nav;
          return <View testID={`screen-${entry.route}`} />;
        }}
      />,
    );

    harness.host.flushSync(() => {
      capturedNav.push('detail');
    });
    harness.host.flush();
    expect(capturedNav.depth).toBe(2);

    // Register ActionSheet (priority 150) and two same-priority overlays (200) to verify priority + LIFO
    const unregSheet = capturedNav.registerBackInterceptor(
      () => {
        events.push('sheet-closed');
        unregSheet();
        return true;
      },
      { priority: 150 },
    );
    const unregLightboxA = capturedNav.registerBackInterceptor(
      () => {
        events.push('lightbox-A-closed');
        unregLightboxA();
        return true;
      },
      { priority: 200 },
    );
    const unregLightboxB = capturedNav.registerBackInterceptor(
      () => {
        events.push('lightbox-B-closed');
        unregLightboxB();
        return true;
      },
      { priority: 200 },
    );

    // 1st Back -> Lightbox B (highest priority, most recent LIFO)
    expect(harness.host.triggerBack()).toBe(true);
    expect(events).toEqual(['lightbox-B-closed']);
    expect(capturedNav.depth).toBe(2);

    // 2nd Back -> Lightbox A
    expect(harness.host.triggerBack()).toBe(true);
    expect(events).toEqual(['lightbox-B-closed', 'lightbox-A-closed']);
    expect(capturedNav.depth).toBe(2);

    // 3rd Back -> ActionSheet
    expect(harness.host.triggerBack()).toBe(true);
    expect(events).toEqual(['lightbox-B-closed', 'lightbox-A-closed', 'sheet-closed']);
    expect(capturedNav.depth).toBe(2);
    expect(harness.testIds.has('screen-detail')).toBe(true);

    // 4th Back -> pops detail screen back to home
    expect(harness.host.triggerBack()).toBe(true);
    harness.host.flush();
    expect(capturedNav.depth).toBe(1);
    expect(harness.testIds.has('screen-detail')).toBe(false);

    // 5th Back at root -> returns false (exits app)
    expect(harness.host.triggerBack()).toBe(false);

    harness.host.destroy();
  });

  it('auto-attaches native AndroidX FragmentHost when available, yields Back to FragmentManager, and syncs OS fragmentPop/fragmentDestroyed', () => {
    const mockAndroidRuntime = createMockAndroidRuntime(true);

    const harness = createNavTestHarness({ androidRuntime: mockAndroidRuntime });
    const reg = getActiveWireRegistry() ?? syncWireRegistry();
    const commandPropId =
      reg.widgets[FRAGMENT_HOST_WIDGET_NAME]?.props['commandJson']?.propId ?? 2;

    let capturedNav!: NavigationContextValue<{ actor?: string }>;
    let homeMounts = 0;
    let detailCleanups = 0;

    function HomeScreen() {
      const nav = useNavigation<{ actor?: string }>();
      capturedNav = nav;
      useEffect(() => {
        homeMounts += 1;
      }, []);
      return <View testID="frag-home-screen" />;
    }

    function DetailScreen({ actor }: { readonly actor: string }) {
      useEffect(() => {
        return () => {
          detailCleanups += 1;
        };
      }, []);
      return <View testID={`frag-detail-${actor}`} />;
    }

    harness.host.render(
      <NavigationStack<{ actor?: string }>
        testID="frag-deck"
        initialRoute="home"
        screenBackgroundColor="#0F172A"
        renderScreen={(entry) =>
          entry.route === 'home' ? (
            <HomeScreen />
          ) : (
            <DetailScreen actor={entry.params.actor ?? 'bsky.app'} />
          )
        }
      />,
    );

    expect(capturedNav.isFragmentBacked).toBe(true);
    expect(capturedNav.fragmentHost).not.toBeNull();
    expect(homeMounts).toBe(1);

    const fragHost = capturedNav.fragmentHost!;
    const readCommands = (): FragmentHostCommand[] =>
      harness.dynamicProps
        .filter((p) => p.nodeId === fragHost.nodeId && p.propId === commandPropId)
        .map((p) => JSON.parse(p.value) as FragmentHostCommand);

    // FragmentContainerView is mounted strictly on top of the staging container
    const deckId = harness.getNodeId('frag-deck');
    const deckChildren = [...harness.backend.getChildren(deckId)];
    expect(deckChildren[deckChildren.length - 1]).toBe(fragHost.nodeId);

    const rootEntry = capturedNav.entries[0]!;
    const rootLayerId = harness.getNodeId(`nav-stack-layer-${rootEntry.key}`);
    expect(readCommands()).toContainEqual({
      op: 'setRoot',
      key: rootEntry.key,
      nodeId: rootLayerId,
    });

    // Push detail with Material 3 shared-axis-x -> emits FragmentTransaction push command
    let detailEntry!: NavStackEntry<{ actor?: string }>;
    harness.host.flushSync(() => {
      detailEntry = capturedNav.push(
        'detail',
        { actor: 'alice.bsky.social' },
        { transition: 'shared-axis-x' },
      );
    });
    harness.host.flush();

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

    // Higher-priority JS overlay interceptor still intercepts Back before FragmentManager
    let sheetIntercepted = false;
    const unregSheet = capturedNav.registerBackInterceptor(
      () => {
        sheetIntercepted = true;
        unregSheet();
        return true;
      },
      { priority: 150 },
    );
    expect(harness.host.triggerBack()).toBe(true);
    expect(sheetIntercepted).toBe(true);
    expect(capturedNav.depth).toBe(2);

    // Next Back yields to FragmentManager again
    expect(harness.host.triggerBack()).toBe(false);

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
    expect(capturedNav.activeEntry?.key).toBe(rootEntry.key);

    harness.host.dispatchNodeValueEvent(
      fragHost.nodeId,
      'fragmentDestroyed',
      JSON.stringify({
        key: detailEntry.key,
        nodeId: detailLayerId,
      }),
    );
    harness.host.flush();

    expect(capturedNav.depth).toBe(1);
    expect(detailCleanups).toBe(1);
    expect(harness.testIds.has('frag-detail-alice.bsky.social')).toBe(false);
    expect(homeMounts).toBe(1);
    expect(harness.testIds.has('frag-home-screen')).toBe(true);

    harness.host.destroy();
  });

  it('falls back cleanly to headless non-fragment stack when useNativeFragments={false} or host lacks FragmentHost', () => {
    const mockAndroidRuntime = createMockAndroidRuntime(true);

    const harness = createNavTestHarness({ androidRuntime: mockAndroidRuntime });
    let capturedNav!: NavigationContextValue;

    harness.host.render(
      <NavigationStack
        key="fallback-stack"
        initialRoute="home"
        useNativeFragments={false}
        renderScreen={(entry, nav) => {
          if (entry.route === 'home') capturedNav = nav;
          return <View testID={`fallback-${entry.route}`} />;
        }}
      />,
    );

    expect(capturedNav.isFragmentBacked).toBe(false);
    expect(capturedNav.fragmentHost).toBeNull();

    // Explicit FragmentHostController prop still works when passed directly
    const explicitHost = new FragmentHostController(harness.host.kernel, {
      flush: () => {
        harness.host.hostConfig.flush();
      },
      registerNodeValueListener: (id, cb) => harness.host.registerNodeValueListener(id, cb),
    });

    harness.host.render(
      <NavigationStack
        key="explicit-stack"
        initialRoute="root"
        fragmentHost={explicitHost}
        renderScreen={(entry, nav) => {
          if (entry.route === 'root') capturedNav = nav;
          return <View testID={`explicit-${entry.route}`} />;
        }}
      />,
    );

    expect(capturedNav.isFragmentBacked).toBe(true);
    expect(capturedNav.fragmentHost).toBe(explicitHost);

    explicitHost.dispose();
    harness.host.destroy();
  });
});
