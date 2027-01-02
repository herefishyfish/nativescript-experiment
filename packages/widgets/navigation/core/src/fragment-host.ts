import {
  defineNativeWidget,
  getActiveWireRegistry,
  syncWireRegistry,
  type DynamicCommandTarget,
  type NodeId,
} from '@ns-experiment/kernel';

/** Qualified native wire name registered by `NsFragmentHostPlugin`. */
export const FRAGMENT_HOST_WIDGET_NAME = 'ns/FragmentHost' as const;

export const FRAGMENT_HOST_EVENTS = [
  'fragmentPop',
  'fragmentActive',
  'fragmentDestroyed',
] as const;
export type FragmentHostEventName = (typeof FRAGMENT_HOST_EVENTS)[number];

/**
 * Dynamic wire widget definition for `"ns/FragmentHost"`, backed by a real
 * AndroidX `FragmentContainerView` + `NsPageFragment` + `FragmentTransaction` stack.
 */
export const FragmentHostWidget = defineNativeWidget(FRAGMENT_HOST_WIDGET_NAME, {
  props: {
    commandJson: 'json',
    backgroundColor: 'color',
  },
  events: FRAGMENT_HOST_EVENTS,
});

export type FragmentHostCommand =
  | {
      readonly op: 'setRoot';
      readonly key: string;
      readonly nodeId: number;
    }
  | {
      readonly op: 'push';
      readonly key: string;
      readonly nodeId: number;
      readonly transition: string;
      readonly addToBackStack: boolean;
    }
  | {
      readonly op: 'pop';
      readonly count: number;
      readonly transition?: string | undefined;
    }
  | {
      readonly op: 'replace';
      readonly key: string;
      readonly nodeId: number;
      readonly transition: string;
      readonly addToBackStack?: boolean | undefined;
    }
  | {
      readonly op: 'popToRoot';
      readonly transition?: string | undefined;
    }
  | {
      readonly op: 'setStack';
      readonly entries: readonly { readonly key: string; readonly nodeId: number }[];
      readonly transition?: string | undefined;
    }
  | {
      readonly op: 'clearHistory';
      readonly keepActive: boolean;
    };

export interface FragmentPopEvent {
  readonly key: string;
  readonly nodeId: number;
  readonly remainingKeys: readonly string[];
  readonly backStackCount: number;
}

export interface FragmentActiveEvent {
  readonly key: string;
  readonly nodeId: number;
  readonly backStackCount: number;
}

export interface FragmentDestroyedEvent {
  readonly key: string;
  readonly nodeId: number;
}

export interface FragmentHostOptions {
  /** Existing `NodeId` to adopt; when omitted, creates a new `"ns/FragmentHost"` node. */
  readonly nodeId?: NodeId | number | undefined;
  readonly adoptExistingNode?: boolean | undefined;
  readonly backgroundColor?: number | string | undefined;
  /** Optional command flush callback invoked after dispatching commands. */
  readonly flush?: (() => void) | undefined;
  /** Optional host event registration hook (e.g. `host.registerNodeValueListener`). */
  readonly registerNodeValueListener?:
    | ((nodeId: NodeId, listener: (eventName: string, rawValue: string) => void) => () => void)
    | undefined;
  readonly onFragmentPop?: ((event: FragmentPopEvent) => void) | undefined;
  readonly onFragmentActive?: ((event: FragmentActiveEvent) => void) | undefined;
  readonly onFragmentDestroyed?: ((event: FragmentDestroyedEvent) => void) | undefined;
  /** Ensure the dynamic wire registry is synced before creating the widget. Default: `true`. */
  readonly ensureWireRegistry?: boolean | undefined;
}

const activeFragmentHosts = new Map<number, FragmentHostController>();

/**
 * Routes a native `NsUiEventListener.onNodeValueEvent(nodeId, eventName, rawValue)`
 * callback to the matching live `FragmentHostController`, if registered.
 */
export function dispatchFragmentHostEvent(
  nodeId: NodeId | number,
  eventName: string,
  rawValue = '',
): boolean {
  const ctrl = activeFragmentHosts.get(Number(nodeId));
  if (!ctrl) return false;
  return ctrl.handleNativeEvent(eventName, rawValue);
}

export interface FragmentHostSupportProbe {
  readonly androidRuntime?: {
    hasFragmentHostSupport?(): boolean;
  } | null | undefined;
  getFragmentHostSupport?(): boolean;
}

/**
 * Checks whether real native Android `"ns/FragmentHost"` (`NsFragmentHostPlugin` +
 * `FragmentActivity`) is available on the given host (or active native runtime).
 * Returns `false` in headless Node/Vitest environments unless a native wire handshake
 * was explicitly synced.
 */
export function isNativeFragmentHostAvailable(host?: FragmentHostSupportProbe | null): boolean {
  if (host) {
    if (typeof host.getFragmentHostSupport === 'function') {
      return host.getFragmentHostSupport();
    }
    if (host.androidRuntime) {
      if (typeof host.androidRuntime.hasFragmentHostSupport === 'function') {
        return host.androidRuntime.hasFragmentHostSupport();
      }
      const reg = getActiveWireRegistry() ?? syncWireRegistry();
      return typeof reg.widgets[FRAGMENT_HOST_WIDGET_NAME] === 'object';
    }
    return false;
  }

  const g = globalThis as {
    org?: {
      nativescript?: {
        experiment?: {
          NsAndroidRuntime?: {
            getInstanceOrNull?(): { hasFragmentHostSupport?(): boolean } | null | undefined;
          };
        };
      };
    };
  };
  const runtime = g.org?.nativescript?.experiment?.NsAndroidRuntime?.getInstanceOrNull?.();
  if (runtime && typeof runtime.hasFragmentHostSupport === 'function') {
    return runtime.hasFragmentHostSupport();
  }

  const activeReg = getActiveWireRegistry();
  return activeReg !== null && typeof activeReg.widgets[FRAGMENT_HOST_WIDGET_NAME] === 'object';
}

function parseJsonObject(raw: string): Record<string, unknown> | null {
  try {
    const parsed: unknown = JSON.parse(raw);
    return parsed && typeof parsed === 'object' && !Array.isArray(parsed)
      ? (parsed as Record<string, unknown>)
      : null;
  } catch {
    return null;
  }
}

/**
 * Framework-agnostic controller for `"ns/FragmentHost"` (`androidx.fragment.app.FragmentContainerView`
 * + `NsPageFragment` + real AndroidX `FragmentTransaction` back stack).
 */
export class FragmentHostController {
  readonly nodeId: NodeId;
  private readonly producer: DynamicCommandTarget;
  private readonly flushFn: (() => void) | undefined;
  private readonly popListeners = new Set<(event: FragmentPopEvent) => void>();
  private readonly activeListeners = new Set<(event: FragmentActiveEvent) => void>();
  private readonly destroyedListeners = new Set<(event: FragmentDestroyedEvent) => void>();
  private unsubHostListener: (() => void) | null = null;
  private destroyed = false;

  constructor(producer: DynamicCommandTarget, options: FragmentHostOptions = {}) {
    this.producer = producer;
    this.flushFn = options.flush;

    if (options.ensureWireRegistry !== false && !getActiveWireRegistry()) {
      syncWireRegistry();
    }

    if (options.adoptExistingNode && options.nodeId !== undefined) {
      this.nodeId = (Number(options.nodeId) >>> 0) as NodeId;
    } else {
      this.nodeId = FragmentHostWidget.create(producer, options.nodeId);
    }

    activeFragmentHosts.set(Number(this.nodeId), this);

    if (options.registerNodeValueListener) {
      this.unsubHostListener = options.registerNodeValueListener(
        this.nodeId,
        (eventName, rawValue) => {
          this.handleNativeEvent(eventName, rawValue);
        },
      );
    }

    if (options.onFragmentPop) this.popListeners.add(options.onFragmentPop);
    if (options.onFragmentActive) this.activeListeners.add(options.onFragmentActive);
    if (options.onFragmentDestroyed) this.destroyedListeners.add(options.onFragmentDestroyed);
    if (options.backgroundColor !== undefined) {
      this.setBackgroundColor(options.backgroundColor);
    }
  }

  setBackgroundColor(color: number | string): this {
    if (!this.destroyed) {
      FragmentHostWidget.set(this.producer, this.nodeId, 'backgroundColor', color);
    }
    return this;
  }

  dispatchCommand(command: FragmentHostCommand): void {
    if (this.destroyed) return;
    FragmentHostWidget.set(this.producer, this.nodeId, 'commandJson', command);
    this.flushFn?.();
  }

  setRoot(key: string, nodeId: NodeId | number): void {
    this.dispatchCommand({ op: 'setRoot', key, nodeId: Number(nodeId) });
  }

  push(params: {
    readonly key: string;
    readonly nodeId: NodeId | number;
    readonly transition: string;
    readonly addToBackStack?: boolean | undefined;
  }): void {
    this.dispatchCommand({
      op: 'push',
      key: params.key,
      nodeId: Number(params.nodeId),
      transition: params.transition,
      addToBackStack: params.addToBackStack ?? true,
    });
  }

  pop(count = 1, transition?: string): void {
    this.dispatchCommand({
      op: 'pop',
      count: Math.max(1, count | 0),
      ...(transition !== undefined ? { transition } : {}),
    });
  }

  replace(params: {
    readonly key: string;
    readonly nodeId: NodeId | number;
    readonly transition: string;
    readonly addToBackStack?: boolean | undefined;
  }): void {
    this.dispatchCommand({
      op: 'replace',
      key: params.key,
      nodeId: Number(params.nodeId),
      transition: params.transition,
      ...(params.addToBackStack !== undefined ? { addToBackStack: params.addToBackStack } : {}),
    });
  }

  popToRoot(transition?: string): void {
    this.dispatchCommand({
      op: 'popToRoot',
      ...(transition !== undefined ? { transition } : {}),
    });
  }

  setStack(
    entries: readonly { readonly key: string; readonly nodeId: NodeId | number }[],
    transition?: string,
  ): void {
    this.dispatchCommand({
      op: 'setStack',
      entries: entries.map((e) => ({ key: e.key, nodeId: Number(e.nodeId) })),
      ...(transition !== undefined ? { transition } : {}),
    });
  }

  clearHistory(keepActive = true): void {
    this.dispatchCommand({ op: 'clearHistory', keepActive });
  }

  onFragmentPop(listener: (event: FragmentPopEvent) => void): () => void {
    this.popListeners.add(listener);
    return () => {
      this.popListeners.delete(listener);
    };
  }

  onFragmentActive(listener: (event: FragmentActiveEvent) => void): () => void {
    this.activeListeners.add(listener);
    return () => {
      this.activeListeners.delete(listener);
    };
  }

  onFragmentDestroyed(listener: (event: FragmentDestroyedEvent) => void): () => void {
    this.destroyedListeners.add(listener);
    return () => {
      this.destroyedListeners.delete(listener);
    };
  }

  handleNativeEvent(eventName: string, rawValue = ''): boolean {
    if (this.destroyed) return false;
    const obj = parseJsonObject(rawValue);

    if (eventName === 'fragmentPop' || eventName === 'popped') {
      const remainingRaw = Array.isArray(obj?.['remainingKeys'])
        ? (obj['remainingKeys'] as unknown[]).filter((v): v is string => typeof v === 'string')
        : [];
      const event: FragmentPopEvent = {
        key: typeof obj?.['key'] === 'string' ? obj['key'] : rawValue,
        nodeId: typeof obj?.['nodeId'] === 'number' ? obj['nodeId'] : 0,
        remainingKeys: Object.freeze(remainingRaw),
        backStackCount:
          typeof obj?.['backStackCount'] === 'number' ? obj['backStackCount'] : 0,
      };
      for (const fn of [...this.popListeners]) fn(event);
      return true;
    }

    if (eventName === 'fragmentActive' || eventName === 'activeChanged') {
      const event: FragmentActiveEvent = {
        key: typeof obj?.['key'] === 'string' ? obj['key'] : rawValue,
        nodeId: typeof obj?.['nodeId'] === 'number' ? obj['nodeId'] : 0,
        backStackCount:
          typeof obj?.['backStackCount'] === 'number' ? obj['backStackCount'] : 0,
      };
      for (const fn of [...this.activeListeners]) fn(event);
      return true;
    }

    if (eventName === 'fragmentDestroyed' || eventName === 'destroyed') {
      const event: FragmentDestroyedEvent = {
        key: typeof obj?.['key'] === 'string' ? obj['key'] : rawValue,
        nodeId: typeof obj?.['nodeId'] === 'number' ? obj['nodeId'] : 0,
      };
      for (const fn of [...this.destroyedListeners]) fn(event);
      return true;
    }

    return false;
  }

  dispose(): void {
    if (this.destroyed) return;
    this.destroyed = true;
    activeFragmentHosts.delete(Number(this.nodeId));
    this.unsubHostListener?.();
    this.unsubHostListener = null;
    this.popListeners.clear();
    this.activeListeners.clear();
    this.destroyedListeners.clear();
  }
}
