/**
 * Native 90Hz UI-thread Choreographer animation helpers for `@ns-experiment/demo-podcast-vue`.
 *
 * Binds one shared `@ns-experiment/widget-animations` `AnimationEngine` per `NsVueHostContext`,
 * submitting `"NSA1"` binary slabs over `host.kernel` (`0x67`..`0x69`) with zero per-frame JS work.
 */
import { onUnmounted, watch, type Ref } from 'vue';
import type { NodeId } from '@ns-experiment/kernel';
import {
  useNsVueHost,
  type NsVueElement,
  type NsVueHostContext,
} from '@ns-experiment/vue';
import {
  AnimationEngine,
  type AnimationHandle,
  type AnimationSpec,
} from '@ns-experiment/widget-animations';

const engineByHost = new WeakMap<NsVueHostContext, AnimationEngine<NodeId>>();

export function getHostAnimationEngine(
  host: NsVueHostContext | null,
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

/** Submit one native `"NSA1"` animation targeting a Vue host element and flush immediately. */
export function animateElement(
  host: NsVueHostContext | null,
  el: NsVueElement | null | undefined,
  spec: AnimationSpec,
): AnimationHandle<NodeId> | null {
  if (!host || !el || el.destroyed) return null;
  const engine = getHostAnimationEngine(host);
  if (!engine) return null;
  const handle = engine.animate(el.id, spec);
  host.kernel.flush();
  return handle;
}

/** Submit multiple native `"NSA1"` animations in ONE single batched SAB flush. */
export function animateBatch(
  host: NsVueHostContext | null,
  entries: readonly {
    readonly el: NsVueElement | null | undefined;
    readonly spec: AnimationSpec;
  }[],
): AnimationHandle<NodeId>[] {
  if (!host || entries.length === 0) return [];
  const engine = getHostAnimationEngine(host);
  if (!engine) return [];
  const handles: AnimationHandle<NodeId>[] = [];
  for (let i = 0; i < entries.length; i++) {
    const entry = entries[i]!;
    if (!entry.el || entry.el.destroyed) continue;
    handles.push(engine.animate(entry.el.id, entry.spec));
  }
  if (handles.length > 0) {
    host.kernel.flush();
  }
  return handles;
}

/** Runs an infinite alternating breathing pulse on Android's UI thread while `active` is true. */
export function useNativePulse(
  elRef: Ref<NsVueElement | null>,
  active: Ref<boolean> | (() => boolean),
  options: { minOpacity?: number; maxOpacity?: number; durationMs?: number; minScale?: number } = {},
): void {
  const host = useNsVueHost();
  const minOpacity = options.minOpacity ?? 0.35;
  const maxOpacity = options.maxOpacity ?? 1.0;
  const durationMs = options.durationMs ?? 760;
  const minScale = options.minScale ?? 0.88;
  let activeHandle: AnimationHandle<NodeId> | null = null;

  const stop = (): void => {
    if (activeHandle) {
      activeHandle.cancel({ commit: false });
      activeHandle = null;
      host?.kernel.flush();
    }
  };

  watch(
    [elRef, typeof active === 'function' ? active : () => active.value],
    ([el, isOn]) => {
      stop();
      if (!host || !el || el.destroyed || !isOn) return;
      activeHandle = animateElement(host, el, {
        kind: 'timing',
        durationMs,
        iterations: Number.POSITIVE_INFINITY,
        direction: 'alternate',
        curve: 'easeInOut',
        from: { opacity: maxOpacity, scaleX: 1, scaleY: 1 },
        to: { opacity: minOpacity, scaleX: minScale, scaleY: minScale },
      });
    },
    { immediate: true, flush: 'post' },
  );

  onUnmounted(stop);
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
