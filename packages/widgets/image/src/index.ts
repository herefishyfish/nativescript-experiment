/** Canonical 8-bit widget opcode for Image (0xA2). */
export const IMAGE_WIDGET_OPCODE = 0xa2 as const;

/** Canonical Image widget property IDs matching native host shells and C ABI. */
export const ImageProp = {
  SRC: 1,
  STRETCH: 2,
  TINT_COLOR: 3,
} as const;

export type ImagePropId = (typeof ImageProp)[keyof typeof ImageProp];

/** Canonical i32 values for `ImageProp.STRETCH`. */
export const ImageStretch = {
  NONE: 0,
  ASPECT_FIT: 1,
  ASPECT_FILL: 2,
  FILL: 3,
} as const;

export type ImageStretchValue =
  (typeof ImageStretch)[keyof typeof ImageStretch];

/**
 * Minimal structural command sink accepted by `@ns-experiment/widget-image` intrinsics.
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

/** Allocates a native Image node (`opcode = 0xA2`). */
export function createImage<TNode extends number>(
  sink: WidgetCommandSink<TNode>,
  flags = 0,
): TNode {
  return sink.createNode(IMAGE_WIDGET_OPCODE, flags);
}

/** Sets UTF-8 image source URI/resource path via zero-copy SAB slab (`ImageProp.SRC`). */
export function setImageSrc<TNode extends number>(
  sink: WidgetCommandSink<TNode>,
  nodeId: TNode,
  src: string,
): void {
  sink.setWidgetStringProp(nodeId, IMAGE_WIDGET_OPCODE, ImageProp.SRC, src);
}

/** Sets image scaling / stretch mode (`0=none, 1=aspectFit, 2=aspectFill, 3=fill`). */
export function setImageStretch<TNode extends number>(
  sink: WidgetCommandSink<TNode>,
  nodeId: TNode,
  stretch: ImageStretchValue,
): void {
  sink.setWidgetProp(
    nodeId,
    IMAGE_WIDGET_OPCODE,
    ImageProp.STRETCH,
    (stretch | 0) >>> 0,
  );
}

/** Sets image tint color as a packed 0xRRGGBBAA uint32 (`ImageProp.TINT_COLOR`; 0 clears tint). */
export function setImageTintColor<TNode extends number>(
  sink: WidgetCommandSink<TNode>,
  nodeId: TNode,
  rgbaColor: number,
): void {
  sink.setWidgetProp(
    nodeId,
    IMAGE_WIDGET_OPCODE,
    ImageProp.TINT_COLOR,
    rgbaColor >>> 0,
  );
}

/**
 * Static AOT intrinsic lowering metadata consumed by `@nstudio/nativescript-compiler`.
 */
export const IMAGE_AOT_METADATA = Object.freeze({
  packageName: '@ns-experiment/widget-image',
  opcode: IMAGE_WIDGET_OPCODE,
  nativeHosts: Object.freeze({
    android: 'org.nativescript.experiment.widget.NsImageHost',
    ios: 'NsImageHost',
    macos: 'NsImageHost',
  }),
  props: Object.freeze({
    src: Object.freeze({ id: ImageProp.SRC, type: 'utf8_string' }),
    stretch: Object.freeze({ id: ImageProp.STRETCH, type: 'i32' }),
    tintColor: Object.freeze({ id: ImageProp.TINT_COLOR, type: 'rgba_u32' }),
  }),
  intrinsics: Object.freeze({
    createImage: Object.freeze({ kind: 'create', opcode: IMAGE_WIDGET_OPCODE }),
    setImageSrc: Object.freeze({
      kind: 'string-prop',
      propId: ImageProp.SRC,
    }),
    setImageStretch: Object.freeze({
      kind: 'prop',
      propId: ImageProp.STRETCH,
      encoding: 'i32',
    }),
    setImageTintColor: Object.freeze({
      kind: 'prop',
      propId: ImageProp.TINT_COLOR,
      encoding: 'rgba_u32',
    }),
  }),
});
