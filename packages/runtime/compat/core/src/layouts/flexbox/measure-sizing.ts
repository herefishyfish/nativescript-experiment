import {
  MEASURE_AT_MOST,
  MEASURE_EXACTLY,
  MEASURE_UNSPECIFIED,
  MEASURED_HEIGHT_STATE_SHIFT,
  MEASURED_STATE_TOO_SMALL,
  View,
  getMeasureSpecMode,
  getMeasureSpecSize,
  makeMeasureSpec,
  type AlignItemsValue,
  type FlexDirectionValue,
} from '../../view.js';
import {
  FlexLine,
  WRAP_CONTENT,
  getFlexChildMeasureSpec,
  getLargestMainSize,
  getReorderedChildAt,
  getSumOfCrossSize,
  isMainAxisDirectionHorizontal,
  type FlexboxSolverHost,
  type FlexboxSolverState,
} from './types.js';

export function determineMainSize(
  host: FlexboxSolverHost,
  state: FlexboxSolverState,
  flexDirection: FlexDirectionValue,
  widthMeasureSpec: number,
  heightMeasureSpec: number,
): void {
  let mainSize: number;
  let paddingAlongMainAxis: number;

  switch (flexDirection) {
    case 'row':
    case 'row-reverse': {
      const widthMode = getMeasureSpecMode(widthMeasureSpec);
      const widthSize = getMeasureSpecSize(widthMeasureSpec);
      mainSize = widthMode === MEASURE_EXACTLY ? widthSize : getLargestMainSize(state);
      paddingAlongMainAxis =
        host.effectivePaddingLeft +
        host.effectivePaddingRight +
        host.effectiveBorderLeftWidth +
        host.effectiveBorderRightWidth;
      break;
    }
    case 'column':
    case 'column-reverse': {
      const heightMode = getMeasureSpecMode(heightMeasureSpec);
      const heightSize = getMeasureSpecSize(heightMeasureSpec);
      mainSize = heightMode === MEASURE_EXACTLY ? heightSize : getLargestMainSize(state);
      paddingAlongMainAxis =
        host.effectivePaddingTop +
        host.effectivePaddingBottom +
        host.effectiveBorderTopWidth +
        host.effectiveBorderBottomWidth;
      break;
    }
    default:
      throw new Error(`Invalid flex direction: ${String(flexDirection)}`);
  }

  let childIndex = 0;
  for (const flexLine of state.flexLines) {
    if (flexLine._mainSize < mainSize) {
      childIndex = expandFlexItems(
        host,
        state,
        flexLine,
        flexDirection,
        mainSize,
        paddingAlongMainAxis,
        childIndex,
      );
    } else {
      childIndex = shrinkFlexItems(
        host,
        state,
        flexLine,
        flexDirection,
        mainSize,
        paddingAlongMainAxis,
        childIndex,
      );
    }
  }
}

function expandFlexItems(
  host: FlexboxSolverHost,
  state: FlexboxSolverState,
  flexLine: FlexLine,
  flexDirection: FlexDirectionValue,
  maxMainSize: number,
  paddingAlongMainAxis: number,
  startIndex: number,
): number {
  let childIndex = startIndex;
  if (flexLine._totalFlexGrow <= 0 || maxMainSize < flexLine._mainSize) {
    return childIndex + flexLine._itemCount;
  }
  const sizeBeforeExpand = flexLine._mainSize;
  let needsReexpand = false;
  const pendingSpace = maxMainSize - flexLine._mainSize;
  const unitSpace = pendingSpace / flexLine._totalFlexGrow;
  flexLine._mainSize = paddingAlongMainAxis + flexLine._gapLengthInMainSize;
  let accumulatedRoundError = 0;

  for (let i = 0; i < flexLine._itemCount; i++) {
    const child = getReorderedChildAt(state, childIndex);
    if (child === null) {
      continue;
    }
    if (child.isCollapsed) {
      childIndex++;
      continue;
    }

    if (isMainAxisDirectionHorizontal(flexDirection)) {
      if (!state.childrenFrozen[childIndex]) {
        const flexGrow = child.flexGrow;
        const rawCalculatedWidth =
          child.getMeasuredWidth() + unitSpace * flexGrow + accumulatedRoundError;
        let roundedCalculatedWidth = Math.round(rawCalculatedWidth);
        if (roundedCalculatedWidth > child.effectiveMaxWidth) {
          needsReexpand = true;
          roundedCalculatedWidth = child.effectiveMaxWidth;
          state.childrenFrozen[childIndex] = true;
          flexLine._totalFlexGrow -= flexGrow;
        } else {
          accumulatedRoundError = rawCalculatedWidth - roundedCalculatedWidth;
        }
        child.measure(
          makeMeasureSpec(roundedCalculatedWidth, MEASURE_EXACTLY),
          makeMeasureSpec(child.getMeasuredHeight(), MEASURE_EXACTLY),
        );
      }
      flexLine._mainSize +=
        child.getMeasuredWidth() + child.effectiveMarginLeft + child.effectiveMarginRight;
    } else {
      if (!state.childrenFrozen[childIndex]) {
        const flexGrow = child.flexGrow;
        const rawCalculatedHeight =
          child.getMeasuredHeight() + unitSpace * flexGrow + accumulatedRoundError;
        let roundedCalculatedHeight = Math.round(rawCalculatedHeight);
        if (roundedCalculatedHeight > child.effectiveMaxHeight) {
          needsReexpand = true;
          roundedCalculatedHeight = child.effectiveMaxHeight;
          state.childrenFrozen[childIndex] = true;
          flexLine._totalFlexGrow -= flexGrow;
        } else {
          accumulatedRoundError = rawCalculatedHeight - roundedCalculatedHeight;
        }
        child.measure(
          makeMeasureSpec(child.getMeasuredWidth(), MEASURE_EXACTLY),
          makeMeasureSpec(roundedCalculatedHeight, MEASURE_EXACTLY),
        );
      }
      flexLine._mainSize +=
        child.getMeasuredHeight() + child.effectiveMarginTop + child.effectiveMarginBottom;
    }
    childIndex++;
  }

  if (needsReexpand && sizeBeforeExpand !== flexLine._mainSize) {
    expandFlexItems(
      host,
      state,
      flexLine,
      flexDirection,
      maxMainSize,
      paddingAlongMainAxis,
      startIndex,
    );
  }

  return childIndex;
}

function shrinkFlexItems(
  host: FlexboxSolverHost,
  state: FlexboxSolverState,
  flexLine: FlexLine,
  flexDirection: FlexDirectionValue,
  maxMainSize: number,
  paddingAlongMainAxis: number,
  startIndex: number,
): number {
  let childIndex = startIndex;
  const sizeBeforeShrink = flexLine._mainSize;
  if (flexLine._totalFlexShrink <= 0 || maxMainSize > flexLine._mainSize) {
    return childIndex + flexLine._itemCount;
  }
  let needsReshrink = false;
  const unitShrink = (flexLine._mainSize - maxMainSize) / flexLine._totalFlexShrink;
  let accumulatedRoundError = 0;
  flexLine._mainSize = paddingAlongMainAxis + flexLine._gapLengthInMainSize;

  for (let i = 0; i < flexLine._itemCount; i++) {
    const child = getReorderedChildAt(state, childIndex);
    if (child === null) {
      continue;
    }
    if (child.isCollapsed) {
      childIndex++;
      continue;
    }

    if (isMainAxisDirectionHorizontal(flexDirection)) {
      if (!state.childrenFrozen[childIndex]) {
        const flexShrink = child.flexShrink;
        const rawCalculatedWidth =
          child.getMeasuredWidth() - unitShrink * flexShrink + accumulatedRoundError;
        let roundedCalculatedWidth = Math.round(rawCalculatedWidth);
        const minWidth = child.effectiveMinWidth;
        child.effectiveMinWidth = 0;
        if (roundedCalculatedWidth < minWidth) {
          needsReshrink = true;
          roundedCalculatedWidth = minWidth;
          state.childrenFrozen[childIndex] = true;
          flexLine._totalFlexShrink -= flexShrink;
        } else {
          accumulatedRoundError = rawCalculatedWidth - roundedCalculatedWidth;
        }

        const childWidthMeasureSpec = makeMeasureSpec(
          Math.max(0, roundedCalculatedWidth),
          MEASURE_EXACTLY,
        );
        const childHeightMeasureSpec = getFlexChildMeasureSpec(
          host.currentHeightMeasureSpec,
          host.effectivePaddingTop +
            host.effectivePaddingBottom +
            host.effectiveBorderTopWidth +
            host.effectiveBorderBottomWidth +
            child.effectiveMarginTop +
            child.effectiveMarginBottom,
          child.effectiveHeight < 0 ? WRAP_CONTENT : child.effectiveHeight,
        );

        child.measure(childWidthMeasureSpec, childHeightMeasureSpec);
        child.effectiveMinWidth = minWidth;
        flexLine._crossSize = Math.max(
          flexLine._crossSize,
          child.getMeasuredHeight() + child.effectiveMarginTop + child.effectiveMarginBottom,
        );
      }
      flexLine._mainSize +=
        child.getMeasuredWidth() + child.effectiveMarginLeft + child.effectiveMarginRight;
    } else {
      if (!state.childrenFrozen[childIndex]) {
        const flexShrink = child.flexShrink;
        const rawCalculatedHeight =
          child.getMeasuredHeight() - unitShrink * flexShrink + accumulatedRoundError;
        let roundedCalculatedHeight = Math.round(rawCalculatedHeight);
        const minHeight = child.effectiveMinHeight;
        child.effectiveMinHeight = 0;
        if (roundedCalculatedHeight < minHeight) {
          needsReshrink = true;
          roundedCalculatedHeight = minHeight;
          state.childrenFrozen[childIndex] = true;
          flexLine._totalFlexShrink -= flexShrink;
        } else {
          accumulatedRoundError = rawCalculatedHeight - roundedCalculatedHeight;
        }
        child.measure(
          makeMeasureSpec(child.getMeasuredWidth(), MEASURE_EXACTLY),
          makeMeasureSpec(Math.max(0, roundedCalculatedHeight), MEASURE_EXACTLY),
        );
        child.effectiveMinHeight = minHeight;
      }
      flexLine._mainSize +=
        child.getMeasuredHeight() + child.effectiveMarginTop + child.effectiveMarginBottom;
    }
    childIndex++;
  }

  if (needsReshrink && sizeBeforeShrink !== flexLine._mainSize) {
    shrinkFlexItems(
      host,
      state,
      flexLine,
      flexDirection,
      maxMainSize,
      paddingAlongMainAxis,
      startIndex,
    );
  }

  return childIndex;
}

export function determineCrossSize(
  host: FlexboxSolverHost,
  state: FlexboxSolverState,
  flexDirection: FlexDirectionValue,
  widthMeasureSpec: number,
  heightMeasureSpec: number,
  paddingAlongCrossAxis: number,
): void {
  let mode: number;
  let size: number;
  switch (flexDirection) {
    case 'row':
    case 'row-reverse':
      mode = getMeasureSpecMode(heightMeasureSpec);
      size = getMeasureSpecSize(heightMeasureSpec);
      break;
    case 'column':
    case 'column-reverse':
      mode = getMeasureSpecMode(widthMeasureSpec);
      size = getMeasureSpecSize(widthMeasureSpec);
      break;
    default:
      throw new Error(`Invalid flex direction: ${String(flexDirection)}`);
  }

  if (mode !== MEASURE_EXACTLY) {
    return;
  }

  const totalCrossSize = getSumOfCrossSize(host, state) + paddingAlongCrossAxis;
  if (state.flexLines.length === 1) {
    state.flexLines[0]!._crossSize = Math.max(0, size - paddingAlongCrossAxis);
  } else if (state.flexLines.length >= 2 && totalCrossSize < size) {
    switch (host.alignContent) {
      case 'stretch': {
        const freeSpaceUnit = (size - totalCrossSize) / state.flexLines.length;
        let accumulatedError = 0;
        for (let i = 0; i < state.flexLines.length; i++) {
          const flexLine = state.flexLines[i]!;
          let newCrossSizeAsFloat = flexLine._crossSize + freeSpaceUnit;
          if (i === state.flexLines.length - 1) {
            newCrossSizeAsFloat += accumulatedError;
            accumulatedError = 0;
          }
          let newCrossSize = Math.round(newCrossSizeAsFloat);
          accumulatedError += newCrossSizeAsFloat - newCrossSize;
          if (accumulatedError > 1) {
            newCrossSize += 1;
            accumulatedError -= 1;
          } else if (accumulatedError < -1) {
            newCrossSize -= 1;
            accumulatedError += 1;
          }
          flexLine._crossSize = newCrossSize;
        }
        break;
      }
      case 'space-around': {
        const spaceTopAndBottom = (size - totalCrossSize) / (state.flexLines.length * 2);
        const newFlexLines: FlexLine[] = [];
        const dummy = new FlexLine();
        dummy._crossSize = spaceTopAndBottom;
        for (const flexLine of state.flexLines) {
          newFlexLines.push(dummy);
          newFlexLines.push(flexLine);
          newFlexLines.push(dummy);
        }
        state.flexLines = newFlexLines;
        break;
      }
      case 'space-between': {
        const spaceBetween = (size - totalCrossSize) / (state.flexLines.length - 1);
        let accumulatedError = 0;
        const newFlexLines: FlexLine[] = [];
        for (let i = 0; i < state.flexLines.length; i++) {
          newFlexLines.push(state.flexLines[i]!);
          if (i !== state.flexLines.length - 1) {
            const dummy = new FlexLine();
            if (i === state.flexLines.length - 2) {
              dummy._crossSize = Math.round(spaceBetween + accumulatedError);
              accumulatedError = 0;
            } else {
              dummy._crossSize = Math.round(spaceBetween);
            }
            accumulatedError += spaceBetween - dummy._crossSize;
            if (accumulatedError > 1) {
              dummy._crossSize += 1;
              accumulatedError -= 1;
            } else if (accumulatedError < -1) {
              dummy._crossSize -= 1;
              accumulatedError += 1;
            }
            newFlexLines.push(dummy);
          }
        }
        state.flexLines = newFlexLines;
        break;
      }
      case 'center': {
        const space = (size - totalCrossSize) / 2;
        const newFlexLines: FlexLine[] = [];
        const dummy = new FlexLine();
        dummy._crossSize = space;
        for (let i = 0; i < state.flexLines.length; i++) {
          if (i === 0) newFlexLines.push(dummy);
          newFlexLines.push(state.flexLines[i]!);
          if (i === state.flexLines.length - 1) newFlexLines.push(dummy);
        }
        state.flexLines = newFlexLines;
        break;
      }
      case 'flex-end': {
        const dummy = new FlexLine();
        dummy._crossSize = size - totalCrossSize;
        state.flexLines.unshift(dummy);
        break;
      }
      case 'flex-start':
      default:
        break;
    }
  }
}

export function stretchViews(
  host: FlexboxSolverHost,
  state: FlexboxSolverState,
  flexDirection: FlexDirectionValue,
  alignItems: AlignItemsValue,
): void {
  if (alignItems === 'stretch') {
    let viewIndex = 0;
    for (const flexLine of state.flexLines) {
      for (let i = 0; i < flexLine._itemCount; i++, viewIndex++) {
        const view = getReorderedChildAt(state, viewIndex);
        if (!view || view.isCollapsed) continue;
        const alignSelf = view.alignSelf;
        if (alignSelf !== 'auto' && alignSelf !== 'stretch') {
          continue;
        }
        if (flexDirection === 'row' || flexDirection === 'row-reverse') {
          stretchViewVertically(host, view, flexLine._crossSize);
        } else {
          stretchViewHorizontally(view, flexLine._crossSize);
        }
      }
    }
  } else {
    for (const flexLine of state.flexLines) {
      for (const index of flexLine._indicesAlignSelfStretch) {
        const view = getReorderedChildAt(state, index);
        if (!view || view.isCollapsed) continue;
        if (flexDirection === 'row' || flexDirection === 'row-reverse') {
          stretchViewVertically(host, view, flexLine._crossSize);
        } else {
          stretchViewHorizontally(view, flexLine._crossSize);
        }
      }
    }
  }
}

function stretchViewVertically(host: FlexboxSolverHost, view: View, crossSize: number): void {
  const newHeight = Math.max(
    0,
    crossSize - view.effectiveMarginTop - view.effectiveMarginBottom,
  );
  const originalMeasuredWidth = view.getMeasuredWidth();
  let childWidthMeasureSpec = getFlexChildMeasureSpec(
    host.currentWidthMeasureSpec,
    host.effectivePaddingLeft +
      host.effectivePaddingRight +
      host.effectiveBorderLeftWidth +
      host.effectiveBorderRightWidth +
      view.effectiveMarginLeft +
      view.effectiveMarginRight,
    view.effectiveWidth < 0 ? WRAP_CONTENT : Math.min(view.effectiveWidth, originalMeasuredWidth),
  );
  view.measure(childWidthMeasureSpec, makeMeasureSpec(newHeight, MEASURE_EXACTLY));

  if (originalMeasuredWidth !== view.getMeasuredWidth()) {
    childWidthMeasureSpec = makeMeasureSpec(originalMeasuredWidth, MEASURE_EXACTLY);
    view.measure(childWidthMeasureSpec, makeMeasureSpec(newHeight, MEASURE_EXACTLY));
  }
}

function stretchViewHorizontally(view: View, crossSize: number): void {
  const newWidth = Math.max(
    0,
    crossSize - view.effectiveMarginLeft - view.effectiveMarginRight,
  );
  view.measure(
    makeMeasureSpec(newWidth, MEASURE_EXACTLY),
    makeMeasureSpec(view.getMeasuredHeight(), MEASURE_EXACTLY),
  );
}

export function setMeasuredDimensionForFlex(
  host: FlexboxSolverHost,
  state: FlexboxSolverState,
  flexDirection: FlexDirectionValue,
  widthMeasureSpec: number,
  heightMeasureSpec: number,
  childState: number,
): void {
  const widthMode = getMeasureSpecMode(widthMeasureSpec);
  let widthSize = getMeasureSpecSize(widthMeasureSpec);
  const heightMode = getMeasureSpecMode(heightMeasureSpec);
  let heightSize = getMeasureSpecSize(heightMeasureSpec);

  const padX =
    host.effectivePaddingLeft +
    host.effectivePaddingRight +
    host.effectiveBorderLeftWidth +
    host.effectiveBorderRightWidth;
  const padY =
    host.effectivePaddingTop +
    host.effectivePaddingBottom +
    host.effectiveBorderTopWidth +
    host.effectiveBorderBottomWidth;

  let calculatedMaxHeight: number;
  let calculatedMaxWidth: number;
  if (flexDirection === 'row' || flexDirection === 'row-reverse') {
    calculatedMaxHeight = getSumOfCrossSize(host, state) + padY;
    calculatedMaxWidth = getLargestMainSize(state);
  } else {
    calculatedMaxHeight = getLargestMainSize(state);
    calculatedMaxWidth = getSumOfCrossSize(host, state) + padX;
  }

  let widthSizeAndState: number;
  switch (widthMode) {
    case MEASURE_EXACTLY:
      if (widthSize < calculatedMaxWidth) {
        childState = View.combineMeasuredStates(childState, MEASURED_STATE_TOO_SMALL);
      }
      widthSizeAndState = View.resolveSizeAndState(widthSize, widthSize, widthMode, childState);
      break;
    case MEASURE_AT_MOST:
      if (widthSize < calculatedMaxWidth) {
        childState = View.combineMeasuredStates(childState, MEASURED_STATE_TOO_SMALL);
      } else {
        widthSize = calculatedMaxWidth;
      }
      widthSizeAndState = View.resolveSizeAndState(widthSize, widthSize, widthMode, childState);
      break;
    case MEASURE_UNSPECIFIED:
    default:
      widthSizeAndState = View.resolveSizeAndState(
        calculatedMaxWidth,
        widthSize,
        widthMode,
        childState,
      );
      break;
  }

  let heightSizeAndState: number;
  switch (heightMode) {
    case MEASURE_EXACTLY:
      if (heightSize < calculatedMaxHeight) {
        childState = View.combineMeasuredStates(
          childState,
          MEASURED_STATE_TOO_SMALL >> MEASURED_HEIGHT_STATE_SHIFT,
        );
      }
      heightSizeAndState = View.resolveSizeAndState(heightSize, heightSize, heightMode, childState);
      break;
    case MEASURE_AT_MOST:
      if (heightSize < calculatedMaxHeight) {
        childState = View.combineMeasuredStates(
          childState,
          MEASURED_STATE_TOO_SMALL >> MEASURED_HEIGHT_STATE_SHIFT,
        );
      } else {
        heightSize = calculatedMaxHeight;
      }
      heightSizeAndState = View.resolveSizeAndState(heightSize, heightSize, heightMode, childState);
      break;
    case MEASURE_UNSPECIFIED:
    default:
      heightSizeAndState = View.resolveSizeAndState(
        calculatedMaxHeight,
        heightSize,
        heightMode,
        childState,
      );
      break;
  }

  host.setMeasuredDimension(widthSizeAndState, heightSizeAndState);
}
