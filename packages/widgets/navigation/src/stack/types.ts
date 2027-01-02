import type { NodeId } from '@ns-experiment/kernel';
import type {
  AnimationCommandSink,
  AnimationEngine,
  AnimationEngineMode,
  AnimationHandle,
  AnimationOutcome,
} from '@ns-experiment/widget-animations';
import type { FragmentHostController } from '../fragment-host.js';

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

export interface MutableStackEntry<TParams> {
  readonly key: string;
  readonly route: string;
  readonly params: TParams;
  state: NavEntryState;
  transition: NavTransitionType;
  nodeId: NodeId | null;
}

export interface PendingPushAnimation {
  readonly token: number;
  readonly entryKey: string;
  readonly underlyingKey: string | null;
  readonly transition: NavTransitionType;
}

export interface PendingFragmentCommit {
  readonly op: 'setRoot' | 'push' | 'replace';
  readonly entryKey: string;
  readonly transition: NavTransitionType;
  readonly addToBackStack: boolean;
}

export function freezeEntry<TParams>(entry: MutableStackEntry<TParams>): NavStackEntry<TParams> {
  return Object.freeze({
    key: entry.key,
    route: entry.route,
    params: entry.params,
    state: entry.state,
    transition: entry.transition,
    nodeId: entry.nodeId,
  });
}

export function resolveTransition(
  explicit: NavTransitionType | undefined,
  animated: boolean | undefined,
  fallback: NavTransitionType,
): NavTransitionType {
  if (animated === false) return 'none';
  return explicit ?? fallback;
}
