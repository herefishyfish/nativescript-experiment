/**
 * StandardSabSession: Ring Encoder + Coalesced Flusher + Lazy Materializer + Active Session Management.
 */

import { compatF32ToU32, type CompatRect } from '../kernel-host.js';
import { registerViewAndroidSabHooks } from '../view/platform-registry.js';
import { parseStandardSabLength, parsedStandardSabLength } from './mappers.js';
import {
  BACKEND_MASON,
  BACKEND_STANDARD,
  CMD_FLAG_NONE,
  DEFAULT_STANDARD_RING_CAPACITY,
  DEFAULT_STANDARD_SLAB_CAPACITY,
  MasonSabOpcode,
  StandardEdgeMask,
  StandardKernelOpcode,
  StandardLayoutF32Prop,
  StandardLayoutI32Prop,
  StandardLayoutUnit,
  StandardSabOpcode,
  StandardWidgetProp,
  isSabBuiltin,
  markSabBuiltin,
  packStandardNodeFlags,
  type StandardSabAnimListener,
  type StandardSabEventTarget,
  type StandardSabFlushTransport,
  type StandardSabNativeViewProvider,
  type StandardSabRingLike,
} from './protocol.js';
import {
  NapiStandardSabTransport,
  StandardSabRing,
  getNativeStandardKernelAddon,
} from './ring.js';

export { NapiStandardSabTransport, StandardSabRing, getNativeStandardKernelAddon };

interface AndroidSabUiEventListenerImpl {
  onNodeEvent(nodeId: number, eventName: string): void;
  onNodeValueEvent(nodeId: number, eventName: string, value: string): void;
}

interface AndroidSabUiEventListenerCtor {
  new (impl: AndroidSabUiEventListenerImpl): unknown;
}

interface AndroidSabGlobalEnv {
  org?: {
    nativescript?: {
      experiment?: {
        NsUiEventListener?: AndroidSabUiEventListenerCtor;
      };
    };
  };
}

export interface StandardSabSessionOptions {
  transport: StandardSabFlushTransport;
  provider?: StandardSabNativeViewProvider | null | undefined;
  ring?: StandardSabRingLike | undefined;
  capacity?: number | undefined;
  slabCapacity?: number | undefined;
  backendId?: number | undefined;
}

export class StandardSabSession {
  readonly ring: StandardSabRingLike;
  readonly transport: StandardSabFlushTransport;
  readonly provider: StandardSabNativeViewProvider | null;
  readonly backendId: number;

  private _nextNodeId = 1;
  private _batchDepth = 0;
  private _flushScheduled = false;
  private _flushing = false;
  private _destroyed = false;
  private _uiListenerInstalled = false;
  private _eventTargets: Map<number, StandardSabEventTarget> | null = null;
  private _animListeners: Map<number, StandardSabAnimListener> | null = null;
  private _pendingLayoutRequests: Set<number> | null = null;
  private _backendAvailability: Map<number, boolean> | null = null;
  private _flushCount = 0;
  private _totalFlushedOps = 0;

  constructor(options: StandardSabSessionOptions) {
    this.transport = options.transport;
    this.provider = options.provider ?? null;
    this.backendId = options.backendId ?? BACKEND_STANDARD;
    this.ring =
      options.ring ??
      StandardSabRing.create({
        capacity: options.capacity ?? DEFAULT_STANDARD_RING_CAPACITY,
        slabCapacity: options.slabCapacity ?? DEFAULT_STANDARD_SLAB_CAPACITY,
      });
  }

  get pendingCommands(): number {
    return this.ring.available;
  }

  get flushCount(): number {
    return this._flushCount;
  }

  get totalFlushedOps(): number {
    return this._totalFlushedOps;
  }

  allocateNodeId(): number {
    const id = this._nextNodeId;
    this._nextNodeId = (id + 1) >>> 0;
    if (this._nextNodeId === 0) this._nextNodeId = 1;
    return id;
  }

  /** Suppress microtask scheduling during an explicit mount/batch block. */
  beginBatch(): void {
    this._batchDepth++;
  }

  /** End an explicit batch block; optionally flushes synchronously at depth 0. */
  endBatch(flushOnEnd = false): number {
    if (this._batchDepth > 0) this._batchDepth--;
    if (this._batchDepth === 0) {
      if (flushOnEnd) return this.flush();
      if (this.ring.available > 0) {
        this.scheduleFlush();
      } else if (this._pendingLayoutRequests !== null && this._pendingLayoutRequests.size > 0) {
        this._flushPendingLayoutRequests();
      }
    }
    return 0;
  }

  /** Schedule a single coalesced microtask flush if commands are pending. */
  scheduleFlush(): void {
    if (this._destroyed || this._batchDepth > 0 || this._flushScheduled) return;
    const hasPendingLayout =
      this._pendingLayoutRequests !== null && this._pendingLayoutRequests.size > 0;
    if (this.ring.available === 0 && !hasPendingLayout) return;
    this._flushScheduled = true;
    Promise.resolve().then(() => {
      this._flushScheduled = false;
      if (
        !this._destroyed &&
        (this.ring.available > 0 ||
          (this._pendingLayoutRequests !== null && this._pendingLayoutRequests.size > 0))
      ) {
        this.flush();
      }
    });
  }

  private _flushPendingLayoutRequests(): void {
    const pending = this._pendingLayoutRequests;
    if (pending === null || pending.size === 0) return;
    if (this._destroyed || typeof this.provider?.requestNodeLayout !== 'function') {
      pending.clear();
      return;
    }
    const ids = Array.from(pending);
    pending.clear();
    for (let i = 0; i < ids.length; i++) {
      this.provider.requestNodeLayout(ids[i]!);
    }
  }

  /** Drain all queued SAB commands via 1 N-API + 1 JNI `executeBatch` call. */
  flush(): number {
    if (this._destroyed || this._flushing) return 0;
    if (this.ring.available === 0) {
      this._flushPendingLayoutRequests();
      return 0;
    }
    this._flushing = true;
    let drained = 0;
    try {
      drained = this.transport.flush(this.ring.bytes);
      if (drained > 0) {
        this._flushCount++;
        this._totalFlushedOps += drained;
      }
    } finally {
      this._flushing = false;
    }
    this._flushPendingLayoutRequests();
    return drained;
  }

  /** O(1) read barrier: flushes only when at least one command or layout request is pending. */
  flushIfPending(): number {
    if (this.ring.available > 0) return this.flush();
    this._flushPendingLayoutRequests();
    return 0;
  }

  /**
   * Lazy native view materialization: flushes any pending SAB commands so the node exists
   * in `NsStandardBackend`, then fetches the real `android.view.View` via `getNativeView(nodeId)`.
   */
  materializeNativeView(nodeId: number): unknown {
    if (nodeId === 0 || this._destroyed) return undefined;
    this.flushIfPending();
    if (typeof this.provider?.getNativeView === 'function') {
      return this.provider.getNativeView(nodeId) ?? undefined;
    }
    return undefined;
  }

  /** Register a plugin-created native `View` and emit `HOST_ADOPT_VIEW (0x66)`. */
  adoptNativeView(nodeId: number, nativeView: unknown): number {
    if (nodeId === 0 || this._destroyed) return 0;
    if (nativeView === null || nativeView === undefined) {
      this._push(StandardKernelOpcode.HOST_ADOPT_VIEW, nodeId, 0, 0, 0);
      return 0;
    }
    if (typeof this.provider?.registerHostedView !== 'function') return 0;
    const handle = this.provider.registerHostedView(nativeView);
    this._push(StandardKernelOpcode.HOST_ADOPT_VIEW, nodeId, handle >>> 0, 0, 0);
    return handle;
  }

  /** Read computed dp bounding rect via `ns_kernel_get_rect` (zero Java proxy allocation). */
  getRect(nodeId: number): CompatRect | null {
    if (nodeId === 0 || this._destroyed || typeof this.transport.getRect !== 'function') {
      return null;
    }
    this.flushIfPending();
    return this.transport.getRect(nodeId);
  }

  /** Query layout validity on the native runtime without allocating a V8 Java proxy. */
  isLayoutValid(nodeId: number): boolean | null {
    if (nodeId === 0 || this._destroyed || typeof this.provider?.isLayoutValid !== 'function') {
      return null;
    }
    this.flushIfPending();
    return Boolean(this.provider.isLayoutValid(nodeId));
  }

  /**
   * Request native Android layout invalidation for `nodeId` without allocating a V8 Java proxy.
   *
   * When commands are already queued in the SAB ring (or an explicit batch is open), defer and
   * deduplicate the request until the next coalesced flush instead of forcing an eager
   * synchronous flush mid-batch.
   */
  requestNodeLayout(nodeId: number): boolean {
    if (nodeId === 0 || this._destroyed || typeof this.provider?.requestNodeLayout !== 'function') {
      return false;
    }
    if (this._batchDepth > 0 || this.ring.available > 0) {
      this._pendingLayoutRequests ??= new Set<number>();
      this._pendingLayoutRequests.add(nodeId);
      if (this._batchDepth === 0 && !this._flushScheduled) this.scheduleFlush();
      return true;
    }
    this.provider.requestNodeLayout(nodeId);
    return true;
  }

  /** Register a JS target to receive `NsUiEventListener` events (`"tap"`, etc.) for `nodeId`. */
  registerEventTarget(nodeId: number, target: StandardSabEventTarget): void {
    if (nodeId === 0 || this._destroyed) return;
    this._eventTargets ??= new Map<number, StandardSabEventTarget>();
    this._eventTargets.set(nodeId, target);
    this._ensureUiEventListenerInstalled();
  }

  unregisterEventTarget(nodeId: number): void {
    this._eventTargets?.delete(nodeId);
  }

  /** Register a lifecycle listener for native animation events (`anim:start`, `anim:finish`, `anim:cancel`). */
  registerAnimationListener(animId: number, listener: StandardSabAnimListener): void {
    if (animId === 0 || this._destroyed) return;
    this._animListeners ??= new Map<number, StandardSabAnimListener>();
    this._animListeners.set(animId >>> 0, listener);
    this._ensureUiEventListenerInstalled();
  }

  unregisterAnimationListener(animId: number): void {
    this._animListeners?.delete(animId >>> 0);
  }

  /**
   * Dispatch a native UI event back to the JS target or animation listener registered for `nodeId`/`animId`.
   * Animation events strictly resolve by `animId` parsed from `value` and never fall back to `nodeId`
   * to prevent small-integer `nodeId`/`animId` collisions from firing or deleting unrelated animations.
   */
  dispatchUiEvent(nodeId: number, eventName: string, value?: string): void {
    if (
      eventName === 'anim:start' ||
      eventName === 'anim:finish' ||
      eventName === 'anim:cancel'
    ) {
      const listeners = this._animListeners;
      if (listeners && listeners.size > 0 && value !== undefined && value.length > 0) {
        const trimmed = value.trim();
        if (/^\d+$/.test(trimmed)) {
          const parsed = Number.parseInt(trimmed, 10);
          if (Number.isSafeInteger(parsed) && parsed > 0) {
            const animKey = parsed >>> 0;
            const listener = listeners.get(animKey);
            if (listener !== undefined) {
              if (eventName === 'anim:finish' || eventName === 'anim:cancel') {
                listeners.delete(animKey);
              }
              listener(eventName, value);
              return;
            }
          }
        }
      }
    }
    const target = this._eventTargets?.get(nodeId);
    if (!target) {
      return;
    }
    if (typeof target._onSabUiEvent === 'function') {
      target._onSabUiEvent(eventName, value);
    } else if (eventName === 'tap' && typeof target._emitTap === 'function') {
      target._emitTap();
    }
  }

  private _ensureUiEventListenerInstalled(): void {
    if (this._uiListenerInstalled) return;
    this._uiListenerInstalled = true;
    const provider = this.provider;
    if (!provider || typeof provider.setUiEventListener !== 'function') return;
    const ListenerCtor = (globalThis as AndroidSabGlobalEnv).org?.nativescript?.experiment
      ?.NsUiEventListener;
    const session = this;
    const impl: AndroidSabUiEventListenerImpl = {
      onNodeEvent(nodeId: number, eventName: string) {
        session.dispatchUiEvent(Number(nodeId), String(eventName));
      },
      onNodeValueEvent(nodeId: number, eventName: string, value: string) {
        session.dispatchUiEvent(Number(nodeId), String(eventName), String(value));
      },
    };
    try {
      provider.setUiEventListener(typeof ListenerCtor === 'function' ? new ListenerCtor(impl) : impl);
    } catch (primaryErr: unknown) {
      if (typeof ListenerCtor !== 'function') {
        console.warn('[StandardSabSession] Failed to install UI event listener:', primaryErr);
        return;
      }
      try {
        provider.setUiEventListener(impl);
      } catch (fallbackErr: unknown) {
        console.warn(
          '[StandardSabSession] Failed to install UI event listener (primary & fallback):',
          primaryErr,
          fallbackErr,
        );
      }
    }
  }

  /* ---- Internal auto-flushing ring push primitives ---- */

  private _push(opcode: number, nodeId: number, arg0 = 0, arg1 = 0, propId = 0): void {
    if (this._destroyed) return;
    if (!this.ring.push(opcode, nodeId, arg0, arg1, propId, CMD_FLAG_NONE)) {
      this.flush();
      if (!this.ring.push(opcode, nodeId, arg0, arg1, propId, CMD_FLAG_NONE)) {
        throw new RangeError(
          `StandardSabSession ring push failed after flush (opcode=0x${(opcode & 0xff).toString(16)}, nodeId=${nodeId}, propId=${propId}, available=${this.ring.available})`,
        );
      }
    }
    if (this._batchDepth === 0 && !this._flushScheduled) {
      this.scheduleFlush();
    }
  }

  private _pushString(opcode: number, nodeId: number, propId: number, value: string): void {
    if (this._destroyed) return;
    if (!this.ring.pushString(opcode, nodeId, propId, value, CMD_FLAG_NONE)) {
      this.flush();
      if (!this.ring.pushString(opcode, nodeId, propId, value, CMD_FLAG_NONE)) {
        throw new RangeError(
          `StandardSabSession ring pushString failed after flush: payload (${value.length} chars) exceeds ring/slab capacity (opcode=0x${(opcode & 0xff).toString(16)}, nodeId=${nodeId}, propId=${propId})`,
        );
      }
    }
    if (this._batchDepth === 0 && !this._flushScheduled) {
      this.scheduleFlush();
    }
  }

  private _pushBytes(opcode: number, nodeId: number, propId: number, bytes: Uint8Array): void {
    if (this._destroyed || typeof this.ring.pushBytes !== 'function') return;
    if (!this.ring.pushBytes(opcode, nodeId, propId, bytes, CMD_FLAG_NONE)) {
      this.flush();
      if (!this.ring.pushBytes(opcode, nodeId, propId, bytes, CMD_FLAG_NONE)) {
        throw new RangeError(
          `StandardSabSession ring pushBytes failed after flush: payload (${bytes.byteLength} bytes) exceeds ring/slab capacity (opcode=0x${(opcode & 0xff).toString(16)}, nodeId=${nodeId}, propId=${propId})`,
        );
      }
    }
    if (this._batchDepth === 0 && !this._flushScheduled) {
      this.scheduleFlush();
    }
  }

  /* ---- Backend Capability Queries ---- */

  hasBackend(backendId: number): boolean {
    if (this._backendAvailability !== null && this._backendAvailability.has(backendId)) {
      return this._backendAvailability.get(backendId) === true;
    }
    let available = false;
    if (this.provider && typeof this.provider.hasBackend === 'function') {
      try {
        available = Boolean(this.provider.hasBackend(backendId));
      } catch {
        available = false;
      }
    }
    if (this._backendAvailability === null) {
      this._backendAvailability = new Map();
    }
    this._backendAvailability.set(backendId, available);
    return available;
  }

  hasMasonBackend(): boolean {
    return this.hasBackend(BACKEND_MASON);
  }

  /* ---- High-level Kernel Tree Commands ---- */

  createNode(
    nodeId: number,
    widgetOpcode: number,
    subtype = 0,
    backendId: number = this.backendId,
  ): void {
    const flags = packStandardNodeFlags(subtype, backendId);
    this._push(StandardKernelOpcode.CREATE_NODE, nodeId, widgetOpcode & 0xff, flags, 0);
  }

  destroyNode(nodeId: number): void {
    this._eventTargets?.delete(nodeId);
    this._pendingLayoutRequests?.delete(nodeId);
    this._push(StandardKernelOpcode.DESTROY_NODE, nodeId, 0, 0, 0);
  }

  appendChild(parentId: number, childId: number): void {
    this._push(StandardKernelOpcode.APPEND_CHILD, parentId, childId >>> 0, 0, 0);
  }

  insertBefore(parentId: number, childId: number, anchorId: number): void {
    this._push(StandardKernelOpcode.INSERT_BEFORE, parentId, childId >>> 0, anchorId >>> 0, 0);
  }

  removeChild(parentId: number, childId: number): void {
    this._push(StandardKernelOpcode.REMOVE_CHILD, parentId, childId >>> 0, 0, 0);
  }

  setRoot(rootId: number): void {
    this._push(StandardKernelOpcode.SET_ROOT, rootId, 0, 0, 0);
  }

  markDirty(nodeId: number): void {
    this._push(StandardKernelOpcode.MARK_DIRTY, nodeId, 0, 0, 0);
  }

  /* ---- High-level Layout Property Commands ---- */

  setLayoutF32(
    nodeId: number,
    propId: number,
    value: number,
    unit: number = StandardLayoutUnit.DIP,
  ): void {
    this._push(StandardKernelOpcode.LAYOUT_SET_F32, nodeId, compatF32ToU32(value), unit >>> 0, propId);
  }

  setLengthF32(nodeId: number, propId: number, raw: unknown): void {
    parseStandardSabLength(raw);
    this._push(
      StandardKernelOpcode.LAYOUT_SET_F32,
      nodeId,
      compatF32ToU32(parsedStandardSabLength.value),
      parsedStandardSabLength.unit >>> 0,
      propId,
    );
  }

  setLayoutI32(nodeId: number, propId: number, value: number): void {
    this._push(StandardKernelOpcode.LAYOUT_SET_I32, nodeId, (value | 0) >>> 0, 0, propId);
  }

  setLayoutStr(nodeId: number, propId: number, value: string): void {
    this._pushString(StandardKernelOpcode.LAYOUT_SET_STR, nodeId, propId, value);
  }

  applyCssBlock(nodeId: number, cssBlock: string): void {
    this._pushString(StandardKernelOpcode.APPLY_CSS_BLOCK, nodeId, 0, cssBlock);
  }

  setEdgesF32(nodeId: number, propId: number, value: number, edgeMask: number): void {
    this._push(
      StandardKernelOpcode.LAYOUT_SET_EDGES_F32,
      nodeId,
      compatF32ToU32(value),
      edgeMask >>> 0,
      propId,
    );
  }

  /**
   * Coalesce 4 edge floats (L, T, R, B) into the minimum number of SAB ops (canonical TRBL mask):
   * - 1 op (`mask = 0x0F`) when all 4 edges match
   * - 2 ops (`R|L = 0x0A`, `T|B = 0x05`) when symmetric horizontal/vertical
   * - 4 individual ops otherwise.
   */
  setFourEdgesF32(
    nodeId: number,
    propId: number,
    left: number,
    top: number,
    right: number,
    bottom: number,
  ): void {
    if (left === top && left === right && left === bottom) {
      this.setEdgesF32(nodeId, propId, left, StandardEdgeMask.ALL);
      return;
    }
    if (left === right && top === bottom) {
      this.setEdgesF32(nodeId, propId, left, StandardEdgeMask.HORIZONTAL);
      this.setEdgesF32(nodeId, propId, top, StandardEdgeMask.VERTICAL);
      return;
    }
    this.setEdgesF32(nodeId, propId, left, StandardEdgeMask.LEFT);
    this.setEdgesF32(nodeId, propId, top, StandardEdgeMask.TOP);
    this.setEdgesF32(nodeId, propId, right, StandardEdgeMask.RIGHT);
    this.setEdgesF32(nodeId, propId, bottom, StandardEdgeMask.BOTTOM);
  }

  /** Coalesce 4 corner radii (TL, TR, BR, BL) into 1, 2, or 4 `LAYOUT_SET_EDGES_F32` ops. */
  setFourCornerRadiiF32(
    nodeId: number,
    tl: number,
    tr: number,
    br: number,
    bl: number,
  ): void {
    if (tl === tr && tl === br && tl === bl) {
      this.setEdgesF32(nodeId, StandardLayoutF32Prop.BORDER_RADIUS, tl, StandardEdgeMask.ALL);
      return;
    }
    if (tl === br && tr === bl) {
      this.setEdgesF32(
        nodeId,
        StandardLayoutF32Prop.BORDER_RADIUS,
        tl,
        StandardEdgeMask.TOP_LEFT | StandardEdgeMask.BOTTOM_RIGHT,
      );
      this.setEdgesF32(
        nodeId,
        StandardLayoutF32Prop.BORDER_RADIUS,
        tr,
        StandardEdgeMask.TOP_RIGHT | StandardEdgeMask.BOTTOM_LEFT,
      );
      return;
    }
    this.setEdgesF32(nodeId, StandardLayoutF32Prop.BORDER_RADIUS, tl, StandardEdgeMask.TOP_LEFT);
    this.setEdgesF32(nodeId, StandardLayoutF32Prop.BORDER_RADIUS, tr, StandardEdgeMask.TOP_RIGHT);
    this.setEdgesF32(nodeId, StandardLayoutF32Prop.BORDER_RADIUS, br, StandardEdgeMask.BOTTOM_RIGHT);
    this.setEdgesF32(nodeId, StandardLayoutF32Prop.BORDER_RADIUS, bl, StandardEdgeMask.BOTTOM_LEFT);
  }

  /** Emit uniform `BORDER_COLOR (47)` or per-edge `51..54` ARGB int32. */
  setFourBorderColors(
    nodeId: number,
    leftArgb: number,
    topArgb: number,
    rightArgb: number,
    bottomArgb: number,
  ): void {
    if (leftArgb === topArgb && leftArgb === rightArgb && leftArgb === bottomArgb) {
      this.setLayoutI32(nodeId, StandardLayoutI32Prop.BORDER_COLOR, leftArgb);
      return;
    }
    this.setLayoutI32(nodeId, StandardLayoutI32Prop.BORDER_COLOR_LEFT, leftArgb);
    this.setLayoutI32(nodeId, StandardLayoutI32Prop.BORDER_COLOR_TOP, topArgb);
    this.setLayoutI32(nodeId, StandardLayoutI32Prop.BORDER_COLOR_RIGHT, rightArgb);
    this.setLayoutI32(nodeId, StandardLayoutI32Prop.BORDER_COLOR_BOTTOM, bottomArgb);
  }

  /* ---- High-level Host Commands (`0x60..0x66`) ---- */

  setBgColor(nodeId: number, argb: number): void {
    this._push(StandardKernelOpcode.HOST_SET_BG_COLOR, nodeId, (argb | 0) >>> 0, 0, 0);
  }

  setOpacity(nodeId: number, opacity: number): void {
    this._push(StandardKernelOpcode.HOST_SET_OPACITY, nodeId, compatF32ToU32(opacity), 0, 0);
  }

  setVisibility(nodeId: number, visibility: number): void {
    this._push(StandardKernelOpcode.HOST_SET_VISIBILITY, nodeId, visibility >>> 0, 0, 0);
  }

  setClip(nodeId: number, clip: boolean): void {
    this._push(StandardKernelOpcode.HOST_SET_CLIP, nodeId, clip ? 1 : 0, 0, 0);
  }

  setA11yI32(nodeId: number, propId: number, value: number): void {
    this._push(StandardKernelOpcode.HOST_SET_A11Y_I32, nodeId, (value | 0) >>> 0, 0, propId);
  }

  setA11yStr(nodeId: number, propId: number, value: string): void {
    this._pushString(StandardKernelOpcode.HOST_SET_A11Y_STR, nodeId, propId, value);
  }

  /* ---- High-level Host Transform & Animation Commands (`0x67..0x69`) ---- */

  setHostTransform(nodeId: number, propId: number, value: number, unit = 0): void {
    this._push(
      StandardKernelOpcode.HOST_SET_TRANSFORM,
      nodeId,
      compatF32ToU32(value),
      unit >>> 0,
      propId & 0xffff,
    );
  }

  submitHostAnimation(nodeId: number, kind: number, programBytes: Uint8Array): void {
    this._pushBytes(StandardKernelOpcode.HOST_ANIM_SUBMIT, nodeId, kind & 0xffff, programBytes);
  }

  controlHostAnimation(nodeId: number, action: number, animId: number, arg1 = 0): void {
    this._push(
      StandardKernelOpcode.HOST_ANIM_CONTROL,
      nodeId,
      animId >>> 0,
      arg1 >>> 0,
      action & 0xffff,
    );
  }

  /* ---- High-level Widget Commands (`0xB0..0xC2`) ---- */

  setWidgetProp(
    nodeId: number,
    widgetOpcode: number,
    propId: number,
    arg0: number,
    arg1 = 0,
  ): void {
    this._push(widgetOpcode & 0xff, nodeId, arg0 >>> 0, arg1 >>> 0, propId);
  }

  setWidgetF32(nodeId: number, widgetOpcode: number, propId: number, value: number): void {
    this._push(widgetOpcode & 0xff, nodeId, compatF32ToU32(value), 0, propId);
  }

  setWidgetStr(nodeId: number, widgetOpcode: number, propId: number, value: string): void {
    this._pushString(widgetOpcode & 0xff, nodeId, propId, value);
  }

  /**
   * Emit packed Grid cell (`WIDGET_PROP propId=50`, 2-arg so spans survive `ns_kernel.c`):
   * `arg0 = (row & 0xFFFF) | ((col & 0xFFFF) << 16)`
   * `arg1 = (rowSpan & 0xFFFF) | ((colSpan & 0xFFFF) << 16)`
   */
  setGridCell(
    nodeId: number,
    widgetOpcode: number,
    row: number,
    col: number,
    rowSpan: number,
    colSpan: number,
  ): void {
    const r = Math.max(0, row | 0) & 0xffff;
    const c = Math.max(0, col | 0) & 0xffff;
    const rs = Math.max(1, rowSpan | 0) & 0xffff;
    const cs = Math.max(1, colSpan | 0) & 0xffff;
    const arg0 = (r | (c << 16)) >>> 0;
    const arg1 = (rs | (cs << 16)) >>> 0;
    this._push(
      widgetOpcode & 0xff,
      nodeId,
      arg0,
      arg1,
      StandardWidgetProp.GRID_ROW_COL_PACKED,
    );
  }

  destroy(): void {
    if (this._destroyed) return;
    this._destroyed = true;
    this._eventTargets?.clear();
    this._animListeners?.clear();
    this._pendingLayoutRequests?.clear();
    this.transport.destroy?.();
  }
}

/* ============================================================================
 * Active Session Management & Convenience Functions
 * ============================================================================ */

let activeStandardSabSession: StandardSabSession | null = null;
let cachedRuntimeForSession: StandardSabNativeViewProvider | null = null;

/** Install (or clear with `null`) the active Android Standard SAB session (DI entrypoint for runtime & tests). */
export function installStandardSabSession(session: StandardSabSession | null): void {
  activeStandardSabSession = session;
  cachedRuntimeForSession = session?.provider ?? null;
}

/** Return the currently installed Standard SAB session, or `null` when headless / non-SAB. */
export function getActiveStandardSabSession(): StandardSabSession | null {
  return activeStandardSabSession;
}

/**
 * Ensure an Android Standard SAB session is initialized when N-API kernel bindings and
 * `BACKEND_STANDARD = 1` are available on the host runtime.
 *
 * Returns `null` cleanly in headless Node/Vitest environments (unless a session was explicitly
 * installed via `installStandardSabSession`).
 */
export function ensureAndroidStandardSabSession(
  runtime?: StandardSabNativeViewProvider | null,
): StandardSabSession | null {
  if (activeStandardSabSession !== null) {
    if (!runtime || cachedRuntimeForSession === runtime || cachedRuntimeForSession === null) {
      return activeStandardSabSession;
    }
  }

  let addon = getNativeStandardKernelAddon();
  if (addon === null && runtime && typeof runtime.installNapiBindings === 'function') {
    try {
      runtime.installNapiBindings();
    } catch {
      // Ignore if native library isn't loaded in this environment
    }
    addon = getNativeStandardKernelAddon();
  }

  if (addon === null) {
    return null;
  }

  if (runtime && typeof runtime.hasBackend === 'function') {
    try {
      if (!runtime.hasBackend(BACKEND_STANDARD)) {
        return null;
      }
    } catch {
      // Ignore if hasBackend throws on mock
    }
  }

  const transport = new NapiStandardSabTransport(addon, true);
  const session = new StandardSabSession({
    transport,
    provider: runtime ?? null,
    backendId: BACKEND_STANDARD,
  });
  activeStandardSabSession = session;
  cachedRuntimeForSession = runtime ?? null;
  return session;
}

/** Flush all queued Standard SAB commands synchronously (no-op if no session or ring is empty). */
export function flushStandardSab(): number {
  return activeStandardSabSession ? activeStandardSabSession.flush() : 0;
}

/** @deprecated Backward-compatible alias for `flushStandardSab`. */
export const flushLegacySab = flushStandardSab;

/** Flush and lazily materialize the real Android `View` for `nodeId` on the active session. */
export function materializeNativeView(nodeId: number): unknown {
  return activeStandardSabSession ? activeStandardSabSession.materializeNativeView(nodeId) : undefined;
}

/** Park a custom native `View` and emit `HOST_ADOPT_VIEW (0x66)` on the active session. */
export function adoptNativeView(nodeId: number, view: unknown): number {
  return activeStandardSabSession ? activeStandardSabSession.adoptNativeView(nodeId, view) : 0;
}

registerViewAndroidSabHooks({
  BACKEND_MASON,
  MASON_SAB_OPCODE_VIEW: MasonSabOpcode.VIEW,
  STANDARD_SAB_OPCODE_VIEW_HOST: StandardSabOpcode.VIEW_HOST,
  getActiveStandardSabSession,
  isSabBuiltin,
  markSabBuiltin,
});
