/**
 * Zero-Mason Android Standard SharedArrayBuffer (SAB) command bridge (`BACKEND_STANDARD = 1`).
 *
 * Encodes built-in NativeScript Android layout, host, and widget mutations directly into a
 * lock-free SPSC `SharedArrayBuffer` ring buffer matching `native/kernel/include/ns_kernel.h`
 * and `org.nativescript.experiment.standard.NsStandardBackend` bit-for-bit, so entire
 * mount/restyle/insert/remove batches drain in 1 N-API call (`ns_kernel_flush`) + 1 JNI
 * `executeBatch` call with ZERO V8 Java proxy allocations unless user JS or a plugin reads
 * `view.nativeView` / `view.android`.
 *
 * Architectural notes (SOLID):
 * - Single Responsibility: owns ALL SAB wire encoding, ring management, flushing, and lazy
 *   native view materialization; `view.ts`, `layouts/*.ts`, and `widgets.ts` never touch raw
 *   ring slots or bit-packing.
 * - Open/Closed: pluggable `CompatBackendRegistry` allows future backends (e.g. Mason, Yoga,
 *   Canvas/Skia) to register metadata without editing core compat files.
 * - Dependency Inversion: depends on segregated `StandardSabFlushTransport` &
 *   `StandardSabNativeViewProvider` interfaces so tests can inject pure-JS/mock transports
 *   without Android globals or N-API binaries.
 */

import { compatF32ToU32, type CompatRect } from './kernel-host.js';

/* ============================================================================
 * Canonical ABI & Wire Protocol Constants (`BACKEND_STANDARD = 1`)
 * ============================================================================ */

export const SAB_RING_MAGIC = 0x4e534b31 as const;
export const SAB_RING_VERSION = 1 as const;
export const SAB_RING_HEADER_WORDS = 16 as const;
export const SAB_RING_HEADER_BYTES = 64 as const;
export const SAB_RING_SLOT_WORDS = 4 as const;
export const SAB_RING_SLOT_BYTES = 16 as const;

export const DEFAULT_STANDARD_RING_CAPACITY = 32768;
export const DEFAULT_STANDARD_SLAB_CAPACITY = 256 * 1024;

const enum RingWord {
  MAGIC = 0,
  VERSION = 1,
  CAPACITY = 2,
  SLOT_BYTES = 3,
  WRITE_IDX = 4,
  READ_IDX = 8,
  DROPPED_COUNT = 9,
  FLAGS = 10,
  SLAB_OFFSET = 12,
  SLAB_CAPACITY = 13,
  SLAB_WRITE_POS = 14,
  SLAB_RESET_EPOCH = 15,
}

const CMD_FLAG_NONE = 0x00;
const CMD_FLAG_SLAB_PAYLOAD = 0x01;
const RING_FLAG_OVERFLOW = 0x01;
const RING_FLAG_SLAB_OVERFLOW = 0x02;

/** Backend IDs stored in `CREATE_NODE` `flags & 0xFF` (`subtype` in `flags >>> 8`). */
export const BACKEND_DEFAULT = 0 as const;
export const BACKEND_STANDARD = 1 as const;
export const BACKEND_MASON = 2 as const;
export const BACKEND_YOGA = 3 as const;

export const CompatBackendId = {
  DEFAULT: BACKEND_DEFAULT,
  STANDARD: BACKEND_STANDARD,
  /** @deprecated Alias for `CompatBackendId.STANDARD`. */
  LEGACY: BACKEND_STANDARD,
  MASON: BACKEND_MASON,
  YOGA: BACKEND_YOGA,
  CUSTOM_MIN: 16,
} as const;

export type CompatBackendIdValue = number;

/** Metadata describing a modular layout/view backend. */
export interface CompatBackendDescriptor {
  readonly id: CompatBackendIdValue;
  readonly name: string;
  readonly opcodeMin: number;
  readonly opcodeMax: number;
  readonly supportsLazyNativeView: boolean;
}

const backendDescriptors = new Map<number, CompatBackendDescriptor>([
  [
    BACKEND_STANDARD,
    {
      id: BACKEND_STANDARD,
      name: 'standard',
      opcodeMin: 0xb0,
      opcodeMax: 0xc2,
      supportsLazyNativeView: true,
    },
  ],
  [
    BACKEND_MASON,
    {
      id: BACKEND_MASON,
      name: 'mason',
      opcodeMin: 0xa0,
      opcodeMax: 0xaf,
      supportsLazyNativeView: true,
    },
  ],
]);

/** Register a backend descriptor (Open/Closed extensibility for Mason, Yoga, Canvas, custom plugins). */
export function registerCompatBackendDescriptor(descriptor: CompatBackendDescriptor): void {
  backendDescriptors.set(descriptor.id, descriptor);
}

/** Look up metadata for a registered backend ID. */
export function getCompatBackendDescriptor(id: number): CompatBackendDescriptor | undefined {
  return backendDescriptors.get(id);
}

/** List all registered backend descriptors. */
export function listCompatBackendDescriptors(): readonly CompatBackendDescriptor[] {
  return Array.from(backendDescriptors.values());
}

/** Kernel / Layout / Host opcodes matching `native/kernel/include/ns_kernel.h`. */
export const StandardKernelOpcode = {
  NOOP: 0x00,
  CREATE_NODE: 0x01,
  DESTROY_NODE: 0x02,
  APPEND_CHILD: 0x03,
  INSERT_BEFORE: 0x04,
  REMOVE_CHILD: 0x05,
  SET_ROOT: 0x06,
  MARK_DIRTY: 0x07,
  COMPUTE_LAYOUT: 0x08,
  CREATE_DYNAMIC: 0x09,

  LAYOUT_SET_F32: 0x20,
  LAYOUT_SET_I32: 0x21,
  LAYOUT_SET_EDGES_F32: 0x22,
  LAYOUT_RESET_STYLE: 0x23,
  LAYOUT_SET_STR: 0x24,
  APPLY_CSS_BLOCK: 0x25,

  HOST_SET_BG_COLOR: 0x60,
  HOST_SET_OPACITY: 0x61,
  HOST_SET_VISIBILITY: 0x62,
  HOST_SET_CLIP: 0x63,
  HOST_SET_A11Y_I32: 0x64,
  HOST_SET_A11Y_STR: 0x65,
  HOST_ADOPT_VIEW: 0x66,
  HOST_SET_TRANSFORM: 0x67,
  HOST_ANIM_SUBMIT: 0x68,
  HOST_ANIM_CONTROL: 0x69,
} as const;

/** Canonical dynamic wire widget dispatch opcode (`0xFF`) matching `ns_kernel.h`. */
export const SAB_WIDGET_DYNAMIC_OPCODE = 0xff as const;

/** Magic tag `"NSA1"` and version matching `native/kernel/include/ns_kernel.h`. */
export const ANIM_PROGRAM_MAGIC = 0x4e534131 as const;
export const ANIM_PROGRAM_VERSION = 1 as const;

/** Transform property IDs matching `ns_transform_prop_t` (`HOST_SET_TRANSFORM = 0x67`). */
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

/** Animation program kind matching `ns_anim_kind_t` (`HOST_ANIM_SUBMIT = 0x68`). */
export const AnimKind = {
  TIMING: 1,
  SPRING: 2,
  KEYFRAMES: 3,
  SHARED_ELEMENT: 4,
} as const;

/** Animation control opcodes matching `ns_anim_control_t` (`HOST_ANIM_CONTROL = 0x69`). */
export const AnimControlOp = {
  CANCEL: 1,
  PAUSE: 2,
  RESUME: 3,
  FINISH: 4,
  SEEK: 5,
  CANCEL_NODE: 6,
  SET_PLAYBACK_RATE: 7,
} as const;

/** Animation track property IDs matching `ns_anim_track_prop_t`. */
export const AnimTrackProp = {
  TRANSLATE_X: 1,
  TRANSLATE_Y: 2,
  SCALE_X: 3,
  SCALE_Y: 4,
  ROTATE: 5,
  ROTATE_X: 6,
  ROTATE_Y: 7,
  OPACITY: 8,
  BACKGROUND_COLOR: 9,
  WIDTH: 10,
  HEIGHT: 11,
  BORDER_RADIUS: 12,
  ELEVATION: 13,
} as const;

/** Animation curve kind matching `ns_anim_curve_kind_t`. */
export const AnimCurveKind = {
  LINEAR: 0,
  EASE: 1,
  EASE_IN: 2,
  EASE_OUT: 3,
  EASE_IN_OUT: 4,
  CUBIC_BEZIER: 5,
  SPRING: 6,
  STEPS: 7,
} as const;

/** Animation program bitflags matching `ns_anim_flag_t`. */
export const AnimFlag = {
  NONE: 0x00,
  FILL_FORWARDS: 0x01,
  FILL_BACKWARDS: 0x02,
  DIRECTION_REVERSE: 0x04,
  DIRECTION_ALTERNATE: 0x08,
  COMMIT_ON_CANCEL: 0x10,
  INTERRUPT_EXISTING: 0x20,
} as const;

/** Headless Rust Mason v2 widget opcodes (`0xA0..0xAA`) dispatched to `NsMasonBackend` (`BACKEND_MASON = 2`). */
export const MasonSabOpcode = {
  VIEW: 0xa0,
  TEXT: 0xa1,
  IMAGE: 0xa2,
  SCROLL: 0xa3,
  INPUT: 0xa4,
  BUTTON: 0xaa,
  SWITCH: 0xab,
  SLIDER: 0xac,
} as const;

/** Widget prop IDs for Mason v2 `OP_WIDGET_TEXT` (`0xA1`) and `OP_WIDGET_BUTTON` (`0xAA`). */
export const MasonTextProp = {
  TEXT: 1,
  FONT_SIZE: 2,
  COLOR: 3,
  TEXT_ALIGN: 4,
  MAX_LINES: 5,
  FONT_WEIGHT: 6,
  FONT_ITALIC: 7,
  TEXT_WRAP: 8,
  FONT_FAMILY: 9,
  FORMATTED_SPANS: 120,
} as const;

/** Widget prop IDs for Mason v2 `OP_WIDGET_IMAGE` (`0xA2`). */
export const MasonImageProp = {
  SRC: 1,
  SCALE_TYPE: 2,
  TINT: 3,
} as const;

/** Widget prop IDs for Mason v2 `OP_WIDGET_INPUT` (`0xA4`). */
export const MasonInputProp = {
  TEXT: 1,
  HINT: 2,
  KEYBOARD_TYPE: 3,
  SECURE: 4,
  EDITABLE: 5,
  MAX_LENGTH: 6,
  FOCUS: 7,
  FONT_SIZE: 8,
  COLOR: 9,
  HINT_COLOR: 10,
} as const;

/** Standard built-in widget opcodes (`0xB0..0xC2`) dispatched to `NsStandardBackend`. */
export const STANDARD_WIDGET_OPCODE = {
  STANDARD_CONTENT_VIEW: 0xb0,
  STANDARD_STACK_LAYOUT: 0xb1,
  STANDARD_GRID_LAYOUT: 0xb2,
  STANDARD_FLEXBOX_LAYOUT: 0xb3,
  STANDARD_DOCK_LAYOUT: 0xb4,
  STANDARD_WRAP_LAYOUT: 0xb5,
  STANDARD_ABSOLUTE_LAYOUT: 0xb6,
  STANDARD_SCROLL_VIEW: 0xb7,
  STANDARD_LABEL: 0xb8,
  STANDARD_BUTTON: 0xb9,
  STANDARD_IMAGE: 0xba,
  STANDARD_VIEW_HOST: 0xbb,
  STANDARD_TEXT_FIELD: 0xbc,
  STANDARD_TEXT_VIEW: 0xbd,
  STANDARD_SWITCH: 0xbe,
  STANDARD_SLIDER: 0xbf,
  STANDARD_PROGRESS: 0xc0,
  STANDARD_ACTIVITY_INDICATOR: 0xc1,
  STANDARD_SEARCH_BAR: 0xc2,
} as const;

/** Short-key alias of `STANDARD_WIDGET_OPCODE`. */
export const StandardSabOpcode = {
  CONTENT_VIEW: STANDARD_WIDGET_OPCODE.STANDARD_CONTENT_VIEW,
  STACK_LAYOUT: STANDARD_WIDGET_OPCODE.STANDARD_STACK_LAYOUT,
  GRID_LAYOUT: STANDARD_WIDGET_OPCODE.STANDARD_GRID_LAYOUT,
  FLEXBOX_LAYOUT: STANDARD_WIDGET_OPCODE.STANDARD_FLEXBOX_LAYOUT,
  DOCK_LAYOUT: STANDARD_WIDGET_OPCODE.STANDARD_DOCK_LAYOUT,
  WRAP_LAYOUT: STANDARD_WIDGET_OPCODE.STANDARD_WRAP_LAYOUT,
  ABSOLUTE_LAYOUT: STANDARD_WIDGET_OPCODE.STANDARD_ABSOLUTE_LAYOUT,
  SCROLL_VIEW: STANDARD_WIDGET_OPCODE.STANDARD_SCROLL_VIEW,
  LABEL: STANDARD_WIDGET_OPCODE.STANDARD_LABEL,
  BUTTON: STANDARD_WIDGET_OPCODE.STANDARD_BUTTON,
  IMAGE: STANDARD_WIDGET_OPCODE.STANDARD_IMAGE,
  VIEW_HOST: STANDARD_WIDGET_OPCODE.STANDARD_VIEW_HOST,
  TEXT_FIELD: STANDARD_WIDGET_OPCODE.STANDARD_TEXT_FIELD,
  TEXT_VIEW: STANDARD_WIDGET_OPCODE.STANDARD_TEXT_VIEW,
  SWITCH: STANDARD_WIDGET_OPCODE.STANDARD_SWITCH,
  SLIDER: STANDARD_WIDGET_OPCODE.STANDARD_SLIDER,
  PROGRESS: STANDARD_WIDGET_OPCODE.STANDARD_PROGRESS,
  ACTIVITY_INDICATOR: STANDARD_WIDGET_OPCODE.STANDARD_ACTIVITY_INDICATOR,
  SEARCH_BAR: STANDARD_WIDGET_OPCODE.STANDARD_SEARCH_BAR,
} as const;

/** Dimension units for `LAYOUT_SET_F32` (`arg1`). */
export const StandardLayoutUnit = {
  DIP: 0,
  PERCENT: 1,
  AUTO: 2,
  PX: 3,
} as const;

/** `LAYOUT_SET_F32 (0x20)` property IDs for `BACKEND_STANDARD`. */
export const StandardLayoutF32Prop = {
  WIDTH: 1,
  HEIGHT: 2,
  MIN_WIDTH: 3,
  MIN_HEIGHT: 4,
  MARGIN_LEFT: 5,
  MARGIN_TOP: 6,
  MARGIN_RIGHT: 7,
  MARGIN_BOTTOM: 8,
  PADDING_LEFT: 9,
  PADDING_TOP: 10,
  PADDING_RIGHT: 11,
  PADDING_BOTTOM: 12,
  FLEX_GROW: 13,
  FLEX_SHRINK: 14,
  FLEX_BASIS: 15,
  ABS_LEFT: 16,
  ABS_TOP: 17,
  WRAP_ITEM_WIDTH: 18,
  WRAP_ITEM_HEIGHT: 19,
  BORDER_WIDTH: 20,
  BORDER_RADIUS: 21,
  ROTATE: 22,
  SCALE_X: 23,
  SCALE_Y: 24,
  TRANSLATE_X: 25,
  TRANSLATE_Y: 26,
  ELEVATION: 27,
  MAX_WIDTH: 28,
  MAX_HEIGHT: 29,
} as const;

/** Edge/corner bitmasks for `LAYOUT_SET_EDGES_F32 (0x22)` in `BACKEND_STANDARD`. */
export const StandardEdgeMask = {
  LEFT: 1 << 0,
  TOP: 1 << 1,
  RIGHT: 1 << 2,
  BOTTOM: 1 << 3,
  HORIZONTAL: (1 << 0) | (1 << 2),
  VERTICAL: (1 << 1) | (1 << 3),
  ALL: 0x0f,

  // Corner mask aliases for BORDER_RADIUS (propId = 21)
  TOP_LEFT: 1 << 0,
  TOP_RIGHT: 1 << 1,
  BOTTOM_RIGHT: 1 << 2,
  BOTTOM_LEFT: 1 << 3,
} as const;

/** `LAYOUT_SET_I32 (0x21)` property IDs for `BACKEND_STANDARD`. */
export const StandardLayoutI32Prop = {
  HORIZONTAL_ALIGNMENT: 30,
  VERTICAL_ALIGNMENT: 31,
  ORIENTATION: 32,
  GRID_ROW: 33,
  GRID_COL: 34,
  GRID_ROW_SPAN: 35,
  GRID_COL_SPAN: 36,
  DOCK: 37,
  STRETCH_LAST_CHILD: 38,
  FLEX_DIRECTION: 39,
  FLEX_WRAP: 40,
  JUSTIFY_CONTENT: 41,
  ALIGN_ITEMS: 42,
  ALIGN_CONTENT: 43,
  ALIGN_SELF: 44,
  FLEX_ORDER: 45,
  FLEX_WRAP_BEFORE: 46,
  BORDER_COLOR: 47,
  IS_ENABLED: 48,
  CLIP_TO_OUTLINE: 49,
  GRID_ROW_COL_PACKED: 50,
  BORDER_COLOR_LEFT: 51,
  BORDER_COLOR_TOP: 52,
  BORDER_COLOR_RIGHT: 53,
  BORDER_COLOR_BOTTOM: 54,
} as const;

/** Widget property IDs for `0xB0..0xC2` (`WIDGET_PROP` / `WIDGET_STR`). */
export const StandardWidgetProp = {
  TEXT: 1,
  TEXT_COLOR: 2,
  FONT_SIZE: 3,
  FONT_WEIGHT: 4,
  FONT_STYLE: 5,
  TEXT_ALIGNMENT: 6,
  TEXT_WRAP: 7,
  MAX_LINES: 8,
  GRID_ROWS_SPEC: 9,
  GRID_COLS_SPEC: 10,
  FONT_FAMILY: 11,
  TAP_ENABLED: 12,
  LETTER_SPACING: 14,
  LINE_HEIGHT: 15,
  TEXT_DECORATION: 16,
  TEXT_TRANSFORM: 17,
  SCROLL_ORIENTATION: 18,
  IMAGE_SRC: 19,
  IMAGE_STRETCH: 20,
  IMAGE_TINT_COLOR: 21,
  SCROLL_BAR_INDICATOR_VISIBLE: 22,
  INCLUDE_FONT_PADDING: 23,
  LINE_SPACING_EXTRA: 24,
  ELLIPSIZE: 25,
  FORMATTED_TEXT: 26,
  HINT: 28,
  HINT_COLOR: 29,
  SECURE: 30,
  KEYBOARD_TYPE: 31,
  EDITABLE: 32,
  MAX_LENGTH: 33,
  RETURN_KEY_TYPE: 34,
  CHECKED: 35,
  OFF_BACKGROUND_COLOR: 36,
  SLIDER_VALUE: 37,
  SLIDER_MIN: 38,
  SLIDER_MAX: 39,
  BUSY: 40,
  SCROLL_LISTENER_ENABLED: 41,
  SCROLL_TO: 42,
  TEXT_FIELD_BG_COLOR: 43,
  FORMATTED_SPANS_JSON: 44,
  COLOR_TINT: 45,
  BORDER_COLOR_MASKED: 47,
  GRID_ROW_COL_PACKED: 50,
} as const;

/** Accessibility prop IDs matching `ns_a11y_prop_t` (`0x64` / `0x65`). */
export const StandardA11yProp = {
  ENABLED: 1,
  HIDDEN: 2,
  ROLE: 3,
  STATE: 4,
  LIVE_REGION: 5,
  HEADING: 6,
  LABEL: 10,
  HINT: 11,
  VALUE: 12,
  IDENTIFIER: 13,
} as const;

export function packStandardNodeFlags(subtype = 0, backendId: number = BACKEND_STANDARD): number {
  return ((backendId & 0xff) | ((subtype & 0xffffff) << 8)) >>> 0;
}

function packWord0(opcode: number, flags: number, propId: number): number {
  return ((opcode & 0xff) | ((flags & 0xff) << 8) | ((propId & 0xffff) << 16)) >>> 0;
}

/* ============================================================================
 * Built-in Override Marker (O(1) detection for zero-proxy SAB views)
 * ============================================================================ */

const SAB_BUILTIN_KEY = '_sabBuiltin' as const;

/** Mark a built-in `createNativeView` / `initNativeView` method so subclasses overriding it are detected in O(1). */
export function markSabBuiltin<T extends (...args: any[]) => any>(fn: T): T {
  (fn as unknown as Record<string, boolean>)[SAB_BUILTIN_KEY] = true;
  return fn;
}

/** Check whether a method is an un-overridden built-in compat lifecycle hook. */
export function isSabBuiltin(fn: unknown): boolean {
  return typeof fn === 'function' && (fn as unknown as Record<string, boolean>)[SAB_BUILTIN_KEY] === true;
}

/* ============================================================================
 * Segregated Transport & Native Provider Interfaces (ISP / DIP)
 * ============================================================================ */

/** Minimal N-API addon surface exposed on `globalThis.__nsExperimentNativeKernel` / `__ns_kernel_napi`. */
export interface NativeStandardKernelAddon {
  ns_kernel_create?(attachUi?: boolean): unknown;
  ns_kernel_create_ui?: () => unknown;
  ns_kernel_destroy(handle: unknown): void;
  ns_kernel_flush(handle: unknown, buffer: SharedArrayBuffer | Uint8Array): number;
  ns_kernel_get_rect?(
    handle: unknown,
    nodeId: number,
    outRect?: Float32Array,
  ): CompatRect | Float32Array;
}

/** Segregated ring flush & geometry read transport (implemented by N-API or mock test harness). */
export interface StandardSabFlushTransport {
  flush(ringBytes: Uint8Array): number;
  getRect?(nodeId: number): CompatRect | null;
  destroy?(): void;
}

/** Segregated native view hosting & lazy materialization provider (implemented by `NsAndroidRuntime`). */
export interface StandardSabNativeViewProvider {
  getNativeView?(nodeId: number): unknown;
  registerHostedView?(nativeView: unknown): number;
  setUiEventListener?(listener: unknown): void;
  hasBackend?(backendId: number): boolean;
  getRegisteredBackendNames?(): readonly string[];
  installNapiBindings?(): boolean;
  isLayoutValid?(nodeId: number): boolean;
  requestNodeLayout?(nodeId: number): void;
}

/** Target view receiving dispatched UI events (e.g. Button `'tap'`) from `NsAndroidRuntime`. */
export interface StandardSabEventTarget {
  _onSabUiEvent?(eventName: string, value?: string): void;
  _emitTap?(): void;
}

export type StandardSabAnimEventName = 'anim:start' | 'anim:finish' | 'anim:cancel';

export type StandardSabAnimListener = (
  eventName: StandardSabAnimEventName,
  value?: string,
) => void;

/** Structural ring interface allowing either `StandardSabRing` or `@ns-experiment/kernel`'s `CommandRingBuffer`. */
export interface StandardSabRingLike {
  readonly buffer: SharedArrayBuffer | ArrayBuffer;
  readonly bytes: Uint8Array;
  readonly available: number;
  push(
    opcode: number,
    nodeId: number,
    arg0?: number,
    arg1?: number,
    propId?: number,
    flags?: number,
  ): boolean;
  pushString(
    opcode: number,
    nodeId: number,
    propId: number,
    value: string,
    extraFlags?: number,
  ): boolean;
  pushBytes?(
    opcode: number,
    nodeId: number,
    propId: number,
    bytes: Uint8Array,
    extraFlags?: number,
  ): boolean;
}

/* ============================================================================
 * Self-Contained Lock-Free SAB Command Ring (`ns_cmd_ring_t` ABI-compatible)
 * ============================================================================ */

function isPowerOfTwo(n: number): boolean {
  return Number.isInteger(n) && n >= 2 && (n & (n - 1)) === 0;
}

export interface StandardSabRingOptions {
  capacity?: number;
  slabCapacity?: number;
}

/**
 * Zero-dependency SPSC command ring over `SharedArrayBuffer` (with `ArrayBuffer` fallback)
 * matching `native/kernel/include/ns_kernel.h` and `@ns-experiment/kernel`'s `CommandRingBuffer`
 * byte-for-byte.
 */
export class StandardSabRing implements StandardSabRingLike {
  readonly buffer: SharedArrayBuffer | ArrayBuffer;
  readonly bytes: Uint8Array;
  readonly header: Uint32Array;
  readonly slots: Uint32Array;
  readonly slab: Uint8Array;
  readonly capacity: number;
  readonly mask: number;
  readonly slabOffset: number;
  readonly slabCapacity: number;
  readonly isShared: boolean;

  private constructor(
    buffer: SharedArrayBuffer | ArrayBuffer,
    capacity: number,
    slabOffset: number,
    slabCapacity: number,
    isShared: boolean,
  ) {
    this.buffer = buffer;
    this.bytes = new Uint8Array(buffer);
    this.capacity = capacity;
    this.mask = capacity - 1;
    this.slabOffset = slabOffset;
    this.slabCapacity = slabCapacity;
    this.isShared = isShared;
    this.header = new Uint32Array(buffer, 0, SAB_RING_HEADER_WORDS);
    this.slots = new Uint32Array(buffer, SAB_RING_HEADER_BYTES, capacity * SAB_RING_SLOT_WORDS);
    this.slab = new Uint8Array(buffer, slabOffset, slabCapacity);
  }

  static create(options: StandardSabRingOptions = {}): StandardSabRing {
    const capacity = options.capacity ?? DEFAULT_STANDARD_RING_CAPACITY;
    const slabCapacity = options.slabCapacity ?? DEFAULT_STANDARD_SLAB_CAPACITY;
    if (!isPowerOfTwo(capacity)) {
      throw new RangeError(`Ring capacity must be a power of two >= 2, received ${capacity}`);
    }
    if (!Number.isInteger(slabCapacity) || slabCapacity < 0) {
      throw new RangeError(`Slab capacity must be a non-negative integer, received ${slabCapacity}`);
    }
    const slabOffset = SAB_RING_HEADER_BYTES + capacity * SAB_RING_SLOT_BYTES;
    const totalBytes = slabOffset + slabCapacity;
    const isShared = typeof SharedArrayBuffer !== 'undefined';
    const buffer: SharedArrayBuffer | ArrayBuffer = isShared
      ? new SharedArrayBuffer(totalBytes)
      : new ArrayBuffer(totalBytes);

    const header = new Uint32Array(buffer, 0, SAB_RING_HEADER_WORDS);
    header[RingWord.MAGIC] = SAB_RING_MAGIC;
    header[RingWord.VERSION] = SAB_RING_VERSION;
    header[RingWord.CAPACITY] = capacity >>> 0;
    header[RingWord.SLOT_BYTES] = SAB_RING_SLOT_BYTES;
    header[RingWord.SLAB_OFFSET] = slabOffset >>> 0;
    header[RingWord.SLAB_CAPACITY] = slabCapacity >>> 0;

    if (isShared) {
      Atomics.store(header, RingWord.WRITE_IDX, 0);
      Atomics.store(header, RingWord.READ_IDX, 0);
      Atomics.store(header, RingWord.DROPPED_COUNT, 0);
      Atomics.store(header, RingWord.FLAGS, 0);
      Atomics.store(header, RingWord.SLAB_WRITE_POS, 0);
      Atomics.store(header, RingWord.SLAB_RESET_EPOCH, 0);
    }

    return new StandardSabRing(buffer, capacity, slabOffset, slabCapacity, isShared);
  }

  get available(): number {
    const w = this.isShared
      ? Atomics.load(this.header, RingWord.WRITE_IDX)
      : (this.header[RingWord.WRITE_IDX] ?? 0);
    const r = this.isShared
      ? Atomics.load(this.header, RingWord.READ_IDX)
      : (this.header[RingWord.READ_IDX] ?? 0);
    return (w - r) >>> 0;
  }

  push(
    opcode: number,
    nodeId: number,
    arg0 = 0,
    arg1 = 0,
    propId = 0,
    flags = CMD_FLAG_NONE,
  ): boolean {
    const header = this.header;
    const writeIdx = this.isShared
      ? Atomics.load(header, RingWord.WRITE_IDX)
      : (header[RingWord.WRITE_IDX] ?? 0);
    const readIdx = this.isShared
      ? Atomics.load(header, RingWord.READ_IDX)
      : (header[RingWord.READ_IDX] ?? 0);
    if (((writeIdx - readIdx) >>> 0) >= this.capacity) {
      if (this.isShared) {
        Atomics.add(header, RingWord.DROPPED_COUNT, 1);
        Atomics.or(header, RingWord.FLAGS, RING_FLAG_OVERFLOW);
      } else {
        header[RingWord.DROPPED_COUNT] = ((header[RingWord.DROPPED_COUNT] ?? 0) + 1) >>> 0;
        header[RingWord.FLAGS] = ((header[RingWord.FLAGS] ?? 0) | RING_FLAG_OVERFLOW) >>> 0;
      }
      return false;
    }

    const slotBase = (writeIdx & this.mask) * SAB_RING_SLOT_WORDS;
    const slots = this.slots;
    slots[slotBase] = packWord0(opcode, flags, propId);
    slots[slotBase + 1] = nodeId >>> 0;
    slots[slotBase + 2] = arg0 >>> 0;
    slots[slotBase + 3] = arg1 >>> 0;

    const nextWrite = (writeIdx + 1) >>> 0;
    if (this.isShared) {
      Atomics.store(header, RingWord.WRITE_IDX, nextWrite);
    } else {
      header[RingWord.WRITE_IDX] = nextWrite;
    }
    return true;
  }

  /**
   * Zero-allocation UTF-8 write directly into the trailing SAB slab (ASCII fast path + full
   * UTF-8 / surrogate-pair encoding, avoiding `TextEncoder` SAB view rejections on V8).
   */
  pushString(
    opcode: number,
    nodeId: number,
    propId: number,
    value: string,
    extraFlags = CMD_FLAG_NONE,
  ): boolean {
    const header = this.header;
    const writeIdx = this.isShared
      ? Atomics.load(header, RingWord.WRITE_IDX)
      : (header[RingWord.WRITE_IDX] ?? 0);
    const readIdx = this.isShared
      ? Atomics.load(header, RingWord.READ_IDX)
      : (header[RingWord.READ_IDX] ?? 0);
    if (((writeIdx - readIdx) >>> 0) >= this.capacity) {
      if (this.isShared) {
        Atomics.add(header, RingWord.DROPPED_COUNT, 1);
        Atomics.or(header, RingWord.FLAGS, RING_FLAG_OVERFLOW);
      } else {
        header[RingWord.DROPPED_COUNT] = ((header[RingWord.DROPPED_COUNT] ?? 0) + 1) >>> 0;
        header[RingWord.FLAGS] = ((header[RingWord.FLAGS] ?? 0) | RING_FLAG_OVERFLOW) >>> 0;
      }
      return false;
    }

    const slabPos = this.isShared
      ? Atomics.load(header, RingWord.SLAB_WRITE_POS)
      : (header[RingWord.SLAB_WRITE_POS] ?? 0);
    const slabCap = this.slabCapacity;
    const slab = this.slab;

    let pos = slabPos;
    const strLen = value.length;
    for (let i = 0; i < strLen; i++) {
      let c = value.charCodeAt(i);
      if (c < 0x80) {
        if (pos >= slabCap) {
          this._markSlabOverflow();
          return false;
        }
        slab[pos++] = c;
      } else if (c < 0x800) {
        if (pos + 2 > slabCap) {
          this._markSlabOverflow();
          return false;
        }
        slab[pos++] = 0xc0 | (c >> 6);
        slab[pos++] = 0x80 | (c & 0x3f);
      } else if (c >= 0xd800 && c <= 0xdbff && i + 1 < strLen) {
        const low = value.charCodeAt(i + 1);
        if (low >= 0xdc00 && low <= 0xdfff) {
          i++;
          c = 0x10000 + (((c - 0xd800) << 10) | (low - 0xdc00));
          if (pos + 4 > slabCap) {
            this._markSlabOverflow();
            return false;
          }
          slab[pos++] = 0xf0 | (c >> 18);
          slab[pos++] = 0x80 | ((c >> 12) & 0x3f);
          slab[pos++] = 0x80 | ((c >> 6) & 0x3f);
          slab[pos++] = 0x80 | (c & 0x3f);
        } else {
          if (pos + 3 > slabCap) {
            this._markSlabOverflow();
            return false;
          }
          slab[pos++] = 0xef;
          slab[pos++] = 0xbf;
          slab[pos++] = 0xbd;
        }
      } else {
        if (pos + 3 > slabCap) {
          this._markSlabOverflow();
          return false;
        }
        slab[pos++] = 0xe0 | (c >> 12);
        slab[pos++] = 0x80 | ((c >> 6) & 0x3f);
        slab[pos++] = 0x80 | (c & 0x3f);
      }
    }

    const byteLen = pos - slabPos;
    if (this.isShared) {
      Atomics.store(header, RingWord.SLAB_WRITE_POS, pos >>> 0);
    } else {
      header[RingWord.SLAB_WRITE_POS] = pos >>> 0;
    }

    const slotBase = (writeIdx & this.mask) * SAB_RING_SLOT_WORDS;
    const slots = this.slots;
    slots[slotBase] = packWord0(opcode, extraFlags | CMD_FLAG_SLAB_PAYLOAD, propId);
    slots[slotBase + 1] = nodeId >>> 0;
    slots[slotBase + 2] = slabPos >>> 0;
    slots[slotBase + 3] = byteLen >>> 0;

    const nextWrite = (writeIdx + 1) >>> 0;
    if (this.isShared) {
      Atomics.store(header, RingWord.WRITE_IDX, nextWrite);
    } else {
      header[RingWord.WRITE_IDX] = nextWrite;
    }
    return true;
  }

  /**
   * Copy raw binary bytes (e.g. an `"NSA1"` animation program) directly into the trailing
   * SAB slab without UTF-8 encoding.
   */
  pushBytes(
    opcode: number,
    nodeId: number,
    propId: number,
    bytes: Uint8Array,
    extraFlags = CMD_FLAG_NONE,
  ): boolean {
    const header = this.header;
    const writeIdx = this.isShared
      ? Atomics.load(header, RingWord.WRITE_IDX)
      : (header[RingWord.WRITE_IDX] ?? 0);
    const readIdx = this.isShared
      ? Atomics.load(header, RingWord.READ_IDX)
      : (header[RingWord.READ_IDX] ?? 0);
    if (((writeIdx - readIdx) >>> 0) >= this.capacity) {
      if (this.isShared) {
        Atomics.add(header, RingWord.DROPPED_COUNT, 1);
        Atomics.or(header, RingWord.FLAGS, RING_FLAG_OVERFLOW);
      } else {
        header[RingWord.DROPPED_COUNT] = ((header[RingWord.DROPPED_COUNT] ?? 0) + 1) >>> 0;
        header[RingWord.FLAGS] = ((header[RingWord.FLAGS] ?? 0) | RING_FLAG_OVERFLOW) >>> 0;
      }
      return false;
    }

    const slabPos = this.isShared
      ? Atomics.load(header, RingWord.SLAB_WRITE_POS)
      : (header[RingWord.SLAB_WRITE_POS] ?? 0);
    const byteLen = bytes.byteLength;
    const nextPos = slabPos + byteLen;
    if (nextPos > this.slabCapacity) {
      this._markSlabOverflow();
      return false;
    }

    if (byteLen > 0) {
      this.slab.set(bytes, slabPos);
    }
    if (this.isShared) {
      Atomics.store(header, RingWord.SLAB_WRITE_POS, nextPos >>> 0);
    } else {
      header[RingWord.SLAB_WRITE_POS] = nextPos >>> 0;
    }

    const slotBase = (writeIdx & this.mask) * SAB_RING_SLOT_WORDS;
    const slots = this.slots;
    slots[slotBase] = packWord0(opcode, extraFlags | CMD_FLAG_SLAB_PAYLOAD, propId);
    slots[slotBase + 1] = nodeId >>> 0;
    slots[slotBase + 2] = slabPos >>> 0;
    slots[slotBase + 3] = byteLen >>> 0;

    const nextWrite = (writeIdx + 1) >>> 0;
    if (this.isShared) {
      Atomics.store(header, RingWord.WRITE_IDX, nextWrite);
    } else {
      header[RingWord.WRITE_IDX] = nextWrite;
    }
    return true;
  }

  private _markSlabOverflow(): void {
    const header = this.header;
    if (this.isShared) {
      Atomics.add(header, RingWord.DROPPED_COUNT, 1);
      Atomics.or(header, RingWord.FLAGS, RING_FLAG_OVERFLOW | RING_FLAG_SLAB_OVERFLOW);
    } else {
      header[RingWord.DROPPED_COUNT] = ((header[RingWord.DROPPED_COUNT] ?? 0) + 1) >>> 0;
      header[RingWord.FLAGS] =
        ((header[RingWord.FLAGS] ?? 0) | RING_FLAG_OVERFLOW | RING_FLAG_SLAB_OVERFLOW) >>> 0;
    }
  }
}

/* ============================================================================
 * N-API Transport Adapter
 * ============================================================================ */

export function getNativeStandardKernelAddon(): NativeStandardKernelAddon | null {
  const g = globalThis as Record<string, unknown>;
  const candidate = (g['__nsExperimentNativeKernel'] ?? g['__ns_kernel_napi']) as
    | NativeStandardKernelAddon
    | undefined;
  if (
    candidate &&
    typeof candidate === 'object' &&
    typeof candidate.ns_kernel_flush === 'function' &&
    typeof candidate.ns_kernel_destroy === 'function' &&
    (typeof candidate.ns_kernel_create_ui === 'function' ||
      typeof candidate.ns_kernel_create === 'function')
  ) {
    return candidate;
  }
  return null;
}

export class NapiStandardSabTransport implements StandardSabFlushTransport {
  private readonly addon: NativeStandardKernelAddon;
  private handle: unknown;
  private readonly rectScratch = new Float32Array(4);
  private destroyed = false;

  constructor(addon: NativeStandardKernelAddon, attachToUiRoot = true) {
    this.addon = addon;
    if (attachToUiRoot) {
      this.handle =
        typeof addon.ns_kernel_create_ui === 'function'
          ? addon.ns_kernel_create_ui()
          : addon.ns_kernel_create?.(true);
    } else {
      this.handle = addon.ns_kernel_create?.(false);
    }
  }

  flush(ringBytes: Uint8Array): number {
    if (this.destroyed || this.handle == null) {
      return 0;
    }
    return this.addon.ns_kernel_flush(this.handle, ringBytes);
  }

  getRect(nodeId: number): CompatRect | null {
    if (this.destroyed || this.handle == null || typeof this.addon.ns_kernel_get_rect !== 'function') {
      return null;
    }
    const res = this.addon.ns_kernel_get_rect(this.handle, nodeId, this.rectScratch);
    if (res instanceof Float32Array) {
      return {
        x: res[0] ?? 0,
        y: res[1] ?? 0,
        width: res[2] ?? 0,
        height: res[3] ?? 0,
      };
    }
    return res ?? null;
  }

  destroy(): void {
    if (this.destroyed) {
      return;
    }
    this.destroyed = true;
    if (this.handle != null) {
      this.addon.ns_kernel_destroy(this.handle);
      this.handle = null;
    }
  }
}

/* ============================================================================
 * Zero-Allocation Value Mapping Helpers (Standard Wire Encoding)
 * ============================================================================ */

let parsedLengthValue = 0;
let parsedLengthUnit: number = StandardLayoutUnit.AUTO;

/**
 * Parse a compat `LengthValue` into `(parsedLengthValue, parsedLengthUnit)` without allocating.
 * Percent values are normalized to `0..1` (`'80%'` -> `0.8`, `StandardLayoutUnit.PERCENT`).
 */
export function parseStandardSabLength(raw: unknown): void {
  if (raw === undefined || raw === null || raw === 'auto' || raw === '' || raw === 'none') {
    parsedLengthValue = 0;
    parsedLengthUnit = StandardLayoutUnit.AUTO;
    return;
  }
  if (typeof raw === 'number') {
    if (Number.isFinite(raw)) {
      parsedLengthValue = raw;
      parsedLengthUnit = StandardLayoutUnit.DIP;
    } else {
      parsedLengthValue = 0;
      parsedLengthUnit = StandardLayoutUnit.AUTO;
    }
    return;
  }
  if (typeof raw === 'object' && 'unit' in raw && 'value' in raw) {
    const u = raw as { unit: string; value: number };
    const v = Number(u.value);
    if (!Number.isFinite(v)) {
      parsedLengthValue = 0;
      parsedLengthUnit = StandardLayoutUnit.AUTO;
      return;
    }
    if (u.unit === '%') {
      parsedLengthValue = v;
      parsedLengthUnit = StandardLayoutUnit.PERCENT;
      return;
    }
    if (u.unit === 'px') {
      parsedLengthValue = v;
      parsedLengthUnit = StandardLayoutUnit.PX;
      return;
    }
    parsedLengthValue = v;
    parsedLengthUnit = StandardLayoutUnit.DIP;
    return;
  }

  const trimmed = String(raw).trim().toLowerCase();
  if (trimmed === '' || trimmed === 'auto' || trimmed === 'none') {
    parsedLengthValue = 0;
    parsedLengthUnit = StandardLayoutUnit.AUTO;
    return;
  }
  if (trimmed.endsWith('%')) {
    const pct = Number.parseFloat(trimmed.slice(0, -1));
    if (Number.isFinite(pct)) {
      parsedLengthValue = pct / 100;
      parsedLengthUnit = StandardLayoutUnit.PERCENT;
    } else {
      parsedLengthValue = 0;
      parsedLengthUnit = StandardLayoutUnit.AUTO;
    }
    return;
  }
  if (trimmed.endsWith('px')) {
    const px = Number.parseFloat(trimmed.slice(0, -2));
    if (Number.isFinite(px)) {
      parsedLengthValue = px;
      parsedLengthUnit = StandardLayoutUnit.PX;
    } else {
      parsedLengthValue = 0;
      parsedLengthUnit = StandardLayoutUnit.AUTO;
    }
    return;
  }
  const dip = Number.parseFloat(trimmed.replace(/(dip|dp)$/, ''));
  if (Number.isFinite(dip)) {
    parsedLengthValue = dip;
    parsedLengthUnit = StandardLayoutUnit.DIP;
  } else {
    parsedLengthValue = 0;
    parsedLengthUnit = StandardLayoutUnit.AUTO;
  }
}

/** Map compat `flexDirection` to `BACKEND_STANDARD` wire enum (`0=row, 1=row-reverse, 2=column, 3=column-reverse`). */
export function mapStandardSabFlexDirection(value: string | undefined): number {
  switch ((value ?? 'row').trim().toLowerCase()) {
    case 'row-reverse':
      return 1;
    case 'column':
      return 2;
    case 'column-reverse':
      return 3;
    case 'row':
    default:
      return 0;
  }
}

export function mapStandardSabFlexWrap(value: string | undefined): number {
  switch ((value ?? 'nowrap').trim().toLowerCase()) {
    case 'wrap':
      return 1;
    case 'wrap-reverse':
      return 2;
    case 'nowrap':
    default:
      return 0;
  }
}

export function mapStandardSabJustifyContent(value: string | undefined): number {
  switch ((value ?? 'flex-start').trim().toLowerCase()) {
    case 'flex-end':
    case 'end':
      return 1;
    case 'center':
      return 2;
    case 'space-between':
      return 3;
    case 'space-around':
      return 4;
    case 'space-evenly':
      return 5;
    case 'flex-start':
    case 'start':
    default:
      return 0;
  }
}

export function mapStandardSabAlignItems(value: string | undefined): number {
  switch ((value ?? 'stretch').trim().toLowerCase()) {
    case 'flex-start':
    case 'start':
      return 1;
    case 'flex-end':
    case 'end':
      return 2;
    case 'center':
      return 3;
    case 'baseline':
      return 4;
    case 'stretch':
    default:
      return 0;
  }
}

export function mapStandardSabAlignContent(value: string | undefined): number {
  switch ((value ?? 'stretch').trim().toLowerCase()) {
    case 'flex-start':
    case 'start':
      return 1;
    case 'flex-end':
    case 'end':
      return 2;
    case 'center':
      return 3;
    case 'space-between':
      return 4;
    case 'space-around':
      return 5;
    case 'stretch':
    default:
      return 0;
  }
}

export function mapStandardSabAlignSelf(value: string | undefined): number {
  switch ((value ?? 'auto').trim().toLowerCase()) {
    case 'stretch':
      return 1;
    case 'flex-start':
    case 'start':
      return 2;
    case 'flex-end':
    case 'end':
      return 3;
    case 'center':
      return 4;
    case 'baseline':
      return 5;
    case 'auto':
    default:
      return 0;
  }
}

export function mapStandardSabTextAlignment(value: string | undefined): number {
  switch ((value ?? 'initial').trim().toLowerCase()) {
    case 'left':
      return 1;
    case 'center':
      return 2;
    case 'right':
      return 3;
    case 'initial':
    default:
      return 0;
  }
}

export function mapStandardSabFontWeight(weight: string | number | undefined): number {
  if (weight === undefined || weight === null) {
    return 400;
  }
  if (typeof weight === 'number') {
    return Number.isFinite(weight) ? Math.round(weight) : 400;
  }
  const n = weight.trim().toLowerCase();
  switch (n) {
    case 'thin':
      return 100;
    case 'extralight':
    case 'extra-light':
      return 200;
    case 'light':
      return 300;
    case 'normal':
      return 400;
    case 'medium':
      return 500;
    case 'semibold':
    case 'semi-bold':
      return 600;
    case 'bold':
      return 700;
    case 'extrabold':
    case 'extra-bold':
      return 800;
    case 'black':
      return 900;
    default: {
      const parsed = Number.parseInt(n, 10);
      return Number.isFinite(parsed) ? parsed : 400;
    }
  }
}

export function mapStandardSabFontStyle(style: string | undefined): number {
  return (style ?? 'normal').trim().toLowerCase() === 'italic' ? 1 : 0;
}

export function mapStandardSabTextDecoration(value: string | undefined): number {
  const n = (value ?? 'none').trim().toLowerCase();
  if (n === '' || n === 'none') {
    return 0;
  }
  let mask = 0;
  if (n.indexOf('underline') !== -1) mask |= 1;
  if (n.indexOf('line-through') !== -1) mask |= 2;
  return mask;
}

export function mapStandardSabTextTransform(value: string | undefined): number {
  switch ((value ?? 'none').trim().toLowerCase()) {
    case 'capitalize':
      return 1;
    case 'uppercase':
      return 2;
    case 'lowercase':
      return 3;
    case 'none':
    case 'initial':
    default:
      return 0;
  }
}

export function mapStandardSabKeyboardType(value: string | undefined): number {
  switch ((value ?? 'text').trim().toLowerCase()) {
    case 'datetime':
      return 1;
    case 'phone':
      return 2;
    case 'number':
      return 3;
    case 'url':
      return 4;
    case 'email':
      return 5;
    case 'integer':
      return 6;
    case 'decimal':
      return 7;
    case 'text':
    default:
      return 0;
  }
}

export function mapStandardSabReturnKeyType(value: string | undefined): number {
  switch ((value ?? 'done').trim().toLowerCase()) {
    case 'next':
      return 1;
    case 'go':
      return 2;
    case 'search':
      return 3;
    case 'send':
      return 4;
    case 'done':
    default:
      return 0;
  }
}

export function mapStandardSabA11yRole(value: string | undefined): number {
  switch ((value ?? '').trim().toLowerCase()) {
    case 'button':
      return 1;
    case 'link':
      return 2;
    case 'header':
      return 3;
    case 'image':
      return 4;
    case 'imagebutton':
      return 5;
    case 'search':
      return 6;
    case 'summary':
      return 7;
    case 'statictext':
    case 'text':
      return 8;
    case 'adjustable':
      return 9;
    case 'checkbox':
      return 10;
    case 'switch':
      return 11;
    case 'radiobutton':
      return 12;
    case 'tab':
      return 13;
    case 'progressbar':
      return 14;
    case 'spinbutton':
      return 15;
    case 'playssound':
      return 16;
    case 'keyboardkey':
      return 17;
    default:
      return 0;
  }
}

/* ============================================================================
 * StandardSabSession: Ring Encoder + Coalesced Flusher + Lazy Materializer
 * ============================================================================ */

export interface StandardSabSessionOptions {
  transport: StandardSabFlushTransport;
  provider?: StandardSabNativeViewProvider | null | undefined;
  ring?: StandardSabRingLike | undefined;
  capacity?: number | undefined;
  slabCapacity?: number | undefined;
  backendId?: number | undefined;
}

export class StandardSabSession {
  readonly ring: StandardSabRingLike;
  readonly transport: StandardSabFlushTransport;
  readonly provider: StandardSabNativeViewProvider | null;
  readonly backendId: number;

  private _nextNodeId = 1;
  private _batchDepth = 0;
  private _flushScheduled = false;
  private _flushing = false;
  private _destroyed = false;
  private _uiListenerInstalled = false;
  private _eventTargets: Map<number, StandardSabEventTarget> | null = null;
  private _animListeners: Map<number, StandardSabAnimListener> | null = null;
  private _pendingLayoutRequests: Set<number> | null = null;
  private _backendAvailability: Map<number, boolean> | null = null;
  private _flushCount = 0;
  private _totalFlushedOps = 0;

  constructor(options: StandardSabSessionOptions) {
    this.transport = options.transport;
    this.provider = options.provider ?? null;
    this.backendId = options.backendId ?? BACKEND_STANDARD;
    this.ring =
      options.ring ??
      StandardSabRing.create({
        capacity: options.capacity ?? DEFAULT_STANDARD_RING_CAPACITY,
        slabCapacity: options.slabCapacity ?? DEFAULT_STANDARD_SLAB_CAPACITY,
      });
  }

  get pendingCommands(): number {
    return this.ring.available;
  }

  get flushCount(): number {
    return this._flushCount;
  }

  get totalFlushedOps(): number {
    return this._totalFlushedOps;
  }

  allocateNodeId(): number {
    const id = this._nextNodeId;
    this._nextNodeId = (id + 1) >>> 0;
    if (this._nextNodeId === 0) {
      this._nextNodeId = 1;
    }
    return id;
  }

  /** Suppress microtask scheduling during an explicit mount/batch block. */
  beginBatch(): void {
    this._batchDepth++;
  }

  /** End an explicit batch block; optionally flushes synchronously at depth 0. */
  endBatch(flushOnEnd = false): number {
    if (this._batchDepth > 0) {
      this._batchDepth--;
    }
    if (this._batchDepth === 0) {
      if (flushOnEnd) {
        return this.flush();
      }
      if (this.ring.available > 0) {
        this.scheduleFlush();
      } else if (this._pendingLayoutRequests !== null && this._pendingLayoutRequests.size > 0) {
        this._flushPendingLayoutRequests();
      }
    }
    return 0;
  }

  /** Schedule a single coalesced microtask flush if commands are pending. */
  scheduleFlush(): void {
    if (this._destroyed || this._batchDepth > 0 || this._flushScheduled) {
      return;
    }
    const hasPendingLayout =
      this._pendingLayoutRequests !== null && this._pendingLayoutRequests.size > 0;
    if (this.ring.available === 0 && !hasPendingLayout) {
      return;
    }
    this._flushScheduled = true;
    Promise.resolve().then(() => {
      this._flushScheduled = false;
      if (
        !this._destroyed &&
        (this.ring.available > 0 ||
          (this._pendingLayoutRequests !== null && this._pendingLayoutRequests.size > 0))
      ) {
        this.flush();
      }
    });
  }

  private _flushPendingLayoutRequests(): void {
    const pending = this._pendingLayoutRequests;
    if (pending === null || pending.size === 0) {
      return;
    }
    if (
      this._destroyed ||
      !this.provider ||
      typeof this.provider.requestNodeLayout !== 'function'
    ) {
      pending.clear();
      return;
    }
    const ids = Array.from(pending);
    pending.clear();
    for (let i = 0; i < ids.length; i++) {
      this.provider.requestNodeLayout(ids[i]!);
    }
  }

  /** Drain all queued SAB commands via 1 N-API + 1 JNI `executeBatch` call. */
  flush(): number {
    if (this._destroyed || this._flushing) {
      return 0;
    }
    if (this.ring.available === 0) {
      this._flushPendingLayoutRequests();
      return 0;
    }
    this._flushing = true;
    let drained = 0;
    try {
      drained = this.transport.flush(this.ring.bytes);
      if (drained > 0) {
        this._flushCount++;
        this._totalFlushedOps += drained;
      }
    } finally {
      this._flushing = false;
    }
    this._flushPendingLayoutRequests();
    return drained;
  }

  /** O(1) read barrier: flushes only when at least one command or layout request is pending. */
  flushIfPending(): number {
    if (this.ring.available > 0) {
      return this.flush();
    }
    this._flushPendingLayoutRequests();
    return 0;
  }

  /**
   * Lazy native view materialization: flushes any pending SAB commands so the node exists
   * in `NsStandardBackend`, then fetches the real `android.view.View` via `getNativeView(nodeId)`.
   */
  materializeNativeView(nodeId: number): unknown {
    if (nodeId === 0 || this._destroyed) {
      return undefined;
    }
    this.flushIfPending();
    if (this.provider && typeof this.provider.getNativeView === 'function') {
      return this.provider.getNativeView(nodeId) ?? undefined;
    }
    return undefined;
  }

  /** Register a plugin-created native `View` and emit `HOST_ADOPT_VIEW (0x66)`. */
  adoptNativeView(nodeId: number, nativeView: unknown): number {
    if (nodeId === 0 || this._destroyed) {
      return 0;
    }
    if (nativeView === null || nativeView === undefined) {
      this._push(StandardKernelOpcode.HOST_ADOPT_VIEW, nodeId, 0, 0, 0);
      return 0;
    }
    if (!this.provider || typeof this.provider.registerHostedView !== 'function') {
      return 0;
    }
    const handle = this.provider.registerHostedView(nativeView);
    this._push(StandardKernelOpcode.HOST_ADOPT_VIEW, nodeId, handle >>> 0, 0, 0);
    return handle;
  }

  /** Read computed dp bounding rect via `ns_kernel_get_rect` (zero Java proxy allocation). */
  getRect(nodeId: number): CompatRect | null {
    if (nodeId === 0 || this._destroyed || typeof this.transport.getRect !== 'function') {
      return null;
    }
    this.flushIfPending();
    return this.transport.getRect(nodeId);
  }

  /** Query layout validity on the native runtime without allocating a V8 Java proxy. */
  isLayoutValid(nodeId: number): boolean | null {
    if (
      nodeId === 0 ||
      this._destroyed ||
      !this.provider ||
      typeof this.provider.isLayoutValid !== 'function'
    ) {
      return null;
    }
    this.flushIfPending();
    return Boolean(this.provider.isLayoutValid(nodeId));
  }

  /**
   * Request native Android layout invalidation for `nodeId` without allocating a V8 Java proxy.
   *
   * When commands are already queued in the SAB ring (or an explicit batch is open), defer and
   * deduplicate the request until the next coalesced flush instead of forcing an eager
   * synchronous flush mid-batch.
   */
  requestNodeLayout(nodeId: number): boolean {
    if (
      nodeId === 0 ||
      this._destroyed ||
      !this.provider ||
      typeof this.provider.requestNodeLayout !== 'function'
    ) {
      return false;
    }
    if (this._batchDepth > 0 || this.ring.available > 0) {
      if (this._pendingLayoutRequests === null) {
        this._pendingLayoutRequests = new Set<number>();
      }
      this._pendingLayoutRequests.add(nodeId);
      if (this._batchDepth === 0 && !this._flushScheduled) {
        this.scheduleFlush();
      }
      return true;
    }
    this.provider.requestNodeLayout(nodeId);
    return true;
  }

  /** Register a JS target to receive `NsUiEventListener` events (`"tap"`, etc.) for `nodeId`. */
  registerEventTarget(nodeId: number, target: StandardSabEventTarget): void {
    if (nodeId === 0 || this._destroyed) {
      return;
    }
    if (this._eventTargets === null) {
      this._eventTargets = new Map<number, StandardSabEventTarget>();
    }
    this._eventTargets.set(nodeId, target);
    this._ensureUiEventListenerInstalled();
  }

  unregisterEventTarget(nodeId: number): void {
    this._eventTargets?.delete(nodeId);
  }

  /** Register a lifecycle listener for native animation events (`anim:start`, `anim:finish`, `anim:cancel`). */
  registerAnimationListener(animId: number, listener: StandardSabAnimListener): void {
    if (animId === 0 || this._destroyed) {
      return;
    }
    if (this._animListeners === null) {
      this._animListeners = new Map<number, StandardSabAnimListener>();
    }
    this._animListeners.set(animId >>> 0, listener);
    this._ensureUiEventListenerInstalled();
  }

  unregisterAnimationListener(animId: number): void {
    this._animListeners?.delete(animId >>> 0);
  }

  /** Dispatch a native UI event back to the JS target or animation listener registered for `nodeId`/`animId`. */
  dispatchUiEvent(nodeId: number, eventName: string, value?: string): void {
    if (
      eventName === 'anim:start' ||
      eventName === 'anim:finish' ||
      eventName === 'anim:cancel'
    ) {
      const listeners = this._animListeners;
      if (listeners && listeners.size > 0) {
        let animKey = 0;
        if (value !== undefined && value.length > 0) {
          const parsed = Number.parseInt(value, 10);
          if (Number.isInteger(parsed) && parsed > 0 && listeners.has(parsed >>> 0)) {
            animKey = parsed >>> 0;
          }
        }
        if (animKey === 0 && listeners.has(nodeId >>> 0)) {
          animKey = nodeId >>> 0;
        }
        if (animKey !== 0) {
          const listener = listeners.get(animKey);
          if (eventName === 'anim:finish' || eventName === 'anim:cancel') {
            listeners.delete(animKey);
          }
          listener?.(eventName, value);
          return;
        }
      }
    }
    const target = this._eventTargets?.get(nodeId);
    if (!target) {
      return;
    }
    if (typeof target._onSabUiEvent === 'function') {
      target._onSabUiEvent(eventName, value);
    } else if (eventName === 'tap' && typeof target._emitTap === 'function') {
      target._emitTap();
    }
  }

  private _ensureUiEventListenerInstalled(): void {
    if (this._uiListenerInstalled) {
      return;
    }
    this._uiListenerInstalled = true;
    const provider = this.provider;
    if (!provider || typeof provider.setUiEventListener !== 'function') {
      return;
    }
    const g = globalThis as Record<string, any>;
    const ListenerCtor = g['org']?.nativescript?.experiment?.NsUiEventListener;
    const session = this;
    const impl = {
      onNodeEvent(nodeId: number, eventName: string) {
        session.dispatchUiEvent(Number(nodeId), String(eventName));
      },
      onNodeValueEvent(nodeId: number, eventName: string, value: string) {
        session.dispatchUiEvent(Number(nodeId), String(eventName), String(value));
      },
    };
    try {
      provider.setUiEventListener(typeof ListenerCtor === 'function' ? new ListenerCtor(impl) : impl);
    } catch {
      try {
        provider.setUiEventListener(impl);
      } catch {
        // ignore
      }
    }
  }

  /* ---- Internal auto-flushing ring push primitives ---- */

  private _push(opcode: number, nodeId: number, arg0 = 0, arg1 = 0, propId = 0): void {
    if (this._destroyed) return;
    if (!this.ring.push(opcode, nodeId, arg0, arg1, propId, CMD_FLAG_NONE)) {
      this.flush();
      this.ring.push(opcode, nodeId, arg0, arg1, propId, CMD_FLAG_NONE);
    }
    if (this._batchDepth === 0 && !this._flushScheduled) {
      this.scheduleFlush();
    }
  }

  private _pushString(opcode: number, nodeId: number, propId: number, value: string): void {
    if (this._destroyed) return;
    if (!this.ring.pushString(opcode, nodeId, propId, value, CMD_FLAG_NONE)) {
      this.flush();
      this.ring.pushString(opcode, nodeId, propId, value, CMD_FLAG_NONE);
    }
    if (this._batchDepth === 0 && !this._flushScheduled) {
      this.scheduleFlush();
    }
  }

  private _pushBytes(opcode: number, nodeId: number, propId: number, bytes: Uint8Array): void {
    if (this._destroyed || typeof this.ring.pushBytes !== 'function') return;
    if (!this.ring.pushBytes(opcode, nodeId, propId, bytes, CMD_FLAG_NONE)) {
      this.flush();
      this.ring.pushBytes(opcode, nodeId, propId, bytes, CMD_FLAG_NONE);
    }
    if (this._batchDepth === 0 && !this._flushScheduled) {
      this.scheduleFlush();
    }
  }

  /* ---- Backend Capability Queries ---- */

  hasBackend(backendId: number): boolean {
    if (this._backendAvailability !== null && this._backendAvailability.has(backendId)) {
      return this._backendAvailability.get(backendId) === true;
    }
    let available = false;
    if (this.provider && typeof this.provider.hasBackend === 'function') {
      try {
        available = Boolean(this.provider.hasBackend(backendId));
      } catch {
        available = false;
      }
    }
    if (this._backendAvailability === null) {
      this._backendAvailability = new Map();
    }
    this._backendAvailability.set(backendId, available);
    return available;
  }

  hasMasonBackend(): boolean {
    return this.hasBackend(BACKEND_MASON);
  }

  /* ---- High-level Kernel Tree Commands ---- */

  createNode(
    nodeId: number,
    widgetOpcode: number,
    subtype = 0,
    backendId: number = this.backendId,
  ): void {
    const flags = packStandardNodeFlags(subtype, backendId);
    this._push(StandardKernelOpcode.CREATE_NODE, nodeId, widgetOpcode & 0xff, flags, 0);
  }

  destroyNode(nodeId: number): void {
    this._eventTargets?.delete(nodeId);
    this._pendingLayoutRequests?.delete(nodeId);
    this._push(StandardKernelOpcode.DESTROY_NODE, nodeId, 0, 0, 0);
  }

  appendChild(parentId: number, childId: number): void {
    this._push(StandardKernelOpcode.APPEND_CHILD, parentId, childId >>> 0, 0, 0);
  }

  insertBefore(parentId: number, childId: number, anchorId: number): void {
    this._push(StandardKernelOpcode.INSERT_BEFORE, parentId, childId >>> 0, anchorId >>> 0, 0);
  }

  removeChild(parentId: number, childId: number): void {
    this._push(StandardKernelOpcode.REMOVE_CHILD, parentId, childId >>> 0, 0, 0);
  }

  setRoot(rootId: number): void {
    this._push(StandardKernelOpcode.SET_ROOT, rootId, 0, 0, 0);
  }

  markDirty(nodeId: number): void {
    this._push(StandardKernelOpcode.MARK_DIRTY, nodeId, 0, 0, 0);
  }

  /* ---- High-level Layout Property Commands ---- */

  setLayoutF32(
    nodeId: number,
    propId: number,
    value: number,
    unit: number = StandardLayoutUnit.DIP,
  ): void {
    this._push(StandardKernelOpcode.LAYOUT_SET_F32, nodeId, compatF32ToU32(value), unit >>> 0, propId);
  }

  setLengthF32(nodeId: number, propId: number, raw: unknown): void {
    parseStandardSabLength(raw);
    this._push(
      StandardKernelOpcode.LAYOUT_SET_F32,
      nodeId,
      compatF32ToU32(parsedLengthValue),
      parsedLengthUnit >>> 0,
      propId,
    );
  }

  setLayoutI32(nodeId: number, propId: number, value: number): void {
    this._push(StandardKernelOpcode.LAYOUT_SET_I32, nodeId, (value | 0) >>> 0, 0, propId);
  }

  setLayoutStr(nodeId: number, propId: number, value: string): void {
    this._pushString(StandardKernelOpcode.LAYOUT_SET_STR, nodeId, propId, value);
  }

  applyCssBlock(nodeId: number, cssBlock: string): void {
    this._pushString(StandardKernelOpcode.APPLY_CSS_BLOCK, nodeId, 0, cssBlock);
  }

  setEdgesF32(nodeId: number, propId: number, value: number, edgeMask: number): void {
    this._push(
      StandardKernelOpcode.LAYOUT_SET_EDGES_F32,
      nodeId,
      compatF32ToU32(value),
      edgeMask >>> 0,
      propId,
    );
  }

  /**
   * Coalesce 4 edge floats (L, T, R, B) into the minimum number of SAB ops:
   * - 1 op (`mask = 0x0F`) when all 4 edges match
   * - 2 ops (`L|R = 0x05`, `T|B = 0x0A`) when symmetric horizontal/vertical
   * - 4 individual ops otherwise.
   */
  setFourEdgesF32(
    nodeId: number,
    propId: number,
    left: number,
    top: number,
    right: number,
    bottom: number,
  ): void {
    if (left === top && left === right && left === bottom) {
      this.setEdgesF32(nodeId, propId, left, StandardEdgeMask.ALL);
      return;
    }
    if (left === right && top === bottom) {
      this.setEdgesF32(nodeId, propId, left, StandardEdgeMask.HORIZONTAL);
      this.setEdgesF32(nodeId, propId, top, StandardEdgeMask.VERTICAL);
      return;
    }
    this.setEdgesF32(nodeId, propId, left, StandardEdgeMask.LEFT);
    this.setEdgesF32(nodeId, propId, top, StandardEdgeMask.TOP);
    this.setEdgesF32(nodeId, propId, right, StandardEdgeMask.RIGHT);
    this.setEdgesF32(nodeId, propId, bottom, StandardEdgeMask.BOTTOM);
  }

  /** Coalesce 4 corner radii (TL, TR, BR, BL) into 1, 2, or 4 `LAYOUT_SET_EDGES_F32` ops. */
  setFourCornerRadiiF32(
    nodeId: number,
    tl: number,
    tr: number,
    br: number,
    bl: number,
  ): void {
    if (tl === tr && tl === br && tl === bl) {
      this.setEdgesF32(nodeId, StandardLayoutF32Prop.BORDER_RADIUS, tl, StandardEdgeMask.ALL);
      return;
    }
    if (tl === br && tr === bl) {
      this.setEdgesF32(
        nodeId,
        StandardLayoutF32Prop.BORDER_RADIUS,
        tl,
        StandardEdgeMask.TOP_LEFT | StandardEdgeMask.BOTTOM_RIGHT,
      );
      this.setEdgesF32(
        nodeId,
        StandardLayoutF32Prop.BORDER_RADIUS,
        tr,
        StandardEdgeMask.TOP_RIGHT | StandardEdgeMask.BOTTOM_LEFT,
      );
      return;
    }
    this.setEdgesF32(nodeId, StandardLayoutF32Prop.BORDER_RADIUS, tl, StandardEdgeMask.TOP_LEFT);
    this.setEdgesF32(nodeId, StandardLayoutF32Prop.BORDER_RADIUS, tr, StandardEdgeMask.TOP_RIGHT);
    this.setEdgesF32(nodeId, StandardLayoutF32Prop.BORDER_RADIUS, br, StandardEdgeMask.BOTTOM_RIGHT);
    this.setEdgesF32(nodeId, StandardLayoutF32Prop.BORDER_RADIUS, bl, StandardEdgeMask.BOTTOM_LEFT);
  }

  /** Emit uniform `BORDER_COLOR (47)` or per-edge `51..54` ARGB int32. */
  setFourBorderColors(
    nodeId: number,
    leftArgb: number,
    topArgb: number,
    rightArgb: number,
    bottomArgb: number,
  ): void {
    if (leftArgb === topArgb && leftArgb === rightArgb && leftArgb === bottomArgb) {
      this.setLayoutI32(nodeId, StandardLayoutI32Prop.BORDER_COLOR, leftArgb);
      return;
    }
    this.setLayoutI32(nodeId, StandardLayoutI32Prop.BORDER_COLOR_LEFT, leftArgb);
    this.setLayoutI32(nodeId, StandardLayoutI32Prop.BORDER_COLOR_TOP, topArgb);
    this.setLayoutI32(nodeId, StandardLayoutI32Prop.BORDER_COLOR_RIGHT, rightArgb);
    this.setLayoutI32(nodeId, StandardLayoutI32Prop.BORDER_COLOR_BOTTOM, bottomArgb);
  }

  /* ---- High-level Host Commands (`0x60..0x66`) ---- */

  setBgColor(nodeId: number, argb: number): void {
    this._push(StandardKernelOpcode.HOST_SET_BG_COLOR, nodeId, (argb | 0) >>> 0, 0, 0);
  }

  setOpacity(nodeId: number, opacity: number): void {
    this._push(StandardKernelOpcode.HOST_SET_OPACITY, nodeId, compatF32ToU32(opacity), 0, 0);
  }

  setVisibility(nodeId: number, visibility: number): void {
    this._push(StandardKernelOpcode.HOST_SET_VISIBILITY, nodeId, visibility >>> 0, 0, 0);
  }

  setClip(nodeId: number, clip: boolean): void {
    this._push(StandardKernelOpcode.HOST_SET_CLIP, nodeId, clip ? 1 : 0, 0, 0);
  }

  setA11yI32(nodeId: number, propId: number, value: number): void {
    this._push(StandardKernelOpcode.HOST_SET_A11Y_I32, nodeId, (value | 0) >>> 0, 0, propId);
  }

  setA11yStr(nodeId: number, propId: number, value: string): void {
    this._pushString(StandardKernelOpcode.HOST_SET_A11Y_STR, nodeId, propId, value);
  }

  /* ---- High-level Host Transform & Animation Commands (`0x67..0x69`) ---- */

  setHostTransform(nodeId: number, propId: number, value: number, unit = 0): void {
    this._push(
      StandardKernelOpcode.HOST_SET_TRANSFORM,
      nodeId,
      compatF32ToU32(value),
      unit >>> 0,
      propId & 0xffff,
    );
  }

  submitHostAnimation(nodeId: number, kind: number, programBytes: Uint8Array): void {
    this._pushBytes(StandardKernelOpcode.HOST_ANIM_SUBMIT, nodeId, kind & 0xffff, programBytes);
  }

  controlHostAnimation(nodeId: number, action: number, animId: number, arg1 = 0): void {
    this._push(
      StandardKernelOpcode.HOST_ANIM_CONTROL,
      nodeId,
      animId >>> 0,
      arg1 >>> 0,
      action & 0xffff,
    );
  }

  /* ---- High-level Widget Commands (`0xB0..0xBB`) ---- */

  setWidgetProp(
    nodeId: number,
    widgetOpcode: number,
    propId: number,
    arg0: number,
    arg1 = 0,
  ): void {
    this._push(widgetOpcode & 0xff, nodeId, arg0 >>> 0, arg1 >>> 0, propId);
  }

  setWidgetF32(nodeId: number, widgetOpcode: number, propId: number, value: number): void {
    this._push(widgetOpcode & 0xff, nodeId, compatF32ToU32(value), 0, propId);
  }

  setWidgetStr(nodeId: number, widgetOpcode: number, propId: number, value: string): void {
    this._pushString(widgetOpcode & 0xff, nodeId, propId, value);
  }

  /**
   * Emit packed Grid cell (`WIDGET_PROP propId=50`, 2-arg so spans survive `ns_kernel.c`):
   * `arg0 = (row & 0xFFFF) | ((col & 0xFFFF) << 16)`
   * `arg1 = (rowSpan & 0xFFFF) | ((colSpan & 0xFFFF) << 16)`
   */
  setGridCell(
    nodeId: number,
    widgetOpcode: number,
    row: number,
    col: number,
    rowSpan: number,
    colSpan: number,
  ): void {
    const r = Math.max(0, row | 0) & 0xffff;
    const c = Math.max(0, col | 0) & 0xffff;
    const rs = Math.max(1, rowSpan | 0) & 0xffff;
    const cs = Math.max(1, colSpan | 0) & 0xffff;
    const arg0 = (r | (c << 16)) >>> 0;
    const arg1 = (rs | (cs << 16)) >>> 0;
    this._push(
      widgetOpcode & 0xff,
      nodeId,
      arg0,
      arg1,
      StandardWidgetProp.GRID_ROW_COL_PACKED,
    );
  }

  destroy(): void {
    if (this._destroyed) {
      return;
    }
    this._destroyed = true;
    this._eventTargets?.clear();
    this._animListeners?.clear();
    this._pendingLayoutRequests?.clear();
    this.transport.destroy?.();
  }
}

/* ============================================================================
 * Active Session Management & Convenience Functions
 * ============================================================================ */

let activeStandardSabSession: StandardSabSession | null = null;
let cachedRuntimeForSession: StandardSabNativeViewProvider | null = null;

/** Install (or clear with `null`) the active Android Standard SAB session (DI entrypoint for runtime & tests). */
export function installStandardSabSession(session: StandardSabSession | null): void {
  activeStandardSabSession = session;
  cachedRuntimeForSession = session?.provider ?? null;
}

/** Return the currently installed Standard SAB session, or `null` when headless / non-SAB. */
export function getActiveStandardSabSession(): StandardSabSession | null {
  return activeStandardSabSession;
}

/**
 * Ensure an Android Standard SAB session is initialized when N-API kernel bindings and
 * `BACKEND_STANDARD = 1` are available on the host runtime.
 *
 * Returns `null` cleanly in headless Node/Vitest environments (unless a session was explicitly
 * installed via `installStandardSabSession`).
 */
export function ensureAndroidStandardSabSession(
  runtime?: StandardSabNativeViewProvider | null,
): StandardSabSession | null {
  if (activeStandardSabSession !== null) {
    if (!runtime || cachedRuntimeForSession === runtime || cachedRuntimeForSession === null) {
      return activeStandardSabSession;
    }
  }

  let addon = getNativeStandardKernelAddon();
  if (addon === null && runtime && typeof runtime.installNapiBindings === 'function') {
    try {
      runtime.installNapiBindings();
    } catch {
      // Ignore if native library isn't loaded in this environment
    }
    addon = getNativeStandardKernelAddon();
  }

  if (addon === null) {
    return null;
  }

  if (runtime && typeof runtime.hasBackend === 'function') {
    try {
      if (!runtime.hasBackend(BACKEND_STANDARD)) {
        return null;
      }
    } catch {
      // Ignore if hasBackend throws on mock
    }
  }

  const transport = new NapiStandardSabTransport(addon, true);
  const session = new StandardSabSession({
    transport,
    provider: runtime ?? null,
    backendId: BACKEND_STANDARD,
  });
  activeStandardSabSession = session;
  cachedRuntimeForSession = runtime ?? null;
  return session;
}

/** Flush all queued Standard SAB commands synchronously (no-op if no session or ring is empty). */
export function flushStandardSab(): number {
  return activeStandardSabSession ? activeStandardSabSession.flush() : 0;
}

/** @deprecated Backward-compatible alias for `flushStandardSab`. */
export const flushLegacySab = flushStandardSab;

/** Flush and lazily materialize the real Android `View` for `nodeId` on the active session. */
export function materializeNativeView(nodeId: number): unknown {
  return activeStandardSabSession ? activeStandardSabSession.materializeNativeView(nodeId) : undefined;
}

/** Park a custom native `View` and emit `HOST_ADOPT_VIEW (0x66)` on the active session. */
export function adoptNativeView(nodeId: number, view: unknown): number {
  return activeStandardSabSession ? activeStandardSabSession.adoptNativeView(nodeId, view) : 0;
}
