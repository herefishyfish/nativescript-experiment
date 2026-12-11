/** Canonical 8-bit widget opcode for Scroll (0xA3). */
export const SCROLL_WIDGET_OPCODE = 0xa3 as const;

/** Canonical Scroll widget property IDs. */
export const ScrollProp = {
  ORIENTATION: 1,
  SCROLL_OFFSET_X: 2,
  SCROLL_OFFSET_Y: 3,
  SCROLL_TO: 4,
  SHOWS_SCROLL_INDICATOR: 5,
  BOUNCES: 6,
} as const;

export type ScrollPropId = (typeof ScrollProp)[keyof typeof ScrollProp];

export const ScrollOrientation = {
  VERTICAL: 0,
  HORIZONTAL: 1,
  BOTH: 2,
} as const;

export type ScrollOrientationValue =
  (typeof ScrollOrientation)[keyof typeof ScrollOrientation];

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

export function f32ToU32(value: number): number {
  f32Scratch[0] = value;
  return u32Scratch[0]!;
}

export function u32ToF32(bits: number): number {
  u32Scratch[0] = bits >>> 0;
  return f32Scratch[0]!;
}

/** Allocates a Scroll container node (`opcode = 0xA3`). */
export function createScroll<TNode extends number>(
  sink: WidgetCommandSink<TNode>,
  orientation: ScrollOrientationValue = ScrollOrientation.VERTICAL,
  flags = 0,
): TNode {
  const nodeId = sink.createNode(SCROLL_WIDGET_OPCODE, flags);
  sink.setWidgetProp(
    nodeId,
    SCROLL_WIDGET_OPCODE,
    ScrollProp.ORIENTATION,
    (orientation | 0) >>> 0,
  );
  return nodeId;
}

/** Sets scroll orientation (`0=vertical, 1=horizontal, 2=both`). */
export function setScrollOrientation<TNode extends number>(
  sink: WidgetCommandSink<TNode>,
  nodeId: TNode,
  orientation: ScrollOrientationValue,
): void {
  sink.setWidgetProp(
    nodeId,
    SCROLL_WIDGET_OPCODE,
    ScrollProp.ORIENTATION,
    (orientation | 0) >>> 0,
  );
}

/** Sets scroll offset directly (x, y in DIPs as IEEE-754 f32). */
export function setScrollOffset<TNode extends number>(
  sink: WidgetCommandSink<TNode>,
  nodeId: TNode,
  x: number,
  y: number,
): void {
  sink.setWidgetProp(
    nodeId,
    SCROLL_WIDGET_OPCODE,
    ScrollProp.SCROLL_OFFSET_X,
    f32ToU32(x),
  );
  sink.setWidgetProp(
    nodeId,
    SCROLL_WIDGET_OPCODE,
    ScrollProp.SCROLL_OFFSET_Y,
    f32ToU32(y),
  );
}

/**
 * Scrolls to `(x, y)` with optional smooth animation (`animated ? 1 : 0`).
 * Emits `SCROLL_OFFSET_X` + `SCROLL_OFFSET_Y` followed by `SCROLL_TO` trigger
 * (`arg0 = animated ? 1 : 0`).
 */
export function scrollTo<TNode extends number>(
  sink: WidgetCommandSink<TNode>,
  nodeId: TNode,
  x: number,
  y: number,
  animated = false,
): void {
  sink.setWidgetProp(
    nodeId,
    SCROLL_WIDGET_OPCODE,
    ScrollProp.SCROLL_OFFSET_X,
    f32ToU32(x),
  );
  sink.setWidgetProp(
    nodeId,
    SCROLL_WIDGET_OPCODE,
    ScrollProp.SCROLL_OFFSET_Y,
    f32ToU32(y),
  );
  sink.setWidgetProp(
    nodeId,
    SCROLL_WIDGET_OPCODE,
    ScrollProp.SCROLL_TO,
    animated ? 1 : 0,
  );
}

/** Toggles native scrollbar / scroll indicator visibility. */
export function setShowsScrollIndicator<TNode extends number>(
  sink: WidgetCommandSink<TNode>,
  nodeId: TNode,
  visible: boolean,
): void {
  sink.setWidgetProp(
    nodeId,
    SCROLL_WIDGET_OPCODE,
    ScrollProp.SHOWS_SCROLL_INDICATOR,
    visible ? 1 : 0,
  );
}

export const SCROLL_AOT_METADATA = Object.freeze({
  packageName: '@ns-experiment/widget-scroll',
  opcode: SCROLL_WIDGET_OPCODE,
  props: Object.freeze({
    orientation: Object.freeze({ id: ScrollProp.ORIENTATION, type: 'i32' }),
    scrollOffsetX: Object.freeze({ id: ScrollProp.SCROLL_OFFSET_X, type: 'f32' }),
    scrollOffsetY: Object.freeze({ id: ScrollProp.SCROLL_OFFSET_Y, type: 'f32' }),
    scrollTo: Object.freeze({ id: ScrollProp.SCROLL_TO, type: 'bool_u32' }),
    showsScrollIndicator: Object.freeze({
      id: ScrollProp.SHOWS_SCROLL_INDICATOR,
      type: 'bool_u32',
    }),
  }),
});
