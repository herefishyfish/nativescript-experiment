import {
  AlignItems,
  AlignSelf,
  DisplayMode,
  EdgeMask,
  FlexDirection,
  FlexWrap,
  JustifyContent,
  PositionType,
  StyleUnit,
  type NodeId,
  type Rect,
} from '@ns-experiment/kernel';

export interface MeasureOutput {
  readonly width: number;
  readonly height: number;
}

/**
 * Intrinsic measurement callback for leaf widgets (Text, Image, custom canvas)
 * matching MasonKit's `mason_node_set_context` measure signature.
 *
 * `knownWidth`/`knownHeight` and `availableWidth`/`availableHeight` are `NaN`
 * when unconstrained along that axis.
 */
export type MeasureFunc = (
  nodeId: NodeId,
  knownWidth: number,
  knownHeight: number,
  availableWidth: number,
  availableHeight: number,
) => MeasureOutput;

export interface MasonLayoutOptions {
  /** Optional fallback measure callback invoked for nodes with a given widgetOpcode when no per-node measure callback is registered. */
  defaultMeasureByOpcode?: ReadonlyMap<number, MeasureFunc> | undefined;
}

export interface DimensionValue {
  unit: StyleUnit;
  value: number;
}

export interface EdgesValue {
  top: number;
  right: number;
  bottom: number;
  left: number;
}

export interface InsetValue {
  top: number | null;
  right: number | null;
  bottom: number | null;
  left: number | null;
}

export interface NodeStyle {
  display: DisplayMode;
  flexDirection: FlexDirection;
  flexWrap: FlexWrap;
  justifyContent: JustifyContent;
  alignItems: AlignItems;
  alignSelf: AlignSelf;
  positionType: PositionType;
  width: DimensionValue;
  height: DimensionValue;
  minWidth: DimensionValue;
  minHeight: DimensionValue;
  maxWidth: DimensionValue;
  maxHeight: DimensionValue;
  flexGrow: number;
  flexShrink: number;
  flexBasis: DimensionValue;
  rowGap: number;
  columnGap: number;
  aspectRatio: number | null;
  margin: EdgesValue;
  padding: EdgesValue;
  border: EdgesValue;
  inset: InsetValue;
}

export interface MasonNodeRecord {
  id: NodeId;
  widgetOpcode: number;
  children: NodeId[];
  style: NodeStyle;
  rect: { x: number; y: number; width: number; height: number };
  measure: MeasureFunc | null;
  gridTemplateColumns: string | null;
}

export interface FlexItem {
  node: MasonNodeRecord;
  baseMain: number;
  finalMain: number;
  finalCross: number;
  marginMainStart: number;
  marginMainEnd: number;
  marginCrossStart: number;
  marginCrossEnd: number;
  explicitCross: number | null;
  flexGrow: number;
  flexShrink: number;
}

export interface LayoutCallbacks {
  getNode(nodeId: NodeId): MasonNodeRecord | undefined;
  zeroSubtree(node: MasonNodeRecord): void;
  measureNode(
    node: MasonNodeRecord,
    knownWidth: number | null,
    knownHeight: number | null,
    availWidth: number,
    availHeight: number,
  ): MeasureOutput;
  layoutChildren(container: MasonNodeRecord, width: number, height: number): void;
}

export const ZERO_RECT: Rect = Object.freeze({ x: 0, y: 0, width: 0, height: 0 });

export function createDefaultStyle(): NodeStyle {
  return {
    display: DisplayMode.FLEX,
    flexDirection: FlexDirection.COLUMN,
    flexWrap: FlexWrap.NO_WRAP,
    justifyContent: JustifyContent.FLEX_START,
    alignItems: AlignItems.STRETCH,
    alignSelf: AlignSelf.AUTO,
    positionType: PositionType.RELATIVE,
    width: { unit: StyleUnit.AUTO, value: 0 },
    height: { unit: StyleUnit.AUTO, value: 0 },
    minWidth: { unit: StyleUnit.AUTO, value: 0 },
    minHeight: { unit: StyleUnit.AUTO, value: 0 },
    maxWidth: { unit: StyleUnit.AUTO, value: 0 },
    maxHeight: { unit: StyleUnit.AUTO, value: 0 },
    flexGrow: 0,
    flexShrink: 1,
    flexBasis: { unit: StyleUnit.AUTO, value: 0 },
    rowGap: 0,
    columnGap: 0,
    aspectRatio: null,
    margin: { top: 0, right: 0, bottom: 0, left: 0 },
    padding: { top: 0, right: 0, bottom: 0, left: 0 },
    border: { top: 0, right: 0, bottom: 0, left: 0 },
    inset: { top: null, right: null, bottom: null, left: null },
  };
}

export function resolveDimension(dim: DimensionValue, parentBasis: number): number | null {
  switch (dim.unit) {
    case StyleUnit.POINTS:
      return dim.value;
    case StyleUnit.PERCENT:
      return Number.isFinite(parentBasis) ? (dim.value / 100) * parentBasis : null;
    case StyleUnit.AUTO:
    default:
      return null;
  }
}

export function clampSize(
  value: number,
  minDim: DimensionValue,
  maxDim: DimensionValue,
  parentBasis: number,
): number {
  let result = value;
  const maxVal = resolveDimension(maxDim, parentBasis);
  if (maxVal !== null && result > maxVal) {
    result = maxVal;
  }
  const minVal = resolveDimension(minDim, parentBasis);
  if (minVal !== null && result < minVal) {
    result = minVal;
  }
  return result < 0 ? 0 : result;
}

export function applyEdges(edges: EdgesValue, value: number, mask: number): void {
  if ((mask & EdgeMask.TOP) !== 0) edges.top = value;
  if ((mask & EdgeMask.RIGHT) !== 0) edges.right = value;
  if ((mask & EdgeMask.BOTTOM) !== 0) edges.bottom = value;
  if ((mask & EdgeMask.LEFT) !== 0) edges.left = value;
}

export function applyInset(inset: InsetValue, value: number, mask: number): void {
  if ((mask & EdgeMask.TOP) !== 0) inset.top = value;
  if ((mask & EdgeMask.RIGHT) !== 0) inset.right = value;
  if ((mask & EdgeMask.BOTTOM) !== 0) inset.bottom = value;
  if ((mask & EdgeMask.LEFT) !== 0) inset.left = value;
}

export function resolveChildAlign(parentAlign: AlignItems, selfAlign: AlignSelf): AlignItems {
  switch (selfAlign) {
    case AlignSelf.STRETCH:
      return AlignItems.STRETCH;
    case AlignSelf.FLEX_START:
      return AlignItems.FLEX_START;
    case AlignSelf.FLEX_END:
      return AlignItems.FLEX_END;
    case AlignSelf.CENTER:
      return AlignItems.CENTER;
    case AlignSelf.BASELINE:
      return AlignItems.BASELINE;
    case AlignSelf.AUTO:
    default:
      return parentAlign;
  }
}
