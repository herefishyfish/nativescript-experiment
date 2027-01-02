import {
  DisplayMode,
  StyleProp,
  StyleUnit,
  type AlignItems,
  type AlignSelf,
  type FlexDirection,
  type FlexWrap,
  type JustifyContent,
  type LayoutEngine,
  type NodeId,
  type PositionType,
  type Rect,
} from '@ns-experiment/kernel';
import {
  ZERO_RECT,
  applyEdges,
  applyInset,
  clampSize,
  createDefaultStyle,
  resolveDimension,
  type LayoutCallbacks,
  type MasonLayoutOptions,
  type MasonNodeRecord,
  type MeasureFunc,
  type MeasureOutput,
} from './types.js';
import { layoutGridContainer, measureGridContainer } from './grid.js';
import { layoutFlexContainer, measureFlexContainer } from './flexbox.js';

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
  private readonly callbacks: LayoutCallbacks;

  constructor(options: MasonLayoutOptions = {}) {
    this.defaultMeasureByOpcode = new Map(options.defaultMeasureByOpcode ?? []);
    this.callbacks = {
      getNode: (id) => this.nodes.get(id),
      zeroSubtree: (node) => this.zeroSubtree(node),
      measureNode: (node, knownW, knownH, availW, availH) =>
        this.measureNode(node, knownW, knownH, availW, availH),
      layoutChildren: (container, width, height) => this.layoutChildren(container, width, height),
    };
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
      w !== null
        ? Math.max(0, w - padX)
        : Number.isFinite(availWidth)
          ? Math.max(0, availWidth - padX)
          : Number.NaN;
    const childAvailH =
      h !== null
        ? Math.max(0, h - padY)
        : Number.isFinite(availHeight)
          ? Math.max(0, availHeight - padY)
          : Number.NaN;

    if (s.display === DisplayMode.GRID) {
      return measureGridContainer(
        node,
        w,
        h,
        availWidth,
        availHeight,
        childAvailW,
        childAvailH,
        padX,
        padY,
        this.callbacks,
      );
    }

    return measureFlexContainer(
      node,
      w,
      h,
      availWidth,
      availHeight,
      childAvailW,
      childAvailH,
      padX,
      padY,
      this.callbacks,
    );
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
      layoutGridContainer(container, padLeft, padTop, innerW, innerH, this.callbacks);
      return;
    }

    layoutFlexContainer(
      container,
      width,
      height,
      padLeft,
      padRight,
      padTop,
      padBottom,
      innerW,
      innerH,
      this.callbacks,
    );
  }
}

/** Factory creating a swappable MasonKit-compatible `LayoutEngine` instance. */
export function createMasonLayoutEngine(options: MasonLayoutOptions = {}): MasonLayoutEngine {
  return new MasonLayoutEngine(options);
}
