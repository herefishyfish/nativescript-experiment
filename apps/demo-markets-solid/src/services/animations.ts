/**
 * Native 90Hz UI-thread Choreographer animation helpers for `@ns-experiment/demo-markets-solid`.
 *
 * Binds one shared `@ns-experiment/widget-animations` `AnimationEngine` per `NsSolidHostContext`,
 * submitting `"NSA1"` binary slabs over `host.kernel` (`0x67`..`0x69`) with zero per-frame JS work.
 */
import type { NodeId } from '@ns-experiment/kernel';
import type { NsSolidHostContext, NsSolidNode } from '@ns-experiment/solid';
import {
  AnimationEngine,
  type AnimationHandle,
  type AnimationSpec,
} from '@ns-experiment/widget-animations';

const engineByHost = new WeakMap<NsSolidHostContext, AnimationEngine<NodeId>>();

export function getHostAnimationEngine(
  host: NsSolidHostContext | null,
): AnimationEngine<NodeId> | null {
  if (!host) return null;
  let engine = engineByHost.get(host);
  if (!engine) {
    engine = new AnimationEngine<NodeId>(host.kernel, { mode: 'native' });
    host.registerAnimationEventListener((animId, ev) => {
      engine!.handleNativeEvent(animId, ev);
    });
    engineByHost.set(host, engine);
  }
  return engine;
}

/** Submit one native `"NSA1"` animation targeting a Solid node and flush immediately. */
export function animateNode(
  host: NsSolidHostContext | null,
  node: NsSolidNode | null | undefined,
  spec: AnimationSpec,
): AnimationHandle<NodeId> | null {
  if (!host || !node || node.destroyed) return null;
  const engine = getHostAnimationEngine(host);
  if (!engine) return null;
  const handle = engine.animate(node.id, spec);
  host.kernel.flush();
  return handle;
}

/** Submit multiple native `"NSA1"` animations in ONE single batched SAB flush. */
export function animateBatch(
  host: NsSolidHostContext | null,
  entries: readonly {
    readonly node: NsSolidNode | null | undefined;
    readonly spec: AnimationSpec;
  }[],
): AnimationHandle<NodeId>[] {
  if (!host || entries.length === 0) return [];
  const engine = getHostAnimationEngine(host);
  if (!engine) return [];
  const handles: AnimationHandle<NodeId>[] = [];
  for (let i = 0; i < entries.length; i++) {
    const entry = entries[i]!;
    if (!entry.node || entry.node.destroyed) continue;
    handles.push(engine.animate(entry.node.id, entry.spec));
  }
  if (handles.length > 0) {
    host.kernel.flush();
  }
  return handles;
}

/** Starts a continuous 90Hz alternating pulse (e.g. live WebSocket beacon) on Android Choreographer. */
export function startPulseAnimation(
  host: NsSolidHostContext | null,
  node: NsSolidNode | null | undefined,
  durationMs = 850,
): AnimationHandle<NodeId> | null {
  return animateNode(host, node, {
    kind: 'timing',
    durationMs,
    iterations: Number.POSITIVE_INFINITY,
    direction: 'alternate',
    curve: 'easeInOut',
    from: { opacity: 1.0, scaleX: 1.15, scaleY: 1.15 },
    to: { opacity: 0.35, scaleX: 0.78, scaleY: 0.78 },
  });
}

/**
 * Queues a crisp 90Hz Choreographer scale/opacity tick pulse on ONLY the exact watchlist
 * price badge that updated (zero VDOM re-render, batched in the same SAB flush as the leaf text update).
 */
export function flashTickBadge(
  host: NsSolidHostContext | null,
  node: NsSolidNode | null | undefined,
): AnimationHandle<NodeId> | null {
  if (!host || !node || node.destroyed) return null;
  const engine = getHostAnimationEngine(host);
  if (!engine) return null;
  return engine.animate(node.id, {
    kind: 'keyframes',
    durationMs: 320,
    fill: 'forwards',
    keyframes: [
      { offset: 0, scaleX: 1.0, scaleY: 1.0, opacity: 0.78 },
      { offset: 0.32, scaleX: 1.08, scaleY: 1.08, opacity: 1.0 },
      { offset: 1, scaleX: 1.0, scaleY: 1.0, opacity: 1.0 },
    ],
  });
}

export const SPRING_SNAPPY = {
  kind: 'spring' as const,
  stiffness: 320,
  damping: 22,
  mass: 1,
};

export const SPRING_BOUNCY = {
  kind: 'spring' as const,
  stiffness: 280,
  damping: 14,
  mass: 1,
};

export const SPRING_SHEET = {
  kind: 'spring' as const,
  stiffness: 260,
  damping: 24,
  mass: 1,
};

export const SPRING_SCREEN = {
  kind: 'spring' as const,
  stiffness: 290,
  damping: 26,
  mass: 1,
};
