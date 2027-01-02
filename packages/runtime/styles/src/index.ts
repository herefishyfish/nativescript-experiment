/**
 * Build-time CSS and Tailwind utility compiler lowering style declarations into
 * packed numeric `Uint32Array` slabs aligned byte-for-byte with `@ns-experiment/kernel`'s
 * `StyleProp`, `StyleUnit`, `EdgeMask`, and `HostVisibility` enums.
 *
 * At runtime, `applyStyleSlab()` replays raw numeric tuples with zero CSS string parsing.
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

const NAMED_COLORS: Readonly<Record<string, number>> = {
  transparent: 0x00000000,
  black: 0x000000ff,
  white: 0xffffffff,
  red: 0xff0000ff,
  green: 0x008000ff,
  blue: 0x0000ffff,
  yellow: 0xffff00ff,
  cyan: 0x00ffffff,
  magenta: 0xff00ffff,
  gray: 0x808080ff,
  grey: 0x808080ff,
  'slate-50': 0xf8fafcff,
  'slate-100': 0xf1f5f9ff,
  'slate-200': 0xe2e8f0ff,
  'slate-500': 0x64748bff,
  'slate-800': 0x1e293bff,
  'slate-900': 0x0f172aff,
  'blue-500': 0x3b82f6ff,
  'blue-600': 0x2563ebff,
  'red-500': 0xef4444ff,
  'emerald-500': 0x10b981ff,
  'amber-500': 0xf59e0bff,
  'indigo-500': 0x6366f1ff,
};

/** Parses CSS hex (`#rgb`, `#rgba`, `#rrggbb`, `#rrggbbaa`), `rgb()`, `rgba()`, or named color to packed `0xRRGGBBAA` u32. */
export function parseCssColorToRgba(raw: string): number | null {
  const s = raw.trim().toLowerCase();
  const named = NAMED_COLORS[s];
  if (named !== undefined) return named;

  if (s.startsWith('#')) {
    const hex = s.slice(1);
    if (hex.length === 3 && /^[0-9a-f]{3}$/.test(hex)) {
      const r = parseInt(hex[0]! + hex[0]!, 16);
      const g = parseInt(hex[1]! + hex[1]!, 16);
      const b = parseInt(hex[2]! + hex[2]!, 16);
      return (((r << 24) | (g << 16) | (b << 8) | 0xff) >>> 0);
    }
    if (hex.length === 4 && /^[0-9a-f]{4}$/.test(hex)) {
      const r = parseInt(hex[0]! + hex[0]!, 16);
      const g = parseInt(hex[1]! + hex[1]!, 16);
      const b = parseInt(hex[2]! + hex[2]!, 16);
      const a = parseInt(hex[3]! + hex[3]!, 16);
      return (((r << 24) | (g << 16) | (b << 8) | a) >>> 0);
    }
    if (hex.length === 6 && /^[0-9a-f]{6}$/.test(hex)) {
      const rgb = parseInt(hex, 16);
      return (((rgb << 8) | 0xff) >>> 0);
    }
    if (hex.length === 8 && /^[0-9a-f]{8}$/.test(hex)) {
      return parseInt(hex, 16) >>> 0;
    }
    return null;
  }

  const rgbaMatch = s.match(
    /^rgba?\(\s*(\d+(?:\.\d+)?)\s*,\s*(\d+(?:\.\d+)?)\s*,\s*(\d+(?:\.\d+)?)(?:\s*,\s*(\d+(?:\.\d+)?))?\s*\)$/,
  );
  if (rgbaMatch) {
    const r = Math.min(255, Math.max(0, Math.round(Number(rgbaMatch[1]))));
    const g = Math.min(255, Math.max(0, Math.round(Number(rgbaMatch[2]))));
    const b = Math.min(255, Math.max(0, Math.round(Number(rgbaMatch[3]))));
    const aRaw = rgbaMatch[4] !== undefined ? Number(rgbaMatch[4]) : 1;
    const a = Math.min(255, Math.max(0, Math.round(aRaw * 255)));
    return (((r << 24) | (g << 16) | (b << 8) | a) >>> 0);
  }

  return null;
}

function parseDimension(
  raw: string,
): { value: number; unit: number } | null {
  const s = raw.trim().toLowerCase();
  if (s === 'auto') {
    return { value: 0, unit: StyleUnit.AUTO };
  }
  if (s.endsWith('%')) {
    const num = Number(s.slice(0, -1));
    if (Number.isFinite(num)) return { value: num, unit: StyleUnit.PERCENT };
    return null;
  }
  const stripped = s.endsWith('px') || s.endsWith('dp') ? s.slice(0, -2) : s;
  const num = Number(stripped);
  if (Number.isFinite(num)) {
    return { value: num, unit: StyleUnit.POINTS };
  }
  return null;
}

class SlabBuilder {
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

function emitEdgeShorthand(
  builder: SlabBuilder,
  propId: number,
  rawValue: string,
): void {
  const parts = rawValue
    .trim()
    .split(/\s+/)
    .map((p) => parseDimension(p))
    .filter((d): d is { value: number; unit: number } => d !== null);

  if (parts.length === 1) {
    builder.pushEdgesF32(propId, parts[0]!.value, EdgeMask.ALL);
  } else if (parts.length === 2) {
    builder.pushEdgesF32(propId, parts[0]!.value, EdgeMask.VERTICAL);
    builder.pushEdgesF32(propId, parts[1]!.value, EdgeMask.HORIZONTAL);
  } else if (parts.length === 3) {
    builder.pushEdgesF32(propId, parts[0]!.value, EdgeMask.TOP);
    builder.pushEdgesF32(propId, parts[1]!.value, EdgeMask.HORIZONTAL);
    builder.pushEdgesF32(propId, parts[2]!.value, EdgeMask.BOTTOM);
  } else if (parts.length >= 4) {
    builder.pushEdgesF32(propId, parts[0]!.value, EdgeMask.TOP);
    builder.pushEdgesF32(propId, parts[1]!.value, EdgeMask.RIGHT);
    builder.pushEdgesF32(propId, parts[2]!.value, EdgeMask.BOTTOM);
    builder.pushEdgesF32(propId, parts[3]!.value, EdgeMask.LEFT);
  }
}

function compileDeclaration(
  builder: SlabBuilder,
  propName: string,
  rawVal: string,
): void {
  const prop = propName.trim().toLowerCase();
  const val = rawVal.trim().toLowerCase();

  switch (prop) {
    case 'display':
      if (val === 'flex') builder.pushI32(StyleProp.DISPLAY, DisplayMode.FLEX);
      else if (val === 'block') builder.pushI32(StyleProp.DISPLAY, DisplayMode.BLOCK);
      else if (val === 'none') builder.pushI32(StyleProp.DISPLAY, DisplayMode.NONE);
      return;
    case 'flex-direction':
      if (val === 'row') builder.pushI32(StyleProp.FLEX_DIRECTION, FlexDirection.ROW);
      else if (val === 'column') builder.pushI32(StyleProp.FLEX_DIRECTION, FlexDirection.COLUMN);
      else if (val === 'row-reverse')
        builder.pushI32(StyleProp.FLEX_DIRECTION, FlexDirection.ROW_REVERSE);
      else if (val === 'column-reverse')
        builder.pushI32(StyleProp.FLEX_DIRECTION, FlexDirection.COLUMN_REVERSE);
      return;
    case 'flex-wrap':
      if (val === 'nowrap') builder.pushI32(StyleProp.FLEX_WRAP, FlexWrap.NO_WRAP);
      else if (val === 'wrap') builder.pushI32(StyleProp.FLEX_WRAP, FlexWrap.WRAP);
      else if (val === 'wrap-reverse')
        builder.pushI32(StyleProp.FLEX_WRAP, FlexWrap.WRAP_REVERSE);
      return;
    case 'justify-content':
      if (val === 'flex-start' || val === 'start')
        builder.pushI32(StyleProp.JUSTIFY_CONTENT, JustifyContent.FLEX_START);
      else if (val === 'flex-end' || val === 'end')
        builder.pushI32(StyleProp.JUSTIFY_CONTENT, JustifyContent.FLEX_END);
      else if (val === 'center')
        builder.pushI32(StyleProp.JUSTIFY_CONTENT, JustifyContent.CENTER);
      else if (val === 'space-between')
        builder.pushI32(StyleProp.JUSTIFY_CONTENT, JustifyContent.SPACE_BETWEEN);
      else if (val === 'space-around')
        builder.pushI32(StyleProp.JUSTIFY_CONTENT, JustifyContent.SPACE_AROUND);
      else if (val === 'space-evenly')
        builder.pushI32(StyleProp.JUSTIFY_CONTENT, JustifyContent.SPACE_EVENLY);
      return;
    case 'align-items':
      if (val === 'stretch') builder.pushI32(StyleProp.ALIGN_ITEMS, AlignItems.STRETCH);
      else if (val === 'flex-start' || val === 'start')
        builder.pushI32(StyleProp.ALIGN_ITEMS, AlignItems.FLEX_START);
      else if (val === 'flex-end' || val === 'end')
        builder.pushI32(StyleProp.ALIGN_ITEMS, AlignItems.FLEX_END);
      else if (val === 'center') builder.pushI32(StyleProp.ALIGN_ITEMS, AlignItems.CENTER);
      else if (val === 'baseline')
        builder.pushI32(StyleProp.ALIGN_ITEMS, AlignItems.BASELINE);
      return;
    case 'align-self':
      if (val === 'auto') builder.pushI32(StyleProp.ALIGN_SELF, AlignSelf.AUTO);
      else if (val === 'stretch') builder.pushI32(StyleProp.ALIGN_SELF, AlignSelf.STRETCH);
      else if (val === 'flex-start' || val === 'start')
        builder.pushI32(StyleProp.ALIGN_SELF, AlignSelf.FLEX_START);
      else if (val === 'flex-end' || val === 'end')
        builder.pushI32(StyleProp.ALIGN_SELF, AlignSelf.FLEX_END);
      else if (val === 'center') builder.pushI32(StyleProp.ALIGN_SELF, AlignSelf.CENTER);
      else if (val === 'baseline') builder.pushI32(StyleProp.ALIGN_SELF, AlignSelf.BASELINE);
      return;
    case 'position':
      if (val === 'relative') builder.pushI32(StyleProp.POSITION_TYPE, PositionType.RELATIVE);
      else if (val === 'absolute')
        builder.pushI32(StyleProp.POSITION_TYPE, PositionType.ABSOLUTE);
      return;
    case 'width':
    case 'height':
    case 'min-width':
    case 'min-height':
    case 'max-width':
    case 'max-height':
    case 'flex-basis':
    case 'gap':
    case 'row-gap':
    case 'column-gap': {
      const dim = parseDimension(val);
      if (!dim) return;
      const map: Record<string, number> = {
        width: StyleProp.WIDTH,
        height: StyleProp.HEIGHT,
        'min-width': StyleProp.MIN_WIDTH,
        'min-height': StyleProp.MIN_HEIGHT,
        'max-width': StyleProp.MAX_WIDTH,
        'max-height': StyleProp.MAX_HEIGHT,
        'flex-basis': StyleProp.FLEX_BASIS,
        gap: StyleProp.GAP,
        'row-gap': StyleProp.ROW_GAP,
        'column-gap': StyleProp.COLUMN_GAP,
      };
      builder.pushF32(map[prop]!, dim.value, dim.unit);
      return;
    }
    case 'flex-grow':
    case 'flex-shrink':
    case 'aspect-ratio': {
      const num = Number(val);
      if (!Number.isFinite(num)) return;
      const id =
        prop === 'flex-grow'
          ? StyleProp.FLEX_GROW
          : prop === 'flex-shrink'
            ? StyleProp.FLEX_SHRINK
            : StyleProp.ASPECT_RATIO;
      builder.pushF32(id, num, StyleUnit.POINTS);
      return;
    }
    case 'margin':
      emitEdgeShorthand(builder, StyleProp.MARGIN, val);
      return;
    case 'padding':
      emitEdgeShorthand(builder, StyleProp.PADDING, val);
      return;
    case 'margin-top':
    case 'margin-right':
    case 'margin-bottom':
    case 'margin-left':
    case 'padding-top':
    case 'padding-right':
    case 'padding-bottom':
    case 'padding-left': {
      const dim = parseDimension(val);
      if (!dim) return;
      const isMargin = prop.startsWith('margin');
      const edge = prop.endsWith('top')
        ? EdgeMask.TOP
        : prop.endsWith('right')
          ? EdgeMask.RIGHT
          : prop.endsWith('bottom')
            ? EdgeMask.BOTTOM
            : EdgeMask.LEFT;
      builder.pushEdgesF32(
        isMargin ? StyleProp.MARGIN : StyleProp.PADDING,
        dim.value,
        edge,
      );
      return;
    }
    case 'background-color': {
      const rgba = parseCssColorToRgba(val);
      if (rgba !== null) builder.pushHostBgColor(rgba);
      return;
    }
    case 'opacity': {
      const num = Number(val);
      if (Number.isFinite(num)) builder.pushHostOpacity(num);
      return;
    }
    case 'visibility':
      if (val === 'visible') builder.pushHostVisibility(HostVisibility.VISIBLE);
      else if (val === 'hidden') builder.pushHostVisibility(HostVisibility.HIDDEN);
      else if (val === 'collapse' || val === 'collapsed')
        builder.pushHostVisibility(HostVisibility.COLLAPSED);
      return;
    case 'overflow':
      if (val === 'hidden' || val === 'clip') builder.pushHostClip(true);
      else if (val === 'visible') builder.pushHostClip(false);
      return;
    case 'transform':
      compileCssTransform(builder, val);
      return;
    default:
      return;
  }
}

function parseAngleDegrees(raw: string): number | null {
  const s = raw.trim().toLowerCase();
  if (s.endsWith('deg')) {
    const n = Number(s.slice(0, -3));
    return Number.isFinite(n) ? n : null;
  }
  if (s.endsWith('rad')) {
    const n = Number(s.slice(0, -3));
    return Number.isFinite(n) ? (n * 180) / Math.PI : null;
  }
  if (s.endsWith('turn')) {
    const n = Number(s.slice(0, -4));
    return Number.isFinite(n) ? n * 360 : null;
  }
  if (s.endsWith('grad')) {
    const n = Number(s.slice(0, -4));
    return Number.isFinite(n) ? n * 0.9 : null;
  }
  const n = Number(s);
  return Number.isFinite(n) ? n : null;
}

function compileCssTransform(builder: SlabBuilder, raw: string): void {
  const s = raw.trim().toLowerCase();
  if (!s || s === 'none') {
    builder.pushHostTransform(TransformProp.RESET, 0, 0);
    return;
  }

  const fnRe = /([a-z0-9]+)\(([^()]*)\)/g;
  for (const match of s.matchAll(fnRe)) {
    const name = match[1];
    const argsRaw = match[2] ?? '';
    const args = argsRaw
      .split(',')
      .map((a) => a.trim())
      .filter(Boolean);

    switch (name) {
      case 'translatex': {
        const d = args[0] ? parseDimension(args[0]) : null;
        if (d) builder.pushHostTransform(TransformProp.TRANSLATE_X, d.value, d.unit);
        break;
      }
      case 'translatey': {
        const d = args[0] ? parseDimension(args[0]) : null;
        if (d) builder.pushHostTransform(TransformProp.TRANSLATE_Y, d.value, d.unit);
        break;
      }
      case 'translate': {
        const dx = args[0] ? parseDimension(args[0]) : null;
        if (dx) builder.pushHostTransform(TransformProp.TRANSLATE_X, dx.value, dx.unit);
        if (args[1]) {
          const dy = parseDimension(args[1]);
          if (dy) builder.pushHostTransform(TransformProp.TRANSLATE_Y, dy.value, dy.unit);
        }
        break;
      }
      case 'scale': {
        const sx = args[0] !== undefined ? Number(args[0]) : Number.NaN;
        if (Number.isFinite(sx)) {
          const sy = args[1] !== undefined ? Number(args[1]) : sx;
          builder.pushHostTransform(TransformProp.SCALE_X, sx, 0);
          if (Number.isFinite(sy)) {
            builder.pushHostTransform(TransformProp.SCALE_Y, sy, 0);
          }
        }
        break;
      }
      case 'scalex': {
        const sx = args[0] !== undefined ? Number(args[0]) : Number.NaN;
        if (Number.isFinite(sx)) {
          builder.pushHostTransform(TransformProp.SCALE_X, sx, 0);
        }
        break;
      }
      case 'scaley': {
        const sy = args[0] !== undefined ? Number(args[0]) : Number.NaN;
        if (Number.isFinite(sy)) {
          builder.pushHostTransform(TransformProp.SCALE_Y, sy, 0);
        }
        break;
      }
      case 'rotate':
      case 'rotatez': {
        const deg = args[0] ? parseAngleDegrees(args[0]) : null;
        if (deg !== null) {
          builder.pushHostTransform(TransformProp.ROTATE, deg, 0);
        }
        break;
      }
      case 'rotatex': {
        const deg = args[0] ? parseAngleDegrees(args[0]) : null;
        if (deg !== null) {
          builder.pushHostTransform(TransformProp.ROTATE_X, deg, 0);
        }
        break;
      }
      case 'rotatey': {
        const deg = args[0] ? parseAngleDegrees(args[0]) : null;
        if (deg !== null) {
          builder.pushHostTransform(TransformProp.ROTATE_Y, deg, 0);
        }
        break;
      }
    }
  }
}

/** Compiles a semicolon-delimited CSS declaration block into a binary `StyleSlab`. */
export function compileCssDeclarationsToSlab(declarations: string): StyleSlab {
  const builder = new SlabBuilder();
  const clean = declarations.replace(/\/\*[\s\S]*?\*\//g, '');
  for (const decl of clean.split(';')) {
    const colon = decl.indexOf(':');
    if (colon === -1) continue;
    compileDeclaration(builder, decl.slice(0, colon), decl.slice(colon + 1));
  }
  return builder.build();
}

/**
 * Build-time CSS stylesheet compiler: lowers CSS rules (`selector { ... }`)
 * into a selector-keyed map of packed numeric `StyleSlab`s.
 */
export function compileCssToStyleSlab(css: string): Record<string, StyleSlab> {
  const result: Record<string, StyleSlab> = {};
  const clean = css.replace(/\/\*[\s\S]*?\*\//g, '');
  const ruleRe = /([^{}]+)\{([^{}]*)\}/g;
  for (const match of clean.matchAll(ruleRe)) {
    const selectorList = match[1]?.trim();
    const body = match[2] ?? '';
    if (!selectorList) continue;
    const slab = compileCssDeclarationsToSlab(body);
    for (const sel of selectorList.split(',')) {
      const trimmed = sel.trim();
      if (trimmed) {
        result[trimmed] = slab;
      }
    }
  }
  return result;
}

function parseTailwindScale(token: string): { value: number; unit: number } | null {
  if (token === 'auto') return { value: 0, unit: StyleUnit.AUTO };
  if (token === 'full') return { value: 100, unit: StyleUnit.PERCENT };
  if (token === '1/2') return { value: 50, unit: StyleUnit.PERCENT };
  if (token === '1/3') return { value: 33.3333, unit: StyleUnit.PERCENT };
  if (token === '2/3') return { value: 66.6667, unit: StyleUnit.PERCENT };
  if (token === '1/4') return { value: 25, unit: StyleUnit.PERCENT };
  if (token === '3/4') return { value: 75, unit: StyleUnit.PERCENT };
  if (token.startsWith('[') && token.endsWith(']')) {
    return parseDimension(token.slice(1, -1));
  }
  const n = Number(token);
  if (Number.isFinite(n)) {
    // Standard Tailwind 4px spacing scale (1 = 4dp)
    return { value: n * 4, unit: StyleUnit.POINTS };
  }
  return null;
}

/**
 * Build-time Tailwind utility compiler: lowers a space-separated list of
 * Tailwind classes into a single packed numeric `StyleSlab`.
 */
export function compileTailwindClasses(classNames: string): StyleSlab {
  const builder = new SlabBuilder();
  const tokens = classNames.trim().split(/\s+/).filter(Boolean);

  for (const token of tokens) {
    // Display
    if (token === 'flex') {
      builder.pushI32(StyleProp.DISPLAY, DisplayMode.FLEX);
      continue;
    }
    if (token === 'block') {
      builder.pushI32(StyleProp.DISPLAY, DisplayMode.BLOCK);
      continue;
    }
    if (token === 'hidden') {
      builder.pushI32(StyleProp.DISPLAY, DisplayMode.NONE);
      continue;
    }

    // Flex direction & wrap
    if (token === 'flex-row') {
      builder.pushI32(StyleProp.FLEX_DIRECTION, FlexDirection.ROW);
      continue;
    }
    if (token === 'flex-col') {
      builder.pushI32(StyleProp.FLEX_DIRECTION, FlexDirection.COLUMN);
      continue;
    }
    if (token === 'flex-row-reverse') {
      builder.pushI32(StyleProp.FLEX_DIRECTION, FlexDirection.ROW_REVERSE);
      continue;
    }
    if (token === 'flex-col-reverse') {
      builder.pushI32(StyleProp.FLEX_DIRECTION, FlexDirection.COLUMN_REVERSE);
      continue;
    }
    if (token === 'flex-wrap') {
      builder.pushI32(StyleProp.FLEX_WRAP, FlexWrap.WRAP);
      continue;
    }
    if (token === 'flex-nowrap') {
      builder.pushI32(StyleProp.FLEX_WRAP, FlexWrap.NO_WRAP);
      continue;
    }
    if (token === 'flex-1') {
      builder.pushF32(StyleProp.FLEX_GROW, 1, StyleUnit.POINTS);
      builder.pushF32(StyleProp.FLEX_SHRINK, 1, StyleUnit.POINTS);
      builder.pushF32(StyleProp.FLEX_BASIS, 0, StyleUnit.PERCENT);
      continue;
    }
    if (token === 'grow') {
      builder.pushF32(StyleProp.FLEX_GROW, 1, StyleUnit.POINTS);
      continue;
    }
    if (token === 'grow-0') {
      builder.pushF32(StyleProp.FLEX_GROW, 0, StyleUnit.POINTS);
      continue;
    }
    if (token === 'shrink') {
      builder.pushF32(StyleProp.FLEX_SHRINK, 1, StyleUnit.POINTS);
      continue;
    }
    if (token === 'shrink-0') {
      builder.pushF32(StyleProp.FLEX_SHRINK, 0, StyleUnit.POINTS);
      continue;
    }

    // Alignment
    if (token === 'justify-start') {
      builder.pushI32(StyleProp.JUSTIFY_CONTENT, JustifyContent.FLEX_START);
      continue;
    }
    if (token === 'justify-end') {
      builder.pushI32(StyleProp.JUSTIFY_CONTENT, JustifyContent.FLEX_END);
      continue;
    }
    if (token === 'justify-center') {
      builder.pushI32(StyleProp.JUSTIFY_CONTENT, JustifyContent.CENTER);
      continue;
    }
    if (token === 'justify-between') {
      builder.pushI32(StyleProp.JUSTIFY_CONTENT, JustifyContent.SPACE_BETWEEN);
      continue;
    }
    if (token === 'justify-around') {
      builder.pushI32(StyleProp.JUSTIFY_CONTENT, JustifyContent.SPACE_AROUND);
      continue;
    }
    if (token === 'justify-evenly') {
      builder.pushI32(StyleProp.JUSTIFY_CONTENT, JustifyContent.SPACE_EVENLY);
      continue;
    }
    if (token === 'items-stretch') {
      builder.pushI32(StyleProp.ALIGN_ITEMS, AlignItems.STRETCH);
      continue;
    }
    if (token === 'items-start') {
      builder.pushI32(StyleProp.ALIGN_ITEMS, AlignItems.FLEX_START);
      continue;
    }
    if (token === 'items-end') {
      builder.pushI32(StyleProp.ALIGN_ITEMS, AlignItems.FLEX_END);
      continue;
    }
    if (token === 'items-center') {
      builder.pushI32(StyleProp.ALIGN_ITEMS, AlignItems.CENTER);
      continue;
    }
    if (token === 'items-baseline') {
      builder.pushI32(StyleProp.ALIGN_ITEMS, AlignItems.BASELINE);
      continue;
    }

    // Position
    if (token === 'relative') {
      builder.pushI32(StyleProp.POSITION_TYPE, PositionType.RELATIVE);
      continue;
    }
    if (token === 'absolute') {
      builder.pushI32(StyleProp.POSITION_TYPE, PositionType.ABSOLUTE);
      continue;
    }

    // Visibility & overflow
    if (token === 'visible') {
      builder.pushHostVisibility(HostVisibility.VISIBLE);
      continue;
    }
    if (token === 'invisible') {
      builder.pushHostVisibility(HostVisibility.HIDDEN);
      continue;
    }
    if (token === 'overflow-hidden' || token === 'overflow-clip') {
      builder.pushHostClip(true);
      continue;
    }
    if (token === 'overflow-visible') {
      builder.pushHostClip(false);
      continue;
    }

    // Width / Height / Min / Max / Gap
    const dimPrefixes: Array<[string, number]> = [
      ['min-w-', StyleProp.MIN_WIDTH],
      ['min-h-', StyleProp.MIN_HEIGHT],
      ['max-w-', StyleProp.MAX_WIDTH],
      ['max-h-', StyleProp.MAX_HEIGHT],
      ['w-', StyleProp.WIDTH],
      ['h-', StyleProp.HEIGHT],
      ['gap-x-', StyleProp.COLUMN_GAP],
      ['gap-y-', StyleProp.ROW_GAP],
      ['gap-', StyleProp.GAP],
    ];
    let matchedDim = false;
    for (const [prefix, propId] of dimPrefixes) {
      if (token.startsWith(prefix)) {
        const parsed = parseTailwindScale(token.slice(prefix.length));
        if (parsed) {
          builder.pushF32(propId, parsed.value, parsed.unit);
        }
        matchedDim = true;
        break;
      }
    }
    if (matchedDim) continue;

    // Padding & Margin edges
    const edgePrefixes: Array<[string, number, number]> = [
      ['px-', StyleProp.PADDING, EdgeMask.HORIZONTAL],
      ['py-', StyleProp.PADDING, EdgeMask.VERTICAL],
      ['pt-', StyleProp.PADDING, EdgeMask.TOP],
      ['pr-', StyleProp.PADDING, EdgeMask.RIGHT],
      ['pb-', StyleProp.PADDING, EdgeMask.BOTTOM],
      ['pl-', StyleProp.PADDING, EdgeMask.LEFT],
      ['p-', StyleProp.PADDING, EdgeMask.ALL],
      ['mx-', StyleProp.MARGIN, EdgeMask.HORIZONTAL],
      ['my-', StyleProp.MARGIN, EdgeMask.VERTICAL],
      ['mt-', StyleProp.MARGIN, EdgeMask.TOP],
      ['mr-', StyleProp.MARGIN, EdgeMask.RIGHT],
      ['mb-', StyleProp.MARGIN, EdgeMask.BOTTOM],
      ['ml-', StyleProp.MARGIN, EdgeMask.LEFT],
      ['m-', StyleProp.MARGIN, EdgeMask.ALL],
    ];
    let matchedEdge = false;
    for (const [prefix, propId, edgeMask] of edgePrefixes) {
      if (token.startsWith(prefix)) {
        const parsed = parseTailwindScale(token.slice(prefix.length));
        if (parsed) {
          builder.pushEdgesF32(propId, parsed.value, edgeMask);
        }
        matchedEdge = true;
        break;
      }
    }
    if (matchedEdge) continue;

    // Background color: bg-[#1e293b] or bg-slate-900
    if (token.startsWith('bg-')) {
      const rawColor = token.slice(3);
      const unwrapped =
        rawColor.startsWith('[') && rawColor.endsWith(']')
          ? rawColor.slice(1, -1)
          : rawColor;
      const rgba = parseCssColorToRgba(unwrapped);
      if (rgba !== null) {
        builder.pushHostBgColor(rgba);
      }
      continue;
    }

    // Opacity: opacity-50 -> 0.5
    if (token.startsWith('opacity-')) {
      const pct = Number(token.slice(8));
      if (Number.isFinite(pct)) {
        builder.pushHostOpacity(Math.min(1, Math.max(0, pct / 100)));
      }
      continue;
    }

    // Transform utilities: translate-x-*, translate-y-*, scale-*, rotate-* (and negated forms)
    const isNegative = token.startsWith('-');
    const bare = isNegative ? token.slice(1) : token;
    const sign = isNegative ? -1 : 1;

    if (bare.startsWith('translate-x-')) {
      const parsed = parseTailwindTransformOffset(bare.slice('translate-x-'.length));
      if (parsed) {
        builder.pushHostTransform(TransformProp.TRANSLATE_X, parsed.value * sign, parsed.unit);
      }
      continue;
    }
    if (bare.startsWith('translate-y-')) {
      const parsed = parseTailwindTransformOffset(bare.slice('translate-y-'.length));
      if (parsed) {
        builder.pushHostTransform(TransformProp.TRANSLATE_Y, parsed.value * sign, parsed.unit);
      }
      continue;
    }
    if (bare.startsWith('scale-x-')) {
      const val = parseTailwindScaleFactor(bare.slice('scale-x-'.length));
      if (val !== null) {
        builder.pushHostTransform(TransformProp.SCALE_X, val * sign, 0);
      }
      continue;
    }
    if (bare.startsWith('scale-y-')) {
      const val = parseTailwindScaleFactor(bare.slice('scale-y-'.length));
      if (val !== null) {
        builder.pushHostTransform(TransformProp.SCALE_Y, val * sign, 0);
      }
      continue;
    }
    if (bare.startsWith('scale-')) {
      const val = parseTailwindScaleFactor(bare.slice('scale-'.length));
      if (val !== null) {
        const s = val * sign;
        builder.pushHostTransform(TransformProp.SCALE_X, s, 0);
        builder.pushHostTransform(TransformProp.SCALE_Y, s, 0);
      }
      continue;
    }
    if (bare.startsWith('rotate-')) {
      const rawDeg = bare.slice('rotate-'.length);
      const unwrapped =
        rawDeg.startsWith('[') && rawDeg.endsWith(']')
          ? rawDeg.slice(1, -1)
          : rawDeg;
      const deg = parseAngleDegrees(unwrapped);
      if (deg !== null) {
        builder.pushHostTransform(TransformProp.ROTATE, deg * sign, 0);
      }
      continue;
    }
  }

  return builder.build();
}

function parseTailwindTransformOffset(
  token: string,
): { value: number; unit: number } | null {
  if (token === 'px') return { value: 1, unit: StyleUnit.POINTS };
  return parseTailwindScale(token);
}

function parseTailwindScaleFactor(token: string): number | null {
  if (token.startsWith('[') && token.endsWith(']')) {
    const n = Number(token.slice(1, -1));
    return Number.isFinite(n) ? n : null;
  }
  const pct = Number(token);
  return Number.isFinite(pct) ? pct / 100 : null;
}

export type TransitionTimingCurve =
  | 'linear'
  | 'ease'
  | 'easeIn'
  | 'easeOut'
  | 'easeInOut'
  | {
      readonly kind: 'cubicBezier';
      readonly x1: number;
      readonly y1: number;
      readonly x2: number;
      readonly y2: number;
    }
  | {
      readonly kind: 'steps';
      readonly count: number;
      readonly jumpEnd: boolean;
    };

export interface CompiledTransitionSpec {
  readonly properties: readonly string[];
  readonly durationMs: number;
  readonly delayMs: number;
  readonly curve: TransitionTimingCurve;
}

function parseCssTimeMs(raw: string): number | null {
  const s = raw.trim().toLowerCase();
  if (s.endsWith('ms')) {
    const n = Number(s.slice(0, -2));
    return Number.isFinite(n) && n >= 0 ? n : null;
  }
  if (s.endsWith('s')) {
    const n = Number(s.slice(0, -1));
    return Number.isFinite(n) && n >= 0 ? n * 1000 : null;
  }
  const n = Number(s);
  return Number.isFinite(n) && n >= 0 ? n : null;
}

function parseCssTimingFunction(raw: string): TransitionTimingCurve | null {
  const s = raw.trim().toLowerCase();
  switch (s) {
    case 'linear':
      return 'linear';
    case 'ease':
      return 'ease';
    case 'ease-in':
      return 'easeIn';
    case 'ease-out':
      return 'easeOut';
    case 'ease-in-out':
      return 'easeInOut';
  }
  const bezierMatch = s.match(
    /^cubic-bezier\(\s*(-?\d*\.?\d+)\s*,\s*(-?\d*\.?\d+)\s*,\s*(-?\d*\.?\d+)\s*,\s*(-?\d*\.?\d+)\s*\)$/,
  );
  if (bezierMatch) {
    const x1 = Number(bezierMatch[1]);
    const y1 = Number(bezierMatch[2]);
    const x2 = Number(bezierMatch[3]);
    const y2 = Number(bezierMatch[4]);
    if (
      Number.isFinite(x1) &&
      Number.isFinite(y1) &&
      Number.isFinite(x2) &&
      Number.isFinite(y2)
    ) {
      return { kind: 'cubicBezier', x1, y1, x2, y2 };
    }
    return null;
  }
  const stepsMatch = s.match(
    /^steps\(\s*(\d+)(?:\s*,\s*(start|end|jump-start|jump-end))?\s*\)$/,
  );
  if (stepsMatch) {
    const count = Math.max(1, Number.parseInt(stepsMatch[1]!, 10));
    const pos = stepsMatch[2] ?? 'end';
    const jumpEnd = pos === 'end' || pos === 'jump-end';
    return { kind: 'steps', count, jumpEnd };
  }
  return null;
}

/** Splits a CSS value by top-level commas, preserving commas inside `(...)`. */
function splitTopLevelCommas(raw: string): string[] {
  const parts: string[] = [];
  let depth = 0;
  let start = 0;
  for (let i = 0; i < raw.length; i += 1) {
    const ch = raw[i];
    if (ch === '(') depth += 1;
    else if (ch === ')') depth = Math.max(0, depth - 1);
    else if (ch === ',' && depth === 0) {
      const slice = raw.slice(start, i).trim();
      if (slice) parts.push(slice);
      start = i + 1;
    }
  }
  const tail = raw.slice(start).trim();
  if (tail) parts.push(tail);
  return parts;
}

/** Splits a CSS shorthand item by top-level whitespace, preserving spaces inside `(...)`. */
function splitTopLevelTokens(raw: string): string[] {
  const tokens: string[] = [];
  let depth = 0;
  let start = -1;
  for (let i = 0; i < raw.length; i += 1) {
    const ch = raw[i]!;
    if (ch === '(') depth += 1;
    else if (ch === ')') depth = Math.max(0, depth - 1);
    if (depth === 0 && /\s/.test(ch)) {
      if (start !== -1) {
        tokens.push(raw.slice(start, i));
        start = -1;
      }
    } else if (start === -1) {
      start = i;
    }
  }
  if (start !== -1) tokens.push(raw.slice(start));
  return tokens;
}

const DEFAULT_TRANSITION_DURATION_MS = 150;

/**
 * Build-time Tailwind transition class parser.
 * Supports `transition`, `transition-all`, `transition-opacity`, `transition-transform`,
 * `transition-colors`, `transition-none`, `duration-*`, `delay-*`, and `ease-*`.
 */
export function compileTransitionClasses(
  classNames: string,
): CompiledTransitionSpec[] {
  const tokens = classNames.trim().split(/\s+/).filter(Boolean);
  let properties: string[] | null = null;
  let disabled = false;
  let durationMs = DEFAULT_TRANSITION_DURATION_MS;
  let delayMs = 0;
  let curve: TransitionTimingCurve = 'easeInOut';

  for (const token of tokens) {
    if (token === 'transition-none') {
      disabled = true;
      continue;
    }
    if (token === 'transition' || token === 'transition-all') {
      properties = ['all'];
      disabled = false;
      continue;
    }
    if (token === 'transition-opacity') {
      properties = ['opacity'];
      disabled = false;
      continue;
    }
    if (token === 'transition-transform') {
      properties = ['transform'];
      disabled = false;
      continue;
    }
    if (token === 'transition-colors') {
      properties = ['background-color', 'color', 'border-color'];
      disabled = false;
      continue;
    }
    if (token.startsWith('duration-')) {
      const raw = token.slice('duration-'.length);
      const unwrapped =
        raw.startsWith('[') && raw.endsWith(']') ? raw.slice(1, -1) : raw;
      const parsed = parseCssTimeMs(unwrapped);
      if (parsed !== null) durationMs = parsed;
      continue;
    }
    if (token.startsWith('delay-')) {
      const raw = token.slice('delay-'.length);
      const unwrapped =
        raw.startsWith('[') && raw.endsWith(']') ? raw.slice(1, -1) : raw;
      const parsed = parseCssTimeMs(unwrapped);
      if (parsed !== null) delayMs = parsed;
      continue;
    }
    if (token === 'ease-linear') {
      curve = 'linear';
      continue;
    }
    if (token === 'ease-in') {
      curve = 'easeIn';
      continue;
    }
    if (token === 'ease-out') {
      curve = 'easeOut';
      continue;
    }
    if (token === 'ease-in-out') {
      curve = 'easeInOut';
      continue;
    }
    if (token.startsWith('ease-[' ) && token.endsWith(']')) {
      const parsed = parseCssTimingFunction(token.slice(6, -1).replace(/_/g, ' '));
      if (parsed !== null) curve = parsed;
    }
  }

  if (disabled || properties === null) {
    return [];
  }
  return [{ properties, durationMs, delayMs, curve }];
}

function parseCssTransitionBlock(body: string): CompiledTransitionSpec[] {
  const specs: CompiledTransitionSpec[] = [];
  let propList: string[] | null = null;
  let durationList: number[] | null = null;
  let delayList: number[] | null = null;
  let curveList: TransitionTimingCurve[] | null = null;

  for (const decl of body.split(';')) {
    const colon = decl.indexOf(':');
    if (colon === -1) continue;
    const prop = decl.slice(0, colon).trim().toLowerCase();
    const val = decl.slice(colon + 1).trim();
    if (!val) continue;

    if (prop === 'transition') {
      for (const item of splitTopLevelCommas(val)) {
        const tokens = splitTopLevelTokens(item);
        const times: number[] = [];
        let itemCurve: TransitionTimingCurve = 'ease';
        let itemProp = 'all';
        let isNone = false;

        for (const tok of tokens) {
          const lower = tok.toLowerCase();
          if (lower === 'none') {
            isNone = true;
            break;
          }
          const time = parseCssTimeMs(lower);
          if (time !== null && (lower.endsWith('ms') || lower.endsWith('s'))) {
            times.push(time);
            continue;
          }
          const parsedCurve = parseCssTimingFunction(lower);
          if (parsedCurve !== null) {
            itemCurve = parsedCurve;
            continue;
          }
          itemProp = lower;
        }
        if (!isNone) {
          specs.push({
            properties: [itemProp],
            durationMs: times[0] ?? 0,
            delayMs: times[1] ?? 0,
            curve: itemCurve,
          });
        }
      }
      continue;
    }

    if (prop === 'transition-property') {
      propList = splitTopLevelCommas(val).map((p) => p.toLowerCase());
      continue;
    }
    if (prop === 'transition-duration') {
      durationList = splitTopLevelCommas(val)
        .map((t) => parseCssTimeMs(t))
        .filter((t): t is number => t !== null);
      continue;
    }
    if (prop === 'transition-delay') {
      delayList = splitTopLevelCommas(val)
        .map((t) => parseCssTimeMs(t))
        .filter((t): t is number => t !== null);
      continue;
    }
    if (prop === 'transition-timing-function') {
      curveList = splitTopLevelCommas(val)
        .map((c) => parseCssTimingFunction(c))
        .filter((c): c is TransitionTimingCurve => c !== null);
    }
  }

  if (propList !== null) {
    const filteredProps = propList.filter((p) => p !== 'none');
    if (filteredProps.length > 0) {
      for (let i = 0; i < filteredProps.length; i += 1) {
        const property = filteredProps[i]!;
        specs.push({
          properties: [property],
          durationMs:
            durationList && durationList.length > 0
              ? durationList[i % durationList.length]!
              : 0,
          delayMs:
            delayList && delayList.length > 0
              ? delayList[i % delayList.length]!
              : 0,
          curve:
            curveList && curveList.length > 0
              ? curveList[i % curveList.length]!
              : 'ease',
        });
      }
    }
  } else if (durationList !== null || delayList !== null || curveList !== null) {
    specs.push({
      properties: ['all'],
      durationMs: durationList?.[0] ?? 0,
      delayMs: delayList?.[0] ?? 0,
      curve: curveList?.[0] ?? 'ease',
    });
  }

  return specs;
}

/**
 * Build-time CSS transition metadata extractor.
 * Parses `transition*` declarations from CSS rules with zero runtime parsing.
 */
export function compileCssTransitionMetadata(
  css: string,
): Record<string, CompiledTransitionSpec[]> {
  const result: Record<string, CompiledTransitionSpec[]> = {};
  const clean = css.replace(/\/\*[\s\S]*?\*\//g, '');
  const ruleRe = /([^{}]+)\{([^{}]*)\}/g;
  for (const match of clean.matchAll(ruleRe)) {
    const selectorList = match[1]?.trim();
    const body = match[2] ?? '';
    if (!selectorList) continue;
    const specs = parseCssTransitionBlock(body);
    if (specs.length === 0) continue;
    for (const sel of selectorList.split(',')) {
      const trimmed = sel.trim();
      if (trimmed) {
        result[trimmed] = specs;
      }
    }
  }
  return result;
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
