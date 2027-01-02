/**
 * MASON_BATCH_PROTOCOL v1 — canonical wire constants, enums, UTF-8 helpers, and mappers.
 *
 * Wire layout (1-to-1 mirror of `@triniwiz/mason-core` `batch-encoder.ts` & Rust `mason-core::batch`):
 * - Header (8B): `[u32 magic = 0x4D424154 ("MBAT")][u16 version = 1][u16 reserved = 0]`
 * - Record header (8B): `[u8 opcode][u8 flags][u16 extra][u32 node_id]`
 * - Followed by opcode-specific payload padded to a 4-byte boundary.
 * - UTF-8 strings are stored deduplicated in a separate string slab referenced by `(str_offset, str_len)`.
 *
 * Shared single source of truth across Windows (`NsMasonBatchWinUIBackend` -> `NativeScript.Mason.dll`),
 * Android (`NsMasonBatchAndroid` -> `masonkit-release.aar`),
 * Linux (`MasonLinuxBatchBridge` -> `libmasonkit.so`), and
 * iOS/macOS (`NsMasonBatchIOS` / `MasonBatchExecutor` -> `Mason.xcframework`).
 */

export const MASON_BATCH_MAGIC = 0x4d424154 as const; // "MBAT"
export const MASON_BATCH_VERSION = 1 as const;
export const MASON_BATCH_HEADER_SIZE = 8 as const;
export const MASON_BATCH_RECORD_HEADER_SIZE = 8 as const;

export const MASON_STYLE_BUFFER_SIZE = 920 as const;
export const MASON_STYLE_REF_COUNT_START = 320 as const;
export const MASON_STYLE_REF_COUNT_END = 324 as const;

export const MasonBatchOpcode = {
  OP_CREATE_NODE: 0x01,
  OP_DESTROY_NODE: 0x02,
  OP_INSERT_CHILD: 0x03,
  OP_REMOVE_CHILD: 0x04,
  OP_WRITE_STYLE_BYTES: 0x05,
  OP_COMMIT_STYLE: 0x06,
  OP_APPLY_CSS_DECLS: 0x07,
  OP_SET_TEXT: 0x08,
  OP_SET_IMAGE_SRC: 0x09,
  OP_SET_SCROLL_OPTIONS: 0x0a,
  OP_SET_INPUT_PROP: 0x0b,
  OP_SET_EVENT_MASK: 0x0c,
  OP_LAYOUT_ROOT: 0x0d,
  OP_SET_PSEUDO_STATE: 0x0e,
  OP_SET_ARIA: 0x0f,
} as const;
export type MasonBatchOpcode = (typeof MasonBatchOpcode)[keyof typeof MasonBatchOpcode];
export type MasonBatchOpcodeValue = MasonBatchOpcode;

export const MasonBatchNodeKind = {
  View: 0,
  Text: 1,
  TextNode: 2,
  Image: 3,
  Scroll: 4,
  Button: 5,
  Input: 6,
  TextArea: 7,
  List: 8,
  Li: 9,
  Br: 10,
  Foreign: 11,
} as const;
export type MasonBatchNodeKind = (typeof MasonBatchNodeKind)[keyof typeof MasonBatchNodeKind];
export type MasonBatchNodeKindValue = MasonBatchNodeKind;

export const MasonBatchNodeFlag = {
  None: 0,
  IsAnonymous: 1 << 0,
} as const;
export type MasonBatchNodeFlag = (typeof MasonBatchNodeFlag)[keyof typeof MasonBatchNodeFlag];

export const MasonBatchScrollFlag = {
  None: 0,
  ScrollX: 1 << 0,
  ScrollY: 1 << 1,
  ShowIndicator: 1 << 2,
} as const;
export type MasonBatchScrollFlag = (typeof MasonBatchScrollFlag)[keyof typeof MasonBatchScrollFlag];

export const MasonBatchScrollExtra = {
  None: 0,
  ApplyScrollTo: 1 << 0,
  Animated: 1 << 1,
} as const;
export type MasonBatchScrollExtra = (typeof MasonBatchScrollExtra)[keyof typeof MasonBatchScrollExtra];

export const MasonBatchInputProp = {
  Value: 1,
  Placeholder: 2,
  Disabled: 3,
  Readonly: 4,
  Secure: 5,
  Multiline: 6,
  MaxLength: 7,
  Checked: 8,
  Focus: 9,
} as const;
export type MasonBatchInputProp = (typeof MasonBatchInputProp)[keyof typeof MasonBatchInputProp];
export type MasonBatchInputPropValue = MasonBatchInputProp;

export const MasonBatchEventBit = {
  None: 0,
  TapClick: 1 << 0,
  Pointer: 1 << 1,
  Hover: 1 << 2,
  InputChange: 1 << 3,
  FocusBlur: 1 << 4,
  Scroll: 1 << 5,
  Layout: 1 << 6,
  Key: 1 << 7,
} as const;
export type MasonBatchEventBit = (typeof MasonBatchEventBit)[keyof typeof MasonBatchEventBit];

/** Alias for `MasonBatchEventBit` matching `@triniwiz/mason-core`. */
export const MasonBatchEventMask = MasonBatchEventBit;
export type MasonBatchEventMask = MasonBatchEventBit;

/** Pseudo-class bitmask for `OP_SET_PSEUDO_STATE (0x0E)`. */
export const MasonBatchPseudoState = {
  None: 0,
  Hover: 1 << 0,
  Active: 1 << 1,
  Focus: 1 << 2,
  FocusWithin: 1 << 3,
  FocusVisible: 1 << 4,
  Enabled: 1 << 5,
  Disabled: 1 << 6,
  Checked: 1 << 7,
} as const;
export type MasonBatchPseudoState = (typeof MasonBatchPseudoState)[keyof typeof MasonBatchPseudoState];

/** Shared `OP_SET_ARIA` prop IDs pinned identically across TS, Rust, Windows, Linux, Android, and iOS. */
export const MasonBatchAriaProp = {
  Label: 1,
  Role: 2,
  Checked: 3,
  Disabled: 4,
  Expanded: 5,
  Hidden: 6,
  Selected: 7,
  Live: 8,
  ValueMin: 9,
  ValueMax: 10,
  ValueNow: 11,
  ValueText: 12,
} as const;
export type MasonBatchAriaProp = (typeof MasonBatchAriaProp)[keyof typeof MasonBatchAriaProp];
export type MasonBatchAriaPropValue = MasonBatchAriaProp;

export interface MasonBatchResult {
  readonly commands: Uint8Array;
  readonly strings: Uint8Array;
  readonly commandCount: number;
}

const textEncoder = typeof TextEncoder !== 'undefined' ? new TextEncoder() : null;
const textDecoder = typeof TextDecoder !== 'undefined' ? new TextDecoder('utf-8', { fatal: true }) : null;

export function encodeUtf8(value: string): Uint8Array {
  if (textEncoder) return textEncoder.encode(value);
  const bytes: number[] = [];
  for (let i = 0; i < value.length; i++) {
    let code = value.charCodeAt(i);
    if (code >= 0xd800 && code <= 0xdbff) {
      if (i + 1 < value.length) {
        const next = value.charCodeAt(i + 1);
        if (next >= 0xdc00 && next <= 0xdfff) {
          code = ((code - 0xd800) << 10) + (next - 0xdc00) + 0x10000;
          i++;
        } else {
          code = 0xfffd;
        }
      } else {
        code = 0xfffd;
      }
    } else if (code >= 0xdc00 && code <= 0xdfff) {
      code = 0xfffd;
    }
    if (code < 0x80) {
      bytes.push(code);
    } else if (code < 0x800) {
      bytes.push(0xc0 | (code >> 6), 0x80 | (code & 0x3f));
    } else if (code < 0x10000) {
      bytes.push(0xe0 | (code >> 12), 0x80 | ((code >> 6) & 0x3f), 0x80 | (code & 0x3f));
    } else {
      bytes.push(
        0xf0 | (code >> 18),
        0x80 | ((code >> 12) & 0x3f),
        0x80 | ((code >> 6) & 0x3f),
        0x80 | (code & 0x3f),
      );
    }
  }
  return new Uint8Array(bytes);
}

export function decodeUtf8Fallback(bytes: Uint8Array): string {
  let out = '';
  let i = 0;
  const len = bytes.length;
  while (i < len) {
    const b0 = bytes[i++]!;
    if (b0 < 0x80) {
      out += String.fromCharCode(b0);
    } else if (b0 >= 0xc2 && b0 <= 0xdf) {
      if (i >= len) throw new TypeError('Invalid UTF-8: truncated 2-byte sequence');
      const b1 = bytes[i++]!;
      if ((b1 & 0xc0) !== 0x80) throw new TypeError('Invalid UTF-8: invalid continuation byte');
      out += String.fromCharCode(((b0 & 0x1f) << 6) | (b1 & 0x3f));
    } else if (b0 >= 0xe0 && b0 <= 0xef) {
      if (i + 1 >= len) throw new TypeError('Invalid UTF-8: truncated 3-byte sequence');
      const b1 = bytes[i++]!;
      const b2 = bytes[i++]!;
      if ((b1 & 0xc0) !== 0x80 || (b2 & 0xc0) !== 0x80) {
        throw new TypeError('Invalid UTF-8: invalid continuation byte');
      }
      if (b0 === 0xe0 && b1 < 0xa0) throw new TypeError('Invalid UTF-8: overlong 3-byte sequence');
      if (b0 === 0xed && b1 >= 0xa0) throw new TypeError('Invalid UTF-8: UTF-16 surrogate code point');
      out += String.fromCharCode(((b0 & 0x0f) << 12) | ((b1 & 0x3f) << 6) | (b2 & 0x3f));
    } else if (b0 >= 0xf0 && b0 <= 0xf4) {
      if (i + 2 >= len) throw new TypeError('Invalid UTF-8: truncated 4-byte sequence');
      const b1 = bytes[i++]!;
      const b2 = bytes[i++]!;
      const b3 = bytes[i++]!;
      if ((b1 & 0xc0) !== 0x80 || (b2 & 0xc0) !== 0x80 || (b3 & 0xc0) !== 0x80) {
        throw new TypeError('Invalid UTF-8: invalid continuation byte');
      }
      if (b0 === 0xf0 && b1 < 0x90) throw new TypeError('Invalid UTF-8: overlong 4-byte sequence');
      if (b0 === 0xf4 && b1 >= 0x90) throw new TypeError('Invalid UTF-8: code point above U+10FFFF');
      const cp =
        (((b0 & 0x07) << 18) | ((b1 & 0x3f) << 12) | ((b2 & 0x3f) << 6) | (b3 & 0x3f)) - 0x10000;
      out += String.fromCharCode(0xd800 + (cp >> 10), 0xdc00 + (cp & 0x3ff));
    } else {
      throw new TypeError(`Invalid UTF-8 lead byte: 0x${b0.toString(16)}`);
    }
  }
  return out;
}

export function decodeUtf8(bytes: Uint8Array): string {
  if (textDecoder) return textDecoder.decode(bytes);
  return decodeUtf8Fallback(bytes);
}

export function validateStyleWriteRange(styleOffset: number, byteLen: number): void {
  if (
    !Number.isInteger(styleOffset) ||
    !Number.isInteger(byteLen) ||
    styleOffset < 0 ||
    byteLen < 0 ||
    styleOffset + byteLen > MASON_STYLE_BUFFER_SIZE
  ) {
    throw new RangeError(
      `MasonBatch OP_WRITE_STYLE_BYTES range [${styleOffset}..${styleOffset + byteLen}) exceeds style buffer size ${MASON_STYLE_BUFFER_SIZE}`,
    );
  }
  if (
    byteLen > 0 &&
    styleOffset < MASON_STYLE_REF_COUNT_END &&
    styleOffset + byteLen > MASON_STYLE_REF_COUNT_START
  ) {
    throw new RangeError(
      `MasonBatch OP_WRITE_STYLE_BYTES range [${styleOffset}..${styleOffset + byteLen}) overlaps reserved REF_COUNT [${MASON_STYLE_REF_COUNT_START}..${MASON_STYLE_REF_COUNT_END})`,
    );
  }
}

export function align4(n: number): number {
  return (n + 3) & ~3;
}

/** Map a Mason SAB widget opcode (`0xA0..0xFE`) onto `MASON_BATCH_PROTOCOL v1` `MasonBatchNodeKind`. */
export function mapMasonOpcodeToBatchKind(opcode: number): MasonBatchNodeKindValue {
  switch (opcode) {
    case 0xa0:
      return MasonBatchNodeKind.View;
    case 0xa1:
      return MasonBatchNodeKind.Text;
    case 0xa2:
      return MasonBatchNodeKind.Image;
    case 0xa3:
      return MasonBatchNodeKind.Scroll;
    case 0xa4:
      return MasonBatchNodeKind.Input;
    case 0xa5:
      return MasonBatchNodeKind.TextArea;
    case 0xaa:
      return MasonBatchNodeKind.Button;
    case 0xfe:
      return MasonBatchNodeKind.Foreign;
    default:
      return MasonBatchNodeKind.View;
  }
}

/** Translate compat `MasonEventMask` bits onto `MASON_BATCH_PROTOCOL v1` `MasonBatchEventMask`. */
export function translateMasonEventMaskToBatch(v2Mask: number): number {
  let m = 0;
  if ((v2Mask & (1 << 0)) !== 0) m |= MasonBatchEventMask.TapClick;
  if ((v2Mask & ((1 << 1) | (1 << 9) | (1 << 4))) !== 0) m |= MasonBatchEventMask.Pointer;
  if ((v2Mask & (1 << 2)) !== 0) m |= MasonBatchEventMask.Hover;
  if ((v2Mask & (1 << 6)) !== 0) m |= MasonBatchEventMask.InputChange | MasonBatchEventMask.Key;
  if ((v2Mask & (1 << 7)) !== 0) m |= MasonBatchEventMask.FocusBlur;
  if ((v2Mask & ((1 << 5) | (1 << 3))) !== 0) m |= MasonBatchEventMask.Scroll;
  if ((v2Mask & (1 << 8)) !== 0) m |= MasonBatchEventMask.Layout;
  return m;
}

/** Convert a View's active CSS pseudo-class set into the `OP_SET_PSEUDO_STATE` u16 bitmask. */
export function computeMasonPseudoMask(pseudoClasses: ReadonlySet<string>): number {
  let mask = 0;
  if (pseudoClasses.has('hover')) mask |= MasonBatchPseudoState.Hover;
  if (pseudoClasses.has('active')) mask |= MasonBatchPseudoState.Active;
  if (pseudoClasses.has('focus')) mask |= MasonBatchPseudoState.Focus;
  if (pseudoClasses.has('focus-within')) mask |= MasonBatchPseudoState.FocusWithin;
  if (pseudoClasses.has('focus-visible')) mask |= MasonBatchPseudoState.FocusVisible;
  if (pseudoClasses.has('enabled')) mask |= MasonBatchPseudoState.Enabled;
  if (pseudoClasses.has('disabled')) mask |= MasonBatchPseudoState.Disabled;
  if (pseudoClasses.has('checked')) mask |= MasonBatchPseudoState.Checked;
  return mask;
}

const ARIA_ATTR_TO_BATCH_PROP: Readonly<Record<string, MasonBatchAriaPropValue>> = {
  'aria-label': MasonBatchAriaProp.Label,
  role: MasonBatchAriaProp.Role,
  'aria-checked': MasonBatchAriaProp.Checked,
  'aria-disabled': MasonBatchAriaProp.Disabled,
  'aria-expanded': MasonBatchAriaProp.Expanded,
  'aria-hidden': MasonBatchAriaProp.Hidden,
  'aria-selected': MasonBatchAriaProp.Selected,
  'aria-live': MasonBatchAriaProp.Live,
  'aria-valuemin': MasonBatchAriaProp.ValueMin,
  'aria-valuemax': MasonBatchAriaProp.ValueMax,
  'aria-valuenow': MasonBatchAriaProp.ValueNow,
  'aria-valuetext': MasonBatchAriaProp.ValueText,
};

/** Maps a normalized W3C ARIA attribute name (`role`, `aria-*`) onto `MasonBatchAriaProp`, or `0` if unmapped. */
export function mapAriaAttrToBatchProp(attr: string): number {
  return ARIA_ATTR_TO_BATCH_PROP[attr.trim().toLowerCase()] ?? 0;
}
