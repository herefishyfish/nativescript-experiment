import type { NodeId } from '@ns-experiment/kernel';
import {
  AnimationEngine,
  type AnimationCommandSink,
  type AnimationEngineMode,
  type AnimationHandle,
  type AnimationOutcome,
  type AnimationSpec,
} from '@ns-experiment/widget-animations';
import type {
  FragmentActiveEvent,
  FragmentDestroyedEvent,
  FragmentHostController,
  FragmentPopEvent,
} from './fragment-host.js';

export type NavTransitionType =
  | 'shared-axis-x'
  | 'slide'
  | 'modal'
  | 'fade-through'
  | 'fade'
  | 'shared-axis-z'
  | 'none';

export type NavEntryState = 'entering' | 'active' | 'backgrounded' | 'exiting';

export type NavTransitionDirection = 'push' | 'pop';

export interface NavStackEntry<TParams = Record<string, unknown>> {
  readonly key: string;
  readonly route: string;
  readonly params: TParams;
  readonly state: NavEntryState;
  readonly transition: NavTransitionType;
  readonly nodeId: NodeId | null;
}

export interface NavInitialEntry<TParams = Record<string, unknown>> {
  readonly route: string;
  readonly params?: TParams | undefined;
  readonly key?: string | undefined;
  readonly transition?: NavTransitionType | undefined;
}

export interface NavPushOptions {
  readonly transition?: NavTransitionType | undefined;
  readonly key?: string | undefined;
  readonly animated?: boolean | undefined;
  readonly clearHistory?: boolean | undefined;
}

export interface NavPopOptions {
  readonly transition?: NavTransitionType | undefined;
  readonly animated?: boolean | undefined;
}

export interface NavReplaceOptions {
  readonly transition?: NavTransitionType | undefined;
  readonly key?: string | undefined;
  readonly animated?: boolean | undefined;
}

export interface NavClearHistoryOptions {
  /** Keep the current active entry as the sole root entry. Default: `true`. */
  readonly keepActive?: boolean | undefined;
}

export type NavStackListener<TParams = Record<string, unknown>> = (
  entries: readonly NavStackEntry<TParams>[],
  activeEntry: NavStackEntry<TParams> | null,
) => void;

export interface NavTransitionContext<TParams = Record<string, unknown>> {
  readonly direction: NavTransitionDirection;
  readonly transition: NavTransitionType;
  readonly primaryEntry: NavStackEntry<TParams>;
  readonly secondaryEntry: NavStackEntry<TParams> | null;
}

/**
 * Minimal structural host runtime interface matching `@ns-experiment/host`
 * `KernelHostRuntime` without coupling `widget-navigation` to host internals.
 */
export interface NavHostAdapter {
  readonly kernel: AnimationCommandSink<NodeId> & { flush(): number };
  readonly viewport: Readonly<{ width: number; height: number }>;
  readonly isNativeNapiBackend?: boolean | undefined;
  readonly androidRuntime?: unknown | null | undefined;
  registerAnimationEventListener(
    listener: (animId: number, event: 'start' | 'finish' | 'cancel', nodeId: number) => void,
  ): () => void;
  setBackHandler?(handler: (() => void) | null): void;
  setPredictiveBackNodes?(topNodeId: number, belowNodeId: number, transitionKind: number): void;
}

export interface NavStackAnimationOptions {
  /** Shared `AnimationEngine` (e.g. `mode: 'native'`). If omitted and `host` is set, one is created/cached per host. */
  readonly engine?: AnimationEngine<NodeId> | null | undefined;
  /** Optional host runtime (`KernelHostRuntime`). */
  readonly host?: NavHostAdapter | null | undefined;
  /** Viewport dimensions or dynamic getter (defaults to `host.viewport` or 393x800). */
  readonly viewport?:
    | Readonly<{ width: number; height: number }>
    | (() => Readonly<{ width: number; height: number }>)
    | undefined;
  /** Optional command flush callback (defaults to `() => host.kernel.flush()` when `host` is set). */
  readonly flush?: (() => void) | undefined;
  /**
   * Force immediate completion without awaiting native `anim:finish`.
   * When omitted: defaults to `true` for headless hosts (`!host.isNativeNapiBackend && !host.androidRuntime`),
   * and `false` when an explicit `engine` or native Android host is used.
   */
  readonly immediate?: boolean | undefined;
  /** Optional safety timeout in ms if native `anim:finish` never fires. */
  readonly fallbackTimeoutMs?: number | undefined;
  readonly mode?: AnimationEngineMode | undefined;
  readonly parallaxFactor?: number | undefined;
  readonly backgroundOpacity?: number | undefined;
  readonly fadeDurationMs?: number | undefined;
}

export interface NavigationStackControllerOptions<TParams = Record<string, unknown>> {
  readonly initialEntry?: NavInitialEntry<TParams> | undefined;
  readonly initialEntries?: readonly NavInitialEntry<TParams>[] | undefined;
  readonly defaultTransition?: NavTransitionType | undefined;
  /**
   * Minimum number of non-exiting entries retained on `pop()`.
   * Defaults to `0` when `allowEmpty` is `true`, otherwise `1`.
   */
  readonly minDepth?: number | undefined;
  /** Allow popping the last screen so the stack can become empty (ideal for overlay stacks over tabs). Default: `false`. */
  readonly allowEmpty?: boolean | undefined;
  /** Called once for each entry removed/unmounted (deferred until exit transition finishes on animated `pop`). */
  readonly onEntryUnmount?: ((entry: NavStackEntry<TParams>) => void) | undefined;
  /** Optional hook invoked when a push/pop/replace transition starts. */
  readonly onTransitionStart?: ((context: NavTransitionContext<TParams>) => void) | undefined;
  /** Optional built-in native `"NSA1"` animation driver configuration. */
  readonly animation?: NavStackAnimationOptions | undefined;
  /** Optional native Android `"ns/FragmentHost"` controller for real AndroidX Fragment transactions. */
  readonly fragmentHost?: FragmentHostController | null | undefined;
}

export interface StackTransitionOptions {
  readonly transition: NavTransitionType;
  readonly direction: NavTransitionDirection;
  /** Entering screen root `NodeId` on push, or exiting screen root `NodeId` on pop. */
  readonly primaryNodeId: NodeId | null;
  /** Underlying screen root `NodeId` on push, or revealing screen root `NodeId` on pop. */
  readonly secondaryNodeId?: NodeId | null | undefined;
  /** Viewport dimensions in dp/points. Defaults to `{ width: 393, height: 800 }`. */
  readonly viewport?: Readonly<{ width: number; height: number }> | undefined;
  /** `AnimationEngine` instance (recommended `mode: 'native'`). If null/omitted, completes immediately. */
  readonly engine?: AnimationEngine<NodeId> | null | undefined;
  /** Optional flush callback invoked once after submitting all `"NSA1"` animation slabs. */
  readonly flush?: (() => void) | undefined;
  /** When `true`, settles immediately without awaiting native `anim:finish` events (headless test fallback). */
  readonly immediate?: boolean | undefined;
  /** Optional safety timeout in ms to finish if native `anim:finish` does not arrive. */
  readonly fallbackTimeoutMs?: number | undefined;
  /** Optional animation mode override forwarded into generated specs. */
  readonly mode?: AnimationEngineMode | undefined;
  /** Optional callback invoked once when the transition finishes or is cancelled. */
  readonly onComplete?: ((outcome: AnimationOutcome) => void) | undefined;
  /** Underlying parallax ratio for `slide` transitions. Default: `0.28`. */
  readonly parallaxFactor?: number | undefined;
  /** Underlying target opacity for `slide` transitions. Default: `0.86`. */
  readonly backgroundOpacity?: number | undefined;
  /** Duration in ms for `fade` / `fade-through` transitions. Default: `220`. */
  readonly fadeDurationMs?: number | undefined;
}

export interface StackTransitionHandle {
  readonly transition: NavTransitionType;
  readonly direction: NavTransitionDirection;
  readonly handles: readonly AnimationHandle<NodeId>[];
  readonly finished: Promise<AnimationOutcome>;
  readonly settled: boolean;
  cancel(commit?: boolean): void;
  finish(): void;
}

export interface NavBackHost {
  setBackHandler(handler: (() => void) | null): void;
}

/**
 * Back press interceptor. Return `true` to consume the back event and stop
 * propagation; return `false` or `void` to fall through to lower-priority handlers.
 */
export type NavBackInterceptor = () => boolean | void;

export interface NavBackRegistrationOptions {
  /** Higher priority runs first; equal priorities run in LIFO order. Default: `0`. */
  readonly priority?: number | undefined;
  /** Dynamic predicate indicating whether this interceptor is currently eligible. */
  readonly isActive?: (() => boolean) | undefined;
}

export interface NavBackAttachStackOptions {
  readonly priority?: number | undefined;
  /** Optional extra predicate (e.g. tab active check) combined with `stack.canGoBack`. */
  readonly isActive?: (() => boolean) | undefined;
  readonly popOptions?: NavPopOptions | undefined;
  /**
   * When `false` (default), a stack backed by a native Android `FragmentHost` yields
   * hardware Back directly to AndroidX `FragmentManager` for OS-level Predictive Back.
   */
  readonly interceptNativeFragmentBack?: boolean | undefined;
}

/** Canonical screen-transition spring matching 90Hz native Choreographer feel. */
export const SPRING_SCREEN = Object.freeze({
  kind: 'spring' as const,
  stiffness: 290,
  damping: 26,
  mass: 1,
});

export const SPRING_SHEET = Object.freeze({
  kind: 'spring' as const,
  stiffness: 260,
  damping: 24,
  mass: 1,
});

/** Material 3 Emphasized Decelerate curve: `cubic-bezier(0.05, 0.7, 0.1, 1.0)`. */
export const M3_EMPHASIZED_DECELERATE = Object.freeze({
  kind: 'cubicBezier' as const,
  x1: 0.05,
  y1: 0.7,
  x2: 0.1,
  y2: 1.0,
});

/** Material 3 Emphasized Accelerate curve: `cubic-bezier(0.3, 0.0, 0.8, 0.15)`. */
export const M3_EMPHASIZED_ACCELERATE = Object.freeze({
  kind: 'cubicBezier' as const,
  x1: 0.3,
  y1: 0.0,
  x2: 0.8,
  y2: 0.15,
});

export const DEFAULT_STACK_VIEWPORT = Object.freeze({
  width: 393,
  height: 800,
});

export const DEFAULT_SLIDE_PARALLAX = 0.28;
export const DEFAULT_SLIDE_BG_OPACITY = 0.86;
export const DEFAULT_FADE_DURATION_MS = 220;

/** Maps a `NavTransitionType` to its numeric host/predictive-back transition code. */
export function transitionToWireCode(transition: NavTransitionType): number {
  switch (transition) {
    case 'none':
      return 0;
    case 'slide':
      return 1;
    case 'modal':
      return 2;
    case 'fade':
    case 'fade-through':
      return 3;
    case 'shared-axis-x':
      return 4;
    case 'shared-axis-z':
      return 5;
    default: {
      const _exhaustive: never = transition;
      return _exhaustive;
    }
  }
}

const hostEngineCache = new WeakMap<NavHostAdapter, AnimationEngine<NodeId>>();

/**
 * Returns a shared native-mode `AnimationEngine<NodeId>` bound to a host's
 * `kernel` and `registerAnimationEventListener`, cached per host instance.
 */
export function getStackAnimationEngine(host: NavHostAdapter): AnimationEngine<NodeId> {
  let engine = hostEngineCache.get(host);
  if (!engine) {
    engine = new AnimationEngine<NodeId>(host.kernel, { mode: 'native' });
    host.registerAnimationEventListener((animId, event) => {
      engine!.handleNativeEvent(animId, event);
    });
    hostEngineCache.set(host, engine);
  }
  return engine;
}

function isHeadlessHost(host: NavHostAdapter): boolean {
  return !host.isNativeNapiBackend && host.androidRuntime == null;
}

function buildTransitionSpecs(
  transition: NavTransitionType,
  direction: NavTransitionDirection,
  width: number,
  height: number,
  parallaxFactor: number,
  backgroundOpacity: number,
  fadeDurationMs: number,
  mode: AnimationEngineMode | undefined,
): { primary: AnimationSpec | null; secondary: AnimationSpec | null } {
  const modeProp = mode !== undefined ? { mode } : {};
  const parallaxOffset = -width * parallaxFactor;

  switch (transition) {
    case 'none':
      return { primary: null, secondary: null };

    case 'shared-axis-x':
      if (direction === 'push') {
        return {
          primary: {
            kind: 'timing',
            durationMs: 300,
            curve: M3_EMPHASIZED_DECELERATE,
            ...modeProp,
            from: { translateX: 48, opacity: 0, scaleX: 0.96, scaleY: 0.96 },
            to: { translateX: 0, opacity: 1, scaleX: 1, scaleY: 1 },
          },
          secondary: {
            kind: 'timing',
            durationMs: 300,
            curve: M3_EMPHASIZED_DECELERATE,
            ...modeProp,
            from: { translateX: 0, opacity: 1 },
            to: { translateX: -24, opacity: 0.85 },
          },
        };
      }
      return {
        primary: {
          kind: 'timing',
          durationMs: 260,
          curve: M3_EMPHASIZED_ACCELERATE,
          ...modeProp,
          from: { translateX: 0, opacity: 1, scaleX: 1, scaleY: 1 },
          to: { translateX: 48, opacity: 0, scaleX: 0.95, scaleY: 0.95 },
        },
        secondary: {
          kind: 'timing',
          durationMs: 280,
          curve: M3_EMPHASIZED_DECELERATE,
          ...modeProp,
          from: { translateX: -24, opacity: 0.85 },
          to: { translateX: 0, opacity: 1 },
        },
      };

    case 'slide':
      if (direction === 'push') {
        return {
          primary: {
            ...SPRING_SCREEN,
            ...modeProp,
            from: { translateX: width },
            to: { translateX: 0 },
          },
          secondary: {
            ...SPRING_SCREEN,
            ...modeProp,
            from: { translateX: 0, opacity: 1 },
            to: { translateX: parallaxOffset, opacity: backgroundOpacity },
          },
        };
      }
      return {
        primary: {
          ...SPRING_SCREEN,
          ...modeProp,
          from: { translateX: 0 },
          to: { translateX: width },
        },
        secondary: {
          ...SPRING_SCREEN,
          ...modeProp,
          from: { translateX: parallaxOffset, opacity: backgroundOpacity },
          to: { translateX: 0, opacity: 1 },
        },
      };

    case 'modal':
      if (direction === 'push') {
        return {
          primary: {
            ...SPRING_SHEET,
            ...modeProp,
            from: { translateY: height },
            to: { translateY: 0 },
          },
          secondary: {
            ...SPRING_SHEET,
            ...modeProp,
            from: { scaleX: 1, scaleY: 1, opacity: 1 },
            to: { scaleX: 0.94, scaleY: 0.94, opacity: 0.78 },
          },
        };
      }
      return {
        primary: {
          ...SPRING_SHEET,
          ...modeProp,
          from: { translateY: 0 },
          to: { translateY: height },
        },
        secondary: {
          ...SPRING_SHEET,
          ...modeProp,
          from: { scaleX: 0.94, scaleY: 0.94, opacity: 0.78 },
          to: { scaleX: 1, scaleY: 1, opacity: 1 },
        },
      };

    case 'fade-through':
      if (direction === 'push') {
        return {
          primary: {
            kind: 'timing',
            durationMs: fadeDurationMs,
            curve: M3_EMPHASIZED_DECELERATE,
            ...modeProp,
            from: { opacity: 0, scaleX: 0.92, scaleY: 0.92 },
            to: { opacity: 1, scaleX: 1, scaleY: 1 },
          },
          secondary: {
            kind: 'timing',
            durationMs: Math.max(120, Math.round(fadeDurationMs * 0.8)),
            curve: M3_EMPHASIZED_ACCELERATE,
            ...modeProp,
            from: { opacity: 1 },
            to: { opacity: 0 },
          },
        };
      }
      return {
        primary: {
          kind: 'timing',
          durationMs: fadeDurationMs,
          curve: M3_EMPHASIZED_ACCELERATE,
          ...modeProp,
          from: { opacity: 1, scaleX: 1, scaleY: 1 },
          to: { opacity: 0, scaleX: 0.92, scaleY: 0.92 },
        },
        secondary: {
          kind: 'timing',
          durationMs: fadeDurationMs,
          curve: M3_EMPHASIZED_DECELERATE,
          ...modeProp,
          from: { opacity: 0 },
          to: { opacity: 1 },
        },
      };

    case 'fade':
      if (direction === 'push') {
        return {
          primary: {
            kind: 'timing',
            durationMs: fadeDurationMs,
            curve: 'easeOut',
            ...modeProp,
            from: { opacity: 0 },
            to: { opacity: 1 },
          },
          secondary: null,
        };
      }
      return {
        primary: {
          kind: 'timing',
          durationMs: fadeDurationMs,
          curve: 'easeIn',
          ...modeProp,
          from: { opacity: 1 },
          to: { opacity: 0 },
        },
        secondary: null,
      };

    case 'shared-axis-z':
      if (direction === 'push') {
        return {
          primary: {
            kind: 'timing',
            durationMs: 300,
            curve: M3_EMPHASIZED_DECELERATE,
            ...modeProp,
            from: { scaleX: 0.86, scaleY: 0.86, opacity: 0 },
            to: { scaleX: 1, scaleY: 1, opacity: 1 },
          },
          secondary: {
            kind: 'timing',
            durationMs: 300,
            curve: M3_EMPHASIZED_DECELERATE,
            ...modeProp,
            from: { scaleX: 1, scaleY: 1, opacity: 1 },
            to: { scaleX: 1.08, scaleY: 1.08, opacity: 0 },
          },
        };
      }
      return {
        primary: {
          kind: 'timing',
          durationMs: 260,
          curve: M3_EMPHASIZED_ACCELERATE,
          ...modeProp,
          from: { scaleX: 1, scaleY: 1, opacity: 1 },
          to: { scaleX: 0.86, scaleY: 0.86, opacity: 0 },
        },
        secondary: {
          kind: 'timing',
          durationMs: 280,
          curve: M3_EMPHASIZED_DECELERATE,
          ...modeProp,
          from: { scaleX: 1.08, scaleY: 1.08, opacity: 0 },
          to: { scaleX: 1, scaleY: 1, opacity: 1 },
        },
      };

    default: {
      const _exhaustive: never = transition;
      return _exhaustive;
    }
  }
}

/**
 * Runs a coordinated push/pop transition using `@ns-experiment/widget-animations`
 * `AnimationEngine` (`mode: 'native'` `"NSA1"` slabs).
 *
 * Falls back cleanly to immediate completion when `transition === 'none'`,
 * `immediate === true`, `engine` is omitted, or `primaryNodeId` is `null`.
 */
export function animateStackTransition(options: StackTransitionOptions): StackTransitionHandle {
  const {
    transition,
    direction,
    primaryNodeId,
    secondaryNodeId = null,
    engine = null,
    flush,
    immediate = false,
    fallbackTimeoutMs = 0,
    mode,
    onComplete,
  } = options;

  const viewport = options.viewport ?? DEFAULT_STACK_VIEWPORT;
  const width = viewport.width > 0 ? viewport.width : DEFAULT_STACK_VIEWPORT.width;
  const height = viewport.height > 0 ? viewport.height : DEFAULT_STACK_VIEWPORT.height;
  const parallaxFactor = options.parallaxFactor ?? DEFAULT_SLIDE_PARALLAX;
  const backgroundOpacity = options.backgroundOpacity ?? DEFAULT_SLIDE_BG_OPACITY;
  const fadeDurationMs = options.fadeDurationMs ?? DEFAULT_FADE_DURATION_MS;

  if (transition === 'none' || immediate || !engine || primaryNodeId === null) {
    onComplete?.('finished');
    return {
      transition,
      direction,
      handles: Object.freeze([]),
      finished: Promise.resolve('finished'),
      settled: true,
      cancel(): void {},
      finish(): void {},
    };
  }

  const specs = buildTransitionSpecs(
    transition,
    direction,
    width,
    height,
    parallaxFactor,
    backgroundOpacity,
    fadeDurationMs,
    mode,
  );

  if (!specs.primary) {
    onComplete?.('finished');
    return {
      transition,
      direction,
      handles: Object.freeze([]),
      finished: Promise.resolve('finished'),
      settled: true,
      cancel(): void {},
      finish(): void {},
    };
  }

  const handles: AnimationHandle<NodeId>[] = [];
  handles.push(engine.animate(primaryNodeId, specs.primary));
  if (secondaryNodeId !== null && secondaryNodeId !== primaryNodeId && specs.secondary) {
    handles.push(engine.animate(secondaryNodeId, specs.secondary));
  }
  flush?.();

  let settled = false;
  let timer: ReturnType<typeof setTimeout> | null = null;
  let resolveFinished!: (outcome: AnimationOutcome) => void;
  const finished = new Promise<AnimationOutcome>((resolve) => {
    resolveFinished = resolve;
  });

  const settle = (outcome: AnimationOutcome): void => {
    if (settled) return;
    settled = true;
    if (timer !== null) {
      clearTimeout(timer);
      timer = null;
    }
    resolveFinished(outcome);
    onComplete?.(outcome);
  };

  void Promise.all(handles.map((h) => h.finished)).then((outcomes) => {
    const finalOutcome: AnimationOutcome = outcomes.includes('cancelled')
      ? 'cancelled'
      : 'finished';
    settle(finalOutcome);
  });

  if (fallbackTimeoutMs > 0) {
    timer = setTimeout(() => {
      if (settled) return;
      for (const h of handles) {
        h.finish();
      }
      flush?.();
      settle('finished');
    }, fallbackTimeoutMs);
  }

  const frozenHandles = Object.freeze(handles);

  return {
    transition,
    direction,
    handles: frozenHandles,
    finished,
    get settled(): boolean {
      return settled;
    },
    cancel(commit = true): void {
      if (settled) return;
      for (const h of frozenHandles) {
        h.cancel({ commit });
      }
      flush?.();
      settle('cancelled');
    },
    finish(): void {
      if (settled) return;
      for (const h of frozenHandles) {
        h.finish();
      }
      flush?.();
      settle('finished');
    },
  };
}

interface MutableStackEntry<TParams> {
  readonly key: string;
  readonly route: string;
  readonly params: TParams;
  state: NavEntryState;
  transition: NavTransitionType;
  nodeId: NodeId | null;
}

interface PendingPushAnimation {
  readonly token: number;
  readonly entryKey: string;
  readonly underlyingKey: string | null;
  readonly transition: NavTransitionType;
}

interface PendingFragmentCommit {
  readonly op: 'setRoot' | 'push' | 'replace';
  readonly entryKey: string;
  readonly transition: NavTransitionType;
  readonly addToBackStack: boolean;
}

function freezeEntry<TParams>(entry: MutableStackEntry<TParams>): NavStackEntry<TParams> {
  return Object.freeze({
    key: entry.key,
    route: entry.route,
    params: entry.params,
    state: entry.state,
    transition: entry.transition,
    nodeId: entry.nodeId,
  });
}

function resolveTransition(
  explicit: NavTransitionType | undefined,
  animated: boolean | undefined,
  fallback: NavTransitionType,
): NavTransitionType {
  if (animated === false) return 'none';
  return explicit ?? fallback;
}

/**
 * Framework-agnostic mobile navigation stack state machine and transition coordinator.
 *
 * Powers `<page-router-outlet>` (Angular), `<NsStackRouterView>` (Vue),
 * `<NavigationStack>` (Solid/React), and XML navigation demos.
 *
 * Supports BOTH:
 * - Real native AndroidX `Fragment` transactions via an attached `FragmentHostController`
 *   (`"ns/FragmentHost"` + `NsPageFragment` + OS-level Predictive Back), AND
 * - Native `"NSA1"` / headless Vitest stack transitions when no `FragmentHost` is attached.
 */
export class NavigationStackController<TParams = Record<string, unknown>> {
  private readonly items: MutableStackEntry<TParams>[] = [];
  private snapshot: readonly NavStackEntry<TParams>[] = Object.freeze([]);
  private readonly listeners = new Set<NavStackListener<TParams>>();
  private readonly defaultTransition: NavTransitionType;
  private readonly minDepth: number;
  private readonly allowEmpty: boolean;
  private readonly onEntryUnmount: ((entry: NavStackEntry<TParams>) => void) | undefined;
  private readonly onTransitionStart:
    | ((context: NavTransitionContext<TParams>) => void)
    | undefined;
  private readonly animation: NavStackAnimationOptions | undefined;

  private fragmentHost: FragmentHostController | null = null;
  private detachFragmentListeners: (() => void) | null = null;
  private readonly fragmentCommittedKeys = new Set<string>();
  private readonly pendingFragmentCommits = new Map<string, PendingFragmentCommit>();

  private nextKeyId = 1;
  private transitionToken = 0;
  private activeTransitionHandle: StackTransitionHandle | null = null;
  private pendingPushAnimation: PendingPushAnimation | null = null;
  private pendingClearHistoryBelowKey: string | null = null;

  constructor(options: NavigationStackControllerOptions<TParams> = {}) {
    this.defaultTransition = options.defaultTransition ?? 'slide';
    this.allowEmpty = options.allowEmpty ?? false;
    this.minDepth = Math.max(0, options.minDepth ?? (this.allowEmpty ? 0 : 1));
    this.onEntryUnmount = options.onEntryUnmount;
    this.onTransitionStart = options.onTransitionStart;
    this.animation = options.animation;

    const initialList: readonly NavInitialEntry<TParams>[] =
      options.initialEntries && options.initialEntries.length > 0
        ? options.initialEntries
        : options.initialEntry
          ? [options.initialEntry]
          : [];

    for (let i = 0; i < initialList.length; i += 1) {
      const init = initialList[i]!;
      const isTop = i === initialList.length - 1;
      const key = init.key ?? this.allocateKey();
      this.items.push({
        key,
        route: init.route,
        params: (init.params ?? ({} as TParams)) as TParams,
        state: isTop ? 'active' : 'backgrounded',
        transition: init.transition ?? 'none',
        nodeId: null,
      });
      this.pendingFragmentCommits.set(key, {
        op: i === 0 && !this.allowEmpty ? 'setRoot' : 'push',
        entryKey: key,
        transition: 'none',
        addToBackStack: i > 0 || this.allowEmpty,
      });
    }

    this.rebuildSnapshot();

    if (options.fragmentHost) {
      this.attachFragmentHost(options.fragmentHost);
    }
  }

  /** Whether this stack is currently backed by a native Android `"ns/FragmentHost"`. */
  get isFragmentBacked(): boolean {
    return this.fragmentHost !== null;
  }

  /** Mounted stack entries in bottom-to-top order (including backgrounded & exiting entries). */
  get entries(): readonly NavStackEntry<TParams>[] {
    return this.snapshot;
  }

  /** Topmost non-exiting entry (`entering` or `active`), or `null` when empty. */
  get activeEntry(): NavStackEntry<TParams> | null {
    for (let i = this.snapshot.length - 1; i >= 0; i -= 1) {
      const entry = this.snapshot[i]!;
      if (entry.state !== 'exiting') return entry;
    }
    return null;
  }

  /** Logical depth of non-exiting entries on the stack. */
  get depth(): number {
    let count = 0;
    for (let i = 0; i < this.items.length; i += 1) {
      if (this.items[i]!.state !== 'exiting') count += 1;
    }
    return count;
  }

  /** Whether `pop()` can pop at least one screen without dropping below `minDepth`. */
  get canGoBack(): boolean {
    return this.depth > this.minDepth;
  }

  /** Whether any entry is currently `entering` or `exiting`, or an animation handle is in flight. */
  get isTransitioning(): boolean {
    if (this.activeTransitionHandle && !this.activeTransitionHandle.settled) {
      return true;
    }
    for (let i = 0; i < this.items.length; i += 1) {
      const st = this.items[i]!.state;
      if (st === 'entering' || st === 'exiting') return true;
    }
    return false;
  }

  getEntry(entryKey: string): NavStackEntry<TParams> | undefined {
    for (let i = 0; i < this.snapshot.length; i += 1) {
      if (this.snapshot[i]!.key === entryKey) return this.snapshot[i];
    }
    return undefined;
  }

  /**
   * Attaches (or detaches when `null`) a native Android `FragmentHostController`.
   * Commits any already-mounted entries with non-null `nodeId`s into the fragment host
   * and subscribes to OS-driven `fragmentPop` / `fragmentActive` / `fragmentDestroyed` events.
   */
  attachFragmentHost(host: FragmentHostController | null): () => void {
    this.detachFragmentListeners?.();
    this.detachFragmentListeners = null;
    this.fragmentHost = host;
    this.fragmentCommittedKeys.clear();

    if (!host) {
      return () => {};
    }

    const unsubPop = host.onFragmentPop((ev) => this.handleNativeFragmentPop(ev));
    const unsubActive = host.onFragmentActive((ev) => this.handleNativeFragmentActive(ev));
    const unsubDestroyed = host.onFragmentDestroyed((ev) =>
      this.handleNativeFragmentDestroyed(ev),
    );

    const detach = (): void => {
      unsubPop();
      unsubActive();
      unsubDestroyed();
      if (this.fragmentHost === host) {
        this.fragmentHost = null;
      }
      if (this.detachFragmentListeners === detach) {
        this.detachFragmentListeners = null;
      }
    };
    this.detachFragmentListeners = detach;

    // Commit any entries that already have attached native NodeIds.
    for (let i = 0; i < this.items.length; i += 1) {
      const item = this.items[i]!;
      if (item.state === 'exiting' || item.nodeId === null) continue;
      const pending = this.pendingFragmentCommits.get(item.key);
      if (pending) {
        this.pendingFragmentCommits.delete(item.key);
        this.commitFragmentOp(pending, item.nodeId);
      } else {
        this.commitFragmentOp(
          {
            op: i === 0 && !this.allowEmpty ? 'setRoot' : 'push',
            entryKey: item.key,
            transition: i === 0 ? 'none' : item.transition,
            addToBackStack: i > 0 || this.allowEmpty,
          },
          item.nodeId,
        );
      }
    }

    return detach;
  }

  /**
   * Pushes a new screen onto the stack. The previous active entry is marked
   * `'backgrounded'` (remaining mounted so scroll/component state survives).
   */
  push(
    route: string,
    params: TParams = {} as TParams,
    options: NavPushOptions = {},
  ): NavStackEntry<TParams> {
    const transition = resolveTransition(
      options.transition,
      options.animated,
      this.defaultTransition,
    );

    const removedOnInterrupt = this.interruptInFlight();
    const previous = this.findTopNonExiting();
    if (previous) {
      previous.state = 'backgrounded';
    }

    const isFragment = this.fragmentHost !== null;
    const immediate = isFragment
      ? transition === 'none'
      : this.shouldCompleteImmediately(transition);
    const key = options.key ?? this.allocateKey();
    const entry: MutableStackEntry<TParams> = {
      key,
      route,
      params,
      state: immediate ? 'active' : 'entering',
      transition,
      nodeId: null,
    };
    this.items.push(entry);

    const isRootInRootedStack = !this.allowEmpty && this.depth === 1;
    this.pendingFragmentCommits.set(key, {
      op: isRootInRootedStack ? 'setRoot' : 'push',
      entryKey: key,
      transition: isRootInRootedStack ? 'none' : transition,
      addToBackStack: !isRootInRootedStack,
    });

    const clearHistoryRemoved: NavStackEntry<TParams>[] = [];
    if (options.clearHistory) {
      if (immediate) {
        clearHistoryRemoved.push(...this.removeEntriesBelow(entry.key));
        if (isFragment) {
          this.fragmentHost?.clearHistory(true);
        }
      } else {
        this.pendingClearHistoryBelowKey = entry.key;
      }
    }

    const token = ++this.transitionToken;
    this.rebuildSnapshot();

    const entrySnapshot = this.getEntry(entry.key)!;
    const previousSnapshot = previous ? (this.getEntry(previous.key) ?? null) : null;

    if (!isFragment && !immediate && this.animation) {
      this.pendingPushAnimation = {
        token,
        entryKey: entry.key,
        underlyingKey: previous?.key ?? null,
        transition,
      };
    }

    this.flushUnmountCallbacks(removedOnInterrupt);
    this.flushUnmountCallbacks(clearHistoryRemoved);

    if (!immediate) {
      this.onTransitionStart?.({
        direction: 'push',
        transition,
        primaryEntry: entrySnapshot,
        secondaryEntry: previousSnapshot,
      });
    }

    this.syncPredictiveBack();
    this.notify();
    return entrySnapshot;
  }

  /**
   * Pops `count` entries (default 1) without dropping below `minDepth`.
   * Marks the top popped entry `'exiting'` and reveals the underlying entry as
   * `'active'`, deferring `onEntryUnmount` and removal until the exit transition completes.
   */
  pop(count = 1, options: NavPopOptions = {}): NavStackEntry<TParams> | null {
    const steps = Math.max(1, count | 0);
    const nonExitingIndices = this.collectNonExitingIndices();
    const maxPoppable = nonExitingIndices.length - this.minDepth;
    if (maxPoppable <= 0) {
      return null;
    }

    const removedOnInterrupt = this.interruptInFlight();
    const freshIndices = this.collectNonExitingIndices();
    const actualSteps = Math.min(steps, freshIndices.length - this.minDepth);
    if (actualSteps <= 0) {
      this.rebuildSnapshot();
      this.flushUnmountCallbacks(removedOnInterrupt);
      if (removedOnInterrupt.length > 0) this.notify();
      return null;
    }

    const topIdx = freshIndices[freshIndices.length - 1]!;
    const topItem = this.items[topIdx]!;
    const revealPosition = freshIndices.length - 1 - actualSteps;
    const revealItem = revealPosition >= 0 ? this.items[freshIndices[revealPosition]!]! : null;

    // Immediately remove any intermediate entries skipped when popping > 1 screen.
    const skippedRemoved: NavStackEntry<TParams>[] = [];
    if (actualSteps > 1) {
      const skippedKeys = new Set<string>();
      for (let i = revealPosition + 1; i < freshIndices.length - 1; i += 1) {
        const idx = freshIndices[i]!;
        skippedKeys.add(this.items[idx]!.key);
      }
      for (let i = this.items.length - 1; i >= 0; i -= 1) {
        const candidate = this.items[i]!;
        if (skippedKeys.has(candidate.key)) {
          this.items.splice(i, 1);
          this.fragmentCommittedKeys.delete(candidate.key);
          this.pendingFragmentCommits.delete(candidate.key);
          skippedRemoved.push(freezeEntry(candidate));
        }
      }
    }

    if (revealItem) {
      revealItem.state = 'active';
    }

    const transition = resolveTransition(
      options.transition,
      options.animated,
      topItem.transition,
    );
    const isFragment = this.fragmentHost !== null;
    const immediate = isFragment
      ? transition === 'none' || !this.fragmentCommittedKeys.has(topItem.key)
      : this.shouldCompleteImmediately(transition) ||
        (this.animation !== undefined && topItem.nodeId === null);

    const poppedRemoved: NavStackEntry<TParams>[] = [];
    let poppedSnapshot: NavStackEntry<TParams>;

    if (immediate) {
      const idx = this.items.indexOf(topItem);
      if (idx >= 0) this.items.splice(idx, 1);
      this.fragmentCommittedKeys.delete(topItem.key);
      this.pendingFragmentCommits.delete(topItem.key);
      topItem.state = 'exiting';
      poppedSnapshot = freezeEntry(topItem);
      poppedRemoved.push(poppedSnapshot);
    } else {
      topItem.state = 'exiting';
      topItem.transition = transition;
      poppedSnapshot = freezeEntry(topItem);
    }

    const token = ++this.transitionToken;
    this.rebuildSnapshot();
    const revealSnapshot = revealItem ? (this.getEntry(revealItem.key) ?? null) : null;

    this.flushUnmountCallbacks(removedOnInterrupt);
    this.flushUnmountCallbacks(skippedRemoved);
    this.flushUnmountCallbacks(poppedRemoved);

    if (isFragment) {
      this.fragmentHost?.pop(actualSteps, transition);
    } else if (!immediate) {
      this.onTransitionStart?.({
        direction: 'pop',
        transition,
        primaryEntry: poppedSnapshot,
        secondaryEntry: revealSnapshot,
      });

      if (this.animation) {
        this.launchBuiltInTransition(
          token,
          'pop',
          transition,
          topItem.key,
          topItem.nodeId,
          revealItem?.nodeId ?? null,
        );
      }
    }

    this.syncPredictiveBack();
    this.notify();
    return poppedSnapshot;
  }

  /** Replaces the current top entry with a new route. */
  replace(
    route: string,
    params: TParams = {} as TParams,
    options: NavReplaceOptions = {},
  ): NavStackEntry<TParams> {
    const transition = resolveTransition(options.transition, options.animated, 'fade');
    const removedOnInterrupt = this.interruptInFlight();
    const previous = this.findTopNonExiting();
    const isFragment = this.fragmentHost !== null;
    const immediate = isFragment
      ? transition === 'none'
      : this.shouldCompleteImmediately(transition);

    const removedImmediate: NavStackEntry<TParams>[] = [];
    if (previous) {
      if (immediate) {
        const idx = this.items.indexOf(previous);
        if (idx >= 0) this.items.splice(idx, 1);
        this.fragmentCommittedKeys.delete(previous.key);
        this.pendingFragmentCommits.delete(previous.key);
        previous.state = 'exiting';
        removedImmediate.push(freezeEntry(previous));
      } else {
        previous.state = 'exiting';
      }
    }

    const key = options.key ?? this.allocateKey();
    const entry: MutableStackEntry<TParams> = {
      key,
      route,
      params,
      state: immediate ? 'active' : 'entering',
      transition,
      nodeId: null,
    };
    this.items.push(entry);

    this.pendingFragmentCommits.set(key, {
      op: 'replace',
      entryKey: key,
      transition,
      addToBackStack: this.depth > 1 || this.allowEmpty,
    });

    const token = ++this.transitionToken;
    this.rebuildSnapshot();

    const entrySnapshot = this.getEntry(entry.key)!;
    const previousSnapshot = previous ? (this.getEntry(previous.key) ?? null) : null;

    if (!isFragment && !immediate && this.animation) {
      this.pendingPushAnimation = {
        token,
        entryKey: entry.key,
        underlyingKey: previous?.key ?? null,
        transition,
      };
    }

    this.flushUnmountCallbacks(removedOnInterrupt);
    this.flushUnmountCallbacks(removedImmediate);

    if (!immediate) {
      this.onTransitionStart?.({
        direction: 'push',
        transition,
        primaryEntry: entrySnapshot,
        secondaryEntry: previousSnapshot,
      });
    }

    this.syncPredictiveBack();
    this.notify();
    return entrySnapshot;
  }

  /** Pops all entries above the bottommost root entry. */
  popToRoot(options: NavPopOptions = {}): NavStackEntry<TParams> | null {
    const currentDepth = this.depth;
    if (currentDepth <= 1) return null;
    return this.pop(currentDepth - 1, options);
  }

  /**
   * Removes historical entries from the stack and invokes `onEntryUnmount` for each.
   * By default (`keepActive: true`), keeps the active entry as the sole root screen.
   */
  clearHistory(options: NavClearHistoryOptions = {}): readonly NavStackEntry<TParams>[] {
    const keepActive = options.keepActive ?? true;
    const removed: NavStackEntry<TParams>[] = [];

    this.cancelActiveHandle();
    this.pendingPushAnimation = null;
    this.pendingClearHistoryBelowKey = null;
    this.transitionToken += 1;

    if (!keepActive) {
      while (this.items.length > 0) {
        const item = this.items.pop()!;
        this.fragmentCommittedKeys.delete(item.key);
        this.pendingFragmentCommits.delete(item.key);
        removed.push(freezeEntry(item));
      }
    } else {
      const top = this.findTopNonExiting();
      if (!top) {
        while (this.items.length > 0) {
          const item = this.items.pop()!;
          this.fragmentCommittedKeys.delete(item.key);
          this.pendingFragmentCommits.delete(item.key);
          removed.push(freezeEntry(item));
        }
      } else {
        top.state = 'active';
        for (let i = this.items.length - 1; i >= 0; i -= 1) {
          const item = this.items[i]!;
          if (item !== top) {
            this.items.splice(i, 1);
            this.fragmentCommittedKeys.delete(item.key);
            this.pendingFragmentCommits.delete(item.key);
            removed.push(freezeEntry(item));
          }
        }
      }
    }

    if (this.fragmentHost && removed.length > 0) {
      this.fragmentHost.clearHistory(keepActive);
    }

    this.rebuildSnapshot();
    this.flushUnmountCallbacks(removed);
    this.syncPredictiveBack();
    if (removed.length > 0) {
      this.notify();
    }
    return Object.freeze(removed);
  }

  /**
   * Binds a mounted screen's root kernel `NodeId` to its stack entry.
   * Does not trigger `subscribe` listeners (safe to invoke from framework mount/ref callbacks),
   * commits pending native `FragmentTransaction`s when a `FragmentHost` is attached,
   * and kicks off any pending built-in `"NSA1"` push transition once the entering node is ready.
   */
  attachNode(entryKey: string, nodeId: NodeId | null): boolean {
    const item = this.items.find((e) => e.key === entryKey);
    if (!item) return false;
    if (item.nodeId === nodeId) return true;

    item.nodeId = nodeId;
    this.rebuildSnapshot();

    if (nodeId !== null && this.fragmentHost) {
      const pendingFrag = this.pendingFragmentCommits.get(entryKey);
      if (pendingFrag) {
        this.pendingFragmentCommits.delete(entryKey);
        this.commitFragmentOp(pendingFrag, nodeId);
      }
    } else if (
      nodeId !== null &&
      this.pendingPushAnimation &&
      this.pendingPushAnimation.entryKey === entryKey &&
      this.animation
    ) {
      const pending = this.pendingPushAnimation;
      this.pendingPushAnimation = null;
      const underlying = pending.underlyingKey
        ? this.items.find((e) => e.key === pending.underlyingKey)
        : undefined;
      this.launchBuiltInTransition(
        pending.token,
        'push',
        pending.transition,
        entryKey,
        nodeId,
        underlying?.nodeId ?? null,
      );
    }

    this.syncPredictiveBack();
    return true;
  }

  /**
   * Completes an in-flight transition for `entryKey` (or all transitioning entries
   * when omitted): promotes `'entering'` -> `'active'` and removes `'exiting'`
   * entries (invoking `onEntryUnmount`).
   */
  completeTransition(entryKey?: string): boolean {
    let changed = false;
    const removed: NavStackEntry<TParams>[] = [];

    if (entryKey === undefined) {
      this.pendingPushAnimation = null;
      if (this.activeTransitionHandle && !this.activeTransitionHandle.settled) {
        const handle = this.activeTransitionHandle;
        this.activeTransitionHandle = null;
        handle.finish();
      } else {
        this.activeTransitionHandle = null;
      }

      for (let i = this.items.length - 1; i >= 0; i -= 1) {
        const item = this.items[i]!;
        if (item.state === 'exiting') {
          this.items.splice(i, 1);
          this.fragmentCommittedKeys.delete(item.key);
          this.pendingFragmentCommits.delete(item.key);
          removed.push(freezeEntry(item));
          changed = true;
        } else if (item.state === 'entering') {
          item.state = 'active';
          changed = true;
        }
      }
      if (this.pendingClearHistoryBelowKey) {
        const key = this.pendingClearHistoryBelowKey;
        this.pendingClearHistoryBelowKey = null;
        const cleared = this.removeEntriesBelow(key);
        if (cleared.length > 0) {
          removed.push(...cleared);
          changed = true;
        }
      }
    } else {
      const idx = this.items.findIndex((e) => e.key === entryKey);
      if (idx < 0) return false;
      const item = this.items[idx]!;
      if (item.state === 'entering') {
        item.state = 'active';
        changed = true;
        if (this.pendingPushAnimation?.entryKey === entryKey) {
          this.pendingPushAnimation = null;
        }
        // Complete any paired exiting entry from a `replace()` transition.
        for (let i = this.items.length - 1; i >= 0; i -= 1) {
          const other = this.items[i]!;
          if (other.state === 'exiting') {
            this.items.splice(i, 1);
            this.fragmentCommittedKeys.delete(other.key);
            this.pendingFragmentCommits.delete(other.key);
            removed.push(freezeEntry(other));
          }
        }
        if (this.pendingClearHistoryBelowKey === entryKey) {
          this.pendingClearHistoryBelowKey = null;
          removed.push(...this.removeEntriesBelow(entryKey));
        }
      } else if (item.state === 'exiting') {
        this.items.splice(idx, 1);
        this.fragmentCommittedKeys.delete(item.key);
        this.pendingFragmentCommits.delete(item.key);
        removed.push(freezeEntry(item));
        changed = true;
      }
    }

    if (!changed) return false;

    this.rebuildSnapshot();
    this.flushUnmountCallbacks(removed);
    this.syncPredictiveBack();
    this.notify();
    return true;
  }

  /** Subscribes to stack mutations. Returns an unsubscribe function. */
  subscribe(listener: NavStackListener<TParams>): () => void {
    this.listeners.add(listener);
    return () => {
      this.listeners.delete(listener);
    };
  }

  /** Cancels in-flight transitions, detaches any FragmentHost listeners, and clears listeners. */
  dispose(): void {
    this.cancelActiveHandle();
    this.pendingPushAnimation = null;
    this.pendingClearHistoryBelowKey = null;
    this.pendingFragmentCommits.clear();
    this.fragmentCommittedKeys.clear();
    this.detachFragmentListeners?.();
    this.detachFragmentListeners = null;
    this.fragmentHost = null;
    this.transitionToken += 1;
    this.animation?.host?.setPredictiveBackNodes?.(0, 0, 0);
    this.listeners.clear();
  }

  private commitFragmentOp(pending: PendingFragmentCommit, nodeId: NodeId): void {
    if (!this.fragmentHost) return;
    this.fragmentCommittedKeys.add(pending.entryKey);
    switch (pending.op) {
      case 'setRoot':
        this.fragmentHost.setRoot(pending.entryKey, nodeId);
        return;
      case 'push':
        this.fragmentHost.push({
          key: pending.entryKey,
          nodeId,
          transition: pending.transition,
          addToBackStack: pending.addToBackStack,
        });
        return;
      case 'replace':
        this.fragmentHost.replace({
          key: pending.entryKey,
          nodeId,
          transition: pending.transition,
          addToBackStack: pending.addToBackStack,
        });
        return;
      default: {
        const _exhaustive: never = pending.op;
        return _exhaustive;
      }
    }
  }

  private handleNativeFragmentActive(event: FragmentActiveEvent): void {
    if (!event.key) return;
    const item = this.items.find((e) => e.key === event.key);
    if (!item) return;
    if (item.state === 'entering') {
      this.completeTransition(event.key);
    }
  }

  private handleNativeFragmentDestroyed(event: FragmentDestroyedEvent): void {
    if (!event.key) return;
    const idx = this.items.findIndex((e) => e.key === event.key);
    if (idx < 0) return;
    const item = this.items[idx]!;
    // Only unmount if this entry is actually exiting (never unmount a backgrounded back-stack screen!).
    if (item.state !== 'exiting') return;
    this.items.splice(idx, 1);
    this.fragmentCommittedKeys.delete(item.key);
    this.pendingFragmentCommits.delete(item.key);
    const removed = freezeEntry(item);
    this.rebuildSnapshot();
    this.flushUnmountCallbacks([removed]);
    this.syncPredictiveBack();
    this.notify();
  }

  private handleNativeFragmentPop(event: FragmentPopEvent): void {
    const remainingSet = new Set(event.remainingKeys);
    const removed: NavStackEntry<TParams>[] = [];
    let changed = false;

    if (event.remainingKeys.length > 0 || event.backStackCount === 0) {
      for (let i = this.items.length - 1; i >= 0; i -= 1) {
        const item = this.items[i]!;
        if (!remainingSet.has(item.key) && this.fragmentCommittedKeys.has(item.key)) {
          this.items.splice(i, 1);
          this.fragmentCommittedKeys.delete(item.key);
          this.pendingFragmentCommits.delete(item.key);
          removed.push(freezeEntry(item));
          changed = true;
        }
      }
    } else if (event.key) {
      const idx = this.items.findIndex((e) => e.key === event.key);
      if (idx >= 0) {
        const item = this.items[idx]!;
        this.items.splice(idx, 1);
        this.fragmentCommittedKeys.delete(item.key);
        this.pendingFragmentCommits.delete(item.key);
        removed.push(freezeEntry(item));
        changed = true;
      }
    }

    const newTop = this.findTopNonExiting();
    if (newTop && newTop.state !== 'active') {
      newTop.state = 'active';
      changed = true;
    }

    if (!changed) return;

    this.rebuildSnapshot();
    this.flushUnmountCallbacks(removed);
    this.syncPredictiveBack();
    this.notify();
  }

  private syncPredictiveBack(): void {
    const host = this.animation?.host;
    if (!host?.setPredictiveBackNodes) return;

    const nonExiting: MutableStackEntry<TParams>[] = [];
    for (let i = 0; i < this.items.length; i += 1) {
      const item = this.items[i]!;
      if (item.state !== 'exiting') nonExiting.push(item);
    }

    if (nonExiting.length > this.minDepth && nonExiting.length >= 1) {
      const top = nonExiting[nonExiting.length - 1]!;
      const below = nonExiting.length >= 2 ? nonExiting[nonExiting.length - 2]! : null;
      host.setPredictiveBackNodes(
        top.nodeId ?? 0,
        below?.nodeId ?? 0,
        transitionToWireCode(top.transition),
      );
    } else {
      host.setPredictiveBackNodes(0, 0, 0);
    }
  }

  private allocateKey(): string {
    return `nav-entry-${this.nextKeyId++}`;
  }

  private rebuildSnapshot(): void {
    this.snapshot = Object.freeze(this.items.map((item) => freezeEntry(item)));
  }

  private findTopNonExiting(): MutableStackEntry<TParams> | null {
    for (let i = this.items.length - 1; i >= 0; i -= 1) {
      const item = this.items[i]!;
      if (item.state !== 'exiting') return item;
    }
    return null;
  }

  private collectNonExitingIndices(): number[] {
    const indices: number[] = [];
    for (let i = 0; i < this.items.length; i += 1) {
      if (this.items[i]!.state !== 'exiting') indices.push(i);
    }
    return indices;
  }

  private removeEntriesBelow(entryKey: string): NavStackEntry<TParams>[] {
    const targetIdx = this.items.findIndex((e) => e.key === entryKey);
    if (targetIdx <= 0) return [];
    const removedItems = this.items.splice(0, targetIdx);
    for (const item of removedItems) {
      this.fragmentCommittedKeys.delete(item.key);
      this.pendingFragmentCommits.delete(item.key);
    }
    return removedItems.map((e) => freezeEntry(e));
  }

  private cancelActiveHandle(): void {
    const handle = this.activeTransitionHandle;
    this.activeTransitionHandle = null;
    if (handle && !handle.settled) {
      handle.cancel(true);
    }
  }

  /**
   * Cancels any in-flight transition cleanly: flushes exiting entries (returning them
   * for unmount notification) and promotes entering entries to active before the next
   * navigation acts on them.
   */
  private interruptInFlight(): NavStackEntry<TParams>[] {
    this.cancelActiveHandle();
    this.pendingPushAnimation = null;

    const removed: NavStackEntry<TParams>[] = [];
    for (let i = this.items.length - 1; i >= 0; i -= 1) {
      const item = this.items[i]!;
      if (item.state === 'exiting') {
        this.items.splice(i, 1);
        this.fragmentCommittedKeys.delete(item.key);
        this.pendingFragmentCommits.delete(item.key);
        removed.push(freezeEntry(item));
      } else if (item.state === 'entering') {
        item.state = 'active';
      }
    }

    if (this.pendingClearHistoryBelowKey) {
      const key = this.pendingClearHistoryBelowKey;
      this.pendingClearHistoryBelowKey = null;
      removed.push(...this.removeEntriesBelow(key));
    }

    return removed;
  }

  private shouldCompleteImmediately(transition: NavTransitionType): boolean {
    if (transition === 'none') return true;
    const anim = this.animation;
    if (!anim) return false;
    if (anim.immediate !== undefined) return anim.immediate;
    if (anim.engine) return false;
    if (anim.host) return isHeadlessHost(anim.host);
    return true;
  }

  private resolveEngine(): AnimationEngine<NodeId> | null {
    const anim = this.animation;
    if (!anim) return null;
    if (anim.engine) return anim.engine;
    if (anim.host) return getStackAnimationEngine(anim.host);
    return null;
  }

  private resolveViewport(): Readonly<{ width: number; height: number }> {
    const anim = this.animation;
    if (!anim) return DEFAULT_STACK_VIEWPORT;
    if (typeof anim.viewport === 'function') return anim.viewport();
    if (anim.viewport) return anim.viewport;
    if (anim.host) return anim.host.viewport;
    return DEFAULT_STACK_VIEWPORT;
  }

  private launchBuiltInTransition(
    token: number,
    direction: NavTransitionDirection,
    transition: NavTransitionType,
    primaryKey: string,
    primaryNodeId: NodeId | null,
    secondaryNodeId: NodeId | null,
  ): void {
    const anim = this.animation;
    if (!anim) return;

    const engine = this.resolveEngine();
    const flush = anim.flush ?? (anim.host ? () => { anim.host!.kernel.flush(); } : undefined);

    const handle = animateStackTransition({
      transition,
      direction,
      primaryNodeId,
      secondaryNodeId,
      viewport: this.resolveViewport(),
      engine,
      flush,
      immediate: this.shouldCompleteImmediately(transition),
      fallbackTimeoutMs: anim.fallbackTimeoutMs,
      mode: anim.mode,
      parallaxFactor: anim.parallaxFactor,
      backgroundOpacity: anim.backgroundOpacity,
      fadeDurationMs: anim.fadeDurationMs,
      onComplete: () => {
        if (this.transitionToken !== token) return;
        this.activeTransitionHandle = null;
        this.completeTransition(primaryKey);
      },
    });

    if (!handle.settled && this.transitionToken === token) {
      this.activeTransitionHandle = handle;
    }
  }

  private flushUnmountCallbacks(removed: readonly NavStackEntry<TParams>[]): void {
    if (!this.onEntryUnmount || removed.length === 0) return;
    for (let i = 0; i < removed.length; i += 1) {
      this.onEntryUnmount(removed[i]!);
    }
  }

  private notify(): void {
    const entries = this.snapshot;
    const active = this.activeEntry;
    for (const listener of [...this.listeners]) {
      listener(entries, active);
    }
  }
}

interface BackRegistrationEntry {
  readonly order: number;
  readonly priority: number;
  readonly interceptor: NavBackInterceptor;
  readonly isActive: (() => boolean) | undefined;
}

/**
 * LIFO hardware-back interceptor coordinator synced with a host's `setBackHandler`.
 *
 * Modals, bottom sheets, and `canDeactivate` route guards register interceptors
 * that execute before `NavigationStackController.pop()`. Automatically installs
 * or clears `host.setBackHandler(...)` based on whether any interceptor is active.
 */
export class NavBackCoordinator {
  private host: NavBackHost | null;
  private readonly entries = new Set<BackRegistrationEntry>();
  private readonly cleanups = new Set<() => void>();
  private nextOrder = 1;
  private hostHandlerInstalled = false;
  private readonly boundBackCallback: () => void;

  constructor(host: NavBackHost | null = null) {
    this.host = host;
    this.boundBackCallback = () => {
      this.handleBack();
    };
  }

  /** Total registered back interceptors. */
  get size(): number {
    return this.entries.size;
  }

  /** Whether at least one registered interceptor is currently active/eligible. */
  get hasActiveInterceptor(): boolean {
    for (const entry of this.entries) {
      if (!entry.isActive || entry.isActive()) return true;
    }
    return false;
  }

  /** Attaches (or detaches when `null`) the host `setBackHandler` target. */
  bindHost(host: NavBackHost | null): void {
    if (this.host === host) {
      this.syncHost();
      return;
    }
    if (this.host && this.hostHandlerInstalled) {
      this.host.setBackHandler(null);
      this.hostHandlerInstalled = false;
    }
    this.host = host;
    this.syncHost();
  }

  /**
   * Registers a back interceptor. Runs in priority-descending, then LIFO order.
   * Returns an unregister function.
   */
  register(
    interceptor: NavBackInterceptor,
    options: NavBackRegistrationOptions = {},
  ): () => void {
    const entry: BackRegistrationEntry = {
      order: this.nextOrder++,
      priority: options.priority ?? 0,
      interceptor,
      isActive: options.isActive,
    };
    this.entries.add(entry);
    this.syncHost();

    let disposed = false;
    return () => {
      if (disposed) return;
      disposed = true;
      this.entries.delete(entry);
      this.syncHost();
    };
  }

  /**
   * Convenience binding that attaches a `NavigationStackController` as a back
   * interceptor, automatically syncing the host back handler whenever `canGoBack` changes.
   *
   * When `stack.isFragmentBacked` is `true` (and `interceptNativeFragmentBack` is not set),
   * yields hardware Back directly to AndroidX `FragmentManager` so Android 14-16 Predictive Back
   * runs natively unless a higher-priority JS modal/sheet/guard is active.
   */
  attachStack<TParams>(
    stack: NavigationStackController<TParams>,
    options: NavBackAttachStackOptions = {},
  ): () => void {
    const isActive = (): boolean => {
      if (stack.isFragmentBacked && !options.interceptNativeFragmentBack) {
        return false;
      }
      return stack.canGoBack && (options.isActive ? options.isActive() : true);
    };

    const unregisterInterceptor = this.register(
      () => {
        if (!isActive()) return false;
        return stack.pop(1, options.popOptions) !== null;
      },
      {
        priority: options.priority,
        isActive,
      },
    );

    const unsubscribeStack = stack.subscribe(() => {
      this.syncHost();
    });

    let disposed = false;
    const cleanup = (): void => {
      if (disposed) return;
      disposed = true;
      this.cleanups.delete(cleanup);
      unsubscribeStack();
      unregisterInterceptor();
    };
    this.cleanups.add(cleanup);
    return cleanup;
  }

  /**
   * Dispatches a hardware-back event through registered interceptors in
   * priority-descending, LIFO order. Returns `true` if any interceptor consumed it.
   */
  handleBack(): boolean {
    const ordered = [...this.entries].sort(
      (a, b) => b.priority - a.priority || b.order - a.order,
    );

    let handled = false;
    for (let i = 0; i < ordered.length; i += 1) {
      const entry = ordered[i]!;
      if (!this.entries.has(entry)) continue;
      if (entry.isActive && !entry.isActive()) continue;
      if (entry.interceptor() === true) {
        handled = true;
        break;
      }
    }

    this.syncHost();
    return handled;
  }

  /** Re-evaluates `hasActiveInterceptor` and updates `host.setBackHandler(...)` if changed. */
  syncHost(): void {
    if (!this.host) return;
    const shouldInstall = this.hasActiveInterceptor;
    if (shouldInstall && !this.hostHandlerInstalled) {
      this.hostHandlerInstalled = true;
      this.host.setBackHandler(this.boundBackCallback);
    } else if (!shouldInstall && this.hostHandlerInstalled) {
      this.hostHandlerInstalled = false;
      this.host.setBackHandler(null);
    }
  }

  /** Unregisters all interceptors and clears the host back handler. */
  dispose(): void {
    for (const cleanup of [...this.cleanups]) {
      cleanup();
    }
    this.cleanups.clear();
    this.entries.clear();
    if (this.host && this.hostHandlerInstalled) {
      this.host.setBackHandler(null);
    }
    this.hostHandlerInstalled = false;
  }
}
