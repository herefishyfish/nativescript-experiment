export {
  ACTION_BAR_EVENTS,
  ACTION_BAR_WIDGET_NAME,
  ActionBarController,
  ActionBarWidget,
  dispatchActionBarEvent,
  type ActionBarActionItem,
  type ActionBarEventName,
  type ActionBarOptions,
} from './action-bar.js';

export {
  FRAGMENT_HOST_EVENTS,
  FRAGMENT_HOST_WIDGET_NAME,
  FragmentHostController,
  FragmentHostWidget,
  dispatchFragmentHostEvent,
  isNativeFragmentHostAvailable,
  type FragmentActiveEvent,
  type FragmentDestroyedEvent,
  type FragmentHostCommand,
  type FragmentHostEventName,
  type FragmentHostOptions,
  type FragmentHostSupportProbe,
  type FragmentPopEvent,
} from './fragment-host.js';

export {
  DEFAULT_FADE_DURATION_MS,
  DEFAULT_SLIDE_BG_OPACITY,
  DEFAULT_SLIDE_PARALLAX,
  DEFAULT_STACK_VIEWPORT,
  M3_EMPHASIZED_ACCELERATE,
  M3_EMPHASIZED_DECELERATE,
  NavBackCoordinator,
  NavigationStackController,
  SPRING_SCREEN,
  SPRING_SHEET,
  animateStackTransition,
  getStackAnimationEngine,
  transitionToWireCode,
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
} from './stack-controller.js';

/** Canonical 8-bit widget opcode for Navigation (0xA7). */
export const NAVIGATION_WIDGET_OPCODE = 0xa7 as const;

export const NavigationProp = {
  PUSH: 1,
  POP: 2,
  REPLACE: 3,
  SET_ACTIVE_TAB: 4,
  TRANSITION: 5,
  ROUTE_NAME: 6,
  SHARED_ELEMENT: 7,
  TRANSITION_DURATION: 8,
} as const;

export type NavigationPropId =
  (typeof NavigationProp)[keyof typeof NavigationProp];

export const NavigationTransition = {
  NONE: 0,
  SLIDE: 1,
  FADE: 2,
  MODAL: 3,
  FLIP: 4,
} as const;

export type NavigationTransitionValue =
  (typeof NavigationTransition)[keyof typeof NavigationTransition];

export interface WidgetCommandSink<TNode extends number = number> {
  createNode(widgetOpcode: number, flags?: number): TNode;
  setWidgetProp(
    nodeId: TNode,
    widgetOpcode: number,
    propId: number,
    arg0: number,
    arg1?: number,
  ): void;
  setWidgetStringProp(
    nodeId: TNode,
    widgetOpcode: number,
    propId: number,
    value: string,
  ): void;
}

export type RouteParams = Readonly<Record<string, unknown>>;

export type RouteExecutionMode = 'aot' | 'ota-napi';

export interface RouteDefinition<TNode extends number = number> {
  readonly name: string;
  readonly mode: RouteExecutionMode;
  readonly mount: (params: RouteParams) => TNode;
  readonly unmount?: (nodeId: TNode) => void;
}

export interface RouteEntry<TNode extends number = number> {
  readonly key: number;
  readonly name: string;
  readonly params: RouteParams;
  readonly transition: NavigationTransitionValue;
  readonly durationMs?: number | undefined;
  readonly sharedElements?: readonly string[] | undefined;
  readonly mode: RouteExecutionMode;
  readonly nodeId: TNode | null;
}

export interface NavigateOptions {
  readonly transition?: NavigationTransitionValue | undefined;
  readonly animated?: boolean | undefined;
  readonly durationMs?: number | undefined;
  readonly sharedElements?: readonly string[] | undefined;
}

export type NavigationListener<TNode extends number = number> = (
  entry: RouteEntry<TNode> | null,
  backStack: readonly RouteEntry<TNode>[],
) => void;

/** Allocates a native Navigation host container (`opcode = 0xA7`). */
export function createNavigator<TNode extends number>(
  sink: WidgetCommandSink<TNode>,
  flags = 0,
): TNode {
  return sink.createNode(NAVIGATION_WIDGET_OPCODE, flags);
}

/**
 * Stack and tab navigation router emitting flat binary navigation commands to
 * `WidgetCommandSink`, with AOT + Hybrid OTA route registration hooks.
 */
export class NavigationRouter<TNode extends number = number> {
  private readonly sink: WidgetCommandSink<TNode>;
  readonly nodeId: TNode;
  private readonly routes = new Map<string, RouteDefinition<TNode>>();
  private readonly stack: RouteEntry<TNode>[] = [];
  private readonly tabs: string[] = [];
  private activeTab = 0;
  private nextEntryKey = 1;
  private readonly listeners = new Set<NavigationListener<TNode>>();

  constructor(sink: WidgetCommandSink<TNode>, navigatorNodeId?: TNode) {
    this.sink = sink;
    this.nodeId = navigatorNodeId ?? createNavigator(sink);
  }

  /** Registers an AOT or N-API route handler. */
  registerRoute(definition: RouteDefinition<TNode>): this {
    this.routes.set(definition.name, definition);
    return this;
  }

  /**
   * Hybrid Release hook: overrides an existing AOT route with a dynamic
   * OTA N-API route handler at runtime without replacing the router or kernel.
   */
  overrideRoute(definition: RouteDefinition<TNode>): this {
    this.routes.set(definition.name, definition);
    return this;
  }

  getRouteDefinition(name: string): RouteDefinition<TNode> | undefined {
    return this.routes.get(name);
  }

  get backStack(): readonly RouteEntry<TNode>[] {
    return [...this.stack];
  }

  get currentEntry(): RouteEntry<TNode> | null {
    return this.stack.length > 0 ? this.stack[this.stack.length - 1]! : null;
  }

  get canGoBack(): boolean {
    return this.stack.length > 1;
  }

  get activeTabIndex(): number {
    return this.activeTab;
  }

  setTabs(routeNames: readonly string[]): void {
    this.tabs.length = 0;
    this.tabs.push(...routeNames);
    this.activeTab = 0;
    if (routeNames.length > 0) {
      this.selectTab(0);
    }
  }

  selectTab(index: number): string | null {
    if (index < 0 || index >= this.tabs.length) {
      return null;
    }
    this.activeTab = index;
    const tabRoute = this.tabs[index]!;
    this.sink.setWidgetStringProp(
      this.nodeId,
      NAVIGATION_WIDGET_OPCODE,
      NavigationProp.ROUTE_NAME,
      tabRoute,
    );
    this.sink.setWidgetProp(
      this.nodeId,
      NAVIGATION_WIDGET_OPCODE,
      NavigationProp.SET_ACTIVE_TAB,
      index >>> 0,
    );
    return tabRoute;
  }

  push(
    routeName: string,
    params: RouteParams = {},
    options: NavigateOptions = {},
  ): RouteEntry<TNode> {
    const transition = options.transition ?? NavigationTransition.SLIDE;
    const def = this.routes.get(routeName);
    const screenNode = def ? def.mount(params) : null;
    const entry: RouteEntry<TNode> = {
      key: this.nextEntryKey++,
      name: routeName,
      params: Object.freeze({ ...params }),
      transition,
      ...(options.durationMs !== undefined ? { durationMs: options.durationMs } : {}),
      ...(options.sharedElements !== undefined
        ? { sharedElements: Object.freeze([...options.sharedElements]) }
        : {}),
      mode: def?.mode ?? 'aot',
      nodeId: screenNode,
    };

    this.stack.push(entry);
    this.emitTransitionMetadata(routeName, transition, options);
    this.sink.setWidgetProp(
      this.nodeId,
      NAVIGATION_WIDGET_OPCODE,
      NavigationProp.PUSH,
      (screenNode ?? 0) >>> 0,
      options.animated === false ? 0 : 1,
    );

    this.notify();
    return entry;
  }

  pop(count = 1): RouteEntry<TNode> | null {
    const steps = Math.max(1, count | 0);
    let popped: RouteEntry<TNode> | null = null;
    let poppedCount = 0;

    while (poppedCount < steps && this.stack.length > 1) {
      const removed = this.stack.pop()!;
      popped = removed;
      poppedCount += 1;
      if (removed.nodeId !== null) {
        this.routes.get(removed.name)?.unmount?.(removed.nodeId);
      }
    }

    if (poppedCount > 0) {
      this.sink.setWidgetProp(
        this.nodeId,
        NAVIGATION_WIDGET_OPCODE,
        NavigationProp.POP,
        poppedCount >>> 0,
      );
      this.notify();
    }

    return popped;
  }

  replace(
    routeName: string,
    params: RouteParams = {},
    options: NavigateOptions = {},
  ): RouteEntry<TNode> {
    const transition = options.transition ?? NavigationTransition.FADE;
    const previous = this.stack.pop();
    if (previous && previous.nodeId !== null) {
      this.routes.get(previous.name)?.unmount?.(previous.nodeId);
    }

    const def = this.routes.get(routeName);
    const screenNode = def ? def.mount(params) : null;
    const entry: RouteEntry<TNode> = {
      key: this.nextEntryKey++,
      name: routeName,
      params: Object.freeze({ ...params }),
      transition,
      ...(options.durationMs !== undefined ? { durationMs: options.durationMs } : {}),
      ...(options.sharedElements !== undefined
        ? { sharedElements: Object.freeze([...options.sharedElements]) }
        : {}),
      mode: def?.mode ?? 'aot',
      nodeId: screenNode,
    };

    this.stack.push(entry);
    this.emitTransitionMetadata(routeName, transition, options);
    this.sink.setWidgetProp(
      this.nodeId,
      NAVIGATION_WIDGET_OPCODE,
      NavigationProp.REPLACE,
      (screenNode ?? 0) >>> 0,
      options.animated === false ? 0 : 1,
    );

    this.notify();
    return entry;
  }

  private emitTransitionMetadata(
    routeName: string,
    transition: NavigationTransitionValue,
    options: NavigateOptions,
  ): void {
    this.sink.setWidgetStringProp(
      this.nodeId,
      NAVIGATION_WIDGET_OPCODE,
      NavigationProp.ROUTE_NAME,
      routeName,
    );
    this.sink.setWidgetProp(
      this.nodeId,
      NAVIGATION_WIDGET_OPCODE,
      NavigationProp.TRANSITION,
      transition >>> 0,
    );
    if (
      options.durationMs !== undefined &&
      Number.isFinite(options.durationMs) &&
      options.durationMs >= 0
    ) {
      this.sink.setWidgetProp(
        this.nodeId,
        NAVIGATION_WIDGET_OPCODE,
        NavigationProp.TRANSITION_DURATION,
        Math.round(options.durationMs) >>> 0,
      );
    }
    if (options.sharedElements && options.sharedElements.length > 0) {
      for (const sharedKey of options.sharedElements) {
        this.sink.setWidgetStringProp(
          this.nodeId,
          NAVIGATION_WIDGET_OPCODE,
          NavigationProp.SHARED_ELEMENT,
          sharedKey,
        );
      }
    }
  }

  subscribe(listener: NavigationListener<TNode>): () => void {
    this.listeners.add(listener);
    return () => {
      this.listeners.delete(listener);
    };
  }

  private notify(): void {
    const current = this.currentEntry;
    const snapshot = this.backStack;
    for (const listener of [...this.listeners]) {
      listener(current, snapshot);
    }
  }
}

export const NAVIGATION_AOT_METADATA = Object.freeze({
  packageName: '@ns-experiment/widget-navigation',
  opcode: NAVIGATION_WIDGET_OPCODE,
  props: Object.freeze({
    push: Object.freeze({ id: NavigationProp.PUSH, type: 'u32_pair' }),
    pop: Object.freeze({ id: NavigationProp.POP, type: 'u32' }),
    replace: Object.freeze({ id: NavigationProp.REPLACE, type: 'u32_pair' }),
    setActiveTab: Object.freeze({
      id: NavigationProp.SET_ACTIVE_TAB,
      type: 'u32',
    }),
    transition: Object.freeze({ id: NavigationProp.TRANSITION, type: 'i32' }),
    routeName: Object.freeze({
      id: NavigationProp.ROUTE_NAME,
      type: 'utf8_string',
    }),
    sharedElement: Object.freeze({
      id: NavigationProp.SHARED_ELEMENT,
      type: 'utf8_string',
    }),
    transitionDuration: Object.freeze({
      id: NavigationProp.TRANSITION_DURATION,
      type: 'u32',
    }),
  }),
});
