import {
  For,
  batch,
  createContext,
  createEffect,
  createSignal,
  onCleanup,
  onMount,
  untrack,
  useContext,
  type Accessor,
  type JSX,
  type Setter,
} from 'solid-js';
import {
  HostVisibility,
  WidgetOpcode,
  appendChild,
  destroyNode,
  removeChild,
  setHostVisibility,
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
import type { NsSolidStyle } from './jsx.js';
import { applyPropToKernel } from './renderer.js';
import { useNsSolidHost } from './runtime.js';
import { createComponent, createElement, insert, spread } from './universal.js';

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
  readonly entries: Accessor<readonly NavStackEntry<TParams>[]>;
  readonly activeEntry: Accessor<NavStackEntry<TParams> | null>;
  readonly canGoBack: Accessor<boolean>;
  readonly depth: Accessor<number>;
  readonly isTransitioning: Accessor<boolean>;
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
) => JSX.Element;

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
  readonly style?: NsSolidStyle | undefined;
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
  /** Screen renderer callback `(entry, nav) => JSX.Element`. */
  readonly renderScreen?: NavigationScreenRenderer<TParams> | undefined;
  /** Alternative children-as-function screen renderer `(entry, nav) => JSX.Element`. */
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
      '@ns-experiment/solid: useNavigation() must be called inside a <NavigationStack> component.',
    );
  }
  return ctx;
}

function keysEqual(a: readonly string[], b: readonly string[]): boolean {
  if (a.length !== b.length) return false;
  for (let i = 0; i < a.length; i += 1) {
    if (a[i] !== b[i]) return false;
  }
  return true;
}

/**
 * NativeScript Next SolidJS mobile navigation stack.
 *
 * On Android hosts with `NsFragmentHostPlugin` registered, automatically attaches a
 * real AndroidX `"ns/FragmentHost"` (`FragmentContainerView` + `NsPageFragment` +
 * `FragmentTransaction` + OS Fragment Predictive Back). In headless Vitest or non-fragment
 * hosts, keeps backgrounded screens mounted in an absolute-positioned stack deck and runs
 * 90Hz Choreographer `"NSA1"` transitions via `@ns-experiment/widget-navigation`.
 */
export function NavigationStack<TParams = Record<string, unknown>>(
  props: NavigationStackProps<TParams>,
): JSX.Element {
  const host = useNsSolidHost();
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
        host.flush(false);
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
            host.flush(false);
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
      onEntryUnmount: props.onEntryUnmount,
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

  // Per-entry reactive signals keyed by `entry.key` so `<For each={entryKeys()}>`
  // preserves component instances and kernel subtrees across state transitions
  // (`active` -> `backgrounded` -> `active` -> `exiting`).
  const entrySignals = new Map<
    string,
    readonly [Accessor<NavStackEntry<TParams>>, Setter<NavStackEntry<TParams>>]
  >();

  const seedSignals = (list: readonly NavStackEntry<TParams>[]): string[] => {
    const keys: string[] = [];
    for (let i = 0; i < list.length; i += 1) {
      const entry = list[i]!;
      keys.push(entry.key);
      const existing = entrySignals.get(entry.key);
      if (existing) {
        existing[1](() => entry);
      } else {
        entrySignals.set(entry.key, createSignal<NavStackEntry<TParams>>(entry));
      }
    }
    return keys;
  };

  const initialKeys = seedSignals(controller.entries);
  const [entryKeys, setEntryKeys] = createSignal<readonly string[]>(initialKeys);
  const [entries, setEntries] = createSignal<readonly NavStackEntry<TParams>[]>(
    controller.entries,
  );
  const [activeEntry, setActiveEntry] = createSignal<NavStackEntry<TParams> | null>(
    controller.activeEntry,
  );
  const [canGoBack, setCanGoBack] = createSignal<boolean>(controller.canGoBack);
  const [depth, setDepth] = createSignal<number>(controller.depth);
  const [isTransitioning, setIsTransitioning] = createSignal<boolean>(
    controller.isTransitioning,
  );

  const syncFromController = (
    nextEntries: readonly NavStackEntry<TParams>[],
    nextActive: NavStackEntry<TParams> | null,
  ): void => {
    batch(() => {
      const nextKeys = seedSignals(nextEntries);
      const liveKeySet = new Set(nextKeys);
      for (const existingKey of entrySignals.keys()) {
        if (!liveKeySet.has(existingKey)) {
          entrySignals.delete(existingKey);
        }
      }
      setEntryKeys((prev) => (keysEqual(prev, nextKeys) ? prev : nextKeys));
      setEntries(() => nextEntries);
      setActiveEntry(() => nextActive);
      setCanGoBack(controller.canGoBack);
      setDepth(controller.depth);
      setIsTransitioning(controller.isTransitioning);
    });
    props.onChange?.(nextActive, nextEntries);
  };

  const unsubscribeController = controller.subscribe(syncFromController);
  const detachBackStack = backCoordinator.attachStack(controller);

  const navContext: NavigationContextValue<TParams> = {
    controller,
    backCoordinator,
    fragmentHost,
    get isFragmentBacked() {
      return controller.isFragmentBacked;
    },
    entries,
    activeEntry,
    canGoBack,
    depth,
    isTransitioning,
    push: (route, params, options) => controller.push(route, params, options),
    pop: (count, options) => controller.pop(count, options),
    replace: (route, params, options) => controller.replace(route, params, options),
    popToRoot: (options) => controller.popToRoot(options),
    clearHistory: (options) => controller.clearHistory(options),
    registerBackInterceptor: (interceptor, options) =>
      backCoordinator.register(interceptor, options),
    handleBack: () => backCoordinator.handleBack(),
  };

  const renderScreen = props.renderScreen ?? props.children;

  const deck = createElement('view');
  spread(deck, {
    get testID() {
      return props.testID ?? 'ns-navigation-stack';
    },
    get style(): NsSolidStyle {
      return {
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
      };
    },
  });

  // When running with a native AndroidX FragmentHost, mount Solid's `<For>` screen
  // layers inside a hidden staging container (`View.INVISIBLE`, `zIndex: -1`) first
  // and append the native `FragmentContainerView` strictly on top (`zIndex: 1`) so
  // newly mounted screens never flash full-screen before `NsPageFragment.onCreateView`
  // detaches and adopts them into the Fragment transition.
  const screenMountTarget = fragmentHost ? createElement('view') : deck;
  if (fragmentHost) {
    spread(screenMountTarget, {
      testID: `${props.testID ?? 'ns-navigation-stack'}-staging`,
      style: {
        position: 'absolute',
        left: 0,
        top: 0,
        right: 0,
        bottom: 0,
        width: '100%',
        height: '100%',
        zIndex: -1,
        overflow: 'hidden',
      },
    });
    if (host) {
      setHostVisibility(host.kernel, screenMountTarget.id, HostVisibility.HIDDEN);
    }
    insert(deck, screenMountTarget as unknown as never);
  }

  const providerTree = createComponent(NavigationStackContext.Provider, {
    value: navContext,
    get children() {
      return createComponent(For, {
        get each() {
          return entryKeys();
        },
        children: (key: string, index: Accessor<number>) => {
          const readEntry = (): NavStackEntry<TParams> | undefined =>
            entrySignals.get(key)?.[0]() ?? controller.getEntry(key);
          const initialEntry = untrack(readEntry);
          if (!initialEntry) return null as unknown as JSX.Element;

          const layer = createElement('view');
          const isOverlayLayer = (): boolean => index() > 0;
          const isHiddenFromA11y = (): boolean => {
            const st = readEntry()?.state;
            return st === 'backgrounded' || st === 'exiting';
          };

          spread(layer, {
            testID: `nav-stack-layer-${key}`,
            get accessibilityHidden() {
              return isHiddenFromA11y();
            },
            // Absorb stray taps on pushed overlay screens so they cannot fall through
            // to backgrounded screens underneath.
            get onTap() {
              return !fragmentHost && isOverlayLayer() ? () => {} : undefined;
            },
            get style(): NsSolidStyle {
              const bg = props.screenBackgroundColor;
              return {
                position: 'absolute',
                left: 0,
                top: 0,
                right: 0,
                bottom: 0,
                width: '100%',
                height: '100%',
                flexDirection: 'column',
                overflow: 'hidden',
                ...(bg !== undefined ? { backgroundColor: bg } : {}),
              };
            },
          });

          if (renderScreen) {
            const content = untrack(() => renderScreen(initialEntry, navContext));
            insert(layer, content as unknown as never);
          }

          onMount(() => {
            controller.attachNode(key, layer.id);
            const updated = controller.getEntry(key);
            if (updated) {
              entrySignals.get(key)?.[1](() => updated);
            }
            setEntries(() => controller.entries);
            setActiveEntry(() => controller.activeEntry);
          });

          // Keep host back handler synchronized if entry states transition without structural change.
          createEffect(() => {
            void readEntry()?.state;
            backCoordinator.syncHost();
          });

          onCleanup(() => {
            controller.attachNode(key, null);
          });

          return layer as unknown as JSX.Element;
        },
      });
    },
  });

  insert(screenMountTarget, providerTree as unknown as never);

  // Mount the native AndroidX `FragmentContainerView` strictly on top of the staging container.
  if (fragmentHost && host) {
    applyPropToKernel(host.kernel, fragmentHost.nodeId, WidgetOpcode.DYNAMIC, 'style', {
      position: 'absolute',
      left: 0,
      top: 0,
      right: 0,
      bottom: 0,
      width: '100%',
      height: '100%',
      zIndex: 1,
      overflow: 'hidden',
    });
    appendChild(host.kernel, deck.id, fragmentHost.nodeId);
  }

  // Keep native FragmentHost backgroundColor in sync with reactive theme palette changes.
  if (fragmentHost) {
    createEffect(() => {
      const bg = props.screenBackgroundColor;
      if (bg !== undefined) {
        fragmentHost!.setBackgroundColor(bg);
      }
    });
  }

  onCleanup(() => {
    detachBackStack();
    unsubscribeController();
    entrySignals.clear();
    if (fragmentHost && host) {
      if (props.controller && ownsFragmentHost) {
        controller.attachFragmentHost(null);
      }
      removeChild(host.kernel, deck.id, fragmentHost.nodeId);
      if (ownsFragmentHost) {
        fragmentHost.dispose();
        destroyNode(host.kernel, fragmentHost.nodeId);
      }
    }
    if (ownsBackCoordinator) {
      backCoordinator.dispose();
    }
    if (ownsController) {
      controller.dispose();
    }
  });

  return deck as unknown as JSX.Element;
}
