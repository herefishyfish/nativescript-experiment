import type { NodeId } from '@ns-experiment/kernel';
import type { FragmentHostController } from '../fragment-host.js';
import {
  clearStackEntries,
  collectNonExitingIndices,
  findTopNonExiting,
  flushTransitioningEntries,
  removeEntriesBelow,
  removeEntryAt,
  removeSkippedPopEntries,
  type StackEntryStore,
} from './entry-ops.js';
import {
  applyNativeFragmentActive,
  applyNativeFragmentDestroyed,
  applyNativeFragmentPop,
  commitExistingMountedEntries,
  commitFragmentOp,
  type FragmentEventCallbacks,
} from './fragment-bridge.js';
import {
  animateStackTransition,
  resolveStackAnimationEngine,
  resolveStackViewport,
  shouldTransitionCompleteImmediately,
  syncHostPredictiveBack,
} from './transitions.js';
import {
  freezeEntry,
  resolveTransition,
  type MutableStackEntry,
  type NavClearHistoryOptions,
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
  type PendingFragmentCommit,
  type PendingPushAnimation,
  type StackTransitionHandle,
} from './types.js';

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

  private get entryStore(): StackEntryStore<TParams> {
    return {
      items: this.items,
      fragmentCommittedKeys: this.fragmentCommittedKeys,
      pendingFragmentCommits: this.pendingFragmentCommits,
    };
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

    const fragmentCallbacks: FragmentEventCallbacks<TParams> = {
      items: this.items,
      fragmentCommittedKeys: this.fragmentCommittedKeys,
      pendingFragmentCommits: this.pendingFragmentCommits,
      completeTransition: (key) => this.completeTransition(key),
      findTopNonExiting: () => findTopNonExiting(this.items),
      commitMutation: (removed) => {
        this.rebuildSnapshot();
        this.flushUnmountCallbacks(removed);
        this.syncPredictiveBack();
        this.notify();
      },
    };

    const unsubPop = host.onFragmentPop((ev) => applyNativeFragmentPop(ev, fragmentCallbacks));
    const unsubActive = host.onFragmentActive((ev) =>
      applyNativeFragmentActive(ev, fragmentCallbacks),
    );
    const unsubDestroyed = host.onFragmentDestroyed((ev) =>
      applyNativeFragmentDestroyed(ev, fragmentCallbacks),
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

    commitExistingMountedEntries(
      host,
      this.items,
      this.allowEmpty,
      this.fragmentCommittedKeys,
      this.pendingFragmentCommits,
    );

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
    const previous = findTopNonExiting(this.items);
    if (previous) {
      previous.state = 'backgrounded';
    }

    const isFragment = this.fragmentHost !== null;
    const immediate = isFragment
      ? transition === 'none'
      : shouldTransitionCompleteImmediately(this.animation, transition);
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
        clearHistoryRemoved.push(...removeEntriesBelow(this.entryStore, entry.key));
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
    const nonExitingIndices = collectNonExitingIndices(this.items);
    const maxPoppable = nonExitingIndices.length - this.minDepth;
    if (maxPoppable <= 0) {
      return null;
    }

    const removedOnInterrupt = this.interruptInFlight();
    const freshIndices = collectNonExitingIndices(this.items);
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

    const skippedRemoved =
      actualSteps > 1
        ? removeSkippedPopEntries(this.entryStore, freshIndices, revealPosition)
        : [];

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
      : shouldTransitionCompleteImmediately(this.animation, transition) ||
        (this.animation !== undefined && topItem.nodeId === null);

    const poppedRemoved: NavStackEntry<TParams>[] = [];
    let poppedSnapshot: NavStackEntry<TParams>;

    if (immediate) {
      topItem.state = 'exiting';
      const idx = this.items.indexOf(topItem);
      poppedSnapshot = idx >= 0 ? removeEntryAt(this.entryStore, idx) : freezeEntry(topItem);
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
    const previous = findTopNonExiting(this.items);
    const isFragment = this.fragmentHost !== null;
    const immediate = isFragment
      ? transition === 'none'
      : shouldTransitionCompleteImmediately(this.animation, transition);

    const removedImmediate: NavStackEntry<TParams>[] = [];
    if (previous) {
      if (immediate) {
        previous.state = 'exiting';
        const idx = this.items.indexOf(previous);
        removedImmediate.push(idx >= 0 ? removeEntryAt(this.entryStore, idx) : freezeEntry(previous));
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

    this.cancelActiveHandle();
    this.pendingPushAnimation = null;
    this.pendingClearHistoryBelowKey = null;
    this.transitionToken += 1;

    const removed = clearStackEntries(this.entryStore, keepActive);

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
        commitFragmentOp(this.fragmentHost, this.fragmentCommittedKeys, pendingFrag, nodeId);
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

      const flushed = flushTransitioningEntries(this.entryStore);
      removed.push(...flushed.removed);
      changed = flushed.changed;

      if (this.pendingClearHistoryBelowKey) {
        const key = this.pendingClearHistoryBelowKey;
        this.pendingClearHistoryBelowKey = null;
        const cleared = removeEntriesBelow(this.entryStore, key);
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
        for (let i = this.items.length - 1; i >= 0; i -= 1) {
          if (this.items[i]!.state === 'exiting') {
            removed.push(removeEntryAt(this.entryStore, i));
          }
        }
        if (this.pendingClearHistoryBelowKey === entryKey) {
          this.pendingClearHistoryBelowKey = null;
          removed.push(...removeEntriesBelow(this.entryStore, entryKey));
        }
      } else if (item.state === 'exiting') {
        removed.push(removeEntryAt(this.entryStore, idx));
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

  private syncPredictiveBack(): void {
    syncHostPredictiveBack(this.animation, this.items, this.minDepth);
  }

  private allocateKey(): string {
    return `nav-entry-${this.nextKeyId++}`;
  }

  private rebuildSnapshot(): void {
    this.snapshot = Object.freeze(this.items.map((item) => freezeEntry(item)));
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

    const { removed } = flushTransitioningEntries(this.entryStore);

    if (this.pendingClearHistoryBelowKey) {
      const key = this.pendingClearHistoryBelowKey;
      this.pendingClearHistoryBelowKey = null;
      removed.push(...removeEntriesBelow(this.entryStore, key));
    }

    return removed;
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

    const engine = resolveStackAnimationEngine(anim);
    const flush = anim.flush ?? (anim.host ? () => { anim.host!.kernel.flush(); } : undefined);

    const handle = animateStackTransition({
      transition,
      direction,
      primaryNodeId,
      secondaryNodeId,
      viewport: resolveStackViewport(anim),
      engine,
      flush,
      immediate: shouldTransitionCompleteImmediately(anim, transition),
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
