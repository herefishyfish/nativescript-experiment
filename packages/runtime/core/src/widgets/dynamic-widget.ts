/**
 * Shared dynamic widget bootstrap helper with clean headless Vitest fallback.
 */

import {
  getActiveWireRegistry,
  syncWireRegistry,
  type DynamicCommandTarget,
  type NativeWidgetHandle,
  type NodeId,
  type WirePropSchema,
  type WirePropsValues,
} from '@ns-experiment/kernel';

export type NodeValueEventHandler = (eventName: string, rawValue: string) => void;

export type RegisterNodeValueListenerFn = (
  nodeId: NodeId,
  listener: NodeValueEventHandler,
) => () => void;

export interface CoreWidgetBaseOptions {
  /** Existing `NodeId` to adopt; when omitted, creates a new dynamic node. */
  readonly nodeId?: NodeId | number | undefined;
  /** Skip emitting `CREATE_DYNAMIC` when attaching to an already-created node. */
  readonly adoptExistingNode?: boolean | undefined;
  /** Optional host value-event registration hook (e.g. `host.registerNodeValueListener`). */
  readonly registerNodeValueListener?: RegisterNodeValueListenerFn | undefined;
  /** Ensure the dynamic wire registry is synced before creating the widget. Default: `true`. */
  readonly ensureWireRegistry?: boolean | undefined;
}

export interface CreateDynamicWidgetOptions<TProps extends WirePropSchema>
  extends CoreWidgetBaseOptions {
  readonly props?: Partial<WirePropsValues<TProps>> | undefined;
  readonly onValueEvent?: NodeValueEventHandler | undefined;
}

export interface DynamicWidgetInstance<TProps extends WirePropSchema> {
  readonly nodeId: NodeId;
  readonly headless: boolean;
  set<K extends keyof TProps & string>(prop: K, value: WirePropsValues<TProps>[K]): void;
  setProps(props: Partial<WirePropsValues<TProps>>): void;
  dispose(): void;
}

let nextHeadlessNodeId = 0x40000001;

export function allocateHeadlessNodeId(): NodeId {
  const id = nextHeadlessNodeId++;
  return (id >>> 0) as NodeId;
}

/**
 * Creates (or adopts) a zero-opcode dynamic widget node backed by `@ns-experiment/kernel`'s
 * `defineNativeWidget` handle, with automatic wire-registry sync, optional host value-event
 * listener wiring, and zero-crash headless fallback when `producer` is `null`/`undefined`.
 */
export function createDynamicWidget<
  TProps extends WirePropSchema,
  TEvents extends readonly string[],
>(
  producer: DynamicCommandTarget | null | undefined,
  widget: NativeWidgetHandle<TProps, TEvents>,
  options: CreateDynamicWidgetOptions<TProps> = {},
): DynamicWidgetInstance<TProps> {
  const headless = producer === null || producer === undefined;

  if (!headless && options.ensureWireRegistry !== false && !getActiveWireRegistry()) {
    syncWireRegistry();
  }

  let nodeId: NodeId;
  if (options.adoptExistingNode && options.nodeId !== undefined) {
    nodeId = (Number(options.nodeId) >>> 0) as NodeId;
  } else if (headless) {
    nodeId =
      options.nodeId !== undefined ? ((Number(options.nodeId) >>> 0) as NodeId) : allocateHeadlessNodeId();
  } else {
    nodeId = widget.create(producer, options.nodeId);
  }

  let unsubHostListener: (() => void) | null = null;
  if (options.registerNodeValueListener && options.onValueEvent) {
    unsubHostListener = options.registerNodeValueListener(nodeId, options.onValueEvent);
  }

  let disposed = false;

  const instance: DynamicWidgetInstance<TProps> = {
    nodeId,
    headless,
    set(prop, value) {
      if (disposed || headless) return;
      widget.set(producer, nodeId, prop, value);
    },
    setProps(props) {
      if (disposed || headless) return;
      widget.setProps(producer, nodeId, props);
    },
    dispose() {
      if (disposed) return;
      disposed = true;
      unsubHostListener?.();
      unsubHostListener = null;
    },
  };

  if (options.props) {
    instance.setProps(options.props);
  }

  return instance;
}
