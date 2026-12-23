import { NODE_ID_NULL, type NodeId } from '@ns-experiment/kernel';

/* ============================================================================
 * Clickable State Synchronization
 * ============================================================================ */

/**
 * Tracks interactive `tap`/`click` listener transitions on a single kernel node,
 * queuing deltas into `pendingClickable` to be flushed after SAB ring drain.
 */
export function syncClickableState(
  nodeId: NodeId,
  isClickable: boolean,
  activeClickable: Set<NodeId>,
  pendingClickable: Map<NodeId, boolean>,
  destroyed = false,
): void {
  if (nodeId === NODE_ID_NULL || destroyed) return;
  const wasClickable = activeClickable.has(nodeId);
  if (isClickable !== wasClickable) {
    if (isClickable) {
      activeClickable.add(nodeId);
    } else {
      activeClickable.delete(nodeId);
    }
    pendingClickable.set(nodeId, isClickable);
  }
}

/**
 * Drains `pendingClickable` transitions and invokes `onNodeClickableChange` for
 * every node that is still alive in the host node table.
 */
export function flushClickableChanges(
  pendingClickable: Map<NodeId, boolean>,
  aliveNodes: ReadonlyMap<NodeId, unknown> | ((nodeId: NodeId) => boolean),
  onNodeClickableChange?: ((nodeId: NodeId, clickable: boolean) => void) | undefined,
): void {
  if (pendingClickable.size === 0) return;
  const entries = [...pendingClickable.entries()];
  pendingClickable.clear();
  if (!onNodeClickableChange) return;
  const isAlive = typeof aliveNodes === 'function' ? aliveNodes : (id: NodeId) => aliveNodes.has(id);
  for (const [nodeId, clickable] of entries) {
    if (isAlive(nodeId)) {
      onNodeClickableChange(nodeId, clickable);
    }
  }
}

/* ============================================================================
 * Tree Anchor Resolution
 * ============================================================================ */

export interface AnchorCandidateLike {
  readonly id: NodeId;
  readonly destroyed?: boolean | undefined;
}

/**
 * Finds the next materialized, non-destroyed sibling `NodeId` at or after `startIdx`
 * for `insertBefore()` calls when virtual/comment/unmaterialized text nodes sit between elements.
 */
export function findNextRealAnchorId(
  children: readonly AnchorCandidateLike[],
  startIdx: number,
): NodeId {
  const start = Math.max(0, startIdx);
  for (let i = start; i < children.length; i++) {
    const candidate = children[i];
    if (candidate && candidate.id !== NODE_ID_NULL && !candidate.destroyed) {
      return candidate.id;
    }
  }
  return NODE_ID_NULL;
}

/* ============================================================================
 * Unified Native Form Control Event Value Extractors
 * ============================================================================ */

export interface NativeValueEventLike {
  readonly value?: unknown;
  readonly text?: unknown;
  readonly checked?: unknown;
  readonly target?: { readonly value?: unknown; readonly checked?: unknown } | null | undefined;
}

/**
 * Extracts a string value from a native control event or raw primitive without
 * ever coercing `null` / `undefined` into `"null"` or `"undefined"`.
 */
export function extractTextValue(event: unknown): string {
  if (event === null || event === undefined) return '';
  if (typeof event === 'string') return event;
  if (typeof event === 'number' || typeof event === 'boolean') return String(event);
  if (typeof event === 'object') {
    const ev = event as NativeValueEventLike;
    const raw = ev.value ?? ev.text ?? ev.target?.value;
    return raw === null || raw === undefined ? '' : String(raw);
  }
  return '';
}

/**
 * Extracts a boolean value from a native switch/checkbox event or raw primitive.
 */
export function extractBooleanValue(event: unknown): boolean {
  if (event === null || event === undefined) return false;
  if (typeof event === 'boolean') return event;
  if (typeof event === 'number') return event !== 0 && !Number.isNaN(event);
  if (typeof event === 'string') {
    const s = event.trim().toLowerCase();
    return s === 'true' || s === '1';
  }
  if (typeof event === 'object') {
    const ev = event as NativeValueEventLike;
    const raw = ev.value ?? ev.checked ?? ev.target?.checked ?? ev.target?.value;
    if (raw === null || raw === undefined) return false;
    if (typeof raw === 'boolean') return raw;
    if (typeof raw === 'number') return raw !== 0 && !Number.isNaN(raw);
    if (typeof raw === 'string') {
      const s = raw.trim().toLowerCase();
      return s === 'true' || s === '1';
    }
    return Boolean(raw);
  }
  return false;
}

/**
 * Extracts a finite numeric value from a native slider/number event or raw primitive.
 * Returns `null` for `null`, `undefined`, empty strings, `NaN`, and non-finite values.
 */
export function extractNumberValue(event: unknown): number | null {
  if (event === null || event === undefined) return null;
  if (typeof event === 'number') return Number.isFinite(event) ? event : null;
  if (typeof event === 'string') {
    const s = event.trim();
    if (!s) return null;
    const n = Number(s);
    return Number.isFinite(n) ? n : null;
  }
  if (typeof event === 'object') {
    const ev = event as NativeValueEventLike;
    const raw = ev.value ?? ev.target?.value;
    if (raw === null || raw === undefined) return null;
    if (typeof raw === 'number') return Number.isFinite(raw) ? raw : null;
    if (typeof raw === 'string') {
      const s = raw.trim();
      if (!s) return null;
      const n = Number(s);
      return Number.isFinite(n) ? n : null;
    }
    const n = Number(raw);
    return Number.isFinite(n) ? n : null;
  }
  return null;
}

/**
 * Parses a raw string payload emitted by `NsUiEventListener.onNodeValueEvent`
 * according to the canonical NativeScript control event name.
 */
export function parseNativeNodeValue(eventName: string, rawValue: string): string | number | boolean {
  if (eventName === 'checkedChange') {
    return rawValue === 'true' || rawValue === '1';
  }
  if (eventName === 'valueChange') {
    return Number(rawValue);
  }
  return rawValue;
}
