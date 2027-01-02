/**
 * Structural kernel host contract & canonical binary ABI mirrors for `@ns-experiment/compat`.
 *
 * Kept structurally decoupled from `@ns-experiment/kernel` so `@ns-experiment/compat` compiles
 * standalone while accepting `@ns-experiment/kernel`'s `Kernel` (with branded `NodeId`)
 * directly under `strictFunctionTypes`.
 */

export interface CompatRect {
  readonly x: number;
  readonly y: number;
  readonly width: number;
  readonly height: number;
}

export interface CompatKernelHost<TNode extends number = number> {
  createNode(widgetOpcode: number, flags?: number): TNode;
  destroyNode(nodeId: TNode): void;
  appendChild(parentId: TNode, childId: TNode): void;
  insertBefore(parentId: TNode, childId: TNode, anchorId: TNode): void;
  removeChild(parentId: TNode, childId: TNode): void;
  setRoot(rootId: TNode): void;
  markDirty(nodeId: TNode): void;
  setStyleF32(nodeId: TNode, propId: number, value: number, unit?: number): void;
  setStyleI32(nodeId: TNode, propId: number, value: number): void;
  setStyleEdgesF32(nodeId: TNode, propId: number, value: number, edgeMask: number): void;
  resetStyle(nodeId: TNode): void;
  computeLayout(rootId: TNode, width: number, height: number): void;
  setHostBgColor(nodeId: TNode, rgba: number): void;
  setHostOpacity(nodeId: TNode, opacity: number): void;
  setHostVisibility(nodeId: TNode, visibility: number): void;
  setHostClip(nodeId: TNode, clip: boolean): void;
  setWidgetProp(
    nodeId: TNode,
    widgetOpcode: number,
    propId: number,
    arg0: number,
    arg1?: number,
  ): void;
  setWidgetStringProp(
    nodeId: TNode,
    widgetOpcode: number,
    propId: number,
    value: string,
  ): void;
  flush?(): number;
  getBoundingClientRect?(nodeId: TNode): CompatRect;
  /** Optional view of the command ring so geometry reads can flush only when commands are pending. */
  readonly ring?: { readonly available: number };
  /** Ordered `HOST_ADOPT_VIEW` command: host the platform view registered under `handle` in `nodeId` (`0` releases). */
  setHostAdoptView?(nodeId: TNode, handle: number): void;
}

/**
 * Platform side of legacy `createNativeView()` support. A real native view (e.g. an
 * `android.view.View`) cannot travel through the binary ring, so the bridge parks it in the
 * platform runtime and returns a numeric handle; the handle then travels through the ring in
 * order with the node's create/destroy commands.
 */
export interface CompatNativeViewBridge {
  readonly platform: 'android' | 'ios' | 'windows' | 'linux' | 'macos';
  /** Value exposed as `view._context` (Android `Context` or desktop host handle; unused on iOS). */
  readonly context: unknown;
  /** Park `nativeView` in the platform runtime and return a non-zero handle. */
  registerNativeView(nativeView: unknown): number;
}

/** Canonical ABI constants aligned with `native/kernel/include/ns_kernel.h` and `packages/runtime/kernel/src/abi.ts`. */
export const CompatWidgetOpcode = {
  VIEW: 0xa0,
  TEXT: 0xa1,
  IMAGE: 0xa2,
  SCROLL: 0xa3,
  INPUT: 0xa4,
  BUTTON: 0xaa,
  SWITCH: 0xab,
  SLIDER: 0xac,
  PLUGIN_MIN: 0xa3,
  PLUGIN_MAX: 0xff,
} as const;

export const CompatStyleProp = {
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

export const CompatStyleUnit = {
  AUTO: 0,
  POINTS: 1,
  PERCENT: 2,
} as const;

export const CompatEdgeMask = {
  TOP: 1 << 0,
  RIGHT: 1 << 1,
  BOTTOM: 1 << 2,
  LEFT: 1 << 3,
  HORIZONTAL: (1 << 1) | (1 << 3),
  VERTICAL: (1 << 0) | (1 << 2),
  ALL: (1 << 0) | (1 << 1) | (1 << 2) | (1 << 3),
} as const;

export const CompatHostVisibility = {
  VISIBLE: 0,
  HIDDEN: 1,
  COLLAPSED: 2,
} as const;

export const CompatDisplayMode = {
  FLEX: 0,
  BLOCK: 1,
  NONE: 2,
  GRID: 3,
} as const;

export const CompatFlexDirection = {
  ROW: 0,
  COLUMN: 1,
  ROW_REVERSE: 2,
  COLUMN_REVERSE: 3,
} as const;

export const CompatFlexWrap = {
  NO_WRAP: 0,
  WRAP: 1,
  WRAP_REVERSE: 2,
} as const;

export const CompatJustifyContent = {
  FLEX_START: 0,
  FLEX_END: 1,
  CENTER: 2,
  SPACE_BETWEEN: 3,
  SPACE_AROUND: 4,
  SPACE_EVENLY: 5,
} as const;

export const CompatAlignItems = {
  STRETCH: 0,
  FLEX_START: 1,
  FLEX_END: 2,
  CENTER: 3,
  BASELINE: 4,
} as const;

export const CompatAlignSelf = {
  AUTO: 0,
  STRETCH: 1,
  FLEX_START: 2,
  FLEX_END: 3,
  CENTER: 4,
  BASELINE: 5,
} as const;

export const CompatPositionType = {
  RELATIVE: 0,
  ABSOLUTE: 1,
} as const;

const f32Scratch = new Float32Array(1);
const u32Scratch = new Uint32Array(f32Scratch.buffer);

/** Reinterpret an IEEE-754 float32 as an unsigned 32-bit integer for widget commands. */
export function compatF32ToU32(value: number): number {
  f32Scratch[0] = value;
  return u32Scratch[0] ?? 0;
}

const NAMED_COLORS: Record<string, number> = {
  transparent: 0x00000000,
  black: 0x000000ff,
  white: 0xffffffff,
  red: 0xff0000ff,
  green: 0x008000ff,
  lime: 0x00ff00ff,
  blue: 0x0000ffff,
  yellow: 0xffff00ff,
  cyan: 0x00ffffff,
  magenta: 0xff00ffff,
  gray: 0x808080ff,
  grey: 0x808080ff,
  orange: 0xffa500ff,
  purple: 0x800080ff,
  pink: 0xffc0cbff,
};

/**
 * Parse a CSS color string (`#rgb`, `#rgba`, `#rrggbb`, `#rrggbbaa`, `rgb()`, `rgba()`,
 * named colors) or numeric RGBA uint32 into canonical `0xRRGGBBAA` uint32.
 */
export function parseColorToRgba(
  input:
    | string
    | number
    | { r?: number; g?: number; b?: number; a?: number; argb?: number; hex?: string }
    | undefined
    | null,
): number {
  if (input === undefined || input === null) {
    return 0x00000000;
  }
  if (typeof input === 'number') {
    return input >>> 0;
  }
  if (typeof input === 'object') {
    if (
      typeof input.r === 'number' &&
      typeof input.g === 'number' &&
      typeof input.b === 'number'
    ) {
      const a = typeof input.a === 'number' ? input.a : 255;
      return (
        (((input.r & 0xff) << 24) |
          ((input.g & 0xff) << 16) |
          ((input.b & 0xff) << 8) |
          (a & 0xff)) >>>
        0
      );
    }
    if (typeof input.argb === 'number') {
      const u = input.argb >>> 0;
      const a = (u >>> 24) & 0xff;
      const rgb = u & 0xffffff;
      return (((rgb << 8) | a) >>> 0);
    }
    if (typeof input.hex === 'string') {
      return parseColorToRgba(input.hex);
    }
    return parseColorToRgba(String(input));
  }

  const trimmed = String(input).trim().toLowerCase();
  if (trimmed === '') {
    return 0x00000000;
  }

  const named = NAMED_COLORS[trimmed];
  if (named !== undefined) {
    return named >>> 0;
  }

  if (trimmed.startsWith('#')) {
    const hex = trimmed.slice(1);
    if (hex.length === 3) {
      const r = parseInt(hex[0]! + hex[0]!, 16);
      const g = parseInt(hex[1]! + hex[1]!, 16);
      const b = parseInt(hex[2]! + hex[2]!, 16);
      if (!Number.isNaN(r) && !Number.isNaN(g) && !Number.isNaN(b)) {
        return (((r & 0xff) << 24) | ((g & 0xff) << 16) | ((b & 0xff) << 8) | 0xff) >>> 0;
      }
    } else if (hex.length === 4) {
      const r = parseInt(hex[0]! + hex[0]!, 16);
      const g = parseInt(hex[1]! + hex[1]!, 16);
      const b = parseInt(hex[2]! + hex[2]!, 16);
      const a = parseInt(hex[3]! + hex[3]!, 16);
      if (!Number.isNaN(r) && !Number.isNaN(g) && !Number.isNaN(b) && !Number.isNaN(a)) {
        return (((r & 0xff) << 24) | ((g & 0xff) << 16) | ((b & 0xff) << 8) | (a & 0xff)) >>> 0;
      }
    } else if (hex.length === 6) {
      const rgb = parseInt(hex, 16);
      if (!Number.isNaN(rgb)) {
        return (((rgb & 0xffffff) << 8) | 0xff) >>> 0;
      }
    } else if (hex.length === 8) {
      const rgba = parseInt(hex, 16);
      if (!Number.isNaN(rgba)) {
        return rgba >>> 0;
      }
    }
  }

  const rgbMatch = /^rgba?\(\s*([0-9.]+)\s*,\s*([0-9.]+)\s*,\s*([0-9.]+)(?:\s*,\s*([0-9.]+))?\s*\)$/.exec(
    trimmed,
  );
  if (rgbMatch) {
    const r = Math.max(0, Math.min(255, Math.round(Number(rgbMatch[1]))));
    const g = Math.max(0, Math.min(255, Math.round(Number(rgbMatch[2]))));
    const b = Math.max(0, Math.min(255, Math.round(Number(rgbMatch[3]))));
    const aRaw = rgbMatch[4] !== undefined ? Number(rgbMatch[4]) : 1;
    const a = Math.max(0, Math.min(255, Math.round(aRaw <= 1 ? aRaw * 255 : aRaw)));
    return (((r & 0xff) << 24) | ((g & 0xff) << 16) | ((b & 0xff) << 8) | (a & 0xff)) >>> 0;
  }

  return 0x00000000;
}
