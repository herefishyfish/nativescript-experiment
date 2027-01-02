import { Property, booleanConverter } from '../../properties.js';
import {
  MEASURE_AT_MOST,
  MEASURE_EXACTLY,
  MEASURE_UNSPECIFIED,
  View,
  getMeasureSpecMode,
  getMeasureSpecSize,
  makeMeasureSpec,
  type AlignContentValue,
  type AlignItemsValue,
  type FlexDirectionValue,
  type FlexWrapValue,
  type JustifyContentValue,
  type ViewBase,
} from '../../view.js';

export const MATCH_PARENT = -1;
export const WRAP_CONTENT = -2;

export const flexWrapBeforeProperty = new Property<View, boolean>({
  name: 'flexWrapBefore',
  defaultValue: false,
  affectsLayout: true,
  valueConverter: booleanConverter,
  valueChanged: (target) => target.parent?._onChildLayoutPropChanged(target, 'flexWrapBefore'),
});
flexWrapBeforeProperty.register(View);

export interface FlexInsets {
  readonly left: number;
  readonly top: number;
  readonly right: number;
  readonly bottom: number;
}

export interface FlexOrderEntry {
  index: number;
  order: number;
}

export interface FlexWrapBeforeHost {
  flexWrapBefore?: boolean;
}

export class FlexLine {
  _left = Number.MAX_VALUE;
  _top = Number.MAX_VALUE;
  _right = Number.MAX_VALUE;
  _bottom = Number.MAX_VALUE;

  _mainSize = 0;
  _gapLengthInMainSize = 0;
  _crossSize = 0;
  _itemCount = 0;
  _goneItemCount = 0;
  _totalFlexGrow = 0;
  _totalFlexShrink = 0;
  _maxBaseline = 0;

  _indicesAlignSelfStretch: number[] = [];

  get mainSize(): number {
    return this._mainSize;
  }

  get crossSize(): number {
    return this._crossSize;
  }

  get itemCount(): number {
    return this._itemCount;
  }

  get layoutVisibleItemCount(): number {
    return this._itemCount - this._goneItemCount;
  }
}

export interface FlexboxSolverState {
  reorderedIndices: number[];
  orderCache: number[];
  flexLines: FlexLine[];
  childrenFrozen: boolean[];
  measureChildren: View[];
}

export function createFlexboxSolverState(): FlexboxSolverState {
  return {
    reorderedIndices: [],
    orderCache: [],
    flexLines: [],
    childrenFrozen: [],
    measureChildren: [],
  };
}

export interface FlexboxSolverHost {
  readonly flexDirection: FlexDirectionValue;
  readonly flexWrap: FlexWrapValue;
  readonly justifyContent: JustifyContentValue;
  readonly alignItems: AlignItemsValue;
  readonly alignContent: AlignContentValue;
  readonly direction: string | undefined;
  readonly gap: number;
  readonly rowGap: number;
  readonly columnGap: number;
  readonly effectivePaddingLeft: number;
  readonly effectivePaddingRight: number;
  readonly effectivePaddingTop: number;
  readonly effectivePaddingBottom: number;
  readonly effectiveBorderLeftWidth: number;
  readonly effectiveBorderRightWidth: number;
  readonly effectiveBorderTopWidth: number;
  readonly effectiveBorderBottomWidth: number;
  readonly currentWidthMeasureSpec: number;
  readonly currentHeightMeasureSpec: number;
  readonly children: readonly ViewBase[];
  getSafeAreaInsets(): FlexInsets;
  setMeasuredDimension(measuredWidth: number, measuredHeight: number): void;
}

export function getFlexWrapBefore(view: View): boolean {
  return (view as View & FlexWrapBeforeHost).flexWrapBefore ?? false;
}

export function setFlexWrapBefore(view: View, value: boolean): void {
  (view as View & FlexWrapBeforeHost).flexWrapBefore = value;
}

export function getFlexBaseline(_child: View): number {
  return 0;
}

export function getEffectiveColumnGap(host: FlexboxSolverHost): number {
  return host.columnGap || host.gap || 0;
}

export function getEffectiveRowGap(host: FlexboxSolverHost): number {
  return host.rowGap || host.gap || 0;
}

export function isMainAxisDirectionHorizontal(flexDirection: FlexDirectionValue): boolean {
  return flexDirection === 'row' || flexDirection === 'row-reverse';
}

export function getReorderedChildAt(state: FlexboxSolverState, index: number): View | null {
  if (index < 0 || index >= state.reorderedIndices.length) {
    return null;
  }
  return state.measureChildren[state.reorderedIndices[index]!] ?? null;
}

export function hasPrecedingViews(
  state: FlexboxSolverState,
  childAbsoluteIndex: number,
  childRelativeIndexInFlexLine: number,
): boolean {
  for (let i = 1; i <= childRelativeIndexInFlexLine; i++) {
    const view = getReorderedChildAt(state, childAbsoluteIndex - i);
    if (view !== null && !view.isCollapsed) {
      return true;
    }
  }
  return false;
}

export function hasPrecedingFlexLines(state: FlexboxSolverState, flexLineIndex: number): boolean {
  if (flexLineIndex < 0 || flexLineIndex >= state.flexLines.length) {
    return false;
  }
  for (let i = 0; i < flexLineIndex; i++) {
    if (state.flexLines[i]!.layoutVisibleItemCount > 0) {
      return true;
    }
  }
  return false;
}

export function getLargestMainSize(state: FlexboxSolverState): number {
  let max = 0;
  for (let i = 0; i < state.flexLines.length; i++) {
    if (state.flexLines[i]!._mainSize > max) {
      max = state.flexLines[i]!._mainSize;
    }
  }
  return max;
}

export function getSumOfCrossSize(host: FlexboxSolverHost, state: FlexboxSolverState): number {
  const isHorizontalDirection = isMainAxisDirectionHorizontal(host.flexDirection);
  const gap = isHorizontalDirection ? getEffectiveRowGap(host) : getEffectiveColumnGap(host);
  let sum = 0;
  for (let i = 0; i < state.flexLines.length; i++) {
    if (gap > 0 && hasPrecedingFlexLines(state, i)) {
      sum += gap;
    }
    sum += state.flexLines[i]!._crossSize;
  }
  return sum;
}

export function getFlexChildMeasureSpec(
  spec: number,
  padding: number,
  childDimension: number,
): number {
  const specMode = getMeasureSpecMode(spec);
  const specSize = getMeasureSpecSize(spec);
  const size = Math.max(0, specSize - padding);

  let resultSize = 0;
  let resultMode = 0;

  switch (specMode) {
    case MEASURE_EXACTLY:
      if (childDimension >= 0) {
        resultSize = childDimension;
        resultMode = MEASURE_EXACTLY;
      } else if (childDimension === MATCH_PARENT) {
        resultSize = size;
        resultMode = MEASURE_EXACTLY;
      } else if (childDimension === WRAP_CONTENT) {
        resultSize = size;
        resultMode = MEASURE_AT_MOST;
      }
      break;
    case MEASURE_AT_MOST:
      if (childDimension >= 0) {
        resultSize = childDimension;
        resultMode = MEASURE_EXACTLY;
      } else if (childDimension === MATCH_PARENT) {
        resultSize = size;
        resultMode = MEASURE_AT_MOST;
      } else if (childDimension === WRAP_CONTENT) {
        resultSize = size;
        resultMode = MEASURE_AT_MOST;
      }
      break;
    case MEASURE_UNSPECIFIED:
    default:
      if (childDimension >= 0) {
        resultSize = childDimension;
        resultMode = MEASURE_EXACTLY;
      } else {
        resultSize = 0;
        resultMode = MEASURE_UNSPECIFIED;
      }
      break;
  }

  return makeMeasureSpec(resultSize, resultMode);
}
