import type { AlignItemsValue, FlexWrapValue, View } from '../../view.js';
import {
  getEffectiveColumnGap,
  getEffectiveRowGap,
  getFlexBaseline,
  getReorderedChildAt,
  hasPrecedingFlexLines,
  hasPrecedingViews,
  type FlexInsets,
  type FlexLine,
  type FlexboxSolverHost,
  type FlexboxSolverState,
} from './types.js';

export function layoutFlexbox(
  host: FlexboxSolverHost,
  state: FlexboxSolverState,
  left: number,
  top: number,
  right: number,
  bottom: number,
): void {
  const insets = host.getSafeAreaInsets();
  let isRtl = host.direction === 'rtl';

  switch (host.flexDirection) {
    case 'row':
      layoutHorizontal(host, state, isRtl, left, top, right, bottom, insets);
      break;
    case 'row-reverse':
      layoutHorizontal(host, state, !isRtl, left, top, right, bottom, insets);
      break;
    case 'column':
      if (host.flexWrap === 'wrap-reverse') {
        isRtl = !isRtl;
      }
      layoutVertical(host, state, isRtl, false, left, top, right, bottom, insets);
      break;
    case 'column-reverse':
      if (host.flexWrap === 'wrap-reverse') {
        isRtl = !isRtl;
      }
      layoutVertical(host, state, isRtl, true, left, top, right, bottom, insets);
      break;
    default:
      throw new Error(`Invalid flex direction is set: ${String(host.flexDirection)}`);
  }
}

function layoutHorizontal(
  host: FlexboxSolverHost,
  state: FlexboxSolverState,
  isRtl: boolean,
  left: number,
  top: number,
  right: number,
  bottom: number,
  insets: FlexInsets,
): void {
  const paddingLeft = host.effectivePaddingLeft + host.effectiveBorderLeftWidth + insets.left;
  const paddingTop = host.effectivePaddingTop + host.effectiveBorderTopWidth + insets.top;
  const paddingRight = host.effectivePaddingRight + host.effectiveBorderRightWidth + insets.right;
  const paddingBottom =
    host.effectivePaddingBottom + host.effectiveBorderBottomWidth + insets.bottom;
  const colGap = getEffectiveColumnGap(host);
  const rowGap = getEffectiveRowGap(host);

  let currentViewIndex = 0;
  const height = bottom - top;
  const width = right - left;

  let childBottom = height - paddingBottom;
  let childTop = paddingTop;

  for (let i = 0; i < state.flexLines.length; i++) {
    const flexLine = state.flexLines[i]!;

    if (rowGap > 0 && hasPrecedingFlexLines(state, i)) {
      childBottom -= rowGap;
      childTop += rowGap;
    }

    let childLeft: number;
    let childRight: number;
    let spaceBetweenItem = 0;

    switch (host.justifyContent) {
      case 'flex-start':
        childLeft = paddingLeft;
        childRight = width - paddingRight;
        break;
      case 'flex-end':
        childLeft = width - flexLine._mainSize + paddingRight;
        childRight = flexLine._mainSize - paddingLeft;
        break;
      case 'center':
        childLeft =
          paddingLeft + (width - insets.left - insets.right - flexLine._mainSize) / 2;
        childRight =
          width - paddingRight - (width - insets.left - insets.right - flexLine._mainSize) / 2;
        break;
      case 'space-around': {
        const visibleCount = flexLine.layoutVisibleItemCount;
        if (visibleCount !== 0) {
          spaceBetweenItem =
            (width - insets.left - insets.right - flexLine._mainSize) / visibleCount;
        }
        childLeft = paddingLeft + spaceBetweenItem / 2;
        childRight = width - paddingRight - spaceBetweenItem / 2;
        break;
      }
      case 'space-between': {
        const visibleCount = flexLine.layoutVisibleItemCount;
        const denominator = visibleCount !== 1 ? visibleCount - 1 : 1;
        childLeft = paddingLeft;
        spaceBetweenItem =
          (width - insets.left - insets.right - flexLine._mainSize) / denominator;
        childRight = width - paddingRight;
        break;
      }
      default:
        throw new Error(`Invalid justifyContent is set: ${String(host.justifyContent)}`);
    }
    spaceBetweenItem = Math.max(spaceBetweenItem, 0);

    for (let j = 0; j < flexLine._itemCount; j++) {
      const child = getReorderedChildAt(state, currentViewIndex);
      if (child === null) {
        continue;
      }
      if (child.isCollapsed) {
        currentViewIndex++;
        continue;
      }

      childLeft += child.effectiveMarginLeft;
      childRight -= child.effectiveMarginRight;

      if (colGap > 0 && hasPrecedingViews(state, currentViewIndex, j)) {
        childLeft += colGap;
        childRight -= colGap;
      }

      const cw = child.getMeasuredWidth();
      const ch = child.getMeasuredHeight();

      if (host.flexWrap === 'wrap-reverse') {
        if (isRtl) {
          layoutSingleChildHorizontal(
            child,
            flexLine,
            host.flexWrap,
            host.alignItems,
            Math.round(childRight) - cw,
            childBottom - ch,
            Math.round(childRight),
            childBottom,
          );
        } else {
          layoutSingleChildHorizontal(
            child,
            flexLine,
            host.flexWrap,
            host.alignItems,
            Math.round(childLeft),
            childBottom - ch,
            Math.round(childLeft) + cw,
            childBottom,
          );
        }
      } else {
        if (isRtl) {
          layoutSingleChildHorizontal(
            child,
            flexLine,
            host.flexWrap,
            host.alignItems,
            Math.round(childRight) - cw,
            childTop,
            Math.round(childRight),
            childTop + ch,
          );
        } else {
          layoutSingleChildHorizontal(
            child,
            flexLine,
            host.flexWrap,
            host.alignItems,
            Math.round(childLeft),
            childTop,
            Math.round(childLeft) + cw,
            childTop + ch,
          );
        }
      }

      childLeft += cw + spaceBetweenItem + child.effectiveMarginRight;
      childRight -= cw + spaceBetweenItem + child.effectiveMarginLeft;
      currentViewIndex++;

      const bounds = child._getCurrentLayoutBounds();
      flexLine._left = Math.min(flexLine._left, bounds.left - child.effectiveMarginLeft);
      flexLine._top = Math.min(flexLine._top, bounds.top - child.effectiveMarginTop);
      flexLine._right = Math.max(flexLine._right, bounds.right + child.effectiveMarginRight);
      flexLine._bottom = Math.max(flexLine._bottom, bounds.bottom + child.effectiveMarginBottom);
    }

    childTop += flexLine._crossSize;
    childBottom -= flexLine._crossSize;
  }
}

function layoutSingleChildHorizontal(
  view: View,
  flexLine: FlexLine,
  flexWrap: FlexWrapValue,
  alignItems: AlignItemsValue,
  left: number,
  top: number,
  right: number,
  bottom: number,
): void {
  const alignSelf = view.alignSelf;
  if (alignSelf !== 'auto') {
    alignItems = alignSelf;
  }

  const crossSize = flexLine._crossSize;
  switch (alignItems) {
    case 'flex-start':
    case 'stretch':
      if (flexWrap !== 'wrap-reverse') {
        view.layout(
          left,
          top + view.effectiveMarginTop,
          right,
          bottom + view.effectiveMarginTop,
        );
      } else {
        view.layout(
          left,
          top - view.effectiveMarginBottom,
          right,
          bottom - view.effectiveMarginBottom,
        );
      }
      break;
    case 'baseline':
      if (flexWrap !== 'wrap-reverse') {
        const marginTop = Math.max(
          flexLine._maxBaseline - getFlexBaseline(view),
          view.effectiveMarginTop,
        );
        view.layout(left, top + marginTop, right, bottom + marginTop);
      } else {
        const marginBottom = Math.max(
          flexLine._maxBaseline - view.getMeasuredHeight() + getFlexBaseline(view),
          view.effectiveMarginBottom,
        );
        view.layout(left, top - marginBottom, right, bottom - marginBottom);
      }
      break;
    case 'flex-end':
      if (flexWrap !== 'wrap-reverse') {
        view.layout(
          left,
          top + crossSize - view.getMeasuredHeight() - view.effectiveMarginBottom,
          right,
          top + crossSize - view.effectiveMarginBottom,
        );
      } else {
        view.layout(
          left,
          top - crossSize + view.getMeasuredHeight() + view.effectiveMarginTop,
          right,
          bottom - crossSize + view.getMeasuredHeight() + view.effectiveMarginTop,
        );
      }
      break;
    case 'center': {
      const topFromCrossAxis = (crossSize - view.getMeasuredHeight()) / 2;
      if (flexWrap !== 'wrap-reverse') {
        view.layout(
          left,
          top + topFromCrossAxis + view.effectiveMarginTop - view.effectiveMarginBottom,
          right,
          top +
            topFromCrossAxis +
            view.getMeasuredHeight() +
            view.effectiveMarginTop -
            view.effectiveMarginBottom,
        );
      } else {
        view.layout(
          left,
          top - topFromCrossAxis + view.effectiveMarginTop - view.effectiveMarginBottom,
          right,
          top -
            topFromCrossAxis +
            view.getMeasuredHeight() +
            view.effectiveMarginTop -
            view.effectiveMarginBottom,
        );
      }
      break;
    }
  }
}

function layoutVertical(
  host: FlexboxSolverHost,
  state: FlexboxSolverState,
  isRtl: boolean,
  fromBottomToTop: boolean,
  left: number,
  top: number,
  right: number,
  bottom: number,
  insets: FlexInsets,
): void {
  const paddingLeft = host.effectivePaddingLeft + host.effectiveBorderLeftWidth + insets.left;
  const paddingTop = host.effectivePaddingTop + host.effectiveBorderTopWidth + insets.top;
  const paddingRight = host.effectivePaddingRight + host.effectiveBorderRightWidth + insets.right;
  const paddingBottom =
    host.effectivePaddingBottom + host.effectiveBorderBottomWidth + insets.bottom;
  const colGap = getEffectiveColumnGap(host);
  const rowGap = getEffectiveRowGap(host);

  let childLeft = paddingLeft;
  let currentViewIndex = 0;

  const width = right - left;
  const height = bottom - top;
  let childRight = width - paddingRight;

  for (let i = 0; i < state.flexLines.length; i++) {
    const flexLine = state.flexLines[i]!;

    if (colGap > 0 && hasPrecedingFlexLines(state, i)) {
      childLeft += colGap;
      childRight -= colGap;
    }

    let childTop: number;
    let childBottom: number;
    let spaceBetweenItem = 0;

    switch (host.justifyContent) {
      case 'flex-start':
        childTop = paddingTop;
        childBottom = height - paddingBottom;
        break;
      case 'flex-end':
        childTop = height - flexLine._mainSize + paddingBottom;
        childBottom = flexLine._mainSize - paddingTop;
        break;
      case 'center':
        childTop =
          paddingTop + (height - insets.top - insets.bottom - flexLine._mainSize) / 2;
        childBottom =
          height - paddingBottom - (height - insets.top - insets.bottom - flexLine._mainSize) / 2;
        break;
      case 'space-around': {
        const visibleCount = flexLine.layoutVisibleItemCount;
        if (visibleCount !== 0) {
          spaceBetweenItem =
            (height - insets.top - insets.bottom - flexLine._mainSize) / visibleCount;
        }
        childTop = paddingTop + spaceBetweenItem / 2;
        childBottom = height - paddingBottom - spaceBetweenItem / 2;
        break;
      }
      case 'space-between': {
        const visibleCount = flexLine.layoutVisibleItemCount;
        const denominator = visibleCount !== 1 ? visibleCount - 1 : 1;
        childTop = paddingTop;
        spaceBetweenItem =
          (height - insets.top - insets.bottom - flexLine._mainSize) / denominator;
        childBottom = height - paddingBottom;
        break;
      }
      default:
        throw new Error(`Invalid justifyContent is set: ${String(host.justifyContent)}`);
    }
    spaceBetweenItem = Math.max(spaceBetweenItem, 0);

    for (let j = 0; j < flexLine._itemCount; j++) {
      const child = getReorderedChildAt(state, currentViewIndex);
      if (child === null) {
        continue;
      }
      if (child.isCollapsed) {
        currentViewIndex++;
        continue;
      }

      childTop += child.effectiveMarginTop;
      childBottom -= child.effectiveMarginBottom;

      if (rowGap > 0 && hasPrecedingViews(state, currentViewIndex, j)) {
        childTop += rowGap;
        childBottom -= rowGap;
      }

      const cw = child.getMeasuredWidth();
      const ch = child.getMeasuredHeight();

      if (isRtl) {
        if (fromBottomToTop) {
          layoutSingleChildVertical(
            child,
            flexLine,
            true,
            host.alignItems,
            childRight - cw,
            Math.round(childBottom) - ch,
            childRight,
            Math.round(childBottom),
          );
        } else {
          layoutSingleChildVertical(
            child,
            flexLine,
            true,
            host.alignItems,
            childRight - cw,
            Math.round(childTop),
            childRight,
            Math.round(childTop) + ch,
          );
        }
      } else {
        if (fromBottomToTop) {
          layoutSingleChildVertical(
            child,
            flexLine,
            false,
            host.alignItems,
            childLeft,
            Math.round(childBottom) - ch,
            childLeft + cw,
            Math.round(childBottom),
          );
        } else {
          layoutSingleChildVertical(
            child,
            flexLine,
            false,
            host.alignItems,
            childLeft,
            Math.round(childTop),
            childLeft + cw,
            Math.round(childTop) + ch,
          );
        }
      }

      childTop += ch + spaceBetweenItem + child.effectiveMarginBottom;
      childBottom -= ch + spaceBetweenItem + child.effectiveMarginTop;
      currentViewIndex++;

      const bounds = child._getCurrentLayoutBounds();
      flexLine._left = Math.min(flexLine._left, bounds.left - child.effectiveMarginLeft);
      flexLine._top = Math.min(flexLine._top, bounds.top - child.effectiveMarginTop);
      flexLine._right = Math.max(flexLine._right, bounds.right + child.effectiveMarginRight);
      flexLine._bottom = Math.max(flexLine._bottom, bounds.bottom + child.effectiveMarginBottom);
    }

    childLeft += flexLine._crossSize;
    childRight -= flexLine._crossSize;
  }
}

function layoutSingleChildVertical(
  view: View,
  flexLine: FlexLine,
  isRtl: boolean,
  alignItems: AlignItemsValue,
  left: number,
  top: number,
  right: number,
  bottom: number,
): void {
  const alignSelf = view.alignSelf;
  if (alignSelf !== 'auto') {
    alignItems = alignSelf;
  }
  const crossSize = flexLine._crossSize;

  switch (alignItems) {
    case 'flex-start':
    case 'stretch':
    case 'baseline':
      if (!isRtl) {
        view.layout(
          left + view.effectiveMarginLeft,
          top,
          right + view.effectiveMarginLeft,
          bottom,
        );
      } else {
        view.layout(
          left - view.effectiveMarginRight,
          top,
          right - view.effectiveMarginRight,
          bottom,
        );
      }
      break;
    case 'flex-end':
      if (!isRtl) {
        view.layout(
          left + crossSize - view.getMeasuredWidth() - view.effectiveMarginRight,
          top,
          right + crossSize - view.getMeasuredWidth() - view.effectiveMarginRight,
          bottom,
        );
      } else {
        view.layout(
          left - crossSize + view.getMeasuredWidth() + view.effectiveMarginLeft,
          top,
          right - crossSize + view.getMeasuredWidth() + view.effectiveMarginLeft,
          bottom,
        );
      }
      break;
    case 'center': {
      const leftFromCrossAxis = (crossSize - view.getMeasuredWidth()) / 2;
      if (!isRtl) {
        view.layout(
          left + leftFromCrossAxis + view.effectiveMarginLeft - view.effectiveMarginRight,
          top,
          right + leftFromCrossAxis + view.effectiveMarginLeft - view.effectiveMarginRight,
          bottom,
        );
      } else {
        view.layout(
          left - leftFromCrossAxis + view.effectiveMarginLeft - view.effectiveMarginRight,
          top,
          right - leftFromCrossAxis + view.effectiveMarginLeft - view.effectiveMarginRight,
          bottom,
        );
      }
      break;
    }
  }
}
