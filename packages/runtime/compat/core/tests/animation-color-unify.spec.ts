import { describe, expect, it } from 'vitest';
import {
  argbToRgbaU32,
  parseCssColor as masonParseCssColor,
  parseNextMasonColor,
} from '@ns-experiment/layout-mason';
import {
  evaluateCubicBezier,
  evaluateCurve,
  resolveCurveSpec,
} from '../src/animation-math.js';
import {
  computeFinalAnimationProgress,
  cubicBezier,
  evaluateSteps,
  interpolateCssValue,
  mapDirectionProgress,
  parseAnimationShorthandEntries,
  parseEasing,
  parseKeyframeOffset,
  parseTimeMs,
  timeConverter,
} from '../src/css/animation-core.js';
import { parseCssColor } from '../src/css/css-colors.js';
import { parseAnimationShorthand } from '../src/css/css-keyframes.js';
import {
  cubicBezier as masonCubicBezier,
  parseMasonEasing,
  parseMasonTimeMs,
} from '../src/css/css-transitions.js';
import {
  KeyframeAnimationInfo,
  keyframeAnimationsFromCSSProperty,
} from '../src/css/keyframe-animation.js';
import { parseColorToRgba } from '../src/kernel-host.js';

describe('Unified CSS Color Parser across layout-mason, css-colors, and kernel-host', () => {
  const samples = [
    '#f0a',
    '#0f08',
    '#112233',
    '#11223344',
    'rebeccapurple',
    'transparent',
    'rgb(255 128 0 / 50%)',
    'hsl(120deg 100% 50% / 0.5)',
    'oklch(62.8% 0.2577 29.23deg)',
    'color-mix(in srgb, #ff0000 50%, #0000ff 50%)',
  ];

  it('produces bit-identical ARGB/RGBA values across parseCssColor, parseNextMasonColor, and parseColorToRgba', () => {
    for (const input of samples) {
      const fromCompat = parseCssColor(input);
      const fromLayoutMason = masonParseCssColor(input);
      const fromNextHost = parseNextMasonColor(input);
      const fromKernel = parseColorToRgba(input);

      expect(fromCompat).not.toBeNull();
      expect(fromLayoutMason).toEqual(fromCompat);
      expect(fromNextHost).not.toBeNull();
      expect(fromNextHost!.argb).toBe(fromCompat!.argb);
      expect(fromNextHost!.r).toBe(fromCompat!.r);
      expect(fromNextHost!.g).toBe(fromCompat!.g);
      expect(fromNextHost!.b).toBe(fromCompat!.b);
      expect(fromNextHost!.a).toBe(fromCompat!.aByte);
      expect(fromKernel).toBe(argbToRgbaU32(fromCompat!.argb));
    }
  });

  it('preserves object and numeric inputs on parseColorToRgba', () => {
    expect(parseColorToRgba(0x112233ff)).toBe(0x112233ff);
    expect(parseColorToRgba({ r: 10, g: 20, b: 30, a: 128 })).toBe(0x0a141e80);
    expect(parseColorToRgba({ argb: 0x80102030 })).toBe(0x10203080);
    expect(parseColorToRgba({ hex: '#ff0088' })).toBe(0xff0088ff);
    expect(parseColorToRgba(null)).toBe(0);
    expect(parseColorToRgba('not-a-color')).toBe(0);
  });
});

describe('Unified animation-core math across transition, css-transitions, css-keyframes, and keyframe-animation', () => {
  it('evaluates cubic-bezier and steps identically across animation-core, animation-math, and css-transitions', () => {
    const coreEase = parseEasing('cubic-bezier(0.25, 0.1, 0.25, 1)')!;
    const masonEase = parseMasonEasing('cubic-bezier(0.25, 0.1, 0.25, 1)')!;
    const resolved = resolveCurveSpec('cubic-bezier(0.25, 0.1, 0.25, 1)');

    for (const t of [0, 0.1, 0.25, 0.5, 0.75, 0.9, 1]) {
      const expected = evaluateCubicBezier(t, 0.25, 0.1, 0.25, 1);
      expect(coreEase(t)).toBeCloseTo(expected, 6);
      expect(masonEase(t)).toBeCloseTo(expected, 6);
      expect(cubicBezier(0.25, 0.1, 0.25, 1)(t)).toBeCloseTo(expected, 6);
      expect(masonCubicBezier(0.25, 0.1, 0.25, 1)(t)).toBeCloseTo(expected, 6);
      expect(evaluateCurve(t, resolved)).toBeCloseTo(expected, 6);
    }

    const stepsStartResolved = resolveCurveSpec('steps(4, start)');
    const stepsStartFn = parseMasonEasing('steps(4, start)')!;
    for (const t of [0.1, 0.25, 0.6, 0.9]) {
      expect(evaluateCurve(t, stepsStartResolved)).toBeCloseTo(stepsStartFn(t), 6);
      expect(evaluateSteps(t, 4, 'start')).toBeCloseTo(stepsStartFn(t), 6);
    }
    expect(evaluateSteps(0.5, 4, 'jump-none')).toBeCloseTo(2 / 3, 6);
    expect(evaluateSteps(0.5, 4, 'jump-both')).toBeCloseTo(3 / 5, 6);
  });

  it('shares time, shorthand, offset, direction, and property interpolation helpers consistently', () => {
    expect(parseTimeMs('250ms')).toBe(250);
    expect(parseMasonTimeMs('0.5s')).toBe(500);
    expect(timeConverter('0.5s')).toBe(500);
    expect(timeConverter('-100ms')).toBe(0);

    expect(parseKeyframeOffset('from')).toBe(0);
    expect(parseKeyframeOffset('50%')).toBe(0.5);
    expect(parseKeyframeOffset('to')).toBe(1);

    expect(mapDirectionProgress(0.25, 1, 'alternate')).toBeCloseTo(0.75, 6);
    expect(computeFinalAnimationProgress(2, 'alternate')).toBeCloseTo(0, 6);

    const shorthand = 'fadeIn 300ms ease-in 50ms 2 alternate both';
    const rawEntries = parseAnimationShorthandEntries(shorthand, true);
    const masonSpecs = parseAnimationShorthand(shorthand);
    const compatInfos: KeyframeAnimationInfo[] = [];
    keyframeAnimationsFromCSSProperty(shorthand, compatInfos);

    expect(rawEntries).toHaveLength(1);
    expect(masonSpecs[0]).toMatchObject({
      name: 'fadeIn',
      durationMs: 300,
      delayMs: 50,
      iterationCount: 2,
      direction: 'alternate',
      fillMode: 'both',
    });
    expect(compatInfos[0]).toMatchObject({
      name: 'fadeIn',
      duration: 300,
      delay: 50,
      iterations: 2,
      direction: 'alternate',
      fillMode: 'both',
    });

    const colorMix = interpolateCssValue('background-color', '#000000', '#ffffff')!;
    expect(colorMix(0.5)).toBe('#808080');
    const transformMix = interpolateCssValue('transform', 'translate(0px, 0px) scale(1)', 'translate(20px, 10px) scale(2)')!;
    expect(transformMix(0.5)).toBe('translate(10px, 5px) scale(1.5)');
  });
});
