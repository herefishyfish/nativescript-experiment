import {
  EdgeMask,
  StyleProp,
  StyleUnit,
  type AlignItems,
  type AlignSelf,
  type CommandSink,
  type DisplayMode,
  type FlexDirection,
  type JustifyContent,
  type PositionType,
} from '@ns-experiment/kernel';

/* ============================================================================
 * Ergonomic tree-shakeable layout style intrinsics targeting @ns-experiment/kernel
 * ============================================================================ */

export function setDisplay<TNode extends number>(
  sink: CommandSink<TNode>,
  nodeId: TNode,
  display: DisplayMode,
): void {
  sink.setStyleI32(nodeId, StyleProp.DISPLAY, display);
}

export function setFlexDirection<TNode extends number>(
  sink: CommandSink<TNode>,
  nodeId: TNode,
  direction: FlexDirection,
): void {
  sink.setStyleI32(nodeId, StyleProp.FLEX_DIRECTION, direction);
}

export function setJustifyContent<TNode extends number>(
  sink: CommandSink<TNode>,
  nodeId: TNode,
  justify: JustifyContent,
): void {
  sink.setStyleI32(nodeId, StyleProp.JUSTIFY_CONTENT, justify);
}

export function setAlignItems<TNode extends number>(
  sink: CommandSink<TNode>,
  nodeId: TNode,
  align: AlignItems,
): void {
  sink.setStyleI32(nodeId, StyleProp.ALIGN_ITEMS, align);
}

export function setAlignSelf<TNode extends number>(
  sink: CommandSink<TNode>,
  nodeId: TNode,
  align: AlignSelf,
): void {
  sink.setStyleI32(nodeId, StyleProp.ALIGN_SELF, align);
}

export function setPositionType<TNode extends number>(
  sink: CommandSink<TNode>,
  nodeId: TNode,
  position: PositionType,
): void {
  sink.setStyleI32(nodeId, StyleProp.POSITION_TYPE, position);
}

export function setWidth<TNode extends number>(
  sink: CommandSink<TNode>,
  nodeId: TNode,
  value: number,
  unit: StyleUnit = StyleUnit.POINTS,
): void {
  sink.setStyleF32(nodeId, StyleProp.WIDTH, value, unit);
}

export function setHeight<TNode extends number>(
  sink: CommandSink<TNode>,
  nodeId: TNode,
  value: number,
  unit: StyleUnit = StyleUnit.POINTS,
): void {
  sink.setStyleF32(nodeId, StyleProp.HEIGHT, value, unit);
}

export function setMinWidth<TNode extends number>(
  sink: CommandSink<TNode>,
  nodeId: TNode,
  value: number,
  unit: StyleUnit = StyleUnit.POINTS,
): void {
  sink.setStyleF32(nodeId, StyleProp.MIN_WIDTH, value, unit);
}

export function setMinHeight<TNode extends number>(
  sink: CommandSink<TNode>,
  nodeId: TNode,
  value: number,
  unit: StyleUnit = StyleUnit.POINTS,
): void {
  sink.setStyleF32(nodeId, StyleProp.MIN_HEIGHT, value, unit);
}

export function setMaxWidth<TNode extends number>(
  sink: CommandSink<TNode>,
  nodeId: TNode,
  value: number,
  unit: StyleUnit = StyleUnit.POINTS,
): void {
  sink.setStyleF32(nodeId, StyleProp.MAX_WIDTH, value, unit);
}

export function setMaxHeight<TNode extends number>(
  sink: CommandSink<TNode>,
  nodeId: TNode,
  value: number,
  unit: StyleUnit = StyleUnit.POINTS,
): void {
  sink.setStyleF32(nodeId, StyleProp.MAX_HEIGHT, value, unit);
}

export function setFlexGrow<TNode extends number>(
  sink: CommandSink<TNode>,
  nodeId: TNode,
  grow: number,
): void {
  sink.setStyleF32(nodeId, StyleProp.FLEX_GROW, grow, StyleUnit.POINTS);
}

export function setFlexShrink<TNode extends number>(
  sink: CommandSink<TNode>,
  nodeId: TNode,
  shrink: number,
): void {
  sink.setStyleF32(nodeId, StyleProp.FLEX_SHRINK, shrink, StyleUnit.POINTS);
}

export function setGap<TNode extends number>(
  sink: CommandSink<TNode>,
  nodeId: TNode,
  gap: number,
): void {
  sink.setStyleF32(nodeId, StyleProp.GAP, gap, StyleUnit.POINTS);
}

export function setMargin<TNode extends number>(
  sink: CommandSink<TNode>,
  nodeId: TNode,
  value: number,
  edgeMask: number = EdgeMask.ALL,
): void {
  sink.setStyleEdgesF32(nodeId, StyleProp.MARGIN, value, edgeMask);
}

export function setPadding<TNode extends number>(
  sink: CommandSink<TNode>,
  nodeId: TNode,
  value: number,
  edgeMask: number = EdgeMask.ALL,
): void {
  sink.setStyleEdgesF32(nodeId, StyleProp.PADDING, value, edgeMask);
}
