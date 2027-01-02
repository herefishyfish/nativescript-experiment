import { StyleUnit } from '@ns-experiment/kernel';
import { MasonEdgeMask, MasonStyleProp } from './constants.js';
import type { MasonWebStyle, WebDimensionInput } from './style-types.js';
import {
  buildLogicalEdgeDecls,
  formatCssLength,
  isDynamicCssDimension,
  resolveAlignContent,
  resolveAlignItems,
  resolveAlignSelf,
  resolveDock,
  resolveFlexDirection,
  resolveFlexWrap,
  resolveJustifyContent,
  resolveMobileAlign,
  resolveOrientation,
  resolveOverflow,
  resolvePosition,
  resolveWebDimension,
} from './resolvers.js';
import {
  applyCssBlock,
  emitEdges,
  setAspectRatio,
  setBoxSizing,
  setClear,
  setDirection,
  setFloat,
  setGridArea,
  setGridAutoColumns,
  setGridAutoFlow,
  setGridAutoRows,
  setGridPlacement,
  setGridTemplateAreas,
  setGridTemplateColumns,
  setGridTemplateRows,
  setLayoutMode,
  setLayoutOnlyHint,
  setOverflow,
  setStyleStr,
  setWebDisplay,
  setWritingMode,
  setZIndex,
  type MasonCommandSink,
} from './commands.js';

/** Apply a declarative Web Layout + Hybrid Mobile style object to a kernel node via SAB commands. */
export function applyWebStyleToKernel<TNode extends number>(
  sink: MasonCommandSink<TNode>,
  nodeId: TNode,
  style: MasonWebStyle,
): void {
  if (style.display !== undefined) {
    setWebDisplay(sink, nodeId, style.display);
  }
  if (style.layoutMode !== undefined) {
    setLayoutMode(sink, nodeId, style.layoutMode);
  }
  if (style.isLayoutOnly !== undefined) {
    setLayoutOnlyHint(sink, nodeId, style.isLayoutOnly);
  }

  // Box sizing & overflow
  if (style.boxSizing !== undefined) {
    setBoxSizing(sink, nodeId, style.boxSizing);
  }
  if (style.overflow !== undefined) {
    setOverflow(sink, nodeId, style.overflow);
  }
  if (style.overflowX !== undefined) {
    sink.setStyleI32(nodeId, MasonStyleProp.OVERFLOW_X, resolveOverflow(style.overflowX));
  }
  if (style.overflowY !== undefined) {
    sink.setStyleI32(nodeId, MasonStyleProp.OVERFLOW_Y, resolveOverflow(style.overflowY));
  }
  if (style.scrollbarWidth !== undefined) {
    sink.setStyleF32(
      nodeId,
      MasonStyleProp.SCROLLBAR_WIDTH,
      style.scrollbarWidth,
      StyleUnit.POINTS,
    );
  }

  // Flexbox & alignment
  if (style.flexDirection !== undefined) {
    sink.setStyleI32(
      nodeId,
      MasonStyleProp.FLEX_DIRECTION,
      resolveFlexDirection(style.flexDirection),
    );
  }
  if (style.flexWrap !== undefined) {
    sink.setStyleI32(nodeId, MasonStyleProp.FLEX_WRAP, resolveFlexWrap(style.flexWrap));
  }
  if (style.justifyContent !== undefined) {
    sink.setStyleI32(
      nodeId,
      MasonStyleProp.JUSTIFY_CONTENT,
      resolveJustifyContent(style.justifyContent),
    );
  }
  if (style.alignItems !== undefined) {
    sink.setStyleI32(nodeId, MasonStyleProp.ALIGN_ITEMS, resolveAlignItems(style.alignItems));
  }
  if (style.alignSelf !== undefined) {
    sink.setStyleI32(nodeId, MasonStyleProp.ALIGN_SELF, resolveAlignSelf(style.alignSelf));
  }
  if (style.alignContent !== undefined) {
    sink.setStyleI32(
      nodeId,
      MasonStyleProp.ALIGN_CONTENT,
      resolveAlignContent(style.alignContent),
    );
  }
  if (style.justifyItems !== undefined) {
    sink.setStyleI32(
      nodeId,
      MasonStyleProp.JUSTIFY_ITEMS,
      resolveAlignItems(style.justifyItems),
    );
  }
  if (style.justifySelf !== undefined) {
    sink.setStyleI32(nodeId, MasonStyleProp.JUSTIFY_SELF, resolveAlignSelf(style.justifySelf));
  }
  if (style.flexGrow !== undefined) {
    sink.setStyleF32(nodeId, MasonStyleProp.FLEX_GROW, style.flexGrow, StyleUnit.POINTS);
  }
  if (style.flexShrink !== undefined) {
    sink.setStyleF32(nodeId, MasonStyleProp.FLEX_SHRINK, style.flexShrink, StyleUnit.POINTS);
  }
  if (style.flexBasis !== undefined) {
    const dim = resolveWebDimension(style.flexBasis);
    sink.setStyleF32(nodeId, MasonStyleProp.FLEX_BASIS, dim.value, dim.unit);
  }
  if (style.flexOrder !== undefined) {
    sink.setStyleI32(nodeId, MasonStyleProp.FLEX_ORDER, style.flexOrder | 0);
  }

  // CSS Grid
  if (style.gridTemplateColumns !== undefined) {
    setGridTemplateColumns(sink, nodeId, style.gridTemplateColumns);
  }
  if (style.gridTemplateRows !== undefined) {
    setGridTemplateRows(sink, nodeId, style.gridTemplateRows);
  }
  if (style.gridTemplateAreas !== undefined) {
    setGridTemplateAreas(sink, nodeId, style.gridTemplateAreas);
  }
  if (style.gridAutoColumns !== undefined) {
    setGridAutoColumns(sink, nodeId, style.gridAutoColumns);
  }
  if (style.gridAutoRows !== undefined) {
    setGridAutoRows(sink, nodeId, style.gridAutoRows);
  }
  if (style.gridAutoFlow !== undefined) {
    setGridAutoFlow(sink, nodeId, style.gridAutoFlow);
  }
  if (style.gridColumn !== undefined) {
    setStyleStr(sink, nodeId, MasonStyleProp.GRID_COLUMN, style.gridColumn);
  }
  if (style.gridRow !== undefined) {
    setStyleStr(sink, nodeId, MasonStyleProp.GRID_ROW_SHORTHAND, style.gridRow);
  }
  if (style.gridArea !== undefined) {
    setGridArea(sink, nodeId, style.gridArea);
  }
  if (style.gridPlacement !== undefined) {
    setGridPlacement(sink, nodeId, style.gridPlacement);
  }

  // CSS v2.1.0 direction, writing-mode, stacking, float/clear
  if (style.direction !== undefined) {
    setDirection(sink, nodeId, style.direction);
  }
  if (style.writingMode !== undefined) {
    setWritingMode(sink, nodeId, style.writingMode);
  }
  if (style.zIndex !== undefined) {
    setZIndex(sink, nodeId, style.zIndex);
  }
  if (style.float !== undefined) {
    setFloat(sink, nodeId, style.float);
  }
  if (style.clear !== undefined) {
    setClear(sink, nodeId, style.clear);
  }

  // Batch rich CSS v2.1.0 visual, typography, logical & calc() declarations into one `0x25` command
  const cssDecls: string[] = [];
  const emitDimOrCss = (propId: MasonStyleProp, cssProp: string, raw: WebDimensionInput): void => {
    if (isDynamicCssDimension(raw)) {
      cssDecls.push(`${cssProp}: ${String(raw).trim()}`);
    } else {
      const dim = resolveWebDimension(raw);
      sink.setStyleF32(nodeId, propId, dim.value, dim.unit);
    }
  };

  // Sizing & aspect ratio
  if (style.width !== undefined) {
    emitDimOrCss(MasonStyleProp.WIDTH, 'width', style.width);
  }
  if (style.height !== undefined) {
    emitDimOrCss(MasonStyleProp.HEIGHT, 'height', style.height);
  }
  if (style.minWidth !== undefined) {
    emitDimOrCss(MasonStyleProp.MIN_WIDTH, 'min-width', style.minWidth);
  }
  if (style.minHeight !== undefined) {
    emitDimOrCss(MasonStyleProp.MIN_HEIGHT, 'min-height', style.minHeight);
  }
  if (style.maxWidth !== undefined) {
    emitDimOrCss(MasonStyleProp.MAX_WIDTH, 'max-width', style.maxWidth);
  }
  if (style.maxHeight !== undefined) {
    emitDimOrCss(MasonStyleProp.MAX_HEIGHT, 'max-height', style.maxHeight);
  }
  if (style.aspectRatio !== undefined) {
    setAspectRatio(sink, nodeId, style.aspectRatio);
  }

  // Gaps
  if (style.gap !== undefined) {
    sink.setStyleF32(nodeId, MasonStyleProp.GAP, style.gap, StyleUnit.POINTS);
  }
  if (style.rowGap !== undefined) {
    sink.setStyleF32(nodeId, MasonStyleProp.ROW_GAP, style.rowGap, StyleUnit.POINTS);
  }
  if (style.columnGap !== undefined) {
    sink.setStyleF32(nodeId, MasonStyleProp.COLUMN_GAP, style.columnGap, StyleUnit.POINTS);
  }

  // Positioning & edges
  if (style.position !== undefined) {
    sink.setStyleI32(nodeId, MasonStyleProp.POSITION_TYPE, resolvePosition(style.position));
  }
  if (style.margin !== undefined) {
    emitEdges(sink, nodeId, MasonStyleProp.MARGIN, style.margin);
  }
  if (style.padding !== undefined) {
    emitEdges(sink, nodeId, MasonStyleProp.PADDING, style.padding);
  }
  if (style.border !== undefined) {
    emitEdges(sink, nodeId, MasonStyleProp.BORDER, style.border);
  }
  if (style.inset !== undefined) {
    emitEdges(sink, nodeId, MasonStyleProp.INSET, style.inset);
  }
  if (style.top !== undefined) {
    sink.setStyleEdgesF32(nodeId, MasonStyleProp.INSET, style.top, MasonEdgeMask.TOP);
  }
  if (style.right !== undefined) {
    sink.setStyleEdgesF32(nodeId, MasonStyleProp.INSET, style.right, MasonEdgeMask.RIGHT);
  }
  if (style.bottom !== undefined) {
    sink.setStyleEdgesF32(nodeId, MasonStyleProp.INSET, style.bottom, MasonEdgeMask.BOTTOM);
  }
  if (style.left !== undefined) {
    sink.setStyleEdgesF32(nodeId, MasonStyleProp.INSET, style.left, MasonEdgeMask.LEFT);
  }

  // Hybrid NativeScript Mobile layout props
  if (style.orientation !== undefined) {
    sink.setStyleI32(nodeId, MasonStyleProp.ORIENTATION, resolveOrientation(style.orientation));
  }
  if (style.dock !== undefined) {
    sink.setStyleI32(nodeId, MasonStyleProp.DOCK, resolveDock(style.dock));
  }
  if (style.stretchLastChild !== undefined) {
    sink.setStyleI32(nodeId, MasonStyleProp.STRETCH_LAST_CHILD, style.stretchLastChild ? 1 : 0);
  }
  if (style.horizontalAlignment !== undefined) {
    sink.setStyleI32(
      nodeId,
      MasonStyleProp.HORIZONTAL_ALIGNMENT,
      resolveMobileAlign(style.horizontalAlignment),
    );
  }
  if (style.verticalAlignment !== undefined) {
    sink.setStyleI32(
      nodeId,
      MasonStyleProp.VERTICAL_ALIGNMENT,
      resolveMobileAlign(style.verticalAlignment),
    );
  }
  if (style.absLeft !== undefined) {
    sink.setStyleF32(nodeId, MasonStyleProp.ABS_LEFT, style.absLeft, StyleUnit.POINTS);
  }
  if (style.absTop !== undefined) {
    sink.setStyleF32(nodeId, MasonStyleProp.ABS_TOP, style.absTop, StyleUnit.POINTS);
  }
  if (style.wrapItemWidth !== undefined) {
    sink.setStyleF32(
      nodeId,
      MasonStyleProp.WRAP_ITEM_WIDTH,
      style.wrapItemWidth,
      StyleUnit.POINTS,
    );
  }
  if (style.wrapItemHeight !== undefined) {
    sink.setStyleF32(
      nodeId,
      MasonStyleProp.WRAP_ITEM_HEIGHT,
      style.wrapItemHeight,
      StyleUnit.POINTS,
    );
  }
  if (style.mobileGridRow !== undefined) {
    sink.setStyleI32(nodeId, MasonStyleProp.GRID_ROW, Math.max(0, style.mobileGridRow | 0));
  }
  if (style.mobileGridCol !== undefined) {
    sink.setStyleI32(nodeId, MasonStyleProp.GRID_COL, Math.max(0, style.mobileGridCol | 0));
  }
  if (style.mobileGridRowSpan !== undefined) {
    sink.setStyleI32(
      nodeId,
      MasonStyleProp.GRID_ROW_SPAN,
      Math.max(1, style.mobileGridRowSpan | 0),
    );
  }
  if (style.mobileGridColSpan !== undefined) {
    sink.setStyleI32(
      nodeId,
      MasonStyleProp.GRID_COL_SPAN,
      Math.max(1, style.mobileGridColSpan | 0),
    );
  }

  // Collect remaining CSS v2.1.0 logical, placement, visual & typography declarations into one 0x25 block
  const pushDimDecl = (cssProp: string, v: WebDimensionInput | undefined): void => {
    if (v === undefined) return;
    if (typeof v === 'number') cssDecls.push(`${cssProp}: ${v}px`);
    else if (typeof v === 'string') cssDecls.push(`${cssProp}: ${v.trim()}`);
    else if (v.unit === 'auto' || v.unit === StyleUnit.AUTO) cssDecls.push(`${cssProp}: auto`);
    else if (v.unit === '%' || v.unit === StyleUnit.PERCENT) cssDecls.push(`${cssProp}: ${v.value}%`);
    else cssDecls.push(`${cssProp}: ${v.value}px`);
  };

  if (style.placeItems !== undefined) cssDecls.push(`place-items: ${style.placeItems}`);
  if (style.placeSelf !== undefined) cssDecls.push(`place-self: ${style.placeSelf}`);
  if (style.placeContent !== undefined) cssDecls.push(`place-content: ${style.placeContent}`);
  if (style.logicalMargin !== undefined) cssDecls.push(...buildLogicalEdgeDecls('margin', style.logicalMargin));
  if (style.logicalPadding !== undefined) cssDecls.push(...buildLogicalEdgeDecls('padding', style.logicalPadding));
  if (style.logicalInset !== undefined) cssDecls.push(...buildLogicalEdgeDecls('inset', style.logicalInset));
  pushDimDecl('inline-size', style.inlineSize);
  pushDimDecl('block-size', style.blockSize);
  pushDimDecl('min-inline-size', style.minInlineSize);
  pushDimDecl('min-block-size', style.minBlockSize);
  pushDimDecl('max-inline-size', style.maxInlineSize);
  pushDimDecl('max-block-size', style.maxBlockSize);

  if (style.background !== undefined) cssDecls.push(`background: ${style.background}`);
  if (style.backgroundColor !== undefined) cssDecls.push(`background-color: ${style.backgroundColor}`);
  if (style.backgroundImage !== undefined) cssDecls.push(`background-image: ${style.backgroundImage}`);
  if (style.borderRadius !== undefined) cssDecls.push(`border-radius: ${formatCssLength(style.borderRadius)}`);
  if (style.borderStyle !== undefined) cssDecls.push(`border-style: ${style.borderStyle}`);
  if (style.borderColor !== undefined) cssDecls.push(`border-color: ${style.borderColor}`);
  if (style.boxShadow !== undefined) cssDecls.push(`box-shadow: ${style.boxShadow}`);
  if (style.textShadow !== undefined) cssDecls.push(`text-shadow: ${style.textShadow}`);
  if (style.filter !== undefined) cssDecls.push(`filter: ${style.filter}`);
  if (style.backdropFilter !== undefined) cssDecls.push(`backdrop-filter: ${style.backdropFilter}`);
  if (style.clipPath !== undefined) cssDecls.push(`clip-path: ${style.clipPath}`);
  if (style.transform !== undefined) cssDecls.push(`transform: ${style.transform}`);
  if (style.transformOrigin !== undefined) cssDecls.push(`transform-origin: ${style.transformOrigin}`);
  if (style.opacity !== undefined) cssDecls.push(`opacity: ${style.opacity}`);
  if (style.visibility !== undefined) cssDecls.push(`visibility: ${style.visibility}`);
  if (style.objectFit !== undefined) cssDecls.push(`object-fit: ${style.objectFit}`);
  if (style.objectPosition !== undefined) cssDecls.push(`object-position: ${style.objectPosition}`);
  if (style.pointerEvents !== undefined) cssDecls.push(`pointer-events: ${style.pointerEvents}`);
  if (style.cursor !== undefined) cssDecls.push(`cursor: ${style.cursor}`);
  if (style.mixBlendMode !== undefined) cssDecls.push(`mix-blend-mode: ${style.mixBlendMode}`);
  if (style.color !== undefined) cssDecls.push(`color: ${style.color}`);
  if (style.fontSize !== undefined) cssDecls.push(`font-size: ${formatCssLength(style.fontSize)}`);
  if (style.fontWeight !== undefined) cssDecls.push(`font-weight: ${style.fontWeight}`);
  if (style.fontStyle !== undefined) cssDecls.push(`font-style: ${style.fontStyle}`);
  if (style.lineHeight !== undefined) cssDecls.push(`line-height: ${style.lineHeight}`);
  if (style.letterSpacing !== undefined) cssDecls.push(`letter-spacing: ${formatCssLength(style.letterSpacing)}`);
  if (style.wordSpacing !== undefined) cssDecls.push(`word-spacing: ${formatCssLength(style.wordSpacing)}`);
  if (style.textAlign !== undefined) cssDecls.push(`text-align: ${style.textAlign}`);
  if (style.textDecoration !== undefined) cssDecls.push(`text-decoration: ${style.textDecoration}`);
  if (style.textTransform !== undefined) cssDecls.push(`text-transform: ${style.textTransform}`);
  if (style.textOverflow !== undefined) cssDecls.push(`text-overflow: ${style.textOverflow}`);
  if (style.whiteSpace !== undefined) cssDecls.push(`white-space: ${style.whiteSpace}`);
  if (style.textIndent !== undefined) cssDecls.push(`text-indent: ${formatCssLength(style.textIndent)}`);
  if (style.lineClamp !== undefined) cssDecls.push(`line-clamp: ${style.lineClamp}`);
  if (style.fontVariantNumeric !== undefined) cssDecls.push(`font-variant-numeric: ${style.fontVariantNumeric}`);
  if (style.caretColor !== undefined) cssDecls.push(`caret-color: ${style.caretColor}`);
  if (style.cssBlock !== undefined && style.cssBlock.trim().length > 0) {
    cssDecls.push(style.cssBlock.trim());
  }

  if (cssDecls.length > 0) {
    applyCssBlock(sink, nodeId, cssDecls.join('; '));
  }
}
