/** Canonical 8-bit widget opcode for Text (0xA1). */
export const TEXT_WIDGET_OPCODE = 0xa1 as const;

/** Canonical Text widget property IDs matching native host shells and C ABI. */
export const TextProp = {
  TEXT: 1,
  FONT_SIZE: 2,
  COLOR: 3,
  TEXT_ALIGN: 4,
  MAX_LINES: 5,
} as const;

export type TextPropId = (typeof TextProp)[keyof typeof TextProp];

/** Canonical i32 values for `TextProp.TEXT_ALIGN`. */
export const TextAlign = {
  LEFT: 0,
  CENTER: 1,
  RIGHT: 2,
} as const;

export type TextAlignValue = (typeof TextAlign)[keyof typeof TextAlign];

/**
 * Minimal structural command sink accepted by `@ns-experiment/widget-text` intrinsics.
 * Generic over `TNode` so `@ns-experiment/kernel` (branded `NodeId`) satisfies it
 * under `strictFunctionTypes` while standalone test mocks work with `number`.
 */
export interface WidgetCommandSink<TNode extends number = number> {
  createNode(widgetOpcode: number, flags?: number): TNode;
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
}

const f32Scratch = new Float32Array(1);
const u32Scratch = new Uint32Array(f32Scratch.buffer);

/** Bit-casts a JS number into IEEE-754 float32 raw uint32 bits. */
export function f32ToU32(value: number): number {
  f32Scratch[0] = value;
  return u32Scratch[0]!;
}

/** Reinterprets IEEE-754 float32 raw uint32 bits as a JS number. */
export function u32ToF32(bits: number): number {
  u32Scratch[0] = bits >>> 0;
  return f32Scratch[0]!;
}

/** Allocates a native Text node (`opcode = 0xA1`). */
export function createText<TNode extends number>(
  sink: WidgetCommandSink<TNode>,
  flags = 0,
): TNode {
  return sink.createNode(TEXT_WIDGET_OPCODE, flags);
}

/** Sets UTF-8 text content via zero-copy SAB slab payload (`TextProp.TEXT`). */
export function setTextContent<TNode extends number>(
  sink: WidgetCommandSink<TNode>,
  nodeId: TNode,
  text: string,
): void {
  sink.setWidgetStringProp(nodeId, TEXT_WIDGET_OPCODE, TextProp.TEXT, text);
}

/** Sets font size in scalable points (IEEE-754 f32, `TextProp.FONT_SIZE`). */
export function setTextFontSize<TNode extends number>(
  sink: WidgetCommandSink<TNode>,
  nodeId: TNode,
  fontSize: number,
): void {
  sink.setWidgetProp(
    nodeId,
    TEXT_WIDGET_OPCODE,
    TextProp.FONT_SIZE,
    f32ToU32(fontSize),
  );
}

/** Sets text foreground color as a packed 0xRRGGBBAA uint32 (`TextProp.COLOR`). */
export function setTextColor<TNode extends number>(
  sink: WidgetCommandSink<TNode>,
  nodeId: TNode,
  rgbaColor: number,
): void {
  sink.setWidgetProp(
    nodeId,
    TEXT_WIDGET_OPCODE,
    TextProp.COLOR,
    rgbaColor >>> 0,
  );
}

/** Sets horizontal text alignment (`0=left, 1=center, 2=right`). */
export function setTextAlign<TNode extends number>(
  sink: WidgetCommandSink<TNode>,
  nodeId: TNode,
  align: TextAlignValue,
): void {
  sink.setWidgetProp(
    nodeId,
    TEXT_WIDGET_OPCODE,
    TextProp.TEXT_ALIGN,
    (align | 0) >>> 0,
  );
}

/** Sets maximum line count (i32; 0 or negative = unlimited). */
export function setTextMaxLines<TNode extends number>(
  sink: WidgetCommandSink<TNode>,
  nodeId: TNode,
  maxLines: number,
): void {
  sink.setWidgetProp(
    nodeId,
    TEXT_WIDGET_OPCODE,
    TextProp.MAX_LINES,
    (maxLines | 0) >>> 0,
  );
}

/**
 * Static AOT intrinsic lowering metadata consumed by `@nstudio/nativescript-compiler`.
 */
export const TEXT_AOT_METADATA = Object.freeze({
  packageName: '@ns-experiment/widget-text',
  opcode: TEXT_WIDGET_OPCODE,
  nativeHosts: Object.freeze({
    android: 'org.nativescript.experiment.widget.NsTextHost',
    ios: 'NsTextHost',
    macos: 'NsTextHost',
  }),
  props: Object.freeze({
    text: Object.freeze({ id: TextProp.TEXT, type: 'utf8_string' }),
    fontSize: Object.freeze({ id: TextProp.FONT_SIZE, type: 'f32' }),
    color: Object.freeze({ id: TextProp.COLOR, type: 'rgba_u32' }),
    textAlign: Object.freeze({ id: TextProp.TEXT_ALIGN, type: 'i32' }),
    maxLines: Object.freeze({ id: TextProp.MAX_LINES, type: 'i32' }),
  }),
  intrinsics: Object.freeze({
    createText: Object.freeze({ kind: 'create', opcode: TEXT_WIDGET_OPCODE }),
    setTextContent: Object.freeze({
      kind: 'string-prop',
      propId: TextProp.TEXT,
    }),
    setTextFontSize: Object.freeze({
      kind: 'prop',
      propId: TextProp.FONT_SIZE,
      encoding: 'f32',
    }),
    setTextColor: Object.freeze({
      kind: 'prop',
      propId: TextProp.COLOR,
      encoding: 'rgba_u32',
    }),
    setTextAlign: Object.freeze({
      kind: 'prop',
      propId: TextProp.TEXT_ALIGN,
      encoding: 'i32',
    }),
    setTextMaxLines: Object.freeze({
      kind: 'prop',
      propId: TextProp.MAX_LINES,
      encoding: 'i32',
    }),
  }),
});
