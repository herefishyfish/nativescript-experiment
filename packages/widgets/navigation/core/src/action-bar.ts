import {
  defineNativeWidget,
  getActiveWireRegistry,
  syncWireRegistry,
  type DynamicCommandTarget,
  type NodeId,
} from '@ns-experiment/kernel';

/** Qualified native wire name registered by `NsActionBarWidgetPlugin`. */
export const ACTION_BAR_WIDGET_NAME = 'ns/ActionBar' as const;

export const ACTION_BAR_EVENTS = ['navigationTap', 'actionTap'] as const;
export type ActionBarEventName = (typeof ACTION_BAR_EVENTS)[number];

/**
 * Dynamic wire widget definition for `"ns/ActionBar"`, backed by a real native
 * Android `androidx.appcompat.widget.Toolbar`.
 */
export const ActionBarWidget = defineNativeWidget(ACTION_BAR_WIDGET_NAME, {
  props: {
    title: 'str',
    subtitle: 'str',
    backgroundColor: 'color',
    tintColor: 'color',
    showBackButton: 'bool',
    actionsJson: 'json',
    elevation: 'f32',
  },
  events: ACTION_BAR_EVENTS,
});

export interface ActionBarActionItem {
  readonly id: string;
  readonly title: string;
  readonly enabled?: boolean | undefined;
  readonly showAsAction?: 'always' | 'ifRoom' | 'never' | undefined;
}

export interface ActionBarOptions {
  /** Existing `NodeId` to adopt; when omitted, creates a new `"ns/ActionBar"` node. */
  readonly nodeId?: NodeId | number | undefined;
  readonly adoptExistingNode?: boolean | undefined;
  readonly title?: string | undefined;
  readonly subtitle?: string | undefined;
  readonly backgroundColor?: number | string | undefined;
  readonly tintColor?: number | string | undefined;
  readonly showBackButton?: boolean | undefined;
  readonly actions?: readonly ActionBarActionItem[] | undefined;
  readonly elevation?: number | undefined;
  /** Optional host event registration hook (e.g. `host.registerNodeValueListener`). */
  readonly registerNodeValueListener?:
    | ((nodeId: NodeId, listener: (eventName: string, rawValue: string) => void) => () => void)
    | undefined;
  readonly onNavigationTap?: (() => void) | undefined;
  readonly onActionTap?: ((actionId: string) => void) | undefined;
  /** Ensure the dynamic wire registry is synced before creating the widget. Default: `true`. */
  readonly ensureWireRegistry?: boolean | undefined;
}

const activeActionBars = new Map<number, ActionBarController>();

/**
 * Routes a native `NsUiEventListener.onNodeValueEvent(nodeId, eventName, rawValue)`
 * callback to the matching live `ActionBarController`, if registered.
 */
export function dispatchActionBarEvent(
  nodeId: NodeId | number,
  eventName: string,
  rawValue = '',
): boolean {
  const ctrl = activeActionBars.get(Number(nodeId));
  if (!ctrl) return false;
  return ctrl.handleNativeEvent(eventName, rawValue);
}

/**
 * Framework-agnostic controller for `"ns/ActionBar"` (`androidx.appcompat.widget.Toolbar`).
 * Works across XML, Angular, Vue, Solid, React, and headless Vitest tests.
 */
export class ActionBarController {
  readonly nodeId: NodeId;
  private readonly producer: DynamicCommandTarget;
  private readonly navTapListeners = new Set<() => void>();
  private readonly actionTapListeners = new Set<(actionId: string) => void>();
  private unsubHostListener: (() => void) | null = null;
  private destroyed = false;

  constructor(producer: DynamicCommandTarget, options: ActionBarOptions = {}) {
    this.producer = producer;
    if (options.ensureWireRegistry !== false && !getActiveWireRegistry()) {
      syncWireRegistry();
    }

    if (options.adoptExistingNode && options.nodeId !== undefined) {
      this.nodeId = (Number(options.nodeId) >>> 0) as NodeId;
    } else {
      this.nodeId = ActionBarWidget.create(producer, options.nodeId);
    }

    activeActionBars.set(Number(this.nodeId), this);

    if (options.registerNodeValueListener) {
      this.unsubHostListener = options.registerNodeValueListener(
        this.nodeId,
        (eventName, rawValue) => {
          this.handleNativeEvent(eventName, rawValue);
        },
      );
    }

    if (options.onNavigationTap) this.navTapListeners.add(options.onNavigationTap);
    if (options.onActionTap) this.actionTapListeners.add(options.onActionTap);

    if (options.title !== undefined) this.setTitle(options.title);
    if (options.subtitle !== undefined) this.setSubtitle(options.subtitle);
    if (options.backgroundColor !== undefined) this.setBackgroundColor(options.backgroundColor);
    if (options.tintColor !== undefined) this.setTintColor(options.tintColor);
    if (options.showBackButton !== undefined) this.setShowBackButton(options.showBackButton);
    if (options.actions !== undefined) this.setActions(options.actions);
    if (options.elevation !== undefined) this.setElevation(options.elevation);
  }

  setTitle(title: string): this {
    if (!this.destroyed) {
      ActionBarWidget.set(this.producer, this.nodeId, 'title', title);
    }
    return this;
  }

  setSubtitle(subtitle: string): this {
    if (!this.destroyed) {
      ActionBarWidget.set(this.producer, this.nodeId, 'subtitle', subtitle);
    }
    return this;
  }

  setBackgroundColor(color: number | string): this {
    if (!this.destroyed) {
      ActionBarWidget.set(this.producer, this.nodeId, 'backgroundColor', color);
    }
    return this;
  }

  setTintColor(color: number | string): this {
    if (!this.destroyed) {
      ActionBarWidget.set(this.producer, this.nodeId, 'tintColor', color);
    }
    return this;
  }

  setShowBackButton(show: boolean): this {
    if (!this.destroyed) {
      ActionBarWidget.set(this.producer, this.nodeId, 'showBackButton', show);
    }
    return this;
  }

  setActions(actions: readonly ActionBarActionItem[]): this {
    if (!this.destroyed) {
      ActionBarWidget.set(this.producer, this.nodeId, 'actionsJson', actions);
    }
    return this;
  }

  setElevation(dp: number): this {
    if (!this.destroyed) {
      ActionBarWidget.set(this.producer, this.nodeId, 'elevation', dp);
    }
    return this;
  }

  onNavigationTap(listener: () => void): () => void {
    this.navTapListeners.add(listener);
    return () => {
      this.navTapListeners.delete(listener);
    };
  }

  onActionTap(listener: (actionId: string) => void): () => void {
    this.actionTapListeners.add(listener);
    return () => {
      this.actionTapListeners.delete(listener);
    };
  }

  handleNativeEvent(eventName: string, rawValue = ''): boolean {
    if (this.destroyed) return false;
    if (eventName === 'navigationTap' || eventName === 'backTap') {
      for (const fn of [...this.navTapListeners]) fn();
      return true;
    }
    if (eventName === 'actionTap') {
      for (const fn of [...this.actionTapListeners]) fn(rawValue);
      return true;
    }
    return false;
  }

  dispose(): void {
    if (this.destroyed) return;
    this.destroyed = true;
    activeActionBars.delete(Number(this.nodeId));
    this.unsubHostListener?.();
    this.unsubHostListener = null;
    this.navTapListeners.clear();
    this.actionTapListeners.clear();
  }
}
