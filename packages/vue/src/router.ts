import {
  inject,
  onUnmounted,
  type App,
  type InjectionKey,
  type Plugin,
} from '@vue/runtime-core';
import {
  createMemoryHistory,
  createRouter,
  type RouteRecordRaw,
  type Router,
  type RouterHistory,
  type RouterOptions,
} from 'vue-router';
import type { NsVueHostContext } from './runtime.js';

/**
 * Interceptor invoked before Android hardware Back pops `vue-router` history.
 * Return `true` (or resolve `true`) to consume the Back press (e.g. closing a
 * modal or full-screen player sheet) without popping the current route.
 */
export type NsVueBackInterceptor = () => boolean | Promise<boolean>;

export interface NsVueBackInterceptorOptions {
  /** Higher priority runs first; equal priorities run in LIFO order. Default: `0`. */
  readonly priority?: number | undefined;
  /** Optional predicate indicating whether this interceptor is currently eligible to consume Back. */
  readonly isActive?: (() => boolean) | undefined;
}

export interface NsVueBackController {
  /** Registers a priority/LIFO back-press interceptor (higher priority, then LIFO runs first). Returns an unregister fn. */
  pushInterceptor(
    interceptor: NsVueBackInterceptor,
    options?: NsVueBackInterceptorOptions,
  ): () => void;
  /** Returns whether the bound `vue-router` itself has back history or is off `rootPath`. */
  canRouterGoBack?(): boolean;
  /** Manually synchronizes `NsVueHostContext.setBackHandler` with router + interceptor state. */
  sync(): void;
  /** Unregisters router hooks and clears the Android Back handler. */
  dispose(): void;
}

export const NS_VUE_BACK_CONTROLLER_KEY: InjectionKey<NsVueBackController> = Symbol(
  'NS_VUE_BACK_CONTROLLER',
);

export interface BindNativeScriptRouterBackOptions {
  /** Root path where hardware Back exits the app when history is empty. Default: `'/'`. */
  readonly rootPath?: string | undefined;
  /** Optional top-level interceptor invoked before popping router history. */
  readonly beforeBack?: NsVueBackInterceptor | undefined;
}

function trackRouterHistoryDepth(
  history: RouterHistory | undefined,
  rootPath: string,
): {
  canGoBack: () => boolean;
  restore: () => void;
} {
  if (!history) {
    return { canGoBack: () => false, restore: () => {} };
  }

  const stack: string[] = [];
  let cursor = -1;
  if (history.location && history.location.length > 0) {
    stack.push(history.location);
    cursor = 0;
  }

  const origPush = history.push.bind(history);
  const origReplace = history.replace.bind(history);
  const origGo = history.go.bind(history);

  history.push = (to, data) => {
    // First navigation to rootPath initializes stack base instead of creating a phantom '' -> '/' entry
    if (cursor === -1 || (cursor === 0 && stack[0] === '' && to === rootPath)) {
      stack.length = 0;
      stack.push(to);
      cursor = 0;
    } else {
      stack.splice(cursor + 1);
      stack.push(to);
      cursor = stack.length - 1;
    }
    return origPush(to, data);
  };

  history.replace = (to, data) => {
    if (cursor < 0) {
      stack.push(to);
      cursor = 0;
    } else {
      stack[cursor] = to;
    }
    return origReplace(to, data);
  };

  history.go = (delta, triggerListeners) => {
    if (stack.length > 0) {
      cursor = Math.max(0, Math.min(stack.length - 1, cursor + delta));
    }
    return origGo(delta, triggerListeners);
  };

  return {
    canGoBack: () => {
      if (cursor > 0) return true;
      const state = history.state as { back?: unknown; position?: unknown } | null | undefined;
      if (state && typeof state.back === 'string' && state.back.length > 0) return true;
      if (state && typeof state.position === 'number' && state.position > 0) return true;
      return false;
    },
    restore: () => {
      history.push = origPush;
      history.replace = origReplace;
      history.go = origGo;
    },
  };
}

/**
 * Binds a `vue-router` instance to `NsVueHostContext.setBackHandler` so Android hardware
 * and gesture Back automatically:
 * 1. Runs any registered overlay/modal LIFO interceptors (e.g. closing an expanded player sheet),
 * 2. Pops `vue-router` memory history when `history.state.back` is present,
 * 3. Navigates to `rootPath` (`'/'`) if on a non-root route with empty history,
 * 4. Passes `null` on the root screen with empty history so Android exits the app cleanly.
 */
export function bindNativeScriptRouterBack(
  router: Router,
  hostContext: NsVueHostContext | null,
  options: BindNativeScriptRouterBackOptions = {},
): NsVueBackController {
  const rootPath = options.rootPath ?? '/';
  interface RegisteredInterceptor {
    readonly order: number;
    readonly priority: number;
    readonly fn: NsVueBackInterceptor;
    readonly isActive: (() => boolean) | undefined;
  }
  const interceptors: RegisteredInterceptor[] = [];
  let nextOrder = 1;
  if (options.beforeBack) {
    interceptors.push({
      order: nextOrder++,
      priority: 0,
      fn: options.beforeBack,
      isActive: undefined,
    });
  }

  const historyTracker = trackRouterHistoryDepth(router.options?.history, rootPath);
  let disposed = false;
  let inFlight = false;

  const hasActiveInterceptor = (): boolean => {
    for (let i = 0; i < interceptors.length; i += 1) {
      const entry = interceptors[i]!;
      if (!entry.isActive || entry.isActive()) return true;
    }
    return false;
  };

  const canRouterGoBack = (): boolean => {
    if (historyTracker.canGoBack()) return true;
    const currentPath = router.currentRoute?.value?.path ?? rootPath;
    return currentPath !== rootPath;
  };

  const canHandleBack = (): boolean => {
    if (hasActiveInterceptor()) return true;
    return canRouterGoBack();
  };

  const handleBackPress = async (): Promise<void> => {
    if (disposed || inFlight) return;
    inFlight = true;
    try {
      // 1. Run interceptors in priority-descending, then LIFO order
      //    (e.g. dismiss Teleport full-screen player sheet first, then pop stack router)
      const snapshot = [...interceptors].sort(
        (a, b) => b.priority - a.priority || b.order - a.order,
      );
      for (let i = 0; i < snapshot.length; i += 1) {
        if (disposed) return;
        const entry = snapshot[i]!;
        if (!interceptors.includes(entry)) continue;
        if (entry.isActive && !entry.isActive()) continue;
        let consumed = false;
        try {
          consumed = Boolean(await entry.fn());
        } catch (err) {
          console.error('[NsVueBackController] Back interceptor error:', err);
          consumed = false;
        }
        if (disposed) return;
        if (consumed) {
          sync();
          return;
        }
      }

      if (disposed) return;

      // 2. Pop vue-router memory history when available
      if (historyTracker.canGoBack()) {
        router.back();
        return;
      }

      // 3. Fallback to root route if currently on a non-root path
      const currentPath = router.currentRoute?.value?.path ?? rootPath;
      if (currentPath !== rootPath) {
        await router.replace(rootPath);
        if (disposed) return;
      }
      sync();
    } finally {
      inFlight = false;
    }
  };

  const sync = (): void => {
    if (disposed || !hostContext) return;
    if (canHandleBack()) {
      hostContext.setBackHandler(() => {
        void handleBackPress();
      });
    } else {
      hostContext.setBackHandler(null);
    }
  };

  const removeAfterEach = router.afterEach(() => {
    sync();
  });

  // Sync immediately for initial state
  sync();

  return {
    pushInterceptor(
      interceptor: NsVueBackInterceptor,
      interceptorOptions?: NsVueBackInterceptorOptions,
    ): () => void {
      const entry: RegisteredInterceptor = {
        order: nextOrder++,
        priority: interceptorOptions?.priority ?? 0,
        fn: interceptor,
        isActive: interceptorOptions?.isActive,
      };
      interceptors.push(entry);
      sync();
      return () => {
        const idx = interceptors.indexOf(entry);
        if (idx !== -1) {
          interceptors.splice(idx, 1);
          sync();
        }
      };
    },
    canRouterGoBack,
    sync,
    dispose(): void {
      if (disposed) return;
      disposed = true;
      interceptors.length = 0;
      removeAfterEach();
      historyTracker.restore();
      hostContext?.setBackHandler(null);
    },
  };
}

export interface CreateNativeScriptVueRouterOptions
  extends Omit<RouterOptions, 'history' | 'routes'> {
  readonly routes: readonly RouteRecordRaw[];
  readonly base?: string | undefined;
  readonly hostContext?: NsVueHostContext | null | undefined;
  readonly rootPath?: string | undefined;
  readonly beforeBack?: NsVueBackInterceptor | undefined;
}

export interface NativeScriptVueRouterBundle {
  readonly router: Router;
  readonly history: RouterHistory;
  readonly backController: NsVueBackController;
  /** Installs both `vue-router` and `NS_VUE_BACK_CONTROLLER_KEY` onto a NativeScript Vue app. */
  install(app: App<unknown>): void;
  /** Attaches or re-binds an `NsVueHostContext` after router creation. */
  bindHost(hostContext: NsVueHostContext | null): NsVueBackController;
}

/**
 * Creates a zero-DOM `vue-router` backed by `createMemoryHistory()` and wired to
 * `NsVueHostContext` Android hardware/gesture Back navigation.
 *
 * Mirrors `provideNativeScriptRouter` in `@ns-experiment/angular`.
 */
export function createNativeScriptVueRouter(
  options: CreateNativeScriptVueRouterOptions,
): NativeScriptVueRouterBundle {
  const { routes, base, hostContext = null, rootPath, beforeBack, ...rest } = options;
  const history = createMemoryHistory(base);
  const router = createRouter({
    ...rest,
    history,
    routes,
  });

  let activeBackController = bindNativeScriptRouterBack(router, hostContext, {
    rootPath,
    beforeBack,
  });

  return {
    router,
    history,
    get backController(): NsVueBackController {
      return activeBackController;
    },
    install(app: App<unknown>): void {
      app.use(router as unknown as Plugin);
      app.provide(NS_VUE_BACK_CONTROLLER_KEY, activeBackController);
    },
    bindHost(nextHost: NsVueHostContext | null): NsVueBackController {
      activeBackController.dispose();
      activeBackController = bindNativeScriptRouterBack(router, nextHost, {
        rootPath,
        beforeBack,
      });
      return activeBackController;
    },
  };
}

/**
 * Vue composable for screens/overlays to register a scoped Android hardware Back
 * interceptor (automatically unregistered on unmount).
 */
export function useNativeScriptBack(
  interceptor: NsVueBackInterceptor,
  options?: NsVueBackInterceptorOptions,
): () => void {
  const controller = inject(NS_VUE_BACK_CONTROLLER_KEY, null);
  if (!controller) {
    return () => {};
  }
  const unregister = controller.pushInterceptor(interceptor, options);
  onUnmounted(unregister);
  return unregister;
}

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
  NS_VUE_STACK_ENTRY_KEY,
  NS_VUE_STACK_ROUTER_KEY,
  NavBackCoordinator,
  NavigationStackController,
  NsStackRouterView,
  SPRING_SCREEN,
  SPRING_SHEET,
  StackRouterView,
  animateStackTransition,
  createNsVueStackRouter,
  dispatchActionBarEvent,
  dispatchFragmentHostEvent,
  getStackAnimationEngine,
  isNativeFragmentHostAvailable,
  matchStackRoute,
  transitionToWireCode,
  useOptionalStackRouter,
  useStackRoute,
  useStackRouter,
  type ActionBarActionItem,
  type ActionBarOptions,
  type CreateNsVueStackRouterOptions,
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
  type NsStackParams,
  type NsStackRouteMatch,
  type NsStackRouteRecord,
  type NsVueStackRouter,
} from './stack-router.js';
