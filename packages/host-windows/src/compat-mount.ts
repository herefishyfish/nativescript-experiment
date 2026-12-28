import {
  AlignItems,
  AlignSelf,
  EdgeMask,
  FlexDirection,
  FlexWrap,
  HostVisibility,
  JustifyContent,
  StyleProp,
  TransformProp,
  f32ToU32,
  type NodeId,
  type Rect,
} from '@ns-experiment/kernel';
import {
  createWindowsDesktopRuntime,
  type WindowsDesktopRuntime,
  type WindowsHostEvent,
  type WindowsRuntimeStats,
  type WindowsWindowOptions,
} from './desktop-runtime.js';
import {
  WindowsActivityProp,
  WindowsImageProp,
  WindowsInputProp,
  WindowsProgressProp,
  WindowsScrollProp,
  WindowsSliderProp,
  WindowsStyleProp,
  WindowsSwitchProp,
  WindowsTextProp,
  WindowsViewProp,
  WindowsWidgetOpcode,
  parseWindowsColorRgba,
  parseWindowsDim,
  parseWindowsEdgePx,
} from './protocol.js';

export interface WindowsCompatMountOptions extends WindowsWindowOptions {
  runtime?: WindowsDesktopRuntime;
  onFrameStats?: (stats: WindowsRuntimeStats) => void;
  onResize?: (width: number, height: number) => void;
  onClose?: () => void;
}

export interface WindowsCompatAppHandle {
  readonly runtime: WindowsDesktopRuntime;
  readonly rootView: unknown;
  syncNow(): WindowsRuntimeStats;
  scheduleSync(): void;
  setRootView(nextRoot: unknown): void;
  setDarkMode(dark: boolean): void;
  setTitle(title: string): void;
  captureScreenshot(pngPath: string): void;
  clickView(view: unknown): boolean;
  getViewRect(view: unknown): Rect | null;
  getStats(): WindowsRuntimeStats;
  waitFrames(frames?: number): Promise<void>;
  runUntilClosed(): Promise<void>;
  close(): void;
}

interface CompatViewNode {
  readonly _children?: CompatViewNode[];
  readonly content?: CompatViewNode | null;
  readonly typeName?: string;
  readonly _standardSabOpcode?: number;
  readonly _widgetOpcode?: number;
  width?: unknown;
  height?: unknown;
  minWidth?: unknown;
  minHeight?: unknown;
  maxWidth?: unknown;
  maxHeight?: unknown;
  marginTop?: unknown;
  marginRight?: unknown;
  marginBottom?: unknown;
  marginLeft?: unknown;
  paddingTop?: unknown;
  paddingRight?: unknown;
  paddingBottom?: unknown;
  paddingLeft?: unknown;
  horizontalAlignment?: string;
  verticalAlignment?: string;
  orientation?: string;
  flexDirection?: string;
  flexWrap?: string;
  justifyContent?: string;
  alignItems?: string;
  alignSelf?: string;
  flexGrow?: number;
  flexShrink?: number;
  flexBasis?: unknown;
  gap?: number;
  rowGap?: number;
  columnGap?: number;
  order?: number;
  rows?: string;
  columns?: string;
  getRows?: () => Array<{ toSpecString(): string }>;
  getColumns?: () => Array<{ toSpecString(): string }>;
  row?: number;
  col?: number;
  rowSpan?: number;
  colSpan?: number;
  dock?: string;
  stretchLastChild?: boolean;
  itemWidth?: unknown;
  itemHeight?: unknown;
  left?: unknown;
  top?: unknown;
  backgroundColor?: unknown;
  borderTopWidth?: number;
  borderTopColor?: unknown;
  borderTopLeftRadius?: number;
  opacity?: number;
  visibility?: string;
  clipToBounds?: boolean;
  clipToOutline?: boolean;
  translateX?: number;
  translateY?: number;
  scaleX?: number;
  scaleY?: number;
  rotate?: number;
  originX?: number;
  originY?: number;
  text?: string;
  formattedText?: { toString(): string };
  fontSize?: number;
  fontWeight?: string | number;
  fontStyle?: string;
  fontFamily?: string;
  color?: unknown;
  textAlignment?: string;
  textWrap?: boolean;
  maxLines?: number;
  hint?: string;
  placeholderColor?: unknown;
  editable?: boolean;
  secure?: boolean;
  maxLength?: number;
  checked?: boolean;
  offBackgroundColor?: unknown;
  value?: number;
  minValue?: number;
  maxValue?: number;
  busy?: boolean;
  scrollBarIndicatorVisible?: boolean;
  src?: unknown;
  stretch?: string;
  tintColor?: unknown;
  hasListeners?: (eventName: string) => boolean;
  getGestureObservers?: (type: number) => unknown[] | undefined;
  _onSabUiEvent?: (eventName: string, value?: string) => void;
  _emitTap?: () => void;
  notify?: (data: Record<string, unknown>) => void;
  onLoaded?: () => void;
  isLoaded?: boolean;
}

interface SyncedState {
  nodeId: NodeId;
  opcode: number;
  childrenIds: NodeId[];
  props: Map<string, number | string | boolean>;
}

function resolveViewOpcode(view: CompatViewNode): number {
  if (typeof view._standardSabOpcode === 'number' && view._standardSabOpcode >= 0xb0) {
    return view._standardSabOpcode;
  }
  const name = view.typeName ?? view.constructor?.name ?? '';
  switch (name) {
    case 'ContentView':
      return WindowsWidgetOpcode.CONTENT_VIEW;
    case 'StackLayout':
      return WindowsWidgetOpcode.STACK_LAYOUT;
    case 'GridLayout':
      return WindowsWidgetOpcode.GRID_LAYOUT;
    case 'FlexboxLayout':
      return WindowsWidgetOpcode.FLEXBOX_LAYOUT;
    case 'DockLayout':
      return WindowsWidgetOpcode.DOCK_LAYOUT;
    case 'WrapLayout':
      return WindowsWidgetOpcode.WRAP_LAYOUT;
    case 'AbsoluteLayout':
      return WindowsWidgetOpcode.ABSOLUTE_LAYOUT;
    case 'ScrollView':
      return WindowsWidgetOpcode.SCROLL_VIEW;
    case 'Label':
      return WindowsWidgetOpcode.LABEL;
    case 'Button':
      return WindowsWidgetOpcode.STD_BUTTON;
    case 'Image':
      return WindowsWidgetOpcode.STD_IMAGE;
    case 'TextField':
      return WindowsWidgetOpcode.TEXT_FIELD;
    case 'TextView':
      return WindowsWidgetOpcode.TEXT_VIEW;
    case 'Switch':
      return WindowsWidgetOpcode.STD_SWITCH;
    case 'Slider':
      return WindowsWidgetOpcode.STD_SLIDER;
    case 'Progress':
      return WindowsWidgetOpcode.STD_PROGRESS;
    case 'ActivityIndicator':
      return WindowsWidgetOpcode.STD_ACTIVITY_INDICATOR;
    default:
      return typeof view._widgetOpcode === 'number' ? view._widgetOpcode : WindowsWidgetOpcode.VIEW;
  }
}

function mapHAlign(v: string | undefined): number {
  if (v === 'left') return 1;
  if (v === 'center') return 2;
  if (v === 'right') return 3;
  return 0;
}

function mapVAlign(v: string | undefined): number {
  if (v === 'top') return 1;
  if (v === 'middle' || v === 'center') return 2;
  if (v === 'bottom') return 3;
  return 0;
}

function mapFlexDirection(v: string | undefined): number {
  switch (v) {
    case 'column':
      return FlexDirection.COLUMN;
    case 'row-reverse':
      return FlexDirection.ROW_REVERSE;
    case 'column-reverse':
      return FlexDirection.COLUMN_REVERSE;
    default:
      return FlexDirection.ROW;
  }
}

function mapFlexWrap(v: string | undefined): number {
  if (v === 'wrap') return FlexWrap.WRAP;
  if (v === 'wrap-reverse') return FlexWrap.WRAP_REVERSE;
  return FlexWrap.NO_WRAP;
}

function mapJustify(v: string | undefined): number {
  switch (v) {
    case 'flex-end':
      return JustifyContent.FLEX_END;
    case 'center':
      return JustifyContent.CENTER;
    case 'space-between':
      return JustifyContent.SPACE_BETWEEN;
    case 'space-around':
      return JustifyContent.SPACE_AROUND;
    case 'space-evenly':
      return JustifyContent.SPACE_EVENLY;
    default:
      return JustifyContent.FLEX_START;
  }
}

function mapAlignItems(v: string | undefined): number {
  switch (v) {
    case 'flex-start':
      return AlignItems.FLEX_START;
    case 'flex-end':
      return AlignItems.FLEX_END;
    case 'center':
      return AlignItems.CENTER;
    default:
      return AlignItems.STRETCH;
  }
}

function mapAlignSelf(v: string | undefined): number {
  switch (v) {
    case 'stretch':
      return AlignSelf.STRETCH;
    case 'flex-start':
      return AlignSelf.FLEX_START;
    case 'flex-end':
      return AlignSelf.FLEX_END;
    case 'center':
      return AlignSelf.CENTER;
    default:
      return AlignSelf.AUTO;
  }
}

function mapDock(v: string | undefined): number {
  if (v === 'top') return 1;
  if (v === 'right') return 2;
  if (v === 'bottom') return 3;
  return 0;
}

function mapVisibility(v: string | undefined): HostVisibility {
  const s = (v ?? 'visible').trim().toLowerCase();
  if (s === 'hidden') return HostVisibility.HIDDEN;
  if (s === 'collapse' || s === 'collapsed') return HostVisibility.COLLAPSED;
  return HostVisibility.VISIBLE;
}

function mapFontWeight(w: string | number | undefined): number {
  if (typeof w === 'number' && Number.isFinite(w)) return Math.round(w);
  const s = String(w ?? '').trim().toLowerCase();
  if (s === 'bold') return 700;
  if (s === 'semibold' || s === '600') return 600;
  if (s === 'medium' || s === '500') return 500;
  if (s === 'light' || s === '300') return 300;
  const n = Number.parseInt(s, 10);
  return Number.isFinite(n) && n > 0 ? n : 400;
}

function mapTextAlign(v: string | undefined, isButton: boolean): number {
  const s = (v ?? '').trim().toLowerCase();
  if (s === 'center') return 1;
  if (s === 'right' || s === 'end') return 2;
  if (s === 'left' || s === 'start') return 0;
  return isButton ? 1 : 0;
}

function mapImageStretch(v: string | undefined): number {
  const s = (v ?? 'aspectFit').trim().toLowerCase();
  if (s === 'none') return 0;
  if (s === 'aspectfill') return 2;
  if (s === 'fill') return 3;
  return 1;
}

function viewHasTap(view: CompatViewNode): boolean {
  if (view.hasListeners?.('tap')) return true;
  const obs = view.getGestureObservers?.(1);
  return Array.isArray(obs) && obs.length > 0;
}

function getChildrenOf(view: CompatViewNode): CompatViewNode[] {
  if (Array.isArray(view._children) && view._children.length > 0) {
    return view._children;
  }
  if (view.content) return [view.content];
  return [];
}

/**
 * Paper-thin SAB encoder & event router mounting a `@ns-experiment/compat` view tree onto
 * the C++17 Win32/Direct2D/DirectWrite native host. All layout (Stack, Grid, Flexbox, Dock,
 * Wrap, Absolute, Content, Scroll + DirectWrite text measurement), hit-testing, and rendering
 * run in compiled C++17 inside `ns_windows_host.node`.
 */
export function mountWindowsCompatRoot(
  initialRootView: unknown,
  options: WindowsCompatMountOptions = {},
): WindowsCompatAppHandle {
  const ownsRuntime = !options.runtime;
  const runtime = options.runtime ?? createWindowsDesktopRuntime(options);
  const producer = runtime.producer;

  let rootView = initialRootView as CompatViewNode;
  let darkMode = options.darkMode ?? true;
  let syncScheduled = false;
  let closed = false;

  const viewToState = new Map<CompatViewNode, SyncedState>();
  const nodeIdToView = new Map<NodeId, CompatViewNode>();
  let mountedRootId: NodeId = 0 as NodeId;

  const setIfChanged = (
    st: SyncedState,
    key: string,
    val: number | string | boolean,
    emit: () => void,
    defaultVal?: number | string | boolean,
  ): void => {
    const prev = st.props.has(key) ? st.props.get(key) : defaultVal;
    if (prev !== val) {
      st.props.set(key, val);
      emit();
    } else if (!st.props.has(key)) {
      st.props.set(key, val);
    }
  };

  const syncViewSubtree = (view: CompatViewNode, visited: Set<CompatViewNode>): NodeId => {
    visited.add(view);
    const op = resolveViewOpcode(view);
    let st = viewToState.get(view);
    if (!st) {
      const id = producer.createNode(op, 0);
      st = { nodeId: id, opcode: op, childrenIds: [], props: new Map() };
      viewToState.set(view, st);
      nodeIdToView.set(id, view);
      if (!view.isLoaded) view.onLoaded?.();
    }
    const id = st.nodeId;

    // 1. Dimensions & min/max
    const emitDim = (key: string, prop: number, raw: unknown): void => {
      const d = parseWindowsDim(raw);
      const sig = `${d.unit}:${d.value}`;
      setIfChanged(st!, key, sig, () => producer.setStyleF32(id, prop, d.value, d.unit), '0:0');
    };
    emitDim('w', StyleProp.WIDTH, view.width);
    emitDim('h', StyleProp.HEIGHT, view.height);
    emitDim('minW', StyleProp.MIN_WIDTH, view.minWidth);
    emitDim('minH', StyleProp.MIN_HEIGHT, view.minHeight);
    emitDim('maxW', StyleProp.MAX_WIDTH, view.maxWidth);
    emitDim('maxH', StyleProp.MAX_HEIGHT, view.maxHeight);

    // 2. Margins & padding
    const mT = parseWindowsEdgePx(view.marginTop);
    const mR = parseWindowsEdgePx(view.marginRight);
    const mB = parseWindowsEdgePx(view.marginBottom);
    const mL = parseWindowsEdgePx(view.marginLeft);
    setIfChanged(st, 'mT', mT, () => producer.setStyleEdgesF32(id, StyleProp.MARGIN, mT, EdgeMask.TOP), 0);
    setIfChanged(st, 'mR', mR, () => producer.setStyleEdgesF32(id, StyleProp.MARGIN, mR, EdgeMask.RIGHT), 0);
    setIfChanged(st, 'mB', mB, () => producer.setStyleEdgesF32(id, StyleProp.MARGIN, mB, EdgeMask.BOTTOM), 0);
    setIfChanged(st, 'mL', mL, () => producer.setStyleEdgesF32(id, StyleProp.MARGIN, mL, EdgeMask.LEFT), 0);

    const pT = parseWindowsEdgePx(view.paddingTop);
    const pR = parseWindowsEdgePx(view.paddingRight);
    const pB = parseWindowsEdgePx(view.paddingBottom);
    const pL = parseWindowsEdgePx(view.paddingLeft);
    setIfChanged(st, 'pT', pT, () => producer.setStyleEdgesF32(id, StyleProp.PADDING, pT, EdgeMask.TOP), 0);
    setIfChanged(st, 'pR', pR, () => producer.setStyleEdgesF32(id, StyleProp.PADDING, pR, EdgeMask.RIGHT), 0);
    setIfChanged(st, 'pB', pB, () => producer.setStyleEdgesF32(id, StyleProp.PADDING, pB, EdgeMask.BOTTOM), 0);
    setIfChanged(st, 'pL', pL, () => producer.setStyleEdgesF32(id, StyleProp.PADDING, pL, EdgeMask.LEFT), 0);

    // 3. Alignment & container-specific layout props
    const hA = mapHAlign(view.horizontalAlignment);
    const vA = mapVAlign(view.verticalAlignment);
    setIfChanged(st, 'hA', hA, () => producer.setStyleI32(id, WindowsStyleProp.HORIZONTAL_ALIGNMENT, hA), 0);
    setIfChanged(st, 'vA', vA, () => producer.setStyleI32(id, WindowsStyleProp.VERTICAL_ALIGNMENT, vA), 0);

    const gap = Number(view.gap) || 0;
    const rGap = Number(view.rowGap) || 0;
    const cGap = Number(view.columnGap) || 0;
    setIfChanged(st, 'gap', gap, () => producer.setStyleF32(id, StyleProp.GAP, gap), 0);
    setIfChanged(st, 'rGap', rGap, () => producer.setStyleF32(id, StyleProp.ROW_GAP, rGap), 0);
    setIfChanged(st, 'cGap', cGap, () => producer.setStyleF32(id, StyleProp.COLUMN_GAP, cGap), 0);

    if (op === WindowsWidgetOpcode.STACK_LAYOUT || op === WindowsWidgetOpcode.WRAP_LAYOUT) {
      const defHoriz = op === WindowsWidgetOpcode.WRAP_LAYOUT;
      const orient = view.orientation ? (view.orientation === 'horizontal' ? 1 : 0) : defHoriz ? 1 : 0;
      setIfChanged(st, 'orient', orient, () => producer.setStyleI32(id, WindowsStyleProp.ORIENTATION, orient), defHoriz ? 1 : 0);
    }
    if (op === WindowsWidgetOpcode.WRAP_LAYOUT) {
      const iw = view.itemWidth !== undefined && view.itemWidth !== 'auto' ? parseWindowsEdgePx(view.itemWidth) : -1;
      const ih = view.itemHeight !== undefined && view.itemHeight !== 'auto' ? parseWindowsEdgePx(view.itemHeight) : -1;
      setIfChanged(st, 'wiW', iw, () => producer.setStyleF32(id, WindowsStyleProp.WRAP_ITEM_WIDTH, iw), -1);
      setIfChanged(st, 'wiH', ih, () => producer.setStyleF32(id, WindowsStyleProp.WRAP_ITEM_HEIGHT, ih), -1);
    }
    if (op === WindowsWidgetOpcode.GRID_LAYOUT) {
      const rowsStr = view.rows || view.getRows?.().map((s) => s.toSpecString()).join(',') || '';
      const colsStr = view.columns || view.getColumns?.().map((s) => s.toSpecString()).join(',') || '';
      setIfChanged(st, 'gRows', rowsStr, () =>
        producer.setWidgetStringProp(id, WindowsWidgetOpcode.VIEW, WindowsViewProp.GRID_ROWS_SPEC, rowsStr),
      '');
      setIfChanged(st, 'gCols', colsStr, () =>
        producer.setWidgetStringProp(id, WindowsWidgetOpcode.VIEW, WindowsViewProp.GRID_COLS_SPEC, colsStr),
      '');
    }
    if (op === WindowsWidgetOpcode.FLEXBOX_LAYOUT || op === WindowsWidgetOpcode.VIEW) {
      const fd = mapFlexDirection(view.flexDirection);
      const fw = mapFlexWrap(view.flexWrap);
      const jc = mapJustify(view.justifyContent);
      const ai = mapAlignItems(view.alignItems);
      setIfChanged(st, 'fd', fd, () => producer.setStyleI32(id, StyleProp.FLEX_DIRECTION, fd), 0);
      setIfChanged(st, 'fw', fw, () => producer.setStyleI32(id, StyleProp.FLEX_WRAP, fw), 0);
      setIfChanged(st, 'jc', jc, () => producer.setStyleI32(id, StyleProp.JUSTIFY_CONTENT, jc), 0);
      setIfChanged(st, 'ai', ai, () => producer.setStyleI32(id, StyleProp.ALIGN_ITEMS, ai), 0);
    }
    if (op === WindowsWidgetOpcode.DOCK_LAYOUT) {
      const slc = view.stretchLastChild !== false ? 1 : 0;
      setIfChanged(st, 'slc', slc, () => producer.setStyleI32(id, WindowsStyleProp.STRETCH_LAST_CHILD, slc), 1);
    }

    // Child attached layout props (Grid/Flex/Dock/Absolute)
    const gRow = Number(view.row) || 0;
    const gCol = Number(view.col) || 0;
    const gRS = Math.max(1, Number(view.rowSpan) || 1);
    const gCS = Math.max(1, Number(view.colSpan) || 1);
    setIfChanged(st, 'gR', gRow, () => producer.setStyleI32(id, WindowsStyleProp.GRID_ROW, gRow), 0);
    setIfChanged(st, 'gC', gCol, () => producer.setStyleI32(id, WindowsStyleProp.GRID_COL, gCol), 0);
    setIfChanged(st, 'gRS', gRS, () => producer.setStyleI32(id, WindowsStyleProp.GRID_ROW_SPAN, gRS), 1);
    setIfChanged(st, 'gCS', gCS, () => producer.setStyleI32(id, WindowsStyleProp.GRID_COL_SPAN, gCS), 1);

    const fg = Number(view.flexGrow) || 0;
    const fs = view.flexShrink !== undefined ? Number(view.flexShrink) : 1;
    const aSelf = mapAlignSelf(view.alignSelf);
    const fOrd = Number(view.order) || 0;
    setIfChanged(st, 'fg', fg, () => producer.setStyleF32(id, StyleProp.FLEX_GROW, fg), 0);
    setIfChanged(st, 'fs', fs, () => producer.setStyleF32(id, StyleProp.FLEX_SHRINK, fs), 1);
    emitDim('fb', StyleProp.FLEX_BASIS, view.flexBasis);
    setIfChanged(st, 'aSelf', aSelf, () => producer.setStyleI32(id, StyleProp.ALIGN_SELF, aSelf), 0);
    setIfChanged(st, 'fOrd', fOrd, () => producer.setStyleI32(id, WindowsStyleProp.FLEX_ORDER, fOrd), 0);

    const dk = mapDock(view.dock);
    setIfChanged(st, 'dk', dk, () => producer.setStyleI32(id, WindowsStyleProp.DOCK, dk), 0);
    const aL = parseWindowsEdgePx(view.left);
    const aT = parseWindowsEdgePx(view.top);
    setIfChanged(st, 'aL', aL, () => producer.setStyleF32(id, WindowsStyleProp.ABS_LEFT, aL), 0);
    setIfChanged(st, 'aT', aT, () => producer.setStyleF32(id, WindowsStyleProp.ABS_TOP, aT), 0);

    // 4. Host visuals & transforms
    const isSwitch = op === WindowsWidgetOpcode.STD_SWITCH || op === WindowsWidgetOpcode.SWITCH;
    const isProgress = op === WindowsWidgetOpcode.STD_PROGRESS || op === WindowsWidgetOpcode.PROGRESS;
    const rawBg = parseWindowsColorRgba(view.backgroundColor, 0);
    const hostBg = isSwitch || isProgress ? 0 : rawBg;
    setIfChanged(st, 'bg', hostBg, () => producer.setHostBgColor(id, hostBg), 0);

    const opacity = typeof view.opacity === 'number' && Number.isFinite(view.opacity) ? view.opacity : 1;
    setIfChanged(st, 'op', opacity, () => producer.setHostOpacity(id, opacity), 1);

    const vis = mapVisibility(view.visibility);
    setIfChanged(st, 'vis', vis, () => producer.setHostVisibility(id, vis), HostVisibility.VISIBLE);

    const clip = Boolean(view.clipToBounds || view.clipToOutline);
    setIfChanged(st, 'clip', clip, () => producer.setHostClip(id, clip), false);

    const radius = Number(view.borderTopLeftRadius) || 0;
    const bWidth = Number(view.borderTopWidth) || 0;
    const bColor = parseWindowsColorRgba(view.borderTopColor, 0);
    setIfChanged(st, 'rad', radius, () =>
      producer.setWidgetProp(id, WindowsWidgetOpcode.VIEW, WindowsViewProp.CORNER_RADIUS, f32ToU32(radius)),
    0);
    setIfChanged(st, 'bw', bWidth, () =>
      producer.setWidgetProp(id, WindowsWidgetOpcode.VIEW, WindowsViewProp.BORDER_WIDTH, f32ToU32(bWidth)),
    0);
    setIfChanged(st, 'bc', bColor, () =>
      producer.setWidgetProp(id, WindowsWidgetOpcode.VIEW, WindowsViewProp.BORDER_COLOR, bColor),
    0);

    const tx = Number(view.translateX) || 0;
    const ty = Number(view.translateY) || 0;
    const sx = view.scaleX !== undefined && Number.isFinite(view.scaleX) ? view.scaleX : 1;
    const sy = view.scaleY !== undefined && Number.isFinite(view.scaleY) ? view.scaleY : 1;
    const rot = Number(view.rotate) || 0;
    const ox = view.originX !== undefined && Number.isFinite(view.originX) ? view.originX : 0.5;
    const oy = view.originY !== undefined && Number.isFinite(view.originY) ? view.originY : 0.5;
    setIfChanged(st, 'tx', tx, () => producer.setHostTransform(id, TransformProp.TRANSLATE_X, tx), 0);
    setIfChanged(st, 'ty', ty, () => producer.setHostTransform(id, TransformProp.TRANSLATE_Y, ty), 0);
    setIfChanged(st, 'sx', sx, () => producer.setHostTransform(id, TransformProp.SCALE_X, sx), 1);
    setIfChanged(st, 'sy', sy, () => producer.setHostTransform(id, TransformProp.SCALE_Y, sy), 1);
    setIfChanged(st, 'rot', rot, () => producer.setHostTransform(id, TransformProp.ROTATE, rot), 0);
    setIfChanged(st, 'ox', ox, () => producer.setHostTransform(id, TransformProp.ORIGIN_X, ox), 0.5);
    setIfChanged(st, 'oy', oy, () => producer.setHostTransform(id, TransformProp.ORIGIN_Y, oy), 0.5);

    const isBtnOp = op === WindowsWidgetOpcode.STD_BUTTON || op === WindowsWidgetOpcode.BUTTON;
    const tapEnabled = viewHasTap(view) || isBtnOp;
    setIfChanged(st, 'tap', tapEnabled, () =>
      producer.setWidgetProp(id, WindowsWidgetOpcode.VIEW, WindowsViewProp.TAP_ENABLED, tapEnabled ? 1 : 0),
    isBtnOp);

    // 5. Widget-specific props
    const defaultTextCol = darkMode ? 0xf3f4f6ff : 0x111827ff;
    if (
      op === WindowsWidgetOpcode.LABEL ||
      op === WindowsWidgetOpcode.TEXT ||
      op === WindowsWidgetOpcode.STD_BUTTON ||
      op === WindowsWidgetOpcode.BUTTON ||
      op === WindowsWidgetOpcode.TEXT_FIELD ||
      op === WindowsWidgetOpcode.TEXT_VIEW ||
      op === WindowsWidgetOpcode.INPUT
    ) {
      const isBtn = op === WindowsWidgetOpcode.STD_BUTTON || op === WindowsWidgetOpcode.BUTTON;
      const isInp =
        op === WindowsWidgetOpcode.TEXT_FIELD ||
        op === WindowsWidgetOpcode.TEXT_VIEW ||
        op === WindowsWidgetOpcode.INPUT;
      const wop = isInp
        ? WindowsWidgetOpcode.INPUT
        : isBtn
          ? WindowsWidgetOpcode.BUTTON
          : WindowsWidgetOpcode.TEXT;
      const textVal = view.formattedText ? view.formattedText.toString() : String(view.text ?? '');
      const fontSize = Number.isFinite(view.fontSize) && (view.fontSize ?? 0) > 0 ? view.fontSize! : 14;
      const textCol = parseWindowsColorRgba(view.color, defaultTextCol);
      const tAlign = mapTextAlign(view.textAlignment, isBtn);
      const weight = mapFontWeight(view.fontWeight);
      const italic = view.fontStyle === 'italic';
      const wrap = Boolean(view.textWrap);
      const maxLines = Number(view.maxLines) || 0;
      const family = view.fontFamily ? String(view.fontFamily) : '';

      setIfChanged(st, 'txt', textVal, () => producer.setWidgetStringProp(id, wop, WindowsTextProp.TEXT, textVal));
      setIfChanged(st, 'fsz', fontSize, () => producer.setWidgetPropF32(id, wop, WindowsTextProp.FONT_SIZE, fontSize));
      setIfChanged(st, 'tcol', textCol, () => producer.setWidgetProp(id, wop, WindowsTextProp.COLOR, textCol));
      setIfChanged(st, 'ta', tAlign, () => producer.setWidgetProp(id, wop, WindowsTextProp.TEXT_ALIGN, tAlign));
      setIfChanged(st, 'fwg', weight, () => producer.setWidgetProp(id, wop, WindowsTextProp.FONT_WEIGHT, weight));
      setIfChanged(st, 'fit', italic, () => producer.setWidgetProp(id, wop, WindowsTextProp.FONT_ITALIC, italic ? 1 : 0));
      setIfChanged(st, 'twr', wrap, () => producer.setWidgetProp(id, wop, WindowsTextProp.TEXT_WRAP, wrap ? 1 : 0));
      setIfChanged(st, 'mln', maxLines, () => producer.setWidgetProp(id, wop, WindowsTextProp.MAX_LINES, maxLines));
      if (family) {
        setIfChanged(st, 'ffam', family, () =>
          producer.setWidgetStringProp(id, wop, WindowsTextProp.FONT_FAMILY, family),
        );
      }

      if (isInp) {
        const hint = String(view.hint ?? '');
        const pCol = parseWindowsColorRgba(view.placeholderColor, darkMode ? 0x9ca3afcc : 0x6b7280cc);
        const editable = view.editable !== false;
        const secure = Boolean(view.secure);
        const maxLen = Number.isFinite(view.maxLength) ? Math.max(0, view.maxLength!) : 0;
        setIfChanged(st, 'hint', hint, () => producer.setWidgetStringProp(id, wop, WindowsInputProp.HINT, hint));
        setIfChanged(st, 'pcol', pCol, () => producer.setWidgetProp(id, wop, WindowsInputProp.PLACEHOLDER_COLOR, pCol));
        setIfChanged(st, 'ed', editable, () => producer.setWidgetProp(id, wop, WindowsInputProp.EDITABLE, editable ? 1 : 0));
        setIfChanged(st, 'sec', secure, () => producer.setWidgetProp(id, wop, WindowsInputProp.SECURE, secure ? 1 : 0));
        setIfChanged(st, 'ml', maxLen, () => producer.setWidgetProp(id, wop, WindowsInputProp.MAX_LENGTH, maxLen));
      }
    } else if (isSwitch) {
      const checked = Boolean(view.checked);
      const accent = parseWindowsColorRgba(view.color ?? view.backgroundColor, 0x0078d4ff);
      const offBg = parseWindowsColorRgba(view.offBackgroundColor, 0);
      setIfChanged(st, 'chk', checked, () =>
        producer.setWidgetProp(id, WindowsWidgetOpcode.SWITCH, WindowsSwitchProp.CHECKED, checked ? 1 : 0),
      );
      setIfChanged(st, 'acc', accent, () =>
        producer.setWidgetProp(id, WindowsWidgetOpcode.SWITCH, WindowsSwitchProp.ACCENT_COLOR, accent),
      );
      setIfChanged(st, 'offBg', offBg, () =>
        producer.setWidgetProp(id, WindowsWidgetOpcode.SWITCH, WindowsSwitchProp.OFF_BG_COLOR, offBg),
      );
    } else if (op === WindowsWidgetOpcode.STD_SLIDER || op === WindowsWidgetOpcode.SLIDER) {
      const val = Number(view.value) || 0;
      const minV = Number(view.minValue) || 0;
      const maxV = view.maxValue !== undefined ? Number(view.maxValue) : 100;
      const accent = parseWindowsColorRgba(view.color ?? view.backgroundColor, 0x0078d4ff);
      setIfChanged(st, 'sMin', minV, () =>
        producer.setWidgetPropF32(id, WindowsWidgetOpcode.SLIDER, WindowsSliderProp.MIN_VALUE, minV),
      );
      setIfChanged(st, 'sMax', maxV, () =>
        producer.setWidgetPropF32(id, WindowsWidgetOpcode.SLIDER, WindowsSliderProp.MAX_VALUE, maxV),
      );
      setIfChanged(st, 'sVal', val, () =>
        producer.setWidgetPropF32(id, WindowsWidgetOpcode.SLIDER, WindowsSliderProp.VALUE, val),
      );
      setIfChanged(st, 'acc', accent, () =>
        producer.setWidgetProp(id, WindowsWidgetOpcode.SLIDER, WindowsSliderProp.ACCENT_COLOR, accent),
      );
    } else if (isProgress) {
      const val = Number(view.value) || 0;
      const maxV = view.maxValue !== undefined ? Number(view.maxValue) : 100;
      const accent = parseWindowsColorRgba(view.color, 0x0078d4ff);
      const track = rawBg;
      setIfChanged(st, 'pMax', maxV, () =>
        producer.setWidgetPropF32(id, WindowsWidgetOpcode.PROGRESS, WindowsProgressProp.MAX_VALUE, maxV),
      );
      setIfChanged(st, 'pVal', val, () =>
        producer.setWidgetPropF32(id, WindowsWidgetOpcode.PROGRESS, WindowsProgressProp.VALUE, val),
      );
      setIfChanged(st, 'acc', accent, () =>
        producer.setWidgetProp(id, WindowsWidgetOpcode.PROGRESS, WindowsProgressProp.ACCENT_COLOR, accent),
      );
      setIfChanged(st, 'trk', track, () =>
        producer.setWidgetProp(id, WindowsWidgetOpcode.PROGRESS, WindowsProgressProp.TRACK_COLOR, track),
      );
    } else if (
      op === WindowsWidgetOpcode.STD_ACTIVITY_INDICATOR ||
      op === WindowsWidgetOpcode.ACTIVITY_INDICATOR
    ) {
      const busy = Boolean(view.busy);
      const accent = parseWindowsColorRgba(view.color, 0x60cdffff);
      setIfChanged(st, 'busy', busy, () =>
        producer.setWidgetProp(id, WindowsWidgetOpcode.ACTIVITY_INDICATOR, WindowsActivityProp.BUSY, busy ? 1 : 0),
      );
      setIfChanged(st, 'acc', accent, () =>
        producer.setWidgetProp(id, WindowsWidgetOpcode.ACTIVITY_INDICATOR, WindowsActivityProp.ACCENT_COLOR, accent),
      );
    } else if (op === WindowsWidgetOpcode.SCROLL_VIEW || op === WindowsWidgetOpcode.SCROLL) {
      const orient = view.orientation === 'horizontal' ? 1 : 0;
      const showBar = view.scrollBarIndicatorVisible !== false ? 1 : 0;
      setIfChanged(st, 'sOri', orient, () =>
        producer.setWidgetProp(id, WindowsWidgetOpcode.SCROLL, WindowsScrollProp.ORIENTATION, orient),
      );
      setIfChanged(st, 'sBar', showBar, () =>
        producer.setWidgetProp(id, WindowsWidgetOpcode.SCROLL, WindowsScrollProp.SHOW_INDICATOR, showBar),
      );
    } else if (op === WindowsWidgetOpcode.STD_IMAGE || op === WindowsWidgetOpcode.IMAGE) {
      const src = typeof view.src === 'string' ? view.src : '';
      const stretch = mapImageStretch(view.stretch);
      setIfChanged(st, 'src', src, () =>
        producer.setWidgetStringProp(id, WindowsWidgetOpcode.IMAGE, WindowsImageProp.SRC, src),
      );
      setIfChanged(st, 'str', stretch, () =>
        producer.setWidgetProp(id, WindowsWidgetOpcode.IMAGE, WindowsImageProp.STRETCH, stretch),
      );
    }

    // 6. Recurse & reconcile children order
    const kids = getChildrenOf(view);
    const nextChildIds: NodeId[] = [];
    for (let i = 0; i < kids.length; i++) {
      nextChildIds.push(syncViewSubtree(kids[i]!, visited));
    }

    let orderChanged = nextChildIds.length !== st.childrenIds.length;
    if (!orderChanged) {
      for (let i = 0; i < nextChildIds.length; i++) {
        if (nextChildIds[i] !== st.childrenIds[i]) {
          orderChanged = true;
          break;
        }
      }
    }
    if (orderChanged) {
      for (const oldId of st.childrenIds) {
        producer.removeChild(id, oldId);
      }
      for (const cid of nextChildIds) {
        producer.appendChild(id, cid);
      }
      st.childrenIds = nextChildIds;
    }

    return id;
  };

  const syncNow = (): WindowsRuntimeStats => {
    syncScheduled = false;
    if (closed || !runtime.isOpen) return runtime.getStats();

    const visited = new Set<CompatViewNode>();
    const nextRootId = syncViewSubtree(rootView, visited);

    if (nextRootId !== mountedRootId) {
      producer.setRoot(nextRootId);
      mountedRootId = nextRootId;
    }

    // Prune unmounted nodes
    for (const [view, st] of Array.from(viewToState.entries())) {
      if (!visited.has(view)) {
        producer.destroyNode(st.nodeId);
        viewToState.delete(view);
        nodeIdToView.delete(st.nodeId);
      }
    }

    const hadCommands = runtime.ring.available > 0;
    if (hadCommands) {
      runtime.flush();
      runtime.render();
    }

    const stats = runtime.getStats();
    if (hadCommands) {
      options.onFrameStats?.(stats);
    }
    return stats;
  };

  const scheduleSync = (): void => {
    if (syncScheduled || closed) return;
    syncScheduled = true;
    queueMicrotask(() => {
      if (!closed && syncScheduled) {
        syncNow();
      }
    });
  };

  // Route C++ native host events back to compat views
  const unsubEvents = runtime.onEvent((ev: WindowsHostEvent) => {
    if (ev.type === 'close') {
      closed = true;
      options.onClose?.();
      return;
    }
    if (ev.type === 'resize') {
      options.onResize?.(ev.width ?? runtime.width, ev.height ?? runtime.height);
      options.onFrameStats?.(runtime.getStats());
      return;
    }
    const view = nodeIdToView.get(ev.nodeId as NodeId);
    if (!view) return;
    const st = viewToState.get(view);

    switch (ev.type) {
      case 'tap':
        if (typeof view._onSabUiEvent === 'function') {
          view._onSabUiEvent('tap');
        } else if (typeof view._emitTap === 'function') {
          view._emitTap();
        } else {
          view.notify?.({ eventName: 'tap', object: view });
        }
        scheduleSync();
        break;
      case 'textChange':
        if (st) st.props.set('txt', ev.text ?? '');
        if (typeof view._onSabUiEvent === 'function') {
          view._onSabUiEvent('textChange', ev.text ?? '');
        } else {
          view.text = ev.text ?? '';
          view.notify?.({ eventName: 'textChange', object: view, value: ev.text ?? '' });
        }
        scheduleSync();
        break;
      case 'checkedChange':
        if (st) st.props.set('chk', Boolean(ev.checked));
        if (typeof view._onSabUiEvent === 'function') {
          view._onSabUiEvent('checkedChange', ev.checked ? 'true' : 'false');
        } else {
          view.checked = Boolean(ev.checked);
          view.notify?.({ eventName: 'checkedChange', object: view, value: Boolean(ev.checked) });
        }
        scheduleSync();
        break;
      case 'valueChange':
        if (st) st.props.set('sVal', ev.value ?? 0);
        if (typeof view._onSabUiEvent === 'function') {
          view._onSabUiEvent('valueChange', String(ev.value ?? 0));
        } else {
          view.value = ev.value ?? 0;
          view.notify?.({ eventName: 'valueChange', object: view, value: ev.value ?? 0 });
        }
        scheduleSync();
        break;
      case 'scroll':
        if (typeof view._onSabUiEvent === 'function') {
          view._onSabUiEvent('scroll', `${ev.scrollX ?? 0},${ev.scrollY ?? 0}`);
        } else {
          view.notify?.({
            eventName: 'scroll',
            object: view,
            scrollX: ev.scrollX ?? 0,
            scrollY: ev.scrollY ?? 0,
          });
        }
        break;
      default:
        break;
    }
  });

  // Initial sync + 60fps reactive diff sync so direct view mutations update automatically
  syncNow();
  const syncTimer = setInterval(() => {
    if (closed || !runtime.isOpen) {
      clearInterval(syncTimer);
      return;
    }
    syncNow();
  }, Math.max(8, options.frameIntervalMs ?? 16));

  return {
    runtime,
    get rootView() {
      return rootView;
    },
    syncNow,
    scheduleSync,
    setRootView(nextRoot: unknown) {
      rootView = nextRoot as CompatViewNode;
      syncNow();
    },
    setDarkMode(dark: boolean) {
      darkMode = dark;
      runtime.setDarkMode(dark);
      // Force re-evaluation of default text colors on theme flip
      for (const st of viewToState.values()) {
        st.props.delete('tcol');
        st.props.delete('pcol');
      }
      syncNow();
    },
    setTitle(title: string) {
      runtime.setTitle(title);
    },
    captureScreenshot(pngPath: string) {
      syncNow();
      runtime.captureScreenshot(pngPath);
    },
    clickView(view: unknown): boolean {
      syncNow();
      const st = viewToState.get(view as CompatViewNode);
      if (!st) return false;
      const rect = runtime.getNodeRect(st.nodeId);
      if (!rect || rect.width <= 0 || rect.height <= 0) return false;
      runtime.simulateClick(rect.x + rect.width * 0.5, rect.y + rect.height * 0.5);
      syncNow();
      return true;
    },
    getViewRect(view: unknown): Rect | null {
      syncNow();
      const st = viewToState.get(view as CompatViewNode);
      if (!st) return null;
      return runtime.getNodeRect(st.nodeId);
    },
    getStats() {
      return runtime.getStats();
    },
    async waitFrames(frames = 2) {
      syncNow();
      await runtime.waitFrames(frames);
      syncNow();
    },
    runUntilClosed() {
      return runtime.runUntilClosed();
    },
    close() {
      closed = true;
      clearInterval(syncTimer);
      unsubEvents();
      if (ownsRuntime) {
        runtime.close();
      }
    },
  };
}
