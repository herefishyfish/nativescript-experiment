import { collectSpecProps } from './sink-adapter.js';
import type {
  AnimationHandle,
  AnimationId,
  AnimationOutcome,
  AnimationSpec,
  TimelineEntry,
  TimelineHandle,
} from './types.js';

/** Minimal segregated host interface required to schedule timeline entries. */
export interface TimelineHost<TNode extends number = number> {
  animate(nodeId: TNode, spec: AnimationSpec): AnimationHandle<TNode>;
  /**
   * Optionally registers a synchronous settle listener for an active animation.
   * Returning `false` signals the animation has already settled synchronously.
   */
  onSettle?(id: AnimationId, callback: (outcome: AnimationOutcome) => void): boolean;
}

function estimateSequenceDelay(spec: AnimationSpec): number | null {
  if (spec.kind === 'spring') return null;
  const iterations = spec.iterations ?? 1;
  if (!Number.isFinite(iterations)) return null;
  return Math.max(0, spec.delayMs ?? 0) + Math.max(0, spec.durationMs) * iterations;
}

function withAddedDelay(spec: AnimationSpec, extraDelayMs: number): AnimationSpec {
  if (extraDelayMs <= 0) return spec;
  return { ...spec, delayMs: Math.max(0, spec.delayMs ?? 0) + extraDelayMs };
}

function hasOverlappingProps<TNode extends number>(
  entries: readonly TimelineEntry<TNode>[],
): boolean {
  const seen = new Set<string>();
  for (const entry of entries) {
    for (const prop of collectSpecProps(entry.spec)) {
      const key = `${entry.nodeId}:${prop}`;
      if (seen.has(key)) return true;
      seen.add(key);
    }
  }
  return false;
}

/** Runs entries concurrently via `host` and returns a unified `TimelineHandle`. */
export function createParallelTimeline<TNode extends number>(
  host: Pick<TimelineHost<TNode>, 'animate'>,
  entries: readonly TimelineEntry<TNode>[],
): TimelineHandle<TNode> {
  const handles = entries.map((entry) => host.animate(entry.nodeId, entry.spec));
  return {
    handles,
    finished: Promise.all(handles.map((h) => h.finished)),
    pause: () => {
      for (const h of handles) h.pause();
    },
    resume: () => {
      for (const h of handles) h.resume();
    },
    cancel: (opts) => {
      for (const h of handles) h.cancel(opts);
    },
    finish: () => {
      for (const h of handles) h.finish();
    },
  };
}

/** Runs entries sequentially, chaining synchronously on settle when durations are unknown or props overlap. */
export function createSequenceTimeline<TNode extends number>(
  host: TimelineHost<TNode>,
  entries: readonly TimelineEntry<TNode>[],
): TimelineHandle<TNode> {
  if (entries.length === 0) {
    return {
      handles: [],
      finished: Promise.resolve([]),
      pause: () => {},
      resume: () => {},
      cancel: () => {},
      finish: () => {},
    };
  }

  const allKnown = entries.every((e) => estimateSequenceDelay(e.spec) !== null);
  if (allKnown && !hasOverlappingProps(entries)) {
    let offsetMs = 0;
    const staggered: TimelineEntry<TNode>[] = [];
    for (const entry of entries) {
      staggered.push({
        nodeId: entry.nodeId,
        spec: withAddedDelay(entry.spec, offsetMs),
      });
      offsetMs += estimateSequenceDelay(entry.spec)!;
    }
    return createParallelTimeline(host, staggered);
  }

  const handles: AnimationHandle<TNode>[] = [];
  const outcomes: AnimationOutcome[] = [];
  let cancelled = false;
  let paused = false;
  let nextIndex = 0;
  let resolveAll!: (result: readonly AnimationOutcome[]) => void;
  const finished = new Promise<readonly AnimationOutcome[]>((resolve) => {
    resolveAll = resolve;
  });

  const advance = (outcome: AnimationOutcome): void => {
    outcomes.push(outcome);
    if (outcome === 'cancelled') cancelled = true;
    startNext();
  };

  const startNext = (): void => {
    if (cancelled) {
      while (outcomes.length < entries.length) {
        outcomes.push('cancelled');
      }
      resolveAll(outcomes);
      return;
    }
    if (nextIndex >= entries.length) {
      resolveAll(outcomes);
      return;
    }
    const entry = entries[nextIndex]!;
    nextIndex += 1;
    const h = host.animate(entry.nodeId, entry.spec);
    handles.push(h);
    if (paused) h.pause();

    if (host.onSettle?.(h.id, advance)) {
      return;
    }
    // Fall back to microtask chaining when already settled or host omits synchronous hooks.
    void h.finished.then(advance);
  };

  startNext();

  return {
    handles,
    finished,
    pause: () => {
      paused = true;
      for (const h of handles) h.pause();
    },
    resume: () => {
      paused = false;
      for (const h of handles) h.resume();
    },
    cancel: (opts) => {
      cancelled = true;
      for (const h of handles) h.cancel(opts);
    },
    finish: () => {
      for (const h of handles) h.finish();
    },
  };
}

/** Starts entries staggered by `stepMs` per index. */
export function createStaggerTimeline<TNode extends number>(
  host: Pick<TimelineHost<TNode>, 'animate'>,
  stepMs: number,
  entries: readonly TimelineEntry<TNode>[],
): TimelineHandle<TNode> {
  const step = Math.max(0, stepMs);
  return createParallelTimeline(
    host,
    entries.map((entry, idx) => ({
      nodeId: entry.nodeId,
      spec: withAddedDelay(entry.spec, idx * step),
    })),
  );
}
