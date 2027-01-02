import type { NavigationStackController } from './controller.js';
import type {
  NavBackAttachStackOptions,
  NavBackHost,
  NavBackInterceptor,
  NavBackRegistrationOptions,
} from './types.js';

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
