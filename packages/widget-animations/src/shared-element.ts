import { createParallelTimeline } from './timeline.js';
import type {
  AnimatableValues,
  AnimationHandle,
  AnimationSpec,
  FlipRect,
  FlipTransform,
  SharedElementOptions,
  SharedElementPair,
  TimelineEntry,
  TimelineHandle,
} from './types.js';

/** Minimal segregated interface required to drive FLIP shared-element animations. */
export interface SharedElementAnimator<TNode extends number = number> {
  animate(nodeId: TNode, spec: AnimationSpec): AnimationHandle<TNode>;
}

/** Computes the inverse FLIP transform mapping `toRect` visually onto `fromRect`. */
export function computeFlipTransform(
  fromRect: FlipRect,
  toRect: FlipRect,
): FlipTransform {
  const translateX = fromRect.x - toRect.x;
  const translateY = fromRect.y - toRect.y;
  const scaleX =
    Number.isFinite(fromRect.width) &&
    Number.isFinite(toRect.width) &&
    fromRect.width > 0 &&
    toRect.width > 0
      ? fromRect.width / toRect.width
      : 1;
  const scaleY =
    Number.isFinite(fromRect.height) &&
    Number.isFinite(toRect.height) &&
    fromRect.height > 0 &&
    toRect.height > 0
      ? fromRect.height / toRect.height
      : 1;
  return { translateX, translateY, scaleX, scaleY };
}

/** Drives smooth FLIP shared-element transitions from `fromRect` to identity at `toRect`. */
export function animateSharedElements<TNode extends number>(
  animator: SharedElementAnimator<TNode>,
  pairs: readonly SharedElementPair<TNode>[],
  options: SharedElementOptions = {},
): TimelineHandle<TNode> {
  const entries: TimelineEntry<TNode>[] = pairs.map((pair) => {
    const flip = computeFlipTransform(pair.fromRect, pair.toRect);
    const from: AnimatableValues = {
      translateX: flip.translateX,
      translateY: flip.translateY,
      scaleX: flip.scaleX,
      scaleY: flip.scaleY,
    };
    const to: AnimatableValues = {
      translateX: 0,
      translateY: 0,
      scaleX: 1,
      scaleY: 1,
    };
    if (options.kind === 'spring') {
      return {
        nodeId: pair.targetNodeId,
        spec: {
          kind: 'spring',
          from,
          to,
          stiffness: options.stiffness,
          damping: options.damping,
          mass: options.mass,
          initialVelocity: options.initialVelocity,
          restDelta: options.restDelta,
          restSpeed: options.restSpeed,
          delayMs: options.delayMs,
          fill: options.fill,
          mode: options.mode,
        },
      };
    }
    return {
      nodeId: pair.targetNodeId,
      spec: {
        kind: 'timing',
        from,
        to,
        durationMs: options.durationMs ?? 300,
        curve: options.curve ?? 'easeInOut',
        delayMs: options.delayMs,
        fill: options.fill,
        mode: options.mode,
      },
    };
  });
  return createParallelTimeline(animator, entries);
}
