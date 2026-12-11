/** Canonical 8-bit widget opcode for View (0xA0). */
export const VIEW_WIDGET_OPCODE = 0xa0 as const;

/** Canonical View widget property IDs matching native host shells and C ABI. */
export const ViewProp = {
  CORNER_RADIUS: 1,
  BORDER_WIDTH: 2,
  BORDER_COLOR: 3,
} as const;

export type ViewPropId = (typeof ViewProp)[keyof typeof ViewProp];

/**
 * Minimal structural command sink accepted by `@ns-experiment/widget-view` intrinsics.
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

/** Allocates a native View node (`opcode = 0xA0`). */
export function createView<TNode extends number>(
  sink: WidgetCommandSink<TNode>,
  flags = 0,
): TNode {
  return sink.createNode(VIEW_WIDGET_OPCODE, flags);
}

/** Sets the View's corner radius in density-independent pixels (IEEE-754 f32). */
export function setViewCornerRadius<TNode extends number>(
  sink: WidgetCommandSink<TNode>,
  nodeId: TNode,
  radius: number,
): void {
  sink.setWidgetProp(
    nodeId,
    VIEW_WIDGET_OPCODE,
    ViewProp.CORNER_RADIUS,
    f32ToU32(radius),
  );
}

/** Sets the View's border stroke width (IEEE-754 f32). */
export function setViewBorderWidth<TNode extends number>(
  sink: WidgetCommandSink<TNode>,
  nodeId: TNode,
  width: number,
): void {
  sink.setWidgetProp(
    nodeId,
    VIEW_WIDGET_OPCODE,
    ViewProp.BORDER_WIDTH,
    f32ToU32(width),
  );
}

/** Sets the View's border color as a packed 0xRRGGBBAA uint32. */
export function setViewBorderColor<TNode extends number>(
  sink: WidgetCommandSink<TNode>,
  nodeId: TNode,
  rgbaColor: number,
): void {
  sink.setWidgetProp(
    nodeId,
    VIEW_WIDGET_OPCODE,
    ViewProp.BORDER_COLOR,
    rgbaColor >>> 0,
  );
}

/** Sets both border width (f32) and border color (rgba u32) on a View node. */
export function setViewBorder<TNode extends number>(
  sink: WidgetCommandSink<TNode>,
  nodeId: TNode,
  width: number,
  rgbaColor: number,
): void {
  sink.setWidgetProp(
    nodeId,
    VIEW_WIDGET_OPCODE,
    ViewProp.BORDER_WIDTH,
    f32ToU32(width),
  );
  sink.setWidgetProp(
    nodeId,
    VIEW_WIDGET_OPCODE,
    ViewProp.BORDER_COLOR,
    rgbaColor >>> 0,
  );
}

/**
 * Static AOT intrinsic lowering metadata consumed by `@nstudio/nativescript-compiler`
 * to emit direct Swift/Kotlin/C++ host calls bypassing the SAB command queue.
 */
export const VIEW_AOT_METADATA = Object.freeze({
  packageName: '@ns-experiment/widget-view',
  opcode: VIEW_WIDGET_OPCODE,
  nativeHosts: Object.freeze({
    android: 'org.nativescript.experiment.widget.NsViewHost',
    ios: 'NsViewHost',
    macos: 'NsViewHost',
  }),
  props: Object.freeze({
    cornerRadius: Object.freeze({ id: ViewProp.CORNER_RADIUS, type: 'f32' }),
    borderWidth: Object.freeze({ id: ViewProp.BORDER_WIDTH, type: 'f32' }),
    borderColor: Object.freeze({ id: ViewProp.BORDER_COLOR, type: 'rgba_u32' }),
  }),
  intrinsics: Object.freeze({
    createView: Object.freeze({ kind: 'create', opcode: VIEW_WIDGET_OPCODE }),
    setViewCornerRadius: Object.freeze({
      kind: 'prop',
      propId: ViewProp.CORNER_RADIUS,
      encoding: 'f32',
    }),
    setViewBorderWidth: Object.freeze({
      kind: 'prop',
      propId: ViewProp.BORDER_WIDTH,
      encoding: 'f32',
    }),
    setViewBorderColor: Object.freeze({
      kind: 'prop',
      propId: ViewProp.BORDER_COLOR,
      encoding: 'rgba_u32',
    }),
    setViewBorder: Object.freeze({
      kind: 'multi-prop',
      propIds: Object.freeze([ViewProp.BORDER_WIDTH, ViewProp.BORDER_COLOR]),
    }),
  }),
});
