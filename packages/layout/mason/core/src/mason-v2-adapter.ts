import {
  MASON_V2_BORDER_SPEC_BYTES,
  MASON_V2_CLIP_PATH_BYTES,
  MASON_V2_FILTER_OP_BYTES,
  MASON_V2_GRADIENT_BYTES,
  MASON_V2_GRADIENT_STOP_BYTES,
  MASON_V2_MAX_BACKDROP_FILTERS,
  MASON_V2_MAX_BOX_SHADOWS,
  MASON_V2_MAX_CLIP_POINTS,
  MASON_V2_MAX_FILTERS,
  MASON_V2_MAX_GRADIENT_LAYERS,
  MASON_V2_MAX_GRADIENT_STOPS,
  MASON_V2_MAX_TEXT_SHADOWS,
  MASON_V2_NON_FLATTENABLE_MASK,
  MASON_V2_RECT_BYTES,
  MASON_V2_RECT_OFFSET,
  MASON_V2_SHADOW_BYTES,
  MASON_V2_STATS_BYTES,
  MASON_V2_STATS_OFFSET,
  MASON_V2_TRANSFORM_VISUAL_BYTES,
  MASON_V2_VISUAL_STYLE_BYTES,
  MasonV2NodeFlags,
  MasonV2RectFlags,
  type MasonV2BgClip,
  type MasonV2BgSize,
  type MasonV2BlendMode,
  type MasonV2BorderSpec,
  type MasonV2BorderStyle,
  type MasonV2ClipPath,
  type MasonV2ClipPathKind,
  type MasonV2Cursor,
  type MasonV2Direction,
  type MasonV2FilterKind,
  type MasonV2FilterOp,
  type MasonV2FontStyle,
  type MasonV2Gradient,
  type MasonV2GradientKind,
  type MasonV2GradientStop,
  type MasonV2ListStylePos,
  type MasonV2ListStyleType,
  type MasonV2ObjectFit,
  type MasonV2PointerEvents,
  type MasonV2Rect,
  type MasonV2Shadow,
  type MasonV2Stats,
  type MasonV2TextAlign,
  type MasonV2TextDecoStyle,
  type MasonV2TextOverflow,
  type MasonV2TextTransform,
  type MasonV2TextVisual,
  type MasonV2TextWrap,
  type MasonV2TransformVisual,
  type MasonV2VerticalAlign,
  type MasonV2Visibility,
  type MasonV2VisualStyle,
  type MasonV2WhiteSpace,
  type MasonV2WritingMode,
} from './mason-v2-protocol.js';

/* ============================================================================
 * NativeScript Mason v2 — Binary Buffer Decoders, Stats & View-Flattening Tree
 * ============================================================================ */

export type BinaryBufferSource = ArrayBufferLike | ArrayBufferView;

function toDataView(source: BinaryBufferSource, extraByteOffset = 0): DataView {
  if (ArrayBuffer.isView(source)) {
    const offset = source.byteOffset + extraByteOffset;
    const length = Math.max(0, source.byteLength - extraByteOffset);
    return new DataView(source.buffer, offset, length);
  }
  const length = Math.max(0, source.byteLength - extraByteOffset);
  return new DataView(source, extraByteOffset, length);
}

/** Check whether a `MasonV2Rect` is flattened away (layout-only; no native view required). */
export function isFlattenedRect(rect: Pick<MasonV2Rect, 'flags'>): boolean {
  return (rect.flags & MasonV2RectFlags.FLATTENED) !== 0;
}

/** Check whether a `MasonV2Rect` is collapsed (`display: none` or `visibility: collapsed`). */
export function isCollapsedRect(rect: Pick<MasonV2Rect, 'flags'>): boolean {
  return (rect.flags & MasonV2RectFlags.COLLAPSED) !== 0;
}

/** Check whether a `MasonV2Rect` carries the dirty bit from the latest layout pass. */
export function isDirtyRect(rect: Pick<MasonV2Rect, 'flags'>): boolean {
  return (rect.flags & MasonV2RectFlags.DIRTY) !== 0;
}

/** Predict whether a node with the given `MasonV2NodeFlags` bitmask is eligible for flattening. */
export function canFlattenNodeFlags(flags: number): boolean {
  return (flags & MasonV2NodeFlags.LAYOUT_ONLY) !== 0 && (flags & MASON_V2_NON_FLATTENABLE_MASK) === 0;
}

/* ============================================================================
 * Flat Dirty-Rect Buffer Decoder / Encoder (`ns_layout_rect_t`, 36 bytes/entry)
 * ============================================================================ */

/**
 * Zero-allocation visitor over a flat `ns_layout_rect_t[]` buffer
 * (`Float32Array`, `Int32Array`, `Uint32Array`, `Uint8Array`, `DataView`, `ArrayBuffer`, or `SharedArrayBuffer`).
 *
 * Returns the number of rects visited.
 */
export function forEachDirtyRect(
  source: BinaryBufferSource,
  visitor: (
    nodeId: number,
    flatParentId: number,
    x: number,
    y: number,
    width: number,
    height: number,
    flatX: number,
    flatY: number,
    flags: number,
    index: number,
  ) => void,
  count?: number,
  byteOffset: number = 0,
): number {
  const view = toDataView(source, byteOffset);
  const maxAvailable = Math.floor(view.byteLength / MASON_V2_RECT_BYTES);
  const total =
    count === undefined ? maxAvailable : Math.max(0, Math.min(Math.trunc(count), maxAvailable));

  for (let i = 0; i < total; i++) {
    const base = i * MASON_V2_RECT_BYTES;
    visitor(
      view.getUint32(base + MASON_V2_RECT_OFFSET.NODE_ID, true),
      view.getUint32(base + MASON_V2_RECT_OFFSET.FLAT_PARENT_ID, true),
      view.getFloat32(base + MASON_V2_RECT_OFFSET.X, true),
      view.getFloat32(base + MASON_V2_RECT_OFFSET.Y, true),
      view.getFloat32(base + MASON_V2_RECT_OFFSET.WIDTH, true),
      view.getFloat32(base + MASON_V2_RECT_OFFSET.HEIGHT, true),
      view.getFloat32(base + MASON_V2_RECT_OFFSET.FLAT_X, true),
      view.getFloat32(base + MASON_V2_RECT_OFFSET.FLAT_Y, true),
      view.getUint32(base + MASON_V2_RECT_OFFSET.FLAGS, true),
      i,
    );
  }
  return total;
}

/**
 * Decode a flat `ns_layout_rect_t[]` buffer (`Float32Array`, `Int32Array`, `Uint8Array`,
 * `ArrayBuffer`, `SharedArrayBuffer`, or `DataView`) emitted by `ns_mason_compute_and_collect`.
 */
export function decodeDirtyRects(
  source: BinaryBufferSource,
  count?: number,
  byteOffset: number = 0,
): MasonV2Rect[] {
  const result: MasonV2Rect[] = [];
  forEachDirtyRect(
    source,
    (nodeId, flatParentId, x, y, width, height, flatX, flatY, flags) => {
      result.push({ nodeId, flatParentId, x, y, width, height, flatX, flatY, flags });
    },
    count,
    byteOffset,
  );
  return result;
}

/**
 * Encode `MasonV2Rect[]` into a flat little-endian `ns_layout_rect_t[]` `ArrayBuffer`.
 * Useful for interop tests and cross-thread transfer.
 */
export function encodeDirtyRects(
  rects: readonly MasonV2Rect[],
  target?: BinaryBufferSource,
  byteOffset: number = 0,
): ArrayBufferLike {
  const neededBytes = rects.length * MASON_V2_RECT_BYTES;
  const buffer: ArrayBufferLike = target
    ? ArrayBuffer.isView(target)
      ? target.buffer
      : target
    : new ArrayBuffer(byteOffset + neededBytes);
  const view = target ? toDataView(target, byteOffset) : new DataView(buffer, byteOffset, neededBytes);

  if (view.byteLength < neededBytes) {
    throw new RangeError(
      `Target buffer too small for ${rects.length} rects: need ${neededBytes} bytes, have ${view.byteLength}`,
    );
  }

  for (let i = 0; i < rects.length; i++) {
    const r = rects[i]!;
    const base = i * MASON_V2_RECT_BYTES;
    view.setUint32(base + MASON_V2_RECT_OFFSET.NODE_ID, r.nodeId >>> 0, true);
    view.setUint32(base + MASON_V2_RECT_OFFSET.FLAT_PARENT_ID, r.flatParentId >>> 0, true);
    view.setFloat32(base + MASON_V2_RECT_OFFSET.X, r.x, true);
    view.setFloat32(base + MASON_V2_RECT_OFFSET.Y, r.y, true);
    view.setFloat32(base + MASON_V2_RECT_OFFSET.WIDTH, r.width, true);
    view.setFloat32(base + MASON_V2_RECT_OFFSET.HEIGHT, r.height, true);
    view.setFloat32(base + MASON_V2_RECT_OFFSET.FLAT_X, r.flatX, true);
    view.setFloat32(base + MASON_V2_RECT_OFFSET.FLAT_Y, r.flatY, true);
    view.setUint32(base + MASON_V2_RECT_OFFSET.FLAGS, r.flags >>> 0, true);
  }
  return buffer;
}

/* ============================================================================
 * Stats Binary Decoder, Parser & Derived Telemetry (`ns_mason_stats_t`, 32 B)
 * ============================================================================ */

const TWO_POW_32 = 0x1_0000_0000;

function readU64LE(view: DataView, byteOffset: number): number {
  const lo = view.getUint32(byteOffset, true);
  const hi = view.getUint32(byteOffset + 4, true);
  return hi * TWO_POW_32 + lo;
}

function writeU64LE(view: DataView, byteOffset: number, value: number): void {
  const safe = Number.isFinite(value) && value > 0 ? Math.floor(value) : 0;
  const lo = safe >>> 0;
  const hi = Math.floor(safe / TWO_POW_32) >>> 0;
  view.setUint32(byteOffset, lo, true);
  view.setUint32(byteOffset + 4, hi, true);
}

/**
 * Decode a 32-byte `ns_mason_stats_t` binary struct (`ArrayBuffer`, `SharedArrayBuffer`,
 * `Int32Array`, `Uint32Array`, `Uint8Array`, or `DataView`).
 */
export function decodeMasonStats(
  source: BinaryBufferSource,
  byteOffset: number = 0,
): MasonV2Stats {
  const view = toDataView(source, byteOffset);
  if (view.byteLength < MASON_V2_STATS_BYTES) {
    throw new RangeError(
      `Buffer too small for ns_mason_stats_t: need ${MASON_V2_STATS_BYTES} bytes, have ${view.byteLength}`,
    );
  }
  return {
    nodeCount: view.getUint32(MASON_V2_STATS_OFFSET.NODE_COUNT, true),
    dirtyRectCount: view.getUint32(MASON_V2_STATS_OFFSET.DIRTY_RECT_COUNT, true),
    measureCalls: readU64LE(view, MASON_V2_STATS_OFFSET.MEASURE_CALLS),
    measureCacheHits: readU64LE(view, MASON_V2_STATS_OFFSET.MEASURE_CACHE_HITS),
    flattenedNodes: view.getUint32(MASON_V2_STATS_OFFSET.FLATTENED_NODES, true),
    layoutUs: view.getUint32(MASON_V2_STATS_OFFSET.LAYOUT_US, true),
  };
}

/** Encode a `MasonV2Stats` struct into a 32-byte little-endian `ns_mason_stats_t` buffer. */
export function encodeMasonStats(
  stats: MasonV2Stats,
  target?: BinaryBufferSource,
  byteOffset: number = 0,
): ArrayBufferLike {
  const buffer: ArrayBufferLike = target
    ? ArrayBuffer.isView(target)
      ? target.buffer
      : target
    : new ArrayBuffer(byteOffset + MASON_V2_STATS_BYTES);
  const view = target
    ? toDataView(target, byteOffset)
    : new DataView(buffer, byteOffset, MASON_V2_STATS_BYTES);

  if (view.byteLength < MASON_V2_STATS_BYTES) {
    throw new RangeError(
      `Target buffer too small for ns_mason_stats_t: need ${MASON_V2_STATS_BYTES} bytes, have ${view.byteLength}`,
    );
  }

  view.setUint32(MASON_V2_STATS_OFFSET.NODE_COUNT, stats.nodeCount >>> 0, true);
  view.setUint32(MASON_V2_STATS_OFFSET.DIRTY_RECT_COUNT, stats.dirtyRectCount >>> 0, true);
  writeU64LE(view, MASON_V2_STATS_OFFSET.MEASURE_CALLS, stats.measureCalls);
  writeU64LE(view, MASON_V2_STATS_OFFSET.MEASURE_CACHE_HITS, stats.measureCacheHits);
  view.setUint32(MASON_V2_STATS_OFFSET.FLATTENED_NODES, stats.flattenedNodes >>> 0, true);
  view.setUint32(MASON_V2_STATS_OFFSET.LAYOUT_US, stats.layoutUs >>> 0, true);
  return buffer;
}

/**
 * Parse Mason v2 stats from either a binary `ns_mason_stats_t` buffer (32 bytes),
 * a JNI/N-API 6-element flat integer summary `[nodeCount, dirtyRectCount, measureCalls, measureCacheHits, flattenedNodes, layoutUs]`,
 * or a plain object with camelCase or snake_case fields.
 */
export function parseMasonStats(
  input:
    | BinaryBufferSource
    | readonly number[]
    | Partial<MasonV2Stats>
    | {
        readonly node_count?: number;
        readonly dirty_rect_count?: number;
        readonly measure_calls?: number;
        readonly measure_cache_hits?: number;
        readonly flattened_nodes?: number;
        readonly layout_us?: number;
      },
): MasonV2Stats {
  if (input instanceof ArrayBuffer || (typeof SharedArrayBuffer !== 'undefined' && input instanceof SharedArrayBuffer)) {
    return decodeMasonStats(input);
  }
  if (ArrayBuffer.isView(input)) {
    if (input.byteLength >= MASON_V2_STATS_BYTES) {
      return decodeMasonStats(input);
    }
    if (
      (input instanceof Int32Array || input instanceof Uint32Array) &&
      input.length >= 6
    ) {
      return {
        nodeCount: (input[0] ?? 0) >>> 0,
        dirtyRectCount: (input[1] ?? 0) >>> 0,
        measureCalls: (input[2] ?? 0) >>> 0,
        measureCacheHits: (input[3] ?? 0) >>> 0,
        flattenedNodes: (input[4] ?? 0) >>> 0,
        layoutUs: (input[5] ?? 0) >>> 0,
      };
    }
    throw new RangeError(
      `TypedArray view too small for stats: got ${input.byteLength} bytes`,
    );
  }
  if (Array.isArray(input)) {
    return {
      nodeCount: Math.max(0, Math.trunc(input[0] ?? 0)),
      dirtyRectCount: Math.max(0, Math.trunc(input[1] ?? 0)),
      measureCalls: Math.max(0, Math.trunc(input[2] ?? 0)),
      measureCacheHits: Math.max(0, Math.trunc(input[3] ?? 0)),
      flattenedNodes: Math.max(0, Math.trunc(input[4] ?? 0)),
      layoutUs: Math.max(0, Math.trunc(input[5] ?? 0)),
    };
  }
  const obj = input as Record<string, unknown>;
  const num = (camel: string, snake: string): number => {
    const v = obj[camel] ?? obj[snake];
    return typeof v === 'number' && Number.isFinite(v) && v > 0 ? v : 0;
  };
  return {
    nodeCount: Math.trunc(num('nodeCount', 'node_count')),
    dirtyRectCount: Math.trunc(num('dirtyRectCount', 'dirty_rect_count')),
    measureCalls: Math.trunc(num('measureCalls', 'measure_calls')),
    measureCacheHits: Math.trunc(num('measureCacheHits', 'measure_cache_hits')),
    flattenedNodes: Math.trunc(num('flattenedNodes', 'flattened_nodes')),
    layoutUs: Math.trunc(num('layoutUs', 'layout_us')),
  };
}

export interface MasonV2StatsMetrics {
  readonly stats: MasonV2Stats;
  /** Ratio in `[0, 1]` of measure lookups satisfied by the quantized cache. */
  readonly measureCacheHitRate: number;
  /** Ratio in `[0, 1]` of total nodes flattened away (zero native view allocation). */
  readonly flatteningRatio: number;
  /** Ratio in `[0, 1]` of nodes whose rects changed in the latest frame. */
  readonly dirtyRatio: number;
  /** Layout pass duration in milliseconds. */
  readonly layoutMs: number;
}

/** Derive human- and telemetry-friendly ratios from a `MasonV2Stats` snapshot. */
export function computeMasonStatsMetrics(stats: MasonV2Stats): MasonV2StatsMetrics {
  const totalMeasureLookups = stats.measureCalls + stats.measureCacheHits;
  return {
    stats,
    measureCacheHitRate: totalMeasureLookups > 0 ? stats.measureCacheHits / totalMeasureLookups : 0,
    flatteningRatio: stats.nodeCount > 0 ? stats.flattenedNodes / stats.nodeCount : 0,
    dirtyRatio: stats.nodeCount > 0 ? stats.dirtyRectCount / stats.nodeCount : 0,
    layoutMs: stats.layoutUs / 1000,
  };
}

/* ============================================================================
 * View-Flattening Tree Helper
 * ============================================================================ */

export interface MasonV2FlatFrameUpdate {
  readonly nodeId: number;
  readonly flatParentId: number;
  readonly x: number;
  readonly y: number;
  readonly width: number;
  readonly height: number;
  readonly collapsed: boolean;
}

export interface MasonV2FlatReparentOp {
  readonly nodeId: number;
  readonly previousFlatParentId: number | null;
  readonly flatParentId: number;
}

export interface MasonV2FlatApplyResult {
  /** Native (non-flattened) nodes whose flat parent changed or which newly became materialized. */
  readonly reparented: readonly MasonV2FlatReparentOp[];
  /** Native (non-flattened) nodes whose frame should be applied relative to `flatParentId`. */
  readonly frameUpdates: readonly MasonV2FlatFrameUpdate[];
  /** Node IDs that transitioned from materialized native views to flattened layout-only nodes. */
  readonly newlyFlattened: readonly number[];
  /** All flattened node IDs seen in this batch (skipped from native view allocation). */
  readonly skippedFlattened: readonly number[];
}

/**
 * Stateful view-flattening tree tracker for hosts consuming incremental `ns_layout_rect_t` batches.
 *
 * Maintains the materialized native view hierarchy (`flatParentId -> child nodeIds`) separately
 * from layout-only flattened nodes so platform hosts (Android/iOS/Desktop/headless) never allocate
 * native views for pure layout containers and cleanly reparent children if a container dynamically
 * gains or loses paint/clip/interactive flags.
 */
export class MasonV2FlatteningTree {
  private readonly rects = new Map<number, MasonV2Rect>();
  private readonly flatParentByNode = new Map<number, number>();
  private readonly flatChildrenByParent = new Map<number, Set<number>>();

  get size(): number {
    return this.rects.size;
  }

  getRect(nodeId: number): MasonV2Rect | undefined {
    return this.rects.get(nodeId);
  }

  /** Returns all currently tracked rects (both materialized native nodes and flattened nodes). */
  getAllRects(): MasonV2Rect[] {
    return Array.from(this.rects.values());
  }

  /** Returns only non-flattened nodes that require a real native view. */
  getNativeNodes(): MasonV2Rect[] {
    const out: MasonV2Rect[] = [];
    for (const rect of this.rects.values()) {
      if (!isFlattenedRect(rect)) {
        out.push(rect);
      }
    }
    return out;
  }

  /** Returns only flattened layout-only nodes that do NOT require a native view. */
  getFlattenedNodes(): MasonV2Rect[] {
    const out: MasonV2Rect[] = [];
    for (const rect of this.rects.values()) {
      if (isFlattenedRect(rect)) {
        out.push(rect);
      }
    }
    return out;
  }

  /** Returns materialized native child IDs attached directly to `flatParentId`. */
  getFlatChildren(flatParentId: number): number[] {
    const set = this.flatChildrenByParent.get(flatParentId);
    return set ? Array.from(set) : [];
  }

  /**
   * Compute a node's window/root-space position `(x, y)` by walking up the flattened parent chain.
   * Returns `undefined` if `nodeId` is unknown.
   */
  getRootRelativePosition(nodeId: number): { readonly x: number; readonly y: number } | undefined {
    const start = this.rects.get(nodeId);
    if (!start) {
      return undefined;
    }
    let accX = start.flatX;
    let accY = start.flatY;
    let parentId = start.flatParentId;
    const visited = new Set<number>([nodeId]);
    while (parentId !== 0 && !visited.has(parentId)) {
      visited.add(parentId);
      const parent = this.rects.get(parentId);
      if (!parent) {
        break;
      }
      accX += parent.flatX;
      accY += parent.flatY;
      parentId = parent.flatParentId;
    }
    return { x: accX, y: accY };
  }

  /** Apply a decoded batch of dirty rects and return exact host reparent + frame mutations. */
  applyDirtyRects(dirtyRects: readonly MasonV2Rect[]): MasonV2FlatApplyResult {
    const reparented: MasonV2FlatReparentOp[] = [];
    const frameUpdates: MasonV2FlatFrameUpdate[] = [];
    const newlyFlattened: number[] = [];
    const skippedFlattened: number[] = [];

    for (const rect of dirtyRects) {
      const prevRect = this.rects.get(rect.nodeId);
      const wasMaterialized = prevRect !== undefined && !isFlattenedRect(prevRect);
      const nowFlattened = isFlattenedRect(rect);

      this.rects.set(rect.nodeId, rect);

      if (nowFlattened) {
        skippedFlattened.push(rect.nodeId);
        if (wasMaterialized) {
          this.detachFromFlatParent(rect.nodeId);
          newlyFlattened.push(rect.nodeId);
        }
        continue;
      }

      const prevParent = this.flatParentByNode.get(rect.nodeId) ?? null;
      if (!wasMaterialized || prevParent !== rect.flatParentId) {
        this.detachFromFlatParent(rect.nodeId);
        this.attachToFlatParent(rect.nodeId, rect.flatParentId);
        reparented.push({
          nodeId: rect.nodeId,
          previousFlatParentId: prevParent,
          flatParentId: rect.flatParentId,
        });
      }

      frameUpdates.push({
        nodeId: rect.nodeId,
        flatParentId: rect.flatParentId,
        x: rect.flatX,
        y: rect.flatY,
        width: rect.width,
        height: rect.height,
        collapsed: isCollapsedRect(rect),
      });
    }

    return {
      reparented,
      frameUpdates,
      newlyFlattened,
      skippedFlattened,
    };
  }

  /** Decode a raw `ns_layout_rect_t[]` buffer and apply it incrementally in one step. */
  applyDirtyRectBuffer(
    source: BinaryBufferSource,
    count?: number,
    byteOffset: number = 0,
  ): MasonV2FlatApplyResult {
    return this.applyDirtyRects(decodeDirtyRects(source, count, byteOffset));
  }

  /** Remove a destroyed node from the flattening tree tracker. */
  removeNode(nodeId: number): boolean {
    this.detachFromFlatParent(nodeId);
    const children = this.flatChildrenByParent.get(nodeId);
    if (children) {
      for (const childId of children) {
        if (this.flatParentByNode.get(childId) === nodeId) {
          this.flatParentByNode.delete(childId);
        }
      }
      this.flatChildrenByParent.delete(nodeId);
    }
    return this.rects.delete(nodeId);
  }

  clear(): void {
    this.rects.clear();
    this.flatParentByNode.clear();
    this.flatChildrenByParent.clear();
  }

  private attachToFlatParent(nodeId: number, flatParentId: number): void {
    this.flatParentByNode.set(nodeId, flatParentId);
    let children = this.flatChildrenByParent.get(flatParentId);
    if (!children) {
      children = new Set<number>();
      this.flatChildrenByParent.set(flatParentId, children);
    }
    children.add(nodeId);
  }

  private detachFromFlatParent(nodeId: number): void {
    const prevParent = this.flatParentByNode.get(nodeId);
    if (prevParent !== undefined) {
      const set = this.flatChildrenByParent.get(prevParent);
      if (set) {
        set.delete(nodeId);
        if (set.size === 0) {
          this.flatChildrenByParent.delete(prevParent);
        }
      }
      this.flatParentByNode.delete(nodeId);
    }
  }
}

/** Convenience factory creating a `MasonV2FlatteningTree` populated from an initial rect batch. */
export function buildFlattenedTree(rects: readonly MasonV2Rect[]): MasonV2FlatteningTree {
  const tree = new MasonV2FlatteningTree();
  tree.applyDirtyRects(rects);
  return tree;
}

/* ============================================================================
 * Visual Style Binary Decoder (`ns_visual_style_t`, 952 bytes, v2.1.0)
 * ============================================================================ */

function readShadowAt(view: DataView, base: number): MasonV2Shadow {
  return {
    offsetX: view.getFloat32(base, true),
    offsetY: view.getFloat32(base + 4, true),
    blur: view.getFloat32(base + 8, true),
    spread: view.getFloat32(base + 12, true),
    colorRgba: view.getUint32(base + 16, true),
    inset: view.getUint8(base + 20) !== 0,
  };
}

function readFilterOpAt(view: DataView, base: number): MasonV2FilterOp {
  return {
    kind: view.getUint8(base) as MasonV2FilterKind,
    value: view.getFloat32(base + 4, true),
    auxX: view.getFloat32(base + 8, true),
    auxY: view.getFloat32(base + 12, true),
    auxBlur: view.getFloat32(base + 16, true),
    colorRgba: view.getUint32(base + 20, true),
  };
}

function readBorderSpecAt(view: DataView, base: number): MasonV2BorderSpec {
  return {
    width: [
      view.getFloat32(base, true),
      view.getFloat32(base + 4, true),
      view.getFloat32(base + 8, true),
      view.getFloat32(base + 12, true),
    ],
    color: [
      view.getUint32(base + 16, true),
      view.getUint32(base + 20, true),
      view.getUint32(base + 24, true),
      view.getUint32(base + 28, true),
    ],
    radiusX: [
      view.getFloat32(base + 32, true),
      view.getFloat32(base + 36, true),
      view.getFloat32(base + 40, true),
      view.getFloat32(base + 44, true),
    ],
    radiusY: [
      view.getFloat32(base + 48, true),
      view.getFloat32(base + 52, true),
      view.getFloat32(base + 56, true),
      view.getFloat32(base + 60, true),
    ],
    style: [
      view.getUint8(base + 64) as MasonV2BorderStyle,
      view.getUint8(base + 65) as MasonV2BorderStyle,
      view.getUint8(base + 66) as MasonV2BorderStyle,
      view.getUint8(base + 67) as MasonV2BorderStyle,
    ],
    radiusIsPercent: [
      view.getUint8(base + 68) !== 0,
      view.getUint8(base + 69) !== 0,
      view.getUint8(base + 70) !== 0,
      view.getUint8(base + 71) !== 0,
    ],
  };
}

function readGradientAt(view: DataView, base: number): MasonV2Gradient {
  const stopCount = Math.min(view.getUint8(base + 3), MASON_V2_MAX_GRADIENT_STOPS);
  const stops: MasonV2GradientStop[] = [];
  for (let i = 0; i < stopCount; i++) {
    const sb = base + 20 + i * MASON_V2_GRADIENT_STOP_BYTES;
    stops.push({
      colorRgba: view.getUint32(sb, true),
      position: view.getFloat32(sb + 4, true),
      hasPosition: view.getUint8(sb + 8) !== 0,
      positionIsPx: view.getUint8(sb + 9) !== 0,
    });
  }
  return {
    kind: view.getUint8(base) as MasonV2GradientKind,
    repeating: view.getUint8(base + 1) !== 0,
    shape: view.getUint8(base + 2),
    angleDeg: view.getFloat32(base + 4, true),
    centerX: view.getFloat32(base + 8, true),
    centerY: view.getFloat32(base + 12, true),
    centerIsPct: [view.getUint8(base + 16) !== 0, view.getUint8(base + 17) !== 0],
    stops,
  };
}

function readClipPathAt(view: DataView, base: number): MasonV2ClipPath {
  const pointCount = Math.min(view.getUint8(base + 1), MASON_V2_MAX_CLIP_POINTS);
  const params: number[] = [];
  for (let i = 0; i < 8; i++) params.push(view.getFloat32(base + 4 + i * 4, true));
  const pointsX: number[] = [];
  const pointsY: number[] = [];
  for (let i = 0; i < pointCount; i++) {
    pointsX.push(view.getFloat32(base + 40 + i * 4, true));
    pointsY.push(view.getFloat32(base + 104 + i * 4, true));
  }
  return {
    kind: view.getUint8(base) as MasonV2ClipPathKind,
    params,
    paramsIsPct: view.getUint8(base + 3),
    roundRadius: view.getFloat32(base + 36, true),
    pointsX,
    pointsY,
    pointsIsPct: view.getUint8(base + 2) !== 0,
  };
}

function readTransformVisualAt(view: DataView, base: number): MasonV2TransformVisual {
  return {
    matrix: [
      view.getFloat32(base, true),
      view.getFloat32(base + 4, true),
      view.getFloat32(base + 8, true),
      view.getFloat32(base + 12, true),
      view.getFloat32(base + 16, true),
      view.getFloat32(base + 20, true),
    ],
    originX: view.getFloat32(base + 24, true),
    originY: view.getFloat32(base + 28, true),
    translatePctX: view.getFloat32(base + 32, true),
    translatePctY: view.getFloat32(base + 36, true),
    hasTransform: view.getUint8(base + 40) !== 0,
    originIsPct: [view.getUint8(base + 41) !== 0, view.getUint8(base + 42) !== 0],
  };
}

function readTextVisualAt(view: DataView, base: number): MasonV2TextVisual {
  const shadowCount = Math.min(view.getUint8(base + 52), MASON_V2_MAX_TEXT_SHADOWS);
  const textShadows: MasonV2Shadow[] = [];
  for (let i = 0; i < shadowCount; i++) {
    textShadows.push(readShadowAt(view, base + 56 + i * MASON_V2_SHADOW_BYTES));
  }
  return {
    color: view.getUint32(base, true),
    fontSize: view.getFloat32(base + 4, true),
    fontWeight: view.getUint16(base + 8, true),
    fontStyle: view.getUint8(base + 10) as MasonV2FontStyle,
    fontStretch: view.getUint8(base + 11),
    lineHeight: view.getFloat32(base + 12, true),
    letterSpacing: view.getFloat32(base + 16, true),
    wordSpacing: view.getFloat32(base + 20, true),
    decorationColor: view.getUint32(base + 24, true),
    decorationThickness: view.getFloat32(base + 28, true),
    textIndent: view.getFloat32(base + 32, true),
    caretColor: view.getUint32(base + 36, true),
    lineClamp: view.getUint16(base + 40, true),
    lineHeightIsPx: view.getUint8(base + 42) !== 0,
    textAlign: view.getUint8(base + 43) as MasonV2TextAlign,
    decorationLine: view.getUint8(base + 44),
    decorationStyle: view.getUint8(base + 45) as MasonV2TextDecoStyle,
    textTransform: view.getUint8(base + 46) as MasonV2TextTransform,
    textOverflow: view.getUint8(base + 47) as MasonV2TextOverflow,
    whiteSpace: view.getUint8(base + 48) as MasonV2WhiteSpace,
    textWrap: view.getUint8(base + 49) as MasonV2TextWrap,
    verticalAlign: view.getUint8(base + 50) as MasonV2VerticalAlign,
    fontVariantNumeric: view.getUint8(base + 51),
    textShadows,
  };
}

/**
 * Decode a 952-byte `ns_visual_style_t` binary struct emitted by `ns_mason_get_visual_style`.
 */
export function decodeVisualStyle(
  source: BinaryBufferSource,
  byteOffset: number = 0,
): MasonV2VisualStyle {
  const view = toDataView(source, byteOffset);
  if (view.byteLength < MASON_V2_VISUAL_STYLE_BYTES) {
    throw new RangeError(
      `Buffer too small for ns_visual_style_t: need ${MASON_V2_VISUAL_STYLE_BYTES} bytes, have ${view.byteLength}`,
    );
  }

  const gradientCount = Math.min(view.getUint8(37), MASON_V2_MAX_GRADIENT_LAYERS);
  const boxShadowCount = Math.min(view.getUint8(38), MASON_V2_MAX_BOX_SHADOWS);
  const filterCount = Math.min(view.getUint8(39), MASON_V2_MAX_FILTERS);
  const backdropFilterCount = Math.min(view.getUint8(40), MASON_V2_MAX_BACKDROP_FILTERS);

  const borderOffset = 44;
  const gradientsOffset = borderOffset + MASON_V2_BORDER_SPEC_BYTES;
  const boxShadowsOffset = gradientsOffset + MASON_V2_MAX_GRADIENT_LAYERS * MASON_V2_GRADIENT_BYTES;
  const filtersOffset = boxShadowsOffset + MASON_V2_MAX_BOX_SHADOWS * MASON_V2_SHADOW_BYTES;
  const backdropOffset = filtersOffset + MASON_V2_MAX_FILTERS * MASON_V2_FILTER_OP_BYTES;
  const clipPathOffset = backdropOffset + MASON_V2_MAX_BACKDROP_FILTERS * MASON_V2_FILTER_OP_BYTES;
  const transformOffset = clipPathOffset + MASON_V2_CLIP_PATH_BYTES;
  const textOffset = transformOffset + MASON_V2_TRANSFORM_VISUAL_BYTES;

  const gradients: MasonV2Gradient[] = [];
  for (let i = 0; i < gradientCount; i++) {
    gradients.push(readGradientAt(view, gradientsOffset + i * MASON_V2_GRADIENT_BYTES));
  }
  const boxShadows: MasonV2Shadow[] = [];
  for (let i = 0; i < boxShadowCount; i++) {
    boxShadows.push(readShadowAt(view, boxShadowsOffset + i * MASON_V2_SHADOW_BYTES));
  }
  const filters: MasonV2FilterOp[] = [];
  for (let i = 0; i < filterCount; i++) {
    filters.push(readFilterOpAt(view, filtersOffset + i * MASON_V2_FILTER_OP_BYTES));
  }
  const backdropFilters: MasonV2FilterOp[] = [];
  for (let i = 0; i < backdropFilterCount; i++) {
    backdropFilters.push(readFilterOpAt(view, backdropOffset + i * MASON_V2_FILTER_OP_BYTES));
  }

  return {
    visualFlags: view.getUint32(0, true),
    backgroundColor: view.getUint32(4, true),
    opacity: view.getFloat32(8, true),
    zIndex: view.getInt32(12, true),
    objectPosX: view.getFloat32(16, true),
    objectPosY: view.getFloat32(20, true),
    objectPosIsPct: [view.getUint8(24) !== 0, view.getUint8(25) !== 0],
    backgroundClip: view.getUint8(26) as MasonV2BgClip,
    backgroundSizeMode: view.getUint8(27) as MasonV2BgSize,
    visibility: view.getUint8(28) as MasonV2Visibility,
    objectFit: view.getUint8(29) as MasonV2ObjectFit,
    pointerEvents: view.getUint8(30) as MasonV2PointerEvents,
    cursor: view.getUint8(31) as MasonV2Cursor,
    mixBlendMode: view.getUint8(32) as MasonV2BlendMode,
    listStyleType: view.getUint8(33) as MasonV2ListStyleType,
    listStylePosition: view.getUint8(34) as MasonV2ListStylePos,
    direction: view.getUint8(35) as MasonV2Direction,
    writingMode: view.getUint8(36) as MasonV2WritingMode,
    border: readBorderSpecAt(view, borderOffset),
    gradients,
    boxShadows,
    filters,
    backdropFilters,
    clipPath: readClipPathAt(view, clipPathOffset),
    transform: readTransformVisualAt(view, transformOffset),
    text: readTextVisualAt(view, textOffset),
  };
}
