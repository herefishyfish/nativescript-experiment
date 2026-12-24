import {
  computed,
  defineComponent,
  h,
  inject,
  onBeforeUnmount,
  provide,
  ref,
  shallowRef,
  type App,
  type Component,
  type ComputedRef,
  type InjectionKey,
  type PropType,
  type ShallowRef,
  type VNode,
} from '@vue/runtime-core';
import {
  StyleProp,
  StyleUnit,
  appendChild,
  destroyNode,
  removeChild,
  setStyleF32,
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
  type ActionBarOptions,
  type FragmentActiveEvent,
  type FragmentDestroyedEvent,
  type FragmentHostCommand,
  type FragmentHostOptions,
  type FragmentPopEvent,
  type NavClearHistoryOptions,
  type NavInitialEntry,
  type NavPopOptions,
  type NavPushOptions,
  type NavReplaceOptions,
  type NavStackAnimationOptions,
  type NavStackEntry,
  type NavTransitionContext,
  type NavTransitionType,
} from '@ns-experiment/widget-navigation';
import type { NsVueElement } from './renderer.js';
import {
  NS_VUE_BACK_CONTROLLER_KEY,
  type NsVueBackController,
  type NsVueBackInterceptor,
  type NsVueBackInterceptorOptions,
} from './router.js';
import { NS_VUE_HOST_KEY, type NsVueHostContext } from './runtime.js';

export type NsStackParams = Readonly<Record<string, unknown>>;

export interface NsStackRouteRecord {
  readonly name?: string | undefined;
  readonly path: string;
  readonly component: Component;
  readonly transition?: NavTransitionType | undefined;
  /**
   * When `true`, forwards `entry.params` as component props (like `vue-router` `props: true`).
   * Defaults to `false` so params like `:id` do not clobber root element attrs via Vue `inheritAttrs`.
   */
  readonly props?: boolean | undefined;
  readonly meta?: Readonly<Record<string, unknown>> | undefined;
}

export interface NsStackRouteMatch {
  readonly record: NsStackRouteRecord;
  readonly params: Record<string, unknown>;
}

function normalizeRoutePath(raw: string): string {
  const withoutHash = raw.split('#')[0] ?? raw;
  const withoutQuery = withoutHash.split('?')[0] ?? withoutHash;
  const trimmed = withoutQuery.trim();
  if (!trimmed || trimmed === '/') return '/';
  const collapsed = trimmed.replace(/\/+/g, '/');
  return collapsed.endsWith('/') && collapsed.length > 1
    ? collapsed.slice(0, -1)
    : collapsed;
}

function matchPathPattern(
  pattern: string,
  target: string,
): Record<string, unknown> | null {
  const normPattern = normalizeRoutePath(pattern);
  const normTarget = normalizeRoutePath(target);
  if (normPattern === normTarget) {
    return {};
  }

  const patternSegs = normPattern.split('/').filter(Boolean);
  const targetSegs = normTarget.split('/').filter(Boolean);
  if (patternSegs.length !== targetSegs.length) {
    return null;
  }

  const extracted: Record<string, unknown> = {};
  for (let i = 0; i < patternSegs.length; i += 1) {
    const pSeg = patternSegs[i]!;
    const tSeg = targetSegs[i]!;
    if (pSeg.startsWith(':')) {
      const paramName = pSeg.slice(1);
      if (paramName.length === 0) return null;
      try {
        extracted[paramName] = decodeURIComponent(tSeg);
      } catch {
        extracted[paramName] = tSeg;
      }
    } else if (pSeg === '*') {
      continue;
    } else if (pSeg !== tSeg) {
      return null;
    }
  }
  return extracted;
}

/**
 * Matches a route name or parameterized path (e.g. `'/show/:id'`) against
 * registered `NsStackRouteRecord`s and extracts URL params.
 */
export function matchStackRoute(
  routes: readonly NsStackRouteRecord[],
  routeOrName: string,
  explicitParams?: NsStackParams,
): NsStackRouteMatch | null {
  // 1. Exact route name match
  for (let i = 0; i < routes.length; i += 1) {
    const record = routes[i]!;
    if (record.name && record.name === routeOrName) {
      return {
        record,
        params: { ...(explicitParams ?? {}) },
      };
    }
  }

  // 2. Exact or parameterized path match
  for (let i = 0; i < routes.length; i += 1) {
    const record = routes[i]!;
    const matched = matchPathPattern(record.path, routeOrName);
    if (matched) {
      return {
        record,
        params: { ...matched, ...(explicitParams ?? {}) },
      };
    }
  }

  return null;
}

export interface CreateNsVueStackRouterOptions {
  /** Route records rendered by `<StackRouterView>` / `<NsStackRouterView>`. */
  readonly routes: readonly NsStackRouteRecord[];
  /** Optional initial root entry (omit when using `allowEmpty: true` over tabs). */
  readonly initialEntry?: NavInitialEntry<NsStackParams> | undefined;
  /** Optional initial stack entries. */
  readonly initialEntries?: readonly NavInitialEntry<NsStackParams>[] | undefined;
  /** Default push/pop transition. Default: `'slide'`. */
  readonly defaultTransition?: NavTransitionType | undefined;
  /** Allow popping the last screen so the stack can become empty (overlay stack over tabs). Default: `false`. */
  readonly allowEmpty?: boolean | undefined;
  /** Minimum retained depth on `pop()`. Defaults to `0` when `allowEmpty` is `true`, else `1`. */
  readonly minDepth?: number | undefined;
  /** NativeScript Vue host context used for AndroidX FragmentHost, `"NSA1"` animations, and hardware Back. */
  readonly hostContext?: NsVueHostContext | null | undefined;
  /**
   * Optional existing `NsVueBackController` (from `createNativeScriptVueRouter`) to compose
   * hardware Back cleanly in dual-mode apps: overlays (LIFO, priority 0) -> stack pop (priority -10) -> vue-router history.
   * When backed by a native Android `"ns/FragmentHost"` on root tab with no higher overlay active,
   * automatically yields Back (`setBackHandler(null)`) to AndroidX `FragmentManager` 1.8+ for OS Predictive Back.
   * When omitted and `hostContext` is set, a standalone `NavBackCoordinator` is attached automatically.
   */
  readonly backController?: NsVueBackController | null | undefined;
  /** Priority used when registering stack pop onto `backController` or `NavBackCoordinator`. Default: `-10`. */
  readonly backPriority?: number | undefined;
  /** Optional animation driver overrides forwarded to `NavigationStackController`. */
  readonly animation?: NavStackAnimationOptions | undefined;
  /** Optional pre-created native Android `FragmentHostController`. */
  readonly fragmentHost?: FragmentHostController | null | undefined;
  /** Called when an entry finishes exiting and is unmounted. */
  readonly onEntryUnmount?: ((entry: NavStackEntry<NsStackParams>) => void) | undefined;
  /** Called when a push/pop/replace transition starts. */
  readonly onTransitionStart?: ((context: NavTransitionContext<NsStackParams>) => void) | undefined;
}

export interface NsVueStackRouter {
  readonly controller: NavigationStackController<NsStackParams>;
  readonly hostContext: NsVueHostContext | null;
  readonly backCoordinator: NavBackCoordinator | null;
  readonly routes: readonly NsStackRouteRecord[];
  readonly allowEmpty: boolean;
  /** Reactive snapshot of all mounted stack entries (bottom -> top, including entering/exiting). */
  readonly entries: ShallowRef<readonly NavStackEntry<NsStackParams>[]>;
  /** Reactive top non-exiting active entry. */
  readonly activeEntry: ComputedRef<NavStackEntry<NsStackParams> | null>;
  /** Reactive count of non-exiting entries. */
  readonly depth: ComputedRef<number>;
  /** Reactive boolean indicating whether `pop()` can pop at least one screen. */
  readonly canGoBack: ComputedRef<boolean>;
  /** Reactive boolean indicating whether an animated transition is currently in flight. */
  readonly isTransitioning: ComputedRef<boolean>;
  /** Reactive boolean indicating whether a native Android `"ns/FragmentHost"` is currently attached. */
  readonly isFragmentBacked: ComputedRef<boolean>;
  push(
    route: string,
    params?: NsStackParams,
    options?: NavPushOptions,
  ): NavStackEntry<NsStackParams>;
  pop(count?: number, options?: NavPopOptions): NavStackEntry<NsStackParams> | null;
  replace(
    route: string,
    params?: NsStackParams,
    options?: NavReplaceOptions,
  ): NavStackEntry<NsStackParams>;
  popToRoot(options?: NavPopOptions): NavStackEntry<NsStackParams> | null;
  clearHistory(options?: NavClearHistoryOptions): readonly NavStackEntry<NsStackParams>[];
  attachNode(entryKey: string, nodeId: NodeId | null): boolean;
  attachFragmentHost(host: FragmentHostController | null): () => void;
  syncBack(): void;
  completeTransition(entryKey?: string): boolean;
  matchRoute(route: string, params?: NsStackParams): NsStackRouteMatch | null;
  /** Installs `NS_VUE_STACK_ROUTER_KEY` (and standalone back controller if no vue-router back controller was bound). */
  install(app: App<unknown>): void;
  /** Tears down subscriptions, back bindings, and in-flight animations. */
  dispose(): void;
}

export const NS_VUE_STACK_ROUTER_KEY: InjectionKey<NsVueStackRouter> = Symbol(
  'NS_VUE_STACK_ROUTER',
);

export const NS_VUE_STACK_ENTRY_KEY: InjectionKey<ComputedRef<NavStackEntry<NsStackParams>>> =
  Symbol('NS_VUE_STACK_ENTRY');

function createStandaloneBackControllerAdapter(
  coordinator: NavBackCoordinator,
): NsVueBackController {
  return {
    pushInterceptor(
      interceptor: NsVueBackInterceptor,
      options?: NsVueBackInterceptorOptions,
    ): () => void {
      return coordinator.register(
        () => {
          const result = interceptor();
          if (typeof result === 'boolean') return result;
          // If an async interceptor is registered, assume it handles back once triggered
          if (result && typeof (result as Promise<boolean>).then === 'function') {
            void result;
            return true;
          }
          return false;
        },
        {
          priority: options?.priority ?? 0,
          isActive: options?.isActive,
        },
      );
    },
    sync(): void {
      coordinator.syncHost();
    },
    dispose(): void {
      coordinator.dispose();
    },
  };
}

/**
 * Creates a mobile-style stack router for Vue 3 backed by `@ns-experiment/widget-navigation`'s
 * `NavigationStackController`:
 * - On Android with `"ns/FragmentHost"`, `<StackRouterView>` automatically hosts each pushed screen
 *   inside a genuine `androidx.fragment.app.Fragment` (`NsPageFragment`) with real AndroidX
 *   `FragmentTransaction` `<objectAnimator>` transitions and OS-level Android 14-16 Predictive Back.
 * - Headlessly (Vitest/Node) or without a FragmentHost, falls back cleanly to 90Hz `"NSA1"` /
 *   deterministic JS stack transitions.
 *
 * Works both standalone (full-app mobile stack) and in dual-mode alongside standard
 * `vue-router` (`<RouterView>` + `<KeepAlive>` tabs with `<StackRouterView>` detail stack).
 */
export function createNsVueStackRouter(
  options: CreateNsVueStackRouterOptions,
): NsVueStackRouter {
  const routes = Object.freeze([...options.routes]);
  const allowEmpty = options.allowEmpty ?? false;
  const hostContext = options.hostContext ?? null;
  const backPriority = options.backPriority ?? -10;

  const animationOptions: NavStackAnimationOptions | undefined =
    options.animation ??
    (hostContext
      ? {
          host: hostContext,
          flush: () => {
            hostContext.flush();
          },
          fallbackTimeoutMs: 650,
        }
      : undefined);

  const normalizeInitialEntry = (
    entry: NavInitialEntry<NsStackParams>,
  ): NavInitialEntry<NsStackParams> => {
    const matched = matchStackRoute(routes, entry.route, entry.params);
    const mergedParams = matched
      ? Object.freeze({ ...matched.params })
      : Object.freeze({ ...(entry.params ?? {}) });
    const resolvedTransition = entry.transition ?? matched?.record.transition;
    return {
      ...entry,
      params: mergedParams,
      ...(resolvedTransition !== undefined ? { transition: resolvedTransition } : {}),
    };
  };

  const controller = new NavigationStackController<NsStackParams>({
    initialEntry: options.initialEntry ? normalizeInitialEntry(options.initialEntry) : undefined,
    initialEntries: options.initialEntries?.map(normalizeInitialEntry),
    defaultTransition: options.defaultTransition ?? 'slide',
    allowEmpty,
    minDepth: options.minDepth,
    animation: animationOptions,
    fragmentHost: options.fragmentHost,
    onEntryUnmount: options.onEntryUnmount,
    onTransitionStart: options.onTransitionStart,
  });

  const entries = shallowRef<readonly NavStackEntry<NsStackParams>[]>(controller.entries);
  const fragmentBackedFlag = ref<boolean>(controller.isFragmentBacked);

  const activeEntry = computed<NavStackEntry<NsStackParams> | null>(() => {
    const list = entries.value;
    for (let i = list.length - 1; i >= 0; i -= 1) {
      const item = list[i]!;
      if (item.state !== 'exiting') return item;
    }
    return null;
  });
  const depth = computed<number>(() => {
    let count = 0;
    const list = entries.value;
    for (let i = 0; i < list.length; i += 1) {
      if (list[i]!.state !== 'exiting') count += 1;
    }
    return count;
  });
  const canGoBack = computed<boolean>(() => {
    const minDepth = options.minDepth ?? (allowEmpty ? 0 : 1);
    return depth.value > minDepth;
  });
  const isTransitioning = computed<boolean>(() =>
    entries.value.some((e) => e.state === 'entering' || e.state === 'exiting'),
  );
  const isFragmentBacked = computed<boolean>(() => fragmentBackedFlag.value);

  const unsubscribeController = controller.subscribe((nextEntries) => {
    entries.value = nextEntries;
  });

  let standaloneBackCoordinator: NavBackCoordinator | null = null;
  let standaloneBackController: NsVueBackController | null = null;
  let unregisterBack: (() => void) | null = null;

  const syncBack = (): void => {
    if (options.backController) {
      options.backController.sync();
    } else if (standaloneBackCoordinator) {
      standaloneBackCoordinator.syncHost();
    }
  };

  if (options.backController) {
    const bc = options.backController;
    const isStackBackActive = (): boolean => {
      if (!controller.canGoBack) return false;
      if (!controller.isFragmentBacked) return true;
      // When Fragment-backed, yield Back to AndroidX FragmentManager for OS Predictive Back
      // unless vue-router itself has back history that keeps host.setBackHandler installed.
      return bc.canRouterGoBack?.() ?? false;
    };
    const unregisterInterceptor = bc.pushInterceptor(
      () => {
        if (!controller.canGoBack) return false;
        return controller.pop() !== null;
      },
      {
        priority: backPriority,
        isActive: isStackBackActive,
      },
    );
    const unsubSync = controller.subscribe(() => {
      bc.sync();
    });
    unregisterBack = () => {
      unsubSync();
      unregisterInterceptor();
    };
  } else if (hostContext) {
    standaloneBackCoordinator = new NavBackCoordinator(hostContext);
    const detachStack = standaloneBackCoordinator.attachStack(controller, {
      priority: backPriority,
    });
    standaloneBackController = createStandaloneBackControllerAdapter(standaloneBackCoordinator);
    unregisterBack = () => {
      detachStack();
      standaloneBackCoordinator?.dispose();
    };
  }

  let disposed = false;

  const routerApi: NsVueStackRouter = {
    controller,
    hostContext,
    backCoordinator: standaloneBackCoordinator,
    routes,
    allowEmpty,
    entries,
    activeEntry,
    depth,
    canGoBack,
    isTransitioning,
    isFragmentBacked,
    push(route, params, pushOptions) {
      const matched = matchStackRoute(routes, route, params);
      const mergedParams: NsStackParams = matched
        ? Object.freeze({ ...matched.params })
        : Object.freeze({ ...(params ?? {}) });
      const resolvedTransition = pushOptions?.transition ?? matched?.record.transition;
      return controller.push(route, mergedParams, {
        ...pushOptions,
        ...(resolvedTransition !== undefined ? { transition: resolvedTransition } : {}),
      });
    },
    pop(count = 1, popOptions) {
      return controller.pop(count, popOptions);
    },
    replace(route, params, replaceOptions) {
      const matched = matchStackRoute(routes, route, params);
      const mergedParams: NsStackParams = matched
        ? Object.freeze({ ...matched.params })
        : Object.freeze({ ...(params ?? {}) });
      const resolvedTransition = replaceOptions?.transition ?? matched?.record.transition;
      return controller.replace(route, mergedParams, {
        ...replaceOptions,
        ...(resolvedTransition !== undefined ? { transition: resolvedTransition } : {}),
      });
    },
    popToRoot(popOptions) {
      return controller.popToRoot(popOptions);
    },
    clearHistory(clearOptions) {
      return controller.clearHistory(clearOptions);
    },
    attachNode(entryKey, nodeId) {
      return controller.attachNode(entryKey, nodeId);
    },
    attachFragmentHost(fragHost) {
      const detach = controller.attachFragmentHost(fragHost);
      fragmentBackedFlag.value = controller.isFragmentBacked;
      syncBack();
      return () => {
        detach();
        fragmentBackedFlag.value = controller.isFragmentBacked;
        syncBack();
      };
    },
    syncBack,
    completeTransition(entryKey) {
      return controller.completeTransition(entryKey);
    },
    matchRoute(route, params) {
      return matchStackRoute(routes, route, params);
    },
    install(app: App<unknown>): void {
      app.provide(NS_VUE_STACK_ROUTER_KEY, routerApi);
      if (standaloneBackController) {
        app.provide(NS_VUE_BACK_CONTROLLER_KEY, standaloneBackController);
      }
    },
    dispose(): void {
      if (disposed) return;
      disposed = true;
      unregisterBack?.();
      unregisterBack = null;
      unsubscribeController();
      controller.dispose();
      fragmentBackedFlag.value = false;
    },
  };

  return routerApi;
}

/**
 * Injects the active `NsVueStackRouter` provided via `app.use(stackRouter)`.
 * Throws if called outside an app with `createNsVueStackRouter` installed.
 */
export function useStackRouter(): NsVueStackRouter {
  const router = inject(NS_VUE_STACK_ROUTER_KEY, null);
  if (!router) {
    throw new Error(
      '[NsStackRouter] No NsVueStackRouter found in injection context. Install createNsVueStackRouter() via app.use(stackRouter).',
    );
  }
  return router;
}

/**
 * Optional variant of `useStackRouter()` returning `null` when no stack router is installed.
 * Ideal for dual-mode screens that work under both `<RouterView>` and `<StackRouterView>`.
 */
export function useOptionalStackRouter(): NsVueStackRouter | null {
  return inject(NS_VUE_STACK_ROUTER_KEY, null);
}

/**
 * Returns the reactive `NavStackEntry` for the enclosing `<StackRouterView>` screen,
 * or `null` when the component is rendered outside `<StackRouterView>` (e.g. inside `<RouterView>`).
 */
export function useStackRoute(): ComputedRef<NavStackEntry<NsStackParams>> | null {
  return inject(NS_VUE_STACK_ENTRY_KEY, null);
}

/**
 * Internal bridge component that mounts a real native Android `"ns/FragmentHost"`
 * (`FragmentContainerView` + `NsPageFragment` + `FragmentTransaction` back stack) inside
 * `<StackRouterView>` when running on Android, and tears it down cleanly on unmount.
 */
const NsFragmentHostBridge = defineComponent({
  name: 'NsFragmentHostBridge',
  props: {
    router: {
      type: Object as PropType<NsVueStackRouter>,
      required: true,
    },
    hostContext: {
      type: Object as PropType<NsVueHostContext>,
      required: true,
    },
    backgroundColor: {
      type: [String, Number] as PropType<string | number | undefined>,
      default: undefined,
    },
  },
  setup(props) {
    let parentEl: NsVueElement | null = null;
    let fragHost: FragmentHostController | null = null;
    let detachFromRouter: (() => void) | null = null;

    const cleanup = (): void => {
      detachFromRouter?.();
      detachFromRouter = null;
      if (fragHost) {
        const hostNodeId = fragHost.nodeId;
        fragHost.dispose();
        fragHost = null;
        if (parentEl && !parentEl.destroyed) {
          removeChild(props.hostContext.kernel, parentEl.id, hostNodeId);
        }
        destroyNode(props.hostContext.kernel, hostNodeId);
        props.hostContext.flush();
      }
      parentEl = null;
    };

    const setContainerRef = (el: unknown): void => {
      const nsEl = (el as NsVueElement | null) ?? null;
      if (!nsEl || nsEl.destroyed) {
        if (parentEl !== null) cleanup();
        return;
      }
      if (nsEl === parentEl && fragHost) return;
      if (fragHost) cleanup();

      parentEl = nsEl;
      const hostCtx = props.hostContext;
      const created = new FragmentHostController(hostCtx.kernel, {
        flush: () => {
          hostCtx.flush();
        },
        registerNodeValueListener: (nodeId, listener) =>
          hostCtx.registerNodeValueListener(nodeId, listener),
        ...(props.backgroundColor !== undefined
          ? { backgroundColor: props.backgroundColor }
          : {}),
      });
      fragHost = created;

      // Size FragmentContainerView to fill 100% of the stack deck container
      setStyleF32(hostCtx.kernel, created.nodeId, StyleProp.WIDTH, 100, StyleUnit.PERCENT);
      setStyleF32(hostCtx.kernel, created.nodeId, StyleProp.HEIGHT, 100, StyleUnit.PERCENT);
      setStyleF32(hostCtx.kernel, created.nodeId, StyleProp.FLEX_GROW, 1);
      appendChild(hostCtx.kernel, nsEl.id, created.nodeId);

      detachFromRouter = props.router.attachFragmentHost(created);
      hostCtx.flush();
    };

    onBeforeUnmount(cleanup);

    return () =>
      h('view', {
        ref: setContainerRef,
        class: 'ns-fragment-host-container',
        style: {
          position: 'absolute',
          top: 0,
          left: 0,
          right: 0,
          bottom: 0,
          width: '100%',
          height: '100%',
        },
      });
  },
});

const NsStackEntryProvider = defineComponent({
  name: 'NsStackEntryProvider',
  props: {
    router: {
      type: Object as PropType<NsVueStackRouter>,
      required: true,
    },
    entryKey: {
      type: String,
      required: true,
    },
    entry: {
      type: Object as PropType<NavStackEntry<NsStackParams>>,
      required: true,
    },
    component: {
      type: [Object, Function] as PropType<Component>,
      required: true,
    },
    routeParams: {
      type: Object as PropType<NsStackParams>,
      required: true,
    },
    passParams: {
      type: Boolean,
      default: false,
    },
    fragmentMode: {
      type: Boolean,
      default: false,
    },
  },
  setup(props) {
    const entryRef = computed<NavStackEntry<NsStackParams>>(() => props.entry);
    provide(NS_VUE_STACK_ENTRY_KEY, entryRef);

    let lastNodeId: NodeId | null = null;
    const setLayerRef = (el: unknown): void => {
      const nsEl = el as NsVueElement | null;
      const nextId = nsEl && !nsEl.destroyed ? nsEl.id : null;
      if (nextId === lastNodeId) return;
      lastNodeId = nextId;
      props.router.attachNode(props.entryKey, nextId);
    };

    onBeforeUnmount(() => {
      if (lastNodeId !== null) {
        lastNodeId = null;
        props.router.attachNode(props.entryKey, null);
      }
    });

    return () =>
      h(
        'view',
        {
          ref: setLayerRef,
          class: `ns-stack-layer ns-stack-state-${props.entry.state}`,
          style: props.fragmentMode
            ? {
                display: 'flex',
                flexDirection: 'column',
                width: '100%',
                height: '100%',
                overflow: 'hidden',
              }
            : {
                position: 'absolute',
                top: 0,
                left: 0,
                right: 0,
                bottom: 0,
                width: '100%',
                height: '100%',
                overflow: 'hidden',
              },
        },
        [h(props.component, props.passParams ? props.routeParams : null)],
      );
  },
});

/**
 * NativeScript Vue mobile stack deck component backed by `NavigationStackController`.
 *
 * - On Android with `"ns/FragmentHost"` (`NsFragmentHostPlugin`), automatically mounts a real
 *   `androidx.fragment.app.FragmentContainerView` and hosts each pushed screen inside a genuine
 *   `NsPageFragment` with real AndroidX `FragmentTransaction` `<objectAnimator>` transitions and
 *   OS-level Android 14-16 Interactive Predictive Back.
 * - Headlessly (Vitest/Node) or when `useFragments: false`, keeps pushed screens mounted in
 *   absolute-positioned stack layers with 90Hz Choreographer `"NSA1"` slide/modal/fade transitions.
 * - Defers unmounting exiting screens until their exit transition / Fragment destruction finishes.
 */
export const NsStackRouterView = defineComponent({
  name: 'NsStackRouterView',
  props: {
    router: {
      type: Object as PropType<NsVueStackRouter | undefined>,
      default: undefined,
    },
    /**
     * When `true`, positions the deck as an absolute overlay over sibling content
     * (e.g. over `<RouterView>` tabs) and renders nothing when the stack is empty.
     * Defaults to `stackRouter.allowEmpty`.
     */
    overlay: {
      type: Boolean as PropType<boolean | undefined>,
      default: undefined,
    },
    /**
     * Automatically mount a native Android `"ns/FragmentHost"` (`FragmentContainerView` + `NsPageFragment`)
     * when running on Android with Fragment host support. Default: `true`.
     */
    useFragments: {
      type: Boolean,
      default: true,
    },
    /** Optional background color applied to the native `FragmentContainerView`. */
    backgroundColor: {
      type: [String, Number] as PropType<string | number | undefined>,
      default: undefined,
    },
    id: {
      type: String,
      default: 'ns-stack-router-view',
    },
    fallbackComponent: {
      type: [Object, Function] as PropType<Component | undefined>,
      default: undefined,
    },
  },
  setup(props) {
    const injectedRouter = inject(NS_VUE_STACK_ROUTER_KEY, null);
    const injectedHost = inject(NS_VUE_HOST_KEY, null);
    const resolvedRouter = computed(() => props.router ?? injectedRouter);

    return (): VNode | null => {
      const stackRouter = resolvedRouter.value;
      if (!stackRouter) return null;

      const entries = stackRouter.entries.value;
      const isOverlay = props.overlay ?? stackRouter.allowEmpty;
      if (isOverlay && entries.length === 0) {
        return null;
      }

      const hostCtx = stackRouter.hostContext ?? injectedHost;
      const enableFragments =
        props.useFragments &&
        hostCtx !== null &&
        isNativeFragmentHostAvailable(hostCtx);

      const layerNodes: VNode[] = [];
      for (let i = 0; i < entries.length; i += 1) {
        const entry = entries[i]!;
        const matched = stackRouter.matchRoute(entry.route, entry.params);
        const screenComponent = matched?.record.component ?? props.fallbackComponent;
        if (!screenComponent) continue;

        layerNodes.push(
          h(NsStackEntryProvider, {
            key: entry.key,
            router: stackRouter,
            entryKey: entry.key,
            entry,
            component: screenComponent,
            routeParams: entry.params,
            passParams: Boolean(matched?.record.props),
            fragmentMode: enableFragments,
          }),
        );
      }

      const deckStyle = isOverlay
        ? {
            position: 'absolute',
            top: 0,
            left: 0,
            right: 0,
            bottom: 0,
            width: '100%',
            height: '100%',
            overflow: 'hidden',
          }
        : {
            position: 'relative',
            display: 'flex',
            flexDirection: 'column',
            flexGrow: 1,
            flexShrink: 1,
            flexBasis: 0,
            width: '100%',
            height: '100%',
            minHeight: 0,
            overflow: 'hidden',
          };

      const children: VNode[] = enableFragments && hostCtx
        ? [
            // Offscreen 0x0 staging parent keeps Vue component lifecycles alive while
            // NsPageFragment.onCreateView() detaches each page View into FragmentContainerView.
            h(
              'view',
              {
                key: '__ns_fragment_staging__',
                class: 'ns-fragment-staging',
                style: {
                  position: 'absolute',
                  top: 0,
                  left: 0,
                  width: 0,
                  height: 0,
                  overflow: 'hidden',
                },
              },
              layerNodes,
            ),
            h(NsFragmentHostBridge, {
              key: '__ns_fragment_host__',
              router: stackRouter,
              hostContext: hostCtx,
              backgroundColor: props.backgroundColor,
            }),
          ]
        : layerNodes;

      return h(
        'view',
        {
          id: props.id,
          class: isOverlay ? 'ns-stack-deck ns-stack-deck-overlay' : 'ns-stack-deck',
          style: deckStyle,
        },
        children,
      );
    };
  },
});

/**
 * SFC template-friendly alias for `NsStackRouterView`.
 *
 * `@ns-experiment/vite-plugin`'s `isNativeScriptVueCustomElement` treats `Ns*`-prefixed
 * tags in `.vue` `<template>` blocks as native custom elements; use `<StackRouterView>`
 * inside `.vue` SFC templates (or `h(NsStackRouterView)` in render functions).
 */
export const StackRouterView = NsStackRouterView;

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
  type ActionBarOptions,
  type FragmentActiveEvent,
  type FragmentDestroyedEvent,
  type FragmentHostCommand,
  type FragmentHostOptions,
  type FragmentPopEvent,
  type NavClearHistoryOptions,
  type NavInitialEntry,
  type NavPopOptions,
  type NavPushOptions,
  type NavReplaceOptions,
  type NavStackAnimationOptions,
  type NavStackEntry,
  type NavTransitionContext,
  type NavTransitionType,
};
