import { readFileSync } from 'node:fs';
import { resolve } from 'node:path';
import { describe, expect, it } from 'vitest';
import {
  ANIMATIONS_AOT_METADATA,
  ANIMATIONS_WIDGET_OPCODE,
  AnimationProp,
  Easings,
  createSpringAnimation,
  createTimingAnimation,
  lerpRgba,
  u32ToF32,
  type AnimationCommandSink,
} from '../src/index.js';

function createMockAnimationSink() {
  const widgetProps: Array<{
    nodeId: number;
    opcode: number;
    propId: number;
    arg0: number;
  }> = [];
  const hostOpacities: Array<{ nodeId: number; opacity: number }> = [];
  const hostBgColors: Array<{ nodeId: number; rgba: number }> = [];

  const sink: AnimationCommandSink<number> = {
    setWidgetProp(nodeId, opcode, propId, arg0) {
      widgetProps.push({ nodeId, opcode, propId, arg0 });
    },
    setHostOpacity(nodeId, opacity) {
      hostOpacities.push({ nodeId, opacity });
    },
    setHostBgColor(nodeId, rgba) {
      hostBgColors.push({ nodeId, rgba });
    },
  };

  return { sink, widgetProps, hostOpacities, hostBgColors };
}

describe('@ns-experiment/widget-animations', () => {
  it('drives keyframe/timing animations emitting numeric transform, opacity, and RGBA color mutations', () => {
    const { sink, widgetProps, hostOpacities, hostBgColors } =
      createMockAnimationSink();

    const anim = createTimingAnimation(sink, 3, {
      durationMs: 200,
      easing: Easings.linear,
      keyframes: [
        {
          offset: 0,
          opacity: 0,
          translateX: 0,
          scaleX: 1,
          rotate: 0,
          backgroundColor: 0x000000ff,
        },
        {
          offset: 1,
          opacity: 1,
          translateX: 100,
          scaleX: 2,
          rotate: 90,
          backgroundColor: 0xff0000ff,
        },
      ],
    });

    const mid = anim.step(100);
    expect(mid.opacity).toBeCloseTo(0.5, 4);
    expect(mid.translateX).toBeCloseTo(50, 4);
    expect(mid.scaleX).toBeCloseTo(1.5, 4);
    expect(mid.rotate).toBeCloseTo(45, 4);
    expect(mid.backgroundColor).toBe(lerpRgba(0x000000ff, 0xff0000ff, 0.5));
    expect(anim.finished).toBe(false);

    const end = anim.step(200);
    expect(end.opacity).toBe(1);
    expect(end.translateX).toBe(100);
    expect(anim.finished).toBe(true);

    expect(ANIMATIONS_WIDGET_OPCODE).toBe(0xa9);
    expect(hostOpacities.map((h) => h.opacity)).toEqual([0.5, 1]);
    expect(hostBgColors[1]!.rgba).toBe(0xff0000ff);
    expect(
      widgetProps.some(
        (p) =>
          p.propId === AnimationProp.TRANSLATE_X &&
          Math.abs(u32ToF32(p.arg0) - 50) < 0.01,
      ),
    ).toBe(true);
  });

  it('supports AbortSignal cancellation immediately stopping mutations', () => {
    const { sink, hostOpacities } = createMockAnimationSink();
    const ac = new AbortController();

    const anim = createTimingAnimation(sink, 1, {
      durationMs: 300,
      easing: Easings.easeInOut,
      from: { opacity: 0 },
      to: { opacity: 1 },
      signal: ac.signal,
    });

    anim.step(100);
    expect(hostOpacities).toHaveLength(1);

    ac.abort();
    expect(anim.cancelled).toBe(true);

    anim.step(200);
    anim.step(300);
    expect(hostOpacities).toHaveLength(1);
    expect(anim.finished).toBe(false);
  });

  it('drives a physics spring to rest at target values', () => {
    const { sink } = createMockAnimationSink();
    const spring = createSpringAnimation(sink, 9, {
      from: { translateY: 0, scaleY: 0.5 },
      to: { translateY: 200, scaleY: 1 },
      stiffness: 240,
      damping: 26,
    });

    let last = spring.step(16);
    for (let i = 0; i < 120 && !spring.finished; i += 1) {
      last = spring.step(16);
    }

    expect(spring.finished).toBe(true);
    expect(last.translateY).toBeCloseTo(200, 3);
    expect(last.scaleY).toBeCloseTo(1, 3);
  });

  it('has AOT metadata, sideEffects: false, and zero custom ns manifest', () => {
    expect(ANIMATIONS_AOT_METADATA.opcode).toBe(0xa9);
    const pkg = JSON.parse(
      readFileSync(resolve(import.meta.dirname, '..', 'package.json'), 'utf8'),
    ) as Record<string, unknown>;
    expect('ns' in pkg).toBe(false);
    expect(pkg['sideEffects']).toBe(false);
  });
});
