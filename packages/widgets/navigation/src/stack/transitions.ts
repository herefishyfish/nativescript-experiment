import type { NodeId } from '@ns-experiment/kernel';
import {
  AnimationEngine,
  type AnimationEngineMode,
  type AnimationHandle,
  type AnimationOutcome,
  type AnimationSpec,
} from '@ns-experiment/widget-animations';
import type {
  MutableStackEntry,
  NavHostAdapter,
  NavStackAnimationOptions,
  NavTransitionDirection,
  NavTransitionType,
  StackTransitionHandle,
  StackTransitionOptions,
} from './types.js';

/** Canonical screen-transition spring matching 90Hz native Choreographer feel. */
export const SPRING_SCREEN = Object.freeze({
  kind: 'spring' as const,
  stiffness: 290,
  damping: 26,
  mass: 1,
});

export const SPRING_SHEET = Object.freeze({
  kind: 'spring' as const,
  stiffness: 260,
  damping: 24,
  mass: 1,
});

/** Material 3 Emphasized Decelerate curve: `cubic-bezier(0.05, 0.7, 0.1, 1.0)`. */
export const M3_EMPHASIZED_DECELERATE = Object.freeze({
  kind: 'cubicBezier' as const,
  x1: 0.05,
  y1: 0.7,
  x2: 0.1,
  y2: 1.0,
});

/** Material 3 Emphasized Accelerate curve: `cubic-bezier(0.3, 0.0, 0.8, 0.15)`. */
export const M3_EMPHASIZED_ACCELERATE = Object.freeze({
  kind: 'cubicBezier' as const,
  x1: 0.3,
  y1: 0.0,
  x2: 0.8,
  y2: 0.15,
});

export const DEFAULT_STACK_VIEWPORT = Object.freeze({
  width: 393,
  height: 800,
});

export const DEFAULT_SLIDE_PARALLAX = 0.28;
export const DEFAULT_SLIDE_BG_OPACITY = 0.86;
export const DEFAULT_FADE_DURATION_MS = 220;

/** Maps a `NavTransitionType` to its numeric host/predictive-back transition code. */
export function transitionToWireCode(transition: NavTransitionType): number {
  switch (transition) {
    case 'none':
      return 0;
    case 'slide':
      return 1;
    case 'modal':
      return 2;
    case 'fade':
    case 'fade-through':
      return 3;
    case 'shared-axis-x':
      return 4;
    case 'shared-axis-z':
      return 5;
    default: {
      const _exhaustive: never = transition;
      return _exhaustive;
    }
  }
}

const hostEngineCache = new WeakMap<NavHostAdapter, AnimationEngine<NodeId>>();

/**
 * Returns a shared native-mode `AnimationEngine<NodeId>` bound to a host's
 * `kernel` and `registerAnimationEventListener`, cached per host instance.
 */
export function getStackAnimationEngine(host: NavHostAdapter): AnimationEngine<NodeId> {
  let engine = hostEngineCache.get(host);
  if (!engine) {
    engine = new AnimationEngine<NodeId>(host.kernel, { mode: 'native' });
    host.registerAnimationEventListener((animId, event) => {
      engine!.handleNativeEvent(animId, event);
    });
    hostEngineCache.set(host, engine);
  }
  return engine;
}

export function isHeadlessHost(host: NavHostAdapter): boolean {
  return !host.isNativeNapiBackend && host.androidRuntime == null;
}

export function shouldTransitionCompleteImmediately(
  animation: NavStackAnimationOptions | undefined,
  transition: NavTransitionType,
): boolean {
  if (transition === 'none') return true;
  if (!animation) return false;
  if (animation.immediate !== undefined) return animation.immediate;
  if (animation.engine) return false;
  if (animation.host) return isHeadlessHost(animation.host);
  return true;
}

export function resolveStackAnimationEngine(
  animation: NavStackAnimationOptions | undefined,
): AnimationEngine<NodeId> | null {
  if (!animation) return null;
  if (animation.engine) return animation.engine;
  if (animation.host) return getStackAnimationEngine(animation.host);
  return null;
}

export function resolveStackViewport(
  animation: NavStackAnimationOptions | undefined,
): Readonly<{ width: number; height: number }> {
  if (!animation) return DEFAULT_STACK_VIEWPORT;
  if (typeof animation.viewport === 'function') return animation.viewport();
  if (animation.viewport) return animation.viewport;
  if (animation.host) return animation.host.viewport;
  return DEFAULT_STACK_VIEWPORT;
}

export function syncHostPredictiveBack<TParams>(
  animation: NavStackAnimationOptions | undefined,
  items: readonly MutableStackEntry<TParams>[],
  minDepth: number,
): void {
  const host = animation?.host;
  if (!host?.setPredictiveBackNodes) return;

  const nonExiting: MutableStackEntry<TParams>[] = [];
  for (let i = 0; i < items.length; i += 1) {
    const item = items[i]!;
    if (item.state !== 'exiting') nonExiting.push(item);
  }

  if (nonExiting.length > minDepth && nonExiting.length >= 1) {
    const top = nonExiting[nonExiting.length - 1]!;
    const below = nonExiting.length >= 2 ? nonExiting[nonExiting.length - 2]! : null;
    host.setPredictiveBackNodes(
      top.nodeId ?? 0,
      below?.nodeId ?? 0,
      transitionToWireCode(top.transition),
    );
  } else {
    host.setPredictiveBackNodes(0, 0, 0);
  }
}

function buildTransitionSpecs(
  transition: NavTransitionType,
  direction: NavTransitionDirection,
  width: number,
  height: number,
  parallaxFactor: number,
  backgroundOpacity: number,
  fadeDurationMs: number,
  mode: AnimationEngineMode | undefined,
): { primary: AnimationSpec | null; secondary: AnimationSpec | null } {
  const modeProp = mode !== undefined ? { mode } : {};
  const parallaxOffset = -width * parallaxFactor;

  switch (transition) {
    case 'none':
      return { primary: null, secondary: null };

    case 'shared-axis-x':
      if (direction === 'push') {
        return {
          primary: {
            kind: 'timing',
            durationMs: 300,
            curve: M3_EMPHASIZED_DECELERATE,
            ...modeProp,
            from: { translateX: 48, opacity: 0, scaleX: 0.96, scaleY: 0.96 },
            to: { translateX: 0, opacity: 1, scaleX: 1, scaleY: 1 },
          },
          secondary: {
            kind: 'timing',
            durationMs: 300,
            curve: M3_EMPHASIZED_DECELERATE,
            ...modeProp,
            from: { translateX: 0, opacity: 1 },
            to: { translateX: -24, opacity: 0.85 },
          },
        };
      }
      return {
        primary: {
          kind: 'timing',
          durationMs: 260,
          curve: M3_EMPHASIZED_ACCELERATE,
          ...modeProp,
          from: { translateX: 0, opacity: 1, scaleX: 1, scaleY: 1 },
          to: { translateX: 48, opacity: 0, scaleX: 0.95, scaleY: 0.95 },
        },
        secondary: {
          kind: 'timing',
          durationMs: 280,
          curve: M3_EMPHASIZED_DECELERATE,
          ...modeProp,
          from: { translateX: -24, opacity: 0.85 },
          to: { translateX: 0, opacity: 1 },
        },
      };

    case 'slide':
      if (direction === 'push') {
        return {
          primary: {
            ...SPRING_SCREEN,
            ...modeProp,
            from: { translateX: width },
            to: { translateX: 0 },
          },
          secondary: {
            ...SPRING_SCREEN,
            ...modeProp,
            from: { translateX: 0, opacity: 1 },
            to: { translateX: parallaxOffset, opacity: backgroundOpacity },
          },
        };
      }
      return {
        primary: {
          ...SPRING_SCREEN,
          ...modeProp,
          from: { translateX: 0 },
          to: { translateX: width },
        },
        secondary: {
          ...SPRING_SCREEN,
          ...modeProp,
          from: { translateX: parallaxOffset, opacity: backgroundOpacity },
          to: { translateX: 0, opacity: 1 },
        },
      };

    case 'modal':
      if (direction === 'push') {
        return {
          primary: {
            ...SPRING_SHEET,
            ...modeProp,
            from: { translateY: height },
            to: { translateY: 0 },
          },
          secondary: {
            ...SPRING_SHEET,
            ...modeProp,
            from: { scaleX: 1, scaleY: 1, opacity: 1 },
            to: { scaleX: 0.94, scaleY: 0.94, opacity: 0.78 },
          },
        };
      }
      return {
        primary: {
          ...SPRING_SHEET,
          ...modeProp,
          from: { translateY: 0 },
          to: { translateY: height },
        },
        secondary: {
          ...SPRING_SHEET,
          ...modeProp,
          from: { scaleX: 0.94, scaleY: 0.94, opacity: 0.78 },
          to: { scaleX: 1, scaleY: 1, opacity: 1 },
        },
      };

    case 'fade-through':
      if (direction === 'push') {
        return {
          primary: {
            kind: 'timing',
            durationMs: fadeDurationMs,
            curve: M3_EMPHASIZED_DECELERATE,
            ...modeProp,
            from: { opacity: 0, scaleX: 0.92, scaleY: 0.92 },
            to: { opacity: 1, scaleX: 1, scaleY: 1 },
          },
          secondary: {
            kind: 'timing',
            durationMs: Math.max(120, Math.round(fadeDurationMs * 0.8)),
            curve: M3_EMPHASIZED_ACCELERATE,
            ...modeProp,
            from: { opacity: 1 },
            to: { opacity: 0 },
          },
        };
      }
      return {
        primary: {
          kind: 'timing',
          durationMs: fadeDurationMs,
          curve: M3_EMPHASIZED_ACCELERATE,
          ...modeProp,
          from: { opacity: 1, scaleX: 1, scaleY: 1 },
          to: { opacity: 0, scaleX: 0.92, scaleY: 0.92 },
        },
        secondary: {
          kind: 'timing',
          durationMs: fadeDurationMs,
          curve: M3_EMPHASIZED_DECELERATE,
          ...modeProp,
          from: { opacity: 0 },
          to: { opacity: 1 },
        },
      };

    case 'fade':
      if (direction === 'push') {
        return {
          primary: {
            kind: 'timing',
            durationMs: fadeDurationMs,
            curve: 'easeOut',
            ...modeProp,
            from: { opacity: 0 },
            to: { opacity: 1 },
          },
          secondary: null,
        };
      }
      return {
        primary: {
          kind: 'timing',
          durationMs: fadeDurationMs,
          curve: 'easeIn',
          ...modeProp,
          from: { opacity: 1 },
          to: { opacity: 0 },
        },
        secondary: null,
      };

    case 'shared-axis-z':
      if (direction === 'push') {
        return {
          primary: {
            kind: 'timing',
            durationMs: 300,
            curve: M3_EMPHASIZED_DECELERATE,
            ...modeProp,
            from: { scaleX: 0.86, scaleY: 0.86, opacity: 0 },
            to: { scaleX: 1, scaleY: 1, opacity: 1 },
          },
          secondary: {
            kind: 'timing',
            durationMs: 300,
            curve: M3_EMPHASIZED_DECELERATE,
            ...modeProp,
            from: { scaleX: 1, scaleY: 1, opacity: 1 },
            to: { scaleX: 1.08, scaleY: 1.08, opacity: 0 },
          },
        };
      }
      return {
        primary: {
          kind: 'timing',
          durationMs: 260,
          curve: M3_EMPHASIZED_ACCELERATE,
          ...modeProp,
          from: { scaleX: 1, scaleY: 1, opacity: 1 },
          to: { scaleX: 0.86, scaleY: 0.86, opacity: 0 },
        },
        secondary: {
          kind: 'timing',
          durationMs: 280,
          curve: M3_EMPHASIZED_DECELERATE,
          ...modeProp,
          from: { scaleX: 1.08, scaleY: 1.08, opacity: 0 },
          to: { scaleX: 1, scaleY: 1, opacity: 1 },
        },
      };

    default: {
      const _exhaustive: never = transition;
      return _exhaustive;
    }
  }
}

/**
 * Runs a coordinated push/pop transition using `@ns-experiment/widget-animations`
 * `AnimationEngine` (`mode: 'native'` `"NSA1"` slabs).
 *
 * Falls back cleanly to immediate completion when `transition === 'none'`,
 * `immediate === true`, `engine` is omitted, or `primaryNodeId` is `null`.
 */
export function animateStackTransition(options: StackTransitionOptions): StackTransitionHandle {
  const {
    transition,
    direction,
    primaryNodeId,
    secondaryNodeId = null,
    engine = null,
    flush,
    immediate = false,
    fallbackTimeoutMs = 0,
    mode,
    onComplete,
  } = options;

  const viewport = options.viewport ?? DEFAULT_STACK_VIEWPORT;
  const width = viewport.width > 0 ? viewport.width : DEFAULT_STACK_VIEWPORT.width;
  const height = viewport.height > 0 ? viewport.height : DEFAULT_STACK_VIEWPORT.height;
  const parallaxFactor = options.parallaxFactor ?? DEFAULT_SLIDE_PARALLAX;
  const backgroundOpacity = options.backgroundOpacity ?? DEFAULT_SLIDE_BG_OPACITY;
  const fadeDurationMs = options.fadeDurationMs ?? DEFAULT_FADE_DURATION_MS;

  if (transition === 'none' || immediate || !engine || primaryNodeId === null) {
    onComplete?.('finished');
    return {
      transition,
      direction,
      handles: Object.freeze([]),
      finished: Promise.resolve('finished'),
      settled: true,
      cancel(): void {},
      finish(): void {},
    };
  }

  const specs = buildTransitionSpecs(
    transition,
    direction,
    width,
    height,
    parallaxFactor,
    backgroundOpacity,
    fadeDurationMs,
    mode,
  );

  if (!specs.primary) {
    onComplete?.('finished');
    return {
      transition,
      direction,
      handles: Object.freeze([]),
      finished: Promise.resolve('finished'),
      settled: true,
      cancel(): void {},
      finish(): void {},
    };
  }

  const handles: AnimationHandle<NodeId>[] = [];
  handles.push(engine.animate(primaryNodeId, specs.primary));
  if (secondaryNodeId !== null && secondaryNodeId !== primaryNodeId && specs.secondary) {
    handles.push(engine.animate(secondaryNodeId, specs.secondary));
  }
  flush?.();

  let settled = false;
  let timer: ReturnType<typeof setTimeout> | null = null;
  let resolveFinished!: (outcome: AnimationOutcome) => void;
  const finished = new Promise<AnimationOutcome>((resolve) => {
    resolveFinished = resolve;
  });

  const settle = (outcome: AnimationOutcome): void => {
    if (settled) return;
    settled = true;
    if (timer !== null) {
      clearTimeout(timer);
      timer = null;
    }
    resolveFinished(outcome);
    onComplete?.(outcome);
  };

  void Promise.all(handles.map((h) => h.finished)).then((outcomes) => {
    const finalOutcome: AnimationOutcome = outcomes.includes('cancelled')
      ? 'cancelled'
      : 'finished';
    settle(finalOutcome);
  });

  if (fallbackTimeoutMs > 0) {
    timer = setTimeout(() => {
      if (settled) return;
      for (const h of handles) {
        h.finish();
      }
      flush?.();
      settle('finished');
    }, fallbackTimeoutMs);
  }

  const frozenHandles = Object.freeze(handles);

  return {
    transition,
    direction,
    handles: frozenHandles,
    finished,
    get settled(): boolean {
      return settled;
    },
    cancel(commit = true): void {
      if (settled) return;
      for (const h of frozenHandles) {
        h.cancel({ commit });
      }
      flush?.();
      settle('cancelled');
    },
    finish(): void {
      if (settled) return;
      for (const h of frozenHandles) {
        h.finish();
      }
      flush?.();
      settle('finished');
    },
  };
}
