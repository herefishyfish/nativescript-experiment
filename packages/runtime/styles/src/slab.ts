/**
 * Packed binary `StyleSlab` constants, types, float32 bit-casting,
 * builder, and zero-allocation runtime replay (`applyStyleSlab`).
 */

export const StyleProp = {
  DISPLAY: 1,
  FLEX_DIRECTION: 2,
  FLEX_WRAP: 3,
  JUSTIFY_CONTENT: 4,
  ALIGN_ITEMS: 5,
  ALIGN_SELF: 6,
  POSITION_TYPE: 7,

  WIDTH: 10,
  HEIGHT: 11,
  MIN_WIDTH: 12,
  MIN_HEIGHT: 13,
  MAX_WIDTH: 14,
  MAX_HEIGHT: 15,
  FLEX_GROW: 16,
  FLEX_SHRINK: 17,
  FLEX_BASIS: 18,
  GAP: 19,
  ROW_GAP: 20,
  COLUMN_GAP: 21,
  ASPECT_RATIO: 22,

  MARGIN: 30,
  PADDING: 31,
  BORDER: 32,
  INSET: 33,
} as const;

export const StyleUnit = {
  AUTO: 0,
  POINTS: 1,
  PERCENT: 2,
} as const;

export const EdgeMask = {
  TOP: 1 << 0,
  RIGHT: 1 << 1,
  BOTTOM: 1 << 2,
  LEFT: 1 << 3,
  VERTICAL: (1 << 0) | (1 << 2),
  HORIZONTAL: (1 << 1) | (1 << 3),
  ALL: (1 << 0) | (1 << 1) | (1 << 2) | (1 << 3),
} as const;

export const HostVisibility = {
  VISIBLE: 0,
  HIDDEN: 1,
  COLLAPSED: 2,
} as const;

export const DisplayMode = {
  FLEX: 0,
  BLOCK: 1,
  NONE: 2,
} as const;

export const FlexDirection = {
  ROW: 0,
  COLUMN: 1,
  ROW_REVERSE: 2,
  COLUMN_REVERSE: 3,
} as const;

export const FlexWrap = {
  NO_WRAP: 0,
  WRAP: 1,
  WRAP_REVERSE: 2,
} as const;

export const JustifyContent = {
  FLEX_START: 0,
  FLEX_END: 1,
  CENTER: 2,
  SPACE_BETWEEN: 3,
  SPACE_AROUND: 4,
  SPACE_EVENLY: 5,
} as const;

export const AlignItems = {
  STRETCH: 0,
  FLEX_START: 1,
  FLEX_END: 2,
  CENTER: 3,
  BASELINE: 4,
} as const;

export const AlignSelf = {
  AUTO: 0,
  STRETCH: 1,
  FLEX_START: 2,
  FLEX_END: 3,
  CENTER: 4,
  BASELINE: 5,
} as const;

export const PositionType = {
  RELATIVE: 0,
  ABSOLUTE: 1,
} as const;

/** Transform property IDs matching `ns_transform_prop_t` (`Opcode.HOST_SET_TRANSFORM`). */
export const TransformProp = {
  TRANSLATE_X: 1,
  TRANSLATE_Y: 2,
  SCALE_X: 3,
  SCALE_Y: 4,
  ROTATE: 5,
  ROTATE_X: 6,
  ROTATE_Y: 7,
  ORIGIN_X: 8,
  ORIGIN_Y: 9,
  RESET: 10,
} as const;

export type TransformPropValue =
  (typeof TransformProp)[keyof typeof TransformProp];

/** Instruction op kinds stored in word 0 of each 4-word `StyleSlab` record. */
export const SlabOpKind = {
  STYLE_F32: 1,
  STYLE_I32: 2,
  STYLE_EDGES_F32: 3,
  HOST_BG_COLOR: 4,
  HOST_OPACITY: 5,
  HOST_VISIBILITY: 6,
  HOST_CLIP: 7,
  HOST_TRANSFORM: 8,
} as const;

export type SlabOpKindValue = (typeof SlabOpKind)[keyof typeof SlabOpKind];

/** 4 uint32 words per instruction: `[kind, propId, arg0, arg1]`. */
export const SLAB_STRIDE_WORDS = 4 as const;

export interface StyleSlab {
  readonly words: Uint32Array;
  readonly count: number;
}

/**
 * Minimal structural command sink accepted by `applyStyleSlab()`.
 * Matches `@ns-experiment/kernel` method signatures byte-for-byte.
 */
export interface StyleCommandSink<TNode extends number = number> {
  setStyleF32(nodeId: TNode, propId: number, value: number, unit?: number): void;
  setStyleI32(nodeId: TNode, propId: number, value: number): void;
  setStyleEdgesF32(
    nodeId: TNode,
    propId: number,
    value: number,
    edgeMask: number,
  ): void;
  setHostBgColor(nodeId: TNode, rgba: number): void;
  setHostOpacity(nodeId: TNode, opacity: number): void;
  setHostVisibility(nodeId: TNode, visibility: number): void;
  setHostClip(nodeId: TNode, clip: boolean): void;
  setHostTransform?(
    nodeId: TNode,
    propId: number,
    value: number,
    unit?: number,
  ): void;
}

const f32Scratch = new Float32Array(1);
const u32Scratch = new Uint32Array(f32Scratch.buffer);

export function f32ToU32(value: number): number {
  f32Scratch[0] = value;
  return u32Scratch[0]!;
}

export function u32ToF32(bits: number): number {
  u32Scratch[0] = bits >>> 0;
  return f32Scratch[0]!;
}

export class SlabBuilder {
  private readonly buffer: number[] = [];

  pushF32(propId: number, value: number, unit: number = StyleUnit.POINTS): void {
    this.buffer.push(
      SlabOpKind.STYLE_F32,
      propId >>> 0,
      f32ToU32(value),
      unit >>> 0,
    );
  }

  pushI32(propId: number, value: number): void {
    this.buffer.push(
      SlabOpKind.STYLE_I32,
      propId >>> 0,
      (value | 0) >>> 0,
      0,
    );
  }

  pushEdgesF32(propId: number, value: number, edgeMask: number): void {
    this.buffer.push(
      SlabOpKind.STYLE_EDGES_F32,
      propId >>> 0,
      f32ToU32(value),
      edgeMask >>> 0,
    );
  }

  pushHostBgColor(rgba: number): void {
    this.buffer.push(SlabOpKind.HOST_BG_COLOR, 0, rgba >>> 0, 0);
  }

  pushHostOpacity(opacity: number): void {
    this.buffer.push(SlabOpKind.HOST_OPACITY, 0, f32ToU32(opacity), 0);
  }

  pushHostVisibility(visibility: number): void {
    this.buffer.push(SlabOpKind.HOST_VISIBILITY, 0, visibility >>> 0, 0);
  }

  pushHostClip(clip: boolean): void {
    this.buffer.push(SlabOpKind.HOST_CLIP, 0, clip ? 1 : 0, 0);
  }

  pushHostTransform(
    propId: number,
    value: number,
    unit: number = 0,
  ): void {
    this.buffer.push(
      SlabOpKind.HOST_TRANSFORM,
      propId >>> 0,
      f32ToU32(value),
      unit >>> 0,
    );
  }

  build(): StyleSlab {
    const words = new Uint32Array(this.buffer);
    return {
      words,
      count: words.length / SLAB_STRIDE_WORDS,
    };
  }
}

/**
 * Applies a pre-compiled binary `StyleSlab` to `nodeId` with ZERO runtime CSS
 * parsing or string allocations.
 */
export function applyStyleSlab<TNode extends number>(
  sink: StyleCommandSink<TNode>,
  nodeId: TNode,
  slab: StyleSlab,
): void {
  const words = slab.words;
  for (let i = 0; i < words.length; i += SLAB_STRIDE_WORDS) {
    const kind = words[i]!;
    const propId = words[i + 1]!;
    const arg0 = words[i + 2]!;
    const arg1 = words[i + 3]!;

    switch (kind) {
      case SlabOpKind.STYLE_F32:
        sink.setStyleF32(nodeId, propId, u32ToF32(arg0), arg1);
        break;
      case SlabOpKind.STYLE_I32:
        sink.setStyleI32(nodeId, propId, arg0 | 0);
        break;
      case SlabOpKind.STYLE_EDGES_F32:
        sink.setStyleEdgesF32(nodeId, propId, u32ToF32(arg0), arg1);
        break;
      case SlabOpKind.HOST_BG_COLOR:
        sink.setHostBgColor(nodeId, arg0 >>> 0);
        break;
      case SlabOpKind.HOST_OPACITY:
        sink.setHostOpacity(nodeId, u32ToF32(arg0));
        break;
      case SlabOpKind.HOST_VISIBILITY:
        sink.setHostVisibility(nodeId, arg0 >>> 0);
        break;
      case SlabOpKind.HOST_CLIP:
        sink.setHostClip(nodeId, arg0 !== 0);
        break;
      case SlabOpKind.HOST_TRANSFORM:
        sink.setHostTransform?.(nodeId, propId, u32ToF32(arg0), arg1);
        break;
    }
  }
}
