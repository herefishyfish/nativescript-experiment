/**
 * Native 90Hz UI-thread Choreographer animation helpers for `@ns-experiment/demo-bluesky-react`.
 *
 * Binds one shared `@ns-experiment/widget-animations` `AnimationEngine` per `NsReactHostContext`,
 * submitting `"NSA1"` binary slabs over `host.kernel` (`0x67`..`0x69`) with zero per-frame JS work.
 */
import { useEffect, type DependencyList, type RefObject } from 'react';
import {
  useNsReactHost,
  type NsReactHostContext,
  type NsReactInstance,
} from '@ns-experiment/react';
import type { NodeId } from '@ns-experiment/kernel';
import {
  AnimationEngine,
  type AnimationHandle,
  type AnimationSpec,
} from '@ns-experiment/widget-animations';

const engineByHost = new WeakMap<NsReactHostContext, AnimationEngine<NodeId>>();

export function getHostAnimationEngine(
  host: NsReactHostContext | null,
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

/** Submit one native `"NSA1"` animation targeting a React element instance and flush immediately. */
export function animateInstance(
  host: NsReactHostContext | null,
  instance: NsReactInstance | null | undefined,
  spec: AnimationSpec,
): AnimationHandle<NodeId> | null {
  if (!host || !instance) return null;
  const engine = getHostAnimationEngine(host);
  if (!engine) return null;
  const handle = engine.animate(instance.id, spec);
  host.kernel.flush();
  return handle;
}

/** Submit multiple native `"NSA1"` animations in ONE single batched SAB flush. */
export function animateBatch(
  host: NsReactHostContext | null,
  entries: readonly {
    readonly instance: NsReactInstance | null | undefined;
    readonly spec: AnimationSpec;
  }[],
): AnimationHandle<NodeId>[] {
  if (!host || entries.length === 0) return [];
  const engine = getHostAnimationEngine(host);
  if (!engine) return [];
  const handles: AnimationHandle<NodeId>[] = [];
  for (let i = 0; i < entries.length; i++) {
    const entry = entries[i]!;
    if (!entry.instance) continue;
    handles.push(engine.animate(entry.instance.id, entry.spec));
  }
  if (handles.length > 0) {
    host.kernel.flush();
  }
  return handles;
}

/** Runs a native Choreographer entrance or state-change animation whenever `deps` change. */
export function useNodeAnimation(
  ref: RefObject<NsReactInstance | null>,
  specFactory: () => AnimationSpec | null,
  deps: DependencyList,
): void {
  const host = useNsReactHost();
  useEffect(() => {
    const inst = ref.current;
    if (!host || !inst) return;
    const spec = specFactory();
    if (!spec) return;
    const handle = animateInstance(host, inst, spec);
    return () => {
      handle?.cancel({ commit: true });
      host.kernel.flush();
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [host, ...deps]);
}

/** Runs an infinite alternating breathing pulse on native Choreographer while `active` is true. */
export function useNativePulse(
  ref: RefObject<NsReactInstance | null>,
  active: boolean,
  minOpacity = 0.45,
  maxOpacity = 1.0,
  durationMs = 700,
): void {
  const host = useNsReactHost();
  useEffect(() => {
    const inst = ref.current;
    if (!host || !inst || !active) return;
    const handle = animateInstance(host, inst, {
      kind: 'timing',
      durationMs,
      iterations: Number.POSITIVE_INFINITY,
      direction: 'alternate',
      curve: 'easeInOut',
      from: { opacity: maxOpacity, scaleX: 1, scaleY: 1 },
      to: { opacity: minOpacity, scaleX: 0.96, scaleY: 0.96 },
    });
    return () => {
      handle?.cancel({ commit: false });
      host.kernel.flush();
    };
  }, [host, ref, active, minOpacity, maxOpacity, durationMs]);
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
