import {
  CommandFlag,
  HostVisibility,
  NODE_ID_NULL,
  Opcode,
  StyleUnit,
  f32ToU32,
  toNodeId,
  type NodeId,
  type Rect,
} from './abi.js';
import { CommandRingBuffer, type CommandRingOptions } from './ring.js';
import {
  JsKernelBackend,
  createKernelBackend,
  type CreateKernelBackendOptions,
  type HostAdapter,
  type KernelBackend,
  type LayoutEngine,
  type WidgetHandler,
} from './napi-bridge.js';

/**
 * Minimal structural command producer interface accepted by both kernel intrinsics
 * and standalone widget packages (`@ns-experiment/widget-view`, `widget-text`, `widget-image`).
 */
export interface CommandSink<TNode extends number = NodeId> {
  createNode(widgetOpcode: number, flags?: number): TNode;
  destroyNode(nodeId: TNode): void;
  appendChild(parentId: TNode, childId: TNode): void;
  insertBefore(parentId: TNode, childId: TNode, anchorId: TNode): void;
  removeChild(parentId: TNode, childId: TNode): void;
  setRoot(rootId: TNode): void;
  markDirty(nodeId: TNode): void;
  setStyleF32(nodeId: TNode, propId: number, value: number, unit?: StyleUnit): void;
  setStyleI32(nodeId: TNode, propId: number, value: number): void;
  setStyleEdgesF32(nodeId: TNode, propId: number, value: number, edgeMask: number): void;
  resetStyle(nodeId: TNode): void;
  computeLayout(rootId: TNode, width: number, height: number): void;
  setHostBgColor(nodeId: TNode, rgba: number): void;
  setHostOpacity(nodeId: TNode, opacity: number): void;
  setHostVisibility(nodeId: TNode, visibility: HostVisibility): void;
  setHostClip(nodeId: TNode, clip: boolean): void;
  setHostA11yI32?(nodeId: TNode, propId: number, value: number): void;
  setHostA11yStr?(nodeId: TNode, propId: number, value: string): void;
  setWidgetProp(
    nodeId: TNode,
    widgetOpcode: number,
    propId: number,
    arg0: number,
    arg1?: number,
  ): void;
  setWidgetPropF32(
    nodeId: TNode,
    widgetOpcode: number,
    propId: number,
    value: number,
    arg1?: number,
  ): void;
  setWidgetStringProp(nodeId: TNode, widgetOpcode: number, propId: number, value: string): void;
  setWidgetBytesProp(nodeId: TNode, widgetOpcode: number, propId: number, bytes: Uint8Array): void;
}

export interface CommandProducerOptions {
  /** Starting NodeId for producer-allocated handles. Must be >= 1. Default: 1. */
  initialNodeId?: number | undefined;
  /** Optional shared atomic uint32 counter (index 0) for cross-thread NodeId allocation. */
  sharedNodeIdCounter?: Uint32Array | undefined;
}

/**
 * Lock-free SAB command producer usable on either the main thread or a Worker thread.
 * Encodes every UI mutation into the `SharedArrayBuffer` ring with zero main-thread locks.
 */
export class CommandProducer implements CommandSink<NodeId> {
  readonly ring: CommandRingBuffer;
  private nextNodeId: number;
  private readonly sharedCounter: Uint32Array | null;

  constructor(ring: CommandRingBuffer, options: CommandProducerOptions = {}) {
    this.ring = ring;
    const initial = options.initialNodeId ?? 1;
    if (!Number.isInteger(initial) || initial < 1) {
      throw new RangeError(`initialNodeId must be an integer >= 1, received ${initial}`);
    }
    this.nextNodeId = initial >>> 0;
    this.sharedCounter = options.sharedNodeIdCounter ?? null;
  }

  /** Attach a producer directly to an existing `SharedArrayBuffer` (e.g. inside a Worker). */
  static fromBuffer(
    buffer: SharedArrayBuffer,
    options: CommandProducerOptions = {},
  ): CommandProducer {
    return new CommandProducer(CommandRingBuffer.attach(buffer), options);
  }

  get buffer(): SharedArrayBuffer {
    return this.ring.buffer;
  }

  allocateNodeId(): NodeId {
    if (this.sharedCounter) {
      const id = Atomics.add(this.sharedCounter, 0, 1) >>> 0;
      if (id === 0) {
        return toNodeId(Atomics.add(this.sharedCounter, 0, 1));
      }
      return toNodeId(id);
    }
    const id = this.nextNodeId;
    this.nextNodeId = (this.nextNodeId + 1) >>> 0;
    if (this.nextNodeId === 0) {
      this.nextNodeId = 1;
    }
    return toNodeId(id);
  }

  createNode(widgetOpcode: number, flags: number = 0): NodeId {
    const id = this.allocateNodeId();
    this.ring.push(Opcode.CREATE_NODE, id, widgetOpcode & 0xff, flags >>> 0);
    return id;
  }

  destroyNode(nodeId: NodeId): void {
    this.ring.push(Opcode.DESTROY_NODE, nodeId);
  }

  appendChild(parentId: NodeId, childId: NodeId): void {
    this.ring.push(Opcode.APPEND_CHILD, parentId, childId, 0);
  }

  insertBefore(parentId: NodeId, childId: NodeId, anchorId: NodeId): void {
    this.ring.push(Opcode.INSERT_BEFORE, parentId, childId, anchorId);
  }

  removeChild(parentId: NodeId, childId: NodeId): void {
    this.ring.push(Opcode.REMOVE_CHILD, parentId, childId, 0);
  }

  setRoot(rootId: NodeId): void {
    this.ring.push(Opcode.SET_ROOT, rootId);
  }

  markDirty(nodeId: NodeId): void {
    this.ring.push(Opcode.MARK_DIRTY, nodeId);
  }

  setStyleF32(
    nodeId: NodeId,
    propId: number,
    value: number,
    unit: StyleUnit = StyleUnit.POINTS,
  ): void {
    this.ring.push(Opcode.LAYOUT_SET_F32, nodeId, f32ToU32(value), unit >>> 0, propId);
  }

  setStyleI32(nodeId: NodeId, propId: number, value: number): void {
    this.ring.push(Opcode.LAYOUT_SET_I32, nodeId, value >>> 0, 0, propId);
  }

  setStyleEdgesF32(nodeId: NodeId, propId: number, value: number, edgeMask: number): void {
    this.ring.push(Opcode.LAYOUT_SET_EDGES_F32, nodeId, f32ToU32(value), edgeMask >>> 0, propId);
  }

  resetStyle(nodeId: NodeId): void {
    this.ring.push(Opcode.LAYOUT_RESET_STYLE, nodeId);
  }

  computeLayout(rootId: NodeId, width: number, height: number): void {
    this.ring.push(Opcode.COMPUTE_LAYOUT, rootId, f32ToU32(width), f32ToU32(height));
  }

  setHostBgColor(nodeId: NodeId, rgba: number): void {
    this.ring.push(Opcode.HOST_SET_BG_COLOR, nodeId, rgba >>> 0, 0);
  }

  setHostOpacity(nodeId: NodeId, opacity: number): void {
    this.ring.push(Opcode.HOST_SET_OPACITY, nodeId, f32ToU32(opacity), 0);
  }

  setHostVisibility(nodeId: NodeId, visibility: HostVisibility): void {
    this.ring.push(Opcode.HOST_SET_VISIBILITY, nodeId, visibility >>> 0, 0);
  }

  setHostClip(nodeId: NodeId, clip: boolean): void {
    this.ring.push(Opcode.HOST_SET_CLIP, nodeId, clip ? 1 : 0, 0);
  }

  setHostA11yI32(nodeId: NodeId, propId: number, value: number): void {
    this.ring.push(Opcode.HOST_SET_A11Y_I32, nodeId, value | 0, 0, propId, CommandFlag.NONE);
  }

  setHostA11yStr(nodeId: NodeId, propId: number, value: string): void {
    this.ring.pushString(Opcode.HOST_SET_A11Y_STR, nodeId, propId, value);
  }

  setWidgetProp(
    nodeId: NodeId,
    widgetOpcode: number,
    propId: number,
    arg0: number,
    arg1: number = 0,
  ): void {
    this.ring.push(widgetOpcode & 0xff, nodeId, arg0 >>> 0, arg1 >>> 0, propId, CommandFlag.NONE);
  }

  setWidgetPropF32(
    nodeId: NodeId,
    widgetOpcode: number,
    propId: number,
    value: number,
    arg1: number = 0,
  ): void {
    this.ring.push(
      widgetOpcode & 0xff,
      nodeId,
      f32ToU32(value),
      arg1 >>> 0,
      propId,
      CommandFlag.NONE,
    );
  }

  setWidgetStringProp(nodeId: NodeId, widgetOpcode: number, propId: number, value: string): void {
    this.ring.pushString(widgetOpcode & 0xff, nodeId, propId, value);
  }

  setWidgetBytesProp(
    nodeId: NodeId,
    widgetOpcode: number,
    propId: number,
    bytes: Uint8Array,
  ): void {
    this.ring.pushBytes(widgetOpcode & 0xff, nodeId, propId, bytes);
  }
}

export interface KernelOptions
  extends CommandRingOptions,
    CommandProducerOptions,
    CreateKernelBackendOptions {
  /** Optional pre-existing `SharedArrayBuffer` or `CommandRingBuffer` to attach to. */
  ring?: CommandRingBuffer | SharedArrayBuffer | undefined;
  /** Optional custom `KernelBackend` instance. */
  backend?: KernelBackend | undefined;
}

/**
 * Main-thread `@ns-experiment/kernel` controller pairing a lock-free `SharedArrayBuffer`
 * command ring with a swappable native N-API or JS execution backend.
 *
 * Boots cleanly with zero layout engine, zero host adapter, and zero registered widgets.
 */
export class Kernel extends CommandProducer {
  readonly backend: KernelBackend;

  constructor(options: KernelOptions = {}) {
    const ring =
      options.ring instanceof CommandRingBuffer
        ? options.ring
        : options.ring instanceof SharedArrayBuffer
          ? CommandRingBuffer.attach(options.ring)
          : CommandRingBuffer.create({
              ...(options.capacity !== undefined ? { capacity: options.capacity } : {}),
              ...(options.slabCapacity !== undefined ? { slabCapacity: options.slabCapacity } : {}),
            });

    super(ring, {
      initialNodeId: options.initialNodeId,
      sharedNodeIdCounter: options.sharedNodeIdCounter,
    });

    this.backend =
      options.backend ??
      createKernelBackend({
        layout: options.layout,
        host: options.host,
        widgets: options.widgets,
        nativeAddon: options.nativeAddon,
        preferNative: options.preferNative,
        useNativeUiBackend: options.useNativeUiBackend,
      });
  }

  /** Drain all queued SAB commands through the active backend in a single call. */
  flush(): number {
    return this.backend.flush(this.ring);
  }

  /** Synchronously read a node's computed layout rectangle `{ x, y, width, height }`. */
  getBoundingClientRect(nodeId: NodeId): Rect {
    return this.backend.getBoundingClientRect(nodeId);
  }

  /** Swap or detach the layout engine on the JS backend (no-op on native backend). */
  setLayoutEngine(engine: LayoutEngine | null): void {
    if (this.backend instanceof JsKernelBackend) {
      this.backend.setLayoutEngine(engine);
    }
  }

  /** Swap or detach the host adapter on the JS backend (no-op on native backend). */
  setHostAdapter(adapter: HostAdapter | null): void {
    if (this.backend instanceof JsKernelBackend) {
      this.backend.setHostAdapter(adapter);
    }
  }

  /** Register a widget handler for opcode `0xA0..0xFF` on the JS backend. */
  registerWidgetHandler(widgetOpcode: number, handler: WidgetHandler): void {
    if (this.backend instanceof JsKernelBackend) {
      this.backend.registerWidgetHandler(widgetOpcode, handler);
    }
  }

  /** Unregister a widget handler on the JS backend. */
  unregisterWidgetHandler(widgetOpcode: number): void {
    if (this.backend instanceof JsKernelBackend) {
      this.backend.unregisterWidgetHandler(widgetOpcode);
    }
  }

  /** Release backend resources. */
  destroy(): void {
    this.backend.destroy();
  }
}

export function createKernel(options: KernelOptions = {}): Kernel {
  return new Kernel(options);
}

/* ============================================================================
 * Flat statically-typed NodeId intrinsics (tree-shakeable & AOT-lowerable)
 * ============================================================================ */

export function createNode<TNode extends number>(
  sink: CommandSink<TNode>,
  widgetOpcode: number,
  flags: number = 0,
): TNode {
  return sink.createNode(widgetOpcode, flags);
}

export function destroyNode<TNode extends number>(sink: CommandSink<TNode>, nodeId: TNode): void {
  sink.destroyNode(nodeId);
}

export function appendChild<TNode extends number>(
  sink: CommandSink<TNode>,
  parentId: TNode,
  childId: TNode,
): void {
  sink.appendChild(parentId, childId);
}

export function insertBefore<TNode extends number>(
  sink: CommandSink<TNode>,
  parentId: TNode,
  childId: TNode,
  anchorId: TNode,
): void {
  sink.insertBefore(parentId, childId, anchorId);
}

export function removeChild<TNode extends number>(
  sink: CommandSink<TNode>,
  parentId: TNode,
  childId: TNode,
): void {
  sink.removeChild(parentId, childId);
}

export function setRoot<TNode extends number>(sink: CommandSink<TNode>, rootId: TNode): void {
  sink.setRoot(rootId);
}

export function markDirty<TNode extends number>(sink: CommandSink<TNode>, nodeId: TNode): void {
  sink.markDirty(nodeId);
}

export function setStyleF32<TNode extends number>(
  sink: CommandSink<TNode>,
  nodeId: TNode,
  propId: number,
  value: number,
  unit: StyleUnit = StyleUnit.POINTS,
): void {
  sink.setStyleF32(nodeId, propId, value, unit);
}

export function setStyleI32<TNode extends number>(
  sink: CommandSink<TNode>,
  nodeId: TNode,
  propId: number,
  value: number,
): void {
  sink.setStyleI32(nodeId, propId, value);
}

export function setStyleEdgesF32<TNode extends number>(
  sink: CommandSink<TNode>,
  nodeId: TNode,
  propId: number,
  value: number,
  edgeMask: number,
): void {
  sink.setStyleEdgesF32(nodeId, propId, value, edgeMask);
}

export function resetStyle<TNode extends number>(sink: CommandSink<TNode>, nodeId: TNode): void {
  sink.resetStyle(nodeId);
}

export function computeLayout<TNode extends number>(
  sink: CommandSink<TNode>,
  rootId: TNode,
  width: number,
  height: number,
): void {
  sink.computeLayout(rootId, width, height);
}

export function setHostBgColor<TNode extends number>(
  sink: CommandSink<TNode>,
  nodeId: TNode,
  rgba: number,
): void {
  sink.setHostBgColor(nodeId, rgba);
}

export function setHostOpacity<TNode extends number>(
  sink: CommandSink<TNode>,
  nodeId: TNode,
  opacity: number,
): void {
  sink.setHostOpacity(nodeId, opacity);
}

export function setHostVisibility<TNode extends number>(
  sink: CommandSink<TNode>,
  nodeId: TNode,
  visibility: HostVisibility,
): void {
  sink.setHostVisibility(nodeId, visibility);
}

export function setHostClip<TNode extends number>(
  sink: CommandSink<TNode>,
  nodeId: TNode,
  clip: boolean,
): void {
  sink.setHostClip(nodeId, clip);
}

export function setHostA11yI32<TNode extends number>(
  sink: CommandSink<TNode>,
  nodeId: TNode,
  propId: number,
  value: number,
): void {
  sink.setHostA11yI32?.(nodeId, propId, value);
}

export function setHostA11yStr<TNode extends number>(
  sink: CommandSink<TNode>,
  nodeId: TNode,
  propId: number,
  value: string,
): void {
  sink.setHostA11yStr?.(nodeId, propId, value);
}

export function setWidgetProp<TNode extends number>(
  sink: CommandSink<TNode>,
  nodeId: TNode,
  widgetOpcode: number,
  propId: number,
  arg0: number,
  arg1: number = 0,
): void {
  sink.setWidgetProp(nodeId, widgetOpcode, propId, arg0, arg1);
}

export function setWidgetPropF32<TNode extends number>(
  sink: CommandSink<TNode>,
  nodeId: TNode,
  widgetOpcode: number,
  propId: number,
  value: number,
  arg1: number = 0,
): void {
  sink.setWidgetPropF32(nodeId, widgetOpcode, propId, value, arg1);
}

export function setWidgetStringProp<TNode extends number>(
  sink: CommandSink<TNode>,
  nodeId: TNode,
  widgetOpcode: number,
  propId: number,
  value: string,
): void {
  sink.setWidgetStringProp(nodeId, widgetOpcode, propId, value);
}

export function setWidgetBytesProp<TNode extends number>(
  sink: CommandSink<TNode>,
  nodeId: TNode,
  widgetOpcode: number,
  propId: number,
  bytes: Uint8Array,
): void {
  sink.setWidgetBytesProp(nodeId, widgetOpcode, propId, bytes);
}

export function flush(kernel: Kernel): number {
  return kernel.flush();
}

export function getBoundingClientRect(kernel: Kernel, nodeId: NodeId): Rect {
  return kernel.getBoundingClientRect(nodeId);
}

export { NODE_ID_NULL };
