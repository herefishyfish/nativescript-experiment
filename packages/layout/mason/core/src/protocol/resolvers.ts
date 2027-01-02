import { StyleUnit } from '@ns-experiment/kernel';
import {
  MasonAlignContent,
  MasonAlignSelf,
  MasonBoxSizing,
  MasonDock,
  MasonGridAutoFlow,
  MasonLayoutMode,
  MasonMobileAlign,
  MasonOrientation,
  MasonOverflow,
  MasonPositionType,
  MasonWireAlignItems,
  MasonWireDisplay,
  MasonWireFlexDirection,
  MasonWireFlexWrap,
  MasonWireJustifyContent,
} from './constants.js';
import {
  MasonClear,
  MasonDirection,
  MasonFloat,
  MasonWritingMode,
} from './visual-enums.js';
import type {
  MobileAlignInput,
  MobileDockInput,
  MobileOrientationInput,
  WebAlignContentInput,
  WebAlignItemsInput,
  WebAlignSelfInput,
  WebBoxSizingInput,
  WebClearInput,
  WebDimensionInput,
  WebDirectionInput,
  WebDisplayInput,
  WebFlexDirectionInput,
  WebFlexWrapInput,
  WebFloatInput,
  WebGridAutoFlowInput,
  WebJustifyContentInput,
  WebLayoutModeInput,
  WebLengthValue,
  WebLogicalEdgesInput,
  WebOverflowInput,
  WebPositionInput,
  WebWritingModeInput,
} from './style-types.js';

/* ============================================================================
 * Ergonomic Value Parsing & Resolution Helpers
 * ============================================================================ */

export function resolveWebDisplay(input: WebDisplayInput): MasonWireDisplay {
  if (typeof input === 'number') {
    return input;
  }
  switch (input.trim().toLowerCase()) {
    case 'grid':
      return MasonWireDisplay.GRID;
    case 'block':
      return MasonWireDisplay.BLOCK;
    case 'none':
      return MasonWireDisplay.NONE;
    case 'inline':
      return MasonWireDisplay.INLINE;
    case 'inline-block':
      return MasonWireDisplay.INLINE_BLOCK;
    case 'inline-flex':
      return MasonWireDisplay.INLINE_FLEX;
    case 'inline-grid':
      return MasonWireDisplay.INLINE_GRID;
    case 'flow-root':
      return MasonWireDisplay.FLOW_ROOT;
    case 'flex':
    default:
      return MasonWireDisplay.FLEX;
  }
}

export function resolveLayoutMode(input: WebLayoutModeInput): MasonLayoutMode {
  if (typeof input === 'number') {
    return input;
  }
  switch (input.trim().toLowerCase()) {
    case 'grid':
    case 'css-grid':
      return MasonLayoutMode.CSS_GRID;
    case 'block':
    case 'css-block':
      return MasonLayoutMode.CSS_BLOCK;
    case 'none':
      return MasonLayoutMode.NONE;
    case 'stack':
    case 'mobile-stack':
      return MasonLayoutMode.MOBILE_STACK;
    case 'dock':
    case 'mobile-dock':
      return MasonLayoutMode.MOBILE_DOCK;
    case 'wrap':
    case 'mobile-wrap':
      return MasonLayoutMode.MOBILE_WRAP;
    case 'absolute':
    case 'mobile-absolute':
      return MasonLayoutMode.MOBILE_ABSOLUTE;
    case 'mobile-grid':
    case 'ns-grid':
      return MasonLayoutMode.MOBILE_GRID;
    case 'flex':
    case 'css-flex':
    default:
      return MasonLayoutMode.CSS_FLEX;
  }
}

export function resolveGridAutoFlow(input: WebGridAutoFlowInput): MasonGridAutoFlow {
  if (typeof input === 'number') {
    return input;
  }
  const normalized = input.trim().toLowerCase().replace(/\s+/g, ' ');
  switch (normalized) {
    case 'column':
    case 'col':
      return MasonGridAutoFlow.COLUMN;
    case 'row dense':
    case 'row-dense':
    case 'dense':
      return MasonGridAutoFlow.ROW_DENSE;
    case 'column dense':
    case 'column-dense':
    case 'col dense':
    case 'col-dense':
      return MasonGridAutoFlow.COLUMN_DENSE;
    case 'row':
    default:
      return MasonGridAutoFlow.ROW;
  }
}

export function resolveBoxSizing(input: WebBoxSizingInput): MasonBoxSizing {
  if (typeof input === 'number') {
    return input;
  }
  return input.trim().toLowerCase() === 'content-box'
    ? MasonBoxSizing.CONTENT_BOX
    : MasonBoxSizing.BORDER_BOX;
}

export function resolveOverflow(input: WebOverflowInput): MasonOverflow {
  if (typeof input === 'number') {
    return input;
  }
  switch (input.trim().toLowerCase()) {
    case 'clip':
      return MasonOverflow.CLIP;
    case 'hidden':
      return MasonOverflow.HIDDEN;
    case 'scroll':
      return MasonOverflow.SCROLL;
    case 'visible':
    default:
      return MasonOverflow.VISIBLE;
  }
}

export function resolveWebDimension(
  input: WebDimensionInput,
): { readonly value: number; readonly unit: StyleUnit } {
  if (typeof input === 'number') {
    return Number.isFinite(input)
      ? { value: input, unit: StyleUnit.POINTS }
      : { value: 0, unit: StyleUnit.AUTO };
  }
  if (typeof input === 'object' && input !== null) {
    const u = input.unit;
    if (u === 'auto' || u === StyleUnit.AUTO) {
      return { value: 0, unit: StyleUnit.AUTO };
    }
    if (u === '%' || u === StyleUnit.PERCENT) {
      return { value: input.value, unit: StyleUnit.PERCENT };
    }
    return { value: input.value, unit: StyleUnit.POINTS };
  }
  const trimmed = input.trim().toLowerCase();
  if (trimmed === '' || trimmed === 'auto') {
    return { value: 0, unit: StyleUnit.AUTO };
  }
  if (trimmed.endsWith('%')) {
    const pct = Number.parseFloat(trimmed.slice(0, -1));
    return Number.isFinite(pct)
      ? { value: pct, unit: StyleUnit.PERCENT }
      : { value: 0, unit: StyleUnit.AUTO };
  }
  const px = Number.parseFloat(trimmed.replace(/(dip|dp|px)$/, ''));
  return Number.isFinite(px)
    ? { value: px, unit: StyleUnit.POINTS }
    : { value: 0, unit: StyleUnit.AUTO };
}

export function resolveFlexDirection(input: WebFlexDirectionInput): MasonWireFlexDirection {
  if (typeof input === 'number') return input;
  switch (input.trim().toLowerCase()) {
    case 'column':
      return MasonWireFlexDirection.COLUMN;
    case 'row-reverse':
      return MasonWireFlexDirection.ROW_REVERSE;
    case 'column-reverse':
      return MasonWireFlexDirection.COLUMN_REVERSE;
    case 'row':
    default:
      return MasonWireFlexDirection.ROW;
  }
}

export function resolveFlexWrap(input: WebFlexWrapInput): MasonWireFlexWrap {
  if (typeof input === 'number') return input;
  switch (input.trim().toLowerCase()) {
    case 'wrap':
      return MasonWireFlexWrap.WRAP;
    case 'wrap-reverse':
      return MasonWireFlexWrap.WRAP_REVERSE;
    case 'nowrap':
    case 'no-wrap':
    default:
      return MasonWireFlexWrap.NO_WRAP;
  }
}

export function resolveJustifyContent(input: WebJustifyContentInput): MasonWireJustifyContent {
  if (typeof input === 'number') return input;
  switch (input.trim().toLowerCase()) {
    case 'flex-end':
      return MasonWireJustifyContent.FLEX_END;
    case 'center':
      return MasonWireJustifyContent.CENTER;
    case 'space-between':
      return MasonWireJustifyContent.SPACE_BETWEEN;
    case 'space-around':
      return MasonWireJustifyContent.SPACE_AROUND;
    case 'space-evenly':
      return MasonWireJustifyContent.SPACE_EVENLY;
    case 'start':
      return MasonWireJustifyContent.START;
    case 'end':
      return MasonWireJustifyContent.END;
    case 'stretch':
      return MasonWireJustifyContent.STRETCH;
    case 'flex-start':
    default:
      return MasonWireJustifyContent.FLEX_START;
  }
}

export function resolveAlignItems(input: WebAlignItemsInput): MasonWireAlignItems {
  if (typeof input === 'number') return input;
  switch (input.trim().toLowerCase()) {
    case 'flex-start':
      return MasonWireAlignItems.FLEX_START;
    case 'flex-end':
      return MasonWireAlignItems.FLEX_END;
    case 'center':
      return MasonWireAlignItems.CENTER;
    case 'baseline':
      return MasonWireAlignItems.BASELINE;
    case 'start':
      return MasonWireAlignItems.START;
    case 'end':
      return MasonWireAlignItems.END;
    case 'stretch':
    default:
      return MasonWireAlignItems.STRETCH;
  }
}

export function resolveAlignSelf(input: WebAlignSelfInput): MasonAlignSelf {
  if (typeof input === 'number') return input;
  switch (input.trim().toLowerCase()) {
    case 'stretch':
      return MasonAlignSelf.STRETCH;
    case 'flex-start':
      return MasonAlignSelf.FLEX_START;
    case 'flex-end':
      return MasonAlignSelf.FLEX_END;
    case 'center':
      return MasonAlignSelf.CENTER;
    case 'baseline':
      return MasonAlignSelf.BASELINE;
    case 'start':
      return MasonAlignSelf.START;
    case 'end':
      return MasonAlignSelf.END;
    case 'auto':
    default:
      return MasonAlignSelf.AUTO;
  }
}

export function resolveAlignContent(input: WebAlignContentInput): MasonAlignContent {
  if (typeof input === 'number') return input;
  switch (input.trim().toLowerCase()) {
    case 'flex-start':
      return MasonAlignContent.FLEX_START;
    case 'flex-end':
      return MasonAlignContent.FLEX_END;
    case 'center':
      return MasonAlignContent.CENTER;
    case 'space-between':
      return MasonAlignContent.SPACE_BETWEEN;
    case 'space-around':
      return MasonAlignContent.SPACE_AROUND;
    case 'space-evenly':
      return MasonAlignContent.SPACE_EVENLY;
    case 'start':
      return MasonAlignContent.START;
    case 'end':
      return MasonAlignContent.END;
    case 'stretch':
    default:
      return MasonAlignContent.STRETCH;
  }
}

export function resolvePosition(input: WebPositionInput): MasonPositionType {
  if (typeof input === 'number') return input;
  switch (input.trim().toLowerCase()) {
    case 'absolute':
      return MasonPositionType.ABSOLUTE;
    case 'static':
      return MasonPositionType.STATIC;
    case 'fixed':
      return MasonPositionType.FIXED;
    case 'sticky':
      return MasonPositionType.STICKY;
    case 'relative':
    default:
      return MasonPositionType.RELATIVE;
  }
}

export function resolveDirection(input: WebDirectionInput): MasonDirection {
  if (typeof input === 'number') return input;
  return input.trim().toLowerCase() === 'rtl' ? MasonDirection.RTL : MasonDirection.LTR;
}

export function resolveWritingMode(input: WebWritingModeInput): MasonWritingMode {
  if (typeof input === 'number') return input;
  switch (input.trim().toLowerCase()) {
    case 'vertical-rl':
      return MasonWritingMode.VERTICAL_RL;
    case 'vertical-lr':
      return MasonWritingMode.VERTICAL_LR;
    case 'horizontal-tb':
    default:
      return MasonWritingMode.HORIZONTAL_TB;
  }
}

export function resolveFloat(input: WebFloatInput): MasonFloat {
  if (typeof input === 'number') return input;
  switch (input.trim().toLowerCase()) {
    case 'left':
      return MasonFloat.LEFT;
    case 'right':
      return MasonFloat.RIGHT;
    case 'inline-start':
      return MasonFloat.INLINE_START;
    case 'inline-end':
      return MasonFloat.INLINE_END;
    case 'none':
    default:
      return MasonFloat.NONE;
  }
}

export function resolveClear(input: WebClearInput): MasonClear {
  if (typeof input === 'number') return input;
  switch (input.trim().toLowerCase()) {
    case 'left':
      return MasonClear.LEFT;
    case 'right':
      return MasonClear.RIGHT;
    case 'both':
      return MasonClear.BOTH;
    case 'inline-start':
      return MasonClear.INLINE_START;
    case 'inline-end':
      return MasonClear.INLINE_END;
    case 'none':
    default:
      return MasonClear.NONE;
  }
}

export function resolveDock(input: MobileDockInput): MasonDock {
  if (typeof input === 'number') return input;
  switch (input.trim().toLowerCase()) {
    case 'top':
      return MasonDock.TOP;
    case 'right':
      return MasonDock.RIGHT;
    case 'bottom':
      return MasonDock.BOTTOM;
    case 'left':
    default:
      return MasonDock.LEFT;
  }
}

export function resolveOrientation(input: MobileOrientationInput): MasonOrientation {
  if (typeof input === 'number') return input;
  return input.trim().toLowerCase() === 'horizontal'
    ? MasonOrientation.HORIZONTAL
    : MasonOrientation.VERTICAL;
}

export function resolveMobileAlign(input: MobileAlignInput): MasonMobileAlign {
  if (typeof input === 'number') return input;
  switch (input.trim().toLowerCase()) {
    case 'start':
    case 'left':
    case 'top':
      return MasonMobileAlign.START;
    case 'center':
      return MasonMobileAlign.CENTER;
    case 'end':
    case 'right':
    case 'bottom':
      return MasonMobileAlign.END;
    case 'stretch':
    default:
      return MasonMobileAlign.STRETCH;
  }
}

export function formatCssLength(v: WebLengthValue): string {
  return typeof v === 'number' ? `${v}px` : v.trim();
}

export function buildLogicalEdgeDecls(prefix: string, edges: WebLogicalEdgesInput): string[] {
  const decls: string[] = [];
  if (edges.inline !== undefined) decls.push(`${prefix}-inline: ${formatCssLength(edges.inline)}`);
  if (edges.inlineStart !== undefined) {
    decls.push(`${prefix}-inline-start: ${formatCssLength(edges.inlineStart)}`);
  }
  if (edges.inlineEnd !== undefined) {
    decls.push(`${prefix}-inline-end: ${formatCssLength(edges.inlineEnd)}`);
  }
  if (edges.block !== undefined) decls.push(`${prefix}-block: ${formatCssLength(edges.block)}`);
  if (edges.blockStart !== undefined) {
    decls.push(`${prefix}-block-start: ${formatCssLength(edges.blockStart)}`);
  }
  if (edges.blockEnd !== undefined) {
    decls.push(`${prefix}-block-end: ${formatCssLength(edges.blockEnd)}`);
  }
  return decls;
}

export function formatGridTemplateAreas(areas: string | readonly string[]): string {
  if (typeof areas === 'string') return areas.trim();
  return areas
    .map((row) => {
      const t = row.trim();
      return t.startsWith('"') || t.startsWith("'") ? t : `"${t}"`;
    })
    .join(' ');
}

export function isDynamicCssDimension(input: WebDimensionInput): boolean {
  if (typeof input !== 'string') return false;
  const s = input.trim().toLowerCase();
  return (
    s.includes('(') ||
    s === 'min-content' ||
    s === 'max-content' ||
    s === 'fit-content' ||
    /(rem|em|vw|vh|vmin|vmax|pt|pc|in|cm|mm)$/.test(s)
  );
}
