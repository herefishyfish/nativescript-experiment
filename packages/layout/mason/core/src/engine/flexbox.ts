import {
  AlignItems,
  DisplayMode,
  FlexDirection,
  FlexWrap,
  JustifyContent,
  PositionType,
} from '@ns-experiment/kernel';
import {
  clampSize,
  resolveChildAlign,
  resolveDimension,
  type FlexItem,
  type LayoutCallbacks,
  type MasonNodeRecord,
  type MeasureOutput,
} from './types.js';

export function measureFlexContainer(
  node: MasonNodeRecord,
  knownWidth: number | null,
  knownHeight: number | null,
  availWidth: number,
  availHeight: number,
  childAvailW: number,
  childAvailH: number,
  padX: number,
  padY: number,
  ctx: LayoutCallbacks,
): MeasureOutput {
  const s = node.style;
  const isRow =
    s.flexDirection === FlexDirection.ROW || s.flexDirection === FlexDirection.ROW_REVERSE;
  const mainGap = isRow ? s.columnGap : s.rowGap;

  if (isRow && s.flexWrap !== FlexWrap.NO_WRAP && Number.isFinite(childAvailW)) {
    let lineW = 0;
    let lineH = 0;
    let totalH = 0;
    let maxLineW = 0;
    let lineCount = 0;
    let lineItems = 0;
    for (const childId of node.children) {
      const child = ctx.getNode(childId);
      if (
        !child ||
        child.style.display === DisplayMode.NONE ||
        child.style.positionType === PositionType.ABSOLUTE
      ) {
        continue;
      }
      const cs = child.style;
      const cw = resolveDimension(cs.width, childAvailW);
      const ch = resolveDimension(cs.height, childAvailH);
      const measured = ctx.measureNode(child, cw, ch, childAvailW, childAvailH);
      const itemW = measured.width + cs.margin.left + cs.margin.right;
      const itemH = measured.height + cs.margin.top + cs.margin.bottom;
      const needed = lineItems > 0 ? lineW + s.columnGap + itemW : itemW;
      if (lineItems > 0 && needed > childAvailW) {
        totalH += lineH;
        if (lineW > maxLineW) maxLineW = lineW;
        lineCount++;
        lineW = itemW;
        lineH = itemH;
        lineItems = 1;
      } else {
        lineW = needed;
        if (itemH > lineH) lineH = itemH;
        lineItems++;
      }
    }
    if (lineItems > 0) {
      totalH += lineH;
      if (lineW > maxLineW) maxLineW = lineW;
      lineCount++;
    }
    if (lineCount > 1) {
      totalH += s.rowGap * (lineCount - 1);
    }
    return {
      width: clampSize(knownWidth ?? maxLineW + padX, s.minWidth, s.maxWidth, availWidth),
      height: clampSize(knownHeight ?? totalH + padY, s.minHeight, s.maxHeight, availHeight),
    };
  }

  let mainTotal = 0;
  let crossMax = 0;
  let inFlowCount = 0;

  for (const childId of node.children) {
    const child = ctx.getNode(childId);
    if (
      !child ||
      child.style.display === DisplayMode.NONE ||
      child.style.positionType === PositionType.ABSOLUTE
    ) {
      continue;
    }
    const cs = child.style;
    const cw = resolveDimension(cs.width, childAvailW);
    const ch = resolveDimension(cs.height, childAvailH);
    const measured = ctx.measureNode(child, cw, ch, childAvailW, childAvailH);

    const childMain = isRow
      ? measured.width + cs.margin.left + cs.margin.right
      : measured.height + cs.margin.top + cs.margin.bottom;
    const childCross = isRow
      ? measured.height + cs.margin.top + cs.margin.bottom
      : measured.width + cs.margin.left + cs.margin.right;

    mainTotal += childMain;
    if (childCross > crossMax) {
      crossMax = childCross;
    }
    inFlowCount++;
  }

  if (inFlowCount > 1) {
    mainTotal += mainGap * (inFlowCount - 1);
  }

  const intrinsicW = (isRow ? mainTotal : crossMax) + padX;
  const intrinsicH = (isRow ? crossMax : mainTotal) + padY;

  return {
    width: clampSize(knownWidth ?? intrinsicW, s.minWidth, s.maxWidth, availWidth),
    height: clampSize(knownHeight ?? intrinsicH, s.minHeight, s.maxHeight, availHeight),
  };
}

export function layoutFlexContainer(
  container: MasonNodeRecord,
  width: number,
  height: number,
  padLeft: number,
  padRight: number,
  padTop: number,
  padBottom: number,
  innerW: number,
  innerH: number,
  ctx: LayoutCallbacks,
): void {
  const s = container.style;
  const isRow =
    s.flexDirection === FlexDirection.ROW || s.flexDirection === FlexDirection.ROW_REVERSE;
  const isReverse =
    s.flexDirection === FlexDirection.ROW_REVERSE ||
    s.flexDirection === FlexDirection.COLUMN_REVERSE;

  const innerMain = isRow ? innerW : innerH;
  const innerCross = isRow ? innerH : innerW;
  const mainGap = isRow ? s.columnGap : s.rowGap;

  const inFlowItems: FlexItem[] = [];
  const absoluteNodes: MasonNodeRecord[] = [];

  for (const childId of container.children) {
    const child = ctx.getNode(childId);
    if (!child) {
      continue;
    }
    if (child.style.display === DisplayMode.NONE) {
      ctx.zeroSubtree(child);
      continue;
    }
    if (child.style.positionType === PositionType.ABSOLUTE) {
      absoluteNodes.push(child);
      continue;
    }

    const cs = child.style;
    const explicitW = resolveDimension(cs.width, innerW);
    const explicitH = resolveDimension(cs.height, innerH);
    const explicitBasis = resolveDimension(cs.flexBasis, innerMain);

    const explicitMain = explicitBasis ?? (isRow ? explicitW : explicitH);
    const explicitCross = isRow ? explicitH : explicitW;

    const measured = ctx.measureNode(
      child,
      isRow ? explicitMain : explicitCross,
      isRow ? explicitCross : explicitMain,
      innerW,
      innerH,
    );

    const baseMain = explicitMain !== null ? explicitMain : isRow ? measured.width : measured.height;
    const baseCross =
      explicitCross !== null ? explicitCross : isRow ? measured.height : measured.width;

    inFlowItems.push({
      node: child,
      baseMain,
      finalMain: baseMain,
      finalCross: baseCross,
      marginMainStart: isRow ? cs.margin.left : cs.margin.top,
      marginMainEnd: isRow ? cs.margin.right : cs.margin.bottom,
      marginCrossStart: isRow ? cs.margin.top : cs.margin.left,
      marginCrossEnd: isRow ? cs.margin.bottom : cs.margin.right,
      explicitCross,
      flexGrow: cs.flexGrow,
      flexShrink: cs.flexShrink,
    });
  }

  // 1. Resolve flexible lengths along the main axis (with multi-line row wrap when enabled)
  if (isRow && s.flexWrap !== FlexWrap.NO_WRAP && inFlowItems.length > 0) {
    const lines: FlexItem[][] = [];
    let currentLine: FlexItem[] = [];
    let currentW = 0;
    for (const item of inFlowItems) {
      const itemOuter = item.baseMain + item.marginMainStart + item.marginMainEnd;
      const needed = currentLine.length > 0 ? currentW + mainGap + itemOuter : itemOuter;
      if (currentLine.length > 0 && needed > innerMain) {
        lines.push(currentLine);
        currentLine = [item];
        currentW = itemOuter;
      } else {
        currentLine.push(item);
        currentW = needed;
      }
    }
    if (currentLine.length > 0) {
      lines.push(currentLine);
    }
    if (s.flexWrap === FlexWrap.WRAP_REVERSE) {
      lines.reverse();
    }
    let crossCursor = padTop;
    for (const line of lines) {
      const orderedLine = isReverse ? line.slice().reverse() : line;
      let lineCrossMax = 0;
      for (const item of orderedLine) {
        const itemOuterCross = item.finalCross + item.marginCrossStart + item.marginCrossEnd;
        if (itemOuterCross > lineCrossMax) lineCrossMax = itemOuterCross;
      }
      let mainCursor = padLeft;
      for (let i = 0; i < orderedLine.length; i++) {
        const item = orderedLine[i]!;
        item.node.rect.x = mainCursor + item.marginMainStart;
        item.node.rect.y = crossCursor + item.marginCrossStart;
        item.node.rect.width = item.finalMain;
        item.node.rect.height = item.finalCross;
        ctx.layoutChildren(item.node, item.finalMain, item.finalCross);
        mainCursor += item.marginMainStart + item.finalMain + item.marginMainEnd + mainGap;
      }
      crossCursor += lineCrossMax + s.rowGap;
    }
    for (const abs of absoluteNodes) {
      const cs = abs.style;
      const absW = resolveDimension(cs.width, innerW);
      const absH = resolveDimension(cs.height, innerH);
      const measured = ctx.measureNode(abs, absW, absH, innerW, innerH);
      abs.rect.x = padLeft + (cs.inset.left ?? 0) + cs.margin.left;
      abs.rect.y = padTop + (cs.inset.top ?? 0) + cs.margin.top;
      abs.rect.width = clampSize(absW ?? measured.width, cs.minWidth, cs.maxWidth, innerW);
      abs.rect.height = clampSize(absH ?? measured.height, cs.minHeight, cs.maxHeight, innerH);
      ctx.layoutChildren(abs, abs.rect.width, abs.rect.height);
    }
    return;
  }

  const count = inFlowItems.length;
  const totalGaps = count > 1 ? mainGap * (count - 1) : 0;
  let usedMain = totalGaps;
  let totalGrow = 0;
  let totalShrinkScaled = 0;

  for (const item of inFlowItems) {
    usedMain += item.baseMain + item.marginMainStart + item.marginMainEnd;
    totalGrow += item.flexGrow;
    totalShrinkScaled += item.flexShrink * Math.max(item.baseMain, 0);
  }

  const freeSpace = innerMain - usedMain;

  if (freeSpace > 0 && totalGrow > 0) {
    for (const item of inFlowItems) {
      if (item.flexGrow > 0) {
        const grown = item.baseMain + (freeSpace * item.flexGrow) / totalGrow;
        item.finalMain = isRow
          ? clampSize(grown, item.node.style.minWidth, item.node.style.maxWidth, innerW)
          : clampSize(grown, item.node.style.minHeight, item.node.style.maxHeight, innerH);
      }
    }
  } else if (freeSpace < 0 && totalShrinkScaled > 0) {
    const overflow = -freeSpace;
    for (const item of inFlowItems) {
      if (item.flexShrink > 0 && item.baseMain > 0) {
        const share = (item.flexShrink * item.baseMain) / totalShrinkScaled;
        const shrunk = Math.max(0, item.baseMain - overflow * share);
        item.finalMain = isRow
          ? clampSize(shrunk, item.node.style.minWidth, item.node.style.maxWidth, innerW)
          : clampSize(shrunk, item.node.style.minHeight, item.node.style.maxHeight, innerH);
      }
    }
  }

  // Recompute cross size if main size changed (e.g. text wrapping or stretch)
  for (const item of inFlowItems) {
    const cs = item.node.style;
    const align = resolveChildAlign(s.alignItems, cs.alignSelf);
    if (align === AlignItems.STRETCH && item.explicitCross === null) {
      const stretched = Math.max(0, innerCross - item.marginCrossStart - item.marginCrossEnd);
      item.finalCross = isRow
        ? clampSize(stretched, cs.minHeight, cs.maxHeight, innerH)
        : clampSize(stretched, cs.minWidth, cs.maxWidth, innerW);
    } else if (item.explicitCross === null && item.finalMain !== item.baseMain) {
      const remeasured = ctx.measureNode(
        item.node,
        isRow ? item.finalMain : null,
        isRow ? null : item.finalMain,
        innerW,
        innerH,
      );
      item.finalCross = isRow ? remeasured.height : remeasured.width;
    }
  }

  // 2. Justify content along the main axis
  let finalUsedMain = totalGaps;
  for (const item of inFlowItems) {
    finalUsedMain += item.finalMain + item.marginMainStart + item.marginMainEnd;
  }
  const remainingMain = Math.max(0, innerMain - finalUsedMain);

  let mainCursor = isRow ? padLeft : padTop;
  let extraGap = 0;

  switch (s.justifyContent) {
    case JustifyContent.FLEX_END:
      mainCursor += remainingMain;
      break;
    case JustifyContent.CENTER:
      mainCursor += remainingMain / 2;
      break;
    case JustifyContent.SPACE_BETWEEN:
      if (count > 1) {
        extraGap = remainingMain / (count - 1);
      }
      break;
    case JustifyContent.SPACE_AROUND:
      if (count > 0) {
        const space = remainingMain / count;
        mainCursor += space / 2;
        extraGap = space;
      }
      break;
    case JustifyContent.SPACE_EVENLY:
      if (count > 0) {
        const space = remainingMain / (count + 1);
        mainCursor += space;
        extraGap = space;
      }
      break;
    case JustifyContent.FLEX_START:
    default:
      break;
  }

  const ordered = isReverse ? inFlowItems.slice().reverse() : inFlowItems;
  const crossStart = isRow ? padTop : padLeft;

  for (let i = 0; i < ordered.length; i++) {
    const item = ordered[i]!;
    const cs = item.node.style;
    const align = resolveChildAlign(s.alignItems, cs.alignSelf);

    const mainPos = mainCursor + item.marginMainStart;
    let crossPos = crossStart + item.marginCrossStart;
    const freeCross = innerCross - (item.finalCross + item.marginCrossStart + item.marginCrossEnd);

    switch (align) {
      case AlignItems.FLEX_END:
        crossPos += freeCross;
        break;
      case AlignItems.CENTER:
        crossPos += freeCross / 2;
        break;
      case AlignItems.STRETCH:
      case AlignItems.FLEX_START:
      case AlignItems.BASELINE:
      default:
        break;
    }

    const childX = isRow ? mainPos : crossPos;
    const childY = isRow ? crossPos : mainPos;
    const childW = isRow ? item.finalMain : item.finalCross;
    const childH = isRow ? item.finalCross : item.finalMain;

    item.node.rect.x = childX;
    item.node.rect.y = childY;
    item.node.rect.width = childW;
    item.node.rect.height = childH;

    ctx.layoutChildren(item.node, childW, childH);

    mainCursor += item.marginMainStart + item.finalMain + item.marginMainEnd;
    if (i + 1 < ordered.length) {
      mainCursor += mainGap + extraGap;
    }
  }

  // 3. Layout out-of-flow absolute children relative to container padding box
  for (const abs of absoluteNodes) {
    const cs = abs.style;
    let absW = resolveDimension(cs.width, innerW);
    let absH = resolveDimension(cs.height, innerH);

    if (absW === null && cs.inset.left !== null && cs.inset.right !== null) {
      absW = Math.max(0, innerW - cs.inset.left - cs.inset.right);
    }
    if (absH === null && cs.inset.top !== null && cs.inset.bottom !== null) {
      absH = Math.max(0, innerH - cs.inset.top - cs.inset.bottom);
    }

    const measured = ctx.measureNode(abs, absW, absH, innerW, innerH);
    const finalW = clampSize(absW ?? measured.width, cs.minWidth, cs.maxWidth, innerW);
    const finalH = clampSize(absH ?? measured.height, cs.minHeight, cs.maxHeight, innerH);

    let absX = padLeft + cs.margin.left;
    if (cs.inset.left !== null) {
      absX = padLeft + cs.inset.left + cs.margin.left;
    } else if (cs.inset.right !== null) {
      absX = width - padRight - cs.inset.right - finalW - cs.margin.right;
    }

    let absY = padTop + cs.margin.top;
    if (cs.inset.top !== null) {
      absY = padTop + cs.inset.top + cs.margin.top;
    } else if (cs.inset.bottom !== null) {
      absY = height - padBottom - cs.inset.bottom - finalH - cs.margin.bottom;
    }

    abs.rect.x = absX;
    abs.rect.y = absY;
    abs.rect.width = finalW;
    abs.rect.height = finalH;

    ctx.layoutChildren(abs, finalW, finalH);
  }
}
