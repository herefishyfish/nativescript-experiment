import { f32ToU32 } from './math.js';
import {
  AnimTrackProp,
  TransformProp,
  type AnimTrackPropValue,
} from './protocol.js';
import type {
  AnimatablePropName,
  AnimatableValues,
  AnimationCommandSink,
  AnimationSpec,
} from './types.js';

/** Canonical 8-bit widget opcode for Animations driver (0xA9). */
export const ANIMATIONS_WIDGET_OPCODE = 0xa9 as const;

export const AnimationProp = {
  TRANSLATE_X: 1,
  TRANSLATE_Y: 2,
  SCALE_X: 3,
  SCALE_Y: 4,
  ROTATE: 5,
  OPACITY: 6,
  BACKGROUND_COLOR: 7,
} as const;

export type AnimationPropId =
  (typeof AnimationProp)[keyof typeof AnimationProp];

export interface PropDescriptor {
  readonly trackProp: AnimTrackPropValue;
  readonly transformProp: number | null;
  readonly widgetProp: number;
  readonly defaultValue: number;
  readonly isColor: boolean;
}

export const PROP_TABLE = {
  translateX: {
    trackProp: AnimTrackProp.TRANSLATE_X,
    transformProp: TransformProp.TRANSLATE_X,
    widgetProp: AnimationProp.TRANSLATE_X,
    defaultValue: 0,
    isColor: false,
  },
  translateY: {
    trackProp: AnimTrackProp.TRANSLATE_Y,
    transformProp: TransformProp.TRANSLATE_Y,
    widgetProp: AnimationProp.TRANSLATE_Y,
    defaultValue: 0,
    isColor: false,
  },
  scaleX: {
    trackProp: AnimTrackProp.SCALE_X,
    transformProp: TransformProp.SCALE_X,
    widgetProp: AnimationProp.SCALE_X,
    defaultValue: 1,
    isColor: false,
  },
  scaleY: {
    trackProp: AnimTrackProp.SCALE_Y,
    transformProp: TransformProp.SCALE_Y,
    widgetProp: AnimationProp.SCALE_Y,
    defaultValue: 1,
    isColor: false,
  },
  rotate: {
    trackProp: AnimTrackProp.ROTATE,
    transformProp: TransformProp.ROTATE,
    widgetProp: AnimationProp.ROTATE,
    defaultValue: 0,
    isColor: false,
  },
  rotateX: {
    trackProp: AnimTrackProp.ROTATE_X,
    transformProp: TransformProp.ROTATE_X,
    widgetProp: AnimTrackProp.ROTATE_X,
    defaultValue: 0,
    isColor: false,
  },
  rotateY: {
    trackProp: AnimTrackProp.ROTATE_Y,
    transformProp: TransformProp.ROTATE_Y,
    widgetProp: AnimTrackProp.ROTATE_Y,
    defaultValue: 0,
    isColor: false,
  },
  opacity: {
    trackProp: AnimTrackProp.OPACITY,
    transformProp: null,
    widgetProp: AnimationProp.OPACITY,
    defaultValue: 1,
    isColor: false,
  },
  backgroundColor: {
    trackProp: AnimTrackProp.BACKGROUND_COLOR,
    transformProp: null,
    widgetProp: AnimationProp.BACKGROUND_COLOR,
    defaultValue: 0x00000000,
    isColor: true,
  },
  width: {
    trackProp: AnimTrackProp.WIDTH,
    transformProp: null,
    widgetProp: AnimTrackProp.WIDTH,
    defaultValue: 0,
    isColor: false,
  },
  height: {
    trackProp: AnimTrackProp.HEIGHT,
    transformProp: null,
    widgetProp: AnimTrackProp.HEIGHT,
    defaultValue: 0,
    isColor: false,
  },
  borderRadius: {
    trackProp: AnimTrackProp.BORDER_RADIUS,
    transformProp: null,
    widgetProp: AnimTrackProp.BORDER_RADIUS,
    defaultValue: 0,
    isColor: false,
  },
  elevation: {
    trackProp: AnimTrackProp.ELEVATION,
    transformProp: null,
    widgetProp: AnimTrackProp.ELEVATION,
    defaultValue: 0,
    isColor: false,
  },
} as const satisfies Readonly<Record<AnimatablePropName, PropDescriptor>>;

export const ALL_PROP_NAMES = Object.keys(PROP_TABLE) as readonly AnimatablePropName[];

/** Emits a single animated property value to the host/widget command sink with zero strings. */
export function emitTrackValue<TNode extends number>(
  sink: AnimationCommandSink<TNode>,
  nodeId: TNode,
  prop: AnimatablePropName,
  value: number,
): void {
  const desc = PROP_TABLE[prop];
  if (prop === 'opacity') {
    if (sink.setHostOpacity) {
      sink.setHostOpacity(nodeId, value);
    } else {
      sink.setWidgetProp(nodeId, ANIMATIONS_WIDGET_OPCODE, desc.widgetProp, f32ToU32(value));
    }
    return;
  }
  if (prop === 'backgroundColor') {
    const rgba = value >>> 0;
    if (sink.setHostBgColor) {
      sink.setHostBgColor(nodeId, rgba);
    } else {
      sink.setWidgetProp(nodeId, ANIMATIONS_WIDGET_OPCODE, desc.widgetProp, rgba);
    }
    return;
  }
  if (desc.transformProp !== null && sink.setHostTransform) {
    sink.setHostTransform(nodeId, desc.transformProp, value, 0);
    return;
  }
  sink.setWidgetProp(nodeId, ANIMATIONS_WIDGET_OPCODE, desc.widgetProp, f32ToU32(value));
}

/** Applies a numeric animation snapshot to the kernel/host sink with zero strings. */
export function applyAnimatedValues<TNode extends number>(
  sink: AnimationCommandSink<TNode>,
  nodeId: TNode,
  values: AnimatableValues,
): void {
  for (const prop of ALL_PROP_NAMES) {
    const v = values[prop];
    if (v !== undefined) {
      emitTrackValue(sink, nodeId, prop, v);
    }
  }
}

/** Collects the unique animatable property names referenced by an `AnimationSpec`. */
export function collectSpecProps(spec: AnimationSpec): AnimatablePropName[] {
  const set = new Set<AnimatablePropName>();
  if (spec.kind === 'keyframes') {
    for (const kf of spec.keyframes) {
      for (const prop of ALL_PROP_NAMES) {
        if (kf[prop] !== undefined) set.add(prop);
      }
    }
  } else {
    for (const prop of ALL_PROP_NAMES) {
      if (spec.to[prop] !== undefined) set.add(prop);
    }
  }
  return [...set];
}
