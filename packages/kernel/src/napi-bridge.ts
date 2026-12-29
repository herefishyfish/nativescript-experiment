import { createRequire } from 'node:module';
import {
  NODE_ID_NULL,
  Opcode,
  OpcodeRange,
  SubsystemKind,
  StyleUnit,
  WidgetOpcode,
  getOpcodeSubsystem,
  toNodeId,
  u32ToF32,
  type NodeId,
  type Rect,
} from './abi.js';
import { CommandRingBuffer, CommandRingReader, decodeSlabUtf8, type DecodedCommand } from './ring.js';

/** Swappable layout engine contract matching `ns_layout_vtable_t`. */
export interface LayoutEngine {
  createNode(nodeId: NodeId, widgetOpcode: number): void;
  destroyNode(nodeId: NodeId): void;
  addChild(parentId: NodeId, childId: NodeId): void;
  insertChild(parentId: NodeId, childId: NodeId, index: number): void;
  removeChild(parentId: NodeId, childId: NodeId): void;
  setStyleF32(nodeId: NodeId, propId: number, value: number, unit: StyleUnit): void;
  setStyleI32(nodeId: NodeId, propId: number, value: number): void;
  setStyleEdgesF32(nodeId: NodeId, propId: number, value: number, edgeMask: number): void;
  resetStyle(nodeId: NodeId): void;
  setStyleStr?(nodeId: NodeId, propId: number, value: string): void;
  applyCssBlock?(nodeId: NodeId, css: string): void;
  computeLayout(rootId: NodeId, availableWidth: number, availableHeight: number): void;
  getRect(nodeId: NodeId): Rect;
}

/** Swappable platform host view adapter contract matching `ns_host_vtable_t`. */
export interface HostAdapter {
  createView(nodeId: NodeId, widgetOpcode: number, flags: number): void;
  destroyView(nodeId: NodeId): void;
  attachChild(parentId: NodeId, childId: NodeId, index: number): void;
  detachChild(parentId: NodeId, childId: NodeId): void;
  applyFrame(nodeId: NodeId, rect: Rect): void;
  dispatchOp(
    opcode: number,
    nodeId: NodeId,
    propId: number,
    arg0: number,
    arg1: number,
    slabBytes?: Uint8Array,
  ): void;
  createDynamicView?(
    nodeId: NodeId,
    widgetTypeId: number,
    backendId: number,
    createFlags: number,
  ): void;
}

/** Registered widget command handler for opcodes `0xA0..0xFF`. */
export type WidgetHandler = (
  nodeId: NodeId,
  propId: number,
  arg0: number,
  arg1: number,
  slabBytes?: Uint8Array,
) => void;

/** Execution backend draining a `CommandRingBuffer` and serving synchronous rect queries. */
export interface KernelBackend {
  readonly kind: 'napi' | 'js';
  flush(ring: CommandRingBuffer): number;
  getBoundingClientRect(nodeId: NodeId): Rect;
  destroy(): void;
}

/** Native N-API v8 addon exports exposed by `native/ns_kernel_napi.c`. */
export interface NativeKernelAddon {
  ns_kernel_create(attachUi?: boolean): unknown;
  ns_kernel_create_ui?: () => unknown;
  ns_kernel_destroy(handle: unknown): void;
  ns_kernel_flush(handle: unknown, buffer: SharedArrayBuffer | Uint8Array): number;
  ns_kernel_get_rect(
    handle: unknown,
    nodeId: number,
    outRect?: Float32Array,
  ): Rect | Float32Array;
}

const ZERO_RECT: Rect = Object.freeze({ x: 0, y: 0, width: 0, height: 0 });

interface JsKernelNode {
  id: NodeId;
  widgetOpcode: number;
  widgetTypeId: number;
  flags: number;
  parent: NodeId;
  children: NodeId[];
  dirty: boolean;
}

export interface JsKernelBackendOptions {
  layout?: LayoutEngine | null | undefined;
  host?: HostAdapter | null | undefined;
  widgets?: ReadonlyMap<number, WidgetHandler> | Record<number, WidgetHandler> | undefined;
}

/**
 * Pure TypeScript SAB execution engine implementing the exact `ns_kernel_t` semantics.
 * Used as the zero-native-build fallback when the compiled N-API `.node` binary is absent
 * or when JS-side swappable `LayoutEngine` / `HostAdapter` / `WidgetHandler` plugins are attached.
 */
export class JsKernelBackend implements KernelBackend {
  readonly kind = 'js' as const;

  private readonly nodes = new Map<NodeId, JsKernelNode>();
  private readonly widgetHandlers = new Map<number, WidgetHandler>();
  private layout: LayoutEngine | null;
  private host: HostAdapter | null;
  private rootId: NodeId = NODE_ID_NULL;
  private destroyed = false;

  constructor(options: JsKernelBackendOptions = {}) {
    this.layout = options.layout ?? null;
    this.host = options.host ?? null;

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

  unregisterWidgetHandler(widgetOpcode: number): void {
    this.widgetHandlers.delete(widgetOpcode);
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

  getParent(nodeId: NodeId): NodeId {
    return this.nodes.get(nodeId)?.parent ?? NODE_ID_NULL;
  }

  getChildren(nodeId: NodeId): readonly NodeId[] {
    return this.nodes.get(nodeId)?.children ?? [];
  }

  isDirty(nodeId: NodeId): boolean {
    return this.nodes.get(nodeId)?.dirty ?? false;
  }

  getWidgetOpcode(nodeId: NodeId): number {
    return this.nodes.get(nodeId)?.widgetOpcode ?? 0;
  }

  getWidgetTypeId(nodeId: NodeId): number {
    return this.nodes.get(nodeId)?.widgetTypeId ?? 0;
  }

  flush(ring: CommandRingBuffer): number {
    if (this.destroyed) {
      return 0;
    }
    const reader = CommandRingReader.attach(ring);
    return reader.drain((cmd) => {
      this.dispatch(cmd);
    });
  }

  getBoundingClientRect(nodeId: NodeId): Rect {
    if (this.destroyed || nodeId === NODE_ID_NULL || !this.nodes.has(nodeId)) {
      return ZERO_RECT;
    }
    if (!this.layout) {
      return ZERO_RECT;
    }
    return this.layout.getRect(nodeId);
  }

  destroy(): void {
    if (this.destroyed) {
      return;
    }
    // Destroy remaining nodes cleanly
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

  private dispatch(cmd: DecodedCommand): void {
    const subsystem = getOpcodeSubsystem(cmd.opcode);
    switch (subsystem) {
      case SubsystemKind.KERNEL:
        this.dispatchKernelOp(cmd);
        break;
      case SubsystemKind.LAYOUT:
        this.dispatchLayoutOp(cmd);
        break;
      case SubsystemKind.HOST:
        this.dispatchHostOp(cmd);
        break;
      case SubsystemKind.WIDGET:
        this.dispatchWidgetOp(cmd);
        break;
    }
  }

  private dispatchKernelOp(cmd: DecodedCommand): void {
    switch (cmd.opcode) {
      case Opcode.NOOP:
        return;

      case Opcode.CREATE_NODE: {
        const nodeId = cmd.nodeId;
        if (nodeId === NODE_ID_NULL || this.nodes.has(nodeId)) {
          return;
        }
        const widgetOpcode = cmd.arg0 & 0xff;
        const flags = cmd.arg1 >>> 0;
        this.nodes.set(nodeId, {
          id: nodeId,
          widgetOpcode,
          widgetTypeId: 0,
          flags,
          parent: NODE_ID_NULL,
          children: [],
          dirty: true,
        });
        this.layout?.createNode(nodeId, widgetOpcode);
        this.host?.createView(nodeId, widgetOpcode, flags);
        return;
      }

      case Opcode.CREATE_DYNAMIC: {
        const nodeId = cmd.nodeId;
        const widgetTypeId = cmd.propId & 0xffff;
        if (nodeId === NODE_ID_NULL || widgetTypeId === 0 || this.nodes.has(nodeId)) {
          return;
        }
        const backendId = cmd.arg0 >>> 0;
        const createFlags = cmd.arg1 >>> 0;
        this.nodes.set(nodeId, {
          id: nodeId,
          widgetOpcode: WidgetOpcode.DYNAMIC,
          widgetTypeId,
          flags: createFlags,
          parent: NODE_ID_NULL,
          children: [],
          dirty: true,
        });
        this.layout?.createNode(nodeId, WidgetOpcode.DYNAMIC);
        if (this.host?.createDynamicView) {
          this.host.createDynamicView(nodeId, widgetTypeId, backendId, createFlags);
        } else {
          const fallbackFlags = (((widgetTypeId & 0xffff) << 16) | (backendId & 0xffff)) >>> 0;
          this.host?.createView(nodeId, WidgetOpcode.DYNAMIC, fallbackFlags);
        }
        return;
      }

      case Opcode.DESTROY_NODE: {
        this.destroyNodeRecursive(cmd.nodeId);
        return;
      }

      case Opcode.APPEND_CHILD: {
        const parent = this.nodes.get(cmd.nodeId);
        const childId = toNodeId(cmd.arg0);
        const child = this.nodes.get(childId);
        if (!parent || !child || parent.id === child.id) {
          return;
        }
        if (child.parent !== NODE_ID_NULL) {
          this.detachFromParent(child);
        }
        const index = parent.children.length;
        child.parent = parent.id;
        parent.children.push(child.id);
        parent.dirty = true;
        this.layout?.addChild(parent.id, child.id);
        this.host?.attachChild(parent.id, child.id, index);
        return;
      }

      case Opcode.INSERT_BEFORE: {
        const parent = this.nodes.get(cmd.nodeId);
        const childId = toNodeId(cmd.arg0);
        const anchorId = toNodeId(cmd.arg1);
        const child = this.nodes.get(childId);
        if (!parent || !child || parent.id === child.id) {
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
        parent.dirty = true;
        return;
      }

      case Opcode.REMOVE_CHILD: {
        const parent = this.nodes.get(cmd.nodeId);
        const childId = toNodeId(cmd.arg0);
        const child = this.nodes.get(childId);
        if (!parent || !child || child.parent !== parent.id) {
          return;
        }
        this.detachFromParent(child);
        return;
      }

      case Opcode.SET_ROOT: {
        if (cmd.nodeId === NODE_ID_NULL || this.nodes.has(cmd.nodeId)) {
          this.rootId = cmd.nodeId;
        }
        return;
      }

      case Opcode.MARK_DIRTY: {
        let cur = this.nodes.get(cmd.nodeId);
        while (cur) {
          cur.dirty = true;
          cur = cur.parent !== NODE_ID_NULL ? this.nodes.get(cur.parent) : undefined;
        }
        return;
      }

      case Opcode.COMPUTE_LAYOUT: {
        const targetRoot = cmd.nodeId !== NODE_ID_NULL ? cmd.nodeId : this.rootId;
        if (targetRoot === NODE_ID_NULL || !this.nodes.has(targetRoot)) {
          return;
        }
        const width = u32ToF32(cmd.arg0);
        const height = u32ToF32(cmd.arg1);
        if (this.layout) {
          this.layout.computeLayout(targetRoot, width, height);
          this.applyFramesRecursive(targetRoot);
        } else {
          this.clearDirtyRecursive(targetRoot);
        }
        return;
      }
    }
  }

  private dispatchLayoutOp(cmd: DecodedCommand): void {
    if (!this.layout || !this.nodes.has(cmd.nodeId)) {
      return;
    }
    switch (cmd.opcode) {
      case Opcode.LAYOUT_SET_F32: {
        this.layout.setStyleF32(cmd.nodeId, cmd.propId, u32ToF32(cmd.arg0), cmd.arg1 as StyleUnit);
        this.markAncestorsDirty(cmd.nodeId);
        return;
      }
      case Opcode.LAYOUT_SET_I32: {
        // Convert uint32 bit pattern back to signed int32
        this.layout.setStyleI32(cmd.nodeId, cmd.propId, cmd.arg0 | 0);
        this.markAncestorsDirty(cmd.nodeId);
        return;
      }
      case Opcode.LAYOUT_SET_EDGES_F32: {
        this.layout.setStyleEdgesF32(cmd.nodeId, cmd.propId, u32ToF32(cmd.arg0), cmd.arg1 >>> 0);
        this.markAncestorsDirty(cmd.nodeId);
        return;
      }
      case Opcode.LAYOUT_RESET_STYLE: {
        this.layout.resetStyle(cmd.nodeId);
        this.markAncestorsDirty(cmd.nodeId);
        return;
      }
      case Opcode.LAYOUT_SET_STR: {
        if (cmd.slabBytes !== undefined) {
          this.layout.setStyleStr?.(cmd.nodeId, cmd.propId, decodeSlabUtf8(cmd.slabBytes));
          this.markAncestorsDirty(cmd.nodeId);
        }
        return;
      }
      case Opcode.APPLY_CSS_BLOCK: {
        if (cmd.slabBytes !== undefined) {
          this.layout.applyCssBlock?.(cmd.nodeId, decodeSlabUtf8(cmd.slabBytes));
          this.markAncestorsDirty(cmd.nodeId);
        }
        return;
      }
    }
  }

  private dispatchHostOp(cmd: DecodedCommand): void {
    if (!this.host || !this.nodes.has(cmd.nodeId)) {
      return;
    }
    this.host.dispatchOp(cmd.opcode, cmd.nodeId, cmd.propId, cmd.arg0, cmd.arg1, cmd.slabBytes);
  }

  private dispatchWidgetOp(cmd: DecodedCommand): void {
    if (!this.nodes.has(cmd.nodeId)) {
      return;
    }
    const handler = this.widgetHandlers.get(cmd.opcode);
    if (handler) {
      handler(cmd.nodeId, cmd.propId, cmd.arg0, cmd.arg1, cmd.slabBytes);
    }
  }

  private detachFromParent(child: JsKernelNode): void {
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
    parent.dirty = true;
    this.layout?.removeChild(parent.id, child.id);
    this.host?.detachChild(parent.id, child.id);
  }

  private destroyNodeRecursive(nodeId: NodeId): void {
    const node = this.nodes.get(nodeId);
    if (!node) {
      return;
    }
    if (node.parent !== NODE_ID_NULL) {
      this.detachFromParent(node);
    }
    // Snapshot children because recursive destruction mutates child entries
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
    if (!node) {
      return;
    }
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
    if (!node) {
      return;
    }
    node.dirty = false;
    for (const childId of node.children) {
      this.clearDirtyRecursive(childId);
    }
  }
}

/**
 * Native N-API v8 backend wrapping the compiled `ns_kernel_napi.node` addon.
 */
export class NapiKernelBackend implements KernelBackend {
  readonly kind = 'napi' as const;
  readonly isUiBackend: boolean;

  private readonly addon: NativeKernelAddon;
  private handle: unknown;
  private readonly rectScratch = new Float32Array(4);
  private destroyed = false;

  constructor(addon: NativeKernelAddon, useUiBackend = false) {
    this.addon = addon;
    this.isUiBackend = useUiBackend;
    if (useUiBackend) {
      this.handle =
        typeof addon.ns_kernel_create_ui === 'function'
          ? addon.ns_kernel_create_ui()
          : addon.ns_kernel_create(true);
    } else {
      this.handle = addon.ns_kernel_create();
    }
  }

  flush(ring: CommandRingBuffer): number {
    if (this.destroyed) {
      return 0;
    }
    return this.addon.ns_kernel_flush(this.handle, ring.bytes);
  }

  getBoundingClientRect(nodeId: NodeId): Rect {
    if (this.destroyed || nodeId === NODE_ID_NULL) {
      return ZERO_RECT;
    }
    const result = this.addon.ns_kernel_get_rect(this.handle, nodeId, this.rectScratch);
    if (result instanceof Float32Array) {
      return {
        x: result[0] ?? 0,
        y: result[1] ?? 0,
        width: result[2] ?? 0,
        height: result[3] ?? 0,
      };
    }
    return result;
  }

  destroy(): void {
    if (this.destroyed) {
      return;
    }
    this.destroyed = true;
    this.addon.ns_kernel_destroy(this.handle);
    this.handle = null;
  }
}

const DEFAULT_ADDON_CANDIDATES = [
  '../native/build/Release/ns_kernel_napi.node',
  '../native/build/Debug/ns_kernel_napi.node',
  '../build/Release/ns_kernel_napi.node',
  '../build/Debug/ns_kernel_napi.node',
];

function isNativeKernelAddon(mod: unknown): mod is NativeKernelAddon {
  if (typeof mod !== 'object' || mod === null) {
    return false;
  }
  const rec = mod as Record<string, unknown>;
  return (
    typeof rec['ns_kernel_create'] === 'function' &&
    typeof rec['ns_kernel_destroy'] === 'function' &&
    typeof rec['ns_kernel_flush'] === 'function' &&
    typeof rec['ns_kernel_get_rect'] === 'function'
  );
}

/**
 * Attempt to load the compiled N-API `.node` addon.
 * Returns `null` cleanly when running headlessly before native addon compilation.
 */
export function tryLoadNativeKernelAddon(
  candidatePaths: readonly string[] = DEFAULT_ADDON_CANDIDATES,
): NativeKernelAddon | null {
  try {
    const req = createRequire(import.meta.url);
    for (const candidate of candidatePaths) {
      try {
        const loaded: unknown = req(candidate);
        if (isNativeKernelAddon(loaded)) {
          return loaded;
        }
      } catch {
        // Candidate not present; try next
      }
    }
  } catch {
    // Non-Node environment or loader unavailable
  }
  return null;
}

export interface CreateKernelBackendOptions extends JsKernelBackendOptions {
  /** Explicitly supplied N-API addon (or mock addon in tests). */
  nativeAddon?: NativeKernelAddon | null | undefined;
  /** Prefer auto-loading the compiled `.node` addon when no JS vtables are attached. Default: false. */
  preferNative?: boolean | undefined;
  /** Bind the N-API kernel handle to native UI host/layout vtables (`ns_kernel_create_ui` / `ns_kernel_create(true)`). */
  useNativeUiBackend?: boolean | undefined;
}

/**
 * Create a `KernelBackend`, selecting N-API when explicitly supplied (or auto-loaded with
 * `preferNative: true` and no JS-only subsystem overrides), and falling back cleanly to
 * `JsKernelBackend`.
 */
export function createKernelBackend(options: CreateKernelBackendOptions = {}): KernelBackend {
  if (options.nativeAddon) {
    return new NapiKernelBackend(options.nativeAddon, options.useNativeUiBackend === true);
  }
  const hasJsSubsystems =
    options.layout != null ||
    options.host != null ||
    (options.widgets != null &&
      (options.widgets instanceof Map
        ? options.widgets.size > 0
        : Object.keys(options.widgets).length > 0));

  if (options.preferNative && !hasJsSubsystems) {
    const loaded = tryLoadNativeKernelAddon();
    if (loaded) {
      return new NapiKernelBackend(loaded);
    }
  }
  return new JsKernelBackend({
    layout: options.layout,
    host: options.host,
    widgets: options.widgets,
  });
}
