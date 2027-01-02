import {
  createContext,
  createElement,
  useCallback,
  useContext,
  useEffect,
  useLayoutEffect,
  useMemo,
  useRef,
  useState,
  type ReactElement,
  type ReactNode,
} from 'react';
import { applyPropToKernel } from '@ns-experiment/host';
import {
  HostVisibility,
  WidgetOpcode,
  appendChild,
  destroyNode,
  removeChild,
  setHostVisibility,
  type NodeId,
} from '@ns-experiment/kernel';
import {
  ACTION_BAR_EVENTS,
  ACTION_BAR_WIDGET_NAME,
  ActionBarController,
  ActionBarWidget,
  FRAGMENT_HOST_EVENTS,
  FRAGMENT_HOST_WIDGET_NAME,
  FragmentHostController,
  FragmentHostWidget,
  M3_EMPHASIZED_ACCELERATE,
  M3_EMPHASIZED_DECELERATE,
  NavBackCoordinator,
  NavigationStackController,
  SPRING_SCREEN,
  SPRING_SHEET,
  animateStackTransition,
  dispatchActionBarEvent,
  dispatchFragmentHostEvent,
  getStackAnimationEngine,
  isNativeFragmentHostAvailable,
  transitionToWireCode,
  type ActionBarActionItem,
  type ActionBarEventName,
  type ActionBarOptions,
  type FragmentActiveEvent,
  type FragmentDestroyedEvent,
  type FragmentHostCommand,
  type FragmentHostEventName,
  type FragmentHostOptions,
  type FragmentHostSupportProbe,
  type FragmentPopEvent,
  type NavBackAttachStackOptions,
  type NavBackHost,
  type NavBackInterceptor,
  type NavBackRegistrationOptions,
  type NavClearHistoryOptions,
  type NavEntryState,
  type NavHostAdapter,
  type NavInitialEntry,
  type NavPopOptions,
  type NavPushOptions,
  type NavReplaceOptions,
  type NavStackAnimationOptions,
  type NavStackEntry,
  type NavStackListener,
  type NavTransitionContext,
  type NavTransitionDirection,
  type NavTransitionType,
  type NavigationStackControllerOptions,
  type StackTransitionHandle,
  type StackTransitionOptions,
} from '@ns-experiment/widget-navigation';
import type { NsReactStyle } from './jsx.js';
import type { NsReactInstance } from './reconciler.js';
import { useNsReactHost } from './runtime.js';

export {
  ACTION_BAR_EVENTS,
  ACTION_BAR_WIDGET_NAME,
  ActionBarController,
  ActionBarWidget,
  FRAGMENT_HOST_EVENTS,
  FRAGMENT_HOST_WIDGET_NAME,
  FragmentHostController,
  FragmentHostWidget,
  M3_EMPHASIZED_ACCELERATE,
  M3_EMPHASIZED_DECELERATE,
  NavBackCoordinator,
  NavigationStackController,
  SPRING_SCREEN,
  SPRING_SHEET,
  animateStackTransition,
  dispatchActionBarEvent,
  dispatchFragmentHostEvent,
  getStackAnimationEngine,
  isNativeFragmentHostAvailable,
  transitionToWireCode,
  type ActionBarActionItem,
  type ActionBarEventName,
  type ActionBarOptions,
  type FragmentActiveEvent,
  type FragmentDestroyedEvent,
  type FragmentHostCommand,
  type FragmentHostEventName,
  type FragmentHostOptions,
  type FragmentHostSupportProbe,
  type FragmentPopEvent,
  type NavBackAttachStackOptions,
  type NavBackHost,
  type NavBackInterceptor,
  type NavBackRegistrationOptions,
  type NavClearHistoryOptions,
  type NavEntryState,
  type NavHostAdapter,
  type NavInitialEntry,
  type NavPopOptions,
  type NavPushOptions,
  type NavReplaceOptions,
  type NavStackAnimationOptions,
  type NavStackEntry,
  type NavStackListener,
  type NavTransitionContext,
  type NavTransitionDirection,
  type NavTransitionType,
  type NavigationStackControllerOptions,
  type StackTransitionHandle,
  type StackTransitionOptions,
};

export interface NavigationContextValue<TParams = Record<string, unknown>> {
  readonly controller: NavigationStackController<TParams>;
  readonly backCoordinator: NavBackCoordinator;
  readonly fragmentHost: FragmentHostController | null;
  readonly isFragmentBacked: boolean;
  readonly entries: readonly NavStackEntry<TParams>[];
  readonly activeEntry: NavStackEntry<TParams> | null;
  readonly canGoBack: boolean;
  readonly depth: number;
  readonly isTransitioning: boolean;
  push(route: string, params?: TParams, options?: NavPushOptions): NavStackEntry<TParams>;
  pop(count?: number, options?: NavPopOptions): NavStackEntry<TParams> | null;
  replace(route: string, params?: TParams, options?: NavReplaceOptions): NavStackEntry<TParams>;
  popToRoot(options?: NavPopOptions): NavStackEntry<TParams> | null;
  clearHistory(options?: NavClearHistoryOptions): readonly NavStackEntry<TParams>[];
  registerBackInterceptor(
    interceptor: NavBackInterceptor,
    options?: NavBackRegistrationOptions,
  ): () => void;
  handleBack(): boolean;
}

export type NavigationScreenRenderer<TParams = Record<string, unknown>> = (
  entry: NavStackEntry<TParams>,
  navigation: NavigationContextValue<TParams>,
) => ReactNode;

export interface NavigationStackProps<TParams = Record<string, unknown>> {
  /** Initial root route name (ignored when `controller` or `initialEntries` is provided). */
  readonly initialRoute?: string | undefined;
  /** Initial root route params (used with `initialRoute`). */
  readonly initialParams?: TParams | undefined;
  /** Initial stack entries (bottom-to-top, ignored when `controller` is provided). */
  readonly initialEntries?: readonly NavInitialEntry<TParams>[] | undefined;
  /** Optional externally managed `NavigationStackController`. */
  readonly controller?: NavigationStackController<TParams> | undefined;
  /** Optional externally managed `NavBackCoordinator` shared with sibling overlays/modals. */
  readonly backCoordinator?: NavBackCoordinator | undefined;
  /** Optional externally constructed `"ns/FragmentHost"` controller. */
  readonly fragmentHost?: FragmentHostController | undefined;
  /**
   * Automatically attach a native AndroidX `"ns/FragmentHost"` (`NsPageFragment` +
   * `FragmentTransaction` + OS Predictive Back) when running on an Android host
   * with `NsFragmentHostPlugin` registered. Default: `true`.
   */
  readonly useNativeFragments?: boolean | undefined;
  /** Default transition when push/pop does not specify one. Default: `'slide'`. */
  readonly defaultTransition?: NavTransitionType | undefined;
  /** Allow popping the final screen so the stack can become empty. Default: `false`. */
  readonly allowEmpty?: boolean | undefined;
  /** Minimum stack depth retained on pop. */
  readonly minDepth?: number | undefined;
  /** Set `false` to disable transition animations. Default: `true`. */
  readonly animated?: boolean | undefined;
  /** Optional built-in `"NSA1"` animation options override. */
  readonly animation?: NavStackAnimationOptions | undefined;
  /** Safety timeout (ms) if a native `"NSA1"` finish event never arrives. Default: `650`. */
  readonly fallbackTimeoutMs?: number | undefined;
  /** Optional opaque background color applied to each screen layer wrapper. */
  readonly screenBackgroundColor?: string | number | undefined;
  /** Optional container style merged onto the stack deck root `<View>`. */
  readonly style?: NsReactStyle | undefined;
  /** Test identifier for the stack deck container. Default: `'ns-navigation-stack'`. */
  readonly testID?: string | undefined;
  /** Called once when an entry finishes unmounting from the stack. */
  readonly onEntryUnmount?: ((entry: NavStackEntry<TParams>) => void) | undefined;
  /** Called whenever the stack mutates (`activeEntry`, `entries`). */
  readonly onChange?:
    | ((
        activeEntry: NavStackEntry<TParams> | null,
        entries: readonly NavStackEntry<TParams>[],
      ) => void)
    | undefined;
  /** Screen renderer callback `(entry, nav) => ReactNode`. */
  readonly renderScreen?: NavigationScreenRenderer<TParams> | undefined;
  /** Alternative children-as-function screen renderer `(entry, nav) => ReactNode`. */
  readonly children?: NavigationScreenRenderer<TParams> | undefined;
}

export const NavigationStackContext = createContext<NavigationContextValue<any> | null>(null);

/** Returns the nearest enclosing `<NavigationStack>` context or `null` if none exists. */
export function useOptionalNavigation<
  TParams = Record<string, unknown>,
>(): NavigationContextValue<TParams> | null {
  return useContext(NavigationStackContext) as NavigationContextValue<TParams> | null;
}

/**
 * Returns the nearest enclosing `<NavigationStack>` navigation controller & reactive state.
 * Throws if invoked outside a `<NavigationStack>` tree.
 */
export function useNavigation<
  TParams = Record<string, unknown>,
>(): NavigationContextValue<TParams> {
  const ctx = useOptionalNavigation<TParams>();
  if (!ctx) {
    throw new Error(
      '@ns-experiment/react: useNavigation() must be called inside a <NavigationStack> component.',
    );
  }
  return ctx;
}

interface StackSnapshot<TParams> {
  readonly entries: readonly NavStackEntry<TParams>[];
  readonly activeEntry: NavStackEntry<TParams> | null;
  readonly canGoBack: boolean;
  readonly depth: number;
  readonly isTransitioning: boolean;
  readonly isFragmentBacked: boolean;
}

function readSnapshot<TParams>(
  controller: NavigationStackController<TParams>,
): StackSnapshot<TParams> {
  return {
    entries: controller.entries,
    activeEntry: controller.activeEntry,
    canGoBack: controller.canGoBack,
    depth: controller.depth,
    isTransitioning: controller.isTransitioning,
    isFragmentBacked: controller.isFragmentBacked,
  };
}

function snapshotsEqual<TParams>(
  a: StackSnapshot<TParams>,
  b: StackSnapshot<TParams>,
): boolean {
  return (
    a.entries === b.entries &&
    a.activeEntry === b.activeEntry &&
    a.canGoBack === b.canGoBack &&
    a.depth === b.depth &&
    a.isTransitioning === b.isTransitioning &&
    a.isFragmentBacked === b.isFragmentBacked
  );
}

const FULL_BOUNDS_STYLE: NsReactStyle = Object.freeze({
  position: 'absolute',
  left: 0,
  top: 0,
  right: 0,
  bottom: 0,
  width: '100%',
  height: '100%',
  overflow: 'hidden',
});

interface NavigationStackLayerProps<TParams> {
  readonly entry: NavStackEntry<TParams>;
  readonly isOverlayLayer: boolean;
  readonly isFragmentBacked: boolean;
  readonly screenBackgroundColor: string | number | undefined;
  readonly navContext: NavigationContextValue<TParams>;
  readonly renderScreen: NavigationScreenRenderer<TParams> | undefined;
  readonly onLayerMount: (entryKey: string, nodeId: NodeId) => void;
  readonly onLayerUnmount: (entryKey: string) => void;
}

const NOOP_TAP = (): void => {};

function NavigationStackLayer<TParams>({
  entry,
  isOverlayLayer,
  isFragmentBacked,
  screenBackgroundColor,
  navContext,
  renderScreen,
  onLayerMount,
  onLayerUnmount,
}: NavigationStackLayerProps<TParams>): ReactElement {
  const layerRef = useRef<NsReactInstance | null>(null);
  const entryKey = entry.key;

  useLayoutEffect(() => {
    const node = layerRef.current;
    if (node) {
      onLayerMount(entryKey, node.id);
    }
    return () => {
      onLayerUnmount(entryKey);
    };
  }, [entryKey, onLayerMount, onLayerUnmount]);

  const isHiddenFromA11y = entry.state === 'backgrounded' || entry.state === 'exiting';

  const layerStyle = useMemo<NsReactStyle>(
    () => ({
      position: 'absolute',
      left: 0,
      top: 0,
      right: 0,
      bottom: 0,
      width: '100%',
      height: '100%',
      flexDirection: 'column',
      overflow: 'hidden',
      ...(screenBackgroundColor !== undefined ? { backgroundColor: screenBackgroundColor } : {}),
    }),
    [screenBackgroundColor],
  );

  return createElement(
    'view',
    {
      ref: layerRef,
      testID: `nav-stack-layer-${entryKey}`,
      accessibilityHidden: isHiddenFromA11y,
      // Absorb stray taps on pushed overlay screens in non-fragment mode so they cannot
      // fall through to backgrounded screens underneath.
      onTap: !isFragmentBacked && isOverlayLayer ? NOOP_TAP : undefined,
      style: layerStyle,
    },
    renderScreen ? renderScreen(entry, navContext) : null,
  );
}

interface StackRuntimeBundle<TParams> {
  readonly controller: NavigationStackController<TParams>;
  readonly backCoordinator: NavBackCoordinator;
  readonly fragmentHost: FragmentHostController | null;
  readonly ownsController: boolean;
  readonly ownsBackCoordinator: boolean;
  readonly ownsFragmentHost: boolean;
}

/**
 * NativeScript Next React 19 mobile navigation stack.
 *
 * On Android hosts with `NsFragmentHostPlugin` registered, automatically attaches a
 * real AndroidX `"ns/FragmentHost"` (`FragmentContainerView` + `NsPageFragment` +
 * `FragmentTransaction` + OS Fragment Predictive Back). In headless Vitest or non-fragment
 * hosts, keeps backgrounded screens mounted in an absolute-positioned stack deck and runs
 * 90Hz Choreographer `"NSA1"` transitions via `@ns-experiment/widget-navigation`.
 */
export function NavigationStack<TParams = Record<string, unknown>>(
  props: NavigationStackProps<TParams>,
): ReactElement {
  const host = useNsReactHost();
  const deckRef = useRef<NsReactInstance | null>(null);
  const layerNodesRef = useRef<Map<string, NodeId>>(new Map());
  const fragmentHostAttachedRef = useRef(false);

  const onEntryUnmountRef = useRef(props.onEntryUnmount);
  onEntryUnmountRef.current = props.onEntryUnmount;

  const onChangeRef = useRef(props.onChange);
  onChangeRef.current = props.onChange;

  const bundleRef = useRef<StackRuntimeBundle<TParams> | null>(null);
  if (bundleRef.current === null) {
    const ownsController = !props.controller;
    const ownsBackCoordinator = !props.backCoordinator;

    let ownsFragmentHost = false;
    let fragmentHost: FragmentHostController | null = props.fragmentHost ?? null;
    if (
      !fragmentHost &&
      props.useNativeFragments !== false &&
      host &&
      isNativeFragmentHostAvailable(host)
    ) {
      fragmentHost = new FragmentHostController(host.kernel, {
        backgroundColor: props.screenBackgroundColor,
        flush: () => {
          host.hostConfig.flush();
        },
        registerNodeValueListener: (nodeId, listener) =>
          host.registerNodeValueListener(nodeId, listener),
      });
      ownsFragmentHost = true;
    }

    const animationOptions: NavStackAnimationOptions | undefined =
      props.animation ??
      (host
        ? {
            host,
            flush: () => {
              host.hostConfig.flush();
            },
            ...(props.animated === false ? { immediate: true } : {}),
            fallbackTimeoutMs: props.fallbackTimeoutMs ?? 650,
          }
        : undefined);

    const controller: NavigationStackController<TParams> =
      props.controller ??
      new NavigationStackController<TParams>({
        ...(props.initialEntries
          ? { initialEntries: props.initialEntries }
          : props.initialRoute !== undefined
            ? {
                initialEntry: {
                  route: props.initialRoute,
                  params: props.initialParams,
                },
              }
            : {}),
        defaultTransition:
          props.animated === false ? 'none' : (props.defaultTransition ?? 'slide'),
        allowEmpty: props.allowEmpty,
        minDepth: props.minDepth,
        onEntryUnmount: (entry) => {
          onEntryUnmountRef.current?.(entry);
        },
        animation: animationOptions,
        ...(fragmentHost ? { fragmentHost } : {}),
      });

    if (props.controller && fragmentHost && !controller.isFragmentBacked) {
      controller.attachFragmentHost(fragmentHost);
    }

    const backCoordinator: NavBackCoordinator =
      props.backCoordinator ?? new NavBackCoordinator(host);
    if (host) {
      backCoordinator.bindHost(host);
    }

    bundleRef.current = {
      controller,
      backCoordinator,
      fragmentHost,
      ownsController,
      ownsBackCoordinator,
      ownsFragmentHost,
    };
  }

  const stagingRef = useRef<NsReactInstance | null>(null);
  const {
    controller,
    backCoordinator,
    fragmentHost,
    ownsController,
    ownsBackCoordinator,
    ownsFragmentHost,
  } = bundleRef.current;

  const [snapshot, setSnapshot] = useState<StackSnapshot<TParams>>(() =>
    readSnapshot(controller),
  );

  const syncSnapshot = useCallback(() => {
    const next = readSnapshot(controller);
    setSnapshot((prev) => (snapshotsEqual(prev, next) ? prev : next));
  }, [controller]);

  const onLayerMount = useCallback(
    (entryKey: string, nodeId: NodeId) => {
      layerNodesRef.current.set(entryKey, nodeId);
      if (!fragmentHost || fragmentHostAttachedRef.current) {
        controller.attachNode(entryKey, nodeId);
        syncSnapshot();
      }
    },
    [controller, fragmentHost, syncSnapshot],
  );

  const onLayerUnmount = useCallback(
    (entryKey: string) => {
      layerNodesRef.current.delete(entryKey);
      controller.attachNode(entryKey, null);
    },
    [controller],
  );

  // Mount native `"ns/FragmentHost"` strictly on top of the staging container,
  // subscribe to controller mutations, wire hardware Back, and attach initial layer NodeIds.
  useLayoutEffect(() => {
    if (host) {
      backCoordinator.bindHost(host);
    }

    const unsubscribeController = controller.subscribe((nextEntries, nextActive) => {
      syncSnapshot();
      onChangeRef.current?.(nextActive, nextEntries);
    });
    const detachBackStack = backCoordinator.attachStack(controller);

    const deckNode = deckRef.current;
    const stagingNode = stagingRef.current;
    if (fragmentHost && host && stagingNode) {
      setHostVisibility(host.kernel, stagingNode.id, HostVisibility.HIDDEN);
    }
    if (fragmentHost && host && deckNode) {
      applyPropToKernel(
        host.kernel,
        fragmentHost.nodeId,
        WidgetOpcode.DYNAMIC,
        'style',
        { ...FULL_BOUNDS_STYLE, zIndex: 1 },
      );
      appendChild(host.kernel, deckNode.id, fragmentHost.nodeId);
      fragmentHostAttachedRef.current = true;
    }

    for (const [key, nodeId] of layerNodesRef.current) {
      controller.attachNode(key, nodeId);
    }

    syncSnapshot();
    host?.hostConfig.flush();

    return () => {
      detachBackStack();
      unsubscribeController();
      fragmentHostAttachedRef.current = false;
      layerNodesRef.current.clear();

      if (fragmentHost && host) {
        if (!ownsController && ownsFragmentHost) {
          controller.attachFragmentHost(null);
        }
        if (deckNode) {
          removeChild(host.kernel, deckNode.id, fragmentHost.nodeId);
        }
        if (ownsFragmentHost) {
          fragmentHost.dispose();
          destroyNode(host.kernel, fragmentHost.nodeId);
        }
        host.hostConfig.flush();
      }

      if (ownsBackCoordinator) {
        backCoordinator.dispose();
      }
      if (ownsController) {
        controller.dispose();
      }
    };
  }, [
    backCoordinator,
    controller,
    fragmentHost,
    host,
    ownsBackCoordinator,
    ownsController,
    ownsFragmentHost,
    syncSnapshot,
  ]);

  // Keep native FragmentHost backgroundColor in sync with reactive theme palette changes.
  const firstBgSyncRef = useRef(true);
  useEffect(() => {
    if (firstBgSyncRef.current) {
      firstBgSyncRef.current = false;
      return;
    }
    if (fragmentHost && props.screenBackgroundColor !== undefined) {
      fragmentHost.setBackgroundColor(props.screenBackgroundColor);
      host?.hostConfig.flush();
    }
  }, [fragmentHost, host, props.screenBackgroundColor]);

  // Keep host back handler synchronized if entry states transition without structural change.
  useEffect(() => {
    backCoordinator.syncHost();
  }, [backCoordinator, snapshot.entries, snapshot.canGoBack]);

  const actions = useMemo(
    () => ({
      push: (route: string, params?: TParams, options?: NavPushOptions) =>
        controller.push(route, params, options),
      pop: (count?: number, options?: NavPopOptions) => controller.pop(count, options),
      replace: (route: string, params?: TParams, options?: NavReplaceOptions) =>
        controller.replace(route, params, options),
      popToRoot: (options?: NavPopOptions) => controller.popToRoot(options),
      clearHistory: (options?: NavClearHistoryOptions) => controller.clearHistory(options),
      registerBackInterceptor: (
        interceptor: NavBackInterceptor,
        options?: NavBackRegistrationOptions,
      ) => backCoordinator.register(interceptor, options),
      handleBack: () => backCoordinator.handleBack(),
    }),
    [backCoordinator, controller],
  );

  const navContext = useMemo<NavigationContextValue<TParams>>(
    () => ({
      controller,
      backCoordinator,
      fragmentHost,
      isFragmentBacked: snapshot.isFragmentBacked,
      entries: snapshot.entries,
      activeEntry: snapshot.activeEntry,
      canGoBack: snapshot.canGoBack,
      depth: snapshot.depth,
      isTransitioning: snapshot.isTransitioning,
      ...actions,
    }),
    [actions, backCoordinator, controller, fragmentHost, snapshot],
  );

  const renderScreen = props.renderScreen ?? props.children;
  const testID = props.testID ?? 'ns-navigation-stack';

  const deckStyle = useMemo<NsReactStyle>(
    () => ({
      position: 'relative',
      flexDirection: 'column',
      width: '100%',
      height: '100%',
      flexGrow: 1,
      flexShrink: 1,
      flexBasis: 0,
      minHeight: 0,
      overflow: 'hidden',
      ...(props.style ?? {}),
    }),
    [props.style],
  );

  const renderedLayers = snapshot.entries.map((entry, index) =>
    createElement(NavigationStackLayer<TParams>, {
      key: entry.key,
      entry,
      isOverlayLayer: index > 0,
      isFragmentBacked: fragmentHost !== null,
      screenBackgroundColor: props.screenBackgroundColor,
      navContext,
      renderScreen,
      onLayerMount,
      onLayerUnmount,
    }),
  );

  // When running with a native AndroidX FragmentHost, mount screen layers inside a
  // background staging container first and append the native `FragmentContainerView`
  // strictly on top so newly mounted screens never flash above active Fragment
  // transitions before `NsPageFragment.onCreateView` adopts them.
  const deckBody = fragmentHost
    ? createElement(
        'view',
        {
          ref: stagingRef,
          testID: `${testID}-staging`,
          style: { ...FULL_BOUNDS_STYLE, zIndex: -1 },
        },
        renderedLayers,
      )
    : renderedLayers;

  return createElement(
    NavigationStackContext.Provider,
    { value: navContext },
    createElement(
      'view',
      {
        ref: deckRef,
        testID,
        style: deckStyle,
      },
      deckBody,
    ),
  );
}
