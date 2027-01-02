/**
 * Canonical ABI & Wire Protocol Constants (`BACKEND_STANDARD = 1`) for the Android Standard SAB bridge.
 *
 * Matches `native/kernel/include/ns_kernel.h`, `packages/runtime/kernel/src/abi.ts`,
 * `org.nativescript.experiment.standard.NsStandardBackend`, and `NsStandardBackendIOS.swift`.
 */

import type { CompatRect } from '../kernel-host.js';

export const SAB_RING_MAGIC = 0x4e534b31 as const;
export const SAB_RING_VERSION = 1 as const;
export const SAB_RING_HEADER_WORDS = 16 as const;
export const SAB_RING_HEADER_BYTES = 64 as const;
export const SAB_RING_SLOT_WORDS = 4 as const;
export const SAB_RING_SLOT_BYTES = 16 as const;

export const DEFAULT_STANDARD_RING_CAPACITY = 32768;
export const DEFAULT_STANDARD_SLAB_CAPACITY = 256 * 1024;

/** @internal Header word offsets for `StandardSabRing`. */
export const RingWord = {
  MAGIC: 0,
  VERSION: 1,
  CAPACITY: 2,
  SLOT_BYTES: 3,
  WRITE_IDX: 4,
  READ_IDX: 8,
  DROPPED_COUNT: 9,
  FLAGS: 10,
  SLAB_OFFSET: 12,
  SLAB_CAPACITY: 13,
  SLAB_WRITE_POS: 14,
  SLAB_RESET_EPOCH: 15,
} as const;

/** @internal Command & ring status bitflags. */
export const CMD_FLAG_NONE = 0x00;
export const CMD_FLAG_SLAB_PAYLOAD = 0x01;
export const RING_FLAG_OVERFLOW = 0x01;
export const RING_FLAG_SLAB_OVERFLOW = 0x02;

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

/** Headless Rust Mason widget opcodes (`0xA0..0xAA`) dispatched to `NsMasonBackend` (`BACKEND_MASON = 2`). */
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

/** Widget prop IDs for Mason `OP_WIDGET_TEXT` (`0xA1`) and `OP_WIDGET_BUTTON` (`0xAA`). */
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

/** Widget prop IDs for Mason `OP_WIDGET_IMAGE` (`0xA2`). */
export const MasonImageProp = {
  SRC: 1,
  SCALE_TYPE: 2,
  TINT: 3,
} as const;

/** Widget prop IDs for Mason `OP_WIDGET_INPUT` (`0xA4`). */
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
  MULTILINE: 11,
  ROWS: 12,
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

/**
 * Canonical TRBL edge/corner bitmasks for `LAYOUT_SET_EDGES_F32 (0x22)` matching
 * `@ns-experiment/kernel` `EdgeMask` (`TOP = 1, RIGHT = 2, BOTTOM = 4, LEFT = 8`).
 */
export const StandardEdgeMask = {
  TOP: 1 << 0,
  RIGHT: 1 << 1,
  BOTTOM: 1 << 2,
  LEFT: 1 << 3,
  VERTICAL: (1 << 0) | (1 << 2),
  HORIZONTAL: (1 << 1) | (1 << 3),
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

/** @internal Pack opcode, flags, and 16-bit propId into command slot word0. */
export function packWord0(opcode: number, flags: number, propId: number): number {
  return ((opcode & 0xff) | ((flags & 0xff) << 8) | ((propId & 0xffff) << 16)) >>> 0;
}

/* ============================================================================
 * Built-in Override Marker (O(1) detection for zero-proxy SAB views)
 * ============================================================================ */

const SAB_BUILTIN_KEY = '_sabBuiltin' as const;

type SabBuiltinTagged = { [SAB_BUILTIN_KEY]?: boolean };

/** Mark a built-in `createNativeView` / `initNativeView` method so subclasses overriding it are detected in O(1). */
export function markSabBuiltin<T extends (...args: never[]) => unknown>(fn: T): T {
  (fn as T & SabBuiltinTagged)[SAB_BUILTIN_KEY] = true;
  return fn;
}

/** Check whether a method is an un-overridden built-in compat lifecycle hook. */
export function isSabBuiltin(fn: unknown): boolean {
  return typeof fn === 'function' && (fn as SabBuiltinTagged)[SAB_BUILTIN_KEY] === true;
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

export interface StandardSabRingOptions {
  capacity?: number;
  slabCapacity?: number;
}
