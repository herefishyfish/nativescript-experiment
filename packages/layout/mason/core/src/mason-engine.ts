import {
  AlignItems,
  AlignSelf,
  DisplayMode,
  EdgeMask,
  FlexDirection,
  FlexWrap,
  JustifyContent,
  PositionType,
  StyleProp,
  StyleUnit,
  type CommandSink,
  type LayoutEngine,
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

interface DimensionValue {
  unit: StyleUnit;
  value: number;
}

interface EdgesValue {
  top: number;
  right: number;
  bottom: number;
  left: number;
}

interface InsetValue {
  top: number | null;
  right: number | null;
  bottom: number | null;
  left: number | null;
}

interface NodeStyle {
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

interface MasonNodeRecord {
  id: NodeId;
  widgetOpcode: number;
  children: NodeId[];
  style: NodeStyle;
  rect: { x: number; y: number; width: number; height: number };
  measure: MeasureFunc | null;
  gridTemplateColumns: string | null;
}

function createDefaultStyle(): NodeStyle {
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

function resolveDimension(dim: DimensionValue, parentBasis: number): number | null {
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

function clampSize(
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

function applyEdges(edges: EdgesValue, value: number, mask: number): void {
  if ((mask & EdgeMask.TOP) !== 0) edges.top = value;
  if ((mask & EdgeMask.RIGHT) !== 0) edges.right = value;
  if ((mask & EdgeMask.BOTTOM) !== 0) edges.bottom = value;
  if ((mask & EdgeMask.LEFT) !== 0) edges.left = value;
}

function applyInset(inset: InsetValue, value: number, mask: number): void {
  if ((mask & EdgeMask.TOP) !== 0) inset.top = value;
  if ((mask & EdgeMask.RIGHT) !== 0) inset.right = value;
  if ((mask & EdgeMask.BOTTOM) !== 0) inset.bottom = value;
  if ((mask & EdgeMask.LEFT) !== 0) inset.left = value;
}

const ZERO_RECT: Rect = Object.freeze({ x: 0, y: 0, width: 0, height: 0 });

/**
 * MasonKit-compatible swappable Flexbox `LayoutEngine` for `@ns-experiment/kernel`.
 *
 * Implements the exact `LayoutEngine` / `ns_layout_vtable_t` contract with
 * row/column flexbox, padding, margin, border, gap, min/max constraints,
 * `flexGrow`/`flexShrink`, `justifyContent`, `alignItems`/`alignSelf`,
 * absolute positioning, and intrinsic Text/Image measurement callbacks.
 */
export class MasonLayoutEngine implements LayoutEngine {
  private readonly nodes = new Map<NodeId, MasonNodeRecord>();
  private readonly defaultMeasureByOpcode: Map<number, MeasureFunc>;

  constructor(options: MasonLayoutOptions = {}) {
    this.defaultMeasureByOpcode = new Map(options.defaultMeasureByOpcode ?? []);
  }

  /** Register an intrinsic measurement callback for a specific node (e.g. Text or Image). */
  setMeasureFunc(nodeId: NodeId, measure: MeasureFunc | null): void {
    const node = this.nodes.get(nodeId);
    if (node) {
      node.measure = measure;
    }
  }

  /** Register a default measurement callback for all nodes created with `widgetOpcode`. */
  setDefaultMeasureForOpcode(widgetOpcode: number, measure: MeasureFunc | null): void {
    if (measure) {
      this.defaultMeasureByOpcode.set(widgetOpcode, measure);
    } else {
      this.defaultMeasureByOpcode.delete(widgetOpcode);
    }
  }

  /** Optional CSS `grid-template-columns` string for headless grid layout simulation. */
  setGridTemplateColumns(nodeId: NodeId, template: string | null): void {
    const node = this.nodes.get(nodeId);
    if (node) {
      node.gridTemplateColumns = template;
    }
  }

  createNode(nodeId: NodeId, widgetOpcode: number): void {
    if (this.nodes.has(nodeId)) {
      return;
    }
    this.nodes.set(nodeId, {
      id: nodeId,
      widgetOpcode,
      children: [],
      style: createDefaultStyle(),
      rect: { x: 0, y: 0, width: 0, height: 0 },
      measure: null,
      gridTemplateColumns: null,
    });
  }

  destroyNode(nodeId: NodeId): void {
    this.nodes.delete(nodeId);
  }

  addChild(parentId: NodeId, childId: NodeId): void {
    const parent = this.nodes.get(parentId);
    if (!parent || !this.nodes.has(childId)) {
      return;
    }
    const existing = parent.children.indexOf(childId);
    if (existing !== -1) {
      parent.children.splice(existing, 1);
    }
    parent.children.push(childId);
  }

  insertChild(parentId: NodeId, childId: NodeId, index: number): void {
    const parent = this.nodes.get(parentId);
    if (!parent || !this.nodes.has(childId)) {
      return;
    }
    const existing = parent.children.indexOf(childId);
    if (existing !== -1) {
      parent.children.splice(existing, 1);
    }
    const clampedIndex = Math.max(0, Math.min(index, parent.children.length));
    parent.children.splice(clampedIndex, 0, childId);
  }

  removeChild(parentId: NodeId, childId: NodeId): void {
    const parent = this.nodes.get(parentId);
    if (!parent) {
      return;
    }
    const idx = parent.children.indexOf(childId);
    if (idx !== -1) {
      parent.children.splice(idx, 1);
    }
  }

  setStyleF32(nodeId: NodeId, propId: number, value: number, unit: StyleUnit): void {
    const node = this.nodes.get(nodeId);
    if (!node) {
      return;
    }
    const s = node.style;
    switch (propId) {
      case StyleProp.WIDTH:
        s.width = { unit, value };
        break;
      case StyleProp.HEIGHT:
        s.height = { unit, value };
        break;
      case StyleProp.MIN_WIDTH:
        s.minWidth = { unit, value };
        break;
      case StyleProp.MIN_HEIGHT:
        s.minHeight = { unit, value };
        break;
      case StyleProp.MAX_WIDTH:
        s.maxWidth = { unit, value };
        break;
      case StyleProp.MAX_HEIGHT:
        s.maxHeight = { unit, value };
        break;
      case StyleProp.FLEX_GROW:
        s.flexGrow = value < 0 ? 0 : value;
        break;
      case StyleProp.FLEX_SHRINK:
        s.flexShrink = value < 0 ? 0 : value;
        break;
      case StyleProp.FLEX_BASIS:
        s.flexBasis = { unit, value };
        break;
      case StyleProp.GAP:
        s.rowGap = value < 0 ? 0 : value;
        s.columnGap = value < 0 ? 0 : value;
        break;
      case StyleProp.ROW_GAP:
        s.rowGap = value < 0 ? 0 : value;
        break;
      case StyleProp.COLUMN_GAP:
        s.columnGap = value < 0 ? 0 : value;
        break;
      case StyleProp.ASPECT_RATIO:
        s.aspectRatio = value > 0 ? value : null;
        break;
    }
  }

  setStyleI32(nodeId: NodeId, propId: number, value: number): void {
    const node = this.nodes.get(nodeId);
    if (!node) {
      return;
    }
    const s = node.style;
    switch (propId) {
      case StyleProp.DISPLAY:
        s.display = value as DisplayMode;
        break;
      case StyleProp.FLEX_DIRECTION:
        s.flexDirection = value as FlexDirection;
        break;
      case StyleProp.FLEX_WRAP:
        s.flexWrap = value as FlexWrap;
        break;
      case StyleProp.JUSTIFY_CONTENT:
        s.justifyContent = value as JustifyContent;
        break;
      case StyleProp.ALIGN_ITEMS:
        s.alignItems = value as AlignItems;
        break;
      case StyleProp.ALIGN_SELF:
        s.alignSelf = value as AlignSelf;
        break;
      case StyleProp.POSITION_TYPE:
        s.positionType = value as PositionType;
        break;
    }
  }

  setStyleEdgesF32(nodeId: NodeId, propId: number, value: number, edgeMask: number): void {
    const node = this.nodes.get(nodeId);
    if (!node) {
      return;
    }
    switch (propId) {
      case StyleProp.MARGIN:
        applyEdges(node.style.margin, value, edgeMask);
        break;
      case StyleProp.PADDING:
        applyEdges(node.style.padding, value, edgeMask);
        break;
      case StyleProp.BORDER:
        applyEdges(node.style.border, value, edgeMask);
        break;
      case StyleProp.INSET:
        applyInset(node.style.inset, value, edgeMask);
        break;
    }
  }

  resetStyle(nodeId: NodeId): void {
    const node = this.nodes.get(nodeId);
    if (node) {
      node.style = createDefaultStyle();
    }
  }

  computeLayout(rootId: NodeId, availableWidth: number, availableHeight: number): void {
    const root = this.nodes.get(rootId);
    if (!root) {
      return;
    }
    if (root.style.display === DisplayMode.NONE) {
      this.zeroSubtree(root);
      return;
    }

    const availW = Number.isFinite(availableWidth) ? availableWidth : Number.NaN;
    const availH = Number.isFinite(availableHeight) ? availableHeight : Number.NaN;

    const explicitW = resolveDimension(root.style.width, availW);
    const explicitH = resolveDimension(root.style.height, availH);

    const measured = this.measureNode(
      root,
      explicitW ?? (Number.isFinite(availW) ? availW : null),
      explicitH ?? (Number.isFinite(availH) ? availH : null),
      availW,
      availH,
    );

    const rootW = clampSize(
      explicitW ?? (Number.isFinite(availW) ? availW : measured.width),
      root.style.minWidth,
      root.style.maxWidth,
      availW,
    );
    const rootH = clampSize(
      explicitH ?? (Number.isFinite(availH) ? availH : measured.height),
      root.style.minHeight,
      root.style.maxHeight,
      availH,
    );

    root.rect.x = root.style.margin.left;
    root.rect.y = root.style.margin.top;
    root.rect.width = rootW;
    root.rect.height = rootH;

    this.layoutChildren(root, rootW, rootH);
  }

  getRect(nodeId: NodeId): Rect {
    const node = this.nodes.get(nodeId);
    if (!node) {
      return ZERO_RECT;
    }
    return {
      x: node.rect.x,
      y: node.rect.y,
      width: node.rect.width,
      height: node.rect.height,
    };
  }

  private getEffectiveMeasure(node: MasonNodeRecord): MeasureFunc | null {
    return node.measure ?? this.defaultMeasureByOpcode.get(node.widgetOpcode) ?? null;
  }

  private zeroSubtree(node: MasonNodeRecord): void {
    node.rect.x = 0;
    node.rect.y = 0;
    node.rect.width = 0;
    node.rect.height = 0;
    for (const childId of node.children) {
      const child = this.nodes.get(childId);
      if (child) {
        this.zeroSubtree(child);
      }
    }
  }

  private measureNode(
    node: MasonNodeRecord,
    knownWidth: number | null,
    knownHeight: number | null,
    availWidth: number,
    availHeight: number,
  ): MeasureOutput {
    const s = node.style;
    if (s.display === DisplayMode.NONE) {
      return { width: 0, height: 0 };
    }

    const padX = s.padding.left + s.padding.right + s.border.left + s.border.right;
    const padY = s.padding.top + s.padding.bottom + s.border.top + s.border.bottom;

    let w = knownWidth;
    let h = knownHeight;

    if (w !== null && h === null && s.aspectRatio !== null) {
      h = w / s.aspectRatio;
    } else if (h !== null && w === null && s.aspectRatio !== null) {
      w = h * s.aspectRatio;
    }

    if (w !== null && h !== null) {
      return {
        width: clampSize(w, s.minWidth, s.maxWidth, availWidth),
        height: clampSize(h, s.minHeight, s.maxHeight, availHeight),
      };
    }

    // Leaf node with intrinsic measure callback (e.g. Text / Image)
    const measureFn = this.getEffectiveMeasure(node);
    if (node.children.length === 0 && measureFn) {
      const innerKnownW = w !== null ? Math.max(0, w - padX) : Number.NaN;
      const innerKnownH = h !== null ? Math.max(0, h - padY) : Number.NaN;
      const innerAvailW =
        w !== null
          ? Math.max(0, w - padX)
          : Number.isFinite(availWidth)
            ? Math.max(0, availWidth - padX)
            : Number.NaN;
      const innerAvailH =
        h !== null
          ? Math.max(0, h - padY)
          : Number.isFinite(availHeight)
            ? Math.max(0, availHeight - padY)
            : Number.NaN;

      const intrinsic = measureFn(node.id, innerKnownW, innerKnownH, innerAvailW, innerAvailH);
      const finalW = clampSize(w ?? intrinsic.width + padX, s.minWidth, s.maxWidth, availWidth);
      const finalH = clampSize(h ?? intrinsic.height + padY, s.minHeight, s.maxHeight, availHeight);
      return { width: finalW, height: finalH };
    }

    // Container node: measure in-flow children to determine intrinsic content box
    const childAvailW =
      w !== null ? Math.max(0, w - padX) : Number.isFinite(availWidth) ? Math.max(0, availWidth - padX) : Number.NaN;
    const childAvailH =
      h !== null ? Math.max(0, h - padY) : Number.isFinite(availHeight) ? Math.max(0, availHeight - padY) : Number.NaN;

    if (s.display === DisplayMode.GRID) {
      const tracks = parseGridTracks(node.gridTemplateColumns, Number.isFinite(childAvailW) ? childAvailW : 300, s.columnGap);
      const colCount = Math.max(1, tracks.length);
      let rowMaxH = 0;
      let totalH = 0;
      let colIdx = 0;
      let rowCount = 0;
      for (const childId of node.children) {
        const child = this.nodes.get(childId);
        if (!child || child.style.display === DisplayMode.NONE || child.style.positionType === PositionType.ABSOLUTE) {
          continue;
        }
        const trackW = tracks[colIdx % colCount] ?? 100;
        const ch = resolveDimension(child.style.height, childAvailH);
        const measured = this.measureNode(child, trackW, ch, trackW, childAvailH);
        const itemH = measured.height + child.style.margin.top + child.style.margin.bottom;
        if (itemH > rowMaxH) rowMaxH = itemH;
        colIdx++;
        if (colIdx % colCount === 0) {
          totalH += rowMaxH;
          rowCount++;
          rowMaxH = 0;
        }
      }
      if (colIdx % colCount !== 0) {
        totalH += rowMaxH;
        rowCount++;
      }
      if (rowCount > 1) {
        totalH += s.rowGap * (rowCount - 1);
      }
      const gridW = tracks.reduce((acc, t) => acc + t, 0) + (colCount > 1 ? s.columnGap * (colCount - 1) : 0);
      return {
        width: clampSize(w ?? gridW + padX, s.minWidth, s.maxWidth, availWidth),
        height: clampSize(h ?? totalH + padY, s.minHeight, s.maxHeight, availHeight),
      };
    }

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
        const child = this.nodes.get(childId);
        if (!child || child.style.display === DisplayMode.NONE || child.style.positionType === PositionType.ABSOLUTE) {
          continue;
        }
        const cs = child.style;
        const cw = resolveDimension(cs.width, childAvailW);
        const ch = resolveDimension(cs.height, childAvailH);
        const measured = this.measureNode(child, cw, ch, childAvailW, childAvailH);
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
        width: clampSize(w ?? maxLineW + padX, s.minWidth, s.maxWidth, availWidth),
        height: clampSize(h ?? totalH + padY, s.minHeight, s.maxHeight, availHeight),
      };
    }

    let mainTotal = 0;
    let crossMax = 0;
    let inFlowCount = 0;

    for (const childId of node.children) {
      const child = this.nodes.get(childId);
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
      const measured = this.measureNode(child, cw, ch, childAvailW, childAvailH);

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
      width: clampSize(w ?? intrinsicW, s.minWidth, s.maxWidth, availWidth),
      height: clampSize(h ?? intrinsicH, s.minHeight, s.maxHeight, availHeight),
    };
  }

  private layoutChildren(container: MasonNodeRecord, width: number, height: number): void {
    const s = container.style;
    const padLeft = s.padding.left + s.border.left;
    const padRight = s.padding.right + s.border.right;
    const padTop = s.padding.top + s.border.top;
    const padBottom = s.padding.bottom + s.border.bottom;

    const innerW = Math.max(0, width - padLeft - padRight);
    const innerH = Math.max(0, height - padTop - padBottom);

    if (s.display === DisplayMode.GRID) {
      const tracks = parseGridTracks(container.gridTemplateColumns, innerW, s.columnGap);
      const colCount = Math.max(1, tracks.length);
      const colOffsets: number[] = [];
      let cx = padLeft;
      for (let i = 0; i < colCount; i++) {
        colOffsets.push(cx);
        cx += (tracks[i] ?? 0) + s.columnGap;
      }

      const gridItems: MasonNodeRecord[] = [];
      const absNodes: MasonNodeRecord[] = [];
      for (const childId of container.children) {
        const child = this.nodes.get(childId);
        if (!child) continue;
        if (child.style.display === DisplayMode.NONE) {
          this.zeroSubtree(child);
          continue;
        }
        if (child.style.positionType === PositionType.ABSOLUTE) {
          absNodes.push(child);
          continue;
        }
        gridItems.push(child);
      }

      let cursorY = padTop;
      for (let start = 0; start < gridItems.length; start += colCount) {
        const rowSlice = gridItems.slice(start, start + colCount);
        let rowHeight = 0;
        const measuredRow: Array<{ node: MasonNodeRecord; w: number; h: number; col: number }> = [];
        for (let c = 0; c < rowSlice.length; c++) {
          const item = rowSlice[c]!;
          const trackW = tracks[c] ?? 0;
          const cellW = Math.max(0, trackW - item.style.margin.left - item.style.margin.right);
          const explicitH = resolveDimension(item.style.height, innerH);
          const measured = this.measureNode(item, cellW, explicitH, cellW, innerH);
          const cellH = explicitH ?? Math.max(measured.height, 44);
          measuredRow.push({ node: item, w: cellW, h: cellH, col: c });
          const fullH = cellH + item.style.margin.top + item.style.margin.bottom;
          if (fullH > rowHeight) rowHeight = fullH;
        }
        for (const entry of measuredRow) {
          const x = (colOffsets[entry.col] ?? padLeft) + entry.node.style.margin.left;
          const y = cursorY + entry.node.style.margin.top;
          entry.node.rect.x = x;
          entry.node.rect.y = y;
          entry.node.rect.width = entry.w;
          entry.node.rect.height = entry.h;
          this.layoutChildren(entry.node, entry.w, entry.h);
        }
        cursorY += rowHeight + s.rowGap;
      }

      for (const abs of absNodes) {
        const cs = abs.style;
        const absW = resolveDimension(cs.width, innerW);
        const absH = resolveDimension(cs.height, innerH);
        const measured = this.measureNode(abs, absW, absH, innerW, innerH);
        abs.rect.x = padLeft + (cs.inset.left ?? 0) + cs.margin.left;
        abs.rect.y = padTop + (cs.inset.top ?? 0) + cs.margin.top;
        abs.rect.width = clampSize(absW ?? measured.width, cs.minWidth, cs.maxWidth, innerW);
        abs.rect.height = clampSize(absH ?? measured.height, cs.minHeight, cs.maxHeight, innerH);
        this.layoutChildren(abs, abs.rect.width, abs.rect.height);
      }
      return;
    }

    const isRow =
      s.flexDirection === FlexDirection.ROW || s.flexDirection === FlexDirection.ROW_REVERSE;
    const isReverse =
      s.flexDirection === FlexDirection.ROW_REVERSE ||
      s.flexDirection === FlexDirection.COLUMN_REVERSE;

    const innerMain = isRow ? innerW : innerH;
    const innerCross = isRow ? innerH : innerW;
    const mainGap = isRow ? s.columnGap : s.rowGap;

    interface FlexItem {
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

    const inFlowItems: FlexItem[] = [];
    const absoluteNodes: MasonNodeRecord[] = [];

    for (const childId of container.children) {
      const child = this.nodes.get(childId);
      if (!child) {
        continue;
      }
      if (child.style.display === DisplayMode.NONE) {
        this.zeroSubtree(child);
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

      const measured = this.measureNode(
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
          this.layoutChildren(item.node, item.finalMain, item.finalCross);
          mainCursor += item.marginMainStart + item.finalMain + item.marginMainEnd + mainGap;
        }
        crossCursor += lineCrossMax + s.rowGap;
      }
      for (const abs of absoluteNodes) {
        const cs = abs.style;
        const absW = resolveDimension(cs.width, innerW);
        const absH = resolveDimension(cs.height, innerH);
        const measured = this.measureNode(abs, absW, absH, innerW, innerH);
        abs.rect.x = padLeft + (cs.inset.left ?? 0) + cs.margin.left;
        abs.rect.y = padTop + (cs.inset.top ?? 0) + cs.margin.top;
        abs.rect.width = clampSize(absW ?? measured.width, cs.minWidth, cs.maxWidth, innerW);
        abs.rect.height = clampSize(absH ?? measured.height, cs.minHeight, cs.maxHeight, innerH);
        this.layoutChildren(abs, abs.rect.width, abs.rect.height);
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
        const remeasured = this.measureNode(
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

      this.layoutChildren(item.node, childW, childH);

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

      const measured = this.measureNode(abs, absW, absH, innerW, innerH);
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

      this.layoutChildren(abs, finalW, finalH);
    }
  }
}

function parseGridTracks(template: string | null, innerW: number, columnGap: number): number[] {
  const raw = (template ?? 'repeat(3, 1fr)').trim();
  const expanded = raw.replace(/repeat\(\s*(\d+)\s*,\s*([^)]+)\)/gi, (_m, countStr: string, expr: string) => {
    const n = Math.max(1, Math.min(12, Number.parseInt(countStr, 10) || 1));
    return Array.from({ length: n }, () => expr.trim()).join(' ');
  });
  const tokens = expanded.split(/\s+/).filter(Boolean);
  if (tokens.length === 0) {
    return [innerW];
  }
  const fixed: Array<number | null> = [];
  const frs: number[] = [];
  let fixedSum = 0;
  let frSum = 0;
  for (const tok of tokens) {
    if (tok.endsWith('fr')) {
      const f = Math.max(0.01, Number.parseFloat(tok) || 1);
      fixed.push(null);
      frs.push(f);
      frSum += f;
    } else {
      const px = Number.parseFloat(tok);
      if (Number.isFinite(px) && px > 0) {
        fixed.push(px);
        frs.push(0);
        fixedSum += px;
      } else {
        fixed.push(null);
        frs.push(1);
        frSum += 1;
      }
    }
  }
  const totalGap = tokens.length > 1 ? columnGap * (tokens.length - 1) : 0;
  const freeW = Math.max(0, innerW - fixedSum - totalGap);
  return tokens.map((_, i) => {
    if (fixed[i] !== null) return fixed[i]!;
    return frSum > 0 ? (freeW * (frs[i] ?? 1)) / frSum : 0;
  });
}

function resolveChildAlign(parentAlign: AlignItems, selfAlign: AlignSelf): AlignItems {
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

/** Factory creating a swappable MasonKit-compatible `LayoutEngine` instance. */
export function createMasonLayoutEngine(options: MasonLayoutOptions = {}): MasonLayoutEngine {
  return new MasonLayoutEngine(options);
}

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
