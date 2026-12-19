import {
  AlignItems,
  DisplayMode,
  EdgeMask,
  FlexDirection,
  FlexWrap,
  LayoutBackendId,
  NODE_ID_NULL,
  PositionType,
  StyleProp,
  StyleUnit,
  WidgetOpcode,
  resolveLayoutBackendId,
  type LayoutBackendSpec,
  type NodeId,
  type Rect,
} from './abi.js';
import type { LayoutEngine } from './napi-bridge.js';

interface AndroidDefaultBackendTarget {
  setDefaultBackend?: ((backendId: number) => void) | undefined;
}

interface AndroidRuntimeGlobal {
  com?: {
    tns?: {
      NativeScriptApplication?: { getInstance?(): unknown };
    };
  };
  org?: {
    nativescript?: {
      experiment?: {
        NsAndroidRuntime?: {
          getInstanceOrNull?(): AndroidDefaultBackendTarget | null;
          getInstance?(context: unknown): AndroidDefaultBackendTarget | null;
        };
      };
    };
  };
}

let defaultLayoutBackendId: number = LayoutBackendId.DEFAULT;

/**
 * Returns the JS-configured default layout backend ID (`0 = DEFAULT`, `1 = STANDARD`, `2 = MASON`, `3 = YOGA`).
 */
export function getDefaultLayoutBackendId(): number {
  return defaultLayoutBackendId;
}

/**
 * Configures the process-wide default layout backend.
 *
 * - Stores the resolved `LayoutBackendId` in JS so headless tests and producers can inspect it.
 * - When running on Android with `org.nativescript.experiment.NsAndroidRuntime` available
 *   (or when an explicit `androidRuntime` bridge is supplied), safely calls `setDefaultBackend(id)`
 *   so subsequent `CREATE_NODE` commands with `flags = 0` route to that backend natively.
 */
export function setDefaultLayoutBackend(
  backend: LayoutBackendSpec,
  androidRuntime?: AndroidDefaultBackendTarget | null,
): number {
  const id = resolveLayoutBackendId(backend);
  defaultLayoutBackendId = id;

  try {
    if (androidRuntime && typeof androidRuntime.setDefaultBackend === 'function') {
      androidRuntime.setDefaultBackend(id);
      return id;
    }
    const g = globalThis as unknown as AndroidRuntimeGlobal;
    const runtimeClass = g.org?.nativescript?.experiment?.NsAndroidRuntime;
    if (runtimeClass) {
      let instance: AndroidDefaultBackendTarget | null = null;
      if (typeof runtimeClass.getInstanceOrNull === 'function') {
        instance = runtimeClass.getInstanceOrNull();
      }
      if (!instance && typeof runtimeClass.getInstance === 'function') {
        const ctx = g.com?.tns?.NativeScriptApplication?.getInstance?.();
        if (ctx) {
          instance = runtimeClass.getInstance(ctx);
        }
      }
      if (instance && typeof instance.setDefaultBackend === 'function') {
        instance.setDefaultBackend(id);
      }
    }
  } catch {
    // Headless Node / runtime without setDefaultBackend: JS default is already recorded.
  }

  return id;
}

/* ============================================================================
 * Dependency-Inverted Default Headless Layout Engine (Zero Engine Coupling)
 * ============================================================================ */

let customDefaultLayoutFactory: (() => LayoutEngine) | null = null;

/**
 * Optional Dependency-Inversion hook allowing a layout engine package (or test harness)
 * to supply the default JS `LayoutEngine` used in headless Node/Vitest mode without
 * framework adapters importing any concrete layout package directly.
 */
export function registerDefaultLayoutEngineFactory(factory: (() => LayoutEngine) | null): void {
  customDefaultLayoutFactory = factory;
}

interface HeadlessDim {
  value: number;
  unit: StyleUnit;
}

interface HeadlessEdges {
  top: number;
  right: number;
  bottom: number;
  left: number;
}

interface HeadlessNode {
  readonly id: NodeId;
  readonly opcode: number;
  parent: NodeId;
  children: NodeId[];
  display: number;
  flexDirection: number;
  flexWrap: number;
  alignItems: number;
  positionType: number;
  width: HeadlessDim;
  height: HeadlessDim;
  minWidth: HeadlessDim;
  minHeight: HeadlessDim;
  maxWidth: HeadlessDim;
  maxHeight: HeadlessDim;
  flexGrow: number;
  flexShrink: number;
  flexBasis: HeadlessDim;
  gap: number;
  rowGap: number;
  columnGap: number;
  padding: HeadlessEdges;
  margin: HeadlessEdges;
  border: HeadlessEdges;
  inset: HeadlessEdges;
  gridCols: number;
  rect: Rect;
}

const ZERO_RECT: Rect = Object.freeze({ x: 0, y: 0, width: 0, height: 0 });

function makeEdges(): HeadlessEdges {
  return { top: 0, right: 0, bottom: 0, left: 0 };
}

function applyEdgeValue(edges: HeadlessEdges, value: number, mask: number): void {
  if ((mask & EdgeMask.TOP) !== 0) edges.top = value;
  if ((mask & EdgeMask.RIGHT) !== 0) edges.right = value;
  if ((mask & EdgeMask.BOTTOM) !== 0) edges.bottom = value;
  if ((mask & EdgeMask.LEFT) !== 0) edges.left = value;
}

function resolveDim(dim: HeadlessDim, parentSize: number): number | null {
  if (dim.unit === StyleUnit.POINTS) return dim.value;
  if (dim.unit === StyleUnit.PERCENT) {
    return Number.isFinite(parentSize) ? (parentSize * dim.value) / 100 : null;
  }
  return null;
}

function intrinsicWidth(opcode: number): number {
  switch (opcode) {
    case WidgetOpcode.TEXT:
      return 64;
    case WidgetOpcode.BUTTON:
      return 88;
    case WidgetOpcode.INPUT:
      return 120;
    case WidgetOpcode.SWITCH:
      return 52;
    case WidgetOpcode.SLIDER:
      return 140;
    case WidgetOpcode.IMAGE:
      return 48;
    default:
      return 0;
  }
}

function intrinsicHeight(opcode: number): number {
  switch (opcode) {
    case WidgetOpcode.TEXT:
      return 20;
    case WidgetOpcode.BUTTON:
      return 40;
    case WidgetOpcode.INPUT:
      return 44;
    case WidgetOpcode.SWITCH:
      return 32;
    case WidgetOpcode.SLIDER:
      return 36;
    case WidgetOpcode.IMAGE:
      return 48;
    default:
      return 0;
  }
}

function countGridColumns(template: string): number {
  const s = template.trim();
  if (!s) return 0;
  const repeatMatch = /^repeat\(\s*(\d+)\s*,/i.exec(s);
  if (repeatMatch) {
    return Math.max(1, Number.parseInt(repeatMatch[1]!, 10));
  }
  return Math.max(1, s.split(/\s+/).filter(Boolean).length);
}

/**
 * Lightweight, zero-dependency pure-JS flexbox/grid/box `LayoutEngine` used for headless
 * Node/Vitest execution and JS-fallback benchmarks so framework adapters never depend on
 * any concrete native layout package.
 */
export class HeadlessLayoutEngine implements LayoutEngine {
  private readonly nodes = new Map<NodeId, HeadlessNode>();

  createNode(nodeId: NodeId, widgetOpcode: number): void {
    this.nodes.set(nodeId, {
      id: nodeId,
      opcode: widgetOpcode,
      parent: NODE_ID_NULL,
      children: [],
      display: DisplayMode.FLEX,
      flexDirection: FlexDirection.COLUMN,
      flexWrap: FlexWrap.NO_WRAP,
      alignItems: AlignItems.STRETCH,
      positionType: PositionType.RELATIVE,
      width: { value: 0, unit: StyleUnit.AUTO },
      height: { value: 0, unit: StyleUnit.AUTO },
      minWidth: { value: 0, unit: StyleUnit.AUTO },
      minHeight: { value: 0, unit: StyleUnit.AUTO },
      maxWidth: { value: 0, unit: StyleUnit.AUTO },
      maxHeight: { value: 0, unit: StyleUnit.AUTO },
      flexGrow: 0,
      flexShrink: 1,
      flexBasis: { value: 0, unit: StyleUnit.AUTO },
      gap: 0,
      rowGap: 0,
      columnGap: 0,
      padding: makeEdges(),
      margin: makeEdges(),
      border: makeEdges(),
      inset: makeEdges(),
      gridCols: 0,
      rect: ZERO_RECT,
    });
  }

  destroyNode(nodeId: NodeId): void {
    const node = this.nodes.get(nodeId);
    if (!node) return;
    if (node.parent !== NODE_ID_NULL) {
      this.removeChild(node.parent, nodeId);
    }
    this.nodes.delete(nodeId);
  }

  addChild(parentId: NodeId, childId: NodeId): void {
    const parent = this.nodes.get(parentId);
    const child = this.nodes.get(childId);
    if (!parent || !child) return;
    if (child.parent !== NODE_ID_NULL) {
      this.removeChild(child.parent, childId);
    }
    child.parent = parentId;
    parent.children.push(childId);
  }

  insertChild(parentId: NodeId, childId: NodeId, index: number): void {
    const parent = this.nodes.get(parentId);
    const child = this.nodes.get(childId);
    if (!parent || !child) return;
    if (child.parent !== NODE_ID_NULL) {
      this.removeChild(child.parent, childId);
    }
    child.parent = parentId;
    const clamped = Math.max(0, Math.min(index, parent.children.length));
    parent.children.splice(clamped, 0, childId);
  }

  removeChild(parentId: NodeId, childId: NodeId): void {
    const parent = this.nodes.get(parentId);
    const child = this.nodes.get(childId);
    if (parent) {
      const idx = parent.children.indexOf(childId);
      if (idx !== -1) parent.children.splice(idx, 1);
    }
    if (child && child.parent === parentId) {
      child.parent = NODE_ID_NULL;
    }
  }

  setGridTemplateColumns(nodeId: NodeId, template: string): void {
    const node = this.nodes.get(nodeId);
    if (!node) return;
    node.gridCols = countGridColumns(template);
  }

  setStyleF32(nodeId: NodeId, propId: number, value: number, unit: StyleUnit): void {
    const node = this.nodes.get(nodeId);
    if (!node) return;
    switch (propId) {
      case StyleProp.WIDTH:
        node.width = { value, unit };
        break;
      case StyleProp.HEIGHT:
        node.height = { value, unit };
        break;
      case StyleProp.MIN_WIDTH:
        node.minWidth = { value, unit };
        break;
      case StyleProp.MIN_HEIGHT:
        node.minHeight = { value, unit };
        break;
      case StyleProp.MAX_WIDTH:
        node.maxWidth = { value, unit };
        break;
      case StyleProp.MAX_HEIGHT:
        node.maxHeight = { value, unit };
        break;
      case StyleProp.FLEX_GROW:
        node.flexGrow = value;
        break;
      case StyleProp.FLEX_SHRINK:
        node.flexShrink = value;
        break;
      case StyleProp.FLEX_BASIS:
        node.flexBasis = { value, unit };
        break;
      case StyleProp.GAP:
        node.gap = value;
        break;
      case StyleProp.ROW_GAP:
        node.rowGap = value;
        break;
      case StyleProp.COLUMN_GAP:
        node.columnGap = value;
        break;
    }
  }

  setStyleI32(nodeId: NodeId, propId: number, value: number): void {
    const node = this.nodes.get(nodeId);
    if (!node) return;
    switch (propId) {
      case StyleProp.DISPLAY:
        node.display = value;
        break;
      case StyleProp.FLEX_DIRECTION:
        node.flexDirection = value;
        break;
      case StyleProp.FLEX_WRAP:
        node.flexWrap = value;
        break;
      case StyleProp.ALIGN_ITEMS:
        node.alignItems = value;
        break;
      case StyleProp.POSITION_TYPE:
        node.positionType = value;
        break;
    }
  }

  setStyleEdgesF32(nodeId: NodeId, propId: number, value: number, edgeMask: number): void {
    const node = this.nodes.get(nodeId);
    if (!node) return;
    switch (propId) {
      case StyleProp.PADDING:
        applyEdgeValue(node.padding, value, edgeMask);
        break;
      case StyleProp.MARGIN:
        applyEdgeValue(node.margin, value, edgeMask);
        break;
      case StyleProp.BORDER:
        applyEdgeValue(node.border, value, edgeMask);
        break;
      case StyleProp.INSET:
        applyEdgeValue(node.inset, value, edgeMask);
        break;
    }
  }

  resetStyle(nodeId: NodeId): void {
    const node = this.nodes.get(nodeId);
    if (!node) return;
    node.display = DisplayMode.FLEX;
    node.flexDirection = FlexDirection.COLUMN;
    node.flexWrap = FlexWrap.NO_WRAP;
    node.alignItems = AlignItems.STRETCH;
    node.positionType = PositionType.RELATIVE;
    node.width = { value: 0, unit: StyleUnit.AUTO };
    node.height = { value: 0, unit: StyleUnit.AUTO };
    node.minWidth = { value: 0, unit: StyleUnit.AUTO };
    node.minHeight = { value: 0, unit: StyleUnit.AUTO };
    node.maxWidth = { value: 0, unit: StyleUnit.AUTO };
    node.maxHeight = { value: 0, unit: StyleUnit.AUTO };
    node.flexGrow = 0;
    node.flexShrink = 1;
    node.flexBasis = { value: 0, unit: StyleUnit.AUTO };
    node.gap = 0;
    node.rowGap = 0;
    node.columnGap = 0;
    node.padding = makeEdges();
    node.margin = makeEdges();
    node.border = makeEdges();
    node.inset = makeEdges();
    node.gridCols = 0;
  }

  computeLayout(rootId: NodeId, availableWidth: number, availableHeight: number): void {
    const root = this.nodes.get(rootId);
    if (!root) return;
    const w = resolveDim(root.width, availableWidth) ?? availableWidth;
    const h = resolveDim(root.height, availableHeight) ?? availableHeight;
    this.layoutNode(root, 0, 0, Math.max(0, w), Math.max(0, h));
  }

  getRect(nodeId: NodeId): Rect {
    return this.nodes.get(nodeId)?.rect ?? ZERO_RECT;
  }

  private clampDim(val: number, minD: HeadlessDim, maxD: HeadlessDim, parentSize: number): number {
    let out = val;
    const minV = resolveDim(minD, parentSize);
    const maxV = resolveDim(maxD, parentSize);
    if (minV !== null && out < minV) out = minV;
    if (maxV !== null && out > maxV) out = maxV;
    return Math.max(0, out);
  }

  private estimateContentHeight(node: HeadlessNode, availW: number): number {
    if (node.display === DisplayMode.NONE) return 0;
    const explicitH = resolveDim(node.height, availW);
    if (explicitH !== null) return explicitH;
    const padV = node.padding.top + node.padding.bottom + node.border.top + node.border.bottom;
    const innerW = Math.max(
      0,
      availW - node.padding.left - node.padding.right - node.border.left - node.border.right,
    );
    const visibleChildren: HeadlessNode[] = [];
    for (const cid of node.children) {
      const c = this.nodes.get(cid);
      if (c && c.display !== DisplayMode.NONE && c.positionType !== PositionType.ABSOLUTE) {
        visibleChildren.push(c);
      }
    }
    if (visibleChildren.length === 0) {
      return Math.max(intrinsicHeight(node.opcode), padV);
    }
    const isRow =
      node.flexDirection === FlexDirection.ROW || node.flexDirection === FlexDirection.ROW_REVERSE;
    if (node.display === DisplayMode.GRID || node.gridCols > 0) {
      const cols = Math.max(1, node.gridCols || 2);
      const rGap = node.rowGap || node.gap;
      const cellW = Math.max(1, (innerW - (cols - 1) * (node.columnGap || node.gap)) / cols);
      const rows = Math.ceil(visibleChildren.length / cols);
      let total = padV;
      for (let r = 0; r < rows; r++) {
        let maxRowH = 0;
        for (let col = 0; col < cols; col++) {
          const c = visibleChildren[r * cols + col];
          if (!c) continue;
          const ch = this.estimateContentHeight(c, cellW) + c.margin.top + c.margin.bottom;
          if (ch > maxRowH) maxRowH = ch;
        }
        total += maxRowH + (r > 0 ? rGap : 0);
      }
      return Math.max(total, intrinsicHeight(node.opcode));
    }
    if (isRow) {
      let maxH = 0;
      const childW = visibleChildren.length > 0 ? innerW / visibleChildren.length : innerW;
      for (const c of visibleChildren) {
        const cw = resolveDim(c.width, innerW) ?? Math.max(intrinsicWidth(c.opcode), childW);
        const ch = this.estimateContentHeight(c, cw) + c.margin.top + c.margin.bottom;
        if (ch > maxH) maxH = ch;
      }
      return Math.max(padV + maxH, intrinsicHeight(node.opcode));
    }
    const gap = node.rowGap || node.gap;
    let total = padV;
    for (let i = 0; i < visibleChildren.length; i++) {
      const c = visibleChildren[i]!;
      const cw = resolveDim(c.width, innerW) ?? Math.max(0, innerW - c.margin.left - c.margin.right);
      total += this.estimateContentHeight(c, cw) + c.margin.top + c.margin.bottom;
      if (i > 0) total += gap;
    }
    return Math.max(total, intrinsicHeight(node.opcode));
  }

  private zeroSubtree(node: HeadlessNode): void {
    node.rect = ZERO_RECT;
    for (const cid of node.children) {
      const c = this.nodes.get(cid);
      if (c) this.zeroSubtree(c);
    }
  }

  private layoutNode(node: HeadlessNode, x: number, y: number, w: number, h: number): void {
    if (node.display === DisplayMode.NONE) {
      this.zeroSubtree(node);
      return;
    }

    const finalW = this.clampDim(w, node.minWidth, node.maxWidth, w);
    const finalH = this.clampDim(h, node.minHeight, node.maxHeight, h);
    node.rect = { x, y, width: finalW, height: finalH };

    const contentX = node.padding.left + node.border.left;
    const contentY = node.padding.top + node.border.top;
    const contentW = Math.max(0, finalW - contentX - node.padding.right - node.border.right);
    const contentH = Math.max(0, finalH - contentY - node.padding.bottom - node.border.bottom);

    const flowChildren: HeadlessNode[] = [];
    for (const cid of node.children) {
      const c = this.nodes.get(cid);
      if (!c) continue;
      if (c.display === DisplayMode.NONE) {
        this.zeroSubtree(c);
        continue;
      }
      if (c.positionType === PositionType.ABSOLUTE) {
        const cw =
          resolveDim(c.width, contentW) ??
          Math.max(intrinsicWidth(c.opcode), contentW - c.inset.left - c.inset.right);
        const ch =
          resolveDim(c.height, contentH) ??
          Math.max(intrinsicHeight(c.opcode), this.estimateContentHeight(c, cw));
        this.layoutNode(c, contentX + c.inset.left + c.margin.left, contentY + c.inset.top + c.margin.top, cw, ch);
        continue;
      }
      flowChildren.push(c);
    }

    if (flowChildren.length === 0) return;

    // Grid layout
    if (node.display === DisplayMode.GRID || node.gridCols > 0) {
      const cols = Math.max(1, node.gridCols || 2);
      const colGap = node.columnGap || node.gap;
      const rowGap = node.rowGap || node.gap;
      const cellW = Math.max(1, (contentW - (cols - 1) * colGap) / cols);
      let curY = contentY;
      const rows = Math.ceil(flowChildren.length / cols);
      for (let r = 0; r < rows; r++) {
        let rowH = 0;
        const rowItems: Array<{ child: HeadlessNode; w: number; h: number }> = [];
        for (let col = 0; col < cols; col++) {
          const c = flowChildren[r * cols + col];
          if (!c) continue;
          const cw = resolveDim(c.width, cellW) ?? Math.max(1, cellW - c.margin.left - c.margin.right);
          const ch =
            resolveDim(c.height, contentH) ??
            Math.max(intrinsicHeight(c.opcode), this.estimateContentHeight(c, cw));
          rowItems.push({ child: c, w: cw, h: ch });
          if (ch + c.margin.top + c.margin.bottom > rowH) {
            rowH = ch + c.margin.top + c.margin.bottom;
          }
        }
        for (let col = 0; col < rowItems.length; col++) {
          const item = rowItems[col]!;
          const cx = contentX + col * (cellW + colGap) + item.child.margin.left;
          const cy = curY + item.child.margin.top;
          this.layoutNode(item.child, cx, cy, item.w, item.h);
        }
        curY += rowH + rowGap;
      }
      return;
    }

    const isRow =
      node.flexDirection === FlexDirection.ROW || node.flexDirection === FlexDirection.ROW_REVERSE;

    if (isRow) {
      const colGap = node.columnGap || node.gap;
      const totalGap = colGap * Math.max(0, flowChildren.length - 1);
      let fixedW = totalGap;
      let totalGrow = 0;
      const baseWidths: number[] = [];
      for (const c of flowChildren) {
        const basis = resolveDim(c.flexBasis, contentW) ?? resolveDim(c.width, contentW);
        const bw = basis ?? Math.max(intrinsicWidth(c.opcode), c.flexGrow > 0 ? 0 : Math.min(contentW, 48));
        baseWidths.push(bw);
        fixedW += bw + c.margin.left + c.margin.right;
        if (c.flexGrow > 0) totalGrow += c.flexGrow;
      }
      const extraW = Math.max(0, contentW - fixedW);
      let curX = contentX;
      for (let i = 0; i < flowChildren.length; i++) {
        const c = flowChildren[i]!;
        const growAdd = totalGrow > 0 && c.flexGrow > 0 ? (extraW * c.flexGrow) / totalGrow : 0;
        const cw = Math.max(1, (baseWidths[i] ?? 0) + growAdd);
        const ch =
          resolveDim(c.height, contentH) ??
          (node.alignItems === AlignItems.STRETCH && contentH > 0
            ? Math.max(intrinsicHeight(c.opcode), Math.min(contentH - c.margin.top - c.margin.bottom, this.estimateContentHeight(c, cw) || contentH))
            : Math.max(intrinsicHeight(c.opcode), this.estimateContentHeight(c, cw)));
        this.layoutNode(c, curX + c.margin.left, contentY + c.margin.top, cw, Math.max(1, ch));
        curX += cw + c.margin.left + c.margin.right + colGap;
      }
      return;
    }

    // Column flexbox layout
    const rowGap = node.rowGap || node.gap;
    const totalGap = rowGap * Math.max(0, flowChildren.length - 1);
    let usedH = totalGap;
    let totalGrow = 0;
    const baseHeights: number[] = [];
    const childWidths: number[] = [];
    for (const c of flowChildren) {
      const cw =
        resolveDim(c.width, contentW) ??
        Math.max(intrinsicWidth(c.opcode), Math.max(0, contentW - c.margin.left - c.margin.right));
      childWidths.push(cw);
      const explicitH = resolveDim(c.flexBasis, contentH) ?? resolveDim(c.height, contentH);
      const bh =
        explicitH ??
        (c.flexGrow > 0
          ? 0
          : Math.max(intrinsicHeight(c.opcode), this.estimateContentHeight(c, cw)));
      baseHeights.push(bh);
      usedH += bh + c.margin.top + c.margin.bottom;
      if (c.flexGrow > 0) totalGrow += c.flexGrow;
    }

    const extraH = Math.max(0, contentH - usedH);
    let curY = contentY;
    for (let i = 0; i < flowChildren.length; i++) {
      const c = flowChildren[i]!;
      const cw = childWidths[i] ?? contentW;
      const growAdd = totalGrow > 0 && c.flexGrow > 0 ? (extraH * c.flexGrow) / totalGrow : 0;
      let ch = (baseHeights[i] ?? 0) + growAdd;
      if (c.opcode === WidgetOpcode.SCROLL && ch <= 0 && contentH > 0) {
        ch = Math.max(1, contentH - (curY - contentY));
      } else if (c.opcode === WidgetOpcode.SCROLL && contentH > 0 && ch > contentH) {
        ch = Math.max(1, contentH - (curY - contentY));
      }
      if (ch <= 0) {
        ch = Math.max(intrinsicHeight(c.opcode), this.estimateContentHeight(c, cw));
      }
      this.layoutNode(c, contentX + c.margin.left, curY + c.margin.top, Math.max(0, cw), Math.max(0, ch));
      curY += ch + c.margin.top + c.margin.bottom + rowGap;
    }
  }
}

/**
 * Creates a headless JS `LayoutEngine` using the registered DIP factory (if any) or the
 * built-in zero-dependency `HeadlessLayoutEngine`.
 */
export function createDefaultLayoutEngine(): LayoutEngine {
  return customDefaultLayoutFactory ? customDefaultLayoutFactory() : new HeadlessLayoutEngine();
}
