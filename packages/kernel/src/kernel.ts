import {
  CommandFlag,
  HostVisibility,
  NODE_ID_NULL,
  Opcode,
  RingHeaderWord,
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
  createDynamicNode?(widgetTypeId: number, backendId?: number, createFlags?: number): TNode;
  createDynamicNodeWithId?(
    nodeId: TNode,
    widgetTypeId: number,
    backendId?: number,
    createFlags?: number,
  ): TNode;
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
  setStyleStr?(nodeId: TNode, propId: number, value: string): void;
  applyCssBlock?(nodeId: TNode, css: string): void;
  computeLayout(rootId: TNode, width: number, height: number): void;
  setHostBgColor(nodeId: TNode, rgba: number): void;
  setHostOpacity(nodeId: TNode, opacity: number): void;
  setHostVisibility(nodeId: TNode, visibility: HostVisibility): void;
  setHostClip(nodeId: TNode, clip: boolean): void;
  setHostA11yI32?(nodeId: TNode, propId: number, value: number): void;
  setHostA11yStr?(nodeId: TNode, propId: number, value: string): void;
  setHostAdoptView?(nodeId: TNode, handle: number): void;
  setHostTransform?(nodeId: TNode, propId: number, value: number, unit?: number): void;
  submitHostAnimation?(nodeId: TNode, kind: number, programBytes: Uint8Array): void;
  controlHostAnimation?(nodeId: TNode, action: number, animId: number, arg1?: number): void;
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
  /**
   * Called when the ring (or its slab) has no room for the next command. It must make room
   * (drain the ring) and return `true`, or return `false` to signal it could not.
   * `Kernel` drains synchronously via `flush()`. A standalone producer (Worker) defaults to
   * blocking on `Atomics.wait` until the consumer advances `read_idx`.
   * Commands are never dropped: if no room can be made, the producer throws `RingOverflowError`.
   */
  onFull?: ((ring: CommandRingBuffer) => boolean) | undefined;
  /** Maximum time a standalone producer waits for the consumer before throwing. Default: 1000 ms. */
  backpressureTimeoutMs?: number | undefined;
}

/** Thrown when a command cannot be enqueued even after draining or waiting for the consumer. */
export class RingOverflowError extends Error {
  constructor(message: string) {
    super(message);
    this.name = 'RingOverflowError';
  }
}

/**
 * Default backpressure for producers that do not own a consumer (e.g. a Worker):
 * block on `read_idx` until the consumer drains at least one slot, or time out.
 */
function waitForConsumer(ring: CommandRingBuffer, timeoutMs: number): boolean {
  const deadline = Date.now() + timeoutMs;
  const header = new Int32Array(ring.buffer, 0, 16);
  while (ring.isFull || ring.slabUsed >= ring.slabCapacity) {
    const remaining = deadline - Date.now();
    if (remaining <= 0) return false;
    const readIdx = Atomics.load(header, RingHeaderWord.READ_IDX);
    if (!ring.isFull && ring.slabUsed < ring.slabCapacity) break;
    Atomics.wait(header, RingHeaderWord.READ_IDX, readIdx, Math.min(remaining, 16));
  }
  return true;
}

/**
 * Lock-free SAB command producer usable on either the main thread or a Worker thread.
 * Encodes every UI mutation into the `SharedArrayBuffer` ring with zero main-thread locks.
 */
export class CommandProducer implements CommandSink<NodeId> {
  readonly ring: CommandRingBuffer;
  private nextNodeId: number;
  private readonly sharedCounter: Uint32Array | null;
  protected onFull: (ring: CommandRingBuffer) => boolean;

  constructor(ring: CommandRingBuffer, options: CommandProducerOptions = {}) {
    this.ring = ring;
    const initial = options.initialNodeId ?? 1;
    if (!Number.isInteger(initial) || initial < 1) {
      throw new RangeError(`initialNodeId must be an integer >= 1, received ${initial}`);
    }
    this.nextNodeId = initial >>> 0;
    this.sharedCounter = options.sharedNodeIdCounter ?? null;
    const timeoutMs = options.backpressureTimeoutMs ?? 1000;
    this.onFull = options.onFull ?? ((r) => waitForConsumer(r, timeoutMs));
  }

  /* Slow paths: only reached when the fast `ring.push*` call returned false. */

  private retryPush(
    opcode: number,
    nodeId: number,
    arg0: number,
    arg1: number,
    propId: number,
    flags: number,
  ): void {
    if (this.onFull(this.ring) && this.ring.push(opcode, nodeId, arg0, arg1, propId, flags)) return;
    throw new RingOverflowError(
      `Command ring full (capacity ${this.ring.capacity}); opcode 0x${opcode.toString(16)} for node ${nodeId} could not be enqueued`,
    );
  }

  private retryPayload(opcode: number, nodeId: number, propId: number, byteLength: number, push: () => boolean): void {
    if (byteLength > this.ring.slabCapacity) {
      throw new RingOverflowError(
        `Payload of ${byteLength} bytes exceeds slab capacity ${this.ring.slabCapacity}; raise slabCapacity`,
      );
    }
    if (this.onFull(this.ring) && push()) return;
    throw new RingOverflowError(
      `Command ring or slab full; opcode 0x${opcode.toString(16)} for node ${nodeId} (prop ${propId}) could not be enqueued`,
    );
  }

  private push(opcode: number, nodeId: number, arg0 = 0, arg1 = 0, propId = 0, flags: number = CommandFlag.NONE): void {
    if (!this.ring.push(opcode, nodeId, arg0, arg1, propId, flags)) {
      this.retryPush(opcode, nodeId, arg0, arg1, propId, flags);
    }
  }

  private pushString(opcode: number, nodeId: number, propId: number, value: string): void {
    if (!this.ring.pushString(opcode, nodeId, propId, value)) {
      this.retryPayload(opcode, nodeId, propId, value.length, () =>
        this.ring.pushString(opcode, nodeId, propId, value),
      );
    }
  }

  private pushBytes(opcode: number, nodeId: number, propId: number, bytes: Uint8Array): void {
    if (!this.ring.pushBytes(opcode, nodeId, propId, bytes)) {
      this.retryPayload(opcode, nodeId, propId, bytes.byteLength, () =>
        this.ring.pushBytes(opcode, nodeId, propId, bytes),
      );
    }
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
    this.push(Opcode.CREATE_NODE, id, widgetOpcode & 0xff, flags >>> 0);
    return id;
  }

  createDynamicNodeWithId(
    nodeId: NodeId,
    widgetTypeId: number,
    backendId: number = 0,
    createFlags: number = 0,
  ): NodeId {
    if (!Number.isInteger(widgetTypeId) || widgetTypeId < 1 || widgetTypeId > 0xffff) {
      throw new RangeError(
        `widgetTypeId must be an integer in 1..65535, received ${widgetTypeId}`,
      );
    }
    this.push(
      Opcode.CREATE_DYNAMIC,
      nodeId,
      backendId >>> 0,
      createFlags >>> 0,
      widgetTypeId & 0xffff,
      CommandFlag.NONE,
    );
    return nodeId;
  }

  createDynamicNode(
    widgetTypeId: number,
    backendId: number = 0,
    createFlags: number = 0,
  ): NodeId {
    const id = this.allocateNodeId();
    return this.createDynamicNodeWithId(id, widgetTypeId, backendId, createFlags);
  }

  destroyNode(nodeId: NodeId): void {
    this.push(Opcode.DESTROY_NODE, nodeId);
  }

  appendChild(parentId: NodeId, childId: NodeId): void {
    this.push(Opcode.APPEND_CHILD, parentId, childId, 0);
  }

  insertBefore(parentId: NodeId, childId: NodeId, anchorId: NodeId): void {
    this.push(Opcode.INSERT_BEFORE, parentId, childId, anchorId);
  }

  removeChild(parentId: NodeId, childId: NodeId): void {
    this.push(Opcode.REMOVE_CHILD, parentId, childId, 0);
  }

  setRoot(rootId: NodeId): void {
    this.push(Opcode.SET_ROOT, rootId);
  }

  markDirty(nodeId: NodeId): void {
    this.push(Opcode.MARK_DIRTY, nodeId);
  }

  setStyleF32(
    nodeId: NodeId,
    propId: number,
    value: number,
    unit: StyleUnit = StyleUnit.POINTS,
  ): void {
    this.push(Opcode.LAYOUT_SET_F32, nodeId, f32ToU32(value), unit >>> 0, propId);
  }

  setStyleI32(nodeId: NodeId, propId: number, value: number): void {
    this.push(Opcode.LAYOUT_SET_I32, nodeId, value >>> 0, 0, propId);
  }

  setStyleEdgesF32(nodeId: NodeId, propId: number, value: number, edgeMask: number): void {
    this.push(Opcode.LAYOUT_SET_EDGES_F32, nodeId, f32ToU32(value), edgeMask >>> 0, propId);
  }

  resetStyle(nodeId: NodeId): void {
    this.push(Opcode.LAYOUT_RESET_STYLE, nodeId);
  }

  /** Set a UTF-8 string layout property (`Opcode.LAYOUT_SET_STR = 0x24`, `propId` = `StyleProp`). */
  setStyleStr(nodeId: NodeId, propId: number, value: string): void {
    this.pushString(Opcode.LAYOUT_SET_STR, nodeId, propId & 0xffff, value);
  }

  /** Emit a UTF-8 CSS declaration block (`Opcode.APPLY_CSS_BLOCK = 0x25`) for native Mason v2 parsing. */
  applyCssBlock(nodeId: NodeId, css: string): void {
    this.pushString(Opcode.APPLY_CSS_BLOCK, nodeId, 0, css);
  }

  computeLayout(rootId: NodeId, width: number, height: number): void {
    this.push(Opcode.COMPUTE_LAYOUT, rootId, f32ToU32(width), f32ToU32(height));
  }

  setHostBgColor(nodeId: NodeId, rgba: number): void {
    this.push(Opcode.HOST_SET_BG_COLOR, nodeId, rgba >>> 0, 0);
  }

  setHostOpacity(nodeId: NodeId, opacity: number): void {
    this.push(Opcode.HOST_SET_OPACITY, nodeId, f32ToU32(opacity), 0);
  }

  setHostVisibility(nodeId: NodeId, visibility: HostVisibility): void {
    this.push(Opcode.HOST_SET_VISIBILITY, nodeId, visibility >>> 0, 0);
  }

  setHostClip(nodeId: NodeId, clip: boolean): void {
    this.push(Opcode.HOST_SET_CLIP, nodeId, clip ? 1 : 0, 0);
  }

  setHostA11yI32(nodeId: NodeId, propId: number, value: number): void {
    this.push(Opcode.HOST_SET_A11Y_I32, nodeId, value | 0, 0, propId, CommandFlag.NONE);
  }

  setHostA11yStr(nodeId: NodeId, propId: number, value: string): void {
    this.pushString(Opcode.HOST_SET_A11Y_STR, nodeId, propId, value);
  }

  /**
   * Hosts a native view created outside the kernel (e.g. by a legacy plugin's `createNativeView()`)
   * inside `nodeId`. Travels through the ring so it is ordered against create/destroy of the same id.
   * `handle` comes from the platform runtime's view registry; `0` releases the hosted view.
   */
  setHostAdoptView(nodeId: NodeId, handle: number): void {
    this.push(Opcode.HOST_ADOPT_VIEW, nodeId, handle >>> 0, 0);
  }

  /** Set a host view transform property (`TransformProp`) with an IEEE-754 f32 value and optional unit. */
  setHostTransform(nodeId: NodeId, propId: number, value: number, unit: number = 0): void {
    this.push(
      Opcode.HOST_SET_TRANSFORM,
      nodeId,
      f32ToU32(value),
      unit >>> 0,
      propId & 0xffff,
      CommandFlag.NONE,
    );
  }

  /** Submit a binary `"NSA1"` animation program slab for `nodeId`. */
  submitHostAnimation(nodeId: NodeId, kind: number, programBytes: Uint8Array): void {
    this.pushBytes(Opcode.HOST_ANIM_SUBMIT, nodeId, kind & 0xffff, programBytes);
  }

  /** Send a lifecycle control command (`AnimControlOp`) for an animation on `nodeId`. */
  controlHostAnimation(nodeId: NodeId, action: number, animId: number, arg1: number = 0): void {
    this.push(
      Opcode.HOST_ANIM_CONTROL,
      nodeId,
      animId >>> 0,
      arg1 >>> 0,
      action & 0xffff,
      CommandFlag.NONE,
    );
  }

  setWidgetProp(
    nodeId: NodeId,
    widgetOpcode: number,
    propId: number,
    arg0: number,
    arg1: number = 0,
  ): void {
    this.push(widgetOpcode & 0xff, nodeId, arg0 >>> 0, arg1 >>> 0, propId, CommandFlag.NONE);
  }

  setWidgetPropF32(
    nodeId: NodeId,
    widgetOpcode: number,
    propId: number,
    value: number,
    arg1: number = 0,
  ): void {
    this.push(
      widgetOpcode & 0xff,
      nodeId,
      f32ToU32(value),
      arg1 >>> 0,
      propId,
      CommandFlag.NONE,
    );
  }

  setWidgetStringProp(nodeId: NodeId, widgetOpcode: number, propId: number, value: string): void {
    this.pushString(widgetOpcode & 0xff, nodeId, propId, value);
  }

  setWidgetBytesProp(
    nodeId: NodeId,
    widgetOpcode: number,
    propId: number,
    bytes: Uint8Array,
  ): void {
    this.pushBytes(widgetOpcode & 0xff, nodeId, propId, bytes);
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

    // The main-thread kernel owns the consumer, so a full ring drains synchronously.
    // Draining mid-frame is safe: the batch replays inside the same UI-thread task,
    // so no partial frame is drawn before the caller's COMPUTE_LAYOUT is applied.
    this.onFull =
      options.onFull ??
      (() => {
        this.flush();
        return true;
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

export function setStyleStr<TNode extends number>(
  sink: CommandSink<TNode>,
  nodeId: TNode,
  propId: number,
  value: string,
): void {
  sink.setStyleStr?.(nodeId, propId, value);
}

export function applyCssBlock<TNode extends number>(
  sink: CommandSink<TNode>,
  nodeId: TNode,
  css: string,
): void {
  sink.applyCssBlock?.(nodeId, css);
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

export function setHostAdoptView<TNode extends number>(
  sink: CommandSink<TNode>,
  nodeId: TNode,
  handle: number,
): void {
  sink.setHostAdoptView?.(nodeId, handle);
}

export function setHostTransform<TNode extends number>(
  sink: CommandSink<TNode>,
  nodeId: TNode,
  propId: number,
  value: number,
  unit: number = 0,
): void {
  sink.setHostTransform?.(nodeId, propId, value, unit);
}

export function submitHostAnimation<TNode extends number>(
  sink: CommandSink<TNode>,
  nodeId: TNode,
  kind: number,
  programBytes: Uint8Array,
): void {
  sink.submitHostAnimation?.(nodeId, kind, programBytes);
}

export function controlHostAnimation<TNode extends number>(
  sink: CommandSink<TNode>,
  nodeId: TNode,
  action: number,
  animId: number,
  arg1: number = 0,
): void {
  sink.controlHostAnimation?.(nodeId, action, animId, arg1);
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
