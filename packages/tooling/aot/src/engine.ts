import {
  HostVisibility,
  NODE_ID_NULL,
  Opcode,
  OpcodeRange,
  StyleUnit,
  createKernel,
  f32ToU32,
  toNodeId,
  type CommandSink,
  type HostAdapter,
  type LayoutEngine,
  type NodeId,
  type Rect,
  type WidgetHandler,
} from '@ns-experiment/kernel';
import { AotIrRecorder, type AotIntrinsicOp, type AotProgram } from './ir.js';

const ZERO_RECT: Rect = Object.freeze({ x: 0, y: 0, width: 0, height: 0 });
const sharedEncoder = new TextEncoder();

interface AotNode {
  id: NodeId;
  widgetOpcode: number;
  flags: number;
  parent: NodeId;
  children: NodeId[];
  dirty: boolean;
}

export interface AotExecutionEngineOptions {
  readonly layout?: LayoutEngine | null | undefined;
  readonly host?: HostAdapter | null | undefined;
  readonly widgets?:
    | ReadonlyMap<number, WidgetHandler>
    | Record<number, WidgetHandler>
    | undefined;
  readonly initialNodeId?: number | undefined;
}

/**
 * Direct AOT execution engine implementing the exact same kernel/layout/host/widget
 * semantics as `@ns-experiment/kernel`'s `JsKernelBackend`, while COMPLETELY BYPASSING
 * the `SharedArrayBuffer` command ring and flush queue.
 *
 * Implements `CommandSink<NodeId>` directly so AOT-compiled screens execute zero-SAB
 * calls synchronously and can be cross-checked against Dynamic SAB mode for 100% parity.
 */
export class AotExecutionEngine implements CommandSink<NodeId> {
  readonly kind = 'aot-direct' as const;
  readonly sabAllocations = 0 as const;

  private readonly nodes = new Map<NodeId, AotNode>();
  private readonly widgetHandlers = new Map<number, WidgetHandler>();
  private layout: LayoutEngine | null;
  private host: HostAdapter | null;
  private rootId: NodeId = NODE_ID_NULL;
  private nextNodeId: number;
  private opsExecuted = 0;
  private destroyed = false;

  constructor(options: AotExecutionEngineOptions = {}) {
    this.layout = options.layout ?? null;
    this.host = options.host ?? null;
    this.nextNodeId = (options.initialNodeId ?? 1) >>> 0;
    if (this.nextNodeId === 0) {
      this.nextNodeId = 1;
    }

    if (options.widgets instanceof Map) {
      for (const [opcode, handler] of options.widgets) {
        this.registerWidgetHandler(opcode, handler);
      }
    } else if (options.widgets) {
      for (const [key, handler] of Object.entries(options.widgets)) {
        if (handler) {
          this.registerWidgetHandler(Number(key), handler);
        }
      }
    }
  }

  setLayoutEngine(engine: LayoutEngine | null): void {
    this.layout = engine;
  }

  getLayoutEngine(): LayoutEngine | null {
    return this.layout;
  }

  setHostAdapter(adapter: HostAdapter | null): void {
    this.host = adapter;
  }

  getHostAdapter(): HostAdapter | null {
    return this.host;
  }

  registerWidgetHandler(widgetOpcode: number, handler: WidgetHandler): void {
    if (widgetOpcode < OpcodeRange.WIDGET_MIN || widgetOpcode > OpcodeRange.WIDGET_MAX) {
      throw new RangeError(
        `Widget opcode must be in 0xA0..0xFF, received 0x${widgetOpcode.toString(16)}`,
      );
    }
    this.widgetHandlers.set(widgetOpcode, handler);
  }

  getRoot(): NodeId {
    return this.rootId;
  }

  hasNode(nodeId: NodeId): boolean {
    return this.nodes.has(nodeId);
  }

  getNodeCount(): number {
    return this.nodes.size;
  }

  getOpsExecuted(): number {
    return this.opsExecuted;
  }

  getParent(nodeId: NodeId): NodeId {
    return this.nodes.get(nodeId)?.parent ?? NODE_ID_NULL;
  }

  getChildren(nodeId: NodeId): readonly NodeId[] {
    return this.nodes.get(nodeId)?.children ?? [];
  }

  getBoundingClientRect(nodeId: NodeId): Rect {
    if (this.destroyed || nodeId === NODE_ID_NULL || !this.nodes.has(nodeId) || !this.layout) {
      return ZERO_RECT;
    }
    return this.layout.getRect(nodeId);
  }

  /** Execute an entire lowered `AotProgram` directly (zero SAB, zero flush). */
  executeProgram(program: AotProgram): number {
    let count = 0;
    for (const op of program.ops) {
      this.executeOp(op);
      count++;
    }
    return count;
  }

  /** Execute a single lowered `AotIntrinsicOp` directly. */
  executeOp(op: AotIntrinsicOp): void {
    if (this.destroyed) {
      return;
    }
    switch (op.op) {
      case 'createNode':
        this.createNodeWithId(op.nodeId, op.widgetOpcode, op.flags);
        return;
      case 'destroyNode':
        this.destroyNode(op.nodeId);
        return;
      case 'appendChild':
        this.appendChild(op.parentId, op.childId);
        return;
      case 'insertBefore':
        this.insertBefore(op.parentId, op.childId, op.anchorId);
        return;
      case 'removeChild':
        this.removeChild(op.parentId, op.childId);
        return;
      case 'setRoot':
        this.setRoot(op.rootId);
        return;
      case 'markDirty':
        this.markDirty(op.nodeId);
        return;
      case 'setStyleF32':
        this.setStyleF32(op.nodeId, op.propId, op.value, op.unit);
        return;
      case 'setStyleI32':
        this.setStyleI32(op.nodeId, op.propId, op.value);
        return;
      case 'setStyleEdgesF32':
        this.setStyleEdgesF32(op.nodeId, op.propId, op.value, op.edgeMask);
        return;
      case 'resetStyle':
        this.resetStyle(op.nodeId);
        return;
      case 'computeLayout':
        this.computeLayout(op.rootId, op.width, op.height);
        return;
      case 'setHostBgColor':
        this.setHostBgColor(op.nodeId, op.rgba);
        return;
      case 'setHostOpacity':
        this.setHostOpacity(op.nodeId, op.opacity);
        return;
      case 'setHostVisibility':
        this.setHostVisibility(op.nodeId, op.visibility);
        return;
      case 'setHostClip':
        this.setHostClip(op.nodeId, op.clip);
        return;
      case 'setWidgetProp':
        this.setWidgetProp(op.nodeId, op.widgetOpcode, op.propId, op.arg0, op.arg1);
        return;
      case 'setWidgetPropF32':
        this.setWidgetPropF32(op.nodeId, op.widgetOpcode, op.propId, op.value, op.arg1);
        return;
      case 'setWidgetStringProp':
        this.setWidgetStringProp(op.nodeId, op.widgetOpcode, op.propId, op.value);
        return;
      case 'setWidgetBytesProp':
        this.setWidgetBytesProp(op.nodeId, op.widgetOpcode, op.propId, op.bytes);
        return;
    }
  }

  /* ============================================================================
   * Direct CommandSink<NodeId> implementation (bypasses SAB command ring)
   * ============================================================================ */

  createNode(widgetOpcode: number, flags: number = 0): NodeId {
    while (this.nextNodeId === 0 || this.nodes.has(toNodeId(this.nextNodeId))) {
      this.nextNodeId = (this.nextNodeId + 1) >>> 0;
    }
    const id = toNodeId(this.nextNodeId);
    this.nextNodeId = (this.nextNodeId + 1) >>> 0;
    this.createNodeWithId(id, widgetOpcode, flags);
    return id;
  }

  createNodeWithId(nodeId: NodeId, widgetOpcode: number, flags: number = 0): void {
    if (this.destroyed || nodeId === NODE_ID_NULL || this.nodes.has(nodeId)) {
      return;
    }
    if ((nodeId as number) >= this.nextNodeId) {
      this.nextNodeId = ((nodeId as number) + 1) >>> 0;
    }
    const op = widgetOpcode & 0xff;
    const fl = flags >>> 0;
    this.nodes.set(nodeId, {
      id: nodeId,
      widgetOpcode: op,
      flags: fl,
      parent: NODE_ID_NULL,
      children: [],
      dirty: true,
    });
    this.layout?.createNode(nodeId, op);
    this.host?.createView(nodeId, op, fl);
    this.opsExecuted++;
  }

  destroyNode(nodeId: NodeId): void {
    if (this.destroyed) return;
    this.destroyNodeRecursive(nodeId);
    this.opsExecuted++;
  }

  appendChild(parentId: NodeId, childId: NodeId): void {
    if (this.destroyed) return;
    const parent = this.nodes.get(parentId);
    const child = this.nodes.get(childId);
    if (!parent || !child || parent.id === child.id || this.isAncestor(child.id, parent.id)) {
      return;
    }
    if (child.parent !== NODE_ID_NULL) {
      this.detachFromParent(child);
    }
    const index = parent.children.length;
    child.parent = parent.id;
    parent.children.push(child.id);
    this.markAncestorsDirty(parent.id);
    this.layout?.addChild(parent.id, child.id);
    this.host?.attachChild(parent.id, child.id, index);
    this.opsExecuted++;
  }

  insertBefore(parentId: NodeId, childId: NodeId, anchorId: NodeId): void {
    if (this.destroyed) return;
    const parent = this.nodes.get(parentId);
    const child = this.nodes.get(childId);
    if (!parent || !child || parent.id === child.id || this.isAncestor(child.id, parent.id)) {
      return;
    }
    if (child.parent !== NODE_ID_NULL) {
      this.detachFromParent(child);
    }
    const anchorIdx = anchorId === NODE_ID_NULL ? -1 : parent.children.indexOf(anchorId);
    child.parent = parent.id;
    if (anchorIdx === -1) {
      const index = parent.children.length;
      parent.children.push(child.id);
      this.layout?.addChild(parent.id, child.id);
      this.host?.attachChild(parent.id, child.id, index);
    } else {
      parent.children.splice(anchorIdx, 0, child.id);
      this.layout?.insertChild(parent.id, child.id, anchorIdx);
      this.host?.attachChild(parent.id, child.id, anchorIdx);
    }
    this.markAncestorsDirty(parent.id);
    this.opsExecuted++;
  }

  removeChild(parentId: NodeId, childId: NodeId): void {
    if (this.destroyed) return;
    const parent = this.nodes.get(parentId);
    const child = this.nodes.get(childId);
    if (!parent || !child || child.parent !== parent.id) {
      return;
    }
    this.detachFromParent(child);
    this.opsExecuted++;
  }

  setRoot(rootId: NodeId): void {
    if (this.destroyed) return;
    if (rootId === NODE_ID_NULL || this.nodes.has(rootId)) {
      this.rootId = rootId;
    }
    this.opsExecuted++;
  }

  markDirty(nodeId: NodeId): void {
    if (this.destroyed) return;
    this.markAncestorsDirty(nodeId);
    this.opsExecuted++;
  }

  setStyleF32(
    nodeId: NodeId,
    propId: number,
    value: number,
    unit: StyleUnit = StyleUnit.POINTS,
  ): void {
    if (this.destroyed || !this.layout || !this.nodes.has(nodeId)) return;
    this.layout.setStyleF32(nodeId, propId, Math.fround(value), unit);
    this.markAncestorsDirty(nodeId);
    this.opsExecuted++;
  }

  setStyleI32(nodeId: NodeId, propId: number, value: number): void {
    if (this.destroyed || !this.layout || !this.nodes.has(nodeId)) return;
    this.layout.setStyleI32(nodeId, propId, value | 0);
    this.markAncestorsDirty(nodeId);
    this.opsExecuted++;
  }

  setStyleEdgesF32(nodeId: NodeId, propId: number, value: number, edgeMask: number): void {
    if (this.destroyed || !this.layout || !this.nodes.has(nodeId)) return;
    this.layout.setStyleEdgesF32(nodeId, propId, Math.fround(value), edgeMask >>> 0);
    this.markAncestorsDirty(nodeId);
    this.opsExecuted++;
  }

  resetStyle(nodeId: NodeId): void {
    if (this.destroyed || !this.layout || !this.nodes.has(nodeId)) return;
    this.layout.resetStyle(nodeId);
    this.markAncestorsDirty(nodeId);
    this.opsExecuted++;
  }

  computeLayout(rootId: NodeId, width: number, height: number): void {
    if (this.destroyed) return;
    const targetRoot = rootId !== NODE_ID_NULL ? rootId : this.rootId;
    if (targetRoot === NODE_ID_NULL || !this.nodes.has(targetRoot)) {
      return;
    }
    if (this.layout) {
      this.layout.computeLayout(targetRoot, Math.fround(width), Math.fround(height));
      this.applyFramesRecursive(targetRoot);
    } else {
      this.clearDirtyRecursive(targetRoot);
    }
    this.opsExecuted++;
  }

  setHostBgColor(nodeId: NodeId, rgba: number): void {
    if (this.destroyed || !this.host || !this.nodes.has(nodeId)) return;
    this.host.dispatchOp(Opcode.HOST_SET_BG_COLOR, nodeId, 0, rgba >>> 0, 0);
    this.opsExecuted++;
  }

  setHostOpacity(nodeId: NodeId, opacity: number): void {
    if (this.destroyed || !this.host || !this.nodes.has(nodeId)) return;
    this.host.dispatchOp(Opcode.HOST_SET_OPACITY, nodeId, 0, f32ToU32(opacity), 0);
    this.opsExecuted++;
  }

  setHostVisibility(nodeId: NodeId, visibility: HostVisibility): void {
    if (this.destroyed || !this.host || !this.nodes.has(nodeId)) return;
    this.host.dispatchOp(Opcode.HOST_SET_VISIBILITY, nodeId, 0, visibility >>> 0, 0);
    this.opsExecuted++;
  }

  setHostClip(nodeId: NodeId, clip: boolean): void {
    if (this.destroyed || !this.host || !this.nodes.has(nodeId)) return;
    this.host.dispatchOp(Opcode.HOST_SET_CLIP, nodeId, 0, clip ? 1 : 0, 0);
    this.opsExecuted++;
  }

  setWidgetProp(
    nodeId: NodeId,
    widgetOpcode: number,
    propId: number,
    arg0: number,
    arg1: number = 0,
  ): void {
    if (this.destroyed || !this.nodes.has(nodeId)) return;
    const handler = this.widgetHandlers.get(widgetOpcode & 0xff);
    handler?.(nodeId, propId, arg0 >>> 0, arg1 >>> 0);
    this.opsExecuted++;
  }

  setWidgetPropF32(
    nodeId: NodeId,
    widgetOpcode: number,
    propId: number,
    value: number,
    arg1: number = 0,
  ): void {
    this.setWidgetProp(nodeId, widgetOpcode, propId, f32ToU32(value), arg1);
  }

  setWidgetStringProp(nodeId: NodeId, widgetOpcode: number, propId: number, value: string): void {
    if (this.destroyed || !this.nodes.has(nodeId)) return;
    const bytes = sharedEncoder.encode(value);
    const handler = this.widgetHandlers.get(widgetOpcode & 0xff);
    handler?.(nodeId, propId, 0, bytes.byteLength, bytes);
    this.opsExecuted++;
  }

  setWidgetBytesProp(
    nodeId: NodeId,
    widgetOpcode: number,
    propId: number,
    bytes: Uint8Array,
  ): void {
    if (this.destroyed || !this.nodes.has(nodeId)) return;
    const handler = this.widgetHandlers.get(widgetOpcode & 0xff);
    handler?.(nodeId, propId, 0, bytes.byteLength, bytes);
    this.opsExecuted++;
  }

  destroy(): void {
    if (this.destroyed) return;
    const ids = Array.from(this.nodes.keys());
    for (const id of ids) {
      if (this.nodes.has(id)) {
        this.destroyNodeRecursive(id);
      }
    }
    this.nodes.clear();
    this.widgetHandlers.clear();
    this.rootId = NODE_ID_NULL;
    this.destroyed = true;
  }

  private isAncestor(possibleAncestor: NodeId, nodeId: NodeId): boolean {
    let cur = this.nodes.get(nodeId);
    while (cur && cur.parent !== NODE_ID_NULL) {
      if (cur.parent === possibleAncestor) return true;
      cur = this.nodes.get(cur.parent);
    }
    return false;
  }

  private detachFromParent(child: AotNode): void {
    const parent = this.nodes.get(child.parent);
    if (!parent) {
      child.parent = NODE_ID_NULL;
      return;
    }
    const idx = parent.children.indexOf(child.id);
    if (idx !== -1) {
      parent.children.splice(idx, 1);
    }
    child.parent = NODE_ID_NULL;
    this.markAncestorsDirty(parent.id);
    this.layout?.removeChild(parent.id, child.id);
    this.host?.detachChild(parent.id, child.id);
  }

  private destroyNodeRecursive(nodeId: NodeId): void {
    const node = this.nodes.get(nodeId);
    if (!node) return;
    if (node.parent !== NODE_ID_NULL) {
      this.detachFromParent(node);
    }
    const childrenCopy = node.children.slice();
    node.children.length = 0;
    for (const childId of childrenCopy) {
      const child = this.nodes.get(childId);
      if (child) {
        child.parent = NODE_ID_NULL;
        this.destroyNodeRecursive(childId);
      }
    }
    if (this.rootId === nodeId) {
      this.rootId = NODE_ID_NULL;
    }
    this.nodes.delete(nodeId);
    this.layout?.destroyNode(nodeId);
    this.host?.destroyView(nodeId);
  }

  private markAncestorsDirty(nodeId: NodeId): void {
    let cur = this.nodes.get(nodeId);
    while (cur) {
      cur.dirty = true;
      cur = cur.parent !== NODE_ID_NULL ? this.nodes.get(cur.parent) : undefined;
    }
  }

  private applyFramesRecursive(nodeId: NodeId): void {
    const node = this.nodes.get(nodeId);
    if (!node) return;
    node.dirty = false;
    if (this.layout && this.host) {
      this.host.applyFrame(nodeId, this.layout.getRect(nodeId));
    }
    for (const childId of node.children) {
      this.applyFramesRecursive(childId);
    }
  }

  private clearDirtyRecursive(nodeId: NodeId): void {
    const node = this.nodes.get(nodeId);
    if (!node) return;
    node.dirty = false;
    for (const childId of node.children) {
      this.clearDirtyRecursive(childId);
    }
  }
}

export interface DualModeParityReport {
  readonly identical: boolean;
  readonly mismatches: readonly string[];
  readonly dynamicRects: Readonly<Record<number, Rect>>;
  readonly aotRects: Readonly<Record<number, Rect>>;
  readonly dynamicEvents: readonly string[];
  readonly aotEvents: readonly string[];
  readonly program: AotProgram;
}

/**
 * Executes the exact same scene builder in BOTH:
 *   1. Dynamic N-API/SAB Mode (`createKernel` + SAB ring `flush()`)
 *   2. AOT Compiled Direct Mode (`AotIrRecorder` -> `AotExecutionEngine`, zero SAB)
 * and asserts 100% parity across tree topology, computed rects, host ops, and widget props.
 */
export function verifyDualModeParity(
  name: string,
  buildScene: (sink: CommandSink<NodeId>) => readonly NodeId[],
  createLayout: () => LayoutEngine,
): DualModeParityReport {
  const createTrace = () => {
    const events: string[] = [];
    const decoder = new TextDecoder('utf-8');
    const host: HostAdapter = {
      createView: (id, op, flags) => events.push(`host:create:${id}:0x${op.toString(16)}:${flags}`),
      destroyView: (id) => events.push(`host:destroy:${id}`),
      attachChild: (p, c, a) => events.push(`host:attach:${p}:${c}:${a}`),
      detachChild: (p, c) => events.push(`host:detach:${p}:${c}`),
      applyFrame: (id, r) => events.push(`host:frame:${id}:${r.x},${r.y},${r.width},${r.height}`),
      dispatchOp: (op, id, prop, a0, a1) =>
        events.push(`host:op:0x${op.toString(16)}:${id}:${prop}:${a0}:${a1}`),
    };
    const makeWidget = (opcode: number): WidgetHandler => {
      return (id, prop, a0, a1, slab) => {
        if (slab) {
          const copy = slab.buffer instanceof ArrayBuffer ? slab : slab.slice();
          events.push(`widget:0x${opcode.toString(16)}:str:${id}:${prop}:${decoder.decode(copy)}`);
        } else {
          events.push(`widget:0x${opcode.toString(16)}:prop:${id}:${prop}:${a0}:${a1}`);
        }
      };
    };
    const widgets: Record<number, WidgetHandler> = {
      0xa0: makeWidget(0xa0),
      0xa1: makeWidget(0xa1),
      0xa2: makeWidget(0xa2),
    };
    return { events, host, widgets };
  };

  // 1. Dynamic SAB mode
  const dynTrace = createTrace();
  const dynKernel = createKernel({
    layout: createLayout(),
    host: dynTrace.host,
    widgets: dynTrace.widgets,
  });
  const dynNodeIds = buildScene(dynKernel);
  dynKernel.flush();
  const dynamicRects: Record<number, Rect> = {};
  for (const id of dynNodeIds) {
    dynamicRects[id] = dynKernel.getBoundingClientRect(id);
  }
  dynKernel.destroy();

  // 2. AOT Compiled Direct mode (zero SAB)
  const recorder = new AotIrRecorder({ name });
  const aotNodeIds = buildScene(recorder);
  const program = recorder.build();

  const aotTrace = createTrace();
  const aotEngine = new AotExecutionEngine({
    layout: createLayout(),
    host: aotTrace.host,
    widgets: aotTrace.widgets,
  });
  aotEngine.executeProgram(program);
  const aotRects: Record<number, Rect> = {};
  for (const id of aotNodeIds) {
    aotRects[id] = aotEngine.getBoundingClientRect(id);
  }
  aotEngine.destroy();

  const mismatches: string[] = [];
  if (dynNodeIds.length !== aotNodeIds.length) {
    mismatches.push(`Node count mismatch: dyn=${dynNodeIds.length}, aot=${aotNodeIds.length}`);
  }
  for (let i = 0; i < Math.min(dynNodeIds.length, aotNodeIds.length); i++) {
    const id = dynNodeIds[i]!;
    const aId = aotNodeIds[i]!;
    if (id !== aId) {
      mismatches.push(`NodeId mismatch at [${i}]: dyn=${id}, aot=${aId}`);
      continue;
    }
    const dr = dynamicRects[id]!;
    const ar = aotRects[id]!;
    if (
      dr.x !== ar.x ||
      dr.y !== ar.y ||
      dr.width !== ar.width ||
      dr.height !== ar.height
    ) {
      mismatches.push(
        `Rect mismatch for node ${id}: dyn=${JSON.stringify(dr)}, aot=${JSON.stringify(ar)}`,
      );
    }
  }
  if (dynTrace.events.length !== aotTrace.events.length) {
    mismatches.push(
      `Event trace length mismatch: dyn=${dynTrace.events.length}, aot=${aotTrace.events.length}`,
    );
  } else {
    for (let i = 0; i < dynTrace.events.length; i++) {
      if (dynTrace.events[i] !== aotTrace.events[i]) {
        mismatches.push(
          `Event mismatch at [${i}]: dyn="${dynTrace.events[i]}", aot="${aotTrace.events[i]}"`,
        );
      }
    }
  }

  return {
    identical: mismatches.length === 0,
    mismatches,
    dynamicRects,
    aotRects,
    dynamicEvents: dynTrace.events,
    aotEvents: aotTrace.events,
    program,
  };
}
