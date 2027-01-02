/**
 * `@nativescript/core`-compatible keyframe data classes and `CssAnimationParser`.
 *
 * Delegates shared timing/shorthand/offset/direction/transform math to `./animation-core.ts`
 * and `CssAnimationProperty` lookup to `./css-animation-property.ts`.
 */

import { CoreTypes, CubicBezierAnimationCurve } from '../core-types.js';
import {
  DIRECTION_SET,
  FILL_MODE_SET,
  animationTimingFunctionConverter,
  parseAngleDeg,
  parseAnimationShorthandEntries,
  parseKeyframeOffset,
  timeConverter,
  transformConverter,
  type CssAnimationDirection,
  type CssAnimationFillMode,
  type Pair,
  type Rotate3D,
} from './animation-core.js';
import { CssAnimationProperty } from './css-animation-property.js';
import { cleanupImportantFlags } from './parser.js';

export interface Keyframes {
  name: string;
  keyframes: UnparsedKeyframe[];
  tag?: string | number | undefined;
  scopedTag?: string | null | undefined;
  mediaQueryString?: string | string[] | undefined;
}

export class UnparsedKeyframe {
  values: Array<string | number> = [];
  declarations: KeyframeDeclaration[] = [];
}

export class KeyframeDeclaration {
  property = '';
  value: unknown = undefined;
}

export class KeyframeInfo {
  duration = 0;
  declarations: KeyframeDeclaration[] = [];
  curve?: string | CubicBezierAnimationCurve | undefined;
}

export type KeyframeDirection = CssAnimationDirection;
export type KeyframeFillMode = CssAnimationFillMode;

export class KeyframeAnimationInfo {
  keyframes: KeyframeInfo[] | null = null;
  name = '';
  duration = 0.3;
  delay = 0;
  iterations = 1;
  curve: string | CubicBezierAnimationCurve = CoreTypes.AnimationCurve.ease;
  direction: KeyframeDirection = 'normal';
  fillMode: KeyframeFillMode = 'none';
  isForwards = false;
  isReverse = false;
}

export interface Keyframe {
  backgroundColor?: unknown;
  scale?: Pair;
  translate?: Pair;
  rotate?: Rotate3D;
  opacity?: number;
  width?: unknown;
  height?: unknown;
  valueSource?: 'keyframe' | 'animation';
  duration?: number;
  curve?: string | CubicBezierAnimationCurve | undefined;
  forceLayer?: boolean;
  [key: string]: unknown;
}

const ANIMATION_PROPERTY_HANDLERS: Readonly<
  Record<string, (info: KeyframeAnimationInfo, value: string) => void>
> = Object.freeze({
  'animation-name': (info, value) => {
    info.name = value.replace(/['"]/g, '').trim();
  },
  'animation-duration': (info, value) => {
    info.duration = timeConverter(value);
  },
  'animation-delay': (info, value) => {
    info.delay = timeConverter(value);
  },
  'animation-timing-function': (info, value) => {
    info.curve = animationTimingFunctionConverter(value);
  },
  'animation-iteration-count': (info, value) => {
    info.iterations =
      value.trim().toLowerCase() === 'infinite'
        ? Number.POSITIVE_INFINITY
        : Number.parseFloat(value);
  },
  'animation-direction': (info, value) => {
    const normalized = value.trim().toLowerCase();
    info.direction = DIRECTION_SET.has(normalized as KeyframeDirection)
      ? (normalized as KeyframeDirection)
      : 'normal';
    info.isReverse = normalized === 'reverse' || normalized === 'alternate-reverse';
  },
  'animation-fill-mode': (info, value) => {
    const normalized = value.trim().toLowerCase();
    info.fillMode = FILL_MODE_SET.has(normalized as KeyframeFillMode)
      ? (normalized as KeyframeFillMode)
      : 'none';
    info.isForwards = normalized === 'forwards' || normalized === 'both';
  },
});

const BUILTIN_KEYFRAME_PROPERTIES: Readonly<
  Record<string, { name: string; convert?: (v: string) => unknown }>
> = Object.freeze({
  'background-color': { name: 'backgroundColor' },
  backgroundColor: { name: 'backgroundColor' },
  opacity: { name: 'opacity', convert: (v) => Number.parseFloat(v) },
  width: { name: 'width' },
  height: { name: 'height' },
  'scale-x': { name: 'scaleX', convert: (v) => Number.parseFloat(v) },
  scaleX: { name: 'scaleX', convert: (v) => Number.parseFloat(v) },
  'scale-y': { name: 'scaleY', convert: (v) => Number.parseFloat(v) },
  scaleY: { name: 'scaleY', convert: (v) => Number.parseFloat(v) },
  'translate-x': { name: 'translateX', convert: (v) => Number.parseFloat(v) },
  translateX: { name: 'translateX', convert: (v) => Number.parseFloat(v) },
  'translate-y': { name: 'translateY', convert: (v) => Number.parseFloat(v) },
  translateY: { name: 'translateY', convert: (v) => Number.parseFloat(v) },
  rotate: { name: 'rotate', convert: parseAngleDeg },
  'rotate-x': { name: 'rotateX', convert: parseAngleDeg },
  rotateX: { name: 'rotateX', convert: parseAngleDeg },
  'rotate-y': { name: 'rotateY', convert: parseAngleDeg },
  rotateY: { name: 'rotateY', convert: parseAngleDeg },
  'border-radius': { name: 'borderRadius', convert: (v) => Number.parseFloat(v) },
  borderRadius: { name: 'borderRadius', convert: (v) => Number.parseFloat(v) },
  'android-elevation': { name: 'androidElevation', convert: (v) => Number.parseFloat(v) },
  androidElevation: { name: 'androidElevation', convert: (v) => Number.parseFloat(v) },
});

/** Parse shorthand `animation:` CSS declaration into one or more `KeyframeAnimationInfo` entries. */
export function keyframeAnimationsFromCSSProperty(
  value: unknown,
  animations: KeyframeAnimationInfo[],
): void {
  if (typeof value !== 'string' || value.trim().length === 0) return;

  for (const entry of parseAnimationShorthandEntries(value, true)) {
    const animationInfo = new KeyframeAnimationInfo();
    if (entry.duration !== undefined) ANIMATION_PROPERTY_HANDLERS['animation-duration']!(animationInfo, entry.duration);
    if (entry.delay !== undefined) ANIMATION_PROPERTY_HANDLERS['animation-delay']!(animationInfo, entry.delay);
    if (entry.timing !== undefined) ANIMATION_PROPERTY_HANDLERS['animation-timing-function']!(animationInfo, entry.timing);
    if (entry.iterationCount !== undefined) ANIMATION_PROPERTY_HANDLERS['animation-iteration-count']!(animationInfo, entry.iterationCount);
    if (entry.direction !== undefined) ANIMATION_PROPERTY_HANDLERS['animation-direction']!(animationInfo, entry.direction);
    if (entry.fillMode !== undefined) ANIMATION_PROPERTY_HANDLERS['animation-fill-mode']!(animationInfo, entry.fillMode);
    if (entry.name !== undefined) ANIMATION_PROPERTY_HANDLERS['animation-name']!(animationInfo, entry.name);
    animations.push(animationInfo);
  }
}

/** Convert raw declarations inside a `@keyframes` stop into typed `KeyframeDeclaration[]`. */
export function parseKeyframeDeclarations(
  unparsedKeyframeDeclarations: readonly KeyframeDeclaration[],
): KeyframeDeclaration[] {
  const map: Record<string, unknown> = Object.create(null);

  for (const { property: rawProperty, value: rawValue } of unparsedKeyframeDeclarations) {
    const cleanedValue = cleanupImportantFlags(rawValue);
    if (rawProperty === 'animation-timing-function') continue;

    const registeredAnimProp = CssAnimationProperty._getByCssName(rawProperty);
    if (registeredAnimProp) {
      map[registeredAnimProp.name] =
        registeredAnimProp._valueConverter && typeof cleanedValue === 'string'
          ? registeredAnimProp._valueConverter(cleanedValue)
          : cleanedValue;
      continue;
    }

    if (rawProperty === 'transform') {
      const transforms = transformConverter(String(cleanedValue));
      map['translate'] = transforms.translate;
      map['rotate'] = transforms.rotate;
      map['scale'] = transforms.scale;
      continue;
    }

    const builtin = BUILTIN_KEYFRAME_PROPERTIES[rawProperty];
    if (builtin) {
      map[builtin.name] =
        builtin.convert && typeof cleanedValue === 'string'
          ? builtin.convert(cleanedValue)
          : cleanedValue;
    }
  }

  return Object.keys(map).map((property) => ({ property, value: map[property] }));
}

export class CssAnimationParser {
  static keyframeAnimationsFromCSSDeclarations(
    declarations: readonly KeyframeDeclaration[] | null | undefined,
  ): KeyframeAnimationInfo[] | undefined {
    if (!declarations) return undefined;

    const animations: KeyframeAnimationInfo[] = [];
    let animationInfo: KeyframeAnimationInfo | undefined;

    for (const { property, value } of declarations) {
      if (property === 'animation') {
        keyframeAnimationsFromCSSProperty(value, animations);
      } else {
        const handler = ANIMATION_PROPERTY_HANDLERS[property];
        if (handler) {
          if (animationInfo === undefined) {
            animationInfo = new KeyframeAnimationInfo();
            animations.push(animationInfo);
          }
          handler(animationInfo, String(value));
        }
      }
    }

    return animations.length === 0 ? undefined : animations;
  }

  static keyframesArrayFromCSS(keyframes: readonly UnparsedKeyframe[]): KeyframeInfo[] {
    const byDuration = new Map<number, KeyframeInfo>();

    for (const keyframe of keyframes) {
      const parsedDecls = parseKeyframeDeclarations(keyframe.declarations);

      for (const rawStop of keyframe.values) {
        const parsedOffset = parseKeyframeOffset(rawStop);
        let stopDuration: number;
        if (parsedOffset !== null) {
          stopDuration = parsedOffset;
        } else {
          const fallback = Number.parseFloat(String(rawStop)) / 100;
          stopDuration = !Number.isFinite(fallback) || fallback < 0 ? 0 : Math.min(1, fallback);
        }

        let current = byDuration.get(stopDuration);
        if (!current) {
          current = { duration: stopDuration, declarations: [] };
          byDuration.set(stopDuration, current);
        }

        for (const decl of keyframe.declarations) {
          if (decl.property === 'animation-timing-function') {
            current.curve = animationTimingFunctionConverter(String(decl.value));
          }
        }

        current.declarations = current.declarations.concat(parsedDecls);
      }
    }

    const sorted = Array.from(byDuration.values());
    sorted.sort((a, b) => a.duration - b.duration);
    return sorted;
  }
}
