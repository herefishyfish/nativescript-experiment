/**
 * Canonical binary ABI constants and types for @ns-experiment/kernel.
 *
 * Must remain byte-for-byte aligned with `native/kernel/include/ns_kernel.h`.
 */

export const KERNEL_ABI_MAJOR = 0 as const;
export const KERNEL_ABI_MINOR = 1 as const;
export const KERNEL_ABI_PATCH = 0 as const;

/** Magic tag "NSK1" stored at header[0] in little-endian uint32 form. */
export const RING_MAGIC = 0x4e534b31 as const;
export const RING_VERSION = 1 as const;
export const RING_HEADER_WORDS = 16 as const;
export const RING_HEADER_BYTES = 64 as const;
export const RING_SLOT_WORDS = 4 as const;
export const RING_SLOT_BYTES = 16 as const;

/** Magic tag "NSA1" stored at the start of binary animation programs (little-endian uint32). */
export const ANIM_PROGRAM_MAGIC = 0x4e534131 as const;
export const ANIM_PROGRAM_VERSION = 1 as const;

declare const NODE_ID_BRAND: unique symbol;

/** Branded uint32 handle identifying a kernel node. `0` is `NODE_ID_NULL`. */
export type NodeId = number & { readonly [NODE_ID_BRAND]: never };

export const NODE_ID_NULL: NodeId = 0 as NodeId;

export function toNodeId(raw: number): NodeId {
  return (raw >>> 0) as NodeId;
}

/** Layout bounding rectangle returned synchronously by `getBoundingClientRect`. */
export interface Rect {
  readonly x: number;
  readonly y: number;
  readonly width: number;
  readonly height: number;
}

/** Uint32 word offsets into the 64-byte `ns_cmd_ring_t` SharedArrayBuffer header. */
export enum RingHeaderWord {
  MAGIC = 0,
  VERSION = 1,
  CAPACITY = 2,
  SLOT_BYTES = 3,
  WRITE_IDX = 4,
  // 5..7 reserved padding (cache-line separation)
  READ_IDX = 8,
  DROPPED_COUNT = 9,
  FLAGS = 10,
  // 11 reserved padding
  SLAB_OFFSET = 12,
  SLAB_CAPACITY = 13,
  SLAB_WRITE_POS = 14,
  SLAB_RESET_EPOCH = 15,
}

/** Bitflags stored in `header[RingHeaderWord.FLAGS]`. */
export enum RingFlag {
  NONE = 0x00,
  OVERFLOW = 0x01,
  SLAB_OVERFLOW = 0x02,
}

/** Partitioned 8-bit opcode range bounds. */
export enum OpcodeRange {
  KERNEL_MIN = 0x00,
  KERNEL_MAX = 0x1f,
  LAYOUT_MIN = 0x20,
  LAYOUT_MAX = 0x5f,
  HOST_MIN = 0x60,
  HOST_MAX = 0x9f,
  WIDGET_MIN = 0xa0,
  WIDGET_MAX = 0xff,
}

/** Subsystem owning an opcode range. */
export enum SubsystemKind {
  KERNEL = 0,
  LAYOUT = 1,
  HOST = 2,
  WIDGET = 3,
}

export function getOpcodeSubsystem(opcode: number): SubsystemKind {
  const op = opcode & 0xff;
  if (op <= OpcodeRange.KERNEL_MAX) {
    return SubsystemKind.KERNEL;
  }
  if (op <= OpcodeRange.LAYOUT_MAX) {
    return SubsystemKind.LAYOUT;
  }
  if (op <= OpcodeRange.HOST_MAX) {
    return SubsystemKind.HOST;
  }
  return SubsystemKind.WIDGET;
}

/** Canonical kernel, layout, and host command opcodes. */
export enum Opcode {
  // Kernel (0x00 - 0x1F)
  NOOP = 0x00,
  CREATE_NODE = 0x01,
  DESTROY_NODE = 0x02,
  APPEND_CHILD = 0x03,
  INSERT_BEFORE = 0x04,
  REMOVE_CHILD = 0x05,
  SET_ROOT = 0x06,
  MARK_DIRTY = 0x07,
  COMPUTE_LAYOUT = 0x08,
  /**
   * Create a dynamic-wire widget node (`word0.prop_id = widgetTypeId` in `1..65535`,
   * `arg0 = backendId` where `0` = auto/dynamic, `arg1 = createFlags`).
   */
  CREATE_DYNAMIC = 0x09,

  // Layout (0x20 - 0x5F)
  LAYOUT_SET_F32 = 0x20,
  LAYOUT_SET_I32 = 0x21,
  LAYOUT_SET_EDGES_F32 = 0x22,
  LAYOUT_RESET_STYLE = 0x23,
  /** UTF-8 string layout property (`prop_id` = `StyleProp`, slab payload = UTF-8 string). */
  LAYOUT_SET_STR = 0x24,
  /** Full CSS declaration block (`prop_id` = `0`, slab payload = UTF-8 CSS block). */
  APPLY_CSS_BLOCK = 0x25,

  // Host / Views (0x60 - 0x9F)
  HOST_SET_BG_COLOR = 0x60,
  HOST_SET_OPACITY = 0x61,
  HOST_SET_VISIBILITY = 0x62,
  HOST_SET_CLIP = 0x63,
  HOST_SET_A11Y_I32 = 0x64,
  HOST_SET_A11Y_STR = 0x65,
  /** `arg0` = platform handle of a native view created outside the kernel; `0` releases it. */
  HOST_ADOPT_VIEW = 0x66,
  /** `prop_id` = `TransformProp`, `arg0` = f32 bits, `arg1` = unit. */
  HOST_SET_TRANSFORM = 0x67,
  /** `prop_id` = `AnimKind`, slab payload = binary `"NSA1"` animation program. */
  HOST_ANIM_SUBMIT = 0x68,
  /** `prop_id` = `AnimControlOp`, `arg0` = `animId`, `arg1` = control payload. */
  HOST_ANIM_CONTROL = 0x69,
}

/** Built-in widget opcodes in the `0xA0..0xFF` widget range. */
export enum WidgetOpcode {
  VIEW = 0xa0,
  TEXT = 0xa1,
  IMAGE = 0xa2,
  SCROLL = 0xa3,
  INPUT = 0xa4,
  BUTTON = 0xaa,
  SWITCH = 0xab,
  SLIDER = 0xac,
  PROGRESS = 0xad,
  ACTIVITY_INDICATOR = 0xae,
  /** Dynamic wire widget dispatch carrying a 16-bit dynamic `propId` (`1..65535`). */
  DYNAMIC = 0xff,
}

/**
 * Canonical layout/view backend IDs packed into `CREATE_NODE` `flags & 0xFF`.
 * Must match `NsBackendIds` in `NsLayoutBackend.kt`.
 */
export enum LayoutBackendId {
  /** Selects the runtime's configured default backend automatically. */
  DEFAULT = 0,
  /** Standard built-in NativeScript Android/iOS view & layout backend (`@ns-experiment/compat`). */
  STANDARD = 1,
  /** Native Rust MasonKit layout/view backend (`@ns-experiment/layout-mason`). */
  MASON = 2,
  /** Yoga layout backend (`@ns-experiment/layout-yoga`). */
  YOGA = 3,
}

/** Ergonomic backend specifier accepted by framework bootstrap APIs and per-element `backend` props. */
export type LayoutBackendSpec = 'default' | 'standard' | 'mason' | 'yoga' | number;

/**
 * Resolves a backend name (`'default'`, `'standard'`, `'mason'`, `'yoga'`) or numeric ID (`0..255`)
 * to its canonical `LayoutBackendId` byte. Unrecognized or empty values resolve to `LayoutBackendId.DEFAULT (0)`.
 */
export function resolveLayoutBackendId(
  value: LayoutBackendSpec | string | null | undefined,
): number {
  if (value === null || value === undefined || value === '') {
    return LayoutBackendId.DEFAULT;
  }
  if (typeof value === 'number') {
    if (!Number.isFinite(value) || value < 0 || value > 255) {
      return LayoutBackendId.DEFAULT;
    }
    return Math.trunc(value) & 0xff;
  }
  const normalized = String(value).trim().toLowerCase();
  if (!normalized || normalized === 'default' || normalized === 'auto') {
    return LayoutBackendId.DEFAULT;
  }
  if (normalized === 'standard' || normalized === 'legacy' || normalized === 'compat') {
    return LayoutBackendId.STANDARD;
  }
  if (normalized === 'mason' || normalized === 'masonkit') {
    return LayoutBackendId.MASON;
  }
  if (normalized === 'yoga') {
    return LayoutBackendId.YOGA;
  }
  if (/^\d+$/.test(normalized)) {
    const parsed = Number.parseInt(normalized, 10);
    if (parsed >= 0 && parsed <= 255) {
      return parsed & 0xff;
    }
  }
  return LayoutBackendId.DEFAULT;
}

/**
 * Packs a backend ID (`flags & 0xFF`) and optional 24-bit backend-specific subtype (`flags >>> 8`)
 * into the `flags` argument of `CREATE_NODE`.
 */
export function encodeCreateNodeFlags(
  backendId: LayoutBackendSpec | number,
  subtype: number = 0,
): number {
  const bid =
    typeof backendId === 'number'
      ? Number.isFinite(backendId) && backendId >= 0 && backendId <= 255
        ? Math.trunc(backendId) & 0xff
        : LayoutBackendId.DEFAULT
      : resolveLayoutBackendId(backendId);
  return ((bid & 0xff) | ((subtype & 0xffffff) << 8)) >>> 0;
}

/** Extracts the backend ID byte (`0..255`) from a `CREATE_NODE` `flags` word. */
export function decodeCreateNodeBackendId(flags: number): number {
  return flags & 0xff;
}

/** Extracts the 24-bit backend-specific subtype from a `CREATE_NODE` `flags` word. */
export function decodeCreateNodeSubtype(flags: number): number {
  return (flags >>> 8) & 0xffffff;
}

/** Per-command bitflags packed into bits 8..15 of slot `word0`. */
export enum CommandFlag {
  NONE = 0x00,
  /** `arg0` = byte offset into trailing UTF-8 slab, `arg1` = byte length. */
  SLAB_PAYLOAD = 0x01,
}

/** Canonical layout style property IDs (`prop_id` in word0 bits 16..31). */
export enum StyleProp {
  // Enum / i32 properties (LAYOUT_SET_I32)
  DISPLAY = 1,
  FLEX_DIRECTION = 2,
  FLEX_WRAP = 3,
  JUSTIFY_CONTENT = 4,
  ALIGN_ITEMS = 5,
  ALIGN_SELF = 6,
  POSITION_TYPE = 7,

  // Scalar / dimension f32 properties (LAYOUT_SET_F32)
  WIDTH = 10,
  HEIGHT = 11,
  MIN_WIDTH = 12,
  MIN_HEIGHT = 13,
  MAX_WIDTH = 14,
  MAX_HEIGHT = 15,
  FLEX_GROW = 16,
  FLEX_SHRINK = 17,
  FLEX_BASIS = 18,
  GAP = 19,
  ROW_GAP = 20,
  COLUMN_GAP = 21,
  ASPECT_RATIO = 22,

  // Edge f32 properties (LAYOUT_SET_EDGES_F32)
  MARGIN = 30,
  PADDING = 31,
  BORDER = 32,
  INSET = 33,

  // Extended compat / desktop f32 layout properties (40..43)
  ABS_LEFT = 40,
  ABS_TOP = 41,
  WRAP_ITEM_WIDTH = 42,
  WRAP_ITEM_HEIGHT = 43,

  // Extended compat / desktop i32 layout properties (50..59)
  HORIZONTAL_ALIGNMENT = 50,
  VERTICAL_ALIGNMENT = 51,
  ORIENTATION = 52,
  GRID_ROW = 53,
  GRID_COL = 54,
  GRID_ROW_SPAN = 55,
  GRID_COL_SPAN = 56,
  DOCK = 57,
  STRETCH_LAST_CHILD = 58,
  FLEX_ORDER = 59,

  // Extended CSS Grid & Web layout properties (60..81, aligned 1-to-1 with ns_mason_v2.h)
  GRID_TEMPLATE_COLS = 60,
  GRID_TEMPLATE_ROWS = 61,
  GRID_AUTO_FLOW = 62,
  GRID_AUTO_COLS = 63,
  GRID_AUTO_ROWS = 64,
  GRID_COL_START = 65,
  GRID_COL_END = 66,
  GRID_ROW_START = 67,
  GRID_ROW_END = 68,
  GRID_COLUMN = 69,
  GRID_ROW_SHORTHAND = 70,
  ALIGN_CONTENT = 71,
  JUSTIFY_ITEMS = 72,
  JUSTIFY_SELF = 73,
  OVERFLOW_X = 74,
  OVERFLOW_Y = 75,
  LAYOUT_MODE = 76,
  IS_LAYOUT_ONLY = 77,
  BOX_SIZING = 78,
  SCROLLBAR_WIDTH = 79,
  GRID_COL_SPAN_EXACT = 80,
  GRID_ROW_SPAN_EXACT = 81,

  // Extended CSS v2.1.0 layout properties (82..88)
  GRID_TEMPLATE_AREAS = 82,
  GRID_AREA = 83,
  DIRECTION = 84,
  WRITING_MODE = 85,
  Z_INDEX = 86,
  FLOAT = 87,
  CLEAR = 88,
}

/** Dimension units matching MasonKit's `CMasonDimensionType` (Auto=0, Points=1, Percent=2). */
export enum StyleUnit {
  AUTO = 0,
  POINTS = 1,
  PERCENT = 2,
}

/** Edge bitmask for `LAYOUT_SET_EDGES_F32` (`arg1`). */
export enum EdgeMask {
  TOP = 1 << 0,
  RIGHT = 1 << 1,
  BOTTOM = 1 << 2,
  LEFT = 1 << 3,
  VERTICAL = (1 << 0) | (1 << 2),
  HORIZONTAL = (1 << 1) | (1 << 3),
  ALL = (1 << 0) | (1 << 1) | (1 << 2) | (1 << 3),
}

/** Host view visibility enum for `HOST_SET_VISIBILITY` (`arg0`). */
export enum HostVisibility {
  VISIBLE = 0,
  HIDDEN = 1,
  COLLAPSED = 2,
}

/** Transform property IDs matching `ns_transform_prop_t` (`Opcode.HOST_SET_TRANSFORM`). */
export enum TransformProp {
  TRANSLATE_X = 1,
  TRANSLATE_Y = 2,
  SCALE_X = 3,
  SCALE_Y = 4,
  ROTATE = 5,
  ROTATE_X = 6,
  ROTATE_Y = 7,
  ORIGIN_X = 8,
  ORIGIN_Y = 9,
  RESET = 10,
}

/** Animation program kind matching `ns_anim_kind_t` (`Opcode.HOST_ANIM_SUBMIT`). */
export enum AnimKind {
  TIMING = 1,
  SPRING = 2,
  KEYFRAMES = 3,
  SHARED_ELEMENT = 4,
}

/** Animation control action matching `ns_anim_control_t` (`Opcode.HOST_ANIM_CONTROL`). */
export enum AnimControlOp {
  CANCEL = 1,
  PAUSE = 2,
  RESUME = 3,
  FINISH = 4,
  SEEK = 5,
  CANCEL_NODE = 6,
  SET_PLAYBACK_RATE = 7,
}

/** Animation track property IDs matching `ns_anim_track_prop_t`. */
export enum AnimTrackProp {
  TRANSLATE_X = 1,
  TRANSLATE_Y = 2,
  SCALE_X = 3,
  SCALE_Y = 4,
  ROTATE = 5,
  ROTATE_X = 6,
  ROTATE_Y = 7,
  OPACITY = 8,
  BACKGROUND_COLOR = 9,
  WIDTH = 10,
  HEIGHT = 11,
  BORDER_RADIUS = 12,
  ELEVATION = 13,
}

/** Animation easing/curve kind matching `ns_anim_curve_kind_t`. */
export enum AnimCurveKind {
  LINEAR = 0,
  EASE = 1,
  EASE_IN = 2,
  EASE_OUT = 3,
  EASE_IN_OUT = 4,
  CUBIC_BEZIER = 5,
  SPRING = 6,
  STEPS = 7,
}

/** Animation program bitflags matching `ns_anim_flag_t`. */
export enum AnimFlag {
  NONE = 0x00,
  FILL_FORWARDS = 0x01,
  FILL_BACKWARDS = 0x02,
  DIRECTION_REVERSE = 0x04,
  DIRECTION_ALTERNATE = 0x08,
  COMMIT_ON_CANCEL = 0x10,
  INTERRUPT_EXISTING = 0x20,
}

/** Layout display mode (`StyleProp.DISPLAY`). */
export enum DisplayMode {
  FLEX = 0,
  BLOCK = 1,
  NONE = 2,
  GRID = 3,
}

/** Layout flex direction (`StyleProp.FLEX_DIRECTION`). */
export enum FlexDirection {
  ROW = 0,
  COLUMN = 1,
  ROW_REVERSE = 2,
  COLUMN_REVERSE = 3,
}

/** Layout flex wrap (`StyleProp.FLEX_WRAP`). */
export enum FlexWrap {
  NO_WRAP = 0,
  WRAP = 1,
  WRAP_REVERSE = 2,
}

/** Layout justify-content (`StyleProp.JUSTIFY_CONTENT`). */
export enum JustifyContent {
  FLEX_START = 0,
  FLEX_END = 1,
  CENTER = 2,
  SPACE_BETWEEN = 3,
  SPACE_AROUND = 4,
  SPACE_EVENLY = 5,
}

/** Layout align-items (`StyleProp.ALIGN_ITEMS`). */
export enum AlignItems {
  STRETCH = 0,
  FLEX_START = 1,
  FLEX_END = 2,
  CENTER = 3,
  BASELINE = 4,
}

/** Layout align-self (`StyleProp.ALIGN_SELF`). */
export enum AlignSelf {
  AUTO = 0,
  STRETCH = 1,
  FLEX_START = 2,
  FLEX_END = 3,
  CENTER = 4,
  BASELINE = 5,
}

/** Layout position type (`StyleProp.POSITION_TYPE`). */
export enum PositionType {
  RELATIVE = 0,
  ABSOLUTE = 1,
}

/** Lazy native accessibility property IDs matching `ns_a11y_prop_t`. */
export enum A11yProp {
  // Numeric props (Opcode.HOST_SET_A11Y_I32)
  ENABLED = 1,
  HIDDEN = 2,
  ROLE = 3,
  STATE = 4,
  LIVE_REGION = 5,
  HEADING = 6,

  // UTF-8 string props (Opcode.HOST_SET_A11Y_STR)
  LABEL = 10,
  HINT = 11,
  VALUE = 12,
  IDENTIFIER = 13,
}

/** Semantic accessibility roles matching `@nativescript/core` `AccessibilityRole`. */
export enum A11yRole {
  NONE = 0,
  BUTTON = 1,
  LINK = 2,
  HEADER = 3,
  IMAGE = 4,
  IMAGE_BUTTON = 5,
  SEARCH = 6,
  SUMMARY = 7,
  STATIC_TEXT = 8,
  ADJUSTABLE = 9,
  CHECKBOX = 10,
  SWITCH = 11,
  RADIO_BUTTON = 12,
  TAB = 13,
  PROGRESS_BAR = 14,
  SPIN_BUTTON = 15,
  PLAYS_SOUND = 16,
  KEYBOARD_KEY = 17,
}

/** Accessibility states matching `@nativescript/core` `AccessibilityState`. */
export enum A11yState {
  NORMAL = 0,
  SELECTED = 1,
  CHECKED = 2,
  UNCHECKED = 3,
  DISABLED = 4,
}

/** Accessibility live-region modes matching `@nativescript/core` `AccessibilityLiveRegion`. */
export enum A11yLiveRegion {
  NONE = 0,
  POLITE = 1,
  ASSERTIVE = 2,
}

/** Pack opcode (bits 0..7), flags (bits 8..15), and propId (bits 16..31) into slot word0. */
export function packCommandWord0(opcode: number, flags: number, propId: number): number {
  return ((opcode & 0xff) | ((flags & 0xff) << 8) | ((propId & 0xffff) << 16)) >>> 0;
}

export function unpackOpcode(word0: number): number {
  return word0 & 0xff;
}

export function unpackFlags(word0: number): number {
  return (word0 >>> 8) & 0xff;
}

export function unpackPropId(word0: number): number {
  return (word0 >>> 16) & 0xffff;
}

const f32ScratchBuf = new ArrayBuffer(4);
const f32ScratchFloat = new Float32Array(f32ScratchBuf);
const f32ScratchU32 = new Uint32Array(f32ScratchBuf);

/** Reinterpret an IEEE-754 float32 as an unsigned 32-bit integer (zero allocation). */
export function f32ToU32(value: number): number {
  f32ScratchFloat[0] = value;
  return f32ScratchU32[0] ?? 0;
}

/** Reinterpret an unsigned 32-bit integer as an IEEE-754 float32 (zero allocation). */
export function u32ToF32(bits: number): number {
  f32ScratchU32[0] = bits >>> 0;
  return f32ScratchFloat[0] ?? 0;
}

export function kernelAbiVersion(): number {
  return ((KERNEL_ABI_MAJOR << 16) | (KERNEL_ABI_MINOR << 8) | KERNEL_ABI_PATCH) >>> 0;
}
