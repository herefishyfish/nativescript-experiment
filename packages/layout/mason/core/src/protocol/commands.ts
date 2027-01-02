import {
  RingOverflowError,
  StyleUnit,
  WidgetOpcode,
  type CommandRingBuffer,
  type CommandSink,
  type NodeId,
} from '@ns-experiment/kernel';
import {
  MASON_RING_OP_APPLY_CSS_BLOCK,
  MASON_RING_OP_LAYOUT_SET_STR,
  MASON_VIEW_PROP_GRID_COLS_SPEC,
  MASON_VIEW_PROP_GRID_ROWS_SPEC,
  MasonEdgeMask,
  MasonPositionType,
  MasonStyleProp,
} from './constants.js';
import type {
  MasonGridPlacement,
  WebBoxSizingInput,
  WebClearInput,
  WebDirectionInput,
  WebDisplayInput,
  WebEdgesInput,
  WebFloatInput,
  WebGridAutoFlowInput,
  WebLayoutModeInput,
  WebLogicalEdgesInput,
  WebOverflowInput,
  WebPositionInput,
  WebWritingModeInput,
} from './style-types.js';
import {
  buildLogicalEdgeDecls,
  formatGridTemplateAreas,
  resolveBoxSizing,
  resolveClear,
  resolveDirection,
  resolveFloat,
  resolveGridAutoFlow,
  resolveLayoutMode,
  resolveOverflow,
  resolvePosition,
  resolveWebDisplay,
  resolveWritingMode,
} from './resolvers.js';

/* ============================================================================
 * Command Sink Interface & SAB Encoding Helpers
 * ============================================================================ */

/**
 * Extended command sink accepted by Mason SAB command helpers.
 * Compatible with `@ns-experiment/kernel` `Kernel`, `CommandProducer`, and custom `CommandSink` mocks.
 */
export interface MasonCommandSink<TNode extends number = NodeId> extends CommandSink<TNode> {
  /** Optional direct UTF-8 layout string property setter (`NS_MASON_RING_OP_LAYOUT_SET_STR`). */
  setStyleStr?(nodeId: TNode, propId: number, value: string): void;
  /** Optional direct UTF-8 CSS declaration block applier (`NS_MASON_RING_OP_APPLY_CSS_BLOCK`). */
  applyCssBlock?(nodeId: TNode, css: string): void;
  /** Underlying SAB ring buffer when targeting `Kernel` or `CommandProducer` directly. */
  readonly ring?: CommandRingBuffer | undefined;
  /** Optional synchronous flush hook (present on `Kernel`) invoked if the SAB ring fills up. */
  flush?(): number;
}

/**
 * Encode a UTF-8 layout string style property into the SAB ring (`OP_LAYOUT_SET_STR = 0x24`).
 * Falls back to `setStyleStr` if provided on the sink, or `setWidgetStringProp(VIEW, ...)` on
 * minimal `CommandSink` implementations without direct ring access.
 */
export function setStyleStr<TNode extends number>(
  sink: MasonCommandSink<TNode>,
  nodeId: TNode,
  propId: number,
  value: string,
): void {
  if (typeof sink.setStyleStr === 'function') {
    sink.setStyleStr(nodeId, propId, value);
    return;
  }

  if (sink.ring) {
    if (sink.ring.pushString(MASON_RING_OP_LAYOUT_SET_STR, nodeId, propId, value)) {
      return;
    }
    if (typeof sink.flush === 'function') {
      sink.flush();
      if (sink.ring.pushString(MASON_RING_OP_LAYOUT_SET_STR, nodeId, propId, value)) {
        return;
      }
    }
    throw new RingOverflowError(
      `Command ring or slab full; LAYOUT_SET_STR (0x24) for node ${nodeId} (prop ${propId}) could not be enqueued`,
    );
  }

  // Fallback for plain CommandSink implementations: map grid template specs to View props recognized by ns_mason_drain_ring.
  const fallbackProp =
    propId === MasonStyleProp.GRID_TEMPLATE_COLS
      ? MASON_VIEW_PROP_GRID_COLS_SPEC
      : propId === MasonStyleProp.GRID_TEMPLATE_ROWS
        ? MASON_VIEW_PROP_GRID_ROWS_SPEC
        : propId;
  sink.setWidgetStringProp(nodeId, WidgetOpcode.VIEW, fallbackProp, value);
}

/**
 * Encode a UTF-8 CSS declaration block into the SAB ring (`NS_MASON_RING_OP_APPLY_CSS_BLOCK = 0x25`).
 * Parsed in a single zero-allocation pass by Rust `ns_mason_apply_css_block`.
 */
export function applyCssBlock<TNode extends number>(
  sink: MasonCommandSink<TNode>,
  nodeId: TNode,
  css: string,
): void {
  const trimmed = css.trim();
  if (!trimmed) return;

  if (typeof sink.applyCssBlock === 'function') {
    sink.applyCssBlock(nodeId, trimmed);
    return;
  }

  if (sink.ring) {
    if (sink.ring.pushString(MASON_RING_OP_APPLY_CSS_BLOCK, nodeId, 0, trimmed)) {
      return;
    }
    if (typeof sink.flush === 'function') {
      sink.flush();
      if (sink.ring.pushString(MASON_RING_OP_APPLY_CSS_BLOCK, nodeId, 0, trimmed)) {
        return;
      }
    }
    throw new RingOverflowError(
      `Command ring or slab full; APPLY_CSS_BLOCK (0x25) for node ${nodeId} could not be enqueued`,
    );
  }

  sink.setWidgetStringProp(nodeId, MASON_RING_OP_APPLY_CSS_BLOCK, 0, trimmed);
}

export function emitEdges<TNode extends number>(
  sink: MasonCommandSink<TNode>,
  nodeId: TNode,
  propId: MasonStyleProp,
  edges: number | WebEdgesInput,
): void {
  if (typeof edges === 'number') {
    sink.setStyleEdgesF32(nodeId, propId, edges, MasonEdgeMask.ALL);
    return;
  }
  if (edges.all !== undefined) {
    sink.setStyleEdgesF32(nodeId, propId, edges.all, MasonEdgeMask.ALL);
  }
  if (edges.horizontal !== undefined) {
    sink.setStyleEdgesF32(nodeId, propId, edges.horizontal, MasonEdgeMask.HORIZONTAL);
  }
  if (edges.vertical !== undefined) {
    sink.setStyleEdgesF32(nodeId, propId, edges.vertical, MasonEdgeMask.VERTICAL);
  }
  if (edges.top !== undefined) {
    sink.setStyleEdgesF32(nodeId, propId, edges.top, MasonEdgeMask.TOP);
  }
  if (edges.right !== undefined) {
    sink.setStyleEdgesF32(nodeId, propId, edges.right, MasonEdgeMask.RIGHT);
  }
  if (edges.bottom !== undefined) {
    sink.setStyleEdgesF32(nodeId, propId, edges.bottom, MasonEdgeMask.BOTTOM);
  }
  if (edges.left !== undefined) {
    sink.setStyleEdgesF32(nodeId, propId, edges.left, MasonEdgeMask.LEFT);
  }
}

/* ============================================================================
 * Typed CSS Grid / Web Layout / Hybrid Mobile SAB Command Helpers
 * ============================================================================ */

/** Set CSS display mode (`flex`, `grid`, `block`, `none`). */
export function setWebDisplay<TNode extends number>(
  sink: MasonCommandSink<TNode>,
  nodeId: TNode,
  display: WebDisplayInput,
): void {
  sink.setStyleI32(nodeId, MasonStyleProp.DISPLAY, resolveWebDisplay(display));
}

/** Set CSS `grid-template-columns` (e.g. `"repeat(3, 1fr)"`, `"200px minmax(100px, 1fr)"`, `"auto, *, 2*"`). */
export function setGridTemplateColumns<TNode extends number>(
  sink: MasonCommandSink<TNode>,
  nodeId: TNode,
  template: string,
): void {
  setStyleStr(sink, nodeId, MasonStyleProp.GRID_TEMPLATE_COLS, template);
}

/** Set CSS `grid-template-rows` (e.g. `"auto 1fr auto"`, `"repeat(2, 80px)"`). */
export function setGridTemplateRows<TNode extends number>(
  sink: MasonCommandSink<TNode>,
  nodeId: TNode,
  template: string,
): void {
  setStyleStr(sink, nodeId, MasonStyleProp.GRID_TEMPLATE_ROWS, template);
}

/** Set CSS `grid-auto-columns` track sizing list. */
export function setGridAutoColumns<TNode extends number>(
  sink: MasonCommandSink<TNode>,
  nodeId: TNode,
  template: string,
): void {
  setStyleStr(sink, nodeId, MasonStyleProp.GRID_AUTO_COLS, template);
}

/** Set CSS `grid-auto-rows` track sizing list. */
export function setGridAutoRows<TNode extends number>(
  sink: MasonCommandSink<TNode>,
  nodeId: TNode,
  template: string,
): void {
  setStyleStr(sink, nodeId, MasonStyleProp.GRID_AUTO_ROWS, template);
}

/** Set CSS Grid item placement (`grid-column`, `grid-row`, line starts/ends, and exact spans). */
export function setGridPlacement<TNode extends number>(
  sink: MasonCommandSink<TNode>,
  nodeId: TNode,
  placement: MasonGridPlacement,
): void {
  if (placement.column !== undefined) {
    setStyleStr(sink, nodeId, MasonStyleProp.GRID_COLUMN, placement.column);
  }
  if (placement.row !== undefined) {
    setStyleStr(sink, nodeId, MasonStyleProp.GRID_ROW_SHORTHAND, placement.row);
  }
  if (placement.columnStart !== undefined) {
    if (typeof placement.columnStart === 'string') {
      setStyleStr(sink, nodeId, MasonStyleProp.GRID_COL_START, placement.columnStart);
    } else {
      sink.setStyleI32(nodeId, MasonStyleProp.GRID_COL_START, placement.columnStart | 0);
    }
  }
  if (placement.columnEnd !== undefined) {
    if (typeof placement.columnEnd === 'string') {
      setStyleStr(sink, nodeId, MasonStyleProp.GRID_COL_END, placement.columnEnd);
    } else {
      sink.setStyleI32(nodeId, MasonStyleProp.GRID_COL_END, placement.columnEnd | 0);
    }
  }
  if (placement.columnSpan !== undefined) {
    sink.setStyleI32(
      nodeId,
      MasonStyleProp.GRID_COL_SPAN_EXACT,
      Math.max(1, placement.columnSpan | 0),
    );
  }
  if (placement.rowStart !== undefined) {
    if (typeof placement.rowStart === 'string') {
      setStyleStr(sink, nodeId, MasonStyleProp.GRID_ROW_START, placement.rowStart);
    } else {
      sink.setStyleI32(nodeId, MasonStyleProp.GRID_ROW_START, placement.rowStart | 0);
    }
  }
  if (placement.rowEnd !== undefined) {
    if (typeof placement.rowEnd === 'string') {
      setStyleStr(sink, nodeId, MasonStyleProp.GRID_ROW_END, placement.rowEnd);
    } else {
      sink.setStyleI32(nodeId, MasonStyleProp.GRID_ROW_END, placement.rowEnd | 0);
    }
  }
  if (placement.rowSpan !== undefined) {
    sink.setStyleI32(
      nodeId,
      MasonStyleProp.GRID_ROW_SPAN_EXACT,
      Math.max(1, placement.rowSpan | 0),
    );
  }
}

/** Set CSS `grid-auto-flow` (`row`, `column`, `row dense`, `column dense`). */
export function setGridAutoFlow<TNode extends number>(
  sink: MasonCommandSink<TNode>,
  nodeId: TNode,
  flow: WebGridAutoFlowInput,
): void {
  sink.setStyleI32(nodeId, MasonStyleProp.GRID_AUTO_FLOW, resolveGridAutoFlow(flow));
}

/** Set unified Web/Mobile container layout mode (`CSS_FLEX`, `CSS_GRID`, `MOBILE_STACK`, `MOBILE_DOCK`, etc.). */
export function setLayoutMode<TNode extends number>(
  sink: MasonCommandSink<TNode>,
  nodeId: TNode,
  mode: WebLayoutModeInput,
): void {
  sink.setStyleI32(nodeId, MasonStyleProp.LAYOUT_MODE, resolveLayoutMode(mode));
}

/** Hint to Mason's view-flattening pass whether a container is pure layout-only (`true`) or must remain materialized (`false`). */
export function setLayoutOnlyHint<TNode extends number>(
  sink: MasonCommandSink<TNode>,
  nodeId: TNode,
  isLayoutOnly: boolean,
): void {
  sink.setStyleI32(nodeId, MasonStyleProp.IS_LAYOUT_ONLY, isLayoutOnly ? 1 : 0);
}

/** Set CSS `box-sizing` (`border-box` or `content-box`). */
export function setBoxSizing<TNode extends number>(
  sink: MasonCommandSink<TNode>,
  nodeId: TNode,
  boxSizing: WebBoxSizingInput,
): void {
  sink.setStyleI32(nodeId, MasonStyleProp.BOX_SIZING, resolveBoxSizing(boxSizing));
}

/** Set CSS `overflow-x` and `overflow-y`. */
export function setOverflow<TNode extends number>(
  sink: MasonCommandSink<TNode>,
  nodeId: TNode,
  overflowX: WebOverflowInput,
  overflowY: WebOverflowInput = overflowX,
): void {
  sink.setStyleI32(nodeId, MasonStyleProp.OVERFLOW_X, resolveOverflow(overflowX));
  sink.setStyleI32(nodeId, MasonStyleProp.OVERFLOW_Y, resolveOverflow(overflowY));
}

/** Set CSS `aspect-ratio` (width / height). Pass `0` or non-positive to clear. */
export function setAspectRatio<TNode extends number>(
  sink: MasonCommandSink<TNode>,
  nodeId: TNode,
  ratio: number,
): void {
  sink.setStyleF32(nodeId, MasonStyleProp.ASPECT_RATIO, ratio, StyleUnit.POINTS);
}

/** Set CSS `grid-template-areas` (accepts raw CSS string or array of row strings). */
export function setGridTemplateAreas<TNode extends number>(
  sink: MasonCommandSink<TNode>,
  nodeId: TNode,
  areas: string | readonly string[],
): void {
  setStyleStr(sink, nodeId, MasonStyleProp.GRID_TEMPLATE_AREAS, formatGridTemplateAreas(areas));
}

/** Set CSS `grid-area` (named area or `r1 / c1 / r2 / c2`). */
export function setGridArea<TNode extends number>(
  sink: MasonCommandSink<TNode>,
  nodeId: TNode,
  area: string,
): void {
  setStyleStr(sink, nodeId, MasonStyleProp.GRID_AREA, area.trim());
}

/** Set CSS logical margins (`margin-inline*` / `margin-block*`) via `NS_MASON_RING_OP_APPLY_CSS_BLOCK` (`0x25`). */
export function setLogicalMargins<TNode extends number>(
  sink: MasonCommandSink<TNode>,
  nodeId: TNode,
  margins: WebLogicalEdgesInput,
): void {
  const decls = buildLogicalEdgeDecls('margin', margins);
  if (decls.length > 0) applyCssBlock(sink, nodeId, decls.join('; '));
}

/** Set CSS logical paddings (`padding-inline*` / `padding-block*`) via `NS_MASON_RING_OP_APPLY_CSS_BLOCK` (`0x25`). */
export function setLogicalPaddings<TNode extends number>(
  sink: MasonCommandSink<TNode>,
  nodeId: TNode,
  paddings: WebLogicalEdgesInput,
): void {
  const decls = buildLogicalEdgeDecls('padding', paddings);
  if (decls.length > 0) applyCssBlock(sink, nodeId, decls.join('; '));
}

/** Set CSS logical insets (`inset-inline*` / `inset-block*`) via `NS_MASON_RING_OP_APPLY_CSS_BLOCK` (`0x25`). */
export function setLogicalInsets<TNode extends number>(
  sink: MasonCommandSink<TNode>,
  nodeId: TNode,
  insets: WebLogicalEdgesInput,
): void {
  const decls = buildLogicalEdgeDecls('inset', insets);
  if (decls.length > 0) applyCssBlock(sink, nodeId, decls.join('; '));
}

/** Set CSS `z-index` for stacking & paint order. */
export function setZIndex<TNode extends number>(
  sink: MasonCommandSink<TNode>,
  nodeId: TNode,
  zIndex: number,
): void {
  sink.setStyleI32(nodeId, MasonStyleProp.Z_INDEX, zIndex | 0);
}

/** Set CSS `direction` (`ltr` or `rtl`). */
export function setDirection<TNode extends number>(
  sink: MasonCommandSink<TNode>,
  nodeId: TNode,
  direction: WebDirectionInput,
): void {
  sink.setStyleI32(nodeId, MasonStyleProp.DIRECTION, resolveDirection(direction));
}

/** Set CSS `writing-mode` (`horizontal-tb`, `vertical-rl`, `vertical-lr`). */
export function setWritingMode<TNode extends number>(
  sink: MasonCommandSink<TNode>,
  nodeId: TNode,
  mode: WebWritingModeInput,
): void {
  sink.setStyleI32(nodeId, MasonStyleProp.WRITING_MODE, resolveWritingMode(mode));
}

/** Set CSS `float` (`none`, `left`, `right`, `inline-start`, `inline-end`). */
export function setFloat<TNode extends number>(
  sink: MasonCommandSink<TNode>,
  nodeId: TNode,
  value: WebFloatInput,
): void {
  sink.setStyleI32(nodeId, MasonStyleProp.FLOAT, resolveFloat(value));
}

/** Set CSS `clear` (`none`, `left`, `right`, `both`, `inline-start`, `inline-end`). */
export function setClear<TNode extends number>(
  sink: MasonCommandSink<TNode>,
  nodeId: TNode,
  value: WebClearInput,
): void {
  sink.setStyleI32(nodeId, MasonStyleProp.CLEAR, resolveClear(value));
}

/** Set CSS `position` (`static`, `relative`, `absolute`, `fixed`, `sticky`). */
export function setPosition<TNode extends number>(
  sink: MasonCommandSink<TNode>,
  nodeId: TNode,
  position: WebPositionInput,
): void {
  sink.setStyleI32(nodeId, MasonStyleProp.POSITION_TYPE, resolvePosition(position));
}

/** Set `position: fixed` with optional inset edges. */
export function setPositionFixed<TNode extends number>(
  sink: MasonCommandSink<TNode>,
  nodeId: TNode,
  insets?: number | WebEdgesInput,
): void {
  sink.setStyleI32(nodeId, MasonStyleProp.POSITION_TYPE, MasonPositionType.FIXED);
  if (insets !== undefined) {
    emitEdges(sink, nodeId, MasonStyleProp.INSET, insets);
  }
}

/** Set `position: sticky` with optional inset edges. */
export function setPositionSticky<TNode extends number>(
  sink: MasonCommandSink<TNode>,
  nodeId: TNode,
  insets?: number | WebEdgesInput,
): void {
  sink.setStyleI32(nodeId, MasonStyleProp.POSITION_TYPE, MasonPositionType.STICKY);
  if (insets !== undefined) {
    emitEdges(sink, nodeId, MasonStyleProp.INSET, insets);
  }
}
