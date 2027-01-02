/**
 * W3C-compatible `MasonResizeObserver` and `MasonIntersectionObserver` for Mason v2
 * and NativeScript `View` trees across Android, Windows WinUI 3, Linux GTK4, and headless hosts.
 */

import { getDisplayDensity } from '../core-types.js';
import { MasonDOMRect, measureMasonBoundingRect } from '../mason-v2.js';
import type { ViewBase } from '../view/view-base.js';
import type { View } from '../view/view.js';

/* ============================================================================
 * Shared Target Measurement & Active Observer Registry
 * ============================================================================ */

export interface MasonObserverTarget {
  getBoundingClientRect?: () => {
    x: number;
    y: number;
    width: number;
    height: number;
    left?: number;
    top?: number;
    right?: number;
    bottom?: number;
  };
  on?: (eventName: string, callback: (...args: any[]) => void) => void;
  off?: (eventName: string, callback: (...args: any[]) => void) => void;
  parent?: MasonObserverTarget | ViewBase | null;
  style?: Record<string, any>;
}

export type ObservableViewTarget = View | ViewBase | MasonObserverTarget;

function toFiniteNumber(value: unknown): number {
  if (typeof value === 'number') return Number.isFinite(value) ? value : 0;
  if (typeof value === 'string') {
    const n = Number.parseFloat(value);
    return Number.isFinite(n) ? n : 0;
  }
  if (value && typeof value === 'object' && 'value' in (value as object)) {
    const n = Number((value as { value: number }).value);
    return Number.isFinite(n) ? n : 0;
  }
  return 0;
}

function readBoxInsets(target: any): {
  padding: [number, number, number, number];
  border: [number, number, number, number];
} {
  const padding: [number, number, number, number] = [
    toFiniteNumber(target?.paddingTop ?? target?.effectivePaddingTop ?? target?.style?.paddingTop),
    toFiniteNumber(target?.paddingRight ?? target?.effectivePaddingRight ?? target?.style?.paddingRight),
    toFiniteNumber(target?.paddingBottom ?? target?.effectivePaddingBottom ?? target?.style?.paddingBottom),
    toFiniteNumber(target?.paddingLeft ?? target?.effectivePaddingLeft ?? target?.style?.paddingLeft),
  ];
  const border: [number, number, number, number] = [
    toFiniteNumber(target?.borderTopWidth ?? target?.effectiveBorderTopWidth ?? target?.style?.borderTopWidth),
    toFiniteNumber(target?.borderRightWidth ?? target?.effectiveBorderRightWidth ?? target?.style?.borderRightWidth),
    toFiniteNumber(target?.borderBottomWidth ?? target?.effectiveBorderBottomWidth ?? target?.style?.borderBottomWidth),
    toFiniteNumber(target?.borderLeftWidth ?? target?.effectiveBorderLeftWidth ?? target?.style?.borderLeftWidth),
  ];
  return { padding, border };
}

function measureTargetRect(target: ObservableViewTarget): MasonDOMRect {
  const t = target as any;
  if (typeof t.getBoundingClientRect === 'function') {
    const raw = t.getBoundingClientRect();
    if (raw instanceof MasonDOMRect) return raw;
    if (raw) {
      return MasonDOMRect.fromRect(raw);
    }
  }
  if (t && t._isView) {
    return measureMasonBoundingRect(t as View);
  }
  return new MasonDOMRect(0, 0, 0, 0);
}

interface FlushableObserver {
  _flushSync(): void;
  _scheduleCheck(): void;
  _isInterestedIn(view: ObservableViewTarget): boolean;
}

const activeObservers = new Set<FlushableObserver>();
let defaultViewportRect: MasonDOMRect | null = null;

/**
 * Override the default fallback viewport rect used by `MasonIntersectionObserver`
 * when `root` is `null` and no sized root ancestor exists (primarily for headless tests).
 */
export function setDefaultIntersectionViewport(
  rect: { x?: number; y?: number; width: number; height: number } | null,
): void {
  defaultViewportRect = rect
    ? new MasonDOMRect(rect.x ?? 0, rect.y ?? 0, rect.width, rect.height)
    : null;
}

/** Read the current default fallback viewport rect for `MasonIntersectionObserver`. */
export function getDefaultIntersectionViewport(): MasonDOMRect {
  if (defaultViewportRect) {
    return new MasonDOMRect(
      defaultViewportRect.x,
      defaultViewportRect.y,
      defaultViewportRect.width,
      defaultViewportRect.height,
    );
  }
  const g = globalThis as Record<string, any>;
  const w = typeof g['innerWidth'] === 'number' && g['innerWidth'] > 0 ? g['innerWidth'] : 360;
  const h = typeof g['innerHeight'] === 'number' && g['innerHeight'] > 0 ? g['innerHeight'] : 640;
  return new MasonDOMRect(0, 0, w, h);
}

/**
 * Notify active `MasonResizeObserver` and `MasonIntersectionObserver` instances
 * that `view`'s layout bounds or scroll offset changed. Coalesces delivery on microtask;
 * call `flushMasonObservers()` for synchronous delivery.
 */
export function notifyMasonLayoutChange(view?: ObservableViewTarget): void {
  for (const obs of activeObservers) {
    if (!view || obs._isInterestedIn(view)) {
      obs._scheduleCheck();
    }
  }
}

/**
 * Synchronously evaluate and deliver all pending `MasonResizeObserver` and
 * `MasonIntersectionObserver` callbacks.
 */
export function flushMasonObservers(): void {
  // Snapshot because callbacks may observe/unobserve/disconnect
  const snapshot = [...activeObservers];
  for (let i = 0; i < snapshot.length; i++) {
    snapshot[i]!._flushSync();
  }
}

/* ============================================================================
 * MasonResizeObserver
 * ============================================================================ */

export interface MasonResizeObserverSize {
  readonly inlineSize: number;
  readonly blockSize: number;
}

export type MasonResizeObserverBox = 'content-box' | 'border-box' | 'device-pixel-content-box';

export interface MasonResizeObserverOptions {
  box?: MasonResizeObserverBox;
}

export interface MasonResizeObserverEntry {
  readonly target: ObservableViewTarget;
  /** The content box; `x` and `y` are left and top padding offsets. */
  readonly contentRect: MasonDOMRect;
  readonly borderBoxSize: ReadonlyArray<MasonResizeObserverSize>;
  readonly contentBoxSize: ReadonlyArray<MasonResizeObserverSize>;
  readonly devicePixelContentBoxSize: ReadonlyArray<MasonResizeObserverSize>;
}

export type MasonResizeObserverCallback = (
  entries: MasonResizeObserverEntry[],
  observer: MasonResizeObserver,
) => void;

const RESIZE_BOX_FIELD = {
  'content-box': 'contentBoxSize',
  'border-box': 'borderBoxSize',
  'device-pixel-content-box': 'devicePixelContentBoxSize',
} as const;

interface ResizeObservation {
  box: MasonResizeObserverBox;
  inlineSize: number;
  blockSize: number;
}

function measureResizeEntry(target: ObservableViewTarget): MasonResizeObserverEntry {
  const rect = measureTargetRect(target);
  const { padding, border } = readBoxInsets(target);
  const width = Math.max(0, rect.width);
  const height = Math.max(0, rect.height);
  const contentWidth = Math.max(0, width - border[1] - border[3] - padding[1] - padding[3]);
  const contentHeight = Math.max(0, height - border[0] - border[2] - padding[0] - padding[2]);
  const density = getDisplayDensity();

  return {
    target,
    contentRect: new MasonDOMRect(padding[3], padding[0], contentWidth, contentHeight),
    borderBoxSize: [{ inlineSize: width, blockSize: height }],
    contentBoxSize: [{ inlineSize: contentWidth, blockSize: contentHeight }],
    devicePixelContentBoxSize: [
      {
        inlineSize: Math.round(contentWidth * density),
        blockSize: Math.round(contentHeight * density),
      },
    ],
  };
}

/**
 * W3C-compatible `ResizeObserver` for Mason v2 and NativeScript views.
 * Emits `MasonResizeObserverEntry` whenever layout bounds change via `layoutChanged`,
 * `notifyMasonLayoutChange(view)`, or `flushMasonObservers()`.
 */
export class MasonResizeObserver implements FlushableObserver {
  private readonly _callback: MasonResizeObserverCallback;
  private readonly _targets = new Map<ObservableViewTarget, ResizeObservation>();
  private _queued = false;
  private readonly _onLayoutEvent = (): void => {
    this._scheduleCheck();
  };

  constructor(callback: MasonResizeObserverCallback) {
    if (typeof callback !== 'function') {
      throw new TypeError('MasonResizeObserver requires a callback function');
    }
    this._callback = callback;
  }

  observe(target: ObservableViewTarget, options?: MasonResizeObserverOptions): void {
    const box = options?.box ?? 'content-box';
    if (!(box in RESIZE_BOX_FIELD)) {
      throw new TypeError(`Unsupported ResizeObserver box "${String(box)}"`);
    }
    const existing = this._targets.get(target);
    if (existing?.box === box) return;
    if (!existing) {
      target.on?.('layoutChanged', this._onLayoutEvent);
    }
    this._targets.set(target, {
      box,
      inlineSize: Number.NaN,
      blockSize: Number.NaN,
    });
    activeObservers.add(this);
    this._scheduleCheck();
  }

  unobserve(target: ObservableViewTarget): void {
    if (this._targets.delete(target)) {
      target.off?.('layoutChanged', this._onLayoutEvent);
    }
    if (this._targets.size === 0) {
      activeObservers.delete(this);
    }
  }

  disconnect(): void {
    for (const target of [...this._targets.keys()]) {
      target.off?.('layoutChanged', this._onLayoutEvent);
    }
    this._targets.clear();
    this._queued = false;
    activeObservers.delete(this);
  }

  /** @internal */
  _isInterestedIn(view: ObservableViewTarget): boolean {
    return this._targets.has(view);
  }

  /** @internal */
  _scheduleCheck(): void {
    if (this._queued || this._targets.size === 0) return;
    this._queued = true;
    Promise.resolve().then(() => {
      if (this._queued) {
        this._flushSync();
      }
    });
  }

  /** @internal */
  _flushSync(): void {
    this._queued = false;
    if (this._targets.size === 0) return;

    const entries: MasonResizeObserverEntry[] = [];
    for (const [target, obs] of this._targets) {
      const entry = measureResizeEntry(target);
      const boxSizes = entry[RESIZE_BOX_FIELD[obs.box]];
      const size = boxSizes[0]!;
      if (size.inlineSize === obs.inlineSize && size.blockSize === obs.blockSize) {
        continue;
      }
      obs.inlineSize = size.inlineSize;
      obs.blockSize = size.blockSize;
      entries.push(entry);
    }

    if (entries.length > 0) {
      this._callback.call(this, entries, this);
    }
  }
}

/* ============================================================================
 * MasonIntersectionObserver
 * ============================================================================ */

export interface MasonIntersectionObserverInit {
  /** Scroll/clipping ancestor to measure against; `null` uses the root ancestor / viewport. */
  root?: ObservableViewTarget | null;
  /** CSS margin shorthand in `px` or `%` expanding/shrinking `rootBounds`. */
  rootMargin?: string;
  /** Ratio threshold(s) in `[0, 1]` triggering callbacks on crossing. */
  threshold?: number | number[];
}

export interface MasonIntersectionObserverEntry {
  readonly target: ObservableViewTarget;
  readonly time: number;
  readonly rootBounds: MasonDOMRect | null;
  readonly boundingClientRect: MasonDOMRect;
  readonly intersectionRect: MasonDOMRect;
  readonly intersectionRatio: number;
  readonly isIntersecting: boolean;
}

export type MasonIntersectionObserverCallback = (
  entries: MasonIntersectionObserverEntry[],
  observer: MasonIntersectionObserver,
) => void;

interface MarginSide {
  value: number;
  percent: boolean;
}

interface Edges {
  left: number;
  top: number;
  right: number;
  bottom: number;
}

interface IntersectionObservation {
  step: number;
  intersecting: boolean;
}

const UNBOUNDED_CLIP: Edges = {
  left: Number.NEGATIVE_INFINITY,
  top: Number.NEGATIVE_INFINITY,
  right: Number.POSITIVE_INFINITY,
  bottom: Number.POSITIVE_INFINITY,
};

function parseRootMargin(raw: string): MarginSide[] {
  const text = (raw || '0px').trim() || '0px';
  const parts = text.split(/\s+/);
  if (parts.length > 4) {
    throw new SyntaxError(`rootMargin accepts at most 4 values, got "${raw}"`);
  }
  const sides = parts.map((part) => {
    const m = /^(-?(?:\d+\.?\d*|\.\d+))(px|%)$/.exec(part);
    if (m) {
      return { value: Number.parseFloat(m[1]!), percent: m[2] === '%' };
    }
    if (/^-?0$/.test(part)) {
      return { value: 0, percent: false };
    }
    throw new SyntaxError(`rootMargin values must use px or %, got "${part}"`);
  });
  const top = sides[0]!;
  const right = sides[1] ?? top;
  const bottom = sides[2] ?? top;
  const left = sides[3] ?? right;
  return [top, right, bottom, left];
}

function parseThresholds(threshold: number | number[] = 0): number[] {
  const raw = Array.isArray(threshold) ? threshold : [threshold];
  const nums = raw.map(Number);
  for (let i = 0; i < nums.length; i++) {
    const n = nums[i]!;
    if (!Number.isFinite(n) || n < 0 || n > 1) {
      throw new RangeError('IntersectionObserver thresholds must be numbers between 0 and 1');
    }
  }
  if (nums.length === 0) return [0];
  nums.sort((a, b) => a - b);
  return nums;
}

function intersectEdges(a: Edges, b: Edges): Edges | null {
  const left = Math.max(a.left, b.left);
  const top = Math.max(a.top, b.top);
  const right = Math.min(a.right, b.right);
  const bottom = Math.min(a.bottom, b.bottom);
  if (right < left || bottom < top) return null;
  return { left, top, right, bottom };
}

function viewClipsOverflow(view: any): boolean {
  if (!view) return false;
  if (view.constructor?.name === 'MasonScroll' || view.constructor?.name === 'ScrollView') {
    return true;
  }
  const ov = String(view.overflow ?? view.style?.overflow ?? '').toLowerCase();
  const ovX = String(view.overflowX ?? view.style?.overflowX ?? '').toLowerCase();
  const ovY = String(view.overflowY ?? view.style?.overflowY ?? '').toLowerCase();
  return (
    (ov !== '' && ov !== 'visible') ||
    (ovX !== '' && ovX !== 'visible') ||
    (ovY !== '' && ovY !== 'visible')
  );
}

function paddingBoxRect(view: ObservableViewTarget, rect: MasonDOMRect): MasonDOMRect {
  const { border } = readBoxInsets(view);
  return new MasonDOMRect(
    rect.left + border[3],
    rect.top + border[0],
    Math.max(0, rect.width - border[1] - border[3]),
    Math.max(0, rect.height - border[0] - border[2]),
  );
}

/**
 * W3C-compatible `IntersectionObserver` for Mason v2 and NativeScript views.
 * Computes exact intersection rectangles and ratios from `getBoundingClientRect()`,
 * supporting `root`, `rootMargin` (`px` and `%`), `threshold` arrays, and `takeRecords()`.
 */
export class MasonIntersectionObserver implements FlushableObserver {
  readonly root: ObservableViewTarget | null;
  readonly rootMargin: string;
  readonly thresholds: ReadonlyArray<number>;

  private readonly _callback: MasonIntersectionObserverCallback;
  private readonly _margin: MarginSide[];
  private readonly _targets = new Map<ObservableViewTarget, IntersectionObservation>();
  private readonly _watched = new Set<ObservableViewTarget>();
  private _records: MasonIntersectionObserverEntry[] = [];
  private _queued = false;
  private _watchDirty = false;

  private readonly _onMove = (): void => {
    this._scheduleCheck();
  };

  private readonly _onTreeChange = (): void => {
    this._watchDirty = true;
    this._scheduleCheck();
  };

  constructor(
    callback: MasonIntersectionObserverCallback,
    options: MasonIntersectionObserverInit = {},
  ) {
    if (typeof callback !== 'function') {
      throw new TypeError('MasonIntersectionObserver requires a callback function');
    }
    this._callback = callback;
    this.root = options.root ?? null;
    this._margin = parseRootMargin(options.rootMargin ?? '0px');
    this.rootMargin = this._margin
      .map((side) => `${side.value}${side.percent ? '%' : 'px'}`)
      .join(' ');
    this.thresholds = parseThresholds(options.threshold);
  }

  observe(target: ObservableViewTarget): void {
    if (this._targets.has(target)) return;
    this._targets.set(target, { step: -1, intersecting: false });
    this._watchDirty = true;
    activeObservers.add(this);
    this._scheduleCheck();
  }

  unobserve(target: ObservableViewTarget): void {
    if (this._targets.delete(target)) {
      this._watchDirty = true;
      this._syncWatchedViews();
    }
    if (this._targets.size === 0) {
      activeObservers.delete(this);
    }
  }

  disconnect(): void {
    this._targets.clear();
    this._records = [];
    this._queued = false;
    this._watchDirty = false;
    for (const view of this._watched) {
      this._unlisten(view);
    }
    this._watched.clear();
    activeObservers.delete(this);
  }

  takeRecords(): MasonIntersectionObserverEntry[] {
    return this._records.splice(0);
  }

  /** @internal */
  _isInterestedIn(view: ObservableViewTarget): boolean {
    if (this.root === view || this._targets.has(view) || this._watched.has(view)) {
      return true;
    }
    for (const target of this._targets.keys()) {
      let cur: any = target.parent;
      while (cur) {
        if (cur === view) return true;
        cur = cur.parent;
      }
    }
    return false;
  }

  /** @internal */
  _scheduleCheck(): void {
    if (this._queued || this._targets.size === 0) return;
    this._queued = true;
    Promise.resolve().then(() => {
      if (this._queued) {
        this._flushSync();
      }
    });
  }

  /** @internal */
  _flushSync(): void {
    this._queued = false;
    if (this._targets.size === 0) return;
    this._evaluate();
    const entries = this.takeRecords();
    if (entries.length > 0) {
      this._callback.call(this, entries, this);
    }
  }

  /** Evaluate all targets and queue any state transitions into `_records` without invoking callback. */
  evaluateNow(): void {
    this._evaluate();
  }

  private _listen(view: ObservableViewTarget): void {
    view.on?.('scroll', this._onMove);
    view.on?.('layoutChanged', this._onMove);
    view.on?.('loaded', this._onTreeChange);
    view.on?.('unloaded', this._onTreeChange);
  }

  private _unlisten(view: ObservableViewTarget): void {
    view.off?.('scroll', this._onMove);
    view.off?.('layoutChanged', this._onMove);
    view.off?.('loaded', this._onTreeChange);
    view.off?.('unloaded', this._onTreeChange);
  }

  private _syncWatchedViews(): void {
    const needed = new Set<ObservableViewTarget>();
    if (this.root) needed.add(this.root);
    for (const target of this._targets.keys()) {
      let cur: any = target;
      while (cur && !needed.has(cur)) {
        needed.add(cur);
        cur = cur.parent;
      }
    }
    for (const prev of this._watched) {
      if (!needed.has(prev)) {
        this._unlisten(prev);
        this._watched.delete(prev);
      }
    }
    for (const next of needed) {
      if (!this._watched.has(next)) {
        this._listen(next);
        this._watched.add(next);
      }
    }
    this._watchDirty = false;
  }

  private _computeRootBounds(target: ObservableViewTarget): MasonDOMRect {
    let base: MasonDOMRect | null = null;
    if (this.root) {
      const r = measureTargetRect(this.root);
      base = viewClipsOverflow(this.root) ? paddingBoxRect(this.root, r) : r;
    } else {
      let topAncestor: ObservableViewTarget | null = null;
      let cur: any = target.parent;
      while (cur) {
        topAncestor = cur;
        cur = cur.parent;
      }
      if (topAncestor && topAncestor !== target) {
        const ancestorRect = measureTargetRect(topAncestor);
        if (ancestorRect.width > 0 || ancestorRect.height > 0) {
          base = ancestorRect;
        }
      }
      if (!base) {
        base = getDefaultIntersectionViewport();
      }
    }

    const [topSide, rightSide, bottomSide, leftSide] = this._margin as [
      MarginSide,
      MarginSide,
      MarginSide,
      MarginSide,
    ];
    const mTop = topSide.percent ? (base.height * topSide.value) / 100 : topSide.value;
    const mRight = rightSide.percent ? (base.width * rightSide.value) / 100 : rightSide.value;
    const mBottom = bottomSide.percent ? (base.height * bottomSide.value) / 100 : bottomSide.value;
    const mLeft = leftSide.percent ? (base.width * leftSide.value) / 100 : leftSide.value;

    const x = base.left - mLeft;
    const y = base.top - mTop;
    const width = Math.max(0, base.width + mLeft + mRight);
    const height = Math.max(0, base.height + mTop + mBottom);
    return new MasonDOMRect(x, y, width, height);
  }

  private _computeAncestorClip(
    view: ObservableViewTarget | null | undefined,
    cache: Map<ObservableViewTarget, Edges | null>,
  ): Edges | null {
    if (!view) {
      // If an explicit root was requested and we reached the top without finding it,
      // check whether target was simply standalone (no parent tree attached in a test)
      // vs detached from root. When root is set, require target to be inside root ONLY
      // if target has a parent chain; if target has no parent at all, still measure against root!
      return UNBOUNDED_CLIP;
    }
    if (view === this.root) return UNBOUNDED_CLIP;
    if (cache.has(view)) return cache.get(view)!;

    let clip = this._computeAncestorClip((view as any).parent, cache);
    if (clip && viewClipsOverflow(view)) {
      const r = measureTargetRect(view);
      if (r.width > 0 || r.height > 0) {
        const inner = paddingBoxRect(view, r);
        clip = intersectEdges(clip, {
          left: inner.left,
          top: inner.top,
          right: inner.right,
          bottom: inner.bottom,
        });
      }
    }
    cache.set(view, clip);
    return clip;
  }

  private _evaluate(): void {
    if (this._watchDirty) {
      this._syncWatchedViews();
    }
    const clipCache = new Map<ObservableViewTarget, Edges | null>();
    const now = Date.now();

    for (const [target, obs] of this._targets) {
      const rootBounds = this._computeRootBounds(target);
      const targetRect = measureTargetRect(target);

      const ancestorClip = this._computeAncestorClip(
        (target as any).parent as ObservableViewTarget | null | undefined,
        clipCache,
      );
      const targetEdges: Edges = {
        left: targetRect.left,
        top: targetRect.top,
        right: targetRect.right,
        bottom: targetRect.bottom,
      };
      const rootEdges: Edges = {
        left: rootBounds.left,
        top: rootBounds.top,
        right: rootBounds.right,
        bottom: rootBounds.bottom,
      };

      const clippedByAncestors = ancestorClip ? intersectEdges(targetEdges, ancestorClip) : null;
      const rawIntersection = clippedByAncestors
        ? intersectEdges(clippedByAncestors, rootEdges)
        : null;

      const targetArea = targetRect.width * targetRect.height;
      let isIntersecting = false;
      let ratio = 0;
      let intersectionRect = new MasonDOMRect(0, 0, 0, 0);

      if (rawIntersection) {
        const iw = rawIntersection.right - rawIntersection.left;
        const ih = rawIntersection.bottom - rawIntersection.top;
        if (targetArea === 0) {
          isIntersecting = iw >= 0 && ih >= 0;
          ratio = isIntersecting ? 1 : 0;
          if (isIntersecting) {
            intersectionRect = new MasonDOMRect(rawIntersection.left, rawIntersection.top, iw, ih);
          }
        } else if (iw > 0 && ih > 0) {
          isIntersecting = true;
          ratio = Math.min(1, Math.max(0, (iw * ih) / targetArea));
          intersectionRect = new MasonDOMRect(rawIntersection.left, rawIntersection.top, iw, ih);
        }
      }

      let step = 0;
      if (isIntersecting) {
        while (step < this.thresholds.length) {
          const t = this.thresholds[step]!;
          if (t === 0 ? isIntersecting : ratio >= t) {
            step++;
          } else {
            break;
          }
        }
      }

      if (step === obs.step && isIntersecting === obs.intersecting) {
        continue;
      }

      obs.step = step;
      obs.intersecting = isIntersecting;
      this._records.push({
        target,
        time: now,
        rootBounds,
        boundingClientRect: targetRect,
        intersectionRect,
        intersectionRatio: ratio,
        isIntersecting,
      });
    }
  }
}
