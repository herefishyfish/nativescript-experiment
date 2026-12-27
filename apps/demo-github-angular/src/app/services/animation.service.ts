import { Injectable, inject, type ElementRef } from '@angular/core';
import { NS_HOST_CONTEXT, type NsAngularNode } from '@nativescript/angular';
import type { NodeId } from '@ns-experiment/kernel';
import {
  AnimationEngine,
  type AnimationHandle,
  type AnimationSpec,
} from '@ns-experiment/widget-animations';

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

export interface BatchAnimationEntry {
  readonly node: NsAngularNode | ElementRef<NsAngularNode> | null | undefined;
  readonly spec: AnimationSpec;
}

function unwrapNode(
  input: NsAngularNode | ElementRef<NsAngularNode> | null | undefined,
): NsAngularNode | null {
  if (!input) return null;
  if ('nativeElement' in input) {
    return input.nativeElement ?? null;
  }
  return input;
}

/**
 * 90Hz native Choreographer `"NSA1"` animation engine wired to `NsHostContext`.
 * Submits binary animation slabs directly over the SAB ring (`0x67`..`0x69`) so
 * every spring, staggered card waterfall, breathing skeleton, sheet, and particle
 * burst runs on Android's UI thread with zero per-frame JS overhead.
 */
@Injectable({ providedIn: 'root' })
export class GitHubAnimationService {
  private readonly host = inject(NS_HOST_CONTEXT, { optional: true });
  private engine: AnimationEngine<NodeId> | null = null;
  private unregisterLifecycle: (() => void) | null = null;

  private getEngine(): AnimationEngine<NodeId> | null {
    if (!this.host) return null;
    if (!this.engine) {
      this.engine = new AnimationEngine<NodeId>(this.host.kernel, { mode: 'native' });
      this.unregisterLifecycle = this.host.registerAnimationEventListener((animId, ev) => {
        this.engine?.handleNativeEvent(animId, ev);
      });
    }
    return this.engine;
  }

  animateNode(
    target: NsAngularNode | ElementRef<NsAngularNode> | null | undefined,
    spec: AnimationSpec,
  ): AnimationHandle<NodeId> | null {
    const node = unwrapNode(target);
    const engine = this.getEngine();
    if (!this.host || !engine || !node || node.destroyed || node.id === 0) return null;
    const handle = engine.animate(node.id, spec);
    this.host.kernel.flush();
    return handle;
  }

  animateBatch(entries: readonly BatchAnimationEntry[]): AnimationHandle<NodeId>[] {
    const engine = this.getEngine();
    if (!this.host || !engine || entries.length === 0) return [];
    const handles: AnimationHandle<NodeId>[] = [];
    for (const entry of entries) {
      const node = unwrapNode(entry.node);
      if (!node || node.destroyed || node.id === 0) continue;
      handles.push(engine.animate(node.id, entry.spec));
    }
    if (handles.length > 0) {
      this.host.kernel.flush();
    }
    return handles;
  }

  animateScreenEnter(
    target: NsAngularNode | ElementRef<NsAngularNode> | null | undefined,
  ): AnimationHandle<NodeId> | null {
    return this.animateNode(target, {
      ...SPRING_SCREEN,
      fill: 'forwards',
      from: { translateY: 16, opacity: 0.01 },
      to: { translateY: 0, opacity: 1 },
    });
  }

  staggerWaterfall(
    targets: readonly (NsAngularNode | ElementRef<NsAngularNode> | null | undefined)[],
    baseDelayMs = 20,
    stepMs = 40,
  ): AnimationHandle<NodeId>[] {
    return this.animateBatch(
      targets.map((node, i) => ({
        node,
        spec: {
          ...SPRING_SNAPPY,
          delayMs: baseDelayMs + i * stepMs,
          fill: 'both',
          from: { translateY: 20, scaleX: 0.97, scaleY: 0.97, opacity: 0 },
          to: { translateY: 0, scaleX: 1, scaleY: 1, opacity: 1 },
        },
      })),
    );
  }

  bounceTap(
    target: NsAngularNode | ElementRef<NsAngularNode> | null | undefined,
  ): AnimationHandle<NodeId> | null {
    return this.animateNode(target, {
      ...SPRING_BOUNCY,
      fill: 'forwards',
      from: { scaleX: 0.86, scaleY: 0.86 },
      to: { scaleX: 1, scaleY: 1 },
    });
  }

  popPill(
    target: NsAngularNode | ElementRef<NsAngularNode> | null | undefined,
  ): AnimationHandle<NodeId> | null {
    return this.animateNode(target, {
      ...SPRING_SNAPPY,
      fill: 'forwards',
      from: { scaleX: 0.78, scaleY: 0.82, opacity: 0.5 },
      to: { scaleX: 1, scaleY: 1, opacity: 1 },
    });
  }

  startPulse(
    target: NsAngularNode | ElementRef<NsAngularNode> | null | undefined,
    minOpacity = 0.35,
    maxOpacity = 0.92,
    durationMs = 760,
  ): AnimationHandle<NodeId> | null {
    return this.animateNode(target, {
      kind: 'timing',
      durationMs,
      iterations: Number.POSITIVE_INFINITY,
      direction: 'alternate',
      curve: 'easeInOut',
      from: { opacity: maxOpacity, scaleX: 1, scaleY: 1 },
      to: { opacity: minOpacity, scaleX: 0.985, scaleY: 0.985 },
    });
  }

  cancelHandles(handles: readonly (AnimationHandle<NodeId> | null | undefined)[], commit = false): void {
    let any = false;
    for (const h of handles) {
      if (h) {
        h.cancel({ commit });
        any = true;
      }
    }
    if (any) {
      this.host?.kernel.flush();
    }
  }

  dispose(): void {
    this.unregisterLifecycle?.();
    this.unregisterLifecycle = null;
    this.engine = null;
  }
}
