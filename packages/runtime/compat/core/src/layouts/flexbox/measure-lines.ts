import {
  MEASURE_EXACTLY,
  MEASURE_UNSPECIFIED,
  View,
  getMeasureSpecMode,
  getMeasureSpecSize,
  makeMeasureSpec,
  resolveDimensionPx,
} from '../../view.js';
import {
  determineCrossSize,
  determineMainSize,
  setMeasuredDimensionForFlex,
  stretchViews,
} from './measure-sizing.js';
import {
  FlexLine,
  WRAP_CONTENT,
  getEffectiveColumnGap,
  getEffectiveRowGap,
  getFlexBaseline,
  getFlexChildMeasureSpec,
  getFlexWrapBefore,
  getReorderedChildAt,
  hasPrecedingViews,
  isMainAxisDirectionHorizontal,
  type FlexOrderEntry,
  type FlexboxSolverHost,
  type FlexboxSolverState,
} from './types.js';

function collectMeasureChildren(host: FlexboxSolverHost, state: FlexboxSolverState): void {
  state.measureChildren.length = 0;
  const children = host.children;
  for (let i = 0; i < children.length; i++) {
    const child = children[i];
    if (child instanceof View) {
      state.measureChildren.push(child);
    }
  }
}

function isOrderChangedFromLastMeasurement(state: FlexboxSolverState): boolean {
  const childCount = state.measureChildren.length;
  if (state.orderCache.length !== childCount) {
    return true;
  }
  for (let i = 0; i < childCount; i++) {
    const view = state.measureChildren[i];
    if (!view) continue;
    if (view.order !== state.orderCache[i]) {
      return true;
    }
  }
  return false;
}

function createReorderedIndices(state: FlexboxSolverState): number[] {
  const childCount = state.measureChildren.length;
  const orders: FlexOrderEntry[] = [];
  for (let i = 0; i < childCount; i++) {
    orders.push({ index: i, order: state.measureChildren[i]!.order });
  }
  orders.sort((a, b) => (a.order !== b.order ? a.order - b.order : a.index - b.index));

  state.orderCache.length = 0;
  const reordered: number[] = new Array(childCount);
  for (let i = 0; i < childCount; i++) {
    const entry = orders[i]!;
    reordered[i] = entry.index;
    state.orderCache[entry.index] = entry.order;
  }
  return reordered;
}

function checkSizeConstraints(view: View): void {
  let needsMeasure = false;
  let childWidth = view.getMeasuredWidth();
  let childHeight = view.getMeasuredHeight();

  const minWidth = view.effectiveMinWidth;
  view.effectiveMinWidth = 0;
  if (childWidth < minWidth) {
    needsMeasure = true;
    childWidth = minWidth;
  } else if (childWidth > view.effectiveMaxWidth) {
    needsMeasure = true;
    childWidth = view.effectiveMaxWidth;
  }

  const minHeight = view.effectiveMinHeight;
  view.effectiveMinHeight = 0;
  if (childHeight < minHeight) {
    needsMeasure = true;
    childHeight = minHeight;
  } else if (childHeight > view.effectiveMaxHeight) {
    needsMeasure = true;
    childHeight = view.effectiveMaxHeight;
  }

  if (needsMeasure) {
    view.measure(
      makeMeasureSpec(childWidth, MEASURE_EXACTLY),
      makeMeasureSpec(childHeight, MEASURE_EXACTLY),
    );
  }
  view.effectiveMinWidth = minWidth;
  view.effectiveMinHeight = minHeight;
}

function addFlexLineIfLastFlexItem(
  state: FlexboxSolverState,
  childIndex: number,
  childCount: number,
  flexLine: FlexLine,
): void {
  if (childIndex === childCount - 1 && flexLine.layoutVisibleItemCount !== 0) {
    state.flexLines.push(flexLine);
  }
}

function isWrapRequired(
  host: FlexboxSolverHost,
  state: FlexboxSolverState,
  child: View,
  mode: number,
  maxSize: number,
  currentLength: number,
  childLength: number,
  childAbsoluteIndex: number,
  childRelativeIndexInFlexLine: number,
): boolean {
  if (host.flexWrap === 'nowrap') {
    return false;
  }
  if (getFlexWrapBefore(child)) {
    return true;
  }
  if (mode === MEASURE_UNSPECIFIED) {
    return false;
  }

  if (isMainAxisDirectionHorizontal(host.flexDirection)) {
    const colGap = getEffectiveColumnGap(host);
    if (colGap > 0 && hasPrecedingViews(state, childAbsoluteIndex, childRelativeIndexInFlexLine)) {
      childLength += colGap;
    }
  } else {
    const rowGap = getEffectiveRowGap(host);
    if (rowGap > 0 && hasPrecedingViews(state, childAbsoluteIndex, childRelativeIndexInFlexLine)) {
      childLength += rowGap;
    }
  }

  return maxSize < currentLength + childLength;
}

export function measureFlexbox(
  host: FlexboxSolverHost,
  state: FlexboxSolverState,
  widthMeasureSpec: number,
  heightMeasureSpec: number,
): void {
  collectMeasureChildren(host, state);

  if (
    isOrderChangedFromLastMeasurement(state) ||
    state.reorderedIndices.length !== state.measureChildren.length
  ) {
    state.reorderedIndices = createReorderedIndices(state);
  }
  state.childrenFrozen = new Array<boolean>(state.measureChildren.length).fill(false);

  switch (host.flexDirection) {
    case 'row':
    case 'row-reverse':
      measureHorizontal(host, state, widthMeasureSpec, heightMeasureSpec);
      break;
    case 'column':
    case 'column-reverse':
      measureVertical(host, state, widthMeasureSpec, heightMeasureSpec);
      break;
    default:
      throw new Error(`Invalid value for the flex direction is set: ${String(host.flexDirection)}`);
  }

  state.childrenFrozen.length = 0;
}

function measureHorizontal(
  host: FlexboxSolverHost,
  state: FlexboxSolverState,
  widthMeasureSpec: number,
  heightMeasureSpec: number,
): void {
  const widthSize = getMeasureSpecSize(widthMeasureSpec);
  const widthMode = getMeasureSpecMode(widthMeasureSpec);
  const heightSize = getMeasureSpecSize(heightMeasureSpec);
  const heightMode = getMeasureSpecMode(heightMeasureSpec);

  let childState = 0;
  state.flexLines.length = 0;

  const childCount = state.measureChildren.length;
  const paddingStart = host.effectivePaddingLeft + host.effectiveBorderLeftWidth;
  const paddingEnd = host.effectivePaddingRight + host.effectiveBorderRightWidth;
  const paddingTop = host.effectivePaddingTop + host.effectiveBorderTopWidth;
  const paddingBottom = host.effectivePaddingBottom + host.effectiveBorderBottomWidth;
  const colGap = getEffectiveColumnGap(host);

  let largestHeightInRow = 0;
  let flexLine = new FlexLine();
  let indexInFlexLine = 0;
  flexLine._mainSize = paddingStart + paddingEnd;

  const innerMainForBasis =
    widthMode === MEASURE_UNSPECIFIED ? Number.NaN : Math.max(0, widthSize - paddingStart - paddingEnd);

  for (let i = 0; i < childCount; i++) {
    const child = getReorderedChildAt(state, i);
    if (child === null) {
      addFlexLineIfLastFlexItem(state, i, childCount, flexLine);
      continue;
    }
    if (child.isCollapsed) {
      child._zeroSubtreeRects();
      flexLine._itemCount++;
      flexLine._goneItemCount++;
      addFlexLineIfLastFlexItem(state, i, childCount, flexLine);
      continue;
    }

    child._updateEffectiveLayoutValues(widthSize, widthMode, heightSize, heightMode);
    if (child.alignSelf === 'stretch') {
      flexLine._indicesAlignSelfStretch.push(i);
    }

    let childWidth = child.effectiveWidth;
    const basisPx = resolveDimensionPx(child.flexBasis, innerMainForBasis);
    if (basisPx !== null) {
      childWidth = Math.round(basisPx);
    }

    const childWidthMeasureSpec = getFlexChildMeasureSpec(
      widthMeasureSpec,
      paddingStart + paddingEnd + child.effectiveMarginLeft + child.effectiveMarginRight,
      childWidth < 0 ? WRAP_CONTENT : childWidth,
    );
    const childHeightMeasureSpec = getFlexChildMeasureSpec(
      heightMeasureSpec,
      paddingTop + paddingBottom + child.effectiveMarginTop + child.effectiveMarginBottom,
      child.effectiveHeight < 0 ? WRAP_CONTENT : child.effectiveHeight,
    );

    child.measure(childWidthMeasureSpec, childHeightMeasureSpec);
    checkSizeConstraints(child);

    childState = View.combineMeasuredStates(childState, child.getMeasuredState());
    const childOuterH =
      child.getMeasuredHeight() + child.effectiveMarginTop + child.effectiveMarginBottom;
    largestHeightInRow = Math.max(largestHeightInRow, childOuterH);

    const childOuterW =
      child.getMeasuredWidth() + child.effectiveMarginLeft + child.effectiveMarginRight;
    if (
      isWrapRequired(
        host,
        state,
        child,
        widthMode,
        widthSize,
        flexLine._mainSize,
        childOuterW,
        i,
        indexInFlexLine,
      )
    ) {
      if (flexLine.layoutVisibleItemCount > 0) {
        state.flexLines.push(flexLine);
      }
      flexLine = new FlexLine();
      flexLine._itemCount = 1;
      flexLine._mainSize = paddingStart + paddingEnd;
      largestHeightInRow = childOuterH;
      indexInFlexLine = 0;
      if (child.alignSelf === 'stretch') {
        flexLine._indicesAlignSelfStretch.push(i);
      }
    } else {
      flexLine._itemCount++;
      indexInFlexLine++;
    }

    flexLine._mainSize += childOuterW;
    flexLine._totalFlexGrow += child.flexGrow;
    flexLine._totalFlexShrink += child.flexShrink;
    flexLine._crossSize = Math.max(flexLine._crossSize, largestHeightInRow);

    if (colGap > 0 && hasPrecedingViews(state, i, indexInFlexLine)) {
      flexLine._mainSize += colGap;
      flexLine._gapLengthInMainSize += colGap;
    }

    if (host.flexWrap !== 'wrap-reverse') {
      flexLine._maxBaseline = Math.max(
        flexLine._maxBaseline,
        getFlexBaseline(child) + child.effectiveMarginTop,
      );
    } else {
      flexLine._maxBaseline = Math.max(
        flexLine._maxBaseline,
        child.getMeasuredHeight() - getFlexBaseline(child) + child.effectiveMarginBottom,
      );
    }
    addFlexLineIfLastFlexItem(state, i, childCount, flexLine);
  }

  determineMainSize(host, state, host.flexDirection, widthMeasureSpec, heightMeasureSpec);

  if (host.alignItems === 'baseline') {
    let viewIndex = 0;
    for (const fl of state.flexLines) {
      let largestHeightInLine = 0;
      for (let i = viewIndex; i < viewIndex + fl._itemCount; i++) {
        const child = getReorderedChildAt(state, i);
        if (!child || child.isCollapsed) continue;
        if (host.flexWrap !== 'wrap-reverse') {
          const marginTop = Math.max(
            fl._maxBaseline - getFlexBaseline(child),
            child.effectiveMarginTop,
          );
          largestHeightInLine = Math.max(
            largestHeightInLine,
            child.getMeasuredHeight() + marginTop + child.effectiveMarginBottom,
          );
        } else {
          const marginBottom = Math.max(
            fl._maxBaseline - child.getMeasuredHeight() + getFlexBaseline(child),
            child.effectiveMarginBottom,
          );
          largestHeightInLine = Math.max(
            largestHeightInLine,
            child.getMeasuredHeight() + child.effectiveMarginTop + marginBottom,
          );
        }
      }
      fl._crossSize = largestHeightInLine;
      viewIndex += fl.itemCount;
    }
  }

  determineCrossSize(
    host,
    state,
    host.flexDirection,
    widthMeasureSpec,
    heightMeasureSpec,
    paddingTop + paddingBottom,
  );
  stretchViews(host, state, host.flexDirection, host.alignItems);
  setMeasuredDimensionForFlex(
    host,
    state,
    host.flexDirection,
    widthMeasureSpec,
    heightMeasureSpec,
    childState,
  );
}

function measureVertical(
  host: FlexboxSolverHost,
  state: FlexboxSolverState,
  widthMeasureSpec: number,
  heightMeasureSpec: number,
): void {
  const widthSize = getMeasureSpecSize(widthMeasureSpec);
  const widthMode = getMeasureSpecMode(widthMeasureSpec);
  const heightSize = getMeasureSpecSize(heightMeasureSpec);
  const heightMode = getMeasureSpecMode(heightMeasureSpec);

  let childState = 0;
  state.flexLines.length = 0;

  const childCount = state.measureChildren.length;
  const paddingLeft = host.effectivePaddingLeft + host.effectiveBorderLeftWidth;
  const paddingRight = host.effectivePaddingRight + host.effectiveBorderRightWidth;
  const paddingTop = host.effectivePaddingTop + host.effectiveBorderTopWidth;
  const paddingBottom = host.effectivePaddingBottom + host.effectiveBorderBottomWidth;
  const rowGap = getEffectiveRowGap(host);

  let largestWidthInColumn = 0;
  let flexLine = new FlexLine();
  flexLine._mainSize = paddingTop + paddingBottom;
  let indexInFlexLine = 0;

  const innerMainForBasis =
    heightMode === MEASURE_UNSPECIFIED ? Number.NaN : Math.max(0, heightSize - paddingTop - paddingBottom);

  for (let i = 0; i < childCount; i++) {
    const child = getReorderedChildAt(state, i);
    if (child === null) {
      addFlexLineIfLastFlexItem(state, i, childCount, flexLine);
      continue;
    }
    if (child.isCollapsed) {
      child._zeroSubtreeRects();
      flexLine._itemCount++;
      flexLine._goneItemCount++;
      addFlexLineIfLastFlexItem(state, i, childCount, flexLine);
      continue;
    }

    child._updateEffectiveLayoutValues(widthSize, widthMode, heightSize, heightMode);
    if (child.alignSelf === 'stretch') {
      flexLine._indicesAlignSelfStretch.push(i);
    }

    let childHeight = child.effectiveHeight;
    const basisPx = resolveDimensionPx(child.flexBasis, innerMainForBasis);
    if (basisPx !== null) {
      childHeight = Math.round(basisPx);
    }

    const childWidthMeasureSpec = getFlexChildMeasureSpec(
      widthMeasureSpec,
      paddingLeft + paddingRight + child.effectiveMarginLeft + child.effectiveMarginRight,
      child.effectiveWidth < 0 ? WRAP_CONTENT : child.effectiveWidth,
    );
    const childHeightMeasureSpec = getFlexChildMeasureSpec(
      heightMeasureSpec,
      paddingTop + paddingBottom + child.effectiveMarginTop + child.effectiveMarginBottom,
      childHeight < 0 ? WRAP_CONTENT : childHeight,
    );

    child.measure(childWidthMeasureSpec, childHeightMeasureSpec);
    checkSizeConstraints(child);

    childState = View.combineMeasuredStates(childState, child.getMeasuredState());
    const childOuterW =
      child.getMeasuredWidth() + child.effectiveMarginLeft + child.effectiveMarginRight;
    largestWidthInColumn = Math.max(largestWidthInColumn, childOuterW);

    const childOuterH =
      child.getMeasuredHeight() + child.effectiveMarginTop + child.effectiveMarginBottom;
    if (
      isWrapRequired(
        host,
        state,
        child,
        heightMode,
        heightSize,
        flexLine._mainSize,
        childOuterH,
        i,
        indexInFlexLine,
      )
    ) {
      if (flexLine.layoutVisibleItemCount > 0) {
        state.flexLines.push(flexLine);
      }
      flexLine = new FlexLine();
      flexLine._itemCount = 1;
      flexLine._mainSize = paddingTop + paddingBottom;
      largestWidthInColumn = childOuterW;
      indexInFlexLine = 0;
      if (child.alignSelf === 'stretch') {
        flexLine._indicesAlignSelfStretch.push(i);
      }
    } else {
      flexLine._itemCount++;
      indexInFlexLine++;
    }

    flexLine._mainSize += childOuterH;
    flexLine._totalFlexGrow += child.flexGrow;
    flexLine._totalFlexShrink += child.flexShrink;
    flexLine._crossSize = Math.max(flexLine._crossSize, largestWidthInColumn);

    if (rowGap > 0 && hasPrecedingViews(state, i, indexInFlexLine)) {
      flexLine._mainSize += rowGap;
      flexLine._gapLengthInMainSize += rowGap;
    }

    addFlexLineIfLastFlexItem(state, i, childCount, flexLine);
  }

  determineMainSize(host, state, host.flexDirection, widthMeasureSpec, heightMeasureSpec);
  determineCrossSize(
    host,
    state,
    host.flexDirection,
    widthMeasureSpec,
    heightMeasureSpec,
    paddingLeft + paddingRight,
  );
  stretchViews(host, state, host.flexDirection, host.alignItems);
  setMeasuredDimensionForFlex(
    host,
    state,
    host.flexDirection,
    widthMeasureSpec,
    heightMeasureSpec,
    childState,
  );
}
